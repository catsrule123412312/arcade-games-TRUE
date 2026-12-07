# Leaderboard score security

Scores produced in a browser are user-controlled. A player can edit game state,
call `postMessage` themselves, or send a REST request without using the page.
Client-side checks and a public Supabase anon key cannot prove that a score was
earned honestly.

Leaderboard writes go through server-side Edge Functions; the browser never
receives the Supabase service-role key.

- Public visitors can read only rows marked `verified`, including TUFFBORN rows.
- `anon` and `authenticated` cannot insert, update, or delete leaderboard rows.
- Existing rows are kept but marked unverified, so they no longer appear in
  ranked results until checked.
- Flipline endless mode sends its deterministic replay to the
  `verify-flipline-score` Edge Function. The function reruns the simulation and
  inserts the server-calculated result only when it matches.
- Other games use `verify-arcade-score`, which checks the game, track, mode,
  numeric type, and per-game score bounds before a service-role insert. These
  checks validate the score record but do not replay game physics.
- Ricochet submits a completion score based on its earned stars and completion
  time.
- The SQL migration restores old entries after checking their stored game,
  track, mode, and score range; the board marks them `legacy checked`.

Flipline is currently the only game with a compact server-replayable proof. Its
verifier checks the seed, difficulty, action ordering,
game-over state, and replayed banked score. Editing the displayed score will
not raise the score accepted by the server. A valid high-scoring input replay
can be submitted only once; the database stores a unique hash of each replay.
This does not stop bots from playing the game, and the verifier does not yet
support daily mode. The other entries receive server-side schema and range
validation, but the server does not independently derive those scores by
replaying a run.

Run the updated `supabase-leaderboard.sql` in the Supabase SQL Editor. With the
Supabase CLI installed, run `supabase start`, then
Deploy the functions with `supabase functions deploy verify-flipline-score`
and `supabase functions deploy verify-arcade-score`.
Supabase injects the project URL and secret API key into the function runtime;
the function never sends that secret to the browser. The browser uses the
existing public key to call the function. Local game saves continue working if
the function is not deployed.

The browser game and Edge Function now use the same simulation module at
`supabase/functions/_shared/flipline-sim.js`, so their scoring rules cannot
drift independently.
