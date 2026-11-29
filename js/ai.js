// Computergegner für Nationen ohne Spieler.
import { UNITS, TECHS, TECH, BUILDINGS, LAWS, TERRAIN, TICKS_PER_DAY, unitCost } from './data.js?v=1';
import {
  atWar, allied, friendly, enemiesOf, statsOf, techTier, canBuild, orderMove, nationEconomy, declareWar, joinFaction,
  homePort, warKey, BASE_PRICE, yearOf, dateOf, factionMembers, zoneDanger,
} from './sim.js?v=1';
import { hav, seaPath, findPath, seaNode } from './map.js?v=1';

const PROD_WEIGHTS = {
  GER: { inf: 4, pz: 2.2, mot: 1, art: 1, fig: 2, cas: 1.2, bom: 0.4, sub: 1.6 },
  ENG: { inf: 3, pz: 1, art: 1, fig: 3, bom: 1.2, dd: 1, cl: 0.4, cv: 0.25, sub: 0.3 },
  FRA: { inf: 4, pz: 1, art: 1.2, fig: 2, cas: 0.5, dd: 0.3 },
  SOV: { inf: 5, pz: 2, art: 1.5, fig: 2, cas: 1.5, sub: 0.3 },
  USA: { inf: 3, pz: 1.5, art: 1, fig: 2.5, bom: 1.4, dd: 1, cv: 0.6, bb: 0.25, sub: 0.6, cl: 0.4 },
  JAP: { inf: 3, art: 0.6, fig: 2, cas: 1, dd: 1, cv: 0.5, sub: 0.6, cl: 0.4 },
  ITA: { inf: 4, geb: 1, pz: 1, fig: 2, sub: 1, dd: 0.4 },
};
const RESEARCH_PRIO = ['ind1', 'con1', 'inf2', 'pz2', 'fig2', 'art2', 'radio', 'econ1', 'ind2', 'res1', 'doc1', 'doc2', 'cas2',
  'oil1', 'steel1', 'sonar', 'radar', 'inf3', 'pz3', 'fig3', 'art3', 'dd2', 'sub2', 'bom2', 'ind3', 'con2', 'econ2', 'comp',
  'doc3', 'doc4', 'cv2', 'cl2', 'bb2', 'ndoc1', 'ndoc2', 'ldoc', 'inf4', 'pz4', 'fig4', 'art4', 'cas3', 'bom3', 'sub3',
  'dd3', 'cl3', 'cv3', 'bb3', 'sub4', 'atom1', 'atom2', 'mot2', 'geb1'];

const day = (S) => Math.floor(S.t / TICKS_PER_DAY);
const SITZKRIEG_END = 252 * TICKS_PER_DAY;   // ca. 10. Mai 1940

export function runAI(S, M, tag, ctx) {
  const N = S.nat[tag];
  aiResearch(S, tag);
  aiEconomy(S, M, tag, ctx);
  aiLand(S, M, tag, ctx);
  if (day(S) % 2 === 0) aiAir(S, M, tag, ctx);
  if (day(S) % 5 === 0) aiNavy(S, M, tag);
  if (day(S) % 15 === 0 && !N.passive) aiDiplomacy(S, M, tag, ctx);
}

function aiResearch(S, tag) {
  const N = S.nat[tag];
  if (!N.major && day(S) % 3) return;
  for (const r of N.rs) {
    if (r.id) continue;
    const busy = new Set(N.rs.map(x => x.id));
    const ok = (id) => TECH[id] && !N.tech[id] && !busy.has(id) && TECH[id].req.every(q => N.tech[q]) && TECH[id].y <= yearOf(S.t) + (N.major ? 1 : 0);
    const id = RESEARCH_PRIO.find(ok) || TECHS.map(t => t.id).find(ok);
    if (id) { r.id = id; r.p = 0; }
  }
}

