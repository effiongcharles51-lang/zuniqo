-- Server-verified Sudoku attempts. The server stores the solution and awards XP only on an exact solve.

create table if not exists public.zuniqo_sudoku_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  puzzle integer[] not null check (cardinality(puzzle) = 81),
  solution integer[] not null check (cardinality(solution) = 81),
  status text not null default 'active' check (status in ('active','completed')),
  xp_awarded integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists zuniqo_sudoku_attempts_user_idx
  on public.zuniqo_sudoku_attempts(user_id, started_at desc);

alter table public.zuniqo_sudoku_attempts enable row level security;
revoke all on public.zuniqo_sudoku_attempts from anon, authenticated;

create or replace function public.zuniqo_sudoku_start_round()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_solution integer[] := array[
    1,2,3,4,5,6,7,8,9,
    4,5,6,7,8,9,1,2,3,
    7,8,9,1,2,3,4,5,6,
    2,3,4,5,6,7,8,9,1,
    5,6,7,8,9,1,2,3,4,
    8,9,1,2,3,4,5,6,7,
    3,4,5,6,7,8,9,1,2,
    6,7,8,9,1,2,3,4,5,
    9,1,2,3,4,5,6,7,8
  ];
  v_puzzle integer[] := array[]::integer[];
  v_attempt uuid;
  i integer;
begin
  if v_user is null then raise exception 'Sign in to start a ranked Sudoku round.'; end if;
  for i in 1..81 loop
    if random() < 0.48 then v_puzzle := array_append(v_puzzle, 0);
    else v_puzzle := array_append(v_puzzle, v_solution[i]); end if;
  end loop;

  insert into public.zuniqo_sudoku_attempts(user_id, puzzle, solution)
  values(v_user, v_puzzle, v_solution)
  returning id into v_attempt;

  return jsonb_build_object('success', true, 'attempt_id', v_attempt, 'puzzle', to_jsonb(v_puzzle));
end;
$$;

create or replace function public.zuniqo_sudoku_finish_round(
  p_attempt_id uuid,
  p_grid integer[],
  p_player_name text default 'Player'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.zuniqo_sudoku_attempts%rowtype;
  v_correct boolean;
  v_name text;
  v_month_xp integer := 0;
  v_season uuid;
begin
  if v_user is null then raise exception 'Sign in first.'; end if;
  if p_attempt_id is null or p_grid is null or cardinality(p_grid) <> 81 then
    raise exception 'Submit the complete 9×9 Sudoku grid.';
  end if;
  if exists(select 1 from unnest(p_grid) as cells(value) where value < 1 or value > 9) then
    raise exception 'Every Sudoku cell must contain a number from 1 to 9.';
  end if;

  select * into v_attempt from public.zuniqo_sudoku_attempts
  where id = p_attempt_id and user_id = v_user for update;
  if not found then raise exception 'Sudoku attempt not found.'; end if;
  if v_attempt.status <> 'active' then raise exception 'This Sudoku attempt is already closed.'; end if;
  if now() < v_attempt.started_at + interval '15 seconds' then raise exception 'Complete the puzzle before submitting.'; end if;
  if now() > v_attempt.started_at + interval '20 minutes' then raise exception 'This Sudoku attempt expired.'; end if;

  v_correct := p_grid = v_attempt.solution;
  if not v_correct then
    return jsonb_build_object('success', false, 'correct', false, 'message', 'The grid is not solved yet. Check the rows, columns and boxes, then try again.');
  end if;

  v_name := left(coalesce(nullif(trim(p_player_name), ''), 'Player'), 40);
  update public.zuniqo_sudoku_attempts set status = 'completed', xp_awarded = 50, finished_at = now()
  where id = p_attempt_id;

  insert into public.competitive_player_stats(user_id, display_name, xp, wins, losses, matches_played)
  values(v_user, v_name, 50, 1, 0, 1)
  on conflict(user_id) do update set
    display_name = excluded.display_name,
    xp = coalesce(public.competitive_player_stats.xp, 0) + 50,
    wins = coalesce(public.competitive_player_stats.wins, 0) + 1,
    matches_played = coalesce(public.competitive_player_stats.matches_played, 0) + 1,
    updated_at = now();

  v_season := public.zuniqo_ensure_current_competitive_season();
  select xp into v_month_xp from public.competitive_monthly_scores
  where season_id = v_season and user_id = v_user;
  return jsonb_build_object('success', true, 'correct', true, 'xp_awarded', 50, 'season_xp', coalesce(v_month_xp, 0));
end;
$$;

revoke all on function public.zuniqo_sudoku_start_round() from public, anon;
grant execute on function public.zuniqo_sudoku_start_round() to authenticated;
revoke all on function public.zuniqo_sudoku_finish_round(uuid, integer[], text) from public, anon;
grant execute on function public.zuniqo_sudoku_finish_round(uuid, integer[], text) to authenticated;
