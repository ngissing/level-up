import express from 'express';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { db, getSetting, setSetting } from './src/db.js';
import { html, icon, mdInline, ROOT_DIR } from './src/html.js';
import { sessionMiddleware, requireRole, checkPassword, hashPassword, createSession, destroySession, setCookie } from './src/auth.js';
import { getSkill, progressFor, doneSet, skillState, syncBadges, newlyUnlocked, allBadges, STEPS, content, withLevel, courseFor, audioFor } from './src/content.js';
import { LEVEL_IDS, normalizeLevel } from './src/levels.js';
import { PROGRAM_IDS, PROGRAMS, normalizeProgram, familyOf } from './src/programs.js';
import { mapPage, skillPage, badgesPage, myCurriculumPage, readiness, explainer } from './src/views/student.js';
import { dashboardPage, studentDetailPage, studentsPage, skillsIndexPage, teacherGuidePage, curriculumMapPage, whereContent, wherePage } from './src/views/teacher.js';
import { adminPage, loginPage, passwordPage } from './src/views/admin.js';
import { workbookPage } from './src/views/workbook.js';
import { head, asset } from './src/views/layout.js';
import { warmupPage, warmupResultPage, warmupEmptyPage, readsPage, storyPage } from './src/views/extras.js';
import { landingPage } from './src/views/landing.js';
import * as review from './src/review.js';
import * as reads from './src/reads.js';
import * as uploads from './src/uploads.js';
import * as projects from './src/projects.js';
import { setupDemo, removeDemo, demoExists, isDemoUser, DEMO_USERS, DEMO_CLASSES } from './src/demo.js';
import { uploadItem } from './src/views/uploads.js';
import { studentProjectsPage, studentProjectPage, teacherProjectsPage, teacherOfferPage, teacherWorkPage } from './src/views/projects.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
// Forms are parsed everywhere except the file-upload route, which reads the raw file itself.
const formParser = express.urlencoded({ extended: false });
// Files left under a removed project offer would show up in a new offer that reuses its id.
for (const u of projects.orphanUploads()) uploads.remove(u);
const RAW_UPLOAD = /^\/(skill\/[^/]+|projects\/\d+\/\w+)\/uploads$/;
app.use((req, res, next) => (req.method === 'POST' && RAW_UPLOAD.test(req.path) ? next() : formParser(req, res, next)));
app.use(express.static(path.join(ROOT_DIR, 'public'), { maxAge: '1h' }));
// Fonts come from npm packages and are served locally (fast, offline-friendly, no layout shift).
app.use('/fonts/lexend', express.static(path.join(ROOT_DIR, 'node_modules/@fontsource-variable/lexend/files'), { maxAge: '30d', immutable: true }));
app.use('/fonts/bricolage', express.static(path.join(ROOT_DIR, 'node_modules/@fontsource-variable/bricolage-grotesque/files'), { maxAge: '30d', immutable: true }));
app.use(sessionMiddleware);

const send = (res, view) => res.type('html').send(String(view));
const passPct = () => Number(getSetting('quiz_pass_percent') || 60);
// Students always get their own reading level; staff can preview any level with ?level=.
const levelOf = (req) => (req.user.role === 'student' ? req.user.reading_level : LEVEL_IDS.includes(req.query.level) ? req.query.level : 'core');
// Staff pages pick a program with ?program= (default: Victorian Curriculum F–10).
const programOf = (req) => (req.user.role === 'student' ? req.user.program : PROGRAM_IDS.includes(req.query.program) ? req.query.program : 'f10');
const baseUrl = (req) => process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;

// ---------- Auth ----------
// Once a day, the first thing a student sees is a short warm-up (if there's enough to ask).
const WARMUP_MIN = 3;
function offerWarmup(req, res) {
  if (req.user.role !== 'student' || getSetting('warmup_on_login') !== '1') return false;
  const day = review.today();
  if (req.cookies.lu_warmup === day || req.cookies.lu_unlocked) return false;
  setCookie(res, 'lu_warmup', day, 86400);
  if (review.doneToday(req.user, day) || review.dueCount(req.user, day) < WARMUP_MIN) return false;
  res.redirect('/warmup');
  return true;
}

app.get('/', (req, res) => {
  if (!req.user) return send(res, landingPage(req));
  if (req.user.role !== 'student') return res.redirect('/teacher');
  if (!offerWarmup(req, res)) res.redirect('/map');
});

// Health check for hosting platforms (Railway checks this before switching to a new version).
app.get('/healthz', (req, res) => res.type('text').send('ok'));

