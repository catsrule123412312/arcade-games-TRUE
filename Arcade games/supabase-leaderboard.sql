create table if not exists public.arcade_scores (
  id bigint generated always as identity primary key,
  game_id text not null check (game_id in (
    'nuke-snake',
    'sky-ninja',
    'shardlock',
    'sporeling',
    'tiny-kingdom',
    'magnetron',
    'last-light',
    'flipline',
    'ricochet',
    'ricochet-rush',
    'moogen',
    'tuffborn'
  )),
  player_name text not null check (char_length(btrim(player_name)) between 1 and 20),
  score numeric not null check (score >= 0 and score <= 1000000000),
  score_label text not null check (char_length(score_label) <= 40),
  mode text not null default 'classic' check (mode = 'classic'),
  -- Browser submissions are untrusted. Only a server-side verifier should set this true.
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

-- Existing leaderboard rows predate server verification. Keep them for audit,
-- but do not expose or rank them as verified results.
alter table public.arcade_scores
  add column if not exists verified boolean not null default false,
  add column if not exists verification_hash text;

create unique index if not exists arcade_scores_verification_hash_idx
  on public.arcade_scores (verification_hash)
  where verification_hash is not null;

alter table public.arcade_scores
  drop constraint if exists arcade_scores_game_id_check;

alter table public.arcade_scores
  add constraint arcade_scores_game_id_check
  check (game_id in (
    'nuke-snake',
    'sky-ninja',
    'shardlock',
    'sporeling',
    'tiny-kingdom',
    'magnetron',
    'last-light',
    'flipline',
    'ricochet',
    'ricochet-rush',
    'moogen',
    'tuffborn'
  ));

alter table public.arcade_scores
  add column if not exists score_type text not null default 'score';

alter table public.arcade_scores
  add column if not exists verification_method text;

-- Older rows predate score_type. Recover MOOGEN and TUFFBORN tracks from the
-- labels emitted by their original clients.
update public.arcade_scores
set score_type = case
  when game_id = 'moogen' and score_label ilike 'Total money ·%' then 'total_money'
  when game_id = 'moogen' and score_label ilike 'Best cow ·%' then 'best_cow'
  when game_id = 'tuffborn' and score_label ilike 'Most money ·%' then 'most_money'
  when game_id = 'tuffborn' and score_label ilike '% sec · %' then 'best_lap_time'
  when game_id = 'tuffborn' and score_label ilike '% · rating %' then 'best_horse'
  when game_id = 'moogen' then 'total_money'
  when game_id = 'tuffborn' then 'most_money'
  else score_type
end
where score_type = 'score' and game_id in ('moogen', 'tuffborn');

alter table public.arcade_scores
  drop constraint if exists arcade_scores_verification_method_check;
alter table public.arcade_scores
  add constraint arcade_scores_verification_method_check
  check (verification_method is null or verification_method in ('replay', 'server_rules', 'legacy_schema'));

alter table public.arcade_scores
  drop constraint if exists arcade_scores_score_type_check;

alter table public.arcade_scores
  add constraint arcade_scores_score_type_check
  check (score_type in ('score', 'total_money', 'best_cow', 'best_horse', 'best_lap_time', 'most_money'));

alter table public.arcade_scores
  drop constraint if exists arcade_scores_game_score_type_check;
alter table public.arcade_scores
  add constraint arcade_scores_game_score_type_check
  check (
    (game_id = 'moogen' and score_type in ('total_money', 'best_cow'))
    or (game_id = 'tuffborn' and score_type in ('best_horse', 'best_lap_time', 'most_money'))
    or (game_id not in ('moogen', 'tuffborn') and score_type = 'score')
  ) not valid;

-- Preserve pre-verifier entries after checking their stored game, track, mode,
-- and game-specific numeric range. These are visibly tagged as legacy checked.
update public.arcade_scores
set verified = true, verification_method = 'legacy_schema'
where not verified and mode = 'classic'
  and (
    (game_id = 'nuke-snake' and score_type = 'score' and score <= 100000)
    or (game_id = 'sky-ninja' and score_type = 'score' and score <= 100000)
    or (game_id = 'shardlock' and score_type = 'score' and score <= 1000000)
    or (game_id = 'sporeling' and score_type = 'score' and score <= 100000000)
    or (game_id = 'tiny-kingdom' and score_type = 'score' and score <= 3600)
    or (game_id = 'magnetron' and score_type = 'score' and score <= 100000000)
    or (game_id = 'last-light' and score_type = 'score' and score <= 100000000)
    or (game_id = 'flipline' and score_type = 'score' and verification_hash is not null and score <= 100000000)
    or (game_id = 'ricochet' and score_type = 'score' and score <= 1000000)
    or (game_id = 'ricochet-rush' and score_type = 'score' and score <= 100000000)
    or (game_id = 'moogen' and score_type = 'total_money' and score <= 1000000000)
    or (game_id = 'moogen' and score_type = 'best_cow' and score <= 1000)
    or (game_id = 'tuffborn' and score_type = 'best_horse' and score <= 1000)
    or (game_id = 'tuffborn' and score_type = 'best_lap_time' and score <= 3600)
    or (game_id = 'tuffborn' and score_type = 'most_money' and score <= 1000000000)
  );

create index if not exists arcade_scores_recent_idx
  on public.arcade_scores (created_at desc);

create index if not exists arcade_scores_game_rank_idx
  on public.arcade_scores (game_id, score desc);

grant usage on schema public to anon, authenticated;
grant select on public.arcade_scores to anon, authenticated;
revoke insert, update, delete on public.arcade_scores from public, anon, authenticated;
revoke usage, select on sequence public.arcade_scores_id_seq from anon, authenticated;
grant insert on public.arcade_scores to service_role;
grant usage, select on sequence public.arcade_scores_id_seq to service_role;

alter table public.arcade_scores enable row level security;

drop policy if exists "Anyone can read arcade scores" on public.arcade_scores;
create policy "Anyone can read arcade scores"
  on public.arcade_scores
  for select
  to anon, authenticated
  using (verified);

drop policy if exists "Only verified arcade scores are visible" on public.arcade_scores;
create policy "Only verified arcade scores are visible"
  on public.arcade_scores
  as restrictive
  for select
  to anon, authenticated
  using (verified);

drop policy if exists "Anyone can submit arcade scores" on public.arcade_scores;

-- SPORELING has a separate table and used to write scores directly from its
-- browser client. Lock it down too when that optional table is present.
do $$
begin
  if to_regclass('public.sporeling_scores') is not null then
    execute 'alter table public.sporeling_scores add column if not exists verified boolean not null default false';
    execute 'revoke insert, update, delete on public.sporeling_scores from public, anon, authenticated';
    execute 'grant select on public.sporeling_scores to anon, authenticated';
    execute 'grant insert on public.sporeling_scores to service_role';
    execute 'alter table public.sporeling_scores enable row level security';
    execute 'drop policy if exists "Anyone can submit sporeling scores" on public.sporeling_scores';
    execute 'drop policy if exists "Only verified SPORELING scores are visible" on public.sporeling_scores';
    execute 'create policy "Only verified SPORELING scores are visible" on public.sporeling_scores as restrictive for select to anon, authenticated using (verified)';
  end if;
end $$;

create table if not exists public.arcade_player_saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  save_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(save_data) = 'object')
    check (pg_column_size(save_data) <= 2000000),
  updated_at timestamptz not null default now()
);

