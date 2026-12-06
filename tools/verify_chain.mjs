#!/usr/bin/env node
// Independent verification of the browser-driven chain artifacts.
// Reuses the bench's own modules (archive replay, paper exporters, geometry,
// harness rules) — no reimplementation of the business logic.
import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {unpack, apply} from '../src/archive.mjs';
import {holes, tallies, boards} from '../src/stock.mjs';
import {measure, marks} from '../src/geometry.mjs';
import {canFit} from '../src/harness.mjs';
import {receipt, route, raw} from '../src/paper.mjs';
import {status, spans} from '../src/receiving.mjs';

const D = '/workspace/deliverables';
const V = join(D, 'verify');
mkdirSync(V, {recursive: true});
const read = p => readFileSync(p, 'utf8');
const sha256 = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const report = {checks: [], artifacts: {}};
let failures = 0;
function check(name, cond, detail = '') {
  report.checks.push({name, ok: !!cond, detail: String(detail).slice(0, 1200)});
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  :: ' + detail}`);
  if (!cond) failures++;
}
const load = f => JSON.parse(read(join(D, f)));
const state = f => unpack(read(join(D, f)));
const pairText = p => ['A', 'B', 'C', 'D'][p.left] + ['A', 'B', 'C', 'D'][p.right];

// ---------- 1. Handoff prefix ----------
const handoffPack = load('01-handoff-prefix-A1-B4.json');
const P = unpack(JSON.stringify(handoffPack));
const BENCH_ID = P.id;
check('handoff: version 1 and standard tray', handoffPack.version === 1 && P.key === 'standard');
check('handoff: exactly 16 read events', P.harness.seen === 16 &&
  handoffPack.events.filter(e => e[0] === 'read').length === 16);
check('handoff: locked ends A1 B4 and C/D free',
  JSON.stringify(P.harness.ends) === JSON.stringify([0, 3, null, null]), JSON.stringify(P.harness.ends));
check('handoff: no seal yet (work order handed mid-wiring)', P.harness.seal === null && P.reader === null);
check('handoff: fit events are exactly A->1 then B->4',
  JSON.stringify(handoffPack.events.filter(e => e[0] === 'fit')) === JSON.stringify([['fit', 0, 0], ['fit', 1, 3]]));

// ---------- 2. Raw read CSVs match the real module exporters ----------
const stdFresh = unpack(JSON.stringify({...handoffPack, events: handoffPack.events.filter(e => e[0] === 'read')}));
check('raw standard CSV equals exporter output for 16 reads',
  read(join(D, '02-standard-socket-reads-16.csv')) === raw(stdFresh.harness));
const splitPack = {version: 1, id: 'verify-split', key: 'split',
  events: Array.from({length: 16}, () => ['read'])};
const splitState = unpack(JSON.stringify(splitPack));
check('raw split CSV equals exporter output for 16 reads',
  read(join(D, '03-split-socket-reads-16.csv')) === raw(splitState.harness));
check('raw standard CSV carries ST-463 and the four decisive opens',
  /ST-463,A,1,1/.test(read(join(D, '02-standard-socket-reads-16.csv'))) &&
  /ST-463,B,4,1/.test(read(join(D, '02-standard-socket-reads-16.csv'))) &&
  /ST-463,C,2,1/.test(read(join(D, '02-standard-socket-reads-16.csv'))) &&
  /ST-463,D,3,1/.test(read(join(D, '02-standard-socket-reads-16.csv'))));

// ---------- 3. Count diagrams / tallies ----------
check('tallies identical for the two trays (the old count diagrams hide the graph)',
  JSON.stringify(tallies('standard')) === JSON.stringify(tallies('split')) &&
  JSON.stringify(tallies('standard')) === JSON.stringify([[1, 1, 2, 3], [2, 2, 2, 1]]),
  JSON.stringify(tallies('standard')));
check('underlying matrices differ (standard A1/B4 forced; split A,B fight for 1)',
  JSON.stringify(holes('standard')) !== JSON.stringify(holes('split')));

