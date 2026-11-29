// Spieldaten: Nationen, Einheiten, Forschung, Gebäude.
// Alles Zahlen sind Spielwerte, keine historischen Statistiken.

export const MAJORS = ['GER', 'ENG', 'FRA', 'SOV', 'USA', 'JAP', 'ITA'];
export const TICK_HOURS = 2;                 // ein Simulationsschritt = 2 Spielstunden
export const TICKS_PER_DAY = 24 / TICK_HOURS;
export const START_DATE = Date.UTC(1939, 8, 1);  // 1. September 1939
// Echtzeit-Sekunden pro Spieltag je Geschwindigkeit (0 = Pause)
export const SPEEDS = [0, 4, 2, 1, 0.5, 0.2];

export const NATIONS = {
  GER: { name: 'Deutsches Reich', short: 'Deutschland', color: '#7a8069', ideo: 'achse', ind: 32, mil: 30, dock: 6,
         mp: 1300, money: 900, emblem: 'cross', desc: 'Starke Armee und Panzer, wenig Öl. Krieg mit Polen hat begonnen.' },
  ENG: { name: 'Großbritannien', short: 'Großbritannien', color: '#c4553f', ideo: 'demo', ind: 38, mil: 18, dock: 16,
         mp: 900, money: 1200, emblem: 'roundel', desc: 'Größte Flotte der Welt, Weltreich mit Kolonien. Im Krieg mit Deutschland.' },
  FRA: { name: 'Frankreich', short: 'Frankreich', color: '#4a6fb5', ideo: 'demo', ind: 30, mil: 20, dock: 8,
         mp: 1000, money: 1000, emblem: 'roundelF', desc: 'Große Armee hinter der Maginot-Linie, Kolonien in Afrika und Asien.' },
  SOV: { name: 'Sowjetunion', short: 'Sowjetunion', color: '#9b3b3b', ideo: 'komm', ind: 38, mil: 34, dock: 5,
         mp: 2500, money: 900, emblem: 'star', desc: 'Riesiges Land, viele Soldaten und Rohstoffe. Noch neutral.' },
  USA: { name: 'Vereinigte Staaten', short: 'USA', color: '#5b8a4e', ideo: 'demo', ind: 60, mil: 14, dock: 14,
         mp: 1200, money: 1800, emblem: 'starW', desc: 'Stärkste Industrie der Welt, aber kaum Armee. Neutral.' },
  JAP: { name: 'Japanisches Kaiserreich', short: 'Japan', color: '#d2b04c', ideo: 'achse', ind: 22, mil: 20, dock: 12,
         mp: 1000, money: 800, emblem: 'sun', desc: 'Starke Flotte mit Flugzeugträgern. Krieg in China seit 1937.' },
  ITA: { name: 'Königreich Italien', short: 'Italien', color: '#5f9e78', ideo: 'achse', ind: 18, mil: 14, dock: 7,
         mp: 800, money: 700, emblem: 'roundelI', desc: 'Kontrolliert das Mittelmeer und Libyen. Noch nicht im Krieg.' },
};

// Kleine Länder, die etwas stärker sind als der Rest
export const MINOR_POWER = {
  POL: { ind: 9, mil: 6, mp: 600, inf: 26 }, CHI: { ind: 8, mil: 6, mp: 3000, inf: 58 }, SPA: { ind: 6, mil: 3, inf: 8 },
  CAN: { ind: 8, mil: 2, inf: 4 }, AST: { ind: 6, mil: 2, inf: 4 }, SAF: { ind: 3, mil: 1, inf: 3 }, NZL: { ind: 1, mil: 0, inf: 1 },
  SWE: { ind: 7, mil: 3, inf: 8 }, TUR: { ind: 4, mil: 3, inf: 14 }, ROM: { ind: 5, mil: 3, inf: 14 },
  HUN: { ind: 4, mil: 3, inf: 8 }, YUG: { ind: 4, mil: 2, inf: 14 }, BEL: { ind: 6, mil: 3, inf: 12 },
  HOL: { ind: 6, mil: 2, inf: 8 }, CZE: { ind: 0, mil: 0, inf: 0 }, BRA: { ind: 5, mil: 1, inf: 6 },
  ARG: { ind: 4, mil: 1, inf: 5 }, MEX: { ind: 3, mil: 1, inf: 4 }, FIN: { ind: 3, mil: 2, inf: 9 },
  GRE: { ind: 2, mil: 2, inf: 8 }, NOR: { ind: 3, mil: 1, inf: 4 }, PER: { ind: 2, mil: 1, inf: 6 },
  BUL: { ind: 2, mil: 1, inf: 7 }, POR: { ind: 2, mil: 1, inf: 4 }, DEN: { ind: 2, mil: 0, inf: 2 },
  SWI: { ind: 4, mil: 2, inf: 6 }, SIA: { ind: 1, mil: 1, inf: 4 }, IRQ: { ind: 1, mil: 0, inf: 3 },
  SAU: { ind: 0, mil: 0, inf: 2 }, SLK: { ind: 1, mil: 1, inf: 3 }, MON: { ind: 0, mil: 0, inf: 2 },
};

