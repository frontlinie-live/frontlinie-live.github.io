// Kartendarstellung auf einem Canvas: Provinzen, Grenzen, Einheiten, Schlachten, Schiffe, Flugzeuge.
import { NATIONS, MAJORS, UNITS, minorColor, TERRAIN, TIER_NAMES } from './data.js?v=1';
import { hitRings, legKm, hav, seaNode } from './map.js?v=1';

const TERRAIN_COL = { p: '#b9b48a', f: '#7f9665', m: '#9a8a74', d: '#d6c48c', j: '#5f8a55', u: '#a89a8a', s: '#7a9480' };

export function nationColor(tag) { return NATIONS[tag]?.color || minorColor(tag); }

export class MapView {
  constructor(canvas, M) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.M = M;
    this.scale = 1; this.ox = 0; this.oy = 0;
    this.mode = 'pol';
    this.S = null; this.me = '';
    this.sel = { divs: new Set(), air: new Set(), ships: new Set() };
    this.hover = -1; this.focus = -1;
    this.hits = [];
    this.dirty = true;
    this.build();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.bindInput();
    const loop = () => { this.anim = (this.anim || 0) + 1; if (this.dirty || this.animating) { this.dirty = false; this.draw(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  build() {
    const M = this.M;
    for (const p of M.provs) { const path = new Path2D(); for (const r of p.rings) { path.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) path.lineTo(r[i], r[i + 1]); path.closePath(); } p.path = path; }
    for (const s of M.seas) { const path = new Path2D(); for (const r of s.rings) { path.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) path.lineTo(r[i], r[i + 1]); path.closePath(); } s.path = path; }
    // Randstücke den Nachbarn zuordnen (für Landesgrenzen und Küsten)
    for (const p of M.provs) {
      p.edges = [];
      const cand = p.adj.map(e => M.provs[e.to]);
      for (const r of p.rings) {
        const n = r.length / 2;
        for (let k = 0; k < n; k++) {
          const ax = r[2 * k], ay = r[2 * k + 1], bx = r[(2 * k + 2) % r.length], by = r[(2 * k + 3) % r.length];
          const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
          let nb = -1;
          for (const sgn of [1, -1]) {
            const px = mx + sgn * -dy / L * 0.9, py = my + sgn * dx / L * 0.9;
            if (hitRings(p.rings, px, py)) continue;
            for (const q of cand) {
              if (px < q.bb[0] || px > q.bb[2] || py < q.bb[1] || py > q.bb[3]) continue;
              if (hitRings(q.rings, px, py)) { nb = q.id; break; }
            }
            if (nb >= 0) break;
          }
          p.edges.push(ax, ay, bx, by, nb);
        }
      }
    }
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.c.clientWidth, h = this.c.clientHeight;
    this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
    this.dpr = dpr; this.w = w; this.h = h;
    if (!this.placed) { this.placed = true; this.lookAt(1930, 470, Math.max(1.1, w / 900)); }
    this.dirty = true;
  }
  lookAt(x, y, scale) {
    if (scale) this.scale = scale;
    this.ox = x - this.w / 2 / this.scale; this.oy = y - this.h / 2 / this.scale;
    this.clamp(); this.dirty = true;
  }
  clamp() {
    const minS = Math.max(this.w / this.M.w, this.h / this.M.h) * 0.9;
    this.scale = Math.max(minS, Math.min(28, this.scale));
    const vw = this.w / this.scale, vh = this.h / this.scale;
    this.ox = Math.max(-vw * 0.3, Math.min(this.M.w - vw * 0.7, this.ox));
    this.oy = Math.max(-vh * 0.3, Math.min(this.M.h - vh * 0.7, this.oy));
  }
  toWorld(sx, sy) { return [this.ox + sx / this.scale, this.oy + sy / this.scale]; }
  toScreen(x, y) { return [(x - this.ox) * this.scale, (y - this.oy) * this.scale]; }

  setState(S, me) { this.S = S; this.me = me; this.dirty = true; }

  // ---------------------------------------------------------------- Zeichnen
  provColor(i) {
    const S = this.S, P = S?.prov?.[i];
    if (!P) return '#c8bfa4';
    if (this.mode === 'ter') return TERRAIN_COL[this.M.provs[i].t];
    if (this.mode === 'dip' && this.me) {
      const c = P.c, me = this.me, N = S.nat[me];
      if (c === me) return '#6f9a5a';
      if (N?.fac && S.nat[c]?.fac === N.fac) return '#6d8fb5';
      if (S.wars?.[me < c ? `${me}|${c}` : `${c}|${me}`] != null) return '#b5574a';
      if (S.nat[c]?.acc?.[me]) return '#a6b58a';
      return '#c8bfa4';
    }
    return nationColor(P.c);
  }
  stripe(color) {
    this.stripes ||= {};
    if (this.stripes[color]) return this.stripes[color];
    const cv = document.createElement('canvas'); cv.width = cv.height = 10;
    const g = cv.getContext('2d');
    g.strokeStyle = color; g.lineWidth = 3.2;
    g.beginPath(); g.moveTo(-2, 12); g.lineTo(12, -2); g.moveTo(-2, 2); g.lineTo(2, -2); g.moveTo(8, 12); g.lineTo(12, 8); g.stroke();
    return (this.stripes[color] = this.ctx.createPattern(cv, 'repeat'));
  }

  draw() {
    const g = this.ctx, S = this.S, M = this.M, sc = this.scale, dpr = this.dpr;
    this.hits = [];
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#9fb6bd'; g.fillRect(0, 0, this.w, this.h);
    g.setTransform(dpr * sc, 0, 0, dpr * sc, -this.ox * sc * dpr, -this.oy * sc * dpr);
    const vx0 = this.ox, vy0 = this.oy, vx1 = this.ox + this.w / sc, vy1 = this.oy + this.h / sc;
    const vis = (bb) => !(bb[2] < vx0 || bb[0] > vx1 || bb[3] < vy0 || bb[1] > vy1);

    // Meereszonen
    g.lineWidth = 1 / sc;
    for (const s of M.seas) {
      if (!vis(s.bb)) continue;
      if (S?.nb?.[s.id]) { g.fillStyle = 'rgba(190,80,60,0.18)'; g.fill(s.path); }
      if (this.sel.ships.size && this.focus === -2 - s.id) { g.fillStyle = 'rgba(255,255,255,0.18)'; g.fill(s.path); }
      if (sc > 0.55) { g.strokeStyle = 'rgba(60,90,110,0.25)'; g.setLineDash([4 / sc, 4 / sc]); g.stroke(s.path); g.setLineDash([]); }
    }
    // Provinzen
    for (const p of M.provs) {
      if (!vis(p.bb)) continue;
      const P = S?.prov?.[p.id];
      g.fillStyle = this.mode === 'pol' && P && P.c !== P.o ? nationColor(P.o) : this.provColor(p.id);
      g.fill(p.path);
      if (this.mode === 'pol' && P && P.c !== P.o) {
        const pat = this.stripe(nationColor(P.c));
        pat.setTransform(new DOMMatrix([1 / sc, 0, 0, 1 / sc, 0, 0]));
        g.fillStyle = pat; g.fill(p.path);
      }
      if (p.id === this.hover) { g.fillStyle = 'rgba(255,255,255,0.22)'; g.fill(p.path); }
      if (p.id === this.focus) { g.fillStyle = 'rgba(255,240,150,0.30)'; g.fill(p.path); }
      if (this.highlight?.has(p.id)) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fill(p.path); }
    }
    // Provinzgrenzen (dünn) erst ab Zoom
    if (sc > 0.9) {
      g.strokeStyle = 'rgba(50,40,30,0.28)'; g.lineWidth = 0.6 / sc;
      for (const p of M.provs) if (vis(p.bb)) g.stroke(p.path);
    }
    // Landes- und Küstengrenzen
    const nb = new Path2D(), coast = new Path2D();
    for (const p of M.provs) {
      if (!vis(p.bb)) continue;
      const c1 = S?.prov?.[p.id]?.c ?? p.o, e = p.edges;
      for (let k = 0; k < e.length; k += 5) {
        const n = e[k + 4];
        if (n < 0) { coast.moveTo(e[k], e[k + 1]); coast.lineTo(e[k + 2], e[k + 3]); }
        else if (n > p.id && (S?.prov?.[n]?.c ?? M.provs[n].o) !== c1) { nb.moveTo(e[k], e[k + 1]); nb.lineTo(e[k + 2], e[k + 3]); }
      }
    }
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.strokeStyle = 'rgba(40,55,65,0.55)'; g.lineWidth = 1.1 / sc; g.stroke(coast);
    g.strokeStyle = 'rgba(25,18,12,0.85)'; g.lineWidth = Math.max(1.4, Math.min(2.6, sc * 0.9)) / sc; g.stroke(nb);

    // ---- ab hier in Bildschirmkoordinaten
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawLabels(g, vis);
    if (S) {
      this.drawPaths(g);
      this.drawUnits(g, vis);
      this.drawShips(g);
      this.drawAir(g);
      this.drawBattles(g);
    }
    if (this.box) {
      g.strokeStyle = '#ffe680'; g.lineWidth = 1.5; g.setLineDash([5, 4]);
      g.strokeRect(this.box[0], this.box[1], this.box[2] - this.box[0], this.box[3] - this.box[1]); g.setLineDash([]);
    }
  }

