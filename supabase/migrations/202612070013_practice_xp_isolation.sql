-- Separate practice Strategy Wars / friend Tic-Tac-Toe from ranked XP.
-- Apply after 202612070012_practice_friend_invites.sql.

alter table public.zuniqo_strategy_rooms
  add column if not exists match_mode text;

-- Existing rooms predate the mode flag and remain ranked for backward compatibility.
update public.zuniqo_strategy_rooms set match_mode = 'ranked' where match_mode is null;
update public.zuniqo_strategy_rooms r
set match_mode = 'practice'
from public.zuniqo_friend_invites i
where i.room_code = r.room_code
  and i.game_id = 'tictactoe'
  and i.status = 'accepted';
alter table public.zuniqo_strategy_rooms alter column match_mode set default 'practice';
alter table public.zuniqo_strategy_rooms alter column match_mode set not null;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'zuniqo_strategy_rooms_match_mode_check'
      and conrelid = 'public.zuniqo_strategy_rooms'::regclass
  ) then
    alter table public.zuniqo_strategy_rooms
      add constraint zuniqo_strategy_rooms_match_mode_check
      check (match_mode in ('practice','ranked'));
  end if;
end $$;

alter table public.zuniqo_strategy_rooms
  add column if not exists winner_uid uuid references auth.users(id) on delete set null,
  add column if not exists is_draw boolean not null default false,
  add column if not exists xp_awarded boolean not null default false;

-- The front end explicitly labels each newly created room.
drop function if exists public.zuniqo_strategy_create_room(text, text);
create function public.zuniqo_strategy_create_room(
  p_room_code text,
  p_host_name text default 'Player X',
  p_match_mode text default 'practice'
)
returns public.zuniqo_strategy_rooms
language plpgsql security definer set search_path = public, auth
as $$
declare v_room public.zuniqo_strategy_rooms;
begin
  if auth.uid() is null then raise exception 'Sign in to create a room.'; end if;
  if p_room_code !~ '^[A-HJ-NP-Z2-9]{6}$' then raise exception 'Invalid room code.'; end if;
  if p_match_mode not in ('practice','ranked') then raise exception 'Invalid room mode.'; end if;
  insert into public.zuniqo_strategy_rooms(room_code, host_uid, host_name, turn_uid, match_mode)
  values (p_room_code, auth.uid(), left(coalesce(nullif(trim(p_host_name), ''), 'Player X'), 40), auth.uid(), p_match_mode)
  returning * into v_room;
  return v_room;
end;
$$;
revoke all on function public.zuniqo_strategy_create_room(text, text, text) from public, anon;
grant execute on function public.zuniqo_strategy_create_room(text, text, text) to authenticated;

create or replace function public.zuniqo_strategy_make_move(p_room_code text, p_cell_index integer)
returns public.zuniqo_strategy_rooms
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_room public.zuniqo_strategy_rooms;
  v_mark text;
  v_next jsonb;
  v_won boolean := false;
  v_full boolean := true;
  v_line integer[];
  v_lines integer[][] := array[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  v_winner uuid;
  v_loser uuid;
  v_host_name text;
  v_guest_name text;
  i integer;
begin
  if auth.uid() is null then raise exception 'Sign in to play.'; end if;
  if p_cell_index is null or p_cell_index < 0 or p_cell_index > 8 then raise exception 'Invalid board position.'; end if;

  select * into v_room
  from public.zuniqo_strategy_rooms
  where room_code = upper(trim(p_room_code))
  for update;

  if not found then raise exception 'Room not found.'; end if;
  if v_room.status <> 'active' or auth.uid() not in (v_room.host_uid, v_room.guest_uid) then
    raise exception 'You are not an active player in this room.';
  end if;
  if v_room.turn_uid <> auth.uid() then raise exception 'It is not your turn.'; end if;
  if coalesce(v_room.board ->> p_cell_index::text, '') <> '' then raise exception 'That square is already taken.'; end if;

  v_mark := case when auth.uid() = v_room.host_uid then 'X' else 'O' end;
  v_next := jsonb_set(v_room.board, array[p_cell_index::text], to_jsonb(v_mark), true);

  foreach v_line slice 1 in array v_lines loop
    if v_next ->> v_line[1]::text = v_mark
       and v_next ->> v_line[2]::text = v_mark
       and v_next ->> v_line[3]::text = v_mark then
      v_won := true;
    end if;
  end loop;

  for i in 0..8 loop
    if coalesce(v_next ->> i::text, '') = '' then v_full := false; end if;
  end loop;

  v_winner := case when v_won then auth.uid() else null end;
  v_loser := case when v_won and auth.uid() = v_room.host_uid then v_room.guest_uid
                  when v_won then v_room.host_uid else null end;
  v_host_name := coalesce(nullif(trim(v_room.host_name), ''), 'Player');
  v_guest_name := coalesce(nullif(trim(v_room.guest_name), ''), 'Player');

  update public.zuniqo_strategy_rooms
  set board = v_next,
      turn_uid = case when v_won or v_full then turn_uid
                      else case when auth.uid() = host_uid then guest_uid else host_uid end end,
      status = case when v_won or v_full then 'completed' else status end,
      winner_uid = v_winner,
      is_draw = (v_full and not v_won),
      xp_awarded = (v_room.match_mode = 'ranked' and (v_won or v_full)),
      updated_at = now()
  where room_code = v_room.room_code
  returning * into v_room;

  if v_room.match_mode = 'ranked' and v_won then
    -- A room can only reach this block once because the row lock and active-status check
    -- prevent a second completion submission.
    insert into public.competitive_player_stats(user_id, display_name, xp, wins, losses, draws, matches_played)
    values (v_winner, case when v_winner = v_room.host_uid then v_host_name else v_guest_name end, 20, 1, 0, 0, 1)
    on conflict (user_id) do update set
      display_name = excluded.display_name,
      xp = coalesce(public.competitive_player_stats.xp, 0) + 20,
      wins = coalesce(public.competitive_player_stats.wins, 0) + 1,
      matches_played = coalesce(public.competitive_player_stats.matches_played, 0) + 1,
      updated_at = now();

    insert into public.competitive_player_stats(user_id, display_name, xp, wins, losses, draws, matches_played)
    values (v_loser, case when v_loser = v_room.host_uid then v_host_name else v_guest_name end, 1, 0, 1, 0, 1)
    on conflict (user_id) do update set
      display_name = excluded.display_name,
      xp = coalesce(public.competitive_player_stats.xp, 0) + 1,
      losses = coalesce(public.competitive_player_stats.losses, 0) + 1,
      matches_played = coalesce(public.competitive_player_stats.matches_played, 0) + 1,
      updated_at = now();
  elsif v_room.match_mode = 'ranked' and v_full and not v_won then
    insert into public.competitive_player_stats(user_id, display_name, xp, wins, losses, draws, matches_played)
    values
      (v_room.host_uid, v_host_name, 5, 0, 0, 1, 1),
      (v_room.guest_uid, v_guest_name, 5, 0, 0, 1, 1)
    on conflict (user_id) do update set
      xp = coalesce(public.competitive_player_stats.xp, 0) + 5,
      draws = coalesce(public.competitive_player_stats.draws, 0) + 1,
      matches_played = coalesce(public.competitive_player_stats.matches_played, 0) + 1,
      updated_at = now();
  end if;

  return v_room;
end;
$$;
revoke all on function public.zuniqo_strategy_make_move(text, integer) from public, anon;
grant execute on function public.zuniqo_strategy_make_move(text, integer) to authenticated;
