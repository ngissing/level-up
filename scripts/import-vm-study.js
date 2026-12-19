// Imports an OFFICIAL VCE Vocational Major study design (VCAA) other than Literacy:
// Work Related Skills (WRS) or Personal Development Skills (PDS). Units, areas of study,
// outcomes, key knowledge and key skills are copied word for word. Units 1 & 2 go to
// content/vm12/curriculum-<study>.json and Units 3 & 4 to content/vm34/curriculum-<study>.json.
//
//   npm run import-wrs -- VCEVMWorkRelatedSkillsStudyDesign.docx
//   npm run import-pds -- VCEVMPersonalDevelopmentSkillsStudyDesign.docx
//
// Download the study design (.docx) from the VCAA page listed below and pass its path.
// Sub-points (the study design's "bullet level 2") stay with the point they belong to.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { ROOT_DIR } from '../src/html.js';

const STUDIES = {
  wrs: {
    name: 'VCE Vocational Major Work Related Skills',
    page: 'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/vce-vm-work-related-skills',
    outcomes: 9,
  },
  pds: {
    name: 'VCE Vocational Major Personal Development Skills',
    page: 'https://www.vcaa.vic.edu.au/curriculum/vce-curriculum/vce-study-designs/vce-vm-personal-development-skills',
    outcomes: 12,
  },
};

const [study, file] = process.argv.slice(2);
const S = STUDIES[study];
if (!S || !file) { console.error('Usage: node scripts/import-vm-study.js <wrs|pds> <study-design.docx>'); process.exit(1); }
const buf = readFileSync(file);
const mammoth = (await import('mammoth')).default;

// Read every paragraph with its style, so we know which bullets are sub-points.
const paras = [];
const textOf = (e) => (e.value != null ? e.value : (e.children || []).map(textOf).join(''));
await mammoth.convertToHtml({ buffer: buf }, {
  transformDocument: (doc) => {
    const walk = (e) => {
      if (e.type === 'paragraph') {
        const text = textOf(e).replace(/\s+/g, ' ').trim();
        if (text) paras.push({ text, sub: /level 2/i.test(e.styleName || '') });
        return;
      }
      (e.children || []).forEach(walk);
    };
    walk(doc);
    return doc;
  },
});

// Skip the contents pages: the body starts at "Unit 1: …" followed by its long description.
const start = paras.findIndex((p, i) => /^Unit 1: /.test(p.text) && (paras[i + 1]?.text.length || 0) > 120);
if (start < 0) { console.error(`This doesn’t look like the ${S.name} study design.`); process.exit(1); }
const body = paras.slice(start);

const units = [];
let unit = null, aos = null, mode = null;
const push = (list, p) => {
  // A sub-point is added to the point before it: "…relating to: a; b; c".
  if (p.sub && list.length) list[list.length - 1] += (/:$/.test(list[list.length - 1]) ? ' ' : '; ') + p.text.replace(/[.;]$/, '');
  else list.push(p.text);
};
for (const p of body) {
  const l = p.text;
  let m;
  if ((m = l.match(/^Unit ([1-4]): (.+)$/))) { unit = { unit: Number(m[1]), title: m[2].trim(), description: [], areas: [] }; units.push(unit); aos = null; mode = 'unit'; continue; }
  if ((m = l.match(/^Area of Study ([1-3]): (.+)$/))) { aos = { number: Number(m[1]), title: m[2].trim(), description: [], statement: '', keyKnowledge: [], keySkills: [] }; unit.areas.push(aos); mode = 'desc'; continue; }
  if (/^Satisfactory completion$/.test(l) || /^Assessment tools$/i.test(l)) { mode = null; aos = null; continue; }
  if (mode === 'unit' && !aos) { unit.description.push(l); continue; }
  if (!aos) continue;
  if (/^Outcome [1-3]$/.test(l)) { mode = 'outcome'; continue; }
  if (/^Key knowledge$/.test(l)) { mode = 'kk'; continue; }
  if (/^Key skills$/.test(l)) { mode = 'ks'; continue; }
  if (mode === 'desc') aos.description.push(l);
  else if (mode === 'outcome') { if (/^On completion of this unit/.test(l)) aos.statement = l; }
  else if (mode === 'kk') push(aos.keyKnowledge, p);
  else if (mode === 'ks') push(aos.keySkills, p);
}

const PREFIX = study.toUpperCase();
const entries = [], focusAreas = {}, outcomes = [];
for (const u of units) for (const a of u.areas) {
  const focus = `${PREFIX}-U${u.unit}O${a.number}`;
  focusAreas[focus] = { strand: `Unit ${u.unit}: ${u.title}`, substrand: `Outcome ${a.number}: ${a.title}` };
  outcomes.push({ id: focus, unit: u.unit, unitTitle: u.title, outcome: a.number, title: a.title, statement: a.statement, description: a.description });
  const add = (list, kind, abbr) => list.forEach((text, k) => entries.push({
    id: `${focus}-${abbr}${k + 1}`, code: `${PREFIX} U${u.unit} O${a.number} ${abbr}${k + 1}`, study, unit: u.unit, outcome: a.number, kind,
    strand: `Unit ${u.unit} · Outcome ${a.number}`, substrand: a.title, focus, level: null, text: text.replace(/[.;]$/, ''),
  }));
  add(a.keyKnowledge, 'Key knowledge', 'KK');
  add(a.keySkills, 'Key skill', 'KS');
}
const empty = outcomes.filter((o) => !entries.some((e) => e.focus === o.id && e.kind === 'Key knowledge') || !entries.some((e) => e.focus === o.id && e.kind === 'Key skill'));
if (units.length !== 4 || outcomes.length !== S.outcomes || empty.length) {
  console.error(`Expected 4 units and ${S.outcomes} outcomes, each with key knowledge and key skills. Found ${units.length} units, ${outcomes.length} outcomes${empty.length ? `; missing points in ${empty.map((o) => o.id).join(', ')}` : ''}.`);
  process.exit(1);
}

const meta = {
  study, studyName: S.name,
  source: `${S.name} Study Design (implementation commenced 2023). © VCAA. Copied word for word from the study design.`,
  url: S.page, document: path.basename(file), documentSha1: createHash('sha1').update(buf).digest('hex'),
  retrieved: new Date().toISOString().slice(0, 10), verified: true, kind: 'study-design',
};
for (const [program, keep] of [['vm12', [1, 2]], ['vm34', [3, 4]]]) {
  const inUnits = (x) => keep.includes(x.unit);
  const fa = Object.fromEntries(Object.entries(focusAreas).filter(([k]) => keep.includes(Number(k.match(/-U(\d)/)[1]))));
  const out = path.join(ROOT_DIR, 'content', program, `curriculum-${study}.json`);
  writeFileSync(out, JSON.stringify({
    ...meta, units: keep, unitInfo: units.filter(inUnits).map((u) => ({ unit: u.unit, title: u.title, description: u.description })),
    focusAreas: fa, outcomes: outcomes.filter(inUnits), entries: entries.filter(inUnits),
  }, null, 2));
  const e = entries.filter(inUnits);
  console.log(`${PREFIX} Units ${keep.join(' & ')}: ${outcomes.filter(inUnits).length} outcomes, ${e.filter((x) => x.kind === 'Key knowledge').length} key knowledge, ${e.filter((x) => x.kind === 'Key skill').length} key skills → content/${program}/curriculum-${study}.json`);
}
