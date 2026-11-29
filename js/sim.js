// Spielsimulation. Läuft nur beim Host; alle anderen sehen den gespiegelten Zustand.
import {
  MAJORS, NATIONS, MINOR_POWER, START_REL, START_FACTIONS, START_WARS, START_TECH, START_ARMY, UNITS, LAND, AIR, SEA,
  TIER_TECH, TECH, TECHS, BUILDINGS, LAWS, TERRAIN, TICKS_PER_DAY, TICK_HOURS, START_DATE, MINOR_IDEO, unitStats, unitCost,
} from './data.js?v=1';
import { findPath, seaPath, legKm, hav, seaNode, nodeSea, bfsSteps } from './map.js?v=1';
import { runAI, aiAnswer } from './ai.js?v=1';

const LINE_PP = 15;            // max. Produktion pro Tag und Bauauftrag
const FRONT_WIDTH = 8;         // Divisionen je Seite gleichzeitig im Kampf
export const BASE_PRICE = { oil: 3, steel: 2 };

// ------------------------------------------------------------------ Hilfen
export const warKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const atWar = (S, a, b) => a !== b && S.wars[warKey(a, b)] != null;
export const allied = (S, a, b) => a === b || (!!S.nat[a]?.fac && S.nat[a].fac === S.nat[b]?.fac);
export const friendly = (S, me, ctrl) => allied(S, me, ctrl) || !!S.nat[ctrl]?.acc?.[me];
export const dateOf = (t) => new Date(START_DATE + t * TICK_HOURS * 3600e3);
export const yearOf = (t) => dateOf(t).getUTCFullYear() + dateOf(t).getUTCMonth() / 12;
export const isMajor = (S, tag) => !!S.nat[tag]?.major;
export function enemiesOf(S, tag) {
  const out = [];
  for (const k in S.wars) { const [a, b] = k.split('|'); if (a === tag) out.push(b); else if (b === tag) out.push(a); }
  return out;
}

export function techMods(N) {
  const m = { atk: 1, def: 1, org: 0, mspeed: 1, gnd: 1, bomb: 1, asw: 1, raid: 1, cv: 1, air: 1, detect: 0, pp: 1, build: 1,
    money: 1, oil: 1, steel: 1, synOil: 0, slots: 0, slotsB: 0, atkPz: 1, mpCost: 1 };
  for (const id in N.tech || {}) {
    const e = TECH[id]?.eff; if (!e) continue;
    if (e.atk) m.atk += e.atk; if (e.def) m.def += e.def; if (e.org) m.org += e.org; if (e.mspeed) m.mspeed += e.mspeed;
    if (e.gnd) m.gnd += e.gnd; if (e.bomb) m.bomb += e.bomb; if (e.asw) m.asw += e.asw; if (e.raid) m.raid += e.raid;
    if (e.cv) m.cv += e.cv; if (e.air) m.air += e.air; if (e.detect) m.detect += e.detect; if (e.pp) m.pp += e.pp;
    if (e.build) m.build += e.build; if (e.money) m.money += e.money; if (e.oil) m.oil += e.oil; if (e.steel) m.steel += e.steel;
    if (e.synOil) m.synOil += e.synOil; if (e.slots) m.slots += e.slots; if (e.slotsB) m.slotsB += e.slotsB;
    if (e.atkPz) m.atkPz += e.atkPz; if (e.mpCost) m.mpCost += e.mpCost;
  }
  return m;
}
export function techTier(N, type) {
  const line = TIER_TECH[type]; if (!line) return 1;
  let t = 0;
  for (let i = 1; i <= 4; i++) if (N.tech?.[line + i]) t = i;
  if (type === 'geb' && !N.tech?.geb1) return 0;
  return t;
}
export function canBuild(N, type) {
  const u = UNITS[type];
  if (type === 'nuke') return !!N.tech?.atom2;
  if (u.req && !N.tech?.[u.req]) return false;
  return techTier(N, type) > 0;
}
export function statsOf(S, unit) {
  const N = S.nat[unit.n], m = techMods(N);
  const isMob = unit.t === 'pz' || unit.t === 'mot';
  return unitStats(unit.t, unit.tr, { atk: m.atk * (isMob ? m.atkPz : 1), def: m.def, org: m.org, mspeed: m.mspeed, gnd: m.gnd,
    bomb: m.bomb, asw: m.asw, raid: m.raid, cv: m.cv });
}
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const newId = (S, p) => `${p}${(S.nid = (S.nid || 0) + 1)}`;

// Firebase entfernt leere Objekte/Arrays – nach dem Laden wieder ergänzen
export function normalize(S) {
  S.nat ||= {}; S.div ||= {}; S.air ||= {}; S.ship ||= {}; S.bat ||= {}; S.trade ||= {}; S.off ||= {}; S.wars ||= {};
  S.fac ||= {}; S.t ||= 0; S.nid ||= 0;
  if (!Array.isArray(S.prov)) S.prov = Object.assign([], S.prov || {});
  for (const N of Object.values(S.nat)) {
    N.tech ||= {}; N.rs ||= []; N.pq ||= []; N.cq ||= []; N.rel ||= {}; N.acc ||= {}; N.gua ||= {}; N.inc ||= {};
    N.fac ||= ''; N.cool ||= {}; N.stat ||= {};
    N.rs = Object.values(N.rs); N.pq = Object.values(N.pq); N.cq = Object.values(N.cq);
    for (const r of N.rs) { r.id ||= ''; r.p ||= 0; }
  }
  for (const d of Object.values(S.div)) { d.path = d.path ? Object.values(d.path) : []; d.prog ||= 0; if (d.att == null) d.att = -1; if (d.sea == null) d.sea = -1; d.ent ||= 0; }
  for (const s of Object.values(S.ship)) { s.path = s.path ? Object.values(s.path) : []; s.prog ||= 0; }
  for (const a of Object.values(S.air)) { if (a.tg == null) a.tg = -1; a.mi ||= ''; }
  for (const p of S.prov) { p.ind ||= 0; p.mil ||= 0; p.dock ||= 0; p.fort ||= 0; p.aa ||= 0; p.dmg ||= 0; }
  return S;
}

// ------------------------------------------------------------------ Spielstart
export function createGame(M, settings) {
  const S = { t: 0, nat: {}, prov: [], div: {}, air: {}, ship: {}, bat: {}, trade: {}, off: {}, wars: {}, fac: {}, nid: 0 };
  for (const p of M.provs) S.prov.push({ o: p.o, c: p.o, ind: 0, mil: 0, dock: 0, fort: 0, aa: 0, dmg: 0 });
  const owned = {};
  M.provs.forEach(p => (owned[p.o] ||= []).push(p.id));

  for (const tag of Object.keys(M.nations)) {
    const major = MAJORS.includes(tag), info = NATIONS[tag], mp0 = MINOR_POWER[tag] || {};
    const capId = M.nations[tag].cap;
    const ids = owned[tag] || [];
    const popTot = ids.reduce((s, i) => s + M.provs[i].pop, 0);
    const N = S.nat[tag] = {
      major, name: info?.name || M.nations[tag].n, ai: true, pl: '', cap: capId,
      money: info?.money ?? Math.round(100 + popTot / 200), oil: major ? (tag === 'GER' ? 450 : 300) : 60,
      steel: major ? 250 : 60, mp: info?.mp ?? Math.round(popTot * 0.008 + 30), law: major ? (tag === 'USA' ? 'zivil' : 'teil') : 'teil',
      tech: {}, rs: [], pq: [], cq: [], fac: '', rel: {}, acc: {}, gua: {}, inc: {}, cool: {}, stat: {}, capd: false, sur: 0,
      ideo: info?.ideo || MINOR_IDEO[tag] || 'neutral',
    };
    for (const id of START_TECH[tag] || START_TECH._minor) N.tech[id] = 1;
    const slots = major ? 3 : 1;
    for (let i = 0; i < slots; i++) N.rs.push({ id: '', p: 0 });
    if (!major) N.rel = { ...(START_REL[tag] || {}) };

    // Fabriken verteilen: Kernland stärker gewichtet
    const capP = M.provs[capId];
    const homeKm = { GER: 950, ENG: 750, FRA: 850, SOV: 1e9, USA: 4500, JAP: 1500, ITA: 800 }[tag] ?? 1e9;
    const w = ids.map(i => {
      const p = M.provs[i]; const home = hav(p, capP) <= homeKm;
      return (p.pop + 30) * (home ? 1 : 0.08) * (p.st ? 1.5 : 1);
    });
    ids.forEach((i, k) => { S.prov[i].k = hav(M.provs[i], capP) <= homeKm ? 1 : 0; });
    const spread = (total, key, filter) => {
      if (!total) return;
      const ws = ids.map((i, k) => (filter(i) ? w[k] : 0)), sum = ws.reduce((a, b) => a + b, 0) || 1;
      let left = total;
      const frac = ids.map((i, k) => ({ i, v: total * ws[k] / sum }));
      for (const f of frac) { const n = Math.floor(f.v); S.prov[f.i][key] += n; left -= n; f.r = f.v - n; }
      frac.sort((a, b) => b.r - a.r);
      for (let k = 0; k < left && k < frac.length; k++) S.prov[frac[k].i][key] += 1;
    };
    const ind = info?.ind ?? mp0.ind ?? Math.min(3, Math.round(popTot / 8000));
    const mil = info?.mil ?? mp0.mil ?? (popTot > 15000 ? 1 : 0);
    const dock = info?.dock ?? (ids.some(i => M.provs[i].seas.length) && popTot > 20000 ? 1 : 0);
    spread(ind, 'ind', () => true); spread(mil, 'mil', () => true); spread(dock, 'dock', i => M.provs[i].seas.length > 0);
  }
  // Startwerte für Siegpunkte (für Kapitulation)
  for (const tag in S.nat) S.nat[tag].vp0 = (owned[tag] || []).reduce((s, i) => s + M.provs[i].vp, 0);

  // Festungen: Maginot-Linie, Westwall
  const border = (tag, other) => (owned[tag] || []).filter(i => M.provs[i].adj.some(e => S.prov[e.to].o === other));
  for (const i of border('FRA', 'GER')) S.prov[i].fort = 3;
  for (const i of border('GER', 'FRA')) S.prov[i].fort = 2;
  for (const i of border('SOV', 'POL')) S.prov[i].fort = 1;
  for (const i of border('FIN', 'SOV')) S.prov[i].fort = 2;
  for (const i of border('CZE', 'GER')) S.prov[i].fort = 1;

  // Fraktionen und Kriege
  for (const [name, f] of Object.entries(START_FACTIONS)) {
    S.fac[name] = { l: f.leader };
    for (const m of f.members) if (S.nat[m]) S.nat[m].fac = name;
  }
  if (settings.hist !== false) {
    for (const [a, b] of START_WARS) if (S.nat[a] && S.nat[b]) declareWar(S, a, b, null, true);
  }

  // Armeen aufstellen
  for (const tag of Object.keys(S.nat)) deployStart(S, M, tag, owned[tag] || []);
  return S;
}

