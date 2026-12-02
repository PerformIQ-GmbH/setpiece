-- Additive. Roll back by disabling SETPIECE_AI_DRAFTS_ENABLED and redeploying the previous app.
CREATE TABLE IF NOT EXISTS ai_draft_requests (
  team_id varchar NOT NULL REFERENCES teams (id) ON DELETE CASCADE,
  user_id varchar NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  action varchar(10) NOT NULL,
  fingerprint varchar(64) NOT NULL,
  status varchar(10) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  set_piece_id varchar REFERENCES set_pieces (id) ON DELETE SET NULL,
  result jsonb,
  PRIMARY KEY (team_id, user_id, request_id, action)
);

CREATE INDEX IF NOT EXISTS ai_draft_requests_team_quota_idx
  ON ai_draft_requests (team_id, action, created_at);
