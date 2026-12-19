// Demo accounts for showing colleagues the community projects and the VCE VM Work Related Skills and
// Personal Development Skills courses. An admin creates (or resets) them from the Accounts page, with a
// password they choose; `npm run demo -- <password>` does the same locally.
//
// Everything lives in two demo classes taught by one demo teacher, so it never mixes with real classes.
// Resetting deletes the demo accounts and classes (and their work and files) and builds them again.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from './html.js';
import { db } from './db.js';
import { hashPassword } from './auth.js';
import { STEPS, syncBadges, courseFor, getSkill } from './content.js';
import * as uploads from './uploads.js';
import { UPLOAD_KEY, addOffer, join, orphanUploads } from './projects.js';

export const DEMO_CLASSES = [
  { key: 'y11', name: 'Demo · Year 11 VM (Seymour)', site: 'seymour' },
  { key: 'y12', name: 'Demo · Year 12 VM (Wodonga)', site: 'wodonga' },
];
// What each account is for, in the order the guide uses them.
export const DEMO_USERS = [
  { username: 'demo-teacher', name: 'Demo Teacher', role: 'teacher', about: 'Teacher of both demo classes: sign-off queue, projects, curriculum map.' },
  { username: 'demo-jordan', name: 'Jordan (demo)', cls: 'y12', program: 'vm34', about: 'Year 12. Project under way (plan signed off, activity log and photo). A WRS course waiting for sign-off.' },
  { username: 'demo-mia', name: 'Mia (demo)', cls: 'y12', program: 'vm34', about: 'Year 12. Project plan waiting for sign-off.' },
  { username: 'demo-kai', name: 'Kai (demo)', cls: 'y12', program: 'vm34', level: 'support', about: 'Year 12. Project plan sent back with a comment. Reads at the Foundation level.' },
  { username: 'demo-liam', name: 'Liam (demo)', cls: 'y11', program: 'vm12', about: 'Year 11. Project “Do it” stage waiting for sign-off. Finished and waiting WRS/PDS courses.' },
  { username: 'demo-try12', name: 'Taylor (demo)', cls: 'y12', program: 'vm34', about: 'Year 12, fresh start: choose a project and try any course yourself.' },
  { username: 'demo-try11', name: 'Riley (demo)', cls: 'y11', program: 'vm12', about: 'Year 11, fresh start: choose a project and try any course yourself.' },
];
const DEMO_NAMES = new Set(DEMO_USERS.map((u) => u.username));
export const isDemoUser = (user) => !!user && DEMO_NAMES.has(user.username);
export const demoExists = () => !!db.prepare('SELECT 1 FROM users WHERE username = ?').get('demo-teacher');

const img = (name) => readFileSync(path.join(ROOT_DIR, 'content', 'demo', name));
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().replace('T', ' ').slice(0, 19);
const day = (n) => daysAgo(n).slice(0, 10);

export function removeDemo() {
  for (const u of db.prepare(`SELECT id FROM users WHERE username IN (${DEMO_USERS.map(() => '?').join(',')})`).all(...DEMO_NAMES)) {
    uploads.removeAllFor(u.id);
    db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
  }
  for (const c of DEMO_CLASSES) db.prepare('DELETE FROM classes WHERE name = ?').run(c.name);
  for (const u of orphanUploads()) uploads.remove(u);
}

