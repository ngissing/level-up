// Community projects: student pages (pick a project, work through its stages on a phone)
// and teacher pages (set the class site, offer projects, see curriculum links, sign off stages).
import { html, raw, icon } from '../html.js';
import { page, sticker, empty } from './layout.js';
import { content } from '../content.js';
import { catalogue, getProject, getStage, track, tracksFor, projectsForSite, UPLOAD_KEY } from '../projects.js';
import { uploadBoxFor, uploadList } from './uploads.js';
import { listFor as uploadsFor } from '../uploads.js';
import { PROGRAMS } from '../programs.js';

const ISSUE = {
  environmental: { label: 'Environment', icon: 'lucide:leaf', color: '#b8e07a' },
  social: { label: 'Social', icon: 'lucide:users', color: '#ffc26b' },
  cultural: { label: 'Culture', icon: 'lucide:palette', color: '#c8b6ff' },
  economic: { label: 'Economy', icon: 'lucide:store', color: '#7ad6c8' },
};
const STATUS = {
  none: { label: 'Not started', icon: 'lucide:circle-dashed' },
  started: { label: 'In progress', icon: 'lucide:loader' },
  submitted: { label: 'With teacher', icon: 'lucide:hourglass' },
  approved: { label: 'Signed off', icon: 'lucide:check' },
};
const statusOf = (w) => (w ? w.status : 'none');
const issueChip = (p) => { const i = ISSUE[p.issue] || ISSUE.social; return html`<span class="pj-issue" style="--c:${i.color}">${icon(i.icon)} ${i.label}</span>`; };
const siteName = (id) => (id === 'any' ? 'Any site' : catalogue().siteById[id]?.name || '');
const pjSticker = (p, size = 'md') => sticker(p.icon, { color: (ISSUE[p.issue] || ISSUE.social).color, ink: '#111', size });

// A project's partner: who they are (verified facts), the source, and any notes.
function partnerBox(p) {
  const pt = p.partner || {};
  return html`<section class="pj-partner">
    <h3>${icon('lucide:handshake')} Partner: ${pt.name}</h3>
    ${pt.about ? html`<p>${pt.about}</p>` : ''}
    ${pt.note ? html`<p class="pj-note">${icon('lucide:info')} <span>${pt.note}</span></p>` : ''}
    ${pt.url ? html`<p class="small"><a href="${pt.url}" target="_blank" rel="noopener">${icon('lucide:external-link')} Find out more</a>${(pt.more || []).map((m) => html` · <a href="${m.url}" target="_blank" rel="noopener">${m.label}</a>`)}</p>` : ''}
    <p class="small muted">Contact the organisation (with your teacher) before you start. They haven’t agreed to anything yet.</p>
  </section>`;
}

// ---------------- Students ----------------

export function studentProjectsPage(req, { offers, mine, site }) {
  const mineIds = new Set(mine.map((o) => o.id));
  const card = (o) => {
    const p = getProject(o.project_id);
    if (!p) return '';
    const joined = mineIds.has(o.id);
    return html`<article class="pj-card ${joined ? 'joined' : ''}">
      <div class="pj-card-top">${pjSticker(p)}<div><h2>${p.title}</h2><p>${p.tagline}</p></div></div>
      <p class="pj-meta">${issueChip(p)} <span>${icon('lucide:handshake')} ${p.partner?.name}</span></p>
      ${joined ? html`<a class="btn btn-ink" href="/projects/${o.id}">${icon('lucide:arrow-right')} Open my project</a>`
        : html`<a class="btn btn-zone" href="/projects/${o.id}">${icon('lucide:eye')} Have a look</a>`}
    </article>`;
  };
  const body = html`<section class="page-head"><p class="eyebrow">Community project</p>
    <h1>Make a difference <span class="hl">${site ? `in ${siteName(site)}` : 'where you live'}</span></h1>
    <p class="lede">Pick a project your teacher has chosen. You’ll plan it, do it out in the community, show what happened, and look back on it. Use your phone to add photos as you go.</p></section>
    ${offers.length ? html`<div class="pj-grid">${offers.map(card)}</div>` : empty('Your teacher hasn’t chosen any projects for your class yet. Check back soon.', 'lucide:map-pin')}`;
  return page(req, { title: 'Community project', body, active: '/projects' });
}

