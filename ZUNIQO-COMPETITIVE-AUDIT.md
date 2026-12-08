# ZUNIQO competitive integration audit

## Connected in the uploaded source

The React source calls server-side result functions for Tap Arena, Brain Arena, Quiz Clash, Strategy Wars, Word Masters, Word Search, Sudoku, Memory Match, Typing Rush and 2048. Their supplied SQL award paths write to `competitive_player_stats`. The monthly XP trigger mirrors subsequent XP deltas into `competitive_monthly_scores` when migration `202612050005_monthly_competitive_brain_arena.sql` is installed.

## Needs database confirmation

Tic-Tac-Toe is wired to matchmaking and result RPCs in `src/CompetitiveArena.jsx`, but the SQL definitions for those RPCs are absent from this ZIP. The archive alone cannot prove that a Tic-Tac-Toe win, loss, draw or forfeit updates the shared stats table. Inspect the live function definitions before claiming it is integrated.

## Ranked multiplayer now included in source

- Squad Wars: 2v2 Team Tap matchmaking; Supabase records each accepted tap during a shared 15-second server-timed round, calculates team totals, and awards XP once per player.
- Chess Battle and Checkers Arena: ranked matchmaking and board panels backed by the `zuniqo-ranked-board` Edge Function, with server-side move validation.

## Bug fixed in this update

Both the base and ranked Strategy Wars move RPCs used an undeclared integer loop variable while checking for a full board. The variable is now declared in both SQL definitions.

## Verification limits

The source verifier can run locally, but no connection to the user's Supabase project was available here. SQL migrations have not been run against the live database, and production build/browser gameplay have not been verified in this workspace.

## Supabase migration cleanup

The obsolete Firebase `functions/` directory and its Firebase Admin / Firestore scripts have been removed from this reviewed package. The frontend environment template `.env.example` is included; local `.env` files remain excluded.

## Dec 7 update — Chess and Checkers ranked multiplayer

Added `supabase/migrations/202612070010_ranked_chess_checkers_backend.sql`, the `supabase/functions/zuniqo-ranked-board/index.ts` Edge Function, and `src/RankedBoardMatch.jsx`. The Competitive Arena now routes Chess Battle and Checkers Arena to online ranked matchmaking panels.

- Chess: server-side legal move validation via `chess.js`, standard starting position, castling/en passant/promotion/check/checkmate/draw handling supplied by the chess engine.
- Checkers: server-side mandatory captures, multi-jumps, kinging, turn ownership and win/draw detection.
- Shared scoring: win +20 XP, loss +1 XP, draw +5 XP each; award ledger is unique per match/player; monthly mirror trigger handles leaderboard XP.
- Queue and match state are stored in dedicated tables, separate from Tic-Tac-Toe.

Squad Wars 2v2 is now implemented in source with a 15-second simultaneous team-tap round. Its migration has not been applied to live Supabase. Chess/Checkers migration and Edge Function deployment, four-account Squad Wars testing, and two-account board-game testing remain pending. Production build/browser play testing is also pending because dependency installation timed out in this workspace.


## Dec 7 update — Squad Wars 2v2

Added `supabase/migrations/202612070011_ranked_squad_wars_2v2.sql` and `src/SquadWars.jsx`, and wired Squad Wars into the Competitive Arena. It reuses the existing TEAM TAP game mechanic: four players are matched into two teams, then all players tap during one shared 15-second round after a 5-second ready countdown. The database accepts taps only during the server-timed window and enforces a 150 ms minimum interval per player. Team totals are calculated in the finalization RPC; the award ledger prevents duplicate XP. XP is +20 per winning teammate, +1 per losing teammate, and +5 each in a draw; a 0–0 no-contest awards no XP. The shared monthly trigger mirrors the resulting `competitive_player_stats` changes.

No live migration, four-account test, or production build has been completed in this workspace.


## Dec 7 follow-up — practice boards and capture display

- Fixed the local Checkers start/reset turn: Red is now the opening player, matching the human move handler. Previously the state began as `w`, so every Red click was ignored.
- Added captured-piece trays to local Chess and online Chess. The online tray reconstructs captures from the server move history, including promotions and en-passant captures accepted by `chess.js`.
- Added `202612070013_practice_xp_isolation.sql`. Existing Strategy Wars rooms are retained as ranked; new rooms are explicitly labelled practice or ranked; friend Tic-Tac-Toe rooms default to practice; the room result RPC only awards XP for ranked rooms.
- Updated the practice board panel so a missing friend match cannot fall through into ranked matchmaking, and practice completion does not emit a ranked refresh event.
- Competitive match history now includes ranked Chess/Checkers matches and excludes practice Strategy Wars/Tic-Tac-Toe rooms.
- Removed the stale Firebase `functions/` directory and added the safe `.env.example` template.

## Remaining verification limits

- `npm run verify:source` passed, including the supplied question-bank validation and integration checks.
- TypeScript parser accepted all 18 JS/JSX/TS source files with zero syntax errors.
- A Checkers logic smoke test confirmed seven opening moves for Red and a legal Black computer reply.
- `npm ci` timed out in this review environment, so Vite production build and oxlint could not be run here.
- Tic-Tac-Toe competitive RPC definitions (`zuniqo_join_competitive_queue`, `zuniqo_competitive_queue_status`, `zuniqo_play_tictactoe`, `zuniqo_abandon_competitive_match`) are still not included in the ZIP. Their live definitions and XP awards must be checked in Supabase before claiming ranked Tic-Tac-Toe is verified.
- The migrations and Edge Function have not been deployed to the user's live Supabase project. Two-account friend matches, ranked matchmaking, and leaderboard updates require live testing after deployment.


## Dec 8 final source-package review

The uploaded `ZUNIQO-FINAL-REVIEW.zip` was rechecked. The following source-package fixes were applied:

- `src/main.jsx` is present and matches the `/src/main.jsx` entry referenced by `index.html`.
- `FriendHub` now accepts and uses `startOpen`, matching the Practice modal integration in `App.jsx`.
- Squad Wars migration now declares `v_match_end timestamptz` before using it.
- Added `202612070014_competitive_quiz_reservation_performance.sql`, replacing the expensive full-bank `ORDER BY random()` reservation with indexed `random_key` pivot scans, unseen-question exclusion, and per-user transaction locking.
- Added `.env.example` and removed the obsolete Firebase `functions/` directory.
- Expanded `scripts/verify-zuniqo.mjs` to check these fixes.

The updated source verifier passes. The local bundled bank remains 20,000 practice and 21,393 competitive questions; the user's previously reported Supabase bank count is a separate remote database count.

Still not verified from this archive alone:
- Live Supabase migrations have not been executed against the user's project.
- `zuniqo-ranked-board` has not been deployed from this review environment.
- Competitive Tic-Tac-Toe RPC definitions are not included in the archive; live function definitions must be checked.
- Two-account practice friend matches and ranked board matches have not been tested live.
- Four-account Squad Wars matchmaking has not been tested live.
- Production build and oxlint could not be run because `npm ci` timed out in the review environment.
