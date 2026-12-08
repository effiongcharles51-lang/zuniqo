-- Memory Match: server-generated deck and server-replayed card selections.

create table if not exists public.zuniqo_memory_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  deck text[] not null check (cardinality(deck) = 16),
  status text not null default 'active' check (status in ('active','completed')),
  xp_awarded integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create index if not exists zuniqo_memory_attempts_user_idx
  on public.zuniqo_memory_attempts(user_id, started_at desc);

alter table public.zuniqo_memory_attempts enable row level security;
revoke all on public.zuniqo_memory_attempts from anon, authenticated;

create or replace function public.zuniqo_memory_start_round()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_symbols text[] := array['◆','●','▲','★','✦','⬟','♥','☀','◆','●','▲','★','✦','⬟','♥','☀'];
  v_deck text[];
  v_attempt uuid;
begin
  if v_user is null then raise exception 'Sign in to start a ranked Memory Match round.'; end if;
  select array_agg(symbol order by random()) into v_deck from unnest(v_symbols) as cards(symbol);
  insert into public.zuniqo_memory_attempts(user_id, deck) values(v_user, v_deck) returning id into v_attempt;
  return jsonb_build_object('success', true, 'attempt_id', v_attempt, 'deck', to_jsonb(v_deck));
end;
$$;

create or replace function public.zuniqo_memory_finish_round(
  p_attempt_id uuid,
  p_moves integer[],
  p_player_name text default 'Player'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_attempt public.zuniqo_memory_attempts%rowtype;
  v_matched boolean[] := array_fill(false, array[16]);
  v_a integer;
  v_b integer;
  v_pairs integer := 0;
  v_mismatches integer := 0;
  v_xp integer;
  v_name text;
  v_month_xp integer := 0;
  v_season uuid;
  i integer;
begin
  if v_user is null then raise exception 'Sign in first.'; end if;
  if p_attempt_id is null or p_moves is null or cardinality(p_moves) < 16 or cardinality(p_moves) > 300 or cardinality(p_moves) % 2 <> 0 then
    raise exception 'Submit the completed Memory Match move sequence.';
  end if;
  select * into v_attempt from public.zuniqo_memory_attempts
  where id = p_attempt_id and user_id = v_user for update;
  if not found then raise exception 'Memory Match attempt not found.'; end if;
  if v_attempt.status <> 'active' then raise exception 'This Memory Match attempt is already closed.'; end if;
  if now() < v_attempt.started_at + interval '10 seconds' then raise exception 'Complete the memory challenge before submitting.'; end if;
  if now() > v_attempt.started_at + interval '10 minutes' then raise exception 'This Memory Match attempt expired.'; end if;

  for i in 1..cardinality(p_moves) by 2 loop
    v_a := p_moves[i];
    v_b := p_moves[i+1];
    if v_pairs = 8 then raise exception 'The move sequence continued after all pairs were matched.'; end if;
    if v_a < 0 or v_a > 15 or v_b < 0 or v_b > 15 or v_a = v_b then raise exception 'Invalid card selection.'; end if;
    if v_matched[v_a+1] or v_matched[v_b+1] then raise exception 'A matched card cannot be selected again.'; end if;
    if v_attempt.deck[v_a+1] = v_attempt.deck[v_b+1] then
      v_matched[v_a+1] := true;
      v_matched[v_b+1] := true;
      v_pairs := v_pairs + 1;
    else
      v_mismatches := v_mismatches + 1;
    end if;
  end loop;
  if v_pairs <> 8 then raise exception 'The server could not verify all eight matching pairs.'; end if;

  v_xp := greatest(10, 100 - (v_mismatches * 5));
  v_name := left(coalesce(nullif(trim(p_player_name), ''), 'Player'), 40);
  update public.zuniqo_memory_attempts set status = 'completed', xp_awarded = v_xp, finished_at = now()
  where id = p_attempt_id;

  insert into public.competitive_player_stats(user_id, display_name, xp, wins, losses, matches_played)
  values(v_user, v_name, v_xp, 1, 0, 1)
  on conflict(user_id) do update set
    display_name = excluded.display_name,
    xp = coalesce(public.competitive_player_stats.xp, 0) + excluded.xp,
    wins = coalesce(public.competitive_player_stats.wins, 0) + 1,
    matches_played = coalesce(public.competitive_player_stats.matches_played, 0) + 1,
    updated_at = now();

  v_season := public.zuniqo_ensure_current_competitive_season();
  select xp into v_month_xp from public.competitive_monthly_scores
  where season_id = v_season and user_id = v_user;
  return jsonb_build_object('success', true, 'pairs', 8, 'mismatches', v_mismatches,
    'xp_awarded', v_xp, 'season_xp', coalesce(v_month_xp, 0));
end;
$$;

revoke all on function public.zuniqo_memory_start_round() from public, anon;
grant execute on function public.zuniqo_memory_start_round() to authenticated;
revoke all on function public.zuniqo_memory_finish_round(uuid, integer[], text) from public, anon;
grant execute on function public.zuniqo_memory_finish_round(uuid, integer[], text) to authenticated;
