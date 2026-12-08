-- ZUNIQO practice friend invitations and in-app notifications.
-- Practice board matches are isolated from ranked XP.

alter table public.zuniqo_board_matches
  add column if not exists match_mode text not null default 'ranked'
  check (match_mode in ('ranked','practice'));

create table if not exists public.zuniqo_friend_invites (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  game_id text not null check (game_id in ('chess','checkers','tictactoe')),
  status text not null default 'pending' check (status in ('pending','accepted','declined','cancelled','expired')),
  room_code text,
  board_match_id uuid references public.zuniqo_board_matches(id) on delete set null,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  expires_at timestamptz not null default now() + interval '15 minutes',
  constraint zuniqo_friend_invite_not_self check (sender_id <> recipient_id)
);
create index if not exists zuniqo_friend_invites_recipient_idx
  on public.zuniqo_friend_invites(recipient_id, status, created_at desc);
create index if not exists zuniqo_friend_invites_sender_idx
  on public.zuniqo_friend_invites(sender_id, created_at desc);

alter table public.zuniqo_friend_invites enable row level security;
drop policy if exists "Players can read their own friend invitations" on public.zuniqo_friend_invites;
create policy "Players can read their own friend invitations"
  on public.zuniqo_friend_invites for select to authenticated
  using (auth.uid() = sender_id or auth.uid() = recipient_id);
revoke insert, update, delete, truncate, references, trigger on public.zuniqo_friend_invites from anon, authenticated;
grant select on public.zuniqo_friend_invites to authenticated;

create or replace function public.zuniqo_send_friend_invite(p_username text, p_game_id text)
returns public.zuniqo_friend_invites
language plpgsql security definer set search_path = public, auth
as $$
declare
  v_sender uuid := auth.uid();
  v_recipient uuid;
  v_invite public.zuniqo_friend_invites;
begin
  if v_sender is null then raise exception 'Sign in to invite a friend.'; end if;
  if p_game_id not in ('chess','checkers','tictactoe') then raise exception 'This game does not support friend matches yet.'; end if;
  select id into v_recipient from public.profiles
    where lower(username) = lower(trim(p_username)) limit 1;
  if v_recipient is null then raise exception 'No ZUNIQO player found with that username.'; end if;
  if v_recipient = v_sender then raise exception 'You cannot invite yourself.'; end if;
  update public.zuniqo_friend_invites set status='expired'
    where recipient_id=v_recipient and sender_id=v_sender and status='pending' and expires_at < now();
  if exists(select 1 from public.zuniqo_friend_invites where sender_id=v_sender and recipient_id=v_recipient and game_id=p_game_id and status='pending' and expires_at > now()) then
    raise exception 'You already have a pending invitation for this player.';
  end if;
  insert into public.zuniqo_friend_invites(sender_id,recipient_id,game_id)
    values(v_sender,v_recipient,p_game_id) returning * into v_invite;
  return v_invite;
end;
$$;

create or replace function public.zuniqo_respond_friend_invite(p_invite_id uuid, p_accept boolean)
returns jsonb
language plpgsql security definer set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.zuniqo_friend_invites%rowtype;
  v_sender_name text;
  v_recipient_name text;
  v_room_code text;
  v_match_id uuid;
  v_fen text := 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  v_checkers jsonb := jsonb_build_object('board', '[ [null,"b",null,"b",null,"b",null,"b"], ["b",null,"b",null,"b",null,"b",null], [null,"b",null,"b",null,"b",null,"b"], [null,null,null,null,null,null,null,null], [null,null,null,null,null,null,null,null], ["r",null,"r",null,"r",null,"r",null], [null,"r",null,"r",null,"r",null,"r"], ["r",null,"r",null,"r",null,"r",null] ]'::jsonb, 'turn', 'r', 'halfmove', 0);
begin
  if v_uid is null then raise exception 'Sign in.'; end if;
  select * into v_invite from public.zuniqo_friend_invites where id=p_invite_id for update;
  if not found or v_invite.recipient_id <> v_uid then raise exception 'Invitation not found.'; end if;
  if v_invite.status <> 'pending' then raise exception 'This invitation has already been answered.'; end if;
  if v_invite.expires_at < now() then
    update public.zuniqo_friend_invites set status='expired',responded_at=now() where id=p_invite_id;
    raise exception 'This invitation has expired.';
  end if;
  if not p_accept then
    update public.zuniqo_friend_invites set status='declined',responded_at=now() where id=p_invite_id;
    return jsonb_build_object('status','declined');
  end if;

  select coalesce(nullif(raw_user_meta_data->>'display_name',''),nullif(raw_user_meta_data->>'username',''),split_part(email,'@',1),'Player')
    into v_sender_name from auth.users where id=v_invite.sender_id;
  select coalesce(nullif(raw_user_meta_data->>'display_name',''),nullif(raw_user_meta_data->>'username',''),split_part(email,'@',1),'Player')
    into v_recipient_name from auth.users where id=v_uid;

  if v_invite.game_id='tictactoe' then
    v_room_code := upper(substr(encode(gen_random_bytes(8),'hex'),1,6));
    insert into public.zuniqo_strategy_rooms(room_code,host_uid,guest_uid,host_name,guest_name,turn_uid,status)
    values(v_room_code,v_invite.sender_id,v_uid,v_sender_name,v_recipient_name,v_invite.sender_id,'active');
  else
    insert into public.zuniqo_board_matches(game_id,player1_id,player2_id,player1_name,player2_name,status,current_turn_user_id,fen,board_state,match_mode)
    values(v_invite.game_id,v_invite.sender_id,v_uid,v_sender_name,v_recipient_name,'active',v_invite.sender_id,
      case when v_invite.game_id='chess' then v_fen else null end,
      case when v_invite.game_id='checkers' then v_checkers else null end,'practice')
    returning id into v_match_id;
  end if;

  update public.zuniqo_friend_invites set status='accepted',responded_at=now(),room_code=v_room_code,board_match_id=v_match_id where id=p_invite_id;
  return jsonb_build_object('status','accepted','game_id',v_invite.game_id,'room_code',v_room_code,'match_id',v_match_id);
end;
$$;

create or replace function public.zuniqo_cancel_friend_invite(p_invite_id uuid)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
begin
  update public.zuniqo_friend_invites set status='cancelled',responded_at=now()
  where id=p_invite_id and sender_id=auth.uid() and status='pending';
  if not found then raise exception 'Pending invitation not found.'; end if;
  return jsonb_build_object('status','cancelled');
end;
$$;

revoke all on function public.zuniqo_send_friend_invite(text,text) from public,anon;
revoke all on function public.zuniqo_respond_friend_invite(uuid,boolean) from public,anon;
revoke all on function public.zuniqo_cancel_friend_invite(uuid) from public,anon;
grant execute on function public.zuniqo_send_friend_invite(text,text) to authenticated;
grant execute on function public.zuniqo_respond_friend_invite(uuid,boolean) to authenticated;
grant execute on function public.zuniqo_cancel_friend_invite(uuid) to authenticated;

-- Realtime notifications for the signed-in recipient.
do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='zuniqo_friend_invites') then
    alter publication supabase_realtime add table public.zuniqo_friend_invites;
  end if;
exception when undefined_object then null; end $$;
