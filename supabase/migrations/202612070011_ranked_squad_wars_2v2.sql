-- ZUNIQO Squad Wars: 2v2 server-counted team tap competition.
-- Each player taps during the same 15-second server-timed round.
-- The first two queued players form Team A; the next two form Team B.

create table if not exists public.zuniqo_squad_queue (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Player',
  queued_at timestamptz not null default now()
);
create index if not exists zuniqo_squad_queue_time_idx
  on public.zuniqo_squad_queue(queued_at);

create table if not exists public.zuniqo_squad_matches (
  id uuid primary key default gen_random_uuid(),
  player1_id uuid not null references auth.users(id),
  player2_id uuid not null references auth.users(id),
  player3_id uuid not null references auth.users(id),
  player4_id uuid not null references auth.users(id),
  player1_name text not null default 'Player',
  player2_name text not null default 'Player',
  player3_name text not null default 'Player',
  player4_name text not null default 'Player',
  status text not null default 'active' check (status in ('active','completed')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  tap_counts jsonb not null default '{}'::jsonb,
  last_tap_at jsonb not null default '{}'::jsonb,
  team1_score integer not null default 0 check (team1_score >= 0),
  team2_score integer not null default 0 check (team2_score >= 0),
  winner_team smallint check (winner_team in (1,2)),
  is_draw boolean not null default false,
  result_type text,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint zuniqo_squad_four_distinct_players check (
    player1_id <> player2_id and player1_id <> player3_id and player1_id <> player4_id
    and player2_id <> player3_id and player2_id <> player4_id and player3_id <> player4_id
  ),
  constraint zuniqo_squad_time_order check (ends_at > starts_at)
);
create index if not exists zuniqo_squad_matches_players_idx
  on public.zuniqo_squad_matches(player1_id, player2_id, player3_id, player4_id, created_at desc);
create index if not exists zuniqo_squad_matches_status_idx
  on public.zuniqo_squad_matches(status, ends_at);

create table if not exists public.zuniqo_squad_match_awards (
  match_id uuid not null references public.zuniqo_squad_matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  team_no smallint not null check (team_no in (1,2)),
  xp integer not null check (xp >= 0),
  result text not null check (result in ('win','loss','draw')),
  created_at timestamptz not null default now(),
  primary key (match_id, user_id)
);

alter table public.zuniqo_squad_queue enable row level security;
alter table public.zuniqo_squad_matches enable row level security;
alter table public.zuniqo_squad_match_awards enable row level security;

drop policy if exists "Players can read own Squad Wars queue row" on public.zuniqo_squad_queue;
create policy "Players can read own Squad Wars queue row"
  on public.zuniqo_squad_queue for select to authenticated using (user_id = auth.uid());
drop policy if exists "Squad players can read their matches" on public.zuniqo_squad_matches;
create policy "Squad players can read their matches"
  on public.zuniqo_squad_matches for select to authenticated
  using (auth.uid() in (player1_id, player2_id, player3_id, player4_id));
drop policy if exists "Players can read own Squad Wars awards" on public.zuniqo_squad_match_awards;
create policy "Players can read own Squad Wars awards"
  on public.zuniqo_squad_match_awards for select to authenticated using (user_id = auth.uid());

revoke insert, update, delete, truncate, references, trigger on public.zuniqo_squad_queue from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.zuniqo_squad_matches from anon, authenticated;
revoke insert, update, delete, truncate, references, trigger on public.zuniqo_squad_match_awards from anon, authenticated;
grant select on public.zuniqo_squad_queue, public.zuniqo_squad_matches, public.zuniqo_squad_match_awards to authenticated;

create or replace function public.zuniqo_squad_join_queue()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  v_uid uuid := auth.uid();
  v_name text;
  v_ids uuid[];
  v_names text[];
  v_row record;
  v_match_id uuid;
  v_match_end timestamptz;
  v_start timestamptz;
begin
  if v_uid is null then raise exception 'Sign in to join Squad Wars.'; end if;

  perform pg_advisory_xact_lock(hashtext('zuniqo_squad_wars_2v2_queue'));

  select id, ends_at into v_match_id, v_match_end
  from public.zuniqo_squad_matches
  where status = 'active' and v_uid in (player1_id, player2_id, player3_id, player4_id)
  order by created_at desc limit 1;
  if v_match_id is not null then
    if clock_timestamp() >= v_match_end then
      perform public.zuniqo_squad_finalize_match(v_match_id);
    end if;
    return jsonb_build_object('status','matched','match_id',v_match_id);
  end if;

  select coalesce(
    nullif(raw_user_meta_data->>'display_name',''),
    nullif(raw_user_meta_data->>'username',''),
    split_part(coalesce(email,''),'@',1),
    'Player'
  ) into v_name
  from auth.users where id = v_uid;

  delete from public.zuniqo_squad_queue where queued_at < now() - interval '5 minutes';
  delete from public.zuniqo_squad_queue where user_id = v_uid;
  insert into public.zuniqo_squad_queue(user_id, display_name)
  values (v_uid, coalesce(nullif(v_name,''),'Player'));

  v_ids := array[]::uuid[];
  v_names := array[]::text[];
  for v_row in
    select user_id, display_name
    from public.zuniqo_squad_queue
    order by queued_at
    limit 4
    for update
  loop
    v_ids := array_append(v_ids, v_row.user_id);
    v_names := array_append(v_names, v_row.display_name);
  end loop;

  if coalesce(array_length(v_ids,1),0) < 4 then
    return jsonb_build_object('status','waiting','players_found',coalesce(array_length(v_ids,1),0));
  end if;

  delete from public.zuniqo_squad_queue where user_id = any(v_ids);
  v_start := now() + interval '5 seconds';
  insert into public.zuniqo_squad_matches(
    player1_id, player2_id, player3_id, player4_id,
    player1_name, player2_name, player3_name, player4_name,
    starts_at, ends_at
  ) values (
    v_ids[1], v_ids[2], v_ids[3], v_ids[4],
    coalesce(v_names[1],'Player'), coalesce(v_names[2],'Player'),
    coalesce(v_names[3],'Player'), coalesce(v_names[4],'Player'),
    v_start, v_start + interval '15 seconds'
  ) returning id into v_match_id;

  return jsonb_build_object('status','matched','match_id',v_match_id);
end;
$function$;

create or replace function public.zuniqo_squad_queue_status()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  v_uid uuid := auth.uid();
  v_match_id uuid;
  v_match_end timestamptz;
  v_found integer;
begin
  if v_uid is null then raise exception 'Sign in.'; end if;
  select id, ends_at into v_match_id, v_match_end
  from public.zuniqo_squad_matches
  where status = 'active' and v_uid in (player1_id, player2_id, player3_id, player4_id)
  order by created_at desc limit 1;
  if v_match_id is not null then
    if clock_timestamp() >= v_match_end then
      perform public.zuniqo_squad_finalize_match(v_match_id);
    end if;
    return jsonb_build_object('status','matched','match_id',v_match_id);
  end if;
  select count(*) into v_found from public.zuniqo_squad_queue where user_id = v_uid;
  if v_found > 0 then return jsonb_build_object('status','waiting'); end if;
  return jsonb_build_object('status','idle');
end;
$function$;

create or replace function public.zuniqo_squad_cancel_queue()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $function$
begin
  if auth.uid() is null then raise exception 'Sign in.'; end if;
  delete from public.zuniqo_squad_queue where user_id = auth.uid();
  return jsonb_build_object('status','cancelled');
end;
$function$;

-- A tap is accepted only during the server-timed round and no faster than once per 150 ms per player.
create or replace function public.zuniqo_squad_register_tap(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  v_uid uuid := auth.uid();
  m public.zuniqo_squad_matches%rowtype;
  v_last timestamptz;
  v_count integer;
  v_now timestamptz;
  v_counts jsonb;
begin
  if v_uid is null then raise exception 'Sign in.'; end if;
  select * into m from public.zuniqo_squad_matches where id = p_match_id for update;
  if not found or m.status <> 'active' then raise exception 'Squad match is not active.'; end if;
  v_now := clock_timestamp();
  if v_uid not in (m.player1_id,m.player2_id,m.player3_id,m.player4_id) then raise exception 'You are not in this squad.'; end if;
  if v_now < m.starts_at then raise exception 'The round has not started yet.'; end if;
  if v_now >= m.ends_at then raise exception 'The round has ended.'; end if;

  v_last := nullif(m.last_tap_at->>v_uid::text,'')::timestamptz;
  if v_last is not null and v_now - v_last < interval '150 milliseconds' then
    raise exception 'Tap a little slower.';
  end if;

  v_count := coalesce((m.tap_counts->>v_uid::text)::integer,0) + 1;
  v_counts := jsonb_set(m.tap_counts, array[v_uid::text], to_jsonb(v_count), true);
  update public.zuniqo_squad_matches
  set tap_counts = v_counts,
      last_tap_at = jsonb_set(m.last_tap_at, array[v_uid::text], to_jsonb(v_now::text), true),
      updated_at = v_now,
      version = version + 1
  where id = p_match_id;

  return jsonb_build_object('status','accepted','your_taps',v_count,'tap_counts',v_counts);
end;
$function$;

create or replace function public.zuniqo_squad_finalize_match(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  v_uid uuid := auth.uid();
  m public.zuniqo_squad_matches%rowtype;
  v_t1 integer;
  v_t2 integer;
  v_winner smallint;
  v_draw boolean;
  v_player record;
  v_xp integer;
  v_result text;
  v_inserted integer;
  v_rating_delta integer;
begin
  if v_uid is null then raise exception 'Sign in.'; end if;
  select * into m from public.zuniqo_squad_matches where id = p_match_id for update;
  if not found then raise exception 'Squad match not found.'; end if;
  if v_uid not in (m.player1_id,m.player2_id,m.player3_id,m.player4_id) then raise exception 'You are not in this squad.'; end if;
  if m.status = 'completed' then
    return jsonb_build_object('status','completed','winner_team',m.winner_team,'is_draw',m.is_draw,'team1_score',m.team1_score,'team2_score',m.team2_score);
  end if;
  if clock_timestamp() < m.ends_at then raise exception 'The round is still running.'; end if;

  v_t1 := coalesce((m.tap_counts->>m.player1_id::text)::integer,0) + coalesce((m.tap_counts->>m.player2_id::text)::integer,0);
  v_t2 := coalesce((m.tap_counts->>m.player3_id::text)::integer,0) + coalesce((m.tap_counts->>m.player4_id::text)::integer,0);
  if v_t1 = 0 and v_t2 = 0 then
    update public.zuniqo_squad_matches
    set status='completed', team1_score=0, team2_score=0,
        winner_team=null, is_draw=false, result_type='no_contest',
        finished_at=clock_timestamp(), updated_at=clock_timestamp(), version=version+1
    where id=p_match_id;
    return jsonb_build_object('status','completed','result_type','no_contest','winner_team',null,'is_draw',false,'team1_score',0,'team2_score',0);
  end if;

  v_draw := v_t1 = v_t2;
  v_winner := case when v_draw then null when v_t1 > v_t2 then 1 else 2 end;

  update public.zuniqo_squad_matches
  set status='completed', team1_score=v_t1, team2_score=v_t2,
      winner_team=v_winner, is_draw=v_draw,
      result_type=case when v_draw then 'draw' else 'team_win' end,
      finished_at=clock_timestamp(), updated_at=clock_timestamp(), version=version+1
  where id=p_match_id;

  for v_player in
    select * from (values
      (m.player1_id,m.player1_name,1::smallint),
      (m.player2_id,m.player2_name,1::smallint),
      (m.player3_id,m.player3_name,2::smallint),
      (m.player4_id,m.player4_name,2::smallint)
    ) as p(user_id,display_name,team_no)
  loop
    if v_draw then v_xp:=5; v_result:='draw'; v_rating_delta:=4;
    elsif v_player.team_no=v_winner then v_xp:=20; v_result:='win'; v_rating_delta:=16;
    else v_xp:=1; v_result:='loss'; v_rating_delta:=-12;
    end if;

    insert into public.zuniqo_squad_match_awards(match_id,user_id,team_no,xp,result)
    values (m.id,v_player.user_id,v_player.team_no,v_xp,v_result)
    on conflict (match_id,user_id) do nothing;
    get diagnostics v_inserted = row_count;

    if v_inserted = 1 then
      insert into public.competitive_player_stats(user_id,display_name,xp,rating,wins,losses,draws,matches_played)
      values (
        v_player.user_id, coalesce(nullif(v_player.display_name,''),'Player'), v_xp,
        greatest(0,1000+v_rating_delta),
        case when v_result='win' then 1 else 0 end,
        case when v_result='loss' then 1 else 0 end,
        case when v_result='draw' then 1 else 0 end, 1
      )
      on conflict (user_id) do update set
        display_name=excluded.display_name,
        xp=coalesce(competitive_player_stats.xp,0)+excluded.xp,
        rating=greatest(0,coalesce(competitive_player_stats.rating,1000)+v_rating_delta),
        wins=coalesce(competitive_player_stats.wins,0)+excluded.wins,
        losses=coalesce(competitive_player_stats.losses,0)+excluded.losses,
        draws=coalesce(competitive_player_stats.draws,0)+excluded.draws,
        matches_played=coalesce(competitive_player_stats.matches_played,0)+1,
        updated_at=now();
    end if;
  end loop;

  return jsonb_build_object('status','completed','winner_team',v_winner,'is_draw',v_draw,'team1_score',v_t1,'team2_score',v_t2);
end;
$function$;

revoke all on function public.zuniqo_squad_join_queue() from public, anon;
revoke all on function public.zuniqo_squad_queue_status() from public, anon;
revoke all on function public.zuniqo_squad_cancel_queue() from public, anon;
revoke all on function public.zuniqo_squad_register_tap(uuid) from public, anon;
revoke all on function public.zuniqo_squad_finalize_match(uuid) from public, anon;
grant execute on function public.zuniqo_squad_join_queue() to authenticated;
grant execute on function public.zuniqo_squad_queue_status() to authenticated;
grant execute on function public.zuniqo_squad_cancel_queue() to authenticated;
grant execute on function public.zuniqo_squad_register_tap(uuid) to authenticated;
grant execute on function public.zuniqo_squad_finalize_match(uuid) to authenticated;
