// CardioCase – kliens alkalmazás (build nélküli ES-modul)
import { store } from './store.js';
import { ECG } from './ecg.js';

const ecg = new ECG();
const $view = document.getElementById('view');
const $nav = document.getElementById('nav');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CAT = { stemi: ['STEMI-telefon', '#3A1214', '#FF7B72'], sbo: ['SBO-konzílium', '#3A2414', '#F5A524'], oszt: ['Osztály', '#1F2A37', '#6CB6FF'], amb: ['Ambulancia', '#1B3A2E', '#3FD69A'] };
const MODES = { learn: ['Tanuló', 'Azonnali visszajelzés minden döntés után, ESC-indoklással.'], exam: ['Vizsga', 'Visszajelzés csak az eset végén.'], shift: ['Ügyelet', 'Fut az óra – döntsön gyorsan, mint éjjel.'] };

const S = { cases: [], byId: {}, mode: 'learn', filter: 'all', q: '', profile: null, reviews: [], results: [], attempts: [], play: null, ecgq: null, timer: null };

// ---------- segédek ----------
function hash(str) { let h = 7; for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) % 2147483647; return h || 1; }
function shuffle(arr, key) {
  let s = hash(key); const r = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a;
}
function pill(cat) { const c = CAT[cat] || CAT.sbo; return `<span class="pill" style="background:${c[1]};color:${c[2]}">${c[0]}</span>`; }
function resultOf(st, pick) { return st.ok.includes(pick) ? 'ok' : (st.part || []).includes(pick) ? 'half' : 'wrong'; }
function grid(id, w, h, small) {
  const a = small || 3.58, b = a * 5;
  return `<defs><pattern id="${id}s" width="${a}" height="${a}" patternUnits="userSpaceOnUse"><path d="M${a} 0 L0 0 0 ${a}" fill="none" stroke="#F2D3D3" stroke-width="0.4"/></pattern><pattern id="${id}l" width="${b}" height="${b}" patternUnits="userSpaceOnUse"><rect width="${b}" height="${b}" fill="url(#${id}s)"/><path d="M${b} 0 L0 0 0 ${b}" fill="none" stroke="#E8B4B4" stroke-width="0.7"/></pattern></defs><rect width="${w}" height="${h}" fill="url(#${id}l)"/>`;
}
function svg12(kind, id) {
  const t = ecg.twelve(kind);
  const leads = t.leads.map((l) => `<polyline points="${l.pts}" fill="none" stroke="#1A1A1A" stroke-width="0.9" stroke-linejoin="round"/><text x="${l.lx}" y="${l.ly}" font-size="8" font-weight="600" fill="#5A2A2A" font-family="Inter,sans-serif">${l.name}</text>`).join('');
  return `<div class="paper"><svg viewBox="0 0 358 216" role="img" aria-label="12 elvezetéses EKG">${grid(id, 358, 216)}${leads}<polyline points="${t.rhythm}" fill="none" stroke="#1A1A1A" stroke-width="0.9" stroke-linejoin="round"/><text x="3" y="172" font-size="8" font-weight="600" fill="#5A2A2A">II</text></svg><div class="between" style="padding:4px 10px 6px;font-size:11px;color:#5A4A4A"><span>25 mm/s · 10 mm/mV</span><span>illusztráció</span></div></div>`;
}
function svgMon(kind, bad, alarm) {
  const win = kind === 'nsvt' ? [1.6, 6.6] : [2, 7];
  const pts = ecg.pts(1, kind, win[0], win[1], 0, 358, 66, 26, 0.5);
  return `<div class="mon"><div class="between" style="padding:8px 10px 0"><span class="mono" style="font-size:11px;color:var(--g)">II · monitor</span>${alarm ? `<span class="alarm">${esc(alarm)}</span>` : ''}</div><svg viewBox="0 0 358 110" role="img" aria-label="Monitor"><polyline points="${pts}" fill="none" stroke="${bad ? '#FF7B72' : '#3FD69A'}" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`;
}

// ---------- adatbetöltés ----------
async function refreshUserData() {
  [S.reviews, S.results, S.attempts] = await Promise.all([store.reviews(), store.stepResults(), store.attempts()]);
}
function dueList() { const now = Date.now(); return S.reviews.filter((r) => r.due_at && new Date(r.due_at).getTime() <= now && S.byId[r.case_id]?.steps[r.step_id]); }
function bestScore(id) { const a = S.attempts.filter((x) => x.case_id === id && x.mode !== 'review'); return a.length ? Math.max(...a.map((x) => x.score ?? 0)) : null; }

