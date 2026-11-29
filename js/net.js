// Online: Firebase-Anmeldung, Lobbys mit Gruppencode, Host-Schleife und Abgleich.
import { firebaseConfig } from './firebase-config.js?v=1';
import { SPEEDS, TICKS_PER_DAY, MAJORS, START_DATE, TICK_HOURS } from './data.js?v=1';
import { createGame, stepTick, applyCommand, normalize, dateOf } from './sim.js?v=1';
import { historyEvents } from './ai.js?v=1';

const V = '10.14.1';
const ROOT = 'f39/g';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let FB = null;
export async function connect() {
  if (FB) return FB;
  const base = `https://www.gstatic.com/firebasejs/${V}`;
  const { initializeApp } = await import(`${base}/firebase-app.js`);
  const { getAuth, signInAnonymously } = await import(`${base}/firebase-auth.js`);
  const db = await import(`${base}/firebase-database.js`);
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  await auth.authStateReady();
  let user = auth.currentUser;
  if (!user) user = (await signInAnonymously(auth)).user;
  const database = db.getDatabase(app);
  let offset = 0;
  db.onValue(db.ref(database, '.info/serverTimeOffset'), s => { offset = s.val() || 0; });
  FB = { db, database, uid: user.uid, now: () => Date.now() + offset };
  return FB;
}

const clean = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' && !isFinite(v) ? 0 : v)));
const r = (path) => FB.db.ref(FB.database, path);

export function randomCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

export const DEFAULT_SETTINGS = { limit: 'none', speed: 2, hist: true, histVsPlayers: true, aiMajors: true, allSpeed: true, offlineAI: true };

/**
 * Eine Spielsitzung (Lobby + laufendes Spiel).
 * on: { meta, players, chat, state, event, feedback, host }
 */
export class Session {
  constructor(code, M, on) {
    this.code = code; this.M = M; this.on = on;
    this.path = `${ROOT}/${code}`;
    this.uid = FB?.uid;
    this.meta = null; this.players = {}; this.S = null; this.isHost = false;
    this.unsub = [];
    this.mirror = { prov: [], nat: {}, div: {}, air: {}, ship: {}, bat: {}, trade: {}, off: {}, wars: {}, fac: {}, t: 0, nb: {} };
  }

  static async create(M, name, on) {
    await connect();
    let code;
    for (let i = 0; i < 8; i++) {
      code = randomCode();
      const snap = await FB.db.get(r(`${ROOT}/${code}/meta`));
      if (!snap.exists()) break;
    }
    const meta = { host: FB.uid, st: 'lobby', cr: FB.db.serverTimestamp(), set: DEFAULT_SETTINGS, spd: DEFAULT_SETTINGS.speed, pause: true, el: 0 };
    await FB.db.set(r(`${ROOT}/${code}/meta`), meta);
    const s = new Session(code, M, on);
    await s.enter(name);
    return s;
  }
  static async join(M, code, name, on) {
    await connect();
    code = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const snap = await FB.db.get(r(`${ROOT}/${code}/meta`));
    if (!snap.exists()) throw new Error('Kein Spiel mit diesem Code gefunden.');
    const s = new Session(code, M, on);
    await s.enter(name);
    return s;
  }

  async enter(name) {
    const { db } = FB;
    const me = r(`${this.path}/pl/${this.uid}`);
    const prev = (await db.get(me)).val();
    await db.update(me, { nm: name.slice(0, 20), on: true, j: prev?.j || db.serverTimestamp(), seen: db.serverTimestamp() });
    db.onDisconnect(r(`${this.path}/pl/${this.uid}/on`)).set(false);
    db.onDisconnect(r(`${this.path}/pl/${this.uid}/seen`)).set(db.serverTimestamp());
    this.unsub.push(db.onValue(r(`${this.path}/meta`), s => this.onMeta(s.val())));
    this.unsub.push(db.onValue(r(`${this.path}/pl`), s => { this.players = s.val() || {}; this.on.players?.(this.players); this.hostCheckPlayers(); }));
    this.unsub.push(db.onChildAdded(db.query(r(`${this.path}/chat`), db.limitToLast(60)), s => this.on.chat?.(s.val())));
    this.unsub.push(db.onChildAdded(db.query(r(`${this.path}/ev`), db.limitToLast(40)), s => this.on.event?.(s.val())));
    this.unsub.push(db.onChildAdded(r(`${this.path}/fb/${this.uid}`), s => { this.on.feedback?.(s.val()); db.remove(s.ref); }));
    localStorage.setItem('f39.last', this.code);
    this.watchdog = setInterval(() => this.checkHost(), 3000);
  }

