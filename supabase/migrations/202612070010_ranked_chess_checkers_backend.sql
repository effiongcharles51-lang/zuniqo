-- Ranked Chess + Checkers backend foundation for ZUNIQO.
-- Apply after the existing monthly competitive XP migration.

create table if not exists public.zuniqo_board_queue (
  user_id uuid primary key references auth.users(id) on delete cascade,
  game_id text not null check (game_id in ('chess','checkers')),
  display_name text not null default 'Player',
  queued_at timestamptz not null default now()
);
create index if not exists zuniqo_board_queue_game_time_idx
  on public.zuniqo_board_queue(game_id, queued_at);

create table if not exists public.zuniqo_board_matches (
  id uuid primary key default gen_random_uuid(),
  game_id text not null check (game_id in ('chess','checkers')),
  player1_id uuid not null references auth.users(id),
  player2_id uuid not null references auth.users(id),
  player1_name text not null default 'Player',
  player2_name text not null default 'Player',
  status text not null default 'active' check (status in ('active','completed')),
  current_turn_user_id uuid not null references auth.users(id),
  fen text,
  board_state jsonb,
  move_history jsonb not null default '[]'::jsonb,
  forced_piece jsonb,
  winner_id uuid references auth.users(id),
  is_draw boolean not null default false,
  result_type text,
  abandoned_by uuid references auth.users(id),
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint zuniqo_board_distinct_players check (player1_id <> player2_id),
  constraint zuniqo_board_winner_is_player check (winner_id is null or winner_id in (player1_id, player2_id))
);
create index if not exists zuniqo_board_matches_p1_idx on public.zuniqo_board_matches(player1_id, created_at desc);
create index if not exists zuniqo_board_matches_p2_idx on public.zuniqo_board_matches(player2_id, created_at desc);
create index if not exists zuniqo_board_matches_active_idx on public.zuniqo_board_matches(status, game_id, created_at desc);

