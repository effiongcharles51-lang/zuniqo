import { BoardComputer } from "./BoardComputer";
import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

const extraGames = [
  {
    id: "chess",
    modeType: "both",
    number: "07",
    name: "CHESS BATTLE",
    type: "TACTICAL STRATEGY",
    description: "Play solo or challenge another player.",
    icon: "♟",
    color: "blue",
    status: "PLAY NOW",
  },
  {
    id: "tictactoe",
    modeType: "both",
    number: "08",
    name: "TIC-TAC-TOE ARENA",
    type: "QUICK DUEL",
    description: "Play solo or challenge another player.",
    icon: "⊞",
    color: "lime",
    status: "PLAY NOW",
  },
  {
    id: "wordsearch",
    modeType: "single",
    number: "09",
    name: "WORD SEARCH",
    type: "WORD PUZZLE",
    description: "Find every hidden word in the grid.",
    icon: "⌕",
    color: "pink",
    status: "PLAY NOW",
  },
  {
    id: "sudoku",
    modeType: "single",
    number: "10",
    name: "SUDOKU ARENA",
    type: "NUMBER LOGIC",
    description: "Complete the number grid without repeats.",
    icon: "▦",
    color: "orange",
    status: "PLAY NOW",
  },
  {
    id: "memory",
    modeType: "single",
    number: "11",
    name: "MEMORY MATCH",
    type: "MEMORY TRAINING",
    description: "Find matching pairs in as few turns as possible.",
    icon: "◫",
    color: "purple",
    status: "PLAY NOW",
  },
  {
    id: "checkers",
    modeType: "both",
    number: "12",
    name: "CHECKERS ARENA",
    type: "TACTICAL STRATEGY",
    description: "Play solo or challenge another player.",
    icon: "●",
    color: "red",
    status: "PLAY NOW",
  },
  {
    id: "typing",
    modeType: "single",
    number: "13",
    name: "TYPING RUSH",
    type: "SPEED & ACCURACY",
    description: "Type the prompt accurately before time runs out.",
    icon: "⌨",
    color: "blue",
    status: "PLAY NOW",
  },
  {
    id: "2048",
    modeType: "single",
    number: "14",
    name: "2048 CHALLENGE",
    type: "NUMBER PUZZLE",
    description: "Merge matching tiles and beat your best score.",
    icon: "▣",
    color: "lime",
    status: "PLAY NOW",
  },
];

const WORDS = ["BRAIN", "SCORE", "LEVEL", "GAMES", "QUICK"];
const WORD_GRID = [
  "BRAINXQ",
  "SCORETP",
  "LEVELAB",
  "GAMESUV",
  "QUICKER",
  "NEXORAZ",
  "PLAYER1",
];
const PROMPTS = [
  "practice makes progress",
  "think fast and stay focused",
  "every round is a new challenge",
  "play fair and improve your skills",
  "small steps create big results",
];
const PIECES = {
  wK: "♔",
  wQ: "♕",
  wR: "♖",
  wB: "♗",
  wN: "♘",
  wP: "♙",
  bK: "♚",
  bQ: "♛",
  bR: "♜",
  bB: "♝",
  bN: "♞",
  bP: "♟",
};
const initialChess = () => [
  "bR",
  "bN",
  "bB",
  "bQ",
  "bK",
  "bB",
  "bN",
  "bR",
  ...Array(8).fill("bP"),
  ...Array(32).fill(null),
  ...Array(8).fill("wP"),
  "wR",
  "wN",
  "wB",
  "wQ",
  "wK",
  "wB",
  "wN",
  "wR",
];
const initialCheckers = () =>
  Array.from({ length: 64 }, (_, i) => {
    const r = Math.floor(i / 8),
      c = i % 8;
    if ((r + c) % 2 === 0) return null;
    if (r < 3) return "b";
    if (r > 4) return "r";
    return null;
  });

function scoreResult(game, score, onResult, detail = "") {
  onResult?.({
    gameId: game.id,
    gameName: game.name,
    score: Math.max(0, Math.floor(score)),
    detail,
  });
}
function Shell({ game, children, reset, mode = "practice" }) {
  return (
    <div className="extra-game">
      <div className="extra-game-heading">
        <div>
          <span className="extra-kicker">
            ZUNIQO ARCADE /{" "}
            {mode === "competitive" ? "COMPETITIVE" : "PRACTICE"}
          </span>
          <h2>{game.name}</h2>
          <p>{game.description}</p>
        </div>
        <button className="extra-reset" onClick={reset}>
          RESTART ↻
        </button>
      </div>
      {children}
    </div>
  );
}

