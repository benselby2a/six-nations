-- Six Nations Guesser: flexible scoring (per-season scoring extras, super matches and the Banker).
--
-- Run once in the Supabase SQL editor, AFTER usage_events_trim_migration.sql. Idempotent (safe to run again).
--
--   scoring_rules.extra_rules      jsonb, the season's optional scoring extras (margin and total tiers, narrow miss,
--                                  minority and streak bonuses, Joker multiplier / per-round limit / penalty, Banker,
--                                  round multipliers, tie-breakers, round-winner and Wooden Spoon prizes).
--                                  NULL means "none": the season scores exactly as before.
--   matches.points_multiplier      a per-fixture points multiplier ("super match"), 1 = normal.
--   user_banker_selections         each competitor's Banker picks (one per round, checked by the app), mirroring
--                                  user_joker_selections: anyone can read, a signed-in competitor writes only their
--                                  own rows, admins write any.
--
-- The app works before this has run (no extras, no super matches, no Banker); run it before switching any of them on.

alter table public.scoring_rules add column if not exists extra_rules jsonb;

alter table public.matches add column if not exists points_multiplier numeric(6,2) default 1;
update public.matches set points_multiplier = 1 where points_multiplier is null;
do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'matches_points_multiplier_positive') then
        alter table public.matches add constraint matches_points_multiplier_positive
            check (points_multiplier is null or (points_multiplier > 0 and points_multiplier <= 10));
    end if;
end $$;

create table if not exists public.user_banker_selections (
    id serial primary key,
    user_id integer not null references public.users(id) on delete cascade,
    match_id integer not null references public.matches(id) on delete cascade,
    created_at timestamptz default now(),
    unique (user_id, match_id)
);

alter table public.user_banker_selections enable row level security;

revoke all on public.user_banker_selections from anon, authenticated;
grant select on public.user_banker_selections to anon, authenticated;
grant insert, update, delete on public.user_banker_selections to authenticated;
grant usage, select on sequence public.user_banker_selections_id_seq to authenticated;

drop policy if exists bankers_select on public.user_banker_selections;
create policy bankers_select on public.user_banker_selections for select to anon, authenticated using (true);
drop policy if exists bankers_write on public.user_banker_selections;
create policy bankers_write on public.user_banker_selections for all to authenticated
    using (user_id = public.current_competitor_id() or public.is_admin())
    with check (user_id = public.current_competitor_id() or public.is_admin());
