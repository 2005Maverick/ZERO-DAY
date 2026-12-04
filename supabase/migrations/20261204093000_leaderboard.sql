-- Leaderboard and "how others did" (Feb user-flow screens 8 and 10).
-- Both read other users' results, which RLS forbids, so they are security definer
-- functions that return only:
--   * leaderboard(): users who OPTED IN (profiles.show_on_leaderboard), with their
--     display name and best results; nobody else appears.
--   * scenario_outcomes(): an anonymous aggregate (percentiles) over everyone's
--     completed sessions of one scenario, and nothing at all below 5 sessions,
--     so a single person's result can't be read off it.
-- Only sessions that reached the closing bell are ranked (an early END can't game it).
-- Written by Claude (2026-12-04).

alter table public.profiles add column show_on_leaderboard boolean not null default false;

-- Opt in or out (and set the name shown). Acts only for the caller.
create function public.set_leaderboard_opt_in(p_show boolean, p_display_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_name text := nullif(btrim(coalesce(p_display_name, '')), '');
begin
  if v_user is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if v_name is not null and char_length(v_name) > 40 then
    raise exception 'display name too long' using errcode = '22001';
  end if;
  insert into public.profiles (id, display_name, show_on_leaderboard)
    values (v_user, v_name, coalesce(p_show, false))
  on conflict (id) do update
    set show_on_leaderboard = coalesce(p_show, false),
        display_name = coalesce(v_name, public.profiles.display_name);
end;
$$;

-- Scored, full-day sessions as plain columns.
create view public.scored_sessions_v
with (security_invoker = true) as
select s.id, s.user_id, s.scenario_id, s.ended_at,
       (s.result -> 'financial' ->> 'returnPct')::numeric       as return_pct,
       (s.result ->> 'vsBuyAndHoldPts')::numeric                  as vs_hold_pts,
       (s.result -> 'behaviour' ->> 'disciplineScore')::numeric  as discipline
from public.sessions s
where s.status = 'completed'
  and s.result is not null
  and (s.result ->> 'reachedClose')::boolean is true;

create function public.leaderboard(p_scenario text default null, p_limit int default 50)
returns table (rank bigint, display_name text, is_me boolean, sessions bigint,
               best_vs_hold_pts numeric, best_return_pct numeric, avg_discipline numeric)
language sql
stable
security definer
set search_path = public
as $$
  with per_user as (
    select v.user_id,
           count(*)                         as sessions,
           max(v.vs_hold_pts)               as best_vs_hold_pts,
           max(v.return_pct)                as best_return_pct,
           round(avg(v.discipline), 0)      as avg_discipline
    from public.scored_sessions_v v
    join public.profiles p on p.id = v.user_id and p.show_on_leaderboard
    where p_scenario is null or v.scenario_id = p_scenario
    group by v.user_id
  )
  select rank() over (order by u.best_vs_hold_pts desc, u.avg_discipline desc nulls last),
         coalesce(p.display_name, 'Trader ' || left(md5(u.user_id::text), 4)),
         u.user_id = auth.uid(),
         u.sessions, u.best_vs_hold_pts, u.best_return_pct, u.avg_discipline
  from per_user u
  join public.profiles p on p.id = u.user_id
  order by 1, 2
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

create function public.scenario_outcomes(p_scenario text)
returns table (n bigint, p10 numeric, p25 numeric, p50 numeric, p75 numeric, p90 numeric,
               beat_hold_pct numeric, avg_discipline numeric)
language sql
stable
security definer
set search_path = public
as $$
  with v as (select * from public.scored_sessions_v where scenario_id = p_scenario),
       agg as (
         select count(*) as n,
                percentile_cont(0.10) within group (order by return_pct) as p10,
                percentile_cont(0.25) within group (order by return_pct) as p25,
                percentile_cont(0.50) within group (order by return_pct) as p50,
                percentile_cont(0.75) within group (order by return_pct) as p75,
                percentile_cont(0.90) within group (order by return_pct) as p90,
                100.0 * avg(case when vs_hold_pts > 0 then 1 else 0 end) as beat_hold_pct,
                avg(discipline) as avg_discipline
         from v)
  -- Below 5 sessions only the count is returned (k-anonymity).
  select n,
         case when n >= 5 then round(p10::numeric, 2) end, case when n >= 5 then round(p25::numeric, 2) end,
         case when n >= 5 then round(p50::numeric, 2) end, case when n >= 5 then round(p75::numeric, 2) end,
         case when n >= 5 then round(p90::numeric, 2) end, case when n >= 5 then round(beat_hold_pct, 1) end,
         case when n >= 5 then round(avg_discipline, 0) end
  from agg;
$$;

revoke all on function public.set_leaderboard_opt_in(boolean, text) from public, anon;
revoke all on function public.leaderboard(text, int) from public, anon;
revoke all on function public.scenario_outcomes(text) from public, anon;
grant execute on function public.set_leaderboard_opt_in(boolean, text) to authenticated;
grant execute on function public.leaderboard(text, int) to authenticated;
grant execute on function public.scenario_outcomes(text) to authenticated;
revoke all on public.scored_sessions_v from public, anon, authenticated;
