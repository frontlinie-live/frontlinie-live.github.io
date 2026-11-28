import { firebaseConfig } from './firebase-config.js?v=8';
import { createModerator } from './moderation.js?v=8';

const W = 2000, H = 1000;             // Leinwand: 2000 × 1000 Pixel
const COOLDOWN_MS = 60 * 1000;        // 1 Minute
const COLORS = [
  '#FFFFFF', '#E4E4E4', '#888888', '#222222',
  '#FFA7D1', '#E50000', '#E59500', '#A06A42',
  '#E5D900', '#94E044', '#02BE01', '#00D3DD',
  '#0083C7', '#0000EA', '#CF6EE4', '#820080',
];
const COLOR_NAMES = [
  'Weiß', 'Hellgrau', 'Grau', 'Schwarz', 'Rosa', 'Rot', 'Orange', 'Braun',
  'Gelb', 'Hellgrün', 'Grün', 'Türkis', 'Blau', 'Dunkelblau', 'Lila', 'Violett',
];
const RGB = COLORS.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));

const $ = id => document.getElementById(id);
const viewport = $('viewport');
const canvas = $('canvas');
const cursorEl = $('cursor');
const coordsEl = $('coords');
const paletteEl = $('palette');
const placeBtn = $('place');
const timerEl = $('timer');
const statusEl = $('status');
const statusText = $('status-text');
const bannerEl = $('banner');
const toastEl = $('toast');

/* ---------- Leinwand ---------- */

canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d');
const image = ctx.createImageData(W, H);
const grid = new Uint8Array(W * H);       // echte Farben (wie in der Datenbank)
const censored = new Uint8Array(W * H);   // 1 = Teil eines verbotenen Symbols → wird weiß angezeigt
const moderator = createModerator(W, H, grid);
let dirty = true;
let ready = false;                        // erst nach dem ersten Laden einzeln prüfen

function writePx(i, c) {
  const o = i * 4, [r, g, b] = RGB[censored[i] ? 0 : c];
  image.data[o] = r; image.data[o + 1] = g; image.data[o + 2] = b; image.data[o + 3] = 255;
}
for (let i = 0; i < W * H; i++) writePx(i, 0);

const inBounds = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < W && y < H;
const validColor = c => Number.isInteger(c) && c >= 0 && c < COLORS.length;

function setPixel(x, y, c) {
  if (!inBounds(x, y) || !validColor(c)) return;
  const i = y * W + x;
  grid[i] = c;
  censored[i] = 0;
  writePx(i, c);
  dirty = true;
}

// Verbotene Symbole sofort weiß darstellen.
function censor(found) {
  for (const cells of found) {
    for (const i of cells) { censored[i] = 1; writePx(i, grid[i]); }
  }
  if (found.length) dirty = true;
}

// Pixel von anderen (bzw. aus der Datenbank).
function onRemotePixel(key, c) {
  const [x, y] = key.split('_').map(Number);
  if (!inBounds(x, y) || !validColor(c) || grid[y * W + x] === c) return;
  setPixel(x, y, c);
  if (ready) {
    const found = moderator.checkAround(x, y);
    if (found.length) {
      censor(found);
      toast('Ein verbotenes Symbol wurde automatisch entfernt.', true);
    }
  }
}

function onLoaded() {
  ready = true;
  censor(moderator.fullScan());
}

// Würde dieser Pixel ein neues verbotenes Symbol ergeben? (Übermalen eines schon
// versteckten Symbols bleibt erlaubt.)
function wouldBeForbidden(x, y, c) {
  const i = y * W + x, prev = grid[i];
  grid[i] = c;
  const found = moderator.checkAround(x, y);
  grid[i] = prev;
  return found.some(cells => cells.some(j => j !== i && !censored[j]));
}

(function renderLoop() {
  if (dirty) { ctx.putImageData(image, 0, 0); dirty = false; }
  requestAnimationFrame(renderLoop);
})();

/* ---------- Ansicht: Zoom & Verschieben ---------- */

let scale = 1, ox = 0, oy = 0;
const MIN_SCALE = 0.1, MAX_SCALE = 50;
const TAP_ZOOM = 20;   // so weit zoomt ein Klick, wenn man weit herausgezoomt ist
let anim = 0;