function stepper(o, work, current) {
  const { stages } = catalogue();
  return html`<nav class="pj-steps" aria-label="Project stages">
    <a href="/projects/${o.id}" class="${!current ? 'on' : ''}"><span class="pj-n">${icon('lucide:info')}</span><span>About</span></a>
    ${stages.map((s, i) => { const st = statusOf(work[s.id]); return html`<a href="/projects/${o.id}?stage=${s.id}" class="${current === s.id ? 'on' : ''} st-${st}" aria-label="${i + 1}. ${s.title}: ${STATUS[st].label}">
      <span class="pj-n">${st === 'approved' ? icon('lucide:check') : i + 1}</span><span>${s.title}</span></a>`; })}
  </nav>`;
}

export function studentProjectPage(req, { o, work, logs, member, stageId }) {
  const p = getProject(o.project_id);
  const stage = stageId ? getStage(stageId) : null;
  const hero = html`<section class="pj-hero">
    <a class="crumb" href="/projects">${icon('lucide:arrow-left')} Projects</a>
    <div class="pj-hero-row">${pjSticker(p, 'lg')}<div><h1>${p.title}</h1><p class="tagline">${p.tagline}</p><p class="pj-meta">${issueChip(p)} <span>${icon('lucide:map-pin')} ${siteName(p.site)}</span></p></div></div>
  </section>`;

  if (!member) {
    const body = html`${hero}<div class="panel">
      <p class="pj-summary">${p.summary}</p>
      <h3>${icon('lucide:lightbulb')} What you could do</h3><ul class="pj-list">${p.ideas.map((x) => html`<li>${x}</li>`)}</ul>
      ${partnerBox(p)}
      <form method="post" action="/projects/${o.id}/join" class="pj-join">
        <label class="field"><span>Working with others? Write their names (optional)</span><input name="team" maxlength="120" placeholder="e.g. Jay and Mia"></label>
        <button class="btn btn-zone btn-lg">${icon('lucide:rocket')} Choose this project</button>
      </form></div>`;
    return page(req, { title: p.title, body, active: '/projects' });
  }

  let main;
  if (!stage) {
    const next = catalogue().stages.find((s) => statusOf(work[s.id]) !== 'approved');
    main = html`<div class="panel">
      <p class="pj-summary">${p.summary}</p>
      <h3>${icon('lucide:lightbulb')} What you could do</h3><ul class="pj-list">${p.ideas.map((x) => html`<li>${x}</li>`)}</ul>
      <h3>${icon('lucide:camera')} Evidence to collect</h3><ul class="pj-list">${p.evidence.map((x) => html`<li>${x}</li>`)}</ul>
      ${p.safety ? html`<div class="callout-box warn">${icon('lucide:shield-alert')}<div><strong>Stay safe</strong><p>${p.safety}</p></div></div>` : ''}
      ${partnerBox(p)}
      ${next ? html`<a class="btn btn-zone btn-lg" href="/projects/${o.id}?stage=${next.id}">${icon('lucide:arrow-right')} ${work[next.id] ? 'Keep going' : 'Start'}: ${next.title}</a>` : html`<p class="pj-done">${icon('lucide:party-popper')} Every stage is signed off. Great work!</p>`}
    </div>`;
  } else {
    const w = work[stage.id];
    const st = statusOf(w);
    const locked = st === 'submitted' || st === 'approved';
    const ans = w?.answers || {};
    const upKey = UPLOAD_KEY(o.id, stage.id);
    const files = uploadsFor(req.user.id, upKey);
    main = html`<div class="panel">
      <h2>${icon(stage.icon)} ${stage.title}</h2>
      <p class="muted">${stage.intro}</p>
      ${w?.teacher_comment ? html`<div class="callout-box ${st === 'approved' ? '' : 'warn'}">${icon('lucide:message-circle')}<div><strong>Your teacher says</strong><p>${w.teacher_comment}</p></div></div>` : ''}
      ${st === 'submitted' ? html`<p class="pj-status">${icon('lucide:hourglass')} This stage is with your teacher. You can look at it, but not change it.</p>` : ''}
      ${st === 'approved' ? html`<p class="pj-status ok">${icon('lucide:badge-check')} Signed off by your teacher.</p>` : ''}
      ${stage.log ? logSection(o, logs, locked) : ''}
      <form method="post" action="/projects/${o.id}/${stage.id}" class="pj-form">
        ${stage.fields.map((f) => html`<label class="field"><span>${f.label}</span>${f.hint ? html`<small class="muted">${f.hint}</small>` : ''}
          <textarea name="${f.id}" rows="${f.rows || 3}" ${locked ? raw('readonly') : ''}>${ans[f.id] || ''}</textarea></label>`)}
        ${locked ? '' : html`<div class="btn-row pj-actions">
          <button class="btn btn-ghost" name="action" value="save">${icon('lucide:save')} Save for later</button>
          <button class="btn btn-zone" name="action" value="submit">${icon('lucide:send')} Send to my teacher</button></div>`}
      </form>
      ${locked ? (files.length ? html`<div class="up-sent"><h3>${icon('lucide:paperclip')} Your photos and files</h3>${uploadList(files)}</div>` : '')
        : uploadBoxFor({ uploadUrl: `/projects/${o.id}/${stage.id}/uploads`, linkUrl: `/projects/${o.id}/${stage.id}/uploads/link`, title: 'Add photos and files', intro: 'Take photos of what you did, or add a plan, poster or slides.' }, files)}
    </div>`;
  }
  const body = html`${hero}${stepper(o, work, stage?.id)}${main}`;
  return page(req, { title: p.title, body, active: '/projects' });
}

