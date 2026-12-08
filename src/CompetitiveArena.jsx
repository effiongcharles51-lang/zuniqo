import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";
import RankedBoardMatch from "./RankedBoardMatch";
import SquadWars from "./SquadWars";

const EMPTY = ["", "", "", "", "", "", "", "", ""];
const WIN_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

function getWinner(board = EMPTY) {
  for (const [a,b,c] of WIN_LINES) if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  return null;
}

const COMPETITIVE_GAMES = [
  { id:"tap", name:"TAP ARENA", type:"REACTION", icon:"⚡", mode:"single" },
  { id:"brain", name:"BRAIN ARENA", type:"LOGIC", icon:"🧠", mode:"single" },
  { id:"quiz", name:"QUIZ CLASH", type:"KNOWLEDGE", icon:"🎯", mode:"single" },
  { id:"strategy", name:"STRATEGY WARS", type:"TACTICS", icon:"♟", mode:"multiplayer-required" },
  { id:"words", name:"WORD MASTERS", type:"WORD SKILLS", icon:"Aa", mode:"single" },
  { id:"squad", name:"SQUAD WARS", type:"TEAM CHALLENGE", icon:"⚔", mode:"multiplayer-required" },
  { id:"chess", name:"CHESS BATTLE", type:"BOARD STRATEGY", icon:"♟", mode:"multiplayer-required" },
  { id:"tictactoe", name:"TIC-TAC-TOE ARENA", type:"QUICK DUEL", icon:"⊞", mode:"multiplayer-required" },
  { id:"wordsearch", name:"WORD SEARCH", type:"WORD PUZZLE", icon:"⌕", mode:"single" },
  { id:"sudoku", name:"SUDOKU ARENA", type:"NUMBER LOGIC", icon:"▦", mode:"single" },
  { id:"memory", name:"MEMORY MATCH", type:"MEMORY", icon:"◫", mode:"single" },
  { id:"checkers", name:"CHECKERS ARENA", type:"BOARD STRATEGY", icon:"●", mode:"multiplayer-required" },
  { id:"typing", name:"TYPING RUSH", type:"SPEED & ACCURACY", icon:"⌨", mode:"single" },
  { id:"2048", name:"2048 CHALLENGE", type:"NUMBER PUZZLE", icon:"▣", mode:"single" },
];

