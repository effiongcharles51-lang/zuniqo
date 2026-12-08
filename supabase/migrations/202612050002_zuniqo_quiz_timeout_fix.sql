-- Fix Competitive Quiz timeouts without weakening answer validation.
-- A timed-out question is recorded as unanswered (selected_option = NULL),
-- counts as incorrect, and still advances the attempt so the round can finish.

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
begin
  if v_user_id is null then
    raise exception 'Sign in first.';
  end if;

  if p_attempt_id is null or p_question_id is null then
    raise exception 'Quiz attempt and question are required.';
  end if;

  -- NULL is the explicit timeout marker. Real answers must be 0, 1, 2 or 3.
  if p_selected_option is not null and p_selected_option not between 0 and 3 then
    raise exception 'Invalid answer option.';
  end if;

  select *
    into v_attempt
    from public.zuniqo_quiz_attempts
   where id = p_attempt_id
   for update;

  if not found or v_attempt.user_id <> v_user_id then
    raise exception 'Quiz attempt not found.';
  end if;

  if v_attempt.status <> 'in_progress' then
    raise exception 'This quiz attempt is already closed.';
  end if;

  select aq.id
    into v_attempt_question_id
    from public.zuniqo_quiz_attempt_questions aq
   where aq.attempt_id = p_attempt_id
     and aq.question_id = p_question_id
     and aq.answered_at is null
   for update;

  if not found then
    raise exception 'Question already answered or not in this quiz.';
  end if;

  select q.correct
    into v_correct_option
    from public.zuniqo_questions q
   where q.id = p_question_id
     and q.bank = 'competitive'
     and q.status = 'approved'
     and q.correct between 0 and 3;

  if not found then
    raise exception 'Question is unavailable.';
  end if;

  v_is_correct := p_selected_option is not null
                  and p_selected_option = v_correct_option;

  update public.zuniqo_quiz_attempt_questions
     set selected_option = p_selected_option,
         is_correct = v_is_correct,
         answered_at = now()
   where id = v_attempt_question_id;

  select
    count(*) filter (where aq.answered_at is not null)::integer,
    count(*) filter (where aq.answered_at is not null and aq.is_correct is true)::integer
    into v_answered_questions, v_correct_answers
    from public.zuniqo_quiz_attempt_questions aq
   where aq.attempt_id = p_attempt_id;

  v_total_questions := v_attempt.total_questions;
  v_score := v_correct_answers * 10;
  v_completed := v_answered_questions >= v_total_questions;

  update public.zuniqo_quiz_attempts
     set answered_questions = v_answered_questions,
         correct_answers = v_correct_answers,
         score = v_score,
         status = case when v_completed then 'completed' else status end,
         finished_at = case when v_completed then coalesce(finished_at, now()) else finished_at end
   where id = p_attempt_id;

  return jsonb_build_object(
    'success', true,
    'is_correct', v_is_correct,
    'correct_option', v_correct_option,
    'answered_questions', v_answered_questions,
    'total_questions', v_total_questions,
    'correct_answers', v_correct_answers,
    'score', v_score,
    'completed', v_completed
  );
end;
$function$;

revoke all on function public.zuniqo_submit_quiz_answer(uuid, uuid, integer) from public;
grant execute on function public.zuniqo_submit_quiz_answer(uuid, uuid, integer) to authenticated;

comment on function public.zuniqo_submit_quiz_answer(uuid, uuid, integer)
is 'Records a verified competitive quiz answer; NULL selected_option records a timeout as incorrect.';
