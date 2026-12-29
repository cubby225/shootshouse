// Runs a round: start call, random delay, beep, scoring as frames arrive, overlay and recording.
(function () {
  const SH = window.SH, S = SH.SHEET, F = '"Barlow Condensed","Roboto Condensed","Arial Narrow",sans-serif';
  const HIT = '#ffd84a', MISS = '#ff4b3e', DONE = '#54e08a';
  SH.gun = () => SH.db.guns.find((g) => g.id === SH.db.gun) || SH.db.guns[0] || { name: 'No gun', color: 'red' };
  class Round {
    constructor(canvas, ui) {
      this.cv = canvas; this.x = canvas.getContext('2d', { alpha: false }); this.ui = ui; this.work = document.createElement('canvas'); this.wx = this.work.getContext('2d', { willReadFrequently: true, alpha: false });
      this.tr = new SH.Tracker(); this.la = new SH.LaserFinder(); this.state = 'idle'; this.shots = []; this.fx = []; this.fps = 0; this.zero = 0; this.timers = [];
    }
    async use(kind) { this.drop(); this.kind = kind; this.src = await SH.sources[kind]((...a) => this.frame(...a), (m) => this.ui.note(m)); }
    drop() { if (this.src) this.src.stop(); this.src = null; this.kind = null; this.tr.reset(); this.la.reset(); if (this.state !== 'idle' && this.state !== 'done') this.abort(); }
    list() { const t = SH.db.stage.targets, m = new Map(); for (const [i, o] of this.tr.t) if (t[i]) m.set(i, o); return m; }
    frame(im, w, h, t) {
      if (t <= this.pt) return;
      // The scorer works at up to 1280 on the long side, the most the glasses send.
      const k = Math.min(1, 1280 / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k);
      if (this.work.width !== W || this.work.height !== H) { this.work.width = this.cv.width = W; this.work.height = this.cv.height = H; this.tr.reset(); this.la.reset(); this.ui.sized(W, H); }
      this.wx.drawImage(im, 0, 0, W, H); const d = this.wx.getImageData(0, 0, W, H).data, gun = SH.gun(), a = performance.now();
      this.la.color = gun.color; this.la.sense = SH.db.set.sense; this.la.gapMs = 45;
      this.tr.step(d, W, H, t, Object.keys(SH.db.stage.targets).map(Number)); const see = this.list(), shot = this.la.step(d, W, H, t, see);
      this.ms = performance.now() - a; if (this.pt) this.fps += 0.1 * (1000 / Math.max(1, t - this.pt) - this.fps); this.pt = t;
      if (shot) this.shot(shot, t, see);
      if (this.state === 'run' && t - this.zero > SH.db.set.limit * 1000) this.finish('time');
      this.draw(im, W, H, t, see); this.ui.tick(this, see);
    }
    shot(p, t, see) {
      const at = SH.placeHit(see, p.x, p.y), hit = !!(at && at.inside); this.ui.laser(hit);
      if (this.state === 'free') {
        const ns = hit && SH.db.stage.targets[at.id] === 'ns', kind = ns ? 'ns' : hit ? 'shoot' : 'miss'; this.free[hit && !ns ? 'hits' : 'misses']++;
        this.shots.push({ target: at ? at.id : null, hit, u: at && at.u, v: at && at.v }); if (this.shots.length > 40) this.shots.shift();
        this.fx.push({ ...p, at, hit, kind, test: true, t0: performance.now() }); SH.sound.say(ns ? 'noshoot' : hit ? 'hit' : 'miss', { live: hit || SH.db.set.misses }); return;
      }
      if (this.state !== 'run') { this.fx.push({ ...p, at, hit, test: true, t0: performance.now() }); return; }
      const time = (t - this.zero - SH.db.set.delay) / 1000; if (time < 0.05) return;
      const kind = hit ? SH.db.stage.targets[at.id] : 'miss', s = { t: Math.round(time * 100) / 100, target: at ? at.id : null, hit, u: at && at.u, v: at && at.v };
      this.shots.push(s); const set = SH.db.set; this.fx.push({ ...p, at, hit, kind, t0: performance.now() });
      // Hits are called out loud as they happen. Misses go on the video, and out loud only if asked for.
      if (kind === 'shoot') SH.sound.say('hit', { live: set.live }); else if (kind === 'ns') SH.sound.say('noshoot', { live: set.live }); else SH.sound.say('miss', { live: set.misses });
      if (SH.stageDone(SH.db.stage, this.shots)) this.finish('done');
    }
    later(f, ms) { this.timers.push(setTimeout(f, ms)); }
    async start() {
      if (!['idle', 'done', 'free'].includes(this.state) || !this.src) return;
      if (this.mr) { this.mr.stop(); this.mr = null; }
      this.state = 'ready'; this.shots = []; this.fx = []; this.result = null; this.ui.state(this);
      await SH.sound.init(); if (this.state !== 'ready') return;
      if (SH.db.set.record) this.record();
      const a = SH.sound.say('ready') * 1000 + 900;
      this.later(() => {
        const b = SH.sound.say('standby') * 1000; this.state = 'standby'; this.ui.state(this);
        const lo = Math.min(SH.db.set.min, SH.db.set.max), hi = Math.max(SH.db.set.min, SH.db.set.max);
        this.later(() => { this.zero = SH.sound.beep(); this.state = 'run'; this.ui.state(this); if (this.demo && this.src.auto) this.src.auto(this.zero); }, b + (lo + Math.random() * (hi - lo)) * 1000);
      }, a);
    }
    // Free shoot: no timer, no score, no end. The camera keeps running and hits are called until you stop.
    async freeShoot() {
      if (this.state === 'free') { this.state = 'idle'; this.shots = []; this.ui.state(this); return; }
      if (!['idle', 'done'].includes(this.state) || !this.src) return;
      this.shots = []; this.fx = []; this.result = null; this.free = { hits: 0, misses: 0 }; this.state = 'free'; this.ui.state(this); await SH.sound.init();
    }
    abort() { this.timers.forEach(clearTimeout); this.timers = []; this.state = 'idle'; if (this.mr) this.mr.stop(); this.ui.state(this); }
    finish(why) {
      if (this.state !== 'run') return; this.state = 'done'; this.timers = [];
      const st = JSON.parse(JSON.stringify(SH.db.stage)), g = SH.gun(), r = { id: 'r' + Date.now(), at: Date.now(), shooter: SH.db.shooter || 'Shooter', gun: { name: g.name, kind: g.kind }, stage: st, shots: this.shots, proc: 0, demo: this.kind === 'demo' };
      r.score = SH.scoreRound(st, r.shots, 0); this.result = r; SH.db.rounds.unshift(r); SH.db.rounds.splice(300).forEach((o) => SH.video.del(o.id).catch(() => {})); SH.save();
      setTimeout(() => SH.sound.say('complete', { live: true }), 450);
      if (this.mr) { const m = this.mr; m.round = r; setTimeout(() => m.state !== 'inactive' && m.stop(), 3800); }
      this.ui.state(this, why);
    }
    record() {
      if (!window.MediaRecorder || !this.cv.captureStream) return;
      const type = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)); if (!type) return;
      const s = new MediaStream([...this.cv.captureStream(30).getVideoTracks(), ...SH.sound.stream().getAudioTracks()]), m = new MediaRecorder(s, { mimeType: type, videoBitsPerSecond: 5e6 }), b = [];
      m.ondataavailable = (e) => e.data.size && b.push(e.data);
      m.onstop = async () => { s.getVideoTracks().forEach((t) => t.stop()); if (this.mr === m) this.mr = null; const r = m.round; if (!r) return; try { await SH.video.put(r.id, new Blob(b, { type: type.split(';')[0] })); r.video = true; SH.save(); this.ui.saved(r); } catch (e) { this.ui.note('The video could not be saved on this device'); } };
      m.start(500); this.mr = m;
    }
    draw(im, W, H, t, see) {
      const x = this.x, st = SH.db.stage, now = performance.now(), u = Math.min(W, H) / 720, P = (o, a, b) => SH.math.apply(o.H, a, b); x.drawImage(im, 0, 0, W, H); x.lineJoin = 'round'; x.textBaseline = 'alphabetic';
      const made = {}; for (const s of this.shots) if (s.hit) made[s.target] = (made[s.target] || 0) + 1;
      const text = (s, a, b, size, col, al) => { x.font = `700 ${size}px ${F}`; x.textAlign = al || 'left'; x.lineWidth = size * 0.16; x.strokeStyle = 'rgba(0,0,0,.75)'; x.strokeText(s, a, b); x.fillStyle = col; x.fillText(s, a, b); };
      for (const o of see.values()) {
        const b = S.box, q = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map((p) => P(o, p[0], p[1])), n = made[o.id] || 0, ns = st.targets[o.id] === 'ns', free = this.state === 'free', full = !ns && !free && n >= st.hits;
        x.beginPath(); q.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.lineWidth = Math.max(2, o.ppi * 0.14); x.strokeStyle = ns ? MISS : full ? DONE : HIT; x.stroke(); if (full) { x.fillStyle = 'rgba(84,224,138,.16)'; x.fill(); }
        text(ns ? 'No-shoot' : free ? `${o.id + 1}` : `${o.id + 1}  ${Math.min(n, st.hits)}/${st.hits}`, (q[0][0] + q[1][0]) / 2, Math.min(q[0][1], q[1][1]) - 6 * u, Math.max(17 * u, Math.min(34 * u, o.ppi * 1.3)), ns ? MISS : full ? DONE : '#fff', 'center');
        for (const s of this.shots) if (s.target === o.id && Math.abs(s.u) < 40 && Math.abs(s.v) < 40) { const p = P(o, s.u, s.v), r = Math.max(3.5 * u, o.ppi * 0.2); x.beginPath(); if (s.hit) { x.arc(p[0], p[1], r, 0, 7); x.fillStyle = MISS; x.fill(); x.lineWidth = 1.6 * u; x.strokeStyle = '#fff'; x.stroke(); } else { x.moveTo(p[0] - r, p[1] - r); x.lineTo(p[0] + r, p[1] + r); x.moveTo(p[0] + r, p[1] - r); x.lineTo(p[0] - r, p[1] + r); x.lineWidth = 3 * u; x.strokeStyle = MISS; x.stroke(); } }
      }
      this.fx = this.fx.filter((f) => now - f.t0 < 850);
      for (const f of this.fx) {
        const a = (now - f.t0) / 850, o = f.at && see.get(f.at.id), p = o && Math.abs(f.at.u) < 40 && Math.abs(f.at.v) < 40 ? P(o, f.at.u, f.at.v) : [f.x, f.y], col = f.hit && f.kind !== 'ns' ? HIT : MISS;
        x.globalAlpha = 1 - a * a; x.beginPath(); x.arc(p[0], p[1], (14 + 60 * a) * u, 0, 7); x.lineWidth = (7 - 5 * a) * u; x.strokeStyle = col; x.stroke();
        text(f.kind === 'ns' ? (f.test ? 'No-shoot' : 'No-shoot -10') : f.hit ? (f.test ? 'Hit' : 'Hit +5') : 'Miss', Math.min(W - 90 * u, Math.max(90 * u, p[0])), Math.max(150 * u, p[1] - (34 + 46 * a) * u), 50 * u, col, 'center'); x.globalAlpha = 1;
      }
      if (this.state === 'free') { text(`${this.free.hits} hit${this.free.hits === 1 ? '' : 's'}`, 26 * u, 78 * u, 72 * u, HIT); text(`${this.free.misses} miss${this.free.misses === 1 ? '' : 'es'}`, W - 26 * u, 78 * u, 72 * u, '#fff', 'right'); }
      else if (this.state !== 'idle') {
        const el = this.state === 'run' ? Math.max(0, (now - this.zero) / 1000) : this.result ? this.result.score.time : 0, need = Object.values(st.targets).filter((k) => k === 'shoot').length * st.hits, got = Object.entries(made).reduce((s, [i, n]) => s + (st.targets[i] === 'shoot' ? Math.min(n, st.hits) : 0), 0);
        text(this.state === 'ready' ? 'Shooter ready' : this.state === 'standby' ? 'Stand by' : el.toFixed(2), 26 * u, 78 * u, 72 * u, '#fff'); text(`${got}/${need}`, W - 26 * u, 78 * u, 72 * u, got === need ? DONE : '#fff', 'right');
        const wide = this.shots.filter((s) => !s.hit).length; if (wide) text(`${wide} miss${wide === 1 ? '' : 'es'}`, W - 26 * u, 118 * u, 34 * u, MISS, 'right');
        const r = this.result;
        if (this.state === 'done' && r) { const h = 250 * u, y = H - h; x.fillStyle = 'rgba(15,13,10,.88)'; x.fillRect(0, y, W, h); x.fillStyle = HIT; x.fillRect(0, y, W, 6 * u); text(r.score.hf.toFixed(4), 30 * u, y + 105 * u, 100 * u, HIT); text('hit factor', 30 * u, y + 142 * u, 30 * u, '#fff'); text(`${r.score.points} pts in ${r.score.time.toFixed(2)} s`, W - 30 * u, y + 78 * u, 44 * u, '#fff', 'right'); const c = r.score, pen = [c.m && `${c.m} not hit`, c.ns && `${c.ns} no-shoot`].filter(Boolean).join(', '); text(`${c.a} hit${c.a === 1 ? '' : 's'}, ${c.wide} miss${c.wide === 1 ? '' : 'es'}`, W - 30 * u, y + 130 * u, 44 * u, '#fff', 'right'); if (pen) text(`${pen}: -${(c.m + c.ns) * 10}`, W - 30 * u, y + 168 * u, 30 * u, MISS, 'right'); text(`${r.shooter}, ${r.gun.name}, ${st.title}`.slice(0, 52), 30 * u, y + 212 * u, 30 * u, '#d9b98a'); }
      }
    }
  }
  SH.Round = Round;
})();
