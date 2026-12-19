-- Structured, private expense ledger with solo-mode support and a 30-day SLA.

alter table public.expenses
  alter column connection_id drop not null;

alter table public.expenses
  add column if not exists receiver_id uuid,
  add column if not exists child_name text,
  add column if not exists category text,
  add column if not exists expense_date date,
  add column if not exists split_percent integer not null default 50,
  add column if not exists receipt_path text,
  add column if not exists sla_due_at timestamptz,
  add column if not exists revision_reason text,
  add column if not exists submitted_to_mediation_at timestamptz;

alter table public.expenses
  add column if not exists submitter_share_cents integer generated always as (
    round(amount_cents::numeric * split_percent / 100)::integer
  ) stored,
  add column if not exists receiver_share_cents integer generated always as (
    amount_cents - round(amount_cents::numeric * split_percent / 100)::integer
  ) stored;

update public.expenses
set expense_date = created_at::date
where expense_date is null;

update public.expenses
set sla_due_at = created_at + interval '30 days'
where sla_due_at is null;

update public.expenses
set paid_at = created_at
where status = 'paid'
  and paid_at is null;

update public.expenses e
set receiver_id = case
  when c.parent_a = e.submitted_by then c.parent_b
  else c.parent_a
end
from public.connections c
where e.connection_id = c.id
  and e.receiver_id is null;

alter table public.expenses
  alter column expense_date set default current_date,
  alter column expense_date set not null,
  alter column sla_due_at set default (now() + interval '30 days'),
  alter column sla_due_at set not null;

alter table public.expenses
  drop constraint if exists expenses_connection_id_fkey,
  drop constraint if exists expenses_submitted_by_fkey,
  drop constraint if exists expenses_receiver_id_fkey;

alter table public.expenses
  add constraint expenses_connection_id_fkey
    foreign key (connection_id) references public.connections(id) on delete set null,
  add constraint expenses_submitted_by_fkey
    foreign key (submitted_by) references auth.users(id) on delete cascade,
  add constraint expenses_receiver_id_fkey
    foreign key (receiver_id) references auth.users(id) on delete set null;

alter table public.expenses
  drop constraint if exists expenses_status_valid,
  drop constraint if exists expenses_category_valid,
  drop constraint if exists expenses_split_percent_valid,
  drop constraint if exists expenses_revision_reason_valid,
  drop constraint if exists expenses_solo_connection_valid,
  drop constraint if exists expenses_receiver_not_submitter,
  drop constraint if exists expenses_receipt_path_owner_valid;

alter table public.expenses
  add constraint expenses_status_valid
    check (status in (
      'pending',
      'approved',
      'disputed',
      'revision_requested',
      'mediation',
      'paid'
    )),
  add constraint expenses_category_valid
    check (
      category is null
      or category in ('Medical', 'Extracurricular', 'Education', 'Childcare', 'Other')
    ),
  add constraint expenses_split_percent_valid
    check (split_percent in (50, 60, 70, 80, 100)),
  add constraint expenses_revision_reason_valid
    check (
      revision_reason is null
      or revision_reason in (
        'Receipt Unclear',
        'Incorrect Split Percentage',
        'Missing Expense Date',
        'Duplicate Entry'
      )
    ),
  add constraint expenses_receiver_not_submitter
    check (receiver_id is null or receiver_id <> submitted_by),
  add constraint expenses_receipt_path_owner_valid
    check (
      receipt_path is null
      or (
        split_part(receipt_path, '/', 1) = submitted_by::text
        and split_part(receipt_path, '/', 2) <> ''
        and split_part(receipt_path, '/', 3) = ''
      )
    );

create index if not exists idx_expenses_submitter_date
  on public.expenses(submitted_by, expense_date desc);
create index if not exists idx_expenses_receiver_date
  on public.expenses(receiver_id, expense_date desc);
create index if not exists idx_expenses_connection_date
  on public.expenses(connection_id, expense_date desc)
  where connection_id is not null;
create index if not exists idx_expenses_unpaid_sla
  on public.expenses(sla_due_at)
  where status <> 'paid';

