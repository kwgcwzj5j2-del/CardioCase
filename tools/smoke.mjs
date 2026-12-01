// Füstteszt: DOM-csonkokkal végigjátssza mind a 100 esetet demo módban
import fs from 'fs';
const els = {}; const handlers = {};
const mk = (id) => (els[id] ||= { id, innerHTML: '', value: '', textContent: '', focus() {}, setSelectionRange() {} });
const ls = {};
globalThis.localStorage = { getItem: (k) => ls[k] ?? null, setItem: (k, v) => { ls[k] = String(v); } };
let hash = '';
globalThis.location = { get hash() { return hash; }, set hash(v) { hash = v.startsWith('#') ? v : '#' + v; (handlers.hashchange || []).forEach((f) => f()); } };
globalThis.window = { addEventListener: (t, f) => (handlers[t] ||= []).push(f), scrollTo() {} };
globalThis.document = { getElementById: mk, addEventListener: (t, f) => (handlers[t] ||= []).push(f) };
globalThis.fetch = async (u) => { const f = 'web/' + String(u).replace(/^\.\//, ''); const ok = fs.existsSync(f); return { ok, json: async () => JSON.parse(fs.readFileSync(ok ? f : 'web/cases.json', 'utf8')) }; };
globalThis.CC_DEMO = true; ls.cc_welcome_v1 = '1'; globalThis.prompt = () => null; globalThis.alert = () => {};
const click = async (act, v) => { for (const f of handlers.click) await f({ target: { closest: () => ({ dataset: { act, v } }) } }); };
await import('../web/app.js');
await new Promise((r) => setTimeout(r, 50));
const view = () => els.view.innerHTML;
const cases = JSON.parse(fs.readFileSync('web/cases.json', 'utf8'));
let ok = 0, err = 0, totalSteps = 0;
for (const c of cases) {
  try {
    await click('open', c.id);
    let guard = 0;
    while (guard++ < 12) {
      const h = view();
      if (h.includes('pont a 100-ból')) break;
      const m = [...h.matchAll(/data-act="pick" data-v="(\w+)"/g)].map((x) => x[1]);
      if (!m.length) throw new Error('no options at ' + guard);
      const step = (h.match(/class="lbl">([^<]*)</) || [])[1];
      // válaszd a helyeset
      const st = Object.values(c.steps).find((s) => h.includes(s.t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')));
      const pick = st ? st.ok[0] : m[0];
      await click('pick', pick); totalSteps++;
      if (!view().includes('data-act="next"')) throw new Error('no next');
      await click('next');
    }
    if (!view().includes('pont a 100-ból')) throw new Error('no summary');
    const sc = view().match(/font-size:40px;font-weight:700;color:[^"]*">(\d+)</)[1];
    if (sc !== '100') throw new Error('score ' + sc);
    ok++;
  } catch (e) { err++; console.log('ERR', c.id, e.message); }
}
await new Promise((r) => setTimeout(r, 50));
// view toggles, ecg page, progress, review
location.hash = '#cases'; await click('filter', 'stemi'); const nStemi = (view().match(/data-act="open"/g) || []).length;
location.hash = '#ecg'; await new Promise((r) => setTimeout(r, 50)); const hub = view().includes('Gyakorlás indítása'); await click('egroup', 'rit'); await new Promise((r) => setTimeout(r, 80)); const realMsg = view().includes('Mi a fő diagnózis'); const opts = (view().match(/data-act="erpick"/g) || []).length; location.hash = '#ecg-case'; const ecgOk = view().includes('EKG-kvíz'); await click('epick', 'x'); await click('enext');
location.hash = '#progress'; const prog = view().includes('Haladás');
// induce a wrong answer to create review
const c0 = cases[0]; await click('open', c0.id); const wrongId = c0.steps[c0.first].o.find((o) => !c0.steps[c0.first].ok.includes(o[0]))[0];
await click('pick', wrongId); const fbShown = view().includes('Nem ez a legjobb') || view().includes('Elfogadható');
location.hash = '#home'; const homeOk = view().includes('EKG-gyakorló');
console.log({ hub, realMsg, opts, homeOk, ok, err, totalSteps, nStemi, ecgOk, prog, fbShown, attempts: JSON.parse(ls.cc_attempts || '[]').length });
// admin
location.hash = '#admin'; await new Promise((r) => setTimeout(r, 30));
if (!view().includes('Felhasználók') || !view().includes('Demo')) { console.log('ADMIN ERR', view().slice(0, 300)); } else console.log('admin list ok');
await click('admin-user', 'demo'); await new Promise((r) => setTimeout(r, 30));
console.log(view().includes('Próbálkozások') ? 'admin user ok' : 'ADMIN USER ERR ' + view().slice(0, 300));
location.hash = '#admin-fb'; await new Promise((r) => setTimeout(r, 30));
console.log(view().includes('Visszajelzések') ? 'admin fb ok' : 'ADMIN FB ERR');
console.log('nav:', els.nav.innerHTML.includes('#admin') ? 'admin tab ok' : 'NO ADMIN TAB');
