import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabase";

const MATCH_SELECT = "*";
const playersFor = (match) => [
  { id: match.player1_id, name: match.player1_name, team: 1 },
  { id: match.player2_id, name: match.player2_name, team: 1 },
  { id: match.player3_id, name: match.player3_name, team: 2 },
  { id: match.player4_id, name: match.player4_name, team: 2 },
];

export default function SquadWars({ user, onExit }) {
  const [queue, setQueue] = useState("checking");
  const [matchId, setMatchId] = useState("");
  const [match, setMatch] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tapBusy, setTapBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(Date.now());
  const lastTapAt = useRef(0);
  const tapInFlight = useRef(false);
  const finalizing = useRef(false);

  const loadMatch = useCallback(async (id) => {
    if (!id) return null;
    const { data, error: fetchError } = await supabase
      .from("zuniqo_squad_matches")
      .select(MATCH_SELECT)
      .eq("id", id)
      .single();
    if (fetchError) throw fetchError;
    setMatch(data);
    setQueue(data.status === "completed" ? "completed" : "matched");
    if (data.status === "completed") {
      window.dispatchEvent(new Event("zuniqo:rank-updated"));
    }
    return data;
  }, []);

  const checkQueue = useCallback(async () => {
    const { data, error: rpcError } = await supabase.rpc("zuniqo_squad_queue_status");
    if (rpcError) throw rpcError;
    if (data?.status === "matched" && data.match_id) {
      setMatchId(data.match_id);
      setQueue("matched");
      await loadMatch(data.match_id);
    } else {
      setQueue(data?.status || "idle");
    }
  }, [loadMatch]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data, error: rpcError } = await supabase.rpc("zuniqo_squad_queue_status");
        if (rpcError) throw rpcError;
        if (!alive) return;
        if (data?.status === "matched" && data.match_id) {
          setMatchId(data.match_id);
          setQueue("matched");
          const { data: found, error: fetchError } = await supabase
            .from("zuniqo_squad_matches").select(MATCH_SELECT).eq("id", data.match_id).single();
          if (fetchError) throw fetchError;
          if (alive) setMatch(found);
        } else if (alive) setQueue(data?.status || "idle");
      } catch (e) {
        if (alive) { setError(e.message || "Could not check Squad Wars matchmaking."); setQueue("idle"); }
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 150);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (queue !== "waiting") return undefined;
    const timer = window.setInterval(() => {
      void checkQueue().catch((e) => setError(e.message || "Matchmaking check failed."));
    }, 1400);
    return () => window.clearInterval(timer);
  }, [queue, checkQueue]);

  const finishMatch = useCallback(async (id) => {
    if (!id || finalizing.current) return;
    finalizing.current = true;
    try {
      const { error: rpcError } = await supabase.rpc("zuniqo_squad_finalize_match", { p_match_id: id });
      if (rpcError) throw rpcError;
      await loadMatch(id);
      setNotice("Squad result verified. Competitive XP has been recorded.");
      window.dispatchEvent(new Event("zuniqo:rank-updated"));
    } catch (e) {
      setError(e.message || "The server could not finalize this Squad Wars round.");
    } finally {
      finalizing.current = false;
    }
  }, [loadMatch]);

  useEffect(() => {
    if (!matchId || !match || match.status !== "active") return undefined;
    const refresh = async () => {
      try {
        const { data, error: fetchError } = await supabase
          .from("zuniqo_squad_matches").select(MATCH_SELECT).eq("id", matchId).single();
        if (fetchError) throw fetchError;
        setMatch(data);
        if (data.status === "completed") {
          setQueue("completed");
          window.dispatchEvent(new Event("zuniqo:rank-updated"));
        } else if (Date.now() >= new Date(data.ends_at).getTime()) {
          await finishMatch(matchId);
        }
      } catch (e) {
        setError(e.message || "Could not refresh the Squad Wars match.");
      }
    };
    const timer = window.setInterval(() => { void refresh(); }, 850);
    return () => window.clearInterval(timer);
  }, [matchId, match?.status, match?.ends_at, finishMatch]);

  async function joinQueue() {
    setBusy(true); setError(""); setNotice(""); setMatch(null); setMatchId("");
    finalizing.current = false; lastTapAt.current = 0;
    try {
      const { data, error: rpcError } = await supabase.rpc("zuniqo_squad_join_queue");
      if (rpcError) throw rpcError;
      if (data?.status === "matched" && data.match_id) {
        setMatchId(data.match_id); setQueue("matched"); await loadMatch(data.match_id);
      } else setQueue("waiting");
    } catch (e) {
      setError(e.message || "Could not enter Squad Wars matchmaking.");
      setQueue("idle");
    } finally { setBusy(false); }
  }

  async function cancelQueue() {
    setBusy(true); setError("");
    try {
      const { error: rpcError } = await supabase.rpc("zuniqo_squad_cancel_queue");
      if (rpcError) throw rpcError;
      setQueue("idle"); setNotice("Squad Wars matchmaking cancelled.");
    } catch (e) { setError(e.message || "Could not cancel matchmaking."); }
    finally { setBusy(false); }
  }

  async function registerTap() {
    if (!match || match.status !== "active" || tapInFlight.current) return;
    const start = new Date(match.starts_at).getTime();
    const end = new Date(match.ends_at).getTime();
    if (now < start || now >= end) return;
    if (Date.now() - lastTapAt.current < 150) return;
    tapInFlight.current = true; setTapBusy(true);
    try {
      const { data, error: rpcError } = await supabase.rpc("zuniqo_squad_register_tap", { p_match_id: match.id });
      if (rpcError) throw rpcError;
      lastTapAt.current = Date.now();
      setMatch((current) => current ? { ...current, tap_counts: data.tap_counts || current.tap_counts } : current);
    } catch (e) {
      const message = e.message || "Tap was not accepted.";
      if (!message.toLowerCase().includes("tap a little slower")) setError(message);
    } finally { tapInFlight.current = false; setTapBusy(false); }
  }

  async function exit() {
    if (queue === "waiting") {
      await cancelQueue();
    }
    onExit?.();
  }

  const playerRows = useMemo(() => match ? playersFor(match) : [], [match]);
  const tapCounts = match?.tap_counts || {};
  const team1Score = playerRows.filter((p) => p.team === 1).reduce((sum, p) => sum + Number(tapCounts[p.id] || 0), 0);
  const team2Score = playerRows.filter((p) => p.team === 2).reduce((sum, p) => sum + Number(tapCounts[p.id] || 0), 0);
  const myTaps = Number(tapCounts[user?.id] || 0);
  const startsAt = match ? new Date(match.starts_at).getTime() : 0;
  const endsAt = match ? new Date(match.ends_at).getTime() : 0;
  const secondsUntilStart = match ? Math.max(0, Math.ceil((startsAt - now) / 1000)) : 0;
  const secondsLeft = match ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 0;
  const roundLive = Boolean(match && match.status === "active" && now >= startsAt && now < endsAt);
  const myPlayer = playerRows.find((p) => p.id === user?.id);
  const resultText = match?.status === "completed"
    ? match.result_type === "no_contest" ? "NO CONTEST" : match.is_draw ? "SQUAD DRAW" : match.winner_team === myPlayer?.team ? "YOUR SQUAD WON" : "OPPOSING SQUAD WON"
    : "";

  return <section className="squad-wars-panel">
    <div className="squad-wars-head">
      <div><span className="eyebrow">RANKED TEAM MATCH · 2V2</span><h3>SQUAD WARS</h3><p>Four players. One 15-second team tap battle. Every accepted tap is counted by the server.</p></div>
      <button className="secondary-button" onClick={exit}>BACK TO GAMES</button>
    </div>

    {!match ? <div className="squad-wars-queue">
      <div className="squad-wars-emblem">⚔</div>
      <h4>{queue === "waiting" ? "FINDING THREE MORE PLAYERS…" : queue === "checking" ? "CHECKING YOUR MATCH…" : "READY TO BATTLE AS A SQUAD?"}</h4>
      <p>Matchmaking fills four player slots. The first two players form Team A and the next two form Team B.</p>
      <div className={`squad-wars-queue-status ${queue === "waiting" ? "is-waiting" : ""}`}>{queue === "waiting" ? "● SEARCHING FOR PLAYERS" : queue === "checking" ? "PLEASE WAIT" : "2 PLAYERS PER TEAM"}</div>
      {queue === "waiting"
        ? <button className="secondary-button" disabled={busy} onClick={cancelQueue}>{busy ? "PLEASE WAIT…" : "CANCEL SEARCH"}</button>
        : <button className="primary-button" disabled={busy || queue === "checking"} onClick={joinQueue}>{busy ? "CONNECTING…" : "FIND 2V2 MATCH ↗"}</button>}
      <small>Winning teammate: +20 XP · Losing teammate: +1 XP · Draw: +5 XP each</small>
    </div> : <div className="squad-wars-match">
      <div className="squad-wars-scoreboard">
        <div className={`squad-wars-team team-one ${myPlayer?.team === 1 ? "my-team" : ""}`}>
          <small>TEAM A {myPlayer?.team === 1 ? "· YOUR TEAM" : ""}</small><strong>{match.status === "completed" ? match.team1_score : team1Score}</strong><span>{match.player1_name} + {match.player2_name}</span>
        </div>
        <div className="squad-wars-versus">VS</div>
        <div className={`squad-wars-team team-two ${myPlayer?.team === 2 ? "my-team" : ""}`}>
          <small>TEAM B {myPlayer?.team === 2 ? "· YOUR TEAM" : ""}</small><strong>{match.status === "completed" ? match.team2_score : team2Score}</strong><span>{match.player3_name} + {match.player4_name}</span>
        </div>
      </div>
      <div className="squad-wars-round-status">
        {match.status === "completed" ? resultText : secondsUntilStart > 0 ? `GET READY · ${secondsUntilStart}` : roundLive ? `TIME LEFT · ${secondsLeft}s` : "VERIFYING FINAL SCORE…"}
      </div>
      <div className="squad-wars-tap-area">
        <div><small>YOUR CONFIRMED TAPS</small><strong>{myTaps}</strong></div>
        <button className="squad-wars-tap-button" disabled={!roundLive || tapBusy || match.status !== "active"} onClick={registerTap}>TEAM TAP!</button>
        <p>{match.status === "completed" ? (match.result_type === "no_contest" ? "No taps were recorded. No XP was awarded." : match.is_draw ? "Both squads finished level. +5 XP awarded to each player." : myPlayer?.team === match.winner_team ? "Your squad won. +20 XP awarded to each teammate." : "Your squad lost. +1 XP awarded to each teammate.") : roundLive ? "Tap as quickly as you can. Only server-accepted taps count." : secondsUntilStart > 0 ? "The round starts automatically." : "The server is checking the result."}</p>
      </div>
      {match.status === "completed" && <button className="primary-button" onClick={() => { setMatch(null); setMatchId(""); setQueue("idle"); setNotice(""); finalizing.current = false; }}>FIND ANOTHER SQUAD MATCH ↗</button>}
    </div>}
    {notice && <p className="competitive-notice-inline">{notice}</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}
  </section>;
}
