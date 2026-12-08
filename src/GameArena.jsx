import { useEffect, useMemo, useRef, useState } from "react";
import OnlineStrategy from "./OnlineStrategy";
import { supabase } from "./supabase";
import TapArena from "./TapArena";
import BrainArena from "./BrainArena";

const quizQuestions = [
  {
    id: "quiz_001",
    q: "Which planet is known as the Red Planet?",
    a: ["Venus", "Mars", "Jupiter", "Mercury"],
    correct: 1,
  },
  {
    id: "quiz_002",
    q: "How many sides does a hexagon have?",
    a: ["Five", "Seven", "Six", "Eight"],
    correct: 2,
  },
  {
    id: "quiz_003",
    q: "Which ocean is the largest?",
    a: ["Atlantic", "Indian", "Arctic", "Pacific"],
    correct: 3,
  },
  {
    id: "quiz_004",
    q: "What is 12 × 8?",
    a: ["84", "96", "108", "88"],
    correct: 1,
  },
  {
    id: "quiz_005",
    q: "Which gas do plants absorb from the atmosphere?",
    a: ["Oxygen", "Nitrogen", "Carbon dioxide", "Hydrogen"],
    correct: 2,
  },
  {
    id: "quiz_006",
    q: "What is the capital city of Japan?",
    a: ["Seoul", "Beijing", "Tokyo", "Bangkok"],
    correct: 2,
  },
  {
    id: "quiz_007",
    q: "How many degrees are in a right angle?",
    a: ["45", "90", "120", "180"],
    correct: 1,
  },
  {
    id: "quiz_008",
    q: "Which instrument measures temperature?",
    a: ["Barometer", "Thermometer", "Compass", "Ruler"],
    correct: 1,
  },
  {
    id: "quiz_009",
    q: "Which is the smallest prime number?",
    a: ["0", "1", "2", "3"],
    correct: 2,
  },
  {
    id: "quiz_010",
    q: "Which continent is the Sahara Desert in?",
    a: ["Asia", "Africa", "Australia", "Europe"],
    correct: 1,
  },
  {
    id: "quiz_011",
    q: "What is the chemical symbol for gold?",
    a: ["Ag", "Gd", "Au", "Go"],
    correct: 2,
  },
  {
    id: "quiz_012",
    q: "How many minutes are in two hours?",
    a: ["100", "110", "120", "130"],
    correct: 2,
  },
  {
    id: "quiz_013",
    q: "Which animal is a mammal?",
    a: ["Shark", "Dolphin", "Crocodile", "Eagle"],
    correct: 1,
  },
  {
    id: "quiz_014",
    q: "What is 15 squared?",
    a: ["125", "200", "225", "250"],
    correct: 2,
  },
  {
    id: "quiz_015",
    q: "Which language is primarily used to style web pages?",
    a: ["HTML", "CSS", "SQL", "Python"],
    correct: 1,
  },
  {
    id: "quiz_016",
    q: "Which organ pumps blood around the human body?",
    a: ["Lungs", "Brain", "Heart", "Liver"],
    correct: 2,
  },
  {
    id: "quiz_017",
    q: "What is the opposite of 'expand'?",
    a: ["Increase", "Contract", "Stretch", "Extend"],
    correct: 1,
  },
  {
    id: "quiz_018",
    q: "Which shape has exactly three sides?",
    a: ["Square", "Pentagon", "Triangle", "Circle"],
    correct: 2,
  },
  {
    id: "quiz_019",
    q: "What is the boiling point of water at sea level?",
    a: ["50°C", "75°C", "100°C", "125°C"],
    correct: 2,
  },
  {
    id: "quiz_020",
    q: "Which device is used to connect a computer to a network wirelessly?",
    a: ["Scanner", "Wi-Fi adapter", "Printer", "Speaker"],
    correct: 1,
  },
];
const words = [
  "PLANET",
  "PUZZLE",
  "REACT",
  "GALAXY",
  "VICTORY",
  "STRATEGY",
  "JOURNEY",
  "NETWORK",
  "CHALLENGE",
  "DIAMOND",
  "MYSTERY",
  "THUNDER",
  "CAPTURE",
  "PYTHON",
  "BRIGHT",
  "KINGDOM",
  "COMPETE",
  "FUTURE",
  "POCKET",
  "ORBITAL",
];
const QUIZ_ROUNDS = 10;
const WORD_ROUNDS = 5;
const WORD_SECONDS = 20;
const QUIZ_SECONDS = 7;
const shuffle = (value) => {
  const letters = value.split("");
  for (let i = letters.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  if (letters.join("") === value && letters.length > 1)
    [letters[0], letters[1]] = [letters[1], letters[0]];
  return letters.join("");
};
const shuffleItems = (items) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];
const winner = (board) => {
  const line = LINES.find(
    ([a, b, c]) => board[a] && board[a] === board[b] && board[b] === board[c],
  );
  return line ? board[line[0]] : null;
};
const emptyCells = (board) =>
  board
    .map((cell, index) => (cell ? null : index))
    .filter((index) => index !== null);