app.get('/login', (req, res) => send(res, loginPage(req, { next: req.query.next })));
app.post('/login', (req, res) => {
  const { username = '', password = '', next = '' } = req.body;
  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(username.trim());
  if (!u || !checkPassword(password, u.password_hash)) {
    return send(res.status(401), loginPage(req, { error: 'That username or password didn’t work. Try again.', next }));
  }
  const { token } = createSession(u.id);
  setCookie(res, 'lu_session', token, 14 * 86400);
  res.redirect(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
});
app.post('/logout', (req, res) => {
  destroySession(req.cookies.lu_session);
  setCookie(res, 'lu_session', '', 0);
  res.redirect('/login');
});

app.get('/account/password', requireRole(), (req, res) => send(res, passwordPage(req, {})));
app.post('/account/password', requireRole(), (req, res) => {
  const { password = '', confirm = '' } = req.body;
  if (isDemoUser(req.user)) return send(res, passwordPage(req, { error: 'This is a shared demo account, so its password can’t be changed.' }));
  if (password.length < 6) return send(res, passwordPage(req, { error: 'Make it at least 6 characters.' }));
  if (password !== confirm) return send(res, passwordPage(req, { error: 'Those two don’t match.' }));
  db.prepare('UPDATE users SET password_hash = ?, must_change_pw = 0 WHERE id = ?').run(hashPassword(password), req.user.id);
  res.flash('ok', 'Password saved.');
  res.redirect('/');
});

// ---------- Student ----------
const student = requireRole('student', 'teacher', 'admin');

app.get('/map', student, (req, res) => {
  if (!req.flash && offerWarmup(req, res)) return;
  const progress = progressFor(req.user.id);
  const unseen = db.prepare('SELECT badge_id FROM badges WHERE user_id = ? AND seen = 0').all(req.user.id).map((r) => r.badge_id);
  const badgeDefs = Object.fromEntries(allBadges(req.user.program).map((b) => [b.id, b]));
  req.badgeCount = db.prepare('SELECT COUNT(*) n FROM badges WHERE user_id = ?').get(req.user.id).n;
  const unlocked = (req.cookies.lu_unlocked || '').split(',').filter(Boolean).map(getSkill).filter(Boolean);
  if (unlocked.length) setCookie(res, 'lu_unlocked', '', 0);
  let extras = null;
  if (req.user.role === 'student') {
    const count = review.dueCount(req.user), done = review.doneToday(req.user);
    extras = { warmup: { ready: !done && count >= WARMUP_MIN, count: Math.min(count, review.WARMUP_SIZE), done }, reads: reads.stats(req.user.id) };
  }
  // Community project card: the student's current project, or a nudge to choose one.
  let project = null;
  if (req.user.role === 'student') {
    const mine = projects.myOffers(req.user.id).find((o) => projects.getProject(o.project_id));
    if (mine) {
      const work = projects.workFor(req.user.id, mine.id);
      const stages = projects.catalogue().stages;
      // A stage the teacher sent back (with a comment) comes first, so the student notices it.
      const sentBack = stages.find((st) => work[st.id]?.status === 'started' && work[st.id]?.teacher_comment);
      const next = sentBack || stages.find((st) => !['approved', 'submitted'].includes(work[st.id]?.status));
      const waitingN = stages.filter((st) => work[st.id]?.status === 'submitted').length;
      const allDone = stages.every((st) => work[st.id]?.status === 'approved');
      project = { offer: mine, p: projects.getProject(mine.project_id), next, sentBack: !!sentBack, waitingN, status: allDone ? 'done' : 'open' };
    } else if (req.user.class_id && projects.offersForClass(req.user.class_id).length) project = { choose: projects.offersForClass(req.user.class_id).length };
  }
  send(res, mapPage(req, { progress, newBadges: unseen.map((id) => badgeDefs[id]).filter(Boolean), unlocked, extras, project }));
});

function loadSkill(req, res) {
  const skill = getSkill(req.params.id);
  // Students only see skills from the program they're enrolled in.
  if (!skill || (req.user.role === 'student' && skill.program !== req.user.program)) { res.status(404).send('Skill not found'); return null; }
  return skill;
}

function canWork(skill, progress) {
  return ['open', 'started', 'submitted', 'complete'].includes(skillState(skill, progress));
}

app.get('/skill/:id', student, (req, res) => {
  let skill = loadSkill(req, res); if (!skill) return;
  skill = withLevel(skill, levelOf(req));
  const progress = progressFor(req.user.id);
  const p = progress[skill.id];
  let step = STEPS.some((s) => s.id === req.query.step) ? req.query.step : null;
  if (!step) step = STEPS.find((s) => !(p?.steps || []).includes(s.id))?.id || 'show';
  send(res, skillPage(req, { skill, progress, step, passPct: passPct() }));
});

app.post('/skill/:id/start', student, (req, res) => {
  const skill = loadSkill(req, res); if (!skill) return;
  if (!canWork(skill, progressFor(req.user.id))) return res.redirect(`/skill/${skill.id}`);
  db.prepare("INSERT OR IGNORE INTO progress (user_id, skill_id, updated_at) VALUES (?, ?, datetime('now'))").run(req.user.id, skill.id);
  res.redirect(`/skill/${skill.id}?step=brief`);
});

app.post('/skill/:id/step', student, (req, res) => {
  const skill = loadSkill(req, res); if (!skill) return;
  const p = progressFor(req.user.id)[skill.id];
  const step = req.body.step;
  if (!p || !STEPS.some((s) => s.id === step)) return res.redirect(`/skill/${skill.id}`);
  const steps = [...new Set([...p.steps, step])];
  db.prepare("UPDATE progress SET steps = ?, updated_at = datetime('now') WHERE user_id = ? AND skill_id = ?").run(JSON.stringify(steps), req.user.id, skill.id);
  const idx = STEPS.findIndex((s) => s.id === step);
  res.redirect(`/skill/${skill.id}?step=${STEPS[Math.min(idx + 1, STEPS.length - 1)].id}`);
});

// "Make it yours": what the student's final task will be about.
app.post('/skill/:id/choice', student, (req, res) => {
  const skill = loadSkill(req, res); if (!skill) return;
  const p = progressFor(req.user.id)[skill.id];
  if (p?.status === 'started' && req.user.role === 'student') {
    const raw = req.body.choice === '__own' ? req.body.own : req.body.choice;
    const choice = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (choice) db.prepare("UPDATE progress SET choice = ?, updated_at = datetime('now') WHERE user_id = ? AND skill_id = ?").run(choice, req.user.id, skill.id);
    else res.flash('error', 'Pick one, or type your own idea.');
  }
  res.redirect(`/skill/${skill.id}?step=brief#pick`);
});

app.post('/skill/:id/quiz', student, (req, res) => {
  let skill = loadSkill(req, res); if (!skill?.course) return;
  skill = withLevel(skill, levelOf(req));
  const progress = progressFor(req.user.id);
  const p = progress[skill.id];
  if (!p) return res.redirect(`/skill/${skill.id}`);
  const qs = skill.course.quiz.questions;
  const result = qs.map((q, i) => { const chosen = Number(req.body[`q${i}`]); return { chosen, correct: chosen === q.answer }; });
  const score = result.filter((r) => r.correct).length;
  const passed = (score / qs.length) * 100 >= passPct();
  const best = Math.max(score, p.quiz_best ?? 0);
  const steps = passed ? [...new Set([...p.steps, 'check'])] : p.steps;
  db.prepare("UPDATE progress SET quiz_best = ?, quiz_total = ?, steps = ?, updated_at = datetime('now') WHERE user_id = ? AND skill_id = ?")
    .run(best, qs.length, JSON.stringify(steps), req.user.id, skill.id);
  req.flash = passed
    ? { type: 'ok', text: `${score}/${qs.length} — nice! Quick check ticked off.` }
    : { type: 'error', text: `${score}/${qs.length}. Have a look at the green answers and try again.` };
  send(res, skillPage(req, { skill, progress: progressFor(req.user.id), step: 'check', quizResult: result, passPct: passPct() }));
});

function complete(userId, skillId, { teacherId = null, comment = null, levelUp } = {}) {
  db.prepare(`UPDATE progress SET status = 'complete', completed_at = datetime('now'), signed_off_by = ?,
    teacher_comment = COALESCE(?, teacher_comment), level_up = COALESCE(?, level_up) WHERE user_id = ? AND skill_id = ?`)
    .run(teacherId, comment || null, levelUp ?? null, userId, skillId);
  const fresh = syncBadges(userId);
  const unlocked = newlyUnlocked(doneSet(progressFor(userId)), skillId);
  return { fresh, unlocked };
}

app.post('/skill/:id/submit', student, (req, res) => {
  const skill = loadSkill(req, res); if (!skill) return;
  const p = progressFor(req.user.id)[skill.id];
  if (!p || p.status !== 'started') return res.redirect(`/skill/${skill.id}?step=show`);
  if (readiness(skill, p, passPct()).missing.length) return res.redirect(`/skill/${skill.id}?step=show`);
  const levelUp = req.body.level_up ? 1 : 0;
  db.prepare(`UPDATE progress SET status = 'submitted', submitted_at = datetime('now'), updated_at = datetime('now'), reflection = ?, level_up = ?,
    steps = ? WHERE user_id = ? AND skill_id = ?`)
    .run(String(req.body.reflection || '').slice(0, 2000), levelUp, JSON.stringify([...new Set([...p.steps, 'show'])]), req.user.id, skill.id);
  if (getSetting('require_signoff') !== '1') {
    const { unlocked } = complete(req.user.id, skill.id, { levelUp });
    if (unlocked.length) setCookie(res, 'lu_unlocked', unlocked.map((s) => s.id).join(','), 300);
    res.flash('ok', `Skill complete: ${skill.title}!`);
    return res.redirect('/map');
  }
  res.flash('ok', 'Sent to your teacher. Pick another skill while you wait!');
  res.redirect(`/skill/${skill.id}?step=show`);
});

app.get('/badges', student, (req, res) => {
  const rows = db.prepare('SELECT * FROM badges WHERE user_id = ?').all(req.user.id);
  const earned = new Map(rows.map((r) => [r.badge_id, r]));
  send(res, badgesPage(req, { earned }));
  db.prepare('UPDATE badges SET seen = 1 WHERE user_id = ?').run(req.user.id);
});

app.get('/my-curriculum', student, (req, res) => send(res, myCurriculumPage(req, { progress: progressFor(req.user.id), level: levelOf(req), program: programOf(req) })));

// ---------- Warm-up (spaced review) ----------
const studentOnly = requireRole('student');

app.get('/warmup', student, (req, res) => {
  if (req.user.role !== 'student') return res.redirect('/teacher');
  const done = review.doneToday(req.user);
  const questions = done ? [] : review.pick(req.user);
  if (!questions.length) return send(res, warmupEmptyPage(req, { done }));
  send(res, warmupPage(req, { questions }));
});

// Instant feedback for one question. Marks nothing: the real marking happens on POST /warmup.
app.post('/warmup/check', studentOnly, (req, res) => {
  const q = review.find(req.user, req.body.item);
  if (!q || q.skill.program !== req.user.program) return res.status(404).json({ error: 'not found' });
  const chosen = Number(req.body.chosen);
  res.json({ right: chosen === q.answer, answer: q.answer, explain: String(mdInline(q.explain || '')) });
});

app.post('/warmup', studentOnly, (req, res) => {
  const answers = [];
  for (let i = 0; i < 12 && req.body[`item${i}`]; i++) {
    const q = review.find(req.user, req.body[`item${i}`]);
    if (q && q.skill.program === req.user.program && req.body[`a${i}`] != null) answers.push({ id: q.id, chosen: Number(req.body[`a${i}`]) });
  }
  if (!answers.length) return res.redirect('/warmup');
  const day = review.today();
  const results = review.record(req.user, answers, day);
  send(res, warmupResultPage(req, { results, day }));
});

// ---------- Reading Room ----------
app.get('/reads', student, (req, res) => {
  const cfg = reads.readsConfig();
  const interest = cfg.interests.some((i) => i.id === req.query.interest) ? req.query.interest : null;
  send(res, readsPage(req, { stories: reads.stories(req.user), log: reads.logFor(req.user.id), stats: reads.stats(req.user.id), interest }));
});
app.post('/reads/log', studentOnly, (req, res) => {
  if (reads.logOwn(req.user, req.body)) res.flash('ok', 'Added to your reading log.');
  else res.flash('error', 'Tell us what you read first.');
  res.redirect('/reads#log');
});
app.get('/reads/:ref', student, (req, res) => {
  const story = reads.story(req.user, req.params.ref);
  if (!story) return res.status(404).send('Story not found');
  const logged = db.prepare("SELECT * FROM reading_log WHERE user_id = ? AND kind = 'story' AND ref = ?").get(req.user.id, story.ref);
  send(res, storyPage(req, { story, logged }));
});
app.post('/reads/:ref/done', studentOnly, (req, res) => {
  if (!reads.logStory(req.user, req.params.ref, req.body)) return res.status(404).send('Story not found');
  res.flash('ok', 'Added to your reading log. Nice one.');
  res.redirect('/reads');
});

// ---------- Workbooks (any logged-in user) ----------
app.get('/workbook/:id', requireRole(), async (req, res) => {
  const skill = loadSkill(req, res); if (!skill) return;
  if (!skill.course) return res.status(404).send('This workbook hasn’t been written yet.');
  const answers = req.query.answers === '1' && req.user.role !== 'student';
  // Staff can print for one student (?student=ID) or for a level (?level=).
  let level = levelOf(req);
  if (req.user.role !== 'student' && req.query.student && canSee(req.user, req.query.student)) {
    level = db.prepare('SELECT reading_level FROM users WHERE id = ?').get(Number(req.query.student))?.reading_level || level;
  }
  send(res, await workbookPage(req, withLevel(skill, level), { answers, baseUrl: baseUrl(req) }));
});

// ---------- Teacher ----------
const teacher = requireRole('teacher', 'admin');

function teacherClasses(user) {
  return user.role === 'admin'
    ? db.prepare('SELECT * FROM classes ORDER BY name').all()
    : db.prepare('SELECT c.* FROM classes c JOIN class_teachers t ON t.class_id = c.id WHERE t.user_id = ? ORDER BY c.name').all(user.id);
}

function studentsFor(user, classId, program = null) {
  const classes = teacherClasses(user);
  const ids = classId ? classes.filter((c) => String(c.id) === String(classId)).map((c) => c.id) : classes.map((c) => c.id);
  let rows;
  if (user.role === 'admin' && !classId) rows = db.prepare("SELECT * FROM users WHERE role = 'student' ORDER BY name").all();
  else if (!ids.length) rows = [];
  else rows = db.prepare(`SELECT * FROM users WHERE role = 'student' AND class_id IN (${ids.map(() => '?').join(',')}) ORDER BY name`).all(...ids);
  return program ? rows.filter((s) => s.program === program) : rows;
}

function canSee(user, studentId) {
  return studentsFor(user).some((s) => s.id === Number(studentId));
}

app.get('/teacher', teacher, (req, res) => {
  const classes = teacherClasses(req.user);
  const program = programOf(req);
  const students = studentsFor(req.user, req.query.class, program);
  const ids = students.map((s) => s.id);
  const progressByUser = Object.fromEntries(ids.map((id) => [id, progressFor(id)]));
  const queue = ids.length ? db.prepare(`SELECT p.*, u.name, u.program FROM progress p JOIN users u ON u.id = p.user_id
    WHERE p.status = 'submitted' AND p.user_id IN (${ids.map(() => '?').join(',')}) ORDER BY p.submitted_at`).all(...ids) : [];
  const weekCount = ids.length ? db.prepare(`SELECT COUNT(*) n FROM progress WHERE status = 'complete' AND completed_at > datetime('now', '-7 days')
    AND user_id IN (${ids.map(() => '?').join(',')})`).get(...ids).n : 0;
  const counts = Object.fromEntries(PROGRAM_IDS.map((p) => [p, studentsFor(req.user, req.query.class, p).length]));
  const projectWaiting = projects.waiting(classes.filter((c) => !req.query.class || String(c.id) === String(req.query.class)).map((c) => c.id)).length;
  send(res, dashboardPage(req, { students, queue, classes, classId: req.query.class, progressByUser, weekCount, program, counts, projectWaiting }));
});

app.post('/teacher/signoff', teacher, (req, res) => {
  const { user_id, skill_id, action, comment = '', paper } = req.body;
  const skill = getSkill(skill_id);
  if (!skill || !canSee(req.user, user_id)) return res.status(403).send('Not allowed');
  const levelUp = req.body.level_up ? 1 : 0;
  // Rubric marks: one column (0, 1 or 2) per row, or null where the teacher left it blank.
  const rubric = courseFor(skill, 'core')?.show.rubric;
  const marks = rubric ? rubric.map((_, i) => (['0', '1', '2'].includes(req.body[`r${i}`]) ? Number(req.body[`r${i}`]) : null)) : [];
  const saveMarks = () => { if (marks.some((m) => m !== null)) db.prepare('UPDATE progress SET rubric = ? WHERE user_id = ? AND skill_id = ?').run(JSON.stringify(marks), Number(user_id), skill_id); };
  if (action === 'approve') {
    if (paper) db.prepare('INSERT OR IGNORE INTO progress (user_id, skill_id, steps) VALUES (?, ?, ?)').run(Number(user_id), skill_id, JSON.stringify(STEPS.map((s) => s.id)));
    complete(Number(user_id), skill_id, { teacherId: req.user.id, comment, levelUp: paper ? null : levelUp });
    saveMarks();
    res.flash('ok', `Signed off ${skill.title}.`);
  } else {
    db.prepare(`UPDATE progress SET status = 'started', teacher_comment = ? WHERE user_id = ? AND skill_id = ?`)
      .run(comment || 'Have another look and send it back in.', Number(user_id), skill_id);
    saveMarks();
    res.flash('ok', 'Sent back with your comment.');
  }
  res.redirect(req.get('referer') || '/teacher');
});

app.post('/teacher/reopen', teacher, (req, res) => {
  const { user_id, skill_id } = req.body;
  if (!canSee(req.user, user_id)) return res.status(403).send('Not allowed');
  db.prepare(`UPDATE progress SET status = 'started', completed_at = NULL, rubric = NULL WHERE user_id = ? AND skill_id = ?`).run(Number(user_id), skill_id);
  db.prepare('DELETE FROM badges WHERE user_id = ?').run(Number(user_id));
  syncBadges(Number(user_id));
  res.redirect(req.get('referer') || '/teacher');
});

app.get('/teacher/student/:id', teacher, (req, res) => {
  if (!canSee(req.user, req.params.id)) return res.status(403).send('Not allowed');
  const s = db.prepare('SELECT u.*, c.name class_name FROM users u LEFT JOIN classes c ON c.id = u.class_id WHERE u.id = ?').get(Number(req.params.id));
  const badges = db.prepare('SELECT * FROM badges WHERE user_id = ?').all(s.id);
  send(res, studentDetailPage(req, { student: s, progress: progressFor(s.id), badges, warmups: review.summary(s.id), reading: { log: reads.logFor(s.id), stats: reads.stats(s.id) } }));
});

// ---------- Students: teachers manage the students in their own classes; admins, everyone ----------
const myClass = (user, classId) => teacherClasses(user).find((c) => String(c.id) === String(classId)) || null;
const cleanName = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 80);
const USERNAME = /^[a-z0-9._-]{2,40}$/;