  leave() {
    for (const u of this.unsub) try { u(); } catch {}
    this.unsub = [];
    clearInterval(this.watchdog);
    this.stopHost();
    FB.db.update(r(`${this.path}/pl/${this.uid}`), { on: false });
    localStorage.removeItem('f39.last');
  }

  get myNation() { return this.players[this.uid]?.nat || ''; }

  onMeta(meta) {
    const was = this.meta?.st;
    this.meta = meta;
    if (!meta) return;
    this.on.meta?.(meta);
    if (meta.st !== 'lobby' && !this.stateListening) this.listenState();
    if (meta.host === this.uid && meta.st === 'run' && !this.isHost) this.becomeHost();
  }

  // ---------------------------------------------------------------- Lobby
  async setName(name) { await FB.db.update(r(`${this.path}/pl/${this.uid}`), { nm: name.slice(0, 20) }); }
  async pickNation(tag) {
    const taken = Object.entries(this.players).some(([u, p]) => u !== this.uid && p.nat === tag && p.on !== false);
    if (taken && tag) throw new Error('Diese Nation ist schon vergeben.');
    if (this.S?.nat?.[tag]?.capd || this.mirror.nat?.[tag]?.capd) throw new Error('Diese Nation hat kapituliert.');
    await FB.db.update(r(`${this.path}/pl/${this.uid}`), { nat: tag || null });
  }
  async setSettings(set) { await FB.db.update(r(`${this.path}/meta`), { set, spd: set.speed }); }
  async chat(text, to) {
    const t = text.trim().slice(0, 300); if (!t) return;
    await FB.db.push(r(`${this.path}/chat`), { u: this.uid, nm: this.players[this.uid]?.nm || '?', nat: this.myNation, m: t, ts: FB.db.serverTimestamp(), to: to || '' });
  }

  async start() {
    if (this.meta.host !== this.uid) return;
    const S = createGame(this.M, this.meta.set);
    // Spieler eintragen (bei doppelter Wahl gewinnt, wer zuerst da war)
    const byJoin = Object.entries(this.players).sort((a, b) => (a[1].j || 0) - (b[1].j || 0));
    for (const [uid, p] of byJoin) {
      if (!p.nat || !S.nat[p.nat] || S.nat[p.nat].pl) continue;
      S.nat[p.nat].pl = uid; S.nat[p.nat].ai = false;
    }
    if (!this.meta.set.aiMajors) for (const t of MAJORS) if (!S.nat[t].pl) S.nat[t].passive = true;
    await FB.db.set(r(`${this.path}/s`), clean(S));
    await FB.db.update(r(`${this.path}/meta`), { st: 'run', pause: true, spd: this.meta.set.speed || 2, el: 0, beat: FB.db.serverTimestamp() });
    await FB.db.push(r(`${this.path}/ev`), { t: 0, m: '📜 1. September 1939: Deutschland greift Polen an. Der Krieg beginnt.', n: ['GER', 'POL'], k: 'big', p: -1 });
  }

  // ---------------------------------------------------------------- Zustand spiegeln
  listenState() {
    this.stateListening = true;
    const { db } = FB;
    for (const coll of ['prov', 'nat', 'div', 'air', 'ship', 'bat', 'trade', 'off', 'wars', 'fac', 'nb']) {
      this.unsub.push(db.onValue(r(`${this.path}/s/${coll}`), s => {
        if (this.isHost) return;
        let v = s.val();
        if (coll === 'prov') v = Array.isArray(v) ? v : Object.assign([], v || {});
        this.mirror[coll] = v || (coll === 'prov' ? [] : {});
        this.dirty = true;
        this.on.state?.(this.mirror, coll);
      }));
    }
    this.unsub.push(db.onValue(r(`${this.path}/s/t`), s => { if (!this.isHost) { this.mirror.t = s.val() || 0; this.on.state?.(this.mirror, 't'); } }));
  }
  get state() { return this.isHost ? this.S : this.mirror; }