create or replace function public.trg_fn_prepare_and_guard_expense()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is null or new.submitted_by <> auth.uid() then
      raise exception 'Expenses must be submitted by the signed-in user.';
    end if;
    if new.child_name is null or length(btrim(new.child_name)) not between 1 and 80 then
      raise exception 'A valid child name is required.';
    end if;
    if new.category is null then
      raise exception 'A structured expense category is required.';
    end if;

    new.created_at := now();
    new.updated_at := new.created_at;
    new.status := 'pending';
    new.paid_at := null;
    new.revision_reason := null;
    new.submitted_to_mediation_at := null;
    new.sla_due_at := new.created_at + interval '30 days';
    new.description := format('%s expense for %s', new.category, btrim(new.child_name));
    return new;
  end if;

  if auth.uid() is null then
    raise exception 'Expenses can only be updated by an authenticated user.';
  end if;

  if new.id is distinct from old.id
    or new.created_at is distinct from old.created_at
    or new.connection_id is distinct from old.connection_id
    or new.submitted_by is distinct from old.submitted_by
    or new.receiver_id is distinct from old.receiver_id
    or new.sla_due_at is distinct from old.sla_due_at
    or new.currency is distinct from old.currency
    or new.receipt_url is distinct from old.receipt_url
  then
    raise exception 'Expense ownership and SLA fields cannot be changed.';
  end if;

  if old.submitted_by = auth.uid()
    and old.status in ('pending', 'revision_requested')
    and new.status = 'pending'
  then
    if new.paid_at is distinct from old.paid_at
      or new.submitted_to_mediation_at is distinct from old.submitted_to_mediation_at
    then
      raise exception 'Only the other parent can change an expense response.';
    end if;
    if new.child_name is null or length(btrim(new.child_name)) not between 1 and 80 then
      raise exception 'A valid child name is required.';
    end if;
    if new.category is null then
      raise exception 'A structured expense category is required.';
    end if;

    new.revision_reason := null;
    new.description := format('%s expense for %s', new.category, btrim(new.child_name));
    return new;
  end if;

  if (
    old.receiver_id = auth.uid()
    and old.connection_id is not null
    and public.is_active_connection_member(old.connection_id)
    and old.status in ('pending', 'revision_requested')
  ) or (
    old.receiver_id is null
    and old.submitted_by = auth.uid()
    and old.connection_id is null
    and old.status in ('pending', 'revision_requested')
  ) then
    if new.child_name is distinct from old.child_name
      or new.category is distinct from old.category
      or new.expense_date is distinct from old.expense_date
      or new.amount_cents is distinct from old.amount_cents
      or new.split_percent is distinct from old.split_percent
      or new.receipt_path is distinct from old.receipt_path
      or new.description is distinct from old.description
    then
      raise exception 'An expense response cannot change its structured details.';
    end if;

    if new.status = 'paid' then
      new.paid_at := now();
      new.revision_reason := null;
      new.submitted_to_mediation_at := null;
    elsif new.status = 'revision_requested' then
      if new.revision_reason is null or new.revision_reason not in (
        'Receipt Unclear',
        'Incorrect Split Percentage',
        'Missing Expense Date',
        'Duplicate Entry'
      ) then
        raise exception 'Select a predefined revision reason.';
      end if;
      new.paid_at := old.paid_at;
      new.submitted_to_mediation_at := old.submitted_to_mediation_at;
    elsif new.status = 'mediation' then
      new.paid_at := old.paid_at;
      new.revision_reason := null;
      new.submitted_to_mediation_at := now();
    else
      raise exception 'Select a structured expense response.';
    end if;
    return new;
  end if;

  raise exception 'This expense is not available for editing.';
end;
$$;

drop trigger if exists trg_expenses_prepare_and_guard on public.expenses;
create trigger trg_expenses_prepare_and_guard
before insert or update on public.expenses
for each row execute function public.trg_fn_prepare_and_guard_expense();

create or replace function public.trg_fn_sla_expense_submitted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.connection_id is not null then
    insert into public.sla_events (
      connection_id,
      event_type,
      reference_id,
      occurred_at,
      deadline_at,
      met
    ) values (
      new.connection_id,
      'expense_submitted',
      new.id,
      new.created_at,
      new.sla_due_at,
      false
    );
  end if;
  return new;
end;
$$;

drop policy if exists "expenses_select_member" on public.expenses;
drop policy if exists "expenses_insert_member" on public.expenses;
drop policy if exists "expenses_update_member" on public.expenses;
drop policy if exists "expenses_delete_none" on public.expenses;
drop policy if exists "expenses_select_ledger_participant" on public.expenses;
drop policy if exists "expenses_insert_ledger_submitter" on public.expenses;
drop policy if exists "expenses_update_ledger_participant" on public.expenses;
drop policy if exists "expenses_delete_ledger_submitter" on public.expenses;

alter table public.expenses enable row level security;
grant select, insert, update, delete on public.expenses to authenticated;

create policy "expenses_select_ledger_participant"
on public.expenses for select
to authenticated
using (
  submitted_by = auth.uid()
  or (
    receiver_id = auth.uid()
    and connection_id is not null
    and public.is_active_connection_member(connection_id)
  )
);

create policy "expenses_insert_ledger_submitter"
on public.expenses for insert
to authenticated
with check (
  submitted_by = auth.uid()
  and (
    (connection_id is null and receiver_id is null)
    or (
      connection_id is not null
      and receiver_id is not null
      and public.is_active_connection_member(connection_id)
      and exists (
        select 1
        from public.connections c
        where c.id = connection_id
          and (
            (c.parent_a = auth.uid() and c.parent_b = receiver_id)
            or (c.parent_b = auth.uid() and c.parent_a = receiver_id)
          )
      )
    )
  )
);

create policy "expenses_update_ledger_participant"
on public.expenses for update
to authenticated
using (
  status in ('pending', 'revision_requested')
  and (
    submitted_by = auth.uid()
    or (
      receiver_id = auth.uid()
      and connection_id is not null
      and public.is_active_connection_member(connection_id)
    )
  )
)
with check (
  submitted_by = auth.uid()
  or (
    receiver_id = auth.uid()
    and connection_id is not null
    and public.is_active_connection_member(connection_id)
  )
);

create policy "expenses_delete_ledger_submitter"
on public.expenses for delete
to authenticated
using (
  submitted_by = auth.uid()
  and status = 'pending'
);

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'receipts',
  'receipts',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

grant select, insert, update, delete on storage.objects to authenticated;
alter table storage.objects enable row level security;

drop policy if exists "receipts_select_ledger_participant" on storage.objects;
drop policy if exists "receipts_insert_ledger_owner" on storage.objects;
drop policy if exists "receipts_update_ledger_owner" on storage.objects;
drop policy if exists "receipts_delete_ledger_owner" on storage.objects;

create policy "receipts_select_ledger_participant"
on storage.objects for select
to authenticated
using (
  bucket_id = 'receipts'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (
      select 1
      from public.expenses e
      where e.receipt_path = storage.objects.name
        and e.receiver_id = auth.uid()
        and e.connection_id is not null
        and public.is_active_connection_member(e.connection_id)
    )
  )
);

create policy "receipts_insert_ledger_owner"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "receipts_update_ledger_owner"
on storage.objects for update
to authenticated
using (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "receipts_delete_ledger_owner"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'receipts'
  and (storage.foldername(name))[1] = auth.uid()::text
);
