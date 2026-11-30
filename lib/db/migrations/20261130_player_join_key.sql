-- Rollback: redeploy the previous app before dropping player_join_keys.
-- This would forget known browsers, while retaining all players.
CREATE TABLE IF NOT EXISTS player_join_keys (
  player_id varchar PRIMARY KEY REFERENCES players (id) ON DELETE CASCADE,
  key_hash varchar(64) NOT NULL UNIQUE
);