function aiEconomy(S, M, tag, ctx) {
  const N = S.nat[tag];
  const foes = enemiesOf(S, tag);
  // Gesetz
  if (foes.length && N.major && !LAWS[N.law].war && N.money > 100) { N.money -= 100; N.law = 'krieg'; }
  // Produktion
  const weights = PROD_WEIGHTS[tag] || { inf: 1, fig: (N.inc.mil || 0) >= 3 ? 0.2 : 0 };
  const maxQ = N.major ? 5 : 2;
  if (N.pq.length < maxQ) {
    const avail = Object.entries(weights).filter(([t]) => canBuild(N, t) && (UNITS[t].cat !== 'sea' || (N.inc.dock || 0) > 0));
    const landN = Object.values(S.div).filter(d => d.n === tag).length;
    if (avail.length && (N.mp > 25 || !avail.some(([t]) => UNITS[t].cat === 'land'))) {
      let total = avail.reduce((s, [, w]) => s + w, 0), r = Math.random() * total, t = avail[0][0];
      for (const [k, w] of avail) { r -= w; if (r <= 0) { t = k; break; } }
      if (UNITS[t].cat === 'land' && N.mp < 40) t = avail.find(([k]) => UNITS[k].cat !== 'land')?.[0] || t;
      const cost = unitCost(t, techTier(N, t));
      const minorCap = !N.major && landN > 4 + (N.inc.ind || 0) * 2 && !foes.length;
      const affordable = N.money > cost.m * 1.3 && ((N.inc.m || 0) > UNITS[t].upkeep * 3 + 3 || N.money > 2500);
      if (affordable && !minorCap) N.pq.push({ k: `q${S.nid = S.nid + 1}`, t, tr: techTier(N, t), p: 0, c: UNITS[t].cat === 'land' ? 3 : 2, f: N.major ? 2 : 1, loc: null });
    }
  }
  // Modernisieren, wenn Geld übrig
  // Bauen
  const E = { ind: N.inc.ind || 0 };
  if (N.cq.length < (N.major ? 2 + Math.floor((N.inc.ind || 0) / 12) : 1) && N.money > (N.major ? 500 : 900)) {
    const kind = foes.length ? (Math.random() < 0.65 ? 'mil' : 'ind') : (Math.random() < 0.55 ? 'ind' : 'mil');
    const front = new Set();
    for (let i = 0; i < S.prov.length; i++) if (S.prov[i].c === tag && M.provs[i].adj.some(e => atWar(S, tag, S.prov[e.to].c))) front.add(i);
    let best = -1, bs = -1;
    for (let i = 0; i < S.prov.length; i++) {
      const P = S.prov[i]; if (P.o !== tag || P.c !== tag || front.has(i) || P[kind] >= BUILDINGS[kind].max) continue;
      const sc = M.provs[i].pop + P.ind * 200 + P.mil * 200 - hav(M.provs[i], M.provs[N.cap]) * 0.5;
      if (sc > bs) { bs = sc; best = i; }
    }
    if (best >= 0) { N.money -= BUILDINGS[kind].cost; N.cq.push({ k: `c${S.nid = S.nid + 1}`, b: kind, p: best, d: 0 }); }
  }
  // Rohstoffe kaufen
  if (day(S) % 7 === 0 && Object.values(S.trade).filter(t => t.b === tag).length < 4) {
    for (const r of ['oil', 'steel']) {
      const bought = Object.values(S.trade).filter(t => t.b === tag && t.r === r).reduce((s, t) => s + t.q, 0);
      const stock = r === 'oil' ? N.oil : N.steel, inc = (r === 'oil' ? N.inc.oil - (N.inc.usedOil || 0) : (N.inc.st || 0) - (N.inc.usedSt || 0)) + bought;
      if (stock > 150 || (inc || 0) >= 0 || N.money < 300) continue;
      const need = Math.min(15, Math.max(2, -(inc || 0) + 1));
      const sellers = Object.keys(S.nat).filter(t => t !== tag && !S.nat[t].capd && !atWar(S, t, tag))
        .map(t => [t, surplus(S, M, t, r)]).filter(([, s]) => s >= 1).sort((a, b) => b[1] - a[1]);
      for (const [t, s] of sellers) {
        const deal = { s: t, b: tag, r, q: +Math.min(need, s).toFixed(1), pr: BASE_PRICE[r] };
        if (S.nat[t].pl) continue;
        if (!aiAnswer(S, M, t, { k: 'trade', f: tag, deal }).ok) continue;
        const ex = Object.values(S.trade).find(x => x.s === t && x.b === tag && x.r === r);
        if (ex) ex.q = +(ex.q + deal.q).toFixed(1); else S.trade[`t${S.nid = S.nid + 1}`] = deal;
        break;
      }
    }
  }
}

