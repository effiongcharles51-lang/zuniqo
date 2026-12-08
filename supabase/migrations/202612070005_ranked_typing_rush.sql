-- Server-generated Typing Rush prompts and server-verified answers.

create table if not exists public.zuniqo_typing_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  prompts text[] not null check (cardinality(prompts) = 5),
  status text not null default 'active' check (status in ('active','completed')),
  correct_answers integer not null default 0,
  xp_awarded integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists zuniqo_typing_attempts_user_idx
  on public.zuniqo_typing_attempts(user_id, started_at desc);

alter table public.zuniqo_typing_attempts enable row level security;
revoke all on public.zuniqo_typing_attempts from anon, authenticated;

create or replace function public.zuniqo_typing_start_round()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_pool text[] := array[
    'practice makes progress',
    'think fast and stay focused',
    'every round is a new challenge',
    'play fair and improve your skills',
    'small steps create big results',
    'learn something new every day',
    'steady hands and a clear mind',
    'teamwork makes the challenge better',
    'accuracy matters more than rushing',
    'keep improving one round at a time'
  ];
  v_prompts text[];
  v_attempt uuid;
begin
  if v_user is null then raise exception 'Sign in to start a ranked Typing Rush round.'; end if;
  select array_agg(prompt order by random()) into v_prompts
  from (select unnest(v_pool) as prompt order by random() limit 5) picked;
  insert into public.zuniqo_typing_attempts(user_id, prompts)
  values(v_user, v_prompts)
  returning id into v_attempt;
  return jsonb_build_object('success', true, 'attempt_id', v_attempt, 'prompts', to_jsonb(v_prompts));
end;
$$;

create or replace function public.zuniqo_typing_finish_round(
  p_attempt_id uuid,
  p_answers text[],
  p_player_name text default 'Player'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.zuniqo_typing_attempts%rowtype;
  v_correct integer := 0;
  v_xp integer;
  v_name text;
  v_month_xp integer := 0;
  v_season uuid;
  i integer;
begin
  if v_user is null then raise exception 'Sign in first.'; end if;
  if p_attempt_id is null or p_answers is null or cardinality(p_answers) <> 5 then
    raise exception 'Submit all five Typing Rush responses.';
  end if;
  select * into v_attempt from public.zuniqo_typing_attempts
  where id = p_attempt_id and user_id = v_user for update;
  if not found then raise exception 'Typing Rush attempt not found.'; end if;
  if v_attempt.status <> 'active' then raise exception 'This Typing Rush attempt is already closed.'; end if;
  if now() < v_attempt.started_at + interval '3 seconds' then raise exception 'Complete the typing round before submitting.'; end if;
  if now() > v_attempt.started_at + interval '3 minutes' then raise exception 'This Typing Rush attempt expired.'; end if;

  for i in 1..5 loop
    if lower(trim(coalesce(p_answers[i], ''))) = lower(v_attempt.prompts[i]) then
      v_correct := v_correct + 1;
    end if;
  end loop;
  v_xp := greatest(1, v_correct * 10);
  v_name := left(coalesce(nullif(trim(p_player_name), ''), 'Player'), 40);
  update public.zuniqo_typing_attempts
  set status = 'completed', correct_answers = v_correct, xp_awarded = v_xp, finished_at = now()
  where id = p_attempt_id;

  insert into public.competitive_player_stats(user_id, display_name, xp, wins, losses, matches_played)
  values(v_user, v_name, v_xp, case when v_correct > 0 then 1 else 0 end,
         case when v_correct = 0 then 1 else 0 end, 1)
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
  return jsonb_build_object('success', true, 'correct_answers', v_correct, 'total_prompts', 5,
    'xp_awarded', v_xp, 'season_xp', coalesce(v_month_xp, 0));
end;
$$;

revoke all on function public.zuniqo_typing_start_round() from public, anon;
grant execute on function public.zuniqo_typing_start_round() to authenticated;
revoke all on function public.zuniqo_typing_finish_round(uuid, text[], text) from public, anon;
grant execute on function public.zuniqo_typing_finish_round(uuid, text[], text) to authenticated;
