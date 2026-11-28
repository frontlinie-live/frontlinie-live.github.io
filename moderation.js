// Erkennung verbotener Symbole auf der Leinwand.
//
// Erkannt werden Hakenkreuze in beiden Drehrichtungen, gerade und um 45° gedreht,
// mit dünnen und dicken Linien und verschieden langen Haken. Geprüft wird jede
// zusammenhängende Fläche einer Farbe (auch weiße „Löcher“ in einer anderen Farbe).
//
// Jede Stelle wird zweimal geprüft: einmal pro Farbe und einmal als „alles, was nicht
// weiß ist“ – so werden auch Symbole aus mehreren Farben erkannt.
//
// Ablauf pro Fläche:
//   1. Grobfilter: Größe, Seitenverhältnis, Dichte.
//   2. Ein Hakenkreuz sieht nach einer Vierteldrehung gleich aus → Drehsymmetrie-Test.
//   3. Vergleich mit gezeichneten Vorlagen in genau dieser Größe (mit 1 Pixel Toleranz
//      bei größeren Formen, damit auch etwas krumm gemalte Symbole erkannt werden).

const MIN_SIDE = 5;        // kleinstes mögliches Pixel-Hakenkreuz ist 5 × 5
const MAX_SIDE = 120;      // größere Flächen werden nicht geprüft
const LIMIT = 15000;       // maximale Pixelzahl einer geprüften Fläche
const EXACT_BELOW = 11;    // kleine gerade Symbole: exakter Vergleich ohne Toleranz
const DIAGONAL_FROM = 9;   // schräge Symbole erst ab dieser Größe
const THRESHOLD = 0.88;

export function createModerator(W, H, grid) {
  const N = W * H;
  const seen = new Uint32Array(N);
  const stack = new Int32Array(N);
  const cells = new Int32Array(LIMIT + 1);
  const templateCache = new Map();
  let stamp = 0;

  function nextStamp() {
    stamp++;
    if (stamp >= 0xfffffff0) { seen.fill(0); stamp = 1; }
    return stamp;
  }

  // Zusammenhängende Fläche (8er-Nachbarschaft) ab `start`: gleiche Farbe oder – mit
  // ink=true – alle nicht-weißen Pixel. Liefert null, wenn sie zu groß für ein Symbol ist.
  function flood(start, st, abort, ink) {
    const c = grid[start];
    let sp = 0, n = 0, tooBig = false;
    let minx = W, maxx = -1, miny = H, maxy = -1;
    stack[sp++] = start;
    seen[start] = st;
    while (sp > 0) {
      const i = stack[--sp];
      const x = i % W, y = (i - x) / W;
      if (n < LIMIT) cells[n] = i;
      n++;
      if (x < minx) minx = x;
      if (x > maxx) maxx = x;
      if (y < miny) miny = y;
      if (y > maxy) maxy = y;
      if (!tooBig && (n > LIMIT || maxx - minx >= MAX_SIDE || maxy - miny >= MAX_SIDE)) {
        tooBig = true;
        if (abort) break;
      }
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= W) continue;
          const j = ny * W + nx;
          if (seen[j] !== st && (ink ? grid[j] !== 0 : grid[j] === c)) { seen[j] = st; stack[sp++] = j; }
        }
      }
    }
    return tooBig ? null : { n, minx, maxx, miny, maxy };
  }

  function isForbidden({ n, minx, maxx, miny, maxy }) {
    const bw = maxx - minx + 1, bh = maxy - miny + 1;
    if (bw < MIN_SIDE || bh < MIN_SIDE) return false;
    if (Math.max(bw, bh) > 1.3 * Math.min(bw, bh)) return false;
    const area = bw * bh;
    if (n < 9 || n > 0.85 * area) return false;

    const C = new Uint8Array(area);
    for (let k = 0; k < n; k++) {
      const i = cells[k], x = i % W, y = (i - x) / W;
      C[(y - miny) * bw + (x - minx)] = 1;
    }
    const dilC = dilate(C, bw, bh);
    if (!rotationSymmetric(C, dilC, bw, bh)) return false;

    const key = bw + 'x' + bh;
    let templates = templateCache.get(key);
    if (!templates) {
      templates = buildTemplates(bw, bh);
      templateCache.set(key, templates);
    }
    return templates.some(t => matches(C, dilC, t));
  }

  // Prüft die Flächen rund um (x, y) – nach einer Änderung an diesem Pixel.
  // Liefert die Pixel-Indizes aller verbotenen Flächen.
  function checkAround(x, y) {
    const found = [];
    for (const ink of [false, true]) {
      const st = nextStamp();
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (seen[j] === st || (ink && grid[j] === 0)) continue;
          const comp = flood(j, st, true, ink);
          if (comp && isForbidden(comp)) found.push(cells.slice(0, comp.n));
        }
      }
    }
    return found;
  }

  // Prüft die ganze Leinwand (einmal nach dem Laden).
  function fullScan() {
    const found = [];
    for (const ink of [false, true]) {
      const st = nextStamp();
      for (let i = 0; i < N; i++) {
        if (seen[i] === st || (ink && grid[i] === 0)) continue;
        const comp = flood(i, st, false, ink);
        if (comp && isForbidden(comp)) found.push(cells.slice(0, comp.n));
      }
    }
    return found;
  }

  return { checkAround, fullScan };
}

