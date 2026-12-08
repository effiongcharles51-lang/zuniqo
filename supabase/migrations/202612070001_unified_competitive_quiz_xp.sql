-- ZUNIQO: award verified Competitive Quiz Clash completion to the shared monthly XP ranking.
-- Each attempt is locked and can award XP only once, after every reserved question is answered.
alter table public.zuniqo_quiz_attempts
  add column if not exists competitive_xp_awarded integer not null default 0;

create or replace function public.zuniqo_submit_quiz_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_selected_option integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_attempt public.zuniqo_quiz_attempts%rowtype;
  v_attempt_question_id uuid;
  v_correct_option integer;
  v_is_correct boolean := false;
  v_answered_questions integer := 0;
  v_correct_answers integer := 0;
  v_total_questions integer := 0;
  v_score integer := 0;
  v_completed boolean := false;
  v_xp_awarded integer := 0;
  v_player_name text := 'Player';
  v_month_xp integer := 0;
  v_season_id uuid;
begin
  if v_user_id is null then raise exception 'Sign in first.'; end if;
  if p_attempt_id is null or p_question_id is null then raise exception 'Quiz attempt and question are required.'; end if;
  if p_selected_option is not null and p_selected_option not between 0 and 3 then raise exception 'Invalid answer option.'; end if;

  select * into v_attempt from public.zuniqo_quiz_attempts where id=p_attempt_id for update;
  if not found or v_attempt.user_id <> v_user_id then raise exception 'Quiz attempt not found.'; end if;
  if v_attempt.status <> 'in_progress' then raise exception 'This quiz attempt is already closed.'; end if;

  select aq.id into v_attempt_question_id
  from public.zuniqo_quiz_attempt_questions aq
  where aq.attempt_id=p_attempt_id and aq.question_id=p_question_id and aq.answered_at is null
  for update;
  if not found then raise exception 'Question already answered or not in this quiz.'; end if;

  select q.correct into v_correct_option from public.zuniqo_questions q
  where q.id=p_question_id and q.bank='competitive' and q.status='approved' and q.correct between 0 and 3;
  if not found then raise exception 'Question is unavailable.'; end if;

  v_is_correct := p_selected_option is not null and p_selected_option=v_correct_option;
  update public.zuniqo_quiz_attempt_questions
  set selected_option=p_selected_option,is_correct=v_is_correct,answered_at=now()
  where id=v_attempt_question_id;

  select count(*) filter(where aq.answered_at is not null)::integer,
         count(*) filter(where aq.answered_at is not null and aq.is_correct is true)::integer
  into v_answered_questions,v_correct_answers
  from public.zuniqo_quiz_attempt_questions aq where aq.attempt_id=p_attempt_id;

  v_total_questions := v_attempt.total_questions;
  v_score := v_correct_answers*10;
  v_completed := v_answered_questions>=v_total_questions;
  if v_completed then
    v_xp_awarded := greatest(1,v_score);
    update public.zuniqo_quiz_attempts
    set answered_questions=v_answered_questions,correct_answers=v_correct_answers,score=v_score,
        status='completed',finished_at=coalesce(finished_at,now()),competitive_xp_awarded=v_xp_awarded
    where id=p_attempt_id;

    select coalesce(nullif(trim(display_name),''),'Player') into v_player_name
    from public.competitive_player_stats where user_id=v_user_id;
    v_player_name := coalesce(v_player_name,'Player');
    insert into public.competitive_player_stats(user_id,display_name,xp,wins,losses,matches_played)
    values(v_user_id,v_player_name,v_xp_awarded,case when v_correct_answers>0 then 1 else 0 end,
           case when v_correct_answers=0 then 1 else 0 end,1)
    on conflict(user_id) do update set
      xp=coalesce(public.competitive_player_stats.xp,0)+excluded.xp,
      wins=coalesce(public.competitive_player_stats.wins,0)+excluded.wins,
      losses=coalesce(public.competitive_player_stats.losses,0)+excluded.losses,
      matches_played=coalesce(public.competitive_player_stats.matches_played,0)+1,
      updated_at=now();
    v_season_id := public.zuniqo_ensure_current_competitive_season();
    select coalesce(xp,0) into v_month_xp from public.competitive_monthly_scores
    where season_id=v_season_id and user_id=v_user_id;
  else
    update public.zuniqo_quiz_attempts
    set answered_questions=v_answered_questions,correct_answers=v_correct_answers,score=v_score
    where id=p_attempt_id;
  end if;

  return jsonb_build_object('success',true,'is_correct',v_is_correct,'correct_option',v_correct_option,
    'answered_questions',v_answered_questions,'total_questions',v_total_questions,
    'correct_answers',v_correct_answers,'score',v_score,'completed',v_completed,
    'xp_awarded',v_xp_awarded,'season_xp',v_month_xp);
end;
$function$;

revoke all on function public.zuniqo_submit_quiz_answer(uuid,uuid,integer) from public,anon;
grant execute on function public.zuniqo_submit_quiz_answer(uuid,uuid,integer) to authenticated;
