-- Additive only; preserve family users, sessions, progress, invites, pepper and Access.
CREATE TABLE IF NOT EXISTS corvus_identity_map (corvus_user_id TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id),linked_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS corvus_link_flows(state_hash TEXT PRIMARY KEY,verifier TEXT NOT NULL,legacy_user_id TEXT REFERENCES users(id),legacy_token_hash TEXT,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS corvus_link_flows_exp ON corvus_link_flows(expires);
CREATE TABLE IF NOT EXISTS corvus_link_pending(ticket_hash TEXT PRIMARY KEY,legacy_user_id TEXT NOT NULL REFERENCES users(id),legacy_token_hash TEXT NOT NULL,corvus_user_id TEXT NOT NULL,broker_session TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS corvus_link_pending_exp ON corvus_link_pending(expires);
CREATE TABLE IF NOT EXISTS corvus_sso_sessions(token_hash TEXT PRIMARY KEY,corvus_user_id TEXT NOT NULL REFERENCES corvus_identity_map(corvus_user_id),broker_session TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS corvus_sso_sessions_exp ON corvus_sso_sessions(expires);