function deployStart(S, M, tag, ids) {
  const N = S.nat[tag];
  if (!ids.length) return;
  const cap = N.cap;
  const near = (anchorId) => { const d = bfsSteps(M, anchorId, 60, i => S.prov[i].o === S.prov[anchorId].o); return (i) => d.get(i) ?? 99; };
  const capDist = near(cap);
  const place = (type, count, targets, tier, anchor) => {
    let cand;
    if (anchor === '_fra') {
      cand = S.prov.map((p, i) => i).filter(i => S.prov[i].o === 'FRA' && M.provs[i].adj.some(e => S.prov[e.to].o === 'GER' || S.prov[e.to].o === 'BEL'));
    } else if (anchor) {
      const a = M.byName[anchor];
      if (a == null || S.prov[a].o !== tag) { cand = [cap]; }
      else { const dist = near(a); cand = ids.filter(i => dist(i) <= 2).sort((x, y) => dist(x) - dist(y)).slice(0, 4); }
    } else if (targets.includes('_home')) {
      cand = ids.filter(i => capDist(i) <= 3).sort((x, y) => capDist(x) - capDist(y)).slice(0, 5);
    } else {
      const score = (i) => M.provs[i].adj.filter(e => targets.includes(S.prov[e.to].o)).length;
      cand = ids.filter(i => score(i) > 0).sort((x, y) => score(y) - score(x));
      if (!cand.length) cand = ids.filter(i => capDist(i) <= 3);
    }
    if (!cand.length) cand = [cap];
    for (let k = 0; k < count; k++) {
      const p = cand[k % cand.length];
      const id = spawnDiv(S, tag, type, tier || techTier(N, type) || 1, p); S.div[id].ent = 0.25;
    }
  };
  const army = START_ARMY[tag];
  if (army) {
    for (const [type, count, targets, tier, anchor] of army.land) place(type, count, targets, tier, anchor);
    for (const [type, count, tier] of army.air) {
      for (let k = 0; k < count; k++) spawnAir(S, tag, type, tier || techTier(N, type) || 1, cap);
    }
    for (const [zone, type, count, tier] of army.sea) {
      const z = M.seas.findIndex(s => s.n === zone);
      if (z < 0) continue;
      for (let k = 0; k < count; k++) spawnShip(S, tag, type, tier || techTier(N, type) || 1, z);
    }
  } else {
    const mp0 = MINOR_POWER[tag];
    const n = mp0?.inf ?? Math.max(1, Math.min(5, Math.round(ids.length / 4)));
    // Grenze zu Feinden oder Großmächten bewachen
    const foes = enemiesOf(S, tag);
    const targets = foes.length ? foes : MAJORS.filter(m => ids.some(i => M.provs[i].adj.some(e => S.prov[e.to].o === m)));
    if (targets.length) place('inf', Math.ceil(n * 0.75), targets, 1); else place('inf', Math.ceil(n * 0.75), ['_home'], 1);
    place('inf', Math.floor(n * 0.25), ['_home'], 1);
    if (mp0 && (mp0.mil || 0) >= 3) for (let k = 0; k < 2; k++) spawnAir(S, tag, 'fig', 1, S.nat[tag].cap);
  }
}

export function spawnDiv(S, tag, type, tier, p) {
  const id = newId(S, 'd');
  const st = unitStats(type, tier, { org: techMods(S.nat[tag]).org });
  S.div[id] = { n: tag, t: type, tr: tier, hp: st.hp, org: st.org, p, path: [], prog: 0, att: -1, sea: -1, ent: 0.1 };
  return id;
}
export function spawnAir(S, tag, type, tier, base) {
  const id = newId(S, 'a');
  S.air[id] = { n: tag, t: type, tr: tier, hp: 100, b: base, tg: -1, mi: '' };
  return id;
}
export function spawnShip(S, tag, type, tier, z) {
  const id = newId(S, 's');
  S.ship[id] = { n: tag, t: type, tr: tier, hp: unitStats(type, tier).hp, z, path: [], prog: 0, mi: type === 'sub' ? 'raid' : 'dock' };
  return id;
}

// ------------------------------------------------------------------ Krieg & Fraktionen
export function factionMembers(S, tag) {
  const f = S.nat[tag]?.fac;
  if (!f) return [tag];
  return Object.keys(S.nat).filter(t => S.nat[t].fac === f && !S.nat[t].capd);
}
export function declareWar(S, a, b, ctx, quiet, solo) {
  if (a === b || allied(S, a, b) || S.nat[a].capd || S.nat[b].capd) return false;
  const sideA = new Set(solo ? [a] : factionMembers(S, a));
  const sideB = new Set(solo ? [b] : factionMembers(S, b));
  if (!solo) for (const t in S.nat) if (S.nat[t].gua?.[b] && !sideA.has(t)) sideB.add(t);   // Garantiemächte
  for (const x of sideA) for (const y of sideB) {
    if (x === y || allied(S, x, y)) continue;
    if (S.wars[warKey(x, y)] == null) S.wars[warKey(x, y)] = S.t;
  }
  // Handel und Zugang zwischen Feinden endet
  for (const [id, tr] of Object.entries(S.trade)) if (atWar(S, tr.s, tr.b)) delete S.trade[id];
  for (const x of sideA) for (const y of sideB) { delete S.nat[x].acc[y]; delete S.nat[y].acc[x]; }
  if (!quiet && ctx) ctx.emit(`⚔️ ${S.nat[a].name} erklärt ${S.nat[b].name} den Krieg!`, [a, b], 'war');
  return true;
}
export function joinFaction(S, tag, fac, ctx) {
  if (!S.fac[fac]) return;
  const N = S.nat[tag];
  N.fac = fac;
  const leader = S.fac[fac].l;
  for (const e of enemiesOf(S, leader)) if (!allied(S, tag, e) && S.wars[warKey(tag, e)] == null) S.wars[warKey(tag, e)] = S.t;
  // umgekehrt: Feinde des Neuen werden Feinde der Fraktion
  for (const e of enemiesOf(S, tag)) for (const m of factionMembers(S, tag)) if (!allied(S, m, e) && S.wars[warKey(m, e)] == null) S.wars[warKey(m, e)] = S.t;
  ctx?.emit(`🤝 ${N.name} tritt der Fraktion „${fac}“ bei.`, [tag, leader], 'dip');
}
export function makePeace(S, M, a, b, kind, ctx) {
  delete S.wars[warKey(a, b)];
  const pair = new Set([a, b]);
  for (let i = 0; i < S.prov.length; i++) {
    const p = S.prov[i];
    if (pair.has(p.o) && pair.has(p.c) && p.o !== p.c) {
      if (kind === 'statusquo') p.o = p.c; else p.c = p.o;
    }
  }
  // Truppen im nun fremden Gebiet heimschicken
  for (const d of Object.values(S.div)) {
    if (!pair.has(d.n) || d.sea >= 0) continue;
    const c = S.prov[d.p].c;
    if (pair.has(c) && c !== d.n && !allied(S, d.n, c)) { d.p = S.nat[d.n].cap; d.path = []; d.att = -1; d.prog = 0; }
    if (d.att >= 0 && pair.has(S.prov[d.att].c)) d.att = -1;
  }
  ctx?.emit(`🕊️ Frieden zwischen ${S.nat[a].name} und ${S.nat[b].name} (${kind === 'statusquo' ? 'Besetztes Land wird abgetreten' : 'Grenzen wie vorher'}).`, [a, b], 'dip');
}

