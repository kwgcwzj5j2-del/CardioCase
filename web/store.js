// Adatréteg: Supabase (élő) vagy localStorage (demo)
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const BOX_DAYS = [1, 3, 7, 21];
const DAY = 86400000;

class DemoStore {
  constructor() { this.mode = 'demo'; }
  _get(k, d) { try { return JSON.parse(localStorage.getItem('cc_' + k)) ?? d; } catch { return d; } }
  _set(k, v) { try { localStorage.setItem('cc_' + k, JSON.stringify(v)); } catch { /* tárhely tele vagy tiltva */ } }
  async init() { return true; }
  async user() { return { id: 'demo', email: 'demo' }; }
  async profile() { return { display_name: 'Demo', group_id: 'demo', role: 'admin' }; }
  async signIn() { return null; }
  async signUp() { return null; }
  async signOut() {}
  async joinGroup() { return null; }
  async loadCases() { const r = await fetch('./cases.json'); return r.json(); }
  async saveAttempt(a) {
    const atts = this._get('attempts', []); atts.push({ ...a, created_at: new Date().toISOString() }); this._set('attempts', atts.slice(-500));
    const sr = this._get('steps', []); a.steps.forEach((s) => sr.push({ ...s, case_id: a.case_id, created_at: new Date().toISOString() })); this._set('steps', sr.slice(-3000));
    const rv = this._get('reviews', {});
    a.steps.forEach((s) => {
      const k = a.case_id + '|' + s.step_id; const cur = rv[k];
      if (s.result === 'ok') { if (cur) { const box = Math.min(cur.box + 1, 4); rv[k] = { ...cur, box, due_at: box >= 4 ? null : new Date(Date.now() + BOX_DAYS[box] * DAY).toISOString() }; } }
      else rv[k] = { case_id: a.case_id, step_id: s.step_id, box: 0, due_at: new Date(Date.now() + DAY).toISOString() };
    });
    this._set('reviews', rv);
  }
  async reviews() { return Object.values(this._get('reviews', {})).filter((r) => r.due_at); }
  async stepResults() { return this._get('steps', []); }
  async attempts() { return this._get('attempts', []); }
  async sendFeedback(case_id, step_id, body) { const f = this._get('feedback', []); f.push({ case_id, step_id, body, created_at: new Date().toISOString(), resolved: false, id: Date.now() }); this._set('feedback', f); }
  async allFeedback() { return this._get('feedback', []); }
  async resolveFeedback(id) { const f = this._get('feedback', []).map((x) => (x.id === id ? { ...x, resolved: true } : x)); this._set('feedback', f); }
  async saveEcg(r) { const a = this._get('ecgres', []); a.push({ ...r, created_at: new Date().toISOString() }); this._set('ecgres', a.slice(-3000)); }
  async ecgResults() { return this._get('ecgres', []); }
  async adminData() {
    const tag = (x) => ({ ...x, user_id: 'demo' });
    return { users: [{ id: 'demo', email: 'demo@cardiocase', display_name: 'Demo', role: 'admin', created_at: new Date().toISOString(), last_sign_in_at: new Date().toISOString() }], attempts: this._get('attempts', []).map(tag), results: this._get('steps', []).map(tag), feedback: this._get('feedback', []).map(tag), ecg: this._get('ecgres', []).map(tag) };
  }
}