  // ---------------------------------------------------------------- Befehle
  async command(cmd) {
    const tag = this.myNation;
    if (!tag) return { err: 'Du hast keine Nation.' };
    if (cmd.type === 'speed' || cmd.type === 'pause') {
      if (!this.isHost && !this.meta.set.allSpeed) return { err: 'Nur der Host darf die Geschwindigkeit ändern.' };
      const upd = cmd.type === 'speed' ? { spd: cmd.spd, pause: false } : { pause: !!cmd.p };
      await FB.db.update(r(`${this.path}/meta`), upd);
      if (cmd.type === 'pause') FB.db.push(r(`${this.path}/ev`), { t: this.state.t, m: `${cmd.p ? '⏸️' : '▶️'} ${this.players[this.uid]?.nm} hat das Spiel ${cmd.p ? 'pausiert' : 'fortgesetzt'}.`, n: [], k: 'info', p: -1 });
      return {};
    }
    if (this.isHost) {
      const res = applyCommand(this.S, this.M, tag, cmd, this.ctx);
      this.lastLocal = performance.now();
      return res;
    }
    await FB.db.push(r(`${this.path}/cmd`), { u: this.uid, ...clean(cmd) });
    return { pending: true };
  }

  // ---------------------------------------------------------------- Host
  async becomeHost() {
    if (this.isHost) return;
    this.isHost = true;
    const { db } = FB;
    const snap = await db.get(r(`${this.path}/s`));
    this.S = normalize(snap.val() || {});
    this.cache = new Map();
    // Cache mit dem aktuellen Stand füllen, damit nicht alles neu geschrieben wird
    this.fillCache();
    this.ctx = {
      emit: (m, n, k, p) => db.push(r(`${this.path}/ev`), clean({ t: this.S.t, m, n: n || [], k: k || 'info', p: p ?? -1 })),
      settings: this.meta.set,
      historyEvents: this.meta.set.hist ? historyEvents : null,
    };
    this.cmdUnsub = db.onChildAdded(r(`${this.path}/cmd`), s => {
      const c = s.val(); db.remove(s.ref);
      const tag = this.players[c.u]?.nat;
      if (!tag || this.S.nat[tag]?.pl !== c.u) return;
      let res;
      try { res = applyCommand(this.S, this.M, tag, c, this.ctx); } catch (e) { console.error(e); res = { err: 'Fehler: ' + e.message }; }
      if (res?.err || res?.ok) db.push(r(`${this.path}/fb/${c.u}`), { m: res.err || res.ok, err: !!res.err });
    });
    this.hostCheckPlayers();
    this.last = performance.now(); this.acc = 0; this.lastSync = 0; this.lastBeat = 0;
    const blob = new Blob(['setInterval(()=>postMessage(0),40)'], { type: 'text/javascript' });
    this.worker = new Worker(URL.createObjectURL(blob));
    this.worker.onmessage = () => this.frame();
    this.on.host?.(true);
    this.on.state?.(this.S, 'all');
  }
  stopHost() {
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    if (this.cmdUnsub) { this.cmdUnsub(); this.cmdUnsub = null; }
    this.isHost = false;
  }

  frame() {
    const now = performance.now();
    let dt = now - this.last; this.last = now;
    if (dt > 2000) dt = 2000;
    const meta = this.meta;
    if (!meta || meta.st !== 'run') return;
    if (!meta.pause && meta.spd > 0) {
      const msPerTick = SPEEDS[meta.spd] * 1000 / TICKS_PER_DAY;
      this.acc += dt;
      let n = 0;
      while (this.acc >= msPerTick && n < 12) {
        try { stepTick(this.S, this.M, this.ctx); } catch (e) { console.error('Simulationsfehler', e); }
        this.acc -= msPerTick; n++;
      }
      if (n >= 12) this.acc = 0;
      this.elapsed = (this.elapsed ?? meta.el ?? 0) + dt;
      if (n) { this.dirty = true; this.on.state?.(this.S, 'tick'); }
      this.checkLimit();
    }
    if (now - this.lastSync > 320 || (this.lastLocal && this.lastLocal > this.lastSync)) { this.lastSync = now; this.lastLocal = 0; this.sync(); }
    if (now - this.lastBeat > 2000) { this.lastBeat = now; this.beat(); }
  }

  beat() {
    FB.db.update(r(`${this.path}/meta`), { beat: FB.db.serverTimestamp(), el: Math.round(this.elapsed || this.meta.el || 0) });
    this.offlineAI();
  }

