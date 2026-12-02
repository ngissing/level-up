# Building a mini course

Each mini course is **one JSON file** in its program's folder:

- **Victorian Curriculum F–10:** `content/f10/skills/<skill-id>.json`. Worked example: `spot-the-scam.json`.
- **VCE VM Literacy Units 1 & 2:** `content/vm12/skills/<skill-id>.json`. Worked example: `vm-first-payslip.json`.
- **VCE VM Literacy Units 3 & 4:** `content/vm34/skills/<skill-id>.json`. No worked example yet: copy the Units 1 & 2 one.
- **VPC Literacy:** `content/vpc/skills/<skill-id>.json`. Worked example: `vpc-read-the-label.json`. Every VPC course is hands-on: end it with a `do-it` block (see Workbook blocks).

The app turns it into the student pages, the explainer, the quiz, the teacher guide and the printable workbook. No code changes are needed. Copy the worked example's shape for the program you're writing for.

## Workflow (with Claude)

1. Pick the next skill from `docs/COURSE-MAP.md` (F–10), `docs/COURSE-MAP-VM12.md` or `docs/COURSE-MAP-VM34.md` (VM), or `docs/COURSE-MAP-VPC.md` (VPC). Its title, zone, real-life skill and curriculum links already live in that program's `map.json`.
2. Ask Claude (in this repo) something like:
   > Build the **Say It Right** mini course. Follow `docs/AUTHORING.md` and use `content/f10/skills/spot-the-scam.json` as the model. Keep student text at about Year 4–6 reading level but make it feel grown-up. Use real Australian examples and cite sources.
3. Check it: `npm run check` (structure, curriculum links, reading level).
4. Print it: `npm run pdf -- say-it-right`. The exporter warns if any workbook page overflows. Fix overflows by adding `"pagebreak": true` or reducing `lines`.
5. Make sure every curriculum code in the skill's `map.json` entry is tagged somewhere in the course (see "Tagging where each curriculum point is taught" below).
6. Set `"status": "ready"` for that skill in the program's `map.json`. It goes live on the map straight away; no restart is needed.
7. Record the narration: `npm run voices -- <skill-id>` (see `docs/VOICES.md`).
8. Regenerate the map document: `npm run map-doc`.

## House rules

- **Reading level:** students are 14–17 but read at about Year 3–7 level. Use short sentences, everyday words, and teach **at most 8 key words** per skill (in `brief.vocab`). `npm run check` estimates reading level and flags anything above about Year 8.
- **Relevance first.** Hook with a situation a teen will actually meet this year: a text message, a payslip, a job ad, a group chat.
- **Real cases only.** Every case study needs a `source` with a URL. Don't make up statistics. If you can't verify a number, leave it out.
- **Workbook = evidence.** The workbook is the main way students show learning. Include a final task that gives evidence for each **core** VC link, and at least one ★ Level Up task for the **extend** links.
- **Reality check.** Add `teacher.realityCheck`: 3–6 honest notes on what it takes to run the course in a real class (time, devices, permissions, sensitive content, what usually goes wrong, and a fallback). It shows in the teacher guide.
- **Teacher still teaches.** `teacher.lessons` should include explicit teaching (model → guided → independent), not just “students complete the workbook”.
- **Respectful tone.** No baby talk, no slang overload, no shaming. Students are the experts and protectors, not victims.

## File shape

