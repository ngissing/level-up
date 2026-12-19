import { html, icon, md, mdInline, raw, mdLines } from '../html.js';
import { uploadList } from './uploads.js';
import { listFor as uploadsFor } from '../uploads.js';
import { page, sticker, vcChip, empty, initials, levelTag } from './layout.js';
import { LEVELS, LEVEL_IDS, levelInfo } from '../levels.js';
import { content, skillList, getSkill, skillState, doneSet, coverage, STEPS, courseFor, vcFor, evidenceFor } from '../content.js';
import { catalogue as projectCatalogue } from '../projects.js';
import { PROGRAMS, PROGRAM_IDS, familyOf } from '../programs.js';
import { curriculumGrid } from './student.js';
import { diagram } from './diagrams.js';
import { rubricTable, RUBRIC_COLS } from './workbook.js';
import { readingLogList } from './extras.js';

const DOT = { complete: 'Done', submitted: 'Waiting for sign-off', started: 'In progress', open: 'Unlocked', soon: 'Unlocked (course not built yet)', locked: 'Locked' };

// Tabs to switch program, and a big banner saying which curriculum you're looking at.
export function programSwitch(program, pathname, { query = {}, counts = null } = {}) {
  const qs = (p) => new URLSearchParams({ ...query, program: p }).toString();
  const P = PROGRAMS[program];
  return html`<nav class="prog-switch" aria-label="Program">
    ${PROGRAM_IDS.map((p) => html`<a href="${pathname}?${qs(p)}" class="prog-tab fam-${familyOf(p)} ${p === program ? 'on' : ''}" ${p === program ? raw('aria-current="page"') : ''} title="${PROGRAMS[p].name}${counts ? ` · ${counts[p]} student${counts[p] === 1 ? '' : 's'}` : ''}">
      ${icon(PROGRAMS[p].icon)} <span>${PROGRAMS[p].tab}</span>${counts ? html`<small class="prog-count" aria-label="${counts[p]} students">${icon('lucide:users')}${counts[p]}</small>` : ''}</a>`)}
  </nav>
  <div class="prog-banner fam-${familyOf(program)}" role="note">
    ${icon(P.icon, 'prog-banner-ico')}
    <div><span class="kicker">You’re looking at</span><strong>${P.name}</strong><small>${P.curriculumName}</small></div>
  </div>`;
}

function classFilter(classes, current, action, program) {
  if (!classes.length) return '';
  return html`<form class="filter" method="get" action="${action}">
    <input type="hidden" name="program" value="${program || 'f10'}">
    <label>${icon('lucide:users')} Class
      <select name="class" onchange="this.form.submit()">
        <option value="">All my students</option>
        ${classes.map((c) => html`<option value="${c.id}" ${String(current) === String(c.id) ? raw('selected') : ''}>${c.name}</option>`)}
      </select></label></form>`;
}

// A student's uploaded work for one skill (photos show as thumbnails; tap to open full size).
function workBlock(userId, skillId, { empty = '', compact = false } = {}) {
  const list = uploadsFor(userId, skillId);
  if (!list.length) return empty ? html`<p class="q-meta muted">${icon('lucide:paperclip')} ${empty}</p>` : '';
  return html`<div class="up-teacher ${compact ? 'compact' : ''}">${compact ? '' : html`<h4>${icon('lucide:paperclip')} Their work (${list.length})</h4>`}${uploadList(list)}</div>`;
}

export function dashboardPage(req, { students, queue, classes, classId, progressByUser, weekCount, program = 'f10', counts, projectWaiting = 0 }) {
  const skills = skillList(program);
  const body = html`<section class="page-head row">
    <div><p class="eyebrow">Teacher dashboard</p><h1>G’day, ${req.user.name.split(' ')[0]}</h1></div>
    ${classFilter(classes, classId, '/teacher', program)}
  </section>
  ${programSwitch(program, '/teacher', { query: classId ? { class: classId } : {}, counts })}

  <div class="tiles">
    <div class="tile">${icon('lucide:users')}<b>${students.length}</b><span>students</span></div>
    <div class="tile hot">${icon('lucide:hourglass')}<b>${queue.length}</b><span>waiting for sign-off</span></div>
    <div class="tile">${icon('lucide:circle-check-big')}<b>${weekCount}</b><span>skills finished this week</span></div>
    <div class="tile">${icon('lucide:library')}<b>${skills.filter((s) => s.ready).length}/${skills.length}</b><span>mini courses built</span></div>
    ${projectWaiting ? html`<a class="tile hot" href="/teacher/projects">${icon('lucide:map-pin')}<b>${projectWaiting}</b><span>project stage${projectWaiting === 1 ? '' : 's'} to sign off</span></a>` : ''}
  </div>

  <h2 class="section-title">${icon('lucide:inbox')} Sign-off queue</h2>
  ${queue.length ? html`<div class="queue">${queue.map((q) => {
    const s = getSkill(q.skill_id);
    return html`<article class="q-card" style="--zone:${s.zoneObj.color};--zone-ink:${s.zoneObj.ink}">
      <header>${sticker(s.icon, { color: s.zoneObj.color, ink: s.zoneObj.ink, size: 'sm' })}
        <div><b><a href="/teacher/student/${q.user_id}">${q.name}</a></b><span>${s.title}</span></div>
        <small>${q.submitted_at?.slice(0, 16).replace('T', ' ')}</small></header>
      <p class="q-meta">${icon('lucide:circle-help')} Quick check: <b>${q.quiz_best}/${q.quiz_total}</b> ${q.level_up ? html`<span class="lvl-chip">${icon('lucide:star')} says Level Up done</span>` : ''}</p>
      ${q.choice ? html`<p class="q-meta">${icon('lucide:hand')} Their pick: <b>${q.choice}</b></p>` : ''}
      <blockquote>${q.reflection || '—'}</blockquote>
      ${workBlock(q.user_id, q.skill_id, { empty: 'No photos or files sent. Check their workbook.' })}
      <form method="post" action="/teacher/signoff">
        <input type="hidden" name="user_id" value="${q.user_id}"><input type="hidden" name="skill_id" value="${q.skill_id}">
        ${rubricPicker(s)}
        <label class="check"><input type="checkbox" name="level_up" value="1" ${q.level_up ? raw('checked') : ''}><span>Level Up work confirmed (counts extension VC)</span></label>
        <textarea name="comment" rows="2" placeholder="Comment for the student (optional)"></textarea>
        <div class="btn-row">
          <button class="btn btn-zone" name="action" value="approve">${icon('lucide:badge-check')} Sign off</button>
          <button class="btn btn-ghost" name="action" value="return">${icon('lucide:undo-2')} Send back</button>
        </div>
      </form>
    </article>`;
  })}</div>` : empty('Nothing waiting. Nice.', 'lucide:coffee')}

  <h2 class="section-title">${icon('lucide:grid-3x3')} Class progress</h2>
  ${students.length ? html`<div class="grid-wrap"><table class="progress-grid">
    <thead><tr><th>Student</th>${skills.map((s) => html`<th title="${s.title}" style="--zone:${s.zoneObj.color};--zone-ink:${s.zoneObj.ink}"><span>${icon(s.icon)}</span></th>`)}<th>Done</th></tr></thead>
    <tbody>${students.map((st) => {
      const prog = progressByUser[st.id] || {};
      const done = doneSet(prog);
      return html`<tr><th><a href="/teacher/student/${st.id}"><span class="avatar sm">${initials(st.name)}</span>${st.name}${levelTag(st.reading_level, { short: true, program: st.program })}</a></th>
        ${skills.map((s) => { const state = skillState(s, prog, done); return html`<td><span class="dot dot-${state}" title="${s.title}: ${DOT[state]}" style="--zone:${s.zoneObj.color}"></span></td>`; })}
        <td><b>${done.size}</b></td></tr>`;
    })}</tbody></table></div>
    <p class="legend">${['complete', 'submitted', 'started', 'open', 'locked'].map((k) => html`<span><span class="dot dot-${k}" style="--zone:#4D7CFE"></span>${DOT[k]}</span>`)}
      <span>Reading level: ${LEVEL_IDS.map((l) => html`${LEVELS[l].symbol} ${LEVELS[l].label} `)}</span></p>`
    : empty(html`No ${PROGRAMS[program].name} students yet. <a href="/teacher/students">Add students to your class</a>, or move one into this program.`, 'lucide:user-plus')}`;
  return page(req, { title: 'Dashboard', body, active: '/teacher', wide: true, program });
}

