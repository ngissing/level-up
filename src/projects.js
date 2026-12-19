// Community projects: the catalogue (content/projects.json) and each student's work.
// A teacher offers a project to a class on one curriculum track (e.g. PDS Unit 4), students
// join it and work through four stages (plan, do, show, reflect), each signed off by the teacher.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './html.js';
import { db } from './db.js';

const FILE = path.join(ROOT_DIR, 'content', 'projects.json');
let cache = null;
export function catalogue() {
  const t = statSync(FILE).mtimeMs;
  if (cache?.t !== t) {
    const data = JSON.parse(readFileSync(FILE, 'utf8'));
    cache = { t, ...data, byId: Object.fromEntries(data.projects.map((p) => [p.id, p])), siteById: Object.fromEntries(data.sites.map((s) => [s.id, s])) };
  }
  return cache;
}

export const getProject = (id) => catalogue().byId[id];
export const stageIds = () => catalogue().stages.map((s) => s.id);
export const getStage = (id) => catalogue().stages.find((s) => s.id === id);
// The tracks a project can be assessed on, for a program (VCE VM Units 1 & 2 or 3 & 4).
export const tracksFor = (project, program) => (project.tracks || []).map((t) => ({ id: t, ...catalogue().tracks[t] })).filter((t) => t.program === program);
export const track = (id) => (catalogue().tracks[id] ? { id, ...catalogue().tracks[id] } : null);
// Projects for a site: that site's own, plus the ones that work anywhere.
export const projectsForSite = (site) => catalogue().projects.filter((p) => p.site === 'any' || !site || p.site === site);

export const UPLOAD_KEY = (offerId, stage) => `proj-${offerId}-${stage}`;
export const parseUploadKey = (key) => { const m = /^proj-(\d+)-(\w+)$/.exec(key || ''); return m ? { offerId: Number(m[1]), stage: m[2] } : null; };

// ---------- Offers (a project offered to a class) ----------
export const offer = (id) => db.prepare('SELECT * FROM project_offers WHERE id = ?').get(Number(id));
export const offersForClass = (classId) => db.prepare('SELECT * FROM project_offers WHERE class_id = ? ORDER BY created_at').all(Number(classId));
export function addOffer(classId, projectId, trackId, userId) {
  db.prepare('INSERT INTO project_offers (class_id, project_id, track, created_by) VALUES (?, ?, ?, ?) ON CONFLICT(class_id, project_id) DO UPDATE SET track = excluded.track')
    .run(Number(classId), projectId, trackId || null, userId);
}
// Anything a student has done on an offer: answers, log entries or files. Offers with work can't be removed.
export const workCount = (offerId) => db.prepare(`SELECT
  (SELECT COUNT(*) FROM project_work WHERE offer_id = ?) + (SELECT COUNT(*) FROM project_logs WHERE offer_id = ?)
  + (SELECT COUNT(*) FROM uploads WHERE skill_id LIKE ?) AS n`).get(Number(offerId), Number(offerId), `proj-${Number(offerId)}-%`).n;
export const removeOffer = (id) => db.prepare('DELETE FROM project_offers WHERE id = ?').run(Number(id));
// Offer ids can be reused once an offer is removed, so files left under a removed offer's id must go,
// or they would turn up in a different project. Returns the orphaned uploads (the caller deletes files).
export const orphanUploads = () => db.prepare(`SELECT * FROM uploads WHERE skill_id LIKE 'proj-%'
  AND CAST(substr(skill_id, 6, instr(substr(skill_id, 6), '-') - 1) AS INTEGER) NOT IN (SELECT id FROM project_offers)`).all();

// ---------- Students ----------
export const isMember = (userId, offerId) => !!db.prepare('SELECT 1 FROM project_members WHERE user_id = ? AND offer_id = ?').get(userId, Number(offerId));
export const join = (userId, offerId, team) => db.prepare('INSERT INTO project_members (user_id, offer_id, team) VALUES (?, ?, ?) ON CONFLICT(user_id, offer_id) DO UPDATE SET team = excluded.team').run(userId, Number(offerId), team || null);
export const leave = (userId, offerId) => db.prepare('DELETE FROM project_members WHERE user_id = ? AND offer_id = ?').run(userId, Number(offerId));
export const membersOf = (offerId) => db.prepare("SELECT u.id, u.name, u.username, u.program, m.team FROM project_members m JOIN users u ON u.id = m.user_id WHERE m.offer_id = ? ORDER BY u.name").all(Number(offerId));
export const myOffers = (userId) => db.prepare('SELECT o.*, m.team FROM project_members m JOIN project_offers o ON o.id = m.offer_id WHERE m.user_id = ? ORDER BY m.joined_at DESC').all(userId);

