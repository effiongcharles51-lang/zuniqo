-- 2048: server-replayed directional moves and deterministic server-owned tile spawns.

create table if not exists public.zuniqo_2048_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  initial_grid integer[] not null check (cardinality(initial_grid) = 16),
  spawn_positions integer[] not null,
  spawn_values integer[] not null,
  status text not null default 'active' check (status in ('active','completed')),
  verified_score integer not null default 0,
  xp_awarded integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists zuniqo_2048_attempts_user_idx
  on public.zuniqo_2048_attempts(user_id, started_at desc);

alter table public.zuniqo_2048_attempts enable row level security;
revoke all on public.zuniqo_2048_attempts from anon, authenticated;

create or replace function public.zuniqo_2048_start_round()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_grid integer[] := array_fill(0, array[16]);
  v_positions integer[] := array[]::integer[];
  v_values integer[] := array[]::integer[];
  v_first integer;
  v_second integer;
  v_attempt uuid;
  i integer;
begin
  if v_user is null then raise exception 'Sign in to start a ranked 2048 round.'; end if;
  v_first := floor(random()*16)::integer;
  v_second := floor(random()*15)::integer;
  if v_second >= v_first then v_second := v_second + 1; end if;
  v_grid[v_first+1] := 2;
  v_grid[v_second+1] := 2;
  for i in 1..200 loop
    v_positions := array_append(v_positions, floor(random()*16)::integer);
    v_values := array_append(v_values, case when random() < 0.1 then 4 else 2 end);
  end loop;

  insert into public.zuniqo_2048_attempts(user_id, initial_grid, spawn_positions, spawn_values)
  values(v_user, v_grid, v_positions, v_values)
  returning id into v_attempt;
  return jsonb_build_object('success', true, 'attempt_id', v_attempt,
    'grid', to_jsonb(v_grid), 'spawn_positions', to_jsonb(v_positions), 'spawn_values', to_jsonb(v_values));
end;
$$;

create or replace function public.zuniqo_2048_finish_round(
  p_attempt_id uuid,
  p_moves text[],
  p_player_name text default 'Player'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.zuniqo_2048_attempts%rowtype;
  v_grid integer[];
  v_indexes integer[];
  v_values integer[];
  v_merged integer[];
  v_direction text;
  v_changed boolean;
  v_line integer;
  v_k integer;
  v_i integer;
  v_idx integer;
  v_start integer;
  v_spawn integer;
  v_spawn_index integer := 1;
  v_score integer := 0;
  v_xp integer;
  v_name text;
  v_month_xp integer := 0;
  v_season uuid;
begin
  if v_user is null then raise exception 'Sign in first.'; end if;
  if p_attempt_id is null or p_moves is null or cardinality(p_moves) < 1 or cardinality(p_moves) > 200 then
    raise exception 'Submit your 2048 move sequence.';
  end if;
  select * into v_attempt from public.zuniqo_2048_attempts
  where id = p_attempt_id and user_id = v_user for update;
  if not found then raise exception '2048 attempt not found.'; end if;
  if v_attempt.status <> 'active' then raise exception 'This 2048 attempt is already closed.'; end if;
  if now() < v_attempt.started_at + interval '5 seconds' then raise exception 'Play the round before submitting.'; end if;
  if now() > v_attempt.started_at + interval '20 minutes' then raise exception 'This 2048 attempt expired.'; end if;

  v_grid := v_attempt.initial_grid;
  foreach v_direction in array p_moves loop
    if v_direction not in ('left','right','up','down') then raise exception 'Invalid 2048 move.'; end if;
    v_changed := false;
    for v_line in 1..4 loop
      v_indexes := array[]::integer[];
      for v_k in 1..4 loop
        if v_direction = 'left' then v_idx := (v_line-1)*4 + v_k;
        elsif v_direction = 'right' then v_idx := (v_line-1)*4 + (5-v_k);
        elsif v_direction = 'up' then v_idx := (v_k-1)*4 + v_line;
        else v_idx := (5-v_k)*4 + v_line;
        end if;
        v_indexes := array_append(v_indexes, v_idx);
      end loop;

      v_values := array[]::integer[];
      for v_k in 1..4 loop
        if v_grid[v_indexes[v_k]] <> 0 then v_values := array_append(v_values, v_grid[v_indexes[v_k]]); end if;
      end loop;

      v_merged := array[]::integer[];
      v_i := 1;
      while v_i <= cardinality(v_values) loop
        if v_i < cardinality(v_values) and v_values[v_i] = v_values[v_i+1] then
          v_merged := array_append(v_merged, v_values[v_i] * 2);
          v_score := v_score + (v_values[v_i] * 2);
          v_i := v_i + 2;
        else
          v_merged := array_append(v_merged, v_values[v_i]);
          v_i := v_i + 1;
        end if;
      end loop;
      while cardinality(v_merged) < 4 loop v_merged := array_append(v_merged, 0); end loop;

      for v_k in 1..4 loop
        if v_grid[v_indexes[v_k]] <> v_merged[v_k] then v_changed := true; end if;
        v_grid[v_indexes[v_k]] := v_merged[v_k];
      end loop;
    end loop;

    if v_changed then
      if v_spawn_index > cardinality(v_attempt.spawn_positions) then raise exception 'This 2048 round used more moves than the server challenge allows.'; end if;
      v_start := v_attempt.spawn_positions[v_spawn_index];
      v_spawn := 0;
      for v_k in 0..15 loop
        v_idx := ((v_start + v_k) % 16) + 1;
        if v_grid[v_idx] = 0 then
          v_grid[v_idx] := v_attempt.spawn_values[v_spawn_index];
          v_spawn := 1;
          exit;
        end if;
      end loop;
      if v_spawn = 1 then v_spawn_index := v_spawn_index + 1; end if;
    end if;
  end loop;

  v_xp := greatest(1, least(50, floor(v_score / 100.0)::integer));
  v_name := left(coalesce(nullif(trim(p_player_name), ''), 'Player'), 40);
  update public.zuniqo_2048_attempts
  set status = 'completed', verified_score = v_score, xp_awarded = v_xp, finished_at = now()
  where id = p_attempt_id;

  insert into public.competitive_player_stats(user_id, display_name, xp, wins, losses, matches_played)
  values(v_user, v_name, v_xp, case when v_score > 0 then 1 else 0 end,
         case when v_score = 0 then 1 else 0 end, 1)
  on conflict(user_id) do update set
    display_name = excluded.display_name,
    xp = coalesce(public.competitive_player_stats.xp, 0) + excluded.xp,
    wins = coalesce(public.competitive_player_stats.wins, 0) + excluded.wins,
    losses = coalesce(public.competitive_player_stats.losses, 0) + excluded.losses,
    matches_played = coalesce(public.competitive_player_stats.matches_played, 0) + 1,
    updated_at = now();

  v_season := public.zuniqo_ensure_current_competitive_season();
  select xp into v_month_xp from public.competitive_monthly_scores
  where season_id = v_season and user_id = v_user;
  return jsonb_build_object('success', true, 'verified_score', v_score,
    'xp_awarded', v_xp, 'season_xp', coalesce(v_month_xp, 0));
end;
$$;

revoke all on function public.zuniqo_2048_start_round() from public, anon;
grant execute on function public.zuniqo_2048_start_round() to authenticated;
revoke all on function public.zuniqo_2048_finish_round(uuid, text[], text) from public, anon;
grant execute on function public.zuniqo_2048_finish_round(uuid, text[], text) to authenticated;