// Optional rubric marking at sign-off: one tap per row. The student sees the marked rubric.
function rubricPicker(skill) {
  const rubric = courseFor(skill, 'core')?.show.rubric;
  if (!rubric) return '';
  return html`<details class="rubric-pick"><summary>${icon('lucide:ruler')} Mark the rubric <small>(optional — the student sees it)</small></summary>
    ${rubric.map((r, i) => html`<fieldset><legend>${r.skill}</legend>
      ${RUBRIC_COLS.map(([key, label], n) => html`<label title="${r[key]}"><input type="radio" name="r${i}" value="${n}"><span><b>${label}</b>${r[key]}</span></label>`)}
    </fieldset>`)}
    <p class="small muted"><a href="/teacher/skill/${skill.id}#good" target="_blank">See the model answer</a></p></details>`;
}

export function studentDetailPage(req, { student, progress, badges, warmups = null, reading = null }) {
  const program = student.program || 'f10';
  const done = doneSet(progress);
  const rows = skillList(program).map((s) => ({ s, st: skillState(s, progress, done), p: progress[s.id] }));
  const body = html`<section class="page-head row">
    <div><p class="eyebrow"><a href="/teacher">${icon('lucide:arrow-left')} Dashboard</a></p>
    <h1><span class="avatar lg">${initials(student.name)}</span> ${student.name}</h1>
    <p class="muted">${student.username} · ${student.class_name || 'No class'} · last login ${student.last_login?.slice(0, 10) || 'never'}</p>
    <p><span class="prog-tag fam-${familyOf(program)}">${icon(PROGRAMS[program].icon)} ${PROGRAMS[program].name}</span> ${levelTag(student.reading_level, { program })} <span class="muted small">Reading level — students don’t see this. Change it under <a href="/teacher/students#s${student.id}">Students</a>.</span>${student.all_open ? html` <span class="chip-skill chip-demo">${icon('lucide:lock-open')} Trial account: everything unlocked</span>` : ''}</p></div>
    <div class="tiles mini"><div class="tile">${icon('lucide:circle-check-big')}<b>${done.size}</b><span>skills</span></div><div class="tile">${icon('lucide:award')}<b>${badges.length}</b><span>badges</span></div></div>
  </section>

  <h2 class="section-title">${icon('lucide:graduation-cap')} ${PROGRAMS[program].name} evidence</h2>
  ${curriculumGrid(coverage(progress, student.reading_level, program, student.id), { program })}

  <h2 class="section-title">${icon('lucide:list')} Skills</h2>
  <table class="table">
    <thead><tr><th>Skill</th><th>Status</th><th>Steps</th><th>Quick check</th><th>Notes</th><th>Workbook</th><th></th></tr></thead>
    <tbody>${rows.filter((r) => r.st !== 'locked').map(({ s, st, p }) => html`<tr>
      <td><span class="mini-skill" style="--zone:${s.zoneObj.color};--zone-ink:${s.zoneObj.ink}">${icon(s.icon)} ${s.title}</span></td>
      <td><span class="status status-${st}">${DOT[st]}</span>${p?.level_up ? html` <span class="lvl-chip">${icon('lucide:star')}</span>` : ''}</td>
      <td>${p ? `${p.steps.length}/${STEPS.length}` : '—'}</td>
      <td>${p?.quiz_best != null ? `${p.quiz_best}/${p.quiz_total}` : '—'}</td>
      <td class="notes">${p?.choice ? html`<small>${icon('lucide:hand')} Pick: ${p.choice}</small><br>` : ''}${p?.reflection ? html`<em>“${p.reflection}”</em>` : ''}${p?.teacher_comment ? html`<br><small>You: ${p.teacher_comment}</small>` : ''}${p ? workBlock(student.id, s.id, { compact: true }) : ''}</td>
      <td>${s.ready ? html`<a class="btn btn-sm btn-ghost" href="/workbook/${s.id}?student=${student.id}" target="_blank" title="Printed at ${student.name.split(' ')[0]}’s reading level">${icon('lucide:printer')} Print</a>` : ''}</td>
      <td>${st !== 'complete' && st !== 'soon' ? html`<form method="post" action="/teacher/signoff">
          <input type="hidden" name="user_id" value="${student.id}"><input type="hidden" name="skill_id" value="${s.id}">
          <input type="hidden" name="paper" value="1">
          <button class="btn btn-sm btn-ghost" name="action" value="approve" title="Mark complete from the paper workbook">${icon('lucide:badge-check')} Sign off on paper</button></form>`
        : st === 'complete' ? html`<form method="post" action="/teacher/reopen" onsubmit="return confirm('Re-open this skill for the student?')">
          <input type="hidden" name="user_id" value="${student.id}"><input type="hidden" name="skill_id" value="${s.id}">
          <button class="btn btn-sm btn-ghost">${icon('lucide:rotate-ccw')} Re-open</button></form>` : ''}</td>
    </tr>`)}</tbody>
  </table>

  <div class="two-up">
    <section>
      <h2 class="section-title">${icon('lucide:flame')} Warm-ups <small>last 30 days</small></h2>
      ${warmups?.sessions ? html`<div class="panel">
        <p><b>${warmups.sessions}</b> warm-up${warmups.sessions === 1 ? '' : 's'} done · <b>${warmups.correct}/${warmups.asked}</b> remembered (${Math.round((warmups.correct / warmups.asked) * 100)}%)</p>
        ${warmups.bySkill.length ? html`<table class="table compact"><thead><tr><th>Skill</th><th>Remembered</th><th>Needs another look</th></tr></thead><tbody>
          ${warmups.bySkill.slice(0, 8).map((r) => html`<tr><td><span class="mini-skill" style="--zone:${r.skill.zoneObj.color};--zone-ink:${r.skill.zoneObj.ink}">${icon(r.skill.icon)} ${r.skill.title}</span></td><td>${r.correct}/${r.seen}</td><td>${r.shaky ? `${r.shaky} item${r.shaky === 1 ? '' : 's'}` : '—'}</td></tr>`)}
        </tbody></table>
        <p class="small muted">Weakest first. “Needs another look” counts questions and key words missed last time; they come back the next day.</p>` : ''}
      </div>` : empty('No warm-ups yet. They start the day after a student finishes their first skill.', 'lucide:flame')}
    </section>
    <section>
      <h2 class="section-title">${icon('lucide:book-open-text')} Reading log <small>${reading ? `${reading.stats.monthReads} this month · ${reading.stats.minutes} min in total` : ''}</small></h2>
      ${reading?.log.length ? html`<div class="panel">${readingLogList(reading.log.slice(0, 10))}</div>` : empty('Nothing logged yet. Students choose stories in the Reading Room, or add anything they read.', 'lucide:book-open')}
    </section>
  </div>`;
  return page(req, { title: student.name, body, active: '/teacher', wide: true, program });
}

