/* Logboekgegevens (gezien, sterren, notities, eigen posities, foto's, eigen kunstwerken).
   Zelfde sleutel en formaat als voorheen ('alf15-state'), dus bestaande gegevens blijven werken. */

export const LK = 'alf15-state';
const blank = () => ({ seen: {}, stars: {}, notes: {}, pos: {}, photos: {}, custom: [], ts: 0 });

export function clean(o) {
  const s = blank();
  if (!o || typeof o !== 'object') return s;
  for (const k of ['seen', 'stars', 'notes', 'pos']) if (o[k] && typeof o[k] === 'object') s[k] = { ...o[k] };
  if (o.photos && typeof o.photos === 'object') for (const k in o.photos) {
    const v = o.photos[k];
    if (Array.isArray(v)) {
      const ok = v.filter((x) => typeof x === 'string' && (/^[A-Za-z0-9_.:-]{1,200}$/.test(x) || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(x))).slice(0, 12);
      if (ok.length) s.photos[k] = ok;
    }
  }
  if (Array.isArray(o.custom)) s.custom = o.custom.filter((c) => c && typeof c.id === 'string').map((c) => ({ id: c.id, t: String(c.t || 'Eigen kunstwerk').slice(0, 120), a: String(c.a || '').slice(0, 120), d: String(c.d || '').slice(0, 1000) }));
  for (const k in s.pos) { const v = s.pos[k]; if (!Array.isArray(v) || v.length !== 2 || !isFinite(v[0]) || !isFinite(v[1])) delete s.pos[k]; }
  s.ts = +o.ts || 0;
  return s;
}

export const store = {
  S: (() => { try { return clean(JSON.parse(localStorage.getItem(LK))); } catch { return blank(); } })(),
  dbRef: null, writing: false, dirty: false, tmr: 0,
  onSync: () => {},
  save() {
    this.S.ts = Date.now();
    try { localStorage.setItem(LK, JSON.stringify(this.S)); } catch {}
    if (this.dbRef) { this.dirty = true; clearTimeout(this.tmr); this.tmr = setTimeout(() => this.flush(), 800); }
  },
  async flush() {
    if (!this.dbRef || this.writing || !this.dirty) return;
    this.writing = true; this.dirty = false;
    try {
      const c = JSON.parse(JSON.stringify(this.S));
      if (JSON.stringify(c).length > 200000) for (const k in c.photos) c.photos[k] = c.photos[k].filter((x) => !x.startsWith('data:'));
      await this.dbRef.set(c); this.onSync('Opgeslagen in je account, alleen voor jou zichtbaar');
    } catch (e) { this.onSync('Kon niet naar je account schrijven; opgeslagen op dit apparaat'); if (e && e.code === 'invalid_argument') this.dbRef = null; }
    this.writing = false; if (this.dirty) this.flush();
  },
};

/** Optionele accountopslag als de pagina binnen claude.ai draait (window.claude). Daarbuiten doet dit niets. */
export async function initAccount({ onRemote, onSync, onTts, onAssets }) {
  store.onSync = onSync;
  if (!window.claude || typeof window.claude.use !== 'function') return;
  try { const t = await window.claude.use('tts'); if (t) onTts(t); } catch {}
  try { const as = await window.claude.use('assets'); if (as) onAssets(as); } catch {}
  try {
    const db = await window.claude.use('db'), u = await window.claude.use('user'); const uid = u && await u.id();
    if (!db || !uid) return;
    const ref = db.doc('data/users/' + uid + '/alf15');
    const to = setTimeout(() => onSync('Account nog niet bereikbaar; opgeslagen op dit apparaat'), 10000);
    const snap = await ref.get(); clearTimeout(to); store.dbRef = ref;
    const remote = snap.exists ? clean(snap.data()) : null;
    if (remote && remote.ts >= store.S.ts) { store.S = remote; try { localStorage.setItem(LK, JSON.stringify(store.S)); } catch {} onRemote(); }
    else if (store.S.ts) { store.dirty = true; store.flush(); }
    onSync('Opgeslagen in je account, alleen voor jou zichtbaar');
  } catch {}
}