export function surplus(S, M, tag, r) {
  const N = S.nat[tag];
  const prod = r === 'oil' ? (N.inc.oil ?? 0) : (N.inc.st ?? 0) - (N.inc.usedSt ?? 0);
  const sold = Object.values(S.trade).filter(t => t.s === tag && t.r === r).reduce((s, t) => s + t.q, 0);
  const stock = r === 'oil' ? N.oil : N.steel;
  return Math.max(0, prod + (stock > 400 ? 3 : 0) - (N.major ? 2 : 0) - sold);
}

// ------------------------------------------------------------------ Landkrieg
function attackScore(S, d) { const s = statsOf(S, d); return (s.soft * 0.8 + s.hard * 0.2 + s.brk * 0.2) * (d.hp / s.hp) * (0.4 + 0.6 * d.org / s.org); }
function defScore(S, d) { const s = statsOf(S, d); return s.def * 0.2 * (d.hp / s.hp) * (0.5 + 0.5 * d.org / s.org) * (1 + (d.ent || 0)); }

function aiLand(S, M, tag, ctx) {
  const N = S.nat[tag], idx = ctx.idx;
  const foes = enemiesOf(S, tag);
  const mine = Object.entries(S.div).filter(([, d]) => d.n === tag);
  if (!mine.length) return;
  const isIdle = (d) => !d.path.length && d.att < 0 && !d.rt && d.sea < 0;
  const enemyIn = (pid) => (idx.byProv.get(pid) || []).filter(id => S.div[id] && atWar(S, tag, S.div[id].n));
  const mineIn = (pid) => (idx.byProv.get(pid) || []).filter(id => S.div[id]?.n === tag);

  if (!foes.length) { if (day(S) % 7 === 0) peacetime(S, M, tag, mine, isIdle); return; }

  // Front bestimmen
  const front = new Map();   // eigene Provinz -> Bedrohung
  const targets = new Set();
  for (let i = 0; i < S.prov.length; i++) {
    if (!allied(S, S.prov[i].c, tag)) continue;
    let threat = 0, any = false;
    for (const e of M.provs[i].adj) {
      if (!atWar(S, tag, S.prov[e.to].c)) continue;
      any = true; targets.add(e.to);
      threat += enemyIn(e.to).reduce((s, id) => s + attackScore(S, S.div[id]), 0);
    }
    if (any) front.set(i, threat + 5);
  }
  const sitz = N.ideo === 'demo' && S.t < SITZKRIEG_END && !S.prov.some(P => allied(S, P.o, tag) && S.nat[P.o]?.major && atWar(S, tag, P.c));
  const ratio = N.passive || sitz ? 99 : N.ideo === 'demo' ? 2.3 : N.major ? 1.3 : 1.8;
  let orders = 0;

  // 1) Angriffe
  const tlist = [...targets].map(t => {
    const def = enemyIn(t).reduce((s, id) => s + defScore(S, S.div[id]), 0) / Math.max(0.3, 1 + TERRAIN[M.provs[t].t].atk - 0.15 * S.prov[t].fort);
    return { t, def, val: M.provs[t].vp + (S.prov[t].c && S.nat[S.prov[t].c]?.cap === t ? 20 : 0) };
  }).sort((a, b) => (a.def / (a.val + 1)) - (b.def / (b.val + 1)));
  const used = new Set();
  for (const { t, def } of tlist) {
    if (S.bat[t] && S.bat[t].a && !allied(S, S.bat[t].a, tag)) continue;
    const cand = [];
    for (const e of M.provs[t].adj) {
      if (!allied(S, S.prov[e.to].c, tag)) continue;
      const here = mineIn(e.to).filter(id => !used.has(id) && isIdle(S.div[id]));
      const ready = here.filter(id => { const d = S.div[id], s = statsOf(S, d); return d.org >= s.org * 0.75 && d.hp >= s.hp * 0.5; });
      // eine Division bleibt zurück, wenn die Provinz noch andere Feinde als Nachbarn hat
      const otherThreat = M.provs[e.to].adj.some(x => x.to !== t && enemyIn(x.to).length);
      const keep = otherThreat && here.length <= ready.length ? 1 : 0;
      cand.push(...ready.slice(0, Math.max(0, ready.length - keep)));
    }
    if (!cand.length) continue;
    if (def <= 0) {
      const id = cand.sort((a, b) => statsOf(S, S.div[b]).speed - statsOf(S, S.div[a]).speed)[0];
      orderMove(S, M, [id], t, { allowSea: false }); used.add(id); orders++;
      continue;
    }
    const atk = cand.reduce((s, id) => s + attackScore(S, S.div[id]), 0);
    const home = allied(S, S.prov[t].o, tag);
    if (atk / def >= (home ? Math.min(ratio, 1.25) : ratio) * (S.bat[t] ? 0.8 : 1)) {
      orderMove(S, M, cand, t, { allowSea: false }); cand.forEach(id => used.add(id)); orders += cand.length;
    }
  }

  // 2) Verstärkung an die Front
  if (!front.size) { if (N.major && day(S) % 20 === 0 && S.t > SITZKRIEG_END && !N.passive) navalInvasion(S, M, tag, mine, isIdle, ctx); return; }
  const strength = new Map();
  const alliedIn = (pid) => (idx.byProv.get(pid) || []).filter(id => S.div[id] && allied(S, S.div[id].n, tag));
  for (const f of front.keys()) strength.set(f, alliedIn(f).reduce((s, id) => s + defScore(S, S.div[id]) * 1.2, 0));
  const spare = mine.filter(([id, d]) => isIdle(d) && !used.has(id) && !front.has(d.p));
  // Divisionen in Provinzen ohne Feindkontakt (außer Hauptstadt-Garnison)
  let capKeep = N.major ? 1 : 0;
  const movers = [];
  for (const [id, d] of spare) {
    if (d.p === N.cap && capKeep > 0) { capKeep--; continue; }
    movers.push([id, d]);
  }
  movers.sort(() => Math.random() - 0.5);
  for (const [id, d] of movers) {
    if (orders > 40) break;
    let best = -1, bn = -1e9;
    for (const [f, threat] of front) {
      const need = threat * 1.1 - strength.get(f);
      const dist = hav(M.provs[d.p], M.provs[f]);
      const sc = need - dist / 60;
      if (sc > bn) { bn = sc; best = f; }
    }
    if (best < 0) break;
    const r = orderMove(S, M, [id], best, { safeSea: true });
    if (r.ok) { strength.set(best, strength.get(best) + defScore(S, d) * 1.2); orders++; }
  }
}