export function skillsIndexPage(req, program = 'f10') {
  const c = content(program);
  const list = skillList(program);
  const tierName = (s) => (s.tier === 0 ? c.zones[c.baseZone].name : s.tier === 4 ? c.zones[c.crossZone].name : `tier ${s.tier}`);
  const body = html`<section class="page-head"><p class="eyebrow">Mini courses</p><h1>All skills <span class="hl">${list.filter((s) => s.ready).length} built · ${list.length} mapped</span></h1>
  <p class="lede">Each skill is a mini course: mission brief, explainer, readings and real cases, diagrams, a quick check and a printable workbook. Planned skills are mapped to the curriculum and waiting to be written.</p></section>
  ${programSwitch(program, '/teacher/skills')}
  ${c.map.zones.map((z) => html`<section class="ti-zone" style="--zone:${z.color};--zone-ink:${z.ink}">
    <h2 class="section-title">${sticker(z.icon, { color: z.color, ink: z.ink, size: 'sm' })} ${z.name}</h2>
    <div class="ti-grid">${list.filter((s) => s.zone === z.id).map((s) => html`<article class="ti-card ${s.ready ? 'ready' : 'planned'}">
      <header>${sticker(s.icon, { color: s.ready ? z.color : '#eee', ink: z.ink, size: 'sm' })}<div><b>${s.title}</b><small>${s.ready ? 'Ready' : 'Planned'} · ${tierName(s)}</small></div></header>
      <p>${s.literacy}</p>
      <div class="vc-list">${s.vc.core.map((id) => vcChip(c.vc[id]))}</div>
      ${s.ready ? html`<div class="btn-row">
        <a class="btn btn-sm btn-ink" href="/teacher/skill/${s.id}">${icon('lucide:presentation')} Teacher guide</a>
        <a class="btn btn-sm btn-ghost" href="/workbook/${s.id}" target="_blank">${icon('lucide:printer')} Workbook</a>
        <a class="btn btn-sm btn-ghost" href="/workbook/${s.id}?answers=1" target="_blank">${icon('lucide:key-round')} Answers</a>
      </div>` : ''}
    </article>`)}</div>
  </section>`)}`;
  return page(req, { title: 'Mini courses', body, active: '/teacher/skills', wide: true, program });
}

const printButtons = (skill, answers = false) => html`${LEVEL_IDS.map((l) => html`<a class="btn btn-sm ${answers ? 'btn-ghost' : 'btn-ink'}" href="/workbook/${skill.id}?level=${l}${answers ? '&answers=1' : ''}" target="_blank" title="${levelInfo(l, skill.program).years}">${icon(answers ? 'lucide:key-round' : 'lucide:printer')} ${LEVELS[l].symbol} ${LEVELS[l].label}</a>`)}`;

// Where a curriculum item sits: "Level 5 · Literacy › …" (F–10) or "Unit 1 · Outcome 1 · Key skill — …" (VM).
const vcWhere = (e) => (e.level != null ? `Level ${e.level} · ${e.strand} › ${e.substrand}` : `${e.study && e.study !== 'lit' ? `${e.studyName} · ` : ''}${e.strand} · ${e.kind} — ${e.substrand}`);

// The final task: model answer, rubric, student choice and the solo option (core version).
function goodSection(skill) {
  const sh = courseFor(skill, 'core').show;
  if (!sh.model && !sh.choices && !sh.solo) return '';
  return html`<section class="panel" id="good"><h2>${icon('lucide:medal')} The final task: what good looks like</h2>
    <p><b>Task:</b> ${sh.task}</p>
    ${sh.choices ? html`<h3>${icon('lucide:hand')} Student choice</h3><p>${sh.choices.prompt} Students pick on the first step of the course (or bring their own idea). You see their pick in the sign-off queue.</p>
      <ul>${sh.choices.options.map((o) => html`<li>${mdInline(o)}</li>`)}</ul>` : ''}
    ${sh.solo ? html`<h3>${icon('lucide:user')} Working alone</h3><p>${mdInline(sh.solo)}</p>` : ''}
    ${sh.model ? html`<h3>${icon('lucide:file-check')} Model: ${sh.model.kind}</h3>
      <div class="model"><div class="prose">${mdLines(sh.model.text)}</div></div>
      <p><b>Why it works:</b></p><ol>${sh.model.why.map((w) => html`<li>${mdInline(w)}</li>`)}</ol>
      <p class="small muted">Read the model together before students start, and ask what makes it work. It is printed in the workbook as “What good looks like”, at each student’s reading level. This is the Core version.</p>` : ''}
    ${sh.rubric ? html`<h3>${icon('lucide:ruler')} Rubric</h3><div class="rubric-wrap">${rubricTable(sh.rubric)}</div>
      <p class="small muted">You can mark this with one tap per row when you sign off. Students see which box you chose.</p>` : ''}
  </section>`;
}