function logSection(o, logs, locked) {
  const total = logs.reduce((n, l) => n + (l.minutes || 0), 0);
  return html`<section class="pj-log">
    <h3>${icon('lucide:clock')} Activity log <small class="muted">${logs.length} session${logs.length === 1 ? '' : 's'} · ${Math.round(total / 6) / 10} hours</small></h3>
    ${logs.length ? html`<ul class="pj-log-list">${logs.map((l) => html`<li><b>${l.day}</b> <span class="muted">${l.minutes} min</span><p>${l.text}</p>
      ${locked ? '' : html`<form method="post" action="/projects/${o.id}/log/${l.id}/delete"><button class="btn btn-sm btn-ghost" aria-label="Remove this entry">${icon('lucide:x')}</button></form>`}</li>`)}</ul>` : html`<p class="muted small">No sessions logged yet.</p>`}
    ${locked ? '' : html`<form method="post" action="/projects/${o.id}/log" class="pj-log-form">
      <label class="field"><span>Date</span><input type="date" name="day" required value="${new Date().toISOString().slice(0, 10)}"></label>
      <label class="field"><span>Minutes</span><input type="number" name="minutes" min="5" max="600" step="5" value="60" required inputmode="numeric"></label>
      <label class="field pj-log-what"><span>What I did</span><textarea name="text" rows="2" required maxlength="600" placeholder="e.g. Picked up rubbish along South Creek with the Landcare group."></textarea></label>
      <button class="btn btn-ink">${icon('lucide:plus')} Add session</button></form>`}
  </section>`;
}

// ---------------- Teachers ----------------

// The curriculum each stage of a track is assessed against, word for word (staff only).
export function trackCurriculum(t) {
  if (!t) return html`<p class="muted small">No curriculum track chosen.</p>`;
  const c = content(t.program);
  const { stages } = catalogue();
  return html`<div class="pj-cur">
    <p class="small"><b>${t.name}</b> (${PROGRAMS[t.program].short}). ${t.about}</p>
    ${stages.map((s) => {
      const ids = t.stages[s.id] || [];
      const outs = [...new Set(ids.map((id) => c.vc[id]?.focus))].map((f) => c.studies.flatMap((st) => st.curriculum.outcomes).find((o) => o.id === f)).filter(Boolean);
      return html`<details class="pj-cur-stage"><summary>${icon(s.icon)} <b>${s.title}</b> <span class="muted small">${ids.length} point${ids.length === 1 ? "" : "s"}</span></summary>
        ${outs.map((o) => html`<p class="small"><b>Unit ${o.unit}, Outcome ${o.outcome}: ${o.title}.</b> ${o.statement}</p>`)}
        <ul class="small pj-codes">${ids.map((id) => html`<li><a href="/teacher/where?program=${t.program}&id=${id}"><b>${c.vc[id]?.code}</b></a> ${c.vc[id]?.text}</li>`)}</ul>
      </details>`;
    })}
  </div>`;
}

