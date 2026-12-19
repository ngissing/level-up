import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { html, icon, raw, ROOT_DIR } from '../html.js';
import { LEVELS, levelInfo } from '../levels.js';
import { getSetting, db } from '../db.js';
import { PROGRAMS, familyOf } from '../programs.js';


const NAV = {
  student: [['/map', 'Map', 'lucide:map'], ['/projects', 'Project', 'lucide:map-pin'], ['/reads', 'Reading Room', 'lucide:book-open-text'], ['/badges', 'Badges', 'lucide:award'], ['/my-curriculum', 'My Curriculum', 'lucide:graduation-cap']],
  teacher: [['/teacher', 'Dashboard', 'lucide:layout-dashboard'], ['/teacher/students', 'Students', 'lucide:users'], ['/teacher/skills', 'Mini courses', 'lucide:library'], ['/teacher/projects', 'Projects', 'lucide:map-pin'], ['/teacher/curriculum', 'Curriculum map', 'lucide:network']],
  admin: [['/teacher', 'Dashboard', 'lucide:layout-dashboard'], ['/teacher/students', 'Students', 'lucide:graduation-cap'], ['/teacher/skills', 'Mini courses', 'lucide:library'], ['/teacher/projects', 'Projects', 'lucide:map-pin'], ['/teacher/curriculum', 'Curriculum map', 'lucide:network'], ['/admin', 'Accounts', 'lucide:user-cog']],
};

// A fingerprint of the CSS and JS, added to their URLs so browsers fetch fresh copies
// after an update instead of using a cached old version.
const ASSET_V = (() => {
  const h = createHash('sha1');
  for (const f of ['css/shared.css', 'css/app.css', 'css/workbook.css', 'css/landing.css', 'js/app.js', 'js/landing.js']) h.update(readFileSync(path.join(ROOT_DIR, 'public', f)));
  return h.digest('hex').slice(0, 10);
})();
export const asset = (url) => `${url}?v=${ASSET_V}`;

export function head(title, extraCss = [], extra = '') {
  return html`<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Level Up</title>
<link rel="preload" href="/fonts/lexend/lexend-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/bricolage/bricolage-grotesque-latin-opsz-normal.woff2" as="font" type="font/woff2" crossorigin>
<script>try{var t=localStorage.getItem('lu-textsize');if(t)document.documentElement.dataset.textsize=t}catch(e){}</script>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${extraCss.map((c) => html`<link rel="stylesheet" href="${asset(c)}">`)}
${extra}
</head>`;
}

export function logo() {
  return html`<a class="logo" href="/" aria-label="Level Up home">
    <span class="logo-mark">${icon('lucide:chevrons-up')}</span>
    <span class="logo-word">Level&nbsp;Up</span>
  </a>`;
}