export function teacherGuidePage(req, skill) {
  const c = content(skill.program);
  const t = courseFor(skill, 'core').teacher;
  const lookFors = skill.course.teacher.lookFors; // unresolved: shows every level
  const levelNotes = skill.course.teacher.levels; // unresolved: one note per level
  const z = skill.zoneObj;
  const body = html`<section class="skill-hero">
    <a class="crumb" href="/teacher/skills?program=${skill.program}">${icon('lucide:arrow-left')} Mini courses · ${PROGRAMS[skill.program].short}</a>
    <div class="skill-hero-grid">
      <div>${sticker(skill.icon, { color: '#fff', ink: z.ink, size: 'xl', cls: 'hero-sticker' })}<h1>${skill.title}</h1><p class="tagline">Teacher guide · ${skill.course.duration}</p></div>
      <aside class="hero-card">
        <p class="kicker">${icon('lucide:printer')} Workbook by reading level</p>
        <p class="btn-row">${printButtons(skill)}</p>
        <p class="kicker">${icon('lucide:key-round')} Answer copies</p>
        <p class="btn-row">${printButtons(skill, true)}</p>
        <p class="btn-row"><a class="btn btn-sm btn-ghost" href="/teacher/skill/${skill.id}/explainer" target="_blank">${icon('lucide:tv')} Explainer on the board</a></p>
        <p class="small muted">Tip: print a student’s own copy from their page on the dashboard. Workbooks show a small ${LEVELS.support.symbol} ${LEVELS.core.symbol} ${LEVELS.extend.symbol} in the footer so you can tell versions apart; it isn’t labelled for students.</p>
      </aside>
    </div>
  </section>
  <div class="guide">
    <section class="panel"><h2>Overview</h2>${md(t.overview)}
      <h3>Real-life skill</h3><p>${skill.realLife}</p>
      <h3>Literacy focus</h3><p>${skill.literacy}</p></section>

    <section class="panel"><h2>${icon('lucide:graduation-cap')} Curriculum links & what to look for</h2>
      ${c.studies.filter((st) => lookFors.some((l) => c.vc[l.vc]?.study === st.id) || st === c.studies[0] && !lookFors.length).map((st) => html`<p class="small muted">Official text: ${st.curriculum.source} <a href="${st.curriculum.url}" target="_blank" rel="noopener">Source</a>, copied ${st.curriculum.retrieved}.</p>`)}
      <table class="table"><thead><tr><th>Curriculum</th><th>Evidence to look for</th></tr></thead><tbody>
      ${lookFors.map((l) => { const e = c.vc[l.vc]; return html`<tr><td><b>${e.code}</b> <span class="muted small">${vcWhere(e)}</span><p class="small cd-text">${e.text}</p></td><td>${l.levels ? html`${l.levels.map((x) => levelTag(x, { program: skill.program }))} ` : html`<span class="lvl-chip">${icon('lucide:star')} Level Up</span> `}${l.evidence}</td></tr>`; })}
      </tbody></table>
      ${achievementLinks(skill, c)}</section>

    ${levelNotes ? html`<section class="panel"><h2>${icon('lucide:layers')} Reading levels</h2>
      <p>Each student gets the version that matches the reading level an admin has set for them. Students never see the level name.</p>
      <div class="levels-grid">${LEVEL_IDS.map((l) => { const v = vcFor(skill, l); return html`<div class="level-card rl-${l}">
        <h3>${LEVELS[l].symbol} ${LEVELS[l].label} <small>${levelInfo(l, skill.program).years}</small></h3>
        ${md(levelNotes[l] || '')}
        <p class="small"><b>Curriculum evidenced:</b></p><div class="vc-list">${v.core.map((id) => vcChip(c.vc[id]))}${l === 'extend' ? v.extend.map((id) => vcChip(c.vc[id], { extend: true })) : ''}</div>
      </div>`; })}</div></section>` : ''}

    ${t.realityCheck?.length ? html`<section class="panel reality"><h2>${icon('lucide:clipboard-check')} Classroom reality check</h2>
      <p class="small muted">What to know before you teach this: time, kit, sensitivities and what tends to go wrong.</p>
      <ul>${t.realityCheck.map((x) => html`<li>${mdInline(x)}</li>`)}</ul></section>` : ''}

    ${goodSection(skill)}

    <section class="panel"><h2>${icon('lucide:package')} Prep</h2><ul>${t.prep.map((p) => html`<li>${mdInline(p)}</li>`)}</ul>
      <h2>${icon('lucide:key')} Key teaching points</h2><ul class="keypoints">${t.keyPoints.map((p) => html`<li>${p}</li>`)}</ul></section>

    <section class="panel"><h2>${icon('lucide:calendar-days')} Lesson sequence</h2>
      ${t.lessons.map((l) => html`<div class="lesson"><h3>${l.title} <small>${l.minutes} min</small></h3><ol>${l.steps.map((s) => html`<li>${mdInline(s)}</li>`)}</ol></div>`)}</section>

    <section class="panel two-col">
      <div><h2>${icon('lucide:life-buoy')} Support</h2><ul>${t.differentiation.support.map((x) => html`<li>${x}</li>`)}</ul></div>
      <div><h2>${icon('lucide:star')} Extend (Level Up)</h2><ul>${t.differentiation.extend.map((x) => html`<li>${x}</li>`)}</ul></div>
    </section>

    <section class="panel"><h2>${icon('lucide:eye')} Diagrams</h2>${skill.course.diagrams.map((d) => html`<h3>${d.title}</h3>${diagram(d)}`)}</section>

    <section class="panel"><h2>${icon('lucide:key-round')} Answers</h2>${md(t.answers)}</section>

    <section class="panel"><h2>${icon('lucide:link')} Resources</h2><ul>${t.resources.map((r) => html`<li><a href="${r.url}" target="_blank" rel="noopener">${r.label}</a></li>`)}</ul></section>
  </div>`;
  return page(req, { title: `${skill.title} — teacher guide`, body, theme: z, active: '/teacher/skills', program: skill.program });
}