export function teacherProjectsPage(req, { classes, cls, offers, waiting, counts, classProgram }) {
  const { sites } = catalogue();
  const site = cls?.site || '';
  const offered = new Set(offers.map((o) => o.project_id));
  const catalogueList = projectsForSite(site).filter((p) => !offered.has(p.id));
  const progOrder = classProgram === 'vm12' ? ['vm12', 'vm34'] : ['vm34', 'vm12'];
  const trackOptions = (p) => progOrder.flatMap((prog) => tracksFor(p, prog)).map((t) => html`<option value="${t.id}">${PROGRAMS[t.program].short}: ${t.name}</option>`);
  const body = html`<section class="page-head"><p class="eyebrow">Community projects</p><h1>Projects in the community</h1>
    <p class="lede">Choose projects for each class. Students work through four stages on their phones: plan, do, show and reflect. You sign off each stage. Every project counts towards one PDS outcome track, so the work is only assessed for one VM unit.</p></section>
  ${classes.length ? html`<nav class="pills pj-classes" aria-label="Class">${classes.map((c) => html`<a href="/teacher/projects?class=${c.id}" class="${cls && c.id === cls.id ? 'on' : ''}">${c.name}</a>`)}</nav>` : empty('You’re not linked to a class yet. Ask an admin to add you to one.', 'lucide:school')}
  ${cls ? html`
    <section class="panel pj-site">
      <form method="post" action="/teacher/classes/${cls.id}/site" class="row">
        <label class="field"><span>${icon('lucide:map-pin')} ${cls.name} attends</span>
          <select name="site" onchange="this.form.submit()"><option value="">Choose a site…</option>${sites.map((s) => html`<option value="${s.id}" ${site === s.id ? raw('selected') : ''}>${s.name}</option>`)}</select></label>
        <noscript><button class="btn btn-sm btn-ink">Save</button></noscript>
      </form>
      <p class="small muted">The site decides which local projects you see. Projects marked “Any site” work everywhere.</p>
    </section>

    ${waiting.length ? html`<section class="panel"><h2>${icon('lucide:inbox')} Waiting for sign-off (${waiting.length})</h2>
      <ul class="pj-wait">${waiting.map((w) => html`<li><a href="/teacher/projects/offer/${w.offer_id}/student/${w.user_id}#${w.stage}"><b>${w.name}</b> · ${getProject(w.project_id)?.title} · ${getStage(w.stage)?.title}</a> <small class="muted">${w.submitted_at?.slice(0, 16)}</small></li>`)}</ul></section>` : ''}

    <h2 class="section-title">${icon('lucide:flag')} Offered to ${cls.name}</h2>
    ${offers.length ? html`<div class="pj-grid">${offers.map((o) => { const p = getProject(o.project_id); const t = track(o.track); if (!p) return ''; return html`<article class="pj-card">
        <div class="pj-card-top">${pjSticker(p)}<div><h3>${p.title}</h3><p>${siteName(p.site)} · ${t ? t.short : 'No track'}</p></div></div>
        <p class="pj-meta">${icon('lucide:users')} ${counts[o.id]?.members || 0} joined · ${counts[o.id]?.signed || 0} ${counts[o.id]?.signed === 1 ? 'stage' : 'stages'} signed off</p>
        <div class="btn-row"><a class="btn btn-sm btn-ink" href="/teacher/projects/offer/${o.id}">${icon('lucide:eye')} Students and curriculum</a>
        <form method="post" action="/teacher/projects/offer/${o.id}/remove" onsubmit="return confirm('Stop offering this project? Students who have started keep their work.')"><button class="btn btn-sm btn-ghost">${icon('lucide:x')} Remove</button></form></div>
      </article>`; })}</div>` : empty('No projects offered yet. Pick some from the list below.', 'lucide:flag')}

    <h2 class="section-title">${icon('lucide:lightbulb')} Project ideas${site ? ` for ${siteName(site)}` : ''}</h2>
    ${site ? '' : html`<p class="callout-box">${icon('lucide:map-pin')}<span>Choose the class’s site above to see local projects. Showing every project for now.</span></p>`}
    <div class="pj-grid">${catalogueList.map((p) => html`<article class="pj-card">
      <div class="pj-card-top">${pjSticker(p)}<div><h3>${p.title}</h3><p>${p.tagline}</p></div></div>
      <p class="pj-meta">${issueChip(p)} <span>${icon('lucide:map-pin')} ${siteName(p.site)}</span></p>
      <details class="pj-more"><summary>Details, partner and curriculum</summary>
        <p class="small">${p.summary}</p>${partnerBox(p)}
        <p class="small"><b>Can be assessed for:</b> ${['vm12', 'vm34'].flatMap((prog) => tracksFor(p, prog)).map((t) => `${PROGRAMS[t.program].short}: ${t.name}`).join(' · ')}</p></details>
      <form method="post" action="/teacher/projects/offer" class="pj-offer">
        <input type="hidden" name="class_id" value="${cls.id}"><input type="hidden" name="project_id" value="${p.id}">
        <label class="field"><span>Assess it for</span><select name="track" required>${trackOptions(p)}</select></label>
        <button class="btn btn-sm btn-zone">${icon('lucide:plus')} Offer to ${cls.name}</button>
      </form>
    </article>`)}</div>` : ''}`;
  return page(req, { title: 'Community projects', body, active: '/teacher/projects', wide: true });
}

