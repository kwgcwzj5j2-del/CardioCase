// A prototípus (s.js) eseteit deklaratív JSON-ná alakítja
const fs = require('fs');
global.DCLogic = class { constructor(p) { this.props = p; } setState(o) { Object.assign(this.state, o); } };
const src = fs.readFileSync(process.argv[2], 'utf8');
eval(src + ';global.Comp=Component');
const c = new Comp({}); c.renderVals();
const CS = c._CASES;
// LIB parse
const lib = {}; const re = /\['(stemi|sbo|oszt|amb)', '((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)', '(\w+)'\]/g; let m;
while ((m = re.exec(src))) lib[m[4]] = { category: m[1], topic: m[2] };
const out = [];
for (const [id, C] of Object.entries(CS)) {
  const steps = {};
  for (const [qid, q] of Object.entries(C.Q)) {
    const by = {}; const dflt = C.nextOf(qid, '__none__');
    for (const [oid] of q.o) { const n = C.nextOf(qid, oid); if (n !== dflt) by[oid] = n; }
    const ph0 = C.phase(qid, undefined, [C.first, qid]); const ph1 = C.phase(qid, q.o[0][0], [C.first, qid]);
    steps[qid] = { n: q.n, t: q.t, ok: q.ok, part: q.part || [], danger: !!q.danger, o: q.o, fb: q.fb, bad: q.bad || {}, esc: q.esc, hu: q.hu || '',
      next: { default: dflt, by }, phase: { before: ph0, after: ph1 }, has12: { before: !!C.has12(qid, undefined), after: !!C.has12(qid, q.o[0][0]) } };
  }
  const sum = C.phase('summary', undefined, [C.first]);
  const L = lib[id] || { category: 'sbo', topic: '' };
  out.push({ id, category: L.category, topic: L.topic, title: C.title, setting: C.setting, meta: C.meta, first: C.first, view: C.view,
    view4: C.view4 || {}, kit: C.kit || null, call: C.call || null, history: C.history, labs: C.labs || [], labsFrom: C.labsFrom || 99, summaryPhase: sum, steps });
}
// sanity: every next target exists
let bad = 0;
for (const cs of out) for (const [k, st] of Object.entries(cs.steps)) for (const t of [st.next.default, ...Object.values(st.next.by)]) if (t !== 'summary' && !cs.steps[t]) { bad++; console.error('missing', cs.id, k, t); }
fs.writeFileSync(process.argv[3], JSON.stringify(out));
console.log('cases', out.length, 'steps', out.reduce((a, c) => a + Object.keys(c.steps).length, 0), 'bad links', bad, 'nocat', out.filter(c => !lib[c.id]).map(c => c.id).join(','));