  drawLabels(g, vis) {
    const M = this.M, S = this.S, sc = this.scale;
    // Ländernamen: Schwerpunkt der Provinzen je Kontrolleur (größter Block)
    if (sc < 2.6) {
      const groups = this.nationLabelGroups();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const [tag, L] of groups) {
        const size = Math.min(34, Math.sqrt(L.area) * sc * 0.16);
        if (size < 8) continue;
        const [x, y] = this.toScreen(L.x, L.y);
        if (x < -200 || y < -50 || x > this.w + 200 || y > this.h + 50) continue;
        const name = (NATIONS[tag]?.short || S?.nat?.[tag]?.name || M.nations[tag]?.n || tag).toUpperCase();
        g.font = `600 ${size.toFixed(1)}px "Oswald", "Arial Narrow", sans-serif`;
        g.lineWidth = 3; g.strokeStyle = 'rgba(240,232,210,0.55)'; g.strokeText(name, x, y);
        g.fillStyle = 'rgba(30,24,18,0.78)'; g.fillText(name, x, y);
      }
    }
    // Meeresnamen
    if (sc > 0.7 && sc < 6) {
      g.font = `italic ${Math.min(14, 9 + sc)}px Georgia, serif`; g.fillStyle = 'rgba(40,70,90,0.6)'; g.textAlign = 'center';
      for (const s of M.seas) { const [x, y] = this.toScreen(s.x, s.y); if (x > -100 && x < this.w + 100 && y > -20 && y < this.h + 20) g.fillText(s.n, x, y + 22); }
    }
    // Städte und Provinznamen
    if (sc > 1.6) {
      g.textAlign = 'center'; g.textBaseline = 'top';
      for (const p of M.provs) {
        if (!vis(p.bb)) continue;
        const show = sc > 3.2 || p.vp >= 8 || (sc > 2.3 && p.vp >= 4);
        if (!show) continue;
        const [x, y] = this.toScreen(p.x, p.y);
        const cap = this.S?.nat?.[this.S?.prov?.[p.id]?.c]?.cap === p.id || M.nations[p.o]?.cap === p.id && this.S?.prov?.[p.id]?.c === p.o;
        g.fillStyle = 'rgba(25,20,15,0.85)';
        if (cap) { this.star(g, x, y - 4, 4.5); } else if (p.vp >= 4) { g.beginPath(); g.arc(x, y - 3, 2.2, 0, 7); g.fill(); }
        g.font = `${p.vp >= 8 ? 600 : 400} ${Math.min(13, 8 + sc * 0.7)}px "Source Sans 3", "Segoe UI", sans-serif`;
        g.lineWidth = 2.5; g.strokeStyle = 'rgba(240,232,210,0.7)'; g.strokeText(p.n, x, y + 2); g.fillText(p.n, x, y + 2);
      }
    }
  }
  star(g, x, y, r) {
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  }
  nationLabelGroups() {
    const S = this.S, M = this.M;
    const key = S ? `${S.t}|${Math.floor((S.t || 0) / 12)}` : 'x';
    if (this._lg && this._lgKey === key && this._lgAt && performance.now() - this._lgAt < 3000) return this._lg;
    const owner = (i) => S?.prov?.[i]?.c ?? M.provs[i].o;
    const seen = new Uint8Array(M.provs.length), best = new Map();
    for (const p of M.provs) {
      if (seen[p.id]) continue;
      const tag = owner(p.id), comp = [], q = [p.id]; seen[p.id] = 1;
      while (q.length) { const n = q.pop(); comp.push(n); for (const e of M.provs[n].adj) if (!seen[e.to] && owner(e.to) === tag && !e.strait) { seen[e.to] = 1; q.push(e.to); } }
      let area = 0, x = 0, y = 0;
      for (const n of comp) { const b = M.provs[n].bb, a = (b[2] - b[0]) * (b[3] - b[1]); area += a; x += M.provs[n].x * a; y += M.provs[n].y * a; }
      const prev = best.get(tag);
      if (!prev || area > prev.area) best.set(tag, { area, x: x / area, y: y / area });
    }
    this._lg = best; this._lgKey = key; this._lgAt = performance.now();
    return best;
  }

  // Position einer Division (zwischen zwei Provinzen beim Marschieren)
  divPos(d) {
    const M = this.M;
    const node = (n) => (n >= 0 ? M.provs[n] : M.seas[-n - 1]);
    const here = d.sea >= 0 ? M.seas[d.sea] : M.provs[d.p];
    if (!here) return [0, 0];
    const path = d.path || [];
    if (!path.length || d.att >= 0) return [here.x, here.y];
    const from = d.sea >= 0 ? seaNode(d.sea) : d.p;
    const to = node(path[0]); if (!to) return [here.x, here.y];
    const len = legKm(M, from, path[0]);
    const f = Math.min(1, (d.prog || 0) / len);
    return [here.x + (to.x - here.x) * f, here.y + (to.y - here.y) * f];
  }

  drawPaths(g) {
    const S = this.S, M = this.M;
    const node = (n) => (n >= 0 ? M.provs[n] : M.seas[-n - 1]);
    for (const [id, d] of Object.entries(S.div || {})) {
      if (d.n !== this.me || !d.path?.length) continue;
      const selected = this.sel.divs.has(id);
      if (!selected && this.scale < 1.2) continue;
      const pts = [this.divPos(d), ...d.path.map(n => [node(n).x, node(n).y])];
      g.beginPath();
      pts.forEach(([x, y], i) => { const [sx, sy] = this.toScreen(x, y); i ? g.lineTo(sx, sy) : g.moveTo(sx, sy); });
      g.strokeStyle = d.att >= 0 ? 'rgba(200,40,30,0.9)' : selected ? 'rgba(255,230,120,0.95)' : 'rgba(30,30,30,0.5)';
      g.lineWidth = selected ? 2.5 : 1.5; g.setLineDash(d.att >= 0 ? [] : [6, 4]); g.stroke(); g.setLineDash([]);
      const [ex, ey] = this.toScreen(...pts[pts.length - 1]);
      const [px, py] = this.toScreen(...pts[Math.max(0, pts.length - 2)]);
      const a = Math.atan2(ey - py, ex - px);
      g.fillStyle = g.strokeStyle; g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - 9 * Math.cos(a - 0.4), ey - 9 * Math.sin(a - 0.4)); g.lineTo(ex - 9 * Math.cos(a + 0.4), ey - 9 * Math.sin(a + 0.4)); g.fill();
    }
    // Flugmissionen
    for (const [id, a] of Object.entries(S.air || {})) {
      if (a.n !== this.me || a.tg < 0 || !a.mi) continue;
      if (!this.sel.air.has(id) && this.scale < 1.5) continue;
      const [x1, y1] = this.toScreen(M.provs[a.b].x, M.provs[a.b].y), [x2, y2] = this.toScreen(M.provs[a.tg].x, M.provs[a.tg].y);
      g.strokeStyle = a.mi === 'sup' ? 'rgba(60,120,200,0.7)' : a.mi === 'bomb' ? 'rgba(160,40,40,0.75)' : 'rgba(200,120,30,0.75)';
      g.lineWidth = this.sel.air.has(id) ? 2.5 : 1.2; g.setLineDash([2, 5]);
      g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo((x1 + x2) / 2, Math.min(y1, y2) - 30, x2, y2); g.stroke(); g.setLineDash([]);
    }
    // Schiffswege
    for (const [id, s] of Object.entries(S.ship || {})) {
      if (s.n !== this.me || !s.path?.length || !this.sel.ships.has(id)) continue;
      g.beginPath();
      [s.z, ...s.path].forEach((z, i) => { const [x, y] = this.toScreen(M.seas[z].x, M.seas[z].y); i ? g.lineTo(x, y) : g.moveTo(x, y); });
      g.strokeStyle = 'rgba(255,230,120,0.95)'; g.lineWidth = 2.2; g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]);
    }
  }

  drawUnits(g, vis) {
    const S = this.S, M = this.M, sc = this.scale;
    // gruppieren nach (Position gerundet, Nation)
    const groups = new Map();
    let moving = false;
    for (const [id, d] of Object.entries(S.div || {})) {
      const [x, y] = this.divPos(d);
      if (d.path?.length && d.att < 0) moving = true;
      const key = `${Math.round(x * 2)}_${Math.round(y * 2)}_${d.n}`;
      let gr = groups.get(key);
      if (!gr) groups.set(key, gr = { x, y, n: d.n, ids: [], types: {}, hp: 0, hpMax: 0, org: 0, orgMax: 0, sel: false, sea: d.sea >= 0, p: d.p, att: false, ns: false });
      gr.ids.push(id); gr.types[d.t] = (gr.types[d.t] || 0) + 1;
      gr.hp += d.hp; gr.org += d.org; if (this.sel.divs.has(id)) gr.sel = true; if (d.att >= 0) gr.att = true; if (d.ns) gr.ns = true;
      gr.max = (gr.max || 0) + (UNITS[d.t].org + 4 * (d.tr - 1));
    }
    this.animating = moving || (S.bat && Object.keys(S.bat).length > 0);
    // Mehrere Nationen in derselben Provinz nebeneinander
    const byPlace = new Map();
    for (const gr of groups.values()) { const k = `${Math.round(gr.x)}_${Math.round(gr.y)}`; (byPlace.get(k) || byPlace.set(k, []).get(k)).push(gr); }
    const W = 30, H = 19;
    if (sc < 0.45) return;
    // Truppen neutraler Länder erst beim Hineinzoomen zeigen
    const me = this.me, Nme = S.nat?.[me];
    const relevant = (n) => n === me || sc > 2.2 || S.nat?.[n]?.major || (me && (S.wars?.[me < n ? `${me}|${n}` : `${n}|${me}`] != null || (Nme?.fac && S.nat?.[n]?.fac === Nme.fac)));
    for (const all of byPlace.values()) {
      const list = all.filter(gr => relevant(gr.n));
      if (!list.length) continue;
      list.sort((a, b) => (a.n === this.me ? -1 : b.n === this.me ? 1 : 0));
      list.forEach((gr, i) => {
        let [x, y] = this.toScreen(gr.x, gr.y);
        x += (i - (list.length - 1) / 2) * (W + 3); y -= 2;
        if (x < -40 || y < -40 || x > this.w + 40 || y > this.h + 40) return;
        const main = Object.entries(gr.types).sort((a, b) => b[1] - a[1])[0][0];
        this.counter(g, x, y, W, H, gr.n, main, gr.ids.length, gr.sel, gr.org / gr.max, gr.sea, gr.ns);
        this.hits.push({ kind: 'divs', x0: x - W / 2, y0: y - H / 2, x1: x + W / 2, y1: y + H / 2, ids: gr.ids, n: gr.n, p: gr.p });
      });
    }
  }

  counter(g, x, y, W, H, tag, type, count, sel, orgFrac, sea, ns) {
    const col = nationColor(tag);
    g.save();
    g.translate(x, y);
    g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 3; g.shadowOffsetY = 1;
    g.fillStyle = col; g.fillRect(-W / 2, -H / 2, W, H);
    g.shadowColor = 'transparent';
    g.lineWidth = sel ? 2.5 : 1; g.strokeStyle = sel ? '#ffe14d' : tag === this.me ? '#111' : 'rgba(0,0,0,0.6)';
    g.strokeRect(-W / 2, -H / 2, W, H);
    // NATO-Symbol im linken Feld
    const bx = -W / 2 + 2, by = -H / 2 + 2, bw = 15, bh = H - 7;
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(bx, by, bw, bh);
    g.strokeStyle = '#222'; g.lineWidth = 1; g.strokeRect(bx, by, bw, bh);
    g.beginPath();
    if (type === 'inf' || type === 'geb' || type === 'mot') { g.moveTo(bx, by); g.lineTo(bx + bw, by + bh); g.moveTo(bx + bw, by); g.lineTo(bx, by + bh); }
    if (type === 'geb') { g.moveTo(bx + bw / 2 - 3, by + bh); g.lineTo(bx + bw / 2, by + bh - 3); g.lineTo(bx + bw / 2 + 3, by + bh); }
    if (type === 'pz' || type === 'mot') { g.ellipse(bx + bw / 2, by + bh / 2, bw / 2 - 2.5, bh / 2 - 2, 0, 0, 7); }
    g.stroke();
    if (type === 'art') { g.fillStyle = '#222'; g.beginPath(); g.arc(bx + bw / 2, by + bh / 2, 2, 0, 7); g.fill(); }
    // Anzahl
    g.fillStyle = '#111'; g.font = '700 10px "Source Sans 3", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(count), W / 2 - 6.5, -1);
    // Organisationsbalken
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(-W / 2 + 1, H / 2 - 4, W - 2, 3);
    g.fillStyle = orgFrac > 0.6 ? '#5fd35f' : orgFrac > 0.3 ? '#e0c040' : '#e04a3a';
    g.fillRect(-W / 2 + 1, H / 2 - 4, (W - 2) * Math.max(0, Math.min(1, orgFrac)), 3);
    if (sea) { g.fillStyle = '#1d4f86'; g.font = '9px sans-serif'; g.fillText('⚓', -W / 2 - 6, 0); }
    if (ns) { g.fillStyle = '#e04a3a'; g.font = '700 11px sans-serif'; g.fillText('!', W / 2 + 4, -H / 2 + 3); }
    g.restore();
  }

  drawShips(g) {
    const S = this.S, M = this.M;
    if (this.scale < 0.45) return;
    const groups = new Map();
    for (const [id, s] of Object.entries(S.ship || {})) {
      let x = M.seas[s.z].x, y = M.seas[s.z].y;
      if (s.path?.length) { const t = M.seas[s.path[0]]; const len = Math.max(80, hav(M.seas[s.z], t)); const f = Math.min(1, (s.prog || 0) / len); x += (t.x - x) * f; y += (t.y - y) * f; }
      const key = `${s.path?.length ? id : s.z}_${s.n}`;
      let gr = groups.get(key);
      if (!gr) groups.set(key, gr = { x, y, n: s.n, ids: [], types: {}, z: s.z, sel: false });
      gr.ids.push(id); gr.types[s.t] = (gr.types[s.t] || 0) + 1; if (this.sel.ships.has(id)) gr.sel = true;
    }
    const place = new Map();
    for (const gr of groups.values()) {
      const k = `${Math.round(gr.x)}_${Math.round(gr.y)}`; const i = place.get(k) || 0; place.set(k, i + 1);
      let [x, y] = this.toScreen(gr.x, gr.y); x += i * 34; y -= 10;
      if (x < -40 || y < -40 || x > this.w + 40 || y > this.h + 40) continue;
      const W = 32, H = 16;
      g.save(); g.translate(x, y);
      g.fillStyle = nationColor(gr.n); g.beginPath();
      g.moveTo(-W / 2, -H / 2 + 3); g.lineTo(W / 2, -H / 2 + 3); g.lineTo(W / 2 - 5, H / 2); g.lineTo(-W / 2 + 5, H / 2); g.closePath(); g.fill();
      g.lineWidth = gr.sel ? 2.5 : 1; g.strokeStyle = gr.sel ? '#ffe14d' : '#1a1a1a'; g.stroke();
      const big = gr.types.bb ? 'SS' : gr.types.cv ? 'FT' : gr.types.cl ? 'KR' : gr.types.dd ? 'ZS' : 'U';
      g.fillStyle = '#111'; g.font = '700 9px "Source Sans 3", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(`${big} ${gr.ids.length}`, 0, 1.5);
      g.restore();
      this.hits.push({ kind: 'ships', x0: x - W / 2, y0: y - H / 2, x1: x + W / 2, y1: y + H / 2, ids: gr.ids, n: gr.n, z: gr.z });
    }
  }

  drawAir(g) {
    const S = this.S, M = this.M;
    if (this.scale < 0.7) return;
    const groups = new Map();
    for (const [id, a] of Object.entries(S.air || {})) {
      const key = `${a.b}_${a.n}`;
      let gr = groups.get(key); if (!gr) groups.set(key, gr = { b: a.b, n: a.n, ids: [], sel: false, active: 0 });
      gr.ids.push(id); if (this.sel.air.has(id)) gr.sel = true; if (a.mi) gr.active++;
    }
    for (const gr of groups.values()) {
      if (gr.n !== this.me && this.scale < 2) continue;
      let [x, y] = this.toScreen(M.provs[gr.b].x, M.provs[gr.b].y); x -= 2; y += 18;
      g.save(); g.translate(x, y);
      g.fillStyle = gr.sel ? '#ffe14d' : nationColor(gr.n); g.strokeStyle = '#1a1a1a'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(0, -6); g.lineTo(2, -1); g.lineTo(9, 1); g.lineTo(9, 3); g.lineTo(2, 2); g.lineTo(1, 6); g.lineTo(3, 8); g.lineTo(-3, 8);
      g.lineTo(-1, 6); g.lineTo(-2, 2); g.lineTo(-9, 3); g.lineTo(-9, 1); g.lineTo(-2, -1); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#111'; g.font = '700 9px sans-serif'; g.textAlign = 'left'; g.fillText(String(gr.ids.length), 10, 8);
      g.restore();
      this.hits.push({ kind: 'air', x0: x - 10, y0: y - 8, x1: x + 16, y1: y + 9, ids: gr.ids, n: gr.n, p: gr.b });
    }
  }

  drawBattles(g) {
    const S = this.S, M = this.M;
    for (const B of Object.values(S.bat || {})) {
      const p = M.provs[B.p]; if (!p) continue;
      let [x, y] = this.toScreen(p.x, p.y); y -= 26;
      if (x < -40 || y < -40 || x > this.w + 40 || y > this.h + 40) continue;
      const pulse = 1 + 0.08 * Math.sin(this.anim / 6);
      g.save(); g.translate(x, y); g.scale(pulse, pulse);
      g.fillStyle = 'rgba(30,20,15,0.85)'; g.beginPath(); g.roundRect(-22, -11, 44, 22, 5); g.fill();
      g.strokeStyle = '#f2d16b'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-7, -6); g.lineTo(5, 6); g.moveTo(7, -6); g.lineTo(-5, 6); g.stroke();
      // Balken: Verhältnis Organisation
      const tot = (B.oa || 0) + (B.od || 0) || 1, fa = (B.oa || 0) / tot;
      g.fillStyle = nationColor(B.d); g.fillRect(-20, 6, 40, 3.5);
      g.fillStyle = nationColor(B.a); g.fillRect(-20, 6, 40 * fa, 3.5);
      g.restore();
      this.hits.push({ kind: 'battle', x0: x - 22, y0: y - 11, x1: x + 22, y1: y + 11, p: B.p });
    }
  }

  // ---------------------------------------------------------------- Eingabe
  pick(sx, sy) {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (sx >= h.x0 && sx <= h.x1 && sy >= h.y0 && sy <= h.y1) return h;
    }
    const [x, y] = this.toWorld(sx, sy);
    const p = this.provAt(x, y);
    if (p >= 0) return { kind: 'prov', p };
    const z = this.seaAt(x, y);
    if (z >= 0) return { kind: 'sea', z };
    return null;
  }
  provAt(x, y) {
    for (const p of this.M.provs) {
      const b = p.bb; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
      if (hitRings(p.rings, x, y)) return p.id;
    }
    // Kleine Inseln: nahe Klicks zählen
    let best = -1, bd = 6 / this.scale;
    for (const p of this.M.provs) if (p.small) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p.id; } }
    return best;
  }
  seaAt(x, y) {
    for (const s of this.M.seas) { const b = s.bb; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue; if (hitRings(s.rings, x, y)) return s.id; }
    return -1;
  }

  bindInput() {
    const c = this.c;
    const pointers = new Map();
    let down = null, pinch = null, moved = false;
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: this.scale }; down = null; return; }
      down = { x: e.offsetX, y: e.offsetY, ox: this.ox, oy: this.oy, btn: e.button, shift: e.shiftKey, t: performance.now() };
      moved = false;
    });
    c.addEventListener('pointermove', e => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        this.zoomAt(mx, my, pinch.s * d / pinch.d / this.scale);
        return;
      }
      if (down) {
        const dx = e.offsetX - down.x, dy = e.offsetY - down.y;
        if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
        if (!moved) return;
        if (down.shift && down.btn === 0) { this.box = [Math.min(down.x, e.offsetX), Math.min(down.y, e.offsetY), Math.max(down.x, e.offsetX), Math.max(down.y, e.offsetY)]; this.dirty = true; return; }
        if (down.btn === 0 || down.btn === 1 || e.pointerType === 'touch') {
          this.ox = down.ox - dx / this.scale; this.oy = down.oy - dy / this.scale; this.clamp(); this.dirty = true;
        }
        return;
      }
      if (e.pointerType === 'mouse') {
        const [x, y] = this.toWorld(e.offsetX, e.offsetY);
        const p = this.provAt(x, y);
        if (p !== this.hover) { this.hover = p; this.dirty = true; this.onHover?.(p, e); }
      }
    });
    const up = e => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (!down) return;
      const d = down; down = null;
      if (this.box) {
        const [x0, y0, x1, y1] = this.box; this.box = null; this.dirty = true;
        this.onBox?.(x0, y0, x1, y1, d.shift);
        return;
      }
      if (moved) return;
      const hit = this.pick(e.offsetX, e.offsetY);
      if (d.btn === 2) this.onRight?.(hit, e); else this.onClick?.(hit, e);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); down = null; pinch = null; });
    c.addEventListener('pointerleave', () => { if (this.hover !== -1) { this.hover = -1; this.dirty = true; this.onHover?.(-1); } });
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018))); }, { passive: false });
  }
  zoomAt(sx, sy, f) {
    const [wx, wy] = this.toWorld(sx, sy);
    this.scale *= f; this.clamp();
    this.ox = wx - sx / this.scale; this.oy = wy - sy / this.scale; this.clamp();
    this.dirty = true;
  }
  // Divisionen im Auswahlrechteck (Bildschirm)
  divsInBox(x0, y0, x1, y1) {
    const out = [];
    for (const h of this.hits) if (h.kind === 'divs' && h.n === this.me && h.x1 >= x0 && h.x0 <= x1 && h.y1 >= y0 && h.y0 <= y1) out.push(...h.ids);
    return out;
  }
}