app.get('/teacher/students', teacher, (req, res) => {
  send(res, studentsPage(req, { classes: teacherClasses(req.user), students: studentsFor(req.user), open: req.query.saved }));
});

app.post('/teacher/students', teacher, (req, res) => {
  const c = myClass(req.user, req.body.class_id);
  const name = cleanName(req.body.name), username = String(req.body.username || '').trim().toLowerCase(), password = String(req.body.password || '');
  if (!c) { res.flash('error', 'Pick one of your classes.'); return res.redirect('/teacher/students#add'); }
  if (!name || !USERNAME.test(username) || password.length < 4) { res.flash('error', 'Check the name, the username (letters, numbers, dots or dashes) and a password of at least 4 characters.'); return res.redirect('/teacher/students#add'); }
  try {
    addUser({ name, username, password, class_id: c.id, reading_level: normalizeLevel(req.body.reading_level) || 'core', program: normalizeProgram(req.body.program) || 'f10' });
    res.flash('ok', `Added ${name} to ${c.name}. Their username is ${username}.`);
  } catch { res.flash('error', `The username “${username}” is already taken. Try adding a number or an initial.`); }
  res.redirect('/teacher/students#add');
});

app.post('/teacher/students/bulk', teacher, (req, res) => {
  const c = myClass(req.user, req.body.class_id);
  if (!c) { res.flash('error', 'Pick one of your classes.'); return res.redirect('/teacher/students#add'); }
  let added = 0; const problems = [];
  for (const line of String(req.body.csv || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [rawName, rawUser, password = '', levelText, programText] = line.split(/\t|,/).map((x) => (x || '').trim());
    const name = cleanName(rawName), username = String(rawUser || '').toLowerCase();
    const reading_level = normalizeLevel(levelText), program = normalizeProgram(programText);
    if (!name || !USERNAME.test(username) || password.length < 4 || !reading_level || !program) { problems.push(line); continue; }
    try { addUser({ name, username, password, class_id: c.id, reading_level, program }); added++; } catch { problems.push(line); }
  }
  res.flash(problems.length ? 'error' : 'ok', `Added ${added} student${added === 1 ? '' : 's'} to ${c.name}.${problems.length ? ` Skipped ${problems.length}: ${problems.map((l) => `“${l}”`).join(', ')} (missing details, a password under 4 characters, an unknown reading level or program, or the username is taken).` : ''}`);
  res.redirect('/teacher/students');
});

app.post('/teacher/students/:id', teacher, (req, res) => {
  const id = Number(req.params.id);
  const s = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'student'").get(id);
  if (!s || !canSee(req.user, id)) return res.status(403).send('Not allowed');
  // Teachers can move a student between their own classes; only an admin can take them out of a class.
  const blank = req.body.class_id === '' || req.body.class_id == null;
  const c = blank ? null : myClass(req.user, req.body.class_id);
  if ((!blank && !c) || (blank && req.user.role !== 'admin')) { res.flash('error', 'You can only move students into your own classes.'); return res.redirect(`/teacher/students#s${id}`); }
  const name = cleanName(req.body.name) || s.name;
  const reading_level = LEVEL_IDS.includes(req.body.reading_level) ? req.body.reading_level : s.reading_level;
  const program = PROGRAM_IDS.includes(req.body.program) ? req.body.program : s.program;
  const all_open = req.body.all_open === '1' ? 1 : 0;
  db.prepare('UPDATE users SET name = ?, class_id = ?, reading_level = ?, program = ?, all_open = ? WHERE id = ?').run(name, c ? c.id : null, reading_level, program, all_open, id);
  const pw = String(req.body.password || '');
  if (pw && pw.length < 4) { res.flash('error', `Saved ${name}, but the new password was too short (4 characters or more), so it wasn’t changed.`); return res.redirect(`/teacher/students?saved=${id}#s${id}`); }
  if (pw && isDemoUser(db.prepare('SELECT username FROM users WHERE id = ?').get(id))) { res.flash('error', `Saved ${name}. Demo accounts share one password, so it wasn’t changed.`); return res.redirect(`/teacher/students?saved=${id}#s${id}`); }
  if (pw) {
    db.prepare('UPDATE users SET password_hash = ?, must_change_pw = 1 WHERE id = ?').run(hashPassword(pw), id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  res.flash('ok', `Saved ${name}.${pw ? ' New password set: they’ll choose their own when they next log in.' : ''}`);
  res.redirect(`/teacher/students?saved=${id}#s${id}`);
});

app.get('/teacher/skills', teacher, (req, res) => send(res, skillsIndexPage(req, programOf(req))));
app.get('/teacher/curriculum', teacher, (req, res) => send(res, curriculumMapPage(req, programOf(req))));
// Where one curriculum point is taught and assessed. The curriculum map loads it into a pop-up.
app.get('/teacher/where', teacher, (req, res) => {
  const c = content(programOf(req));
  const id = String(req.query.id || '');
  if (req.get('X-Fragment')) return send(res, whereContent(c, id));
  send(res, wherePage(req, c, id));
});
app.get('/teacher/skill/:id', teacher, (req, res) => {
  const skill = loadSkill(req, res); if (!skill) return;
  if (!skill.course) return res.redirect('/teacher/skills');
  send(res, teacherGuidePage(req, skill));
});
app.get('/teacher/skill/:id/explainer', requireRole(), (req, res) => {
  const skill = loadSkill(req, res); if (!skill?.course) return;
  const z = skill.zoneObj;
  send(res, html`${head(skill.title, ['/css/shared.css', '/css/app.css'])}<body class="board prog-${skill.program} fam-${familyOf(skill.program)}" style="--zone:${z.color};--zone-ink:${z.ink}" data-voice="${getSetting('voice_gender') || 'any'}">
    <main class="board-main">${explainer(withLevel(skill, levelOf(req)).course.explainer, audioFor(skill.id))}</main><script src="${asset('/js/app.js')}" defer></script></body></html>`);
});

// ---------- Admin ----------
// ---------- Uploaded work ----------
// Students add photos, PDFs, Word files or links to a skill while it's in progress
// (not while it's with the teacher). Files are sent as the raw request body by
// public/js/app.js, which also shrinks photos and strips their location data first.
const mayEditUploads = (req, skillId) => progressFor(req.user.id)[skillId]?.status === 'started';
const myStudentSkill = (req) => {
  const skill = getSkill(req.params.id);
  return skill && skill.program === req.user.program ? skill : null;
};

app.post('/skill/:id/uploads', studentOnly, express.raw({ type: () => true, limit: uploads.MAX_BYTES }), (req, res) => {
  const skill = myStudentSkill(req);
  if (!skill) return res.status(404).json({ error: 'Skill not found.' });
  if (!mayEditUploads(req, skill.id)) return res.status(409).json({ error: 'You can add work while a skill is in progress.' });
  if (uploads.countFor(req.user.id, skill.id) >= uploads.MAX_FILES) return res.status(409).json({ error: `You can add up to ${uploads.MAX_FILES} things. Remove one first.` });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'That file was empty. Try again.' });
  let name = '';
  try { name = decodeURIComponent(req.get('x-file-name') || ''); } catch { /* keep blank */ }
  const r = uploads.saveFile(req.user.id, skill.id, req.body, name);
  if (r.error) return res.status(415).json(r);
  res.json({ html: String(uploadItem(r.upload, { canDelete: true })), count: uploads.countFor(req.user.id, skill.id) });
});
// Errors from the upload body parser (e.g. too big) come back as JSON the page can show.
app.use('/skill/:id/uploads', (err, req, res, next) => {
  if (!err) return next();
  res.status(err.status || 500).json({ error: err.type === 'entity.too.large' ? 'That file is too big (10 MB is the limit).' : 'That didn’t upload. Check your connection and try again.' });
});

app.post('/skill/:id/uploads/link', studentOnly, (req, res) => {
  const skill = myStudentSkill(req);
  if (!skill) return res.status(404).send('Skill not found');
  const back = `/skill/${skill.id}?step=show#work`;
  if (!mayEditUploads(req, skill.id)) { res.flash('error', 'You can add work while a skill is in progress.'); return res.redirect(back); }
  if (uploads.countFor(req.user.id, skill.id) >= uploads.MAX_FILES) { res.flash('error', `You can add up to ${uploads.MAX_FILES} things. Remove one first.`); return res.redirect(back); }
  const r = uploads.saveLink(req.user.id, skill.id, req.body.url, req.body.label);
  res.flash(r.error ? 'error' : 'ok', r.error || 'Link added.');
  res.redirect(back);
});

// Upload keys are a skill id, or proj-<offer>-<stage> for a community project stage.
const editableKey = (req, key) => {
  const pk = projects.parseUploadKey(key);
  if (pk) return projects.isMember(req.user.id, pk.offerId) && projects.stageEditable(projects.workFor(req.user.id, pk.offerId)[pk.stage]);
  return mayEditUploads(req, key);
};
const backForKey = (key) => { const pk = projects.parseUploadKey(key); return pk ? `/projects/${pk.offerId}?stage=${pk.stage}#work` : `/skill/${key}?step=show#work`; };

app.post('/uploads/:id/delete', studentOnly, (req, res) => {
  const u = uploads.get(req.params.id);
  if (!u || u.user_id !== req.user.id) return res.status(404).send('Not found');
  const back = backForKey(u.skill_id);
  if (!editableKey(req, u.skill_id)) { res.flash('error', 'This work is with your teacher, so it can’t be changed right now.'); return res.redirect(back); }
  uploads.remove(u);
  if ((req.get('accept') || '').includes('application/json')) return res.json({ ok: true, count: uploads.countFor(req.user.id, u.skill_id) });
  res.redirect(back);
});

// View a file: the student who sent it, or a teacher/admin who can see that student.
app.get('/uploads/:id', student, (req, res) => {
  const u = uploads.get(req.params.id);
  const allowed = u && (u.user_id === req.user.id || (req.user.role !== 'student' && canSee(req.user, u.user_id)));
  if (!allowed || u.kind === 'link' || !uploads.fileExists(u)) return res.status(404).send('Not found');
  res.set({
    'Content-Type': u.mime,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=3600',
    'Content-Disposition': `${u.kind === 'doc' ? 'attachment' : 'inline'}; filename="${u.name.replace(/"/g, '')}"`,
  });
  res.send(uploads.read(u));
});

// ---------- Community projects ----------
// Teachers offer projects (content/projects.json) to a class on one curriculum track; students
// join one and work through its stages on their phones; teachers sign off each stage.
const classOf = (id) => (id ? db.prepare('SELECT * FROM classes WHERE id = ?').get(Number(id)) : null);
const myOffer = (req, res) => {
  const o = projects.offer(req.params.offerId);
  if (!o || !projects.getProject(o.project_id) || (o.class_id !== req.user.class_id && !projects.isMember(req.user.id, o.id))) { res.status(404).send('Project not found'); return null; }
  return o;
};
const stageBack = (o, stage) => `/projects/${o.id}?stage=${stage}`;

app.get('/projects', studentOnly, (req, res) => {
  const cls = classOf(req.user.class_id);
  send(res, studentProjectsPage(req, { offers: cls ? projects.offersForClass(cls.id) : [], mine: projects.myOffers(req.user.id), site: cls?.site }));
});
app.get('/projects/:offerId', studentOnly, (req, res) => {
  const o = myOffer(req, res); if (!o) return;
  const member = projects.isMember(req.user.id, o.id);
  const stageId = member && projects.stageIds().includes(req.query.stage) ? req.query.stage : null;
  send(res, studentProjectPage(req, { o, work: projects.workFor(req.user.id, o.id), logs: projects.logsFor(req.user.id, o.id), member, stageId }));
});
app.post('/projects/:offerId/join', studentOnly, (req, res) => {
  const o = myOffer(req, res); if (!o) return;
  projects.join(req.user.id, o.id, String(req.body.team || '').replace(/\s+/g, ' ').trim().slice(0, 120));
  res.flash('ok', `You’ve chosen ${projects.getProject(o.project_id).title}. Start by planning it.`);
  res.redirect(stageBack(o, 'plan'));
});
app.post('/projects/:offerId/log', studentOnly, (req, res) => {
  const o = myOffer(req, res); if (!o) return;
  if (!projects.isMember(req.user.id, o.id) || !projects.stageEditable(projects.workFor(req.user.id, o.id).do)) { res.flash('error', 'This stage is with your teacher, so it can’t be changed right now.'); return res.redirect(stageBack(o, 'do')); }
  const day = /^\d{4}-\d{2}-\d{2}$/.test(req.body.day) ? req.body.day : new Date().toISOString().slice(0, 10);
  const minutes = Math.max(0, Math.min(600, Number(req.body.minutes) || 0));
  const text = String(req.body.text || '').trim().slice(0, 600);
  if (!text) { res.flash('error', 'Write what you did.'); return res.redirect(stageBack(o, 'do')); }
  projects.addLog(req.user.id, o.id, { day, minutes, text });
  res.flash('ok', 'Session added.');
  res.redirect(stageBack(o, 'do') + '#log');
});
app.post('/projects/:offerId/log/:id/delete', studentOnly, (req, res) => {
  const o = myOffer(req, res); if (!o) return;
  if (projects.stageEditable(projects.workFor(req.user.id, o.id).do)) projects.deleteLog(req.user.id, req.params.id);
  res.redirect(stageBack(o, 'do'));
});
app.post('/projects/:offerId/:stage/uploads', studentOnly, express.raw({ type: () => true, limit: uploads.MAX_BYTES }), (req, res) => {
  const o = projects.offer(req.params.offerId);
  const key = o && projects.stageIds().includes(req.params.stage) ? projects.UPLOAD_KEY(o.id, req.params.stage) : null;
  if (!key || !editableKey(req, key)) return res.status(409).json({ error: 'You can add photos while this stage is in progress.' });
  if (uploads.countFor(req.user.id, key) >= uploads.MAX_FILES) return res.status(409).json({ error: `You can add up to ${uploads.MAX_FILES} things. Remove one first.` });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'That file was empty. Try again.' });
  let name = '';
  try { name = decodeURIComponent(req.get('x-file-name') || ''); } catch { /* keep blank */ }
  const r = uploads.saveFile(req.user.id, key, req.body, name);
  if (r.error) return res.status(415).json(r);
  res.json({ html: String(uploadItem(r.upload, { canDelete: true })), count: uploads.countFor(req.user.id, key) });
});
app.use('/projects/:offerId/:stage/uploads', (err, req, res, next) => {
  if (!err) return next();
  res.status(err.status || 500).json({ error: err.type === 'entity.too.large' ? 'That file is too big (10 MB is the limit).' : 'That didn’t upload. Check your connection and try again.' });
});
app.post('/projects/:offerId/:stage/uploads/link', studentOnly, (req, res) => {
  const o = myOffer(req, res); if (!o) return;
  if (!projects.stageIds().includes(req.params.stage)) return res.status(404).send('Not found');
  const key = projects.UPLOAD_KEY(o.id, req.params.stage);
  const back = stageBack(o, req.params.stage) + '#work';
  if (!editableKey(req, key)) { res.flash('error', 'This stage is with your teacher, so it can’t be changed right now.'); return res.redirect(back); }
  if (uploads.countFor(req.user.id, key) >= uploads.MAX_FILES) { res.flash('error', `You can add up to ${uploads.MAX_FILES} things. Remove one first.`); return res.redirect(back); }
  const r = uploads.saveLink(req.user.id, key, req.body.url, req.body.label);
  res.flash(r.error ? 'error' : 'ok', r.error || 'Link added.');
  res.redirect(back);
});
app.post('/projects/:offerId/:stage', studentOnly, (req, res) => {
  const o = myOffer(req, res); if (!o) return;
  const stage = projects.getStage(req.params.stage);
  if (!stage || !projects.isMember(req.user.id, o.id)) return res.status(404).send('Not found');
  const w = projects.workFor(req.user.id, o.id)[stage.id];
  if (!projects.stageEditable(w)) { res.flash('error', 'This stage is with your teacher, so it can’t be changed right now.'); return res.redirect(stageBack(o, stage.id)); }
  const answers = Object.fromEntries(stage.fields.map((f) => [f.id, String(req.body[f.id] || '').trim().slice(0, 3000)]));
  projects.saveAnswers(req.user.id, o.id, stage.id, answers);
  if (req.body.action === 'submit') {
    const filled = Object.values(answers).filter(Boolean).length;
    const hasLog = stage.log && projects.logsFor(req.user.id, o.id).length;
    if (stage.log && !hasLog) { res.flash('error', 'Add at least one session to your activity log first.'); return res.redirect(stageBack(o, stage.id)); }
    if (!stage.log && !filled) { res.flash('error', 'Write something in this stage before you send it.'); return res.redirect(stageBack(o, stage.id)); }
    projects.submitStage(req.user.id, o.id, stage.id);
    res.flash('ok', `${stage.title} sent to your teacher. You can keep working on the next stage.`);
    const next = projects.stageIds()[projects.stageIds().indexOf(stage.id) + 1];
    return res.redirect(next ? stageBack(o, next) : `/projects/${o.id}`);
  }
  res.flash('ok', 'Saved.');
  res.redirect(stageBack(o, stage.id));
});

