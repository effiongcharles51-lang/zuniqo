-- ZUNIQO monthly competitive seasons + server-verified Brain Arena.
-- XP earned in competitive_player_stats is mirrored as a monthly delta.
create table if not exists public.competitive_monthly_seasons (
  id uuid primary key default gen_random_uuid(),
  season_month date not null unique,
  registration_opens_at date not null,
  registration_closes_at date not null,
  competition_opens_at date not null,
  competition_closes_at date not null,
  summary_opens_at date not null,
  season_status text not null default 'active' check (season_status in ('registration','active','summary','closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.competitive_monthly_scores (
  season_id uuid not null references public.competitive_monthly_seasons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default 'Player',
  xp integer not null default 0 check (xp >= 0),
  wins integer not null default 0,
  losses integer not null default 0,
  matches_played integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (season_id, user_id)
);
create index if not exists competitive_monthly_scores_rank_idx
  on public.competitive_monthly_scores(season_id, xp desc, wins desc, updated_at asc);

create or replace function public.zuniqo_ensure_current_competitive_season()
returns uuid language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  today_lagos date := (now() at time zone 'Africa/Lagos')::date;
  month_start date := date_trunc('month', now() at time zone 'Africa/Lagos')::date;
  season_uuid uuid;
  status_value text;
begin
  status_value := case
    when extract(day from today_lagos) between 1 and 4 then 'registration'
    when extract(day from today_lagos) between 5 and 27 then 'active'
    when extract(day from today_lagos) between 28 and 31 then 'summary'
    else 'closed' end;
  insert into public.competitive_monthly_seasons(
    season_month,registration_opens_at,registration_closes_at,
    competition_opens_at,competition_closes_at,summary_opens_at,season_status
  )
  values(month_start,month_start,month_start+3,month_start+4,month_start+26,month_start+27,status_value)
  on conflict(season_month) do update set season_status=excluded.season_status
  returning id into season_uuid;
  return season_uuid;
end;
$$;

create or replace function public.zuniqo_mirror_monthly_competitive_xp()
returns trigger language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare
  season_uuid uuid;
  delta_xp integer;
  delta_wins integer;
  delta_losses integer;
  delta_matches integer;
  player_name text;
begin
  season_uuid := public.zuniqo_ensure_current_competitive_season();
  if TG_OP = 'INSERT' then
    delta_xp := greatest(0, coalesce(NEW.xp,0));
    delta_wins := greatest(0, coalesce(NEW.wins,0));
    delta_losses := greatest(0, coalesce(NEW.losses,0));
    delta_matches := greatest(0, coalesce(NEW.matches_played,0));
  else
    delta_xp := greatest(0, coalesce(NEW.xp,0) - coalesce(OLD.xp,0));
    delta_wins := greatest(0, coalesce(NEW.wins,0) - coalesce(OLD.wins,0));
    delta_losses := greatest(0, coalesce(NEW.losses,0) - coalesce(OLD.losses,0));
    delta_matches := greatest(0, coalesce(NEW.matches_played,0) - coalesce(OLD.matches_played,0));
  end if;
  if delta_xp = 0 and delta_wins = 0 and delta_losses = 0 and delta_matches = 0 then return NEW; end if;
  player_name := coalesce(nullif(trim(NEW.display_name),''),'Player');
  insert into public.competitive_monthly_scores(season_id,user_id,display_name,xp,wins,losses,matches_played)
  values(season_uuid,NEW.user_id,player_name,delta_xp,delta_wins,delta_losses,delta_matches)
  on conflict(season_id,user_id) do update set
    display_name=excluded.display_name,
    xp=public.competitive_monthly_scores.xp + excluded.xp,
    wins=public.competitive_monthly_scores.wins + excluded.wins,
    losses=public.competitive_monthly_scores.losses + excluded.losses,
    matches_played=public.competitive_monthly_scores.matches_played + excluded.matches_played,
    updated_at=now();
  return NEW;
end;
$$;

drop trigger if exists zuniqo_monthly_xp_mirror on public.competitive_player_stats;
create trigger zuniqo_monthly_xp_mirror
after insert or update of xp on public.competitive_player_stats
for each row execute function public.zuniqo_mirror_monthly_competitive_xp();

create table if not exists public.zuniqo_brain_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  level integer not null check(level between 1 and 10),
  sequence integer[] not null,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  is_correct boolean,
  xp_awarded integer not null default 0,
  status text not null default 'active' check(status in ('active','completed'))
);
create index if not exists zuniqo_brain_attempts_user_idx
  on public.zuniqo_brain_attempts(user_id, started_at desc);
alter table public.competitive_monthly_seasons enable row level security;
alter table public.competitive_monthly_scores enable row level security;
alter table public.zuniqo_brain_attempts enable row level security;
revoke all on public.competitive_monthly_seasons from anon, authenticated;
revoke all on public.competitive_monthly_scores from anon, authenticated;
revoke all on public.zuniqo_brain_attempts from anon, authenticated;

create or replace function public.zuniqo_brain_start_round(p_level integer default 1)
returns jsonb language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare
  uid uuid := auth.uid();
  safe_level integer := greatest(1,least(coalesce(p_level,1),10));
  seq integer[];
  attempt uuid;
begin
  if uid is null then raise exception 'Sign in to play Competitive Brain Arena.'; end if;
  if exists(select 1 from public.zuniqo_brain_attempts where user_id=uid and status='active' and started_at > now()-interval '5 minutes') then
    raise exception 'You already have an active Brain Arena round.';
  end if;
  select array_agg(floor(random()*4)::integer order by n)
    into seq from generate_series(1,least(4+safe_level,14)) n;
  insert into public.zuniqo_brain_attempts(user_id,level,sequence)
    values(uid,safe_level,seq) returning id into attempt;
  return jsonb_build_object('attempt_id',attempt,'sequence',seq,'level',safe_level);
end;
$$;

create or replace function public.zuniqo_brain_finish_round(
  p_attempt_id uuid, p_input integer[], p_player_name text default 'Player'
)
returns jsonb language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare
  uid uuid := auth.uid();
  attempt_row public.zuniqo_brain_attempts%rowtype;
  is_right boolean;
  award integer := 0;
  player_name text;
  month_xp integer := 0;
  season_uuid uuid;
begin
  if uid is null then raise exception 'Sign in to submit your Brain Arena result.'; end if;
  select * into attempt_row from public.zuniqo_brain_attempts
    where id=p_attempt_id and user_id=uid for update;
  if not found then raise exception 'Brain Arena attempt not found.'; end if;
  if attempt_row.status <> 'active' then raise exception 'This Brain Arena attempt was already submitted.'; end if;
  if now() < attempt_row.started_at + interval '2 seconds' then raise exception 'Please complete the sequence before submitting.'; end if;
  if now() > attempt_row.started_at + interval '5 minutes' then raise exception 'This attempt expired. Start a new round.'; end if;
  if p_input is null or cardinality(p_input) <> cardinality(attempt_row.sequence) then
    raise exception 'The submitted sequence is incomplete.';
  end if;
  if exists(select 1 from unnest(p_input) as vals(symbol) where symbol < 0 or symbol > 3) then raise exception 'Invalid symbol in sequence.'; end if;
  is_right := p_input = attempt_row.sequence;
  award := case when is_right then attempt_row.level * 10 else 1 end;
  update public.zuniqo_brain_attempts set status='completed',completed_at=now(),is_correct=is_right,xp_awarded=award
    where id=p_attempt_id;
  player_name := left(coalesce(nullif(trim(p_player_name),''),'Player'),40);
  insert into public.competitive_player_stats(user_id,display_name,xp,wins,losses,matches_played)
  values(uid,player_name,award,case when is_right then 1 else 0 end,case when is_right then 0 else 1 end,1)
  on conflict(user_id) do update set
    display_name=excluded.display_name,
    xp=public.competitive_player_stats.xp + excluded.xp,
    wins=public.competitive_player_stats.wins + excluded.wins,
    losses=public.competitive_player_stats.losses + excluded.losses,
    matches_played=public.competitive_player_stats.matches_played + 1,
    updated_at=now();
  season_uuid := public.zuniqo_ensure_current_competitive_season();
  select xp into month_xp from public.competitive_monthly_scores
    where season_id=season_uuid and user_id=uid;
  return jsonb_build_object('correct',is_right,'xp_awarded',award,'season_xp',coalesce(month_xp,0),'level',attempt_row.level);
end;
$$;

create or replace function public.zuniqo_get_monthly_competitive_leaderboard(p_limit integer default 100)
returns table(rank bigint,user_id uuid,display_name text,xp integer,wins integer,losses integer,matches_played integer)
language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare season_uuid uuid;
begin
  if auth.uid() is null then raise exception 'Sign in to view the monthly leaderboard.'; end if;
  season_uuid := public.zuniqo_ensure_current_competitive_season();
  return query
  select row_number() over(order by s.xp desc,s.wins desc,s.matches_played asc,s.updated_at asc),
         s.user_id,s.display_name,s.xp,s.wins,s.losses,s.matches_played
  from public.competitive_monthly_scores s
  where s.season_id=season_uuid
  order by s.xp desc,s.wins desc,s.matches_played asc,s.updated_at asc
  limit greatest(1,least(coalesce(p_limit,100),100));
end;
$$;

create or replace function public.zuniqo_get_my_monthly_competitive_status()
returns jsonb language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare season_uuid uuid; season_month_value date; my_score public.competitive_monthly_scores%rowtype; my_rank bigint;
begin
  if auth.uid() is null then raise exception 'Sign in to view your rank.'; end if;
  season_uuid := public.zuniqo_ensure_current_competitive_season();
  select season_month into season_month_value from public.competitive_monthly_seasons where id=season_uuid;
  select * into my_score from public.competitive_monthly_scores where season_id=season_uuid and user_id=auth.uid();
  select ranked.rank into my_rank from (
    select user_id,row_number() over(order by xp desc,wins desc,matches_played asc,updated_at asc) as rank
    from public.competitive_monthly_scores where season_id=season_uuid
  ) ranked where ranked.user_id=auth.uid();
  return jsonb_build_object('season_month',season_month_value,'xp',coalesce(my_score.xp,0),
    'wins',coalesce(my_score.wins,0),'losses',coalesce(my_score.losses,0),
    'matches_played',coalesce(my_score.matches_played,0),'rank',my_rank);
end;
$$;

revoke all on function public.zuniqo_ensure_current_competitive_season() from public,anon,authenticated;
grant execute on function public.zuniqo_ensure_current_competitive_season() to authenticated;
revoke all on function public.zuniqo_mirror_monthly_competitive_xp() from public,anon,authenticated;
revoke all on function public.zuniqo_brain_start_round(integer) from public,anon;
grant execute on function public.zuniqo_brain_start_round(integer) to authenticated;
revoke all on function public.zuniqo_brain_finish_round(uuid,integer[],text) from public,anon;
grant execute on function public.zuniqo_brain_finish_round(uuid,integer[],text) to authenticated;
revoke all on function public.zuniqo_get_monthly_competitive_leaderboard(integer) from public,anon;
grant execute on function public.zuniqo_get_monthly_competitive_leaderboard(integer) to authenticated;
revoke all on function public.zuniqo_get_my_monthly_competitive_status() from public,anon;
grant execute on function public.zuniqo_get_my_monthly_competitive_status() to authenticated;