export const IDEO_NAME = { achse: 'Faschistisch', demo: 'Demokratisch', komm: 'Kommunistisch', neutral: 'Neutral' };
export const MINOR_IDEO = { HUN: 'achse', ROM: 'neutral', BUL: 'achse', SLK: 'achse', SPA: 'achse', MON: 'komm', SIN: 'komm',
  CAN: 'demo', AST: 'demo', NZL: 'demo', SAF: 'demo', BEL: 'demo', HOL: 'demo', NOR: 'demo', DEN: 'demo', SWE: 'demo',
  FIN: 'demo', SWI: 'demo', IRE: 'demo', CZE: 'demo', POL: 'neutral', USA: 'demo' };

// Startbeziehungen kleiner Länder zu Großmächten (-100 … 100)
export const START_REL = {
  HUN: { GER: 55, ITA: 50 }, BUL: { GER: 35 }, ROM: { GER: 10, FRA: 20, ENG: 15 }, SLK: { GER: 80 }, SPA: { GER: 45, ITA: 50 },
  FIN: { GER: 15, SOV: -60 }, POL: { ENG: 70, FRA: 70, GER: -100, SOV: -40 }, CAN: { ENG: 90, USA: 40 },
  AST: { ENG: 90 }, NZL: { ENG: 90 }, SAF: { ENG: 70 }, MON: { SOV: 90, JAP: -50 }, CHI: { JAP: -100, USA: 30, SOV: 20 },
  TUR: { ENG: 15, FRA: 10, SOV: -10 }, YUG: { ITA: -30, FRA: 20 }, GRE: { ITA: -40, ENG: 30 }, SIA: { JAP: 25 },
  IRQ: { ENG: 30 }, MEX: { USA: 30 }, BRA: { USA: 35 }, BEL: { FRA: 30 }, HOL: { ENG: 20 }, NOR: { ENG: 25 },
};

// Startfraktionen
export const START_FACTIONS = {
  'Alliierte': { leader: 'ENG', members: ['ENG', 'FRA', 'POL', 'CAN', 'AST', 'NZL', 'SAF'] },
  'Achse': { leader: 'GER', members: ['GER', 'SLK'] },
  'Komintern': { leader: 'SOV', members: ['SOV', 'MON'] },
};
export const START_WARS = [['GER', 'POL'], ['JAP', 'CHI']];