function TicTacToe({ game, onResult }) {
  const [board, setBoard] = useState(Array(9).fill(""));
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("Your turn — you are X.");
  const lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];
  const winner = (b) =>
    lines
      .find(([a, c, d]) => b[a] && b[a] === b[c] && b[c] === b[d])
      ?.map((i) => b[i])[0] || "";
  const reset = () => {
    setBoard(Array(9).fill(""));
    setDone(false);
    setMessage("Your turn — you are X.");
  };
  function play(i) {
    if (board[i] || done) return;
    let b = [...board];
    b[i] = "X";
    if (winner(b)) {
      setBoard(b);
      setDone(true);
      setMessage("You win! Great play.");
      scoreResult(game, 100, onResult);
      return;
    }
    if (b.every(Boolean)) {
      setBoard(b);
      setDone(true);
      setMessage("It's a draw.");
      scoreResult(game, 50, onResult);
      return;
    }
    // Minimax keeps the computer challenging but fair.
    const minimax = (arr, turn) => {
      const w = winner(arr);
      if (w === "O") return 10;
      if (w === "X") return -10;
      if (arr.every(Boolean)) return 0;
      let vals = [];
      arr.forEach((v, j) => {
        if (!v) {
          let next = [...arr];
          next[j] = turn;
          vals.push(minimax(next, turn === "O" ? "X" : "O"));
        }
      });
      return turn === "O" ? Math.max(...vals) - 0.1 : Math.min(...vals) + 0.1;
    };
    let best = -Infinity,
      move = -1;
    b.forEach((v, j) => {
      if (!v) {
        let n = [...b];
        n[j] = "O";
        const val = minimax(n, "X");
        if (val > best) {
          best = val;
          move = j;
        }
      }
    });
    if (move >= 0) b[move] = "O";
    setBoard(b);
    if (winner(b)) {
      setDone(true);
      setMessage("Computer wins this round. Try again!");
      scoreResult(game, 10, onResult);
    } else if (b.every(Boolean)) {
      setDone(true);
      setMessage("It's a draw.");
      scoreResult(game, 50, onResult);
    } else setMessage("Computer played O. Your turn.");
  }
  return (
    <Shell game={game} reset={reset}>
      <p className="extra-status">{message}</p>
      <div className="ttt-grid">
        {board.map((v, i) => (
          <button
            key={i}
            onClick={() => play(i)}
            disabled={done || !!v}
            className={v ? `ttt-cell ${v.toLowerCase()}` : "ttt-cell"}
          >
            {v}
          </button>
        ))}
      </div>
      <p className="extra-hint">
        You are X · Computer is O · Win for 100 practice points
      </p>
    </Shell>
  );
}

