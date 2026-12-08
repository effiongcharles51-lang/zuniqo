import { useEffect, useState } from "react";
import { supabase } from "./supabase";

const divisions = [
  { name: "ROOKIE", min: 0, max: 999 },
  { name: "BRONZE", min: 1000, max: 2499 },
  { name: "SILVER", min: 2500, max: 4999 },
  { name: "GOLD", min: 5000, max: 7499 },
  { name: "PLATINUM", min: 7500, max: 9999 },
  { name: "DIAMOND", min: 10000, max: Infinity },
];

export default function PlayerDashboard({
  user,
  profile,
  onLogout,
  onNavigate,
  busy,
  practiceStats = { rounds: 0, bestScore: 0, totalScore: 0, history: [] },
}) {
  const [monthlyRank, setMonthlyRank] = useState(null);
  useEffect(() => {
    let active = true;
    if (user?.id) {
      supabase.rpc("zuniqo_get_my_monthly_competitive_status")
        .then(({ data, error }) => { if (active && !error) setMonthlyRank(data || null); })
        .catch(() => {});
    }
    return () => { active = false; };
  }, [user?.id]);
  const xp = Math.max(0, Number(monthlyRank?.xp ?? profile?.xp) || 0);
  const divisionIndex = divisions.findIndex(
    (division) => xp >= division.min && xp <= division.max,
  );
  const division = divisions[Math.max(0, divisionIndex)];
  const nextDivision = divisions[divisionIndex + 1];

  const progress = nextDivision
    ? Math.min(
        100,
        ((xp - division.min) / (nextDivision.min - division.min)) * 100,
      )
    : 100;

  const remaining = nextDivision ? Math.max(0, nextDivision.min - xp) : 0;

  const displayName = profile?.displayName || profile?.username || "PLAYER";
  const initials = displayName.charAt(0).toUpperCase();

  const stats = [
    { label: "PRACTICE ROUNDS", value: String(practiceStats.rounds || 0), icon: "▦" },
    { label: "BEST PRACTICE POINTS", value: String(practiceStats.bestScore || 0), icon: "♛" },
    { label: "TOTAL PRACTICE POINTS", value: String(practiceStats.totalScore || 0), icon: "⚡" },
  ];

  const quickLinks = [
    {
      label: "EXPLORE GAMES",
      description: "Find your next challenge",
      page: "games",
      icon: "⚡",
    },
    {
      label: "LEADERBOARD",
      description: "See the competition",
      page: "leaderboard",
      icon: "♛",
    },
    {
      label: "COMPETITIVE",
      description: "Explore ranked play",
      page: "competitive",
      icon: "✦",
    },
  ];

  return (
    <section className="page-section player-dashboard">
      <div className="dashboard-heading">
        <div>
          <div className="eyebrow">YOUR PLAYER SPACE / MONTHLY SEASON</div>
          <h1 className="page-title">
            PLAYER <span>DASHBOARD.</span>
          </h1>
          <p className="page-intro">Your journey. Your progress. Your arena.</p>
        </div>
        <div className="dashboard-season">
          {monthlyRank?.season_month ? `SEASON ${String(monthlyRank.season_month).slice(0, 7)}` : "CURRENT MONTH"} <span>● ACTIVE</span>
        </div>
      </div>

      <div className="dashboard-hero">
        <div className="dashboard-identity">
          <div className="dashboard-avatar">{initials}</div>
          <div>
            <div className="eyebrow">ZUNIQO PLAYER</div>
            <h2>{displayName}</h2>
            <p>@{profile?.username || "player"}</p>
            <span className="dashboard-email">{user?.email}</span>
          </div>
        </div>

        <div className="dashboard-rank">
          <span className="dashboard-rank-symbol">✦</span>
          <div>
            <small>CURRENT DIVISION</small>
            <strong>{division.name}</strong>
            <span>{xp.toLocaleString()} XP</span>
          </div>
        </div>
      </div>

      <div className="dashboard-progress">
        <div className="dashboard-progress-heading">
          <div>
            <div className="eyebrow">DIVISION PROGRESS</div>
            <h3>
              {division.name}{" "}
              {nextDivision ? `→ ${nextDivision.name}` : "· TOP DIVISION"}
            </h3>
          </div>
          <strong>{xp.toLocaleString()} XP</strong>
        </div>

        <div className="xp-track">
          <div className="xp-fill" style={{ width: `${progress}%` }} />
        </div>

        <div className="xp-foot">
          <span>{division.min.toLocaleString()} XP</span>
          <span>
            {nextDivision
              ? `${remaining.toLocaleString()} XP TO ${nextDivision.name}`
              : "MAXIMUM DIVISION REACHED"}
          </span>
          <span>
            {nextDivision ? nextDivision.min.toLocaleString() : "MAX"}
          </span>
        </div>
      </div>

      <div className="dashboard-stats">
        {stats.map((stat) => (
          <div className="dashboard-stat" key={stat.label}>
            <span>{stat.icon}</span>
            <strong>{stat.value}</strong>
            <small>{stat.label}</small>
          </div>
        ))}
      </div>

      <div className="dashboard-columns">
        <div className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <div>
              <div className="eyebrow">YOUR JOURNEY</div>
              <h3>RECENT ACTIVITY</h3>
            </div>
            <span className="dashboard-panel-icon">◷</span>
          </div>

          {practiceStats.history?.length ? (
            <div className="dashboard-links">
              {practiceStats.history.slice(0, 6).map((item, index) => (
                <div className="dashboard-link" key={`${item.gameId}-${item.playedAt}-${index}`}>
                  <span className="dashboard-link-icon">✦</span>
                  <span className="dashboard-link-copy">
                    <strong>{item.gameName || `${String(item.gameId || "PRACTICE").toUpperCase()} ARENA`}</strong>
                    <small>Score: {Number(item.score) || 0} · {item.playedAt ? new Date(item.playedAt).toLocaleString() : "Recent"}</small>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="dashboard-empty">
              <div>✳</div>
              <strong>YOUR STORY STARTS HERE.</strong>
              <p>Your completed practice rounds will appear here.</p>
              <button onClick={() => onNavigate("games")}>FIND YOUR FIRST GAME ↗</button>
            </div>
          )}
        </div>

        <div className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <div>
              <div className="eyebrow">YOUR NEXT MOVE</div>
              <h3>QUICK ACCESS</h3>
            </div>
            <span className="dashboard-panel-icon">↗</span>
          </div>

          <div className="dashboard-links">
            {quickLinks.map((link) => (
              <button
                className="dashboard-link"
                key={link.page}
                onClick={() => onNavigate(link.page)}
              >
                <span className="dashboard-link-icon">{link.icon}</span>
                <span className="dashboard-link-copy">
                  <strong>{link.label}</strong>
                  <small>{link.description}</small>
                </span>
                <span className="dashboard-link-arrow">↗</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="dashboard-bottom">
        <div>
          <div className="eyebrow">ACCOUNT SETTINGS</div>
          <strong>PLAYER ACCOUNT</strong>
          <p>Your ZUNIQO account is connected and ready.</p>
        </div>
        <button onClick={onLogout} disabled={busy}>
          {busy ? "PLEASE WAIT..." : "LOG OUT ↗"}
        </button>
      </div>

      <p className="disclaimer">
        Your competitive statistics will update when verified game records are
        available. Practice activity does not award competitive XP.
      </p>
    </section>
  );
}