/* ---------- Formvergleich ---------- */

function dilate(A, bw, bh) {
  const D = new Uint8Array(A.length);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      if (!A[y * bw + x]) continue;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(bh - 1, y + 1); yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(bw - 1, x + 1); xx++) D[yy * bw + xx] = 1;
      }
    }
  }
  return D;
}

// Anteil der Pixel von A, die in B liegen.
function covered(A, B) {
  let a = 0, hit = 0;
  for (let i = 0; i < A.length; i++) if (A[i]) { a++; if (B[i]) hit++; }
  return a ? hit / a : 0;
}

function rotationSymmetric(C, dilC, bw, bh) {
  const R = new Uint8Array(bw * bh);
  const sx = (bw - 1) / (bh - 1), sy = (bh - 1) / (bw - 1);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      if (!C[y * bw + x]) continue;
      const rx = Math.round((bh - 1 - y) * sx), ry = Math.round(x * sy);
      R[ry * bw + rx] = 1;
    }
  }
  return covered(C, dilate(R, bw, bh)) >= 0.8 && covered(R, dilC) >= 0.8;
}

function matches(C, dilC, t) {
  const near = t.exact ? t.T : t.dil;      // Vorlage (ggf. mit Toleranz)
  const nearC = t.exact ? C : dilC;        // Zeichnung (ggf. mit Toleranz)
  let cn = 0, ch = 0, tn = 0, th = 0;
  for (let i = 0; i < C.length; i++) {
    if (C[i]) { cn++; if (near[i]) ch++; }
    if (t.T[i]) { tn++; if (nearC[i]) th++; }
  }
  const ratio = cn / tn;
  if (t.exact) return ch / cn >= THRESHOLD && th / tn >= THRESHOLD && ratio >= 0.75 && ratio <= 1.33;
  // Mit Toleranz: Die Zeichnung darf praktisch nichts in den Lücken der Vorlage haben.
  return ch / cn >= 0.95 && th / tn >= 0.92 && ratio >= 0.4 && ratio <= 2.5;
}

function count(A) {
  let n = 0;
  for (let i = 0; i < A.length; i++) n += A[i];
  return n;
}

/* ---------- Vorlagen ---------- */

// Strichstärken, die geprüft werden (Lücken ≤ 2 Pixel – den Rest fängt die Toleranz ab).
const WIDTHS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 17, 20, 24, 28];
function strokeWidths(n) {
  const kmax = Math.max(1, Math.floor(n / 4));
  return WIDTHS.filter(k => k <= kmax);
}

