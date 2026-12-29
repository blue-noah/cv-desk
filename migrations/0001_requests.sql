-- CV requests and their history (docs/spec/step-1-cv-requests.md, section 5).
-- Dates are ISO 8601 strings in UTC.

CREATE TABLE requests (
  id               TEXT PRIMARY KEY,
  created_at       TEXT NOT NULL,
  last_activity_at TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'new'
                   CHECK (status IN ('new', 'cv-sent', 'declined', 'closed')),
  name             TEXT NOT NULL,
  email            TEXT NOT NULL,
  reason           TEXT NOT NULL
                   CHECK (reason IN ('open-position', 'consulting', 'talent-search', 'other')),
  message          TEXT NOT NULL,
  company          TEXT,
  role             TEXT,
  link             TEXT,
  site             TEXT NOT NULL,
  lang             TEXT NOT NULL CHECK (lang IN ('it', 'en')),
  consent_at       TEXT NOT NULL,
  privacy_version  TEXT NOT NULL
);

-- The nightly purge looks requests up by their last activity.
CREATE INDEX requests_last_activity ON requests (last_activity_at);

CREATE TABLE request_events (
  id         INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests (id) ON DELETE CASCADE,
  at         TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('created', 'status', 'note')),
  detail     TEXT
);

CREATE INDEX request_events_request ON request_events (request_id);
