-- Tap Arena: authenticated 15-second rounds, per-player 3-hour cooldown,
-- persistent total points, and a leaderboard that rolls over every 3 hours.
create table if not exists public.zuniqo_tap_attempts (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  taps integer,
  points integer,
  cycle_start timestamptz not null,
  status text not null default 'active' check (status in ('active','completed')),
  created_at timestamptz not null default now()
);

create index if not exists zuniqo_tap_attempts_player_idx on public.zuniqo_tap_attempts(player_id, created_at desc);
create index if not exists zuniqo_tap_attempts_cycle_idx on public.zuniqo_tap_attempts(cycle_start, points desc) where status = 'completed';

create table if not exists public.zuniqo_tap_player_stats (
  player_id uuid primary key references auth.users(id) on delete cascade,
  player_name text not null default 'Player',
  total_points bigint not null default 0 check (total_points >= 0),
  cooldown_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.zuniqo_tap_attempts enable row level security;
alter table public.zuniqo_tap_player_stats enable row level security;
revoke all on public.zuniqo_tap_attempts from anon, authenticated;
revoke all on public.zuniqo_tap_player_stats from anon, authenticated;

create or replace function public.zuniqo_tap_player_status()
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare v_stats public.zuniqo_tap_player_stats;
begin
  if auth.uid() is null then raise exception 'Sign in to view Tap Arena status.'; end if;
  select * into v_stats from public.zuniqo_tap_player_stats where player_id = auth.uid();
  return jsonb_build_object('total_points', coalesce(v_stats.total_points, 0), 'cooldown_until', v_stats.cooldown_until);
end;
$$;

create or replace function public.zuniqo_tap_start_round()
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare v_stats public.zuniqo_tap_player_stats; v_attempt uuid; v_cycle timestamptz;
begin
  if auth.uid() is null then raise exception 'Sign in to play online.'; end if;
  insert into public.zuniqo_tap_player_stats(player_id) values (auth.uid()) on conflict (player_id) do nothing;
  select * into v_stats from public.zuniqo_tap_player_stats where player_id = auth.uid() for update;
  if v_stats.cooldown_until is not null and v_stats.cooldown_until > now() then
    raise exception 'Your online round is cooling down until %.', v_stats.cooldown_until;
  end if;
  if exists (select 1 from public.zuniqo_tap_attempts where player_id = auth.uid() and status = 'active' and started_at > now() - interval '2 minutes') then
    raise exception 'You already have an active Tap Arena round.';
  end if;
  v_cycle := to_timestamp(floor(extract(epoch from now()) / 10800) * 10800);
  insert into public.zuniqo_tap_attempts(player_id, cycle_start) values (auth.uid(), v_cycle) returning id into v_attempt;
  return jsonb_build_object('attempt_id', v_attempt, 'cycle_start', v_cycle);
end;
$$;

create or replace function public.zuniqo_tap_finish_round(p_attempt_id uuid, p_taps integer, p_player_name text default 'Player')
returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare v_attempt public.zuniqo_tap_attempts; v_points integer; v_total bigint; v_cooldown timestamptz; v_name text;
begin
  if auth.uid() is null then raise exception 'Sign in to save an online score.'; end if;
  if p_taps is null or p_taps < 0 or p_taps > 900 then raise exception 'Invalid tap count.'; end if;
  select * into v_attempt from public.zuniqo_tap_attempts where id = p_attempt_id and player_id = auth.uid() for update;
  if not found then raise exception 'Tap Arena round not found.'; end if;
  if v_attempt.status <> 'active' then raise exception 'This round has already been submitted.'; end if;
  if now() < v_attempt.started_at + interval '13 seconds' then raise exception 'The 15-second round has not finished yet.'; end if;
  if now() > v_attempt.started_at + interval '2 minutes' then raise exception 'This round expired. Start a new round.'; end if;
  v_points := floor(p_taps / 2.0)::integer;
  v_cooldown := now() + interval '3 hours';
  v_name := left(coalesce(nullif(trim(p_player_name), ''), 'Player'), 40);
  update public.zuniqo_tap_attempts set completed_at = now(), taps = p_taps, points = v_points, status = 'completed' where id = p_attempt_id;
  insert into public.zuniqo_tap_player_stats(player_id, player_name, total_points, cooldown_until, updated_at)
    values (auth.uid(), v_name, v_points, v_cooldown, now())
    on conflict (player_id) do update set player_name = excluded.player_name,
      total_points = public.zuniqo_tap_player_stats.total_points + excluded.total_points,
      cooldown_until = excluded.cooldown_until, updated_at = now();
  select total_points into v_total from public.zuniqo_tap_player_stats where player_id = auth.uid();
  return jsonb_build_object('points_awarded', v_points, 'total_points', v_total, 'cooldown_until', v_cooldown);
end;
$$;

create or replace function public.zuniqo_tap_leaderboard()
returns table(player_id uuid, player_name text, points bigint)
language sql security definer set search_path = public, auth
as $$
  select s.player_id, s.player_name, sum(a.points)::bigint as points
  from public.zuniqo_tap_attempts a
  join public.zuniqo_tap_player_stats s on s.player_id = a.player_id
  where a.status = 'completed'
    and a.cycle_start = to_timestamp(floor(extract(epoch from now()) / 10800) * 10800)
  group by s.player_id, s.player_name
  order by points desc, s.player_name asc
  limit 100;
$$;

revoke all on function public.zuniqo_tap_player_status() from public;
revoke all on function public.zuniqo_tap_start_round() from public;
revoke all on function public.zuniqo_tap_finish_round(uuid,integer,text) from public;
revoke all on function public.zuniqo_tap_leaderboard() from public;
grant execute on function public.zuniqo_tap_player_status() to authenticated;
grant execute on function public.zuniqo_tap_start_round() to authenticated;
grant execute on function public.zuniqo_tap_finish_round(uuid,integer,text) to authenticated;
grant execute on function public.zuniqo_tap_leaderboard() to authenticated;
