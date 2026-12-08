import { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";

const CHESS_PIECES = {
  w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
  b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" },
};

const VALUES = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 20000 };

function evaluateChess(game) {
  let score = 0;
  const board = game.board();

  board.forEach((row, r) => {
    row.forEach((piece, c) => {
      if (!piece) return;

      const center = 7 - (Math.abs(3.5 - r) + Math.abs(3.5 - c));
      let value = VALUES[piece.type] + center * (piece.type === "p" ? 2 : 4);

      if (piece.type === "p") {
        value += piece.color === "w" ? (6 - r) * 7 : (r - 1) * 7;
      }

      score += piece.color === "w" ? value : -value;
    });
  });

  return score;
}

function chessSearch(game, depth, alpha, beta, ply = 0) {
  if (game.isCheckmate()) return -100000 + ply;
  if (game.isDraw() || game.isStalemate()) return 0;
  if (depth <= 0) {
    const whiteScore = evaluateChess(game);
    return game.turn() === "w" ? whiteScore : -whiteScore;
  }

  const moves = game
    .moves({ verbose: true })
    .sort(
      (a, b) =>
        (b.captured ? VALUES[b.captured] : 0) -
        (a.captured ? VALUES[a.captured] : 0),
    );

  let best = -Infinity;

  for (const move of moves) {
    game.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q",
    });

    const score = -chessSearch(game, depth - 1, -beta, -alpha, ply + 1);
    game.undo();

    best = Math.max(best, score);
    alpha = Math.max(alpha, score);

    if (alpha >= beta) break;
  }

  return best;
}

