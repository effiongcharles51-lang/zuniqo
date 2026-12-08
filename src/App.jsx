import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import PlayerDashboard from "./PlayerDashboard";
import GameArena from "./GameArena";
import ExtraGames, { extraGames } from "./ExtraGames";
import CompetitiveArena from "./CompetitiveArena";
import CompetitiveStandings from "./CompetitiveStandings";
import FriendHub from "./FriendHub";
import RankedBoardMatch from "./RankedBoardMatch";
import OnlineStrategy from "./OnlineStrategy";
import "./index.css";

const games = [
  {
    id: "tap",
    modeType: "single",
    number: "01",
    name: "TAP ARENA",
    type: "SPEED CHALLENGE",
    description: "Test your reaction speed and precision.",
    icon: "⚡",
    color: "lime",
    status: "PLAY NOW",
  },
  {
    id: "brain",
    modeType: "single",
    number: "02",
    name: "BRAIN ARENA",
    type: "LOGIC & MEMORY",
    description: "Think ahead. Solve what others miss.",
    icon: "🧠",
    color: "purple",
    status: "PLAY NOW",
  },
  {
    id: "quiz",
    modeType: "single",
    number: "03",
    name: "QUIZ CLASH",
    type: "KNOWLEDGE BATTLE",
    description: "Put your knowledge to the ultimate test.",
    icon: "🎯",
    color: "orange",
    status: "PLAY NOW",
  },
  {
    id: "strategy",
    modeType: "both",
    number: "04",
    name: "STRATEGY WARS",
    type: "TACTICAL CHALLENGE",
    description: "Every move matters. Plan your victory.",
    icon: "♟",
    color: "blue",
    status: "PLAY NOW",
  },
  {
    id: "words",
    modeType: "both",
    number: "05",
    name: "WORD MASTERS",
    type: "WORD CHALLENGE",
    description: "Find the words. Beat the clock.",
    icon: "Aa",
    color: "pink",
    status: "PLAY NOW",
  },
  {
    id: "squad",
    modeType: "both",
    number: "06",
    name: "SQUAD WARS",
    type: "TEAM COMPETITION",
    description: "Build your squad. Win together.",
    icon: "⚔",
    color: "red",
    status: "PLAY NOW",
  },
];

const allGames = [...games, ...extraGames];
const GAME_MODE_GROUPS = [
  { id: "multiplayer", title: "MULTIPLAYER REQUIRED", subtitle: "Play against another ZUNIQO player.", filter: (game) => game.modeType === "multiplayer" },
  { id: "single", title: "SINGLE-PLAYER GAMES", subtitle: "Play solo and build your personal score.", filter: (game) => game.modeType === "single" },
  { id: "both", title: "BOTH MODES", subtitle: "Practice alone or challenge another player when online play is available.", filter: (game) => game.modeType === "both" },
];
const modeLabel = (game) => game.modeType === "multiplayer" ? "MULTIPLAYER REQUIRED" : game.modeType === "both" ? "PRACTICE + MULTIPLAYER" : "SINGLE PLAYER";

const ranks = [
  { name: "ROOKIE", range: "0 – 999 XP", icon: "◈" },
  { name: "BRONZE", range: "1,000 – 2,499 XP", icon: "◆" },
  { name: "SILVER", range: "2,500 – 4,999 XP", icon: "◆" },
  { name: "GOLD", range: "5,000 – 7,499 XP", icon: "✦" },
  { name: "PLATINUM", range: "7,500 – 9,999 XP", icon: "✧" },
  { name: "DIAMOND", range: "10,000+ XP", icon: "◇" },
];

function currentLagosMonthId() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos", year: "numeric", month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  return `${year}-${month}`;
}

function friendlyError(error) {
  const message = error?.message || "";
  if (message.includes("Invalid login credentials")) return "Email or password is incorrect.";
  if (message.includes("already registered")) return "This email already has an account. Please log in.";
  if (message.includes("duplicate key") || error?.code === "23505") return "That username is already taken. Choose another one.";
  if (message.includes("Email not confirmed")) return "Please confirm your email before logging in.";
  if (error?.status === 429) return "Too many attempts. Please wait and try again.";
  return message || "Something went wrong. Please try again.";
}

