-- ZUNIQO Admin Dashboard: secure, read-only management data endpoints.
-- Apply after 202612100001_secure_admin_dashboard.sql.

create or replace function public.zuniqo_admin_players(
  p_search text default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns jsonb
language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare v_rows jsonb;
begin
  if not public.zuniqo_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_rows
  from (
    select p.* from public.profiles p
    where nullif(trim(p_search), '') is null
       or to_jsonb(p)::text ilike '%' || trim(p_search) || '%'
    order by p.id desc
    limit greatest(1, least(coalesce(p_limit, 50), 100))
    offset greatest(0, coalesce(p_offset, 0))
  ) x;
  return v_rows;
end;
$$;

create or replace function public.zuniqo_admin_rankings(
  p_search text default null,
  p_limit integer default 100
) returns jsonb
language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare v_rows jsonb;
begin
  if not public.zuniqo_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  if to_regclass('public.competitive_player_stats') is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_rows
  from (
    select s.* from public.competitive_player_stats s
    where nullif(trim(p_search), '') is null
       or to_jsonb(s)::text ilike '%' || trim(p_search) || '%'
    order by s.user_id
    limit greatest(1, least(coalesce(p_limit, 100), 200))
  ) x;
  return v_rows;
end;
$$;

create or replace function public.zuniqo_admin_matches(p_limit integer default 50)
returns jsonb
language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare v_rows jsonb;
begin
  if not public.zuniqo_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  if to_regclass('public.competitive_matches') is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_rows
  from (
    select m.* from public.competitive_matches m
    order by m.id desc
    limit greatest(1, least(coalesce(p_limit, 50), 100))
  ) x;
  return v_rows;
end;
$$;

create or replace function public.zuniqo_admin_question_stats()
returns jsonb
language plpgsql security definer
set search_path = public, auth, pg_temp
as $$
declare v_rows jsonb;
begin
  if not public.zuniqo_is_admin() then raise exception 'Admin access required' using errcode = '42501'; end if;
  if to_regclass('public.zuniqo_questions') is null then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.bank, x.status), '[]'::jsonb) into v_rows
  from (
    select coalesce(to_jsonb(q)->>'bank', 'unknown') as bank,
           coalesce(to_jsonb(q)->>'status', 'unknown') as status,
           count(*) as total
    from public.zuniqo_questions q
    group by to_jsonb(q)->>'bank', to_jsonb(q)->>'status'
  ) x;
  return v_rows;
end;
$$;

revoke all on function public.zuniqo_admin_players(text, integer, integer) from public;
revoke all on function public.zuniqo_admin_rankings(text, integer) from public;
revoke all on function public.zuniqo_admin_matches(integer) from public;
revoke all on function public.zuniqo_admin_question_stats() from public;
grant execute on function public.zuniqo_admin_players(text, integer, integer) to authenticated;
grant execute on function public.zuniqo_admin_rankings(text, integer) to authenticated;
grant execute on function public.zuniqo_admin_matches(integer) to authenticated;
grant execute on function public.zuniqo_admin_question_stats() to authenticated;