// ------------------------------------------------------------------ Einheiten
// Stufe 1–4. Werte gelten für Stufe 1; jede höhere Stufe verbessert sie (siehe unitStats).
export const UNITS = {
  inf: { name: 'Infanterie', cat: 'land', icon: 'inf', hp: 100, org: 60, soft: 24, hard: 3, def: 120, brk: 24, armor: 0,
         pierce: 20, hardness: 0.05, speed: 4, fuel: 0, upkeep: 0.14, cost: { m: 120, pp: 260, st: 18, oil: 0, mp: 10 } },
  geb: { name: 'Gebirgsjäger', cat: 'land', icon: 'geb', hp: 90, org: 65, soft: 24, hard: 3, def: 115, brk: 30, armor: 0,
         pierce: 20, hardness: 0.05, speed: 4, fuel: 0, upkeep: 0.16, cost: { m: 150, pp: 340, st: 20, oil: 0, mp: 10 },
         req: 'geb1', note: 'Kämpft ohne Abzug im Gebirge.' },
  mot: { name: 'Mot. Infanterie', cat: 'land', icon: 'mot', hp: 100, org: 55, soft: 27, hard: 4, def: 110, brk: 36, armor: 0,
         pierce: 25, hardness: 0.2, speed: 12, fuel: 0.1, upkeep: 0.2, cost: { m: 200, pp: 420, st: 28, oil: 10, mp: 10 } },
  art: { name: 'Artillerie', cat: 'land', icon: 'art', hp: 70, org: 40, soft: 55, hard: 8, def: 60, brk: 18, armor: 0,
         pierce: 25, hardness: 0.1, speed: 4, fuel: 0, upkeep: 0.16, cost: { m: 180, pp: 420, st: 40, oil: 0, mp: 8 } },
  pz:  { name: 'Panzer', cat: 'land', icon: 'pz', hp: 80, org: 32, soft: 42, hard: 30, def: 50, brk: 150, armor: 40,
         pierce: 55, hardness: 0.7, speed: 10, fuel: 0.2, upkeep: 0.3, cost: { m: 400, pp: 850, st: 80, oil: 20, mp: 8 } },
  fig: { name: 'Jäger', cat: 'air', icon: 'fig', hp: 100, agi: 50, airAtk: 30, airDef: 20, gnd: 0, bomb: 0, range: 700,
         fuel: 0.15, upkeep: 0.17, cost: { m: 220, pp: 520, st: 25, oil: 10, mp: 1 } },
  cas: { name: 'Sturzkampfbomber', cat: 'air', icon: 'cas', hp: 100, agi: 28, airAtk: 8, airDef: 20, gnd: 20, bomb: 2, range: 550,
         fuel: 0.2, upkeep: 0.19, cost: { m: 260, pp: 620, st: 32, oil: 12, mp: 1 } },
  bom: { name: 'Bomber', cat: 'air', icon: 'bom', hp: 100, agi: 15, airAtk: 6, airDef: 35, gnd: 8, bomb: 12, range: 1400,
         fuel: 0.3, upkeep: 0.24, cost: { m: 400, pp: 950, st: 45, oil: 15, mp: 2 } },
  sub: { name: 'U-Boot', cat: 'sea', icon: 'sub', hp: 30, atk: 12, asw: 0, aa: 0, stealth: 0.75, raid: 8, armor: 0, speed: 22,
         fuel: 0.1, upkeep: 0.12, cost: { m: 220, pp: 650, st: 45, oil: 5, mp: 1 } },
  dd:  { name: 'Zerstörer', cat: 'sea', icon: 'dd', hp: 45, atk: 7, asw: 12, aa: 3, stealth: 0.1, raid: 1, armor: 0, speed: 55,
         fuel: 0.15, upkeep: 0.15, cost: { m: 260, pp: 850, st: 65, oil: 5, mp: 1 } },
  cl:  { name: 'Kreuzer', cat: 'sea', icon: 'cl', hp: 90, atk: 15, asw: 3, aa: 6, stealth: 0.05, raid: 3, armor: 0.2, speed: 50,
         fuel: 0.3, upkeep: 0.28, cost: { m: 560, pp: 1900, st: 140, oil: 10, mp: 2 } },
  bb:  { name: 'Schlachtschiff', cat: 'sea', icon: 'bb', hp: 260, atk: 42, asw: 0, aa: 9, stealth: 0, raid: 2, armor: 0.45, speed: 45,
         fuel: 0.8, upkeep: 0.6, cost: { m: 1700, pp: 5600, st: 420, oil: 30, mp: 3 } },
  cv:  { name: 'Flugzeugträger', cat: 'sea', icon: 'cv', hp: 170, atk: 36, asw: 4, aa: 12, stealth: 0, raid: 4, armor: 0.2, speed: 50,
         fuel: 0.7, upkeep: 0.55, cost: { m: 1500, pp: 4800, st: 330, oil: 30, mp: 3 }, note: 'Greift mit Flugzeugen an (ignoriert Panzerung).' },
  nuke: { name: 'Atombombe', cat: 'special', icon: 'nuke', cost: { m: 3000, pp: 6000, st: 200, oil: 50, mp: 0 }, req: 'atom2' },
};
export const LAND = ['inf', 'geb', 'mot', 'art', 'pz'];
export const AIR = ['fig', 'cas', 'bom'];
export const SEA = ['sub', 'dd', 'cl', 'bb', 'cv'];
export const TIER_NAMES = ['', 'I', 'II', 'III', 'IV'];
// Für jeden Einheitstyp: welche Forschungslinie bestimmt die Stufe
export const TIER_TECH = { inf: 'inf', geb: 'inf', mot: 'inf', art: 'art', pz: 'pz', fig: 'fig', cas: 'cas', bom: 'bom',
  sub: 'sub', dd: 'dd', cl: 'cl', bb: 'bb', cv: 'cv' };
export const MAX_TIER = { inf: 4, art: 4, pz: 4, fig: 4, cas: 3, bom: 3, sub: 4, dd: 3, cl: 3, bb: 3, cv: 3 };