// ------------------------------------------------------------------ Bewegungsbefehle
export function zoneDanger(S, tag, z) {
  for (const s of Object.values(S.ship)) if (s.z === z && s.mi !== 'dock' && atWar(S, s.n, tag)) return true;
  return false;
}
export function passableFor(S, tag) {
  return (pid) => friendly(S, tag, S.prov[pid].c);
}
export function orderMove(S, M, ids, to, opts = {}) {
  let ok = 0, fail = '';
  for (const id of ids) {
    const d = S.div[id]; if (!d) continue;
    const st = statsOf(S, d);
    const from = d.sea >= 0 ? seaNode(d.sea) : d.p;
    if (d.sea >= 0 && !(M.seas[d.sea].coast.includes(to)) && !M.seas[d.sea]) continue;
    const targetCtrl = S.prov[to].c;
    if (!friendly(S, d.n, targetCtrl) && !atWar(S, d.n, targetCtrl)) { fail = 'Mit diesem Land bist du nicht im Krieg.'; continue; }
    if (from === to && d.sea < 0) { d.path = []; d.att = -1; ok++; continue; }
    const path = findPath(M, from, to, { canEnter: passableFor(S, d.n), allowSea: opts.allowSea !== false, speed: st.speed });
    if (!path) { fail = 'Kein Weg dorthin.'; continue; }
    if (opts.safeSea && path.some(n => n < 0 && zoneDanger(S, d.n, nodeSea(n)))) { fail = 'Seeweg zu gefährlich.'; continue; }
    // Laufende Bewegung: Fortschritt nur behalten, wenn das nächste Ziel gleich bleibt
    if (d.path[0] !== path[0]) d.prog = 0;
    d.path = path; d.att = -1; d.rt = 0;
    ok++;
  }
  return { ok, fail };
}

// ------------------------------------------------------------------ Simulation: ein Schritt (2 Stunden)
export function stepTick(S, M, ctx) {
  S.t++;
  const idx = buildIndex(S);
  ctx.idx = idx;
  moveDivisions(S, M, ctx, idx);
  const idx2 = buildIndex(S);
  ctx.idx = idx2;
  airTick(S, M, ctx, idx2);
  landCombat(S, M, ctx, idx2);
  navalTick(S, M, ctx);
  recoverUnits(S, M, ctx, idx2);
  if (S.t % TICKS_PER_DAY === 0) dailyUpdate(S, M, ctx);
  // KI über den Tag verteilt
  const tags = Object.keys(S.nat);
  for (let i = S.t % TICKS_PER_DAY; i < tags.length; i += TICKS_PER_DAY) {
    const N = S.nat[tags[i]];
    if (N.ai && !N.capd) runAI(S, M, tags[i], ctx);
  }
}

function buildIndex(S) {
  const byProv = new Map(), bySea = new Map(), shipsBySea = new Map();
  for (const [id, d] of Object.entries(S.div)) {
    if (d.sea >= 0) { (bySea.get(d.sea) || bySea.set(d.sea, []).get(d.sea)).push(id); continue; }
    (byProv.get(d.p) || byProv.set(d.p, []).get(d.p)).push(id);
  }
  for (const [id, s] of Object.entries(S.ship)) (shipsBySea.get(s.z) || shipsBySea.set(s.z, []).get(s.z)).push(id);
  return { byProv, bySea, shipsBySea };
}

function hostileDivsIn(S, idx, pid, tag) {
  return (idx.byProv.get(pid) || []).filter(id => { const d = S.div[id]; return d && atWar(S, d.n, tag) && !d.rt; });
}

function moveDivisions(S, M, ctx, idx) {
  for (const [id, d] of Object.entries(S.div)) {
    if (!d.path.length || d.att >= 0) continue;
    const N = S.nat[d.n], st = statsOf(S, d);
    const from = d.sea >= 0 ? seaNode(d.sea) : d.p;
    const to = d.path[0];
    // Verteidigte feindliche Provinz direkt vor uns: sofort angreifen
    if (to >= 0 && !d.rt && d.sea < 0 && atWar(S, d.n, S.prov[to].c)) {
      const foes = hostileDivsIn(S, idx, to, d.n);
      if (foes.length) {
        d.att = to; d.path = [to]; d.prog = 0;
        if (!S.bat[to]) { S.bat[to] = { p: to, st: S.t, a: d.n, d: S.div[foes[0]].n }; ctx.emit(`💥 Schlacht um ${M.provs[to].n} beginnt.`, [d.n, S.div[foes[0]].n], 'battle', to); }
        continue;
      }
    }
    const atSea = d.sea >= 0 || to < 0;
    let speed = atSea ? 14 : st.speed * 0.5;
    if (!atSea) {
      if (st.fuel && N.oil <= 0) speed *= 0.5;
      if (d.ns) speed *= 0.7;
      if (d.org < st.org * 0.2 && !d.rt) speed *= 0.6;
    }
    d.prog += speed * TICK_HOURS;
    const len = legKm(M, from, to);
    if (d.prog < len) continue;
    // Ankunft
    if (to < 0) {                       // auf See
      d.sea = nodeSea(to); d.path.shift(); d.prog = 0; continue;
    }
    const ctrl = S.prov[to].c;
    if (d.rt || friendly(S, d.n, ctrl)) {
      d.p = to; d.sea = -1; d.path.shift(); d.prog = 0; d.ent = 0; d.rt = 0;
      continue;
    }
    if (atWar(S, d.n, ctrl)) {
      const foes = hostileDivsIn(S, idx, to, d.n);
      if (foes.length) {                 // Angriff beginnt
        d.att = to; d.prog = len; d.path = [to];
        if (!S.bat[to]) { S.bat[to] = { p: to, st: S.t, a: d.n, d: S.nat[S.div[foes[0]].n] ? S.div[foes[0]].n : ctrl }; ctx.emit(`💥 Schlacht um ${M.provs[to].n} beginnt.`, [d.n, ctrl], 'battle', to); }
        continue;
      }
      // unverteidigt: einnehmen
      capture(S, M, to, d.n, ctx);
      d.p = to; d.sea = -1; d.path.shift(); d.prog = 0; d.ent = 0;
      continue;
    }
    // neutrales Land
    d.path = []; d.prog = 0;
  }
}

export function capture(S, M, pid, tag, ctx) {
  const P = S.prov[pid];
  const before = P.c;
  // Befreiung: gehört die Provinz einem Verbündeten, bekommt er sie zurück
  P.c = allied(S, tag, P.o) ? P.o : tag;
  if (before !== P.c && M.provs[pid].vp >= 8) ctx.emit(`🏴 ${M.provs[pid].n} wurde von ${S.nat[tag].name} eingenommen.`, [tag, before], 'capture', pid);
  // Luftwaffe auf dem verlorenen Flugplatz zieht ab
  for (const a of Object.values(S.air)) if (a.b === pid && !friendly(S, a.n, P.c)) { a.b = S.nat[a.n].cap; a.mi = ''; a.tg = -1; }
}