export default function CompetitiveArena({ user, onPlayComputer }) {
  const [selectedGameId, setSelectedGameId] = useState("tictactoe");
  const [multiplayerNotice, setMultiplayerNotice] = useState("");
  const [queueState, setQueueState] = useState("idle");
  const [matchId, setMatchId] = useState("");
  const [match, setMatch] = useState(null);
  const [stats, setStats] = useState(null);
  const [leaders, setLeaders] = useState([]);
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadStats = useCallback(async () => {
    if (!user?.id) return;
    const [mineResult, topResult, recentResult, strategyResult, boardResult] = await Promise.all([
      supabase.rpc("zuniqo_get_my_monthly_competitive_status"),
      supabase.rpc("zuniqo_get_monthly_competitive_leaderboard", { p_limit: 10 }),
      supabase.from("competitive_matches").select("id,player1_id,player2_id,player1_name,player2_name,winner_id,is_draw,status,created_at").or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`).order("created_at", { ascending: false }).limit(8),
      supabase.from("zuniqo_strategy_rooms").select("room_code,host_uid,guest_uid,host_name,guest_name,winner_uid,is_draw,status,match_mode,created_at").eq("match_mode", "ranked").or(`host_uid.eq.${user.id},guest_uid.eq.${user.id}`).order("created_at", { ascending: false }).limit(8),
      supabase.from("zuniqo_board_matches").select("id,game_id,player1_id,player2_id,player1_name,player2_name,winner_id,is_draw,status,match_mode,created_at").eq("match_mode", "ranked").or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`).order("created_at", { ascending: false }).limit(8),
    ]);
    const firstError = mineResult.error || topResult.error || recentResult.error || strategyResult.error || boardResult.error;
    if (firstError) setError(firstError.message || "Ranked statistics could not be loaded.");
    else setError("");
    setStats(mineResult.data || null);
    setLeaders(topResult.data || []);
    const strategyHistory = (strategyResult.data || []).map((room) => ({
      id: `strategy-${room.room_code}`,
      player1_name: room.host_name,
      player2_name: room.guest_name,
      winner_id: room.winner_uid,
      is_draw: room.is_draw,
      status: room.status,
      created_at: room.created_at,
    }));
    const boardHistory = (boardResult.data || []).map((match) => ({
      ...match, id: `board-${match.id}`, game_id: match.game_id,
    }));
    setHistory([...(recentResult.data || []), ...strategyHistory, ...boardHistory]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 8));
  }, [user?.id]);

  const loadMatch = useCallback(async (id) => {
    if (!id) return;
    const { data, error: fetchError } = await supabase.from("competitive_matches").select("*").eq("id", id).single();
    if (fetchError) { setError(fetchError.message); return; }
    setMatch(data);
    setQueueState(data.status === "active" ? "matched" : "completed");
    if (data.status === "completed") await loadStats();
  }, [loadStats]);

  useEffect(() => {
    void loadStats();
    const refreshRank = () => { void loadStats(); };
    window.addEventListener("zuniqo:rank-updated", refreshRank);
    return () => window.removeEventListener("zuniqo:rank-updated", refreshRank);
  }, [loadStats]);

  useEffect(() => {
    if (!matchId) return undefined;
    void loadMatch(matchId);
    const channel = supabase.channel(`zuniqo-match-${matchId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "competitive_matches", filter: `id=eq.${matchId}` }, (payload) => {
        setMatch(payload.new);
        if (payload.new.status === "completed") {
          setQueueState("completed");
          setNotice("Match complete. Your ranked result has been recorded.");
          void loadStats();
        }
      }).subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [matchId, loadMatch, loadStats]);

  useEffect(() => {
    if (queueState !== "waiting") return undefined;
    const timer = window.setInterval(async () => {
      const { data, error: pollError } = await supabase.rpc("zuniqo_competitive_queue_status");
      if (pollError) { setError(pollError.message); return; }
      if (data?.status === "matched" && data.match_id) {
        setMatchId(data.match_id);
        setQueueState("matched");
        setNotice("Opponent found. Match ready!");
      }
    }, 1800);
    return () => window.clearInterval(timer);
  }, [queueState]);

  async function joinQueue() {
    setBusy(true); setError(""); setNotice("");
    try {
      const { data, error: rpcError } = await supabase.rpc("zuniqo_join_competitive_queue", { p_game_id: "tictactoe" });
      if (rpcError) throw rpcError;
      if (data?.status === "matched" && data.match_id) {
        setMatchId(data.match_id); setQueueState("matched"); setNotice("Opponent found. Match ready!");
      } else setQueueState("waiting");
    } catch (e) { setError(e.message || "Could not enter matchmaking."); }
    finally { setBusy(false); }
  }

  async function cancelQueue() {
    setBusy(true); setError("");
    try {
      const { error: rpcError } = await supabase.rpc("zuniqo_cancel_competitive_queue");
      if (rpcError) throw rpcError;
      setQueueState("idle"); setNotice("Matchmaking cancelled.");
    } catch (e) { setError(e.message || "Could not cancel matchmaking."); }
    finally { setBusy(false); }
  }

  async function makeMove(cell) {
    if (!match || match.status !== "active" || match.current_turn_id !== user.id || match.board?.[cell]) return;
    setBusy(true); setError("");
    try {
      const { error: rpcError } = await supabase.rpc("zuniqo_play_tictactoe", { p_match_id: match.id, p_cell: cell });
      if (rpcError) throw rpcError;
      await loadMatch(match.id);
    } catch (e) { setError(e.message || "Move could not be saved."); }
    finally { setBusy(false); }
  }


  async function abandonMatch() {
    if (!match || match.status !== "active") return;
    if (!window.confirm("Abandon this match? Your opponent will receive the win. You will receive 0 XP.")) return;
    setBusy(true); setError("");
    try {
      const { error: rpcError } = await supabase.rpc("zuniqo_abandon_competitive_match", { p_match_id: match.id });
      if (rpcError) throw rpcError;
      await loadMatch(match.id);
      setNotice("Match forfeited. Your opponent has been awarded the win.");
    } catch (e) { setError(e.message || "Could not forfeit this match."); }
    finally { setBusy(false); }
  }

  function leaveMatch() {
    setMatchId(""); setMatch(null); setQueueState("idle"); setNotice(""); setError("");
    void loadStats();
  }

  const board = match?.board || EMPTY;
  const winner = useMemo(() => getWinner(board), [board]);
  const myMark = match ? (match.player1_id === user.id ? "X" : "O") : "";
  const myTurn = match?.status === "active" && match.current_turn_id === user.id;
  const isDraw = Boolean(match?.is_draw);
  const myResult = match?.status === "completed" ? (isDraw ? "DRAW" : match.winner_id === user.id ? "VICTORY" : "DEFEAT") : "";
  const xp = Number(stats?.xp || 0);
  const rating = Number(stats?.rating || 1000);
  const division = xp >= 10000 ? "DIAMOND" : xp >= 7500 ? "PLATINUM" : xp >= 5000 ? "GOLD" : xp >= 2500 ? "SILVER" : xp >= 1000 ? "BRONZE" : "ROOKIE";

  return <section className="competitive-arena">
    <div className="competitive-topline"><div><span className="rank-live-dot" /> MONTHLY SEASON · RANKED QUEUE</div><span>SKILL-BASED PLAY · XP ONLY</span></div>
    <div className="competitive-hero-card">
      <div><div className="eyebrow">YOUR COMPETITIVE JOURNEY</div><h2>PLAY. <span>PROVE.</span> PROGRESS.</h2><p>Play verified competitive challenges. Your XP and leaderboard position reset at the start of each new monthly season.</p></div>
      <div className="competitive-player-rank"><small>YOUR DIVISION</small><strong>{division}</strong><span>{xp.toLocaleString()} XP · {rating.toLocaleString()} rating</span></div>
    </div>
    <div className="competitive-stats-grid">
      <div><small>RANKED WINS</small><strong>{stats?.wins || 0}</strong></div>
      <div><small>LOSSES</small><strong>{stats?.losses || 0}</strong></div>
      <div><small>DRAWS</small><strong>{stats?.draws || 0}</strong></div>
      <div><small>MATCHES</small><strong>{stats?.matches_played || 0}</strong></div>
    </div>
    <div className="competitive-game-grid">
      {COMPETITIVE_GAMES.map((game) => <article className={`competitive-game-card ${selectedGameId === game.id ? "selected" : ""}`} key={game.id}>
        <div className="competitive-game-card-top"><span>{game.icon}</span><small>{game.mode === "multiplayer-required" ? "MULTIPLAYER REQUIRED" : game.mode === "both" ? "PRACTICE + MULTIPLAYER" : "SINGLE PLAYER"}</small></div>
        <h3>{game.name}</h3>
        <div className="competitive-game-actions">
          {game.id === "brain" || game.id === "tap" || game.id === "quiz" || game.id === "strategy" || game.id === "words" || game.id === "sudoku" || game.id === "typing" || game.id === "wordsearch" || game.id === "memory" || game.id === "2048" ? <button className="primary-button" onClick={() => { setMultiplayerNotice(""); onPlayComputer?.(game.id, "competitive"); }}>PLAY COMPETITIVE ↗</button> : game.id === "tictactoe" ? <button className="primary-button" onClick={() => { setSelectedGameId("tictactoe"); setMultiplayerNotice("Online ranked Tic-Tac-Toe is available. Find an opponent below."); }}>FIND PLAYER · ONLINE</button> : game.id === "chess" || game.id === "checkers" || game.id === "squad" ? <button className="primary-button" onClick={() => { setSelectedGameId(game.id); setMultiplayerNotice(""); }}>FIND PLAYER · ONLINE</button> : <button className="competitive-coming-soon" type="button" disabled title="Ranked scoring is not yet connected for this game.">{game.mode === "multiplayer-required" ? "MULTIPLAYER SETUP PENDING" : "RANKED MODE COMING SOON"}</button>}
        </div>
      </article>)}
    </div>
    {multiplayerNotice && <p className="competitive-notice-inline">{multiplayerNotice}</p>}
    {(selectedGameId === "chess" || selectedGameId === "checkers") && <RankedBoardMatch key={selectedGameId} gameId={selectedGameId} user={user} onExit={() => setSelectedGameId("tictactoe")} />}
    {selectedGameId === "squad" && <SquadWars key="squad-wars" user={user} onExit={() => setSelectedGameId("tictactoe")} />}
    {selectedGameId === "tictactoe" && (!match ? <div className="competitive-play-layout">
      <article className="competitive-queue-card"><div className="eyebrow">01 / FIND AN OPPONENT</div><div className="competitive-game-icon">✕<span>VS</span>○</div><h3>TIC-TAC-TOE ARENA</h3><p>Quick 1v1 ranked matches. Both players take turns live, and the server verifies every move and result.</p>
        {queueState === "waiting" ? <div className="queue-waiting"><span className="rank-live-dot" /> SEARCHING FOR AN OPPONENT…</div> : <div className="queue-waiting queue-idle">READY WHEN YOU ARE</div>}
        {queueState === "waiting" ? <button className="secondary-button" disabled={busy} onClick={cancelQueue}>{busy ? "PLEASE WAIT…" : "CANCEL SEARCH"}</button> : <button className="primary-button" disabled={busy} onClick={joinQueue}>{busy ? "CONNECTING…" : "FIND RANKED MATCH ↗"}</button>}
        <small className="competitive-footnote">Ranked rewards are experience points only. No entry fees or cash prizes.</small>
      </article>
      <article className="competitive-leader-card"><div className="eyebrow">02 / TOP PLAYERS</div><h3>SEASON LEADERBOARD</h3>{leaders.length ? leaders.map((item,index)=><div className="competitive-leader-row" key={item.user_id}><b>#{index+1}</b><span>{item.user_id === user.id ? "YOU" : (item.display_name || `PLAYER ${index+1}`)}</span><strong>{Number(item.xp).toLocaleString()} XP</strong></div>) : <p className="competitive-muted">No ranked results yet. Be among the first to play.</p>}</article>
    </div> : <div className="competitive-match-card">
      <div className="competitive-match-header"><div><div className="eyebrow">LIVE RANKED MATCH</div><h3>{myResult || (myTurn ? "YOUR TURN" : "OPPONENT'S TURN")}</h3></div><span className={match.status === "active" ? "match-live-tag" : "match-done-tag"}>{match.status === "active" ? "● LIVE" : "COMPLETED"}</span></div>
      <div className="competitive-versus"><div className={match.current_turn_id === match.player1_id && match.status === "active" ? "active-player" : ""}><b className="mark-x">X</b><span>{match.player1_name}{match.player1_id === user.id ? " (YOU)" : ""}</span></div><span>VS</span><div className={match.current_turn_id === match.player2_id && match.status === "active" ? "active-player" : ""}><b className="mark-o">O</b><span>{match.player2_name}{match.player2_id === user.id ? " (YOU)" : ""}</span></div></div>
      <div className="competitive-tic-board">{board.map((cell,index)=><button key={index} disabled={!myTurn || !!cell || busy || match.status !== "active"} onClick={()=>makeMove(index)} className={cell ? `mark-${cell.toLowerCase()}` : ""}>{cell}</button>)}</div>
      <p className="competitive-match-message">{match.status === "completed" ? (isDraw ? "The match ended in a draw. +5 XP each." : `${match.result_type === "forfeit" ? (match.abandoned_by === user.id ? "You abandoned the match. " : "Your opponent abandoned the match. ") : `${winner} wins. `}${match.winner_id === user.id ? "+20 XP awarded." : match.result_type === "forfeit" ? "0 XP awarded for abandoning." : "+1 XP awarded."}`) : myTurn ? `You are ${myMark}. Make your move.` : "Your opponent is making a move. The board updates automatically."}</p>
      {match.status === "active" && <button className="secondary-button" disabled={busy} onClick={abandonMatch}>ABANDON MATCH</button>}
      {match.status === "completed" && <button className="primary-button" onClick={leaveMatch}>RETURN TO COMPETITIVE HUB ↗</button>}
    </div>)}
    {notice && <p className="competitive-notice-inline">{notice}</p>}{error && <p className="auth-error" role="alert">{error}</p>}
    <div className="competitive-history"><div className="eyebrow">RECENT RESULTS</div><h3>YOUR MATCH HISTORY</h3>{history.length ? history.map((item)=><div className="competitive-history-row" key={item.id}><span>{item.is_draw ? "DRAW" : item.winner_id === user.id ? "WIN" : item.status === "completed" ? "LOSS" : "IN PROGRESS"}</span><small>{item.game_id ? `${item.game_id.toUpperCase()} · ` : ""}{item.player1_name} vs {item.player2_name}</small><time>{new Date(item.created_at).toLocaleDateString()}</time></div>) : <p className="competitive-muted">Your completed ranked matches will appear here.</p>}</div>
  </section>;
}
