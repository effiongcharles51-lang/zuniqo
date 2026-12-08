import { useEffect, useState } from "react";
import { supabase } from "./supabase";

const tiers = [
  { name: "ROOKIE", min: 0, max: 999 },
  { name: "BRONZE", min: 1000, max: 2499 },
  { name: "SILVER", min: 2500, max: 4999 },
  { name: "GOLD", min: 5000, max: 7499 },
  { name: "PLATINUM", min: 7500, max: 9999 },
  { name: "DIAMOND", min: 10000, max: Infinity },
];

export default function CompetitiveStandings({ user, mode = "leaderboard" }) {
  const [rows, setRows] = useState([]);
  const [mine, setMine] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const showingQuiz = false;

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        if (showingQuiz) {
          const { data, error: listError } = await supabase.rpc("zuniqo_quiz_leaderboard", { p_limit: 100 });
          if (listError) throw listError;
          const quizRows = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : [];
          if (!active) return;
          setRows(quizRows);
          setMine(quizRows.find((item) => item.user_id === user?.id) || null);
          return;
        }

        const [{ data, error: listError }, { data: own, error: ownError }] = await Promise.all([
          supabase.rpc("zuniqo_get_monthly_competitive_leaderboard", { p_limit: 100 }),
          user?.id
            ? supabase.rpc("zuniqo_get_my_monthly_competitive_status")
            : Promise.resolve({ data: null, error: null }),
        ]);
        if (listError) throw listError;
        if (ownError) throw ownError;
        if (!active) return;
        setRows(data || []);
        setMine(own || null);
      } catch (loadError) {
        if (active) setError(loadError.message || "Could not load standings.");
      } finally {
        if (active) setLoading(false);
      }
    }
    if (user?.id || showingQuiz) {
      void load();
      const refresh = window.setInterval(() => { void load(); }, 15000);
      return () => { active = false; window.clearInterval(refresh); };
    }
    setLoading(false);
    return () => { active = false; };
  }, [user?.id, showingQuiz]);

  if (mode === "ranks") {
    const xp = Number(mine?.xp || 0);
    const tier = [...tiers].reverse().find((item) => xp >= item.min) || tiers[0];
    const next = tiers[tiers.findIndex((item) => item.name === tier.name) + 1];
    const progress = next ? Math.min(100, ((xp - tier.min) / (next.min - tier.min)) * 100) : 100;

    return <div className="standings-wrap">
      {loading ? <p className="competitive-muted">Loading your division…</p> : error ? <p className="auth-error">{error}</p> : <>
        <div className="standings-current">
          <div><small>YOUR RANKED XP</small><strong>{xp.toLocaleString()} XP</strong><span>{tier.name} DIVISION · {Number(mine?.rating || 1000).toLocaleString()} RATING</span></div>
          <div className="standings-progress"><div style={{ width: `${progress}%` }} /></div>
          <small>{next ? `${Math.max(0, next.min - xp).toLocaleString()} XP TO ${next.name}` : "TOP DIVISION REACHED"}</small>
        </div>
        <div className="standings-tier-list">{tiers.map((item, index) => <div className={item.name === tier.name ? "standings-tier active" : "standings-tier"} key={item.name}><b>{String(index + 1).padStart(2, "0")}</b><span>{item.name}</span><small>{item.min.toLocaleString()}{Number.isFinite(item.max) ? ` – ${item.max.toLocaleString()}` : "+"} XP</small>{item.name === tier.name && <em>CURRENT</em>}</div>)}</div>
      </>}
      <p className="disclaimer">All verified competitive game results contribute to one monthly XP total. Practice scores are separate. Monthly XP and rank reset when a new season begins.</p>
    </div>;
  }

  return <div className="standings-wrap">

    <div className="standings-table">
      {showingQuiz ? <>
        <div className="standings-table-head"><span>RANK</span><span>PLAYER</span><span>ACCURACY</span><span>BEST SCORE</span></div>
        {loading ? <p className="competitive-muted">Loading Quiz Clash standings…</p> : error ? <p className="auth-error">{error}</p> : rows.length ? rows.slice(0, 50).map((item, index) => <div className={item.user_id === user?.id ? "standings-row you" : "standings-row"} key={item.user_id}><b>#{item.rank || index + 1}</b><span>{item.user_id === user?.id ? `${item.display_name || "PLAYER"} (YOU)` : item.display_name || "PLAYER"}</span><small>{Number(item.correct_answers || 0)}/{Number(item.total_questions || 0)}</small><strong>{Number(item.score || 0).toLocaleString()}</strong></div>) : <p className="competitive-muted">No completed competitive quiz rounds yet. Your best verified score will appear here.</p>}
      </> : <>
        <div className="standings-table-head"><span>RANK</span><span>PLAYER</span><span>W / L</span><span>RANKED XP</span></div>
        {loading ? <p className="competitive-muted">Loading standings…</p> : error ? <p className="auth-error">{error}</p> : rows.length ? rows.slice(0, 50).map((item, index) => <div className={item.user_id === user?.id ? "standings-row you" : "standings-row"} key={item.user_id}><b>#{item.rank || index + 1}</b><span>{item.user_id === user?.id ? `${item.display_name || "PLAYER"} (YOU)` : item.display_name || "PLAYER"}</span><small>{Number(item.wins || 0)} / {Number(item.losses || 0)}</small><strong>{Number(item.xp || 0).toLocaleString()}</strong></div>) : <p className="competitive-muted">No ranked results yet. The leaderboard will populate after the first completed matches.</p>}
      </>}
    </div>
    <p className="disclaimer">{showingQuiz ? "Quiz Clash rankings use completed, server-verified quiz attempts and are separate from general Competitive XP." : "The shared Ranked XP leaderboard combines verified competitive results across supported games. XP resets for the new month; previous season records remain in season history."}</p>
  </div>;
}
