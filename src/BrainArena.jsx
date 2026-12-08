import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "./supabase";

const SYMBOLS = ["●", "◆", "▲", "■"];
const MAX_LEVEL = 10;
const PLAYER_ID = (user) => user?.id || user?.uid || null;

export default function BrainArena({ user, mode = "practice", onPracticeResult, onRankUpdate }) {
  const competitive = mode === "competitive";
  const [level, setLevel] = useState(1);
  const [sequence, setSequence] = useState([]);
  const [input, setInput] = useState([]);
  const [showSequence, setShowSequence] = useState(false);
  const [started, setStarted] = useState(false);
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attemptId, setAttemptId] = useState(null);
  const [message, setMessage] = useState("");
  const [score, setScore] = useState(0);
  const [totalXp, setTotalXp] = useState(null);
  const sentPractice = useRef(false);
  const playerId = PLAYER_ID(user);
  const length = useMemo(() => Math.min(4 + level, 14), [level]);

  useEffect(() => {
    if (!showSequence) return;
    const timer = window.setTimeout(() => setShowSequence(false), Math.max(1100, 2400 - level * 100));
    return () => window.clearTimeout(timer);
  }, [showSequence, level]);

  const start = async () => {
    setMessage("");
    setInput([]);
    setScore(0);
    setFinished(false);
    setAttemptId(null);
    sentPractice.current = false;
    if (competitive) {
      if (!playerId) { setMessage("Sign in to enter Competitive Brain Arena."); return; }
      setBusy(true);
      try {
        const { data, error } = await supabase.rpc("zuniqo_brain_start_round", { p_level: level });
        if (error) throw error;
        if (!data?.attempt_id || !Array.isArray(data?.sequence)) throw new Error(data?.message || "Could not start the ranked challenge.");
        setAttemptId(data.attempt_id);
        setSequence(data.sequence.map(Number));
        setStarted(true);
        setShowSequence(true);
      } catch (error) {
        setMessage(error.message || "Could not start the ranked challenge.");
      } finally { setBusy(false); }
      return;
    }
    const generated = Array.from({ length }, () => Math.floor(Math.random() * 4));
    setSequence(generated);
    setStarted(true);
    setShowSequence(true);
  };

  const submit = async (next) => {
    if (next.length < sequence.length) return;
    setFinished(true);
    setStarted(false);
    const correct = next.every((value, index) => value === sequence[index]);
    if (!competitive) {
      const points = correct ? level * 10 : 0;
      setScore(points);
      setMessage(correct ? `Level ${level} cleared! +${points} practice points.` : "Not quite. Try the next round.");
      if (correct) setLevel((value) => Math.min(MAX_LEVEL, value + 1));
      if (!sentPractice.current) {
        sentPractice.current = true;
        onPracticeResult?.({ gameId: "brain", gameName: "BRAIN ARENA", mode: "PRACTICE", score: points });
      }
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("zuniqo_brain_finish_round", {
        p_attempt_id: attemptId,
        p_input: next,
        p_player_name: user?.user_metadata?.display_name || user?.user_metadata?.username || user?.email?.split("@")[0] || "Player",
      });
      if (error) throw error;
      const awarded = Number(data?.xp_awarded) || 0;
      setScore(awarded);
      setTotalXp(Number(data?.season_xp) || 0);
      if (data?.correct) {
        setMessage(`Correct! Level ${level} cleared. +${awarded} monthly Competitive XP.`);
        setLevel((value) => Math.min(MAX_LEVEL, value + 1));
      } else {
        setMessage("That sequence was not correct. You still earned 1 XP for completing the attempt.");
        setLevel(1);
      }
      onRankUpdate?.();
      window.dispatchEvent(new Event("zuniqo:rank-updated"));
    } catch (error) {
      setMessage(error.message || "Your ranked result could not be saved.");
    } finally { setBusy(false); }
  };

  const choose = (symbol) => {
    if (!started || showSequence || finished || busy) return;
    const next = [...input, symbol];
    setInput(next);
    if (next.length === sequence.length) submit(next);
  };

  const reset = () => {
    setStarted(false); setFinished(false); setShowSequence(false);
    setInput([]); setSequence([]); setAttemptId(null); setMessage("");
  };

  return <div className="arena-wrap brain-arena">
    <div className="arena-heading">
      <div><div className="eyebrow">{competitive ? "COMPETITIVE ARENA" : "PRACTICE ARENA"}</div><h3>BRAIN ARENA</h3><p>Remember the sequence. Each cleared level gets longer.</p></div>
      <span className="practice-pill">{competitive ? "COMPETITIVE MODE" : "PRACTICE MODE"}</span>
    </div>
    <div className="arena-metrics">
      <div><small>LEVEL</small><strong>{level}/{MAX_LEVEL}</strong></div>
      <div><small>SEQUENCE</small><strong>{length} SYMBOLS</strong></div>
      {competitive && totalXp !== null && <div><small>MONTHLY XP</small><strong>{totalXp.toLocaleString()}</strong></div>}
    </div>
    {!started && !finished && <div className="arena-start">
      <div className="arena-big-icon">🧠</div><h4>{competitive ? "READY FOR A RANKED CHALLENGE?" : "READY TO TRAIN YOUR MEMORY?"}</h4>
      <p>{competitive ? "A server-generated sequence is checked before monthly Competitive XP is awarded. Practice is not available inside Competitive mode." : "Practice rounds build your memory skills but never affect Competitive XP or leaderboard rank."}</p>
      <button className="primary-button" disabled={busy || (competitive && !playerId)} onClick={start}>{busy ? "PLEASE WAIT…" : competitive ? "START COMPETITIVE ROUND ↗" : "START PRACTICE ↗"}</button>
    </div>}
    {started && <div className="arena-play">
      <h4>{showSequence ? "MEMORISE THE SEQUENCE" : "REPEAT THE SEQUENCE"}</h4>
      <p>{showSequence ? "Watch carefully. The symbols will disappear." : `Select the ${sequence.length} symbols in the same order.`}</p>
      <div className="memory-sequence">
        {showSequence ? sequence.map((n, i) => <span className="memory-symbol" key={i}>{SYMBOLS[n]}</span>) :
          <div className="memory-input-progress">{input.length} / {sequence.length} selected</div>}
      </div>
      {!showSequence && <div className="memory-sequence brain-symbol-buttons">{SYMBOLS.map((symbol, i) => <button key={i} disabled={busy} onClick={() => choose(i)}>{symbol}</button>)}</div>}
    </div>}
    {finished && <div className="arena-result"><strong>ROUND COMPLETE</strong><p>{message}</p>{score > 0 && <p><b>+{score} {competitive ? "COMPETITIVE XP" : "PRACTICE POINTS"}</b></p>}<button className="primary-button" onClick={reset} disabled={busy}>CONTINUE</button></div>}
    {message && !finished && <p className="arena-hint" role="status">{message}</p>}
  </div>;
}