// Weich hineinzoomen und den angeklickten Punkt in die Mitte holen.
function animateZoom(px, py, target) {
  cancelAnimationFrame(anim);
  const r = viewport.getBoundingClientRect();
  const wx = (px - ox) / scale, wy = (py - oy) / scale;
  const s0 = scale, cx = r.width / 2, cy = r.height / 2, t0 = performance.now();
  const step = now => {
    const t = Math.min(1, (now - t0) / 350), k = 1 - Math.pow(1 - t, 3);
    scale = s0 * Math.pow(target / s0, k);
    ox = px + (cx - px) * k - wx * scale;
    oy = py + (cy - py) * k - wy * scale;
    applyView();
    if (t < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}

let lastTap = null;

function handleTap(p) {
  if (scale < 6) {
    if (cellAt(p)) animateZoom(p.x, p.y, TAP_ZOOM);
    return;
  }
  const cell = cellAt(p), now = performance.now();
  // Admins: Doppelklick / Doppeltippen setzt den Pixel sofort in der gewählten Farbe.
  const double = adminMode && cell && lastTap && lastTap.x === cell.x && lastTap.y === cell.y && now - lastTap.t < 400;
  lastTap = cell && !double ? { ...cell, t: now } : null;
  select(cell);
  if (double) {
    if (selectedColor == null) toast('Erst unten eine Farbe wählen.', true);
    else place();
  }
}

function applyView() {
  canvas.style.transform = `translate(${ox}px, ${oy}px) scale(${scale})`;
  updateCursor();
  drawEraseRect();
}

function fit() {
  const r = viewport.getBoundingClientRect();
  scale = Math.max(MIN_SCALE, Math.min(r.width / W, r.height / H) * 0.95);
  ox = (r.width - W * scale) / 2;
  oy = (r.height - H * scale) / 2;
  applyView();
}

function zoomAt(px, py, newScale) {
  newScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, newScale));
  ox = px - (px - ox) * (newScale / scale);
  oy = py - (py - oy) * (newScale / scale);
  scale = newScale;
  applyView();
}

function zoomCenter(factor) {
  const r = viewport.getBoundingClientRect();
  zoomAt(r.width / 2, r.height / 2, scale * factor);
}

function localPoint(e) {
  const r = viewport.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function cellAt(p) {
  const x = Math.floor((p.x - ox) / scale), y = Math.floor((p.y - oy) / scale);
  return x >= 0 && y >= 0 && x < W && y < H ? { x, y } : null;
}

viewport.addEventListener('wheel', e => {
  e.preventDefault();
  cancelAnimationFrame(anim);
  const p = localPoint(e);
  zoomAt(p.x, p.y, scale * Math.exp(-e.deltaY * 0.0015));
}, { passive: false });

const pointers = new Map();
let drag = null, pinch = null;

viewport.addEventListener('pointerdown', e => {
  if (e.target.closest('.ui')) return;
  cancelAnimationFrame(anim);
  viewport.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, localPoint(e));
  if (pointers.size === 1) {
    const p = localPoint(e);
    if (eraser && !pendingErase) {
      const c = clampCell(p);
      eraseSel = { a: c, b: c };
      drawEraseRect();
      drag = null;
    } else {
      drag = { sx: p.x, sy: p.y, ox, oy, moved: false };
    }
  } else if (pointers.size === 2) {
    eraseSel = null;
    drawEraseRect();
    const [a, b] = [...pointers.values()];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    pinch = {
      d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      s: scale,
      wx: (mid.x - ox) / scale,
      wy: (mid.y - oy) / scale,
    };
    drag = null;
  }
});

viewport.addEventListener('pointermove', e => {
  const p = localPoint(e);
  if (e.pointerType === 'mouse') showCoords(cellAt(p));
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, p);

  if (pinch && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pinch.s * d / pinch.d));
    ox = mid.x - pinch.wx * scale;
    oy = mid.y - pinch.wy * scale;
    applyView();
  } else if (eraseSel && pointers.size === 1) {
    eraseSel.b = clampCell(p);
    drawEraseRect();
  } else if (drag) {
    const dx = p.x - drag.sx, dy = p.y - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) > 5) {
      drag.moved = true;
      viewport.style.cursor = 'grabbing';
    }
    if (drag.moved) {
      ox = drag.ox + dx;
      oy = drag.oy + dy;
      applyView();
    }
  }
});

