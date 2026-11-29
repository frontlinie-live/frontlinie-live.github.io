// Oberfläche: Startseite, Lobby, Spiel.
import { MAJORS, NATIONS, UNITS, LAND, AIR, SEA, TIER_NAMES, TECHS, TECH, TECH_CATS, BUILDINGS, LAWS, TERRAIN, IDEO_NAME,
  TICKS_PER_DAY, SPEEDS, unitCost } from './data.js?v=1';
import { loadMap, hav } from './map.js?v=1';
import { MapView, nationColor, emblem } from './render.js?v=1';
import { Session, LocalSession, connect, DEFAULT_SETTINGS, dateString, scores } from './net.js?v=1';
import { atWar, allied, techTier, canBuild, statsOf, yearOf, enemiesOf, BASE_PRICE, warKey } from './sim.js?v=1';
import { surplus } from './ai.js?v=1';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 0) => (n == null || isNaN(n) ? '–' : Number(n).toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
const sgn = (n, d = 0) => (n > 0 ? '+' : '') + fmt(n, d);

let M = null, session = null, view = null;
const ui = { panel: '', dip: '', sel: null, pending: null, mode: null, lastPanel: 0, seenEv: new Set(), seenOff: new Set(), chat: [], log: [], search: '' };

// ------------------------------------------------------------------ Start
async function boot() {
  const name = localStorage.getItem('f39.name') || '';
  $('in-name').value = name;
  const params = new URLSearchParams(location.search);
  if (params.get('code')) $('in-code').value = params.get('code').toUpperCase();
  const last = localStorage.getItem('f39.last');
  if (last && !params.get('code')) { $('btn-resume').hidden = false; $('btn-resume').textContent = `Zurück ins Spiel ${last}`; }
  $('btn-create').onclick = () => go('create');
  $('btn-local').onclick = () => go('local');
  $('btn-join').onclick = () => go('join');
  $('btn-resume').onclick = () => { $('in-code').value = last; go('join'); };
  $('in-code').addEventListener('keydown', e => { if (e.key === 'Enter') go('join'); });
  M = await loadMap('data/map.json?v=1');
  connect().catch(e => { $('start-msg').textContent = 'Keine Verbindung zum Server: ' + e.message; });
}

async function go(kind) {
  const name = $('in-name').value.trim();
  if (!name) { $('start-msg').textContent = 'Bitte gib zuerst einen Namen ein.'; $('in-name').focus(); return; }
  localStorage.setItem('f39.name', name);
  $('start-msg').textContent = 'Verbinde…';
  try {
    while (!M) await new Promise(r => setTimeout(r, 100));
    const on = handlers();
    if (kind === 'local') { session = new LocalSession(M, name, on); $('start-msg').textContent = ''; return; }
    session = kind === 'create' ? await Session.create(M, name, on) : await Session.join(M, $('in-code').value, name, on);
    history.replaceState(null, '', `?code=${session.code}`);
    $('start-msg').textContent = '';
  } catch (e) {
    console.error(e);
    $('start-msg').textContent = e.message || 'Fehler beim Verbinden.';
  }
}

function handlers() {
  return {
    meta: (m) => onMeta(m),
    players: () => { renderLobby(); if (view) scheduleUI(); },
    chat: (c) => { ui.chat.push(c); renderChat(); },
    event: (e) => onEvent(e),
    feedback: (f) => toast(f.m, f.err ? 'err' : ''),
    state: (S, what) => onState(S, what),
    host: () => {},
  };
}

function show(id) { for (const s of ['screen-start', 'screen-lobby', 'screen-game']) $(s).hidden = s !== id; }

function onMeta(m) {
  if (m.st === 'lobby') { show('screen-lobby'); renderLobby(); return; }
  // laufendes Spiel: ohne Nation erst Lobby zeigen (Nation wählen), sonst Spiel
  if (!session.myNation && !ui.spectate) { show('screen-lobby'); renderLobby(); return; }
  enterGame();
  renderTop();
  if (m.st === 'end' && !ui.endShown) { ui.endShown = true; showEnd(m.res); }
}

// ------------------------------------------------------------------ Lobby
function renderLobby() {
  if (!session || $('screen-lobby').hidden) return;
  const meta = session.meta || {}, players = session.players, me = session.uid, host = meta.host === me;
  const running = meta.st && meta.st !== 'lobby';
  $('lobby-code').textContent = session.local ? 'OFFLINE' : session.code;
  $('btn-copy').hidden = !!session.local;
  const S = session.state;
  const byNat = {};
  for (const [u, p] of Object.entries(players)) if (p.nat) byNat[p.nat] = { ...p, u };
  $('nation-cards').innerHTML = MAJORS.map(t => {
    const N = NATIONS[t], who = byNat[t], capd = running && S?.nat?.[t]?.capd;
    return `<button class="ncard ${who?.u === me ? 'mine' : ''} ${who && who.u !== me ? 'taken' : ''}" data-act="pick" data-t="${t}" ${capd ? 'disabled' : ''}>
      <span class="stripe" style="background:${N.color}"></span>
      <div class="top"><img src="${emblem(t)}" alt=""><h3>${esc(N.name)}</h3></div>
      <p>${esc(N.desc)}</p>
      <div class="stats"><span>🏭 ${N.ind + N.mil}</span><span>⚓ ${N.dock}</span><span>👥 ${fmt(N.mp)}k</span><span>${IDEO_NAME[N.ideo]}</span></div>
      <div class="who">${capd ? '🏳️ kapituliert' : who ? (who.u === me ? '✔ Du' : '👤 ' + esc(who.nm)) : '🤖 Computer'}</div>
    </button>`;
  }).join('') + `<button class="ncard ${!session.myNation ? 'mine' : ''}" data-act="pick" data-t=""><div class="top"><h3>👁️ Zuschauen</h3></div><p>Keine Nation spielen, nur zusehen.</p></button>`;
  $('player-list').innerHTML = Object.entries(players).sort((a, b) => (a[1].j || 0) - (b[1].j || 0)).map(([u, p]) =>
    `<li><span class="dot ${p.on !== false ? 'on' : ''}"></span>${u === meta.host ? '👑 ' : ''}${esc(p.nm)}${u === me ? ' (du)' : ''}
     <span class="nat">${p.nat ? `<img src="${emblem(p.nat, 20)}" alt=""> ${esc(NATIONS[p.nat]?.short)}` : 'Zuschauer'}</span></li>`).join('');
  const set = meta.set || DEFAULT_SETTINGS;
  const dis = host && !running ? '' : 'disabled';
  const opt = (v, l, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`;
  $('settings').innerHTML = `
    <div class="set-row"><span>Zeitlimit</span><select id="set-limit" ${dis}>${opt('none', 'Unbegrenzt', set.limit)}${opt('y1942', 'Bis 1942', set.limit)}${opt('y1945', 'Bis 1945', set.limit)}${opt('y1948', 'Bis 1948', set.limit)}${opt('m30', '30 Minuten', set.limit)}${opt('m60', '1 Stunde', set.limit)}${opt('m90', '1,5 Stunden', set.limit)}${opt('m120', '2 Stunden', set.limit)}${opt('m180', '3 Stunden', set.limit)}</select></div>
    <div class="set-row"><span>Startgeschwindigkeit</span><select id="set-speed" ${dis}>${[1, 2, 3, 4, 5].map(s => opt(s, `${s} – ${SPEEDS[s]} s pro Tag`, set.speed)).join('')}</select></div>
    <div class="set-row"><span>Historische Ereignisse (z. B. Unternehmen Barbarossa)</span><input type="checkbox" id="set-hist" ${set.hist ? 'checked' : ''} ${dis}></div>
    <div class="set-row"><span>Computer greift auch Spieler an</span><input type="checkbox" id="set-hvp" ${set.histVsPlayers ? 'checked' : ''} ${dis}></div>
    <div class="set-row"><span>Computer-Großmächte führen Krieg aktiv</span><input type="checkbox" id="set-ai" ${set.aiMajors ? 'checked' : ''} ${dis}></div>
    <div class="set-row"><span>Alle dürfen pausieren und Tempo ändern</span><input type="checkbox" id="set-all" ${set.allSpeed ? 'checked' : ''} ${dis}></div>
    <div class="set-row"><span>Computer übernimmt, wenn jemand offline ist</span><input type="checkbox" id="set-off" ${set.offlineAI ? 'checked' : ''} ${dis}></div>`;
  if (host && !running) {
    const save = () => session.setSettings({ limit: $('set-limit').value, speed: +$('set-speed').value, hist: $('set-hist').checked,
      histVsPlayers: $('set-hvp').checked, aiMajors: $('set-ai').checked, allSpeed: $('set-all').checked, offlineAI: $('set-off').checked });
    for (const id of ['set-limit', 'set-speed', 'set-hist', 'set-hvp', 'set-ai', 'set-all', 'set-off']) $(id).onchange = save;
  }
  const btn = $('btn-start');
  if (running) { btn.textContent = session.myNation ? 'Ins Spiel' : 'Nur zuschauen'; btn.disabled = false; btn.hidden = false; }
  else { btn.textContent = host ? 'Spiel starten' : 'Warte auf den Host…'; btn.disabled = !host; }
}

function renderChat() {
  const html = ui.chat.slice(-80).map(c => `<div class="m"><b>${esc(c.nm)}${c.nat ? ` (${esc(NATIONS[c.nat]?.short || c.nat)})` : ''}:</b> ${esc(c.m)}</div>`).join('');
  const box = $('lobby-chat'); box.innerHTML = html; box.scrollTop = box.scrollHeight;
  if (ui.panel === 'chat') renderPanel(true);
  else if (view) { ui.unreadChat = (ui.unreadChat || 0) + 1; renderTabs(); }
}

$('btn-start').onclick = async () => {
  if (!session) return;
  if (session.meta.st === 'lobby') {
    $('lobby-msg').textContent = 'Spiel wird vorbereitet…';
    try { await session.start(); $('lobby-msg').textContent = ''; } catch (e) { $('lobby-msg').textContent = e.message; }
  } else { ui.spectate = !session.myNation; onMeta(session.meta); }
};
$('btn-copy').onclick = () => {
  const url = `${location.origin}${location.pathname}?code=${session.code}`;
  navigator.clipboard?.writeText(url).then(() => toastLobby('Link kopiert!'), () => toastLobby(url));
};
function toastLobby(t) { $('lobby-msg').style.color = 'var(--green)'; $('lobby-msg').textContent = t; setTimeout(() => { $('lobby-msg').textContent = ''; $('lobby-msg').style.color = ''; }, 2500); }
$('btn-leave-lobby').onclick = () => { session?.leave(); location.href = location.pathname; };
$('lobby-chat-form').onsubmit = (e) => { e.preventDefault(); const i = e.target.querySelector('input'); session?.chat(i.value); i.value = ''; };

// ------------------------------------------------------------------ Spiel
function enterGame() {
  if (view) { show('screen-game'); return; }
  show('screen-game');
  view = new MapView($('map'), M);
  view.onClick = onMapClick; view.onRight = onMapRight; view.onBox = onBox; view.onHover = onHover;
  const cap = session.state?.nat?.[session.myNation]?.cap;
  if (cap != null) view.lookAt(M.provs[cap].x, M.provs[cap].y, Math.max(1.6, view.scale));
  renderTabs(); renderModebar(); renderTop();
  document.addEventListener('keydown', onKey);
  setInterval(() => { renderTop(); }, 1000);
}

function onState(S, what) {
  if (!view) return;
  view.setState(S, session.myNation);
  // Auswahl bereinigen
  for (const k of ['divs', 'air', 'ships']) {
    const coll = { divs: 'div', air: 'air', ships: 'ship' }[k];
    for (const id of [...view.sel[k]]) if (!S[coll]?.[id]) view.sel[k].delete(id);
  }
  checkOffers(S);
  scheduleUI();
}
function scheduleUI() {
  if (ui.raf) return;
  ui.raf = setTimeout(() => { ui.raf = 0; renderTop(); renderPanel(); renderSel(); }, 350);
}

function S_() { return session?.state; }
function me() { return session?.myNation; }
function N_() { return S_()?.nat?.[me()]; }
async function cmd(c) {
  const res = await session.command(c);
  if (res?.err) toast(res.err, 'err'); else if (res?.ok) toast(res.ok);
  view.dirty = true; scheduleUI();
  return res;
}

// ------------------------------------------------------------------ Topbar
function renderTop() {
  const S = S_(), N = N_(), meta = session?.meta;
  if (!S || !meta || $('screen-game').hidden) return;
  const t = me();
  const inc = N?.inc || {};
  const spd = meta.spd, paused = meta.pause;
  const canSpeed = session.isHost || meta.set?.allSpeed;
  let left = '';
  if (meta.set?.limit?.startsWith('m')) {
    const rest = Math.max(0, +meta.set.limit.slice(1) * 60000 - (meta.el || 0));
    left = `<div class="res"><span class="lab">Restzeit</span><b>${Math.floor(rest / 60000)}:${String(Math.floor(rest / 1000) % 60).padStart(2, '0')}</b></div>`;
  }
  $('topbar').innerHTML = `
    <div class="tb-nat">${t ? `<img src="${emblem(t)}" alt=""><b>${esc(N?.name || t)}</b>` : '<b>👁️ Zuschauer</b>'}</div>
    ${N ? `
    <div class="res" data-tip="Geld: Einnahmen aus Industrie und Bevölkerung minus Unterhalt der Truppen"><span class="lab">Geld</span><b>💰 ${fmt(N.money)}</b><small class="${inc.m < 0 ? 'neg' : 'pos'}">${sgn(inc.m)}/Tag</small></div>
    <div class="res" data-tip="Öl: für Panzer, Flugzeuge und Schiffe. Ohne Öl kämpfen sie schlechter."><span class="lab">Öl</span><b>🛢️ ${fmt(N.oil)}</b><small class="${inc.oil - (inc.usedOil || 0) < 0 ? 'neg' : 'pos'}">${sgn((inc.oil || 0) - (inc.usedOil || 0), 1)}/Tag</small></div>
    <div class="res" data-tip="Stahl: für die Produktion aller Einheiten"><span class="lab">Stahl</span><b>⛓️ ${fmt(N.steel)}</b><small class="${(inc.st || 0) - (inc.usedSt || 0) < 0 ? 'neg' : 'pos'}">${sgn((inc.st || 0) - (inc.usedSt || 0), 1)}/Tag</small></div>
    <div class="res" data-tip="Personal (in Tausend): neue Divisionen und Verstärkung"><span class="lab">Personal</span><b>👥 ${fmt(N.mp)}k</b><small class="pos">${sgn(inc.mp, 1)}/Tag</small></div>
    <div class="res" data-tip="Fabriken: Industrie (Geld) · Rüstung (Armee/Luftwaffe) · Werften (Schiffe)"><span class="lab">Fabriken</span><b>🏭 ${fmt(inc.ind)} · ${fmt(inc.mil)} · ${fmt(inc.dock)}</b><small>${fmt(inc.pp)} + ${fmt(inc.dpp)} PP/Tag</small></div>
    ${N.nukes ? `<div class="res"><span class="lab">Atombomben</span><b>☢️ ${N.nukes}</b></div>` : ''}
    ${N.sur > 0.05 ? `<div class="res" data-tip="Kapitulation bei ${N.major ? (t === 'SOV' ? 80 : 62) : 50} %"><span class="lab">Kapitulation</span><b style="color:#ff9a8a">🏳️ ${Math.round(N.sur * 100)} %</b></div>` : ''}` : ''}
    ${left}
    <div class="tb-time">
      <span class="tb-date">${dateString(S.t || 0)}</span>
      <div class="speed">
        <button class="pause ${paused ? 'on' : ''}" data-act="pause" ${canSpeed ? '' : 'disabled'} title="Pause (Leertaste)">${paused ? '▶' : '❚❚'}</button>
        ${[1, 2, 3, 4, 5].map(s => `<button class="${!paused && spd === s ? 'on' : ''}" data-act="speed" data-s="${s}" ${canSpeed ? '' : 'disabled'} title="Tempo ${s}: ${SPEEDS[s]} s pro Tag">${s}</button>`).join('')}
      </div>
      <button class="tb-menu" data-act="menu" title="Menü">☰</button>
    </div>`;
}

// ------------------------------------------------------------------ Tabs & Panels
const TABS = [
  ['prod', '🏭', 'Produktion'], ['build', '🏗️', 'Bauen'], ['res', '🔬', 'Forschung'], ['dip', '🤝', 'Diplomatie'],
  ['trade', '⚖️', 'Handel'], ['eco', '📊', 'Wirtschaft'], ['mil', '🎖️', 'Militär'], ['chat', '💬', 'Chat & Meldungen'], ['rank', '🏆', 'Rangliste'],
];
function renderTabs() {
  const S = S_(), t = me();
  const offers = S ? Object.values(S.off || {}).filter(o => o.to === t).length : 0;
  $('tabs').innerHTML = TABS.map(([k, ic, lbl]) => {
    let badge = '';
    if (k === 'trade' && offers) badge = `<span class="badge">${offers}</span>`;
    if (k === 'chat' && ui.unreadChat) badge = `<span class="badge">${ui.unreadChat}</span>`;
    return `<button class="${ui.panel === k ? 'on' : ''}" data-act="tab" data-k="${k}" aria-label="${lbl}">${ic}<span class="lbl">${lbl}</span>${badge}</button>`;
  }).join('');
}
function renderModebar() {
  const modes = [['pol', 'Politisch'], ['dip', 'Diplomatie'], ['ter', 'Gelände']];
  $('modebar').innerHTML = modes.map(([k, l]) => `<button class="${view.mode === k ? 'on' : ''}" data-act="mapmode" data-k="${k}">${l}</button>`).join('') +
    `<button data-act="home" title="Zur Hauptstadt">⌂</button><button data-act="help" title="Hilfe">?</button>`;
}

function renderPanel(force) {
  if (!ui.panel || !S_()) { $('panel').hidden = true; return; }
  const body = $('panel-body');
  if (!force && body.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  $('panel').hidden = false;
  const scroll = body.scrollTop;
  const fn = { prod: panelProd, build: panelBuild, res: panelResearch, dip: panelDip, trade: panelTrade, eco: panelEco, mil: panelMil, chat: panelChat, rank: panelRank }[ui.panel];
  body.innerHTML = fn ? fn() : '';
  body.scrollTop = scroll;
  if (ui.panel === 'chat') { const log = body.querySelector('.chat-log'); if (log) log.scrollTop = log.scrollHeight; ui.unreadChat = 0; }
  renderTabs();
}

function noNation() { return `<h3>Zuschauer</h3><p class="hint">Du spielst gerade keine Nation.</p>${pickFreeNation()}`; }
function pickFreeNation() {
  const S = S_();
  const free = MAJORS.filter(t => S.nat[t] && !S.nat[t].capd && !Object.values(session.players).some(p => p.nat === t && p.on !== false));
  if (!free.length) return '<p class="hint">Gerade ist keine Großmacht frei.</p>';
  return `<h4>Freie Großmacht übernehmen</h4><div class="list">${free.map(t => `<div class="item click" data-act="take" data-t="${t}"><div class="row"><img src="${emblem(t, 22)}" alt=""> <span class="t">${esc(S.nat[t].name)}</span></div></div>`).join('')}</div>`;
}

// ---- Produktion
function panelProd() {
  const N = N_(); if (!N) return noNation();
  const inc = N.inc || {};
  const card = (t) => {
    const u = UNITS[t], ok = canBuild(N, t), tr = t === 'nuke' ? 1 : techTier(N, t) || 1, c = unitCost(t, tr);
    const pp = u.cat === 'sea' ? inc.dpp : inc.pp;
    const days = Math.ceil(c.pp / Math.max(1, Math.min(u.cat === 'sea' ? 15 : 30, pp || 1)));
    const st = ok && t !== 'nuke' ? statsOf(S_(), { n: me(), t, tr }) : null;
    const tip = st ? (u.cat === 'land' ? `Angriff ${fmt(st.soft)} / panzerbrechend ${fmt(st.hard)} · Verteidigung ${fmt(st.def)} · Durchbruch ${fmt(st.brk)} · Panzerung ${fmt(st.armor)} · Durchschlag ${fmt(st.pierce)} · Tempo ${fmt(st.speed, 1)} km/h`
      : u.cat === 'air' ? `Luftkampf ${fmt(st.airAtk)} · Wendigkeit ${fmt(st.agi)} · Bodenangriff ${fmt(st.gnd)} · Bomben ${fmt(st.bomb)} · Reichweite ${fmt(st.range)} km`
      : `Angriff ${fmt(st.atk)} · U-Jagd ${fmt(st.asw)} · Flak ${fmt(st.aa)} · Rumpf ${fmt(st.hp)} · Tempo ${fmt(st.speed)} km/h`) + (u.note ? ' · ' + u.note : '') : (t === 'nuke' ? 'Benötigt die Forschung „Atombombe“.' : 'Noch nicht erforscht.');
    return `<div class="ucard ${ok ? '' : 'off'}" data-tip="${esc(tip)}">
      <div class="n"><span>${esc(u.name)}</span>${t !== 'nuke' ? `<em>${TIER_NAMES[tr]}</em>` : ''}</div>
      <div class="c">💰${c.m} · ⛓️${c.st}${c.oil ? ' · 🛢️' + c.oil : ''} · 👥${c.mp}k</div>
      <div class="c">${fmt(c.pp)} PP ≈ ${days} Tage</div>
      <div class="b"><button class="btn tiny" data-act="prod" data-t="${t}" data-c="1" ${ok ? '' : 'disabled'}>+1</button><button class="btn tiny" data-act="prod" data-t="${t}" data-c="5" ${ok ? '' : 'disabled'}>+5</button></div>
    </div>`;
  };
  const q = N.pq.map((it, i) => {
    const c = unitCost(it.t, it.tr), f = Math.min(1, (it.p || 0) / c.pp);
    const status = !it.pd ? '<span class="tag warn">wartet auf Geld</span>' : it.w ? '<span class="tag warn">Personal fehlt</span>' : it.r != null && it.r < 100 ? `<span class="tag warn">Rohstoffe ${it.r} %</span>` : '';
    return `<div class="item"><div class="row"><span class="t">${esc(UNITS[it.t].name)} ${it.t !== 'nuke' ? TIER_NAMES[it.tr] : ''}</span> ×${it.c} ${status}<span class="spacer"></span>
      <button class="btn tiny" data-act="pq" data-k="${it.k}" data-dir="-1" ${i ? '' : 'disabled'}>↑</button><button class="btn tiny" data-act="pq" data-k="${it.k}" data-dir="1">↓</button><button class="btn tiny" data-act="pqx" data-k="${it.k}">✕</button></div>
      <div class="row s">Fertigungsstraßen: <button class="btn tiny" data-act="pqf" data-k="${it.k}" data-f="${(it.f || 1) - 1}">−</button> ${it.f || 1} (${(it.f || 1) * 15} PP/Tag) <button class="btn tiny" data-act="pqf" data-k="${it.k}" data-f="${(it.f || 1) + 1}">+</button>
      <span class="spacer"></span>Anzahl <button class="btn tiny" data-act="pqc" data-k="${it.k}" data-c="${it.c - 1}">−</button><button class="btn tiny" data-act="pqc" data-k="${it.k}" data-c="${it.c + 1}">+</button></div>
      <div class="bar"><i style="width:${f * 100}%"></i></div></div>`;
  }).join('');
  return `<h3>Produktion</h3>
    <div class="kv"><span>Rüstung</span><span>${fmt(inc.pp)} PP/Tag</span><span>Werften</span><span>${fmt(inc.dpp)} PP/Tag</span></div>
    <p class="hint">Neue Einheiten erscheinen in der Hauptstadt, Schiffe im Heimathafen. Höhere Stufe bekommst du über die Forschung.</p>
    <h4>Heer</h4><div class="units-grid">${LAND.map(card).join('')}</div>
    <h4>Luftwaffe</h4><div class="units-grid">${AIR.map(card).join('')}</div>
    <h4>Marine</h4><div class="units-grid">${SEA.map(card).join('')}</div>
    ${N.tech.atom1 ? `<h4>Geheimwaffe</h4><div class="units-grid">${card('nuke')}</div>` : ''}
    <h4>Warteschlange (${N.pq.length})</h4><div class="list">${q || '<p class="hint">Leer – wähle oben Einheiten aus.</p>'}</div>`;
}

// ---- Bauen
function panelBuild() {
  const N = N_(); if (!N) return noNation();
  const S = S_();
  const slots = 2 + Math.floor((N.inc?.ind || 0) / 12) + (N.tech.con1 ? 1 : 0) + (N.tech.con2 ? 1 : 0);
  const q = N.cq.map((c, i) => `<div class="item"><div class="row"><span class="t">${BUILDINGS[c.b].name}</span> in ${esc(M.provs[c.p].n)}
    ${i >= slots ? '<span class="tag">wartet</span>' : ''}<span class="spacer"></span><button class="btn tiny" data-act="focus" data-p="${c.p}">📍</button><button class="btn tiny" data-act="cqx" data-k="${c.k}">✕</button></div>
    <div class="bar"><i style="width:${Math.min(100, (c.d || 0) / BUILDINGS[c.b].days * 100)}%"></i></div></div>`).join('');
  return `<h3>Bauen</h3>
    <p class="hint">Wähle ein Gebäude und klicke dann auf eine eigene Provinz. Es wird an ${slots} Baustellen gleichzeitig gebaut.</p>
    <div class="list">${Object.entries(BUILDINGS).map(([k, b]) => `<div class="item click ${ui.mode?.k === 'build' && ui.mode.b === k ? 'on' : ''}" data-act="buildmode" data-b="${k}">
      <div class="row"><span class="t">${b.name}</span><span class="spacer"></span><span>💰 ${b.cost} · ${b.days} Tage</span></div><div class="s">${b.desc} · max. ${b.max} pro Provinz</div></div>`).join('')}</div>
    <h4>Baustellen (${N.cq.length})</h4><div class="list">${q || '<p class="hint">Nichts im Bau.</p>'}</div>`;
}

// ---- Forschung
function panelResearch() {
  const N = N_(); if (!N) return noNation();
  const year = yearOf(S_().t);
  const slots = N.rs.map((r, i) => {
    const T = TECH[r.id];
    if (!T) return `<div class="slot">Platz ${i + 1}: <i>frei – wähle unten eine Forschung</i></div>`;
    const ahead = Math.max(0, T.y - year), speed = 1 / (1 + 0.6 * ahead), left = Math.ceil((T.d - r.p) / speed);
    return `<div class="slot busy"><div class="row"><b>${esc(T.name)}</b><span class="spacer"></span>noch ~${left} Tage <button class="btn tiny" data-act="resx" data-i="${i}">✕</button></div><div class="bar"><i style="width:${r.p / T.d * 100}%"></i></div></div>`;
  }).join('');
  const busy = new Set(N.rs.map(r => r.id));
  const cats = Object.entries(TECH_CATS).map(([c, name]) => {
    const list = TECHS.filter(t => t.cat === c).map(t => {
      const done = N.tech[t.id], active = busy.has(t.id), avail = t.req.every(q => N.tech[q]);
      const ahead = Math.max(0, t.y - year), days = Math.ceil(t.d * (1 + 0.6 * ahead));
      const tip = `${t.desc || ''} ${t.req.length ? 'Benötigt: ' + t.req.map(q => TECH[q].name).join(', ') : ''}`.trim();
      return `<div class="tech ${done ? 'done' : active ? 'active' : avail ? '' : 'locked'}" ${!done && !active && avail ? `data-act="research" data-id="${t.id}"` : ''} data-tip="${esc(tip)}">
        ${done ? '✔' : active ? '⏳' : avail ? '○' : '🔒'} ${esc(t.name)}<span class="y">${t.y}${!done ? ` · ${days} T.${ahead ? ' ⚠️' : ''}` : ''}</span></div>`;
    }).join('');
    return `<h4>${name}</h4><div class="tech-grid">${list}</div>`;
  }).join('');
  return `<h3>Forschung</h3><div class="list">${slots}</div>
    <p class="hint">Forschung vor ihrem Jahr (⚠️) dauert länger. Stufen bei Heer, Luftwaffe und Marine machen neue Einheiten stärker – alte kannst du im Militär-Menü modernisieren.</p>${cats}`;
}

// ---- Diplomatie
function relTags(t) {
  const S = S_(), m = me(), B = S.nat[t], out = [];
  if (!m) return '';
  if (atWar(S, m, t)) out.push('<span class="tag war">Krieg</span>');
  else if (allied(S, m, t)) out.push('<span class="tag ally">Verbündet</span>');
  if (B.capd) out.push('<span class="tag">kapituliert</span>');
  if (!B.major && !B.capd) { const r = B.rel?.[m] || 0; out.push(`<span class="tag ${r >= 50 ? 'ok' : r < 0 ? 'war' : ''}">${r > 0 ? '+' : ''}${r}</span>`); }
  if (B.pl) out.push('<span class="tag ok">Spieler</span>');
  return out.join('');
}
function panelDip() {
  const S = S_(), m = me(), N = N_();
  if (ui.dip && S.nat[ui.dip]) return dipDetail(ui.dip);
  const facs = Object.entries(S.fac || {}).map(([f, F]) => {
    const mem = Object.keys(S.nat).filter(t => S.nat[t].fac === f && !S.nat[t].capd);
    if (!mem.length) return '';
    return `<div class="item"><div class="row"><span class="t">🚩 ${esc(f)}</span><span class="spacer"></span><span class="s">Anführer: ${esc(S.nat[F.l]?.name)}</span></div>
      <div class="row wrap" style="margin-top:5px">${mem.map(t => `<img src="${emblem(t, 20)}" title="${esc(S.nat[t].name)}" data-act="dip" data-t="${t}" style="cursor:pointer;width:20px;height:20px;border-radius:3px">`).join('')}</div></div>`;
  }).join('');
  const myFac = N?.fac ? `<div class="row"><span>Deine Fraktion: <b>${esc(N.fac)}</b></span><span class="spacer"></span><button class="btn small" data-act="leave">Verlassen</button></div>`
    : N?.major ? `<div class="row"><input class="search" id="fac-name" placeholder="Name der neuen Fraktion" style="margin:0"><button class="btn small" data-act="newfac">Gründen</button></div>` : '';
  const q = ui.search.toLowerCase();
  const nats = Object.keys(S.nat).filter(t => t !== m && (!q || S.nat[t].name.toLowerCase().includes(q)))
    .sort((a, b) => (S.nat[b].major - S.nat[a].major) || (atWar(S, m, b) - atWar(S, m, a)) || S.nat[a].name.localeCompare(S.nat[b].name));
  const wars = m ? enemiesOf(S, m) : [];
  return `<h3>Diplomatie</h3>
    ${wars.length ? `<p><b>Im Krieg mit:</b> ${wars.map(t => `<a href="#" data-act="dip" data-t="${t}">${esc(S.nat[t].name)}</a>`).join(', ')}</p>` : '<p class="hint">Du bist mit niemandem im Krieg.</p>'}
    ${myFac}<h4>Fraktionen</h4><div class="list">${facs || '<p class="hint">Keine.</p>'}</div>
    <h4>Länder</h4><input class="search" id="dip-search" placeholder="Land suchen…" value="${esc(ui.search)}">
    <div>${nats.slice(0, 120).map(t => `<div class="nat-row" data-act="dip" data-t="${t}"><img src="${emblem(t, 22)}" alt=""><span>${esc(S.nat[t].name)}</span><span class="tags">${relTags(t)}</span></div>`).join('')}</div>`;
}
function dipDetail(t) {
  const S = S_(), m = me(), B = S.nat[t], N = N_();
  const provs = S.prov.filter(p => p.c === t).length, divs = Object.values(S.div).filter(d => d.n === t).length;
  const war = m && atWar(S, m, t), ally = m && allied(S, m, t);
  const rel = B.rel?.[m] || 0;
  const leader = N?.fac && S.fac[N.fac]?.l === m;
  let acts = '';
  if (m && !B.capd && N) {
    if (!war && !ally) acts += `<button class="btn danger small" data-act="declare" data-t="${t}">⚔️ Krieg erklären</button>`;
    if (war) acts += `<button class="btn small" data-act="peace" data-t="${t}" data-k="white">🕊️ Frieden (Grenzen wie vorher)</button><button class="btn small" data-act="peace" data-t="${t}" data-k="statusquo">🕊️ Frieden (besetztes Land behalten)</button>`;
    if (!B.major && !war) acts += `<button class="btn small" data-act="improve" data-t="${t}">💬 Beziehung verbessern (60)</button>`;
    if (!war && !ally && (leader || (!N.fac && B.fac && S.fac[B.fac]?.l === t && B.pl))) acts += `<button class="btn small" data-act="offer" data-k="alliance" data-t="${t}">🤝 ${leader ? 'In Fraktion einladen' : 'Beitritt anfragen'}</button>`;
    if (!war && !ally && !B.acc?.[m]) acts += `<button class="btn small" data-act="offer" data-k="access" data-t="${t}">🛤️ Durchmarsch anfragen</button>`;
    if (!B.major && !war) acts += `<button class="btn small" data-act="guarantee" data-t="${t}">🛡️ ${N.gua?.[t] ? 'Garantie zurückziehen' : 'Unabhängigkeit garantieren'}</button>`;
    if (!war) acts += `<button class="btn small" data-act="tradeWith" data-t="${t}">⚖️ Handeln</button>`;
    if (!war) acts += `<span class="row"><input class="inp" id="gift-amt" type="number" min="1" value="100"><button class="btn small" data-act="gift" data-t="${t}">💰 Geld schenken</button></span>`;
  }
  return `<button class="btn ghost small" data-act="dip" data-t="">← Alle Länder</button>
    <div class="row" style="margin:6px 0 8px"><img src="${emblem(t, 36)}" style="width:36px;height:36px;border-radius:4px"><h3 style="margin:0">${esc(B.name)}</h3></div>
    <div class="row wrap">${relTags(t)}</div>
    <div class="kv" style="margin-top:8px">
      <span>Ideologie</span><span>${IDEO_NAME[B.ideo] || '–'}</span>
      <span>Fraktion</span><span>${esc(B.fac || '–')}</span>
      <span>Provinzen</span><span>${provs}</span><span>Divisionen</span><span>${divs}</span>
      ${!B.major ? `<span>Beziehung zu dir</span><span>${rel}</span>` : ''}
      <span>Gespielt von</span><span>${B.pl ? esc(Object.values(session.players).find(p => p.nat === t)?.nm || 'Spieler') : 'Computer'}</span>
      ${B.sur > 0.02 ? `<span>Kapitulation</span><span>${Math.round(B.sur * 100)} %</span>` : ''}
      ${!B.major ? `<span>Öl übrig</span><span>${fmt(surplus(S, M, t, 'oil'), 1)}/Tag</span><span>Stahl übrig</span><span>${fmt(surplus(S, M, t, 'steel'), 1)}/Tag</span>` : ''}
    </div>
    <div class="actions">${acts}</div>
    <p class="hint">Kleine Länder: Ab Beziehung 30 erlauben sie den Durchmarsch, ab 60 (gleiche Ideologie) bzw. 85 treten sie deiner Fraktion bei. Ein Krieg gegen ein Land zieht dessen Verbündete und Garantiemächte mit hinein.</p>
    <button class="btn small" data-act="locate" data-t="${t}">📍 Auf der Karte zeigen</button>`;
}

// ---- Handel
function panelTrade() {
  const S = S_(), m = me(), N = N_(); if (!N) return noNation();
  const offers = Object.entries(S.off || {}).filter(([, o]) => o.to === m).map(([id, o]) => `<div class="item"><div class="t">${esc(S.nat[o.f]?.name)}: ${offerText(o)}</div>
    <div class="actions"><button class="btn primary small" data-act="reply" data-id="${id}" data-y="1">Annehmen</button><button class="btn small" data-act="reply" data-id="${id}" data-y="0">Ablehnen</button></div></div>`).join('');
  const mine = Object.entries(S.trade || {}).filter(([, t]) => t.s === m || t.b === m).map(([id, t]) => {
    const buy = t.b === m, other = buy ? t.s : t.b;
    return `<div class="item"><div class="row"><img src="${emblem(other, 18)}" style="width:18px;height:18px"> <span>${buy ? 'Kauf von' : 'Verkauf an'} <b>${esc(S.nat[other]?.name)}</b></span><span class="spacer"></span><button class="btn tiny" data-act="tradex" data-id="${id}">✕</button></div>
      <div class="s">${t.q} ${t.r === 'oil' ? '🛢️ Öl' : '⛓️ Stahl'}/Tag × ${t.pr} = ${buy ? '−' : '+'}${fmt(t.q * t.pr, 1)} 💰/Tag${t.dq != null && buy && t.dq < t.q ? ` · ankommend ${t.dq}` : ''}</div></div>`;
  }).join('');
  const target = ui.tradeTarget && S.nat[ui.tradeTarget] ? ui.tradeTarget : '';
  const sellers = (r) => Object.keys(S.nat).filter(t => t !== m && !S.nat[t].capd && !atWar(S, t, m)).map(t => [t, surplus(S, M, t, r)]).filter(([, s]) => s >= 0.5).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const market = ['oil', 'steel'].map(r => `<h4>${r === 'oil' ? '🛢️ Öl kaufen' : '⛓️ Stahl kaufen'} <span class="hint">(Richtpreis ${BASE_PRICE[r]})</span></h4>
    <div class="list">${sellers(r).map(([t, s]) => `<div class="nat-row" data-act="tradeWith" data-t="${t}"><img src="${emblem(t, 20)}"><span>${esc(S.nat[t].name)}</span><span class="tags"><span class="tag ok">~${fmt(s, 1)}/Tag</span></span></div>`).join('') || '<p class="hint">Niemand hat etwas übrig.</p>'}</div>`).join('');
  const form = target ? `<h4>Handel mit ${esc(S.nat[target].name)}</h4>
    <div class="row wrap"><select id="tr-dir" class="inp" style="width:auto"><option value="buy">Kaufen</option><option value="sell">Verkaufen</option></select>
      <select id="tr-r" class="inp" style="width:auto"><option value="oil">Öl</option><option value="steel">Stahl</option></select>
      <input id="tr-q" class="inp" type="number" min="0.5" max="50" step="0.5" value="3"> /Tag zu <input id="tr-p" class="inp" type="number" min="0.5" max="20" step="0.1" value="3"> 💰
      <button class="btn primary small" data-act="tradeSend" data-t="${target}">Vorschlagen</button></div>
    <p class="hint">Computer-Länder verkaufen nur, was sie übrig haben, und nur bei guter Beziehung. Spieler bekommen dein Angebot zum Annehmen.</p>` : '';
  return `<h3>Handel</h3>
    ${offers ? `<h4>📨 Angebote an dich</h4><div class="list">${offers}</div>` : ''}
    ${form}
    <h4>Deine Verträge</h4><div class="list">${mine || '<p class="hint">Keine Handelsverträge.</p>'}</div>
    ${market}`;
}
function offerText(o) {
  const S = S_();
  if (o.k === 'trade') { const d = o.deal, buy = d.b === o.f; return `${buy ? 'möchte kaufen' : 'bietet an'}: ${d.q} ${d.r === 'oil' ? 'Öl' : 'Stahl'}/Tag für ${d.pr} 💰 pro Einheit`; }
  if (o.k === 'alliance') return S.nat[o.f].fac ? `lädt dich in die Fraktion „${esc(S.nat[o.f].fac)}“ ein` : 'möchte deiner Fraktion beitreten';
  if (o.k === 'access') return 'bittet um Durchmarschrecht durch dein Land';
  if (o.k === 'peace') return o.kind === 'statusquo' ? 'bietet Frieden an – jeder behält, was er besetzt hat' : 'bietet Frieden an – alle Grenzen wie vor dem Krieg';
  return '';
}

// ---- Wirtschaft
function panelEco() {
  const N = N_(); if (!N) return noNation();
  const inc = N.inc || {};
  const laws = Object.entries(LAWS).map(([k, L]) => `<div class="law ${N.law === k ? 'on' : ''}" data-act="law" data-k="${k}"><div><b>${L.name}</b>
    <div class="d">${L.desc} Industrie ×${L.ind}, Rüstung ×${L.mil}, Personal ×${L.mp}, Geld ×${L.money}</div></div></div>`).join('');
  return `<h3>Wirtschaft</h3>
    <h4>Geld pro Tag</h4><div class="kv"><span>Einnahmen</span><span>${fmt((inc.m || 0) + (inc.up || 0))}</span><span>Unterhalt der Truppen</span><span>−${fmt(inc.up)}</span>
      ${inc.cl ? `<span>Verluste durch U-Boote</span><span style="color:var(--red)">${inc.cl} %</span>` : ''}<span>Ergebnis</span><span>${sgn(inc.m)}</span></div>
    <h4>Rohstoffe pro Tag</h4><div class="kv"><span>Öl-Förderung</span><span>${fmt((inc.oil || 0), 1)} (nach Treibstoff)</span><span>Öl für Produktion</span><span>−${fmt(inc.usedOil, 1)}</span>
      <span>Stahl-Förderung</span><span>${fmt(inc.st, 1)}</span><span>Stahl für Produktion</span><span>−${fmt(inc.usedSt, 1)}</span></div>
    <h4>Industrie</h4><div class="kv"><span>Industriefabriken</span><span>${fmt(inc.ind)}</span><span>Rüstungsfabriken</span><span>${fmt(inc.mil)} → ${fmt(inc.pp)} PP</span><span>Werften</span><span>${fmt(inc.dock)} → ${fmt(inc.dpp)} PP</span>
      <span>Personal</span><span>${fmt(N.mp)}k (${sgn(inc.mp, 1)}/Tag)</span></div>
    <h4>Mobilmachung (Wechsel kostet 100)</h4><div class="laws">${laws}</div>
    ${N.nukes ? `<h4>☢️ Atombomben: ${N.nukes}</h4><button class="btn danger" data-act="nukemode">Ziel für Atombombe wählen</button>` : ''}`;
}

// ---- Militär
function panelMil() {
  const S = S_(), m = me(), N = N_(); if (!N) return noNation();
  const divs = Object.entries(S.div).filter(([, d]) => d.n === m);
  const byType = {};
  let old = 0, oldCost = 0;
  for (const [, d] of divs) { byType[d.t] = (byType[d.t] || 0) + 1; const cur = techTier(N, d.t); if (cur > d.tr) { old++; oldCost += unitCost(d.t, cur).m - unitCost(d.t, d.tr).m + unitCost(d.t, cur).m * 0.25; } }
  const byProv = {};
  for (const [id, d] of divs) { const k = d.sea >= 0 ? 'See' : d.p; (byProv[k] ||= []).push(id); }
  const armies = Object.entries(byProv).sort((a, b) => b[1].length - a[1].length).slice(0, 40).map(([p, ids]) => {
    const name = p === 'See' ? '⚓ Auf See' : M.provs[p].n;
    const fight = ids.some(id => S.div[id].att >= 0) ? '<span class="tag war">Angriff</span>' : S.bat[p] ? '<span class="tag war">verteidigt</span>' : '';
    return `<div class="item click" data-act="selDivs" data-ids="${ids.join(',')}"><div class="row"><span class="t">${esc(name)}</span>${fight}<span class="spacer"></span>${ids.length} Div.</div></div>`;
  }).join('');
  const wings = Object.entries(S.air).filter(([, a]) => a.n === m);
  const ships = Object.entries(S.ship).filter(([, s]) => s.n === m);
  const fleetZones = {};
  for (const [id, s] of ships) (fleetZones[s.z] ||= []).push(id);
  const airBases = {};
  for (const [id, a] of wings) (airBases[a.b] ||= []).push(id);
  const MI = { sup: 'Luftüberlegenheit', cas: 'Bodenangriff', bomb: 'Bombardierung', '': 'Bereit' };
  return `<h3>Militär</h3>
    <div class="kv"><span>Divisionen</span><span>${divs.length}</span>${Object.entries(byType).map(([t, n]) => `<span>${UNITS[t].name}</span><span>${n}</span>`).join('')}
      <span>Geschwader</span><span>${wings.length}</span><span>Schiffe</span><span>${ships.length}</span><span>Verlorene Divisionen</span><span>${N.stat?.lost || 0}</span></div>
    ${old ? `<button class="btn small" style="margin-top:8px" data-act="upgradeAll">⬆️ ${old} veraltete Divisionen modernisieren (~${fmt(oldCost)} 💰)</button>` : ''}
    <h4>Armeen</h4><div class="list">${armies || '<p class="hint">Keine Divisionen.</p>'}</div>
    <h4>Luftwaffe</h4><div class="list">${Object.entries(airBases).map(([b, ids]) => `<div class="item click" data-act="selAir" data-ids="${ids.join(',')}"><div class="row"><span class="t">✈️ ${esc(M.provs[b].n)}</span><span class="spacer"></span>${ids.length} Geschw.</div>
      <div class="s">${[...new Set(ids.map(id => MI[S.air[id].mi]))].join(', ')}</div></div>`).join('') || '<p class="hint">Keine Flugzeuge.</p>'}</div>
    <h4>Marine</h4><div class="list">${Object.entries(fleetZones).map(([z, ids]) => `<div class="item click" data-act="selShips" data-ids="${ids.join(',')}"><div class="row"><span class="t">⚓ ${esc(M.seas[z].n)}</span><span class="spacer"></span>${ids.length} Schiffe</div>
      <div class="s">${Object.entries(ids.reduce((o, id) => (o[S.ship[id].t] = (o[S.ship[id].t] || 0) + 1, o), {})).map(([t, n]) => `${n}× ${UNITS[t].name}`).join(', ')}</div></div>`).join('') || '<p class="hint">Keine Schiffe.</p>'}</div>`;
}

// ---- Chat
function panelChat() {
  const log = ui.log.slice(-60).map(e => `<div class="m ev">📅 ${esc(dateString(e.t).split(',')[0])}: ${esc(e.m)}</div>`).join('');
  const chat = ui.chat.slice(-60).map(c => `<div class="m"><b>${esc(c.nm)}${c.nat ? ` (${esc(NATIONS[c.nat]?.short || c.nat)})` : ''}:</b> ${esc(c.m)}</div>`).join('');
  return `<h3>Chat & Meldungen</h3>
    <h4>Chat</h4><div class="chat-log" style="height:220px">${chat || '<span class="hint">Noch keine Nachrichten.</span>'}</div>
    <form class="chat-form" id="game-chat"><input maxlength="300" placeholder="Nachricht an alle…"><button class="btn small">Senden</button></form>
    <h4>Meldungen</h4><div class="chat-log" style="height:260px">${log}</div>`;
}

// ---- Rangliste
function panelRank() {
  const S = S_(), sc = scores(S, M), meta = session.meta;
  const lim = meta.set?.limit || 'none';
  const limTxt = lim === 'none' ? 'Unbegrenzt' : lim.startsWith('y') ? `Bis ${lim.slice(1)}` : `${lim.slice(1)} Minuten (noch ${Math.max(0, Math.round((+lim.slice(1) * 60000 - (meta.el || 0)) / 60000))} Min.)`;
  return `<h3>Rangliste</h3><p class="hint">Siegpunkte = wichtige Städte und Hauptstädte, die man kontrolliert. Zeitlimit: ${limTxt}.</p>
    <h4>Nationen</h4>${sc.nations.slice(0, 14).map((n, i) => `<div class="score"><span>${i + 1}.</span><img src="${emblem(n.t, 24)}"><span>${esc(S.nat[n.t].name)}${n.pl ? ' 👤' : ''}${n.capd ? ' 🏳️' : ''}</span><b>${n.vp}</b></div>`).join('')}
    <h4>Fraktionen</h4>${sc.facs.map(f => `<div class="score"><span>🚩 ${esc(f.f)}</span><b>${f.vp}</b></div>`).join('') || '<p class="hint">Keine.</p>'}
    ${session.isHost ? '<h4>Host</h4><button class="btn danger small" data-act="endgame">Spiel jetzt beenden</button>' : ''}`;
}

// ------------------------------------------------------------------ Auswahl & Karte
function clearSel() { view.sel.divs.clear(); view.sel.air.clear(); view.sel.ships.clear(); ui.pending = null; view.dirty = true; }
function selCount() { return view.sel.divs.size + view.sel.air.size + view.sel.ships.size; }

function onMapClick(hit, e) {
  const S = S_(), m = me();
  if (!S) return;
  // besondere Modi
  if (ui.mode) {
    const mode = ui.mode;
    if (hit?.kind === 'prov' || hit?.p != null) {
      const p = hit.p;
      if (mode.k === 'build') { cmd({ type: 'build', b: mode.b, p }); return; }
      if (mode.k === 'airmis') { cmd({ type: 'airmis', ids: [...view.sel.air], mi: mode.mi, tg: p }); setMode(null); return; }
      if (mode.k === 'airbase') { cmd({ type: 'airbase', ids: [...view.sel.air], to: p }); setMode(null); return; }
      if (mode.k === 'nuke') { if (confirm(`Atombombe auf ${M.provs[p].n} werfen?`)) cmd({ type: 'nuke', p }); setMode(null); return; }
    }
    if (mode.k !== 'build') setMode(null);
  }
  if (hit?.kind === 'divs') {
    if (hit.n === m) {
      if (!e.shiftKey) clearSel();
      // Doppelklick-Ersatz: erneut auf ausgewählten Stapel klicken → nur diese
      hit.ids.forEach(id => view.sel.divs.add(id));
      ui.focus = null; view.focus = -1;
    } else { clearSel(); ui.focus = { kind: 'prov', p: hit.p }; view.focus = hit.p; }
  } else if (hit?.kind === 'ships') {
    if (hit.n === m) { if (!e.shiftKey) clearSel(); hit.ids.forEach(id => view.sel.ships.add(id)); ui.focus = null; }
    else if (view.sel.ships.size) { ui.pending = { kind: 'sea', z: hit.z }; }
    else { clearSel(); ui.focus = { kind: 'sea', z: hit.z }; }
  } else if (hit?.kind === 'air') {
    if (hit.n === m) { if (!e.shiftKey) clearSel(); hit.ids.forEach(id => view.sel.air.add(id)); ui.focus = null; }
  } else if (hit?.kind === 'battle') {
    ui.focus = { kind: 'battle', p: hit.p }; view.focus = hit.p;
  } else if (hit?.kind === 'prov') {
    if (view.sel.divs.size) { ui.pending = { kind: 'prov', p: hit.p }; view.focus = hit.p; }
    else if (view.sel.air.size) { ui.focus = { kind: 'prov', p: hit.p }; view.focus = hit.p; }
    else { clearSel(); ui.focus = { kind: 'prov', p: hit.p }; view.focus = hit.p; }
  } else if (hit?.kind === 'sea') {
    if (view.sel.ships.size) { ui.pending = { kind: 'sea', z: hit.z }; view.focus = -2 - hit.z; }
    else { clearSel(); ui.focus = { kind: 'sea', z: hit.z }; view.focus = -2 - hit.z; }
  } else { clearSel(); ui.focus = null; view.focus = -1; }
  view.dirty = true;
  renderSel();
}
function onMapRight(hit) {
  if (!hit) return;
  if (view.sel.divs.size && (hit.kind === 'prov' || hit.p != null)) { moveTo(hit.p); return; }
  if (view.sel.ships.size && (hit.kind === 'sea' || hit.z != null)) { cmd({ type: 'shipmove', ids: [...view.sel.ships], to: hit.z }); return; }
  if (view.sel.air.size && (hit.kind === 'prov' || hit.p != null)) { cmd({ type: 'airbase', ids: [...view.sel.air], to: hit.p }); }
}
function moveTo(p) {
  cmd({ type: 'move', ids: [...view.sel.divs], to: p });
  ui.pending = null; view.focus = -1;
  renderSel();
}
function onBox(x0, y0, x1, y1, add) {
  if (!add) clearSel();
  for (const id of view.divsInBox(x0, y0, x1, y1)) view.sel.divs.add(id);
  view.dirty = true; renderSel();
}
function onHover(p, e) {
  const tip = $('tooltip');
  if (p < 0 || !S_() || ui.mode?.k !== 'build') { tip.hidden = true; return; }
}
function setMode(mode) {
  ui.mode = mode;
  const hint = $('hint');
  view.highlight = null;
  if (!mode) { hint.hidden = true; view.dirty = true; renderPanel(true); return; }
  const S = S_(), m = me();
  let text = '';
  if (mode.k === 'build') {
    text = `🏗️ ${BUILDINGS[mode.b].name}: klicke auf eigene Provinzen.`;
    view.highlight = new Set(S.prov.map((P, i) => (P.o === m && P.c === m && (!BUILDINGS[mode.b].coastal || M.provs[i].seas.length) ? i : -1)).filter(i => i >= 0));
  }
  if (mode.k === 'airmis') text = '✈️ Klicke auf das Zielgebiet der Mission.';
  if (mode.k === 'airbase') text = '🛬 Klicke auf den neuen Flugplatz (eigenes Gebiet).';
  if (mode.k === 'nuke') text = '☢️ Klicke auf eine feindliche Provinz.';
  hint.innerHTML = `<span>${text}</span><button class="btn small" data-act="endmode">Fertig</button>`;
  hint.hidden = false; view.dirty = true;
}

function renderSel() {
  const box = $('selbox'), S = S_(), m = me();
  if (!S || !view) return;
  if (box.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement?.tagName)) return;
  let html = '';
  if (view.sel.divs.size) html = selDivsHTML();
  else if (view.sel.ships.size) html = selShipsHTML();
  else if (view.sel.air.size) html = selAirHTML();
  else if (ui.focus?.kind === 'battle' && S.bat[ui.focus.p]) html = battleHTML(ui.focus.p);
  else if (ui.focus?.kind === 'prov') html = provHTML(ui.focus.p);
  else if (ui.focus?.kind === 'sea') html = seaHTML(ui.focus.z);
  box.hidden = !html;
  if (html) box.innerHTML = `<button class="close" data-act="closeSel">✕</button>${html}`;
}

function bars(hp, org) { return `<div class="bar" title="Stärke"><i style="width:${Math.max(0, Math.min(100, hp * 100))}%"></i></div><div class="bar org" title="Organisation"><i style="width:${Math.max(0, Math.min(100, org * 100))}%"></i></div>`; }
function divStatus(d) {
  const S = S_();
  if (d.rt) return '↩︎ zieht sich zurück';
  if (d.att >= 0) return `⚔️ greift ${M.provs[d.att].n} an`;
  if (d.sea >= 0) return `⚓ auf See (${M.seas[d.sea].n})`;
  if (d.path?.length) { const last = d.path[d.path.length - 1]; return `→ ${last >= 0 ? M.provs[last].n : M.seas[-last - 1].n}`; }
  if (S.bat[d.p]) return '🛡️ verteidigt';
  return d.ns ? '⚠️ ohne Versorgung' : 'bereit';
}
function selDivsHTML() {
  const S = S_(), N = N_(), ids = [...view.sel.divs].filter(id => S.div[id]);
  const types = {};
  let hp = 0, org = 0, old = 0;
  for (const id of ids) { const d = S.div[id], st = statsOf(S, d); types[d.t] = (types[d.t] || 0) + 1; hp += d.hp / st.hp; org += d.org / st.org; if (techTier(N, d.t) > d.tr) old++; }
  const pend = ui.pending?.kind === 'prov' ? ui.pending.p : null;
  let go = '';
  if (pend != null) {
    const c = S.prov[pend].c, enemy = atWar(S, me(), c);
    go = `<button class="btn ${enemy ? 'danger' : 'primary'} go" data-act="go" data-p="${pend}">${enemy ? '⚔️ Angreifen' : '▶ Marschieren nach'} ${esc(M.provs[pend].n)}</button>`;
  }
  return `<h3>${ids.length} Division${ids.length > 1 ? 'en' : ''}</h3>
    <div class="s">${Object.entries(types).map(([t, n]) => `${n}× ${UNITS[t].name}`).join(' · ')}</div>
    ${bars(hp / ids.length, org / ids.length)}
    ${go || '<p class="hint" style="margin:6px 0">Ziel auf der Karte anklicken (Maus: Rechtsklick bewegt sofort). Mit Umschalt + Ziehen wählst du mehrere aus.</p>'}
    <div class="actions"><button class="btn small" data-act="stop">⏹ Halt</button>${old ? `<button class="btn small" data-act="upgrade">⬆️ Modernisieren (${old})</button>` : ''}<button class="btn small" data-act="split">½ Teilen</button><button class="btn small" data-act="disband">Auflösen</button></div>
    <div style="margin-top:8px">${ids.slice(0, 40).map(id => { const d = S.div[id], st = statsOf(S, d); return `<div class="divrow"><span><b>${UNITS[d.t].name} ${TIER_NAMES[d.tr]}</b><br><span class="s">${esc(divStatus(d))}</span></span>${`<div class="bar"><i style="width:${d.hp / st.hp * 100}%"></i></div><div class="bar org"><i style="width:${d.org / st.org * 100}%"></i></div>`}</div>`; }).join('')}</div>`;
}
function selShipsHTML() {
  const S = S_(), ids = [...view.sel.ships].filter(id => S.ship[id]);
  const pend = ui.pending?.kind === 'sea' ? ui.pending.z : null;
  const MI = { patrol: 'Patrouille', raid: 'Konvois jagen', dock: 'Hafen/Reparatur' };
  return `<h3>${ids.length} Schiff${ids.length > 1 ? 'e' : ''}</h3>
    ${pend != null ? `<button class="btn primary go" data-act="shipgo" data-z="${pend}">▶ Fahren nach ${esc(M.seas[pend].n)}</button>` : '<p class="hint" style="margin:6px 0">Meereszone anklicken, um dorthin zu fahren. Mit Schiffen in der Zone sind Truppentransporte sicherer.</p>'}
    <div class="actions">${Object.entries(MI).map(([k, l]) => `<button class="btn small" data-act="shipmis" data-mi="${k}">${l}</button>`).join('')}<button class="btn small" data-act="upgrade">⬆️ Modernisieren</button></div>
    <div style="margin-top:8px">${ids.slice(0, 40).map(id => { const s = S.ship[id], st = statsOf(S, s); return `<div class="divrow"><span><b>${UNITS[s.t].name} ${TIER_NAMES[s.tr]}</b><br><span class="s">${esc(M.seas[s.z].n)} · ${MI[s.mi] || ''}${s.path?.length ? ' · fährt' : ''}</span></span><div class="bar"><i style="width:${s.hp / st.hp * 100}%"></i></div><span></span></div>`; }).join('')}</div>`;
}
function selAirHTML() {
  const S = S_(), ids = [...view.sel.air].filter(id => S.air[id]);
  const MI = { sup: 'Luftüberlegenheit', cas: 'Bodenangriff', bomb: 'Bombardierung', '': 'Bereit' };
  return `<h3>${ids.length} Geschwader</h3>
    <p class="hint" style="margin:4px 0">Wähle eine Mission und dann das Zielgebiet. Jäger: Luftüberlegenheit. Sturzkampf: Bodenangriff in Schlachten. Bomber: Fabriken zerstören.</p>
    <div class="actions"><button class="btn small" data-act="airmode" data-mi="sup">🛡️ Luftüberlegenheit</button><button class="btn small" data-act="airmode" data-mi="cas">💥 Bodenangriff</button><button class="btn small" data-act="airmode" data-mi="bomb">🏭 Bombardieren</button>
      <button class="btn small" data-act="airstop">⏹ Landen</button><button class="btn small" data-act="airbasemode">🛬 Verlegen</button><button class="btn small" data-act="upgrade">⬆️ Modernisieren</button></div>
    <div style="margin-top:8px">${ids.map(id => { const a = S.air[id], st = statsOf(S, a); return `<div class="divrow"><span><b>${UNITS[a.t].name} ${TIER_NAMES[a.tr]}</b><br><span class="s">${esc(M.provs[a.b].n)} · ${MI[a.mi] || ''}${a.tg >= 0 ? ' → ' + esc(M.provs[a.tg].n) : ''} · ${fmt(st.range)} km</span></span><div class="bar"><i style="width:${a.hp}%"></i></div><span></span></div>`; }).join('')}</div>`;
}
function provHTML(p) {
  const S = S_(), P = S.prov[p], mp = M.provs[p], m = me();
  const own = P.o === m && P.c === m;
  const here = Object.entries(S.div).filter(([, d]) => d.p === p && d.sea < 0);
  const mine = here.filter(([, d]) => d.n === m).map(([id]) => id);
  const others = {};
  for (const [, d] of here) if (d.n !== m) others[d.n] = (others[d.n] || 0) + 1;
  const queued = (b) => (N_()?.cq || []).filter(c => c.p === p && c.b === b).length;
  return `<h3>${esc(mp.n)}</h3>
    <div class="row wrap"><img src="${emblem(P.c, 18)}" style="width:18px;height:18px"> ${esc(S.nat[P.c]?.name)} ${P.c !== P.o ? `<span class="tag war">besetzt (gehört ${esc(S.nat[P.o]?.name)})</span>` : ''}</div>
    <div class="kv" style="margin-top:6px"><span>Gelände</span><span>${TERRAIN[mp.t].name}${TERRAIN[mp.t].atk ? ` (Angriff ${Math.round(TERRAIN[mp.t].atk * 100)} %)` : ''}</span>
      <span>Siegpunkte</span><span>${mp.vp}</span><span>Bevölkerung</span><span>${fmt(mp.pop)}k</span>
      <span>Fabriken</span><span>🏭 ${P.ind} · ⚙️ ${P.mil} · ⚓ ${P.dock}</span><span>Festung / Flak</span><span>${P.fort} / ${P.aa}</span>
      ${mp.oil || mp.st ? `<span>Rohstoffe</span><span>${mp.oil ? '🛢️ ' + fmt(mp.oil * 0.8, 1) : ''} ${mp.st ? '⛓️ ' + fmt(mp.st * 0.6, 1) : ''}</span>` : ''}
      ${P.dmg > 0.01 ? `<span>Bombenschäden</span><span>${Math.round(P.dmg * 100)} %</span>` : ''}
      <span>Küste</span><span>${mp.seas.length ? mp.seas.map(z => M.seas[z].n).join(', ') : 'nein'}</span></div>
    ${own ? `<h4>Bauen</h4><div class="actions">${Object.entries(BUILDINGS).filter(([, b]) => !b.coastal || mp.seas.length).map(([k, b]) => `<button class="btn tiny" data-act="buildHere" data-b="${k}" data-p="${p}" ${P[k] + queued(k) >= b.max ? 'disabled' : ''}>${b.name} (${b.cost})${queued(k) ? ` ⏳${queued(k)}` : ''}</button>`).join('')}</div>` : ''}
    ${mine.length ? `<button class="btn small" style="margin-top:8px" data-act="selDivs" data-ids="${mine.join(',')}">Deine ${mine.length} Divisionen auswählen</button>` : ''}
    ${Object.keys(others).length ? `<p class="s">Fremde Truppen: ${Object.entries(others).map(([t, n]) => `${esc(S.nat[t]?.name)} ${n}`).join(', ')}</p>` : ''}
    ${!own && P.c !== m ? `<button class="btn ghost small" data-act="dip" data-t="${P.c}">Diplomatie mit ${esc(S.nat[P.c]?.name)}</button>` : ''}`;
}
function seaHTML(z) {
  const S = S_(), m = me();
  const ships = Object.entries(S.ship).filter(([, s]) => s.z === z);
  const by = {};
  for (const [id, s] of ships) (by[s.n] ||= []).push(id);
  return `<h3>🌊 ${esc(M.seas[z].n)}</h3>${S.nb?.[z] ? '<p><span class="tag war">Seeschlacht!</span></p>' : ''}
    ${Object.entries(by).map(([t, ids]) => `<div class="item ${t === m ? 'click' : ''}" ${t === m ? `data-act="selShips" data-ids="${ids.join(',')}"` : ''}><div class="row"><img src="${emblem(t, 18)}" style="width:18px;height:18px"> <b>${esc(S.nat[t]?.name)}</b><span class="spacer"></span>${ids.length}</div>
    <div class="s">${Object.entries(ids.reduce((o, id) => (o[S.ship[id].t] = (o[S.ship[id].t] || 0) + 1, o), {})).map(([k, n]) => `${n}× ${UNITS[k].name}`).join(', ')}</div></div>`).join('') || '<p class="hint">Keine Schiffe.</p>'}`;
}
function battleHTML(p) {
  const S = S_(), B = S.bat[p];
  const atk = Object.values(S.div).filter(d => d.att === p), def = Object.values(S.div).filter(d => d.p === p && d.sea < 0 && !d.rt && atk.some(a => atWar(S, a.n, d.n)));
  const row = (d) => { const st = statsOf(S, d); return `<div class="divrow"><span>${UNITS[d.t].name} ${TIER_NAMES[d.tr]} <span class="s">${esc(S.nat[d.n].name)}</span></span><div class="bar"><i style="width:${d.hp / st.hp * 100}%"></i></div><div class="bar org"><i style="width:${d.org / st.org * 100}%"></i></div></div>`; };
  const P = S.prov[p], ter = TERRAIN[M.provs[p].t];
  const days = Math.floor((S.t - (B.st || S.t)) / TICKS_PER_DAY);
  const tot = (B.oa || 0) + (B.od || 0) || 1;
  return `<h3>⚔️ Schlacht um ${esc(M.provs[p].n)}</h3>
    <div class="s">Tag ${days + 1} · Gelände: ${ter.name}${P.fort ? ` · Festung ${P.fort}` : ''}${B.air ? ` · Luftlage ${B.air > 0 ? 'Angreifer' : 'Verteidiger'} +${Math.abs(B.air)} %` : ''}</div>
    <div class="bar" style="height:10px;margin:8px 0;background:${nationColor(B.d)}"><i style="width:${(B.oa || 0) / tot * 100}%;background:${nationColor(B.a)}"></i></div>
    <div class="row"><b>Angreifer (${atk.length})</b><span class="spacer"></span><span class="s">Verluste ${fmt(B.la)}</span></div>${atk.slice(0, 16).map(row).join('')}
    <div class="row" style="margin-top:8px"><b>Verteidiger (${def.length})</b><span class="spacer"></span><span class="s">Verluste ${fmt(B.ld)}</span></div>${def.slice(0, 16).map(row).join('')}
    <p class="hint">Grün = Stärke, Blau = Organisation. Wer keine Organisation mehr hat, zieht sich zurück. Ohne Rückzugsweg wird eine Division vernichtet.</p>`;
}

// ------------------------------------------------------------------ Meldungen, Angebote
function onEvent(e) {
  const key = `${e.t}|${e.m}`;
  if (ui.seenEv.has(key)) return;
  ui.seenEv.add(key);
  ui.log.push(e);
  if (ui.panel === 'chat') renderPanel();
  const m = me();
  const relevant = e.k === 'big' || (m && (e.n || []).includes(m)) || (e.k === 'war' && session?.meta?.st === 'run');
  if (relevant && Date.now() - (ui.started || 0) > 1500) toast(e.m, e.k === 'war' ? 'war' : e.k === 'big' ? 'big' : '', e.p);
}
function checkOffers(S) {
  const m = me();
  for (const [id, o] of Object.entries(S.off || {})) {
    if (o.to !== m || ui.seenOff.has(id)) continue;
    ui.seenOff.add(id);
    const el = toast(`📨 ${esc(S.nat[o.f]?.name)} ${offerText(o)}`, 'big', null, 20000, true);
    el.insertAdjacentHTML('beforeend', `<div class="actions"><button class="btn primary small" data-act="reply" data-id="${id}" data-y="1">Annehmen</button><button class="btn small" data-act="reply" data-id="${id}" data-y="0">Ablehnen</button></div>`);
  }
  renderTabs();
}
function toast(text, kind = '', p = null, ms = 6000, raw = false) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = raw ? text : esc(text);
  if (p != null && p >= 0) { el.style.cursor = 'pointer'; el.onclick = (ev) => { if (ev.target.closest('button')) return; view?.lookAt(M.provs[p].x, M.provs[p].y, Math.max(view.scale, 2.5)); }; }
  const box = $('toasts');
  box.prepend(el);
  while (box.children.length > 5) box.lastChild.remove();
  setTimeout(() => el.remove(), ms);
  return el;
}
function showEnd(res) {
  if (!res) return;
  const S = S_();
  $('modal-body').innerHTML = `<h2>🏁 Spielende</h2><p>Stand am ${esc(dateString(res.t).split(',')[0])}.</p>
    <h3>Fraktionen</h3>${res.facs.map((f, i) => `<div class="score">${i === 0 ? '🥇' : ''} 🚩 ${esc(f.f)}<b>${f.vp}</b></div>`).join('') || '<p class="hint">Keine.</p>'}
    <h3 style="margin-top:12px">Nationen</h3>${res.nations.slice(0, 10).map((n, i) => `<div class="score">${i + 1}. <img src="${emblem(n.t, 24)}"> ${esc(S?.nat?.[n.t]?.name || n.t)}${n.capd ? ' 🏳️' : ''}<b>${n.vp}</b></div>`).join('')}
    <div class="actions" style="margin-top:14px"><button class="btn" data-act="closeModal">Karte ansehen</button><button class="btn primary" data-act="newgame">Neues Spiel</button></div>`;
  $('modal').hidden = false;
}
function showHelp() {
  $('modal-body').innerHTML = `<h2>Kurzanleitung</h2><div class="help">
    <p><b>Ziel:</b> Kontrolliere am Ende die meisten Siegpunkte (wichtige Städte) – oder bring deine Gegner zur Kapitulation.</p>
    <p><b>Zeit:</b> Die Zeit läuft für alle gleichzeitig. <kbd>Leertaste</kbd> pausiert, <kbd>1</kbd>–<kbd>5</kbd> ändern das Tempo.</p>
    <p><b>Armee:</b> Klicke auf ein Truppensymbol, dann auf das Ziel (oder Rechtsklick). Feindliche Provinz = Angriff. <kbd>Umschalt</kbd> + Ziehen wählt viele aus. Kämpfe dauern mehrere Tage: Organisation (blau) sinkt, wer leer ist, zieht sich zurück.</p>
    <p><b>Was zählt im Kampf:</b> Anzahl, Stufe (Forschung), Panzerung gegen Durchschlag, Gelände, Festungen, Luftherrschaft, Versorgung und Öl.</p>
    <p><b>Übers Meer:</b> Truppen fahren automatisch per Schiff, wenn das Ziel nur so erreichbar ist. Feindliche Flotten versenken ungeschützte Transporte – schick eigene Schiffe mit.</p>
    <p><b>Luftwaffe:</b> Geschwader anklicken, Mission wählen, Zielgebiet anklicken. Reichweite beachten, ggf. näher verlegen.</p>
    <p><b>Wirtschaft:</b> Industriefabriken bringen Geld, Rüstungsfabriken Produktion, Werften Schiffe. Öl und Stahl kannst du fördern oder kaufen.</p>
    <p><b>Diplomatie:</b> Kleine Länder kannst du erobern oder mit Geld und Diplomatie zu Verbündeten machen. Spieler schicken sich Angebote (Bündnis, Frieden, Handel).</p>
    <p><b>Gruppencode:</b> Freunde treten mit dem Code bei und können auch mitten im Spiel eine freie Nation übernehmen.</p></div>
    <div class="actions"><button class="btn primary" data-act="closeModal">Los geht's</button></div>`;
  $('modal').hidden = false;
}

// ------------------------------------------------------------------ Klicks (Delegation)
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const a = el.dataset.act, d = el.dataset;
  if (el.tagName === 'A') e.preventDefault();
  switch (a) {
    case 'pick': try { await session.pickNation(d.t); renderLobby(); } catch (err) { $('lobby-msg').textContent = err.message; } break;
    case 'take': try { await session.pickNation(d.t); ui.spectate = false; toast('Nation übernommen!'); } catch (err) { toast(err.message, 'err'); } break;
    case 'tab': ui.panel = ui.panel === d.k ? '' : d.k; if (d.k !== 'dip') ui.dip = ''; renderPanel(true); renderTabs(); break;
    case 'closePanel': ui.panel = ''; renderPanel(); renderTabs(); break;
    case 'pause': cmd({ type: 'pause', p: !session.meta.pause }); break;
    case 'speed': cmd({ type: 'speed', spd: +d.s }); break;
    case 'menu': {
      $('modal-body').innerHTML = `<h2>Menü</h2><p>Gruppencode: <b style="font-size:1.3rem;letter-spacing:.15em">${session.code}</b></p>
        <div class="list"><button class="btn" data-act="copyLink">🔗 Einladungslink kopieren</button><button class="btn" data-act="help">❓ Kurzanleitung</button>
        <button class="btn" data-act="toLobby">👥 Spieler & Nation wechseln</button><button class="btn danger" data-act="quit">🚪 Spiel verlassen</button>
        <button class="btn primary" data-act="closeModal">Zurück zum Spiel</button></div>`;
      $('modal').hidden = false; break;
    }
    case 'copyLink': navigator.clipboard?.writeText(`${location.origin}${location.pathname}?code=${session.code}`); toast('Link kopiert!'); break;
    case 'help': showHelp(); break;
    case 'toLobby': $('modal').hidden = true; ui.spectate = false; show('screen-lobby'); renderLobby(); break;
    case 'quit': session.leave(); location.href = location.pathname; break;
    case 'newgame': session.leave(); location.href = location.pathname; break;
    case 'closeModal': $('modal').hidden = true; break;
    case 'endgame': if (confirm('Spiel für alle beenden?')) session.endGame(); break;
    case 'mapmode': view.mode = d.k; view.dirty = true; renderModebar(); break;
    case 'home': { const N = N_(); if (N) view.lookAt(M.provs[N.cap].x, M.provs[N.cap].y, Math.max(view.scale, 2)); break; }
    case 'closeSel': clearSel(); ui.focus = null; view.focus = -1; renderSel(); break;
    // Produktion
    case 'prod': cmd({ type: 'prod', t: d.t, c: +d.c, f: UNITS[d.t].cat === 'sea' ? 1 : 2 }); break;
    case 'pq': cmd({ type: 'prodset', k: d.k, dir: +d.dir }); break;
    case 'pqf': cmd({ type: 'prodset', k: d.k, f: +d.f }); break;
    case 'pqc': if (+d.c < 1) cmd({ type: 'prodcancel', k: d.k }); else cmd({ type: 'prodset', k: d.k, c: +d.c }); break;
    case 'pqx': cmd({ type: 'prodcancel', k: d.k }); break;
    // Bauen
    case 'buildmode': setMode(ui.mode?.k === 'build' && ui.mode.b === d.b ? null : { k: 'build', b: d.b }); renderPanel(true); break;
    case 'buildHere': cmd({ type: 'build', b: d.b, p: +d.p }); break;
    case 'cqx': cmd({ type: 'buildcancel', k: d.k }); break;
    case 'endmode': setMode(null); break;
    case 'focus': { const p = +d.p; view.lookAt(M.provs[p].x, M.provs[p].y, Math.max(view.scale, 2.5)); ui.focus = { kind: 'prov', p }; view.focus = p; renderSel(); break; }
    // Forschung
    case 'research': {
      const N = N_(); const slot = N.rs.findIndex(r => !r.id);
      if (slot < 0) { toast('Alle Forschungsplätze sind belegt. Brich eine Forschung ab (✕).', 'err'); break; }
      cmd({ type: 'research', slot, id: d.id }); break;
    }
    case 'resx': cmd({ type: 'research', slot: +d.i, id: '' }); break;
    // Diplomatie
    case 'dip': ui.panel = 'dip'; ui.dip = d.t || ''; renderPanel(true); renderTabs(); break;
    case 'declare': if (confirm(`${S_().nat[d.t].name} wirklich den Krieg erklären? Verbündete beider Seiten ziehen mit.`)) cmd({ type: 'declare', target: d.t }); break;
    case 'peace': cmd({ type: 'offer', k: 'peace', target: d.t, kind: d.k }); break;
    case 'improve': cmd({ type: 'improve', target: d.t }); break;
    case 'offer': cmd({ type: 'offer', k: d.k, target: d.t }); break;
    case 'guarantee': cmd({ type: 'guarantee', target: d.t }); break;
    case 'gift': cmd({ type: 'gift', target: d.t, amount: +$('gift-amt').value }); break;
    case 'newfac': cmd({ type: 'faction', name: $('fac-name').value }); break;
    case 'leave': if (confirm('Fraktion verlassen?')) cmd({ type: 'leave' }); break;
    case 'locate': { const S = S_(); const i = S.nat[d.t].cap; const p = S.prov[i]?.c === d.t ? i : S.prov.findIndex(x => x.c === d.t); if (p >= 0) view.lookAt(M.provs[p].x, M.provs[p].y, Math.max(view.scale, 2)); break; }
    // Handel
    case 'tradeWith': ui.panel = 'trade'; ui.tradeTarget = d.t; renderPanel(true); renderTabs(); break;
    case 'tradeSend': cmd({ type: 'trade', target: d.t, dir: $('tr-dir').value, r: $('tr-r').value, q: +$('tr-q').value, pr: +$('tr-p').value }); break;
    case 'tradex': cmd({ type: 'tradecancel', id: d.id }); break;
    case 'reply': cmd({ type: 'reply', id: d.id, yes: d.y === '1' }); el.closest('.toast')?.remove(); break;
    // Wirtschaft
    case 'law': if (N_().law !== d.k) cmd({ type: 'law', law: d.k }); break;
    case 'nukemode': setMode({ k: 'nuke' }); break;
    // Militär
    case 'selDivs': clearSel(); d.ids.split(',').forEach(id => view.sel.divs.add(id)); centerOn(d.ids.split(',')[0], 'div'); renderSel(); break;
    case 'selAir': clearSel(); d.ids.split(',').forEach(id => view.sel.air.add(id)); centerOn(d.ids.split(',')[0], 'air'); renderSel(); break;
    case 'selShips': clearSel(); d.ids.split(',').forEach(id => view.sel.ships.add(id)); centerOn(d.ids.split(',')[0], 'ship'); renderSel(); break;
    case 'upgradeAll': cmd({ type: 'upgrade', ids: Object.keys(S_().div).filter(id => S_().div[id].n === me()) }); break;
    // Auswahl
    case 'go': moveTo(+d.p); break;
    case 'stop': cmd({ type: 'stop', ids: [...view.sel.divs] }); break;
    case 'disband': if (confirm('Ausgewählte Divisionen auflösen?')) { cmd({ type: 'disband', ids: [...view.sel.divs] }); clearSel(); } break;
    case 'split': { const ids = [...view.sel.divs]; ids.slice(Math.ceil(ids.length / 2)).forEach(id => view.sel.divs.delete(id)); view.dirty = true; renderSel(); break; }
    case 'upgrade': cmd({ type: 'upgrade', ids: [...view.sel.divs, ...view.sel.air, ...view.sel.ships] }); break;
    case 'shipgo': cmd({ type: 'shipmove', ids: [...view.sel.ships], to: +d.z }); ui.pending = null; view.focus = -1; renderSel(); break;
    case 'shipmis': cmd({ type: 'shipmis', ids: [...view.sel.ships], mi: d.mi }); break;
    case 'airmode': setMode({ k: 'airmis', mi: d.mi }); break;
    case 'airbasemode': setMode({ k: 'airbase' }); break;
    case 'airstop': cmd({ type: 'airmis', ids: [...view.sel.air], mi: '' }); break;
  }
});
function centerOn(id, coll) {
  const S = S_(), u = S[coll]?.[id]; if (!u) return;
  const node = coll === 'ship' ? M.seas[u.z] : coll === 'air' ? M.provs[u.b] : (u.sea >= 0 ? M.seas[u.sea] : M.provs[u.p]);
  view.lookAt(node.x, node.y, Math.max(view.scale, 2.2));
}
document.addEventListener('input', (e) => {
  if (e.target.id === 'dip-search') { ui.search = e.target.value; const pos = e.target.selectionStart; renderPanel(true); const i = $('dip-search'); if (i) { i.focus(); i.setSelectionRange(pos, pos); } }
});
document.addEventListener('submit', (e) => {
  if (e.target.id === 'game-chat') { e.preventDefault(); const i = e.target.querySelector('input'); session?.chat(i.value); i.value = ''; }
});
// Tooltips
document.addEventListener('pointerover', (e) => {
  const el = e.target.closest?.('[data-tip]'); const tip = $('tooltip');
  if (!el || !el.dataset.tip || e.pointerType === 'touch') { tip.hidden = true; return; }
  tip.textContent = el.dataset.tip; tip.hidden = false;
  const r = el.getBoundingClientRect();
  tip.style.left = Math.min(window.innerWidth - 270, r.left) + 'px'; tip.style.top = (r.bottom + 6) + 'px';
});
function onKey(e) {
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); cmd({ type: 'pause', p: !session.meta.pause }); }
  else if (/^Digit[1-5]$/.test(e.code)) cmd({ type: 'speed', spd: +e.code.slice(5) });
  else if (e.key === 'Escape') { setMode(null); clearSel(); ui.focus = null; view.focus = -1; renderSel(); $('modal').hidden = true; }
}

ui.started = Date.now();
window.__f39 = { get view() { return view; }, get session() { return session; }, ui, M: () => M };
boot();