// ------------------------------------------------------------------ Landkampf
function landCombat(S, M, ctx, idx) {
  // Angreifer je Provinz sammeln
  const attackers = new Map();
  for (const [id, d] of Object.entries(S.div)) {
    if (d.att < 0) continue;
    if (d.org <= 0.5) { d.att = -1; d.path = []; d.prog = 0; continue; }
    (attackers.get(d.att) || attackers.set(d.att, []).get(d.att)).push(id);
  }
  for (const pid of Object.keys(S.bat).map(Number)) if (!attackers.has(pid)) delete S.bat[pid];

  for (const [pid, aIds] of attackers) {
    const P = S.prov[pid], prov = M.provs[pid];
    // Angreifer, die nicht (mehr) im Krieg mit dem Verteidiger sind, abbrechen
    const alive = aIds.filter(id => S.div[id]);
    const valid = alive.filter(id => atWar(S, S.div[id].n, P.c));
    for (const id of alive) if (!valid.includes(id)) { S.div[id].att = -1; S.div[id].path = []; }
    if (!valid.length) { delete S.bat[pid]; continue; }
    const aNat = S.div[valid[0]].n;
    const dIds = (idx.byProv.get(pid) || []).filter(id => { const d = S.div[id]; return d && !d.rt && valid.some(a => atWar(S, S.div[a].n, d.n)); });
    if (!dIds.length) {
      // Sieg: einmarschieren
      capture(S, M, pid, aNat, ctx);
      for (const id of valid) { const d = S.div[id]; d.p = pid; d.sea = -1; d.att = -1; d.path = []; d.prog = 0; d.ent = 0; }
      delete S.bat[pid];
      continue;
    }
    const B = S.bat[pid] ||= { p: pid, st: S.t, a: aNat, d: S.div[dIds[0]].n };
    B.a = aNat; B.d = S.div[dIds[0]].n;

    // Gefechtsbreite
    const byOrg = (x, y) => S.div[y].org - S.div[x].org;
    const aFront = valid.slice().sort(byOrg).slice(0, FRONT_WIDTH);
    const dFront = dIds.slice().sort(byOrg).slice(0, FRONT_WIDTH);
    const terr = TERRAIN[prov.t];
    const fromProvs = new Set(aFront.map(id => S.div[id].p));
    const airA = airSuperiority(S, ctx, pid, aNat), airD = airSuperiority(S, ctx, pid, B.d);
    const supTot = airA + airD;
    const airBonusA = supTot > 0 ? (airA / supTot - 0.5) * 0.4 : 0;    // -0.2 … +0.2

    const aStats = new Map(aFront.map(id => [id, statsOf(S, S.div[id])]));
    const dStats = new Map(dFront.map(id => [id, statsOf(S, S.div[id])]));
    let dmgToD = 0, dmgToA = 0;

    // Angreifer schlagen zu
    for (const id of aFront) {
      const a = S.div[id], s = aStats.get(id);
      const tid = pick(dFront), t = S.div[tid], ts = dStats.get(tid);
      let mod = 1 + (a.t === 'geb' && prov.t === 'm' ? 0 : terr.atk) - 0.15 * P.fort + airBonusA;
      if ((a.t === 'pz' || a.t === 'mot') && (prov.t === 'j' || prov.t === 's' || prov.t === 'm')) mod -= 0.2;
      const edge = M.provs[a.p]?.adj.find(e => e.to === pid);
      if (a.sea >= 0) mod -= 0.5; else if (edge?.strait) mod -= 0.4;
      if (fromProvs.size > 1) mod += 0.1;
      if (a.ns) mod -= 0.35;
      if (UNITS[a.t].fuel && S.nat[a.n].oil <= 0) mod -= 0.25;
      mod *= 0.6 + 0.4 * (a.org / s.org);
      const atk = (s.soft * (1 - ts.hardness) + s.hard * ts.hardness) * Math.max(0.15, mod) * (s.armor > ts.pierce ? 1.2 : 1);
      const defPool = ts.def * (1 + (t.ent || 0)) * (1 - airBonusA * 0.5);
      const hits = (Math.min(atk, defPool) * 0.1 + Math.max(0, atk - defPool) * 0.4) * TICK_HOURS * rnd(0.7, 1.3);
      const armorF = ts.armor > s.pierce ? 0.5 : 1;
      t.org = Math.max(0, t.org - hits * 0.065 * armorF);
      t.hp = Math.max(0, t.hp - hits * 0.028 * armorF);
      dmgToD += hits * 0.028 * armorF;
    }
    // Verteidiger schlagen zurück
    for (const id of dFront) {
      const d = S.div[id], s = dStats.get(id);
      const tid = pick(aFront), t = S.div[tid], ts = aStats.get(tid);
      let mod = 1 - airBonusA + (d.ns ? -0.35 : 0) + (UNITS[d.t].fuel && S.nat[d.n].oil <= 0 ? -0.3 : 0);
      mod *= 0.6 + 0.4 * (d.org / s.org);
      const atk = (s.soft * (1 - ts.hardness) + s.hard * ts.hardness) * Math.max(0.15, mod) * (s.armor > ts.pierce ? 1.2 : 1);
      const brkPool = ts.brk;
      const hits = (Math.min(atk, brkPool) * 0.1 + Math.max(0, atk - brkPool) * 0.4) * TICK_HOURS * rnd(0.7, 1.3);
      const armorF = ts.armor > s.pierce ? 0.5 : 1;
      t.org = Math.max(0, t.org - hits * 0.065 * armorF);
      t.hp = Math.max(0, t.hp - hits * 0.028 * armorF);
      dmgToA += hits * 0.028 * armorF;
    }
    // Bodenangriffe aus der Luft
    casDamage(S, ctx, pid, aNat, dFront, airA, airD);
    casDamage(S, ctx, pid, B.d, aFront, airD, airA);

    // Verluste, Rückzug
    for (const id of [...aFront, ...dFront]) {
      const d = S.div[id];
      if (d.hp <= 1) { destroyDiv(S, M, id, ctx, 'aufgerieben'); }
    }
    for (const id of dFront) {
      const d = S.div[id]; if (!d || d.org > 0.5) continue;
      retreat(S, M, id, ctx, pid);
    }
    for (const id of aFront) { const d = S.div[id]; if (d && d.org <= 0.5) { d.att = -1; d.path = []; d.prog = 0; } }

    // Kampfanzeige
    const sum = (ids, f) => ids.reduce((s, id) => s + (S.div[id] ? f(S.div[id]) : 0), 0);
    const aAlive = valid.filter(id => S.div[id]), dAlive = dIds.filter(id => S.div[id] && !S.div[id].rt);
    B.na = aAlive.length; B.nd = dAlive.length;
    B.oa = aAlive.length ? sum(aAlive, d => d.org / statsOf(S, d).org) / aAlive.length : 0;
    B.od = dAlive.length ? sum(dAlive, d => d.org / statsOf(S, d).org) / dAlive.length : 0;
    B.la = Math.round((B.la || 0) + dmgToA); B.ld = Math.round((B.ld || 0) + dmgToD);
    B.air = Math.round(airBonusA * 100);
  }
}

function retreat(S, M, id, ctx, pid) {
  const d = S.div[id];
  const opts = M.provs[pid].adj.map(e => e.to).filter(to => friendly(S, d.n, S.prov[to].c) && !S.bat[to]);
  const safe = opts.length ? opts : M.provs[pid].adj.map(e => e.to).filter(to => friendly(S, d.n, S.prov[to].c));
  if (!safe.length) { destroyDiv(S, M, id, ctx, 'eingekesselt und vernichtet'); return; }
  const to = safe.sort((a, b) => (ctx.idx.byProv.get(b)?.length || 0) - (ctx.idx.byProv.get(a)?.length || 0))[0];
  d.path = [to]; d.prog = 0; d.rt = 1; d.att = -1;
}

export function destroyDiv(S, M, id, ctx, why) {
  const d = S.div[id]; if (!d) return;
  const N = S.nat[d.n]; N.stat.lost = (N.stat.lost || 0) + 1;
  delete S.div[id];
  ctx.emit(`☠️ ${UNITS[d.t].name}-Division (${N.name}) ${why} bei ${d.sea >= 0 ? 'See' : M.provs[d.p]?.n}.`, [d.n], 'loss', d.sea >= 0 ? -1 : d.p);
}

// ------------------------------------------------------------------ Luftkrieg
function airCover(S, M, a) {
  if (a.tg < 0 || !a.mi) return null;
  const cov = [a.tg]; for (const e of M.provs[a.tg].adj) cov.push(e.to);
  return cov;
}
function airTick(S, M, ctx, idx) {
  const cover = new Map();   // pid -> [wing ids]
  ctx.airCover = cover;
  for (const [id, a] of Object.entries(S.air)) {
    const N = S.nat[a.n];
    if (!a.mi || a.tg < 0 || N.oil <= 0 || a.hp < 10) continue;
    const st = statsOf(S, a);
    if (hav(M.provs[a.b], M.provs[a.tg]) > st.range) continue;
    for (const p of airCover(S, M, a)) (cover.get(p) || cover.set(p, []).get(p)).push(id);
  }
  // Luftkämpfe: Jäger schießen auf feindliche Flugzeuge, die über ihrem Ziel fliegen
  for (const [id, a] of Object.entries(S.air)) {
    if (a.t !== 'fig' || !cover.has(a.tg)) continue;
    const foes = (cover.get(a.tg) || []).filter(o => atWar(S, a.n, S.air[o]?.n));
    if (!foes.length) continue;
    const st = statsOf(S, a), m = techMods(S.nat[a.n]);
    const tid = pick(foes), t = S.air[tid], ts = statsOf(S, t);
    const dmg = st.airAtk * (a.hp / 100) * 0.05 * m.air * rnd(0.6, 1.4) * (1 - ts.airDef / 160) * (st.agi > ts.agi ? 1.2 : 0.9);
    t.hp = Math.max(0, t.hp - dmg);
    if (t.hp <= 0) { delete S.air[tid]; ctx.emit(`✈️ Ein Geschwader ${UNITS[t.t].name} (${S.nat[t.n].name}) wurde abgeschossen.`, [t.n], 'loss'); }
  }
  // Flak und Bomben
  for (const [id, a] of Object.entries(S.air)) {
    if (!a || !cover.has(a.tg) || !(cover.get(a.tg) || []).includes(id)) continue;
    const P = S.prov[a.tg];
    if ((a.mi === 'cas' || a.mi === 'bomb') && atWar(S, a.n, P.c) && P.aa) a.hp = Math.max(0, a.hp - P.aa * 0.15);
    if (a.mi === 'bomb' && atWar(S, a.n, P.c) && (P.ind + P.mil + P.dock) > 0) {
      const st = statsOf(S, a);
      const sup = airSuperiority(S, ctx, a.tg, P.c), mine = airSuperiority(S, ctx, a.tg, a.n);
      const eff = mine + sup > 0 ? 0.3 + 0.7 * mine / (mine + sup) : 1;
      P.dmg = Math.min(0.8, P.dmg + st.bomb * (a.hp / 100) * 0.00025 * eff);
    }
    if (a.hp <= 0) delete S.air[id];
  }
}
function airSuperiority(S, ctx, pid, tag) {
  let v = 0;
  for (const id of ctx.airCover?.get(pid) || []) {
    const a = S.air[id]; if (!a || !allied(S, a.n, tag)) continue;
    v += (a.t === 'fig' ? 1 : 0.25) * statsOf(S, a).agi * a.hp / 100;
  }
  return v;
}
function casDamage(S, ctx, pid, tag, targets, mine, theirs) {
  for (const id of ctx.airCover?.get(pid) || []) {
    const a = S.air[id]; if (!a || a.n !== tag || a.mi !== 'cas' || a.t === 'fig') continue;
    const st = statsOf(S, a);
    const eff = mine + theirs > 0 ? 0.3 + 0.7 * mine / (mine + theirs) : 1;
    const tid = pick(targets); const t = S.div[tid]; if (!t) continue;
    const dmg = st.gnd * (a.hp / 100) * 0.035 * eff * rnd(0.6, 1.4);
    t.org = Math.max(0, t.org - dmg * 2); t.hp = Math.max(0, t.hp - dmg * 0.5);
  }
}