// program: which program's colour scheme to use. Students always get their own.
export function page(req, { title, body, active = '', theme = null, wide = false, program = null }) {
  const u = req.user;
  const prog = (u?.role === 'student' ? u.program : program) || 'f10';
  // Students only see "Project" once their teacher has offered one to their class (or they've joined one).
  const hasProjects = (x) => !!(db.prepare('SELECT 1 FROM project_offers WHERE class_id = ?').get(x.class_id ?? -1) || db.prepare('SELECT 1 FROM project_members WHERE user_id = ?').get(x.id));
  const nav = u ? NAV[u.role].filter(([href]) => href !== '/projects' || hasProjects(u)) : [];
  const style = theme ? `--zone:${theme.color};--zone-ink:${theme.ink}` : '';
  return html`${head(title, ['/css/shared.css', '/css/app.css'])}
<body class="role-${u?.role || 'guest'} prog-${prog} fam-${familyOf(prog)}" style="${style}" data-voice="${getSetting('voice_gender') || 'any'}" ${u?.role === 'student' ? raw(`data-rl="${u.reading_level}"`) : ''}>
<a class="skip" href="#main">Skip to content</a>
<header class="topbar">
  ${logo()}
  ${prog !== 'f10' ? html`<span class="prog-chip" title="${PROGRAMS[prog].curriculumName}">${icon(PROGRAMS[prog].icon)} ${PROGRAMS[prog].short}</span>` : ''}
  ${u ? html`<nav class="mainnav" aria-label="Main">
    ${nav.map(([href, label, ic]) => html`<a href="${href}" class="${active === href ? 'on' : ''}">${icon(ic)}<span>${label}</span></a>`)}
  </nav>
  <div class="me">
    <button class="tool-btn" type="button" data-textsize-toggle title="Change text size" aria-label="Change text size">${icon('lucide:a-large-small')}</button>
    <details class="me-menu">
      <summary><span class="avatar" aria-hidden="true">${initials(u.name)}</span><span class="me-name">${u.name.split(' ')[0]}</span></summary>
      <div class="me-pop">
        <p class="me-role">${u.role === 'student' ? 'Student' : u.role === 'teacher' ? 'Teacher' : 'Admin'} · ${u.username}</p>
        <a href="/account/password">${icon('lucide:key-round')} Change password</a>
        <form method="post" action="/logout"><button>${icon('lucide:log-out')} Log out</button></form>
      </div>
    </details>
  </div>` : ''}
</header>
${req.flash ? html`<div class="flash flash-${req.flash.type}" role="status">${icon(req.flash.type === 'error' ? 'lucide:circle-alert' : 'lucide:party-popper')}<span>${req.flash.text}</span></div>` : ''}
<main id="main" class="${wide ? 'wide' : ''}">${body}</main>
<script src="${asset('/js/app.js')}" defer></script>
</body></html>`;
}

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

// A coloured "sticker" chip used for zones, badges and skill icons.
export function sticker(ic, { color = '#C6F432', ink = '#111', size = 'md', cls = '' } = {}) {
  return html`<span class="sticker sticker-${size} ${cls}" style="--s-bg:${color};--s-ink:${ink}">${icon(ic)}</span>`;
}

// hideLevel: students never see curriculum level numbers (they would reveal reading level).
export function vcChip(entry, { extend = false, hideLevel = false } = {}) {
  if (!entry) return '';
  return hideLevel
    ? html`<span class="vc-chip ${extend ? 'vc-ext' : ''}">${entry.strand} › ${entry.substrand}${extend ? html` <em>Level Up</em>` : ''}</span>`
    : html`<span class="vc-chip ${extend ? 'vc-ext' : ''}" title="${entry.code}: ${entry.text}"><b>${entry.code}</b> ${entry.substrand}${extend ? html` <em>Level Up</em>` : ''}</span>`;
}

// text: exactly what to say; audio: a recorded version of that text (if made with npm run voices).
export function readAloud(text, audioUrl, label = 'Read to me') {
  return html`<button class="read-btn" type="button" data-say="${text}" ${audioUrl ? raw(`data-audio="${audioUrl}"`) : ''}>${icon('lucide:volume-2')}<span>${label}</span></button>`;
}

export function sayButton(text, audioUrl, label) {
  return html`<button class="say" type="button" data-say="${text}" ${audioUrl ? raw(`data-audio="${audioUrl}"`) : ''} aria-label="${label}">${icon('lucide:volume-2')}</button>`;
}

export const empty = (text, ic = 'lucide:inbox') => html`<div class="empty">${icon(ic)}<p>${text}</p></div>`;
export { raw };

// Staff-only reading level tag.
export function levelTag(id, { short = false, program } = {}) {
  const l = levelInfo(id, program);
  return short
    ? html`<span class="rl-sym" title="Reading level: ${l.label} (${l.years})">${l.symbol}</span>`
    : html`<span class="rl rl-${l.id}" title="${l.years}">${l.symbol} ${l.label}</span>`;
}
