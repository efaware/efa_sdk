-- converge-app-template schema – SQLite-Dialekt (Single-Container-Stack).
-- Spiegelt schema.sql; aktiv wenn DB_DRIVER=sqlite. app_users und view_preferences nicht entfernen.
-- TEXT-IDs mit UUIDv4-Default (SQLite-DEFAULT erlaubt keine User-Funktionen,
-- daher der randomblob()-Ausdruck statt gen_random_uuid()).
-- Add app-specific tables below the divider.

-- ─── Template tables (do not modify, except example_items) ───────────────────

CREATE TABLE IF NOT EXISTS app_users (
  id            TEXT PRIMARY KEY DEFAULT (
                  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
                  substr(lower(hex(randomblob(2))), 2) || '-' ||
                  substr('89ab', abs(random()) % 4 + 1, 1) ||
                  substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))
                ),
  converge_id   TEXT UNIQUE NOT NULL,   -- sub from Converge JWT
  email         TEXT,
  name          TEXT,
  created_at    TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), -- ISO mit Z, nie CURRENT_TIMESTAMP
  last_seen_at  TEXT
);

-- Gespeicherte Ansicht je Benutzer und Liste (routes/viewPreferences.ts). `prefs` ist JSON als Text.
CREATE TABLE IF NOT EXISTS view_preferences (
  user_id     TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  list_id     TEXT NOT NULL,
  prefs       TEXT NOT NULL,
  tenant      TEXT NOT NULL DEFAULT 'default',
  updated_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, list_id)
);

-- Example table showing the owner_id pattern.
-- Replace or extend with your app's actual data model.
CREATE TABLE IF NOT EXISTS example_items (
  id          TEXT PRIMARY KEY DEFAULT (
                lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
                substr(lower(hex(randomblob(2))), 2) || '-' ||
                substr('89ab', abs(random()) % 4 + 1, 1) ||
                substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))
              ),
  owner_id    TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  title       TEXT NOT NULL,
  created_at  TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ─── App-specific tables (add below) ─────────────────────────────────────────
