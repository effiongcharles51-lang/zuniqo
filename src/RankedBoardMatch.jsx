import { useCallback, useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import { supabase } from "./supabase";

const CHESS_GLYPHS = { K:"♔", Q:"♕", R:"♖", B:"♗", N:"♘", P:"♙", k:"♚", q:"♛", r:"♜", b:"♝", n:"♞", p:"♟" };
const EMPTY = Array.from({ length: 8 }, () => Array(8).fill(""));

function chessBoardFromFen(fen) {
  const rows = (fen || "").split(" ")[0]?.split("/") || [];
  if (rows.length !== 8) return EMPTY;
  return rows.map((row) => {
    const cells = [];
    for (const char of row) {
      if (/^[1-8]$/.test(char)) for (let i = 0; i < Number(char); i += 1) cells.push("");
      else cells.push(char);
    }
    return cells.slice(0, 8);
  });
}

function squareName(row, col) { return `${"abcdefgh"[col]}${8 - row}`; }

function getCapturedChessPieces(moveHistory = []) {
  const chess = new Chess();
  const byWhite = [];
  const byBlack = [];
  for (const entry of moveHistory) {
    const uci = typeof entry?.uci === "string" ? entry.uci : "";
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci[4];
    if (!/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) continue;
    const mover = chess.turn();
    try {
      const played = chess.move({ from, to, ...(promotion ? { promotion } : {}) });
      if (played?.captured) {
        const captured = { color: mover === "w" ? "b" : "w", type: played.captured };
        (mover === "w" ? byWhite : byBlack).push(captured);
      }
    } catch {
      // Older or malformed history entries are ignored; the server remains authoritative.
    }
  }
  return { byWhite, byBlack };
}

export default function RankedBoardMatch({ gameId, user, onExit, initialMatchId = "", practiceMode = false }) {
  const gameName = gameId === "chess" ? "CHESS BATTLE" : "CHECKERS ARENA";
  const [queue, setQueue] = useState("checking");
  const [matchId, setMatchId] = useState(initialMatchId);
  const [match, setMatch] = useState(null);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const call = useCallback(async (body) => {
    const { data, error: invokeError } = await supabase.functions.invoke("zuniqo-ranked-board", { body });
    if (invokeError) throw invokeError;
    if (data?.error) throw new Error(data.error);
    return data;
  }, []);

  const loadMatch = useCallback(async (id) => {
    if (!id) return;
    const data = await call({ action: "get_match", match_id: id });
    setMatch(data.match || null);
    setSelected(null);
    if (data.match?.status === "completed") {
      setQueue("completed");
      if (!practiceMode) window.dispatchEvent(new Event("zuniqo:rank-updated"));
    }
  }, [call, practiceMode]);

  const checkQueue = useCallback(async () => {
    const data = await call({ action: "queue_status", game_id: gameId });
    if (data.status === "matched" && data.match_id) {
      setMatchId(data.match_id);
      setQueue("matched");
      await loadMatch(data.match_id);
    } else setQueue(data.status || "idle");
  }, [call, gameId, loadMatch]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (initialMatchId) {
          setMatchId(initialMatchId); setQueue("matched");
          const loaded = await call({ action: "get_match", match_id: initialMatchId });
          if (alive) setMatch(loaded.match || null);
          return;
        }
        if (practiceMode) {
          if (alive) { setError("This friendly match could not be opened. Reopen it from your friend notifications."); setQueue("idle"); }
          return;
        }
        const data = await call({ action: "queue_status", game_id: gameId });
        if (!alive) return;
        if (data.status === "matched" && data.match_id) {
          setMatchId(data.match_id); setQueue("matched");
          const loaded = await call({ action: "get_match", match_id: data.match_id });
          if (alive) setMatch(loaded.match || null);
        } else setQueue(data.status || "idle");
      } catch (e) { if (alive) { setError(e.message || "Could not check matchmaking."); setQueue("idle"); } }
    })();
    return () => { alive = false; };
  }, [call, gameId, initialMatchId, practiceMode]);

  useEffect(() => {
    if (queue !== "waiting") return undefined;
    const timer = window.setInterval(() => {
      void checkQueue().catch((e) => setError(e.message || "Matchmaking check failed."));
    }, 1800);
    return () => window.clearInterval(timer);
  }, [queue, checkQueue]);

  useEffect(() => {
    if (!matchId || !match || match.status !== "active") return undefined;
    const timer = window.setInterval(() => {
      void loadMatch(matchId).catch((e) => setError(e.message || "Could not refresh the match."));
    }, 1800);
    const channel = supabase.channel(`zuniqo-board-${matchId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "zuniqo_board_matches", filter: `id=eq.${matchId}` }, () => {
        void loadMatch(matchId).catch((e) => setError(e.message || "Could not refresh the match."));
      }).subscribe();
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, [matchId, match?.status, loadMatch]);

  async function joinQueue() {
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await call({ action: "join", game_id: gameId });
      if (data.status === "matched" && data.match_id) {
        setMatchId(data.match_id); setQueue("matched"); await loadMatch(data.match_id);
        setNotice("Opponent found. Your ranked match is ready.");
      } else setQueue("waiting");
    } catch (e) { setError(e.message || "Could not enter matchmaking."); }
    finally { setBusy(false); }
  }

  async function cancelQueue() {
    setBusy(true); setError("");
    try { await call({ action: "cancel_queue" }); setQueue("idle"); setNotice("Matchmaking cancelled."); }
    catch (e) { setError(e.message || "Could not cancel matchmaking."); }
    finally { setBusy(false); }
  }

  async function exitPanel() {
    if (queue === "waiting") {
      try { await call({ action: "cancel_queue" }); } catch { /* queue expires automatically after five minutes */ }
    }
    onExit?.();
  }

  async function makeMove(from, to) {
    if (!match || match.status !== "active" || match.current_turn_user_id !== user.id || busy) return;
    setBusy(true); setError("");
    try {
      let payload = { action: "move", match_id: match.id, from, to };
      if (gameId === "chess") {
        const board = chessBoardFromFen(match.fen);
        const moving = board[from[0]][from[1]];
        if ((moving === "P" && to[0] === 0) || (moving === "p" && to[0] === 7)) payload.promotion = "q";
        payload.from = squareName(from[0], from[1]);
        payload.to = squareName(to[0], to[1]);
      }
      const data = await call(payload);
      setMatch(data.match || null); setSelected(null);
      if (data.match?.status === "completed") {
        setQueue("completed");
        if (!practiceMode) window.dispatchEvent(new Event("zuniqo:rank-updated"));
      }
    } catch (e) { setError(e.message || "That move was rejected."); }
    finally { setBusy(false); }
  }

  async function resign() {
    if (!match || match.status !== "active" || busy) return;
    if (!window.confirm("Resign this match? Your opponent will receive the win.")) return;
    setBusy(true); setError("");
    try {
      const data = await call({ action: "resign", match_id: match.id });
      setMatch(data.match || null); setQueue("completed"); setSelected(null);
      if (!practiceMode) window.dispatchEvent(new Event("zuniqo:rank-updated"));
      setNotice(practiceMode ? "Friendly match ended. No Competitive XP was awarded." : "Match resigned. The result has been recorded.");
    } catch (e) { setError(e.message || "Could not resign."); }
    finally { setBusy(false); }
  }

  function handleSquare(row, col) {
    if (!match || match.status !== "active" || match.current_turn_user_id !== user.id || busy) return;
    const isBlack = gameId === "chess" ? user.id === match.player2_id : user.id === match.player2_id;
    const board = gameId === "chess" ? chessBoardFromFen(match.fen) : (match.board_state?.board || EMPTY);
    const actual = isBlack ? [7-row, 7-col] : [row, col];
    const piece = board[actual[0]]?.[actual[1]] || "";
    const mine = gameId === "chess" ? (isBlack ? piece === piece.toLowerCase() && piece !== "" : piece === piece.toUpperCase() && piece !== "")
      : (piece && piece.toLowerCase() === (isBlack ? "b" : "r"));
    if (!selected) { if (mine) setSelected(actual); return; }
    if (selected[0] === actual[0] && selected[1] === actual[1]) { setSelected(null); return; }
    if (mine) { setSelected(actual); return; }
    void makeMove(selected, actual);
  }

  const displayBoard = useMemo(() => {
    if (!match) return EMPTY;
    const board = gameId === "chess" ? chessBoardFromFen(match.fen) : (match.board_state?.board || EMPTY);
    const flip = user.id === match.player2_id;
    return Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => {
      const rr = flip ? 7-r : r; const cc = flip ? 7-c : c;
      return { piece: board[rr]?.[cc] || "", actual: [rr,cc], row: r, col: c };
    }));
  }, [match, gameId, user.id]);

  const captured = useMemo(
    () => gameId === "chess" ? getCapturedChessPieces(match?.move_history || []) : { byWhite: [], byBlack: [] },
    [gameId, match?.move_history],
  );
  const capturedByYou = user.id === match?.player1_id ? captured.byWhite : captured.byBlack;
  const capturedByOpponent = user.id === match?.player1_id ? captured.byBlack : captured.byWhite;
  const myTurn = match?.status === "active" && match.current_turn_user_id === user.id;
  const result = match?.status === "completed"
    ? (match.is_draw ? "DRAW" : match.winner_id === user.id ? "VICTORY" : "DEFEAT") : "";

  return <section className="ranked-board-panel">
    <div className="ranked-board-panel-head"><div><span className="eyebrow">{practiceMode ? "FRIEND PRACTICE MATCH" : "RANKED MULTIPLAYER"}</span><h3>{gameName}</h3><p>{practiceMode ? "Play with your friend · No Competitive XP or leaderboard changes" : "Server-validated moves · +20 XP win · +1 XP loss · +5 XP draw"}</p></div><button className="secondary-button" onClick={exitPanel}>BACK TO GAMES</button></div>
    {!match ? <div className="ranked-board-queue">
      <div className="ranked-board-emblem">{gameId === "chess" ? "♟" : "●"}</div>
      <h4>{practiceMode ? "FRIEND MATCH NOT FOUND" : queue === "waiting" ? "SEARCHING FOR AN OPPONENT…" : "READY FOR A RANKED MATCH?"}</h4>
      <p>{practiceMode ? "This friendly match could not be loaded. Reopen the accepted invitation from your notifications." : gameId === "chess" ? "Full legal chess moves are checked on the server, including check, checkmate, castling, en passant and promotion." : "Captures are mandatory. Multi-jumps and king promotion are checked by the server."}</p>
      {practiceMode ? <button className="primary-button" onClick={() => onExit?.()}>BACK TO GAMES</button> : queue === "waiting" ? <button className="secondary-button" disabled={busy} onClick={cancelQueue}>CANCEL SEARCH</button> : <button className="primary-button" disabled={busy || queue === "checking"} onClick={joinQueue}>{busy ? "CONNECTING…" : "FIND RANKED MATCH ↗"}</button>}
    </div> : <div className="ranked-board-live">
      <div className="ranked-board-status"><strong>{result || (myTurn ? "YOUR TURN" : "OPPONENT'S TURN")}</strong><span>{match.status === "active" ? "● LIVE" : "COMPLETED"}</span></div>
      <div className="ranked-board-players"><span>{match.player1_name}{match.player1_id === user.id ? " (YOU)" : ""}</span><b>VS</b><span>{match.player2_name}{match.player2_id === user.id ? " (YOU)" : ""}</span></div>
      <div className={gameId === "chess" ? "chess-board-layout" : "board-grid-wrap"}>
      <div className={`ranked-board-grid ${gameId === "checkers" ? "checkers-board-grid" : "chess-board-grid"}`}>
        {displayBoard.flat().map((cell) => {
          const chosen = selected?.[0] === cell.actual[0] && selected?.[1] === cell.actual[1];
          const dark = (cell.row + cell.col) % 2 === (gameId === "checkers" ? 1 : 0);
          const piece = cell.piece;
          const checkersKing = gameId === "checkers" && piece && piece === piece.toUpperCase();
          return <button key={`${cell.row}-${cell.col}`} type="button" disabled={!myTurn || busy || match.status !== "active"} onClick={() => handleSquare(cell.row,cell.col)} className={`ranked-board-square ${dark ? "dark" : "light"} ${chosen ? "chosen" : ""}`} aria-label={`row ${cell.row+1} column ${cell.col+1}`}>
            {gameId === "chess" ? <span className={`chess-piece ${piece && piece === piece.toUpperCase() ? "white-piece" : "black-piece"}`}>{CHESS_GLYPHS[piece] || ""}</span>
              : piece ? <span className={`checkers-piece ${piece.toLowerCase()==="r" ? "red-piece" : "black-checker-piece"} ${checkersKing ? "king" : ""}`}>{checkersKing ? "♛" : ""}</span> : null}
          </button>;
        })}
      </div>
      {gameId === "chess" && <div className="chess-captures ranked-captures">
        <div className="chess-capture-row"><strong>CAPTURED BY YOU</strong><span>{capturedByYou.length ? capturedByYou.map((piece, index) => <span className="chess-captured-piece" key={`you-${index}`}>{CHESS_GLYPHS[piece.color === "w" ? piece.type.toUpperCase() : piece.type]}</span>) : <small>None yet</small>}</span></div>
        <div className="chess-capture-row"><strong>CAPTURED BY OPPONENT</strong><span>{capturedByOpponent.length ? capturedByOpponent.map((piece, index) => <span className="chess-captured-piece" key={`opponent-${index}`}>{CHESS_GLYPHS[piece.color === "w" ? piece.type.toUpperCase() : piece.type]}</span>) : <small>None yet</small>}</span></div>
      </div>}
      </div>
      <p className="ranked-board-help">{match.status === "completed" ? (practiceMode ? (match.is_draw ? "Friendly match drawn. No Competitive XP awarded." : match.winner_id === user.id ? "You won the friendly match. No Competitive XP awarded." : "Friendly match complete. No Competitive XP awarded.") : (match.is_draw ? "Draw — +5 XP each." : match.winner_id === user.id ? "You won — +20 XP awarded." : match.abandoned_by === user.id ? "You resigned — +1 XP awarded." : match.abandoned_by ? "Opponent resigned — +20 XP awarded to you." : "Match lost — +1 XP awarded.")) : myTurn ? "Select one of your pieces, then select its destination." : "Waiting for your opponent's move. The board refreshes automatically."}</p>
      {match.status === "active" && <button className="secondary-button" disabled={busy} onClick={resign}>{practiceMode ? "END FRIENDLY MATCH" : "RESIGN MATCH"}</button>}
      {match.status === "completed" && (practiceMode ? <button className="primary-button" onClick={() => onExit?.()}>BACK TO GAMES</button> : <button className="primary-button" onClick={() => { setMatch(null); setMatchId(""); setQueue("idle"); setNotice(""); }}>FIND ANOTHER MATCH</button>)}
    </div>}
    {notice && <p className="competitive-notice-inline">{notice}</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}
  </section>;
}
