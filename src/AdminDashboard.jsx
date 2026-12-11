import { useCallback, useEffect, useState } from "react";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowUpRight, BarChart3, Bell, BookOpen,
  ChevronLeft, ChevronRight, CircleDollarSign, Clock3, Crown, Gamepad2, LayoutDashboard,
  LoaderCircle, RefreshCw, Search, ShieldCheck, Swords, Users, X, Sun, Moon,
} from "lucide-react";
import { supabase } from "./supabase";
import "./AdminDashboard.css";

const fmt = (value) => Number(value || 0).toLocaleString();
const sections = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "players", label: "Players", icon: Users },
  { id: "games", label: "Games", icon: Gamepad2 },
  { id: "rankings", label: "Rankings", icon: Crown },
  { id: "matches", label: "Matches", icon: Swords },
  { id: "questions", label: "Question bank", icon: BookOpen },
  { id: "payments", label: "Payments", icon: CircleDollarSign },
  { id: "reports", label: "Reports", icon: BarChart3 },
];
const games = [
  ["Tap Arena", "Reaction and speed", "15-second competitive tap rounds"],
  ["Brain Arena", "Logic and memory", "Brain-training challenges"],
  ["Quiz Clash", "Knowledge challenge", "Timed multiple-choice competitions"],
  ["Strategy Wars", "Tactical multiplayer", "Head-to-head strategy games"],
  ["Word Masters", "Word challenge", "Timed word challenges"],
  ["Squad Wars", "Team competition", "2 vs 2 team competition"],
  ["Chess Battle", "Board strategy", "Chess practice and ranked matches"],
  ["Checkers Arena", "Board strategy", "Checkers practice and ranked matches"],
  ["Tic-Tac-Toe", "Quick strategy", "Quick friend and practice matches"],
  ["Word Search", "Word puzzle", "Find hidden words"],
  ["Sudoku Arena", "Number puzzle", "Number-placement puzzle"],
  ["Memory Match", "Memory challenge", "Memory and matching rounds"],
  ["Typing Rush", "Typing speed", "Timed typing challenge"],
  ["2048 Challenge", "Number puzzle", "Number-merging puzzle"],
];
const get = (row, keys, fallback = "—") => {
  for (const key of keys) if (row?.[key] !== undefined && row?.[key] !== null && row?.[key] !== "") return row[key];
  return fallback;
};
const nice = (value) => String(value ?? "—").replaceAll("_", " ");
const exportCsv = (filename, rows) => {
  if (!rows?.length) return false;
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row || {})))];
  const quote = (value) => `"${String(typeof value === "object" && value !== null ? JSON.stringify(value) : value ?? "").replaceAll('"', '""')}"`;
  const csv = [keys.map(quote).join(","), ...rows.map((row) => keys.map((key) => quote(row[key])).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); URL.revokeObjectURL(url);
  return true;
};

