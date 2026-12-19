// Level Up — small progressive enhancements. Everything works without JS
// except read-aloud and the auto-playing explainer.
(() => {
  const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
  let voice = null;
  // Prefer neural voices: Edge's free "Natural" voices, then Google's online voices,
  // then any Australian, British or other English voice.
  const pickVoice = () => {
    if (!synth) return;
    const vs = synth.getVoices().filter((v) => v.lang.replace('_', '-').startsWith('en'));
    // Browsers don't say which voices are male or female, so go by the name.
    const want = document.body.dataset.voice;
    const MALE = /\bMale\b|William|James|Ryan|Guy|Christopher|Daniel|George|Thomas|Liam|Mark\b|David|Brian|Eric|Roger|Andrew|Davis|Tony|Jason|Duncan|Elliot|Oliver|Fred|Alex\b|Aaron|Arthur|Gordon|Mitchell|Connor|Noah|Ethan|Luke|Ken\b|Neil/i;
    const FEMALE = /\bFemale\b|Natasha|Catherine|Karen|Hayley|Libby|Sonia|Aria|Jenny|Zira|Hazel|Susan|Samantha|Moira|Tessa|Fiona|Victoria|Kate|Serena|Annette|Carly|Elsie|Freya|Joanne|Tina|Clara|Emily|Ava\b|Allison|Michelle|Nancy|Sara|Maisie|Abbi|Bella|Hollie|Olivia|Heather|Linda/i;
    const score = (v) => {
      const lang = v.lang.replace('_', '-');
      let n = 0;
      if (want === 'male') n += MALE.test(v.name) ? 200 : FEMALE.test(v.name) ? -200 : 0;
      if (want === 'female') n += FEMALE.test(v.name) ? 200 : MALE.test(v.name) ? -200 : 0;
      if (/Natural|Neural/i.test(v.name)) n += 100;
      else if (/Online|Google/i.test(v.name)) n += 60;
      if (lang === 'en-AU') n += 30; else if (lang === 'en-GB') n += 15; else if (lang === 'en-NZ') n += 20;
      if (v.localService === false) n += 5;
      return n;
    };
    voice = vs.sort((a, b) => score(b) - score(a))[0] || null;
  };
  if (synth) { pickVoice(); synth.onvoiceschanged = pickVoice; }

  const baseRate = document.body.dataset.rl === 'support' ? 0.82 : 0.95;
  function speak(text, { onend, rate = baseRate } = {}) {
    if (!synth) { onend && setTimeout(onend, 3000); return null; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || 'en-AU';
    u.rate = rate;
    if (onend) u.onend = onend;
    synth.speak(u);
    return u;
  }
  const clean = (el) => el.innerText.replace(/\s+/g, ' ').trim();

  // ----- Text size (remembered per device) -----
  const root = document.documentElement;
  // (The saved size is applied by a tiny script in <head>, before the page is drawn.)
  // Only the Aa button: <html> itself carries data-textsize (the chosen size).
  document.querySelectorAll('button[data-textsize-toggle]').forEach((b) => b.addEventListener('click', () => {
    const next = ((Number(root.dataset.textsize) || 0) + 1) % 3;
    root.dataset.textsize = next;
    try { localStorage.setItem('lu-textsize', next); } catch {}
  }));

  // ----- Read-aloud buttons -----
  let speakingBtn = null;
  const stopSpeaking = () => { synth?.cancel(); speakingBtn?.classList.remove('speaking'); speakingBtn = null; };
  const clip = new Audio();
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-read],button[data-say]');
    if (!btn) return;
    if (speakingBtn === btn) { stopSpeaking(); clip.pause(); return; }
    stopSpeaking(); clip.pause();
    // A recording made with npm run voices sounds best; otherwise use the browser's voice.
    if (btn.dataset.audio) {
      speakingBtn = btn; btn.classList.add('speaking');
      clip.src = btn.dataset.audio;
      clip.playbackRate = baseRate < 0.9 ? 0.9 : 1;
      clip.onended = clip.onpause = () => { btn.classList.remove('speaking'); if (speakingBtn === btn) speakingBtn = null; };
      clip.onerror = () => { delete btn.dataset.audio; btn.classList.remove('speaking'); speakingBtn = null; btn.click(); };
      clip.play().catch(() => {});
      return;
    }
    if (!synth) { alert('Read-aloud isn’t available in this browser.'); return; }
    let text = btn.dataset.say;
    if (btn.dataset.read) {
      const target = document.querySelector(btn.dataset.read);
      if (!target) return;
      const copy = target.cloneNode(true);
      copy.querySelectorAll('button, .read-btn, .say, .source').forEach((n) => n.remove());
      document.body.appendChild(copy); copy.style.position = 'absolute'; copy.style.left = '-9999px';
      text = clean(copy); copy.remove();
    }
    speakingBtn = btn; btn.classList.add('speaking');
    speak(text, { onend: () => { btn.classList.remove('speaking'); if (speakingBtn === btn) speakingBtn = null; } });
  });

  // ----- Explainer player -----
  document.querySelectorAll('[data-explainer]').forEach((ex) => {
    const scenes = [...ex.querySelectorAll('.ex-scene')];
    const bars = [...ex.querySelectorAll('.ex-progress span')];
    const caption = ex.querySelector('.ex-caption');
    const player = new Audio();
    const hasRecordings = scenes.some((sc) => sc.dataset.audio);
    let i = 0, playing = false, timer = null, raf = null, voiceOn = !!synth || hasRecordings, startT = 0, dur = 0;
    // Scenes are designed on a 960x540 canvas and scaled to fit, like a video.
    const stage = ex.querySelector('.ex-stage');
    const fit = () => { stage.style.setProperty('--k', stage.clientWidth / 960); stage.classList.add('fitted'); };
    fit(); new ResizeObserver(fit).observe(stage);

    const durationFor = (t) => Math.max(3500, t.split(/\s+/).length * 420);
    const label = ex.querySelector('[data-ex-voice-label]');
    function showVoice() {
      if (!label) return;
      label.textContent = !voiceOn ? 'Voice off'
        : scenes[i].dataset.audio ? `Recorded voice: ${ex.dataset.recordedVoice || 'Google'}`
        : voice ? `Browser voice: ${voice.name}` : 'No voice available in this browser';
    }
    if (synth) synth.addEventListener?.('voiceschanged', () => setTimeout(showVoice, 0));
    function show(n) {
      i = Math.max(0, Math.min(scenes.length - 1, n));
      scenes.forEach((s, k) => s.classList.toggle('active', k === i));
      bars.forEach((b, k) => { b.classList.toggle('past', k < i); b.querySelector('i').style.width = k < i ? '100%' : '0'; });
      caption.textContent = scenes[i].dataset.say || '';
      showVoice();
    }
    function tick() {
      const p = Math.min(1, (performance.now() - startT) / dur);
      bars[i].querySelector('i').style.width = (p * 100) + '%';
      if (playing) raf = requestAnimationFrame(tick);
    }
    function advance() {
      if (!playing) return;
      if (i < scenes.length - 1) { show(i + 1); run(); } else { stop(); bars.forEach((b) => b.classList.add('past')); }
    }
    function run() {
      clearTimeout(timer); cancelAnimationFrame(raf); player.pause(); player.onended = null;
      const text = scenes[i].dataset.say || '';
      dur = durationFor(text); startT = performance.now(); tick();
      const rec = scenes[i].dataset.audio;
      if (voiceOn && rec) {
        // Recorded narration (Google natural voice). Foundation readers hear it a little slower.
        synth?.cancel();
        player.src = rec;
        player.playbackRate = baseRate < 0.9 ? 0.9 : 1;
        player.onended = () => { timer = setTimeout(advance, 600); };
        player.onloadedmetadata = () => { if (isFinite(player.duration)) { dur = player.duration * 1000 / player.playbackRate; startT = performance.now(); } };
        player.onerror = () => { player.onerror = null; delete scenes[i].dataset.audio; run(); };
        player.play().catch(() => { timer = setTimeout(advance, dur); });
      } else if (voiceOn) {
        let ended = false;
        speak(text, { onend: () => { if (!ended) { ended = true; timer = setTimeout(advance, 700); } } });
        // Safety net if the speech engine never fires onend.
        timer = setTimeout(() => { if (!ended) { ended = true; advance(); } }, dur + 6000);
      } else {
        timer = setTimeout(advance, dur);
      }
    }
    function play() { playing = true; ex.classList.add('playing', 'started'); if (i === scenes.length - 1) show(0); run(); }
    function stop() { playing = false; ex.classList.remove('playing'); clearTimeout(timer); cancelAnimationFrame(raf); synth?.cancel(); player.pause(); }

    ex.querySelector('[data-ex-play]').addEventListener('click', play);
    ex.querySelector('[data-ex-toggle]').addEventListener('click', () => (playing ? stop() : play()));
    ex.querySelector('[data-ex-next]').addEventListener('click', () => { show(i + 1); playing ? run() : null; });
    ex.querySelector('[data-ex-prev]').addEventListener('click', () => { show(i - 1); playing ? run() : null; });
    ex.querySelector('[data-ex-cc]').addEventListener('click', (e) => {
      const on = ex.classList.toggle('no-cc'); e.currentTarget.setAttribute('aria-pressed', String(!on));
    });
    const vbtn = ex.querySelector('[data-ex-voice]');
    if (!voiceOn) vbtn.setAttribute('aria-pressed', 'false');
    vbtn.addEventListener('click', () => {
      voiceOn = synth || hasRecordings ? !voiceOn : false; vbtn.setAttribute('aria-pressed', String(voiceOn));
      if (!voiceOn) { synth?.cancel(); player.pause(); }
      showVoice();
      if (playing) run();
    });
    document.addEventListener('keydown', (e) => {
      if (e.target.closest('input,textarea,select')) return;
      if (e.key === 'ArrowRight') { show(i + 1); if (playing) run(); }
      if (e.key === 'ArrowLeft') { show(i - 1); if (playing) run(); }
      if (e.key === ' ' && document.body.classList.contains('board')) { e.preventDefault(); playing ? stop() : play(); }
    });
    show(0);
  });

  // ----- Open / close all curriculum cards -----
  document.querySelectorAll('[data-cards]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('details.cm-card').forEach((d) => { d.open = b.dataset.cards === 'open'; });
  }));

  // ----- "Where?" pop-up on the curriculum map (staff) -----
  const modal = document.getElementById('where-modal');
  if (modal) {
    const bodyEl = modal.querySelector('[data-where-body]');
    document.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-where]');
      if (!btn) return;
      e.preventDefault();
      bodyEl.innerHTML = '<p class="muted">Loading…</p>';
      modal.showModal();
      try {
        const res = await fetch(btn.dataset.where, { headers: { 'X-Fragment': '1' } });
        bodyEl.innerHTML = res.ok ? await res.text() : '<p>Couldn’t load this. Try opening the link in a new tab.</p>';
      } catch { bodyEl.innerHTML = '<p>Couldn’t load this. Check your connection.</p>'; }
    });
    modal.querySelector('[data-where-close]').addEventListener('click', () => modal.close());
    // Click outside the box closes it.
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
  }

  // ----- Confetti for new badges / unlocks -----
  document.querySelectorAll('[data-confetti]').forEach((box) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#c6f432', '#ffc53d', '#ff6b4a', '#4d7cfe', '#b57bff', '#ff5fa2', '#2ec4b6'];
    for (let k = 0; k < 40; k++) {
      const c = document.createElement('span');
      c.className = 'confetti';
      c.style.left = Math.random() * 100 + '%';
      c.style.background = colors[k % colors.length];
      c.style.animationDuration = 1.2 + Math.random() * 1.6 + 's';
      c.style.animationDelay = Math.random() * 0.6 + 's';
      box.appendChild(c);
      setTimeout(() => c.remove(), 4000);
    }
  });
})();