export function teacherOfferPage(req, { o, cls, members, workByUser }) {
  const p = getProject(o.project_id);
  const t = track(o.track);
  const { stages } = catalogue();
  const body = html`<p class="eyebrow"><a href="/teacher/projects?class=${o.class_id}">${icon('lucide:arrow-left')} Community projects · ${cls?.name || ''}</a></p>
    <section class="pj-hero"><div class="pj-hero-row">${pjSticker(p, 'lg')}<div><h1>${p.title}</h1><p class="tagline">${p.tagline}</p><p class="pj-meta">${issueChip(p)} <span>${icon('lucide:map-pin')} ${siteName(p.site)}</span></p></div></div></section>
    <div class="two-col">
      <section class="panel"><h2>${icon('lucide:users')} Students (${members.length})</h2>
        ${members.length ? html`<table class="table pj-table"><thead><tr><th>Student</th>${stages.map((s) => html`<th>${s.title}</th>`)}</tr></thead><tbody>
          ${members.map((m) => html`<tr><th><a href="/teacher/projects/offer/${o.id}/student/${m.id}">${m.name}</a>${m.team ? html`<br><small class="muted">With: ${m.team}</small>` : ''}${t && m.program !== t.program ? html`<br><small class="pj-warn">${icon('lucide:triangle-alert')} In ${PROGRAMS[m.program]?.short || m.program}: won’t count as ${t.short} evidence</small>` : ''}</th>
            ${stages.map((s) => { const st = statusOf(workByUser[m.id]?.[s.id]); return html`<td class="st-${st}" title="${STATUS[st].label}">${icon(STATUS[st].icon)} <span class="sr">${STATUS[st].label}</span></td>`; })}</tr>`)}
        </tbody></table>` : empty('No one has chosen this project yet.', 'lucide:user-plus')}</section>
      <section class="panel"><h2>${icon('lucide:graduation-cap')} Curriculum</h2>${trackCurriculum(t)}${partnerBox(p)}</section>
    </div>`;
  return page(req, { title: p.title, body, active: '/teacher/projects', wide: true });
}

export function teacherWorkPage(req, { o, student, work, logs, filesByStage }) {
  const p = getProject(o.project_id);
  const t = track(o.track);
  const { stages } = catalogue();
  const body = html`<p class="eyebrow"><a href="/teacher/projects/offer/${o.id}">${icon('lucide:arrow-left')} ${p.title}</a></p>
    <section class="page-head"><h1>${student.name} <span class="hl">${p.title}</span></h1><p class="muted">${t ? t.name : 'No track'}</p></section>
    ${stages.map((s) => {
      const w = work[s.id];
      const st = statusOf(w);
      return html`<section class="panel pj-review" id="${s.id}">
        <h2>${icon(s.icon)} ${s.title} <span class="pj-badge st-${st}">${icon(STATUS[st].icon)} ${STATUS[st].label}</span></h2>
        ${s.log ? html`<h3 class="small">Activity log (${logs.length} sessions, ${Math.round(logs.reduce((n, l) => n + l.minutes, 0) / 6) / 10} hours)</h3><ul class="pj-log-list">${logs.map((l) => html`<li><b>${l.day}</b> <span class="muted">${l.minutes} min</span><p>${l.text}</p></li>`)}</ul>` : ''}
        ${w ? html`<dl class="pj-answers">${s.fields.map((f) => html`<dt>${f.label}</dt><dd>${w.answers[f.id] || html`<span class="muted">—</span>`}</dd>`)}</dl>` : html`<p class="muted">Not started.</p>`}
        ${filesByStage[s.id]?.length ? html`<div class="up-teacher"><h4>${icon('lucide:paperclip')} Photos and files</h4>${uploadList(filesByStage[s.id])}</div>` : ''}
        ${t?.stages[s.id]?.length ? html`<p class="small muted">Evidence for: ${t.stages[s.id].map((id) => content(t.program).vc[id]?.code).join(', ')}</p>` : ''}
        ${st === 'submitted' || st === 'approved' ? html`<form method="post" action="/teacher/projects/review" class="pj-review-form">
          <input type="hidden" name="offer_id" value="${o.id}"><input type="hidden" name="user_id" value="${student.id}"><input type="hidden" name="stage" value="${s.id}">
          <textarea name="comment" rows="2" placeholder="Comment for the student (optional)">${w.teacher_comment || ''}</textarea>
          <div class="btn-row">${st === 'submitted' ? html`<button class="btn btn-zone" name="action" value="approve">${icon('lucide:badge-check')} Sign off</button>` : ''}
          <button class="btn btn-ghost" name="action" value="return">${icon('lucide:undo-2')} Send back</button></div></form>` : ''}
      </section>`;
    })}`;
  return page(req, { title: `${student.name}: ${p.title}`, body, active: '/teacher/projects', wide: true });
}
