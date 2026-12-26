/** Append only: never edit a migration that has shipped. Version 1 matches databases created before migrations existed. */
export const MIGRATIONS: { version: number; statements: string[] }[] = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS usage (
        key TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (key, day)
      )`,
      `CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT,
        persona TEXT NOT NULL, turns TEXT NOT NULL, summary TEXT,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      )`,
      "CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id, updated_at DESC)",
      "CREATE INDEX IF NOT EXISTS sessions_updated ON sessions (updated_at)",
    ],
  },
  {
    version: 2,
    statements: [
      // `data` is the whole Concept as JSON. A deleted concept keeps its row (data NULL) as a tombstone.
      `CREATE TABLE notebook (
        user_id TEXT NOT NULL, id TEXT NOT NULL, due_at INTEGER, updated_at INTEGER NOT NULL,
        deleted_at INTEGER, data TEXT, bytes INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, id)
      )`,
      "CREATE INDEX notebook_due ON notebook (user_id, due_at)",
      "CREATE INDEX notebook_deleted ON notebook (deleted_at) WHERE deleted_at IS NOT NULL",
      // After "delete all my data": copies older than this on other devices must not come back. Keyed by a hash of the account id.
      "CREATE TABLE notebook_wipes (user_hash TEXT PRIMARY KEY, wiped_at INTEGER NOT NULL)",
    ],
  },
  {
    version: 3,
    statements: [
      `CREATE TABLE oauth_clients (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, redirect_uris TEXT NOT NULL,
        created_at INTEGER NOT NULL, last_used_at INTEGER
      )`,
      // One row per connected app (kind 'oauth') or personal access token (kind 'pat'). Tokens only count while their grant exists, so deleting it revokes them all.
      `CREATE TABLE oauth_grants (
        id TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id TEXT NOT NULL, client_id TEXT, label TEXT NOT NULL,
        scope TEXT NOT NULL, resource TEXT NOT NULL, hint TEXT, expires_at INTEGER,
        created_at INTEGER NOT NULL, last_used_at INTEGER
      )`,
      "CREATE INDEX oauth_grants_user ON oauth_grants (user_id, created_at DESC)",
      "CREATE INDEX oauth_grants_client ON oauth_grants (client_id)",
      `CREATE TABLE oauth_codes (
        hash TEXT PRIMARY KEY, grant_id TEXT NOT NULL, client_id TEXT NOT NULL,
        user_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, challenge TEXT NOT NULL, scope TEXT NOT NULL,
        resource TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER
      )`,
      "CREATE INDEX oauth_codes_expires ON oauth_codes (expires_at)",
      `CREATE TABLE oauth_tokens (
        hash TEXT PRIMARY KEY, grant_id TEXT NOT NULL, kind TEXT NOT NULL,
        created_at INTEGER NOT NULL, expires_at INTEGER, used_at INTEGER
      )`,
      "CREATE INDEX oauth_tokens_grant ON oauth_tokens (grant_id)",
      "CREATE INDEX oauth_tokens_expires ON oauth_tokens (expires_at)",
    ],
  },
  {
    version: 4,
    statements: [
      // `data` is encrypted with a key only the person's browser holds; `id` is a hash of that key.
      "CREATE TABLE ai_links (id TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, used_at INTEGER NOT NULL)",
      "CREATE INDEX ai_links_used ON ai_links (used_at)",
    ],
  },
];