```jsonc
{
  "id": "spot-the-scam",              // must match the id in content/map.json
  "version": 1,
  "duration": "3–4 lessons (about 3 hours)",

  "brief": {
    "hook": "markdown — a 2–3 sentence real-life moment",
    "why": "markdown — why this matters to them",
    "canDo": ["I can … (markdown)", "…"],  // 3–4 student-friendly learning intentions
    "showIt": "one sentence: how they'll show it",
    "vocab": [{ "word": "", "meaning": "", "example": "" }]  // max 8
  },

  "explainer": {                       // plays like a ~2 min video, narrated by the browser
    "title": "",
    "videoUrl": null,                  // optional: an embeddable video URL (e.g. YouTube /embed/...)
    "scenes": [ /* see scene kinds below; each needs "say" = narration */ ]
  },

  "read": {
    "articles": [{ "title": "", "minutes": 4, "body": "markdown, ~250–350 words" }],
    "caseStudies": [{ "title": "", "icon": "lucide:…", "body": "markdown",
                      "source": { "name": "", "url": "" }, "think": ["question", "…"] }]
  },

  "diagrams": [ /* phone-anatomy | flow — see below */ ],

  "quiz": { "questions": [{ "q": "markdown", "options": ["", "", "", ""], "answer": 0, "explain": "" }] },

  "show": { "task": "", "checklist": ["", ""], "levelUp": "", "model": {}, "rubric": [], "choices": {}, "solo": "" },

  "workbook": { "pages": [ /* blocks — see below */ ] },

  "teacher": {
    "overview": "markdown", "prep": [""], "keyPoints": [""],
    "lessons": [{ "title": "", "minutes": 50, "steps": ["markdown"] }],
    "differentiation": { "support": [""], "extend": [""] },
    "lookFors": [{ "vc": "VC2E5LY09", "evidence": "what you'd see in the workbook" }],
    "answers": "markdown — printed on the teacher answer copy",
    "resources": [{ "label": "", "url": "" }]
  }
}
```

**F–10 curriculum links** use the **official content description codes** from the VCAA, such as `VC2E5LY09`. They're stored in `content/f10/curriculum.json`, imported word for word with `npm run import-vcaa`. In `content/f10/map.json` each skill lists three sets of codes:

- `vc.support`: Level 3–4 codes for Foundation readers
- `vc.core`: Level 5–6 codes for everyone else
- `vc.extend`: Level 6–8 codes for Level Up work

**VM curriculum links** use the key knowledge and key skills of the **VCE VM Literacy Study Design**. They're imported word for word with `npm run import-vm`: Units 1 & 2 go to `content/vm12/curriculum.json` and Units 3 & 4 to `content/vm34/curriculum.json`. A VM skill can only link to its own course's units. The ids look like `VM-U1O1-KK3`, meaning Unit 1, Outcome 1, the 3rd key knowledge point (`KS` for key skills), in study-design order. VM has no curriculum levels, so each skill lists:

- `vc.core`: points every student evidences
- `vc.extend`: points evidenced by Level Up work

Leave out `vc.support`. Reading levels still change the wording and scaffolds.

**VM Work Related Skills and Personal Development Skills.** The VM programs also carry the **VCE VM Work Related Skills (WRS)** and **Personal Development Skills (PDS)** study designs, imported word for word with `npm run import-wrs -- <study-design.docx>` and `npm run import-pds -- <study-design.docx>` into `content/vm12/curriculum-wrs.json` / `curriculum-pds.json` (Units 1 & 2) and the same files in `content/vm34/` (Units 3 & 4). Their ids look like `WRS-U3O2-KK4` and `PDS-U4O1-KS2`. They work exactly like Literacy codes in `vc.core`, `vc.extend` and `lookFors`, and show on their own tab of the curriculum map.

- **One task, one VM unit.** VCAA rules say an assessment task used for an outcome in one VM unit can't be used for an outcome in another VM unit or study. So a WRS or PDS course needs its **own final task**, and should link to WRS or PDS codes only. Don't add WRS/PDS codes to an existing Literacy course just because the topics overlap; mention the overlap in the teacher guide instead.
- Sub-points in the study design (its "level 2" bullets) are kept with their parent point, e.g. "…relating to: a; b; c".
- **Where they live.** WRS and PDS courses go in their own zones: Future Work and You & Community (Units 1 & 2), Career Ready and Lead & Connect (Units 3 & 4). Link each course to **one study** only (all its codes WRS, or all PDS), so the app can name the right study on the course page and workbook. Projects cover PDS Unit 4 and the team, wellbeing and engagement outcomes, so courses cover the rest. `npm run map-doc` shows coverage by outcome for each study.

**VPC curriculum links** use the learning goals and applications of the **VPC Literacy Curriculum Design**, imported word for word with `npm run import-vpc` into `content/vpc/curriculum.json`. The ids look like `VPC-U1M1-AP3`, meaning Unit 1, Module 1, the 3rd application (`LG` for learning goals), in curriculum order. Like VM, use `vc.core` and `vc.extend` only. The curriculum design is built on applied learning, so every VPC course should include a real-world `do-it` task and give students a choice of how to show it (photo, recording, teacher observation).