// Program tabs scroll sideways on narrow screens: bring the selected one into view.
for (const nav of document.querySelectorAll('.prog-switch')) {
  const on = nav.querySelector('.prog-tab.on');
  if (on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - 12;
}

// Warm-up: one question at a time, with the answer straight away. Without this script the
// page still works as one plain form.
(() => {
  const form = document.querySelector('[data-warmup]');
  if (!form) return;
  const qs = [...form.querySelectorAll('.wu-q')];
  const dots = [...form.querySelectorAll('.wu-dots span')];
  const svg = (name) => `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${name === 'ok' ? '<path d="M20 6 9 17l-5-5"/>' : '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>'}</svg>`;
  let at = 0;
  const show = (i) => {
    at = i;
    qs.forEach((q, n) => q.classList.toggle('on', n === i));
    dots.forEach((d, n) => d.classList.toggle('now', n === i));
    qs[i].querySelector('input[type=radio]')?.focus({ preventScroll: true });
  };
  form.classList.add('js');
  show(0);

  qs.forEach((q, i) => {
    const next = q.querySelector('[data-wu-next]');
    const fb = q.querySelector('.wu-fb');
    q.addEventListener('change', async (e) => {
      if (!e.target.matches('input[type=radio]') || q.classList.contains('locked')) return;
      q.classList.add('locked');
      const chosen = e.target.value;
      // Keep the choice but stop it being changed (a disabled radio would not be sent).
      q.querySelectorAll('input[type=radio]').forEach((r) => { if (r !== e.target) r.disabled = true; });
      e.target.addEventListener('click', (ev) => ev.preventDefault());
      let data = null;
      try {
        const res = await fetch('/warmup/check', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ item: q.dataset.item, chosen }) });
        if (res.ok) data = await res.json();
      } catch { /* offline: carry on without instant feedback */ }
      if (data) {
        const opts = [...q.querySelectorAll('.opt')];
        opts[data.answer]?.classList.add('opt-answer');
        if (!data.right) e.target.closest('.opt').classList.add('opt-wrong');
        fb.classList.toggle('miss', !data.right);
        fb.innerHTML = `<strong>${svg(data.right ? 'ok' : 'miss')} ${data.right ? 'Yes. You remembered it.' : 'Not this time. It will come back tomorrow.'}</strong><p>${data.explain}</p>`;
        dots[i]?.classList.add(data.right ? 'ok' : 'miss');
      }
      next.hidden = false;
      next.focus({ preventScroll: true });
    });
    next.addEventListener('click', () => {
      if (i === qs.length - 1) { qs.forEach((x) => x.querySelectorAll('input[type=radio]:not(:checked)').forEach((r) => { r.disabled = true; })); form.submit(); }
      else { show(i + 1); form.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    });
  });
})();

