// USPSA-style hit factor scoring, A-zone only.
// A = 5. Each required hit not made = -10. No-shoot hit = -10. Procedural = -10. Hit factor = points / time.
(function (g) {
  const SH = (g.SH = g.SH || {});
  // stage: {targets: {id: 'shoot'|'ns'}, hits}   shots: [{t, target, hit}]
  SH.scoreRound = function (stage, shots, procedurals) {
    const per = {}; let a = 0, m = 0, ns = 0, last = 0, wide = 0, extra = 0;
    for (const id in stage.targets) per[id] = { id: +id, kind: stage.targets[id], a: 0, m: 0, ns: 0 };
    for (const s of shots) {
      last = Math.max(last, s.t);
      const p = s.hit ? per[s.target] : null;
      if (!p) { wide++; continue; }
      if (p.kind === 'ns') { p.ns++; ns++; } else if (p.a < stage.hits) { p.a++; a++; } else extra++;
    }
    for (const id in per) if (per[id].kind === 'shoot') { per[id].m = stage.hits - per[id].a; m += per[id].m; }
    const proc = procedurals || 0, gross = a * 5, points = Math.max(0, gross - 10 * (m + ns + proc)), time = Math.round(last * 100) / 100;
    const hf = time > 0 ? Math.round((points / time) * 10000) / 10000 : 0;
    return { a, m, ns, proc, wide, extra, gross, points, time, hf, max: (a + m) * 5, targets: Object.values(per), fired: shots.length };
  };
  SH.stageDone = function (stage, shots) {
    const n = {}; for (const s of shots) if (s.hit) n[s.target] = (n[s.target] || 0) + 1;
    const ids = Object.keys(stage.targets).filter((i) => stage.targets[i] === 'shoot');
    return ids.length > 0 && ids.every((i) => (n[i] || 0) >= stage.hits);
  };
  // Match-style ranking: the best hit factor takes full stage points, the rest a share of them.
  SH.rank = function (rounds) {
    const r = rounds.map((x) => ({ ...x })).sort((p, q) => q.score.hf - p.score.hf), top = r.length ? r[0].score.hf : 0;
    r.forEach((x, i) => { x.place = i + 1; x.pct = top > 0 ? (x.score.hf / top) * 100 : 0; x.stagePoints = (x.pct / 100) * x.score.max; });
    return r;
  };
})(typeof window !== 'undefined' ? window : globalThis);
