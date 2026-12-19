import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { ROOT_DIR } from './html.js';

// Where the database lives. On Railway, attach a volume and it's used automatically,
// so accounts and progress survive redeploys. DB_FILE overrides everything.
const file = process.env.DB_FILE
  || (process.env.RAILWAY_VOLUME_MOUNT_PATH && path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH, 'levelup.db'))
  || path.join(ROOT_DIR, 'data', 'levelup.db');
mkdirSync(path.dirname(file), { recursive: true });
// Students' uploaded work lives next to the database (so on Railway it's on the volume too).
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(path.dirname(file), 'uploads');
mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(file);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- Work students upload for a skill: photos, PDFs, Word files, or a link (e.g. a video on OneDrive).
CREATE TABLE IF NOT EXISTS uploads (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('image','pdf','doc','link')),
  mime TEXT,
  name TEXT,
  size INTEGER,
  url TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS uploads_by_skill ON uploads (user_id, skill_id);

-- Community projects (content/projects.json). A teacher offers a project to a class, on one
-- curriculum track; students join it and work through its stages, which the teacher signs off.
CREATE TABLE IF NOT EXISTS project_offers (
  id INTEGER PRIMARY KEY,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  track TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE (class_id, project_id)
);
CREATE TABLE IF NOT EXISTS project_members (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  offer_id INTEGER NOT NULL REFERENCES project_offers(id) ON DELETE CASCADE,
  team TEXT,
  joined_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, offer_id)
);
CREATE TABLE IF NOT EXISTS project_work (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  offer_id INTEGER NOT NULL REFERENCES project_offers(id) ON DELETE CASCADE,
  stage TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'started' CHECK (status IN ('started','submitted','approved')),
  answers TEXT NOT NULL DEFAULT '{}',
  teacher_comment TEXT,
  submitted_at TEXT,
  approved_at TEXT,
  approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, offer_id, stage)
);
CREATE TABLE IF NOT EXISTS project_logs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  offer_id INTEGER NOT NULL REFERENCES project_offers(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  minutes INTEGER NOT NULL DEFAULT 0,
  text TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS classes (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student','teacher','admin')),
  password_hash TEXT NOT NULL,
  class_id INTEGER REFERENCES classes(id) ON DELETE SET NULL,
  must_change_pw INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  last_login TEXT
);

-- Teachers can look after several classes.
CREATE TABLE IF NOT EXISTS class_teachers (
  class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (class_id, user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

-- status: started -> submitted -> complete (or back to started if sent back)
CREATE TABLE IF NOT EXISTS progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  skill_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'started',
  steps TEXT NOT NULL DEFAULT '[]',
  quiz_best INTEGER,
  quiz_total INTEGER,
  reflection TEXT,
  level_up INTEGER DEFAULT 0,
  teacher_comment TEXT,
  signed_off_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  started_at TEXT DEFAULT (datetime('now')),
  submitted_at TEXT,
  completed_at TEXT,
  PRIMARY KEY (user_id, skill_id)
);

CREATE TABLE IF NOT EXISTS badges (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id TEXT NOT NULL,
  awarded_at TEXT DEFAULT (datetime('now')),
  seen INTEGER DEFAULT 0,
  PRIMARY KEY (user_id, badge_id)
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
INSERT OR IGNORE INTO settings (key, value) VALUES ('require_signoff', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('quiz_pass_percent', '60');
INSERT OR IGNORE INTO settings (key, value) VALUES ('skip_unwritten', '0');
INSERT OR IGNORE INTO settings (key, value) VALUES ('voice_gender', 'any');
INSERT OR IGNORE INTO settings (key, value) VALUES ('warmup_on_login', '1');

-- Spaced review ("warm-ups"): one row per student per quiz question or key word they have met.
-- box = how well it's known (0 = just missed); due = the day it should be asked again.
CREATE TABLE IF NOT EXISTS review_items (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item TEXT NOT NULL,
  skill_id TEXT NOT NULL,
  box INTEGER NOT NULL DEFAULT 0,
  due TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  last_seen TEXT,
  PRIMARY KEY (user_id, item)
);
CREATE TABLE IF NOT EXISTS review_sessions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  asked INTEGER NOT NULL,
  correct INTEGER NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Reading Room: stories read in the app (ref = "skillId:caseIndex") and anything else a student logs.
CREATE TABLE IF NOT EXISTS reading_log (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'story',
  ref TEXT,
  title TEXT NOT NULL,
  minutes INTEGER NOT NULL DEFAULT 0,
  rating INTEGER,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
`);

// Migrations for databases created by earlier versions.
const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
if (!cols('users').includes('reading_level')) db.exec("ALTER TABLE users ADD COLUMN reading_level TEXT NOT NULL DEFAULT 'core'");
// Trial accounts: every skill is unlocked (set per student on the Students page).
if (!cols('users').includes('all_open')) db.exec('ALTER TABLE users ADD COLUMN all_open INTEGER NOT NULL DEFAULT 0');
// Each class can be linked to a school site (Seymour, Wodonga, Shepparton, Benalla) for community projects.
if (!cols('classes').includes('site')) db.exec('ALTER TABLE classes ADD COLUMN site TEXT');
if (!cols('users').includes('program')) db.exec("ALTER TABLE users ADD COLUMN program TEXT NOT NULL DEFAULT 'f10'");
// VM Literacy was split into Units 1 & 2 and Units 3 & 4: existing VM students start in Units 1 & 2.
db.exec("UPDATE users SET program = 'vm12' WHERE program = 'vm'");
// Student's pick for the final task (their own topic or text), and the teacher's rubric marks.
// When the student last did something in a skill (shown on the map as "pick up where you left off").
if (!cols('progress').includes('updated_at')) db.exec('ALTER TABLE progress ADD COLUMN updated_at TEXT');
if (!cols('progress').includes('choice')) db.exec('ALTER TABLE progress ADD COLUMN choice TEXT');
if (!cols('progress').includes('rubric')) db.exec('ALTER TABLE progress ADD COLUMN rubric TEXT');

export const getSetting = (k) => db.prepare('SELECT value FROM settings WHERE key = ?').get(k)?.value;
export const setSetting = (k, v) =>
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v));