// "My own idea": typing in the box picks that option.
document.querySelectorAll('.pick-opt.own input[type=text]').forEach((t) => {
  t.addEventListener('input', () => { t.closest('.pick-opt').querySelector('input[type=radio]').checked = true; });
});

// ---------- Add your work (Show it step) ----------
// Photos are shrunk on the phone before upload (quicker on mobile data). Redrawing
// them also drops hidden location (GPS) data. Other files go up as they are.
(function () {
  const box = document.querySelector('[data-uploads]');
  if (!box) return;
  const uploadUrl = box.dataset.uploads; // where to send files (a skill's or a project stage's)
  const max = Number(box.dataset.max) || 5;
  const list = box.querySelector('[data-up-list]');
  const status = box.querySelector('[data-up-status]');
  const actions = box.querySelector('.up-actions');
  const linkBox = box.querySelector('.up-link');
  const LIMIT = 10 * 1024 * 1024;
  const say = (text, bad) => { status.textContent = text; status.classList.toggle('bad', !!bad); };
  const refresh = () => { const full = list.children.length >= max; actions.hidden = full; if (linkBox) linkBox.hidden = full; };

  async function shrink(file) {
    if (!file.type.startsWith('image/')) return { blob: file, name: file.name };
    try {
      const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
      if (blob) return { blob, name: (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg' };
    } catch (e) { /* fall back to the original file */ }
    return { blob: file, name: file.name };
  }

  function send(blob, name, label) {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', uploadUrl);
      xhr.setRequestHeader('Accept', 'application/json');
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(name || 'file'));
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) say(`Uploading ${label}… ${Math.round((e.loaded / e.total) * 100)}%`); };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch (e) { /* ignore */ }
        if (xhr.status === 200 && data.html) { list.insertAdjacentHTML('beforeend', data.html); refresh(); resolve(true); }
        else { say(data.error || 'That didn’t upload. Try again.', true); resolve(false); }
      };
      xhr.onerror = () => { say('No connection. Check your internet and try again.', true); resolve(false); };
      xhr.send(blob);
    });
  }

  box.addEventListener('change', async (e) => {
    const input = e.target.closest('[data-up-input]');
    if (!input || !input.files.length) return;
    const files = [...input.files].slice(0, Math.max(0, max - list.children.length));
    input.value = '';
    let ok = 0;
    for (const [i, file] of files.entries()) {
      const label = files.length > 1 ? `${i + 1} of ${files.length}` : (file.type.startsWith('image/') ? 'your photo' : 'your file');
      say(`Getting ${label} ready…`);
      const { blob, name } = await shrink(file);
      if (blob.size > LIMIT) { say(`${file.name} is too big (10 MB is the limit).`, true); continue; }
      if (await send(blob, name, label)) ok++;
    }
    if (ok) say(ok === 1 ? 'Added. Your teacher will see it when you send this in.' : `Added ${ok} things. Your teacher will see them when you send this in.`);
  });

  box.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-up-delete]');
    if (!form) return;
    e.preventDefault();
    const res = await fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' } }).catch(() => null);
    if (res && res.ok) { form.closest('li').remove(); refresh(); say('Removed.'); }
    else say('That couldn’t be removed. Try again.', true);
  });
})();
