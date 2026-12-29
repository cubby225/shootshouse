const SH = require('./load.js'), assert = require('assert'), fs = require('fs');
const stage = { hits: 2, targets: { 0: 'shoot', 1: 'shoot', 2: 'ns' } };
let shots = [[1.2, 0], [1.5, 0], [2.1, 1], [2.5, 1]].map(([t, target]) => ({ t, target, hit: true }));
let r = SH.scoreRound(stage, shots);
assert.deepEqual([r.a, r.m, r.points, r.time, r.hf], [4, 0, 20, 2.5, 8]);
assert(SH.stageDone(stage, shots)); assert(!SH.stageDone(stage, shots.slice(0, 3)));
r = SH.scoreRound(stage, shots.slice(0, 3).concat({ t: 2.4, target: 1, hit: false })); // a wide shot costs time, the missing hit costs 10
assert.deepEqual([r.a, r.m, r.wide, r.points, r.time], [3, 1, 1, 5, 2.4]);
r = SH.scoreRound(stage, shots.concat({ t: 2.6, target: 2, hit: true }), 1); assert.deepEqual([r.ns, r.proc, r.points], [1, 1, 0]);
r = SH.scoreRound(stage, []); assert.deepEqual([r.points, r.hf, r.m], [0, 0, 4]);
const k = SH.rank([{ score: { hf: 4, max: 20 } }, { score: { hf: 8, max: 20 } }]); assert.deepEqual(k.map((x) => [x.place, x.pct, x.stagePoints]), [[1, 100, 20], [2, 50, 10]]);
assert.equal(new Set(SH.CODES).size, 50);
fs.writeFileSync(__dirname + '/../targets/shootshouse-targets-1-50.pdf', SH.makePdf(SH.CODES.map((_, id) => ({ id }))));
console.log('scoring, ranking and sheets ok');
