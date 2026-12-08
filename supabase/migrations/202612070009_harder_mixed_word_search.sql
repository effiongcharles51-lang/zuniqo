-- Expand the existing attempt constraints while preserving older completed attempts.
alter table public.zuniqo_wordsearch_attempts
  drop constraint if exists zuniqo_wordsearch_attempts_grid_check,
  drop constraint if exists zuniqo_wordsearch_attempts_words_check,
  drop constraint if exists zuniqo_wordsearch_attempts_placements_check;

alter table public.zuniqo_wordsearch_attempts
  add constraint zuniqo_wordsearch_attempts_grid_check check (cardinality(grid) = 10) not valid,
  add constraint zuniqo_wordsearch_attempts_words_check check (cardinality(words) = 8) not valid,
  add constraint zuniqo_wordsearch_attempts_placements_check check (cardinality(placements) = 8) not valid;

-- Harder Word Search: 10x10 board, eight randomized words, eight possible directions.
-- The database generates and stores the exact coordinates; clients cannot invent placements.

create or replace function public.zuniqo_wordsearch_start_round()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_pool text[] := array[
    'ALGORITHM','DATABASE','COMPETE','PUZZLES','NETWORK','KEYBOARD',
    'FUNCTION','VARIABLE','LOGIC','REASON','CHALLENGE','STRATEGY',
    'PIXEL','VECTOR','MEMORY','PATTERN','CIPHER','EXPLORE'
  ];
  v_words text[];
  v_grid text[] := array[]::text[];
  v_cells text[] := array_fill(''::text, array[100]);
  v_placements text[] := array[]::text[];
  v_row integer;
  v_col integer;
  v_dr integer;
  v_dc integer;
  v_end_row integer;
  v_end_col integer;
  v_word text;
  v_i integer;
  v_j integer;
  v_try integer;
  v_ok boolean;
  v_pos integer;
  v_row_text text;
  v_attempt uuid;
begin
  if v_user is null then raise exception 'Sign in to start a ranked Word Search round.'; end if;

  select array_agg(word order by random()) into v_words
  from (select word from unnest(v_pool) as words(word) order by random() limit 8) picked;

  for v_i in 1..cardinality(v_words) loop
    v_word := v_words[v_i];
    v_ok := false;
    v_try := 0;
    while not v_ok and v_try < 500 loop
      v_try := v_try + 1;
      v_row := floor(random()*10)::integer + 1;
      v_col := floor(random()*10)::integer + 1;
      v_dr := floor(random()*3)::integer - 1;
      v_dc := floor(random()*3)::integer - 1;
      if v_dr = 0 and v_dc = 0 then continue; end if;
      v_end_row := v_row + (length(v_word)-1)*v_dr;
      v_end_col := v_col + (length(v_word)-1)*v_dc;
      if v_end_row < 1 or v_end_row > 10 or v_end_col < 1 or v_end_col > 10 then continue; end if;

      v_ok := true;
      for v_j in 1..length(v_word) loop
        v_pos := (v_row + (v_j-1)*v_dr - 1)*10 + (v_col + (v_j-1)*v_dc);
        if v_cells[v_pos] <> '' and v_cells[v_pos] <> substr(v_word, v_j, 1) then
          v_ok := false;
          exit;
        end if;
      end loop;

      if v_ok then
        for v_j in 1..length(v_word) loop
          v_pos := (v_row + (v_j-1)*v_dr - 1)*10 + (v_col + (v_j-1)*v_dc);
          v_cells[v_pos] := substr(v_word, v_j, 1);
        end loop;
        v_placements := array_append(v_placements,
          v_word || '|' || v_row || '|' || v_col || '|' || v_end_row || '|' || v_end_col);
      end if;
    end loop;
    if not v_ok then raise exception 'Could not generate a valid Word Search board. Please start another round.'; end if;
  end loop;

  for v_i in 1..100 loop
    if v_cells[v_i] = '' then
      v_cells[v_i] := substr('ABCDEFGHIJKLMNOPQRSTUVWXYZ', floor(random()*26)::integer + 1, 1);
    end if;
  end loop;

  for v_i in 1..10 loop
    select string_agg(v_cells[(v_i-1)*10 + col_no], '' order by col_no)
      into v_row_text
    from generate_series(1,10) as cols(col_no);
    v_grid := array_append(v_grid, v_row_text);
  end loop;

  insert into public.zuniqo_wordsearch_attempts(user_id, grid, words, placements)
  values(v_user, v_grid, v_words, v_placements)
  returning id into v_attempt;

  return jsonb_build_object('success', true, 'attempt_id', v_attempt,
    'grid', to_jsonb(v_grid), 'words', to_jsonb(v_words));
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
  v_xp := v_correct * 10;
  v_name := left(coalesce(nullif(trim(p_player_name), ''), 'Player'), 40);

  update public.zuniqo_wordsearch_attempts
  set status = 'completed', correct_words = v_correct, xp_awarded = v_xp, finished_at = now()
  where id = p_attempt_id;

  insert into public.competitive_player_stats(user_id, display_name, xp, wins, losses, matches_played)
  values(v_user, v_name, v_xp, case when v_correct = 8 then 1 else 0 end,
         case when v_correct < 8 then 1 else 0 end, 1)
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
  return jsonb_build_object('success', true, 'correct_words', v_correct, 'total_words', 8,
    'xp_awarded', v_xp, 'season_xp', coalesce(v_month_xp, 0));
end;
$$;

revoke all on function public.zuniqo_wordsearch_start_round() from public, anon;
grant execute on function public.zuniqo_wordsearch_start_round() to authenticated;
revoke all on function public.zuniqo_wordsearch_finish_round(uuid, text[], text) from public, anon;
grant execute on function public.zuniqo_wordsearch_finish_round(uuid, text[], text) to authenticated;
