-- Server-generated Word Masters rounds with server-verified answers and shared monthly XP.

create table if not exists public.zuniqo_word_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  words text[] not null check (cardinality(words) = 5),
  scrambled_words text[] not null check (cardinality(scrambled_words) = 5),
  status text not null default 'active' check (status in ('active','completed')),
  correct_answers integer not null default 0,
  xp_awarded integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists zuniqo_word_attempts_user_idx
  on public.zuniqo_word_attempts(user_id, started_at desc);

alter table public.zuniqo_word_attempts enable row level security;
revoke all on public.zuniqo_word_attempts from anon, authenticated;

create or replace function public.zuniqo_word_start_round()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_pool text[] := array[
    'PLANET','PUZZLE','REACT','GALAXY','VICTORY','STRATEGY','JOURNEY','NETWORK','CHALLENGE','DIAMOND',
    'MYSTERY','THUNDER','CAPTURE','PYTHON','BRIGHT','KINGDOM','COMPETE','FUTURE','POCKET','ORBITAL'
  ];
  v_words text[];
  v_scrambled text[] := array[]::text[];
  v_word text;
  v_scramble text;
  v_attempt uuid;
  i integer;
begin
  if v_user is null then raise exception 'Sign in to start a ranked Word Masters round.'; end if;
  select array_agg(word order by random()) into v_words
  from (select unnest(v_pool) as word order by random() limit 5) picked;

  for i in 1..5 loop
    v_word := v_words[i];
    select string_agg(ch, '' order by random()) into v_scramble
    from unnest(string_to_array(v_word, null)) as letters(ch);
    if v_scramble = v_word then
      v_scramble := substring(v_word from 2) || substring(v_word from 1 for 1);
    end if;
    v_scrambled := array_append(v_scrambled, v_scramble);
  end loop;

  insert into public.zuniqo_word_attempts(user_id, words, scrambled_words)
  values(v_user, v_words, v_scrambled)
  returning id into v_attempt;

  return jsonb_build_object('success', true, 'attempt_id', v_attempt, 'scrambled_words', to_jsonb(v_scrambled), 'total_words', 5);
end;
$$;

create or replace function public.zuniqo_word_finish_round(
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
  v_attempt public.zuniqo_word_attempts%rowtype;
  v_correct integer := 0;
  v_xp integer;
  v_name text;
  i integer;
  v_month_xp integer := 0;
  v_season uuid;
begin
  if v_user is null then raise exception 'Sign in first.'; end if;
  if p_attempt_id is null or p_answers is null or cardinality(p_answers) <> 5 then
    raise exception 'Submit all five Word Masters answers.';
  end if;

  select * into v_attempt
  from public.zuniqo_word_attempts
  where id = p_attempt_id and user_id = v_user
  for update;
  if not found then raise exception 'Word Masters attempt not found.'; end if;
  if v_attempt.status <> 'active' then raise exception 'This Word Masters attempt is already closed.'; end if;
  if now() < v_attempt.started_at + interval '8 seconds' then raise exception 'Complete the round before submitting.'; end if;
  if now() > v_attempt.started_at + interval '5 minutes' then raise exception 'This round expired. Start another.'; end if;

  for i in 1..5 loop
    if upper(trim(coalesce(p_answers[i], ''))) = v_attempt.words[i] then
      v_correct := v_correct + 1;
    end if;
  end loop;
  v_xp := greatest(1, v_correct * 10);
  v_name := left(coalesce(nullif(trim(p_player_name), ''), 'Player'), 40);

  update public.zuniqo_word_attempts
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

  return jsonb_build_object('success', true, 'correct_answers', v_correct, 'total_questions', 5,
    'xp_awarded', v_xp, 'season_xp', coalesce(v_month_xp, 0));
end;
$$;

revoke all on function public.zuniqo_word_start_round() from public, anon;
grant execute on function public.zuniqo_word_start_round() to authenticated;
revoke all on function public.zuniqo_word_finish_round(uuid, text[], text) from public, anon;
grant execute on function public.zuniqo_word_finish_round(uuid, text[], text) to authenticated;
