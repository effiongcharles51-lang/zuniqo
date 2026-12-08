-- Randomized Word Search grids; the server verifies the selected word coordinates.

create table if not exists public.zuniqo_wordsearch_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  grid text[] not null check (cardinality(grid) = 7),
  words text[] not null check (cardinality(words) = 5),
  placements text[] not null check (cardinality(placements) = 5),
  status text not null default 'active' check (status in ('active','completed')),
  correct_words integer not null default 0,
  xp_awarded integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists zuniqo_wordsearch_attempts_user_idx
  on public.zuniqo_wordsearch_attempts(user_id, started_at desc);

alter table public.zuniqo_wordsearch_attempts enable row level security;
revoke all on public.zuniqo_wordsearch_attempts from anon, authenticated;

create or replace function public.zuniqo_wordsearch_start_round()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_words text[] := array['BRAIN','SCORE','LEVEL','GAMES','QUICK'];
  v_rows integer[];
  v_grid text[] := array[]::text[];
  v_cells text[] := array[]::text[];
  v_placements text[] := array[]::text[];
  v_row integer;
  v_col integer;
  v_word text;
  v_i integer;
  v_j integer;
  v_row_text text;
  v_attempt uuid;
begin
  if v_user is null then raise exception 'Sign in to start a ranked Word Search round.'; end if;
  select array_agg(row_no order by random()) into v_rows
  from (select row_no from generate_series(1,7) as rows(row_no) order by random() limit 5) picked;

  for v_i in 1..49 loop
    v_cells := array_append(v_cells, substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ', floor(random()*26)::integer + 1, 1));
  end loop;

  for v_i in 1..5 loop
    v_word := v_words[v_i];
    v_row := v_rows[v_i];
    v_col := floor(random()*3)::integer + 1;
    for v_j in 1..length(v_word) loop
      v_cells[(v_row-1)*7 + v_col + v_j - 1] := substr(v_word, v_j, 1);
    end loop;
    v_placements := array_append(v_placements, v_word || '|' || v_row || '|' || v_col || '|' || (v_col + length(v_word) - 1));
  end loop;

  for v_i in 1..7 loop
    select string_agg(v_cells[(v_i-1)*7 + col_no], '' order by col_no)
    into v_row_text from generate_series(1,7) as cols(col_no);
    v_grid := array_append(v_grid, v_row_text);
  end loop;

  insert into public.zuniqo_wordsearch_attempts(user_id, grid, words, placements)
  values(v_user, v_grid, v_words, v_placements)
  returning id into v_attempt;

  return jsonb_build_object('success', true, 'attempt_id', v_attempt, 'grid', to_jsonb(v_grid), 'words', to_jsonb(v_words));
end;
$$;

create or replace function public.zuniqo_wordsearch_finish_round(
  p_attempt_id uuid,
  p_found text[],
  p_player_name text default 'Player'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.zuniqo_wordsearch_attempts%rowtype;
  v_correct integer;
  v_xp integer;
  v_name text;
  v_month_xp integer := 0;
  v_season uuid;
begin
  if v_user is null then raise exception 'Sign in first.'; end if;
  if p_attempt_id is null or p_found is null then raise exception 'Submit your found words.'; end if;
  select * into v_attempt from public.zuniqo_wordsearch_attempts
  where id = p_attempt_id and user_id = v_user for update;
  if not found then raise exception 'Word Search attempt not found.'; end if;
  if v_attempt.status <> 'active' then raise exception 'This Word Search attempt is already closed.'; end if;
  if now() < v_attempt.started_at + interval '5 seconds' then raise exception 'Complete the puzzle before submitting.'; end if;
  if now() > v_attempt.started_at + interval '5 minutes' then raise exception 'This Word Search attempt expired.'; end if;

  select count(distinct submitted.key)::integer into v_correct
  from unnest(p_found) as submitted(key)
  where submitted.key = any(v_attempt.placements);
  v_xp := greatest(1, v_correct * 10);
  v_name := left(coalesce(nullif(trim(p_player_name), ''), 'Player'), 40);

  update public.zuniqo_wordsearch_attempts
  set status = 'completed', correct_words = v_correct, xp_awarded = v_xp, finished_at = now()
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
  return jsonb_build_object('success', true, 'correct_words', v_correct, 'total_words', 5,
    'xp_awarded', v_xp, 'season_xp', coalesce(v_month_xp, 0));
end;
$$;

revoke all on function public.zuniqo_wordsearch_start_round() from public, anon;
grant execute on function public.zuniqo_wordsearch_start_round() to authenticated;
revoke all on function public.zuniqo_wordsearch_finish_round(uuid, text[], text) from public, anon;
grant execute on function public.zuniqo_wordsearch_finish_round(uuid, text[], text) to authenticated;
