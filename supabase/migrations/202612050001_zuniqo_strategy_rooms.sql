-- Supabase-backed online Strategy Wars rooms.
-- All room mutations go through authenticated SECURITY DEFINER RPCs.

create table if not exists public.zuniqo_strategy_rooms (
  room_code text primary key check (room_code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  host_uid uuid not null references auth.users(id) on delete cascade,
  guest_uid uuid references auth.users(id) on delete set null,
  host_name text not null default 'Player X',
  guest_name text not null default '',
  board jsonb not null default '{"0":"","1":"","2":"","3":"","4":"","5":"","6":"","7":"","8":""}'::jsonb,
  turn_uid uuid not null references auth.users(id) on delete cascade,
  status text not null default 'waiting' check (status in ('waiting','active','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint zuniqo_strategy_distinct_players check (guest_uid is null or guest_uid <> host_uid)
);

create index if not exists zuniqo_strategy_rooms_host_idx on public.zuniqo_strategy_rooms(host_uid);
create index if not exists zuniqo_strategy_rooms_guest_idx on public.zuniqo_strategy_rooms(guest_uid);

alter table public.zuniqo_strategy_rooms enable row level security;
drop policy if exists "Players can read their own strategy rooms" on public.zuniqo_strategy_rooms;
create policy "Players can read their own strategy rooms"
  on public.zuniqo_strategy_rooms for select to authenticated
  using (auth.uid() = host_uid or auth.uid() = guest_uid);

revoke insert, update, delete, truncate, references, trigger on public.zuniqo_strategy_rooms from anon, authenticated;
grant select on public.zuniqo_strategy_rooms to authenticated;

create or replace function public.zuniqo_strategy_create_room(p_room_code text, p_host_name text default 'Player X')
returns public.zuniqo_strategy_rooms
language plpgsql security definer set search_path = public, auth
as $$
declare v_room public.zuniqo_strategy_rooms;
begin
  if auth.uid() is null then raise exception 'Sign in to create a room.'; end if;
  if p_room_code !~ '^[A-HJ-NP-Z2-9]{6}$' then raise exception 'Invalid room code.'; end if;
  insert into public.zuniqo_strategy_rooms(room_code, host_uid, host_name, turn_uid)
  values (p_room_code, auth.uid(), left(coalesce(nullif(trim(p_host_name), ''), 'Player X'), 40), auth.uid())
  returning * into v_room;
  return v_room;
end;
$$;

create or replace function public.zuniqo_strategy_join_room(p_room_code text, p_guest_name text default 'Player O')
returns public.zuniqo_strategy_rooms
language plpgsql security definer set search_path = public, auth
as $$
declare v_room public.zuniqo_strategy_rooms;
begin
  if auth.uid() is null then raise exception 'Sign in to join a room.'; end if;
  select * into v_room from public.zuniqo_strategy_rooms where room_code = upper(trim(p_room_code)) for update;
  if not found then raise exception 'Room not found. Check the code.'; end if;
  if v_room.host_uid = auth.uid() then raise exception 'You created this room. Share the code with another player.'; end if;
  if v_room.status <> 'waiting' or v_room.guest_uid is not null then raise exception 'This room is already full or the match has started.'; end if;
  update public.zuniqo_strategy_rooms
    set guest_uid = auth.uid(), guest_name = left(coalesce(nullif(trim(p_guest_name), ''), 'Player O'), 40), status = 'active', updated_at = now()
    where room_code = v_room.room_code returning * into v_room;
  return v_room;
end;
$$;

create or replace function public.zuniqo_strategy_make_move(p_room_code text, p_cell_index integer)
returns public.zuniqo_strategy_rooms
language plpgsql security definer set search_path = public, auth
as $$
declare
  v_room public.zuniqo_strategy_rooms;
  v_mark text;
  v_next jsonb;
  v_won boolean := false;
  v_full boolean := true;
  v_line integer[];
  i integer;
  v_lines integer[][] := array[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
begin
  if auth.uid() is null then raise exception 'Sign in to play.'; end if;
  if p_cell_index < 0 or p_cell_index > 8 then raise exception 'Invalid board position.'; end if;
  select * into v_room from public.zuniqo_strategy_rooms where room_code = upper(trim(p_room_code)) for update;
  if not found then raise exception 'Room not found.'; end if;
  if v_room.status <> 'active' or auth.uid() not in (v_room.host_uid, v_room.guest_uid) then raise exception 'You are not an active player in this room.'; end if;
  if v_room.turn_uid <> auth.uid() then raise exception 'It is not your turn.'; end if;
  if coalesce(v_room.board ->> p_cell_index::text, '') <> '' then raise exception 'That square is already taken.'; end if;
  v_mark := case when auth.uid() = v_room.host_uid then 'X' else 'O' end;
  v_next := jsonb_set(v_room.board, array[p_cell_index::text], to_jsonb(v_mark), true);
  foreach v_line slice 1 in array v_lines loop
    if v_next ->> v_line[1]::text = v_mark and v_next ->> v_line[2]::text = v_mark and v_next ->> v_line[3]::text = v_mark then
      v_won := true;
    end if;
  end loop;
  for i in 0..8 loop
    if coalesce(v_next ->> i::text, '') = '' then v_full := false; end if;
  end loop;
  update public.zuniqo_strategy_rooms
    set board = v_next,
        turn_uid = case when v_won or v_full then turn_uid else case when auth.uid() = host_uid then guest_uid else host_uid end end,
        status = case when v_won or v_full then 'completed' else status end,
        updated_at = now()
    where room_code = v_room.room_code returning * into v_room;
  return v_room;
end;
$$;

revoke all on function public.zuniqo_strategy_create_room(text,text) from public;
revoke all on function public.zuniqo_strategy_join_room(text,text) from public;
revoke all on function public.zuniqo_strategy_make_move(text,integer) from public;
grant execute on function public.zuniqo_strategy_create_room(text,text) to authenticated;
grant execute on function public.zuniqo_strategy_join_room(text,text) to authenticated;
grant execute on function public.zuniqo_strategy_make_move(text,integer) to authenticated;

-- Enable row-change broadcasts for room participants. Safe to rerun.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'zuniqo_strategy_rooms'
  ) then
    alter publication supabase_realtime add table public.zuniqo_strategy_rooms;
  end if;
exception when undefined_object then
  raise notice 'supabase_realtime publication is unavailable; enable Realtime for zuniqo_strategy_rooms in the Supabase dashboard.';
end;
$$;
