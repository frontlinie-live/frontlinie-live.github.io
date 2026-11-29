// Karte laden, dekodieren und Wege suchen.
import { TERRAIN } from './data.js?v=1';

export async function loadMap(url) {
  const raw = await (await fetch(url)).json();
  const q = raw.q;
  const dec = (r) => r.map(ring => {
    const a = new Float32Array(ring.length);
    let x = 0, y = 0;
    for (let i = 0; i < ring.length; i += 2) { x += ring[i]; y += ring[i + 1]; a[i] = x / q; a[i + 1] = y / q; }
    return a;
  });
  const bbox = (rings) => {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const r of rings) for (let i = 0; i < r.length; i += 2) {
      if (r[i] < x0) x0 = r[i]; if (r[i] > x1) x1 = r[i]; if (r[i + 1] < y0) y0 = r[i + 1]; if (r[i + 1] > y1) y1 = r[i + 1];
    }
    return [x0, y0, x1, y1];
  };
  const M = { w: raw.w, h: raw.h, nations: raw.nations, byName: {} };
  M.provs = raw.provs.map((p, id) => {
    const rings = dec(p.r);
    const o = { id, n: p.n, o: p.o, x: p.x, y: p.y, lon: p.lon, lat: p.lat, rings, bb: bbox(rings), t: p.t, pop: p.pop,
      oil: p.oil, st: p.st, vp: p.vp, small: !!p.sm, seas: p.s || [],
      adj: (p.a || []).map(([to, km, k]) => ({ to, km: Math.max(20, km), strait: !!k })) };
    M.byName[p.n] = id;
    return o;
  });
  M.seas = raw.seas.map((s, id) => ({ id, n: s.n, x: s.x, y: s.y, lon: s.lon, lat: s.lat, rings: dec(s.r),
    adj: (s.a || []).map(([to, km]) => ({ to, km: Math.max(50, km) })), coast: s.c || [] }));
  for (const s of M.seas) s.bb = bbox(s.rings);
  return M;
}

export function hav(a, b) {
  let dl = Math.abs(a.lon - b.lon); if (dl > 180) dl = 360 - dl;
  const r = Math.PI / 180, p1 = a.lat * r, p2 = b.lat * r;
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl * r / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Punkt-in-Polygon (gerade/ungerade über alle Ringe)
export function hitRings(rings, x, y) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

// Kleiner Binär-Heap für Dijkstra
class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0;
      for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top; }
  get size() { return this.a.length; }
}

// Knoten: Provinz = id (>= 0), Meereszone = -(id + 1)
export const seaNode = (z) => -(z + 1);
export const nodeSea = (n) => -n - 1;

export function legKm(M, from, to) {
  if (from >= 0 && to >= 0) {
    const e = M.provs[from].adj.find(a => a.to === to);
    const base = e ? e.km : hav(M.provs[from], M.provs[to]);
    return base * TERRAIN[M.provs[to].t].move * (e && e.strait ? 1.5 : 1);
  }
  const A = from >= 0 ? M.provs[from] : M.seas[nodeSea(from)];
  const B = to >= 0 ? M.provs[to] : M.seas[nodeSea(to)];
  return Math.max(60, hav(A, B));
}

/**
 * Weg für Landeinheiten.
 * canEnter(pid) – darf durchquert werden; isTarget(pid) – Ziel darf feindlich sein.
 * allowSea – Seetransport von eigenen Küstenprovinzen aus.
 */
export function findPath(M, from, to, { canEnter, allowSea, speed }) {
  if (from === to) return [];
  const dist = new Map(), prev = new Map(), h = new Heap();
  dist.set(from, 0); h.push(0, from);
  const seaSpeed = 14;
  while (h.size) {
    const [d, n] = h.pop();
    if (n === to) break;
    if (d > (dist.get(n) ?? Infinity)) continue;
    const relax = (m, cost) => {
      const nd = d + cost;
      if (nd < (dist.get(m) ?? Infinity)) { dist.set(m, nd); prev.set(m, n); h.push(nd, m); }
    };
    if (n >= 0) {
      const p = M.provs[n];
      for (const e of p.adj) {
        if (e.to !== to && !canEnter(e.to)) continue;
        relax(e.to, legKm(M, n, e.to) / speed);
      }
      if (allowSea && (n === from || canEnter(n))) for (const z of p.seas) relax(seaNode(z), 12 + legKm(M, n, seaNode(z)) / seaSpeed);
    } else {
      const s = M.seas[nodeSea(n)];
      for (const e of s.adj) relax(seaNode(e.to), e.km / seaSpeed);
      for (const pid of s.coast) if (pid === to || canEnter(pid)) relax(pid, 12 + legKm(M, n, pid) / seaSpeed);
    }
  }
  if (!prev.has(to)) return null;
  const path = [];
  for (let n = to; n !== from; n = prev.get(n)) path.unshift(n);
  return path;
}

// Weg für Schiffe (nur Meereszonen)
export function seaPath(M, from, to) {
  if (from === to) return [];
  const dist = new Map([[from, 0]]), prev = new Map(), h = new Heap();
  h.push(0, from);
  while (h.size) {
    const [d, z] = h.pop();
    if (z === to) break;
    if (d > dist.get(z)) continue;
    for (const e of M.seas[z].adj) {
      const nd = d + e.km;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, z); h.push(nd, e.to); }
    }
  }
  if (!prev.has(to)) return null;
  const path = [];
  for (let z = to; z !== from; z = prev.get(z)) path.unshift(z);
  return path;
}

// Breitensuche: Abstand in Schritten von einer Provinz
export function bfsSteps(M, start, maxSteps, filter) {
  const out = new Map([[start, 0]]), q = [start];
  while (q.length) {
    const n = q.shift(), d = out.get(n);
    if (d >= maxSteps) continue;
    for (const e of M.provs[n].adj) if (!out.has(e.to) && (!filter || filter(e.to))) { out.set(e.to, d + 1); q.push(e.to); }
  }
  return out;
}