// ---------- 4. Enumerate every legal continuation + every lock ordering ----------
// Replay the handoff events as the prefix, then each candidate completion.
function replay(events, id = BENCH_ID, key = 'standard') {
  const base = unpack(JSON.stringify({version: 1, id, key, events: handoffPack.events}));
  return events.reduce((s, e) => apply(s, e), base);
}
const orderings = [];
const plans = {
  alpha: {assign: {C: ['C', 1], D: ['D', 2]}, seqs: [
    [['fit', 2, 1], ['fit', 3, 2]], [['fit', 3, 2], ['fit', 2, 1]]]},
  beta: {assign: {C: ['C', 2], D: ['D', 1]}, seqs: [
    [['fit', 2, 2], ['fit', 3, 1]], [['fit', 3, 1], ['fit', 2, 2]]]},
};
const planResults = {};
for (const [planName, plan] of Object.entries(plans)) {
  for (const seq of plan.seqs) {
    // legality step by step against the live rules
    let h = P.harness;
    const steps = [];
    let legal = true;
    for (const ev of seq) {
      const [, w, m] = ev;
      const legalNow = canFit(h, w, m);
      steps.push({event: ev, legal: legalNow});
      if (!legalNow) legal = false;
      if (legalNow) { const r = apply({...P, harness: h}, ['fit', w, m]); h = r.harness; }
    }
    const sealed = replay([...seq, ['seal']]);
    const m = measure(sealed.harness.ends);
    orderings.push({
      plan: planName,
      order: seq.map(e => `${['A', 'B', 'C', 'D'][e[1]]}->${e[2] + 1}`).join(' then '),
      sequence: seq, steps, allLegal: legal,
      ends: sealed.harness.ends.map(x => x + 1),
      sealId: sealed.harness.seal.id,
      bias: m.bias, pairs: m.pairs,
      crossings: m.crossings.map(c => ({pair: pairText(c), x: marks(c.x), at: c.x})),
    });
  }
  const rep = replay([...plan.seqs[0], ['seal']]);
  planResults[planName] = rep.harness.seal;
}
check('exactly four port-completion orderings, all legal from the locked prefix',
  orderings.length === 4 && orderings.every(o => o.allLegal),
  orderings.map(o => `${o.plan}:${o.order}`).join(' | '));
const alphaSeal = planResults.alpha, betaSeal = planResults.beta;
const ALPHA_SEAL = alphaSeal.id, BETA_SEAL = betaSeal.id;
check('ALPHA (C2 D3) stamp id 1.4.2.3, bias 9, pairs 2, crossings BC@2 BD@4',
  alphaSeal.id === `${BENCH_ID}-1.4.2.3` && alphaSeal.bias === 9 && alphaSeal.pairs === 2 &&
  JSON.stringify(alphaSeal.crossings.map(c => [pairText(c), marks(c.x)])) ===
    JSON.stringify([['BC', '2'], ['BD', '4']]),
  JSON.stringify({id: alphaSeal.id, bias: alphaSeal.bias, pairs: alphaSeal.pairs}));
check('BETA (C3 D2) stamp id 1.4.3.2, bias 6, pairs 3 triple at x=3 (three pair records)',
  betaSeal.id === `${BENCH_ID}-1.4.3.2` && betaSeal.bias === 6 && betaSeal.pairs === 3 &&
  betaSeal.crossings.every(c => marks(c.x) === '3') &&
  JSON.stringify(betaSeal.crossings.map(pairText)) === JSON.stringify(['BC', 'BD', 'CD']),
  JSON.stringify({id: betaSeal.id, bias: betaSeal.bias, pairs: betaSeal.pairs}));
writeFileSync(join(D, 'continuation-orderings.json'), JSON.stringify({
  benchId: BENCH_ID, prefixEnds: [1, 4, null, null],
  hardLimits: {bias: 9, pairs: 3}, orderings}, null, 2));