Read the exact wording (the teacher **Curriculum map** page lists everything for both programs) and choose items the workbook genuinely gives evidence for.

### Tagging where each curriculum point is taught

The teacher **Curriculum map** has a **Where?** button on every linked point. It opens a pop-up listing exactly where each mini course teaches and assesses that point, including workbook pages and question numbers for each reading level. It's built from `vc` tags inside the course file, so tag as you write.

Add `"vc": [codes]` to any of the following, and optionally a short `"vcNote"` saying which part:
- explainer scenes
- articles and case studies
- diagrams
- quiz questions
- workbook blocks, or single questions inside a block's `items`
- `show` (the final task)

```jsonc
{ "type": "table", "title": "Read between the lines", "vc": ["VC2E5LY09", "VC2E7LY07"],
  "vcNote": "Inferring what a message really means." }
```

```jsonc
"articles": [{ "title": "…", "body": "…", "vc": ["VC2E5LY08"], "vcNote": "The numbered list of 4 red flags." }]
```

Only tag codes the skill links to in `map.json`. `npm run check` flags unknown codes and codes the skill isn't linked to. Page numbers are worked out automatically for each reading-level version, so never write them in by hand.

### Reading levels

An admin sets each student's reading level, and students never see it:

- **▲ Foundation** (`support`): reads at about Years 3–4
- **■ Core** (`core`): reads at about Years 5–6
- **● Extended** (`extend`): reads at about Year 7 and up

A program can aim the same three levels higher. **VPC Literacy** aims at about **Year 5** (▲), **Year 7** (■) and **Year 9** (●), and `npm run check` uses those targets for VPC courses (set in `src/programs.js`). VPC students are the same age as everyone else, so keep the grown-up tone at every level.

Write one course file. Any value can be split by level, and levels you leave out fall back to `core`:

```jsonc
"hook": {
  "support": "Short, simple version.",
  "core": "The standard version.",
  "extend": "A richer version."
}
```

Any item in a list (a vocab word, a quiz question, a workbook block or question, a sort card, a table row) can be limited to some levels:

```jsonc
{ "q": "Why does that small word choice matter?", "lines": 2, "levelUp": true, "levels": ["extend"] }
```

Table rows that need `levels` are written as `{ "cells": ["…", ""], "levels": ["core", "extend"] }`.

The app also makes some changes automatically:

- **Foundation:**
  - Quiz questions drop to 3 choices (add `"keepOptions": true` to a question to stop this).
  - App text and printed workbooks are larger, with taller writing lines.
  - The explainer voice is slower.
- **Curriculum:**
  - In `content/map.json`, a skill can list `vc.support`: the earlier-level curriculum links that Foundation students show. If it's missing, they evidence `vc.core`.
  - Extended students evidence `vc.extend` when the teacher confirms their Level Up work.
- **Teacher guide:**
  - Write `teacher.levels` as `{ "support": "…", "core": "…", "extend": "…" }` to describe what changes at each level. It appears in the teacher guide.
  - Add `"levels": [...]` to a `teacher.lookFors` item that only applies to one level.

Check all three versions:

- `npm run check` reports reading level for each version.
- `npm run pdf -- <id>` prints all three versions and warns about any page that overflows. A `pagebreak` can be set per level: `"pagebreak": { "core": false, "extend": true }`.

### The final task: model, rubric, choice and solo option

Every course's `show` carries four extra parts. They appear on the **Show it** step, on an automatic workbook page called **What good looks like** (placed just before the final mission or `do-it` task), and in the teacher guide.

```json
"show": {
  "task": "…", "checklist": ["…"], "levelUp": "…",
  "model": {
    "kind": "Example email to a manager",
    "text": "Markdown. A finished example of the final task. Single line breaks are kept.",
    "why": ["Three short notes on why it works.", "…", "…"]
  },
  "rubric": [
    { "skill": "What to look for", "start": "Getting started…", "good": "Got it…", "great": "Nailed it…" }
  ],
  "choices": { "prompt": "What will yours be about?", "options": ["…", "…", "…"] },
  "solo": "Only if the task needs other people: how to do it alone."
}
```