// VPC modules state "the student should be able to:" followed by the learning goals.
const goalList = (c, o) => (o.statement.endsWith(':')
  ? html`<ul>${c.curriculum.entries.filter((e) => e.focus === o.id && e.kind === PROGRAMS[c.program].kinds[0].kind).map((e) => html`<li>${e.text}</li>`)}</ul>` : '');

// Sentences of the achievement standard that draw on this skill's content descriptions.
function achievementLinks(skill, c) {
  const codes = new Set([...(skill.vc.support || []), ...skill.vc.core, ...skill.vc.extend]);
  if (c.curriculum.kind === 'study-design') {
    const outs = c.studies.flatMap((st) => st.curriculum.outcomes.filter((o) => [...codes].some((id) => c.vc[id]?.focus === o.id)).map((o) => ({ ...o, st })));
    const P = PROGRAMS[skill.program];
    return html`<details class="ach" open><summary>${icon('lucide:target')} ${P.part}s this skill gives evidence for</summary>
      <ul>${outs.map((o) => html`<li><b>${c.studies.length > 1 ? `${o.st.name}, ` : ''}Unit ${o.unit}, ${P.part} ${o.outcome} — ${o.title}:</b> ${o.statement}${o.st === c.studies[0] ? goalList(c, o) : ''}</li>`)}</ul>
      <p class="small muted">Satisfactory completion is a school judgement against the whole ${P.part.toLowerCase()}; this skill is one piece of evidence towards it.</p>
    </details>`;
  }
  const byLevel = {};
  for (const [lv, std] of Object.entries(c.curriculum.achievementStandards)) {
    for (const m of std.modes) for (const x of m.extracts) {
      const hit = x.codes.filter((k) => codes.has(k));
      if (hit.length) (byLevel[lv] ||= []).push({ mode: m.mode, text: x.text, hit });
    }
  }
  const levels = Object.keys(byLevel).sort((a, b) => Number(a) - Number(b));
  if (!levels.length) return '';
  return html`<details class="ach"><summary>${icon('lucide:target')} Achievement standard sentences this skill gives evidence for</summary>
    ${levels.map((lv) => html`<h4>Level ${lv}</h4><ul>${byLevel[lv].map((x) => html`<li><b>${x.mode}:</b> ${x.text} <span class="muted small">(${x.hit.join(', ')})</span></li>`)}</ul>`)}
  </details>`;
}

// ---------- Curriculum map ----------
// Calm, collapsible cards: one per outcome (VM) or sub-strand (F–10), with coverage
// meters in the header and each curriculum point listed with links to its mini courses.
function meter(n, total) {
  const pct = total ? Math.round((n / total) * 100) : 0;
  return html`<span class="cm-meter" title="${n} of ${total} linked"><i style="width:${pct}%"></i></span>`;
}

function chips(links) {
  return html`<div class="cm-chips">${links.map(({ s, kind }) => html`<a class="chip-skill chip-${kind}" href="${s.href || `/teacher/skill/${s.id}`}" style="--zone:${s.zoneObj.color};--zone-ink:${s.zoneObj.ink}" title="${kind === 'ext' ? 'Level Up work' : kind === 'sup' ? 'Foundation readers' : 'Every student'}">${icon(s.icon)} ${s.title}${kind === 'ext' ? ' ★' : ''}${kind === 'sup' ? ` ${LEVELS.support.symbol}` : ''}</a>`)}</div>`;
}

function cmItem(e, links, label, title = '', program = 'f10') {
  const url = `/teacher/where?program=${program}&id=${encodeURIComponent(e.id)}`;
  return html`<li class="cm-item ${links.length ? '' : 'gap'}">
    <span class="cm-code" title="${title}">${label}</span>
    <div><p>${e.text}</p>${links.length ? html`<div class="cm-links">${chips(links)}<a class="where-btn" href="${url}" data-where="${url}" title="Where exactly is this taught and assessed?">${icon('lucide:map-pin')} Where?</a></div>` : html`<span class="cm-none">Not linked yet</span>`}</div>
  </li>`;
}

const STEP_ICON = { watch: 'lucide:play', read: 'lucide:book-open', see: 'lucide:eye', check: 'lucide:circle-help', workbook: 'lucide:notebook-pen', show: 'lucide:send' };
const STEP_LABEL = { watch: 'Watch', read: 'Read', see: 'See it', check: 'Quick check', workbook: 'Workbook', show: 'Show it' };

