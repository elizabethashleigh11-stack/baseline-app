create table if not exists public.user_reflections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  guardrail_categories text[] not null default '{}',
  tone_score numeric,
  created_at timestamptz not null default now()
);

alter table public.user_reflections
  add column if not exists guardrail_categories text[] not null default '{}';

-- Preserve compatibility with legacy daily reflection exports while allowing
-- inserts that only supply the private metrics columns.
alter table public.user_reflections
  alter column analysis_date set default current_date;

create index if not exists idx_user_reflections_user_id
  on public.user_reflections(user_id);

alter table public.user_reflections enable row level security;
grant select, insert on public.user_reflections to authenticated;

drop policy if exists "Users can view their own reflections"
  on public.user_reflections;
create policy "Users can view their own reflections"
  on public.user_reflections for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own reflections"
  on public.user_reflections;
create policy "Users can insert their own reflections"
  on public.user_reflections for insert to authenticated
  with check ((select auth.uid()) = user_id);

alter table public.messages
  alter column original_text drop not null,
  alter column receiver_id drop not null,
  add column if not exists sla_due_at timestamptz,
  add column if not exists acknowledged_at timestamptz;

do $$
declare
  fk record;
begin
  for fk in
    select conname
    from pg_constraint
    where conrelid = 'public.messages'::regclass
      and contype = 'f'
  loop
    execute format('alter table public.messages drop constraint %I', fk.conname);
  end loop;
end
$$;

alter table public.messages
  add constraint messages_sender_id_fkey
    foreign key (sender_id) references auth.users(id) on delete cascade,
  add constraint messages_receiver_id_fkey
    foreign key (receiver_id) references auth.users(id) on delete set null;

alter table public.messages enable row level security;
grant select, insert, update on public.messages to authenticated;

drop policy if exists "messages_select_active_connection_member"
  on public.messages;
drop policy if exists "Users can view their messages"
  on public.messages;
create policy "Users can view their messages"
  on public.messages for select to authenticated
  using (
    (select auth.uid()) = sender_id
    or (select auth.uid()) = receiver_id
  );

drop policy if exists "messages_insert_sender_active_member"
  on public.messages;
drop policy if exists "Users can send messages"
  on public.messages;
create policy "Users can send messages"
  on public.messages for insert to authenticated
  with check ((select auth.uid()) = sender_id);

drop policy if exists "messages_update_sender_only"
  on public.messages;
drop policy if exists "Users can acknowledge messages"
  on public.messages;
create policy "Users can acknowledge messages"
  on public.messages for update to authenticated
  using (
    (select auth.uid()) = sender_id
    or (select auth.uid()) = receiver_id
  )
  with check (
    (select auth.uid()) = sender_id
    or (select auth.uid()) = receiver_id
  );