// ------------------------------------------------------------------ Seekrieg
function navalTick(S, M, ctx) {
  // Bewegung
  for (const s of Object.values(S.ship)) {
    if (!s.path.length) continue;
    const st = statsOf(S, s);
    const speed = st.speed * (S.nat[s.n].oil <= 0 ? 0.4 : 1);
    s.prog += speed * TICK_HOURS;
    const len = Math.max(80, hav(M.seas[s.z], M.seas[s.path[0]]));
    if (s.prog >= len) { s.z = s.path.shift(); s.prog = 0; }
  }
  // Kämpfe je Zone
  const byZone = new Map();
  for (const [id, s] of Object.entries(S.ship)) (byZone.get(s.z) || byZone.set(s.z, []).get(s.z)).push(id);
  const divsAtSea = new Map();
  for (const [id, d] of Object.entries(S.div)) if (d.sea >= 0) (divsAtSea.get(d.sea) || divsAtSea.set(d.sea, []).get(d.sea)).push(id);
  const zones = new Set([...byZone.keys(), ...divsAtSea.keys()]);
  S.nb = {};
  for (const z of zones) {
    const ships = (byZone.get(z) || []).filter(id => S.ship[id].mi !== 'dock');
    const convoy = divsAtSea.get(z) || [];
    const nats = new Set([...ships.map(id => S.ship[id].n), ...convoy.map(id => S.div[id].n)]);
    let fight = false;
    for (const a of nats) for (const b of nats) if (atWar(S, a, b)) fight = true;
    if (!fight) continue;
    S.nb[z] = 1;
    // Wer sieht wen?
    const shooters = ships.map(id => [id, S.ship[id], statsOf(S, S.ship[id])]);
    for (const [id, s, st] of shooters) {
      if (!S.ship[id]) continue;
      const foes = shooters.filter(([oid, o]) => S.ship[oid] && atWar(S, s.n, o.n));
      const foeConvoy = convoy.filter(did => S.div[did] && atWar(S, s.n, S.div[did].n));
      if (!foes.length && !foeConvoy.length) continue;
      const myDD = shooters.filter(([, o, os]) => allied(S, o.n, s.n) && os.asw > 0).length;
      const det = techMods(S.nat[s.n]).detect;
      const visible = foes.filter(([, o, os]) => o.t !== 'sub' || Math.random() < (1 - os.stealth) * 0.6 + det + Math.min(0.2, 0.02 * myDD));
      let target = null;
      if (s.t === 'sub') {
        if (foeConvoy.length && Math.random() < 0.6) {
          const did = pick(foeConvoy), d = S.div[did];
          d.hp -= st.atk * 0.1 * rnd(0.5, 1.5); d.org = Math.max(0, d.org - st.atk * 0.15);
          if (d.hp <= 1) destroyDiv(S, M, did, ctx, 'beim Seetransport versenkt');
          continue;
        }
        target = visible.filter(([, o]) => o.t !== 'sub'); target = target.length ? pick(target) : null;
      } else if (st.asw > 0 && visible.some(([, o]) => o.t === 'sub')) {
        target = pick(visible.filter(([, o]) => o.t === 'sub'));
      } else if (foeConvoy.length && Math.random() < 0.4) {
        const did = pick(foeConvoy), d = S.div[did];
        d.hp -= st.atk * 0.05 * rnd(0.5, 1.5); d.org = Math.max(0, d.org - st.atk * 0.1);
        if (d.hp <= 1) destroyDiv(S, M, did, ctx, 'beim Seetransport versenkt');
        continue;
      } else {
        const vis = visible.filter(([, o]) => o.t !== 'sub'); target = vis.length ? pick(vis) : null;
      }
      if (!target) continue;
      const [tid, t, ts] = target;
      let dmg = (t.t === 'sub' ? st.asw * 0.6 : st.atk) * 0.035 * rnd(0.6, 1.4) * TICK_HOURS / 2;
      if (s.t === 'cv') { const aa = foes.reduce((x, [, , os]) => x + os.aa, 0); dmg *= Math.max(0.4, 1 - aa / 300); }
      else if (s.t !== 'sub') dmg *= 1 - ts.armor; else dmg *= 1 - ts.armor * 0.5;
      t.hp -= dmg;
      if (t.hp <= 0) {
        delete S.ship[tid];
        S.nat[t.n].stat.ships = (S.nat[t.n].stat.ships || 0) + 1;
        ctx.emit(`🚢 ${UNITS[t.t].name} (${S.nat[t.n].name}) wurde in ${M.seas[z].n} versenkt.`, [t.n, s.n], t.t === 'bb' || t.t === 'cv' ? 'big' : 'loss');
      }
    }
  }
  // Reparatur im Hafen
  for (const s of Object.values(S.ship)) {
    if (s.mi !== 'dock' || s.path.length) continue;
    const ownCoast = M.seas[s.z].coast.some(pid => friendly(S, s.n, S.prov[pid].c));
    if (!ownCoast) continue;
    const max = statsOf(S, s).hp;
    s.hp = Math.min(max, s.hp + max * 0.004 * TICK_HOURS);
  }
}

// ------------------------------------------------------------------ Erholung
function recoverUnits(S, M, ctx, idx) {
  const inBattle = new Set();
  for (const B of Object.values(S.bat)) { inBattle.add(B.p); }
  for (const d of Object.values(S.div)) {
    const st = statsOf(S, d);
    const fighting = d.att >= 0 || (inBattle.has(d.p) && d.sea < 0 && !d.rt);
    if (fighting) continue;
    if (d.sea >= 0) continue;
    const N = S.nat[d.n];
    if (!d.ns) d.org = Math.min(st.org, d.org + st.org * 0.012 * TICK_HOURS * (d.path.length ? 0.5 : 1));
    if (!d.path.length) d.ent = Math.min(0.25, (d.ent || 0) + 0.002 * TICK_HOURS);
    if (d.ns) { d.hp = Math.max(5, d.hp - 0.08 * TICK_HOURS); continue; }
    if (d.hp < st.hp && N.mp > 0.2) {
      const add = Math.min(st.hp - d.hp, 0.4 * TICK_HOURS);
      d.hp += add; N.mp -= add * 0.1;
    }
  }
  for (const a of Object.values(S.air)) if (!a.mi && a.hp < 100 && S.nat[a.n].mp > 0.1) { a.hp = Math.min(100, a.hp + 0.4 * TICK_HOURS); S.nat[a.n].mp -= 0.002; }
}

// ------------------------------------------------------------------ Tageswerte
export function nationEconomy(S, M, tag) {
  const N = S.nat[tag], law = LAWS[N.law] || LAWS.teil, m = techMods(N);
  let ind = 0, mil = 0, dock = 0, pop = 0, oil = 0, steel = 0;
  for (let i = 0; i < S.prov.length; i++) {
    const P = S.prov[i]; if (P.c !== tag) continue;
    const own = P.o === tag ? 1 : 0.4, ok = 1 - P.dmg, p = M.provs[i];
    ind += P.ind * own * ok; mil += P.mil * own * ok; dock += P.dock * own * ok;
    pop += p.pop * (P.o === tag ? (P.k === 0 ? 0.2 : 1) : 0.15); oil += p.oil * own; steel += p.st * own;
  }
  const upkeep = Object.values(S.div).reduce((s, d) => s + (d.n === tag ? UNITS[d.t].upkeep : 0), 0)
    + Object.values(S.air).reduce((s, a) => s + (a.n === tag ? UNITS[a.t].upkeep : 0), 0)
    + Object.values(S.ship).reduce((s, x) => s + (x.n === tag ? UNITS[x.t].upkeep : 0), 0);
  let fuel = 0;
  for (const d of Object.values(S.div)) if (d.n === tag && UNITS[d.t].fuel) fuel += UNITS[d.t].fuel * (d.path.length || d.att >= 0 ? 1 : 0.3);
  for (const a of Object.values(S.air)) if (a.n === tag && a.mi) fuel += UNITS[a.t].fuel * 0.5;
  for (const s of Object.values(S.ship)) if (s.n === tag) fuel += UNITS[s.t].fuel * (s.path.length || s.mi === 'raid' ? 1 : 0.25);
  const income = (ind * 1.3 + pop / 2500) * law.money * m.money;
  return {
    ind, mil, dock, pop,
    money: income - upkeep, income, upkeep,
    oilProd: oil * 0.8 * m.oil + m.synOil, steelProd: steel * 0.6 * m.steel + ind * 0.05,
    fuel, pp: mil * 1.5 * law.mil * m.pp, dpp: dock * 1.5 * law.mil * m.pp,
    mpGain: pop * 0.000022 * law.mp,
  };
}

