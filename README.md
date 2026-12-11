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


## Secure admin dashboard (Dec 10 update)

Apply `supabase/migrations/202612100001_secure_admin_dashboard.sql` in the Supabase SQL Editor. Then, using your own account UUID from Authentication > Users, run the one-time `insert` statement shown at the bottom of that migration to grant your account the `super_admin` role. The migration creates a server-checked admin role table and protected RPCs for the dashboard overview and recent player list. The browser does not grant admin access based on editable profile columns.

After the migration and role grant, sign out and back in. The Admin item appears in the navigation for authorized accounts. The dashboard currently provides platform counts and recent player identities, plus a shortcut to the existing Question Bank page. It is an initial read-only control room; account suspension, editing scores, payouts, and destructive actions are intentionally not included.


## Admin dashboard refresh

The admin workspace now has Overview, Players, Games, Rankings, Question Bank, Payments and Reports sections. Overview metrics and the recent player directory use the protected `zuniqo_admin_overview` and `zuniqo_admin_recent_players` RPCs. The Players section searches the latest 25 returned records. The game catalogue and ranking summary are read-only.

Payments and detailed reports are visibly marked as not connected; no payment or reporting data is fabricated. The Question Bank shortcut opens the existing question-bank area. The paid AI question-generation action was removed from the admin UI; new-question sourcing/import/review is intentionally deferred until the core website is stable.

The secure admin migration remains required. Apply `supabase/migrations/202612100001_secure_admin_dashboard.sql`, then grant your own Auth user the `super_admin` role using the bootstrap SQL at the bottom of that file. The admin UI is not enabled by a frontend-only flag.

## Admin dashboard interaction update (10 Dec 2026)

The admin workspace now includes working section navigation, live refresh, player directory search and pagination, clickable player detail panels, game information panels, competitive ranking and match tables, question-bank status summaries, and CSV exports. The dashboard uses protected Supabase RPCs for all administrative data reads. It does not expose service-role credentials.

### Required Supabase migration

Before deploying this update, open **Supabase Dashboard → SQL Editor** and run:

`supabase/migrations/202612100002_admin_dashboard_data.sql`

This migration adds admin-only read endpoints for player search, competitive rankings, recent matches, and question-bank status totals. It depends on the secure admin foundation in `202612100001_secure_admin_dashboard.sql` and the initial `zuniqo_admin_roles` setup described in that migration.

### Controls and limitations

- Players: search, page through records, open profile details, and export the currently loaded page to CSV.
- Games: open each game card to view its details. Enable/disable publishing is intentionally not offered because there is no server-side game catalogue setting in this project.
- Rankings and Matches: inspect returned records and export CSV.
- Question Bank: view counts grouped by bank and status. The existing bank is not regenerated or rotated.
- Reports: export the overview snapshot and open the corresponding data sections for CSV exports.
- Payments: remains unavailable until the payment integration and transaction tables are implemented.

This package's source verification passed. A production Vite build was not completed because `npm ci` timed out in the build environment; run `npm install` and `npm run build` locally before deployment.