function peacetime(S, M, tag, mine, isIdle) {
  const N = S.nat[tag];
  // Grenzprovinzen zu fremden Großmächten bzw. Nachbarn
  const border = [];
  for (let i = 0; i < S.prov.length; i++) {
    if (S.prov[i].c !== tag) continue;
    let w = 0;
    for (const e of M.provs[i].adj) { const c = S.prov[e.to].c; if (c !== tag && !allied(S, c, tag)) w += S.nat[c]?.major ? 3 : 1; }
    if (w) border.push([i, w]);
  }
  if (!border.length) return;
  const count = new Map();
  for (const [, d] of mine) if (d.sea < 0) count.set(d.p, (count.get(d.p) || 0) + 1);
  let moves = 0;
  for (const [id, d] of mine) {
    if (moves > 10 || !isIdle(d)) continue;
    if ((count.get(d.p) || 0) <= 2 && border.some(([b]) => b === d.p)) continue;
    if (d.p === N.cap && (count.get(d.p) || 0) <= 2) continue;
    const [b] = border.slice().sort((x, y) => ((count.get(x[0]) || 0) / x[1]) - ((count.get(y[0]) || 0) / y[1]))[0];
    if (b === d.p) continue;
    if (orderMove(S, M, [id], b, { allowSea: false }).ok) { count.set(b, (count.get(b) || 0) + 1); count.set(d.p, count.get(d.p) - 1); moves++; }
  }
}

function navalInvasion(S, M, tag, mine, isIdle, ctx) {
  const idle = mine.filter(([, d]) => isIdle(d) && d.p !== S.nat[tag].cap);
  if (idle.length < 6) return;
  // schwach verteidigte feindliche Küstenprovinz suchen
  let best = -1, bs = -1e9;
  for (let i = 0; i < S.prov.length; i++) {
    const c = S.prov[i].c; if (!atWar(S, tag, c) || !M.provs[i].seas.length) continue;
    if (M.provs[i].seas.some(z => zoneDanger(S, tag, z))) continue;
    const def = (ctx.idx.byProv.get(i) || []).filter(id => S.div[id] && atWar(S, tag, S.div[id].n)).length;
    const sc = M.provs[i].vp * 2 - def * 6 - hav(M.provs[i], M.provs[idle[0][1].p]) / 400;
    if (sc > bs) { bs = sc; best = i; }
  }
  if (best < 0) return;
  orderMove(S, M, idle.slice(0, 8).map(([id]) => id), best, { safeSea: true });
}