grant select, insert, update on public.arcade_player_saves to authenticated;

alter table public.arcade_player_saves enable row level security;

drop policy if exists "Players can read their own arcade saves"
  on public.arcade_player_saves;
create policy "Players can read their own arcade saves"
  on public.arcade_player_saves
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Players can create their own arcade saves"
  on public.arcade_player_saves;
create policy "Players can create their own arcade saves"
  on public.arcade_player_saves
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Players can update their own arcade saves"
  on public.arcade_player_saves;
create policy "Players can update their own arcade saves"
  on public.arcade_player_saves
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create table if not exists public.ricochet_community_puzzles (
  id uuid primary key default gen_random_uuid(),
  puzzle jsonb not null
    check (jsonb_typeof(puzzle) = 'object')
    check (char_length(btrim(puzzle->>'name')) between 1 and 80)
    check (pg_column_size(puzzle) <= 100000),
  solver_schedule jsonb not null
    check (case
      when jsonb_typeof(solver_schedule) = 'array'
        then jsonb_array_length(solver_schedule) <= 32767
      else false
    end),
  solver_steps smallint not null
    check (solver_steps between 0 and 32767)
    check (case
      when jsonb_typeof(solver_schedule) = 'array'
        then solver_steps = jsonb_array_length(solver_schedule)
      else false
    end),
  solver_verified boolean not null default true check (solver_verified),
  verification_type text not null default 'solver'
    check (verification_type in ('solver','player')),
  creator_name text not null default 'COMMUNITY PLAYER'
    check (char_length(btrim(creator_name)) between 1 and 20),
  created_at timestamptz not null default now()
);

