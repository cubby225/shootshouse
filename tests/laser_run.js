const SH = require('./load.js'), fs = require('fs'), W = 720, H = 1280, N = W * H * 4;
const T = JSON.parse(fs.readFileSync('/tmp/laser/t.json')), fd = fs.openSync('/tmp/laser/f.rgba'), buf = Buffer.alloc(N);
T.forEach((c, ci) => {
  const las = new SH.LaserFinder({ color: c.color }), tr = new SH.Tracker(), got = []; let ms = 0, vis = 0;
  for (let f = 0; f < 240; f++) {
    fs.readSync(fd, buf, 0, N, (ci * 240 + f) * N);
    const s = performance.now(), t = (f / 30) * 1000, tg = tr.step(buf, W, H, t, c.ids), shot = las.step(buf, W, H, t, new Map([...tg].filter(([i]) => c.ids.includes(i)))); ms += performance.now() - s;
    vis += [...tr.t.values()].filter((o) => o.time === t && c.ids.includes(o.id)).length / 4;
    if (shot) got.push({ t: t / 1000, p: SH.placeHit(new Map([...tr.t].filter(([i]) => c.ids.includes(i))), shot.x, shot.y) });
  }
  let seen = 0, right = 0, near = 0, err = 0, ex = 0, ey = 0; const used = new Set();
  for (const s of c.shots) {
    const k = got.findIndex((g, i) => !used.has(i) && g.t >= s.t - 0.034 && g.t < s.t + 0.09); if (k < 0) continue; used.add(k); seen++;
    const p = got[k].p; if (!p) continue;
    const edge = Math.min(Math.abs(Math.abs(s.u - 4.25) - 2.95), Math.abs(Math.abs(s.v - 5.5) - 5.25)) < 0.3;
    if (p.id === s.target) { ex += p.u - s.u; ey += p.v - s.v; } if (p.id === s.target) err += Math.hypot(p.u - s.u, p.v - s.v);
    if (p.inside === s.inside && (!s.inside || p.id === s.target)) right++; else if (edge) near++;
  }
  if (process.env.V) for (const s of c.shots) console.log('   shot', s.t.toFixed(2), s.target, s.inside ? 'in' : 'OUT', '->', got.filter((g) => Math.abs(g.t - s.t - .02) < .08).map((g) => `${g.t.toFixed(2)} ${g.p && g.p.id} ${g.p && g.p.inside}`).join(' | ') || 'unseen');
  console.log(`${c.dist}ft ${c.color} light ${c.light} x${c.power}: shots ${c.shots.length}, seen ${seen}, called right ${right}, wrong within 0.3in of line ${near}, phantom ${got.length - used.size}, avg off ${(err / seen).toFixed(2)}in (bias ${(ex / seen).toFixed(2)},${(ey / seen).toFixed(2)}), targets held ${(vis / 2.4).toFixed(0)}%, ${(ms / 240).toFixed(0)}ms/frame`);
});