// ------------------------------------------------------------------ Luftwaffe
function aiAir(S, M, tag, ctx) {
  const wings = Object.entries(S.air).filter(([, a]) => a.n === tag);
  if (!wings.length) return;
  const foes = enemiesOf(S, tag);
  if (!foes.length) { for (const [, a] of wings) { a.mi = ''; a.tg = -1; } return; }
  // Brennpunkte: Schlachten mit Beteiligung
  const hot = Object.values(S.bat).filter(B => allied(S, B.a, tag) || allied(S, B.d, tag))
    .sort((a, b) => (b.na + b.nd) - (a.na + a.nd)).map(B => B.p).slice(0, 3);
  if (!hot.length) {
    for (const [, a] of wings) if (a.t === 'fig' && a.mi !== 'sup') { a.mi = 'sup'; a.tg = a.b; }
    return;
  }
  let k = 0;
  for (const [, a] of wings) {
    const tg = hot[k++ % hot.length];
    const st = statsOf(S, a);
    if (hav(M.provs[a.b], M.provs[tg]) > st.range * 0.8) {
      // näher an die Front verlegen
      let best = -1, bd = 1e9;
      for (let i = 0; i < S.prov.length; i++) {
        if (!friendly(S, tag, S.prov[i].c) || S.bat[i]) continue;
        const d = hav(M.provs[i], M.provs[tg]);
        if (d > 120 && d < bd) { bd = d; best = i; }
      }
      if (best >= 0) a.b = best;
    }
    if (hav(M.provs[a.b], M.provs[tg]) > st.range) { a.mi = ''; a.tg = -1; continue; }
    if (a.t === 'fig') { a.mi = 'sup'; a.tg = tg; }
    else if (a.t === 'cas') { a.mi = 'cas'; a.tg = tg; }
    else {
      // Bomber: Industrie in Reichweite
      let best = -1, bs = 0;
      for (let i = 0; i < S.prov.length; i++) {
        const P = S.prov[i]; if (!atWar(S, tag, P.c)) continue;
        const v = P.ind + P.mil * 1.5 + P.dock;
        if (v > bs && hav(M.provs[a.b], M.provs[i]) <= st.range) { bs = v; best = i; }
      }
      if (best >= 0) { a.mi = 'bomb'; a.tg = best; } else { a.mi = 'cas'; a.tg = tg; }
    }
  }
}

// ------------------------------------------------------------------ Marine
function aiNavy(S, M, tag) {
  const ships = Object.entries(S.ship).filter(([, s]) => s.n === tag);
  if (!ships.length) return;
  const foes = enemiesOf(S, tag);
  const home = homePort(S, M, tag);
  for (const [, s] of ships) {
    const st = statsOf(S, s);
    if (s.hp < st.hp * 0.4 && s.mi !== 'dock') {
      s.mi = 'dock';
      const ownCoast = M.seas[s.z].coast.some(pid => S.prov[pid].c === tag);
      if (!ownCoast && home != null) s.path = seaPath(M, s.z, home) || [];
      continue;
    }
    if (s.t !== 'sub') {
      // Unterlegene Flotten bleiben im Hafen
      let mine = 0, theirs = 0;
      for (const o of Object.values(S.ship)) {
        if (o.z !== s.z || o.t === 'sub') continue;
        const v = statsOf(S, o).atk * o.hp / 100;
        if (allied(S, o.n, tag)) mine += v; else if (atWar(S, o.n, tag) && o.mi !== 'dock') theirs += v;
      }
      if (s.mi === 'patrol' && theirs > mine * 1.3) s.mi = 'dock';
      else if (s.mi === 'dock' && s.hp >= st.hp * 0.95 && theirs < mine) s.mi = 'patrol';
    } else if (s.mi === 'dock' && s.hp >= st.hp * 0.95) s.mi = 'raid';
    if (!foes.length || s.path.length) continue;
    if (s.t === 'sub' && s.mi === 'raid') {
      // Zone an feindlicher Küste suchen, nicht zu weit weg
      const enemyZones = M.seas.filter(z => z.coast.some(pid => atWar(S, tag, S.prov[pid].c))).map(z => z.id);
      if (!enemyZones.length || enemyZones.includes(s.z)) continue;
      let best = null, bl = 1e9;
      for (const z of enemyZones) { const p = seaPath(M, s.z, z); if (p && p.length < bl && p.length <= 6) { bl = p.length; best = p; } }
      if (best) s.path = best;
    }
  }
}

