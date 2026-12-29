const SH = require('./load.js'), fs = require('fs'), W = 720, H = 1280, N = W * H * 4;
const T = JSON.parse(fs.readFileSync('/tmp/range/t.json')), fd = fs.openSync('/tmp/range/f.rgba');
const buf = Buffer.alloc(N), tab = {}; let wrong = 0, ms = 0;
T.forEach((t, i) => {
  fs.readSync(fd, buf, 0, N, i * N);
  const s = performance.now(), f = SH.findTargets(SH.toGray(buf, W, H), W, H, !!process.env.DEEP); ms += performance.now() - s;
  for (const id of f.keys()) if (id !== t.id) wrong++;
  const c = (tab[t.dist] ||= {}), r = (c[t.yaw] ||= { ok: 0, n: 0, err: 0 }); r.n++;
  const d = f.get(t.id); if (!d) return; r.ok++;
  let e = 0; // worst box-corner error, in inches on the sheet
  const inv = SH.math.invert(t.H), b = SH.SHEET.box;
  for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]) { const p = SH.math.apply(d.H, x, y), q = SH.math.apply(inv, p[0], p[1]); e = Math.max(e, Math.hypot(q[0] - x, q[1] - y)); }
  r.err += e;
});
console.log('ft   ' + [0, 30, 45, 60, 70].map((y) => (y + 'deg').padEnd(16)).join(''));
for (const d in tab) console.log(String(d).padEnd(5) + Object.values(tab[d]).map((r) => `${r.ok}/${r.n} ${r.ok ? (r.err / r.ok).toFixed(2) + 'in' : ''}`.padEnd(16)).join(''));
console.log('false reads', wrong, ' avg ms', (ms / T.length).toFixed(1));
