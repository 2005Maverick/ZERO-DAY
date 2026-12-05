-- ADR-017: "Challenge my position" debates, stored like pipeline runs (3.6): the
-- full trace of every agent turn (model turns, tool calls and results, tokens),
-- written by the server alone, readable only by the user it belongs to, and
-- immutable. Also widens agent_runs.agent to the debate agents so a future
-- per-run table can use one vocabulary (lib/agents/types.ts AGENT_NAMES).
-- Written by Claude (2026-12-04).

alter table public.agent_runs drop constraint agent_runs_agent_check;
alter table public.agent_runs add constraint agent_runs_agent_check
  check (agent in ('monitor', 'research', 'coach', 'bull', 'bear', 'judge'));

create table public.debate_runs (
  id                uuid primary key,
  user_id           uuid not null references auth.users (id) on delete cascade,
  session_id        uuid not null references public.sessions (id) on delete cascade,
  action_seq        integer not null check (action_seq >= 0),
  scenario_id       text not null check (char_length(scenario_id) between 1 and 64),
  symbol            text not null check (char_length(symbol) between 1 and 20),
  sim_minute        integer not null check (sim_minute >= 0),
  rounds            integer not null check (rounds between 2 and 3),
  path              text not null,
  verdict           jsonb not null,
  trace             jsonb not null,
  prompt_tokens     integer not null default 0,
  completion_tokens integer not null default 0,
  latency_ms        integer not null default 0,
  created_at        timestamptz not null default now(),
  constraint debate_runs_path_check check (path in ('full', 'degraded', 'template'))
);
create index debate_runs_session_idx on public.debate_runs (session_id);

create trigger debate_runs_no_update before update on public.debate_runs
  for each row execute function public.forbid_update();

alter table public.debate_runs enable row level security;
revoke all on public.debate_runs from anon;

-- Read own; no insert/update/delete policy: only the service role writes.
create policy "debate_runs: read own" on public.debate_runs for select to authenticated
  using (user_id = (select auth.uid()));