const myClassOf = (req, classId) => teacherClasses(req.user).find((c) => c.id === Number(classId));
app.get('/teacher/projects', teacher, (req, res) => {
  const classes = teacherClasses(req.user);
  const cls = classes.find((c) => String(c.id) === String(req.query.class)) || classes[0] || null;
  const offers = cls ? projects.offersForClass(cls.id) : [];
  const counts = Object.fromEntries(offers.map((o) => [o.id, {
    members: db.prepare('SELECT COUNT(*) n FROM project_members WHERE offer_id = ?').get(o.id).n,
    signed: db.prepare("SELECT COUNT(*) n FROM project_work WHERE offer_id = ? AND status = 'approved'").get(o.id).n,
  }]));
  // The class's VM program (most of its students), so its own tracks come first in the picker.
  const classProgram = cls ? db.prepare("SELECT program, COUNT(*) n FROM users WHERE class_id = ? AND role = 'student' AND program IN ('vm12','vm34') GROUP BY program ORDER BY n DESC").get(cls.id)?.program : null;
  send(res, teacherProjectsPage(req, { classes, cls, offers, waiting: cls ? projects.waiting([cls.id]) : [], counts, classProgram }));
});
app.post('/teacher/classes/:id/site', teacher, (req, res) => {
  const cls = myClassOf(req, req.params.id);
  if (!cls) return res.status(403).send('Not allowed');
  const site = projects.catalogue().siteById[req.body.site] ? req.body.site : null;
  db.prepare('UPDATE classes SET site = ? WHERE id = ?').run(site, cls.id);
  res.flash('ok', site ? `${cls.name} is set to ${projects.catalogue().siteById[site].name}.` : 'Site cleared.');
  res.redirect(`/teacher/projects?class=${cls.id}`);
});
app.post('/teacher/projects/offer', teacher, (req, res) => {
  const cls = myClassOf(req, req.body.class_id);
  const p = projects.getProject(req.body.project_id);
  if (!cls || !p) return res.status(403).send('Not allowed');
  const trackId = (p.tracks || []).includes(req.body.track) ? req.body.track : null;
  if (!trackId) { res.flash('error', 'Choose what the project will be assessed for.'); return res.redirect(`/teacher/projects?class=${cls.id}`); }
  projects.addOffer(cls.id, p.id, trackId, req.user.id);
  res.flash('ok', `${p.title} offered to ${cls.name}.`);
  res.redirect(`/teacher/projects?class=${cls.id}`);
});
app.post('/teacher/projects/offer/:id/remove', teacher, (req, res) => {
  const o = projects.offer(req.params.id);
  if (!o || !myClassOf(req, o.class_id)) return res.status(403).send('Not allowed');
  if (projects.workCount(o.id)) { res.flash('error', 'Students have started this project, so it can’t be removed. Their work would be lost.'); return res.redirect(`/teacher/projects?class=${o.class_id}`); }
  projects.removeOffer(o.id);
  for (const u of projects.orphanUploads()) uploads.remove(u);
  res.flash('ok', 'Project removed.');
  res.redirect(`/teacher/projects?class=${o.class_id}`);
});
app.get('/teacher/projects/offer/:id', teacher, (req, res) => {
  const o = projects.offer(req.params.id);
  if (!o || !myClassOf(req, o.class_id)) return res.status(404).send('Not found');
  const members = projects.membersOf(o.id);
  const workByUser = Object.fromEntries(members.map((m) => [m.id, projects.workFor(m.id, o.id)]));
  send(res, teacherOfferPage(req, { o, cls: classOf(o.class_id), members, workByUser }));
});
app.get('/teacher/projects/offer/:id/student/:uid', teacher, (req, res) => {
  const o = projects.offer(req.params.id);
  const student = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'student'").get(Number(req.params.uid));
  if (!o || !myClassOf(req, o.class_id) || !student || !projects.isMember(student.id, o.id) || !canSee(req.user, student.id)) return res.status(404).send('Not found');
  const filesByStage = Object.fromEntries(projects.stageIds().map((st) => [st, uploads.listFor(student.id, projects.UPLOAD_KEY(o.id, st))]));
  send(res, teacherWorkPage(req, { o, student, work: projects.workFor(student.id, o.id), logs: projects.logsFor(student.id, o.id), filesByStage }));
});
app.post('/teacher/projects/review', teacher, (req, res) => {
  const o = projects.offer(req.body.offer_id);
  const uid = Number(req.body.user_id);
  if (!o || !myClassOf(req, o.class_id) || !canSee(req.user, uid) || !projects.stageIds().includes(req.body.stage)) return res.status(403).send('Not allowed');
  const approve = req.body.action === 'approve';
  const done = projects.review(uid, o.id, req.body.stage, { approve, comment: String(req.body.comment || '').trim().slice(0, 1000), teacherId: req.user.id });
  if (!done) res.flash('error', approve ? 'Only a stage the student has sent in can be signed off.' : 'This stage hasn’t been sent in yet.');
  else res.flash('ok', approve ? 'Stage signed off.' : 'Sent back to the student.');
  res.redirect(`/teacher/projects/offer/${o.id}/student/${uid}#${req.body.stage}`);
});