function dailyUpdate(S, M, ctx) {
  const day = Math.floor(S.t / TICKS_PER_DAY);
  computeSupply(S, M);
  const convoy = convoyLosses(S, M);
  for (const [tag, N] of Object.entries(S.nat)) {
    if (N.capd) continue;
    const E = nationEconomy(S, M, tag);
    const loss = convoy[tag] || 0;
    N.money += E.money - E.income * loss * 0.3;
    N.oil += E.oilProd - E.fuel; N.steel += E.steelProd; N.mp += E.mpGain;
    // Produktion
    let usedSt = 0, usedOil = 0;
    const pools = { land: E.pp, sea: E.dpp };
    for (const item of N.pq) {
      const u = UNITS[item.t], kind = u.cat === 'sea' ? 'sea' : 'land';
      const cost = unitCost(item.t, item.tr);
      if (!item.pd) { if (N.money < cost.m) continue; N.money -= cost.m; item.pd = 1; }
      if (N.money < 0) continue;
      const give = Math.min(pools[kind], LINE_PP * (item.f || 1));
      if (give <= 0) continue;
      // Rohstoffe anteilig
      let frac = give / cost.pp;
      const needSt = cost.st * frac, needOil = cost.oil * frac;
      let scale = 1;
      if (needSt > 0 && N.steel < needSt) scale = Math.min(scale, Math.max(0, N.steel) / needSt);
      if (needOil > 0 && N.oil < needOil) scale = Math.min(scale, Math.max(0, N.oil) / needOil);
      scale = Math.max(scale, 0.15);  // ohne Rohstoffe geht es nur langsam weiter
      N.steel -= needSt * scale; N.oil -= needOil * scale; usedSt += needSt * scale; usedOil += needOil * scale;
      pools[kind] -= give;
      item.p = (item.p || 0) + give * scale;
      item.r = Math.round(scale * 100);
      if (item.p >= cost.pp) {
        const mpCost = cost.mp * techMods(N).mpCost;
        if (N.mp < mpCost) { item.w = 1; continue; }
        N.mp -= mpCost; item.w = 0;
        finishUnit(S, M, tag, item, ctx);
        item.p = 0; item.pd = 0;
        item.c = (item.c || 1) - 1;
      }
    }
    N.pq = N.pq.filter(it => it.c > 0 || it.c === -1);
    // Bauen
    const m = techMods(N);
    const slots = 2 + Math.floor(E.ind / 12) + m.slotsB;
    let active = 0;
    for (const c of N.cq) {
      if (active >= slots) break;
      const P = S.prov[c.p];
      if (P.c !== tag) continue;
      active++;
      c.d = (c.d || 0) + m.build * (LAWS[N.law]?.ind || 1);
      if (c.d >= BUILDINGS[c.b].days) {
        P[c.b] = Math.min(BUILDINGS[c.b].max, (P[c.b] || 0) + 1);
        c.done = 1;
        if (N.pl) ctx.emit(`🏗️ ${BUILDINGS[c.b].name} in ${M.provs[c.p].n} fertig.`, [tag], 'info', c.p);
      }
    }
    N.cq = N.cq.filter(c => !c.done && S.prov[c.p].o === tag);
    // Forschung
    const year = yearOf(S.t);
    const want = (N.major ? 3 : 1) + m.slots;
    while (N.rs.length < want) N.rs.push({ id: '', p: 0 });
    for (const r of N.rs) {
      if (!r.id) continue;
      const T = TECH[r.id];
      if (!T || N.tech[r.id]) { r.id = ''; r.p = 0; continue; }
      const ahead = Math.max(0, T.y - year);
      r.p += 1 / (1 + 0.6 * ahead);
      if (r.p >= T.d) {
        N.tech[r.id] = 1;
        if (N.pl) ctx.emit(`🔬 Forschung fertig: ${T.name}`, [tag], 'info');
        r.id = ''; r.p = 0;
      }
    }
    // Gesetz prüfen
    if (LAWS[N.law]?.war && !enemiesOf(S, tag).length) N.law = 'teil';
    N.inc = { m: Math.round(E.money - E.income * loss * 0.3), oil: +(E.oilProd - E.fuel).toFixed(1), st: +E.steelProd.toFixed(1),
      mp: +E.mpGain.toFixed(2), pp: Math.round(E.pp), dpp: Math.round(E.dpp), ind: Math.round(E.ind), mil: Math.round(E.mil),
      dock: Math.round(E.dock), up: Math.round(E.upkeep), cl: Math.round(loss * 100), usedSt: +usedSt.toFixed(1), usedOil: +usedOil.toFixed(1) };
  }
  // Handel
  for (const [id, tr] of Object.entries(S.trade)) {
    const A = S.nat[tr.s], B = S.nat[tr.b];
    if (!A || !B || A.capd || B.capd || atWar(S, tr.s, tr.b)) { delete S.trade[id]; continue; }
    const have = Math.max(0, tr.r === 'oil' ? A.oil : A.steel);
    const q = Math.min(tr.q, have);
    const cost = q * tr.pr;
    if (B.money < cost) { delete S.trade[id]; ctx.emit(`💸 Handel ${A.name} → ${B.name} beendet: kein Geld.`, [tr.s, tr.b], 'dip'); continue; }
    const delivered = q * (1 - (convoy[tr.b] || 0) * 0.6);
    if (tr.r === 'oil') { A.oil -= q; B.oil += delivered; } else { A.steel -= q; B.steel += delivered; }
    B.money -= cost; A.money += cost;
    tr.dq = +delivered.toFixed(1);
    if (!A.major && day % 10 === 0) A.rel[tr.b] = Math.min(100, (A.rel[tr.b] || 0) + 1);
  }
  // Bombenschäden heilen langsam
  for (const P of S.prov) if (P.dmg > 0) P.dmg = Math.max(0, P.dmg - 0.01);
  // Kapitulation
  checkCapitulation(S, M, ctx);
  // Angebote verfallen nach 30 Tagen
  for (const [id, o] of Object.entries(S.off)) if (S.t - o.t > TICKS_PER_DAY * 30) delete S.off[id];
  // Begrenzung der Vorräte
  for (const N of Object.values(S.nat)) { N.oil = Math.max(-50, Math.min(N.oil, 5000)); N.steel = Math.max(0, Math.min(N.steel, 5000)); }
  // Historische Ereignisse
  ctx.historyEvents?.(S, M, ctx);
}

function finishUnit(S, M, tag, item, ctx) {
  const N = S.nat[tag], u = UNITS[item.t];
  if (item.t === 'nuke') { N.nukes = (N.nukes || 0) + 1; ctx.emit(`☢️ ${N.name} hat eine Atombombe gebaut.`, [tag], 'big'); return; }
  if (u.cat === 'land') {
    let p = item.loc ?? N.cap;
    if (S.prov[p]?.c !== tag) p = S.prov[N.cap].c === tag ? N.cap : S.prov.findIndex(x => x.c === tag);
    if (p < 0) return;
    spawnDiv(S, tag, item.t, item.tr, p);
  } else if (u.cat === 'air') {
    let p = item.loc ?? N.cap;
    if (!friendly(S, tag, S.prov[p]?.c)) p = S.prov[N.cap].c === tag ? N.cap : S.prov.findIndex(x => x.c === tag);
    if (p < 0) return;
    spawnAir(S, tag, item.t, item.tr, p);
  } else {
    let z = item.loc;
    if (z == null || !M.seas[z]?.coast.some(pid => S.prov[pid].c === tag)) z = homePort(S, M, tag);
    if (z == null) return;
    spawnShip(S, tag, item.t, item.tr, z);
  }
}
export function homePort(S, M, tag) {
  const cap = M.provs[S.nat[tag].cap];
  let best = null, bd = 1e9;
  for (let i = 0; i < S.prov.length; i++) {
    const P = S.prov[i]; if (P.c !== tag || !M.provs[i].seas.length) continue;
    const d = hav(cap, M.provs[i]) - P.dock * 300;
    if (d < bd) { bd = d; best = M.provs[i].seas[0]; }
  }
  return best;
}

// Versorgung: eigenes/verbündetes Kernland und große Häfen versorgen bis zu SUPPLY_RANGE Provinzen weit
const SUPPLY_RANGE = 4;
function computeSupply(S, M) {
  const groups = new Map();
  for (const d of Object.values(S.div)) {
    if (d.sea >= 0) { d.ns = 0; continue; }
    const key = S.nat[d.n].fac || d.n;
    if (!groups.has(key)) {
      const dist = new Map(), q = [];
      const ours = (pid) => { const c = S.prov[pid].c; return allied(S, d.n, c) || !!S.nat[c]?.acc?.[d.n]; };
      for (let i = 0; i < S.prov.length; i++) {
        const P = S.prov[i];
        if (!ours(i)) continue;
        const core = P.o === P.c;                                   // eigenes (nicht besetztes) Land
        const port = M.provs[i].seas.length && (P.dock > 0 || M.provs[i].vp >= 4);
        if (core || port) { dist.set(i, 0); q.push(i); }
      }
      for (let h = 0; h < q.length; h++) {
        const n = q[h], dn = dist.get(n);
        if (dn >= SUPPLY_RANGE) continue;
        for (const e of M.provs[n].adj) if (!dist.has(e.to) && ours(e.to)) { dist.set(e.to, dn + 1); q.push(e.to); }
      }
      groups.set(key, dist);
    }
    d.ns = groups.get(key).has(d.p) ? 0 : 1;
  }
}

// U-Boot-Krieg gegen Handel und Nachschub
function convoyLosses(S, M) {
  const loss = {};
  const raidByZone = new Map(), escortByZone = new Map();
  for (const s of Object.values(S.ship)) {
    const st = statsOf(S, s);
    if (s.mi === 'raid') { const a = raidByZone.get(s.z) || []; a.push([s.n, st.raid * s.hp / st.hp]); raidByZone.set(s.z, a); }
    if (st.asw > 0 && s.mi !== 'dock') { const a = escortByZone.get(s.z) || []; a.push([s.n, st.asw]); escortByZone.set(s.z, a); }
  }
  for (const [z, raids] of raidByZone) {
    const coastNats = new Set(M.seas[z].coast.map(pid => S.prov[pid].c));
    for (const victim of coastNats) {
      let power = 0;
      for (const [n, r] of raids) if (atWar(S, n, victim)) power += r;
      if (!power) continue;
      let esc = 0;
      for (const [n, a] of escortByZone.get(z) || []) if (allied(S, n, victim)) esc += a;
      const v = Math.max(0, power - esc * 0.5);
      loss[victim] = (loss[victim] || 0) + v;
    }
  }
  for (const t in loss) loss[t] = Math.min(0.35, loss[t] / 700);
  return loss;
}

function checkCapitulation(S, M, ctx) {
  for (const [tag, N] of Object.entries(S.nat)) {
    if (N.capd || !N.vp0) continue;
    let lost = 0, total = 0;
    for (let i = 0; i < S.prov.length; i++) {
      const P = S.prov[i]; if (P.o !== tag) continue;
      total += M.provs[i].vp;
      if (atWar(S, tag, P.c)) lost += M.provs[i].vp;
    }
    const capLost = atWar(S, tag, S.prov[N.cap].c) ? 0.1 : 0;
    N.sur = Math.min(1, (total ? lost / Math.max(total, N.vp0 * 0.5) : 1) + capLost);
    const limit = tag === 'CHI' ? 0.95 : tag === 'SOV' ? 0.85 : N.major ? 0.7 : 0.6;
    if (N.sur >= limit || total === 0) capitulate(S, M, tag, ctx);
  }
}