// Where one curriculum point is taught and assessed, in every linked mini course (staff only).
export function whereContent(c, id) {
  const e = c.vc[id];
  if (!e) return html`<p>Unknown curriculum point.</p>`;
  const linked = skillList(c.program).flatMap((s) => (s.vc.core.includes(id) ? [{ s, kind: 'core' }]
    : (s.vc.support || []).includes(id) ? [{ s, kind: 'sup' }] : s.vc.extend.includes(id) ? [{ s, kind: 'ext' }] : []));
  // Community project tracks that assess this point, and at which stages.
  const { tracks, stages } = projectCatalogue();
  const projectTracks = Object.values(tracks).filter((t) => t.program === c.program)
    .map((t) => ({ ...t, stageNames: stages.filter((st) => (t.stages[st.id] || []).includes(id)).map((st) => st.title) }))
    .filter((t) => t.stageNames.length);
  const kindLabel = { core: 'Every student', sup: `${LEVELS.support.symbol} Foundation readers`, ext: '★ Level Up work' };
  const whereCell = (byLevel) => {
    const present = LEVEL_IDS.filter((l) => byLevel[l]);
    const same = present.length === LEVEL_IDS.length && present.every((l) => byLevel[l].where === byLevel[present[0]].where);
    if (same) return html`<span class="w-where">${byLevel[present[0]].where || '✓'}</span>`;
    return html`${present.map((l) => html`<span class="w-where" title="${LEVELS[l].label} version">${LEVELS[l].symbol} ${byLevel[l].where || '✓'}</span>`)}${present.length < LEVEL_IDS.length ? html`<small class="muted"> (not in ${LEVEL_IDS.filter((l) => !byLevel[l]).map((l) => LEVELS[l].symbol).join(' ')})</small>` : ''}`;
  };
  return html`<header class="w-head">
      <span class="w-code">${e.code}</span>
      <span class="muted small">${vcWhere(e)}</span>
      <p class="w-text">${e.text}</p>
    </header>
    ${linked.length ? linked.map(({ s, kind }) => {
      const ev = evidenceFor(s, id);
      const lvl = kind === 'sup' ? 'support' : 'core';
      return html`<section class="w-skill" style="--zone:${s.zoneObj.color};--zone-ink:${s.zoneObj.ink}">
        <h3>${sticker(s.icon, { color: s.zoneObj.color, ink: s.zoneObj.ink, size: 'sm' })} <span>${s.title}</span> <span class="chip-skill chip-${kind} chip-demo">${kindLabel[kind]}</span></h3>
        ${!s.ready ? html`<p class="muted small">This mini course hasn’t been written yet. It’s planned to give evidence for this point through: ${s.literacy}</p>` : html`
          ${ev.look.map((l) => html`<p class="w-look">${icon('lucide:eye')} <span><b>Look for:</b> ${l.evidence}</span></p>`)}
          ${ev.places.length ? html`<table class="w-table"><thead><tr><th>Step</th><th>What</th><th>Where (▲ ■ ● = reading-level versions)</th></tr></thead><tbody>
            ${ev.places.map((pl) => {
              const pageLevel = pl.byLevel[lvl] ? lvl : LEVEL_IDS.find((l) => pl.byLevel[l]);
              const href = pl.step === 'workbook' ? `/workbook/${s.id}?level=${pageLevel}#page-${pl.byLevel[pageLevel].page}` : `/skill/${s.id}?step=${pl.step}&level=${pageLevel}`;
              return html`<tr>
                <td><span class="w-step">${icon(STEP_ICON[pl.step])} ${STEP_LABEL[pl.step]}</span></td>
                <td><a href="${href}" target="_blank" rel="noopener"><b>${pl.title}</b></a>${pl.note ? html`<br><small class="muted">${pl.note}</small>` : ''}</td>
                <td>${whereCell(pl.byLevel)}</td></tr>`;
            })}</tbody></table>` : html`<p class="muted small">No specific parts of this course are tagged for this point yet.</p>`}`}
      </section>`;
    }) : projectTracks.length ? '' : html`<p class="muted">No mini course links to this point yet.</p>`}
    ${projectTracks.map((t) => html`<section class="w-skill" style="--zone:#7ad6c8;--zone-ink:#111">
      <h3>${sticker('lucide:map-pin', { color: '#7ad6c8', ink: '#111', size: 'sm' })} <span>Community projects: ${t.name}</span> <span class="chip-skill chip-core chip-demo">When offered on this track</span></h3>
      <p class="w-look">${icon('lucide:eye')} <span><b>Evidence:</b> the student’s ${t.stageNames.join(' and ')} stage${t.stageNames.length === 1 ? '' : 's'}, signed off by the teacher. <a href="/teacher/projects">Projects</a></span></p>
    </section>`)}`;
}

export function wherePage(req, c, id) {
  const body = html`<p class="eyebrow"><a href="/teacher/curriculum?program=${c.program}${c.vc[id]?.study && c.vc[id].study !== c.studies[0].id ? `&study=${c.vc[id].study}` : ''}#${c.vc[id]?.focus || ''}">${icon('lucide:arrow-left')} Curriculum map</a></p>
    <section class="panel where-panel">${whereContent(c, id)}</section>`;
  return page(req, { title: 'Where it’s taught', body, active: '/teacher/curriculum', program: c.program });
}

function cmapHeader(c, { linked, total, noun, legend, jump, study = c.studies[0] }) {
  const cur = study.curriculum;
  return html`${programSwitch(c.program, '/teacher/curriculum')}
  ${c.studies.length > 1 ? html`<nav class="pills study-tabs" aria-label="Study design">${c.studies.map((st) => html`<a href="/teacher/curriculum?program=${c.program}&study=${st.id}" class="${st === study ? 'on' : ''}">${st.name}</a>`)}</nav>` : ''}
  <section class="cmap-head">
    <div>
      <h1>Curriculum map${c.studies.length > 1 ? html` <span class="hl">${study.name}</span>` : ''}</h1>
      <p class="muted small">${cur.source} <a href="${cur.url}" target="_blank" rel="noopener">Source</a> · copied ${cur.retrieved}</p>
    </div>
    <div class="cmap-stat"><b>${linked}<span>/${total}</span></b><small>${noun} linked to a mini course or project</small>${meter(linked, total)}</div>
  </section>
  <div class="cmap-tools">
    <p class="cmap-legend">${legend}</p>
    <div class="btn-row"><button type="button" class="btn btn-sm btn-ghost" data-cards="open">${icon('lucide:chevrons-down-up')} Open all</button><button type="button" class="btn btn-sm btn-ghost" data-cards="close">${icon('lucide:chevrons-up-down')} Close all</button></div>
  </div>
  ${jump ? html`<nav class="cmap-jump" aria-label="Jump to">${jump}</nav>` : ''}
  <dialog class="where-modal" id="where-modal" aria-label="Where it’s taught">
    <button type="button" class="where-close" data-where-close aria-label="Close">${icon('lucide:x')}</button>
    <div class="where-body" data-where-body></div>
  </dialog>`;
}

const legendChip = (kind, text) => html`<span class="chip-skill chip-${kind} chip-demo">${text}</span>`;