export function unitStats(type, tier, mods = {}) {
  const u = UNITS[type];
  const k = 1 + 0.22 * (tier - 1);
  const s = { ...u };
  if (u.cat === 'land') {
    s.soft = u.soft * k * (mods.atk || 1); s.hard = u.hard * k * (mods.atk || 1);
    s.def = u.def * k * (mods.def || 1); s.brk = u.brk * k * (mods.atk || 1);
    s.pierce = u.pierce + 18 * (tier - 1);
    s.armor = u.armor ? u.armor + 22 * (tier - 1) : 0;
    s.org = u.org + 4 * (tier - 1) + (mods.org || 0);
    s.hp = u.hp * (1 + 0.05 * (tier - 1));
    s.speed = u.speed * (1 + 0.05 * (tier - 1)) * ((u.icon === 'pz' || u.icon === 'mot') ? (mods.mspeed || 1) : 1);
  } else if (u.cat === 'air') {
    s.agi = u.agi * k; s.airAtk = u.airAtk * k; s.airDef = u.airDef * k; s.gnd = u.gnd * k * (mods.gnd || 1);
    s.bomb = u.bomb * k * (mods.bomb || 1); s.range = u.range * (1 + 0.2 * (tier - 1));
  } else if (u.cat === 'sea') {
    s.hp = u.hp * (1 + 0.1 * (tier - 1)); s.atk = u.atk * k * (type === 'cv' ? (mods.cv || 1) : 1);
    s.asw = u.asw * k * (mods.asw || 1); s.aa = u.aa * k; s.raid = u.raid * k * (type === 'sub' ? (mods.raid || 1) : 1);
    s.stealth = Math.min(0.9, u.stealth + 0.03 * (tier - 1)); s.speed = u.speed * (1 + 0.05 * (tier - 1));
  }
  return s;
}
export function unitCost(type, tier) {
  const c = UNITS[type].cost, k = 1 + 0.15 * (tier - 1);
  return { m: Math.round(c.m * k), pp: Math.round(c.pp * k), st: Math.round(c.st * k), oil: Math.round(c.oil * k), mp: c.mp };
}

// ------------------------------------------------------------------ Gebäude
export const BUILDINGS = {
  ind:  { name: 'Industriefabrik', cost: 320, days: 70, max: 20, desc: '+Geld pro Tag, schnelleres Bauen' },
  mil:  { name: 'Rüstungsfabrik', cost: 360, days: 70, max: 20, desc: '+Produktion für Armee und Luftwaffe' },
  dock: { name: 'Werft', cost: 340, days: 75, max: 12, coastal: true, desc: '+Produktion für Schiffe (nur an der Küste)' },
  fort: { name: 'Festung', cost: 140, days: 35, max: 4, desc: 'Angreifer verlieren 15 % Angriff je Stufe' },
  aa:   { name: 'Flak', cost: 90, days: 25, max: 4, desc: 'Schießt feindliche Flugzeuge über der Provinz ab' },
};

// ------------------------------------------------------------------ Gesetze
export const LAWS = {
  zivil: { name: 'Zivilwirtschaft', ind: 1.0, mil: 0.65, mp: 0.5, money: 1.0, desc: 'Viel Geld, wenig Rüstung.' },
  teil:  { name: 'Teilmobilmachung', ind: 0.9, mil: 0.85, mp: 1.0, money: 0.95, desc: 'Ausgewogen.' },
  krieg: { name: 'Kriegswirtschaft', ind: 0.75, mil: 1.1, mp: 1.6, money: 0.85, war: true, desc: 'Nur im Krieg. Mehr Rüstung und Soldaten.' },
  total: { name: 'Totaler Krieg', ind: 0.55, mil: 1.3, mp: 2.3, money: 0.7, war: true, days: 365, desc: 'Nach 1 Jahr Krieg. Alles für die Front.' },
};

