-- Peaks Exterior Solutions — Cloudflare D1 Schema (`peaks-leads`)
-- Idempotent schema for bookings, crew hiring applications, and AI chatbot leads.

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  neighborhood TEXT,
  in_target_territory INTEGER NOT NULL DEFAULT 0,
  email TEXT,
  phone TEXT,
  service TEXT NOT NULL,
  quote_estimate TEXT,
  preferred_date TEXT,
  preferred_window TEXT,
  payment_method TEXT,
  referral_code TEXT,
  notes TEXT,
  photos_json TEXT,
  session_id TEXT,
  source TEXT NOT NULL DEFAULT 'booking_form',
  status TEXT NOT NULL DEFAULT 'new'
);

CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON bookings (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings (status);

CREATE TABLE IF NOT EXISTS hiring_applications (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  neighborhood TEXT,
  availability TEXT NOT NULL,
  age_group TEXT,
  parent_approved INTEGER NOT NULL DEFAULT 0,
  transportation TEXT,
  experience TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'new'
);

CREATE INDEX IF NOT EXISTS idx_hiring_created_at ON hiring_applications (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_hiring_status ON hiring_applications (status);

CREATE TABLE IF NOT EXISTS chat_leads (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  lead_name TEXT,
  address TEXT,
  neighborhood TEXT,
  in_service_area INTEGER,
  service TEXT,
  stage TEXT NOT NULL DEFAULT 'greeting',
  quote_label TEXT,
  starting_at REAL,
  details_json TEXT,
  map_context_json TEXT,
  last_message TEXT,
  mode TEXT
);

CREATE INDEX IF NOT EXISTS idx_chat_leads_updated_at ON chat_leads (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_leads_stage ON chat_leads (stage);