function Memory({ game, onResult, user, mode = "practice" }) {
  const competitive = mode === "competitive";
  const symbols = ["◆", "●", "▲", "★", "✦", "⬟", "♥", "☀"];
  const [deck, setDeck] = useState(() =>
    [...symbols, ...symbols].sort(() => Math.random() - 0.5),
  );
  const [open, setOpen] = useState([]);
  const [matched, setMatched] = useState([]);
  const [moves, setMoves] = useState(0);
  const [moveSequence, setMoveSequence] = useState([]);
  const [locked, setLocked] = useState(false);
  const [attemptId, setAttemptId] = useState(null);
  const [loading, setLoading] = useState(competitive);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [message, setMessage] = useState("");
  const playerName =
    user?.user_metadata?.display_name ||
    user?.user_metadata?.username ||
    user?.email?.split("@")[0] ||
    "Player";

  async function loadRound() {
    setLoading(true);
    setMessage("");
    setAttemptId(null);
    try {
      const { data, error } = await supabase.rpc("zuniqo_memory_start_round");
      if (error) throw error;
      if (
        !data?.attempt_id ||
        !Array.isArray(data?.deck) ||
        data.deck.length !== 16
      )
        throw new Error("The server could not prepare Memory Match.");
      setAttemptId(data.attempt_id);
      setDeck(data.deck);
    } catch (error) {
      setMessage(error.message || "Could not prepare ranked Memory Match.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (competitive) void loadRound();
  }, [competitive]);

  async function finishRound(sequence) {
    if (!competitive || !attemptId || submitting || completed) return;
    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc("zuniqo_memory_finish_round", {
        p_attempt_id: attemptId,
        p_moves: sequence,
        p_player_name: playerName,
      });
      if (error) throw error;
      setCompleted(true);
      setMessage(
        `All pairs matched in ${moves + 1} turns. +${Number(data?.xp_awarded) || 10} monthly Competitive XP.`,
      );
      window.dispatchEvent(new Event("zuniqo:rank-updated"));
    } catch (error) {
      setMessage(
        error.message || "The server could not verify your Memory Match moves.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const reset = () => {
    setOpen([]);
    setMatched([]);
    setMoves(0);
    setMoveSequence([]);
    setLocked(false);
    setCompleted(false);
    setMessage("");
    if (competitive) void loadRound();
    else setDeck([...symbols, ...symbols].sort(() => Math.random() - 0.5));
  };
  function flip(i) {
    if (
      loading ||
      submitting ||
      locked ||
      completed ||
      (competitive && !attemptId) ||
      open.includes(i) ||
      matched.includes(i)
    )
      return;
    const next = [...open, i];
    setOpen(next);
    const sequence = [...moveSequence, i];
    setMoveSequence(sequence);
    if (next.length === 2) {
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      if (deck[next[0]] === deck[next[1]]) {
        const pairs = [...matched, ...next];
        setMatched(pairs);
        setOpen([]);
        if (pairs.length === 16) {
          if (competitive) void finishRound(sequence);
          else {
            setCompleted(true);
            scoreResult(game, Math.max(20, 200 - nextMoves * 5), onResult);
            setMessage("All pairs found! Practice score saved.");
          }
        }
      } else {
        setLocked(true);
        window.setTimeout(() => {
          setOpen([]);
          setLocked(false);
        }, 650);
      }
    }
  }

  return (
    <Shell game={game} reset={reset} mode={mode}>
      <div className="extra-stats">
        <span>
          Moves <b>{moves}</b>
        </span>
        <span>
          Pairs <b>{matched.length / 2}/8</b>
        </span>
      </div>
      {loading ? (
        <p className="extra-status">Preparing your memory deck…</p>
      ) : (
        <div className="memory-grid">
          {deck.map((symbol, i) => (
            <button
              key={i}
              disabled={completed || submitting}
              className={`memory-card ${open.includes(i) || matched.includes(i) ? "revealed" : ""}`}
              onClick={() => flip(i)}
            >
              {open.includes(i) || matched.includes(i) ? symbol : "?"}
            </button>
          ))}
        </div>
      )}
      <p className="extra-status">
        {message ||
          `Find all eight matching pairs${competitive ? " to complete the ranked round" : ""}.`}
      </p>
    </Shell>
  );
}

function Typing({ game, onResult, user, mode = "practice" }) {
  const competitive = mode === "competitive";
  const [index, setIndex] = useState(0);
  const [value, setValue] = useState("");
  const [seconds, setSeconds] = useState(30);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [loading, setLoading] = useState(competitive);
  const [submitting, setSubmitting] = useState(false);
  const [attemptId, setAttemptId] = useState(null);
  const [promptDeck, setPromptDeck] = useState(PROMPTS);
  const [answers, setAnswers] = useState([]);
  const [message, setMessage] = useState("");
  const answersRef = useRef([]);
  const finishRef = useRef(null);
  const finishingRef = useRef(false);
  const prompt = promptDeck[index] || PROMPTS[0];

  async function loadRound() {
    setLoading(true);
    setMessage("");
    setAttemptId(null);
    setPromptDeck([]);
    try {
      const { data, error } = await supabase.rpc("zuniqo_typing_start_round");
      if (error) throw error;
      if (
        !data?.attempt_id ||
        !Array.isArray(data?.prompts) ||
        data.prompts.length !== 5
      )
        throw new Error("The server could not prepare a Typing Rush round.");
      setAttemptId(data.attempt_id);
      setPromptDeck(data.prompts);
    } catch (error) {
      setMessage(error.message || "Could not prepare ranked Typing Rush.");
    } finally {
      setLoading(false);
    }
  }

  async function finishCompetitiveRound(answerList) {
    if (
      !competitive ||
      !attemptId ||
      submitting ||
      finished ||
      finishingRef.current
    )
      return;
    finishingRef.current = true;
    setRunning(false);
    setSubmitting(true);
    const padded = [
      ...answerList,
      ...Array(Math.max(0, 5 - answerList.length)).fill(""),
    ].slice(0, 5);
    try {
      const { data, error } = await supabase.rpc("zuniqo_typing_finish_round", {
        p_attempt_id: attemptId,
        p_answers: padded,
        p_player_name:
          user?.user_metadata?.display_name ||
          user?.user_metadata?.username ||
          user?.email?.split("@")[0] ||
          "Player",
      });
      if (error) throw error;
      setMessage(
        `${Number(data?.correct_answers) || 0}/5 correct. +${Number(data?.xp_awarded) || 1} monthly Competitive XP.`,
      );
      setFinished(true);
      window.dispatchEvent(new Event("zuniqo:rank-updated"));
    } catch (error) {
      setMessage(
        error.message || "The server could not verify this typing round.",
      );
      setFinished(true);
    } finally {
      setSubmitting(false);
    }
  }
  finishRef.current = finishCompetitiveRound;

  useEffect(() => {
    if (competitive) void loadRound();
  }, [competitive]);

  useEffect(() => {
    if (!running || finished) return undefined;
    const id = setInterval(
      () =>
        setSeconds((remaining) => {
          if (remaining <= 1) {
            clearInterval(id);
            setRunning(false);
            if (competitive) void finishRef.current?.(answersRef.current);
            else setFinished(true);
            return 0;
          }
          return remaining - 1;
        }),
      1000,
    );
    return () => clearInterval(id);
  }, [running, finished, competitive, attemptId]);

  function reset() {
    setIndex(0);
    setValue("");
    setSeconds(30);
    setRunning(false);
    setFinished(false);
    setSubmitting(false);
    setAnswers([]);
    answersRef.current = [];
    finishingRef.current = false;
    setMessage("");
    if (competitive) void loadRound();
    else setPromptDeck(PROMPTS);
  }
  function start() {
    if (!loading && !submitting && (!competitive || attemptId)) {
      setSeconds(30);
      setRunning(true);
      setFinished(false);
    }
  }
  function submit(event) {
    event.preventDefault();
    if (!running || finished || submitting) return;
    if (competitive) {
      const next = [...answersRef.current, value];
      answersRef.current = next;
      setAnswers(next);
      setValue("");
      if (next.length >= 5) void finishCompetitiveRound(next);
      else setIndex(next.length);
      return;
    }
    if (value.trim().toLowerCase() === prompt.toLowerCase()) {
      setIndex((i) => i + 1);
      setValue("");
    } else setValue("");
  }
  function done() {
    setFinished(true);
    setRunning(false);
    scoreResult(game, index * 20, onResult);
  }

  return (
    <Shell game={game} reset={reset} mode={mode}>
      <div className="extra-stats">
        <span>
          Time <b>{seconds}s</b>
        </span>
        <span>
          Completed <b>{competitive ? answers.length : index}</b>/5
        </span>
      </div>
      {loading ? (
        <p className="extra-status">Preparing your typing challenge…</p>
      ) : (
        <>
          {message && !finished && <p className="extra-status">{message}</p>}
          <div className="typing-prompt">{prompt}</div>
          <form className="typing-form" onSubmit={submit}>
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              disabled={!running || finished || submitting}
              placeholder="Type the sentence exactly…"
              autoComplete="off"
            />
            <button
              className="extra-action"
              type="submit"
              disabled={!running || finished || submitting}
            >
              SUBMIT
            </button>
          </form>
          {!running && !finished && (
            <button
              className="extra-action"
              onClick={start}
              disabled={loading || submitting || (competitive && !attemptId)}
            >
              {competitive ? "START COMPETITIVE RUN" : "START 30-SECOND RUN"}
            </button>
          )}
        </>
      )}
      {finished && (
        <div className="extra-status">
          {message || `Time's up! You completed ${index} prompts.`}
          {!competitive && <button onClick={done}>SAVE SCORE</button>}
        </div>
      )}
      {competitive && (
        <p className="extra-hint">
          The server supplies the prompts and checks your exact answers before
          awarding monthly Competitive XP.
        </p>
      )}
    </Shell>
  );
}

function Game2048({ game, onResult, user, mode = "practice" }) {
  const competitive = mode === "competitive";
  const [grid, setGrid] = useState(() => newBoard());
  const [score, setScore] = useState(0);
  const [over, setOver] = useState(false);
  const [loading, setLoading] = useState(competitive);
  const [submitting, setSubmitting] = useState(false);
  const [attemptId, setAttemptId] = useState(null);
  const [spawnPositions, setSpawnPositions] = useState([]);
  const [spawnValues, setSpawnValues] = useState([]);
  const [spawnIndex, setSpawnIndex] = useState(0);
  const [moveHistory, setMoveHistory] = useState([]);
  const [message, setMessage] = useState("");
  const playerName =
    user?.user_metadata?.display_name ||
    user?.user_metadata?.username ||
    user?.email?.split("@")[0] ||
    "Player";
  function newBoard() {
    let a = Array(16).fill(0);
    let first = Math.floor(Math.random() * 16);
    let second = Math.floor(Math.random() * 15);
    if (second >= first) second++;
    a[first] = 2;
    a[second] = 2;
    return a;
  }

  async function loadRound() {
    setLoading(true);
    setMessage("");
    setAttemptId(null);
    try {
      const { data, error } = await supabase.rpc("zuniqo_2048_start_round");
      if (error) throw error;
      if (
        !data?.attempt_id ||
        !Array.isArray(data?.grid) ||
        data.grid.length !== 16 ||
        !Array.isArray(data?.spawn_positions) ||
        !Array.isArray(data?.spawn_values)
      )
        throw new Error("The server could not prepare a ranked 2048 board.");
      setAttemptId(data.attempt_id);
      setGrid(data.grid.map(Number));
      setSpawnPositions(data.spawn_positions.map(Number));
      setSpawnValues(data.spawn_values.map(Number));
      setSpawnIndex(0);
    } catch (error) {
      setMessage(error.message || "Could not prepare ranked 2048.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (competitive) void loadRound();
  }, [competitive]);

  async function finishRound(moves) {
    if (!competitive || !attemptId || submitting) return;
    setSubmitting(true);
    try {
      const { data, error } = await supabase.rpc("zuniqo_2048_finish_round", {
        p_attempt_id: attemptId,
        p_moves: moves,
        p_player_name: playerName,
      });
      if (error) throw error;
      setScore(Number(data?.verified_score) || 0);
      setMessage(
        `Server-verified score: ${Number(data?.verified_score) || 0}. +${Number(data?.xp_awarded) || 1} monthly Competitive XP.`,
      );
      window.dispatchEvent(new Event("zuniqo:rank-updated"));
    } catch (error) {
      setMessage(error.message || "The server could not verify this 2048 run.");
    } finally {
      setSubmitting(false);
    }
  }

  function reset() {
    setScore(0);
    setOver(false);
    setSpawnIndex(0);
    setMoveHistory([]);
    setMessage("");
    if (competitive) void loadRound();
    else setGrid(newBoard());
  }
  function move(dir) {
    if (over || loading || submitting || (competitive && !attemptId)) return;
    let rows = Array.from({ length: 4 }, (_, r) =>
      grid.slice(r * 4, r * 4 + 4),
    );
    if (dir === "up" || dir === "down")
      rows = Array.from({ length: 4 }, (_, c) => rows.map((r) => r[c]));
    if (dir === "down" || dir === "right")
      rows = rows.map((r) => [...r].reverse());
    let gained = 0;
    rows = rows.map((r) => {
      let x = r.filter(Boolean);
      for (let i = 0; i < x.length - 1; i++)
        if (x[i] === x[i + 1]) {
          x[i] *= 2;
          gained += x[i];
          x.splice(i + 1, 1);
        }
      return [...x, ...Array(4 - x.length).fill(0)];
    });
    if (dir === "down" || dir === "right")
      rows = rows.map((r) => [...r].reverse());
    const next =
      dir === "up" || dir === "down"
        ? Array.from({ length: 4 }, (_, r) => rows.map((x) => x[r])).flat()
        : rows.flat();
    if (next.every((v, i) => v === grid[i])) return;
    let nextSpawnIndex = spawnIndex;
    if (competitive) {
      const start = spawnPositions[spawnIndex];
      const value = spawnValues[spawnIndex];
      if (Number.isInteger(start) && Number.isInteger(value)) {
        for (let offset = 0; offset < 16; offset++) {
          const at = (start + offset) % 16;
          if (next[at] === 0) {
            next[at] = value;
            nextSpawnIndex = spawnIndex + 1;
            break;
          }
        }
      }
    } else {
      const empty = next
        .map((v, i) => (v ? null : i))
        .filter((v) => v !== null);
      if (empty.length)
        next[empty[Math.floor(Math.random() * empty.length)]] =
          Math.random() < 0.1 ? 4 : 2;
    }
    setGrid(next);
    setScore((v) => v + gained);
    setSpawnIndex(nextSpawnIndex);
    const moves = [...moveHistory, dir];
    setMoveHistory(moves);
    const empty = next.some((v) => v === 0);
    const stuck =
      !empty &&
      next.every(
        (v, i) =>
          (i % 4 === 3 || v !== next[i + 1]) &&
          (Math.floor(i / 4) === 3 || v !== next[i + 4]),
      );
    if (stuck) {
      setOver(true);
      if (competitive) void finishRound(moves);
      else scoreResult(game, score + gained, onResult);
    }
  }
  useEffect(() => {
    const handler = (e) => {
      const map = {
        ArrowUp: "up",
        ArrowDown: "down",
        ArrowLeft: "left",
        ArrowRight: "right",
      };
      if (map[e.key]) {
        e.preventDefault();
        move(map[e.key]);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  return (
    <Shell game={game} reset={reset} mode={mode}>
      <div className="extra-stats">
        <span>
          Score <b>{score}</b>
        </span>
        <span>
          Best tile <b>{Math.max(...grid)}</b>
        </span>
      </div>
      {loading ? (
        <p className="extra-status">Preparing your 2048 challenge…</p>
      ) : (
        <>
          <div className="grid2048">
            {grid.map((v, i) => (
              <div key={i} className={`tile tile-${v || 0}`}>
                {v || ""}
              </div>
            ))}
          </div>
          <div className="game2048-controls">
            <button
              onClick={() => move("up")}
              disabled={
                over || submitting || loading || (competitive && !attemptId)
              }
            >
              ↑
            </button>
            <div>
              <button
                onClick={() => move("left")}
                disabled={
                  over || submitting || loading || (competitive && !attemptId)
                }
              >
                ←
              </button>
              <button
                onClick={() => move("down")}
                disabled={
                  over || submitting || loading || (competitive && !attemptId)
                }
              >
                ↓
              </button>
              <button
                onClick={() => move("right")}
                disabled={
                  over || submitting || loading || (competitive && !attemptId)
                }
              >
                →
              </button>
            </div>
          </div>
          <p className="extra-hint">
            Use arrow keys or controls to move. Merge equal tiles.
          </p>
        </>
      )}
      {(over || message) && (
        <p className="extra-status">
          {message || "No more moves. Score submitted."}
        </p>
      )}
    </Shell>
  );
}

function WordSearch({ game, onResult, user, mode = "practice" }) {
  const competitive = mode === "competitive";
  const [found, setFound] = useState([]);
  const [foundPlacements, setFoundPlacements] = useState([]);
  const [first, setFirst] = useState(null);
  const [grid, setGrid] = useState(WORD_GRID);
  const [words, setWords] = useState(WORDS);
  const [attemptId, setAttemptId] = useState(null);
  const [loading, setLoading] = useState(competitive);
  const [message, setMessage] = useState("");
  const [completed, setCompleted] = useState(false);
  const playerName =
    user?.user_metadata?.display_name ||
    user?.user_metadata?.username ||
    user?.email?.split("@")[0] ||
    "Player";

  async function loadRound() {
    setLoading(true);
    setMessage("");
    setAttemptId(null);
    setFound([]);
    setFoundPlacements([]);
    setFirst(null);
    setCompleted(false);
    try {
      const { data, error } = await supabase.rpc(
        "zuniqo_wordsearch_start_round",
      );
      if (error) throw error;
      if (
        !data?.attempt_id ||
        !Array.isArray(data?.grid) ||
        data.grid.length !== 10 ||
        !Array.isArray(data?.words) ||
        data.words.length !== 8
      )
        throw new Error(
          "The server could not prepare the harder Word Search challenge.",
        );
      setAttemptId(data.attempt_id);
      setGrid(data.grid);
      setWords(data.words);
    } catch (error) {
      setMessage(error.message || "Could not prepare ranked Word Search.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    if (competitive) void loadRound();
  }, [competitive]);

  async function finishRound(placements) {
    try {
      const { data, error } = await supabase.rpc(
        "zuniqo_wordsearch_finish_round",
        {
          p_attempt_id: attemptId,
          p_found: placements,
          p_player_name: playerName,
        },
      );
      if (error) throw error;
      setCompleted(true);
      setMessage(
        `${Number(data?.correct_words) || 0}/${Number(data?.total_words) || 8} found. +${Number(data?.xp_awarded) || 1} monthly Competitive XP.`,
      );
      window.dispatchEvent(new Event("zuniqo:rank-updated"));
    } catch (error) {
      setMessage(
        error.message || "The server could not verify this Word Search round.",
      );
    }
  }

  const reset = () => {
    if (competitive) void loadRound();
    else {
      setFound([]);
      setFoundPlacements([]);
      setFirst(null);
      setCompleted(false);
      setMessage("");
      setGrid(WORD_GRID);
      setWords(WORDS);
    }
  };
  function tap(r, c) {
    if (loading || completed || (competitive && !attemptId)) return;
    if (!first) {
      setFirst([r, c]);
      return;
    }
    const [r1, c1] = first;
    setFirst(null);
    const dr = r - r1,
      dc = c - c1;
    if (dr === 0 && dc === 0) return;
    if (!(dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))) return;
    const steps = Math.max(Math.abs(dr), Math.abs(dc));
    const sr = dr === 0 ? 0 : dr / steps,
      sc = dc === 0 ? 0 : dc / steps;
    let selected = "";
    for (let i = 0; i <= steps; i++)
      selected += grid[r1 + sr * i]?.[c1 + sc * i] || "";
    const reverse = (value) => value.split("").reverse().join("");
    const matchedWord = words.find(
      (w) => w === selected || w === reverse(selected),
    );
    if (!matchedWord || found.includes(matchedWord)) return;
    const next = [...found, matchedWord];
    setFound(next);
    if (competitive) {
      const forwardIsWord = selected === matchedWord;
      const key = forwardIsWord
        ? `${matchedWord}|${r1 + 1}|${c1 + 1}|${r + 1}|${c + 1}`
        : `${matchedWord}|${r + 1}|${c + 1}|${r1 + 1}|${c1 + 1}`;
      const placements = [...foundPlacements, key];
      setFoundPlacements(placements);
      if (next.length === words.length) void finishRound(placements);
    } else if (next.length === words.length) scoreResult(game, 100, onResult);
  }

  return (
    <Shell game={game} reset={reset} mode={mode}>
      <p className="extra-hint">
        {competitive
          ? "Hard mode: find all 8 hidden words in the 10×10 grid. Words may run horizontally, vertically, diagonally or backwards. Select the first and last letters."
          : "Find the five words hidden in the grid. Words may run in different directions, including backwards."}
      </p>
      {loading ? (
        <p className="extra-status">
          Preparing your mixed-direction word grid…
        </p>
      ) : (
        <>
          <div
            className={`word-grid ${grid[0]?.length === 10 ? "word-grid-hard" : ""}`}
          >
            {grid.map((row, r) =>
              row.split("").map((ch, c) => (
                <button
                  key={`${r}-${c}`}
                  disabled={completed}
                  className={
                    first && first[0] === r && first[1] === c
                      ? "word-selected"
                      : ""
                  }
                  onClick={() => tap(r, c)}
                >
                  {ch}
                </button>
              )),
            )}
          </div>
          <div className="word-list word-list-single-row">
            {words.map((w) => (
              <span key={w} className={found.includes(w) ? "word-found" : ""}>
                {w}
              </span>
            ))}
          </div>
        </>
      )}
      <p className="extra-status">
        {message ||
          `Found ${found.length} / ${words.length}${completed ? " — challenge complete!" : ""}`}
      </p>
    </Shell>
  );
}

function Sudoku({ game, onResult, user, mode = "practice" }) {
  const competitive = mode === "competitive";
  const solution = [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 4, 5, 6, 7, 8, 9, 1, 2, 3, 7, 8, 9, 1, 2, 3, 4,
    5, 6, 2, 3, 4, 5, 6, 7, 8, 9, 1, 5, 6, 7, 8, 9, 1, 2, 3, 4, 8, 9, 1, 2, 3,
    4, 5, 6, 7, 3, 4, 5, 6, 7, 8, 9, 1, 2, 6, 7, 8, 9, 1, 2, 3, 4, 5, 9, 1, 2,
    3, 4, 5, 6, 7, 8,
  ];
  const makePracticePuzzle = () =>
    solution.map((v, i) =>
      [0, 2, 4, 6, 8].includes(Math.floor(i / 9) + ((i % 9) % 5)) ? 0 : v,
    );
  const [givens, setGivens] = useState(makePracticePuzzle);
  const [cells, setCells] = useState(givens);
  const [selected, setSelected] = useState(0);
  const [message, setMessage] = useState("");
  const [attemptId, setAttemptId] = useState(null);
  const [loading, setLoading] = useState(competitive);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (!competitive) return undefined;
    let active = true;
    (async () => {
      try {
        const { data, error } = await supabase.rpc("zuniqo_sudoku_start_round");
        if (error) throw error;
        if (
          !data?.attempt_id ||
          !Array.isArray(data?.puzzle) ||
          data.puzzle.length !== 81
        )
          throw new Error("The server could not prepare the Sudoku challenge.");
        if (active) {
          const puzzle = data.puzzle.map(Number);
          setAttemptId(data.attempt_id);
          setGivens(puzzle);
          setCells(puzzle);
        }
      } catch (error) {
        if (active)
          setMessage(error.message || "Could not start ranked Sudoku.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [competitive]);

  function reset() {
    setSelected(0);
    setMessage("");
    setCompleted(false);
    if (competitive) {
      setLoading(true);
      setAttemptId(null);
      supabase
        .rpc("zuniqo_sudoku_start_round")
        .then(({ data, error }) => {
          if (error) throw error;
          if (
            !data?.attempt_id ||
            !Array.isArray(data?.puzzle) ||
            data.puzzle.length !== 81
          )
            throw new Error(
              "The server could not prepare the Sudoku challenge.",
            );
          const puzzle = data.puzzle.map(Number);
          setAttemptId(data.attempt_id);
          setGivens(puzzle);
          setCells(puzzle);
        })
        .catch((error) =>
          setMessage(error.message || "Could not restart ranked Sudoku."),
        )
        .finally(() => setLoading(false));
    } else {
      const puzzle = makePracticePuzzle();
      setGivens(puzzle);
      setCells(puzzle);
    }
  }

  async function submitGrid(next) {
    if (!competitive || !attemptId || submitting || completed) return;
    setSubmitting(true);
    setMessage("Checking your solution with the server…");
    try {
      const { data, error } = await supabase.rpc("zuniqo_sudoku_finish_round", {
        p_attempt_id: attemptId,
        p_grid: next,
        p_player_name:
          user?.user_metadata?.display_name ||
          user?.user_metadata?.username ||
          user?.email?.split("@")[0] ||
          "Player",
      });
      if (error) throw error;
      if (data?.correct) {
        setCompleted(true);
        setMessage(
          `Puzzle solved! +${Number(data.xp_awarded) || 50} monthly Competitive XP.`,
        );
        window.dispatchEvent(new Event("zuniqo:rank-updated"));
      } else
        setMessage(
          data?.message || "Not solved yet. Check the grid and try again.",
        );
    } catch (error) {
      setMessage(
        error.message || "The server could not verify this Sudoku solution.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function enter(value) {
    if (
      loading ||
      submitting ||
      completed ||
      (competitive && !attemptId) ||
      givens[selected] !== 0
    )
      return;
    const next = [...cells];
    next[selected] = value;
    setCells(next);
    setMessage("");
  }
  function clearSelected() {
    if (
      loading ||
      submitting ||
      completed ||
      (competitive && !attemptId) ||
      givens[selected] !== 0
    )
      return;
    const next = [...cells];
    next[selected] = 0;
    setCells(next);
    setMessage("");
  }
  function checkSolution() {
    if (!cells.every((x) => x >= 1 && x <= 9)) return;
    if (competitive) void submitGrid(cells);
    else if (cells.every((x, i) => x === solution[i])) {
      setCompleted(true);
      setMessage("Puzzle complete! +150 practice points.");
      scoreResult(game, 150, onResult);
    } else setMessage("Not solved yet. Check the rows, columns and boxes.");
  }

  return (
    <Shell game={game} reset={reset} mode={mode}>
      <p className="extra-hint">
        {competitive
          ? "Complete the server-generated puzzle. Your solution is checked on the server before XP is awarded."
          : "Select an empty square, then choose a number. This is a beginner practice puzzle."}
      </p>
      {loading ? (
        <p className="extra-status">Preparing your Sudoku challenge…</p>
      ) : (
        <>
          <div className="sudoku-grid">
            {cells.map((v, i) => (
              <button
                key={i}
                className={`${v ? "given" : ""} ${selected === i ? "chosen" : ""}`}
                onClick={() => setSelected(i)}
                disabled={completed}
              >
                {v || "·"}
              </button>
            ))}
          </div>
          <div className="sudoku-numbers">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <button
                key={n}
                onClick={() => enter(n)}
                disabled={submitting || completed}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="sudoku-numbers">
            <button onClick={clearSelected} disabled={submitting || completed}>
              CLEAR
            </button>
            <button
              onClick={checkSolution}
              disabled={
                submitting ||
                completed ||
                (competitive && !attemptId) ||
                !cells.every((x) => x >= 1 && x <= 9)
              }
            >
              CHECK SOLUTION
            </button>
          </div>
        </>
      )}
      <p className="extra-status">
        {message ||
          (competitive
            ? "Fill all 81 cells to submit your solution."
            : "Fill every empty square correctly.")}
      </p>
    </Shell>
  );
}

function BoardDuel({ game, onResult, checkers = false }) {
  const [board, setBoard] = useState(
    checkers ? initialCheckers() : initialChess(),
  );
  const [turn, setTurn] = useState(checkers ? "r" : "w");
  const [pick, setPick] = useState(-1);
  const [note, setNote] = useState(
    "White moves first. Take turns on this device.",
  );
  const reset = () => {
    setBoard(checkers ? initialCheckers() : initialChess());
    setTurn(checkers ? "r" : "w");
    setPick(-1);
    setNote("Red moves first. Take turns on this device.");
  };
  function choose(i) {
    const p = board[i];
    if (p && p[0] === turn) {
      setPick(i);
      return;
    }
    if (pick < 0) return;
    const from = Math.floor(pick / 8),
      to = Math.floor(i / 8),
      fc = pick % 8,
      tc = i % 8,
      piece = board[pick];
    let legal = false;
    if (checkers) {
      const dr = to - from,
        dc = Math.abs(tc - fc);
      legal =
        Math.abs(dr) === 1 &&
        dc === 1 &&
        !p &&
        ((turn === "r" && dr < 0) || (turn === "b" && dr > 0));
      if (Math.abs(dr) === 2 && dc === 2 && !p) {
        const mid = ((from + to) / 2) * 8 + (fc + tc) / 2;
        legal = !!board[mid] && board[mid][0] !== turn;
      }
    } else {
      const dr = to - from,
        dc = tc - fc,
        kind = piece[1];
      if (kind === "N")
        legal =
          ((Math.abs(dr) === 2 && Math.abs(dc) === 1) ||
            (Math.abs(dr) === 1 && Math.abs(dc) === 2)) &&
          (!p || p[0] !== turn);
      else if (kind === "P")
        legal =
          (dc === 0 && !p && (turn === "w" ? dr === -1 : dr === 1)) ||
          (Math.abs(dc) === 1 && Math.abs(dr) === 1 && p && p[0] !== turn);
      else if (kind === "K")
        legal =
          Math.max(Math.abs(dr), Math.abs(dc)) === 1 && (!p || p[0] !== turn);
      else if (kind === "R")
        legal = (dr === 0 || dc === 0) && (!p || p[0] !== turn);
      else if (kind === "B")
        legal = Math.abs(dr) === Math.abs(dc) && (!p || p[0] !== turn);
      else if (kind === "Q")
        legal =
          (dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc)) &&
          (!p || p[0] !== turn);
    }
    if (legal) {
      const n = [...board];
      if (checkers && Math.abs(to - from) === 2) {
        const mid = ((from + to) / 2) * 8 + (fc + tc) / 2;
        n[mid] = null;
      }
      n[i] = piece;
      n[pick] = null;
      setBoard(n);
      setTurn(checkers ? (turn === "r" ? "b" : "r") : turn === "w" ? "b" : "w");
      setNote(
        `${checkers ? (turn === "r" ? "Black" : "Red") : turn === "w" ? "Black" : "White"} to move.`,
      );
      setPick(-1);
      if (
        (checkers && n.filter((x) => x && x[0] !== turn).length === 0) ||
        (!checkers && p && p.endsWith("K"))
      ) {
        setNote(`${turn === "w" ? "White" : "Black"} wins. Round complete.`);
        scoreResult(game, 100, onResult);
      }
    } else {
      setNote(
        "That move is not allowed. Select one of your pieces and try again.",
      );
      setPick(-1);
    }
  }
  const label = checkers
    ? turn === "r"
      ? "Red"
      : "Black"
    : turn === "w"
      ? "White"
      : "Black";
  return (
    <Shell game={game} reset={reset}>
      <div
        className={`board-match ${checkers ? "checkers-match" : "chess-match"}`}
      >
        <div className="board-matchbar">
          <div>
            <span className="board-eyebrow">LIVE PRACTICE BOARD</span>
            <strong>{checkers ? "CHECKERS DUEL" : "CHESS ARENA"}</strong>
          </div>
          <span
            className={`turn-indicator ${turn === (checkers ? "r" : "w") ? "turn-light" : "turn-dark"}`}
          >
            <i />
            {label} to move
          </span>
        </div>
        <div className="board-statusline">
          <span className="board-status-dot" />
          {note}
        </div>
        <div className={`board-grid ${checkers ? "" : "chess-board-grid"}`}>
          {board.map((p, i) => {
            const row = Math.floor(i / 8),
              col = i % 8;
            return (
              <button
                key={i}
                aria-label={`${"abcdefgh"[col]}${8 - row}${p ? ` ${p}` : " empty"}`}
                className={`board-square ${(row + col) % 2 ? "dark" : "light"} ${pick === i ? "picked" : ""} ${!checkers && p ? "has-chess-piece" : ""}`}
                onClick={() => choose(i)}
              >
                {p ? (
                  checkers ? (
                    <span className={`checker-piece ${p}`}>●</span>
                  ) : (
                    <span
                      className={`chess-piece ${p[0] === "w" ? "white-piece" : "black-piece"}`}
                    >
                      {PIECES[p]}
                    </span>
                  )
                ) : null}
                {!checkers && col === 0 && (
                  <small className="board-coordinate rank-coordinate">
                    {8 - row}
                  </small>
                )}
                {!checkers && row === 7 && (
                  <small className="board-coordinate file-coordinate">
                    {"abcdefgh"[col]}
                  </small>
                )}
              </button>
            );
          })}
        </div>
        <div className="board-playerbar">
          <div
            className={`board-player ${turn === "b" ? "active-player" : ""}`}
          >
            <span className="player-piece black-player-piece">♚</span>
            <div>
              <b>BLACK</b>
              <small>Player 2</small>
            </div>
            <em>{turn === "b" ? "TURN" : "READY"}</em>
          </div>
          <div
            className={`board-player ${turn === "w" ? "active-player" : ""}`}
          >
            <span className="player-piece white-player-piece">♔</span>
            <div>
              <b>WHITE</b>
              <small>Player 1</small>
            </div>
            <em>{turn === "w" ? "TURN" : "READY"}</em>
          </div>
        </div>
      </div>
      <p className="extra-hint">
        Local pass-and-play: two people take turns on this device. This practice
        version uses basic piece movement, not full tournament rules.
      </p>
    </Shell>
  );
}

export default function ExtraGames({
  game,
  onResult,
  user,
  mode = "practice",
}) {
  if (game.id === "tictactoe")
    return <TicTacToe game={game} onResult={onResult} />;
  if (game.id === "memory")
    return <Memory game={game} onResult={onResult} user={user} mode={mode} />;
  if (game.id === "typing")
    return <Typing game={game} onResult={onResult} user={user} mode={mode} />;
  if (game.id === "2048")
    return <Game2048 game={game} onResult={onResult} user={user} mode={mode} />;
  if (game.id === "wordsearch")
    return (
      <WordSearch game={game} onResult={onResult} user={user} mode={mode} />
    );
  if (game.id === "sudoku")
    return <Sudoku game={game} onResult={onResult} user={user} mode={mode} />;
  if (game.id === "chess")
    return <BoardComputer game={game} onResult={onResult} mode={mode} />;

  if (game.id === "checkers")
    return (
      <BoardComputer game={game} onResult={onResult} checkers mode={mode} />
    );
  return null;
}
export { extraGames };