// ------------------------------------------------------------------ Forschung
// y = Jahr (früher forschen dauert länger), d = Grundzeit in Tagen
const T = (id, name, cat, y, d, req, eff, desc) => ({ id, name, cat, y, d, req: req || [], eff: eff || {}, desc: desc || '' });
export const TECHS = [
  T('inf1', 'Infanteriewaffen I', 'land', 1936, 60, [], { tier: ['inf', 1] }),
  T('inf2', 'Infanteriewaffen II', 'land', 1939, 90, ['inf1'], { tier: ['inf', 2] }, 'Bessere Gewehre und Panzerabwehr.'),
  T('inf3', 'Infanteriewaffen III', 'land', 1941, 110, ['inf2'], { tier: ['inf', 3] }, 'Sturmgewehre, starke Panzerabwehr.'),
  T('inf4', 'Infanteriewaffen IV', 'land', 1943, 130, ['inf3'], { tier: ['inf', 4] }),
  T('geb1', 'Gebirgsjäger', 'land', 1937, 70, ['inf1'], { unlock: 'geb' }, 'Schaltet Gebirgsjäger frei.'),
  T('art1', 'Artillerie I', 'land', 1936, 60, [], { tier: ['art', 1] }),
  T('art2', 'Artillerie II', 'land', 1939, 90, ['art1'], { tier: ['art', 2] }),
  T('art3', 'Artillerie III', 'land', 1941, 110, ['art2'], { tier: ['art', 3] }),
  T('art4', 'Raketenartillerie', 'land', 1943, 130, ['art3'], { tier: ['art', 4] }),
  T('pz1', 'Leichte Panzer', 'land', 1936, 70, [], { tier: ['pz', 1] }),
  T('pz2', 'Mittlere Panzer', 'land', 1939, 100, ['pz1'], { tier: ['pz', 2] }),
  T('pz3', 'Verbesserte Panzer', 'land', 1941, 120, ['pz2'], { tier: ['pz', 3] }),
  T('pz4', 'Schwere Panzer', 'land', 1943, 140, ['pz3'], { tier: ['pz', 4] }),
  T('mot2', 'Motorisierung', 'land', 1939, 80, ['inf1'], { mspeed: 0.15 }, '+15 % Tempo für Panzer und Mot. Infanterie.'),
  T('doc1', 'Bewegungskrieg', 'doktrin', 1939, 90, [], { atkPz: 0.1, mspeed: 0.05 }, '+10 % Angriff für Panzer und Mot.'),
  T('doc2', 'Tiefe Verteidigung', 'doktrin', 1939, 90, [], { def: 0.1 }, '+10 % Verteidigung für alle Divisionen.'),
  T('doc3', 'Kampfgruppen', 'doktrin', 1941, 110, ['doc1'], { atk: 0.08, org: 6 }, '+8 % Angriff, +6 Organisation.'),
  T('doc4', 'Massensturm', 'doktrin', 1941, 110, ['doc2'], { mpCost: -0.2, def: 0.05 }, '-20 % Personalkosten, +5 % Verteidigung.'),
  T('fig1', 'Jäger I', 'luft', 1936, 60, [], { tier: ['fig', 1] }),
  T('fig2', 'Jäger II', 'luft', 1939, 90, ['fig1'], { tier: ['fig', 2] }),
  T('fig3', 'Jäger III', 'luft', 1941, 110, ['fig2'], { tier: ['fig', 3] }),
  T('fig4', 'Düsenjäger', 'luft', 1944, 150, ['fig3'], { tier: ['fig', 4] }),
  T('cas1', 'Sturzkampfbomber I', 'luft', 1936, 60, [], { tier: ['cas', 1] }),
  T('cas2', 'Sturzkampfbomber II', 'luft', 1940, 100, ['cas1'], { tier: ['cas', 2] }),
  T('cas3', 'Schlachtflugzeuge', 'luft', 1943, 130, ['cas2'], { tier: ['cas', 3] }),
  T('bom1', 'Bomber I', 'luft', 1936, 60, [], { tier: ['bom', 1] }),
  T('bom2', 'Bomber II', 'luft', 1940, 100, ['bom1'], { tier: ['bom', 2] }),
  T('bom3', 'Schwere Bomber', 'luft', 1943, 130, ['bom2'], { tier: ['bom', 3] }),
  T('ldoc', 'Strategischer Luftkrieg', 'luft', 1941, 100, ['bom1'], { bomb: 0.25, gnd: 0.15 }, '+25 % Bombenschaden, +15 % Bodenangriff.'),
  T('sub1', 'U-Boote I', 'see', 1936, 60, [], { tier: ['sub', 1] }),
  T('sub2', 'U-Boote II', 'see', 1939, 90, ['sub1'], { tier: ['sub', 2] }),
  T('sub3', 'U-Boote III', 'see', 1942, 110, ['sub2'], { tier: ['sub', 3] }),
  T('sub4', 'Elektro-U-Boote', 'see', 1944, 140, ['sub3'], { tier: ['sub', 4] }),
  T('dd1', 'Zerstörer I', 'see', 1936, 60, [], { tier: ['dd', 1] }),
  T('dd2', 'Zerstörer II', 'see', 1940, 90, ['dd1'], { tier: ['dd', 2] }),
  T('dd3', 'Zerstörer III', 'see', 1943, 120, ['dd2'], { tier: ['dd', 3] }),
  T('cl1', 'Kreuzer I', 'see', 1936, 60, [], { tier: ['cl', 1] }),
  T('cl2', 'Kreuzer II', 'see', 1940, 100, ['cl1'], { tier: ['cl', 2] }),
  T('cl3', 'Kreuzer III', 'see', 1943, 120, ['cl2'], { tier: ['cl', 3] }),
  T('bb1', 'Schlachtschiffe I', 'see', 1936, 70, [], { tier: ['bb', 1] }),
  T('bb2', 'Schnelle Schlachtschiffe', 'see', 1940, 120, ['bb1'], { tier: ['bb', 2] }),
  T('bb3', 'Superschlachtschiffe', 'see', 1944, 150, ['bb2'], { tier: ['bb', 3] }),
  T('cv1', 'Flugzeugträger I', 'see', 1936, 80, [], { tier: ['cv', 1] }),
  T('cv2', 'Flugzeugträger II', 'see', 1940, 120, ['cv1'], { tier: ['cv', 2] }),
  T('cv3', 'Flugzeugträger III', 'see', 1943, 140, ['cv2'], { tier: ['cv', 3] }),
  T('ndoc1', 'Rudeltaktik', 'see', 1940, 90, ['sub1'], { raid: 0.3 }, '+30 % Konvoi-Schaden durch U-Boote.'),
  T('ndoc2', 'Trägerkampfgruppen', 'see', 1941, 110, ['cv1'], { cv: 0.25 }, '+25 % Angriff der Flugzeugträger.'),
  T('sonar', 'Sonar', 'see', 1940, 90, [], { asw: 0.4 }, '+40 % U-Jagd.'),
  T('radar', 'Radar', 'elektronik', 1940, 110, [], { air: 0.2, detect: 0.15 }, '+20 % Luftkampf, findet U-Boote leichter.'),
  T('radio', 'Funkführung', 'elektronik', 1939, 90, [], { org: 5, atk: 0.04 }, '+5 Organisation, +4 % Angriff.'),
  T('comp', 'Rechenmaschinen', 'elektronik', 1942, 130, ['radio'], { slots: 1 }, '+1 Forschungsplatz.'),
  T('ind1', 'Fließbandfertigung', 'industrie', 1939, 90, [], { pp: 0.1 }, '+10 % Produktion.'),
  T('ind2', 'Rationalisierung', 'industrie', 1940, 110, ['ind1'], { pp: 0.1 }, '+10 % Produktion.'),
  T('ind3', 'Werkzeugmaschinen', 'industrie', 1942, 130, ['ind2'], { pp: 0.15 }, '+15 % Produktion.'),
  T('con1', 'Bautechnik I', 'industrie', 1939, 80, [], { build: 0.2, slotsB: 1 }, '+20 % Baugeschwindigkeit, +1 Baustelle.'),
  T('con2', 'Bautechnik II', 'industrie', 1941, 110, ['con1'], { build: 0.2, slotsB: 1 }, '+20 % Baugeschwindigkeit, +1 Baustelle.'),
  T('res1', 'Forschungsinstitute', 'industrie', 1940, 100, [], { slots: 1 }, '+1 Forschungsplatz.'),
  T('oil1', 'Synthetisches Öl', 'industrie', 1940, 110, [], { synOil: 4, oil: 0.15 }, '+4 Öl pro Tag und +15 % Ölförderung.'),
  T('steel1', 'Stahlveredelung', 'industrie', 1940, 100, [], { steel: 0.2 }, '+20 % Stahl.'),
  T('econ1', 'Kriegsfinanzierung', 'industrie', 1939, 90, [], { money: 0.1 }, '+10 % Einnahmen.'),
  T('econ2', 'Staatsanleihen', 'industrie', 1941, 110, ['econ1'], { money: 0.1 }, '+10 % Einnahmen.'),
  T('atom1', 'Atomforschung', 'geheim', 1943, 180, ['comp'], {}, 'Grundlagen der Kernspaltung.'),
  T('atom2', 'Atombombe', 'geheim', 1945, 240, ['atom1'], { unlock: 'nuke' }, 'Erlaubt den Bau von Atombomben.'),
];
export const TECH = Object.fromEntries(TECHS.map(t => [t.id, t]));
export const TECH_CATS = { land: 'Heer', doktrin: 'Doktrin', luft: 'Luftwaffe', see: 'Marine', elektronik: 'Elektronik',
  industrie: 'Industrie', geheim: 'Geheimwaffen' };