// ---------- navigáció ----------
const routes = { welcome: renderWelcome, home: renderHome, cases: renderCases, echo: renderEcho, case: renderCase, ecg: renderEcg, progress: renderProgress, login: renderLogin, feedback: renderFeedback, join: renderJoin, admin: renderAdmin };
function go(h) { const v = h.replace(/^#\/?/, '#').replace('/', '-'); if (location.hash === v) route(); else location.hash = v; }
function route() {
  const raw = location.hash.replace(/^#\/?/, ''); const i = raw.search(/[-/]/); const name = i < 0 ? raw : raw.slice(0, i); const arg = i < 0 ? '' : raw.slice(i + 1);
  const fn = routes[name] || renderHome;
  clearInterval(S.timer);
  const tab = { case: 'cases', feedback: 'progress' }[name] || (routes[name] ? name : 'home');
  const IC = { home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', cases: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v3h6V3M8 11h8M8 15h5"/>', ecg: '<polyline points="2,12 7,12 9,7 12,18 15,4 17,12 22,12"/>', progress: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', echo: '<path d="M12 21 3.5 7.5A10 10 0 0 1 20.5 7.5Z"/><path d="M8 11c1.5 1 2.5 3 4 3s2.5-2 4-3"/>', admin: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>' };
  const tabs = [['home', 'Főoldal'], ['cases', 'Esetek'], ['ecg', 'EKG'], ['echo', 'Echo'], ['progress', 'Haladás']];
  if (S.profile?.role === 'admin') tabs.push(['admin', 'Admin']);
  $nav.innerHTML = name === 'login' || name === 'join' || name === 'welcome' ? '' : tabs.map(([k, l]) => `<a href="#${k}" class="${tab === k ? 'on' : ''}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${IC[k]}</svg><span>${l}</span></a>`).join('');
  fn(arg);
  window.scrollTo(0, 0);
}

// ---------- belépés ----------
function renderLogin() {
  $view.innerHTML = `<div class="row" style="gap:10px;margin-top:20px"><svg width="34" height="34" viewBox="0 0 28 28" aria-hidden="true"><polyline points="2,15 8,15 10,10 13,22 16,4 19,15 26,15" fill="none" stroke="#3FD69A" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg><h1 class="h1">CardioCase</h1></div>
  <p class="muted">Esetalapú kardiológiai döntéshozatal – ESC-ajánlások, hazai gyakorlat.</p>
  <div class="card"><div class="tabs"><button data-act="tab-in" class="${S.loginTab !== 'up' ? 'on' : ''}">Belépés</button><button data-act="tab-up" class="${S.loginTab === 'up' ? 'on' : ''}">Regisztráció</button></div>
  ${S.loginTab === 'up' ? '<input class="input" id="name" placeholder="Név" autocomplete="name">' : ''}
  <input class="input" id="email" type="email" placeholder="E-mail" autocomplete="email">
  <input class="input" id="pw" type="password" placeholder="Jelszó (min. 8 karakter)" autocomplete="${S.loginTab === 'up' ? 'new-password' : 'current-password'}">
  <button class="btn" data-act="${S.loginTab === 'up' ? 'signup' : 'signin'}">${S.loginTab === 'up' ? 'Regisztráció' : 'Belépés'}</button>
  <div id="msg" class="muted"></div></div>`;
}
function renderJoin() {
  $view.innerHTML = `<h1 class="h1">Csoportkód</h1><p class="muted">Az esetek csak csoporttagoknak érhetők el. Kérd el a kódot a szervezőtől.</p>
  <div class="card"><input class="input" id="code" placeholder="Csoportkód" autocapitalize="characters"><button class="btn" data-act="join">Csatlakozás</button><div id="msg" class="muted"></div><button class="link" data-act="signout">Kilépés</button></div>`;
}


// ---------- köszöntő ----------
function renderWelcome() {
  const first = (S.profile?.display_name || '').split(' ').slice(-1)[0];
  $view.innerHTML = `<div class="row">${LOGO}<div style="font-size:20px;font-weight:700">CardioCase</div></div>
  <div class="welcome card" style="gap:10px">
    <h1 class="h1">Kedves ${first ? esc(first) : 'Kolléga'}, üdv a CardioCase-ben!</h1>
    <div class="txt">A CardioCase egy esetalapú gyakorlóapp kardiológiai döntéshozatalhoz. Valódi helyzetekből építkezik: STEMI-telefonok, SBO-konzíliumok, osztályos és ambuláns betegek. A cél az, hogy biztonságos környezetben gyakoroljuk azokat a döntéseket, amelyeket éjjel, ügyeletben is meg kell hoznunk.</div>
    <h2>Mit találsz benne?</h2>
    <ul>
      <li><b>Klinikai esetek</b> – 100 eset, lépésenkénti döntésekkel, azonnali visszajelzéssel, ESC-hivatkozással és a hazai gyakorlatra vonatkozó megjegyzésekkel.</li>
      <li><b>EKG-gyakorló</b> – valódi, leletezett 12 elvezetéses EKG-k (PTB-XL adatbázis) témák szerint.</li>
      <li><b>Echo-gyakorló</b> – szabad licencű echo-képek és -loopok.</li>
      <li><b>Ismétlés</b> – a rontott döntések 1, 3, 7 és 21 nap múlva visszajönnek.</li>
      <li><b>Haladás</b> – látod, melyik témában vagy gyengébb.</li>
    </ul>
    <h2>Fontos tudnivalók</h2>
    <ul>
      <li>Ez <b>oktatási eszköz</b>, nem klinikai döntéstámogató: betegellátásban mindig az aktuális guideline, a helyi protokoll és a felelős orvos döntése az irányadó.</li>
      <li>Az esetek az aktuális ESC-ajánlásokra épülnek (2026. decemberi állapot). Ha hibát, elavult adatot vagy jobb megoldást látsz, jelezd a <b>Megjegyzés</b> gombbal – minden visszajelzést elolvasok.</li>
      <li>Az eredményeidet a rendszer tárolja, és az oktatási célú követéshez én (admin) is látom. Más felhasználó nem látja.</li>
      <li>Az EKG-k és echo-k nyilvános, szabad licencű forrásból származnak, a forrás minden felvételnél fel van tüntetve.</li>
    </ul>
    <div class="txt">Jó gyakorlást!<br><b>Márk</b></div>
  </div>
  <button class="btn" data-act="welcome-ok">Kezdjük</button>`;
}

// ---------- kezdőlap ----------
const LOGO = '<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><polyline points="2,15 8,15 10,10 13,22 16,4 19,15 26,15" fill="none" stroke="#3FD69A" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
function renderHome() {
  const due = dueList(); const done = S.cases.filter((c) => bestScore(c.id) !== null).length;
  const first = (S.profile?.display_name || '').split(' ').slice(-1)[0];
  const ecgN = S.eidx?.items.length || 0; const ecgDone = S.eres ? new Set(S.eres.map((r) => r.ecg_id)).size : 0;
  const counts = Object.fromEntries(Object.keys(CAT).map((k) => [k, S.cases.filter((c) => c.category === k).length]));
  $view.innerHTML = `<div class="row">${LOGO}<div style="font-size:20px;font-weight:700">CardioCase</div></div>
  <div><h1 class="h1">Szia${first ? ', ' + esc(first) : ''}!</h1><div class="muted" style="margin-top:4px">Mit gyakorolnál ma?</div></div>
  <div class="grid2">
    <button class="tile big" data-act="nav" data-v="#cases"><span class="ic"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#6CB6FF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v3h6V3M8 11h8M8 15h5"/></svg></span><b>Klinikai esetek</b><span>${done}/${S.cases.length} megoldva</span></button>
    <button class="tile big" data-act="nav" data-v="#ecg"><span class="ic"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#3FD69A" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="2,12 7,12 9,7 12,18 15,4 17,12 22,12"/></svg></span><b>EKG-gyakorló</b><span>${ecgN ? `${ecgDone}/${ecgN} valódi EKG` : 'valódi EKG-k'}</span></button>
  </div>
  <button class="tile wide" data-act="nav" data-v="#echo"><b>Echo-gyakorló</b><span>Valódi echo-képek és -loopok, diagnózissal</span></button>
  ${due.length ? `<button class="tile wide hl" data-act="review"><b>Ismétlés – ${due.length} döntés vár</b><span>A korábban rontott lépések visszatérnek, hogy rögzüljenek.</span></button>` : ''}
  <button class="tile wide" data-act="random"><b>Meglepetés eset</b><span>Egy még meg nem oldott eset véletlenszerűen</span></button>
  <div class="lbl" style="margin-top:6px">Esetek helyzet szerint</div>
  <div class="grid2">${Object.entries(CAT).map(([k, v]) => `<button class="tile" data-act="catgo" data-v="${k}" style="border-left:3px solid ${v[2]}"><b>${v[0]}</b><span>${counts[k]} eset</span></button>`).join('')}</div>`;
}
function renderCases() {
  const list = S.cases.filter((c) => (S.filter === 'all' || c.category === S.filter) && (!S.q || (c.title + ' ' + c.topic).toLowerCase().includes(S.q.toLowerCase())));
  const counts = Object.fromEntries(Object.keys(CAT).map((k) => [k, S.cases.filter((c) => c.category === k).length]));
  $view.innerHTML = `<div class="between"><h1 class="h1">Klinikai esetek</h1><button class="link" data-act="random">Meglepetés eset</button></div>
  <input class="input" id="search" placeholder="Keresés (pl. WPW, PF, STEMI, CSP)" value="${esc(S.q)}">
  <div class="row" style="flex-wrap:wrap;gap:6px"><button class="chip ${S.filter === 'all' ? 'on' : ''}" data-act="filter" data-v="all">Mind ${S.cases.length}</button>${Object.entries(CAT).map(([k, v]) => `<button class="chip ${S.filter === k ? 'on' : ''}" data-act="filter" data-v="${k}">${v[0]} ${counts[k]}</button>`).join('')}</div>
  <div class="muted">${list.length} eset</div>
  ${list.map((c) => { const b = bestScore(c.id); return `<button class="libitem" data-act="open" data-v="${c.id}"><span class="between"><span style="font-size:11px;font-weight:600;color:var(--mu)">${CAT[c.category][0]} · ${esc(c.topic)}</span><span class="mono" style="font-size:12px;color:${b === null ? '#6E7681' : b >= 80 ? 'var(--g)' : 'var(--o)'}">${b === null ? 'új' : b + '%'}</span></span><span style="font-size:14px;font-weight:500;line-height:1.35">${esc(c.title)}</span></button>`; }).join('')}`;
}

// ---------- eset-lejátszó ----------
function startCase(id, opt = {}) {
  const c = S.byId[id];
  const first = opt.step || c.first;
  S.play = { id, step: first, picks: {}, path: [first], view: c.steps[first].danger ? 'mon' : c.view, mode: opt.review ? 'review' : S.mode, single: !!opt.review, t0: Date.now(), saved: false, queue: opt.queue || null };
  go('#case-' + id);
}
function phaseOf(c, P) {
  if (P.step === 'summary') return c.summaryPhase;
  const st = c.steps[P.step]; return P.picks[P.step] ? st.phase.after : st.phase.before;
}
function renderCase(id) {
  const c = S.byId[id];
  if (!c) return go('#home');
  if (!S.play || S.play.id !== id) { const c0 = S.byId[id]; S.play = { id, step: c0.first, picks: {}, path: [c0.first], view: c0.view, mode: S.mode, single: false, t0: Date.now(), saved: false, queue: null }; }
  const P = S.play; const st = c.steps[P.step]; const picked = st ? P.picks[P.step] : null;
  const learn = P.mode === 'learn' || P.mode === 'review';
  const ph = phaseOf(c, P) || c.summaryPhase;
  const has12 = st ? (picked ? st.has12.after : st.has12.before) : true;
  const show12 = has12 && P.view === '12';
  const hc = ph.bad ? 'var(--r)' : ph.good ? 'var(--g)' : 'var(--tx)';
  const sec = Math.floor((Date.now() - P.t0) / 1000);
  let html = `<div class="between"><button class="btn2" data-act="home">← Kilépés</button><div class="row">${P.mode === 'shift' ? `<span id="clock" class="mono" style="color:var(--o)">${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}</span>` : ''}<span class="pill" style="background:#1F2A37;color:var(--b)">${P.mode === 'review' ? 'Ismétlés' : MODES[P.mode][0]}</span></div></div>
  <div class="row" style="flex-wrap:wrap">${pill(c.category)}<span class="muted">${esc(c.setting)}</span></div>
  <div style="font-size:18px;font-weight:700;line-height:1.3">${esc(c.title)}</div>`;
  if (c.call) html += `<div class="call"><div style="font-size:12px;font-weight:600;color:var(--b)">${esc(c.call[0])}</div><div class="txt" style="font-style:italic;color:var(--tx)">${esc(c.call[1])}</div></div>`;
  if (c.kit) html += `<div class="card kit"><div class="lbl">${esc(c.kit[0])}</div><div>${c.kit[1].map((k) => `<span style="background:#1B3A2E;color:var(--g)">${esc(k)}</span>`).join('')}${c.kit[2].map((k) => `<span style="background:#21262D;color:var(--mu);text-decoration:line-through">${esc(k)}</span>`).join('')}</div><div style="font-size:11px;color:#6E7681">${esc(c.kit[3])}</div></div>`;
  html += `<div class="grid3">${[['HR /perc', ph.v[0], hc], ['RR Hgmm', ph.v[1], ph.bad ? 'var(--r)' : 'var(--tx)'], ['SpO₂ %', ph.v[2], ph.bad ? 'var(--r)' : 'var(--tx)']].map(([l, v, col]) => `<div class="vit"><div style="font-size:11px;color:var(--mu)">${l}</div><div class="v" style="color:${col}">${esc(v)}</div></div>`).join('')}</div>`;
  if (has12) html += `<div class="tabs"><button data-act="view" data-v="mon" class="${show12 ? '' : 'on'}">Monitor</button><button data-act="view" data-v="12" class="${show12 ? 'on' : ''}">12 elvezetés</button></div>`;
  html += show12 ? svg12(ph.k, 'p') : svgMon(ph.k, ph.bad, ph.alarm);
  html += `<div class="card txt">${c.history.map(([h, t]) => `<div><b style="color:var(--tx)">${esc(h)}</b> ${esc(t)}</div>`).join('')}</div>`;
  if (c.labs.length && P.path.length >= c.labsFrom) html += `<div class="card" style="border-color:#1F4A6B"><div class="lbl" style="color:var(--b)">Labor</div>${c.labs.map((l) => `<div class="mono" style="font-size:13px;color:var(--sub)">${esc(l)}</div>`).join('')}</div>`;
  if (st) {
    const opts = shuffle(st.o, c.id + ':' + P.step);
    html += `<div class="lbl">${esc(st.n)}</div><div style="font-size:18px;font-weight:600;line-height:1.3;color:${st.danger ? 'var(--r)' : 'var(--tx)'}">${esc(st.t)}</div>`;
    html += opts.map(([oid, l]) => {
      let cls = '', mark = '';
      if (picked) {
        if (!learn) cls = oid === picked ? 'sel' : 'dim';
        else if (st.ok.includes(oid)) { cls = 'ok'; mark = '✓'; }
        else if ((st.part || []).includes(oid)) { cls = 'half'; mark = '◐'; }
        else if (oid === picked) { cls = 'bad'; mark = '✗'; }
        else cls = 'dim';
      }
      return `<button class="opt ${cls}" data-act="pick" data-v="${oid}" ${picked ? 'aria-disabled="true"' : ''}><span style="flex:1">${esc(l)}</span><b>${mark}</b></button>`;
    }).join('');
    if (picked && learn) {
      const r = resultOf(st, picked); const cls = r === 'ok' ? 'ok' : r === 'half' ? 'half' : 'bad';
      const head = r === 'ok' ? '✓ Helyes döntés' : r === 'half' ? '◐ Elfogadható, de van jobb' : '✗ Nem ez a legjobb döntés';
      const body = r === 'wrong' && st.bad[picked] ? st.bad[picked] + ' ' + st.fb : st.fb;
      html += `<div class="fb ${cls}"><div style="font-weight:700;font-size:14px">${head}</div><div class="txt">${esc(body)}</div><div class="esc">${esc(st.esc)}</div>${st.hu ? `<div class="hu"><b style="color:var(--b)">Hazai gyakorlat.</b> ${esc(st.hu)}</div>` : ''}<button class="link" data-act="fbk">Megjegyzés ehhez a döntéshez</button></div>`;
    } else if (picked) html += `<div class="muted" style="padding:10px 12px;border:1px dashed var(--bd);border-radius:10px">Döntés rögzítve – értékelés az eset végén.</div>`;
    if (picked) html += `<button class="btn" data-act="next">Tovább</button>`;
  } else html += renderSummary(c, P);
  $view.innerHTML = html;
  if (P.mode === 'shift' && st) S.timer = setInterval(() => { const el = document.getElementById('clock'); if (!el) return clearInterval(S.timer); const s2 = Math.floor((Date.now() - P.t0) / 1000); el.textContent = String(Math.floor(s2 / 60)).padStart(2, '0') + ':' + String(s2 % 60).padStart(2, '0'); }, 1000);
}
function scoreOf(c, P) {
  const qs = P.path.filter((k) => c.steps[k]);
  const pts = qs.reduce((a, k) => a + ({ ok: 1, half: 0.5, wrong: 0 }[resultOf(c.steps[k], P.picks[k])]), 0);
  return qs.length ? Math.round((100 * pts) / qs.length) : 0;
}
function renderSummary(c, P) {
  const score = scoreOf(c, P);
  if (!P.saved) {
    P.saved = true;
    const steps = P.path.filter((k) => c.steps[k] && P.picks[k]).map((k) => ({ step_id: k, choice: P.picks[k], result: resultOf(c.steps[k], P.picks[k]) }));
    store.saveAttempt({ case_id: c.id, mode: P.mode, score, seconds: Math.round((Date.now() - P.t0) / 1000), steps }).then(refreshUserData).catch((e) => console.warn('Mentés sikertelen', e));
  }
  const wrong = P.path.filter((k) => c.steps[k] && resultOf(c.steps[k], P.picks[k]) !== 'ok').length;
  let h = `<div class="card" style="flex-direction:row;align-items:center;gap:16px"><div class="mono" style="font-size:40px;font-weight:700;color:${score >= 80 ? 'var(--g)' : 'var(--o)'}">${score}</div><div><div style="font-weight:600">pont a 100-ból</div><div class="muted">${wrong ? wrong + ' döntés bekerült az ismétlési sorba.' : 'Hibátlan.'}</div></div></div>`;
  h += P.path.filter((k) => c.steps[k]).map((k) => {
    const st = c.steps[k]; const r = resultOf(st, P.picks[k]); const ch = (st.o.find((o) => o[0] === P.picks[k]) || [])[1] || '–';
    const best = st.o.filter((o) => st.ok.includes(o[0])).map((o) => o[1]).join(' / ');
    return `<div class="card"><div class="row" style="align-items:baseline"><b style="color:${r === 'ok' ? 'var(--g)' : r === 'half' ? 'var(--b)' : 'var(--o)'}">${r === 'ok' ? '✓' : r === 'half' ? '◐' : '✗'}</b><b style="font-size:14px">${esc(st.t)}</b></div><div class="txt">Választásod: ${esc(ch)}</div>${r !== 'ok' ? `<div class="txt" style="color:var(--g)">Legjobb: ${esc(best)}</div>` : ''}${P.mode !== 'learn' && P.mode !== 'review' ? `<div class="txt">${esc(st.fb)}</div>` : ''}<div class="esc">${esc(st.esc)}</div></div>`;
  }).join('');
  if (P.queue && P.queue.length) h += `<button class="btn" data-act="review-next">Következő ismétlés (${P.queue.length})</button>`;
  h += `<div class="grid2"><button class="btn2" data-act="restart">Újra</button><button class="btn" data-act="home">Kezdőlap</button></div><button class="link" data-act="fbk-case">Megjegyzés az esethez</button>`;
  return h;
}

// ---------- EKG-gyakorló ----------
function ecgPool() {
  const pool = [];
  for (const c of S.cases) for (const [k, st] of Object.entries(c.steps)) if (/EKG|ritmus/i.test(st.n) && st.has12.before) pool.push([c.id, k]);
  return pool;
}
function newEcgQ() { const p = ecgPool(); S.ecgq = { pick: null, item: p[Math.floor(Math.random() * p.length)] }; }
function renderCaseEcg() {
  if (!S.ecgq) newEcgQ();
  const [cid, k] = S.ecgq.item; const c = S.byId[cid]; const st = c.steps[k]; const ph = st.phase.before; const picked = S.ecgq.pick;
  let h = ecgTabs() + `<div><h1 class="h1">EKG-kvíz</h1><div class="muted" style="margin-top:4px">Véletlen EKG az esetekből, kórtörténet nélkül · ${ecgPool().length} feladat</div></div>`;
  h += svg12(ph.k, 'e') + `<div style="font-size:16px;font-weight:600">${esc(st.t)}</div>`;
  h += shuffle(st.o, 'ecg:' + cid + k).map(([oid, l]) => { let cls = ''; let mark = ''; if (picked) { if (st.ok.includes(oid)) { cls = 'ok'; mark = '✓'; } else if (oid === picked) { cls = 'bad'; mark = '✗'; } else cls = 'dim'; } return `<button class="opt ${cls}" data-act="epick" data-v="${oid}"><span style="flex:1">${esc(l)}</span><b>${mark}</b></button>`; }).join('');
  if (picked) h += `<div class="fb ${st.ok.includes(picked) ? 'ok' : 'bad'}"><div class="txt">${esc(st.fb)}</div><div class="esc">Az eset: ${esc(c.title)}</div></div><div class="grid2"><button class="btn2" data-act="open" data-v="${cid}">Az eset megnyitása</button><button class="btn" data-act="enext">Következő EKG</button></div>`;
  $view.innerHTML = h;
}


// ---------- valódi EKG-k (PTB-XL) ----------
const EGROUP = { all: 'Mind', rit: 'Ritmus', cond: 'Vezetés', isch: 'Ischaemia', hyp: 'Egyéb' };
function ecgTabs() { return `<div class="between"><a class="link" href="#ecg">← EKG-gyakorló</a></div>`; }
function renderEcg(arg) {
  if (arg !== undefined) S.ecgView = arg || 'hub';
  if (S.ecgView === 'case') return renderCaseEcg();
  if (S.ecgView === 'real') return renderRealEcg();
  return renderEcgHub();
}
async function renderEcgHub() {
  $view.innerHTML = '<div class="muted">Betöltés…</div>';
  const I = await loadEcgIndex().catch(() => null);
  const st = I ? ecgStats() : {}; const cnt = (g) => (I ? I.items.filter((it) => g === 'all' || I.labels[it.label].g === g).length : 0);
  const solved = Object.keys(st).length; const acc = S.eres?.length ? Math.round((100 * S.eres.filter((r) => r.correct).length) / S.eres.length) : null;
  let h = `<div><h1 class="h1">EKG-gyakorló</h1><div class="muted" style="margin-top:4px">Valódi betegfelvételek: nézd meg, és válaszd ki a fő diagnózist.</div></div>`;
  if (I) {
    h += `<div class="grid3">${[['Felvétel', I.items.length], ['Megoldva', solved], ['Helyes', acc === null ? '–' : acc + '%']].map(([l, v]) => `<div class="vit"><div style="font-size:11px;color:var(--mu)">${l}</div><div class="v">${v}</div></div>`).join('')}</div>`;
    h += `<button class="btn" data-act="egroup" data-v="all">Gyakorlás indítása – vegyes</button><div class="lbl">Vagy válassz témát</div><div class="grid2">`;
    h += [['rit', 'Ritmuszavarok', 'PF, flutter, extrasystolék, SVT'], ['cond', 'Vezetési zavarok', 'Szárblokkok, AV-blokk, WPW, PM'], ['isch', 'Ischaemia, infarktus', 'Lokalizáció, ST–T eltérések'], ['hyp', 'Hypertrophia és egyéb', 'LVH, RVH, pitvarok, QT']].map(([g, t, d]) => `<button class="tile" data-act="egroup" data-v="${g}"><b>${t}</b><span>${d}</span><span class="mono">${cnt(g)} EKG</span></button>`).join('');
    h += '</div>';
  } else h += '<div class="card"><div class="txt">A valódi EKG-készlet most nem érhető el.</div></div>';
  h += `<div class="lbl" style="margin-top:6px">Klinikai esetekből</div><button class="tile wide" data-act="ecgcase"><b>EKG-k a 100 esetből</b><span>Az esetek EKG- és monitorképei kórtörténet nélkül</span></button>`;
  $view.innerHTML = h;
}
async function loadEcgIndex() {
  if (S.eidx) return S.eidx;
  const [ix, lb] = await Promise.all([fetch('./ecg/index.json').then((r) => (r.ok ? r.json() : null)), fetch('./ecg/labels.json').then((r) => r.json())]);
  if (!ix) return null;
  ix.items = ix.items.filter((it) => lb[it.label]);
  S.eidx = { ...ix, labels: lb }; S.eres = await store.ecgResults().catch(() => []);
  return S.eidx;
}
function ecgStats() { const st = {}; for (const r of S.eres || []) { st[r.ecg_id] = st[r.ecg_id] || { n: 0, ok: 0, last: r.created_at }; st[r.ecg_id].n++; if (r.correct) st[r.ecg_id].ok++; } return st; }
function nextRealEcg() {
  const I = S.eidx; const g = S.egroup || 'all'; const st = ecgStats();
  let pool = I.items.filter((it) => g === 'all' || I.labels[it.label].g === g);
  if (S.erun && S.erun.cur) { const p2 = pool.filter((it) => it.id !== S.erun.cur.id); if (p2.length) pool = p2; }
  const unseen = pool.filter((it) => !st[it.id]); const wrong = pool.filter((it) => st[it.id] && st[it.id].ok < st[it.id].n);
  const src = wrong.length && Math.random() < 0.3 ? wrong : unseen.length ? unseen : pool;
  // címke szerint egyenletesen: először címkét sorsolunk, aztán felvételt
  const labs = [...new Set(src.map((it) => it.label))]; const lab = labs[Math.floor(Math.random() * labs.length)];
  const cand = src.filter((it) => it.label === lab); return cand[Math.floor(Math.random() * cand.length)];
}
function ecgOptions(it) {
  const L = S.eidx.labels; const dd = (L[it.label].dd || []).filter((k) => L[k]).slice(0, 3);
  return shuffle([it.label, ...dd].map((k) => [k, L[k].hu]), 'eo' + it.id);
}
function realEcgSvg(rec, zoom) {
  const bin = atob(rec.data); const n = rec.n; const buf = new Int16Array(new Uint8Array([...bin].map((c) => c.charCodeAt(0))).buffer);
  const lead = (i) => buf.subarray(i * n, (i + 1) * n);
  const fs = rec.fs, mmS = 25, mmMV = 10, rowH = 32, L0 = 8, W = L0 + 250 + 2, H = rowH * 4 + 4;
  const names = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
  const seg = (x, y0, t0, t1, step) => { let p = ''; for (let k = Math.floor(t0 * fs); k < Math.min(n, Math.floor(t1 * fs)); k += step) p += (L0 + (k / fs) * mmS).toFixed(2) + ',' + (y0 - (x[k] / 1000) * mmMV).toFixed(2) + ' '; return p; };
  let g = '';
  for (let col = 0; col < 4; col++) for (let row = 0; row < 3; row++) {
    const li = col * 3 + row; const y0 = rowH * row + rowH / 2 + 2; const t0 = col * 2.5;
    g += `<polyline points="${seg(lead(li), y0, t0, t0 + 2.5, 1)}" fill="none" stroke="#111" stroke-width="0.32" stroke-linejoin="round"/>`;
    g += `<text x="${L0 + t0 * mmS + 1}" y="${y0 - 9}" font-size="4.6" font-weight="700" fill="#6B2B2B">${names[li]}</text>`;
    if (col) g += `<line x1="${L0 + t0 * mmS}" x2="${L0 + t0 * mmS}" y1="${y0 - 3}" y2="${y0 + 3}" stroke="#111" stroke-width="0.3"/>`;
  }
  const yR = rowH * 3 + rowH / 2 + 2;
  g += `<polyline points="${seg(lead(1), yR, 0, 10, 1)}" fill="none" stroke="#111" stroke-width="0.32" stroke-linejoin="round"/><text x="${L0 + 1}" y="${yR - 9}" font-size="4.6" font-weight="700" fill="#6B2B2B">II</text>`;
  for (let r = 0; r < 4; r++) { const y = rowH * r + rowH / 2 + 2; g += `<polyline points="1,${y} 2,${y} 2,${y - 10} 7,${y - 10} 7,${y} 8,${y}" fill="none" stroke="#111" stroke-width="0.32"/>`; }
  return `<div class="paper" style="overflow-x:auto;-webkit-overflow-scrolling:touch"><svg viewBox="0 0 ${W} ${H}" style="${zoom ? 'width:1100px;max-width:none' : 'width:100%'}" role="img" aria-label="Valódi 12 elvezetéses EKG"><defs><pattern id="sm" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#F2C9C3" stroke-width="0.08"/></pattern><pattern id="bg5" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="url(#sm)"/><path d="M5 0H0V5" fill="none" stroke="#E79A92" stroke-width="0.16"/></pattern></defs><rect width="${W}" height="${H}" fill="#FFF8F6"/><rect width="${W}" height="${H}" fill="url(#bg5)"/>${g}</svg></div><div class="between" style="font-size:11px;color:var(--mu)"><span>25 mm/s · 10 mm/mV${zoom ? ' · görgesd oldalra' : ' · tipp: fordítsd fekvőbe'}</span><button class="link" data-act="ezoom">${zoom ? '− Kicsinyítés' : '+ Nagyítás'}</button></div>`;
}
async function renderRealEcg() {
  let h = ecgTabs();
  if (!S.eidx) { $view.innerHTML = h + '<div class="muted">EKG-k betöltése…</div>'; const ok = await loadEcgIndex().catch(() => null); if (!ok) { $view.innerHTML = h + '<div class="card"><div class="txt">A valódi EKG-készlet még készül vagy nem érhető el. Addig az „Esetekből” fül EKG-it használhatod.</div></div>'; return; } }
  const I = S.eidx; S.erun = S.erun || { n: 0, ok: 0, cur: null, rec: null, pick: null };
  const R = S.erun;
  if (!R.cur) { R.cur = nextRealEcg(); R.pick = null; R.rec = null; }
  if (!R.rec) { $view.innerHTML = h + '<div class="muted">EKG betöltése…</div>'; R.rec = await fetch(`./ecg/r/${R.cur.id}.json`).then((r) => r.json()); }
  const it = R.cur; const L = I.labels; const st = ecgStats(); const done = Object.keys(st).length;
  const groups = Object.entries(EGROUP).map(([k, v]) => `<button class="chip ${((S.egroup || 'all') === k) ? 'on' : ''}" data-act="egroup" data-v="${k}">${v}</button>`).join('');
  h += `<div><h1 class="h1">Valódi EKG</h1><div class="muted" style="margin-top:4px">${I.items.length} betegfelvétel · ${done} megoldva${R.n ? ` · ebben a menetben ${R.ok}/${R.n}` : ''}</div></div><div class="row" style="flex-wrap:wrap;gap:6px">${groups}</div>`;
  h += `<div class="muted">${esc(it.sex)}, ${esc(it.age ?? '?')} éves · #${it.id}</div>`;
  h += realEcgSvg(R.rec, S.ezoom);
  h += '<div style="font-size:16px;font-weight:600">Mi a fő diagnózis?</div>';
  h += ecgOptions(it).map(([k, l]) => { let cls = '', mark = ''; if (R.pick) { if (k === it.label) { cls = 'ok'; mark = '✓'; } else if (k === R.pick) { cls = 'bad'; mark = '✗'; } else cls = 'dim'; } return `<button class="opt ${cls}" data-act="erpick" data-v="${esc(k)}"><span style="flex:1">${esc(l)}</span><b>${mark}</b></button>`; }).join('');
  if (R.pick) {
    const good = R.pick === it.label; const lab = L[it.label];
    const stmts = Object.entries(it.codes).filter(([k]) => k !== 'SR' || Object.keys(it.codes).length === 1).map(([k, v]) => `${esc(L[k]?.hu || I.desc[k] || k)}${v && v < 100 && !['SR'].includes(k) ? ` <span class="muted">(${v}%)</span>` : ''}`).join(' · ');
    h += `<div class="fb ${good ? 'ok' : 'bad'}"><div class="lbl">${good ? 'Helyes' : 'Nem ez'} – ${esc(lab.hu)}</div><div class="txt">${esc(lab.tip)}</div>${it.label.match(/MI$/) ? '<div class="muted">A PTB-XL infarktus-címkéi nem különítik el a friss és a régi infarktust.</div>' : ''}<div class="esc"><b>A felvétel összes leletállítása:</b> ${stmts}${it.axis ? ` · tengely: ${esc(it.axis)}` : ''}</div>${it.report ? `<div class="esc"><b>Eredeti lelet</b> <span class="muted">(gyakran német)</span>: ${esc(it.report)}</div>` : ''}</div>`;
    h += `<div class="grid2"><button class="btn2" data-act="efbk">Megjegyzés</button><button class="btn" data-act="ernext">Következő EKG</button></div>`;
  }
  h += `<div class="muted" style="font-size:11px">Forrás: PTB-XL v1.0.3 – Wagner P. et al., Scientific Data 2020; PhysioNet. CC BY 4.0. A görbék alapvonal-szűrtek és 250 Hz-re mintavételezettek.</div>`;
  $view.innerHTML = h;
}
// ---------- haladás ----------
function renderProgress() {
  const topics = {};
  for (const r of S.results) { const c = S.byId[r.case_id]; if (!c) continue; const t = (c.topic || '').split(' · ')[0] || 'Egyéb'; topics[t] = topics[t] || { n: 0, p: 0 }; topics[t].n++; topics[t].p += r.result === 'ok' ? 1 : r.result === 'half' ? 0.5 : 0; }
  const rows = Object.entries(topics).filter(([, v]) => v.n >= 2).map(([t, v]) => [t, Math.round((100 * v.p) / v.n), v.n]).sort((a, b) => a[1] - b[1]);
  const totalQ = S.results.length; const acc = totalQ ? Math.round(100 * S.results.reduce((a, r) => a + (r.result === 'ok' ? 1 : r.result === 'half' ? 0.5 : 0), 0) / totalQ) : 0;
  const done = S.cases.filter((c) => bestScore(c.id) !== null).length;
  let h = `<div><h1 class="h1">Haladás</h1><div class="muted" style="margin-top:4px">${done}/${S.cases.length} eset · ${totalQ} döntés · ${acc}% pontosság</div></div>`;
  if (rows.length) {
    h += `<div class="card" style="border-color:#5A4316"><div class="txt">Leggyengébb terület: <b style="color:var(--tx)">${esc(rows[0][0])}</b> (${rows[0][1]}%).</div><button class="btn2" data-act="weak" data-v="${esc(rows[0][0])}">Eset ebből a témából</button></div>`;
    h += rows.map(([t, p, n]) => `<div><div class="between" style="font-size:13px"><span>${esc(t)} <span class="muted">(${n})</span></span><span class="mono">${p}%</span></div><div class="bar"><div style="width:${p}%;background:${p === rows[0][1] ? 'var(--o)' : 'var(--g)'}"></div></div></div>`).join('');
  } else h += '<div class="muted">Még kevés adat – oldj meg néhány esetet.</div>';
  if (S.eres && S.eres.length && S.eidx) {
    const el = {}; for (const r of S.eres) { el[r.label] = el[r.label] || { n: 0, ok: 0 }; el[r.label].n++; if (r.correct) el[r.label].ok++; }
    const w = Object.entries(el).filter(([, v]) => v.n >= 2).map(([k, v]) => [k, Math.round((100 * v.ok) / v.n), v.n]).sort((a, b) => a[1] - b[1]);
    const acc2 = Math.round((100 * S.eres.filter((r) => r.correct).length) / S.eres.length);
    h += `<div class="lbl" style="margin-top:8px">Valódi EKG</div><div class="muted">${S.eres.length} megoldás · ${acc2}% helyes${w.length ? ' · leggyengébb: ' + esc(S.eidx.labels[w[0][0]]?.hu || w[0][0]) + ' (' + w[0][1] + '%)' : ''}</div>`;
  }
  h += `<div class="lbl" style="margin-top:8px">Ismétlési sor</div><div class="muted">${dueList().length} esedékes · ${S.reviews.length} összesen a sorban</div>`;
  h += `<div class="grid2" style="margin-top:8px"><button class="btn2" data-act="nav" data-v="#feedback">Megjegyzéseim</button><button class="btn2" data-act="nav" data-v="#welcome">Tájékoztató</button></div><button class="link" data-act="signout">Kilépés</button>`;
  $view.innerHTML = h;
}

// ---------- visszajelzések ----------
async function renderFeedback() {
  $view.innerHTML = '<div class="muted">Betöltés…</div>';
  const list = await store.allFeedback();
  const admin = S.profile?.role === 'admin';
  let h = `<div><h1 class="h1">Visszajelzések</h1><div class="muted" style="margin-top:4px">${admin ? 'Minden csoporttag megjegyzése az esetekről.' : 'A saját megjegyzéseid.'}</div></div>`;
  h += list.length ? list.map((f) => { const c = S.byId[f.case_id]; return `<div class="card" style="${f.resolved ? 'opacity:.55' : ''}"><div class="muted">${esc(fbTitle(f, c))}${f.step_id && c?.steps[f.step_id] ? ' · ' + esc(c.steps[f.step_id].n) : ''}</div><div class="txt" style="color:var(--tx)">${esc(f.body)}</div><div class="between"><span class="muted">${new Date(f.created_at).toLocaleString('hu-HU')}</span>${admin && !f.resolved ? `<button class="link" data-act="resolve" data-v="${f.id}">Megoldva</button>` : ''}</div></div>`; }).join('') : '<div class="muted">Még nincs visszajelzés.</div>';
  $view.innerHTML = h;
}



// ---------- echo (Wikimedia Commons) ----------
const ECHO_G = { valve: 'Billentyűk', myo: 'Kamrák, cardiomyopathia', peri: 'Pericardium', struct: 'Szerkezeti, egyéb', view: 'Nézetek, normál' };
async function loadEcho() {
  if (S.echo) return S.echo;
  const [ix, lb] = await Promise.all([fetch('./echo/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null), fetch('./echo/labels.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)]);
  if (!ix || !lb) return null;
  ix.items = ix.items.filter((it) => lb[it.label]);
  let res = []; try { res = JSON.parse(localStorage.getItem('cc_echores') || '[]'); } catch { /* üres */ }
  S.echo = { ...ix, labels: lb, res }; return S.echo;
}
function echoSave(r) { S.echo.res.unshift({ ...r, t: Date.now() }); try { localStorage.setItem('cc_echores', JSON.stringify(S.echo.res.slice(0, 3000))); } catch { /* tele */ } }
async function renderEcho(arg) {
  if (arg !== undefined) S.echoView = arg || 'hub';
  $view.innerHTML = '<div class="muted">Betöltés…</div>';
  const E = await loadEcho();
  if (!E) { $view.innerHTML = '<div><h1 class="h1">Echo</h1></div><div class="card"><div class="txt">Az echo-készlet még készül. Nézz vissza kicsit később.</div></div>'; return; }
  if (S.echoView === 'play') return renderEchoPlay();
  const done = new Set(E.res.map((r) => r.id)).size; const acc = E.res.length ? Math.round((100 * E.res.filter((r) => r.ok).length) / E.res.length) : null;
  const cnt = (g) => E.items.filter((it) => g === 'all' || E.labels[it.label].g === g).length;
  let h = `<div><h1 class="h1">Echo-gyakorló</h1><div class="muted" style="margin-top:4px">Valódi echokardiográfiás képek és loopok – nézd meg, és mondd meg, mi látható.</div></div>`;
  h += `<div class="grid3">${[['Felvétel', E.items.length], ['Megoldva', done], ['Helyes', acc === null ? '–' : acc + '%']].map(([l, v]) => `<div class="vit"><div style="font-size:11px;color:var(--mu)">${l}</div><div class="v">${v}</div></div>`).join('')}</div>`;
  h += `<button class="btn" data-act="echog" data-v="all">Gyakorlás indítása – vegyes</button><div class="lbl">Vagy válassz témát</div><div class="grid2">`;
  h += Object.entries(ECHO_G).filter(([g]) => cnt(g)).map(([g, t]) => `<button class="tile" data-act="echog" data-v="${g}"><b>${t}</b><span class="mono">${cnt(g)} felvétel</span></button>`).join('') + '</div>';
  h += `<div class="muted" style="font-size:11px">Forrás: Wikimedia Commons, szabad licencű (CC BY / CC BY-SA / CC0) felvételek; a szerző és a licenc minden képnél fel van tüntetve.</div>`;
  $view.innerHTML = h;
}
function nextEcho() {
  const E = S.echo; const g = S.echog || 'all'; const seen = new Set(E.res.map((r) => r.id)); const wrong = new Set(E.res.filter((r) => !r.ok).map((r) => r.id));
  let pool = E.items.filter((it) => g === 'all' || E.labels[it.label].g === g);
  if (S.erun2?.cur) { const p2 = pool.filter((it) => it.id !== S.erun2.cur.id); if (p2.length) pool = p2; }
  const un = pool.filter((it) => !seen.has(it.id)); const wr = pool.filter((it) => wrong.has(it.id));
  const src = wr.length && Math.random() < 0.3 ? wr : un.length ? un : pool;
  const labs = [...new Set(src.map((it) => it.label))]; const lab = labs[Math.floor(Math.random() * labs.length)];
  const cand = src.filter((it) => it.label === lab); return cand[Math.floor(Math.random() * cand.length)];
}
function renderEchoPlay() {
  const E = S.echo; const L = E.labels; S.erun2 = S.erun2 || { n: 0, ok: 0, cur: null, pick: null }; const R = S.erun2;
  if (!R.cur) { R.cur = nextEcho(); R.pick = null; }
  const it = R.cur; const lab = L[it.label];
  const media = it.kind === 'video' ? `<video src="./echo/${it.file}" ${it.poster ? `poster="./echo/${it.poster}"` : ''} autoplay loop muted playsinline controls style="width:100%;display:block;background:#000;border-radius:12px"></video>` : `<img src="./echo/${it.file}" alt="Echokardiográfiás felvétel" style="width:100%;display:block;background:#000;border-radius:12px">`;
  const opts = shuffle([it.label, ...(lab.dd || []).filter((k) => L[k]).slice(0, 3)].map((k) => [k, L[k].hu]), 'xo' + it.id);
  let h = `<a class="link" href="#echo">← Echo-gyakorló</a><div class="between"><h1 class="h1" style="font-size:20px">${esc(ECHO_G[lab.g] || 'Echo')}</h1><span class="muted">${R.n ? `${R.ok}/${R.n}` : ''}</span></div>`;
  h += media + (it.view && R.pick ? '' : it.view ? `<div class="muted">Nézet: ${esc(it.view)}</div>` : '');
  h += `<div style="font-size:16px;font-weight:600">${lab.g === 'view' ? 'Melyik nézet / mi látható?' : 'Mi a legfontosabb eltérés?'}</div>`;
  h += opts.map(([k, l]) => { let cls = '', mark = ''; if (R.pick) { if (k === it.label) { cls = 'ok'; mark = '✓'; } else if (k === R.pick) { cls = 'bad'; mark = '✗'; } else cls = 'dim'; } return `<button class="opt ${cls}" data-act="xpick" data-v="${esc(k)}"><span style="flex:1">${esc(l)}</span><b>${mark}</b></button>`; }).join('');
  if (R.pick) {
    const good = R.pick === it.label;
    h += `<div class="fb ${good ? 'ok' : 'bad'}"><div class="lbl">${good ? 'Helyes' : 'Nem ez'} – ${esc(lab.hu)}</div><div class="txt">${esc(lab.tip)}</div>${it.en ? `<div class="esc"><b>Atlasz-leírás (angol):</b> ${esc(it.en)}</div>` : ''}<div class="esc">Forrás: <a href="${esc(it.page)}" target="_blank" rel="noopener">${esc(it.title.replace(/^File:/, ''))}</a> · ${esc(it.artist || 'ismeretlen szerző')} · ${esc(it.license)} · Wikimedia Commons</div></div>`;
    h += `<button class="btn" data-act="xnext">Következő</button>`;
  } else h += `<div class="muted" style="font-size:11px">Forrás: Wikimedia Commons · ${esc(it.license)}</div>`;
  $view.innerHTML = h;
}

// ---------- admin ----------
const fbTitle = (f, c) => (String(f.step_id || '').startsWith('ecg:') ? 'Valódi EKG #' + f.step_id.slice(4) : c?.title || f.case_id);

const pts = (r) => (r === 'ok' ? 1 : r === 'half' ? 0.5 : 0);
const fmtD = (d) => (d ? new Date(d).toLocaleString('hu-HU', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–');
const MODE_HU = { learn: 'tanuló', exam: 'vizsga', shift: 'ügyelet', review: 'ismétlés' };
function userStats(uid, D) {
  const at = D.attempts.filter((a) => a.user_id === uid); const rs = D.results.filter((r) => r.user_id === uid);
  const full = at.filter((a) => a.mode !== 'review');
  const cases = new Set(full.map((a) => a.case_id)).size;
  const avg = full.length ? Math.round(full.reduce((s, a) => s + (a.score ?? 0), 0) / full.length) : null;
  const acc = rs.length ? Math.round((100 * rs.reduce((s, r) => s + pts(r.result), 0)) / rs.length) : null;
  const topics = {};
  for (const r of rs) { const c = S.byId[r.case_id]; if (!c) continue; const t = (c.topic || '').split(' · ')[0] || 'Egyéb'; topics[t] = topics[t] || { n: 0, p: 0 }; topics[t].n++; topics[t].p += pts(r.result); }
  const weak = Object.entries(topics).filter(([, v]) => v.n >= 2).map(([t, v]) => [t, Math.round((100 * v.p) / v.n), v.n]).sort((a, b) => a[1] - b[1]);
  const ec = (D.ecg || []).filter((r) => r.user_id === uid); const el = {};
  for (const r of ec) { el[r.label] = el[r.label] || { n: 0, ok: 0 }; el[r.label].n++; if (r.correct) el[r.label].ok++; }
  const eweak = Object.entries(el).filter(([, v]) => v.n >= 2).map(([k, v]) => [k, Math.round((100 * v.ok) / v.n), v.n]).sort((a, b) => a[1] - b[1]);
  const eacc = ec.length ? Math.round((100 * ec.filter((r) => r.correct).length) / ec.length) : null;
  const last = [at[0]?.created_at, ec[0]?.created_at].filter(Boolean).sort().pop();
  return { at, rs, full, cases, avg, acc, weak, ec, eacc, eweak, last, fb: D.feedback.filter((f) => f.user_id === uid) };
}
async function renderAdmin(arg) {
  if (S.profile?.role !== 'admin') { $view.innerHTML = '<div class="muted">Ehhez admin jogosultság kell.</div>'; return; }
  if (!S.admin || !arg) { $view.innerHTML = '<div class="muted">Betöltés…</div>'; try { S.admin = await store.adminData(); await loadEcgIndex().catch(() => null); } catch (err) { $view.innerHTML = `<div class="card"><div class="lbl">Hiba</div><div class="txt">Az admin adatok nem tölthetők be: ${esc(err.message)}</div><div class="muted">Lehet, hogy a Supabase admin-SQL még nem futott le.</div></div>`; return; } }
  const D = S.admin; const name = (u) => esc(u?.display_name || u?.email || '?');
  const uById = Object.fromEntries(D.users.map((u) => [u.id, u]));
  if (arg && arg !== 'fb') return renderAdminUser(uById[arg], D);
  const sub = arg === 'fb' ? 'fb' : 'users';
  const open = D.feedback.filter((f) => !f.resolved).length;
  const week = Date.now() - 7 * 864e5; const active = new Set(D.attempts.filter((a) => new Date(a.created_at).getTime() > week).map((a) => a.user_id)).size;
  let h = `<div class="between"><h1 class="h1">Admin</h1><button class="link" data-act="admin-reload">Frissítés</button></div>
  <div class="grid3">${[['Felhasználó', D.users.length], ['Aktív (7 nap)', active], ['Nyitott visszajelzés', open]].map(([l, v]) => `<div class="vit"><div style="font-size:11px;color:var(--mu)">${l}</div><div class="v">${v}</div></div>`).join('')}</div>
  <div class="row" style="gap:6px"><a class="chip ${sub === 'users' ? 'on' : ''}" href="#admin" style="display:inline-flex;align-items:center;text-decoration:none">Felhasználók</a><a class="chip ${sub === 'fb' ? 'on' : ''}" href="#admin-fb" style="display:inline-flex;align-items:center;text-decoration:none">Visszajelzések ${open ? '(' + open + ')' : ''}</a></div>`;
  if (sub === 'users') {
    const rows = D.users.map((u) => ({ u, st: userStats(u.id, D) })).sort((a, b) => new Date(b.st.last || b.u.last_sign_in_at || 0) - new Date(a.st.last || a.u.last_sign_in_at || 0));
    h += rows.map(({ u, st }) => `<button class="libitem" data-act="admin-user" data-v="${u.id}"><span class="between"><span style="font-size:14px;font-weight:600">${name(u)}${u.role === 'admin' ? ' <span class="muted">· admin</span>' : ''}</span><span class="mono" style="font-size:12px;color:${st.avg === null ? '#6E7681' : st.avg >= 80 ? 'var(--g)' : 'var(--o)'}">${st.avg === null ? '–' : st.avg + '%'}</span></span><span class="muted">${esc(u.email || '')}</span><span class="muted">${st.cases}/${S.cases.length} eset · ${st.full.length} próbálkozás · ${st.ec.length} EKG${st.eacc === null ? '' : ' (' + st.eacc + '%)'} · pontosság ${st.acc === null ? '–' : st.acc + '%'} · utoljára ${fmtD(st.last || u.last_sign_in_at)}</span></button>`).join('') || '<div class="muted">Még nincs felhasználó.</div>';
  } else {
    h += D.feedback.length ? D.feedback.map((f) => { const c = S.byId[f.case_id]; return `<div class="card" style="${f.resolved ? 'opacity:.55' : ''}"><div class="between"><b style="font-size:13px">${name(uById[f.user_id])}</b><span class="muted">${fmtD(f.created_at)}</span></div><div class="muted">${esc(fbTitle(f, c))}${f.step_id && c?.steps[f.step_id] ? ' · ' + esc(c.steps[f.step_id].n) : ''}</div><div class="txt" style="color:var(--tx)">${esc(f.body)}</div><div class="row" style="gap:16px">${c && !String(f.step_id || '').startsWith('ecg:') ? `<button class="link" data-act="open" data-v="${esc(f.case_id)}">Eset megnyitása</button>` : ''}${!f.resolved ? `<button class="link" data-act="admin-resolve" data-v="${f.id}">Megoldva</button>` : '<span class="muted">megoldva</span>'}</div></div>`; }).join('') : '<div class="muted">Még nincs visszajelzés.</div>';
  }
  $view.innerHTML = h;
}
function renderAdminUser(u, D) {
  if (!u) { go('#admin'); return; }
  const st = userStats(u.id, D);
  let h = `<button class="link" data-act="admin-back">← Felhasználók</button><div><h1 class="h1">${esc(u.display_name || u.email)}</h1><div class="muted" style="margin-top:4px">${esc(u.email || '')} · regisztrált: ${fmtD(u.created_at)} · utolsó belépés: ${fmtD(u.last_sign_in_at)}</div></div>
  <div class="grid3">${[['Eset', `${st.cases}/${S.cases.length}`], ['Átlagpont', st.avg === null ? '–' : st.avg + '%'], ['Pontosság', st.acc === null ? '–' : st.acc + '%']].map(([l, v]) => `<div class="vit"><div style="font-size:11px;color:var(--mu)">${l}</div><div class="v">${v}</div></div>`).join('')}</div>`;
  h += '<div class="lbl">Témák (leggyengébb elöl)</div>';
  h += st.weak.length ? st.weak.map(([t, p, n]) => `<div><div class="between" style="font-size:13px"><span>${esc(t)} <span class="muted">(${n})</span></span><span class="mono">${p}%</span></div><div class="bar"><div style="width:${p}%;background:${p < 60 ? 'var(--r)' : p < 80 ? 'var(--o)' : 'var(--g)'}"></div></div></div>`).join('') : '<div class="muted">Még kevés adat.</div>';
  if (st.ec.length) {
    const LB = S.eidx?.labels || {};
    h += `<div class="lbl" style="margin-top:8px">Valódi EKG – ${st.ec.length} megoldás, ${st.eacc}% helyes</div>`;
    h += st.eweak.length ? st.eweak.slice(0, 8).map(([k, p, n]) => `<div><div class="between" style="font-size:13px"><span>${esc(LB[k]?.hu || k)} <span class="muted">(${n})</span></span><span class="mono">${p}%</span></div><div class="bar"><div style="width:${p}%;background:${p < 60 ? 'var(--r)' : p < 80 ? 'var(--o)' : 'var(--g)'}"></div></div></div>`).join('') : '<div class="muted">Címkénként még kevés adat.</div>';
  }
  h += `<div class="lbl" style="margin-top:8px">Próbálkozások (${st.at.length})</div>`;
  h += st.at.length ? st.at.slice(0, 60).map((a) => { const c = S.byId[a.case_id]; return `<div class="between" style="font-size:13px;border-bottom:1px solid var(--bd);padding:6px 0"><span style="flex:1">${esc(c?.title || a.case_id)}<br><span class="muted">${MODE_HU[a.mode] || a.mode} · ${fmtD(a.created_at)}${a.seconds ? ' · ' + Math.round(a.seconds / 60) + ' perc' : ''}</span></span><span class="mono" style="color:${(a.score ?? 0) >= 80 ? 'var(--g)' : 'var(--o)'}">${a.score ?? '–'}%</span></div>`; }).join('') : '<div class="muted">Még nem oldott meg esetet.</div>';
  if (st.fb.length) { h += `<div class="lbl" style="margin-top:8px">Visszajelzései (${st.fb.length})</div>`; h += st.fb.map((f) => `<div class="card" style="${f.resolved ? 'opacity:.55' : ''}"><div class="muted">${esc(fbTitle(f, S.byId[f.case_id]))} · ${fmtD(f.created_at)}</div><div class="txt" style="color:var(--tx)">${esc(f.body)}</div></div>`).join(''); }
  $view.innerHTML = h;
}

// ---------- események ----------
document.addEventListener('input', (e) => { if (e.target.id === 'search') { S.q = e.target.value; const pos = e.target.selectionStart; renderCases(); const el = document.getElementById('search'); el.focus(); el.setSelectionRange(pos, pos); } });
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const act = b.dataset.act, v = b.dataset.v; const P = S.play;
  const msg = (t) => { const m = document.getElementById('msg'); if (m) m.textContent = t; };
  switch (act) {
    case 'tab-in': S.loginTab = 'in'; renderLogin(); break;
    case 'tab-up': S.loginTab = 'up'; renderLogin(); break;
    case 'signin': { msg('…'); const err = await store.signIn(document.getElementById('email').value.trim(), document.getElementById('pw').value); if (err) msg(err); else boot(); break; }
    case 'signup': { msg('…'); const err = await store.signUp(document.getElementById('email').value.trim(), document.getElementById('pw').value, document.getElementById('name').value.trim(), ''); if (err) msg(err); else boot(); break; }
    case 'join': { const err = await store.joinGroup(document.getElementById('code').value.trim()); if (err) msg(err); else boot(); break; }
    case 'signout': await store.signOut(); S.cases = []; boot(); break;
    case 'mode': S.mode = v; localStorage.setItem('cc_mode', v); renderHome(); break;
    case 'filter': S.filter = v; renderCases(); break;
    case 'catgo': S.filter = v; go('#cases'); break;
    case 'nav': go(v); break;
    case 'welcome-ok': try { localStorage.setItem('cc_welcome_v1', '1'); } catch { /* */ } go('#home'); break;
    case 'open': startCase(v); break;
    case 'random': { const left = S.cases.filter((c) => bestScore(c.id) === null); const pool = left.length ? left : S.cases; startCase(pool[Math.floor(Math.random() * pool.length)].id); break; }
    case 'weak': { const pool = S.cases.filter((c) => (c.topic || '').startsWith(v)); startCase(pool[Math.floor(Math.random() * pool.length)].id); break; }
    case 'review': { const q = dueList().map((r) => [r.case_id, r.step_id]); const [cid, sid] = q.shift(); startCase(cid, { step: sid, review: true, queue: q }); break; }
    case 'review-next': { const q = P.queue.slice(); const [cid, sid] = q.shift(); startCase(cid, { step: sid, review: true, queue: q }); break; }
    case 'home': go('#cases'); break;
    case 'view': P.view = v; route(); break;
    case 'pick': if (!P.picks[P.step]) { P.picks[P.step] = v; route(); } break;
    case 'next': {
      const c = S.byId[P.id]; const st = c.steps[P.step];
      const n = P.single ? 'summary' : (st.next.by[P.picks[P.step]] || st.next.default);
      const nst = c.steps[n];
      if (nst && nst.danger) P.view = 'mon'; else if (c.view4[n]) P.view = c.view4[n]; else if (st.danger) P.view = c.view;
      P.step = n; if (n !== 'summary') P.path.push(n); route(); break;
    }
    case 'restart': startCase(P.id); break;
    case 'fbk': case 'fbk-case': {
      S.fbTarget = { case_id: P.id, step_id: act === 'fbk' ? P.step : null };
      const box = document.getElementById('fbbox');
      box.innerHTML = `<div class="card" style="max-width:560px;margin:auto"><div class="lbl">Megjegyzés</div><div class="muted">${esc(S.byId[P.id].title)}${act === 'fbk' ? ' · ' + esc(S.byId[P.id].steps[P.step].n) : ''}</div><textarea class="input" id="fbtext" placeholder="Pl. hibás dózis, jobb válasz, hazai gyakorlat…"></textarea><div class="grid2"><button class="btn2" data-act="fb-cancel">Mégse</button><button class="btn" data-act="fb-send">Küldés</button></div><div id="fbmsg" class="muted"></div></div>`;
      box.style.display = 'flex'; document.getElementById('fbtext').focus();
      break;
    }
    case 'fb-cancel': document.getElementById('fbbox').style.display = 'none'; break;
    case 'fb-send': {
      const body = document.getElementById('fbtext').value.trim(); if (!body) break;
      try { await store.sendFeedback(S.fbTarget.case_id, S.fbTarget.step_id, body); document.getElementById('fbbox').style.display = 'none'; } catch (err) { document.getElementById('fbmsg').textContent = 'Nem sikerült menteni: ' + err.message; }
      break;
    }
    case 'ecgcase': go('#ecg-case'); break;
    case 'echog': S.echog = v; if (S.erun2) S.erun2.cur = null; go('#echo-play'); break;
    case 'xpick': { const R = S.erun2; if (R.pick) break; R.pick = v; R.n++; const ok = v === R.cur.label; if (ok) R.ok++; echoSave({ id: R.cur.id, label: R.cur.label, pick: v, ok }); renderEchoPlay(); break; }
    case 'xnext': S.erun2.cur = null; renderEchoPlay(); window.scrollTo(0, 0); break;
    case 'egroup': S.egroup = v; if (S.erun) S.erun.cur = null; if (S.ecgView === 'real') renderEcg(); else go('#ecg-real'); break;
    case 'ezoom': S.ezoom = !S.ezoom; renderEcg(); break;
    case 'erpick': { const R = S.erun; if (R.pick) break; R.pick = v; R.n++; const ok = v === R.cur.label; if (ok) R.ok++; const rec = { ecg_id: R.cur.id, label: R.cur.label, pick: v, correct: ok }; S.eres = [{ ...rec, created_at: new Date().toISOString() }, ...(S.eres || [])]; renderEcg(); store.saveEcg(rec).catch(() => {}); break; }
    case 'ernext': S.erun.cur = null; renderEcg(); window.scrollTo(0, 0); break;
    case 'efbk': {
      const box = document.getElementById('fbbox'); const it = S.erun.cur;
      box.innerHTML = `<div class="card" style="max-width:560px;margin:auto"><div class="lbl">Megjegyzés az EKG-hoz</div><div class="muted">#${it.id} · ${esc(S.eidx.labels[it.label].hu)}</div><textarea class="input" id="fbtext" placeholder="Pl. szerintem nem egyértelmű, más a fő diagnózis…"></textarea><div class="grid2"><button class="btn2" data-act="fb-cancel">Mégse</button><button class="btn" data-act="efb-send">Küldés</button></div><div id="fbmsg" class="muted"></div></div>`;
      box.style.display = 'flex'; break;
    }
    case 'efb-send': {
      const body = document.getElementById('fbtext').value.trim(); if (!body) break; const it = S.erun.cur;
      try { await store.sendFeedback(S.cases[0].id, 'ecg:' + it.id, '[Valódi EKG #' + it.id + ' · ' + S.eidx.labels[it.label].hu + '] ' + body); document.getElementById('fbbox').style.display = 'none'; } catch (err) { document.getElementById('fbmsg').textContent = 'Nem sikerült menteni: ' + err.message; }
      break;
    }
    case 'epick': if (!S.ecgq.pick) { S.ecgq.pick = v; renderEcg(); } break;
    case 'enext': newEcgQ(); renderEcg(); window.scrollTo(0, 0); break;
    case 'resolve': await store.resolveFeedback(Number(v) || v); renderFeedback(); break;
    case 'admin-user': go('#admin-' + v); break;
    case 'admin-back': go('#admin'); break;
    case 'admin-reload': S.admin = null; renderAdmin(''); break;
    case 'admin-resolve': { await store.resolveFeedback(Number(v) || v); const f = S.admin.feedback.find((x) => String(x.id) === v); if (f) f.resolved = true; renderAdmin('fb'); break; }
  }
});

// ---------- indulás ----------
async function boot() {
  $view.innerHTML = '<div class="muted">Betöltés…</div>';
  try {
    await store.init();
    const u = await store.user();
    if (!u) { location.hash = '#login'; return route(); }
    S.profile = await store.profile();
    S.cases = await store.loadCases();
    S.cases.sort((a, b) => Object.keys(CAT).indexOf(a.category) - Object.keys(CAT).indexOf(b.category));
    S.byId = Object.fromEntries(S.cases.map((c) => [c.id, c]));
    await refreshUserData();
    loadEcgIndex().catch(() => null);
    let seenW = false; try { seenW = !!localStorage.getItem('cc_welcome_v1'); } catch { /* */ }
    if (!seenW) location.hash = '#welcome';
    else if (!location.hash || /login|join/.test(location.hash)) location.hash = '#home'; else route();
  } catch (err) {
    $view.innerHTML = `<div class="card"><b>Hiba a betöltéskor</b><div class="muted">${esc(err.message || err)}</div><button class="btn2" data-act="signout">Újra belépés</button></div>`;
  }
}
window.addEventListener('hashchange', () => { if (S.cases.length || /login|join/.test(location.hash)) route(); });
boot();