// Minimax makes the hard CPU block immediate wins and take winning moves whenever available.
function minimax(board, isCpuTurn, depth = 0) {
  const result = winner(board);
  if (result === "O") return 10 - depth;
  if (result === "X") return depth - 10;
  const empty = emptyCells(board);
  if (!empty.length) return 0;
  if (isCpuTurn) {
    let best = -Infinity;
    for (const index of empty) {
      const next = [...board];
      next[index] = "O";
      best = Math.max(best, minimax(next, false, depth + 1));
    }
    return best;
  }
  let best = Infinity;
  for (const index of empty) {
    const next = [...board];
    next[index] = "X";
    best = Math.min(best, minimax(next, true, depth + 1));
  }
  return best;
}
function chooseHardMove(board) {
  let bestScore = -Infinity;
  let choices = [];
  for (const index of emptyCells(board)) {
    const next = [...board];
    next[index] = "O";
    const value = minimax(next, false, 1);
    if (value > bestScore) {
      bestScore = value;
      choices = [index];
    } else if (value === bestScore) choices.push(index);
  }
  return choices[Math.floor(Math.random() * choices.length)];
}

export default function GameArena({ game, user, onClose, onResult, mode = "practice", onRankUpdate }) {
  const [started, setStarted] = useState(false);
  const [score, setScore] = useState(0);
  const [seconds, setSeconds] = useState(15);
  const [timeLeft, setTimeLeft] = useState(WORD_SECONDS);
  const [finished, setFinished] = useState(false);
  const [question, setQuestion] = useState(0);
  const [questionDeck, setQuestionDeck] = useState([]);
  const [quizReview, setQuizReview] = useState([]);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizMode, setQuizMode] = useState(mode === "competitive" ? "competitive" : "practice");
  const [quizAttemptId, setQuizAttemptId] = useState(null);
  const [answer, setAnswer] = useState(null);
  const [sequence, setSequence] = useState([]);
  const [sequenceInput, setSequenceInput] = useState([]);
  const [showSequence, setShowSequence] = useState(false);
  const [wordIndex, setWordIndex] = useState(0);
  const [wordDeck, setWordDeck] = useState([]);
  const [wordScrambleDeck, setWordScrambleDeck] = useState([]);
  const [wordAnswers, setWordAnswers] = useState([]);
  const [wordAttemptId, setWordAttemptId] = useState(null);
  const [guess, setGuess] = useState("");
  const [board, setBoard] = useState(Array(9).fill(""));
  const [turn, setTurn] = useState("X");
  const [message, setMessage] = useState("");
  const [strategyMode, setStrategyMode] = useState("cpu");
  const resultSent = useRef(false);
  useEffect(() => {
    if (game.id === "quiz") setQuizMode(mode === "competitive" ? "competitive" : "practice");
    if (game.id === "strategy" && mode === "competitive") setStrategyMode("online");
  }, [game.id, mode]);

  const currentWord = wordDeck[wordIndex] || words[0];
  const scrambled = useMemo(() => (
    game.id === "words" && mode === "competitive"
      ? (wordScrambleDeck[wordIndex] || "")
      : shuffle(currentWord)
  ), [game.id, mode, wordScrambleDeck, wordIndex, currentWord, started]);

  const finish = (text) => {
    setMessage(text);
    setFinished(true);
  };
  const advanceQuiz = () => {
    if (question >= questionDeck.length - 1)
      finish("Quiz complete. Review every answer below.");
    else {
      setQuestion((value) => value + 1);
      setAnswer(null);
      setTimeLeft(QUIZ_SECONDS);
    }
  };
  const submitQuizAnswer = async (choice) => {
    if (answer !== null || finished) return;
    const current = questionDeck[question];
    if (!current) return;
    setAnswer(choice === null ? -1 : choice);

    if (quizMode === "competitive") {
      if (!quizAttemptId) {
        setMessage("This quiz attempt has expired. Start a new competitive round.");
        setFinished(true);
        return;
      }
      try {
        const { data, error } = await supabase.rpc("zuniqo_submit_quiz_answer", {
          p_attempt_id: quizAttemptId,
          p_question_id: current.id,
          p_selected_option: choice,
        });
        if (error) throw error;
        const correctOptionValue = Number(data?.correct_option);
        const correctOption = Number.isInteger(correctOptionValue) && correctOptionValue >= 0 && correctOptionValue <= 3 ? correctOptionValue : -1;
        setQuizReview((items) => [...items, { ...current, correct: correctOption, selected: choice }]);
        if (data?.is_correct) setScore((value) => value + 10);
        if (data?.completed && Number.isFinite(Number(data.score))) {
          setScore(Number(data.score));
          window.dispatchEvent(new Event("zuniqo:rank-updated"));
          onRankUpdate?.();
        }
      } catch (error) {
        const detail = [error?.message, error?.details, error?.hint, error?.code]
          .filter(Boolean)
          .join(" · ");
        console.error("Competitive answer could not be submitted:", {
          message: error?.message,
          details: error?.details,
          hint: error?.hint,
          code: error?.code,
          attemptId: quizAttemptId,
          questionId: current.id,
          selectedOption: choice,
        });
        setMessage(
          detail
            ? `The server rejected this answer: ${detail}`
            : "The server could not verify this answer. Please restart the round.",
        );
        setFinished(true);
        return;
      }
    } else {
      if (choice === current.correct) setScore((value) => value + 10);
      setQuizReview((items) => [...items, { ...current, selected: choice }]);
    }
    window.setTimeout(advanceQuiz, 550);
  };
  const advanceWord = async (correct, submittedAnswer = "") => {
    if (mode === "competitive" && game.id === "words") {
      const nextAnswers = [...wordAnswers, submittedAnswer];
      setWordAnswers(nextAnswers);
      setGuess("");
      if (wordIndex >= WORD_ROUNDS - 1) {
        setStarted(false);
        setQuizLoading(true);
        try {
          const { data, error } = await supabase.rpc("zuniqo_word_finish_round", {
            p_attempt_id: wordAttemptId,
            p_answers: nextAnswers,
            p_player_name: user?.user_metadata?.display_name || user?.user_metadata?.username || user?.email?.split("@")[0] || "Player",
          });
          if (error) throw error;
          const awarded = Number(data?.xp_awarded) || 0;
          setScore(awarded);
          setMessage(`${Number(data?.correct_answers) || 0}/5 correct. +${awarded} monthly Competitive XP.`);
          setFinished(true);
          window.dispatchEvent(new Event("zuniqo:rank-updated"));
        } catch (error) {
          setMessage(error.message || "The server could not verify this Word Masters round.");
          setFinished(true);
        } finally { setQuizLoading(false); }
      } else {
        setWordIndex((value) => value + 1);
        setTimeLeft(WORD_SECONDS);
      }
      return;
    }
    if (correct) setScore((value) => value + 10);
    setGuess("");
    if (wordIndex >= WORD_ROUNDS - 1) finish("Word Masters round complete.");
    else {
      setWordIndex((value) => value + 1);
      setTimeLeft(WORD_SECONDS);
    }
  };

  useEffect(() => {
    if (!started || finished || !["tap", "squad"].includes(game.id)) return;
    const timer = setInterval(
      () =>
        setSeconds((value) => {
          if (value <= 1) {
            clearInterval(timer);
            setFinished(true);
            return 0;
          }
          return value - 1;
        }),
      1000,
    );
    return () => clearInterval(timer);
  }, [started, finished, game.id]);

  useEffect(() => {
    if (!started || finished || game.id !== "quiz" || answer !== null) return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const remaining = Math.max(
        0,
        QUIZ_SECONDS - (Date.now() - startedAt) / 1000,
      );
      setTimeLeft(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
        submitQuizAnswer(null);
      }
    }, 25);
    return () => clearInterval(timer);
  }, [started, finished, game.id, question, answer, questionDeck]);

  useEffect(() => {
    if (!started || finished || game.id !== "words") return;
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const remaining = Math.max(
        0,
        WORD_SECONDS - (Date.now() - startedAt) / 1000,
      );
      setTimeLeft(remaining);
      if (remaining <= 0) {
        clearInterval(timer);
        advanceWord(false);
      }
    }, 40);
    return () => clearInterval(timer);
  }, [started, finished, game.id, wordIndex]);

  useEffect(() => {
    if (!started || game.id !== "brain" || !showSequence) return;
    const timeout = setTimeout(() => setShowSequence(false), 1400);
    return () => clearTimeout(timeout);
  }, [started, game.id, showSequence]);

  useEffect(() => {
    if (!finished || !started || resultSent.current) return;
    resultSent.current = true;
    if (quizMode === "practice") {
      onResult?.({
        gameId: game.id,
        gameName: game.name,
        mode: "PRACTICE",
        score: Number(score) || 0,
      });
    }
  }, [finished, started, game.id, game.name, score, onResult, quizMode]);

  const begin = async () => {
    resultSent.current = false;
    setStarted(false);
    setFinished(false);
    setQuizLoading(game.id === "quiz" && quizMode === "competitive");
    setScore(0);
    setSeconds(15);
    setTimeLeft(game.id === "quiz" ? QUIZ_SECONDS : WORD_SECONDS);
    setQuestion(0);
    setQuestionDeck([]);
    setQuizReview([]);
    setQuizAttemptId(null);
    setWordDeck(shuffleItems(words).slice(0, WORD_ROUNDS));
    setWordScrambleDeck([]);
    setWordAnswers([]);
    setWordAttemptId(null);
    setAnswer(null);
    setSequence([]);
    setSequenceInput([]);
    setShowSequence(false);
    setWordIndex(0);
    setGuess("");
    setBoard(Array(9).fill(""));
    setTurn("X");
    setMessage("");

    if (game.id === "quiz") {
      if (quizMode === "practice") {
        try {
          const { data, error } = await supabase.rpc("zuniqo_get_quiz_questions", {
            p_bank: "practice",
            p_count: QUIZ_ROUNDS,
          });
          if (error) throw error;
          const rows = Array.isArray(data) ? data : Array.isArray(data?.questions) ? data.questions : [];
          const bankQuestions = rows.map((item) => ({
            id: item.id || item.question_id,
            q: item.q || item.question,
            a: item.a || item.options,
            correct: Number.isInteger(Number(item.correct)) ? Number(item.correct) : Number(item.correct_option),
          })).filter((item) => typeof item.q === "string" && Array.isArray(item.a) && item.a.length === 4 && Number.isInteger(item.correct));
          const available = bankQuestions.length ? bankQuestions : quizQuestions;
          setQuestionDeck(shuffleItems(available).slice(0, Math.min(QUIZ_ROUNDS, available.length)));
        } catch (error) {
          console.warn("Supabase practice question bank could not be loaded; using the built-in fallback set:", error);
          setQuestionDeck(shuffleItems(quizQuestions).slice(0, QUIZ_ROUNDS));
        }
        setStarted(true);
        return;
      }

      if (!(user?.id || user?.uid)) {
        setMessage(
          "Sign in to use Competitive Quiz Clash. Your unseen-question history is saved securely to your account.",
        );
        setFinished(true);
        setQuizLoading(false);
        return;
      }
      try {
        const { data, error } = await supabase.rpc("zuniqo_start_quiz_competition", { p_count: QUIZ_ROUNDS });
        if (error) throw error;
        const selectedQuestions = Array.isArray(data?.questions) ? data.questions : [];
        if (!data?.success || !data?.attempt_id || !selectedQuestions.length) {
          throw new Error("The competitive question bank has no available unseen questions. Please try again later.");
        }
        setQuizAttemptId(data.attempt_id);
        setQuestionDeck(selectedQuestions.map((item) => ({
          id: item.id,
          q: item.question || item.q,
          a: item.options || item.a,
          topic: item.topic,
          difficulty: item.difficulty,
        })));
        setStarted(true);
      } catch (error) {
        console.error("Could not reserve unseen competitive questions:", error);
        setMessage(error.message || "We couldn't securely reserve your questions. Check your connection and try again. No round was started.");
        setFinished(true);
      } finally {
        setQuizLoading(false);
      }
      return;
    }

    if (game.id === "words" && mode === "competitive") {
      setQuizLoading(true);
      try {
        const { data, error } = await supabase.rpc("zuniqo_word_start_round");
        if (error) throw error;
        if (!data?.attempt_id || !Array.isArray(data?.scrambled_words) || data.scrambled_words.length !== WORD_ROUNDS) {
          throw new Error("The server could not prepare a ranked Word Masters round.");
        }
        setWordAttemptId(data.attempt_id);
        setWordScrambleDeck(data.scrambled_words);
        setStarted(true);
      } catch (error) {
        setMessage(error.message || "Could not start ranked Word Masters.");
        setFinished(true);
      } finally { setQuizLoading(false); }
      return;
    }

    setStarted(true);
    if (game.id === "brain") {
      setSequence(
        Array.from({ length: 5 }, () => Math.floor(Math.random() * 4)),
      );
      setShowSequence(true);
    }
  };

  const playCell = (index) => {
    if (board[index] || finished) return;
    if (strategyMode === "cpu" && turn !== "X") return;
    const next = [...board];
    next[index] = turn;
    setBoard(next);
    const result = winner(next);
    if (result) {
      if (strategyMode === "cpu") {
        if (result === "X") {
          setScore(30);
          finish("You defeated the hard CPU! +30 practice points.");
        } else
          finish(
            "Hard CPU wins this round. Study its moves and challenge it again.",
          );
      } else {
        setScore(30);
        finish(
          `${result === "X" ? "Player 1 (X)" : "Player 2 (O)"} wins! +30 practice points for the match.`,
        );
      }
      return;
    }
    if (next.every(Boolean)) {
      setScore(10);
      finish("It's a draw. +10 practice points.");
      return;
    }
    const nextTurn = turn === "X" ? "O" : "X";
    setTurn(nextTurn);
    if (strategyMode === "cpu" && nextTurn === "O") {
      setTimeout(() => {
        const cpuIndex = chooseHardMove(next);
        if (cpuIndex === undefined) return;
        const cpuBoard = [...next];
        cpuBoard[cpuIndex] = "O";
        setBoard(cpuBoard);
        const cpuWinner = winner(cpuBoard);
        if (cpuWinner) finish("Hard CPU wins. Try a different strategy.");
        else if (cpuBoard.every(Boolean)) {
          setScore(10);
          finish("It's a draw. +10 practice points.");
        } else setTurn("X");
      }, 350);
    }
  };

  if (game.id === "tap") return <TapArena user={user} onResult={onResult} initialMode={mode === "competitive" ? "online" : "practice"} competitiveOnly={mode === "competitive"} />;
  if (game.id === "brain") return <BrainArena user={user} mode={mode} onPracticeResult={onResult} onRankUpdate={onRankUpdate} />;

  return (
    <div className="arena-wrap">
      <div className="arena-heading">
        <div>
          <div className="eyebrow">
            {game.number} /{" "}
            {mode === "competitive" || (game.id === "quiz" && quizMode === "competitive")
              ? "COMPETITIVE ARENA"
              : "PRACTICE ARENA"}
          </div>
          <h3>{game.name}</h3>
          <p>{game.description}</p>
        </div>
        <span className="practice-pill">
          {mode === "competitive" || (game.id === "quiz" && quizMode === "competitive")
            ? "COMPETITIVE MODE"
            : "PRACTICE MODE"}
        </span>
      </div>
      {!started ? (
        <div className="arena-start">
          <div className="arena-big-icon">{game.icon}</div>
          <h4>
            {quizLoading ? "LOADING YOUR ROUND…" : "READY WHEN YOU ARE."}
          </h4>
          {game.id === "quiz" && mode !== "competitive" && (
            <div className="strategy-mode-switch quiz-mode-switch">
              <button
                className={quizMode === "practice" ? "active" : ""}
                onClick={() => {
                  setQuizMode("practice");
                  setFinished(false);
                  setMessage("");
                }}
              >
                PRACTICE
              </button>
              <button
                className={quizMode === "competitive" ? "active" : ""}
                onClick={() => {
                  setQuizMode("competitive");
                  setFinished(false);
                  setMessage("");
                }}
              >
                COMPETITIVE
              </button>
            </div>
          )}
          <p>
            {game.id === "quiz"
              ? quizMode === "practice"
                ? "Practice questions can repeat. Your practice plays never enter your permanent competitive question history."
                : "Competitive Quiz Clash reserves unseen questions and verifies every answer on the server. Your completed score appears on the separate Quiz Clash leaderboard."
              : game.id === "strategy" && mode === "competitive"
                ? "Ranked Strategy Wars is online-only. Create or join a room; the server validates every move and records the match result in your monthly Competitive XP."
                : game.id === "words" && mode === "competitive"
                  ? "The server creates five scrambled words and verifies all submitted answers before awarding monthly Competitive XP."
                  : "Earn practice points by completing challenges. Practice points are saved to your player activity; they are not competitive XP."}
          </p>
          {finished && message && <p className="arena-hint">{message}</p>}
          <button
            className="primary-button"
            onClick={begin}
            disabled={quizLoading}
          >
            {quizLoading
              ? "LOADING…"
              : game.id === "quiz" && quizMode === "competitive"
                ? "START COMPETITIVE ROUND ↗"
                : game.id === "strategy" && mode === "competitive"
                  ? "OPEN RANKED MATCH ↗"
                  : game.id === "words" && mode === "competitive"
                    ? "START COMPETITIVE ROUND ↗"
                    : "START PRACTICE ↗"}
          </button>
        </div>
      ) : (
        <div className="arena-play">
          {game.id !== "strategy" && (
            <div className="arena-metrics">
              <div>
                <small>YOUR POINTS</small>
                <strong>{score}</strong>
              </div>
              {game.id === "quiz" ? (
                <div>
                  <small>QUESTION</small>
                  <strong>
                    {question + 1}/{questionDeck.length || QUIZ_ROUNDS}
                  </strong>
                </div>
              ) : null}
              {game.id === "words" ? (
                <div>
                  <small>WORD</small>
                  <strong>
                    {wordIndex + 1}/{WORD_ROUNDS}
                  </strong>
                </div>
              ) : null}
              {["tap", "squad"].includes(game.id) && (
                <div>
                  <small>TIME LEFT</small>
                  <strong>{seconds}s</strong>
                </div>
              )}
            </div>
          )}
          {(game.id === "tap" || game.id === "squad") && (
            <>
              <button
                className="tap-target"
                disabled={finished}
                onClick={() => setScore((value) => value + 1)}
              >
                {game.id === "tap" ? "TAP!" : "TEAM TAP!"}
              </button>
              {game.id === "squad" && (
                <p className="arena-hint">
                  Squad practice: take turns with friends on the same device and
                  build a combined team score.
                </p>
              )}
            </>
          )}
          {game.id === "brain" && (
            <>
              <h4>MEMORY SEQUENCE</h4>
              <p>
                {showSequence
                  ? "Memorise the 5-symbol pattern..."
                  : "Repeat the pattern in the same order."}
              </p>
              <div className="memory-sequence">
                {showSequence
                  ? sequence.map((n, i) => (
                      <span className="memory-symbol" key={i}>
                        {["●", "◆", "▲", "■"][n]}
                      </span>
                    ))
                  : [0, 1, 2, 3].map((n) => (
                      <button
                        key={n}
                        disabled={finished}
                        onClick={() => {
                          const next = [...sequenceInput, n];
                          setSequenceInput(next);
                          if (next.length === sequence.length) {
                            if (
                              next.every((value, j) => value === sequence[j])
                            ) {
                              setScore(20);
                              finish("Perfect memory! +20 practice points.");
                            } else finish("Not quite. Try another round.");
                          }
                        }}
                      >
                        {["●", "◆", "▲", "■"][n]}
                      </button>
                    ))}
              </div>
              <div className="arena-metrics">
                <div>
                  <small>YOUR INPUT</small>
                  <strong>
                    {sequenceInput.length}/{sequence.length}
                  </strong>
                </div>
                <div>
                  <small>YOUR POINTS</small>
                  <strong>{score}</strong>
                </div>
              </div>
            </>
          )}
          {game.id === "quiz" && questionDeck[question] && (
            <>
              <div className="quiz-timer-line">
                <span>TIME TO ANSWER</span>
                <strong>{timeLeft.toFixed(1)}s</strong>
              </div>
              <div className="quiz-timer-track">
                <span
                  style={{ width: `${(timeLeft / QUIZ_SECONDS) * 100}%` }}
                />
              </div>
              <h4 className="quiz-question">{questionDeck[question].q}</h4>
              <div className="quiz-options">
                {questionDeck[question].a.map((item, i) => (
                  <button
                    key={`${question}-${item}`}
                    disabled={answer !== null}
                    className={
                      answer === i
                        ? quizMode === "practice"
                          ? i === questionDeck[question].correct ? "correct" : "incorrect"
                          : "selected"
                        : ""
                    }
                    onClick={() => submitQuizAnswer(i)}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <p className="arena-hint">
                10 points per correct answer · 7 seconds each ·{" "}
                {quizMode === "competitive"
                  ? "no repeats in competitive history"
                  : "practice questions may repeat"}
              </p>
            </>
          )}
          {game.id === "strategy" && (
            <>
              <h4>TACTICAL GRID</h4>
              {mode !== "competitive" && <div className="strategy-mode-switch">
                <button
                  className={strategyMode === "cpu" ? "active" : ""}
                  onClick={() => {
                    setStrategyMode("cpu");
                    setBoard(Array(9).fill(""));
                    setTurn("X");
                    setMessage("");
                  }}
                >
                  HARD CPU
                </button>
                <button
                  className={strategyMode === "local" ? "active" : ""}
                  onClick={() => {
                    setStrategyMode("local");
                    setBoard(Array(9).fill(""));
                    setTurn("X");
                    setMessage("");
                  }}
                >
                  2 PLAYERS · SAME DEVICE
                </button>
                <button
                  className={strategyMode === "online" ? "active" : ""}
                  onClick={() => setStrategyMode("online")}
                >
                  ONLINE MATCH
                </button>
              </div>}
              {strategyMode === "online" ? (
                <OnlineStrategy user={user} competitive={mode === "competitive"} />
              ) : (
                <>
                  <p>
                    {strategyMode === "cpu"
                      ? "You are X. The hard CPU is O and will block winning lines."
                      : "Player 1 is X. Player 2 is O. Take turns on this device."}
                  </p>
                  <div className="arena-metrics">
                    <div>
                      <small>YOUR POINTS</small>
                      <strong>{score}</strong>
                    </div>
                    <div>
                      <small>TURN</small>
                      <strong>{turn}</strong>
                    </div>
                  </div>
                  <div className="tic-board">
                    {board.map((cell, i) => (
                      <button
                        key={i}
                        className={cell ? `mark-${cell.toLowerCase()}` : ""}
                        onClick={() => playCell(i)}
                        disabled={
                          !!cell ||
                          finished ||
                          (strategyMode === "cpu" && turn !== "X")
                        }
                      >
                        {cell}
                      </button>
                    ))}
                  </div>
                  <p className="arena-hint">
                    {message ||
                      (strategyMode === "cpu"
                        ? turn === "X"
                          ? "Your move — think two moves ahead."
                          : "Hard CPU is calculating…"
                        : `Player ${turn === "X" ? "1" : "2"}'s turn (${turn})`)}
                  </p>
                </>
              )}
            </>
          )}
          {game.id === "words" && (
            <>
              <div className="quiz-timer-line">
                <span>TIME LEFT FOR THIS WORD</span>
                <strong>{timeLeft.toFixed(1)}s</strong>
              </div>
              <div className="quiz-timer-track">
                <span
                  style={{ width: `${(timeLeft / WORD_SECONDS) * 100}%` }}
                />
              </div>
              <div className="eyebrow">UNSCRAMBLE THE WORD</div>
              <div className="scrambled-word">{scrambled}</div>
              <form
                className="word-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (mode === "competitive") {
                    advanceWord(false, guess.trim());
                  } else if (guess.trim().toUpperCase() === currentWord) {
                    advanceWord(true);
                  } else setMessage("Not quite — the clock is still running.");
                }}
              >
                <input
                  value={guess}
                  onChange={(event) => setGuess(event.target.value)}
                  placeholder="Type your answer"
                  autoComplete="off"
                  disabled={finished}
                />
                <button className="primary-button" disabled={finished}>
                  CHECK ↗
                </button>
              </form>
              <p className="arena-hint">
                10 points per correct word · 8 seconds per word ·{" "}
                {message || "Use every letter once."}
              </p>
            </>
          )}
          {finished && (
            <div className="arena-result">
              <strong>{message || "ROUND COMPLETE"}</strong>
              <p>
                {quizMode === "competitive" && game.id === "quiz" ? (
                  "Your server-verified quiz score has been recorded. Quiz standings are separate from ranked game XP."
                ) : (
                  <>
                    You earned <b>{score} practice points</b> in this round.
                    Competitive XP is separate.
                  </>
                )}
              </p>
              {game.id === "quiz" && quizReview.length > 0 && (
                <div className="quiz-answer-review">
                  <h4>ANSWER REVIEW</h4>
                  <p>Check what you got right and learn the correct answers.</p>
                  {quizReview.map((item, index) => (
                    <div
                      className="quiz-review-item"
                      key={`${index}-${item.q}`}
                    >
                      <strong>
                        {index + 1}. {item.q}
                      </strong>
                      <span
                        className={
                          item.selected === item.correct
                            ? "review-correct"
                            : "review-wrong"
                        }
                      >
                        {item.selected === null || item.selected < 0
                          ? "Time expired"
                          : item.selected === item.correct
                            ? "Your answer was correct"
                            : `Your answer: ${item.a[item.selected]}`}
                      </span>
                      <small>
                        Correct answer: <b>{item.a[item.correct]}</b>
                      </small>
                    </div>
                  ))}
                </div>
              )}
              <button className="primary-button" onClick={begin}>
                PLAY AGAIN ↗
              </button>
            </div>
          )}
          {!finished && (
            <button
              className="text-button arena-reset"
              onClick={() =>
                finish(
                  "Practice ended. You can start another round whenever you're ready.",
                )
              }
            >
              END PRACTICE
            </button>
          )}
        </div>
      )}
      <p className="disclaimer">
        {game.id === "quiz" && quizMode === "competitive"
          ? "Verified Quiz Clash scores are separate from practice history and ranked game XP."
          : "Practice points are saved to your activity · Competitive XP is not awarded in practice mode."}
      </p>
    </div>
  );
}