  fillCache() {
    const S = this.S;
    for (const coll of ['div', 'air', 'ship', 'bat', 'trade', 'off', 'nat']) for (const k in S[coll]) this.cache.set(`${coll}/${k}`, JSON.stringify(S[coll][k]));
    S.prov.forEach((p, i) => this.cache.set(`prov/${i}`, JSON.stringify(p)));
    for (const k of ['wars', 'fac', 'hev', 'nb']) this.cache.set(k, JSON.stringify(S[k] || {}));
  }
  sync() {
    const S = this.S, upd = {}, cache = this.cache;
    const put = (key, val) => { const j = JSON.stringify(val); if (cache.get(key) !== j) { cache.set(key, j); upd[`s/${key}`] = val == null ? null : clean(val); } };
    S.prov.forEach((p, i) => put(`prov/${i}`, p));
    for (const coll of ['div', 'air', 'ship', 'bat', 'trade', 'off', 'nat']) {
      const obj = S[coll];
      for (const k in obj) put(`${coll}/${k}`, obj[k]);
      for (const key of [...cache.keys()]) {
        if (!key.startsWith(coll + '/')) continue;
        const k = key.slice(coll.length + 1);
        if (!(k in obj)) { cache.delete(key); upd[`s/${key}`] = null; }
      }
    }
    for (const k of ['wars', 'fac', 'hev', 'nb']) { const j = JSON.stringify(S[k] || {}); if (cache.get(k) !== j) { cache.set(k, j); upd[`s/${k}`] = clean(S[k] || {}); } }
    upd['s/t'] = S.t; upd['s/nid'] = S.nid;
    FB.db.update(r(this.path), upd).catch(e => console.warn('Sync', e));
  }

  checkLimit() {
    const set = this.meta.set, S = this.S;
    let over = false;
    if (set.limit?.startsWith('y')) over = dateOf(S.t).getUTCFullYear() >= +set.limit.slice(1);
    if (set.limit?.startsWith('m')) over = (this.elapsed || 0) >= +set.limit.slice(1) * 60000;
    // Nur noch eine Seite übrig (alle Großmächte in einer Fraktion oder kapituliert)
    const alive = MAJORS.filter(t => !S.nat[t].capd);
    if (alive.length && alive.every(t => S.nat[t].fac && S.nat[t].fac === S.nat[alive[0]].fac)) over = true;
    if (alive.length === 1) over = true;
    if (over && !this.ended) { this.ended = true; this.endGame(); }
  }
  async endGame() {
    this.sync();
    await FB.db.update(r(`${this.path}/meta`), { st: 'end', pause: true, res: clean(scores(this.S, this.M)) });
    this.ctx.emit('🏁 Das Spiel ist vorbei!', [], 'big');
  }

  // Spieler übernehmen/abgeben, KI bei Verbindungsabbruch
  hostCheckPlayers() {
    if (!this.isHost || !this.S) return;
    const S = this.S;
    for (const [uid, p] of Object.entries(this.players)) {
      const tag = p.nat;
      if (tag && S.nat[tag] && !S.nat[tag].capd && S.nat[tag].pl !== uid) {
        // Nation war frei (KI) → übernehmen
        if (!S.nat[tag].pl || this.players[S.nat[tag].pl]?.nat !== tag) {
          S.nat[tag].pl = uid; S.nat[tag].ai = false; delete S.nat[tag].passive;
          this.ctx.emit(`🎖️ ${p.nm} übernimmt ${S.nat[tag].name}.`, [tag], 'info');
        }
      }
    }
    for (const [tag, N] of Object.entries(S.nat)) {
      if (N.pl && this.players[N.pl]?.nat !== tag) { N.pl = ''; N.ai = true; }
    }
    this.offlineAI();
  }
  offlineAI() {
    if (!this.isHost) return;
    const S = this.S, now = FB.now();
    for (const [tag, N] of Object.entries(S.nat)) {
      if (!N.pl) continue;
      const p = this.players[N.pl];
      const away = !p || (p.on === false && now - (p.seen || 0) > 60000);
      const wantAI = this.meta.set.offlineAI && away;
      if (N.ai !== wantAI) { N.ai = wantAI; if (wantAI) this.ctx.emit(`🤖 ${p?.nm || 'Ein Spieler'} ist offline – der Computer übernimmt ${N.name}.`, [tag], 'info'); }
    }
  }

  // Host weg? Dann übernimmt der Spieler, der am längsten da ist.
  async checkHost() {
    const meta = this.meta;
    if (!meta || meta.st !== 'run' || this.isHost) return;
    const age = FB.now() - (meta.beat || 0);
    if (age < 9000) return;
    const online = Object.entries(this.players).filter(([u, p]) => p.on !== false && u !== meta.host).sort((a, b) => (a[1].j || 0) - (b[1].j || 0));
    if (online[0]?.[0] !== this.uid) return;
    const res = await FB.db.runTransaction(r(`${this.path}/meta/host`), cur => (cur === meta.host ? this.uid : undefined));
    if (res.committed) {
      await FB.db.update(r(`${this.path}/meta`), { beat: FB.db.serverTimestamp() });
      FB.db.push(r(`${this.path}/ev`), { t: this.mirror.t, m: `🔁 ${this.players[this.uid]?.nm} rechnet jetzt das Spiel (Host).`, n: [], k: 'info', p: -1 });
    }
  }
}

