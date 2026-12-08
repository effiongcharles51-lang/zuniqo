-- Award completed Online Tap Arena points to the player's main ranked XP.
-- Practice scores never call this RPC. The attempt row lock prevents duplicate awards.
create or replace function public.zuniqo_tap_finish_round(
  p_attempt_id uuid,
  p_taps integer,
  p_player_name text default 'Player'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_attempt public.zuniqo_tap_attempts;
  v_points integer;
  v_total bigint;
  v_cooldown timestamptz;
  v_name text;
  v_ranked_xp bigint := 0;
begin
  if auth.uid() is null then
    raise exception 'Sign in to save an online score.';
  end if;
  if p_taps is null or p_taps < 0 or p_taps > 900 then
    raise exception 'Invalid tap count.';
  end if;

  select * into v_attempt
  from public.zuniqo_tap_attempts
  where id = p_attempt_id and player_id = auth.uid()
  for update;

  if not found then raise exception 'Tap Arena round not found.'; end if;
  if v_attempt.status <> 'active' then raise exception 'This round has already been submitted.'; end if;
  if now() < v_attempt.started_at + interval '13 seconds' then
    raise exception 'The 15-second round has not finished yet.';
  end if;
  if now() > v_attempt.started_at + interval '2 minutes' then
    raise exception 'This round expired. Start a new round.';
  end if;

  v_points := floor(p_taps / 2.0)::integer;
  v_cooldown := now() + interval '3 hours';
  v_name := left(coalesce(nullif(trim(p_player_name), ''), 'Player'), 40);

  update public.zuniqo_tap_attempts
  set completed_at = now(), taps = p_taps, points = v_points, status = 'completed'
  where id = p_attempt_id;

  insert into public.zuniqo_tap_player_stats(player_id, player_name, total_points, cooldown_until, updated_at)
  values (auth.uid(), v_name, v_points, v_cooldown, now())
  on conflict (player_id) do update set
    player_name = excluded.player_name,
    total_points = public.zuniqo_tap_player_stats.total_points + excluded.total_points,
    cooldown_until = excluded.cooldown_until,
    updated_at = now();

  -- The main Rank and Ranked XP Leaderboard read this table.
  -- Insert a basic stats row for a new competitive player if one does not exist.
  insert into public.competitive_player_stats (user_id, display_name, xp)
  values (auth.uid(), v_name, v_points)
  on conflict (user_id) do update set
    display_name = coalesce(nullif(excluded.display_name, ''), public.competitive_player_stats.display_name),
    xp = coalesce(public.competitive_player_stats.xp, 0) + excluded.xp;

  select total_points into v_total
  from public.zuniqo_tap_player_stats where player_id = auth.uid();
  select xp into v_ranked_xp
  from public.competitive_player_stats where user_id = auth.uid();

  return jsonb_build_object(
    'points_awarded', v_points,
    'total_points', v_total,
    'ranked_xp', v_ranked_xp,
    'cooldown_until', v_cooldown
  );
end;
$$;

revoke all on function public.zuniqo_tap_finish_round(uuid,integer,text) from public;
grant execute on function public.zuniqo_tap_finish_round(uuid,integer,text) to authenticated;
