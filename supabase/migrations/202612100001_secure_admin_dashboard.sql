-- ZUNIQO secure admin foundation.
-- Apply this migration in Supabase SQL Editor before using /admin.

create table if not exists public.zuniqo_admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('super_admin', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.zuniqo_admin_roles enable row level security;

drop policy if exists "Admins can read their own admin role" on public.zuniqo_admin_roles;
create policy "Admins can read their own admin role"
  on public.zuniqo_admin_roles for select
  to authenticated
  using (user_id = auth.uid());

create or replace function public.zuniqo_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select exists (
    select 1 from public.zuniqo_admin_roles r
    where r.user_id = auth.uid()
      and r.role in ('super_admin', 'admin')
  );
$$;

create or replace function public.zuniqo_admin_count_table(p_table text)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count bigint := 0;
begin
  if not public.zuniqo_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if p_table not in ('profiles', 'zuniqo_questions', 'competitive_matches', 'competitive_player_stats') then
    raise exception 'Unsupported table';
  end if;

  if to_regclass(format('public.%I', p_table)) is not null then
    execute format('select count(*) from public.%I', p_table) into v_count;
  end if;
  return v_count;
end;
$$;

create or replace function public.zuniqo_admin_overview()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if not public.zuniqo_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'players', public.zuniqo_admin_count_table('profiles'),
    'questions', public.zuniqo_admin_count_table('zuniqo_questions'),
    'matches', public.zuniqo_admin_count_table('competitive_matches'),
    'ranked_players', public.zuniqo_admin_count_table('competitive_player_stats')
  );
end;
$$;

create or replace function public.zuniqo_admin_recent_players(p_limit integer default 8)
returns table(id uuid, username text, display_name text)
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if not public.zuniqo_is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return query
  select
    p.id,
    to_jsonb(p)->>'username',
    to_jsonb(p)->>'display_name'
  from public.profiles p
  order by p.id desc
  limit greatest(1, least(coalesce(p_limit, 8), 25));
end;
$$;

revoke all on function public.zuniqo_is_admin() from public;
revoke all on function public.zuniqo_admin_count_table(text) from public;
revoke all on function public.zuniqo_admin_overview() from public;
revoke all on function public.zuniqo_admin_recent_players(integer) from public;

grant execute on function public.zuniqo_is_admin() to authenticated;
grant execute on function public.zuniqo_admin_overview() to authenticated;
grant execute on function public.zuniqo_admin_recent_players(integer) to authenticated;

-- BOOTSTRAP THE FIRST SUPER ADMIN AFTER APPLYING THIS MIGRATION:
-- 1. In Supabase Dashboard > Authentication > Users, copy your own user UUID.
-- 2. Run this separately in SQL Editor, replacing the UUID:
-- insert into public.zuniqo_admin_roles (user_id, role)
-- values ('YOUR-AUTH-USER-UUID', 'super_admin')
-- on conflict (user_id) do update set role = excluded.role;
--
-- Never expose a service-role key in the frontend.
