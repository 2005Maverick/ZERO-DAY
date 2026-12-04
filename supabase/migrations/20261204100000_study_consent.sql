-- Study consent and withdrawal (docs/STUDY.md "Ethics"; viva Q38/Q41).
-- profiles.consent_at already exists (v2_core). These two functions act only for
-- the caller:
--   give_study_consent(version)  → records when and to which consent text
--   withdraw_from_study(delete)  → clears consent; with delete = true, removes the
--                                  caller's sessions (and by cascade their action
--                                  log, decision events and agent traces).
-- Written by Claude (2026-12-04).

alter table public.profiles add column consent_version text check (char_length(consent_version) <= 32);

create function public.give_study_consent(p_version text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_now timestamptz := now();
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_version is null or char_length(p_version) not between 1 and 32 then
    raise exception 'consent version required' using errcode = '22023';
  end if;
  insert into public.profiles (id, consent_at, consent_version) values (v_user, v_now, p_version)
  on conflict (id) do update set consent_at = v_now, consent_version = p_version;
  return v_now;
end;
$$;

create function public.withdraw_from_study(p_delete_data boolean)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_deleted integer := 0;
begin
  if v_user is null then raise exception 'not signed in' using errcode = '42501'; end if;
  update public.profiles set consent_at = null, consent_version = null where id = v_user;
  if coalesce(p_delete_data, false) then
    delete from public.sessions where user_id = v_user;
    get diagnostics v_deleted = row_count;
  end if;
  return v_deleted;
end;
$$;

revoke all on function public.give_study_consent(text) from public, anon;
revoke all on function public.withdraw_from_study(boolean) from public, anon;
grant execute on function public.give_study_consent(text) to authenticated;
grant execute on function public.withdraw_from_study(boolean) to authenticated;