const admin = requireRole('admin');

app.get('/admin', admin, (req, res) => {
  const users = db.prepare('SELECT * FROM users ORDER BY role, name').all();
  const classes = db.prepare('SELECT c.*, (SELECT COUNT(*) FROM users u WHERE u.class_id = c.id) students FROM classes c ORDER BY name').all()
    .map((c) => ({ ...c, teacherIds: db.prepare('SELECT user_id FROM class_teachers WHERE class_id = ?').all(c.id).map((r) => r.user_id) }));
  const settings = { require_signoff: getSetting('require_signoff'), quiz_pass_percent: getSetting('quiz_pass_percent'), skip_unwritten: getSetting('skip_unwritten'), voice_gender: getSetting('voice_gender') || 'any', warmup_on_login: getSetting('warmup_on_login') };
  send(res, adminPage(req, { users, classes, settings, roleFilter: req.query.role, demo: { exists: demoExists(), users: DEMO_USERS, classes: DEMO_CLASSES } }));
});

function addUser({ name, username, password, role = 'student', class_id = null, reading_level = 'core', program = 'f10' }) {
  db.prepare('INSERT INTO users (name, username, password_hash, role, class_id, must_change_pw, reading_level, program) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
    .run(name.trim(), username.trim().toLowerCase(), hashPassword(password), role, class_id || null, reading_level, program);
}

// Demo accounts for showing colleagues the projects and WRS/PDS courses (see src/demo.js).
app.post('/admin/demo', admin, (req, res) => {
  try { setupDemo(String(req.body.password || '')); res.flash('ok', 'Demo accounts are ready. Log in as demo-teacher to try them.'); }
  catch (e) { res.flash('error', e.message); }
  res.redirect('/admin#demo');
});
app.post('/admin/demo/remove', admin, (req, res) => {
  removeDemo();
  res.flash('ok', 'Demo accounts and classes removed.');
  res.redirect('/admin#demo');
});

app.post('/admin/users', admin, (req, res) => {
  const { name, username, password, role, class_id } = req.body;
  if (!['student', 'teacher', 'admin'].includes(role)) return res.status(400).send('Bad role');
  const reading_level = normalizeLevel(req.body.reading_level) || 'core';
  const program = normalizeProgram(req.body.program) || 'f10';
  try { addUser({ name, username, password, role, class_id: class_id ? Number(class_id) : null, reading_level, program }); res.flash('ok', `Added ${name}.`); }
  catch { res.flash('error', `Username “${username}” is already taken.`); }
  res.redirect('/admin');
});

app.post('/admin/bulk', admin, (req, res) => {
  let added = 0; const problems = [];
  for (const line of String(req.body.csv || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [name, username, password, className, levelText, programText] = line.split(',').map((x) => (x || '').trim());
    const reading_level = normalizeLevel(levelText);
    const program = normalizeProgram(programText);
    if (!name || !username || !password || !reading_level || !program) { problems.push(line); continue; }
    let classId = null;
    if (className) {
      db.prepare('INSERT OR IGNORE INTO classes (name) VALUES (?)').run(className);
      classId = db.prepare('SELECT id FROM classes WHERE name = ?').get(className).id;
    }
    try { addUser({ name, username, password, class_id: classId, reading_level, program }); added++; } catch { problems.push(line); }
  }
  res.flash(problems.length ? 'error' : 'ok', `Added ${added} student${added === 1 ? '' : 's'}.${problems.length ? ` Skipped ${problems.length} line(s): ${problems.map((l) => `“${l}”`).join(', ')} (missing info, unknown reading level or program, or username taken).` : ''}`);
  res.redirect('/admin');
});

app.post('/admin/classes', admin, (req, res) => {
  try { db.prepare('INSERT INTO classes (name) VALUES (?)').run(String(req.body.name).trim()); } catch { res.flash('error', 'That class already exists.'); }
  res.redirect('/admin');
});

app.post('/admin/classes/:id/teachers', admin, (req, res) => {
  const ids = [].concat(req.body.user_id || []).map(Number);
  db.prepare('DELETE FROM class_teachers WHERE class_id = ?').run(Number(req.params.id));
  for (const id of ids) db.prepare('INSERT INTO class_teachers (class_id, user_id) VALUES (?, ?)').run(Number(req.params.id), id);
  res.flash('ok', 'Teachers saved.');
  res.redirect('/admin');
});

app.post('/admin/users/:id/class', admin, (req, res) => {
  db.prepare('UPDATE users SET class_id = ? WHERE id = ?').run(req.body.class_id ? Number(req.body.class_id) : null, Number(req.params.id));
  res.redirect(req.get('referer') || '/admin');
});

app.post('/admin/users/:id/program', admin, (req, res) => {
  const program = normalizeProgram(req.body.program);
  if (program) db.prepare('UPDATE users SET program = ? WHERE id = ?').run(program, Number(req.params.id));
  res.redirect(req.get('referer') || '/admin');
});

app.post('/admin/users/:id/level', admin, (req, res) => {
  const level = normalizeLevel(req.body.reading_level);
  if (level) db.prepare('UPDATE users SET reading_level = ? WHERE id = ?').run(level, Number(req.params.id));
  res.redirect(req.get('referer') || '/admin');
});

app.post('/admin/users/:id/password', admin, (req, res) => {
  db.prepare('UPDATE users SET password_hash = ?, must_change_pw = 1 WHERE id = ?').run(hashPassword(req.body.password), Number(req.params.id));
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(Number(req.params.id));
  res.flash('ok', 'Password reset. They’ll choose a new one when they log in.');
  res.redirect('/admin');
});

app.post('/admin/users/:id/delete', admin, (req, res) => {
  if (Number(req.params.id) !== req.user.id) {
    uploads.removeAllFor(Number(req.params.id)); // their files on disk go too
    db.prepare('DELETE FROM users WHERE id = ?').run(Number(req.params.id));
  }
  res.redirect('/admin');
});

app.post('/admin/settings', admin, (req, res) => {
  setSetting('require_signoff', req.body.require_signoff ? '1' : '0');
  setSetting('skip_unwritten', req.body.skip_unwritten ? '1' : '0');
  setSetting('warmup_on_login', req.body.warmup_on_login ? '1' : '0');
  if (['any', 'female', 'male'].includes(req.body.voice_gender)) setSetting('voice_gender', req.body.voice_gender);
  setSetting('quiz_pass_percent', Math.max(0, Math.min(100, Number(req.body.quiz_pass_percent) || 60)));
  res.flash('ok', 'Settings saved.');
  res.redirect('/admin');
});

app.use((req, res) => res.status(404).type('html').send(`<p style="font-family:sans-serif;padding:2rem">Page not found. <a href="/">Go home</a></p>`));

// First run: make sure there's an admin. A public site never gets the default password.
const hosted = process.env.NODE_ENV === 'production' || !!process.env.RAILWAY_ENVIRONMENT_NAME;
if (!db.prepare("SELECT 1 FROM users WHERE role = 'admin'").get()) {
  if (hosted && !process.env.ADMIN_PASSWORD) {
    console.error('\nFirst run on a hosted site: set the ADMIN_PASSWORD variable (the first admin\'s password), then redeploy.\n');
    process.exit(1);
  }
  addUser({ name: 'Admin', username: 'admin', password: process.env.ADMIN_PASSWORD || 'changeme', role: 'admin' });
  console.log('Created admin account: admin / ' + (process.env.ADMIN_PASSWORD ? '(ADMIN_PASSWORD)' : 'changeme'));
}
PROGRAM_IDS.forEach((p) => content(p)); // fail fast on bad content

const port = Number(process.env.PORT || 3000);
const { version } = JSON.parse(readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
app.listen(port, (err) => {
  if (err?.code === 'EADDRINUSE') {
    console.error(`\nCan't start: port ${port} is already in use. Another copy of Level Up (maybe an older version)`);
    console.error('is probably still running in another PowerShell/Terminal window. Press Ctrl + C in that window');
    console.error(`(or close it), then run "npm start" here again. Or use a different port: $env:PORT=${port + 1}; npm start\n`);
    process.exit(1);
  }
  if (err) { console.error(err); process.exit(1); }
  console.log(`Level Up v${version} running on http://localhost:${port}  (programs: ${PROGRAM_IDS.map((p) => PROGRAMS[p].short).join(', ')})`);
  console.log('Leave this window open while you use the app. Press Ctrl + C to stop it.');
});
