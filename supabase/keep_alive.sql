-- Keep-alive ping for the free-tier project (see .github/workflows/supabase-keep-alive.yml).
-- Run once in Supabase > SQL Editor. It reads no study data: it only returns 1,
-- but calling it runs a real database query, which counts as activity.

create or replace function public.keep_alive()
returns int
language sql
stable
security invoker
set search_path = ''
as $$ select 1 $$;

revoke all on function public.keep_alive() from public, anon, authenticated;
grant execute on function public.keep_alive() to anon;
