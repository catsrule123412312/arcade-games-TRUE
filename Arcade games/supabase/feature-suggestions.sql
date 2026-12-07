create table if not exists public.arcade_feature_suggestions (
  id bigint generated always as identity primary key,
  suggestion_type text not null default 'feature' check (suggestion_type in ('feature', 'new_game')),
  game text not null check (char_length(game) between 1 and 40),
  proposed_game text not null default '' check (char_length(proposed_game) <= 80),
  idea text not null check (char_length(idea) between 10 and 1200),
  behavior text not null check (char_length(behavior) between 10 and 1200),
  reason text not null default '' check (char_length(reason) <= 800),
  extra text not null default '' check (char_length(extra) <= 800),
  created_at timestamptz not null default now()
);

alter table public.arcade_feature_suggestions
  add column if not exists suggestion_type text not null default 'feature'
    check (suggestion_type in ('feature', 'new_game')),
  add column if not exists proposed_game text not null default ''
    check (char_length(proposed_game) <= 80);

alter table public.arcade_feature_suggestions
  drop constraint if exists arcade_feature_suggestions_type_game_check;
alter table public.arcade_feature_suggestions
  add constraint arcade_feature_suggestions_type_game_check check (
    (suggestion_type = 'feature' and game in (
      'Arcade overall', 'Nuke Snake', 'Sky Ninja', 'Shardlock', 'Sporeling',
      'Tiny Kingdom', 'Magnetron', 'Last Light', 'Flipline', 'Ricochet', 'Ricochet Rush',
      'MOOGEN'
    ) and proposed_game = '')
    or
    (suggestion_type = 'new_game' and game = 'New game'
      and char_length(btrim(proposed_game)) between 1 and 80)
  );

alter table public.arcade_feature_suggestions enable row level security;
revoke all on public.arcade_feature_suggestions from public, anon, authenticated;
revoke insert (suggestion_type, game, proposed_game, idea, behavior, reason, extra)
  on public.arcade_feature_suggestions from public, anon, authenticated;
grant insert (suggestion_type, game, proposed_game, idea, behavior, reason, extra)
  on public.arcade_feature_suggestions to anon, authenticated;
grant select on public.arcade_feature_suggestions to authenticated;
grant all on public.arcade_feature_suggestions to service_role;

create or replace function public.is_arcade_developer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users
    where id = (select auth.uid())
      and email_confirmed_at is not null
      and lower(email) in (
        'ibaiminayalemonds@gmail.com',
        'mina2740@students.mrhschools.net'
      )
  );
$$;

revoke all on function public.is_arcade_developer() from public;
grant execute on function public.is_arcade_developer() to authenticated;

drop policy if exists arcade_feature_suggestions_submit on public.arcade_feature_suggestions;
create policy arcade_feature_suggestions_submit
  on public.arcade_feature_suggestions for insert to anon, authenticated
  with check (
    (suggestion_type = 'feature' and game in (
      'Arcade overall', 'Nuke Snake', 'Sky Ninja', 'Shardlock', 'Sporeling',
      'Tiny Kingdom', 'Magnetron', 'Last Light', 'Flipline', 'Ricochet', 'Ricochet Rush',
      'MOOGEN'
    ) and proposed_game = '')
    or
    (suggestion_type = 'new_game' and game = 'New game'
      and char_length(btrim(proposed_game)) between 1 and 80)
  );

drop policy if exists arcade_feature_suggestions_developer_read on public.arcade_feature_suggestions;
create policy arcade_feature_suggestions_developer_read
  on public.arcade_feature_suggestions for select to authenticated
  using (public.is_arcade_developer());

drop policy if exists arcade_feature_suggestions_developer_guard on public.arcade_feature_suggestions;
create policy arcade_feature_suggestions_developer_guard
  on public.arcade_feature_suggestions as restrictive for select to authenticated
  using (public.is_arcade_developer());
