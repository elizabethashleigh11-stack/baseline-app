-- Keep each flagged draft's private metrics independent of the legacy
-- daily-aggregate fields. The application writes only these three columns.
alter table public.user_reflections
  add column if not exists guardrail_categories text[] not null default '{}';

alter table public.user_reflections
  alter column analysis_date set default current_date;

alter table public.user_reflections
  drop constraint if exists user_reflections_user_id_analysis_date_key;