function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (eraseSel) {
    if (e.type === 'pointerup' && pointers.size === 0) finishEraseSelection();
    else if (e.type !== 'pointerup') { eraseSel = null; drawEraseRect(); }
  }
  if (drag && !drag.moved && e.type === 'pointerup') handleTap(localPoint(e));
  if (pointers.size < 2) pinch = null;
  if (pointers.size === 1) {
    // nach dem Zwei-Finger-Zoom mit dem verbliebenen Finger weiterschieben
    const p = [...pointers.values()][0];
    drag = { sx: p.x, sy: p.y, ox, oy, moved: true };
  } else if (pointers.size === 0) {
    drag = null;
    viewport.style.cursor = '';
  }
}
viewport.addEventListener('pointerup', endPointer);
viewport.addEventListener('pointercancel', endPointer);
viewport.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') showCoords(selected); });

$('zoom-in').onclick = () => zoomCenter(1.5);
$('zoom-out').onclick = () => zoomCenter(1 / 1.5);
$('zoom-fit').onclick = fit;
window.addEventListener('resize', fit);

/* ---------- Auswahl, Palette, Setzen ---------- */

let selected = null;
let selectedColor = null;
let lastPlaced = 0;
let busy = false;
let backend = null;
let adminMode = false;     // Admins haben keine Wartezeit

function select(cell) {
  selected = cell;
  updateCursor();
  showCoords(cell);
  updateUI();
}

function showCoords(cell) {
  const c = cell || selected;
  coordsEl.textContent = c ? `(${c.x}, ${c.y})` : '–';
}

function updateCursor() {
  if (!selected) { cursorEl.hidden = true; return; }
  cursorEl.hidden = false;
  cursorEl.style.width = cursorEl.style.height = `${Math.max(scale, 3)}px`;
  cursorEl.style.transform = `translate(${ox + selected.x * scale}px, ${oy + selected.y * scale}px)`;
  cursorEl.style.backgroundColor = selectedColor != null ? COLORS[selectedColor] : 'transparent';
}

COLORS.forEach((hex, i) => {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.style.background = hex;
  b.title = COLOR_NAMES[i];
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-label', COLOR_NAMES[i]);
  b.setAttribute('aria-checked', 'false');
  b.onclick = () => {
    selectedColor = i;
    paletteEl.querySelectorAll('.swatch').forEach((s, j) => s.setAttribute('aria-checked', String(j === i)));
    updateCursor();
    updateUI();
  };
  paletteEl.appendChild(b);
});

function remaining() {
  if (!backend || adminMode) return 0;
  return Math.max(0, lastPlaced + COOLDOWN_MS - backend.now());
}