// Kleines Emblem für eine Nation (Canvas → DataURL), keine NS-Symbole
const emblemCache = {};
export function emblem(tag, size = 28) {
  const key = tag + size;
  if (emblemCache[key]) return emblemCache[key];
  const cv = document.createElement('canvas'); cv.width = cv.height = size * 2;
  const g = cv.getContext('2d'); g.scale(2, 2);
  const s = size, c = s / 2, info = NATIONS[tag];
  const ring = (cols) => cols.forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(c, c, c * (1 - i / cols.length) - 0.5, 0, 7); g.fill(); });
  switch (info?.emblem) {
    case 'cross': {
      g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, s, s);
      g.fillStyle = '#111'; const w = s * 0.2;
      g.fillRect(c - w / 2, s * 0.12, w, s * 0.76); g.fillRect(s * 0.12, c - w / 2, s * 0.76, w);
      g.strokeStyle = '#f4f1ea'; g.lineWidth = 1; g.strokeRect(c - w / 2, s * 0.12, w, s * 0.76); g.strokeRect(s * 0.12, c - w / 2, s * 0.76, w);
      g.fillStyle = '#111'; g.fillRect(c - w / 2 + 1, s * 0.12 + 1, w - 2, s * 0.76 - 2); g.fillRect(s * 0.12 + 1, c - w / 2 + 1, s * 0.76 - 2, w - 2);
      break;
    }
    case 'roundel': ring(['#1d3f8f', '#f4f1ea', '#c8202f']); break;
    case 'roundelF': ring(['#c8202f', '#f4f1ea', '#1d3f8f']); break;
    case 'roundelI': ring(['#2a8a3e', '#f4f1ea', '#c8202f']); break;
    case 'star': {
      g.fillStyle = '#c8202f'; g.fillRect(0, 0, s, s); g.fillStyle = '#f5d000';
      g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? c * 0.32 : c * 0.78; g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); } g.fill(); break;
    }
    case 'starW': {
      g.fillStyle = '#1d3f8f'; g.beginPath(); g.arc(c, c, c - 0.5, 0, 7); g.fill(); g.fillStyle = '#f4f1ea';
      g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? c * 0.3 : c * 0.75; g.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); } g.fill();
      g.fillStyle = '#c8202f'; g.beginPath(); g.arc(c, c, c * 0.2, 0, 7); g.fill(); break;
    }
    case 'sun': g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, s, s); g.fillStyle = '#c8202f'; g.beginPath(); g.arc(c, c, c * 0.55, 0, 7); g.fill(); break;
    default: {
      g.fillStyle = minorColor(tag); g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(0,0,0,0.65)'; g.font = `700 ${s * 0.36}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(tag, c, c + 1);
    }
  }
  return (emblemCache[key] = cv.toDataURL());
}