export default function App() {
  const [active, setActive] = useState("home");
  const [selected, setSelected] = useState(null);
  const [selectedMode, setSelectedMode] = useState("practice");
  const [friendMatch, setFriendMatch] = useState(null);
  const [showMenu, setShowMenu] = useState(false);

  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authMode, setAuthMode] = useState("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authError, setAuthError] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [practiceStats, setPracticeStats] = useState({ rounds: 0, bestScore: 0, totalScore: 0, history: [] });
  const [isQuestionAdmin, setIsQuestionAdmin] = useState(false);
  const [questionGenerating, setQuestionGenerating] = useState(false);
  const [questionBatchResult, setQuestionBatchResult] = useState("");
  const [questionTopic, setQuestionTopic] = useState("general knowledge");
  const [questionDifficulty, setQuestionDifficulty] = useState("mixed");
  const [questionCount, setQuestionCount] = useState("50");

  const navItems = [
    ["home", "Overview", "⌂"],
    ["games", "Practice", "▦"],
    ["competitive", "Competitive", "⚔"],
    ["divisions", "Ranks", "◇"],
    ["leaderboard", "Leaderboard", "☷"],
    ...(isQuestionAdmin ? [["questionAdmin", "Question Bank", "⚙"]] : []),
  ];

  useEffect(() => {
    let mounted = true;

    async function loadPlayer(session) {
      if (!mounted) return;
      const authUser = session?.user ?? null;
      setUser(authUser ? { ...authUser, uid: authUser.id } : null);
      if (authUser) setActive((current) => current === "home" || current === "profile" ? "games" : current);
      setProfile(null);
      setIsQuestionAdmin(false);
      setLoadingProfile(true);
      setAuthError("");
      setPracticeStats({ rounds: 0, bestScore: 0, totalScore: 0, history: [] });

      if (authUser) {
        try {
          const { data: player, error } = await supabase
            .from("profiles").select("*").eq("id", authUser.id).single();
          if (error) throw error;
          if (!mounted) return;
          setProfile({ ...player, uid: player.id });
          const adminRole = authUser.app_metadata?.role || player?.role || player?.account_role;
          setIsQuestionAdmin(["admin", "super_admin", "question_admin"].includes(adminRole) || player?.is_admin === true || player?.is_super_admin === true || player?.question_admin === true);

          try {
            const { data: sessions, error: historyError } = await supabase
              .from("practice_sessions").select("*")
              .eq("user_id", authUser.id)
              .order("played_at", { ascending: false }).limit(500);
            if (historyError) throw historyError;
            const records = sessions || [];
            const totalScore = records.reduce((sum, item) => sum + (Number(item.score) || 0), 0);
            if (mounted) setPracticeStats({
              rounds: records.length,
              bestScore: records.reduce((best, item) => Math.max(best, Number(item.score) || 0), 0),
              totalScore,
              history: records.slice(0, 12).map((item) => ({ ...item, playedAt: item.played_at })),
            });
          } catch (historyError) {
            console.warn("Practice history could not be loaded:", historyError);
          }
        } catch (error) {
          console.error("Player profile loading failed:", error);
          if (mounted) setAuthError(friendlyError(error));
        }
      }
      if (mounted) setLoadingProfile(false);
    }

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) console.error("Session loading failed:", error);
      if (mounted) void loadPlayer(data?.session);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      void loadPlayer(session);
    });

    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);


  useEffect(() => {
    const playerPages = ["games", "competitive", "divisions", "leaderboard"];
    if (!loadingProfile && !user && playerPages.includes(active)) {
      setActive("profile");
      setSelected(null);
      setAuthMode("register");
      setAuthMessage("Please create an account or log in to continue.");
    }
  }, [active, loadingProfile, user]);

  async function handleAuth(event) {
    event.preventDefault();
    setAuthError("");
    setAuthMessage("");
    setBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      if (authMode === "register") {
        const cleanUsername = username.trim().toLowerCase();
        const cleanDisplayName = displayName.trim();
        if (!/^[a-z0-9_]{3,18}$/.test(cleanUsername)) throw new Error("Username must be 3–18 characters using letters, numbers or underscores.");
        if (cleanDisplayName.length < 2 || cleanDisplayName.length > 30) throw new Error("Display name must be between 2 and 30 characters.");
        const { data: available, error: usernameError } = await supabase.rpc("check_zuniqo_username", { requested_username: cleanUsername });
        if (usernameError) throw usernameError;
        if (!available) throw new Error("That username is already taken. Choose another one.");
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { data: { username: cleanUsername, display_name: cleanDisplayName } },
        });
        if (error) throw error;
        setPassword("");
        if (data.session) {
          const { data: player, error: profileError } = await supabase.from("profiles").select("*").eq("id", data.user.id).single();
          if (profileError) throw profileError;
          setUser({ ...data.user, uid: data.user.id });
          setProfile({ ...player, uid: player.id });
          setIsQuestionAdmin(["admin", "super_admin", "question_admin"].includes(data.user.app_metadata?.role) || player?.is_admin === true || player?.is_super_admin === true || player?.question_admin === true);
          setAuthMessage("Your ZUNIQO player account is ready!");
          setActive("games");
        } else {
          setAuthMessage("Registration successful! Check your email to confirm your account, then log in.");
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
        const { data: player, error: profileError } = await supabase.from("profiles").select("*").eq("id", data.user.id).single();
        if (profileError) throw profileError;
        setUser({ ...data.user, uid: data.user.id });
        setProfile({ ...player, uid: player.id });
        setIsQuestionAdmin(["admin", "super_admin", "question_admin"].includes(data.user.app_metadata?.role) || player?.is_admin === true || player?.is_super_admin === true || player?.question_admin === true);
        setPassword("");
        setAuthMessage("Welcome back to ZUNIQO!");
        setActive("games");
      }
    } catch (error) {
      console.error("Authentication error:", error);
      setAuthError(friendlyError(error));
    } finally { setBusy(false); }
  }

  function navigateTo(page) {
    const playerPages = ["games", "competitive", "divisions", "leaderboard"];
    if (page === "questionAdmin" && !isQuestionAdmin) return;
    if (playerPages.includes(page) && !user) {
      setAuthMode("register");
      setAuthError("");
      setAuthMessage("Create an account or log in to enter the ZUNIQO player area.");
      setActive("profile");
      setSelected(null);
      return;
    }
    setActive(page);
  }

  async function handlePracticeResult(result) {
    if (!user?.id) return;
    const safeScore = Math.max(0, Math.min(100000, Math.floor(Number(result.score) || 0)));
    const allowedGames = ["tap", "brain", "quiz", "strategy", "words", "squad", "chess", "tictactoe", "wordsearch", "sudoku", "memory", "checkers", "typing", "2048"];
    const requestedGame = String(result.gameId || result.game || selected?.id || "tap");
    const gameId = allowedGames.includes(requestedGame) ? requestedGame : "tap";
    const gameName = String(result.gameName || selected?.name || "Practice game").slice(0, 60);
    try {
      const { data: savedSession, error } = await supabase.from("practice_sessions").insert({
        user_id: user.id, game_id: gameId, game_name: gameName, score: safeScore, competitive_xp: 0,
      }).select().single();
      if (error) throw error;
      setPracticeStats((current) => ({
        rounds: current.rounds + 1,
        bestScore: Math.max(current.bestScore, safeScore),
        totalScore: current.totalScore + safeScore,
        history: [{ ...savedSession, playedAt: savedSession.played_at }, ...current.history].slice(0, 12),
      }));
    } catch (error) {
      console.error("Could not save practice result:", error);
      setAuthError("Your practice result could not be saved: " + error.message);
    }
  }

  async function handleGenerateQuestionBatch(event) {
    event.preventDefault();
    if (!isQuestionAdmin) return;
    setQuestionGenerating(true);
    setQuestionBatchResult("");
    try {
      const { data, error } = await supabase.functions.invoke("zuniqo-generate-question-batch", {
        body: {
          count: Math.max(10, Math.min(100, Number(questionCount) || 50)),
          topic: questionTopic.trim() || "general knowledge",
          difficulty: questionDifficulty,
        },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Question generation did not complete.");
      setQuestionBatchResult(`${data.inserted} new questions submitted to both question banks for review. They will not appear in competitive play until approved.`);
    } catch (error) {
      console.error("Question batch generation failed:", error);
      setQuestionBatchResult(error.message || "Question generation failed. Confirm the Supabase Edge Function and OPENAI_API_KEY are configured.");
    } finally {
      setQuestionGenerating(false);
    }
  }

  async function handlePasswordReset() {
    setAuthError("");
    setAuthMessage("");
    if (!email.trim()) { setAuthError("Enter your email address first, then choose Forgot password."); return; }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: window.location.origin });
      if (error) throw error;
      setAuthMessage("If an account exists for that email, a password reset link has been sent.");
    } catch (error) { setAuthError(friendlyError(error)); }
  }

  async function handleLogout() {
    setBusy(true);
    setAuthError("");
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      setUser(null);
      setProfile(null);
      setSelected(null);
      setActive("home");
      setAuthMessage("You have logged out.");
    } catch (error) { setAuthError(friendlyError(error)); }
    finally { setBusy(false); }
  }

  function openGame(game) {
    if (!user || !profile) {
      navigateTo("games");
      return;
    }
    setSelectedMode("practice");
    setSelected(game);
  }

  function closeGame() {
    setSelected(null);
    setFriendMatch(null);
  }

  return (
    <div className="z-app">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />

      <header className="topbar">
        <button className="brand" onClick={() => setActive("home")}>
          ZUNIQO<span>.</span>
        </button>

        <nav className="desktop-nav">
          {navItems.map(([id, label]) => (
            <button
              key={id}
              className={active === id ? "nav-link active" : "nav-link"}
              onClick={() => navigateTo(id)}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="top-actions">
          {user && <FriendHub user={user} onOpenMatch={(match) => {
            const game = allGames.find((item) => item.id === match.game_id);
            if (game) { setFriendMatch(match); setSelected(game); setSelectedMode("friend"); }
          }} />}

          <div className="season-tag">
            <span /> SEASON 01
          </div>

          <button
            className="profile-button"
            onClick={() => setActive("profile")}
          >
            {user
              ? (
                  profile?.displayName ||
                  profile?.username ||
                  "PLAYER"
                ).toUpperCase()
              : "JOIN / LOGIN"}
            <span>↗</span>
          </button>

          <button
            className="mobile-auth-button"
            onClick={() => {
              setActive("profile");
              setAuthMode(user ? "login" : "register");
              setShowMenu(false);
            }}
          >
            {user ? "PLAYER" : "LOG IN"}
          </button>

          <button
            className="mobile-menu"
            onClick={() => setShowMenu(!showMenu)}
            aria-label="Toggle menu"
          >
            ☰
          </button>
        </div>
      </header>

      {showMenu && (
        <div className="mobile-nav">
          {[...navItems, ["profile", "LOG IN / SIGN UP", "◉"]].map(
            ([id, label]) => (
              <button
                key={id}
                onClick={() => {
                  navigateTo(id);
                  setShowMenu(false);
                }}
              >
                {label}
              </button>
            ),
          )}
        </div>
      )}

      <main className="main-content">
        {active === "home" && (
          <>
            <section className="hero">
              <div className="hero-copy">
                <div className="eyebrow">
                  <span className="eyebrow-line" /> THE NEXT LEVEL STARTS HERE
                </div>

                <h1>
                  PLAY HARD.
                  <br />
                  <span>RISE HIGHER.</span>
                </h1>

                <p className="hero-description">
                  A new arena for curious minds, quick thinkers and fearless
                  competitors. Your next challenge is waiting.
                </p>

                <div className="hero-buttons">
                  <button
                    className="primary-button"
                    onClick={() => navigateTo("games")}
                  >
                    EXPLORE GAMES <span>↗</span>
                  </button>
                  <button
                    className="text-button"
                    onClick={() => navigateTo("divisions")}
                  >
                    DISCOVER DIVISIONS <span>→</span>
                  </button>
                </div>

                <div className="hero-footnote">
                  <span className="live-dot" /> OPEN TO EVERYONE
                  <span className="foot-divider">/</span> BUILT FOR COMPETITION
                </div>
              </div>

              <div className="hero-art">
                <div className="orbit orbit-one" />
                <div className="orbit orbit-two" />
                <div className="hero-star">✳</div>
                <div className="hero-disc">
                  <span>Z</span>
                </div>
                <div className="floating-label label-top">
                  SKILL IS EVERYTHING <b>✦</b>
                </div>
                <div className="floating-label label-bottom">
                  <b>01</b> YOUR JOURNEY BEGINS
                </div>
                <div className="hero-coordinate">14 MODES / ONE ARENA</div>
              </div>

              <div className="hero-index">
                01 <span>—</span> 14
              </div>
            </section>

            <section className="ticker">
              <div>
                THINK FASTER <span>✳</span> PLAY SMARTER <span>✳</span>
                CLIMB HIGHER <span>✳</span> OWN YOUR GAME <span>✳</span>
                THINK FASTER <span>✳</span>
              </div>
            </section>

            <section className="section-block">
              <div className="section-heading">
                <div>
                  <div className="eyebrow">YOUR NEXT CHALLENGE</div>
                  <h2>
                    CHOOSE YOUR <span>ARENA.</span>
                  </h2>
                </div>
                <button className="view-all" onClick={() => navigateTo("games")}>
                  ALL GAME MODES ↗
                </button>
              </div>

              <div className="game-grid">
                {allGames.map((game) => (
                  <button
                    key={game.id}
                    className={`game-card ${game.color}`}
                    onClick={() => openGame(game)}
                  >
                    <div className="game-card-top">
                      <span>{game.number} / 14</span>
                      <span className="card-arrow">↗</span>
                    </div>
                    <div className="game-icon">{game.icon}</div>
                    <div className="game-card-bottom">
                      <div className="game-type">{game.type}</div>
                      <span className={`game-mode-pill mode-${game.modeType}`}>{modeLabel(game)}</span>
                      <h3>{game.name}</h3>
                      <p>{game.description}</p>
                      <div className="game-status">
                        {game.status} <span>→</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="lower-grid">
              <div className="division-feature">
                <div className="eyebrow">YOUR PROGRESS, YOUR STORY</div>
                <h2>
                  FROM ROOKIE
                  <br />
                  TO <span>LEGEND.</span>
                </h2>
                <p>
                  Every challenge is a chance to improve. Build your practice
                  record now; verified competitive XP and divisions will open
                  when the official scoring system launches.
                </p>
                <button
                  className="dark-button"
                  onClick={() => navigateTo("divisions")}
                >
                  EXPLORE THE RANKS ↗
                </button>
                <div className="rank-emblem">✦</div>
              </div>

              <div className="leader-feature">
                <div className="leader-top">
                  <div>
                    <div className="eyebrow">THE COMPETITION</div>
                    <h2>TOP PLAYERS</h2>
                  </div>
                  <span className="leader-cup">♛</span>
                </div>

                <div className="leader-list">
                  <div className="dashboard-empty">
                    <div>✦</div>
                    <strong>THE RANKINGS START HERE.</strong>
                    <p>Rankings are not live yet. Sign in to practise while verified competitive scoring is being prepared.</p>
                  </div>
                </div>

                <button
                  className="leader-link"
                  onClick={() => navigateTo("leaderboard")}
                >
                  VIEW LEADERBOARD ↗
                </button>
                <p className="sample-note">No fabricated player scores</p>
              </div>
            </section>

            <section className="founding-banner"><div><div className="eyebrow">YOUR NEXT MOVE</div><h2>START WITH <span>PRACTICE.</span></h2><p>Explore all fourteen game modes, improve your skills and build your player history.</p></div><div className="founding-side"><div className="founding-number">14</div><span>GAME MODES</span><button onClick={() => navigateTo("games")}>EXPLORE PRACTICE ↗</button></div></section>
          </>
        )}

        {active === "questionAdmin" && isQuestionAdmin && (
          <section className="page-section question-admin-page">
            <div className="eyebrow">ZUNIQO CONTROL ROOM</div>
            <h1 className="page-title">QUESTION <span>BANK.</span></h1>
            <p className="page-intro">Generate original questions for Practice and Competitive Quiz Clash. The server validates and deduplicates every batch.</p>
            <form className="question-admin-form" onSubmit={handleGenerateQuestionBatch}>
              <label>QUESTION TOPIC<input value={questionTopic} onChange={(event) => setQuestionTopic(event.target.value)} maxLength={80} placeholder="e.g. science and technology" /></label>
              <label>DIFFICULTY<select value={questionDifficulty} onChange={(event) => setQuestionDifficulty(event.target.value)}><option value="mixed">Mixed</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
              <label>QUESTIONS TO GENERATE<select value={questionCount} onChange={(event) => setQuestionCount(event.target.value)}><option value="10">10</option><option value="25">25</option><option value="50">50</option><option value="100">100</option></select></label>
              <button className="primary-button" type="submit" disabled={questionGenerating}>{questionGenerating ? "GENERATING…" : "GENERATE QUESTION BATCH ↗"}</button>
            </form>
            {questionBatchResult && <p className="question-admin-result" role="status">{questionBatchResult}</p>}
            <div className="question-admin-info"><strong>AUTOMATIC REPLENISHMENT</strong><p>Generated questions are submitted as pending for review. Only approved questions can enter a live question round. AI usage depends on your configured provider.</p></div>
          </section>
        )}

        {active === "games" && (
          <section className="page-section">
            <div className="eyebrow">ZUNIQO GAME MODES</div>
            <h1 className="page-title">CHOOSE HOW <span>YOU PLAY.</span></h1>
            <p className="page-intro">Games are grouped by how they are designed to be played. Multiplayer-required games need another player; single-player games can be played alone; both-mode games support either experience.</p>
            {GAME_MODE_GROUPS.map((group) => {
              const groupGames = allGames.filter(group.filter);
              return <section className="game-mode-section" key={group.id}>
                <div className="game-mode-section-heading"><div><h2>{group.title}</h2><p>{group.subtitle}</p></div><span>{groupGames.length} GAMES</span></div>
                <div className="game-grid page-game-grid">
                  {groupGames.map((game) => <button key={game.id} className={`game-card ${game.color}`} onClick={() => openGame(game)}>
                    <div className="game-card-top"><span>{game.number} / 14</span><span className="card-arrow">↗</span></div>
                    <div className="game-icon">{game.icon}</div>
                    <div className="game-card-bottom"><div className="game-type">{game.type}</div><span className={`game-mode-pill mode-${game.modeType}`}>{modeLabel(game)}</span><h3>{game.name}</h3><p>{game.description}</p><div className="game-status">{game.status} <span>→</span></div></div>
                  </button>)}
                </div>
              </section>;
            })}
          </section>
        )}

        {active === "divisions" && (
          <section className="page-section">
            <div className="eyebrow">THE ROAD TO THE TOP</div>
            <h1 className="page-title">CLIMB THE <span>RANKS.</span></h1>
            <p className="page-intro">Your division is based on Competitive XP earned during the current monthly season.</p>
            {user ? <CompetitiveStandings user={user} mode="ranks" /> : <div className="competitive-notice"><strong>PLAYER ACCOUNT REQUIRED</strong><p>Sign in to view your ranked division and progress.</p><button className="primary-button" onClick={() => navigateTo("profile")}>SIGN IN ↗</button></div>}
          </section>
        )}

        {active === "leaderboard" && (
          <section className="page-section">
            <div className="eyebrow">COMMUNITY PERFORMANCE</div>
            <h1 className="page-title">THE <span>LEADERBOARD.</span></h1>
            <p className="page-intro">One shared monthly leaderboard combines verified Competitive XP from supported games. Practice scores are kept separate.</p>
            {user ? <><h2 className="section-title">MONTHLY COMPETITIVE LEADERBOARD</h2><CompetitiveStandings user={user} mode="leaderboard" /></> : <div className="competitive-notice"><strong>PLAYER ACCOUNT REQUIRED</strong><p>Sign in to view the leaderboards.</p><button className="primary-button" onClick={() => navigateTo("profile")}>SIGN IN ↗</button></div>}
          </section>
        )}

        {active === "competitive" && (
          <section className="page-section competitive-page">
            <div className="eyebrow">RANKED PLAY / COMPETITIVE ARENA</div>
            <h1 className="page-title">TEST YOUR <span>EDGE.</span></h1>
            <p className="page-intro">The arcade is organized into multiplayer-required games, single-player games, and games that support both modes. Online matchmaking availability is shown separately for each game.</p>
            {user ? <CompetitiveArena user={user} onPlayComputer={(gameId, gameMode = "competitive") => { const game = allGames.find((item) => item.id === gameId); if (game) { setSelectedMode(gameMode); setSelected(game); } }} /> : <div className="competitive-notice"><strong>PLAYER ACCOUNT REQUIRED</strong><p>Sign in to enter ranked matchmaking, save your results and appear on the leaderboard.</p><button className="primary-button" onClick={() => navigateTo("profile")}>SIGN IN / CREATE ACCOUNT <span>↗</span></button></div>}
          </section>
        )}

        {active === "profile" &&
          (loadingProfile ? (
            <section className="page-section">
              <div className="eyebrow">YOUR PLAYER SPACE</div>
              <h1 className="page-title">
                PLAYER <span>DASHBOARD.</span>
              </h1>
              <p>Loading your player account...</p>
            </section>
          ) : user && profile ? (
            <PlayerDashboard
              user={user}
              profile={profile}
              onLogout={handleLogout}
              onNavigate={setActive}
              busy={busy}
              practiceStats={practiceStats}
            />
          ) : (
            <section className="page-section">
              <div className="eyebrow">YOUR PLAYER SPACE</div>
              <h1 className="page-title">
                PLAYER <span>PROFILE.</span>
              </h1>

              <div className="auth-panel">
                <div className="auth-tabs">
                  <button
                    className={
                      authMode === "register" ? "auth-tab active" : "auth-tab"
                    }
                    onClick={() => {
                      setAuthMode("register");
                      setAuthError("");
                      setAuthMessage("");
                    }}
                  >
                    CREATE ACCOUNT
                  </button>

                  <button
                    className={
                      authMode === "login" ? "auth-tab active" : "auth-tab"
                    }
                    onClick={() => {
                      setAuthMode("login");
                      setAuthError("");
                      setAuthMessage("");
                    }}
                  >
                    LOG IN
                  </button>
                </div>

                <h2>
                  {authMode === "register"
                    ? "JOIN THE ARENA."
                    : "WELCOME BACK."}
                </h2>

                <p className="auth-description">
                  {authMode === "register"
                    ? "Create your player account and start your ZUNIQO journey."
                    : "Log in to access your player profile."}
                </p>

                <form onSubmit={handleAuth} className="auth-form">
                  {authMode === "register" && (
                    <>
                      <label>DISPLAY NAME</label>
                      <input
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Your player name"
                        maxLength={30}
                        required
                      />

                      <label>USERNAME</label>
                      <input
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="e.g. player_one"
                        minLength={3}
                        maxLength={18}
                        required
                      />

                      <small className="input-hint">
                        3–18 characters. Letters, numbers and underscores only.
                      </small>
                    </>
                  )}

                  <label>EMAIL ADDRESS</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                  />

                  <label>PASSWORD</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    minLength={8}
                    autoComplete={
                      authMode === "register"
                        ? "new-password"
                        : "current-password"
                    }
                    required
                  />

                  {authError && (
                    <p className="auth-error" role="alert">
                      {authError}
                    </p>
                  )}

                  {authMessage && (
                    <p className="auth-success" role="status">
                      {authMessage}
                    </p>
                  )}

                  <button className="auth-submit" type="submit" disabled={busy}>
                    {busy
                      ? "PLEASE WAIT..."
                      : authMode === "register"
                        ? "CREATE PLAYER ACCOUNT ↗"
                        : "LOG IN ↗"}
                  </button>
                  {authMode === "login" && (
                    <button className="text-button auth-reset" type="button" onClick={handlePasswordReset}>
                      FORGOT PASSWORD?
                    </button>
                  )}
                </form>

                <p className="auth-footnote">
                  Your account details are used to manage your ZUNIQO player
                  profile.
                </p>
              </div>

              <p className="disclaimer">
                New accounts start at Rookie with 0 XP. Practice taps do not
                award competitive points.
              </p>
            </section>
          ))}
      </main>

      <footer className="footer">
        <button className="footer-brand" onClick={() => setActive("home")}>
          ZUNIQO<span>.</span>
        </button>
        <p>PLAY YOUR GAME. WRITE YOUR STORY.</p>
        <span>MONTHLY COMPETITIVE SEASONS</span>
      </footer>

      <nav className="mobile-bottom-nav">
        {navItems.map(([id, label, icon]) => (
          <button
            key={id}
            className={active === id ? "selected" : ""}
            onClick={() => navigateTo(id)}
          >
            <span>{icon}</span>
            {label}
          </button>
        ))}
      </nav>

      {selected && (
        <div className="modal-backdrop" onClick={closeGame}>
          <div className="game-modal arena-modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={closeGame} aria-label="Close game">×</button>
            {selectedMode === "practice" && ["chess", "checkers", "tictactoe"].includes(selected.id) && (
              <div className="practice-friend-entry">
                <div className="eyebrow">PRACTICE WITH A FRIEND</div>
                <p>Invite a ZUNIQO player to join this game online. Friendly matches do not affect Competitive XP or rankings.</p>
                <FriendHub
                  user={user}
                  startOpen
                  onOpenMatch={(match) => {
                    const game = allGames.find((item) => item.id === match.game_id);
                    if (game) {
                      setFriendMatch(match);
                      setSelected(game);
                      setSelectedMode("friend");
                    }
                  }}
                />
              </div>
            )}
            {selectedMode === "friend" && selected.id === "tictactoe" ? (
              <OnlineStrategy user={user} competitive={false} initialRoomCode={friendMatch?.room_code || ""} />
            ) : selectedMode === "friend" && ["chess", "checkers"].includes(selected.id) ? (
              <RankedBoardMatch gameId={selected.id} user={user} initialMatchId={friendMatch?.match_id || ""} practiceMode onExit={closeGame} />
            ) : selected.modeType === "multiplayer" ? (
              <div className="competitive-notice game-multiplayer-gate">
                <div className="eyebrow">MULTIPLAYER REQUIRED</div>
                <h2>{selected.name}</h2>
                {selected.id === "tictactoe" ? (
                  <p>This game is played against another player. Open the Competitive Arena and choose FIND PLAYER · ONLINE to join a ranked match.</p>
                ) : (
                  <p>This game is designed for online matches against another player. Its online matchmaking is not connected yet, so a solo practice board will not open.</p>
                )}
                <button className="primary-button" onClick={() => { closeGame(); navigateTo("competitive"); }}>GO TO COMPETITIVE ARENA ↗</button>
              </div>
            ) : extraGames.some((game) => game.id === selected.id) ? (
              <ExtraGames game={selected} user={user} mode={selectedMode} onResult={handlePracticeResult} />
            ) : (
              <GameArena game={selected} user={user} mode={selectedMode} onResult={handlePracticeResult} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