// ---------- 5. Tightened-limit feasibility (shift leader may tighten ONE) ----------
const limitCases = [
  {shift: '少压叠 (fewer overlaps)', tighten: {pairs: 2}, alpha: alphaSeal, beta: betaSeal,
   expectPlan: 'alpha', note: 'pairs cap tightened 3->2: alpha 2 passes exactly; beta triple 3 fails'},
  {shift: '保偏载 (preserve bias)', tighten: {bias: 6}, alpha: alphaSeal, beta: betaSeal,
   expectPlan: 'beta', note: 'bias cap tightened 9->6: beta 6 passes exactly; alpha 9 fails'},
  {shift: '过紧: pairs<=1', tighten: {pairs: 1}, alpha: alphaSeal, beta: betaSeal,
   expectPlan: null, note: 'neither continuation reaches <=1 pair; keep A1/B4 prefix unsealed'},
  {shift: '过紧: bias<=5', tighten: {bias: 5}, alpha: alphaSeal, beta: betaSeal,
   expectPlan: null, note: 'alpha 9 and beta 6 both exceed; no complete continuation'},
];
for (const c of limitCases) {
  const okA = alphaSeal.bias <= (c.tighten.bias ?? 9) && alphaSeal.pairs <= (c.tighten.pairs ?? 3);
  const okB = betaSeal.bias <= (c.tighten.bias ?? 9) && betaSeal.pairs <= (c.tighten.pairs ?? 3);
  c.feasible = {alpha: okA, beta: okB};
  c.adoptable = okA && !okB ? 'alpha' : okB && !okA ? 'beta' : (okA && okB ? 'either' : null);
}
check('tightened cases resolve as documented',
  limitCases[0].adoptable === 'alpha' && limitCases[1].adoptable === 'beta' &&
  limitCases[2].adoptable === null && limitCases[3].adoptable === null,
  JSON.stringify(limitCases.map(c => [c.shift, c.adoptable])));
writeFileSync(join(D, 'limit-analysis.json'), JSON.stringify({
  hardLimits: {bias: 9, pairs: 3}, weights: [1, 2, 4, 1],
  plans: {alpha: {ends: [1, 4, 2, 3], bias: 9, pairs: 2}, beta: {ends: [1, 4, 3, 2], bias: 6, pairs: 3}},
  cases: limitCases}, null, 2));

// ---------- 6. Route CSVs from the real exporter match downloads ----------
check('alpha route CSV matches exporter bytes',
  read(join(D, '06-sealed-route-A1B4C2D3.csv')) === route(alphaSeal));
check('beta route CSV matches exporter bytes',
  read(join(D, '15-sealed-route-beta-A1B4C3D2.csv')) === route(betaSeal));
check('alpha route CSV records stiffness and net results',
  /A,1,0,0,1,9,2/.test(read(join(D, '06-sealed-route-A1B4C2D3.csv'))) &&
  /B,4,1,3,2,9,2/.test(read(join(D, '06-sealed-route-A1B4C2D3.csv'))) &&
  /C,2,2,1,4,9,2/.test(read(join(D, '06-sealed-route-A1B4C2D3.csv'))) &&
  /D,3,3,2,1,9,2/.test(read(join(D, '06-sealed-route-A1B4C2D3.csv'))));

// ---------- 7. Comb artifacts replay from exported benches ----------
const flat = state('08-bench-flat-accept.json');
check('flat bench: same upstream alpha seal', flat.harness.seal.id === ALPHA_SEAL, flat.harness.seal?.id);
check('flat: two marks [0,6] half-ticks and two swept windows',
  JSON.stringify(flat.reader.ticks) === JSON.stringify([0, 6]) && flat.reader.sweeps.length === 2);
check('flat: verdict accept with one pair per window (BC@2 then BD@4)',
  flat.reader.slip?.verdict === 'accept' &&
  flat.reader.sweeps.map(w => w.pairs.length).join(',') === '1,1' &&
  JSON.stringify(flat.reader.sweeps.map(w => w.pairs.map(pairText))) === JSON.stringify([['BC'], ['BD']]));
check('flat slip CSV matches receipt exporter bytes',
  read(join(D, '07-comb-flat-accept-slip.csv')) === receipt(flat.reader.slip));

const shift = state('11-bench-shift-reject.json');
check('shift bench: same upstream alpha seal', shift.harness.seal.id === ALPHA_SEAL);
check('shift: ticks [3,9], three spans, two sweeps (stopped at first overload)',
  JSON.stringify(shift.reader.ticks) === JSON.stringify([3, 9]) && shift.reader.sweeps.length === 2 &&
  shift.reader.slip?.verdict === 'reject');
const bad = shift.reader.sweeps[1];
check('shift: first exceeding window is half [3,9] = physical [1.5,4.5] with BC@2+BD@4 (2 pairs)',
  bad.low === 3 && bad.high === 9 && bad.pairs.length === 2 &&
  JSON.stringify(bad.pairs.map(p => [pairText(p), marks(p.x)])) ===
    JSON.stringify([['BC', '2'], ['BD', '4']]),
  JSON.stringify(bad));
check('shift slip CSV matches receipt exporter bytes and carries the stop record',
  read(join(D, '10-comb-shift-reject-slip.csv')) === receipt(shift.reader.slip) &&
  read(join(D, '10-comb-shift-reject-slip.csv')).includes(`${ALPHA_SEAL},SC-3,3|9,reject,3,9,2,BC|BD,2|4`));