export function capitulate(S, M, tag, ctx) {
  const N = S.nat[tag];
  const foes = enemiesOf(S, tag);
  if (!foes.length) return;
  const occ = {};
  for (const P of S.prov) if (P.o === tag && foes.includes(P.c)) occ[P.c] = (occ[P.c] || 0) + 1;
  const winner = Object.entries(occ).sort((a, b) => b[1] - a[1])[0]?.[0] || foes[0];
  for (let i = 0; i < S.prov.length; i++) {
    const P = S.prov[i];
    if (P.o === tag) { const to = foes.includes(P.c) ? P.c : winner; P.o = to; P.c = to; }
    else if (P.c === tag) P.c = P.o;   // von uns besetztes Land geht zurück
  }
  for (const [id, d] of Object.entries(S.div)) if (d.n === tag) delete S.div[id];
  for (const [id, a] of Object.entries(S.air)) if (a.n === tag) delete S.air[id];
  for (const [id, s] of Object.entries(S.ship)) if (s.n === tag) delete S.ship[id];
  for (const k of Object.keys(S.wars)) if (k.split('|').includes(tag)) delete S.wars[k];
  for (const [id, tr] of Object.entries(S.trade)) if (tr.s === tag || tr.b === tag) delete S.trade[id];
  for (const t in S.nat) { delete S.nat[t].gua?.[tag]; delete S.nat[t].acc?.[tag]; }
  N.capd = true; N.fac = ''; N.pq = []; N.cq = []; N.sur = 1;
  // Kapitulierte Großmacht: Hauptstadt neu setzen, falls Restgebiet bleibt
  ctx.emit(`🏳️ ${N.name} hat kapituliert! Das Land fällt an ${S.nat[winner].name}.`, [tag, winner], 'big');
  // Kriege anderer, die nur noch wegen dieser Nation bestanden, bleiben bestehen.
  // Stehen Truppen im Gebiet, das jetzt dem Sieger gehört? Truppen von Gegnern des Siegers ziehen sich zurück.
  for (const [id, d] of Object.entries(S.div)) {
    if (d.sea >= 0) continue;
    const c = S.prov[d.p].c;
    if (!friendly(S, d.n, c)) {
      const home = S.nat[d.n].cap;
      if (friendly(S, d.n, S.prov[home]?.c)) { d.p = home; d.path = []; d.att = -1; d.prog = 0; d.rt = 0; } else delete S.div[id];
    }
  }
}

