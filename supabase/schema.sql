-- Table for the Full Automation Delphi study (Phase 1 onwards).
-- Run once in Supabase > SQL Editor of this study's own Supabase project.
-- The web page only ever INSERTs; nobody can read rows with the public key.

create table if not exists public.full_automation_responses (
  id                 bigint generated always as identity primary key,
  created_at         timestamptz not null default now(),
  attempt_id         text not null,
  phase              int  not null,
  instrument_version text,
  event              text not null check (event in ('registered', 'submitted')),
  seq                int,
  participant_name   text not null,
  participant_email  text not null,
  profession         text,
  profession_other   text,
  years_experience   text,
  country            text,
  affiliation        text,   -- optional; added 2026-12-08
  estro_focus_group  text,   -- optional; added 2026-12-09 ('Other: <name>' when typed)
  registered_at      timestamptz,
  client_saved_at    timestamptz,
  responses          jsonb not null default '{}'::jsonb,  -- { "P1_Q1": { question, suggestions: [..up to 3], text, first_answered_at, last_answered_at } }
  pages_viewed       jsonb not null default '{}'::jsonb   -- { background, process, register, question: ISO time first viewed }
);

-- For a table created before affiliation was added:
alter table public.full_automation_responses add column if not exists affiliation text;
alter table public.full_automation_responses add column if not exists estro_focus_group text;

alter table public.full_automation_responses enable row level security;

-- Newer Supabase projects no longer grant table access to the API roles
-- automatically, so grant exactly what the page needs: INSERT only.
revoke all on public.full_automation_responses from anon, authenticated;
grant insert on public.full_automation_responses to anon;
grant select, insert, update, delete on public.full_automation_responses to service_role;

drop policy if exists "anon can insert" on public.full_automation_responses;
create policy "anon can insert" on public.full_automation_responses
  for insert to anon with check (true);

-- Latest submitted answer per participant (read this from the dashboard / service role).
create or replace view public.full_automation_phase1_latest
  with (security_invoker = true) as
select distinct on (participant_email)
  participant_email, participant_name, profession, profession_other,
  years_experience, country, created_at as submitted_at,
  responses -> 'P1_Q1' ->> 'text' as answer,
  affiliation,
  estro_focus_group
from public.full_automation_responses
where phase = 1 and event = 'submitted'
order by participant_email, created_at desc;

-- Everyone who registered, whether or not they have answered yet.
create or replace view public.full_automation_participants
  with (security_invoker = true) as
select distinct on (participant_email)
  participant_email, participant_name, profession, profession_other,
  years_experience, country, min(created_at) over (partition by participant_email) as first_registered_at,
  affiliation,
  estro_focus_group
from public.full_automation_responses
order by participant_email, created_at desc;

-- One row per Phase 1 suggestion (from each participant's latest submission),
-- ready for clustering into statements.
create or replace view public.full_automation_phase1_suggestions
  with (security_invoker = true) as
select l.participant_email, l.participant_name, l.profession, l.country, l.affiliation,
       s.ordinality as suggestion_no, s.value as suggestion, l.estro_focus_group
from (
  select distinct on (participant_email) *
  from public.full_automation_responses
  where phase = 1 and event = 'submitted'
  order by participant_email, created_at desc
) l
cross join lateral jsonb_array_elements_text(coalesce(l.responses -> 'P1_Q1' -> 'suggestions', '[]'::jsonb))
  with ordinality as s(value, ordinality);

revoke all on public.full_automation_phase1_suggestions from anon, authenticated;
grant select on public.full_automation_phase1_suggestions to service_role;

revoke all on public.full_automation_phase1_latest from anon, authenticated;
revoke all on public.full_automation_participants from anon, authenticated;
grant select on public.full_automation_phase1_latest, public.full_automation_participants to service_role;

-- Keep-alive function for the scheduled GitHub Action (also in supabase/keep_alive.sql).
create or replace function public.keep_alive()
returns int
language sql
stable
security invoker
set search_path = ''
as $$ select 1 $$;

revoke all on function public.keep_alive() from public, anon, authenticated;
grant execute on function public.keep_alive() to anon;
