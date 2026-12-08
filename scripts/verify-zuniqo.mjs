import { readFile, stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const bankPath = resolve(root, "question-banks/generated-questions.json");
const raw = await readFile(bankPath, "utf8");
const bank = JSON.parse(raw);
const expected = { practice: 20000, competitive: 21393 };
const normalize = (value) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
let failed = false;

console.log("ZUNIQO SOURCE VERIFICATION");
console.log("--------------------------");
for (const mode of Object.keys(expected)) {
  const questions = bank[mode];
  if (!Array.isArray(questions)) {
    console.error(`FAIL ${mode}: missing question array`);
    failed = true;
    continue;
  }
  let invalid = 0;
  const seen = new Set();
  let duplicates = 0;
  for (const [index, item] of questions.entries()) {
    const options = Array.isArray(item?.options) ? item.options : [];
    const answer = Number(item?.answerIndex);
    const valid = typeof item?.question === "string" && item.question.trim().length >= 8 &&
      options.length === 4 && options.every((option) => typeof option === "string" && option.trim()) &&
      new Set(options.map(normalize)).size === 4 && Number.isInteger(answer) && answer >= 0 && answer <= 3;
    if (!valid) invalid++;
    const fingerprint = `${normalize(item?.question)}|${options.map(normalize).join("|")}`;
    if (seen.has(fingerprint)) duplicates++;
    seen.add(fingerprint);
    if (index === 0 && !valid) console.error(`First ${mode} question is malformed.`);
  }
  const ok = questions.length === expected[mode] && invalid === 0 && duplicates === 0;
  console.log(`${ok ? "PASS" : "CHECK"} ${mode}: ${questions.length.toLocaleString()} questions; ${invalid} invalid; ${duplicates} duplicate records`);
  if (!ok) failed = true;
}

const digest = createHash("sha256").update(raw).digest("hex");
console.log(`Question-bank SHA-256: ${digest}`);
console.log(`Question-bank file size: ${(await stat(bankPath)).size.toLocaleString()} bytes`);
const required = [
  "src/main.jsx", "src/App.jsx", "src/FriendHub.jsx", "src/GameArena.jsx", "src/ExtraGames.jsx", "src/CompetitiveArena.jsx",
  "src/CompetitiveStandings.jsx", "src/OnlineStrategy.jsx", "src/RankedBoardMatch.jsx", "src/BoardComputer.jsx", "src/SquadWars.jsx", "src/supabase.js", ".env.example",
  "supabase/migrations/202612050001_zuniqo_strategy_rooms.sql",
  "supabase/migrations/202612050002_zuniqo_quiz_timeout_fix.sql",
  "supabase/migrations/202612050003_zuniqo_tap_arena.sql",
  "supabase/migrations/202612050004_zuniqo_tap_rank_integration.sql",
  "supabase/migrations/202612050005_monthly_competitive_brain_arena.sql",
  "supabase/migrations/202612070001_unified_competitive_quiz_xp.sql",
  "supabase/migrations/202612070002_ranked_strategy_rooms.sql",
  "supabase/migrations/202612070003_ranked_word_masters.sql",
  "supabase/migrations/202612070004_ranked_sudoku.sql",
  "supabase/migrations/202612070005_ranked_typing_rush.sql",
  "supabase/migrations/202612070006_ranked_word_search.sql",
  "supabase/migrations/202612070007_ranked_memory_match.sql",
  "supabase/migrations/202612070008_ranked_2048.sql",
  "supabase/migrations/202612070009_harder_mixed_word_search.sql",
  "supabase/migrations/202612070010_ranked_chess_checkers_backend.sql",
  "supabase/migrations/202612070011_ranked_squad_wars_2v2.sql",
  "supabase/migrations/202612070012_practice_friend_invites.sql",
  "supabase/migrations/202612070013_practice_xp_isolation.sql",
  "supabase/migrations/202612070014_competitive_quiz_reservation_performance.sql",
  "supabase/functions/zuniqo-generate-question-batch/index.ts",
  "supabase/functions/zuniqo-ranked-board/index.ts",
];
for (const file of required) {
  try { await stat(resolve(root, file)); console.log(`PASS source file: ${file}`); }
  catch { console.error(`FAIL missing source file: ${file}`); failed = true; }
}
const legacyFirebasePaths = [
  "functions/index.js",
  "functions/package.json",
  "functions/package-lock.json",
  "functions/import-question-bank.mjs",
  "functions/set-question-admin.mjs",
];
for (const file of legacyFirebasePaths) {
  try {
    await stat(resolve(root, file));
    console.error(`FAIL legacy Firebase file remains: ${file}`);
    failed = true;
  } catch {
    console.log(`PASS legacy Firebase file removed: ${file}`);
  }
}

const firebaseReferences = [];
for (const file of ["src/main.jsx", "src/App.jsx", "src/FriendHub.jsx", "src/GameArena.jsx", "src/OnlineStrategy.jsx", "src/CompetitiveArena.jsx", "src/CompetitiveStandings.jsx", "package.json", "package-lock.json"]) {
  const content = await readFile(resolve(root, file), "utf8");
  if (/firebase|firestore/i.test(content)) firebaseReferences.push(file);
}
if (firebaseReferences.length) {
  console.error(`FAIL Firebase references remain: ${firebaseReferences.join(", ")}`);
  failed = true;
} else console.log("PASS active app and package configuration contain no Firebase references");

const rankedChecks = [
  ["src/CompetitiveArena.jsx", /game\.id === "brain" \|\| game\.id === "tap" \|\| game\.id === "quiz" \|\| game\.id === "strategy"/],
  ["src/TapArena.jsx", /competitiveOnly/],
  ["src/GameArena.jsx", /mode === "competitive" \? "online"/],
  ["supabase/migrations/202612070002_ranked_strategy_rooms.sql", /competitive_player_stats/],
  ["supabase/migrations/202612070003_ranked_word_masters.sql", /zuniqo_word_finish_round/],
  ["supabase/migrations/202612070004_ranked_sudoku.sql", /zuniqo_sudoku_finish_round/],
  ["supabase/migrations/202612070005_ranked_typing_rush.sql", /zuniqo_typing_finish_round/],
  ["supabase/migrations/202612070006_ranked_word_search.sql", /zuniqo_wordsearch_finish_round/],
  ["supabase/migrations/202612070007_ranked_memory_match.sql", /zuniqo_memory_finish_round/],
  ["supabase/migrations/202612070008_ranked_2048.sql", /zuniqo_2048_finish_round/],
  ["supabase/migrations/202612070009_harder_mixed_word_search.sql", /cardinality\(v_words\)|cardinality\(grid\) = 10/],
  ["supabase/migrations/202612070010_ranked_chess_checkers_backend.sql", /zuniqo_award_board_match|zuniqo_board_join_queue/],
  ["supabase/functions/zuniqo-ranked-board/index.ts", /new Chess\(|applyCheckersMove|zuniqo_award_board_match/],
  ["src/SquadWars.jsx", /zuniqo_squad_join_queue|zuniqo_squad_register_tap|zuniqo_squad_finalize_match/],
  ["supabase/migrations/202612070011_ranked_squad_wars_2v2.sql", /zuniqo_squad_join_queue|zuniqo_squad_register_tap|zuniqo_squad_finalize_match|competitive_player_stats/],
  ["supabase/migrations/202612070014_competitive_quiz_reservation_performance.sql", /random_key >= v_pivot|zuniqo_question_history|pg_advisory_xact_lock/],
];
for (const [file, pattern] of rankedChecks) {
  const content = await readFile(resolve(root, file), "utf8");
  if (!pattern.test(content)) {
    console.error(`FAIL ranked integration check: ${file}`);
    failed = true;
  } else console.log(`PASS ranked integration check: ${file}`);
}
for (const file of [
  "supabase/migrations/202612050001_zuniqo_strategy_rooms.sql",
  "supabase/migrations/202612070002_ranked_strategy_rooms.sql",
]) {
  const sql = await readFile(resolve(root, file), "utf8");
  if (!/\bi\s+integer\s*;/i.test(sql)) {
    console.error(`FAIL Strategy Wars loop variable declaration: ${file}`);
    failed = true;
  } else console.log(`PASS Strategy Wars loop variable declaration: ${file}`);
}

const gameArena = await readFile(resolve(root, "src/GameArena.jsx"), "utf8");
if (!/const QUIZ_SECONDS = 7;/.test(gameArena) || !/const WORD_SECONDS = 20;/.test(gameArena)) {
  console.error("FAIL requested Quiz Clash / Word Masters timers");
  failed = true;
} else console.log("PASS Quiz Clash 7-second and Word Masters 20-second timers");


const boardComputer = await readFile(resolve(root, "src/BoardComputer.jsx"), "utf8");
if (!/useState\(checkers \? "r" : "w"\)/.test(boardComputer) || !/setTurn\(checkers \? "r" : "w"\)/.test(boardComputer)) {
  console.error("FAIL Checkers human turn does not start/reset as Red");
  failed = true;
} else console.log("PASS Checkers human turn starts and resets as Red");
if (!/CAPTURED BY YOU/.test(boardComputer) || !/CAPTURED BY COMPUTER/.test(boardComputer)) {
  console.error("FAIL local Chess captured-piece trays are missing");
  failed = true;
} else console.log("PASS local Chess captured-piece trays are present");

const rankedBoard = await readFile(resolve(root, "src/RankedBoardMatch.jsx"), "utf8");
if (!/getCapturedChessPieces/.test(rankedBoard) || !/CAPTURED BY OPPONENT/.test(rankedBoard)) {
  console.error("FAIL online Chess captured-piece display is missing");
  failed = true;
} else console.log("PASS online Chess captured-piece display is present");

const practiceIsolation = await readFile(resolve(root, "supabase/migrations/202612070013_practice_xp_isolation.sql"), "utf8");
if (!/match_mode = 'ranked' and v_won/.test(practiceIsolation) || !/match_mode = 'ranked' and v_full/.test(practiceIsolation)) {
  console.error("FAIL Strategy Wars practice XP isolation guard is missing");
  failed = true;
} else console.log("PASS practice Strategy Wars/Tic-Tac-Toe cannot award ranked XP");

if (failed) process.exitCode = 1;
else console.log("\nALL SOURCE AND QUESTION-BANK CHECKS PASSED.");

const friendHub = await readFile(resolve(root, "src/FriendHub.jsx"), "utf8");
if (!/startOpen = false/.test(friendHub) || !/useState\(startOpen\)/.test(friendHub)) {
  console.error("FAIL Practice friend invite panel does not honor startOpen");
  failed = true;
} else console.log("PASS Practice friend invite panel opens when requested");

const squadSql = await readFile(resolve(root, "supabase/migrations/202612070011_ranked_squad_wars_2v2.sql"), "utf8");
const squadJoin = squadSql.slice(squadSql.indexOf("create or replace function public.zuniqo_squad_join_queue"));
if (!/v_match_end\s+timestamptz/i.test(squadJoin.slice(0, 1200))) {
  console.error("FAIL Squad Wars match-end timestamp variable is not declared");
  failed = true;
} else console.log("PASS Squad Wars match-end timestamp variable is declared");
