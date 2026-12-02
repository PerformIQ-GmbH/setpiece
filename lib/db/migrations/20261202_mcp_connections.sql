-- Rollback: disable MCP and redeploy the previous app before dropping these tables.
-- Dropping the tables removes only connector permissions and tokens.
CREATE TABLE IF NOT EXISTS team_mcp_connections (
  id varchar PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id varchar NOT NULL UNIQUE REFERENCES teams (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS mcp_authorization_codes (
  hash varchar(64) PRIMARY KEY,
  connection_id varchar NOT NULL REFERENCES team_mcp_connections (id) ON DELETE CASCADE,
  user_id varchar NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_id text NOT NULL,
  resource text NOT NULL,
  scopes text[] NOT NULL,
  redirect_uri text NOT NULL,
  challenge varchar(43) NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS mcp_authorization_codes_connection_idx ON mcp_authorization_codes (connection_id);

CREATE TABLE IF NOT EXISTS mcp_grants (
  access_hash varchar(64) PRIMARY KEY,
  refresh_hash varchar(64) NOT NULL UNIQUE,
  connection_id varchar NOT NULL REFERENCES team_mcp_connections (id) ON DELETE CASCADE,
  user_id varchar NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_id text NOT NULL,
  resource text NOT NULL,
  scopes text[] NOT NULL,
  access_expires_at timestamptz NOT NULL,
  refresh_expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS mcp_grants_connection_idx ON mcp_grants (connection_id);