function findChessMove(game) {
  const moves = game.moves({ verbose: true });
  let bestMove = null;
  let bestScore = -Infinity;

  for (const move of moves) {
    const copy = new Chess(game.fen());
    copy.move({
      from: move.from,
      to: move.to,
      promotion: move.promotion || "q",
    });

    const score = -chessSearch(copy, 2, -Infinity, Infinity, 1);

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove;
}

function initialCheckersBoard() {
  return Array.from({ length: 64 }, (_, i) => {
    const r = Math.floor(i / 8);
    const c = i % 8;

    if ((r + c) % 2 === 0) return null;
    if (r < 3) return "b";
    if (r > 4) return "r";
    return null;
  });
}

function checkerMoves(board, player, onlyCaptures = false) {
  const directions = {
    r: [-1],
    b: [1],
    rk: [-1, 1],
    bk: [-1, 1],
  };

  const captures = [];

  function explore(current, from, piece, path) {
    const row = Math.floor(from / 8);
    const col = from % 8;
    let found = false;

    for (const dr of directions[piece] || []) {
      for (const dc of [-1, 1]) {
        const mr = row + dr;
        const mc = col + dc;
        const tr = row + dr * 2;
        const tc = col + dc * 2;

        if (tr < 0 || tr > 7 || tc < 0 || tc > 7) continue;

        const middle = mr * 8 + mc;
        const target = tr * 8 + tc;
        const enemy = current[middle];

        if (enemy && enemy[0] !== player && !current[target]) {
          found = true;

          const next = [...current];
          next[from] = null;
          next[middle] = null;

          let movedPiece = piece;
          const crowned =
            (piece === "r" && tr === 0) || (piece === "b" && tr === 7);

          if (crowned) movedPiece = `${piece}k`;
          next[target] = movedPiece;

          const nextPath = [...path, target];

          if (crowned) {
            captures.push(nextPath);
          } else {
            const before = captures.length;
            explore(next, target, movedPiece, nextPath);

            if (captures.length === before) captures.push(nextPath);
          }
        }
      }
    }

    return found;
  }

  for (let i = 0; i < 64; i++) {
    const piece = board[i];
    if (!piece || piece[0] !== player) continue;
    explore(board, i, piece, [i]);
  }

  if (captures.length) return captures;
  if (onlyCaptures) return [];

  const moves = [];

  for (let i = 0; i < 64; i++) {
    const piece = board[i];
    if (!piece || piece[0] !== player) continue;

    const row = Math.floor(i / 8);
    const col = i % 8;

    for (const dr of directions[piece]) {
      for (const dc of [-1, 1]) {
        const r = row + dr;
        const c = col + dc;

        if (r < 0 || r > 7 || c < 0 || c > 7) continue;

        const target = r * 8 + c;
        if (!board[target]) moves.push([i, target]);
      }
    }
  }

  return moves;
}

function applyCheckerMove(board, path) {
  const next = [...board];
  const from = path[0];
  const piece = next[from];

  next[from] = null;

  for (let i = 1; i < path.length; i++) {
    const previous = path[i - 1];
    const target = path[i];

    if (Math.abs(Math.floor(target / 8) - Math.floor(previous / 8)) === 2) {
      const middle = (previous + target) / 2;
      next[middle] = null;
    }
  }

  const final = path[path.length - 1];
  const row = Math.floor(final / 8);

  const crowned = (piece === "r" && row === 0) || (piece === "b" && row === 7);

  next[final] = crowned ? `${piece[0]}k` : piece;

  return next;
}

function evaluateCheckers(board) {
  let score = 0;

  board.forEach((piece, i) => {
    if (!piece) return;

    const row = Math.floor(i / 8);
    const col = i % 8;
    const king = piece.endsWith("k");
    const center = 3.5 - Math.abs(3.5 - col);

    let value = king ? 190 : 100;
    value += center * 4;

    if (!king) {
      value += piece[0] === "b" ? row * 5 : (7 - row) * 5;
    }

    score += piece[0] === "b" ? value : -value;
  });

  return score;
}

function checkersSearch(board, player, depth, alpha, beta) {
  const moves = checkerMoves(board, player);

  if (!moves.length) return player === "b" ? -10000 : 10000;
  if (depth === 0) return evaluateCheckers(board);

  const maximizing = player === "b";
  let best = maximizing ? -Infinity : Infinity;

  for (const path of moves) {
    const next = applyCheckerMove(board, path);
    const score = checkersSearch(
      next,
      player === "b" ? "r" : "b",
      depth - 1,
      alpha,
      beta,
    );

    if (maximizing) {
      best = Math.max(best, score);
      alpha = Math.max(alpha, best);
    } else {
      best = Math.min(best, score);
      beta = Math.min(beta, best);
    }

    if (beta <= alpha) break;
  }

  return best;
}

function findCheckerMove(board) {
  const moves = checkerMoves(board, "b");
  let best = null;
  let bestScore = -Infinity;

  for (const path of moves) {
    const next = applyCheckerMove(board, path);
    const score = checkersSearch(next, "r", 4, -Infinity, Infinity);

    if (score > bestScore) {
      bestScore = score;
      best = path;
    }
  }

  return best;
}

export function BoardComputer({
  game,
  onResult,
  checkers = false,
  mode = "practice",
}) {
  const chessRef = useRef(new Chess());
  const [fen, setFen] = useState(chessRef.current.fen());
  const [board, setBoard] = useState(initialCheckersBoard);
  const [selected, setSelected] = useState(-1);
  const [thinking, setThinking] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState(
    checkers
      ? "You are Red. Make your move."
      : "You are White. Make your move.",
  );
  const [turn, setTurn] = useState(checkers ? "r" : "w");
  const [movesPlayed, setMovesPlayed] = useState(0);
  const [capturedByYou, setCapturedByYou] = useState([]);
  const [capturedByComputer, setCapturedByComputer] = useState([]);

  const chessBoard = useMemo(() => chessRef.current.board(), [fen]);

  const reset = () => {
    chessRef.current = new Chess();
    setFen(chessRef.current.fen());
    setBoard(initialCheckersBoard());
    setSelected(-1);
    setThinking(false);
    setDone(false);
    setTurn(checkers ? "r" : "w");
    setMovesPlayed(0);
    setCapturedByYou([]);
    setCapturedByComputer([]);
    setMessage(
      checkers
        ? "You are Red. Make your move."
        : "You are White. Make your move.",
    );
  };

  function finish(won, text) {
    setDone(true);
    setThinking(false);
    setMessage(text);

    if (mode === "practice") {
      onResult?.({
        gameId: game.id,
        gameName: game.name,
        score: won ? 100 : 20,
        detail: text,
      });
    }
  }

  useEffect(() => {
    if (checkers || done || turn !== "b") return undefined;

    setThinking(true);

    const timer = window.setTimeout(() => {
      const gameCopy = new Chess(chessRef.current.fen());
      const move = findChessMove(gameCopy);

      if (!move) {
        finish(false, "No legal computer move. You win!");
        return;
      }

      const played = chessRef.current.move({
        from: move.from,
        to: move.to,
        promotion: move.promotion || "q",
      });
      if (played?.captured) {
        setCapturedByComputer((current) => [...current, { color: "w", type: played.captured }]);
      }

      setFen(chessRef.current.fen());
      setThinking(false);

      if (chessRef.current.isCheckmate()) {
        finish(false, "Checkmate. Computer wins this game.");
      } else if (chessRef.current.isDraw()) {
        finish(false, "The game is a draw.");
      } else {
        setMessage(
          chessRef.current.isCheck()
            ? "Computer moved. Your king is in check!"
            : "Computer moved. Your turn.",
        );
        setTurn("w");
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [fen, turn, checkers, done]);

  function chessClick(square) {
    if (done || thinking || turn !== "w") return;

    const gameState = chessRef.current;
    const piece = gameState.get(square);

    if (selected === -1) {
      if (piece?.color === "w") setSelected(square);
      return;
    }

    if (piece?.color === "w") {
      setSelected(square);
      return;
    }

    try {
      const played = gameState.move({
        from: selected,
        to: square,
        promotion: "q",
      });
      if (played?.captured) {
        setCapturedByYou((current) => [...current, { color: "b", type: played.captured }]);
      }

      setSelected(-1);
      setFen(gameState.fen());
      setTurn("b");
      setMovesPlayed((n) => n + 1);

      if (gameState.isCheckmate()) {
        finish(true, "Checkmate! You defeated the computer.");
      } else if (gameState.isDraw()) {
        finish(false, "The game is a draw.");
      } else {
        setMessage(
          gameState.isCheck()
            ? "Check! Computer's turn."
            : "Computer is thinking…",
        );
      }
    } catch {
      setSelected(-1);
      setMessage("That move is illegal. Select another move.");
    }
  }

  useEffect(() => {
    if (!checkers || turn !== "b" || done) return undefined;

    setThinking(true);

    const timer = window.setTimeout(() => {
      const move = findCheckerMove(board);

      if (!move) {
        finish(true, "You win! The computer has no legal moves.");
        return;
      }

      const next = applyCheckerMove(board, move);
      setBoard(next);
      setThinking(false);
      setTurn("r");
      setMovesPlayed((n) => n + 1);

      if (!checkerMoves(next, "r").length) {
        finish(false, "Computer wins! You have no legal moves.");
      } else {
        setMessage("Computer moved. Your turn.");
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [board, turn, checkers, done]);

  function checkerClick(index) {
    if (done || thinking || turn !== "r") return;

    const piece = board[index];

    if (piece?.[0] === "r") {
      setSelected(index);
      setMessage("Choose a highlighted legal square.");
      return;
    }

    if (selected < 0) return;

    const legal = checkerMoves(board, "r");
    const move = legal.find(
      (path) => path[0] === selected && path[path.length - 1] === index,
    );

    if (!move) {
      setSelected(-1);
      setMessage("Illegal move. Captures are mandatory when available.");
      return;
    }

    const next = applyCheckerMove(board, move);
    setBoard(next);
    setSelected(-1);
    setMovesPlayed((n) => n + 1);

    if (!checkerMoves(next, "b").length) {
      finish(true, "You win! The computer has no legal moves.");
    } else {
      setTurn("b");
      setMessage("Computer is thinking…");
    }
  }

  const legalCheckerTargets =
    checkers && selected >= 0
      ? checkerMoves(board, "r")
          .filter((path) => path[0] === selected)
          .map((path) => path[path.length - 1])
      : [];

  const legalChessTargets =
    !checkers && selected !== -1
      ? chessRef.current
          .moves({ square: selected, verbose: true })
          .map((m) => m.to)
      : [];

  return (
    <div className="extra-game">
      <div className="extra-game-heading">
        <div>
          <span className="extra-kicker">ZUNIQO ARCADE / PRACTICE</span>
          <h2>{game.name}</h2>
          <p>Challenge the computer opponent.</p>
        </div>
        <button className="extra-reset" onClick={reset}>
          RESTART ↻
        </button>
      </div>

      <div
        className={`board-match ${checkers ? "checkers-match" : "chess-match"}`}
      >
        <div className="board-matchbar">
          <div>
            <span className="board-eyebrow">COMPUTER CHALLENGE</span>
            <strong>{checkers ? "CHECKERS ARENA" : "CHESS ARENA"}</strong>
          </div>
          <span className="turn-indicator">
            {thinking
              ? "COMPUTER THINKING…"
              : done
                ? "GAME OVER"
                : checkers
                  ? turn === "r"
                    ? "YOUR TURN"
                    : "COMPUTER TURN"
                  : turn === "w"
                    ? "YOUR TURN"
                    : "COMPUTER TURN"}
          </span>
        </div>

        <div className="board-statusline">
          <span className="board-status-dot" />
          {message}
        </div>

        <div className={checkers ? "board-grid-wrap" : "chess-board-layout"}>
        <div className={`board-grid ${checkers ? "" : "chess-board-grid"}`}>
          {(checkers ? board : chessBoard.flat()).map((piece, i) => {
            const row = Math.floor(i / 8);
            const col = i % 8;
            const square = `${"abcdefgh"[col]}${8 - row}`;
            const isSelected = checkers ? selected === i : selected === square;
            const highlighted = checkers
              ? legalCheckerTargets.includes(i)
              : legalChessTargets.includes(square);

            return (
              <button
                key={i}
                aria-label={`${square}${piece ? ` ${typeof piece === "string" ? piece : piece.type}` : " empty"}`}
                className={`board-square ${(row + col) % 2 ? "dark" : "light"} ${isSelected ? "picked" : ""} ${highlighted ? "legal-target" : ""} ${!checkers && piece ? "has-chess-piece" : ""}`}
                disabled={done || thinking}
                onClick={() =>
                  checkers ? checkerClick(i) : chessClick(square)
                }
              >
                {piece &&
                  (checkers ? (
                    <span className={`checker-piece ${piece[0]}`}>
                      {piece.endsWith("k") ? "♛" : "●"}
                    </span>
                  ) : (
                    <span
                      className={`chess-piece ${piece.color === "w" ? "white-piece" : "black-piece"}`}
                    >
                      {CHESS_PIECES[piece.color][piece.type]}
                    </span>
                  ))}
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

        {!checkers && (
          <div className="chess-captures">
            <div className="chess-capture-row">
              <strong>CAPTURED BY YOU</strong>
              <span>{capturedByYou.length ? capturedByYou.map((piece, index) => (
                <span className="chess-captured-piece" key={`you-${index}`}>{CHESS_PIECES[piece.color][piece.type]}</span>
              )) : <small>None yet</small>}</span>
            </div>
            <div className="chess-capture-row">
              <strong>CAPTURED BY COMPUTER</strong>
              <span>{capturedByComputer.length ? capturedByComputer.map((piece, index) => (
                <span className="chess-captured-piece" key={`computer-${index}`}>{CHESS_PIECES[piece.color][piece.type]}</span>
              )) : <small>None yet</small>}</span>
            </div>
          </div>
        )}

        </div>

        <div className="board-playerbar">
          <div className="board-player">
            <span className="player-piece black-player-piece">♚</span>
            <div>
              <b>COMPUTER</b>
              <small>Black</small>
            </div>
            <em>{turn === "b" && !done ? "TURN" : "READY"}</em>
          </div>
          <div className="board-player">
            <span className="player-piece white-player-piece">♔</span>
            <div>
              <b>YOU</b>
              <small>{checkers ? "Red" : "White"}</small>
            </div>
            <em>
              {turn === (checkers ? "r" : "w") && !done ? "TURN" : "READY"}
            </em>
          </div>
        </div>
      </div>

      <p className="extra-hint">
        {checkers
          ? "Captures are mandatory. Continue jumping when another capture is available. Reach the opposite end to become a king."
          : "Full chess rules are enabled, including two-square first pawn moves, castling, en passant, check, checkmate and promotion."}
      </p>
      <p className="extra-status">Moves played: {movesPlayed}</p>
    </div>
  );
}
