-- Add private communication-coach metrics and approved-message fields.
-- Raw drafts are never written to public.messages by the application.

alter table public.user_reflections
  add column if not exists guardrail_categories text[] not null default '{}';

-- Each flagged draft is a private record rather than a single daily aggregate.
alter table public.user_reflections
  drop constraint if exists user_reflections_user_id_analysis_date_key;

alter table public.messages
  alter column connection_id drop not null,
  alter column body drop not null,
  add column if not exists receiver_id uuid references public.users(id) on delete set null,
  add column if not exists original_text text,
  add column if not exists final_text text,
  add column if not exists ai_flagged boolean not null default false,
  add column if not exists ai_flag_reason text,
  add column if not exists status text not null default 'sent',
  add column if not exists sent_at timestamptz,
  add column if not exists sla_due_at timestamptz,
  add column if not exists acknowledged_at timestamptz;

update public.messages
set
  sent_at = coalesce(sent_at, created_at),
  sla_due_at = coalesce(sla_due_at, created_at + interval '72 hours')
where sent_at is null or sla_due_at is null;

alter table public.messages
  alter column sent_at set default now(),
  alter column sent_at set not null,
  alter column sla_due_at set default (now() + interval '72 hours'),
  alter column sla_due_at set not null;

alter table public.messages
  drop constraint if exists messages_status_valid;
alter table public.messages
  add constraint messages_status_valid
  check (status in ('sent', 'delivered', 'read', 'failed'));

alter table public.messages
  drop constraint if exists messages_solo_receiver_null;
alter table public.messages
  add constraint messages_solo_receiver_null
  check (connection_id is not null or receiver_id is null);

alter table public.messages
  drop constraint if exists messages_original_text_null;
alter table public.messages
  add constraint messages_original_text_null
  check (original_text is null);

alter table public.messages
  drop constraint if exists messages_ai_flag_reason_null;
alter table public.messages
  add constraint messages_ai_flag_reason_null
  check (ai_flag_reason is null);

create index if not exists idx_messages_sender_sent_at
  on public.messages(sender_id, sent_at desc);
create index if not exists idx_user_reflections_guardrail_categories
  on public.user_reflections using gin(guardrail_categories);

create or replace function public.trg_fn_strip_legacy_message_draft()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.body := null;
    new.original_text := null;
    new.ai_flag_reason := null;
  else
    if new.body is distinct from old.body then
      new.body := old.body;
    end if;
    if new.original_text is distinct from old.original_text then
      new.original_text := null;
    end if;
    if new.ai_flag_reason is distinct from old.ai_flag_reason then
      new.ai_flag_reason := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_messages_strip_legacy_draft on public.messages;
create trigger trg_messages_strip_legacy_draft
before insert or update on public.messages
for each row execute function public.trg_fn_strip_legacy_message_draft();

-- A solo-mode message has no connection and is visible only to its sender.
-- Connected messages remain visible to active connection members.
drop policy if exists "messages_select_active_connection_member" on public.messages;
create policy "messages_select_active_connection_member"
on public.messages for select
to authenticated
using (
  sender_id = auth.uid()
  or public.is_active_connection_member(connection_id)
);

drop policy if exists "messages_insert_sender_active_member" on public.messages;
create policy "messages_insert_sender_active_member"
on public.messages for insert
to authenticated
with check (
  sender_id = auth.uid()
  and (
    (
      connection_id is null
      and receiver_id is null
    )
    or exists (
      select 1
      from public.connections c
      where c.id = connection_id
        and c.status = 'active'
        and (
          (c.parent_a = auth.uid() and c.parent_b = receiver_id)
          or (c.parent_b = auth.uid() and c.parent_a = receiver_id)
        )
    )
  )
);

drop policy if exists "messages_update_sender_only" on public.messages;
create policy "messages_update_sender_only"
on public.messages for update
to authenticated
using (
  sender_id = auth.uid()
  and (
    connection_id is null
    or public.is_active_connection_member(connection_id)
  )
)
with check (
  sender_id = auth.uid()
  and (
    connection_id is null
    or public.is_active_connection_member(connection_id)
  )
);

create or replace function public.trg_fn_sla_message_sent()
returns trigger
language plpgsql
security definer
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
      'message_sent',
      new.id,
      coalesce(new.sent_at, new.created_at),
      coalesce(new.sla_due_at, new.created_at + interval '72 hours'),
      false
    );
  end if;
  return new;
end;
$$;

create or replace function public.trg_fn_sla_message_acknowledged()
returns trigger
language plpgsql
security definer
as $$
declare
  acknowledgement_time timestamptz;
begin
  acknowledgement_time := coalesce(new.acknowledged_at, new.read_at);
  if (
    (old.acknowledged_at is null and new.acknowledged_at is not null)
    or (old.read_at is null and new.read_at is not null)
  ) then
    update public.sla_events
    set
      met = (acknowledgement_time <= deadline_at),
      resolved_at = acknowledgement_time
    where reference_id = new.id
      and event_type = 'message_sent'
      and resolved_at is null;
  end if;
  return new;
end;
$$;
