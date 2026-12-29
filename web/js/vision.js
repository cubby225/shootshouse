// Finds the printed targets and the laser dot in a camera frame. No dependencies, no DOM.
(function (g) {
  const SH = (g.SH = g.SH || {});
  const S = SH.SHEET;

  // ---------- small linear algebra ----------
  function solve(A, b, n) {
    for (let i = 0; i < n; i++) {
      let p = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(A[r * n + i]) > Math.abs(A[p * n + i])) p = r;
      if (Math.abs(A[p * n + i]) < 1e-12) return null;
      if (p !== i) {
        for (let c = i; c < n; c++) { const t = A[i * n + c]; A[i * n + c] = A[p * n + c]; A[p * n + c] = t; }
        const t = b[i]; b[i] = b[p]; b[p] = t;
      }
      for (let r = i + 1; r < n; r++) {
        const f = A[r * n + i] / A[i * n + i];
        if (!f) continue;
        for (let c = i; c < n; c++) A[r * n + c] -= f * A[i * n + c];
        b[r] -= f * b[i];
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      let s = b[i];
      for (let c = i + 1; c < n; c++) s -= A[i * n + c] * b[c];
      b[i] = s / A[i * n + i];
    }
    return b;
  }
  // Homography taking 4 source points to 4 destination points ([[x,y],...]).
  function homography(src, dst) {
    const A = new Float64Array(64), b = new Float64Array(8);
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i], r = i * 16;
      A[r] = x; A[r + 1] = y; A[r + 2] = 1; A[r + 6] = -u * x; A[r + 7] = -u * y; b[2 * i] = u;
      A[r + 11] = x; A[r + 12] = y; A[r + 13] = 1; A[r + 14] = -v * x; A[r + 15] = -v * y; b[2 * i + 1] = v;
    }
    const h = solve(A, b, 8);
    return h && [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }
  function apply(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  }
  function invert(H) {
    const [a, b, c, d, e, f, g2, h, i] = H;
    const A = e * i - f * h, B = f * g2 - d * i, C = d * h - e * g2, det = a * A + b * B + c * C;
    if (!det) return null;
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g2, c * d - a * f, C, b * g2 - a * h, a * e - b * d].map((v) => v / det);
  }
  SH.math = { homography, apply, invert };

  const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const TAG = rect(S.tag.x0, S.tag.y0, S.tag.x0 + S.tag.size, S.tag.y0 + S.tag.size);
  const BOX = rect(S.box.x0, S.box.y0, S.box.x1, S.box.y1);

  // ---------- templates ----------
  const CELLS = SH.CODES.map((code) => {
    const t = new Float32Array(16);
    for (let i = 0; i < 16; i++) t[i] = code[i] === '1' ? 1 : -1;
    return t;
  });
  // Points used to lock a pose: a grid over the mark, plus pairs straddling the box line.
  const PTS = [];
  { const n = 18, o = S.cell * 0.45;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++)
      PTS.push([S.tag.x0 - o + ((S.tag.size + 2 * o) * (i + 0.5)) / n, S.tag.y0 - o + ((S.tag.size + 2 * o) * (j + 0.5)) / n]);
  }
  const NTAG = PTS.length;
  { const b = S.box, m = S.stroke / 2, q = 0.3;
    for (let k = 0; k < 14; k++) {
      const y = b.y0 + 0.6 + ((b.y1 - b.y0 - 1.2) * k) / 13;
      for (const x of [b.x0 + m, b.x1 - m]) PTS.push([x, y], [x - q, y], [x + q, y]);
    }
    for (let k = 0; k < 8; k++) {
      const x = b.x0 + 0.6 + ((b.x1 - b.x0 - 1.2) * k) / 7;
      PTS.push([x, b.y0 + m], [x, b.y0 + m + q], [x, b.y1 - m], [x, b.y1 - m - q]);
    }
  }
  // Template values depend on how many inches one pixel covers, so blur to a few footprints.
  const FOOT = [0.03, 0.08, 0.16, 0.3, 0.5, 0.8, 1.2];
  const cache = new Map();
  function template(id, foot) {
    let k = 0;
    while (k < FOOT.length - 1 && FOOT[k] < foot) k++;
    const key = id * 16 + k;
    let t = cache.get(key);
    if (!t) {
      t = new Float32Array(PTS.length);
      const f = FOOT[k] * 1.25, n = 9;
      for (let p = 0; p < PTS.length; p++) {
        let s = 0, w = 0;
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          const u = ((i + 0.5) / n - 0.5) * 2, v = ((j + 0.5) / n - 0.5) * 2;
          const ww = (1 - Math.abs(u)) * (1 - Math.abs(v));
          s += ww * SH.sheetInk(id, PTS[p][0] + u * f, PTS[p][1] + v * f); w += ww;
        }
        t[p] = s / w;
      }
      cache.set(key, t);
    }
    return t;
  }

  // ---------- grayscale image ----------
  function toGray(d, w, h, out) {
    const n = w * h, o = out && out.length === n ? out : new Uint8Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) o[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    return o;
  }
  function shrink(src, w, h, k) {
    const W = Math.floor(w / k), H = Math.floor(h / k), o = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0;
      for (let j = 0; j < k; j++) { const r = (y * k + j) * w + x * k; for (let i = 0; i < k; i++) s += src[r + i]; }
      o[y * W + x] = s / (k * k);
    }
    return { data: o, w: W, h: H };
  }
  function enlarge(src, w, h) { // 2x bilinear, so marks only a few pixels wide can still be outlined
    const W = w * 2, H = h * 2, o = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      const v = Math.min(Math.max((y - 0.5) / 2, 0), h - 1.001), yi = v | 0, fy = v - yi;
      for (let x = 0; x < W; x++) {
        const u = Math.min(Math.max((x - 0.5) / 2, 0), w - 1.001), xi = u | 0, fx = u - xi, p = yi * w + xi;
        o[y * W + x] = (src[p] * (1 - fx) + src[p + 1] * fx) * (1 - fy) + (src[p + w] * (1 - fx) + src[p + w + 1] * fx) * fy + 0.5;
      }
    }
    return { data: o, w: W, h: H };
  }
  function samp(img, w, h, x, y) {
    if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return -1;
    const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, p = yi * w + xi;
    return (img[p] * (1 - fx) + img[p + 1] * fx) * (1 - fy) + (img[p + w] * (1 - fx) + img[p + w + 1] * fx) * fy;
  }

  // ---------- dark blobs -> quads ----------
  let integ = new Uint32Array(0);
  function darkQuads(img, w, h, win, minSide) {
    const W1 = w + 1;
    if (integ.length < W1 * (h + 1)) integ = new Uint32Array(W1 * (h + 1));
    const I = integ;
    for (let x = 0; x <= w; x++) I[x] = 0;
    for (let y = 0; y < h; y++) {
      let row = 0; I[(y + 1) * W1] = 0;
      for (let x = 0; x < w; x++) { row += img[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + row; }
    }
    // Run-length connected components (8-connected).
    const rx0 = [], rx1 = [], ry = [], par = [];
    const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const r = win >> 1;
    let prevS = 0, prevE = 0;
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1), a = y0 * W1, b = y1 * W1, hh = y1 - y0;
      const start = rx0.length; let on = -1;
      for (let x = 0; x < w; x++) {
        const x0 = x > r ? x - r : 0, x1 = x + r + 1 < w ? x + r + 1 : w, ar = (x1 - x0) * hh;
        const sum = I[b + x1] - I[b + x0] - I[a + x1] + I[a + x0], v = img[y * w + x];
        const dark = (v + 6) * ar < sum * 0.95;
        if (dark) { if (on < 0) on = x; }
        else if (on >= 0) { rx0.push(on); rx1.push(x - 1); ry.push(y); par.push(par.length); on = -1; }
      }
      if (on >= 0) { rx0.push(on); rx1.push(w - 1); ry.push(y); par.push(par.length); }
      let p = prevS;
      for (let c = start; c < rx0.length; c++) {
        while (p < prevE && rx1[p] < rx0[c] - 1) p++;
        for (let q = p; q < prevE && rx0[q] <= rx1[c] + 1; q++) { const A = find(c), B = find(q); if (A !== B) par[Math.max(A, B)] = Math.min(A, B); }
      }
      prevS = start; prevE = rx0.length;
    }
    const n = rx0.length, box = new Map();
    for (let i = 0; i < n; i++) {
      const k = find(i); let c = box.get(k);
      if (!c) box.set(k, (c = { x0: 1e9, x1: -1, y0: ry[i], y1: 0, area: 0, runs: [] }));
      if (rx0[i] < c.x0) c.x0 = rx0[i];
      if (rx1[i] > c.x1) c.x1 = rx1[i];
      c.y1 = ry[i]; c.area += rx1[i] - rx0[i] + 1; c.runs.push(i);
    }
    const out = [];
    for (const c of box.values()) {
      const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
      if (Math.max(bw, bh) < minSide || Math.min(bw, bh) < 3 || c.area < 12) continue;
      if (bw > w * 0.98 && bh > h * 0.98) continue;
      const pts = [];
      let y = -1, lo = 0, hi = 0;
      const flush = () => { if (y >= 0) pts.push([lo, y], [hi, y], [lo, y + 1], [hi, y + 1]); };
      for (const i of c.runs) {
        if (ry[i] !== y) { flush(); y = ry[i]; lo = rx0[i]; hi = rx1[i] + 1; }
        else { if (rx0[i] < lo) lo = rx0[i]; if (rx1[i] + 1 > hi) hi = rx1[i] + 1; }
      }
      flush();
      const q = quadFromHull(hull(pts));
      if (q) out.push(q);
    }
    return out;
  }
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  function hull(p) {
    p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const L = [], U = [];
    for (const q of p) { while (L.length > 1 && cross(L[L.length - 2], L[L.length - 1], q) <= 0) L.pop(); L.push(q); }
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (U.length > 1 && cross(U[U.length - 2], U[U.length - 1], q) <= 0) U.pop(); U.push(q); }
    L.pop(); U.pop();
    return L.concat(U);
  }
  function area(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - a[1] * b[0]; } return Math.abs(s) / 2; }
  function meet(a, b, c, d) {
    const x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = d[0] - c[0], y2 = d[1] - c[1], den = x1 * y2 - y1 * x2;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * y2 - (c[1] - a[1]) * x2) / den;
    return { p: [a[0] + t * x1, a[1] + t * y1], t };
  }
  // Remove the hull edge that adds the least area until four edges remain.
  function quadFromHull(hl) {
    if (hl.length < 4) return null;
    const A0 = area(hl);
    let p = hl.slice();
    while (p.length > 4) {
      let best = null; const n = p.length;
      for (let i = 0; i < n; i++) {
        const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
        const m = meet(a, b, d, c);
        if (!m || m.t < 1) continue;
        const e = Math.abs(cross(b, c, m.p)) / 2;
        if (!best || e < best.e) best = { e, i, p: m.p };
      }
      if (!best) return null;
      const j = (best.i + 1) % n;
      p[best.i] = best.p; p.splice(j, 1);
    }
    const A = area(p);
    if (A > A0 * 1.45 + 6 || A < 16) return null;
    return p; // clockwise on screen (y down)
  }

  // ---------- read the mark ----------
  const probe = [];
  for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) for (const [a, b] of [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]])
    probe.push([j * 6 + i, S.tag.x0 + (i + a) * S.cell, S.tag.y0 + (j + b) * S.cell]);
  function readCells(img, w, h, H) {
    const c = new Float32Array(36);
    for (const [k, x, y] of probe) { const [u, v] = apply(H, x, y); const s = samp(img, w, h, u - 0.5, v - 0.5); if (s < 0) return null; c[k] += s / 4; }
    return c;
  }
  // Best and runner-up code for the sampled cells, by correlation over the inner 4x4.
  function matchCells(c) {
    const v = new Float32Array(16); let m = 0, edge = 0;
    for (let k = 0; k < 36; k++) { const x = k % 6, y = (k / 6) | 0; if (x && y && x < 5 && y < 5) m += c[k]; else edge += c[k]; }
    m /= 16; edge /= 20;
    let ss = 0;
    for (let i = 0; i < 16; i++) { v[i] = c[((i >> 2) + 1) * 6 + (i & 3) + 1] - m; ss += v[i] * v[i]; }
    if (ss < 16 * 9 || m < edge + 3) return null;
    let b = -2, b2 = -2, id = -1;
    for (let t = 0; t < 50; t++) {
      const T = CELLS[t]; let tm = 0; for (let i = 0; i < 16; i++) tm += T[i]; tm /= 16;
      let s = 0, tt = 0;
      for (let i = 0; i < 16; i++) { const q = T[i] - tm; s += q * v[i]; tt += q * q; }
      s /= Math.sqrt(tt * ss);
      if (s > b) { b2 = b; b = s; id = t; } else if (s > b2) b2 = s;
    }
    return { id, score: b, gap: b - b2 };
  }

  // ---------- pose refinement (photometric, over the mark and the box line) ----------
  function scaleOf(H) { // pixels per inch near the middle of the sheet
    const a = apply(H, 3.75, 5.5), b = apply(H, 4.75, 5.5), c = apply(H, 4.25, 5), d = apply(H, 4.25, 6);
    return Math.sqrt(Math.abs((b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0])));
  }
  function refine(img, w, h, id, corners, iters, full) {
    let q = corners.map((p) => p.slice()), H = homography(TAG, q);
    if (!H) return null;
    const ppi = scaleOf(H);
    if (!(ppi > 0.5)) return null;
    const T = template(id, 1 / ppi);
    const N = full && ppi > 3 ? PTS.length : NTAG, step = ppi > 40 ? 2 : 1;
    const J = new Float64Array(8), I = new Float32Array(N), gx = new Float32Array(N), gy = new Float32Array(N);
    const U = new Float32Array(N), V = new Float32Array(N);
    const d = Math.max(0.5, Math.min(2, ppi * 0.12));
    const evalAt = (H1) => {
      let m = 0, tm = 0, n = 0;
      for (let k = 0; k < N; k++) {
        const p = PTS[k], ww = H1[6] * p[0] + H1[7] * p[1] + 1;
        U[k] = (H1[0] * p[0] + H1[1] * p[1] + H1[2]) / ww - 0.5; V[k] = (H1[3] * p[0] + H1[4] * p[1] + H1[5]) / ww - 0.5;
        I[k] = samp(img, w, h, U[k], V[k]);
        if (I[k] >= 0) { m += I[k]; tm += T[k]; n++; }
      }
      if (n < NTAG * 0.8) return null;
      m /= n; tm /= n;
      let a = 0, b = 0, c = 0;
      for (let k = 0; k < N; k++) if (I[k] >= 0) { const x = I[k] - m, y = T[k] - tm; a += x * y; b += x * x; c += y * y; }
      return { ncc: a / Math.sqrt(b * c + 1e-9), gain: Math.max(a / c, 1), m, tm };
    };
    let e = evalAt(H); if (!e) return null;
    let lam = 0.02;
    for (let it = 0; it < iters; it++) {
      for (let k = 0; k < N; k++) {
        if (I[k] < 0) continue;
        const r = samp(img, w, h, U[k] + d, V[k]), l = samp(img, w, h, U[k] - d, V[k]), dn = samp(img, w, h, U[k], V[k] + d), up = samp(img, w, h, U[k], V[k] - d);
        gx[k] = r < 0 || l < 0 ? 0 : (r - l) / (2 * d); gy[k] = dn < 0 || up < 0 ? 0 : (dn - up) / (2 * d);
      }
      // Homographies with each corner coordinate nudged, for the Jacobian.
      const HN = [], eps = 0.25;
      for (let c = 0; c < 8; c++) { const qq = q.map((p) => p.slice()); qq[c >> 1][c & 1] += eps; const h1 = homography(TAG, qq); if (!h1) return null; HN.push(h1); }
      const A = new Float64Array(64), b = new Float64Array(8);
      for (let k = 0; k < N; k += step) {
        if (I[k] < 0) continue;
        const p = PTS[k];
        for (let c = 0; c < 8; c++) {
          const M = HN[c], ww = M[6] * p[0] + M[7] * p[1] + 1;
          J[c] = (gx[k] * ((M[0] * p[0] + M[1] * p[1] + M[2]) / ww - 0.5 - U[k]) + gy[k] * ((M[3] * p[0] + M[4] * p[1] + M[5]) / ww - 0.5 - V[k])) / eps;
        }
        let res = e.m + e.gain * (T[k] - e.tm) - I[k];
        const cap = e.gain * 0.5; if (res > cap) res = cap; else if (res < -cap) res = -cap;
        for (let r = 0; r < 8; r++) { b[r] += J[r] * res; for (let c = r; c < 8; c++) A[r * 8 + c] += J[r] * J[c]; }
      }
      let tr = 0; for (let r = 0; r < 8; r++) { tr += A[r * 9]; for (let c = 0; c < r; c++) A[r * 8 + c] = A[c * 8 + r]; }
      for (let r = 0; r < 8; r++) A[r * 9] += lam * (A[r * 9] + tr / 8) + 1e-6;
      const dl = solve(A, b, 8); if (!dl) break;
      let mx = 0; for (let c = 0; c < 8; c++) mx = Math.max(mx, Math.abs(dl[c]));
      const lim = Math.max(1.5, ppi * 0.6), kk = mx > lim ? lim / mx : 1;
      const nq = q.map((p, i) => [p[0] + dl[2 * i] * kk, p[1] + dl[2 * i + 1] * kk]), nH = homography(TAG, nq), ne = nH && evalAt(nH);
      if (ne && ne.ncc >= e.ncc - 1e-4) { q = nq; H = nH; const gain = ne.ncc - e.ncc; e = ne; lam *= 0.4; if (mx < 0.02 || (it > 2 && gain < 1e-4)) break; }
      else { lam *= 6; e = evalAt(H); if (lam > 50) break; }
    }
    return { H, ncc: e.ncc, corners: q, ppi: scaleOf(H) };
  }

  function convex(q) { let s = 0; for (let i = 0; i < 4; i++) { const c = cross(q[i], q[(i + 1) % 4], q[(i + 2) % 4]); if (!c || (s && Math.sign(c) !== s)) return false; s = Math.sign(c); } return s > 0; }

  function tryQuad(gray, w, h, q, found) {
    if (cross(q[0], q[1], q[2]) < 0) q = [q[0], q[3], q[2], q[1]];
    let best = null;
    for (const ref of [TAG, BOX]) for (let r = 0; r < 4; r++) {
      const dst = [q[r], q[(r + 1) % 4], q[(r + 2) % 4], q[(r + 3) % 4]], H = homography(ref, dst);
      if (!H) continue;
      const c = readCells(gray, w, h, H); if (!c) continue;
      const m = matchCells(c);
      if (m && m.score > 0.55 && (!best || m.score > best.score)) best = { ...m, corners: TAG.map((p) => apply(H, p[0], p[1])) };
    }
    if (!best) return;
    let f = refine(gray, w, h, best.id, best.corners, 8, false); if (!f) return;
    // Re-read with the locked pose: the answer must be clear-cut and unchanged.
    const c = readCells(gray, w, h, f.H), m = c && matchCells(c);
    if (!m || f.ncc < 0.78 || m.score < 0.86 || m.gap < 0.16 || !convex(f.corners)) return;
    if (m.id !== best.id) { f = refine(gray, w, h, m.id, f.corners, 6, false); if (!f || f.ncc < 0.8) return; }
    const full = refine(gray, w, h, m.id, f.corners, 6, true);
    if (full && full.ncc > 0.7) f = full;
    const old = found.get(m.id);
    if (!old || f.ncc > old.ncc) found.set(m.id, { id: m.id, H: f.H, corners: f.corners, ncc: f.ncc, ppi: f.ppi });
  }

  // Full search of a frame. Returns Map id -> {id,H,corners,ncc,ppi}. H maps sheet inches to pixels.
  // deep=true also searches an enlarged copy: about 4x the work, for far targets.
  SH.findTargets = function (gray, w, h, deep) {
    const found = new Map(), quads = darkQuads(gray, w, h, 31, 6);
    const sm = shrink(gray, w, h, 4);
    for (const q of darkQuads(sm.data, sm.w, sm.h, 41, 14)) quads.push(q.map((p) => [p[0] * 4, p[1] * 4]));
    if (deep) { const lg = enlarge(gray, w, h); for (const q of darkQuads(lg.data, lg.w, lg.h, 41, 11)) quads.push(q.map((p) => [p[0] / 2, p[1] / 2])); }
    for (const q of quads) tryQuad(gray, w, h, q, found);
    return found;
  };
  SH.toGray = toGray;
  SH.trackTarget = function (gray, w, h, t, dx, dy) {
    const f = refine(gray, w, h, t.id, t.corners.map((p) => [p[0] + dx, p[1] + dy]), 8, true);
    if (!f || f.ncc < 0.72 || !convex(f.corners)) return null;
    const c = readCells(gray, w, h, f.H), m = c && matchCells(c);
    if (!m || m.id !== t.id || m.score < 0.75) return null;
    return { id: t.id, H: f.H, corners: f.corners, ncc: f.ncc, ppi: f.ppi };
  };

  // ---------- laser ----------
  // A shot is a small patch that suddenly turns laser-colored. Two checks run on every frame:
  //  - on each tracked target, its flattened surface is compared with its own recent past. Head movement
  //    cancels out, so even a dot washed out by white paper shows up;
  //  - everywhere else, a coarser check looks for a strong flash (a miss on the wall).
  const B = 8, X0 = 0.1, Y0 = 0.1, PW = S.page.w - 0.2, PH = S.page.h - 0.2;
  SH.LaserFinder = class {
    constructor(opt) { this.color = 'red'; this.threshold = 38; this.sense = 1; this.gapMs = 45; Object.assign(this, opt); this.reset(); }
    reset() { this.bg = null; this.live = null; this.wait = null; this.level = 0; this.face = new Map(); }
    // targets: the tracker's map for this same frame. Returns {x,y,strength} when a new pulse starts, else null.
    step(d, w, h, t, targets) {
      const green = this.color === 'green'; this.n = (this.n || 0) + 1;
      const on = targets && targets.size ? this.onTargets(d, w, h, t, targets, green) : null;
      const off = this.anywhere(d, w, h, green);
      let spot = on, shot = null;
      if (!on && off) {
        // Off the targets a clear flash is a miss right away, so slow video doesn't lose it. A faint one needs a
        // second look in the next frame. Echoes of the last hit are ignored.
        const p = this.wait, again = p && t - p.t < 160 && Math.hypot(off.x - p.x, off.y - p.y) < w * 0.06; this.wait = { t, x: off.x, y: off.y };
        if ((again || off.s > (1.5 * this.threshold) / this.sense) && !(this.live && this.live.on && t - this.live.t < 180)) spot = off;
      } else if (on) this.wait = null;
      if (spot) {
        // The same pulse can last several frames; only its first frame is a shot.
        // A dot can't jump far in one frame, so a jump is a new shot too.
        // One that blinks out for a frame and returns to the same spot is still the same pulse.
        const o = this.live, d2 = o ? Math.hypot(spot.x - o.x, spot.y - o.y) : 0;
        const same = o && ((t - o.t < 125 && d2 < w * 0.02) || (o.n === this.n - 1 && d2 < w * 0.06)); // or lit in back-to-back pictures, however slow
        if (!o || (!same && (t - o.t > this.gapMs || Math.hypot(spot.x - o.x, spot.y - o.y) > w * 0.09))) shot = { x: spot.x, y: spot.y, strength: spot.s };
        this.live = { t, x: spot.x, y: spot.y, on: spot === on, n: this.n };
      }
      return shot;
    }
    onTargets(d, w, h, t, targets, green) {
      let best = null; this.level = 0;
      for (const o of targets.values()) {
        if (o.time !== t) continue;
        const f = this.face.get(o.id), res = f ? f.res : Math.max(2, Math.min(6, o.ppi)), W = Math.round(PW * res), Hh = Math.round(PH * res), n = W * Hh, H = o.H;
        const cur = new Float32Array(n), raw = new Float32Array(n); // laser tint, and plain brightness in the laser's own channel
        for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
          const u = X0 + (x + 0.5) / res, v = Y0 + (y + 0.5) / res, ww = H[6] * u + H[7] * v + 1, px = (H[0] * u + H[1] * v + H[2]) / ww - 0.5, py = (H[3] * u + H[4] * v + H[5]) / ww - 0.5;
          if (px < 0 || py < 0 || px >= w - 1 || py >= h - 1) { cur[y * W + x] = NaN; continue; }
          const xi = px | 0, yi = py | 0, fx = px - xi, fy = py - yi, j = (yi * w + xi) * 4, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, e = fx * fy, k = j + w * 4;
          const r = d[j] * a + d[j + 4] * b + d[k] * c + d[k + 4] * e, g2 = d[j + 1] * a + d[j + 5] * b + d[k + 1] * c + d[k + 5] * e, bl = d[j + 2] * a + d[j + 6] * b + d[k + 2] * c + d[k + 6] * e;
          raw[y * W + x] = green ? g2 : r;
          cur[y * W + x] = green ? g2 - (r + bl) / 2 : r - (g2 + bl) / 2;
        }
        if (!f || t - f.t > 600) { this.face.set(o.id, { res, t, n: 1, mean: cur, raw, dev: new Float32Array(n).fill(4) }); continue; }
        // Light on the whole sheet can shift together; only a local change counts.
        const diff = new Float32Array(n), some = [];
        for (let i = 0; i < n; i++) { diff[i] = cur[i] - f.mean[i]; if (i % 7 === 0 && diff[i] === diff[i]) some.push(diff[i]); }
        some.sort((p, q) => p - q); const base = some[some.length >> 1] || 0;
        let top = 0, ti = -1, tz = 0;
        for (let y = 1; y < Hh - 1; y++) for (let x = 1; x < W - 1; x++) {
          const i = y * W + x, v = (diff[i] * 4 + (diff[i - 1] + diff[i + 1] + diff[i - W] + diff[i + W]) * 2 + diff[i - W - 1] + diff[i - W + 1] + diff[i + W - 1] + diff[i + W + 1]) / 16 - base;
          const z = v / (f.dev[i] + 1.2);
          if (v > 16 / this.sense && z > tz) { tz = z; top = v; ti = i; }
        }
        const need = 10 / this.sense, hit = f.n > 5 && ti >= 0 && tz > need;
        if (f.n > 5) this.level = Math.max(this.level, tz / need);
        if (hit && (!best || tz > best.z)) {
          // Center by how far each point moved toward full brightness, so a dot straddling black and white isn't pulled to one side.
          const tx = ti % W, ty = (ti / W) | 0, rr = Math.ceil(Math.max(2, res * 0.9)); let sx = 0, sy = 0, sw = 1e-6;
          for (let y = Math.max(0, ty - rr); y <= Math.min(Hh - 1, ty + rr); y++) for (let x = Math.max(0, tx - rr); x <= Math.min(W - 1, tx + rr); x++) {
            const i = y * W + x, v = Math.min(1, (raw[i] - f.raw[i]) / (262 - f.raw[i])) - 0.45;
            if (v > 0) { sx += v * (x + 0.5); sy += v * (y + 0.5); sw += v; }
          }
          if (sw < 0.05) { sx = tx + 0.5; sy = ty + 0.5; sw = 1; }
          const p = apply(H, X0 + sx / sw / res, Y0 + sy / sw / res); best = { x: p[0], y: p[1], s: top, z: tz };
        }
        // Learn slowly, and never learn the dot.
        const cx = ti % W, cy = (ti / W) | 0, k = Math.max(0.12, 1 / (f.n + 1));
        for (let i = 0; i < n; i++) {
          const q = diff[i]; if (q !== q) continue; if (f.mean[i] !== f.mean[i]) { f.mean[i] = cur[i]; f.raw[i] = raw[i]; continue; }
          if (hit && Math.abs((i % W) - cx) < res * 1.2 && Math.abs(((i / W) | 0) - cy) < res * 1.2) continue;
          f.mean[i] += k * q; f.raw[i] += k * (raw[i] - f.raw[i]); f.dev[i] += 0.1 * (Math.min(Math.abs(q - base), 15) - f.dev[i]);
        }
        f.t = t; f.n++;
      }
      return best;
    }
    anywhere(d, w, h, green) {
      const bw = Math.ceil(w / B), bh = Math.ceil(h / B), n = bw * bh, cur = new Int16Array(n);
      for (let y = 0; y < h; y += 2) { // every second pixel is plenty for a glowing dot
        let j = y * w * 4; const br = (y >> 3) * bw;
        for (let x = 0; x < w; x += 2, j += 8) {
          const r = d[j], gg = d[j + 1], b = d[j + 2], s = green ? gg - (r > b ? r : b) : r - (gg > b ? gg : b);
          if (s > cur[br + (x >> 3)]) cur[br + (x >> 3)] = s;
        }
      }
      if (!this.bg || this.bg.length !== n) { this.bg = cur; return null; }
      const bg = this.bg; let best = 0, bi = -1;
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const k = y * bw + x, v = cur[k]; if (v <= best) continue;
        let m = 0;
        for (let yy = y > 1 ? y - 2 : 0; yy <= y + 2 && yy < bh; yy++) for (let xx = x > 1 ? x - 2 : 0; xx <= x + 2 && xx < bw; xx++) { const q = bg[yy * bw + xx]; if (q > m) m = q; }
        if (v - m > best) { best = v - m; bi = k; }
      }
      const limit = this.threshold / this.sense, spot = bi >= 0 && best >= limit ? this.locate(d, w, h, (bi % bw) * B, ((bi / bw) | 0) * B, green, cur[bi]) : null;
      this.level = Math.max(this.level, best / limit);
      const next = new Int16Array(n);
      for (let k = 0; k < n; k++) {
        const near = spot && Math.abs((k % bw) * B + 4 - spot.x) < 36 && Math.abs(((k / bw) | 0) * B + 4 - spot.y) < 36;
        next[k] = near ? Math.min(bg[k], cur[k]) : Math.max(cur[k], bg[k] - 12);
      }
      this.bg = next;
      // Colored things slide into view at the edges when the head turns; those aren't shots.
      const m = w * 0.045;
      return spot && spot.x > m && spot.y > m && spot.x < w - m && spot.y < h - m ? { x: spot.x, y: spot.y, s: best } : null;
    }
    // Weighted center of the colored glow; rejects anything too big to be a laser dot.
    locate(d, w, h, bx, by, green, peak) {
      const R = 28, x0 = Math.max(0, bx - R), x1 = Math.min(w, bx + B + R), y0 = Math.max(0, by - R), y1 = Math.min(h, by + B + R), cut = Math.max(12, peak * 0.5);
      let px = 0, py = 0, pk = -1;
      for (let y = by; y < Math.min(h, by + B); y++) for (let x = bx; x < Math.min(w, bx + B); x++) { const j = (y * w + x) * 4, r = d[j], gg = d[j + 1], b = d[j + 2], s = green ? gg - (r > b ? r : b) : r - (gg > b ? gg : b); if (s > pk) { pk = s; px = x; py = y; } }
      let sx = 0, sy = 0, sw = 0, c = 0, all = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const j = (y * w + x) * 4, r = d[j], gg = d[j + 1], b = d[j + 2], s = green ? gg - (r > b ? r : b) : r - (gg > b ? gg : b);
        if (s < cut) continue; all++;
        if (Math.abs(x - px) < 10 && Math.abs(y - py) < 10) { const v = s - cut + 1; sx += v * (x + 0.5); sy += v * (y + 0.5); sw += v; c++; }
      }
      if (!sw || all > (x1 - x0) * (y1 - y0) * 0.3) return null;
      return { x: sx / sw, y: sy / sw };
    }
  };

  // ---------- frame-to-frame tracker ----------
  SH.Tracker = class {
    constructor() { this.t = new Map(); this.n = 0; this.gray = null; this.seen = new Map(); this.ms = 0; }
    reset() { this.t.clear(); this.seen.clear(); }
    step(d, w, h, time, want) { // want: ids in the stage, so searching can stop once all are held
      const s0 = g.performance ? performance.now() : Date.now();
      this.gray = toGray(d, w, h, this.gray);
      let lost = 0, dx = [], dy = [];
      for (const o of this.t.values()) {
        if (o.time < this.last) continue; // wasn't visible last frame, so a search has to find it
        const r = SH.trackTarget(this.gray, w, h, o, o.vx || 0, o.vy || 0);
        if (r) { const a = r.corners[0][0] - o.corners[0][0], b = r.corners[0][1] - o.corners[0][1]; dx.push(a); dy.push(b); this.t.set(o.id, { ...r, vx: a, vy: b, time }); }
        else lost++;
      }
      // Searching is the slow part. Search often only while something is missing, and look for far targets rarely.
      const gone = want ? want.some((i) => { const o = this.t.get(i); return !o || o.time !== time; }) : true, every = this.ms > 25 ? 12 : 4;
      const deep = gone && time - (this.deepAt || -1e9) > (this.ms > 25 ? 4000 : 1200); if (deep) this.deepAt = time;
      if (lost || deep || (gone && this.n % every === 0) || this.n % 45 === 0) for (const r of SH.findTargets(this.gray, w, h, deep).values()) {
        const o = this.t.get(r.id);
        if (o && o.time === time && o.ncc >= r.ncc - 0.02) continue;
        if (o) { dx.push(r.corners[0][0] - o.corners[0][0]); dy.push(r.corners[0][1] - o.corners[0][1]); }
        this.t.set(r.id, { ...r, vx: 0, vy: 0, time });
      }
      const med = (a) => (a.length ? a.sort((p, q) => p - q)[a.length >> 1] : 0), mx = med(dx), my = med(dy);
      for (const [id, o] of this.t) {
        if (o.time === time) { this.seen.set(id, (this.seen.get(id) || 0) + 1); continue; }
        if (time - o.time > 400) { this.t.delete(id); continue; }
        // Hidden for a moment (hand, gun, glare): carry it along with the others.
        o.corners = o.corners.map((p) => [p[0] + mx, p[1] + my]); o.H = homography(TAG, o.corners); o.vx = o.vy = 0;
      }
      this.last = time; this.n++;
      this.ms = (this.ms || 0) * 0.8 + 0.2 * ((g.performance ? performance.now() : Date.now()) - s0);
      return this.t;
    }
  };

  // Which target a dot belongs to, and where on its sheet (inches).
  SH.placeHit = function (targets, x, y) {
    let best = null;
    for (const t of targets.values()) {
      const Hi = invert(t.H); if (!Hi) continue;
      const w = Hi[6] * x + Hi[7] * y + Hi[8]; if (w < 0) continue;
      const [u, v] = apply(Hi, x, y), dist = SH.outsideBox(u, v);
      if (!best || dist < best.dist) best = { id: t.id, u, v, dist, inside: dist === 0 };
    }
    return best;
  };
})(typeof window !== 'undefined' ? window : globalThis);