export function scores(S, M) {
  const vp = {};
  S.prov.forEach((P, i) => { vp[P.c] = (vp[P.c] || 0) + M.provs[i].vp; });
  const nations = Object.keys(S.nat).filter(t => S.nat[t].major || S.nat[t].pl).map(t => ({ t, vp: vp[t] || 0, fac: S.nat[t].fac || '', capd: !!S.nat[t].capd, pl: S.nat[t].pl || '' }))
    .sort((a, b) => b.vp - a.vp);
  const facs = {};
  for (const [t, N] of Object.entries(S.nat)) if (N.fac) facs[N.fac] = (facs[N.fac] || 0) + (vp[t] || 0);
  return { nations, facs: Object.entries(facs).map(([f, v]) => ({ f, vp: v })).sort((a, b) => b.vp - a.vp), t: S.t };
}

export function dateString(t) {
  const d = dateOf(t);
  const mon = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'][d.getUTCMonth()];
  return `${d.getUTCDate()}. ${mon} ${d.getUTCFullYear()}, ${String(d.getUTCHours()).padStart(2, '0')}:00`;
}

// ------------------------------------------------------------------ Übungsspiel ohne Internet (gegen den Computer)
export class LocalSession extends Session {
  constructor(M, name, on) {
    super('ÜBUNG', M, on);
    this.uid = 'local'; this.local = true;
    this.players = { local: { nm: name, on: true, j: 0 } };
    this.meta = { host: 'local', st: 'lobby', set: { ...DEFAULT_SETTINGS, offlineAI: false }, spd: DEFAULT_SETTINGS.speed, pause: true, el: 0 };
    setTimeout(() => { on.meta?.(this.meta); on.players?.(this.players); }, 0);
  }
  async pickNation(tag) { this.players.local.nat = tag || null; this.on.players?.(this.players); }
  async setSettings(set) { this.meta.set = set; this.meta.spd = set.speed; this.on.meta?.(this.meta); }
  async chat(text) { const t = text.trim(); if (t) this.on.chat?.({ nm: this.players.local.nm, nat: this.myNation, m: t }); }
  async start() {
    const S = createGame(this.M, this.meta.set);
    const tag = this.myNation;
    if (tag && S.nat[tag]) { S.nat[tag].pl = 'local'; S.nat[tag].ai = false; }
    if (!this.meta.set.aiMajors) for (const t of MAJORS) if (!S.nat[t].pl) S.nat[t].passive = true;
    this.S = S; this.isHost = true;
    this.ctx = { emit: (m, n, k, p) => this.on.event?.({ t: this.S.t, m, n: n || [], k: k || 'info', p: p ?? -1 }), settings: this.meta.set,
      historyEvents: this.meta.set.hist ? historyEvents : null };
    this.meta = { ...this.meta, st: 'run', pause: true };
    this.last = performance.now(); this.acc = 0; this.lastSync = 0; this.lastBeat = 0;
    const blob = new Blob(['setInterval(()=>postMessage(0),40)'], { type: 'text/javascript' });
    this.worker = new Worker(URL.createObjectURL(blob));
    this.worker.onmessage = () => this.frame();
    this.on.meta?.(this.meta);
    this.on.state?.(this.S, 'all');
    this.ctx.emit('📜 1. September 1939: Deutschland greift Polen an. Der Krieg beginnt.', ['GER', 'POL'], 'big');
  }
  async command(cmd) {
    if (cmd.type === 'speed' || cmd.type === 'pause') {
      if (cmd.type === 'speed') { this.meta.spd = cmd.spd; this.meta.pause = false; } else this.meta.pause = !!cmd.p;
      this.on.meta?.(this.meta);
      return {};
    }
    const tag = this.myNation;
    if (!tag) return { err: 'Du hast keine Nation.' };
    const res = applyCommand(this.S, this.M, tag, cmd, this.ctx);
    this.on.state?.(this.S, 'cmd');
    return res;
  }
  sync() {}
  beat() { this.meta.el = Math.round(this.elapsed || 0); }
  offlineAI() {}
  hostCheckPlayers() {}
  async checkHost() {}
  async endGame() { this.meta = { ...this.meta, st: 'end', pause: true, res: scores(this.S, this.M) }; this.on.meta?.(this.meta); }
  leave() { this.stopHost(); }
}
