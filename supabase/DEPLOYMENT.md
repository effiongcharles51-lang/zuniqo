# ZUNIQO Supabase deployment

## 1. Frontend environment

Copy `.env.example` to `.env` in the project root, then fill in the two values:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Use the publishable/anon key only. Never put a service-role key or AI provider key in a `VITE_` variable.

## 2. Database

The Strategy Wars room migration is:

`supabase/migrations/202612050001_zuniqo_strategy_rooms.sql`

You previously applied this migration. Do not run it again unless your Supabase migration history requires it.

**New required fix for Competitive Quiz timeouts:**

Open Supabase Dashboard → SQL Editor → New query. Paste the complete contents of:

`supabase/migrations/202612050002_zuniqo_quiz_timeout_fix.sql`

Run it once. It replaces the existing answer RPC with a compatible version that accepts `NULL` as a timed-out answer, records it as incorrect, and still completes the attempt. Real answer choices remain restricted to integers 0–3.

The quiz frontend expects these existing RPCs:

- `zuniqo_get_quiz_questions(p_bank, p_count)` — practice questions
- `zuniqo_start_quiz_competition(p_count)` — reserves unseen competitive questions
- `zuniqo_submit_quiz_answer(p_attempt_id, p_question_id, p_selected_option)` — validates and records an answer
- `zuniqo_quiz_leaderboard(p_limit)` — verified Quiz Clash standings

The competitive question reservation RPC must not return correct answers. The submit RPC returns the correct option only after the user submits that question.

## 3. Ranked Strategy Wars

After the base Strategy Wars room migration (`202612050001_zuniqo_strategy_rooms.sql`) and monthly XP migration (`202612050005_monthly_competitive_brain_arena.sql`) are installed, apply:

`supabase/migrations/202612070002_ranked_strategy_rooms.sql`

Open Supabase Dashboard → SQL Editor → New query, paste the complete file contents, and run it once. It records server-verified room wins (+20 XP), losses (+1 XP), and draws (+5 XP each) in `competitive_player_stats`. The existing monthly XP trigger mirrors those XP changes into the shared monthly leaderboard. Each room can award a result only once.

The Strategy Wars migration adds the table to the `supabase_realtime` publication. If room changes do not appear live on both devices, open Database → Replication in Supabase and confirm `zuniqo_strategy_rooms` is enabled for Realtime.

## 4. Ranked Word Masters

After the monthly XP migration (`202612050005_monthly_competitive_brain_arena.sql`) is installed, apply:

`supabase/migrations/202612070003_ranked_word_masters.sql`

This creates server-generated five-word rounds. The server stores the original words, validates the submitted answers, and awards XP only once when the attempt is completed. Practice Word Masters remains separate.

## 5. Ranked Sudoku

After the monthly XP migration is installed, apply:

`supabase/migrations/202612070004_ranked_sudoku.sql`

The server generates and stores each puzzle and its solution. Competitive Sudoku awards 50 XP only after the server verifies the completed grid. Incorrect submissions do not award XP and may be corrected until the attempt expires.

## 6. Ranked Typing Rush

After the monthly XP migration is installed, apply:

`supabase/migrations/202612070005_ranked_typing_rush.sql`

The server supplies five prompts, compares the submitted text to the stored prompts, and awards monthly XP only after server verification.

## 7. Ranked Word Search

After the monthly XP migration is installed, apply:

`supabase/migrations/202612070006_ranked_word_search.sql`

Each round has a randomized grid and stored word coordinates. The client submits selected word coordinates; the server checks them against the stored placements before awarding XP.

## 8. Ranked Memory Match

After the monthly XP migration is installed, apply:

`supabase/migrations/202612070007_ranked_memory_match.sql`

The server creates the card deck and replays the submitted card-selection sequence. XP is awarded only if all eight pairs are verified.

## 9. Ranked 2048

After the monthly XP migration is installed, apply:

`supabase/migrations/202612070008_ranked_2048.sql`

The server provides the initial board and deterministic tile-spawn sequence, then replays the submitted directions to calculate the score. The client never submits its own score for XP.