export default function AdminDashboard({ onOpenQuestionBank }) {
  const [section, setSection] = useState("overview");
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem("zuniqo-admin-theme") === "dark" ? "dark" : "light"; } catch { return "light"; } });
  useEffect(() => { try { localStorage.setItem("zuniqo-admin-theme", theme); } catch {} }, [theme]);
  const [overview, setOverview] = useState(null);
  const [players, setPlayers] = useState([]);
  const [rankings, setRankings] = useState([]);
  const [matches, setMatches] = useState([]);
  const [questionStats, setQuestionStats] = useState([]);
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [selectedGame, setSelectedGame] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sectionLoading, setSectionLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);
  const pageSize = 50;

  const loadOverview = useCallback(async () => {
    const [summary, recent] = await Promise.all([
      supabase.rpc("zuniqo_admin_overview"),
      supabase.rpc("zuniqo_admin_recent_players", { p_limit: 8 }),
    ]);
    if (summary.error) throw summary.error;
    if (recent.error) throw recent.error;
    setOverview(summary.data || {});
    setPlayers(Array.isArray(recent.data) ? recent.data : []);
  }, []);

  const loadSection = useCallback(async (target = section, query = search, pageOffset = offset) => {
    if (target === "overview" || target === "games" || target === "payments" || target === "reports") return;
    setSectionLoading(true); setError("");
    try {
      if (target === "players") {
        const { data, error: rpcError } = await supabase.rpc("zuniqo_admin_players", { p_search: query || null, p_limit: pageSize, p_offset: pageOffset });
        if (rpcError) throw rpcError;
        setPlayers(Array.isArray(data) ? data : []);
      } else if (target === "rankings") {
        const { data, error: rpcError } = await supabase.rpc("zuniqo_admin_rankings", { p_search: query || null, p_limit: 100 });
        if (rpcError) throw rpcError;
        setRankings(Array.isArray(data) ? data : []);
      } else if (target === "matches") {
        const { data, error: rpcError } = await supabase.rpc("zuniqo_admin_matches", { p_limit: 50 });
        if (rpcError) throw rpcError;
        setMatches(Array.isArray(data) ? data : []);
      } else if (target === "questions") {
        const { data, error: rpcError } = await supabase.rpc("zuniqo_admin_question_stats");
        if (rpcError) throw rpcError;
        setQuestionStats(Array.isArray(data) ? data : []);
      }
    } catch (err) { setError(err.message || `Could not load ${target}.`); }
    finally { setSectionLoading(false); }
  }, [offset, search, section]);

  const refresh = useCallback(async (quiet = false) => {
    quiet ? setRefreshing(true) : setLoading(true);
    setError(""); setNotice("");
    try {
      await loadOverview();
      await loadSection(section, search, offset);
      setLastUpdated(new Date());
    } catch (err) { setError(err.message || "Could not load admin data."); }
    finally { setLoading(false); setRefreshing(false); }
  }, [loadOverview, loadSection, offset, search, section]);

  useEffect(() => { void refresh(); }, []); // Initial protected load.
  useEffect(() => {
    if (section !== "overview") void loadSection(section, search, offset);
  }, [section, search, offset]);

  const go = (id) => { setError(""); setNotice(""); setSection(id); setSearch(""); setOffset(0); setSelectedPlayer(null); setSelectedGame(null); };
  const metrics = [
    { label: "Registered players", value: overview?.players, icon: Users, target: "players", note: "Profiles in your database" },
    { label: "Question records", value: overview?.questions, icon: BookOpen, target: "questions", note: "All question-bank records" },
    { label: "Competitive matches", value: overview?.matches, icon: Swords, target: "matches", note: "Recorded match rows" },
    { label: "Ranked players", value: overview?.ranked_players, icon: Crown, target: "rankings", note: "Competitive stat records" },
  ];
  const heading = sections.find((item) => item.id === section)?.label || "Overview";
  const questionTotal = questionStats.reduce((sum, item) => sum + Number(item.total || 0), 0);

  return (
    <section className="page-section admin-shell" data-theme={theme}>
      <aside className="admin-sidebar">
        <button type="button" className="admin-brand" onClick={() => go("overview")} aria-label="Go to admin overview"><span className="admin-brand-mark">Z</span><span>ZUNIQO<small>ADMIN CONSOLE</small></span></button>
        <div className="admin-sidebar-label">WORKSPACE</div>
        <nav className="admin-side-nav" aria-label="Admin sections">
          {sections.map(({ id, label, icon: Icon }) => <button key={id} type="button" className={section === id ? "admin-side-link active" : "admin-side-link"} onClick={() => id === "questions" && onOpenQuestionBank ? (go("questions"), onOpenQuestionBank()) : go(id)}><Icon size={17} strokeWidth={1.8} />{label}{section === id && <span className="admin-nav-indicator" />}</button>)}
        </nav>
        <div className="admin-sidebar-bottom"><span className="admin-live-dot" /> Secure session <small><ShieldCheck size={12} /> Admin role verified by Supabase</small></div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div><div className="eyebrow">ZUNIQO / CONTROL ROOM</div><h1>{heading}<span>.</span></h1><p className="admin-top-subtitle">Manage and monitor your ZUNIQO platform.</p></div>
          <div className="admin-top-actions"><button type="button" className="admin-theme-toggle" onClick={() => setTheme((current) => current === "light" ? "dark" : "light")} aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`} title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}>{theme === "light" ? <Moon size={15} /> : <Sun size={15} />}<span>{theme === "light" ? "Dark mode" : "Light mode"}</span></button><span className="admin-secure-label"><ShieldCheck size={13} /> ADMIN ACCESS</span><button type="button" className="admin-refresh" onClick={() => void refresh(true)} disabled={loading || refreshing}><RefreshCw size={14} className={refreshing ? "admin-spin" : ""} />{refreshing ? "Refreshing…" : "Refresh data"}</button></div>
        </header>

        {error && <div className="admin-alert" role="alert"><strong>Action could not be completed</strong><span>{error}</span><button type="button" onClick={() => void refresh(true)}>Try again</button></div>}
        {notice && <div className="admin-notice" role="status">{notice}</div>}
        {loading ? <div className="admin-loading-card"><LoaderCircle className="admin-spin" /> Loading secure admin workspace…</div> : <>
          {section === "overview" && <>
            <div className="admin-welcome"><div><span className="admin-kicker">PLATFORM OVERVIEW</span><h2>Your platform. One control room.</h2><p>Live totals from your protected Supabase admin functions. Choose any card or section to explore.</p><button className="admin-welcome-action" type="button" onClick={() => go("players")}>Explore players <ArrowUpRight size={15} /></button></div><div className="admin-welcome-orb">Z</div></div>
            <div className="admin-metric-grid">{metrics.map(({ label, value, icon: Icon, target, note }) => <button className="admin-metric-card admin-metric-button" key={label} type="button" onClick={() => go(target)}><div className="admin-metric-top"><span>{label}</span><Icon size={19} /></div><strong>{fmt(value)}</strong><small>{note}</small><span className="admin-metric-open">Open section <ArrowUpRight size={13} /></span></button>)}</div>
            <div className="admin-content-grid">
              <section className="admin-panel"><div className="admin-panel-heading"><div><div className="eyebrow">PLAYER ACCOUNTS</div><h2>Recently listed players</h2></div><button type="button" className="admin-text-button" onClick={() => go("players")}>View all players <ArrowUpRight size={14} /></button></div><PlayerRows players={players.slice(0, 7)} onSelect={setSelectedPlayer} /></section>
              <section className="admin-panel admin-shortcuts"><div className="eyebrow">QUICK ACCESS</div><h2>Workspace shortcuts</h2>{[["players", Users, "Player directory", "Search and inspect player profiles"],["rankings", Crown, "Competitive rankings", "Review competitive player stats"],["questions", BookOpen, "Question bank", "View question-bank status"],["reports", BarChart3, "Export reports", "Download available platform data"]].map(([id, Icon, title, desc]) => <button type="button" key={id} onClick={() => go(id)}><Icon size={19} /><span><b>{title}</b><small>{desc}</small></span><ArrowUpRight size={15} /></button>)}</section>
            </div>
          </>}

          {section === "players" && <section className="admin-panel admin-full-panel"><div className="admin-panel-heading"><div><div className="eyebrow">PLAYER DIRECTORY</div><h2>Registered players</h2><p>Search all profiles and open a record to inspect its available details.</p></div><span className="admin-count-pill">{players.length} shown</span></div><div className="admin-toolbar"><label className="admin-search"><Search size={16} /><input value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} placeholder="Search by username, name, email or profile field…" /></label><button type="button" className="admin-secondary-button" onClick={() => exportCsv("zuniqo-players.csv", players)} disabled={!players.length}><ArrowDownToLine size={14} /> Export CSV</button></div>{sectionLoading ? <LoadingLine /> : <><PlayerRows players={players} onSelect={setSelectedPlayer} /><div className="admin-pagination"><span>Page {Math.floor(offset / pageSize) + 1} · {players.length} records on this page</span><div><button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}><ChevronLeft size={16} /> Previous</button><button type="button" disabled={players.length < pageSize} onClick={() => setOffset(offset + pageSize)}>Next <ChevronRight size={16} /></button></div></div></>}</section>}

          {section === "games" && <section className="admin-panel admin-full-panel"><div className="eyebrow">GAME CATALOGUE</div><h2>All game modes</h2><p className="admin-section-intro">Select a game to view its description. Publishing controls are not enabled because game availability is currently managed by the application code.</p><div className="admin-game-grid">{games.map(([name, description, detail], index) => <button className="admin-game-card admin-game-button" type="button" key={name} onClick={() => setSelectedGame({ name, description, detail, index })}><span>{String(index + 1).padStart(2, "0")}</span><div><b>{name}</b><small>{description}</small></div><em>IN APP</em><ArrowUpRight size={15} /></button>)}</div></section>}

          {section === "rankings" && <section className="admin-panel admin-full-panel"><div className="admin-panel-heading"><div><div className="eyebrow">COMPETITIVE SYSTEM</div><h2>Competitive player records</h2><p>Read-only ranking records from the competitive stats table.</p></div><button className="admin-secondary-button" type="button" disabled={!rankings.length} onClick={() => exportCsv("zuniqo-rankings.csv", rankings)}><ArrowDownToLine size={14} /> Export CSV</button></div><label className="admin-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search ranking records…" /></label>{sectionLoading ? <LoadingLine /> : <DataTable rows={rankings} empty="No competitive player records returned." preferred={[["user_id", "Player ID"], ["rank", "Rank"], ["xp", "XP"], ["total_xp", "Total XP"], ["wins", "Wins"], ["losses", "Losses"], ["matches_played", "Matches"]]} />}</section>}

          {section === "matches" && <section className="admin-panel admin-full-panel"><div className="admin-panel-heading"><div><div className="eyebrow">COMPETITIVE ACTIVITY</div><h2>Recent matches</h2><p>Latest match rows returned by the secure admin endpoint.</p></div><button className="admin-secondary-button" type="button" disabled={!matches.length} onClick={() => exportCsv("zuniqo-matches.csv", matches)}><ArrowDownToLine size={14} /> Export CSV</button></div>{sectionLoading ? <LoadingLine /> : <DataTable rows={matches} empty="No competitive match records returned." preferred={[["id", "Match ID"], ["game", "Game"], ["game_type", "Game"], ["status", "Status"], ["winner_id", "Winner"], ["created_at", "Created"], ["ended_at", "Ended"]]} />}</section>}

          {section === "questions" && <section className="admin-panel admin-full-panel"><div className="admin-panel-heading"><div><div className="eyebrow">CONTENT MANAGEMENT</div><h2>Question bank health</h2><p>Counts grouped by bank and approval status.</p></div><span className="admin-count-pill">{fmt(questionTotal)} records</span></div>{sectionLoading ? <LoadingLine /> : <><div className="admin-question-grid">{questionStats.map((item, index) => <article key={`${item.bank}-${item.status}-${index}`}><span>{nice(item.bank)}</span><b>{fmt(item.total)}</b><small>{nice(item.status)}</small></article>)}</div><div className="admin-info-strip"><BookOpen size={17} /> Existing question records are preserved. Monthly sourcing of completely new questions is planned for a later update; no AI generation or bank rotation is triggered here.</div><button type="button" className="admin-primary-button" onClick={() => onOpenQuestionBank?.()}>Open question bank workspace <ArrowUpRight size={15} /></button></>}</section>}

          {section === "payments" && <UnavailableSection title="Payments" description="Payment processing and payout records are not connected to this project yet. No payment totals or transaction actions are fabricated." />}
          {section === "reports" && <section className="admin-panel admin-full-panel"><div className="eyebrow">PLATFORM REPORTS</div><h2>Export platform data</h2><p className="admin-section-intro">Download the live totals and the latest records available to this admin account.</p><div className="admin-report-grid"><ReportAction icon={Users} title="Player report" detail="Export the currently loaded player records." onClick={() => { if (!exportCsv("zuniqo-players.csv", players)) setNotice("Open Players and load records before exporting."); else setNotice("Player CSV export started."); }} disabled={!players.length} /><ReportAction icon={Crown} title="Ranking report" detail="Load and export competitive ranking records." onClick={() => { go("rankings"); setNotice("Open Rankings to export the competitive records."); }} /><ReportAction icon={Swords} title="Match report" detail="Load and export recent competitive matches." onClick={() => { go("matches"); setNotice("Open Matches to export recent match records."); }} /><ReportAction icon={Activity} title="Overview snapshot" detail="Export the current platform summary figures." onClick={() => { const row = [{ generated_at: new Date().toISOString(), ...(overview || {}) }]; exportCsv("zuniqo-overview.csv", row); setNotice("Overview CSV export started."); }} disabled={!overview} /></div></section>}
        </>}
        <footer className="admin-footer"><span>ZUNIQO ADMIN CONSOLE · READ-ONLY MANAGEMENT</span><span>{lastUpdated ? `Last updated ${lastUpdated.toLocaleTimeString()}` : "Waiting for data"}</span></footer>
      </div>

      {selectedPlayer && <DetailModal title={get(selectedPlayer, ["display_name", "username"], "Player profile")} subtitle={`Player ID: ${selectedPlayer.id || "Unavailable"}`} onClose={() => setSelectedPlayer(null)}><div className="admin-detail-grid">{Object.entries(selectedPlayer).map(([key, value]) => <div key={key}><small>{nice(key)}</small><strong>{typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? "—")}</strong></div>)}</div><button className="admin-secondary-button" type="button" onClick={() => { navigator.clipboard?.writeText(String(selectedPlayer.id || "")); setNotice("Player ID copied where clipboard access is available."); }}><ArrowDownToLine size={14} /> Copy player ID</button></DetailModal>}
      {selectedGame && <DetailModal title={selectedGame.name} subtitle={`GAME ${String(selectedGame.index + 1).padStart(2, "0")} / 14`} onClose={() => setSelectedGame(null)}><p className="admin-game-detail">{selectedGame.detail}</p><div className="admin-info-strip">This catalogue is informational. Game enable/disable controls are not connected to a server-side game configuration yet.</div></DetailModal>}
    </section>
  );
}

function PlayerRows({ players, onSelect }) {
  if (!players.length) return <p className="admin-empty">No player records match this view.</p>;
  return <div className="admin-player-list">{players.map((player, index) => <button className="admin-player-row admin-player-button" type="button" key={player.id || index} onClick={() => onSelect?.(player)}><span className="admin-player-avatar">{String(player.display_name || player.username || "P").slice(0, 1).toUpperCase()}</span><span className="admin-player-copy"><strong>{player.display_name || player.username || "ZUNIQO PLAYER"}</strong><small>@{player.username || "username unavailable"}</small></span><small className="admin-player-id">{String(player.id || "").slice(0, 8)}…</small><ArrowUpRight size={15} /></button>)}</div>;
}
function DataTable({ rows, empty, preferred = [] }) {
  if (!rows.length) return <p className="admin-empty">{empty}</p>;
  const keys = [...preferred.filter(([key]) => rows.some((row) => row[key] !== undefined)).map(([key]) => key), ...Object.keys(rows[0]).filter((key) => !preferred.some(([preferredKey]) => preferredKey === key))].slice(0, 7);
  return <div className="admin-table-wrap"><table className="admin-data-table"><thead><tr>{keys.map((key) => <th key={key}>{preferred.find(([name]) => name === key)?.[1] || nice(key)}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || row.user_id || index}>{keys.map((key) => <td key={key}>{String(typeof row[key] === "object" && row[key] !== null ? JSON.stringify(row[key]) : row[key] ?? "—").slice(0, 90)}</td>)}</tr>)}</tbody></table></div>;
}
function LoadingLine() { return <div className="admin-loading-inline"><LoaderCircle className="admin-spin" /> Loading records…</div>; }
function ReportAction({ icon: Icon, title, detail, onClick, disabled }) { return <button type="button" className="admin-report-action" onClick={onClick} disabled={disabled}><Icon size={21} /><span><b>{title}</b><small>{detail}</small></span><ArrowUpRight size={16} /></button>; }
function UnavailableSection({ title, description }) { return <section className="admin-panel admin-unavailable"><Clock3 size={30} /><div className="eyebrow">NOT CONNECTED YET</div><h2>{title}</h2><p>{description}</p><span className="admin-coming-soon">WAITING FOR PAYMENT INTEGRATION</span></section>; }
function DetailModal({ title, subtitle, onClose, children }) { return <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="admin-detail-modal" role="dialog" aria-modal="true" aria-label={title}><div className="admin-modal-heading"><div><div className="eyebrow">RECORD DETAILS</div><h2>{title}</h2><p>{subtitle}</p></div><button type="button" aria-label="Close details" onClick={onClose}><X size={19} /></button></div>{children}</section></div>; }