- **`model`** is a worked example, not an answer key. Write it about a **different topic** from the one most students will choose, so it can't be copied. Keep it to about 120 words and write it for the lowest reading level (one version serves everyone). Give exactly three `why` notes that name the moves you want students to copy.
- **`rubric`** has exactly three rows, each a short phrase per column. Rows should match the checklist and the teacher's look-fors. Teachers can mark it with one tap per row at sign-off, and the student then sees their marked rubric. Never mention reading levels in it.
- **`choices`** gives three or four topics (students can always bring their own idea). The skill stays fixed and the topic is theirs. Students pick on the Mission brief step, and teachers see the pick in the sign-off queue.
- **`solo`** is required whenever the task says partner, group, panel, class or audience. Say exactly what to do instead (record it, test it on someone at home, write both sides). Keep it under 45 words.
- The workbook page must fit one sheet: run `npm run pdf -- <id>` and shorten the model if it overflows. Long examples are set slightly smaller automatically.
- `npm run check` warns if a course has no model or rubric.

### Warm-ups and the Reading Room (automatic)

You don't write anything extra for these:

- **Warm-ups** (spaced review) are built from each finished course's **quiz questions** and **key words**. So write quiz questions that make sense on their own, weeks later, without the article in front of the student (avoid “in the story above…”).
- The **Reading Room** lists every case study as a free-choice story. Give each new course a topic in `content/reads.json` → `tags` (`npm run check` warns if a course has no topic).

### Community projects (`content/projects.json`)

Community projects are not mini courses. They are real jobs students do in their town, in four stages (**Plan it**, **Do it** with an activity log, **Show it**, **Reflect and present**). Students upload photos and files at each stage and the teacher signs each stage off. `docs/PROJECTS.md` is generated from this file by `npm run map-doc`.

- **`sites`**: the campuses (Seymour, Wodonga, Shepparton, Benalla). A teacher sets each class's site on the **Projects** page, which decides the local projects they see. Projects with `"site": "any"` show everywhere.
- **`stages`**: the questions students answer at each stage (`fields`: `id`, `label`, optional `hint` and `rows`). `"log": true` adds the activity log. Keep labels short and plain.
- **`tracks`**: which curriculum each stage evidences. A track names its `program` (`vm12` or `vm34`) and lists codes per stage, copied from the official `curriculum-pds.json` or `curriculum-wrs.json`. A teacher offers a project on **one** track, so the whole project is assessed for one VM unit. Never put Literacy codes on a track (one task, one unit).
- **`projects`**: one per real local opportunity. Each needs `id`, `site`, `title`, `issue` (one of the four PDS issue types), `icon`, `tagline`, `summary`, `partner` (`name`, `about`, `url`, optional `more` links and `note`), `ideas`, `evidence`, `safety` and `tracks`.
  - **Real partners only.** Every fact in `summary` and `partner.about` must be on the linked page. If you can't find a source, leave the fact out. Don't say an organisation has agreed to anything; the app tells students to contact them with their teacher first.
  - First Nations organisations: add a `note` saying to approach them through the school's Koorie Engagement Support Officer and follow their protocols.
  - Update `checked` (the date the links were last checked) when you recheck them.
- `npm run check` checks every track code exists, every local project has a source link, and ids are unique.

### Explainer scene kinds

| kind | fields | use for |
|---|---|---|
| `title` | `title`, `sub`, `icon` | opening card |
| `message` | `title`, `sender`, `text` | showing a phone message |
| `stat` | `big`, `title`, `sub` | one striking real number (cite in `sub`) |
| `big` | `title`, `text`, `icon` | a key idea |
| `flag` | `letter`, `title`, `text`, `icon`, optional `pill` (default “Red flag”) and `pillIcon` | one item of a list / mnemonic |
| `steps` | `title`, `steps[]` | a short procedure |
| `end` | `title`, `text`, `icon` | “your mission” call to action |

Every scene needs `say`: the narration, written to be **heard**. Keep it to 1–3 short sentences. After writing or changing narration, run `npm run voices` to record it with a natural Google voice (see `docs/VOICES.md`).