## 10. Optional admin question generation

The Edge Function is:

`supabase/functions/zuniqo-generate-question-batch/index.ts`

It requires an `OPENAI_API_KEY` secret and an admin role. If you have no provider key, the rest of ZUNIQO still works; question generation remains unavailable. Generated questions are inserted as `pending` and must be reviewed before approval.

Deploy when the secret is configured:

```bash
supabase secrets set OPENAI_API_KEY=YOUR_OPENAI_API_KEY
supabase functions deploy zuniqo-generate-question-batch
```

## 11. Install, verify and run

Node.js 22.16 or newer:

```bash
npm ci
npm run verify:source
npm run lint
npm run build
npm run dev
```

## 12. Current competitive game scope

- Tic-Tac-Toe: server-validated ranked matchmaking.
- Strategy Wars: room-code multiplayer with server-validated turns and ranked XP after the new migration is applied.
- Word Masters: server-generated competitive rounds and server-verified answers after the new migration is applied.
- Sudoku: server-generated puzzle and server-verified solution after the new migration is applied.
- Typing Rush: server-generated prompts and server-verified responses after the new migration is applied.
- Word Search: randomized server-generated grids and server-verified word coordinates after the new migration is applied.
- Memory Match: server-generated deck and server-replayed card selections after the new migration is applied.
- 2048: server-owned spawn sequence and server-replayed moves after the new migration is applied.
- Squad Wars: ranked 2v2 Team Tap is implemented with server-counted taps and team XP awards. Chess and Checkers use the ranked board Edge Function and server-validated moves. Apply their migrations and test with multiple accounts before production use.

## Tap Arena online rounds

Apply `migrations/202612050003_zuniqo_tap_arena.sql` in the Supabase SQL Editor before enabling Online Tap Arena. It creates authenticated RPCs for round start/completion, per-player cooldown state, persistent total points, and a leaderboard scoped to the current three-hour cycle. No payment or cash-out functionality is included.

After applying the migration, sign in to the app and open Tap Arena → Online. Practice rounds do not affect online totals. Online results are saved once per attempt; the database enforces the three-hour cooldown and rejects duplicate or too-early submissions.


## Canonical migration order for the shared monthly ranking

For a fresh setup, apply the SQL files in this order. If a file is already installed, skip it; do not apply the old quiz timeout migration after the unified quiz XP migration.

1. `migrations/202612050001_zuniqo_strategy_rooms.sql`
2. `migrations/202612050002_zuniqo_quiz_timeout_fix.sql`
3. `migrations/202612050003_zuniqo_tap_arena.sql`
4. `migrations/202612050004_zuniqo_tap_rank_integration.sql`
5. `migrations/202612050005_monthly_competitive_brain_arena.sql`
6. `migrations/202612070001_unified_competitive_quiz_xp.sql`
7. `migrations/202612070002_ranked_strategy_rooms.sql`
8. `migrations/202612070003_ranked_word_masters.sql`
9. `migrations/202612070004_ranked_sudoku.sql`
10. `migrations/202612070005_ranked_typing_rush.sql`
11. `migrations/202612070006_ranked_word_search.sql`
12. `migrations/202612070007_ranked_memory_match.sql`
13. `migrations/202612070008_ranked_2048.sql`
14. `migrations/202612070009_harder_mixed_word_search.sql`

The monthly XP trigger mirrors new XP deltas after it is installed. It does not infer the current month's XP from older lifetime totals.

### Tic-Tac-Toe database verification

The React hub calls `zuniqo_join_competitive_queue`, `zuniqo_competitive_queue_status`, `zuniqo_play_tictactoe`, `zuniqo_abandon_competitive_match`, and `zuniqo_cancel_competitive_queue`. Their SQL definitions are not present in this source package. Confirm that the move and abandon RPCs award XP through `competitive_player_stats`; otherwise Tic-Tac-Toe results will not enter the shared monthly leaderboard.

## Ranked Chess and Checkers

Apply `migrations/202612070010_ranked_chess_checkers_backend.sql` after the monthly XP mirror migration. Then deploy `zuniqo-ranked-board`:

```bash
supabase functions deploy zuniqo-ranked-board
```

The Competitive Arena now exposes online queue and board panels for Chess and Checkers. Chess move legality is checked by the Edge Function using `chess.js`; Checkers validation includes mandatory captures, multi-jumps, kinging, and turn ownership. Terminal results are awarded once per player per match and flow through `competitive_player_stats` into the monthly XP mirror.

Before production use, test two authenticated accounts on separate browsers/devices. Confirm a win, loss, draw, resignation, queue cancellation, reconnect, simultaneous move rejection, and duplicate refresh. The Edge Function must be deployed and the migration applied before the buttons can work.


## Ranked Squad Wars 2v2

Apply `migrations/202612070011_ranked_squad_wars_2v2.sql` after `migrations/202612070010_ranked_chess_checkers_backend.sql`. No Edge Function is required for Squad Wars. The migration creates the 4-player matchmaking queue, match state, tap registration and finalization RPCs, and idempotent award ledger.

The first two queued players form Team A and the next two form Team B. All four tap concurrently during one 15-second round after a 5-second ready countdown. `zuniqo_squad_register_tap` checks match membership, server time, and a 150 ms per-player interval. `zuniqo_squad_finalize_match` calculates team totals and writes +20 XP per winner, +1 XP per loss, or +5 XP each for a draw to `competitive_player_stats`; if no player taps, the match is a no-contest with no XP. The existing monthly XP trigger mirrors the XP changes.

Test with four authenticated accounts across at least two devices: queue all four, confirm both teams are formed, tap during the round, verify late taps are rejected, confirm the server totals, refresh/reconnect, and verify each player receives exactly one award and appears in the monthly leaderboard.

## Practice friend invitations

1. Apply migration `202612070012_practice_friend_invites.sql` in the Supabase SQL Editor after `202612050001_zuniqo_strategy_rooms.sql` and `202612070010_ranked_chess_checkers_backend.sql`.
2. In Edge Functions, open `zuniqo-ranked-board`, replace `index.ts` with the current `supabase/functions/zuniqo-ranked-board/index.ts`, and deploy the updated function. This update skips ranked XP awards for matches where `match_mode = 'practice'`.
3. Apply `migrations/202612070013_practice_xp_isolation.sql`. This marks new Strategy Wars practice rooms and friend Tic-Tac-Toe rooms as `practice`, preserves existing rooms as ranked, and prevents practice results from awarding Competitive XP.
4. Deploy the updated `src/` frontend. Signed-in players will see the bell in the top bar. Invitations are sent by ZUNIQO username.
5. Test with two separate accounts: send invite, accept it, then play. Check that friend practice does not change `competitive_player_stats` or the monthly leaderboard.


## Competitive Quiz reservation performance fix

Apply `migrations/202612070014_competitive_quiz_reservation_performance.sql` after the existing quiz tables, indexes, and `zuniqo_submit_quiz_answer` function are present. It replaces `zuniqo_start_quiz_competition` with an indexed `random_key` pivot scan, excludes the player's `zuniqo_question_history`, and serializes simultaneous reservations per user. It does not delete or reset questions or history.

The frontend and this migration expect the existing tables `zuniqo_quiz_attempts`, `zuniqo_quiz_attempt_questions`, `zuniqo_question_history`, and `zuniqo_questions`, including the indexes already confirmed in the project database. After applying it, start a competitive quiz with an authenticated account and verify that ten questions load and ten history rows are added.

## Final review notes

- `src/main.jsx` is included in this project package and is the entry point referenced by `index.html`.
- `.env.example` documents the two required frontend Supabase variables. Copy it to `.env` and fill in your own project URL and publishable/anon key.
- The obsolete Firebase `functions/` directory has been removed from this package.
- The Squad Wars migration declares its match-end timestamp variable before using it.
- FriendHub now honors the `startOpen` prop used by the Practice game modal, so the invite panel opens in that context.
- Competitive Tic-Tac-Toe RPC definitions are not included in this package. The existing live Supabase functions must be inspected to verify ranked XP and leaderboard integration.