// One student's work on an offer: { plan: {status, answers, ...}, do: ..., ... }.
export function workFor(userId, offerId) {
  const rows = db.prepare('SELECT * FROM project_work WHERE user_id = ? AND offer_id = ?').all(userId, Number(offerId));
  const out = {};
  for (const r of rows) out[r.stage] = { ...r, answers: JSON.parse(r.answers || '{}') };
  return out;
}
export const stageEditable = (w) => !w || w.status === 'started';
export function saveAnswers(userId, offerId, stage, answers) {
  db.prepare(`INSERT INTO project_work (user_id, offer_id, stage, answers, updated_at) VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(user_id, offer_id, stage) DO UPDATE SET answers = excluded.answers, updated_at = datetime('now') WHERE status = 'started'`)
    .run(userId, Number(offerId), stage, JSON.stringify(answers));
}
export function submitStage(userId, offerId, stage) {
  db.prepare("UPDATE project_work SET status = 'submitted', submitted_at = datetime('now'), updated_at = datetime('now') WHERE user_id = ? AND offer_id = ? AND stage = ? AND status = 'started'")
    .run(userId, Number(offerId), stage);
}
// Sign off a submitted stage, or send a submitted (or signed-off) stage back to the student.
// Returns false if the stage isn't in a state that allows it.
export function review(userId, offerId, stage, { approve, comment, teacherId }) {
  const r = approve
    ? db.prepare("UPDATE project_work SET status = 'approved', approved_at = datetime('now'), approved_by = ?, teacher_comment = ?, updated_at = datetime('now') WHERE user_id = ? AND offer_id = ? AND stage = ? AND status = 'submitted'")
      .run(teacherId, comment || null, userId, Number(offerId), stage)
    : db.prepare("UPDATE project_work SET status = 'started', approved_at = NULL, approved_by = NULL, teacher_comment = ?, updated_at = datetime('now') WHERE user_id = ? AND offer_id = ? AND stage = ? AND status IN ('submitted', 'approved')")
      .run(comment || 'Have another look and send it back in.', userId, Number(offerId), stage);
  return r.changes > 0;
}
// Submitted stages waiting for one of these classes' teachers.
export const waiting = (classIds) => (classIds.length ? db.prepare(`SELECT w.*, u.name, o.project_id, o.class_id, o.track FROM project_work w
  JOIN project_offers o ON o.id = w.offer_id JOIN users u ON u.id = w.user_id
  WHERE w.status = 'submitted' AND o.class_id IN (${classIds.map(() => '?').join(',')}) ORDER BY w.submitted_at`).all(...classIds) : []);

// ---------- Activity log (the "Do it" stage) ----------
export const logsFor = (userId, offerId) => db.prepare('SELECT * FROM project_logs WHERE user_id = ? AND offer_id = ? ORDER BY day, id').all(userId, Number(offerId));
export const addLog = (userId, offerId, { day, minutes, text }) => db.prepare('INSERT INTO project_logs (user_id, offer_id, day, minutes, text) VALUES (?, ?, ?, ?, ?)').run(userId, Number(offerId), day, minutes, text);
export const deleteLog = (userId, id) => db.prepare('DELETE FROM project_logs WHERE id = ? AND user_id = ?').run(Number(id), userId);

// Curriculum points a student has evidenced through signed-off project stages, for one program.
export function projectEvidence(userId, program) {
  const rows = db.prepare("SELECT w.stage, o.project_id, o.track FROM project_work w JOIN project_offers o ON o.id = w.offer_id WHERE w.user_id = ? AND w.status = 'approved'").all(userId);
  const out = [];
  for (const r of rows) {
    const t = track(r.track), p = getProject(r.project_id);
    if (!t || !p || t.program !== program) continue;
    for (const id of t.stages[r.stage] || []) out.push({ id, project: p, stage: r.stage });
  }
  return out;
}
