# ZUNIQO — Supabase build

React + Vite frontend backed by Supabase Auth, Postgres RPCs and Realtime.

## Setup

1. Install Node.js 22.16 or newer.
2. Copy `.env.example` to `.env`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env`.
4. Apply the Supabase migrations in the order listed in `ZUNIQO-UPDATE-INSTRUCTIONS.md`. Do not apply the old quiz timeout migration after the unified quiz XP migration.
5. Run:

```bash
npm ci
npm run verify:source
npm run lint
npm run build
npm run dev
```

Use only the Supabase publishable/anon key in the frontend. Never put a service-role key in a `VITE_` variable. Root `.env` and `.env.*` files are ignored by Git; `.env.example` is safe to share.

## Competitive scope in this package

The shared monthly XP integration is present in the supplied source and migrations for Tap Arena, Brain Arena, Quiz Clash, Strategy Wars, Word Masters, Word Search, Sudoku, Memory Match, Typing Rush and 2048.

Tic-Tac-Toe has frontend matchmaking and move calls, but its SQL RPC definitions are not included in this ZIP. Confirm those functions in the live Supabase project before relying on its XP integration.

Squad Wars includes ranked 2v2 Team Tap matchmaking with server-counted taps and team XP awards. Chess Battle and Checkers Arena include ranked multiplayer panels backed by server-side move validation. Apply the included Supabase migrations and deploy `zuniqo-ranked-board` before testing. Four-account gameplay and live deployment are not verified from this source package.

See `ZUNIQO-COMPETITIVE-AUDIT.md` for the source review and `supabase/DEPLOYMENT.md` for backend details.

## Practice friend invitations (Dec 7 update)

Apply `supabase/migrations/202612070012_practice_friend_invites.sql`, then `202612070013_practice_xp_isolation.sql`, after the Strategy Wars room migration (`202612050001`) and the ranked Chess/Checkers migration (`202612070010`). Deploy the current `zuniqo-ranked-board` Edge Function from `supabase/functions/zuniqo-ranked-board/index.ts`. The top-bar bell supports username invitations and accept/decline notifications for Chess, Checkers, and Tic-Tac-Toe. Friendly matches use live Supabase rooms and do not award Competitive XP. Local and online Chess display captured pieces for both sides.