// Study designs, word for word. VCE VM: Unit → Outcome → key knowledge / key skills.
// VPC: Unit → Module → learning goals / applications (plus the suggested assessment tasks).
function studyDesignMapPage(req, c, studyId) {
  const P = PROGRAMS[c.program];
  const study = c.studies.find((st) => st.id === studyId) || c.studies[0];
  const cur = study.curriculum;
  const entries = cur.entries;
  const skills = skillList(c.program);
  // Community project tracks (content/projects.json) link to PDS points too, stage by stage.
  const tracks = Object.entries(projectCatalogue().tracks).filter(([, t]) => t.program === c.program);
  const stageTitle = (id) => projectCatalogue().stages.find((x) => x.id === id)?.title;
  const projectLinks = (id) => tracks.flatMap(([tid, t]) => {
    const st = Object.entries(t.stages).filter(([, ids]) => ids.includes(id)).map(([k]) => stageTitle(k));
    return st.length ? [{ s: { id: tid, title: `Projects · ${t.short}: ${st.join(', ')}`, icon: 'lucide:map-pin', href: '/teacher/projects', zoneObj: { color: '#7ad6c8', ink: '#111' } }, kind: 'core' }] : [];
  });
  const linksFor = (id) => [...skills.flatMap((s) => (s.vc.core.includes(id) ? [{ s, kind: 'core' }] : s.vc.extend.includes(id) ? [{ s, kind: 'ext' }] : [])), ...projectLinks(id)];
  const linked = entries.filter((e) => linksFor(e.id).length).length;
  const units = [...new Set(cur.outcomes.map((o) => o.unit))];
  const unitTitle = (u) => cur.unitInfo?.find((x) => x.unit === u)?.title;
  const card = (o) => {
    const es = entries.filter((e) => e.focus === o.id);
    const groups = P.kinds.map((k) => ({ ...k, es: es.filter((e) => e.kind === k.kind) }));
    const n = (list) => list.filter((e) => linksFor(e.id).length).length;
    return html`<details class="cm-card" open id="${o.id}">
      <summary>
        <span class="cm-card-title"><small>Unit ${o.unit} · ${P.part} ${o.outcome}</small>${o.title}</span>
        <span class="cm-card-stats">${groups.map((g) => html`<span>${g.plural} <b>${n(g.es)}/${g.es.length}</b>${meter(n(g.es), g.es.length)}</span>`)}</span>
        ${icon('lucide:chevron-down', 'cm-chev')}
      </summary>
      <div class="cm-card-body">
        <p class="cm-outcome">${o.statement}</p>
        ${o.options?.length ? html`<p class="cm-options">${o.options.filter((x) => /^Option/.test(x)).join(' · ')}</p>` : ''}
        <div class="cm-cols">
          ${groups.map((g) => html`<div><h4>${g.plural}</h4><ul class="cm-list">${g.es.map((e) => cmItem(e, linksFor(e.id), e.code.split(' ').pop(), e.code, c.program))}</ul></div>`)}
        </div>
        ${o.assessment?.length ? html`<details class="cm-assess"><summary>${icon('lucide:clipboard-list')} Suggested assessment tasks (from the curriculum design)</summary><ul>${o.assessment.map((t) => html`<li>${t}</li>`)}</ul></details>` : ''}
      </div>
    </details>`;
  };
  const body = html`${cmapHeader(c, {
    linked, total: entries.length, noun: P.kinds.map((k) => k.plural.toLowerCase()).join(' and '),
    legend: html`${legendChip('core', 'Every student')} ${legendChip('ext', 'Level Up work ★')} <span class="cm-none">Not linked yet</span> <span class="muted small">Codes: ${P.kinds.map((k) => k.help).join(', ')}, in curriculum order.</span>`,
    jump: html`${cur.outcomes.map((o) => html`<a href="#${o.id}">U${o.unit} · ${P.partAbbr}${o.outcome}</a>`)}`,
    study,
  })}
  ${linked ? '' : html`<p class="callout-box">${icon('lucide:info')}<span>No mini courses or projects link to ${study.name} yet. The full study design is here so you can see what’s coming.</span></p>`}
  ${units.map((u) => html`<section class="cm-unit"><h2 class="cm-unit-title">Unit ${u}${unitTitle(u) ? `: ${unitTitle(u)}` : ''}</h2>${cur.outcomes.filter((o) => o.unit === u).map(card)}</section>`)}`;
  return page(req, { title: 'Curriculum map', body, active: '/teacher/curriculum', wide: true, program: c.program });
}

export function curriculumMapPage(req, program = 'f10') {
  const c = content(program);
  if (c.curriculum.kind === 'study-design') return studyDesignMapPage(req, c, req.query.study);
  const showAll = req.query.levels === 'all';
  const shown = c.curriculum.entries.filter((e) => showAll || (e.level >= 3 && e.level <= 10));
  const skills = skillList(program);
  const linksFor = (id) => skills.flatMap((s) => (s.vc.core.includes(id) ? [{ s, kind: 'core' }]
    : (s.vc.support || []).includes(id) ? [{ s, kind: 'sup' }] : s.vc.extend.includes(id) ? [{ s, kind: 'ext' }] : []));
  const linked = shown.filter((e) => linksFor(e.id).length).length;
  const strands = [...new Set(Object.values(c.curriculum.focusAreas).map((fa) => fa.strand))];
  const card = ([key, fa]) => {
    const es = shown.filter((e) => e.focus === key).sort((a, b) => a.level - b.level);
    if (!es.length) return '';
    const n = es.filter((e) => linksFor(e.id).length).length;
    return html`<details class="cm-card" id="${key}">
      <summary>
        <span class="cm-card-title">${fa.substrand}</span>
        <span class="cm-card-stats"><span>Linked <b>${n}/${es.length}</b>${meter(n, es.length)}</span></span>
        ${icon('lucide:chevron-down', 'cm-chev')}
      </summary>
      <div class="cm-card-body"><ul class="cm-list">${es.map((e) => cmItem(e, linksFor(e.id), html`<b>L${e.level || e.levelId}</b><small>${e.code}</small>`, e.code, program))}</ul></div>
    </details>`;
  };
  const body = html`${cmapHeader(c, {
    linked, total: shown.length, noun: showAll ? 'content descriptions (all levels)' : 'content descriptions (Levels 3–10)',
    legend: html`${legendChip('sup', `Foundation readers ${LEVELS.support.symbol}`)} ${legendChip('core', 'Every student')} ${legendChip('ext', 'Level Up work ★')} <span class="cm-none">Not linked yet</span> ${showAll ? html`<a class="small" href="/teacher/curriculum?program=f10">Show Levels 3–10 only</a>` : html`<a class="small" href="/teacher/curriculum?program=f10&amp;levels=all">Include Foundation to Level 2</a>`}`,
  })}
  ${strands.map((st) => html`<section class="cm-unit"><h2 class="cm-unit-title">${st}</h2>${Object.entries(c.curriculum.focusAreas).filter(([, fa]) => fa.strand === st).map(card)}</section>`)}`;
  return page(req, { title: 'Curriculum map', body, active: '/teacher/curriculum', wide: true, program: 'f10' });
}