export function setupDemo(password) {
  if (!password || String(password).length < 8) throw new Error('Choose a demo password of 8 characters or more.');
  removeDemo();
  const hash = hashPassword(String(password));
  const cls = {};
  for (const c of DEMO_CLASSES) {
    cls[c.key] = Number(db.prepare('INSERT INTO classes (name, site) VALUES (?, ?)').run(c.name, c.site).lastInsertRowid);
  }
  const id = {};
  for (const u of DEMO_USERS) {
    id[u.username] = Number(db.prepare(`INSERT INTO users (name, username, password_hash, role, class_id, must_change_pw, reading_level, program, all_open)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`).run(u.name, u.username, hash, u.role || 'student', u.cls ? cls[u.cls] : null,
      u.level || 'core', u.program || 'f10', u.role === 'teacher' ? 0 : 1).lastInsertRowid);
  }
  const teacher = id['demo-teacher'];
  for (const c of Object.values(cls)) db.prepare('INSERT INTO class_teachers (class_id, user_id) VALUES (?, ?)').run(c, teacher);

  // ---------- Mini courses (WRS and PDS) ----------
  const allSteps = JSON.stringify(STEPS.map((s) => s.id));
  const course = (user, skillId, status, { daysBack = 3, choice = null, reflection = null, rubric = null } = {}) => {
    const skill = getSkill(skillId);
    const n = courseFor(skill, 'core').quiz.questions.length;
    db.prepare(`INSERT INTO progress (user_id, skill_id, status, steps, quiz_best, quiz_total, reflection, level_up, choice, rubric,
        signed_off_by, started_at, submitted_at, completed_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`)
      .run(id[user], skillId, status, status === 'started' ? JSON.stringify(['brief', 'watch', 'read']) : allSteps,
        status === 'started' ? null : n - 1, status === 'started' ? null : n, reflection, choice, rubric ? JSON.stringify(rubric) : null,
        status === 'complete' ? teacher : null, daysAgo(daysBack + 4), status === 'started' ? null : daysAgo(daysBack),
        status === 'complete' ? daysAgo(daysBack - 1) : null, daysAgo(daysBack));
  };
  course('demo-jordan', 'vm-healthy-workplace', 'complete', { daysBack: 12, choice: 'My part-time job', reflection: 'Our café skips breaks on weekends. I suggested putting breaks on the roster.', rubric: [2, 2, 1] });
  course('demo-jordan', 'vm-fair-go-at-work', 'submitted', { daysBack: 1, choice: 'Fast food or café', reflection: 'I didn’t know fair feedback isn’t bullying. My guide has the steps to speak up.' });
  uploads.saveFile(id['demo-jordan'], 'vm-fair-go-at-work', img('speakup.jpg'), 'speak-up-guide.jpg');
  course('demo-mia', 'vm-healthy-workplace', 'complete', { daysBack: 9, choice: 'A sports club or volunteer group', reflection: 'Netball club: good teamwork, but new players aren’t welcomed.', rubric: [1, 2, 2] });
  course('demo-mia', 'vm-build-your-portfolio', 'started', { daysBack: 1 });
  course('demo-kai', 'vm-reach-out', 'complete', { daysBack: 6, choice: 'A teammate or club mate', reflection: 'Asking was easier when we were walking, not face to face.', rubric: [2, 1, 1] });
  course('demo-liam', 'vm-who-am-i', 'complete', { daysBack: 10, choice: 'Self-regulation: staying calm', reflection: 'Naming the feeling made it smaller. I snapped once at work, so next time I’ll pause first.', rubric: [2, 2, 2] });
  course('demo-liam', 'vm-jobs-on-the-rise', 'submitted', { daysBack: 2, choice: 'Building and construction', reflection: 'There are more building jobs near Seymour than I thought.' });
  course('demo-liam', 'vm-skills-that-travel', 'started', { daysBack: 1 });
  for (const u of Object.values(id)) syncBadges(u);

  // ---------- Community projects ----------
  const offerId = (classKey, projectId, trackId) => {
    addOffer(cls[classKey], projectId, trackId, teacher);
    return db.prepare('SELECT id FROM project_offers WHERE class_id = ? AND project_id = ?').get(cls[classKey], projectId).id;
  };
  const plantathon = offerId('y12', 'wod-plantathon', 'pds4');
  offerId('y12', 'wod-headspace', 'pds3');
  const harvest = offerId('y11', 'sey-harvest-hub', 'pds2');
  offerId('y11', 'sey-salvos-meal', 'pds1');

  const work = (user, offer, stage, status, answers, { daysBack = 2, comment = null } = {}) => db.prepare(`INSERT INTO project_work
      (user_id, offer_id, stage, status, answers, teacher_comment, submitted_at, approved_at, approved_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id[user], offer, stage, status, JSON.stringify(answers), comment,
      status === 'started' && !comment ? null : daysAgo(daysBack), status === 'approved' ? daysAgo(daysBack - 1) : null,
      status === 'approved' ? teacher : null, daysAgo(daysBack));
  const log = (user, offer, n, minutes, text) => db.prepare('INSERT INTO project_logs (user_id, offer_id, day, minutes, text) VALUES (?, ?, ?, ?, ?)')
    .run(id[user], offer, day(n), minutes, text);

  const plantPlan = {
    issue: 'Weeds and rubbish along our local creeks mean fewer native plants and animals. The Wodonga Urban Landcare Network coordinates the Plantathon, a planting event for young people.',
    objective: 'Our team plants at least 50 native plants and fills 3 bags of rubbish at the Plantathon.',
    partner: 'Wodonga Urban Landcare Network. Ms Demo will email them with us, then we’ll ring to confirm.',
    roles: 'Jordan: contact and sign-in sheet. Sam: tools and gloves. Priya: photos and tally.',
    timeline: 'Week 1: contact. Week 2: safety briefing. Week 3: planting day. Week 4: tally and thank-you email.',
    resources: 'Gloves, water, hats, closed shoes. Lift from Sam’s dad. School permission form.',
    risks: 'Hot day: start early, bring water. Rain: next planting day. Sharp rubbish: use tongs, tell an adult.',
    evidence: 'Before and after photos, our tally sheet, a message from the Landcare group.',
  };
  join(id['demo-jordan'], plantathon, 'Sam and Priya');
  work('demo-jordan', plantathon, 'plan', 'approved', plantPlan, { daysBack: 14, comment: 'Great plan. Clear goal and a real plan B.' });
  work('demo-jordan', plantathon, 'do', 'started', { changes: 'We went on Sunday instead of Saturday because of rain. We planted more than we planned.' }, { daysBack: 1 });
  log('demo-jordan', plantathon, 10, 30, 'Rang the Landcare coordinator with Ms Demo. Booked us in for the planting day.');
  log('demo-jordan', plantathon, 6, 45, 'Safety briefing at school. Packed gloves, water and tongs.');
  log('demo-jordan', plantathon, 3, 180, 'Plantathon day. 67 plants in and 3 bags of rubbish. Did the tally.');
  uploads.saveFile(id['demo-jordan'], UPLOAD_KEY(plantathon, 'do'), img('tally.jpg'), 'planting-tally.jpg');

  join(id['demo-mia'], plantathon, '');
  work('demo-mia', plantathon, 'plan', 'submitted', {
    ...plantPlan,
    objective: 'Get 10 students from our year to come to the Plantathon, and plant 40 plants.',
    roles: 'Just me: I’ll make a poster and a sign-up sheet.',
    evidence: 'Sign-up sheet, photos, number of plants.',
  }, { daysBack: 1 });

  join(id['demo-kai'], plantathon, '');
  work('demo-kai', plantathon, 'plan', 'started', {
    issue: 'Rubbish in the creek.', objective: 'Pick up rubbish.', partner: '', roles: '', timeline: 'Soon', resources: '', risks: '', evidence: 'Photos',
  }, { daysBack: 2, comment: 'Good start, Kai. Add who you’ll contact, a date, and how many bags you’re aiming for. Then send it back in.' });

  join(id['demo-liam'], harvest, 'Ava');
  work('demo-liam', harvest, 'plan', 'approved', {
    issue: 'Some families in Seymour struggle to afford food. The Community House runs Harvest Hub, a free food relief project, and needs volunteers.',
    objective: 'Help pack food boxes for 5 Thursday sessions, and count how many boxes we pack.',
    partner: 'Seymour & District Community House. We’ll email with Ms Demo and visit for a safety talk.',
    roles: 'Liam: packing and counting. Ava: setting up and talking to volunteers.',
    timeline: 'Weeks 1–2: contact and safety talk. Weeks 3–7: Thursdays 2–4 pm. Week 8: feedback.',
    resources: 'Closed shoes, apron, bus money.', risks: 'Bus late: Mum drives. Heavy boxes: lift with two.', evidence: 'Box count, photos of our plan, feedback from the coordinator.',
  }, { daysBack: 20, comment: 'Signed off. Ask them what they need most.' });
  work('demo-liam', harvest, 'do', 'submitted', { changes: 'We switched to unpacking deliveries in week 4, because that’s what they needed most.' }, { daysBack: 1 });
  log('demo-liam', harvest, 16, 120, 'Safety talk and tour at the Community House. Met the coordinator.');
  log('demo-liam', harvest, 9, 120, 'Packed 18 boxes with Ava.');
  log('demo-liam', harvest, 2, 120, 'Unpacked a food delivery and sorted the shelves.');
  uploads.saveFile(id['demo-liam'], UPLOAD_KEY(harvest, 'plan'), img('timeline.jpg'), 'our-plan.jpg');

  return { teacher: 'demo-teacher', users: DEMO_USERS.map((u) => u.username) };
}