// ------------------------------------------------------------------ Diplomatie
function aiDiplomacy(S, M, tag, ctx) {
  const N = S.nat[tag];
  if (!N.major) return;
  // In den Krieg gezogen, aber keine Fraktion? Der passenden beitreten.
  const foes = enemiesOf(S, tag);
  if (!N.fac && foes.length) {
    for (const [name, f] of Object.entries(S.fac)) {
      const L = S.nat[f.l]; if (!L || L.capd) continue;
      if (foes.some(e => atWar(S, f.l, e)) && !foes.some(e => allied(S, e, f.l)) && (L.ideo === N.ideo || N.ideo === 'demo' && L.ideo === 'demo' || foes.length)) {
        if (!factionMembers(S, f.l).some(m => atWar(S, m, tag))) { joinFaction(S, tag, name, ctx); break; }
      }
    }
  }
  // Beziehungen zu passenden kleinen Ländern verbessern
  if (N.money > 500) {
    const minors = Object.keys(S.nat).filter(t => !S.nat[t].major && !S.nat[t].capd && S.nat[t].ideo === N.ideo && !atWar(S, t, tag) && (S.nat[t].rel[tag] || 0) < 70);
    const t = minors[Math.floor(Math.random() * minors.length)];
    if (t) { N.money -= 60; S.nat[t].rel[tag] = Math.min(100, (S.nat[t].rel[tag] || 0) + 10); }
  }
  // Einladen
  if (N.fac && S.fac[N.fac]?.l === tag) {
    for (const t of Object.keys(S.nat)) {
      const B = S.nat[t];
      if (B.major || B.capd || B.fac || atWar(S, t, tag)) continue;
      if ((B.rel[tag] || 0) >= 75 && B.ideo === N.ideo) joinFaction(S, t, N.fac, ctx);
    }
  }
}

// ------------------------------------------------------------------ Antworten auf Angebote
export function aiAnswer(S, M, tag, o) {
  const N = S.nat[tag], F = S.nat[o.f];
  const rel = N.major ? (N.ideo === F.ideo ? 50 : 0) : (N.rel[o.f] || 0);
  if (atWar(S, tag, o.f)) {
    if (o.k !== 'peace') return { ok: false, why: 'Ihr seid im Krieg.' };
  }
  switch (o.k) {
    case 'trade': {
      const d = o.deal;
      if (d.s === tag) {
        if (rel < -10) return { ok: false, why: `${N.name} mag dich nicht genug (Beziehung ${rel}).` };
        const s = surplus(S, M, tag, d.r);
        if (s < d.q) return { ok: false, why: `${N.name} hat nur ${s.toFixed(1)} ${d.r === 'oil' ? 'Öl' : 'Stahl'}/Tag übrig.` };
        if (d.pr < BASE_PRICE[d.r] * 0.85) return { ok: false, why: `Preis zu niedrig (mindestens ${(BASE_PRICE[d.r] * 0.85).toFixed(1)}).` };
        return { ok: true };
      }
      const stock = d.r === 'oil' ? N.oil : N.steel;
      if (stock > 400) return { ok: false, why: `${N.name} braucht das nicht.` };
      if (d.pr > BASE_PRICE[d.r] * 1.3) return { ok: false, why: 'Zu teuer.' };
      if (N.money < d.q * d.pr * 20) return { ok: false, why: `${N.name} hat zu wenig Geld.` };
      return { ok: true };
    }
    case 'alliance': {
      if (N.fac) return { ok: false, why: `${N.name} ist schon in einer Fraktion.` };
      const facOf = F.fac;
      if (!facOf) return { ok: false, why: 'Gründe zuerst eine Fraktion.' };
      if (N.major) {
        const facWars = factionMembers(S, o.f).flatMap(m => enemiesOf(S, m));
        const myWars = enemiesOf(S, tag);
        if (N.ideo !== F.ideo) return { ok: false, why: `${N.name} teilt eure Ideologie nicht.` };
        if (facWars.length && !facWars.some(e => myWars.includes(e))) return { ok: false, why: `${N.name} will nicht in euren Krieg hineingezogen werden.` };
        return { ok: true };
      }
      const need = N.ideo === F.ideo ? 60 : 85;
      if (rel < need) return { ok: false, why: `Beziehung zu niedrig (${rel}/${need}).` };
      return { ok: true };
    }
    case 'access': {
      if (N.major) return allied(S, tag, o.f) || N.ideo === F.ideo ? { ok: true } : { ok: false, why: 'Abgelehnt.' };
      if (rel < 30) return { ok: false, why: `Beziehung zu niedrig (${rel}/30).` };
      return { ok: true };
    }
    case 'peace': {
      const sur = N.sur || 0, theirs = F.sur || 0;
      const years = (S.t - (S.wars[warKey(tag, o.f)] || S.t)) / TICKS_PER_DAY / 365;
      if (o.kind === 'statusquo') return sur >= 0.3 || (sur > theirs + 0.15) ? { ok: true } : { ok: false, why: `${N.name} ist noch lange nicht besiegt.` };
      return sur >= 0.15 || sur > theirs || years > 2 ? { ok: true } : { ok: false, why: `${N.name} will weiterkämpfen.` };
    }
  }
  return { ok: false, why: 'Abgelehnt.' };
}