// Startforschung (alle haben Stufe I von allem außer Trägern)
const BASE = ['inf1', 'art1', 'pz1', 'fig1', 'cas1', 'bom1', 'sub1', 'dd1', 'cl1', 'bb1'];
export const START_TECH = {
  GER: [...BASE, 'pz2', 'fig2', 'geb1', 'sub2', 'doc1', 'radio', 'oil1'],
  ENG: [...BASE, 'cv1', 'fig2', 'dd2', 'radar', 'doc2'],
  FRA: [...BASE, 'pz2', 'art2', 'doc2', 'cv1', 'geb1'],
  SOV: [...BASE, 'art2', 'geb1', 'doc2'],
  USA: [...BASE, 'cv1', 'dd2', 'bb2', 'ind1'],
  JAP: [...BASE, 'cv1', 'cv2', 'bb2', 'dd2', 'ndoc2'],
  ITA: [...BASE, 'geb1', 'sub2', 'cl2'],
  CHI: ['inf1', 'art1', 'pz1', 'fig1', 'cas1', 'bom1', 'sub1', 'dd1', 'cl1', 'bb1', 'doc2', 'doc4'],
  _minor: ['inf1', 'art1', 'pz1', 'fig1', 'cas1', 'bom1', 'sub1', 'dd1', 'cl1', 'bb1'],
};