create index if not exists ricochet_community_puzzles_recent_idx
  on public.ricochet_community_puzzles (created_at desc);

create index if not exists ricochet_community_puzzles_steps_idx
  on public.ricochet_community_puzzles (solver_steps);

-- Keep existing projects compatible if this table was created before all
-- community-puzzle columns were added.
alter table public.ricochet_community_puzzles
  add column if not exists puzzle jsonb,
  add column if not exists solver_schedule jsonb,
  add column if not exists solver_steps smallint,
  add column if not exists solver_verified boolean default true,
  add column if not exists verification_type text default 'solver',
  add column if not exists creator_name text default 'COMMUNITY PLAYER',
  add column if not exists created_at timestamptz default now();

-- Existing installations keep the table's original 8-click checks unless those
-- checks are replaced explicitly. Remove them and restore unconstrained
-- solver schedules (the client no longer imposes a maximum press count).
do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'ricochet_community_puzzles'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%solver%'
  loop
    execute format(
      'alter table public.ricochet_community_puzzles drop constraint %I',
      constraint_row.conname
    );
  end loop;
end $$;

alter table public.ricochet_community_puzzles
  add constraint ricochet_community_puzzles_schedule_array
  check (jsonb_typeof(solver_schedule) = 'array')
    not valid;
alter table public.ricochet_community_puzzles
  validate constraint ricochet_community_puzzles_schedule_array;

alter table public.ricochet_community_puzzles
  add constraint ricochet_community_puzzles_steps_check
  check (solver_steps between 0 and 32767);
alter table public.ricochet_community_puzzles
  add constraint ricochet_community_puzzles_schedule_match
  check (solver_steps = jsonb_array_length(solver_schedule));

grant select, insert on public.ricochet_community_puzzles to anon, authenticated;

alter table public.ricochet_community_puzzles enable row level security;

drop policy if exists "Anyone can read Ricochet community puzzles"
  on public.ricochet_community_puzzles;
create policy "Anyone can read Ricochet community puzzles"
  on public.ricochet_community_puzzles
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Anyone can publish Ricochet community puzzles"
  on public.ricochet_community_puzzles;
create policy "Anyone can publish Ricochet community puzzles"
  on public.ricochet_community_puzzles
  for insert
  to anon, authenticated
  with check (
    solver_verified
    and char_length(btrim(puzzle->>'name')) between 1 and 80
    and pg_column_size(puzzle) <= 100000
    and case
      when jsonb_typeof(solver_schedule) = 'array'
        then jsonb_array_length(solver_schedule) between 0 and 32767
          and solver_steps = jsonb_array_length(solver_schedule)
      else false
    end
    and char_length(btrim(creator_name)) between 1 and 20
  );

create table if not exists public.tuffborn_ratings (
  email text primary key check (char_length(btrim(email)) between 3 and 320),
  rating integer not null default 1500 check (rating between 100 and 4000),
  games_played integer not null default 0 check (games_played between 0 and 1000000),
  updated_at timestamptz not null default now()
);

grant select, insert, update on public.tuffborn_ratings to authenticated;

alter table public.tuffborn_ratings enable row level security;

drop policy if exists "Players can read their own TURFBORN rating"
  on public.tuffborn_ratings;
create policy "Players can read their own TURFBORN rating"
  on public.tuffborn_ratings
  for select
  to authenticated
  using (lower(email) = lower((select auth.jwt()->>'email')));

drop policy if exists "Players can create their own TURFBORN rating"
  on public.tuffborn_ratings;
create policy "Players can create their own TURFBORN rating"
  on public.tuffborn_ratings
  for insert
  to authenticated
  with check (lower(email) = lower((select auth.jwt()->>'email')));

drop policy if exists "Players can update their own TURFBORN rating"
  on public.tuffborn_ratings;
create policy "Players can update their own TURFBORN rating"
  on public.tuffborn_ratings
  for update
  to authenticated
  using (lower(email) = lower((select auth.jwt()->>'email')))
  with check (lower(email) = lower((select auth.jwt()->>'email')));