// ---------------- Students: teachers add and edit the students in their own classes ----------------
// Admins see every class (and students with no class). Deleting accounts, adding staff and
// making classes stay on the admin's Accounts page.
export function studentsPage(req, { classes, students, open = null }) {
  const isAdmin = req.user.role === 'admin';
  const levelOpts = (sel) => LEVEL_IDS.map((l) => html`<option value="${l}" ${sel === l ? raw('selected') : ''}>${LEVELS[l].symbol} ${LEVELS[l].label}</option>`);
  const programOpts = (sel) => PROGRAM_IDS.map((p) => html`<option value="${p}" ${sel === p ? raw('selected') : ''}>${PROGRAMS[p].name}</option>`);
  const classOpts = (sel, { none = false } = {}) => html`${none ? html`<option value="">No class</option>` : ''}${classes.map((c) => html`<option value="${c.id}" ${String(sel) === String(c.id) ? raw('selected') : ''}>${c.name}</option>`)}`;
  const groups = [...classes.map((c) => ({ c, list: students.filter((s) => s.class_id === c.id) })),
    ...(isAdmin ? [{ c: { id: '', name: 'No class' }, list: students.filter((s) => !s.class_id) }] : [])].filter((g) => g.c.id !== '' || g.list.length);

  if (!classes.length) {
    return page(req, { title: 'Students', active: '/teacher/students', body: html`<section class="page-head"><p class="eyebrow">Students</p><h1>Your students</h1></section>
      ${empty('You’re not linked to a class yet. Ask an admin to add you to one (Accounts → Classes). Then you can add and edit the students in it here.', 'lucide:school')}` });
  }

  const row = (s) => html`<tr id="s${s.id}" class="${String(open) === String(s.id) ? 'just-saved' : ''}">
    <td><form method="post" action="/teacher/students/${s.id}" id="f${s.id}"></form>
      <input form="f${s.id}" name="name" value="${s.name}" required maxlength="80" aria-label="Name"></td>
    <td><code>${s.username}</code><br><a class="small" href="/teacher/student/${s.id}">Progress</a></td>
    <td><select form="f${s.id}" name="class_id" aria-label="Class for ${s.name}">${classOpts(s.class_id, { none: isAdmin })}</select></td>
    <td><select form="f${s.id}" name="program" aria-label="Program for ${s.name}" class="prog-select fam-${familyOf(s.program)}">${programOpts(s.program)}</select></td>
    <td><select form="f${s.id}" name="reading_level" aria-label="Reading level for ${s.name}">${levelOpts(s.reading_level)}</select></td>
    <td class="center"><input form="f${s.id}" type="checkbox" name="all_open" value="1" ${s.all_open ? raw('checked') : ''} aria-label="Everything unlocked for ${s.name}" title="Trial account: every skill is unlocked"></td>
    <td><input form="f${s.id}" name="password" placeholder="leave blank" minlength="4" autocomplete="off" size="11" aria-label="New password for ${s.name}"></td>
    <td><button form="f${s.id}" class="btn btn-sm btn-ink">${icon('lucide:save')} Save</button></td>
    <td class="muted small">${s.last_login?.slice(0, 10) || 'never'}</td>
  </tr>`;

  const body = html`<section class="page-head"><p class="eyebrow">Students</p><h1>${isAdmin ? 'All students' : 'Your students'}</h1>
    <p class="lede">Add students to ${isAdmin ? 'any class' : 'your classes'}, and change their name, class, program or reading level. Give each new student a simple password: they choose their own the first time they log in.</p>
    <p class="muted small">${icon('lucide:eye-off')} Students never see their reading level. ${LEVEL_IDS.map((l) => html`<b>${LEVELS[l].symbol} ${LEVELS[l].label}</b> ${LEVELS[l].years}. `)}(VPC Literacy aims a little higher.) Tick <b>All open</b> for a trial or demo account: every skill in their program is unlocked, and their work is saved like any student’s. ${isAdmin ? html`Delete accounts, add staff and make classes under <a href="/admin">Accounts</a>.` : 'To delete an account or make a new class, ask an admin.'}</p>
  </section>

  <div class="admin-grid">
    <section class="panel" id="add">
      <h2>${icon('lucide:user-plus')} Add a student</h2>
      <form method="post" action="/teacher/students" class="form-grid">
        <label class="field"><span>Full name</span><input name="name" required maxlength="80"></label>
        <label class="field"><span>Username</span><input name="username" required pattern="[A-Za-z0-9._\\-]+" title="Letters, numbers, dots, dashes or underscores" autocomplete="off"></label>
        <label class="field"><span>Starting password</span><input name="password" required minlength="4" autocomplete="off"></label>
        <label class="field"><span>Class</span><select name="class_id" required>${classOpts(classes[0]?.id)}</select></label>
        <label class="field"><span>Program</span><select name="program">${programOpts(classes.length && students.find((s) => s.class_id === classes[0].id)?.program || 'f10')}</select></label>
        <label class="field"><span>Reading level (they never see it)</span><select name="reading_level">${levelOpts('core')}</select></label>
        <button class="btn btn-ink">${icon('lucide:plus')} Add student</button>
      </form>
    </section>
    <section class="panel">
      <h2>${icon('lucide:sheet')} Add several at once</h2>
      <form method="post" action="/teacher/students/bulk" class="form-grid">
        <label class="field"><span>Into class</span><select name="class_id" required>${classOpts(classes[0]?.id)}</select></label>
        <label class="field"><span>One per line: <code>name, username, password, reading level, program</code></span>
          <textarea name="csv" rows="6" placeholder="Jordan Smith, jsmith, tiger42, foundation&#10;Ari Nguyen, anguyen, comet77, core, vm12"></textarea></label>
        <p class="muted small">Reading level can be <code>foundation</code>, <code>core</code> or <code>extended</code>; blank means core. Program can be <code>f10</code>, <code>vm12</code>, <code>vm34</code> or <code>vpc</code>; blank means F–10. You can paste straight from a spreadsheet.</p>
        <button class="btn btn-ink">${icon('lucide:upload')} Add students</button>
      </form>
    </section>
  </div>

  ${groups.map(({ c, list }) => html`<section class="class-block">
    <h2 class="section-title">${icon('lucide:school')} ${c.name} <small>${list.length} student${list.length === 1 ? '' : 's'}</small></h2>
    ${list.length ? html`<div class="grid-wrap"><table class="table students-table">
      <thead><tr><th>Name</th><th>Username</th><th>Class</th><th>Program</th><th>Reading level</th><th title="Trial account: every skill is unlocked">All open</th><th>New password</th><th></th><th>Last login</th></tr></thead>
      <tbody>${list.map(row)}</tbody></table></div>` : empty('No students in this class yet. Add them above.', 'lucide:user-plus')}
  </section>`)}`;
  return page(req, { title: 'Students', body, active: '/teacher/students', wide: true });
}