// Startarmeen: [Typ, Anzahl, Zielländer für die Grenzaufstellung, Stufe]
export const START_ARMY = {
  GER: { land: [['inf', 44, ['POL']], ['pz', 6, ['POL'], 2], ['mot', 4, ['POL']], ['geb', 3, ['POL']], ['art', 4, ['POL']],
                ['inf', 18, ['FRA', 'BEL', 'HOL', 'LUX']], ['art', 2, ['FRA']]],
         air: [['fig', 12, 2], ['cas', 8], ['bom', 6]], sea: [['Nordsee', 'bb', 2], ['Nordsee', 'cl', 4], ['Südliche Ostsee', 'cl', 2],
         ['Nordsee', 'dd', 6], ['Südliche Ostsee', 'dd', 4], ['Nordsee', 'sub', 10, 2], ['Westliche Zufahrten', 'sub', 6, 2]] },
  ENG: { land: [['inf', 12, ['_home']], ['inf', 4, ['ITA'], 1, 'Kairo'], ['pz', 1, ['ITA'], 1, 'Kairo'], ['inf', 6, ['_home'], 1, 'Delhi'],
                ['inf', 3, ['_home'], 1, 'Singapur'], ['pz', 1, ['_home']], ['inf', 4, ['GER'], 1, '_fra']],
         air: [['fig', 12, 2], ['bom', 6], ['cas', 2]], sea: [['Nordsee', 'bb', 4], ['Westliche Zufahrten', 'bb', 2], ['Ärmelkanal', 'cv', 1],
         ['Östliches Mittelmeer', 'bb', 3], ['Westliches Mittelmeer', 'bb', 2], ['Östliches Mittelmeer', 'cv', 1], ['Westliche Zufahrten', 'cv', 1],
         ['Nordsee', 'cl', 8], ['Östliches Mittelmeer', 'cl', 5], ['Südchinesisches Meer', 'cl', 3], ['Westliche Zufahrten', 'cl', 4],
         ['Nordsee', 'dd', 12, 2], ['Westliche Zufahrten', 'dd', 12, 2], ['Östliches Mittelmeer', 'dd', 8, 2], ['Ärmelkanal', 'sub', 6]] },
  FRA: { land: [['inf', 36, ['GER', 'ITA', 'SWI']], ['pz', 3, ['GER'], 2], ['mot', 3, ['GER', 'BEL']], ['art', 4, ['GER']],
                ['inf', 5, ['ITA'], 1, 'Algier'], ['inf', 2, ['_home'], 1, 'Hanoi'], ['geb', 2, ['ITA']]],
         air: [['fig', 9], ['bom', 3], ['cas', 2]], sea: [['Biskaya', 'bb', 3], ['Westliches Mittelmeer', 'bb', 3], ['Westliches Mittelmeer', 'cv', 1],
         ['Westliches Mittelmeer', 'cl', 6], ['Biskaya', 'cl', 4], ['Westliches Mittelmeer', 'dd', 10], ['Biskaya', 'dd', 8],
         ['Biskaya', 'sub', 8], ['Westliches Mittelmeer', 'sub', 6]] },
  SOV: { land: [['inf', 40, ['POL', 'EST', 'LAT', 'LIT', 'ROM', 'FIN']], ['pz', 6, ['POL']], ['art', 6, ['POL']],
                ['inf', 14, ['JAP', 'MON', 'CHI']], ['pz', 2, ['JAP']], ['geb', 3, ['TUR', 'PER']], ['inf', 6, ['_home']]],
         air: [['fig', 16], ['cas', 8], ['bom', 5]], sea: [['Finnischer Meerbusen', 'bb', 2], ['Schwarzes Meer', 'bb', 1],
         ['Finnischer Meerbusen', 'cl', 2], ['Schwarzes Meer', 'cl', 2], ['Finnischer Meerbusen', 'dd', 6], ['Schwarzes Meer', 'dd', 4],
         ['Japanisches Meer', 'sub', 10], ['Finnischer Meerbusen', 'sub', 8], ['Barentssee', 'sub', 4]] },
  USA: { land: [['inf', 8, ['_home']], ['pz', 1, ['_home']], ['inf', 2, ['_home'], 1, 'Manila'], ['inf', 1, ['_home'], 1, 'Honolulu']],
         air: [['fig', 6], ['bom', 4]], sea: [['Hawaii', 'bb', 8], ['Hawaii', 'cv', 3], ['US-Ostküste', 'bb', 5], ['US-Ostküste', 'cv', 2],
         ['Hawaii', 'cl', 8], ['US-Ostküste', 'cl', 8], ['Hawaii', 'dd', 16], ['US-Ostküste', 'dd', 16], ['Philippinensee', 'sub', 8],
         ['Kalifornische Küste', 'sub', 6]] },
  JAP: { land: [['inf', 22, ['CHI']], ['art', 3, ['CHI']], ['pz', 1, ['CHI']], ['inf', 8, ['SOV', 'MON']], ['inf', 5, ['_home']]],
         air: [['fig', 10], ['cas', 6], ['bom', 4]], sea: [['Japanisches Meer', 'bb', 4], ['Philippinensee', 'bb', 5], ['Philippinensee', 'cv', 4],
         ['Japanisches Meer', 'cv', 2], ['Ostchinesisches Meer', 'cl', 8], ['Philippinensee', 'cl', 8], ['Philippinensee', 'dd', 16, 2],
         ['Ostchinesisches Meer', 'dd', 12, 2], ['Marianen', 'sub', 10]] },
  ITA: { land: [['inf', 16, ['FRA', 'YUG', 'GRE', 'SWI']], ['geb', 4, ['FRA', 'YUG']], ['pz', 2, ['FRA']], ['art', 2, ['FRA']],
                ['inf', 8, ['ENG', 'FRA'], 1, 'Tripolis'], ['inf', 5, ['ENG'], 1, 'Addis Abeba']],
         air: [['fig', 8], ['bom', 5], ['cas', 2]], sea: [['Tyrrhenisches Meer', 'bb', 2], ['Ionisches Meer', 'bb', 2], ['Tyrrhenisches Meer', 'cl', 6],
         ['Ionisches Meer', 'cl', 6], ['Tyrrhenisches Meer', 'dd', 10], ['Ionisches Meer', 'dd', 10], ['Tyrrhenisches Meer', 'sub', 12],
         ['Ionisches Meer', 'sub', 10]] },
};