check('shift rejection preserved the entire original seal unchanged',
  JSON.stringify(shift.harness.seal) === JSON.stringify(alphaSeal));

const covered = state('13-comb-covered-missing-mark.json');
check('covered bench: same upstream alpha seal', covered.harness.seal.id === ALPHA_SEAL);
check('covered: real first mark 3 kept, covered second mark restored as null fact',
  JSON.stringify(covered.reader.ticks) === JSON.stringify([3, null]));
check('covered: no slip and status pending (must wait for the obscured mark)',
  covered.reader.slip === null &&
  status(covered.reader, covered.harness.seal) === 'pending');
let issueThrew = false;
try { apply(covered, ['issue']); } catch { issueThrew = true; }
check('covered: issuing a slip is rejected by the bench (no made-up result)', issueThrew);

// Checkpoints: save after one mark / one window resumes at the same cursor.
const fcp = state('checkpoints/flat-after-window1.json');
check('checkpoint flat@window1: one row saved, next cursor is window index 1',
  fcp.reader.sweeps.length === 1 && fcp.reader.sweeps[0].low === 0 && fcp.reader.sweeps[0].high === 6 &&
  status(fcp.reader, fcp.harness.seal) === 'ready');
const scp = state('checkpoints/shift-after-window1.json');
check('checkpoint shift@window1: empty edge row saved, 3 spans known, cursor at window 2',
  scp.reader.sweeps.length === 1 && scp.reader.sweeps[0].pairs.length === 0 &&
  JSON.stringify(spans(scp.reader)) ===
    JSON.stringify([[0, 3], [3, 9], [9, 12]]) &&
  status(scp.reader, scp.harness.seal) === 'ready');
const ccp = state('checkpoints/covered-after-mark1.json');
check('checkpoint covered@mark1: ticks [3], still pending and mark button would continue',
  JSON.stringify(ccp.reader.ticks) === JSON.stringify([3]) &&
  status(ccp.reader, ccp.harness.seal) === 'pending');

// Beta exported bench traces to its own sealed bundle (second shift).
const betaBench = state('14-beta-plan-bench-sealed.json');
check('beta bench: sealed A1 B4 C3 D2 with bias 6 pairs 3',
  betaBench.harness.seal.id === BETA_SEAL && betaBench.harness.seal.bias === 6 &&
  betaBench.harness.seal.pairs === 3);
check('beta route CSV matches exporter bytes',
  read(join(D, '15-sealed-route-beta-A1B4C3D2.csv')) === route(betaBench.harness.seal));

// ---------- 8. Split contention blocker (checkable against the original matrix) ----------
const splitFull = holes('split');
const splitAfterA = replayFromSplit();
function replayFromSplit() {
  let s = unpack(JSON.stringify({version: 1, id: 'split-block', key: 'split',
    events: Array.from({length: 16}, () => ['read'])}));
  s = apply(s, ['fit', 0, 0]); // A -> mouth 1
  const bOptions = [0, 1, 2, 3].map(j => ({mouth: j + 1, canFitB: canFit(s.harness, 1, j)}));
  const blocker = {
    title: 'Split tray SP-498: two named cores contest the only open first socket',
    tray: boards.split,
    masks: boards.split.masks,
    matrix: splitFull.map(r => ({wire: ['A', 'B', 'C', 'D'][r.wire], mouth: r.mouth + 1, opens: r.opens})),
    tallies: tallies('split'),
    afterLock: {A: 'mouth 1 (fit event fit,0,0 on 16 true reads)'},
    B_canFit_each_mouth: bOptions,
    obstruction: 'A opens only at mouth 1 (mask 1 bit0); B also opens only at mouth 1 (mask 1 bit0). ' +
      'With one wire per hole and one hole per wire, A and B cannot both be placed: after A takes mouth 1, ' +
      'B has zero legal sockets (its mouth-1 cell is open but the hole is occupied; mouths 2-4 cells are closed). ' +
      'This is a Hall obstruction on the original matrix, not a missing read: all 16 SP-498 cells were truly probed ' +
      '(03-split-socket-reads-16.csv). Verify against masks [1,1,6,14] and rows SP-498,A,1,1 / SP-498,B,1,1.',
    evidence_files: ['03-split-socket-reads-16.csv', 'images/split-count-tally.png', 'images/split-contention.png'],
  };
  writeFileSync(join(D, '04-split-contention-blocker.json'), JSON.stringify(blocker, null, 2));
  check('split blocker: after A1, B canFit every mouth is false',
    bOptions.every(o => o.canFitB === false), JSON.stringify(bOptions));
  check('split blocker file written with original matrix and masks', existsSync(join(D, '04-split-contention-blocker.json')));
  return s;
}

