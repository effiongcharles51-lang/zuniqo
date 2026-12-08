-- ZUNIQO Competitive Quiz reservation performance and unseen-question protection.
-- Uses the existing (bank, status, random_key) and question-history indexes.
-- Replaces the prior ORDER BY random() full-bank sort with an indexed pivot scan.

CREATE OR REPLACE FUNCTION public.zuniqo_start_quiz_competition(
    p_count integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
    v_user UUID := auth.uid();
    v_attempt UUID;
    v_count INTEGER := 0;
    v_added INTEGER := 0;
    v_pivot DOUBLE PRECISION;
    v_questions JSONB;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Sign in first.';
    END IF;

    IF p_count IS NULL OR p_count < 1 OR p_count > 50 THEN
        RAISE EXCEPTION 'Question count must be between 1 and 50.';
    END IF;

    -- Prevent two concurrent reservations for the same player.
    PERFORM pg_advisory_xact_lock(hashtextextended(v_user::TEXT, 0));

    v_pivot := random();

    INSERT INTO public.zuniqo_quiz_attempts (user_id, total_questions)
    VALUES (v_user, p_count)
    RETURNING id INTO v_attempt;

    -- Scan the indexed random_key range from a random pivot to the end.
    WITH sampled AS MATERIALIZED (
        SELECT q.id, q.random_key
        FROM public.zuniqo_questions q
        WHERE q.bank = 'competitive'
          AND q.status = 'approved'
          AND q.random_key >= v_pivot
          AND jsonb_typeof(q.a) = 'array'
          AND jsonb_array_length(q.a) = 4
          AND q.correct BETWEEN 0 AND 3
          AND NOT EXISTS (
              SELECT 1
              FROM public.zuniqo_question_history h
              WHERE h.user_id = v_user
                AND h.question_id = q.id
                AND h.bank = 'competitive'
          )
        ORDER BY q.random_key
        LIMIT p_count
    )
    INSERT INTO public.zuniqo_quiz_attempt_questions (
        attempt_id, question_id, position
    )
    SELECT
        v_attempt,
        s.id,
        ROW_NUMBER() OVER (ORDER BY s.random_key)::INTEGER
    FROM sampled s;

    GET DIAGNOSTICS v_count = ROW_COUNT;

    -- Wrap to the beginning of the index if the first range was too small.
    IF v_count < p_count THEN
        WITH sampled AS MATERIALIZED (
            SELECT q.id, q.random_key
            FROM public.zuniqo_questions q
            WHERE q.bank = 'competitive'
              AND q.status = 'approved'
              AND q.random_key < v_pivot
              AND jsonb_typeof(q.a) = 'array'
              AND jsonb_array_length(q.a) = 4
              AND q.correct BETWEEN 0 AND 3
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.zuniqo_question_history h
                  WHERE h.user_id = v_user
                    AND h.question_id = q.id
                    AND h.bank = 'competitive'
              )
              AND NOT EXISTS (
                  SELECT 1
                  FROM public.zuniqo_quiz_attempt_questions aq
                  WHERE aq.attempt_id = v_attempt
                    AND aq.question_id = q.id
              )
            ORDER BY q.random_key
            LIMIT p_count
        )
        INSERT INTO public.zuniqo_quiz_attempt_questions (
            attempt_id, question_id, position
        )
        SELECT
            v_attempt,
            s.id,
            v_count + ROW_NUMBER() OVER (ORDER BY s.random_key)::INTEGER
        FROM sampled s;

        GET DIAGNOSTICS v_added = ROW_COUNT;
        v_count := v_count + v_added;
    END IF;

    IF v_count <> p_count THEN
        RAISE EXCEPTION
            'Not enough unseen approved questions. Requested %, available %.',
            p_count, v_count;
    END IF;

    INSERT INTO public.zuniqo_question_history (user_id, question_id, bank)
    SELECT v_user, aq.question_id, 'competitive'
    FROM public.zuniqo_quiz_attempt_questions aq
    WHERE aq.attempt_id = v_attempt
    ON CONFLICT (user_id, question_id, bank) DO NOTHING;

    SELECT jsonb_agg(
        jsonb_build_object(
            'id', q.id,
            'position', aq.position,
            'question', q.q,
            'options', q.a,
            'topic', q.topic,
            'difficulty', q.difficulty
        )
        ORDER BY aq.position
    )
    INTO v_questions
    FROM public.zuniqo_quiz_attempt_questions aq
    JOIN public.zuniqo_questions q ON q.id = aq.question_id
    WHERE aq.attempt_id = v_attempt;

    RETURN jsonb_build_object(
        'success', TRUE,
        'attempt_id', v_attempt,
        'total_questions', v_count,
        'questions', v_questions
    );
END;
$function$;
