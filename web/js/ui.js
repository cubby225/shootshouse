// Screens and controls.
(function () {
  const SH = window.SH, db = SH.db, $ = (i) => document.getElementById(i), N = window.ShootsNative, save = SH.save;
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props || {}); e.append(...kids.filter((k) => k != null)); return e; };
  let note = '', noteAt = 0, voice = null, open = null;

  // ---------- shoot ----------
  const ui = {
    note(m) { note = m; noteAt = performance.now(); $('stat').textContent = m; },
    sized() {}, laser() {}, saved() { if (!$('v-scores').hidden) scores(); lastBox(); },
    state(r, why) {
      const go = $('go'), s = r.state; go.disabled = !r.src; go.textContent = s === 'run' ? 'Finish round' : s === 'ready' || s === 'standby' ? 'Cancel' : 'Start round';
      const f = $('free'); f.disabled = !r.src || !['idle', 'done', 'free'].includes(s); f.textContent = s === 'free' ? 'Stop free shoot' : 'Free shoot';
      if (s === 'free') this.note('Free shoot. Hits are called until you stop. Nothing is timed or saved.');
      if (s === 'done') { this.note(why === 'time' ? 'Time limit reached. Each needed hit not made costs 10 points.' : why === 'stop' ? 'Round ended. Each needed hit not made costs 10 points.' : 'Stage complete.'); lastBox(); }
    },
    tick(r, see) {
      const now = performance.now(); if (now - noteAt < 2600 || now - (this.t || 0) < 400) return; this.t = now;
      const all = Object.keys(db.stage.targets).length, slow = r.fps < 18 ? `, video is slow (${r.fps.toFixed(0)} a second)` : '';
      $('stat').textContent = r.state === 'run' ? 'Round running.' : `Sees ${see.size} of ${all} targets${slow}.` + (see.size < all ? (r.kind === 'demo' ? '' : ' Turning to find the rest during the round is fine.') : ' Ready.');
    },
  };
  const R = (SH.round = new SH.Round($('cv'), ui));
  async function pick(kind) {
    try { await R.use(kind); } catch (e) { R.drop(); ui.note(e && e.name === 'NotFoundError' ? 'No camera found on this device.' : 'The camera is not available here. Allow camera access, or use the demo range.'); $('pick').hidden = false; return; }
    $('pick').hidden = true; $('swap').hidden = false; $('auto').hidden = kind !== 'demo'; $('view').classList.toggle('tap', kind === 'demo'); R.demo = false; ui.state(R);
    ui.note(kind === 'demo' ? 'Demo range. Tap the picture to fire, or press Start round.' : kind === 'glasses' ? 'Connecting to your glasses.' : 'Point the camera at your targets.');
  }
  SH.pick = pick;
  for (const k of ['glasses', 'camera', 'demo']) $('s-' + k).onclick = () => pick(k);
  if (N) $('s-glasses').hidden = false;
  $('swap').onclick = () => { R.drop(); ui.state(R); $('pick').hidden = false; $('swap').hidden = $('auto').hidden = true; $('stat').textContent = 'Pick a view to begin.'; };
  $('go').onclick = () => { if (R.state === 'run') R.finish('stop'); else if (R.state === 'ready' || R.state === 'standby') { R.abort(); ui.note('Cancelled.'); } else { R.demo = false; R.start(); } };
  $('free').onclick = () => R.freeShoot();
  $('auto').onclick = () => { if (['idle', 'done', 'free'].includes(R.state)) { R.demo = true; R.start(); } };
  $('cv').onpointerdown = (e) => { if (!R.src || !R.src.tap) return; const b = $('cv').getBoundingClientRect(); R.src.tap(((e.clientX - b.left) / b.width) * $('cv').width, ((e.clientY - b.top) / b.height) * $('cv').height); };
  function lastBox() {
    const r = R.result || db.rounds[0]; $('last').hidden = !r; if (!r) return; const s = r.score;
    $('last').replaceChildren(el('div', { className: 'num', textContent: s.hf.toFixed(4) }), el('div', { textContent: `${s.points} points in ${s.time.toFixed(2)} s. ${s.a} hit${s.a === 1 ? '' : 's'}, ${s.wide} miss${s.wide === 1 ? '' : 'es'}.` + (s.m ? ` ${s.m} needed hit${s.m === 1 ? '' : 's'} not made: -${s.m * 10}.` : '') }), el('div', { textContent: 'Last hit factor' }), el('button', { className: 'b', style: 'border-color:var(--card);margin-top:10px', textContent: 'Open score sheet', onclick: () => { open = r.id; show('scores'); } }));
  }
  $('shooter').value = db.shooter; $('shooter').oninput = (e) => { db.shooter = e.target.value.trim(); save(); };
  $('gun').onchange = (e) => { db.gun = e.target.value; save(); };
  for (const [id, k] of [['o-live', 'live'], ['o-misses', 'misses'], ['o-record', 'record']]) { $(id).checked = db.set[k]; $(id).onchange = (e) => { db.set[k] = e.target.checked; save(); }; }
  for (const [id, k] of [['o-min', 'min'], ['o-max', 'max'], ['o-sense', 'sense'], ['o-delay', 'delay']]) { $(id).value = db.set[k]; $(id).onchange = (e) => { const v = Math.min(+e.target.max, Math.max(+e.target.min, +e.target.value || 0)); e.target.value = db.set[k] = v; save(); }; }

  // Flashes the screen and times how long the camera takes to see it.
  $('cal').onclick = async () => {
    if (!R.src || R.kind === 'demo') return ui.note('Pick the glasses or camera first, then look at this screen.');
    const c = el('div', { style: 'position:fixed;inset:0;background:#000;color:#777;display:grid;place-items:center;z-index:9;padding:24px;text-align:center;font-size:20px', textContent: 'Look straight at this screen from about 2 ft' }); document.body.append(c);
    const got = [], lum = () => { const x = R.wx, w = R.work.width, h = R.work.height, d = x.getImageData(w >> 2, h >> 2, w >> 1, h >> 1).data; let s = 0; for (let i = 0; i < d.length; i += 404) s += d[i]; return s / (d.length / 404); };
    await new Promise((k) => setTimeout(k, 2500));
    for (let i = 0; i < 7; i++) {
      c.style.background = '#000'; c.textContent = ''; await new Promise((k) => setTimeout(k, 900 + Math.random() * 300)); const base = lum();
      const t0 = await new Promise((k) => requestAnimationFrame(() => { c.style.background = '#fff'; requestAnimationFrame(k); })); let hit = 0;
      while (performance.now() - t0 < 1500 && !hit) { await new Promise((k) => setTimeout(k, 4)); if (lum() > base + 25) hit = R.pt - t0; } if (hit > 0) got.push(hit);
    }
    c.remove(); if (got.length < 4) return ui.note('Could not see the flash. Dim the room, hold the screen closer and try again.');
    got.sort((a, b) => a - b); db.set.delay = Math.round(got[got.length >> 1] / 10) * 10; $('o-delay').value = db.set.delay; save(); ui.note(`Video delay is about ${db.set.delay} ms. Times are now corrected.`);
  };

  // ---------- voice ----------
  function heard(t) {
    t = t.toLowerCase();
    if (/\b(stop|finish|finished|cease)\b/.test(t)) { if (R.state === 'run') R.finish('stop'); else if (R.state === 'free') R.freeShoot(); else if (R.state !== 'idle' && R.state !== 'done') R.abort(); return; }
    if (/\bfree (shoot|shot|fire|mode|style)/.test(t)) { if (R.state !== 'free') R.freeShoot(); return; }
    if (/\b(shooter ready|i'?m ready|ready|start|begin|go hot|let'?s go)\b/.test(t) && (R.state === 'idle' || (R.state === 'done' && performance.now() - R.pt < 2000 && Date.now() - (R.result ? R.result.at : 0) > 3500))) { R.demo = false; if (R.src) R.start(); }
  }
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  $('voice').onclick = () => {
    const off = (m) => { const v = voice; voice = null; $('voice').textContent = 'Voice start: off'; if (v && v.stop) v.stop(); if (m) ui.note(m); };
    if (voice) return N ? (N.stopSpeech(), off()) : off();
    if (N) { N.startSpeech(); voice = {}; }
    else if (Rec) {
      voice = new Rec(); voice.continuous = true; voice.interimResults = false; voice.lang = 'en-US'; const me = voice;
      voice.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) heard(e.results[i][0].transcript); };
      voice.onerror = (e) => { if (/not-allowed|audio-capture|service/.test(e.error)) off('Voice start is not available here. Use the Start button.'); };
      voice.onend = () => { if (voice === me) setTimeout(() => { try { voice === me && me.start(); } catch (x) {} }, 250); };
      try { voice.start(); } catch (e) { return off('Voice start is not available here.'); }
    } else return ui.note('This browser has no voice input. Use the Start button.');
    $('voice').textContent = 'Voice start: on'; ui.note('Say "ready" to start a round, "free shoot" to practice, "stop" to end.'); SH.sound.init();
  };
  // Messages from the Android app.
  SH.native = (kind, data) => {
    if (kind === 'speech') heard(data); else if (kind === 'note') ui.note(data);
    // "Hey Meta, start Shoots House" lands here: go straight to a round with the saved stage.
    else if (kind === 'launch') { show('shoot'); (R.kind === 'glasses' ? Promise.resolve() : pick('glasses')).then(() => { const t0 = Date.now(), w = setInterval(() => { if (Date.now() - t0 > 20000) clearInterval(w); else if (R.pt && performance.now() - R.pt < 500 && R.list().size) { clearInterval(w); R.start(); } }, 200); }); }
  };

  // ---------- stage and printing ----------
  const st = () => db.stage, ids = () => Object.keys(st().targets).map(Number).sort((a, b) => a - b);
  function stage() {
    $('st-title').value = st().title; $('st-n').value = ids().length; $('st-hits').value = st().hits;
    $('grid').replaceChildren(...SH.CODES.map((_, i) => { const k = st().targets[i]; return el('button', { className: 't ' + (k || ''), ariaLabel: `Target ${i + 1}, ${k === 'ns' ? 'no-shoot' : k ? 'in the stage' : 'out'}`, onclick: () => { if (!k) st().targets[i] = 'shoot'; else if (k === 'shoot') st().targets[i] = 'ns'; else delete st().targets[i]; if (!Object.values(st().targets).includes('shoot')) st().targets[i] = 'shoot'; save(); stage(); $('grid').children[i].focus(); } }, String(i + 1), el('small', { textContent: k === 'ns' ? 'No-shoot' : k ? 'Shoot' : 'Out' })); }));
    sheet();
  }
  function sheet() {
    const x = $('sheet').getContext('2d'), z = 60, S = SH.SHEET, b = S.box, k = S.stroke, t = S.tag, id = ids()[0], Q = (a, c, d, e) => x.fillRect(a * z, c * z, (d - a) * z, (e - c) * z);
    x.fillStyle = '#fff'; x.fillRect(0, 0, 510, 660); x.fillStyle = '#000'; Q(b.x0, b.y0, b.x1, b.y1); x.fillStyle = '#fff'; Q(b.x0 + k, b.y0 + k, b.x1 - k, b.y1 - k); x.fillStyle = '#000'; Q(t.x0, t.y0, t.x0 + t.size, t.y0 + t.size); x.fillStyle = '#fff';
    for (let i = 0; i < 16; i++) if (SH.CODES[id][i] === '1') { const a = t.x0 + (1 + (i & 3)) * S.cell, c = t.y0 + (1 + (i >> 2)) * S.cell; Q(a, c, a + S.cell + 0.02, c + S.cell + 0.02); }
    x.fillStyle = '#000'; x.font = '700 13px Arial'; x.fillText('Title', 105, 72); Q(2.35, 1.23, 6.75, 1.25); x.fillText('Order no.', 105, 606); Q(2.85, 10.13, 4.6, 10.15); if ($('p-title').checked) x.fillText(st().title, 147, 70); if ($('p-order').checked) x.fillText('1', 178, 604); x.fillStyle = '#777'; x.font = '9px Arial'; x.fillText('Target ' + (id + 1), 345, 606);
  }
  $('st-title').oninput = (e) => { st().title = e.target.value || 'Stage'; save(); sheet(); };
  $('st-hits').onchange = (e) => { st().hits = e.target.value = Math.min(10, Math.max(1, Math.round(+e.target.value) || 1)); save(); };
  $('st-n').onchange = (e) => { const n = Math.min(50, Math.max(1, Math.round(+e.target.value) || 1)), old = st().targets; st().targets = {}; for (let i = 0; i < n; i++) st().targets[i] = old[i] || 'shoot'; if (!Object.values(st().targets).includes('shoot')) st().targets[0] = 'shoot'; save(); stage(); };
  $('p-title').onchange = $('p-order').onchange = sheet;
  const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
  async function give(name, blob, say) {
    if (N) { // the Android app takes files in pieces
      const u = new Uint8Array(await blob.arrayBuffer()); N.fileBegin(name, blob.type); for (let i = 0; i < u.length; i += 390000) N.filePart(b64(u.subarray(i, i + 390000))); N.fileEnd(blob.type === 'application/pdf'); return;
    }
    const d = window.claude && window.claude.use ? await window.claude.use('downloads') : null;
    if (window.claude && window.claude.use) { if (!d) return say('Saving files is not available in this view.'); try { await d.save({ filename: name, data: blob }); say('Saved ' + name + '.'); } catch (e) { say('The file was not saved.'); } return; }
    const u = URL.createObjectURL(blob); el('a', { href: u, download: name }).click(); setTimeout(() => URL.revokeObjectURL(u), 6e4); say('Saved ' + name + '. Open it and print at 100%.');
  }
  const print = (list, name) => give(name, new Blob([SH.makePdf(list)], { type: 'application/pdf' }), (m) => ($('p-note').textContent = m));
  const sheetOf = (id, i) => ({ id, title: $('p-title').checked ? st().title : '', order: $('p-order').checked ? i + 1 : '' });
  $('p-stage').onclick = () => print(ids().map(sheetOf), 'targets-' + (st().title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'stage') + '.pdf');
  $('p-all').onclick = () => print(SH.CODES.map((_, id) => ({ id })), 'targets-1-50.pdf');

  // ---------- armory ----------
  const ART = { pistol: 'M8 10h92v14H76l-3 6H56l-2 18H34l5-24H8z', rifle: 'M2 20h30l6-6h24v-6h18v6h36v5h2v4h-2v3H84l-2 6H70l4 16H62l-5-16H46l-4 12H32l3-12-9-2-22 8H2z' };
  let edit = null;
  function armory() {
    $('guns').replaceChildren(...db.guns.map((g) => {
      const rs = db.rounds.filter((r) => r.gunId === g.id || r.gun.name === g.name), best = rs.reduce((m, r) => Math.max(m, r.score.hf), 0), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      svg.setAttribute('viewBox', '0 0 120 52'); svg.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ART[g.kind]); svg.append(p); const l = document.createElementNS('http://www.w3.org/2000/svg', 'path'); l.setAttribute('d', g.kind === 'pistol' ? 'M101 17h19' : 'M119 21h1'); l.setAttribute('stroke', g.color === 'green' ? '#0b7a2b' : '#c8201a'); l.setAttribute('stroke-width', '3'); svg.append(l);
      return el('div', { className: 'gun' }, svg, el('div', {}, el('div', { className: 'num', textContent: g.name }), el('div', { textContent: `${g.kind === 'rifle' ? 'Rifle' : 'Pistol'}, ${g.color} laser. ` + (rs.length ? `${rs.length} round${rs.length > 1 ? 's' : ''}, best hit factor ${best.toFixed(4)}` : 'No rounds yet') })),
        el('div', { className: 'row' }, el('button', { className: 'b' + (g.id === db.gun ? ' k' : ''), textContent: g.id === db.gun ? 'In use' : 'Use', onclick: () => { db.gun = g.id; save(); armory(); } }), el('button', { className: 'b', textContent: 'Edit', onclick: () => { edit = g.id; $('g-name').value = g.name; $('g-kind').value = g.kind; $('g-color').value = g.color; form(); $('g-name').focus(); } }), db.guns.length > 1 ? el('button', { className: 'b', textContent: 'Remove', onclick: () => { db.guns = db.guns.filter((q) => q.id !== g.id); if (db.gun === g.id) db.gun = db.guns[0].id; if (edit === g.id) { edit = null; form(); } save(); armory(); } }) : null));
    }));
    form();
  }
  const form = () => { $('gf-h').textContent = edit ? 'Edit gun' : 'Add a laser gun'; $('g-save').textContent = edit ? 'Save changes' : 'Add to armory'; $('g-cancel').hidden = !edit; };
  $('g-cancel').onclick = () => { edit = null; $('gf').reset(); form(); };
  $('gf').onsubmit = (e) => { e.preventDefault(); const v = { name: $('g-name').value.trim(), kind: $('g-kind').value, color: $('g-color').value }; if (!v.name) return; if (edit) { const g = db.guns.find((q) => q.id === edit), was = g.name; Object.assign(g, v); db.rounds.forEach((r) => { if (r.gun.name === was) r.gun.name = v.name; }); } else { const g = { id: 'g' + Date.now(), ...v }; db.guns.push(g); db.gun = g.id; } edit = null; $('gf').reset(); save(); armory(); };
  function guns() { $('gun').replaceChildren(...db.guns.map((g) => el('option', { value: g.id, textContent: g.name, selected: g.id === db.gun }))); }

  // ---------- scores ----------
  const table = (heads, rows) => el('div', { className: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ...heads.map((h) => el('th', { textContent: h, scope: 'col' })))), el('tbody', {}, ...rows)));
  const tr = (cells, p) => el('tr', p || {}, ...cells.map((c) => (c instanceof Node ? el('td', {}, c) : el('td', { textContent: c }))));
  function scores() {
    const box = $('v-scores'), r = db.rounds.find((q) => q.id === open); if (r) return sheetOfRound(box, r);
    if (!db.rounds.length) return box.replaceChildren(el('h2', { textContent: 'Scores' }), el('p', { textContent: 'No rounds yet. Shoot one and its score sheet shows up here.' }));
    const g = new Map(); for (const q of db.rounds) { const k = `${q.stage.title}|${q.stage.hits}|${JSON.stringify(q.stage.targets)}`; g.has(k) ? g.get(k).push(q) : g.set(k, [q]); }
    box.replaceChildren(el('h2', { textContent: 'Scores' }), ...[...g.values()].map((l) => { const s = l[0].stage, n = Object.values(s.targets).filter((k) => k === 'shoot').length; return el('div', { className: 'stack' }, el('h3', { textContent: `${s.title}: ${n} target${n > 1 ? 's' : ''}, ${s.hits} hit${s.hits > 1 ? 's' : ''} each, ${n * s.hits * 5} points` }), table(['#', 'Shooter', 'Hit factor', 'Time', 'Pts', 'Hits', 'Misses', 'Not hit', 'NS', 'Proc', 'Stage pts', '%', 'Gun'], SH.rank(l).map((q) => { const t = tr([q.place, el('button', { textContent: q.shooter + (q.demo ? ' (demo)' : ''), onclick: () => { open = q.id; scores(); } }), q.score.hf.toFixed(4), q.score.time.toFixed(2), q.score.points, q.score.a, q.score.wide, q.score.m, q.score.ns, q.score.proc, q.stagePoints.toFixed(4), q.pct.toFixed(2), q.gun.name]); t.children[2].className = 'hf'; return t; }))); }));
  }
  function sheetOfRound(box, r) {
    const again = () => { r.score = SH.scoreRound(r.stage, r.shots, r.proc); save(); sheetOfRound(box, r); }, s = r.score, stat = (n, l) => el('div', {}, el('span', { className: 'num', textContent: n }), l), vid = el('div', { className: 'stack' });
    if (r.video) SH.video.get(r.id).then((b) => { if (!b) return vid.append(el('p', { textContent: 'This video is no longer on this device.' })); const v = el('video', { controls: true, playsInline: true, src: URL.createObjectURL(b) }), m = el('p'); vid.append(v, el('div', { className: 'row' }, el('button', { className: 'b', textContent: 'Save video', onclick: () => give(`round-${new Date(r.at).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${/mp4/.test(b.type) ? 'mp4' : 'webm'}`, b, (t) => (m.textContent = t)) })), m); }).catch(() => {}); else vid.append(el('p', { textContent: 'No video for this round.' }));
    let prev = 0; const shots = r.shots.map((q, i) => { const k = q.target != null && r.stage.targets[q.target], c = q.hit ? (k === 'ns' ? 'No-shoot' : 'A') : 'Miss', sp = i ? '+' + (q.t - prev).toFixed(2) : 'first'; prev = q.t; return tr([i + 1, q.target != null ? 'Target ' + (q.target + 1) : 'Off target', c, q.t.toFixed(2), sp, q.target != null ? el('button', { textContent: q.hit ? 'Make it a miss' : 'Make it a hit', onclick: () => { q.hit = !q.hit; again(); } }) : '']); });
    box.replaceChildren(el('div', { className: 'row' }, el('button', { className: 'b', textContent: 'All scores', onclick: () => { open = null; scores(); } })), el('h2', { textContent: `${r.shooter}, ${r.stage.title}` }), el('p', { textContent: `${new Date(r.at).toLocaleString()} with ${r.gun.name}${r.demo ? ', on the demo range' : ''}` }),
      el('div', { className: 'big' }, stat(s.hf.toFixed(4), 'hit factor'), stat(s.time.toFixed(2), 'seconds'), stat(`${s.points}/${s.max}`, 'points'), stat(s.a, 'hits'), stat(s.wide, 'missed shots'), stat(s.m, 'not hit (-10 each)'), stat(s.ns, 'no-shoots'), stat(s.proc, 'procedurals')),
      el('div', { className: 'cols' }, vid, el('div', { className: 'stack' }, el('h3', { textContent: 'Shots' }), shots.length ? table(['#', 'Target', 'Call', 'Time', 'Split', 'Fix'], shots) : el('p', { textContent: 'No shots were seen.' }), el('h3', { textContent: 'Targets' }), table(['Target', 'Kind', 'Hits', 'Not hit', 'NS'], s.targets.map((t) => tr([t.id + 1, t.kind === 'ns' ? 'No-shoot' : 'Shoot', t.a, t.m, t.ns]))),
        el('div', { className: 'row' }, el('button', { className: 'b', textContent: 'Add procedural', onclick: () => { r.proc++; again(); } }), el('button', { className: 'b', textContent: 'Remove procedural', disabled: !r.proc, onclick: () => { r.proc--; again(); } }), el('button', { className: 'b', textContent: 'Delete round', onclick: (e) => { if (e.target.dataset.sure) { db.rounds = db.rounds.filter((q) => q.id !== r.id); SH.video.del(r.id).catch(() => {}); if (R.result === r) R.result = null; open = null; save(); scores(); lastBox(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to delete'; } } })))));
  }

  function show(v) {
    for (const b of document.querySelectorAll('nav button')) b.dataset.v === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
    for (const n of ['shoot', 'stage', 'armory', 'scores']) $('v-' + n).hidden = n !== v;
    if (v === 'shoot') { guns(); lastBox(); } else if (v === 'stage') stage(); else if (v === 'armory') armory(); else scores(); window.scrollTo(0, 0);
  }
  document.querySelectorAll('nav button').forEach((b) => (b.onclick = () => { if (b.dataset.v === 'scores') open = null; show(b.dataset.v); }));
  show('shoot'); if (N && N.ready) N.ready();
})();
