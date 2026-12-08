# ZUNIQO Competitive Update — 7 December 2026

## What this source package contains

The competitive hub connects these verified solo or room-based game flows to the shared monthly XP ranking:

- Tap Arena (online solo rounds; 15-second round and three-hour player cooldown)
- Brain Arena
- Quiz Clash (7 seconds per question)
- Strategy Wars (room-code multiplayer)
- Word Masters (20 seconds per word)
- Tic-Tac-Toe Arena (matchmaking UI is present; its database RPC definitions are not included in this ZIP and must be checked separately)
- Word Search (ranked 10×10 grid with eight mixed-direction words)
- Sudoku Arena
- Memory Match
- Typing Rush
- 2048 Challenge

Squad Wars now has a 2v2 online Team Tap mode: four players are matched into two teams, all players tap during one shared 15-second server-timed round, and each accepted tap is counted by a Supabase RPC with a 150 ms per-player rate limit. The team totals are compared on the server and XP is awarded to all four players through `competitive_player_stats`.

Chess Battle and Checkers Arena have online ranked board panels backed by the `zuniqo-ranked-board` Edge Function. Their moves are validated server-side.

## Important Strategy Wars correction

The base and ranked Strategy Wars SQL files now declare the loop variable used when checking whether the board is full. Without that declaration, the move RPC can fail when a player makes a move. Apply the corrected files below if Strategy Wars is enabled.

## Supabase migration order

These migrations have dependencies. Apply missing migrations in this exact order. Do not apply `202612050002_zuniqo_quiz_timeout_fix.sql` after `202612070001_unified_competitive_quiz_xp.sql`, because the latter is the final shared-ranking version of the quiz answer function.

1. `supabase/migrations/202612050001_zuniqo_strategy_rooms.sql`
2. `supabase/migrations/202612050002_zuniqo_quiz_timeout_fix.sql`
3. `supabase/migrations/202612050003_zuniqo_tap_arena.sql`
4. `supabase/migrations/202612050004_zuniqo_tap_rank_integration.sql`
5. `supabase/migrations/202612050005_monthly_competitive_brain_arena.sql`
6. `supabase/migrations/202612070001_unified_competitive_quiz_xp.sql`
7. `supabase/migrations/202612070002_ranked_strategy_rooms.sql`
8. `supabase/migrations/202612070003_ranked_word_masters.sql`
9. `supabase/migrations/202612070004_ranked_sudoku.sql`
10. `supabase/migrations/202612070005_ranked_typing_rush.sql`
11. `supabase/migrations/202612070006_ranked_word_search.sql`
12. `supabase/migrations/202612070007_ranked_memory_match.sql`
13. `supabase/migrations/202612070008_ranked_2048.sql`
14. `supabase/migrations/202612070009_harder_mixed_word_search.sql`
15. `supabase/migrations/202612070010_ranked_chess_checkers_backend.sql`
16. `supabase/migrations/202612070011_ranked_squad_wars_2v2.sql`
17. `supabase/migrations/202612070012_practice_friend_invites.sql`
18. `supabase/migrations/202612070013_practice_xp_isolation.sql`

Some base tables and RPCs are from your earlier Supabase setup and are not recreated by this ZIP. In particular, the existing `competitive_player_stats` table and Quiz Clash attempt/question tables must already exist. The Tic-Tac-Toe matchmaking and result RPCs also need to exist in Supabase; their definitions are not included in this source package.

If you have already applied some migrations, do not blindly rerun the older quiz timeout migration after the unified quiz XP migration. Check your SQL Editor history and apply only the missing steps in dependency order.

## How shared monthly XP works

The server-side game functions award verified XP into `public.competitive_player_stats`. The trigger created by migration `202612050005_monthly_competitive_brain_arena.sql` mirrors subsequent XP deltas into `public.competitive_monthly_scores` for the active Lagos calendar month. Practice results do not call these ranked award functions.

The monthly trigger does not reconstruct historical monthly scores from lifetime XP that existed before the trigger was installed. It records XP changes that happen after installation. Do not copy lifetime XP into the current monthly season without deciding how historical scores should be handled.

## Ranked Squad Wars 2v2

Apply `supabase/migrations/202612070011_ranked_squad_wars_2v2.sql` after the Chess/Checkers migration. No Edge Function is required for Squad Wars; its security-definer RPCs perform matchmaking, server-timed tap acceptance, final score calculation, idempotent XP awards, and shared monthly-stat updates. The first two queued players form Team A and the next two form Team B. Each player taps concurrently for 15 seconds after a 5-second ready countdown. The server accepts no more than one tap per player every 150 ms. Each winning teammate receives +20 XP, each losing teammate +1 XP, and a draw gives each player +5 XP. If no taps are recorded by any player, the match is marked no-contest and no XP is awarded.

The client polls the match row and asks the server to finalize after the timer expires. The award table primary key (`match_id`, `user_id`) prevents duplicate XP for a player in the same match. The existing monthly XP mirror trigger records the resulting `competitive_player_stats` XP changes.

## Verification performed on this ZIP

- `npm run verify:source`: passed after the source updates in this package.
- TypeScript parser: all 18 JavaScript/JSX/TypeScript source files parsed with zero syntax errors.
- Checkers logic smoke test: Red has seven opening moves and the computer returns a legal Black reply after a Red move.
- Question bank: 20,000 practice and 21,393 competitive questions; no invalid or duplicate entries in the supplied JSON bank.
- Quiz Clash timer constant: 7 seconds.
- Word Masters timer constant: 20 seconds.
- The source ZIP excludes `.env`, `node_modules`, `.git`, and `dist`.

Not verified from this workspace:
- Live Supabase migration execution or table/function state.
- Tic-Tac-Toe XP integration, because its database function definitions are not included here.
- Live two-device/four-account gameplay and production deployment for Squad Wars, Chess and Checkers.
- Full production build or oxlint. Dependency installation timed out in this review workspace, so `vite` and `oxlint` were not available. Install dependencies and run the commands below on your Mac to verify those.

## Local verification

```bash
npm ci
npm run verify:source
npm run lint
npm run build
```

## Ranked Chess + Checkers backend foundation (Dec 8)

New migration: `supabase/migrations/202612070010_ranked_chess_checkers_backend.sql`

This adds authenticated matchmaking queues and match storage for Chess and Checkers. It keeps these games separate from the existing Tic-Tac-Toe and Strategy Wars systems. A server-only XP award function records +20 XP for a win, +1 XP for a loss, and +5 XP each for a draw. The unique match/player award key prevents duplicate scoring. The existing monthly XP trigger mirrors these competitive XP changes into the monthly leaderboard.

Apply the SQL migration in Supabase SQL Editor, then deploy the Edge Function:

```bash
supabase functions deploy zuniqo-ranked-board
```

The Edge Function validates Chess moves with `chess.js` and validates Checkers moves server-side, including mandatory captures, multi-jumps, kinging, turn ownership and end conditions. It also supports queue join/status/cancel, match retrieval, and resignation.

**Status:** the React Competitive Arena includes Chess and Checkers ranked board panels, and Squad Wars includes its 2v2 Team Tap panel. These features still require the SQL migrations and Edge Function to be deployed, followed by four-account/two-device gameplay tests. Do not claim live deployment or production verification until those steps pass.
