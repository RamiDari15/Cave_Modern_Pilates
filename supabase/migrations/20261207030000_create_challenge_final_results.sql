-- Locked final standings for a class challenge. The server saves the first
-- final snapshot after the challenge ends and serves only that from then on,
-- so later Mindbody edits or memberships ending cannot change the winners.
-- Written and read only by the server with the service role key; RLS blocks anon access.
CREATE TABLE IF NOT EXISTS challenge_final_results (
  challenge_id text PRIMARY KEY,
  snapshot jsonb NOT NULL,
  locked_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE challenge_final_results ENABLE ROW LEVEL SECURITY;