function updateUI() {
  const rem = remaining();
  if (!backend) {
    timerEl.textContent = 'Lade…';
    timerEl.className = '';
  } else if (backend.readOnly) {
    timerEl.textContent = 'Nur ansehen: Über deine Internetverbindung wurden gerade zu viele neue Konten erstellt. Versuch es später nochmal.';
    timerEl.className = '';
  } else if (rem > 0) {
    const s = Math.ceil(rem / 1000);
    timerEl.textContent = `Nächster Pixel in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    timerEl.className = '';
  } else {
    timerEl.textContent = adminMode ? 'Admin: keine Wartezeit' : 'Du kannst einen Pixel setzen!';
    timerEl.className = 'ready';
  }

  let label = 'Pixel setzen', ok = true;
  if (!backend || busy) { label = busy ? 'Wird gesetzt…' : 'Lade…'; ok = false; }
  else if (backend.readOnly) { label = 'Nur ansehen'; ok = false; }
  else if (rem > 0) { label = 'Bitte warten'; ok = false; }
  else if (!selected) { label = 'Pixel auswählen'; ok = false; }
  else if (selectedColor == null) { label = 'Farbe wählen'; ok = false; }
  placeBtn.textContent = label;
  placeBtn.disabled = !ok;
}
setInterval(updateUI, 250);

async function place() {
  if (placeBtn.disabled || !selected || selectedColor == null) return;
  const { x, y } = selected, c = selectedColor;
  const i = y * W + x, prev = grid[i], prevCensored = censored[i];
  if (wouldBeForbidden(x, y, c)) {
    toast('Nicht erlaubt: Dieser Pixel würde ein verbotenes Symbol ergeben.', true);
    return;
  }
  busy = true;
  updateUI();
  setPixel(x, y, c);
  try {
    await backend.place(x, y, c, adminMode);
    if (!adminMode) lastPlaced = backend.now();
    toast(`Pixel bei (${x}, ${y}) gesetzt!`);
  } catch (err) {
    console.error(err);
    setPixel(x, y, prev);
    censored[i] = prevCensored;
    writePx(i, prev);
    const denied = /permission/i.test(String(err?.code || err?.message));
    toast(denied ? 'Abgelehnt – dein Cooldown läuft noch.' : 'Fehler beim Setzen. Bitte nochmal versuchen.', true);
    lastPlaced = await backend.lastPlaced().catch(() => lastPlaced);
  } finally {
    busy = false;
    updateUI();
  }
}
placeBtn.onclick = place;

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') { select(null); if (pendingErase) cancelErase(); }
  else if (e.key === 'Enter') place();
  else if (e.key === '+' || e.key === '=') zoomCenter(1.5);
  else if (e.key === '-') zoomCenter(1 / 1.5);
  else if (selected && e.key.startsWith('Arrow')) {
    e.preventDefault();
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    select({
      x: Math.min(W - 1, Math.max(0, selected.x + d[0])),
      y: Math.min(H - 1, Math.max(0, selected.y + d[1])),
    });
  }
});

let toastTimer;
function toast(msg, isError = false) {
  toastEl.textContent = msg;
  toastEl.className = 'ui' + (isError ? ' error' : '');
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3000);
}

function setStatus(kind, text) {
  statusEl.className = kind;
  statusText.textContent = text;
}

/* ---------- Admin: Radierer ---------- */

const adminEl = $('admin');
const eraseRectEl = $('erase-rect');
const MAX_ERASE = 300 * 300;
let eraser = false;        // Radierer eingeschaltet?
let eraseSel = null;       // { a, b } – Rechteck wird gerade gezogen
let pendingErase = null;   // { x0, y0, x1, y1, keys } – wartet auf Bestätigung
let confirmBox = null;

function el(tag, props = {}, ...children) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
}

function clampCell(p) {
  return {
    x: Math.min(W - 1, Math.max(0, Math.floor((p.x - ox) / scale))),
    y: Math.min(H - 1, Math.max(0, Math.floor((p.y - oy) / scale))),
  };
}

function eraseBounds({ a, b }) {
  return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) };
}

function drawEraseRect() {
  const r = pendingErase || (eraseSel && eraseBounds(eraseSel));
  if (!r) { eraseRectEl.hidden = true; return; }
  eraseRectEl.hidden = false;
  eraseRectEl.style.transform = `translate(${ox + r.x0 * scale}px, ${oy + r.y0 * scale}px)`;
  eraseRectEl.style.width = `${Math.max(4, (r.x1 - r.x0 + 1) * scale)}px`;
  eraseRectEl.style.height = `${Math.max(4, (r.y1 - r.y0 + 1) * scale)}px`;
}

function finishEraseSelection() {
  const r = eraseBounds(eraseSel);
  eraseSel = null;
  if ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) > MAX_ERASE) {
    toast('Bereich zu groß – höchstens 300 × 300 Pixel auf einmal.', true);
    drawEraseRect();
    return;
  }
  const keys = [];
  for (let y = r.y0; y <= r.y1; y++) {
    for (let x = r.x0; x <= r.x1; x++) if (grid[y * W + x] !== 0) keys.push(`${x}_${y}`);
  }
  if (!keys.length) {
    toast('Hier gibt es nichts zu löschen.');
    drawEraseRect();
    return;
  }
  pendingErase = { ...r, keys };
  drawEraseRect();
  confirmBox.replaceChildren(
    el('span', { textContent: `${keys.length} Pixel in (${r.x0}, ${r.y0}) – (${r.x1}, ${r.y1}) löschen?` }),
    el('div', { className: 'row' },
      el('button', { className: 'danger', textContent: 'Löschen', onclick: doErase }),
      el('button', { textContent: 'Abbrechen', onclick: cancelErase })),
  );
  confirmBox.hidden = false;
}

function cancelErase() {
  pendingErase = null;
  if (confirmBox) confirmBox.hidden = true;
  drawEraseRect();
}

async function doErase() {
  const { keys } = pendingErase;
  confirmBox.hidden = true;
  try {
    await backend.erase(keys);
    for (const k of keys) {
      const [x, y] = k.split('_').map(Number);
      setPixel(x, y, 0);
    }
    toast(`${keys.length} Pixel gelöscht.`);
  } catch (err) {
    console.error(err);
    toast('Löschen fehlgeschlagen – fehlen die Admin-Rechte?', true);
  }
  pendingErase = null;
  drawEraseRect();
}

// Admin-Bereich: nur mit ?admin in der Adresse oder wenn man mit Google angemeldet ist.
async function setupAdmin(b) {
  const acc = b.account;
  const asked = new URLSearchParams(location.search).has('admin');
  if (!acc || (acc.anonymous && !asked)) return;
  const title = el('b', { textContent: 'Admin' });
  adminEl.hidden = false;

  if (acc.anonymous) {
    adminEl.replaceChildren(title, el('button', {
      textContent: 'Mit Google anmelden',
      onclick: async () => {
        try { await b.adminLogin(); location.reload(); }
        catch (err) { console.error(err); toast('Anmeldung abgebrochen oder fehlgeschlagen.', true); }
      },
    }));
    return;
  }

  const logout = el('button', { textContent: 'Abmelden', onclick: async () => { await b.logout(); location.reload(); } });
  if (!(await b.isAdmin())) {
    adminEl.replaceChildren(title,
      el('span', { textContent: `Angemeldet als ${acc.name || 'Google-Konto'}, aber noch ohne Admin-Rechte. Deine ID:` }),
      el('span', { className: 'uid', textContent: acc.uid }),
      logout);
    return;
  }

  adminMode = true;
  updateUI();
  const tip = el('span', { className: 'hint', textContent: 'Doppelklick auf einen Pixel setzt ihn sofort in der gewählten Farbe.' });
  const hint = el('span', { className: 'hint', textContent: 'Rechteck über den Bereich ziehen, der weiß werden soll.', hidden: true });
  const toggle = el('button', { textContent: 'Radierer einschalten' });
  toggle.onclick = () => {
    eraser = !eraser;
    toggle.textContent = eraser ? 'Radierer ausschalten' : 'Radierer einschalten';
    toggle.classList.toggle('active', eraser);
    viewport.classList.toggle('erasing', eraser);
    hint.hidden = !eraser;
    if (!eraser) cancelErase();
  };
  confirmBox = el('div', { className: 'confirm', hidden: true });
  adminEl.replaceChildren(title, tip, toggle, hint, confirmBox, logout);
}

/* ---------- Backends ---------- */

// Demo-Modus: alles nur im eigenen Browser (wenn Firebase noch nicht eingerichtet ist).
function localBackend() {
  const KEY = 'pixelplace-demo';
  let data = {};
  try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* leer */ }
  return {
    now: () => Date.now(),
    subscribe(cb, onReady) { for (const k in data) cb(k, data[k]); onReady(); },
    async place(x, y, c) {
      data[`${x}_${y}`] = c;
      try {
        localStorage.setItem(KEY, JSON.stringify(data));
        localStorage.setItem(KEY + '-last', String(Date.now()));
      } catch { /* privates Fenster */ }
    },
    async lastPlaced() {
      try { return Number(localStorage.getItem(KEY + '-last')) || 0; } catch { return 0; }
    },
    onStatus(cb) { cb('demo'); },
    // Nur zum lokalen Testen: mit ?admin ist man im Demo-Modus Admin.
    account: new URLSearchParams(location.search).has('admin') ? { uid: 'demo', anonymous: false, name: 'Demo' } : null,
    async isAdmin() { return true; },
    async logout() {},
    async erase(keys) {
      for (const k of keys) delete data[k];
      try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* privates Fenster */ }
    },
  };
}

// Online-Modus: Firebase Realtime Database + anonyme Anmeldung.
async function firebaseBackend(cfg) {
  const V = '10.14.1';
  const base = `https://www.gstatic.com/firebasejs/${V}`;
  const { initializeApp } = await import(`${base}/firebase-app.js`);
  const { getAuth, signInAnonymously, signInWithPopup, GoogleAuthProvider, signOut } = await import(`${base}/firebase-auth.js`);
  const db_ = await import(`${base}/firebase-database.js`);
  const {
    getDatabase, ref, onChildAdded, onChildChanged, onChildRemoved, onValue, update, get, set, push,
    onDisconnect, serverTimestamp, increment,
  } = db_;

  const app = initializeApp(cfg);
  const auth = getAuth(app);
  await auth.authStateReady();
  let user = auth.currentUser;
  if (!user) {
    // Kann am IP-Limit für neue Konten scheitern – dann trotzdem die Leinwand zeigen.
    try { user = (await signInAnonymously(auth)).user; } catch (err) { console.warn('Anmeldung nicht möglich:', err); }
  }
  const db = getDatabase(app);

  let offset = 0;
  onValue(ref(db, '.info/serverTimeOffset'), s => { offset = s.val() || 0; });

  return {
    readOnly: !user,
    account: user
      ? { uid: user.uid, anonymous: user.isAnonymous, name: user.displayName || user.email || '' }
      : { uid: null, anonymous: true, name: '' },
    async isAdmin() {
      if (!user || user.isAnonymous) return false;
      try { return (await get(ref(db, `admins/${user.uid}`))).val() === true; } catch { return false; }
    },
    async adminLogin() { await signInWithPopup(auth, new GoogleAuthProvider()); },
    async logout() { await signOut(auth); },
    async erase(keys) {
      const changes = {};
      for (const k of keys) changes[`pixels/${k}`] = null;
      await update(ref(db), changes);
    },
    now: () => Date.now() + offset,
    async subscribe(cb, onReady) {
      const r = ref(db, 'pixels');
      const all = await get(r);                       // alles auf einmal laden …
      all.forEach(s => { cb(s.key, s.val()); });
      onReady();
      onChildAdded(r, s => cb(s.key, s.val()));       // … dann live mithören
      onChildChanged(r, s => cb(s.key, s.val()));
      onChildRemoved(r, s => cb(s.key, 0));          // vom Admin gelöscht → weiß
    },
    async place(x, y, c, asAdmin = false) {
      const key = `${x}_${y}`;
      if (asAdmin) {
        // Admin: ohne Wartezeit (die Datenbank-Regeln prüfen, ob man wirklich Admin ist)
        await update(ref(db), { [`pixels/${key}`]: c, 'stats/placed': increment(1) });
        return;
      }
      await update(ref(db), {
        [`pixels/${key}`]: c,
        [`cooldowns/${user.uid}`]: { t: serverTimestamp(), p: key },
        'stats/placed': increment(1),
      });
    },
    onStats(cb) {
      onValue(ref(db, 'stats/placed'), s => cb({ placed: s.val() || 0 }));
      onValue(ref(db, 'presence'), s => cb({ online: s.size }));
    },
    async lastPlaced() {
      if (!user) return 0;
      const s = await get(ref(db, `cooldowns/${user.uid}/t`));
      return s.val() || 0;
    },
    onStatus(cb) {
      onValue(ref(db, '.info/connected'), s => {
        const connected = !!s.val();
        cb(connected ? 'online' : 'offline');
        if (connected && user) {
          // Diesen Tab als "online" melden; der Server entfernt den Eintrag automatisch beim Verlassen.
          const me = push(ref(db, `presence/${user.uid}`));
          onDisconnect(me).remove().then(() => set(me, true)).catch(console.error);
        }
      });
    },
  };
}

/* ---------- Start ---------- */

fit();
updateUI();

(async () => {
  let b;
  if (firebaseConfig) {
    try {
      b = await firebaseBackend(firebaseConfig);
    } catch (err) {
      console.error(err);
      setStatus('', 'Verbindung fehlgeschlagen');
      toast('Server nicht erreichbar – bitte Seite neu laden.', true);
      return;
    }
  } else {
    b = localBackend();
    bannerEl.textContent = 'Demo-Modus: Online-Speicher ist noch nicht eingerichtet – deine Pixel siehst nur du.';
    bannerEl.hidden = false;
  }

  b.onStatus(s => {
    if (s === 'online') setStatus('online', 'Live');
    else if (s === 'demo') setStatus('demo', 'Demo');
    else setStatus('', 'Offline');
  });
  Promise.resolve(b.subscribe(onRemotePixel, onLoaded)).catch(console.error);
  if (b.onStats) {
    const fmt = new Intl.NumberFormat('de-DE');
    $('stats').hidden = false;
    b.onStats(s => {
      if (s.online != null) $('online').textContent = fmt.format(s.online);
      if (s.placed != null) $('placed').textContent = fmt.format(s.placed);
    });
  }
  lastPlaced = await b.lastPlaced().catch(() => 0);
  backend = b;
  updateUI();
  setupAdmin(b).catch(console.error);
})();