create table if not exists public.zuniqo_board_match_awards (
  match_id uuid not null references public.zuniqo_board_matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  xp integer not null check (xp >= 0),
  result text not null check (result in ('win','loss','draw')),
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

alter table public.zuniqo_board_queue enable row level security;
alter table public.zuniqo_board_matches enable row level security;
alter table public.zuniqo_board_match_awards enable row level security;

drop policy if exists "Players can read their board queue row" on public.zuniqo_board_queue;
create policy "Players can read their board queue row" on public.zuniqo_board_queue
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "Players can read their board matches" on public.zuniqo_board_matches;
create policy "Players can read their board matches" on public.zuniqo_board_matches
  for select to authenticated using (auth.uid() in (player1_id, player2_id));
drop policy if exists "Players can read their board awards" on public.zuniqo_board_match_awards;
create policy "Players can read their board awards" on public.zuniqo_board_match_awards
  for select to authenticated using (user_id = auth.uid());

revoke insert, update, delete, truncate, references, trigger on public.zuniqo_board_queue from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.zuniqo_board_matches from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.zuniqo_board_match_awards from anon, authenticated;
grant select on public.zuniqo_board_queue, public.zuniqo_board_matches, public.zuniqo_board_match_awards to authenticated;

create or replace function public.zuniqo_board_join_queue(p_game_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_opponent uuid;
  v_opponent_name text;
  v_match_id uuid;
  v_fen text := 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  v_checkers jsonb := jsonb_build_object('board', '[ [null,"b",null,"b",null,"b",null,"b"], ["b",null,"b",null,"b",null,"b",null], [null,"b",null,"b",null,"b",null,"b"], [null,null,null,null,null,null,null,null], [null,null,null,null,null,null,null,null], ["r",null,"r",null,"r",null,"r",null], [null,"r",null,"r",null,"r",null,"r"], ["r",null,"r",null,"r",null,"r",null] ]'::jsonb, 'turn', 'r', 'halfmove', 0);
begin
  if v_uid is null then raise exception 'Sign in to find a ranked opponent.'; end if;
  if p_game_id not in ('chess','checkers') then raise exception 'Unsupported board game.'; end if;
  perform pg_advisory_xact_lock(hashtext('zuniqo_board_queue_' || p_game_id));

  select id into v_match_id from public.zuniqo_board_matches
  where status = 'active' and game_id = p_game_id and v_uid in (player1_id, player2_id)
  order by created_at desc limit 1;
  if v_match_id is not null then
    return jsonb_build_object('status','matched','match_id',v_match_id);
  end if;

  select coalesce(nullif(raw_user_meta_data->>'display_name',''), nullif(raw_user_meta_data->>'username',''), split_part(email,'@',1), 'Player')
  into v_name from auth.users where id = v_uid;
  delete from public.zuniqo_board_queue where queued_at < now() - interval '5 minutes';
  delete from public.zuniqo_board_queue where user_id = v_uid;

  select q.user_id, q.display_name into v_opponent, v_opponent_name
  from public.zuniqo_board_queue q
  where q.game_id = p_game_id and q.user_id <> v_uid
  order by q.queued_at
  limit 1 for update skip locked;

  if v_opponent is null then
    insert into public.zuniqo_board_queue(user_id, game_id, display_name)
    values (v_uid, p_game_id, coalesce(v_name,'Player'));
    return jsonb_build_object('status','waiting');
  end if;

  delete from public.zuniqo_board_queue where user_id in (v_uid, v_opponent);
  insert into public.zuniqo_board_matches(
    game_id, player1_id, player2_id, player1_name, player2_name,
    current_turn_user_id, fen, board_state
  ) values (
    p_game_id, v_opponent, v_uid, coalesce(v_opponent_name,'Player'), coalesce(v_name,'Player'),
    v_opponent, case when p_game_id = 'chess' then v_fen else null end,
    case when p_game_id = 'checkers' then v_checkers else null end
  ) returning id into v_match_id;

  return jsonb_build_object('status','matched','match_id',v_match_id);
end;
$function$;

create or replace function public.zuniqo_board_cancel_queue()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $function$
begin
  if auth.uid() is null then raise exception 'Sign in.'; end if;
  delete from public.zuniqo_board_queue where user_id = auth.uid();
  return jsonb_build_object('status','cancelled');
end;
$function$;

create or replace function public.zuniqo_board_queue_status(p_game_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $function$
declare v_uid uuid := auth.uid(); v_match_id uuid;
begin
  if v_uid is null then raise exception 'Sign in.'; end if;
  select id into v_match_id from public.zuniqo_board_matches
  where game_id = p_game_id and status = 'active' and v_uid in (player1_id, player2_id)
  order by created_at desc limit 1;
  if v_match_id is not null then return jsonb_build_object('status','matched','match_id',v_match_id); end if;
  if exists(select 1 from public.zuniqo_board_queue where user_id = v_uid and game_id = p_game_id)
    then return jsonb_build_object('status','waiting'); end if;
  return jsonb_build_object('status','idle');
end;
$function$;

-- Called only by the trusted Edge Function after it has validated and saved a terminal position.
-- The unique (match_id,user_id) key makes XP awards idempotent.
create or replace function public.zuniqo_award_board_match(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  m public.zuniqo_board_matches%rowtype;
  v_p1_xp integer; v_p2_xp integer;
  v_p1_result text; v_p2_result text;
  v_count integer := 0;
  v_inserted integer := 0;
begin
  select * into m from public.zuniqo_board_matches where id = p_match_id for update;
  if not found or m.status <> 'completed' then raise exception 'Completed match not found.'; end if;

  if m.is_draw then
    v_p1_xp := 5; v_p2_xp := 5; v_p1_result := 'draw'; v_p2_result := 'draw';
  elsif m.winner_id = m.player1_id then
    v_p1_xp := 20; v_p2_xp := 1; v_p1_result := 'win'; v_p2_result := 'loss';
  elsif m.winner_id = m.player2_id then
    v_p1_xp := 1; v_p2_xp := 20; v_p1_result := 'loss'; v_p2_result := 'win';
  else raise exception 'Completed match has no valid result.';
  end if;

  insert into public.zuniqo_board_match_awards(match_id,user_id,xp,result)
  values (m.id,m.player1_id,v_p1_xp,v_p1_result)
  on conflict (match_id,user_id) do nothing;
  get diagnostics v_inserted = row_count;
  v_count := v_count + v_inserted;
  if v_inserted = 1 then
    insert into public.competitive_player_stats(user_id,display_name,xp,rating,wins,losses,draws,matches_played)
    values (m.player1_id,m.player1_name,v_p1_xp,
      case when v_p1_result='win' then 1016 when v_p1_result='loss' then 988 else 1004 end,
      case when v_p1_result='win' then 1 else 0 end,
      case when v_p1_result='loss' then 1 else 0 end,
      case when v_p1_result='draw' then 1 else 0 end,1)
    on conflict (user_id) do update set
      display_name = excluded.display_name,
      xp = coalesce(competitive_player_stats.xp,0) + excluded.xp,
      rating = greatest(0,coalesce(competitive_player_stats.rating,1000) + case when excluded.wins=1 then 16 when excluded.losses=1 then -12 else 4 end),
      wins = coalesce(competitive_player_stats.wins,0) + excluded.wins,
      losses = coalesce(competitive_player_stats.losses,0) + excluded.losses,
      draws = coalesce(competitive_player_stats.draws,0) + excluded.draws,
      matches_played = coalesce(competitive_player_stats.matches_played,0) + 1,
      updated_at = now();
  end if;

  insert into public.zuniqo_board_match_awards(match_id,user_id,xp,result)
  values (m.id,m.player2_id,v_p2_xp,v_p2_result)
  on conflict (match_id,user_id) do nothing;
  get diagnostics v_inserted = row_count;
  v_count := v_count + v_inserted;
  if v_inserted = 1 then
    insert into public.competitive_player_stats(user_id,display_name,xp,rating,wins,losses,draws,matches_played)
    values (m.player2_id,m.player2_name,v_p2_xp,
      case when v_p2_result='win' then 1016 when v_p2_result='loss' then 988 else 1004 end,
      case when v_p2_result='win' then 1 else 0 end,
      case when v_p2_result='loss' then 1 else 0 end,
      case when v_p2_result='draw' then 1 else 0 end,1)
    on conflict (user_id) do update set
      display_name = excluded.display_name,
      xp = coalesce(competitive_player_stats.xp,0) + excluded.xp,
      rating = greatest(0,coalesce(competitive_player_stats.rating,1000) + case when excluded.wins=1 then 16 when excluded.losses=1 then -12 else 4 end),
      wins = coalesce(competitive_player_stats.wins,0) + excluded.wins,
      losses = coalesce(competitive_player_stats.losses,0) + excluded.losses,
      draws = coalesce(competitive_player_stats.draws,0) + excluded.draws,
      matches_played = coalesce(competitive_player_stats.matches_played,0) + 1,
      updated_at = now();
  end if;
  return jsonb_build_object('status','awarded','players_awarded',v_count);
end;
$function$;

revoke all on function public.zuniqo_board_join_queue(text) from public, anon;
revoke all on function public.zuniqo_board_cancel_queue() from public, anon;
revoke all on function public.zuniqo_board_queue_status(text) from public, anon;
revoke all on function public.zuniqo_award_board_match(uuid) from public, anon, authenticated;
grant execute on function public.zuniqo_board_join_queue(text) to authenticated;
grant execute on function public.zuniqo_board_cancel_queue() to authenticated;
grant execute on function public.zuniqo_board_queue_status(text) to authenticated;
grant execute on function public.zuniqo_award_board_match(uuid) to service_role;

-- Realtime is needed for live board updates. If publication is unavailable, enable it in Dashboard.
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='zuniqo_board_matches') then
    alter publication supabase_realtime add table public.zuniqo_board_matches;
  end if;
exception when insufficient_privilege then
  raise notice 'Enable zuniqo_board_matches in Supabase Realtime manually.';
end $$;