export const TERRAIN = {
  p: { name: 'Ebene', atk: 0, move: 1 }, f: { name: 'Wald', atk: -0.15, move: 1.25 }, m: { name: 'Gebirge', atk: -0.4, move: 1.6 },
  d: { name: 'Wüste', atk: 0, move: 1.1 }, j: { name: 'Dschungel', atk: -0.3, move: 1.6 }, u: { name: 'Großstadt', atk: -0.3, move: 1 },
  s: { name: 'Sumpf', atk: -0.35, move: 1.6 },
};

// Farbe für kleine Länder aus dem Kürzel
export function minorColor(tag) {
  const fixed = { POL: '#c9b98a', CHI: '#b8a35a', SPA: '#b98a4a', TUR: '#86a59c', SWE: '#8aa0c8', CAN: '#b55b64',
    AST: '#7c9a5a', HOL: '#d18a4a', BEL: '#b79a4a', ROM: '#a08aa8', HUN: '#9a7a6a', YUG: '#7d6c9a', FIN: '#e0e0e8',
    BRA: '#6ea36e', SAF: '#8a7a5a', GRE: '#7aa0c0', NOR: '#a06a6a', SWI: '#c06060', POR: '#5a8a6a', MON: '#a8a070',
    SLK: '#8aa0a0', BUL: '#7a9a6a', PER: '#c8b080', SAU: '#a8b878', IRQ: '#c0a878', DEN: '#b46a7a', NZL: '#6a9a8a',
    SIA: '#8a8ab8', MEX: '#a8846a', ARG: '#8ab0c8', LIT: '#c8b860', LAT: '#a46a64', EST: '#5a7aa8', IRE: '#6aa86a' };
  if (fixed[tag]) return fixed[tag];
  let h = 0; for (const c of tag) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = h % 360, s = 22 + (h >> 8) % 18, l = 52 + (h >> 16) % 14;
  return `hsl(${hue} ${s}% ${l}%)`;
}