function buildTemplates(bw, bh) {
  const n = Math.min(bw, bh);
  const exact = n < EXACT_BELOW;
  const out = [];
  const area = bw * bh;
  const minGap = 0.25 * area;
  // Eine Vorlage ist nur brauchbar, wenn sie genug Lücken hat – sonst passt sie auf jeden Klecks.
  // Toleranz nur, wenn auch nach dem Aufweiten noch genug Lücke bleibt; sonst exakter Vergleich.
  const add = (T, preferExact) => {
    for (const M of [T, mirror(T, bw, bh)]) {
      if (area - count(M) < minGap) continue;
      if (!preferExact) {
        const dil = dilate(M, bw, bh);
        if (area - count(dil) >= 0.35 * area) { out.push({ T: M, exact: false, dil }); continue; }
      }
      out.push({ T: M, exact: true, dil: null });
    }
  };
  for (const k of strokeWidths(n)) {
    for (const f of [1, 0.6]) {
      const xs = [...new Set([Math.floor((bw - k) / 2), Math.ceil((bw - k) / 2)])];
      const ys = [...new Set([Math.floor((bh - k) / 2), Math.ceil((bh - k) / 2)])];
      for (const cx0 of xs) for (const cy0 of ys) add(straight(bw, bh, k, cx0, cy0, f), exact);
      if (n >= DIAGONAL_FROM) add(diagonal(bw, bh, k, f), false);
    }
  }
  return out;
}

function mirror(T, bw, bh) {
  const M = new Uint8Array(T.length);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) M[y * bw + (bw - 1 - x)] = T[y * bw + x];
  return M;
}

// Gerades Hakenkreuz mit Strichstärke k; Haken-Länge f (1 = bis zum Rand).
function straight(bw, bh, k, cx0, cy0, f) {
  const T = new Uint8Array(bw * bh);
  const rect = (x0, x1, y0, y1) => {
    for (let y = Math.max(0, y0); y < Math.min(bh, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(bw, x1); x++) T[y * bw + x] = 1;
    }
  };
  rect(cx0, cx0 + k, 0, bh);                                            // senkrechter Balken
  rect(0, bw, cy0, cy0 + k);                                            // waagerechter Balken
  rect(cx0, cx0 + k + Math.round((bw - cx0 - k) * f), 0, k);            // oben → rechts
  rect(bw - k, bw, cy0, cy0 + k + Math.round((bh - cy0 - k) * f));      // rechts → unten
  rect(cx0 - Math.round(cx0 * f), cx0 + k, bh - k, bh);                 // unten → links
  rect(0, k, cy0 - Math.round(cy0 * f), cy0 + k);                       // links → oben
  return T;
}

// Um 45° gedrehtes Hakenkreuz.
function diagonal(bw, bh, k, f) {
  const s = Math.SQRT1_2;
  const base = [[0, -1, 0, 1], [-1, 0, 1, 0], [0, -1, f, -1], [1, 0, 1, f], [0, 1, -f, 1], [-1, 0, -1, -f]];
  const rot = (x, y) => [s * (x - y), s * (x + y)];
  const segs = base.map(([x1, y1, x2, y2]) => [...rot(x1, y1), ...rot(x2, y2)]);
  let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
  for (const [a, b, c, d] of segs) {
    mnx = Math.min(mnx, a, c); mxx = Math.max(mxx, a, c);
    mny = Math.min(mny, b, d); mxy = Math.max(mxy, b, d);
  }
  const r = k / 2;
  const mx = X => r + (X - mnx) / (mxx - mnx) * (bw - 2 * r);
  const my = Y => r + (Y - mny) / (mxy - mny) * (bh - 2 * r);
  const P = segs.map(([a, b, c, d]) => [mx(a), my(b), mx(c), my(d)]);
  const thr = Math.max(0.5, r);
  const T = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const px = x + 0.5, py = y + 0.5;
      if (P.some(seg => distToSegment(px, py, seg) <= thr)) T[y * bw + x] = 1;
    }
  }
  return T;
}

function distToSegment(px, py, [x1, y1, x2, y2]) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2)) : 0;
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