class LiveStore {
  constructor() { this.mode = 'live'; }
  async init() {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    this.sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    return true;
  }
  async user() { const { data } = await this.sb.auth.getUser(); return data.user; }
  async profile() { const u = await this.user(); if (!u) return null; const { data } = await this.sb.from('profiles').select('*').eq('id', u.id).maybeSingle(); return data; }
  async signIn(email, password) { const { error } = await this.sb.auth.signInWithPassword({ email, password }); return error?.message || null; }
  async signUp(email, password, name, code) {
    const { error } = await this.sb.auth.signUp({ email, password, options: { data: { display_name: name }, emailRedirectTo: location.origin + '/' } });
    if (error) return error.message;
    const { data } = await this.sb.auth.getSession();
    if (!data.session) return 'Megerősítő e-mailt küldtünk. Kattints a linkre, majd lépj be.';
    return null;
  }
  async signOut() { this._u = null; await this.sb.auth.signOut(); }
  async joinGroup(code) { const { error } = await this.sb.rpc('join_group', { code }); return error?.message || null; }
  async loadCases() {
    // Az esetek tartalma a telepített cases.json-ból jön, így minden javítás automatikusan kikerül (nem kell SQL-t futtatni).
    const r = await fetch('./cases.json', { cache: 'no-cache' }); if (r.ok) return r.json();
    const { data, error } = await this.sb.from('cases').select('id,data').eq('published', true);
    if (error) throw error; return data.map((x) => x.data);
  }
  async saveAttempt(a) {
    const { data: att, error } = await this.sb.from('attempts').insert({ case_id: a.case_id, mode: a.mode, score: a.score, seconds: a.seconds }).select('id').single();
    if (error) throw error;
    if (a.steps.length) await this.sb.from('step_results').insert(a.steps.map((s) => ({ ...s, case_id: a.case_id, attempt_id: att.id })));
    const keys = a.steps.map((s) => s.step_id);
    const { data: cur } = await this.sb.from('reviews').select('*').eq('case_id', a.case_id).in('step_id', keys);
    const map = Object.fromEntries((cur || []).map((r) => [r.step_id, r]));
    const ups = [];
    a.steps.forEach((s) => {
      const c = map[s.step_id];
      if (s.result === 'ok') { if (c) { const box = Math.min(c.box + 1, 4); ups.push({ case_id: a.case_id, step_id: s.step_id, box, due_at: box >= 4 ? '9999-12-31T00:00:00Z' : new Date(Date.now() + BOX_DAYS[box] * DAY).toISOString(), updated_at: new Date().toISOString() }); } }
      else ups.push({ case_id: a.case_id, step_id: s.step_id, box: 0, due_at: new Date(Date.now() + DAY).toISOString(), updated_at: new Date().toISOString() });
    });
    if (ups.length) await this.sb.from('reviews').upsert(ups);
  }
  async reviews() { const { data } = await this.sb.from('reviews').select('*').lt('box', 4); return data || []; }
  async _uid() { if (!this._u) { const { data } = await this.sb.auth.getSession(); this._u = data.session?.user?.id; } return this._u; }
  async stepResults() { const { data } = await this.sb.from('step_results').select('case_id,step_id,result,created_at').eq('user_id', await this._uid()).order('created_at', { ascending: false }).limit(3000); return data || []; }
  async attempts() { const { data } = await this.sb.from('attempts').select('case_id,score,mode,created_at').eq('user_id', await this._uid()).order('created_at', { ascending: false }).limit(1000); return data || []; }
  async sendFeedback(case_id, step_id, body) { const { error } = await this.sb.from('feedback').insert({ case_id, step_id, body }); if (error) throw error; }
  async allFeedback() { const { data } = await this.sb.from('feedback').select('*').order('created_at', { ascending: false }); return data || []; }
  async resolveFeedback(id) { await this.sb.from('feedback').update({ resolved: true }).eq('id', id); }
  async saveEcg(r) {
    const loc = JSON.parse(localStorage.getItem('cc_ecgres') || '[]'); loc.push({ ...r, created_at: new Date().toISOString() }); localStorage.setItem('cc_ecgres', JSON.stringify(loc.slice(-3000)));
    const { error } = await this.sb.from('ecg_results').insert(r); if (error) console.warn('ecg_results', error.message);
  }
  async ecgResults() {
    const { data, error } = await this.sb.from('ecg_results').select('ecg_id,label,pick,correct,created_at').eq('user_id', await this._uid()).order('created_at', { ascending: false }).limit(5000);
    return error ? JSON.parse(localStorage.getItem('cc_ecgres') || '[]') : data;
  }
  async adminData() {
    const ecg = await this.sb.from('ecg_results').select('user_id,ecg_id,label,pick,correct,created_at').order('created_at', { ascending: false }).limit(20000);
    const [u, a, r, f] = await Promise.all([
      this.sb.rpc('admin_users'),
      this.sb.from('attempts').select('user_id,case_id,score,mode,seconds,created_at').order('created_at', { ascending: false }).limit(10000),
      this.sb.from('step_results').select('user_id,case_id,step_id,result').limit(50000),
      this.sb.from('feedback').select('*').order('created_at', { ascending: false }),
    ]);
    const err = u.error || a.error || r.error || f.error; if (err) throw err;
    return { users: u.data || [], attempts: a.data || [], results: r.data || [], feedback: f.data || [], ecg: ecg.error ? [] : ecg.data || [] };
  }
}

export const store = !globalThis.CC_DEMO && SUPABASE_URL && SUPABASE_ANON_KEY ? new LiveStore() : new DemoStore();
