# ZUNIQO ranked board Edge Function

Deploy with:

```bash
supabase functions deploy zuniqo-ranked-board
```

Actions accepted in JSON body:

- `{ "action": "join", "game_id": "chess" | "checkers" }`
- `{ "action": "queue_status", "game_id": "chess" | "checkers" }`
- `{ "action": "cancel_queue" }`
- `{ "action": "get_match", "match_id": "..." }`
- `{ "action": "move", "match_id": "...", "from": "e2", "to": "e4", "promotion": "q" }` for Chess
- `{ "action": "move", "match_id": "...", "from": [5,0], "to": [4,1] }` for Checkers
- `{ "action": "resign", "match_id": "..." }`

The function authenticates the caller, verifies match membership and turn ownership, validates moves server-side, uses optimistic version checks to reject stale simultaneous moves, and invokes the idempotent XP award RPC when a match ends.