// ---------- 9. Artifact manifest with hashes + lineage ----------
const artifacts = [
  'README.md', '交接与复验报告.md',
  '01-handoff-prefix-A1-B4.json', '02-standard-socket-reads-16.csv', '03-split-socket-reads-16.csv',
  '04-split-contention-blocker.json', '05-adopted-alpha-bench-sealed.json',
  '06-sealed-route-A1B4C2D3.csv', '07-comb-flat-accept-slip.csv', '08-bench-flat-accept.json',
  '10-comb-shift-reject-slip.csv', '11-bench-shift-reject.json',
  '13-comb-covered-missing-mark.json', '14-beta-plan-bench-sealed.json',
  '15-sealed-route-beta-A1B4C3D2.csv', 'continuation-orderings.json', 'limit-analysis.json',
  'chain-run-log.json',
  'images/standard-count-tally.png', 'images/split-count-tally.png',
  'images/phone-handoff-locked.png', 'images/desktop-handoff-locked.png',
  'images/diagram-alpha-A1B4C2D3.png', 'images/diagram-beta-A1B4C3D2.png',
  'images/alpha-sealed.png', 'images/beta-sealed.png', 'images/comb-flat-accept.png',
  'images/comb-shift-reject.png', 'images/comb-covered-wait.png', 'images/flat-checkpoint-reopen.png',
  'images/split-contention.png',
  'checkpoints/flat-after-window1.json', 'checkpoints/shift-after-window1.json',
  'checkpoints/covered-after-mark1.json',
];
const manifest = {
  generatedAt: new Date().toISOString(),
  benchId: BENCH_ID,
  lineage: {
    handoff: '01-handoff-prefix-A1-B4.json',
    upstreamTray: {key: 'standard', serial: 'ST-463'},
    adoptedSeal: ALPHA_SEAL,
    adoptedAssignment: {A: 1, B: 4, C: 2, D: 3},
    alphaNet: {bias: 9, pairs: 2, crossings: [['BC', 2], ['BD', 4]]},
    betaSeal: BETA_SEAL,
    betaAssignment: {A: 1, B: 4, C: 3, D: 2},
    betaNet: {bias: 6, pairs: 3, crossings: [['BC', 3], ['BD', 3], ['CD', 3]]},
    combResults: [
      {comb: 'Flat comb FC-3', ticksHalf: [0, 6], physicalMarks: [0, 3],
       windowsPhysical: [[0, 3], [3, 6]], verdict: 'accept', artifact: '07-comb-flat-accept-slip.csv',
       parent: ALPHA_SEAL},
      {comb: 'Shifted comb SC-3', ticksHalf: [3, 9], physicalMarks: [1.5, 4.5],
       windowsPhysical: [[0, 1.5], [1.5, 4.5], [4.5, 6]], verdict: 'reject',
       firstBadWindowPhysical: [1.5, 4.5], badPairs: [['BC', 2], ['BD', 4]],
       artifact: '10-comb-shift-reject-slip.csv', parent: ALPHA_SEAL},
      {comb: 'Covered comb CC-3', ticksHalf: [3, null], physicalMarks: [1.5, null],
       verdict: 'pending-wait-for-covered-mark', artifact: '13-comb-covered-missing-mark.json',
       parent: ALPHA_SEAL},
    ],
  },
  files: {},
};
for (const f of artifacts) {
  const p = join(D, f);
  if (existsSync(p)) manifest.files[f] = {sha256: sha256(p), bytes: readFileSync(p).length};
  else { manifest.files[f] = null; check(`manifest artifact exists: ${f}`, false, 'missing'); }
}
writeFileSync(join(D, 'chain-manifest.json'), JSON.stringify(manifest, null, 2));
report.manifest = manifest;
writeFileSync(join(V, 'verification-report.json'), JSON.stringify(report, null, 2));
console.log(`\n${report.checks.filter(c => c.ok).length}/${report.checks.length} checks passed; ${failures} failures`);
process.exit(failures ? 1 : 0);