// ------------------------------------------------------------------ Befehle der Spieler
export function applyCommand(S, M, tag, cmd, ctx) {
  const N = S.nat[tag];
  if (!N || N.capd) return { err: 'Nation nicht spielbar.' };
  const T = cmd.type;
  const mine = (coll, ids) => (ids || []).filter(id => S[coll][id]?.n === tag);
  switch (T) {
    case 'move': {
      const ids = mine('div', cmd.ids);
      if (cmd.to == null || !S.prov[cmd.to]) return {};
      const r = orderMove(S, M, ids, cmd.to);
      return r.ok ? {} : { err: r.fail || 'Bewegung nicht möglich.' };
    }
    case 'stop': for (const id of mine('div', cmd.ids)) { const d = S.div[id]; if (d.sea >= 0) continue; d.path = []; d.att = -1; d.prog = 0; } return {};
    case 'disband': for (const id of mine('div', cmd.ids)) { const d = S.div[id]; N.mp += d.hp * 0.05; delete S.div[id]; } return {};
    case 'upgrade': {
      let spent = 0;
      for (const coll of ['div', 'air', 'ship']) for (const id of mine(coll, cmd.ids)) {
        const u = S[coll][id], cur = techTier(N, u.t);
        if (cur <= u.tr) continue;
        const cost = Math.round((unitCost(u.t, cur).m - unitCost(u.t, u.tr).m) + unitCost(u.t, cur).m * 0.25);
        if (N.money < cost) return { err: 'Nicht genug Geld für die Modernisierung.' };
        N.money -= cost; spent += cost; u.tr = cur;
        if (coll === 'div') { u.org = Math.min(u.org, statsOf(S, u).org * 0.5); }
      }
      return spent ? { ok: `Modernisiert für ${spent} Geld.` } : { err: 'Schon auf dem neuesten Stand.' };
    }
    case 'shipmove': {
      for (const id of mine('ship', cmd.ids)) { const s = S.ship[id]; const p = seaPath(M, s.z, cmd.to); if (p) { if (s.path[0] !== p[0]) s.prog = 0; s.path = p; } }
      return {};
    }
    case 'shipmis': for (const id of mine('ship', cmd.ids)) { const s = S.ship[id]; if (cmd.mi === 'raid' || cmd.mi === 'patrol' || cmd.mi === 'dock') s.mi = cmd.mi; } return {};
    case 'airmis': {
      for (const id of mine('air', cmd.ids)) {
        const a = S.air[id];
        if (!cmd.mi) { a.mi = ''; a.tg = -1; continue; }
        if (cmd.tg == null || !S.prov[cmd.tg]) continue;
        if (hav(M.provs[a.b], M.provs[cmd.tg]) > statsOf(S, a).range) return { err: 'Ziel außer Reichweite – Geschwader näher stationieren.' };
        a.mi = cmd.mi; a.tg = cmd.tg;
      }
      return {};
    }
    case 'airbase': {
      if (!friendly(S, tag, S.prov[cmd.to]?.c)) return { err: 'Flugplatz muss in eigenem oder verbündetem Gebiet liegen.' };
      for (const id of mine('air', cmd.ids)) { const a = S.air[id]; a.b = cmd.to; if (a.tg >= 0 && hav(M.provs[a.b], M.provs[a.tg]) > statsOf(S, a).range) { a.mi = ''; a.tg = -1; } }
      return {};
    }
    case 'prod': {
      if (!UNITS[cmd.t] || !canBuild(N, cmd.t)) return { err: 'Noch nicht erforscht.' };
      if (N.pq.length >= 20) return { err: 'Warteschlange ist voll.' };
      const tr = cmd.t === 'nuke' ? 1 : techTier(N, cmd.t);
      if (UNITS[cmd.t].cat === 'sea' && !N.inc.dock && !nationEconomy(S, M, tag).dock) return { err: 'Du brauchst eine Werft.' };
      N.pq.push({ k: newId(S, 'q'), t: cmd.t, tr, p: 0, c: Math.max(1, Math.min(99, cmd.c | 0 || 1)), f: Math.max(1, Math.min(4, cmd.f | 0 || 1)), loc: cmd.loc ?? null });
      return {};
    }
    case 'prodset': {
      const it = N.pq.find(x => x.k === cmd.k); if (!it) return {};
      if (cmd.c != null) it.c = Math.max(1, Math.min(99, cmd.c | 0));
      if (cmd.f != null) it.f = Math.max(1, Math.min(4, cmd.f | 0));
      if (cmd.dir) { const i = N.pq.indexOf(it), j = i + cmd.dir; if (j >= 0 && j < N.pq.length) [N.pq[i], N.pq[j]] = [N.pq[j], N.pq[i]]; }
      return {};
    }
    case 'prodcancel': {
      const i = N.pq.findIndex(x => x.k === cmd.k); if (i < 0) return {};
      const it = N.pq[i]; if (it.pd) N.money += unitCost(it.t, it.tr).m * (it.p ? 0.5 : 1);
      N.pq.splice(i, 1); return {};
    }
    case 'build': {
      const B = BUILDINGS[cmd.b], P = S.prov[cmd.p];
      if (!B || !P || P.o !== tag || P.c !== tag) return { err: 'Nur im eigenen Land.' };
      if (B.coastal && !M.provs[cmd.p].seas.length) return { err: 'Werften nur an der Küste.' };
      const queued = N.cq.filter(c => c.p === cmd.p && c.b === cmd.b).length;
      if ((P[cmd.b] || 0) + queued >= B.max) return { err: 'Maximum erreicht.' };
      if (N.money < B.cost) return { err: 'Nicht genug Geld.' };
      N.money -= B.cost;
      N.cq.push({ k: newId(S, 'c'), b: cmd.b, p: cmd.p, d: 0 });
      return {};
    }
    case 'buildcancel': {
      const i = N.cq.findIndex(x => x.k === cmd.k); if (i < 0) return {};
      const c = N.cq[i]; N.money += BUILDINGS[c.b].cost * (c.d ? 0.5 : 1); N.cq.splice(i, 1); return {};
    }
    case 'research': {
      const Tt = TECH[cmd.id]; const slot = N.rs[cmd.slot];
      if (!slot) return {};
      if (!cmd.id) { slot.id = ''; slot.p = 0; return {}; }
      if (!Tt || N.tech[cmd.id] || Tt.req.some(r => !N.tech[r])) return { err: 'Nicht verfügbar.' };
      if (N.rs.some(r => r.id === cmd.id)) return { err: 'Wird schon erforscht.' };
      slot.id = cmd.id; slot.p = 0; return {};
    }
    case 'law': {
      const L = LAWS[cmd.law]; if (!L) return {};
      const wars = enemiesOf(S, tag);
      if (L.war && !wars.length) return { err: 'Nur im Krieg möglich.' };
      if (L.days) { const oldest = Math.min(...wars.map(e => S.wars[warKey(tag, e)])); if ((S.t - oldest) / TICKS_PER_DAY < L.days) return { err: 'Erst nach einem Jahr Krieg.' }; }
      if (N.money < 100) return { err: 'Kostet 100 Geld.' };
      N.money -= 100; N.law = cmd.law; return {};
    }
    case 'declare': {
      const B = S.nat[cmd.target];
      if (!B || B.capd) return {};
      if (allied(S, tag, cmd.target)) return { err: 'Ihr seid verbündet.' };
      if (atWar(S, tag, cmd.target)) return { err: 'Ihr seid schon im Krieg.' };
      declareWar(S, tag, cmd.target, ctx);
      for (const t in S.nat) if (!S.nat[t].major && t !== cmd.target) S.nat[t].rel[tag] = (S.nat[t].rel[tag] || 0) - 3;
      return {};
    }
    case 'improve': {
      const B = S.nat[cmd.target];
      if (!B || B.major) return { err: 'Nur mit kleinen Ländern.' };
      if (atWar(S, tag, cmd.target)) return { err: 'Ihr seid im Krieg.' };
      if ((N.cool[cmd.target] || -1e9) > S.t - TICKS_PER_DAY * 10) return { err: 'Erst in ein paar Tagen wieder möglich.' };
      if (N.money < 60) return { err: 'Kostet 60 Geld.' };
      N.money -= 60; N.cool[cmd.target] = S.t;
      const bonus = B.ideo === N.ideo ? 12 : 8;
      B.rel[tag] = Math.min(100, (B.rel[tag] || 0) + bonus);
      return { ok: `Beziehung zu ${B.name} jetzt ${B.rel[tag]}.` };
    }
    case 'gift': {
      const B = S.nat[cmd.target], amt = Math.floor(cmd.amount || 0);
      if (!B || amt <= 0 || amt > N.money) return { err: 'Ungültiger Betrag.' };
      N.money -= amt; B.money += amt;
      if (!B.major) B.rel[tag] = Math.min(100, (B.rel[tag] || 0) + Math.floor(amt / 40));
      ctx.emit(`💰 ${N.name} schenkt ${B.name} ${amt} Geld.`, [tag, cmd.target], 'dip');
      return {};
    }
    case 'guarantee': {
      const B = S.nat[cmd.target]; if (!B || B.major) return { err: 'Nur für kleine Länder.' };
      if (N.gua[cmd.target]) { delete N.gua[cmd.target]; return { ok: 'Garantie zurückgezogen.' }; }
      N.gua[cmd.target] = 1; B.rel[tag] = Math.min(100, (B.rel[tag] || 0) + 10);
      ctx.emit(`🛡️ ${N.name} garantiert die Unabhängigkeit von ${B.name}.`, [tag, cmd.target], 'dip');
      return {};
    }
    case 'faction': {
      if (N.fac) return { err: 'Du bist schon in einer Fraktion.' };
      const name = String(cmd.name || '').trim().slice(0, 24).replace(/[.#$/[\]]/g, '');
      if (!name || S.fac[name]) return { err: 'Name ungültig oder vergeben.' };
      S.fac[name] = { l: tag }; N.fac = name;
      ctx.emit(`🚩 ${N.name} gründet die Fraktion „${name}“.`, [tag], 'dip');
      return {};
    }
    case 'leave': {
      if (!N.fac) return {};
      const f = N.fac; N.fac = '';
      if (S.fac[f]?.l === tag) {
        const rest = Object.keys(S.nat).filter(t => S.nat[t].fac === f);
        const nl = rest.find(t => S.nat[t].major) || rest[0];
        if (nl) S.fac[f].l = nl; else delete S.fac[f];
      }
      ctx.emit(`🚪 ${N.name} verlässt die Fraktion „${f}“.`, [tag], 'dip');
      return {};
    }
    case 'trade': {   // { target, r, q, pr, dir: 'buy'|'sell' }
      const B = S.nat[cmd.target];
      if (!B || B.capd || cmd.target === tag) return {};
      if (atWar(S, tag, cmd.target)) return { err: 'Kein Handel mit Feinden.' };
      const r = cmd.r === 'steel' ? 'steel' : 'oil', q = Math.max(0.5, Math.min(50, +cmd.q || 1)), pr = Math.max(0.5, Math.min(20, +cmd.pr || BASE_PRICE[r]));
      const seller = cmd.dir === 'sell' ? tag : cmd.target, buyer = cmd.dir === 'sell' ? cmd.target : tag;
      const deal = { s: seller, b: buyer, r, q: +q.toFixed(1), pr: +pr.toFixed(1) };
      if (S.nat[cmd.target].pl) { const id = newId(S, 'o'); S.off[id] = { k: 'trade', f: tag, to: cmd.target, deal, t: S.t };
        ctx.emit(`📨 ${N.name} bietet ${B.name} einen Handel an.`, [tag, cmd.target], 'offer'); return { ok: 'Angebot geschickt.' }; }
      const ans = aiAnswer(S, M, cmd.target, { k: 'trade', f: tag, deal });
      if (!ans.ok) return { err: ans.why };
      S.trade[newId(S, 't')] = deal;
      if (!B.major) B.rel[tag] = Math.min(100, (B.rel[tag] || 0) + 2);
      return { ok: `${B.name} ist einverstanden.` };
    }
    case 'tradecancel': {
      const tr = S.trade[cmd.id]; if (!tr || (tr.s !== tag && tr.b !== tag)) return {};
      delete S.trade[cmd.id]; return {};
    }
    case 'offer': {   // Bündnis, Zugang, Frieden – an Spieler oder KI
      const B = S.nat[cmd.target]; if (!B || B.capd) return {};
      const o = { k: cmd.k, f: tag, to: cmd.target, t: S.t, kind: cmd.kind || 'white' };
      if (o.k === 'alliance' && !N.fac) {
        if (!N.major) return { err: 'Gründe zuerst eine Fraktion (Diplomatie → Fraktion gründen).' };
      }
      if (o.k === 'alliance' && N.fac && S.fac[N.fac]?.l !== tag) return { err: 'Nur der Anführer der Fraktion darf einladen.' };
      if (o.k === 'peace' && !atWar(S, tag, cmd.target)) return { err: 'Ihr seid nicht im Krieg.' };
      if (B.pl) { const id = newId(S, 'o'); S.off[id] = o; ctx.emit(`📨 ${N.name} schickt ${B.name} ein Angebot.`, [tag, cmd.target], 'offer'); return { ok: 'Angebot geschickt.' }; }
      const ans = aiAnswer(S, M, cmd.target, o);
      if (!ans.ok) return { err: ans.why };
      acceptOffer(S, M, o, ctx);
      return { ok: `${B.name} nimmt an.` };
    }
    case 'reply': {
      const o = S.off[cmd.id]; if (!o || o.to !== tag) return {};
      delete S.off[cmd.id];
      if (cmd.yes) acceptOffer(S, M, o, ctx);
      else ctx.emit(`❌ ${N.name} lehnt das Angebot von ${S.nat[o.f].name} ab.`, [tag, o.f], 'dip');
      return {};
    }
    case 'nuke': {
      if (!(N.nukes > 0)) return { err: 'Keine Atombombe vorhanden.' };
      const P = S.prov[cmd.p]; if (!P || !atWar(S, tag, P.c)) return { err: 'Nur auf feindliche Provinzen.' };
      const inRange = Object.values(S.air).some(a => a.n === tag && a.t === 'bom' && hav(M.provs[a.b], M.provs[cmd.p]) <= statsOf(S, a).range);
      if (!inRange) return { err: 'Ein Bomber muss das Ziel erreichen können.' };
      N.nukes--;
      for (const [id, d] of Object.entries(S.div)) if (d.p === cmd.p && d.sea < 0) { d.hp *= 0.15; d.org = 0; if (d.hp < 5) delete S.div[id]; }
      P.ind = Math.floor(P.ind / 2); P.mil = Math.floor(P.mil / 2); P.dock = Math.floor(P.dock / 2); P.dmg = 0.8;
      const vict = S.nat[P.o]; if (vict && !vict.capd) vict.sur = Math.min(1, (vict.sur || 0) + 0.15);
      ctx.emit(`☢️ ${N.name} wirft eine Atombombe auf ${M.provs[cmd.p].n}!`, [tag, P.c], 'big', cmd.p);
      return {};
    }
  }
  return { err: 'Unbekannter Befehl.' };
}

export function acceptOffer(S, M, o, ctx) {
  const A = S.nat[o.f], B = S.nat[o.to];
  if (!A || !B || A.capd || B.capd) return;
  if (o.k === 'trade') {
    if (atWar(S, o.deal.s, o.deal.b)) return;
    S.trade[newId(S, 't')] = o.deal;
    ctx.emit(`🤝 Handelsvertrag: ${S.nat[o.deal.s].name} liefert ${S.nat[o.deal.b].name} ${o.deal.q} ${o.deal.r === 'oil' ? 'Öl' : 'Stahl'}/Tag.`, [o.f, o.to], 'dip');
  } else if (o.k === 'alliance') {
    // Wer einlädt, nimmt den anderen in seine Fraktion auf
    if (A.fac && !B.fac) joinFaction(S, o.to, A.fac, ctx);
    else if (!A.fac && B.fac && S.fac[B.fac]?.l === o.to) joinFaction(S, o.f, B.fac, ctx);
  } else if (o.k === 'access') {
    B.acc[o.f] = 1;
    ctx.emit(`🛤️ ${B.name} erlaubt ${A.name} den Durchmarsch.`, [o.f, o.to], 'dip');
  } else if (o.k === 'peace') {
    if (atWar(S, o.f, o.to)) makePeace(S, M, o.f, o.to, o.kind === 'statusquo' ? 'statusquo' : 'white', ctx);
  }
}