// ------------------------------------------------------------------ Geschichtliche Ereignisse (nur für Computer-Nationen)
const EVENTS = [
  { id: 'sov_pol', d: [1939, 9, 17], a: 'SOV', war: ['POL'], solo: true },
  { id: 'sov_fin', d: [1939, 11, 30], a: 'SOV', war: ['FIN'], solo: true },
  { id: 'ger_nor', d: [1940, 4, 9], a: 'GER', war: ['DEN', 'NOR'] },
  { id: 'ger_low', d: [1940, 5, 10], a: 'GER', war: ['HOL', 'BEL', 'LUX'] },
  { id: 'ita_axis', d: [1940, 6, 10], a: 'ITA', join: 'Achse' },
  { id: 'ita_gre', d: [1940, 10, 28], a: 'ITA', war: ['GRE'] },
  { id: 'hun_axis', d: [1940, 11, 20], a: 'HUN', join: 'Achse', rel: 'GER' },
  { id: 'rom_axis', d: [1940, 11, 23], a: 'ROM', join: 'Achse', rel: 'GER' },
  { id: 'bul_axis', d: [1941, 3, 1], a: 'BUL', join: 'Achse', rel: 'GER' },
  { id: 'ger_yug', d: [1941, 4, 6], a: 'GER', war: ['YUG', 'GRE'] },
  { id: 'ger_sov', d: [1941, 6, 22], a: 'GER', war: ['SOV'] },
  { id: 'fin_axis', d: [1941, 6, 25], a: 'FIN', join: 'Achse', rel: 'GER', needWar: 'SOV' },
  { id: 'jap_axis', d: [1941, 12, 7], a: 'JAP', join: 'Achse', war: ['USA', 'ENG', 'HOL'] },
];
export function historyEvents(S, M, ctx) {
  S.hev ||= {};
  const now = dateOf(S.t);
  for (const ev of EVENTS) {
    if (S.hev[ev.id]) continue;
    const when = Date.UTC(ev.d[0], ev.d[1] - 1, ev.d[2]);
    if (now.getTime() < when) continue;
    S.hev[ev.id] = 1;
    const A = S.nat[ev.a];
    if (!A || !A.ai || A.capd) continue;
    if (ev.needWar && !atWar(S, ev.a, ev.needWar)) continue;
    if (ev.join) {
      const leader = S.fac[ev.join]?.l;
      if (!leader || S.nat[leader].capd || A.fac) { if (!ev.war) continue; }
      else if (!ev.rel || S.nat[ev.rel]?.fac === ev.join) joinFaction(S, ev.a, ev.join, ctx);
    }
    for (const t of ev.war || []) {
      const B = S.nat[t];
      if (!B || B.capd || allied(S, ev.a, t) || atWar(S, ev.a, t)) continue;
      // Eine Großmacht als Ziel: nur wenn das Ziel auch vom Computer gespielt wird ODER Spieler zugestimmt haben (Einstellung)
      if (B.major && !B.ai && !ctx.settings?.histVsPlayers) continue;
      declareWar(S, ev.a, t, ctx, false, ev.solo);
    }
  }
}