### Diagram types

- `phone-anatomy`: `title`, `sender`, `text`, `callouts[{ flag, label, note }]`. Flags are coloured: Rush, Reaction, Request, Random. Add more colours in `public/css/shared.css` if a new skill needs other labels.
- `flow`: `title`, `steps[{ title, text, icon }]` (3 steps works best).
- `document`: a workplace document such as a payslip or form. Fields: `title`, `docTitle`, `sections[]` (each `{ n?, label, value, strong?, rule? }` or `{ table: { n?, columns, rows } }`), `note`, `callouts[{ n, label, note }]`. Numbered markers line up with the callouts.

### Workbook blocks

Blocks flow onto A4 sheets. Add `"pagebreak": true` to start a new sheet. The cover and the teacher sign-off are added automatically.

| type | fields | what it prints |
|---|---|---|
| `cover` | — | Colour cover: title, real-life skill, name/class fields, contents, QR code to the explainer |
| `goals` | — | Mission, “I can” tick list, how I'll show it, VC links |
| `vocab-match` | `title`, `instructions` | Match words to meanings (from `brief.vocab`) |
| `reading` | `title`, `article` (index), `instructions` | The article in two columns |
| `questions` / `scenarios` | `title`, `instructions`, `items[{ q, lines, levelUp?, boxes? }]` | Numbered questions with writing lines; `levelUp` items get a ★ box |
| `phone-annotate` | `title`, `diagram` (index), `instructions` | Phone message with four labelled annotation slots |
| `sort` | `title`, `instructions`, `cards[{ from, text, answer, flags }]`, optional `choices` (default Scam/Legit/Not sure) and `reasonLabel` | Cards to classify; answers show on the teacher copy |
| `doc-annotate` | `title`, `diagram` (index of a `document` diagram), `instructions`, optional `wordBank[]` and `columns` (two headings, default “What is it?” / “What does it tell you?”) | A document (e.g. payslip) with numbered markers and a table to explain each one |
| `case-study` | `title`, `caseStudy` (index), `items[]` | The case study plus questions |
| `table` | `title`, `instructions`, `columns[]`, `rows[[…]]`, optional `rowHeight` (mm) | Fill-in table; empty strings become ruled cells; row 1 is the worked example |
| `equation` | `parts[{ icon, title, text }]` | Visual “A + B = C” (e.g. clues + what I know = inference) |
| `flow` | `title`, `diagram` (index) | The flow diagram |
| `write` | `title`, `prompt`, `plan[{ label, lines }]`, `starters[]`, `lines`, `check[]` | Extended writing with planning boxes, sentence starters and a self-check |
| `do-it` | `title`, `instructions`, `steps[]`, optional `where`, `need[]`, `photo` (box height in mm), `photoLabel`, `notes[{ label, lines, answer }]`, `evidence[]` | **Hands-on task** done in the real world: tick-off steps, a photo/sketch box, notes, and how the student is showing it (photo, recording, teacher saw it) with teacher initials. VPC courses end with one, and the sign-off box then says “Hands-on task done”. |
| `storyboard` | `title`, `instructions`, optional `frames` (default 6), `columns` (3), `boxHeight` (mm), `hints[]`, `rows[]` (default “We see”, “We hear”) | Storyboard frames for planning a video or ad |
| `levelup-draw` | `title`, `prompt` | ★ Level Up challenge with a blank phone and annotation slots |
| `reflect` | `title`, `rate[]`, `questions[]` | Self-assessment faces + reflection lines |
| `signoff` | — | Teacher check box |

Need a new block (e.g. a resume template, a payslip to annotate, a map)? Add a renderer to `BLOCKS` in `src/views/workbook.js`, style it in `public/css/workbook.css`, and add its name to `BLOCKS` in `scripts/check-content.js`.

### Icons

Write icons as `set:name`:

- `lucide:` [Lucide](https://lucide.dev/icons) (the default set)
- `tabler:` [Tabler outline](https://tabler.io/icons)
- `ph:` [Phosphor fill](https://phosphoricons.com)

All three are open-source and inlined at render time, so they print and work offline.
