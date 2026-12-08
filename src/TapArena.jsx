import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

const ROUND_SECONDS = 15;
const COOLDOWN_SECONDS = 3 * 60 * 60;

function formatCooldown(value) {
  const seconds = Math.max(0, Math.ceil(value));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

export default function TapArena({ user, onResult, initialMode = "practice", competitiveOnly = false }) {
  const [mode, setMode] = useState(competitiveOnly ? "online" : initialMode);
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [taps, setTaps] = useState(0);
  const [seconds, setSeconds] = useState(ROUND_SECONDS);
  const [busy, setBusy] = useState(false);
  const [attemptId, setAttemptId] = useState(null);
  const [cooldownUntil, setCooldownUntil] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [totalPoints, setTotalPoints] = useState(0);
  const [leaderboard, setLeaderboard] = useState([]);
  const [message, setMessage] = useState("");
  const practiceResultSent = useRef(false);
  const score = Math.floor(taps / 2);

  useEffect(() => {
    setMode(competitiveOnly ? "online" : initialMode);
    setStarted(false);
    setFinished(false);
    setMessage("");
  }, [competitiveOnly, initialMode]);
  const remainingCooldown = cooldownUntil ? Math.max(0, (new Date(cooldownUntil).getTime() - now) / 1000) : 0;

  const loadOnlineData = useCallback(async () => {
    if (!user?.id) return;
    const [{ data: stats, error: statsError }, { data: rows, error: boardError }] = await Promise.all([
      supabase.rpc("zuniqo_tap_player_status"),
      supabase.rpc("zuniqo_tap_leaderboard"),
    ]);
    if (statsError) throw statsError;
    if (boardError) throw boardError;
    setCooldownUntil(stats?.cooldown_until || null);
    setTotalPoints(Number(stats?.total_points) || 0);
    setLeaderboard(Array.isArray(rows) ? rows : []);
  }, [user?.id]);

  useEffect(() => {
    if (mode !== "online" || !user?.id) return;
    let active = true;
    const refresh = () => loadOnlineData().catch((error) => {
      if (active) setMessage(error.message || "Could not load online Tap Arena.");
    });
    refresh();
    // Keep the shared online leaderboard current for everyone viewing it.
    const poll = window.setInterval(refresh, 10000);
    return () => { active = false; window.clearInterval(poll); };
  }, [mode, user?.id, loadOnlineData]);

  useEffect(() => {
    if (!started || finished) return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      const left = Math.max(0, ROUND_SECONDS - Math.floor((Date.now() - startedAt) / 1000));
      setSeconds(left);
      if (left <= 0) {
        window.clearInterval(timer);
        setFinished(true);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [started, finished]);

  useEffect(() => {
    if (!cooldownUntil) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);

  const startRound = async () => {
    setMessage("");
    setTaps(0);
    practiceResultSent.current = false;
    setSeconds(ROUND_SECONDS);
    setFinished(false);
    setAttemptId(null);
    if (mode === "online") {
      if (!user?.id) {
        setMessage("Sign in to play Online Tap Arena.");
        return;
      }
      if (remainingCooldown > 0) {
        setMessage(`Your next online round is available in ${formatCooldown(remainingCooldown)}.`);
        return;
      }
      setBusy(true);
      try {
        const { data, error } = await supabase.rpc("zuniqo_tap_start_round");
        if (error) throw error;
        if (!data?.attempt_id) throw new Error(data?.message || "Could not start an online round.");
        setAttemptId(data.attempt_id);
      } catch (error) {
        setMessage(error.message || "Could not start the online round.");
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    setStarted(true);
  };

  useEffect(() => {
    if (!started || !finished || mode !== "online" || !attemptId) return;
    let active = true;
    setBusy(true);
    supabase.rpc("zuniqo_tap_finish_round", {
      p_attempt_id: attemptId,
      p_taps: taps,
      p_player_name: user?.user_metadata?.display_name || user?.user_metadata?.username || user?.email?.split("@")[0] || "Player",
    }).then(async ({ data, error }) => {
      if (!active) return;
      if (error) setMessage(`Round finished, but the server could not save it: ${error.message}`);
      else {
        setTotalPoints(Number(data?.total_points) || totalPoints);
        setCooldownUntil(data?.cooldown_until || null);
        setMessage(`Online round saved: ${Number(data?.points_awarded) || 0} points added to your Tap Arena total and main ranked XP. Your next online round is in 3 hours.`);
        try { await loadOnlineData(); } catch (loadError) { console.warn("Tap leaderboard refresh failed", loadError); }
        window.dispatchEvent(new Event("zuniqo:rank-updated"));
      }
      setBusy(false);
    });
    return () => { active = false; };
  }, [started, finished, mode, attemptId, taps]);

  useEffect(() => {
    if (mode !== "practice" || !finished || !started || practiceResultSent.current) return;
    practiceResultSent.current = true;
    onResult?.({ gameId: "tap", gameName: "TAP ARENA", mode: "PRACTICE", score: Math.floor(taps / 2) });
  }, [mode, finished, started, taps, onResult]);

  const reset = () => {
    practiceResultSent.current = false;
    setStarted(false);
    setFinished(false);
    setTaps(0);
    setSeconds(ROUND_SECONDS);
    setAttemptId(null);
  };

  return (
    <div className="arena-wrap">
      <div className="arena-heading">
        <div><div className="eyebrow">01 / TAP CHALLENGE</div><h3>TAP ARENA</h3><p>Tap as many times as you can in 15 seconds.</p></div>
        <span className="practice-pill">{mode === "online" ? "ONLINE MODE" : "PRACTICE MODE"}</span>
      </div>
      {!competitiveOnly && <div className="strategy-mode-switch quiz-mode-switch">
        <button className={mode === "practice" ? "active" : ""} disabled={started} onClick={() => { setMode("practice"); setMessage(""); }}>PRACTICE</button>
        <button className={mode === "online" ? "active" : ""} disabled={started} onClick={() => { setMode("online"); setMessage(""); }}>ONLINE</button>
      </div>}
      {mode === "online" && <div className="arena-metrics">
        <div><small>YOUR TOTAL POINTS</small><strong>{totalPoints}</strong></div>
        <div><small>NEXT ROUND IN</small><strong>{remainingCooldown > 0 ? formatCooldown(remainingCooldown) : "READY"}</strong></div>
      </div>}
      {!started ? <div className="arena-start">
        <div className="arena-big-icon">⚡</div>
        <h4>{mode === "online" ? "READY FOR THE ONLINE ROUND?" : "READY, SET, TAP!"}</h4>
        <p>{mode === "online" ? "Online rounds award points to your account. Each player has an independent 3-hour cooldown. Current-cycle leaderboard rankings refresh every 3 hours; your total points remain." : "Practice as often as you like. Practice rounds do not affect online points or rankings."}</p>
        <button className="primary-button" onClick={startRound} disabled={busy || (mode === "online" && (!user?.id || remainingCooldown > 0))}>{busy ? "PLEASE WAIT…" : mode === "online" && !user?.id ? "SIGN IN TO PLAY" : mode === "online" && remainingCooldown > 0 ? `AVAILABLE IN ${formatCooldown(remainingCooldown)}` : "START 15-SECOND ROUND ↗"}</button>
      </div> : <div className="arena-play">
        <div className="arena-metrics"><div><small>TAPS</small><strong>{taps}</strong></div><div><small>POINTS</small><strong>{score}</strong></div><div><small>TIME LEFT</small><strong>{seconds}s</strong></div></div>
        <button className="tap-target" disabled={finished} onClick={() => setTaps((value) => value + 1)}>TAP!</button>
        {finished && <div className="arena-result"><strong>ROUND COMPLETE</strong><p>{taps} taps ÷ 2 = <b>{score} points</b>. {mode === "online" ? (busy ? "Saving your result…" : "Your online result has been processed.") : "Practice points are not added to online totals."}</p><button className="primary-button" onClick={reset} disabled={busy}>BACK TO TAP ARENA</button></div>}
      </div>}
      {message && <p className="arena-hint" role="status">{message}</p>}
      {mode === "online" && <div className="arena-result">
        <h4>THIS 3-HOUR LEADERBOARD</h4>
        {leaderboard.length ? leaderboard.slice(0, 10).map((player, index) => <div className="arena-metrics" key={`${player.player_id}-${index}`}><div><small>#{index + 1} · PLAYER</small><strong>{player.player_name || "Player"}</strong></div><div><small>POINTS</small><strong>{player.points}</strong></div></div>) : <p>No online scores in this cycle yet.</p>}
      </div>}
    </div>
  );
}
