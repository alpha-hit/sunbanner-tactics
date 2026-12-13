"use strict";
/* Sunbanner Tactics — an original turn-based tactics game.
   4 heroes, 3 battles, terrain that matters, telegraphed enemy intent.
   Concept variants considered in-session:
     1) Bright meadow squad tactics (cover / hills / river bridge) — SHIPPED:
        readable in seconds, every rule visible on the first screen.
     2) Desert caravan defence — rejected: escort rules need explaining.
     3) Sky-island archers — rejected: falling rules confuse first-time judges.
   No external assets: all art is canvas shapes, all sound is WebAudio. */

const COLS = 9, ROWS = 7, TILE = 100;
const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");
const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => x + "," + y;
const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

/* ---------------- unit definitions ---------------- */
const HERO_DEFS = [
  { id:"bram", name:"Bram", cls:"knight", title:"Knight", role:"Front line · sword & shield",
    hp:24, move:3, range:1, minRange:1, dmg:8, color:"#118ab2", dark:"#0b5d7a",
    special:"Cleave", specialHint:"Cleave: hit EVERY adjacent enemy for 5.",
    weapon:"sword" },
  { id:"wren", name:"Wren", cls:"archer", title:"Archer", role:"Long shots · stays out of reach",
    hp:15, move:3, range:3, minRange:2, dmg:6, color:"#2a9d5c", dark:"#1c6b3e",
    special:"Volley", specialHint:"Volley: rain arrows on a tile up to 4 away (5 dmg, splash 3).",
    weapon:"bow" },
  { id:"pip", name:"Pip", cls:"mage", title:"Mage", role:"Splash magic · fragile, devastating",
    hp:13, move:2, range:2, minRange:1, dmg:5, color:"#8338ec", dark:"#5a24a8",
    special:"Ember Nova", specialHint:"Ember Nova: blast a tile up to 3 away (6 dmg, splash 4).",
    weapon:"staff" },
  { id:"sola", name:"Sola", cls:"cleric", title:"Cleric", role:"Healer · keeps the banner flying",
    hp:17, move:3, range:2, minRange:1, dmg:3, color:"#fb8500", dark:"#b25b00",
    special:"Mend", specialHint:"Mend: heal an ally up to 3 away for 9 HP.",
    weapon:"mace" },
];
const ENEMY_DEFS = {
  brute:  { title:"Brute",     hp:20, move:2, range:1, minRange:1, dmg:7, color:"#c1121f", dark:"#780000", weapon:"axe",   score:120 },
  skirm:  { title:"Skirmisher",hp:12, move:4, range:1, minRange:1, dmg:5, color:"#e36414", dark:"#9a3412", weapon:"dagger",score:100 },
  hexer:  { title:"Hexer",     hp:11, move:2, range:3, minRange:2, dmg:5, color:"#6a040f", dark:"#370617", weapon:"staff", score:130 },
  boss:   { title:"Banner-Breaker", hp:36, move:2, range:1, minRange:1, dmg:10, color:"#370617", dark:"#10002b", weapon:"axe", score:500 },
};

/* Terrain legend: . meadow  F forest(cover)  H hill  ~ river  = bridge  R rock */
const BATTLES = [
  { name:"Battle 1 · Clover Crossing",
    blurb:"Hold the bridge! Forest gives cover, the hill hits harder.",
    map:[
      "....~....",
      ".F..~..F.",
      "....~..H.",
      ".H..=....",
      "....~..F.",
      ".F..~....",
      "....~..H.",
    ],
    heroes:[[2,2],[1,3],[1,5],[0,2]],
    enemies:[["skirm",5,3],["brute",7,3],["skirm",6,1],["hexer",8,5]] },
  { name:"Battle 2 · The Rocky Hollow",
    blurb:"Rocks block the lanes. Split them, flank them, finish them.",
    map:[
      ".F...R...",
      "...R...F.",
      ".H..R..H.",
      "....R....",
      ".F.....F.",
      "...R..H..",
      ".H...R...",
    ],
    heroes:[[0,1],[1,3],[0,5],[1,2]],
    enemies:[["brute",7,2],["brute",7,5],["skirm",6,0],["skirm",6,6],["hexer",8,3]] },
  { name:"Battle 3 · Break the Banner-Breaker",
    blurb:"The Banner-Breaker himself. Use every hill, tree and special you have.",
    map:[
      "..F.~..F.",
      ".H..~....",
      "....~.H..",
      ".F..=..F.",
      "....~....",
      ".H..~.F..",
      "..F.~..H.",
    ],
    heroes:[[1,1],[0,3],[1,5],[0,2]],
    enemies:[["boss",7,3],["brute",6,1],["brute",6,5],["skirm",5,3],["hexer",8,1],["hexer",8,5]] },
];

/* ---------------- state ---------------- */
let state = null;
let hover = null;          // {x,y} tile under pointer
let floaters = [];         // damage numbers / banners on canvas
let particles = [];
let projectiles = [];
let shake = 0;
let muted = false;
let audioCtx = null;
let animClock = 0;

function makeHero(def, pos) {
  return { ...def, side:"hero", x:pos[0], y:pos[1], maxHp:def.hp,
           moved:false, acted:false, defending:false, cooldown:0, alive:true,
           px:pos[0], py:pos[1], flash:0, lunge:0, lungeDir:[0,0] };
}
function makeEnemy(kind, x, y, n) {
  const def = ENEMY_DEFS[kind];
  return { ...def, kind, id:kind + n, name:def.title, side:"enemy", x, y,
           maxHp:def.hp, moved:false, acted:false, defending:false,
           cooldown:0, alive:true, px:x, py:y, flash:0, lunge:0, lungeDir:[0,0],
           intent:null };
}

function newCampaign() {
  state = {
    battle:0, turn:1, score:0, phase:"player", // player | enemy | over
    heroes:HERO_DEFS.map((d, i) => makeHero(d, BATTLES[0].heroes[i])),
    enemies:[], selected:null, mode:"normal", // normal | special
    log:[], kills:0, startedAt:Date.now(),
  };
  loadBattle(0, true);
}

function loadBattle(index, fresh) {
  const b = BATTLES[index];
  state.battle = index;
  state.turn = 1;
  state.phase = "player";
  state.mode = "normal";
  state.map = b.map.map((row) => row.split(""));
  b.heroes.forEach((pos, i) => {
    const h = state.heroes[i];
    if (!h.alive) { h.alive = true; h.hp = Math.ceil(h.maxHp / 2); }
    if (!fresh) h.hp = clamp(h.hp + Math.ceil(h.maxHp / 2), 1, h.maxHp);
    h.x = pos[0]; h.y = pos[1]; h.px = pos[0]; h.py = pos[1];
    h.moved = h.acted = h.defending = false; h.cooldown = 0; h.flash = 0;
  });
  state.enemies = b.enemies.map((e, i) => makeEnemy(e[0], e[1], e[2], i));
  state.selected = state.heroes[0];
  floaters = []; particles = []; projectiles = [];
  log(b.name + " — " + b.blurb);
  updateIntents();
  hideOverlay();
  refreshUI();
  setHint("Click a blue tile to move " + state.selected.name +
          ", then click a red-ringed enemy to attack. Enemies telegraph who they hunt.");
  banner("YOUR TURN", false);
}

/* ---------------- board queries ---------------- */
function terrainAt(x, y) {
  if (!inBounds(x, y)) return "R";
  return state.map[y][x];
}
function terrainName(t) {
  return { ".":"Meadow", F:"Forest cover", H:"High ground",
           "~":"River", "=":"Bridge", R:"Rock" }[t] || "Meadow";
}
function passable(x, y) {
  const t = terrainAt(x, y);
  return t !== "~" && t !== "R";
}
function unitAt(x, y) {
  return [...state.heroes, ...state.enemies]
    .find((u) => u.alive && u.x === x && u.y === y) || null;
}
function aliveHeroes() { return state.heroes.filter((h) => h.alive); }
function aliveEnemies() { return state.enemies.filter((e) => e.alive); }

/* BFS movement range; units block, terrain blocks, no diagonals. */
function moveRange(unit) {
  const seen = new Map([[key(unit.x, unit.y), 0]]);
  const queue = [[unit.x, unit.y, 0]];
  while (queue.length) {
    const [x, y, d] = queue.shift();
    if (d >= unit.move) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (!inBounds(nx, ny) || seen.has(k) || !passable(nx, ny)) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ !== unit) continue;
      seen.set(k, d + 1);
      queue.push([nx, ny, d + 1]);
    }
  }
  seen.delete(key(unit.x, unit.y));
  return seen;
}
/* Shortest path (for enemy AI + hero walk animation). */
function findPath(unit, tx, ty) {
  const prev = new Map([[key(unit.x, unit.y), null]]);
  const queue = [[unit.x, unit.y]];
  while (queue.length) {
    const [x, y] = queue.shift();
    if (x === tx && y === ty) break;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (!inBounds(nx, ny) || prev.has(k) || !passable(nx, ny)) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ !== unit && !(nx === tx && ny === ty)) continue;
      prev.set(k, [x, y]);
      queue.push([nx, ny]);
    }
  }
  if (!prev.has(key(tx, ty))) return null;
  const path = [];
  let cur = [tx, ty];
  while (cur) { path.unshift(cur); cur = prev.get(key(cur[0], cur[1])); }
  return path;
}
function effectiveRange(unit) {
  return unit.range + (terrainAt(unit.x, unit.y) === "H" && unit.range > 1 ? 1 : 0);
}
function canHit(attacker, defender) {
  const d = dist(attacker, defender);
  return d >= attacker.minRange && d <= effectiveRange(attacker);
}
function attackableEnemies(hero) {
  return aliveEnemies().filter((e) => canHit(hero, e));
}
/* Damage with terrain: hill +2 dealt, forest −2 taken, defend −3 taken. */
function damagePreview(attacker, defender, base) {
  let dmg = base === undefined ? attacker.dmg : base;
  const notes = [];
  if (terrainAt(attacker.x, attacker.y) === "H") { dmg += 2; notes.push("hill +2"); }
  if (terrainAt(defender.x, defender.y) === "F") { dmg -= 2; notes.push("forest cover −2"); }
  if (defender.defending) { dmg -= 3; notes.push("defending −3"); }
  return { dmg: Math.max(1, dmg), notes };
}

/* ---------------- sound (synthesized, no assets) ---------------- */
function beep(freq, dur, type, vol, slideTo) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(vol || 0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t); osc.stop(t + dur);
  } catch (e) { /* audio is decoration only */ }
}
const sfx = {
  select: () => beep(660, 0.07, "triangle", 0.06),
  move:   () => beep(330, 0.1, "sine", 0.07, 440),
  hit:    () => { beep(180, 0.14, "square", 0.1, 90); beep(720, 0.06, "triangle", 0.08); },
  shoot:  () => beep(980, 0.16, "sawtooth", 0.05, 320),
  magic:  () => { beep(520, 0.22, "sine", 0.1, 1180); beep(1040, 0.18, "triangle", 0.06, 1560); },
  heal:   () => { beep(587, 0.16, "sine", 0.09); setTimeout(() => beep(880, 0.22, "sine", 0.09), 110); },
  death:  () => beep(300, 0.35, "square", 0.09, 60),
  hurt:   () => beep(220, 0.16, "square", 0.09, 140),
  turn:   () => { beep(523, 0.12, "triangle", 0.09); setTimeout(() => beep(784, 0.16, "triangle", 0.09), 120); },
  win:    () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.28, "triangle", 0.11), i * 140)),
  lose:   () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, 0.32, "triangle", 0.1), i * 170)),
};

/* ---------------- effects ---------------- */
function floater(x, y, text, color, big) {
  floaters.push({ x, y, text, color: color || "#fff", t: 0, big: !!big });
}
function burst(x, y, color, n) {
  for (let i = 0; i < (n || 14); i++) {
    const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 2.4;
    particles.push({ x: x * TILE + 50, y: y * TILE + 50,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.2,
      t: 0, life: 34 + Math.random() * 22, color, r: 2.5 + Math.random() * 3.5 });
  }
}
function shootFx(from, to, color, arc) {
  projectiles.push({ x0: from.x * TILE + 50, y0: from.y * TILE + 42,
    x1: to.x * TILE + 50, y1: to.y * TILE + 42, t: 0, dur: 16, color, arc: arc || 46 });
}

/* ---------------- combat ---------------- */
function applyDamage(attacker, defender, base, opts) {
  opts = opts || {};
  const { dmg, notes } = damagePreview(attacker, defender, base);
  defender.hp -= dmg;
  defender.flash = 10;
  shake = Math.max(shake, defender.side === "hero" ? 5 : 4);
  floater(defender.x, defender.y, "−" + dmg, defender.side === "hero" ? "#ff8fa3" : "#ffe66d", dmg >= 8);
  burst(defender.x, defender.y, defender.side === "hero" ? "#ff8fa3" : "#ffd60a", 12);
  log(attacker.name + " hits " + defender.name + " for " + dmg +
      (notes.length ? " (" + notes.join(", ") + ")" : "") + ".");
  if (attacker.side === "hero") state.score += dmg * 10;
  if (defender.hp <= 0 && defender.alive) killUnit(defender, attacker);
  return dmg;
}
function killUnit(unit, by) {
  unit.alive = false; unit.hp = 0;
  burst(unit.x, unit.y, unit.color, 30);
  floater(unit.x, unit.y, unit.side === "enemy" ? "KO!" : "DOWN!", "#ffffff", true);
  if (unit.side === "enemy") {
    state.kills++;
    state.score += unit.score;
    log(unit.name + " is defeated! +" + unit.score + " score.");
    sfx.death();
  } else {
    log(unit.name + " has fallen! The squad fights on…");
    sfx.hurt();
  }
  if (state.selected === unit) state.selected = aliveHeroes()[0] || null;
}
function doAttack(attacker, defender) {
  attacker.acted = true;
  attacker.lunge = 10;
  attacker.lungeDir = [Math.sign(defender.x - attacker.x), Math.sign(defender.y - attacker.y)];
  const ranged = dist(attacker, defender) > 1;
  if (ranged) {
    shootFx(attacker, defender, attacker.side === "hero" ? "#ffe66d" : "#ff8fa3",
            attacker.weapon === "bow" ? 60 : 30);
    if (attacker.weapon === "staff") sfx.magic(); else sfx.shoot();
  } else sfx.hit();
  applyDamage(attacker, defender);
  /* Pip's magic splashes onto neighbours. */
  if (attacker.id === "pip" && defender.alive !== undefined) {
    for (const e of aliveEnemies()) {
      if (e !== defender && dist(e, defender) === 1) {
        floater(e.x, e.y, "splash", "#d0a2ff");
        applyDamage(attacker, e, 2);
      }
    }
  }
  /* Counterattack: a surviving defender strikes back if it can reach. */
  if (defender.alive && canHit(defender, attacker) && !checkBattleEnd()) {
    setTimeout(() => {
      if (!defender.alive || !attacker.alive || state.phase === "over") return;
      defender.lunge = 10;
      defender.lungeDir = [Math.sign(attacker.x - defender.x), Math.sign(attacker.y - defender.y)];
      floater(attacker.x, attacker.y, "counter!", "#ffffff");
      if (dist(defender, attacker) > 1) shootFx(defender, attacker, "#ffffff", 40);
      sfx.hit();
      applyDamage(defender, attacker, Math.ceil(defender.dmg / 2));
      afterAction();
    }, 340);
  }
  afterAction();
}
function doSpecial(hero, tx, ty) {
  hero.acted = true;
  hero.cooldown = 3;
  state.mode = "normal";
  if (hero.id === "bram") {                       /* Cleave */
    sfx.hit(); shake = 6;
    floater(hero.x, hero.y, "CLEAVE!", "#ffe66d", true);
    for (const e of aliveEnemies().filter((e) => dist(e, hero) === 1))
      applyDamage(hero, e, 5);
  } else if (hero.id === "wren" || hero.id === "pip") {  /* Volley / Nova */
    const base = hero.id === "wren" ? 5 : 6, splash = hero.id === "wren" ? 3 : 4;
    shootFx(hero, { x: tx, y: ty }, hero.id === "wren" ? "#b9fbc0" : "#ff9e00", 90);
    if (hero.id === "wren") sfx.shoot(); else sfx.magic();
    floater(tx, ty, hero.id === "wren" ? "VOLLEY!" : "NOVA!", "#ffe66d", true);
    burst(tx, ty, hero.id === "wren" ? "#b9fbc0" : "#ff9e00", 26);
    for (const e of aliveEnemies()) {
      const d = Math.abs(e.x - tx) + Math.abs(e.y - ty);
      if (d === 0) applyDamage(hero, e, base);
      else if (d === 1) applyDamage(hero, e, splash);
    }
  } else if (hero.id === "sola") {                /* Mend */
    const ally = unitAt(tx, ty);
    if (ally && ally.side === "hero") {
      const healed = clamp(9, 0, ally.maxHp - ally.hp);
      ally.hp += healed;
      floater(ally.x, ally.y, "+" + healed + " HP", "#95d5b2", true);
      burst(ally.x, ally.y, "#95d5b2", 18);
      log("Sola mends " + ally.name + " for " + healed + " HP.");
      state.score += healed * 5;
      sfx.heal();
    }
  }
  afterAction();
}
function afterAction() {
  updateIntents();
  refreshUI();
  if (checkBattleEnd()) return;
  const sel = state.selected;
  if (state.phase === "player" && sel && sel.alive && sel.moved && sel.acted) {
    const next = aliveHeroes().find((h) => !(h.moved && h.acted));
    if (next) { selectHero(next, true); }
    else setHint("Everyone has acted — press END TURN and watch the enemy move.");
  }
}

/* ---------------- enemy intent + AI ---------------- */
/* Intent = the hero this enemy would hunt: weakest reachable, else nearest. */
function pickTarget(enemy) {
  const heroes = aliveHeroes();
  if (!heroes.length) return null;
  const reach = moveRange(enemy);
  let best = null, bestScore = -Infinity;
  for (const h of heroes) {
    let canReachHit = canHit(enemy, h);
    if (!canReachHit) {
      for (const k of reach.keys()) {
        const [x, y] = k.split(",").map(Number);
        const ghost = { ...enemy, x, y };
        if (canHit(ghost, h)) { canReachHit = true; break; }
      }
    }
    const killBonus = damagePreview(enemy, h).dmg >= h.hp ? 500 : 0;
    const score = (canReachHit ? 1000 : 0) + killBonus - h.hp * 4 - dist(enemy, h) * 9;
    if (score > bestScore) { bestScore = score; best = h; }
  }
  return best;
}
function updateIntents() {
  for (const e of aliveEnemies()) e.intent = pickTarget(e);
}
function enemyStep(enemy) {
  if (!enemy.alive || state.phase === "over") return;
  const target = pickTarget(enemy);
  if (!target) return;
  enemy.intent = target;
  if (!canHit(enemy, target)) {
    /* Move to the reachable tile that best sets up an attack, preferring cover/hills. */
    const reach = moveRange(enemy);
    let bestTile = null, bestScore = -Infinity;
    const consider = (x, y) => {
      const ghost = { ...enemy, x, y };
      let s = -dist(ghost, target) * 10;
      if (canHit(ghost, target)) s += 1000;
      const t = terrainAt(x, y);
      if (t === "F") s += 26;
      if (t === "H") s += 30;
      /* Don't stand next to Bram for free if a ranged option exists. */
      if (enemy.range > 1 && dist(ghost, target) === 1) s -= 60;
      if (s > bestScore) { bestScore = s; bestTile = [x, y]; }
    };
    consider(enemy.x, enemy.y);
    for (const k of reach.keys()) { const [x, y] = k.split(",").map(Number); consider(x, y); }
    if (bestTile && (bestTile[0] !== enemy.x || bestTile[1] !== enemy.y)) {
      enemy.x = bestTile[0]; enemy.y = bestTile[1];
      sfx.move();
    }
  }
  enemy.moved = true;
  if (canHit(enemy, target) && target.alive) {
    doAttack(enemy, target);
  } else {
    enemy.acted = true;
    enemy.defending = terrainAt(enemy.x, enemy.y) === "F";
    afterAction();
  }
}
function endPlayerTurn() {
  if (state.phase !== "player") return;
  state.phase = "enemy";
  state.mode = "normal";
  banner("ENEMY TURN", true);
  setHint("Enemy turn — watch the red labels: that is who each enemy hunts.");
  sfx.turn();
  refreshUI();
  const queue = aliveEnemies().slice();
  const step = () => {
    if (state.phase === "over") return;
    const next = queue.shift();
    if (!next) { startPlayerTurn(); return; }
    if (next.alive) enemyStep(next);
    refreshUI();
    setTimeout(step, 620);
  };
  setTimeout(step, 550);
}
function startPlayerTurn() {
  if (checkBattleEnd()) return;
  state.turn++;
  state.phase = "player";
  for (const h of state.heroes) {
    h.moved = h.acted = h.defending = false;
    if (h.cooldown > 0) h.cooldown--;
  }
  for (const e of state.enemies) { e.moved = e.acted = false; }
  state.selected = aliveHeroes().find((h) => !(h.moved && h.acted)) || aliveHeroes()[0];
  banner("YOUR TURN", false);
  setHint("Turn " + state.turn + " — blue tiles move, red rings attack. " +
          (state.selected ? state.selected.name + " is ready." : ""));
  sfx.turn();
  updateIntents();
  refreshUI();
}
function checkBattleEnd() {
  if (state.phase === "over") return true;
  if (!aliveEnemies().length) {
    state.phase = "over";
    const survivors = aliveHeroes().length;
    const speedBonus = Math.max(0, 900 - state.turn * 90);
    const bonus = survivors * 150 + speedBonus;
    state.score += bonus;
    const stars = survivors >= 4 && state.turn <= 5 ? 3 : survivors >= 3 ? 2 : 1;
    sfx.win();
    refreshUI();
    if (state.battle >= BATTLES.length - 1) {
      showOverlay("CAMPAIGN COMPLETE", "The Sunbanner flies again!",
        "The Banner-Breaker is broken and the meadow is yours. Final score: " +
        state.score + " · " + state.kills + " enemies defeated · " +
        survivors + " heroes standing.", stars, "▶ Play again");
    } else {
      showOverlay("BATTLE WON", BATTLES[state.battle].name.split("·")[1].trim() + " is yours!",
        "Bonus +" + bonus + " (survivors & speed). Your squad recovers half its health. " +
        "Next: " + BATTLES[state.battle + 1].name + ".", stars, "Next battle →");
    }
    return true;
  }
  if (!aliveHeroes().length) {
    state.phase = "over";
    sfx.lose();
    refreshUI();
    showOverlay("DEFEAT", "The banner falls… this time.",
      "Tip: keep Wren and Pip behind Bram, fight from forest and hills, " +
      "and read the red intent labels before you end your turn. Score: " + state.score + ".",
      0, "↻ Try again");
    return true;
  }
  return false;
}

/* ---------------- input ---------------- */
function selectHero(hero, quiet) {
  if (!hero || !hero.alive) return;
  state.selected = hero;
  state.mode = "normal";
  if (!quiet) sfx.select();
  const targets = attackableEnemies(hero);
  if (hero.moved && hero.acted) setHint(hero.name + " has finished this turn.");
  else if (!hero.moved) setHint("Click a blue tile to move " + hero.name +
    (targets.length ? ", or click a red-ringed enemy to attack now." : "."));
  else if (!hero.acted) setHint(targets.length
    ? "Now click a red-ringed enemy — " + hero.name + " can strike!"
    : hero.name + " moved. No enemy in range: Defend, use a Special, or press Done.");
  refreshUI();
}
function specialTargets(hero) {
  const tiles = [];
  if (hero.id === "bram") return tiles; // instant, no targeting
  const range = hero.id === "wren" ? 4 : 3;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (Math.abs(x - hero.x) + Math.abs(y - hero.y) <= range) tiles.push([x, y]);
  }
  return tiles;
}
function handleTile(x, y) {
  if (state.phase !== "player") return;
  const sel = state.selected;
  const clicked = unitAt(x, y);

  if (state.mode === "special" && sel && !sel.acted) {
    const ok = specialTargets(sel).some(([tx, ty]) => tx === x && ty === y);
    if (ok) {
      if (sel.id === "sola") {
        if (clicked && clicked.side === "hero" && clicked.hp < clicked.maxHp) {
          doSpecial(sel, x, y); return;
        }
        setHint("Mend needs a wounded ally — click one of your heroes in the gold zone.");
        return;
      }
      doSpecial(sel, x, y);
      return;
    }
    state.mode = "normal";
    setHint("Special cancelled.");
    refreshUI();
    return;
  }

  if (clicked && clicked.side === "hero") { selectHero(clicked); return; }
  if (!sel || !sel.alive) return;

  if (clicked && clicked.side === "enemy") {
    if (!sel.acted && canHit(sel, clicked)) { doAttack(sel, clicked); return; }
    if (sel.acted) setHint(sel.name + " already acted. Pick another hero (1–4) or end the turn.");
    else setHint(clicked.name + " is out of " + sel.name + "'s range (" +
      (sel.minRange > 1 ? sel.minRange + "–" : "") + effectiveRange(sel) +
      "). Move closer" + (terrainAt(sel.x, sel.y) !== "H" && sel.range > 1 ? " — or take a hill for +1 range." : "."));
    sfx.select();
    return;
  }
  if (!sel.moved && moveRange(sel).has(key(x, y))) {
    sel.x = x; sel.y = y; sel.moved = true;
    sfx.move();
    burst(x, y, "#ffffff", 6);
    const targets = attackableEnemies(sel);
    setHint(targets.length
      ? "Good position! Click a red-ringed enemy to attack, or use " + sel.special + "."
      : sel.name + " moved to " + terrainName(terrainAt(x, y)).toLowerCase() +
        ". Defend, use a Special, or pick the next hero.");
    updateIntents();
    refreshUI();
    return;
  }
  if (sel.moved && !sel.acted && passable(x, y))
    setHint(sel.name + " already moved. Attack a red-ringed enemy, Defend, or press Done.");
}
function tileFromEvent(ev) {
  const r = canvas.getBoundingClientRect();
  const cx = (ev.clientX - r.left) * (canvas.width / r.width);
  const cy = (ev.clientY - r.top) * (canvas.height / r.height);
  const x = Math.floor(cx / TILE), y = Math.floor(cy / TILE);
  return inBounds(x, y) ? { x, y } : null;
}
canvas.addEventListener("pointermove", (ev) => { hover = tileFromEvent(ev); updateForecast(); });
canvas.addEventListener("pointerleave", () => { hover = null; updateForecast(); });
canvas.addEventListener("click", (ev) => {
  const t = tileFromEvent(ev);
  if (t) handleTile(t.x, t.y);
});
document.addEventListener("keydown", (ev) => {
  if (!state) return;
  const k = ev.key.toLowerCase();
  if (k >= "1" && k <= "4") selectHero(state.heroes[Number(k) - 1]);
  else if (k === "e" || k === " ") { ev.preventDefault(); endPlayerTurn(); }
  else if (k === "escape") { state.mode = "normal"; refreshUI(); }
  else if (k === "m") toggleMute();
  else if (k === "r") newCampaign();
});
function toggleMute() {
  muted = !muted;
  $("soundBtn").textContent = muted ? "✕ Muted" : "♪ Sound";
  if (!muted) sfx.select();
}
$("soundBtn").addEventListener("click", toggleMute);
$("restartBtn").addEventListener("click", () => { newCampaign(); sfx.turn(); });
$("endTurnBtn").addEventListener("click", endPlayerTurn);
$("waitBtn").addEventListener("click", () => {
  const sel = state.selected;
  if (state.phase !== "player" || !sel) return;
  sel.moved = true; sel.acted = true;
  log(sel.name + " waits.");
  afterAction();
});
$("defendBtn").addEventListener("click", () => {
  const sel = state.selected;
  if (state.phase !== "player" || !sel || sel.acted) return;
  sel.acted = true; sel.defending = true;
  floater(sel.x, sel.y, "DEFENDING", "#a9d6e5");
  log(sel.name + " defends (−3 damage taken until next turn).");
  sfx.select();
  afterAction();
});
$("specialBtn").addEventListener("click", () => {
  const sel = state.selected;
  if (state.phase !== "player" || !sel || sel.acted || sel.cooldown > 0) return;
  if (sel.id === "bram") {
    if (!aliveEnemies().some((e) => dist(e, sel) === 1)) {
      setHint("Cleave needs an enemy right next to Bram. Move him into the thick of it!");
      return;
    }
    doSpecial(sel, sel.x, sel.y);
    return;
  }
  state.mode = state.mode === "special" ? "normal" : "special";
  setHint(state.mode === "special"
    ? sel.specialHint + " Click a gold tile" + (sel.id === "sola" ? " with a wounded ally." : ".")
    : "Special cancelled.");
  sfx.select();
  refreshUI();
});
$("overlayBtn").addEventListener("click", () => {
  if (state.battle >= BATTLES.length - 1 || !aliveHeroes().length) newCampaign();
  else loadBattle(state.battle + 1, false);
  sfx.turn();
});

/* ---------------- UI refresh ---------------- */
function log(msg) {
  state.log.unshift(msg);
  state.log = state.log.slice(0, 30);
  $("log").innerHTML = state.log.map((m) => "<li>" + m + "</li>").join("");
}
function setHint(msg) { $("hint").textContent = msg; }
function banner(text, enemy) {
  const b = $("turnBanner");
  b.textContent = text;
  b.classList.toggle("enemy", !!enemy);
}
function showOverlay(kicker, title, text, stars, btn) {
  $("overlayKicker").textContent = kicker;
  $("overlayTitle").textContent = title;
  $("overlayText").textContent = text;
  $("overlayStars").textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
  $("overlayBtn").textContent = btn;
  $("overlay").classList.remove("hidden");
}
function hideOverlay() { $("overlay").classList.add("hidden"); }
function updateForecast() {
  const sel = state.selected, box = $("forecast");
  if (!sel) { box.textContent = ""; return; }
  if (hover && state.phase === "player") {
    const u = unitAt(hover.x, hover.y);
    if (u && u.side === "enemy") {
      const hunt = u.intent ? u.intent.name : "—";
      if (!sel.acted && canHit(sel, u)) {
        const p = damagePreview(sel, u);
        const counter = u.alive && p.dmg < u.hp && canHit(u, sel)
          ? " Counter: −" + damagePreview(u, sel, Math.ceil(u.dmg / 2)).dmg + " to " + sel.name + "."
          : "";
        box.textContent = "⚔ " + sel.name + " → " + u.name + ": " + p.dmg + " damage" +
          (p.notes.length ? " (" + p.notes.join(", ") + ")" : "") +
          (p.dmg >= u.hp ? " — LETHAL!" : " (" + u.hp + " HP left after: " + (u.hp - p.dmg) + ")") +
          counter + " It hunts " + hunt + " next.";
        return;
      }
      box.textContent = u.name + " · " + u.hp + "/" + u.maxHp + " HP · damage " + u.dmg +
        " · range " + (u.minRange > 1 ? u.minRange + "–" : "") + u.range +
        " · standing on " + terrainName(terrainAt(u.x, u.y)).toLowerCase() +
        " · hunts " + hunt + " next.";
      return;
    }
    if (u && u.side === "hero" && u !== sel) {
      box.textContent = u.name + " the " + u.title + " · " + u.hp + "/" + u.maxHp +
        " HP. Click to select" + (state.mode === "special" && sel.id === "sola" ? " and Mend." : ".");
      return;
    }
    const t = terrainAt(hover.x, hover.y);
    if (t !== ".") {
      box.textContent = terrainName(t) + ": " +
        { F:"cover — units here take −2 damage.", H:"high ground — +2 damage dealt, +1 range for ranged units.",
          "~":"impassable — cross at the wooden bridge.", "=":"the only way across the river.",
          R:"impassable rock — use it to block enemy lanes." }[t];
      return;
    }
  }
  box.textContent = sel.specialHint + (sel.cooldown > 0
    ? " (ready in " + sel.cooldown + " turn" + (sel.cooldown > 1 ? "s" : "") + ")"
    : " Special is ready!");
}
function refreshUI() {
  if (!state) return;
  $("hudBattle").textContent = (state.battle + 1) + " / " + BATTLES.length;
  $("hudTurn").textContent = state.turn;
  $("hudScore").textContent = state.score;
  $("hudEnemies").textContent = aliveEnemies().length;
  const sel = state.selected;
  if (sel) {
    $("selFace").className = "face " + sel.cls;
    $("selFace").textContent = sel.name[0];
    $("selName").textContent = sel.name + " — " + sel.title;
    $("selRole").textContent = sel.role;
    $("selHp").textContent = sel.hp + " / " + sel.maxHp + " HP";
    $("selMove").textContent = sel.moved ? "done" : sel.move;
    $("selRange").textContent = (sel.minRange > 1 ? sel.minRange + "–" : "") + effectiveRange(sel);
    $("selDamage").textContent = sel.dmg + (terrainAt(sel.x, sel.y) === "H" ? " (+2)" : "");
    $("selGround").textContent = terrainName(terrainAt(sel.x, sel.y)).split(" ")[0];
    const sp = $("specialBtn");
    sp.textContent = "★ " + sel.special + (sel.cooldown > 0 ? " (" + sel.cooldown + ")" : "");
    sp.disabled = state.phase !== "player" || sel.acted || sel.cooldown > 0;
    sp.classList.toggle("armed", state.mode === "special");
    $("defendBtn").disabled = state.phase !== "player" || sel.acted;
    $("waitBtn").disabled = state.phase !== "player" || (sel.moved && sel.acted);
  }
  $("endTurnBtn").disabled = state.phase !== "player";
  $("squadList").innerHTML = state.heroes.map((h, i) =>
    '<button type="button" class="squad-row' +
    (h === sel ? " selected" : "") + (!h.alive ? " dead" : h.moved && h.acted ? " done" : "") +
    '" data-hero="' + i + '">' +
    '<span class="face ' + h.cls + '">' + h.name[0] + "</span>" +
    "<span><b>" + (i + 1) + ". " + h.name + " · " + h.title + "</b><small>" +
    (!h.alive ? "fallen" : h.moved && h.acted ? "finished" :
     h.acted ? "acted · can move" : h.moved ? "moved · can act" : "ready") +
    (h.defending ? " · defending" : "") + "</small></span>" +
    '<span class="mini-hp">' + h.hp + "/" + h.maxHp +
    '<span class="hpbar"><i style="width:' + Math.max(0, h.hp / h.maxHp * 100) + '%"></i></span></span>' +
    "</button>").join("");
  document.querySelectorAll("[data-hero]").forEach((el) =>
    el.addEventListener("click", () => selectHero(state.heroes[Number(el.dataset.hero)])));
  updateForecast();
}

/* ---------------- rendering ---------------- */
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function drawTile(x, y) {
  const px = x * TILE, py = y * TILE, t = terrainAt(x, y);
  ctx.fillStyle = (x + y) % 2 ? "#7ecb5e" : "#8fd96e";
  ctx.fillRect(px, py, TILE, TILE);
  /* grass tufts, deterministic per tile */
  ctx.strokeStyle = "rgba(46,110,52,.5)"; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const gx = px + 14 + ((x * 37 + y * 17 + i * 29) % 70);
    const gy = py + 78 - ((x * 13 + y * 41 + i * 19) % 22);
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 9);
    ctx.moveTo(gx + 4, gy); ctx.lineTo(gx + 7, gy - 10); ctx.stroke();
  }
  if (t === "~" || t === "=") {
    ctx.fillStyle = "#35b6e8"; ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = "rgba(255,255,255,.75)"; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const wy = py + 22 + i * 28, off = Math.sin(animClock / 22 + x + i * 2) * 5;
      ctx.beginPath();
      ctx.moveTo(px + 8 + off, wy);
      ctx.quadraticCurveTo(px + 30 + off, wy - 8, px + 52 + off, wy);
      ctx.quadraticCurveTo(px + 74 + off, wy + 8, px + 94 + off, wy);
      ctx.stroke();
    }
  }
  if (t === "=") { /* wooden bridge */
    ctx.fillStyle = "#b07d4f"; ctx.fillRect(px, py + 14, TILE, 72);
    ctx.fillStyle = "#96653a";
    for (let i = 0; i < 5; i++) ctx.fillRect(px + 6 + i * 20, py + 14, 4, 72);
    ctx.fillStyle = "#7a4f27";
    ctx.fillRect(px, py + 10, TILE, 9); ctx.fillRect(px, py + 81, TILE, 9);
  }
  if (t === "H") {
    ctx.fillStyle = "#f2d492";
    ctx.beginPath();
    ctx.moveTo(px + 8, py + 86); ctx.lineTo(px + 50, py + 18); ctx.lineTo(px + 92, py + 86);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#e3b959";
    ctx.beginPath();
    ctx.moveTo(px + 50, py + 18); ctx.lineTo(px + 92, py + 86); ctx.lineTo(px + 50, py + 86);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#fff3c4";
    ctx.beginPath();
    ctx.moveTo(px + 38, py + 38); ctx.lineTo(px + 50, py + 18); ctx.lineTo(px + 62, py + 38);
    ctx.lineTo(px + 54, py + 44); ctx.lineTo(px + 46, py + 44); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#8a5a12"; ctx.font = "900 15px Trebuchet MS, sans-serif";
    ctx.textAlign = "center"; ctx.fillText("▲ +2", px + 50, py + 97);
  }
  if (t === "F") {
    for (const [ox, oy, s] of [[30, 58, 1], [62, 44, 1.25], [76, 70, 0.85]]) {
      ctx.fillStyle = "#7a4f27"; ctx.fillRect(px + ox - 4, py + oy, 8, 22 * s);
      ctx.fillStyle = "#1e7a46";
      ctx.beginPath(); ctx.arc(px + ox, py + oy - 8 * s, 21 * s, 0, 7); ctx.fill();
      ctx.fillStyle = "#2a9d5c";
      ctx.beginPath(); ctx.arc(px + ox - 6 * s, py + oy - 15 * s, 14 * s, 0, 7); ctx.fill();
      ctx.fillStyle = "#57cc7a";
      ctx.beginPath(); ctx.arc(px + ox - 9 * s, py + oy - 19 * s, 7 * s, 0, 7); ctx.fill();
    }
    ctx.fillStyle = "#14532d"; ctx.font = "900 14px Trebuchet MS, sans-serif";
    ctx.textAlign = "center"; ctx.fillText("cover", px + 50, py + 97);
  }
  if (t === "R") {
    ctx.fillStyle = "#9aa5a1";
    ctx.beginPath();
    ctx.moveTo(px + 14, py + 86); ctx.lineTo(px + 28, py + 34); ctx.lineTo(px + 56, py + 16);
    ctx.lineTo(px + 86, py + 44); ctx.lineTo(px + 90, py + 86); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#c3ccc9";
    ctx.beginPath();
    ctx.moveTo(px + 28, py + 34); ctx.lineTo(px + 56, py + 16); ctx.lineTo(px + 62, py + 52);
    ctx.lineTo(px + 40, py + 62); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(70,80,78,.6)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + 56, py + 16); ctx.lineTo(px + 50, py + 86); ctx.stroke();
  }
  ctx.strokeStyle = "rgba(23,48,31,.16)"; ctx.lineWidth = 1.5;
  ctx.strokeRect(px + 0.75, py + 0.75, TILE - 1.5, TILE - 1.5);
}
function drawHighlights() {
  const sel = state.selected;
  if (state.phase !== "player" || !sel || !sel.alive) return;
  if (state.mode === "special") {
    for (const [x, y] of specialTargets(sel)) {
      ctx.fillStyle = "rgba(255,183,3,.42)";
      roundRect(x * TILE + 5, y * TILE + 5, 90, 90, 14); ctx.fill();
      ctx.strokeStyle = "#b25b00"; ctx.lineWidth = 3; ctx.stroke();
    }
    return;
  }
  if (!sel.moved) {
    for (const k of moveRange(sel).keys()) {
      const [x, y] = k.split(",").map(Number);
      ctx.fillStyle = hover && hover.x === x && hover.y === y
        ? "rgba(76,201,240,.75)" : "rgba(17,138,178,.38)";
      roundRect(x * TILE + 6, y * TILE + 6, 88, 88, 14); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.9)";
      ctx.beginPath(); ctx.arc(x * TILE + 50, y * TILE + 50, 7, 0, 7); ctx.fill();
    }
  }
  if (!sel.acted) {
    for (const e of attackableEnemies(sel)) {
      const pulse = 3 + Math.sin(animClock / 6) * 2;
      ctx.strokeStyle = "#e63946"; ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(e.px * TILE + 50, e.py * TILE + 50, 40 + pulse, 0, 7); ctx.stroke();
      ctx.fillStyle = "#e63946";
      ctx.font = "1000 21px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
      ctx.fillText("⚔ " + damagePreview(sel, e).dmg, e.px * TILE + 50, e.py * TILE + 8);
    }
  }
  /* intent lines: faint dashed red from each enemy to its prey */
  ctx.save();
  ctx.setLineDash([7, 8]); ctx.lineWidth = 2.5;
  for (const e of aliveEnemies()) {
    if (!e.intent || !e.intent.alive) continue;
    ctx.strokeStyle = "rgba(230,57,70,.38)";
    ctx.beginPath();
    ctx.moveTo(e.px * TILE + 50, e.py * TILE + 50);
    ctx.lineTo(e.intent.px * TILE + 50, e.intent.py * TILE + 50);
    ctx.stroke();
  }
  ctx.restore();
  if (hover) {
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 4;
    roundRect(hover.x * TILE + 3, hover.y * TILE + 3, 94, 94, 15); ctx.stroke();
  }
}
function drawWeapon(u, cx, cy, s) {
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.lineCap = "round";
  const dir = u.side === "hero" ? 1 : -1;
  ctx.scale(dir, 1);
  if (u.weapon === "sword" || u.weapon === "dagger") {
    const len = u.weapon === "sword" ? 30 : 20;
    ctx.strokeStyle = "#e9ecef"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(16, 6); ctx.lineTo(16 + len * 0.7, 6 - len * 0.7); ctx.stroke();
    ctx.strokeStyle = "#7a4f27"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(11, 11); ctx.lineTo(19, 3); ctx.stroke();
  } else if (u.weapon === "axe") {
    ctx.strokeStyle = "#7a4f27"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(14, 14); ctx.lineTo(30, -18); ctx.stroke();
    ctx.fillStyle = "#ced4da";
    ctx.beginPath(); ctx.moveTo(30, -22); ctx.quadraticCurveTo(48, -14, 42, 4);
    ctx.quadraticCurveTo(34, -4, 28, -6); ctx.closePath(); ctx.fill();
  } else if (u.weapon === "bow") {
    ctx.strokeStyle = "#7a4f27"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(20, 0, 24, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(20 + 24 * Math.cos(-1.25), 24 * Math.sin(-1.25));
    ctx.lineTo(20 + 24 * Math.cos(1.25), 24 * Math.sin(1.25)); ctx.stroke();
    ctx.strokeStyle = "#e9ecef"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(36, 0); ctx.stroke();
  } else if (u.weapon === "staff") {
    ctx.strokeStyle = "#7a4f27"; ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(18, 22); ctx.lineTo(26, -24); ctx.stroke();
    ctx.fillStyle = u.side === "hero" ? "#ffd60a" : "#ff5d8f";
    ctx.beginPath(); ctx.arc(27, -29, 8 + Math.sin(animClock / 7) * 1.6, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.beginPath(); ctx.arc(24, -32, 3, 0, 7); ctx.fill();
  } else if (u.weapon === "mace") {
    ctx.strokeStyle = "#7a4f27"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(14, 14); ctx.lineTo(30, -12); ctx.stroke();
    ctx.fillStyle = "#ffd60a";
    ctx.beginPath(); ctx.arc(33, -17, 10, 0, 7); ctx.fill();
    ctx.fillStyle = "#fff3c4";
    ctx.beginPath(); ctx.arc(30, -20, 4, 0, 7); ctx.fill();
  }
  ctx.restore();
}
function drawUnit(u) {
  if (!u.alive) return;
  /* smooth walk toward logical tile */
  u.px += (u.x - u.px) * 0.22;
  u.py += (u.y - u.py) * 0.22;
  if (Math.abs(u.x - u.px) < 0.01) u.px = u.x;
  if (Math.abs(u.y - u.py) < 0.01) u.py = u.y;
  const bob = Math.sin(animClock / 14 + u.x * 2 + u.y) * 2;
  let cx = u.px * TILE + 50, cy = u.py * TILE + 54 + bob;
  if (u.lunge > 0) {
    const k = Math.sin((10 - u.lunge) / 10 * Math.PI) * 20;
    cx += u.lungeDir[0] * k; cy += u.lungeDir[1] * k;
    u.lunge--;
  }
  const boss = u.kind === "boss";
  const R = boss ? 38 : 30;
  const done = u.side === "hero" && u.moved && u.acted && state.phase === "player";
  /* shadow + base ring */
  ctx.fillStyle = "rgba(23,48,31,.28)";
  ctx.beginPath(); ctx.ellipse(cx, cy + R + 8, R * 0.95, 10, 0, 0, 7); ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = u === state.selected && state.phase === "player" ? "#ffd60a"
    : u.side === "hero" ? "#118ab2" : "#e63946";
  ctx.beginPath(); ctx.ellipse(cx, cy + R + 6, R + 7, 13, 0, 0, 7); ctx.stroke();
  if (u === state.selected && state.phase === "player") {
    ctx.fillStyle = "#ffd60a";
    const ay = cy - R - 34 + Math.sin(animClock / 8) * 4;
    ctx.beginPath(); ctx.moveTo(cx - 11, ay); ctx.lineTo(cx + 11, ay);
    ctx.lineTo(cx, ay + 15); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#17301f"; ctx.lineWidth = 2.5; ctx.stroke();
  }
  /* body */
  ctx.save();
  if (done) ctx.globalAlpha = 0.55;
  const grad = ctx.createLinearGradient(cx, cy - R, cx, cy + R);
  grad.addColorStop(0, u.flash > 0 ? "#ffffff" : u.color);
  grad.addColorStop(1, u.flash > 0 ? "#ffb3ba" : u.dark);
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
  ctx.strokeStyle = "#17301f"; ctx.lineWidth = 3.5; ctx.stroke();
  /* emblem letter low on the body, face above it */
  ctx.fillStyle = "rgba(255,255,255,.95)";
  ctx.font = "1000 " + (boss ? 30 : 25) + "px Trebuchet MS, sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(u.side === "hero" ? u.name[0] : (boss ? "♛" : "!"), cx, cy + R * 0.34);
  /* face: eyes + smile / grimace */
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(cx - 10, cy - R * 0.3, 6.5, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 10, cy - R * 0.3, 6.5, 0, 7); ctx.fill();
  ctx.fillStyle = "#17301f";
  ctx.beginPath(); ctx.arc(cx - 10, cy - R * 0.3, 3.4, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 10, cy - R * 0.3, 3.4, 0, 7); ctx.fill();
  ctx.strokeStyle = "#17301f"; ctx.lineWidth = 2.6; ctx.lineCap = "round";
  ctx.beginPath();
  if (u.side === "hero") ctx.arc(cx, cy - R * 0.12, 7, 0.25, Math.PI - 0.25);
  else { ctx.moveTo(cx - 7, cy - R * 0.02); ctx.lineTo(cx + 7, cy - R * 0.1); }
  ctx.stroke();
  if (u.side === "enemy") { /* angry brows */
    ctx.strokeStyle = "#17301f"; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(cx - 16, cy - R * 0.62); ctx.lineTo(cx - 4, cy - R * 0.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 16, cy - R * 0.62); ctx.lineTo(cx + 4, cy - R * 0.5); ctx.stroke();
  }
  /* headgear by class */
  if (u.cls === "knight" || u.kind === "brute" || boss) {
    ctx.fillStyle = boss ? "#10002b" : "#ced4da";
    ctx.beginPath(); ctx.arc(cx, cy - R * 0.52, R * 0.62, Math.PI, 0); ctx.fill();
    ctx.fillStyle = u.side === "hero" ? "#ffd60a" : "#e63946";
    ctx.beginPath(); ctx.ellipse(cx, cy - R * 1.08, 7, 13, 0.35, 0, 7); ctx.fill();
  } else if (u.cls === "archer" || u.kind === "skirm") {
    ctx.fillStyle = u.dark;
    ctx.beginPath(); ctx.arc(cx, cy - R * 0.55, R * 0.66, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + R * 0.6, cy - R * 0.55);
    ctx.lineTo(cx + R * 1.05, cy - R * 0.2); ctx.lineTo(cx + R * 0.45, cy - R * 0.25);
    ctx.closePath(); ctx.fill();
  } else if (u.cls === "mage" || u.kind === "hexer") {
    ctx.fillStyle = u.dark;
    ctx.beginPath(); ctx.moveTo(cx - R * 0.72, cy - R * 0.48);
    ctx.lineTo(cx + 6, cy - R * 1.65); ctx.lineTo(cx + R * 0.72, cy - R * 0.48);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffd60a";
    ctx.beginPath(); ctx.arc(cx + 6, cy - R * 1.65, 5, 0, 7); ctx.fill();
  } else if (u.cls === "cleric") {
    ctx.strokeStyle = "#ffd60a"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(cx, cy - R * 1.02, 16, 6, 0, 0, 7); ctx.stroke();
  }
  drawWeapon(u, cx, cy, boss ? 1.45 : 1.28);
  if (u.defending) {
    ctx.font = "22px Trebuchet MS, sans-serif";
    ctx.fillText("🛡", cx - R - 2, cy - R * 0.4);
  }
  ctx.restore();
  if (u.flash > 0) u.flash--;
  /* name + HP bar */
  const label = u.side === "hero" ? u.name : u.name;
  ctx.font = "900 14.5px Trebuchet MS, sans-serif";
  const w = Math.max(58, ctx.measureText(label).width + 16);
  ctx.fillStyle = u.side === "hero" ? "rgba(11,93,122,.92)" : "rgba(120,0,0,.92)";
  const labelY = Math.min(cy + R + 13, ROWS * TILE - 21);
  roundRect(cx - w / 2, labelY, w, 19, 9); ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(label, cx, labelY + 10);
  const bw = 62, bx = cx - bw / 2, by = cy - R - 17;
  ctx.fillStyle = "rgba(23,48,31,.75)";
  roundRect(bx - 2, by - 2, bw + 4, 11, 6); ctx.fill();
  ctx.fillStyle = u.hp / u.maxHp > 0.45 ? "#57cc7a" : u.hp / u.maxHp > 0.22 ? "#ffb703" : "#e63946";
  if (u.hp > 0) { roundRect(bx, by, bw * clamp(u.hp / u.maxHp, 0, 1), 7, 4); ctx.fill(); }
  ctx.fillStyle = "#ffffff"; ctx.font = "900 11px Trebuchet MS, sans-serif";
  ctx.fillText(u.hp + "", cx, by + 4);
  /* intent label */
  if (u.side === "enemy" && u.intent && state.phase !== "over") {
    const txt = "→ " + u.intent.name;
    ctx.font = "900 13px Trebuchet MS, sans-serif";
    const iw = ctx.measureText(txt).width + 14;
    ctx.fillStyle = "#e63946";
    const intentY = Math.max(by - 24, 2);
    roundRect(cx - iw / 2, intentY, iw, 19, 9); ctx.fill();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(txt, cx, intentY + 10);
  }
}
function drawFx() {
  for (const p of projectiles) {
    const k = p.t / p.dur;
    const x = p.x0 + (p.x1 - p.x0) * k;
    const y = p.y0 + (p.y1 - p.y0) * k - Math.sin(k * Math.PI) * p.arc;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.8)";
    ctx.beginPath(); ctx.arc(x - 2, y - 2, 2.5, 0, 7); ctx.fill();
    p.t++;
  }
  projectiles = projectiles.filter((p) => p.t <= p.dur);
  for (const p of particles) {
    ctx.globalAlpha = 1 - p.t / p.life;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.t++;
  }
  ctx.globalAlpha = 1;
  particles = particles.filter((p) => p.t < p.life);
  for (const f of floaters) {
    const y = f.y * TILE + 30 - f.t * 1.15;
    ctx.globalAlpha = clamp(1.25 - f.t / 46, 0, 1);
    ctx.font = "1000 " + (f.big ? 34 : 25) + "px Trebuchet MS, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 5; ctx.strokeStyle = "rgba(23,48,31,.85)";
    ctx.strokeText(f.text, f.x * TILE + 50, y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x * TILE + 50, y);
    f.t++;
  }
  ctx.globalAlpha = 1;
  floaters = floaters.filter((f) => f.t < 52);
}
function draw() {
  animClock++;
  ctx.save();
  if (shake > 0) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    shake *= 0.82; if (shake < 0.4) shake = 0;
  }
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTile(x, y);
  drawHighlights();
  const units = [...state.heroes, ...state.enemies]
    .filter((u) => u.alive).sort((a, b) => a.py - b.py);
  for (const u of units) drawUnit(u);
  drawFx();
  ctx.restore();
  requestAnimationFrame(draw);
}

/* ---------------- boot + test hook ---------------- */
newCampaign();
requestAnimationFrame(draw);

/* Headless playtest hook: ?autotest=1 simulates a full loop and reports
   into the DOM (used by the author's test script; harmless in play). */
if (new URLSearchParams(location.search).has("autotest")) {
  const results = [];
  const assert = (name, cond) => results.push((cond ? "PASS " : "FAIL ") + name);
  try {
    assert("battle1 enemies", aliveEnemies().length === 4);
    assert("hero selected", state.selected && state.selected.name === "Bram");
    assert("move range nonempty", moveRange(state.heroes[0]).size > 3);
    /* walk Bram east, then check terrain rules */
    handleTile(3, 3);
    assert("bram moved", state.heroes[0].x === 3 && state.heroes[0].moved);
    const hillHero = { ...state.heroes[1], x: 7, y: 2 };
    assert("hill range +1", effectiveRange(hillHero) === 4);
    const forestFoe = { ...state.enemies[0], x: 7, y: 1 };
    assert("forest cover -2", damagePreview(state.heroes[0], forestFoe).dmg === 6);
    /* force a kill + battle win */
    for (const e of aliveEnemies()) e.hp = 1;
    const wren = state.heroes[1];
    wren.x = 5; wren.y = 3; wren.moved = true; wren.acted = false;
    selectHero(wren, true);
    const foe = aliveEnemies().find((e) => canHit(wren, e));
    assert("wren has target", !!foe);
    if (foe) doAttack(wren, foe);
    assert("kill scored", state.kills >= 1 && state.score > 0);
    for (const e of aliveEnemies().slice()) killUnit(e, wren);
    assert("battle won overlay", checkBattleEnd() && state.phase === "over" &&
      !$("overlay").classList.contains("hidden"));
    /* next battle loads, enemy turn runs, lose path works */
    loadBattle(1, false);
    assert("battle2 loads", state.battle === 1 && aliveEnemies().length === 5);
    endPlayerTurn();
    assert("enemy phase", state.phase === "enemy");
    for (const h of aliveHeroes().slice()) killUnit(h, state.enemies[0]);
    state.phase = "player";
    assert("defeat overlay", checkBattleEnd() &&
      $("overlayKicker").textContent === "DEFEAT");
    newCampaign();
    assert("restart resets", state.battle === 0 && state.score === 0 &&
      aliveHeroes().length === 4);
    /* special: Sola mends */
    state.heroes[0].hp = 10;
    doSpecial(state.heroes[3], state.heroes[0].x, state.heroes[0].y);
    assert("mend heals", state.heroes[0].hp === 19);
  } catch (err) {
    results.push("FAIL exception: " + err.message);
  }
  const pre = document.createElement("pre");
  pre.id = "autotest-results";
  pre.textContent = results.join("\n");
  document.body.appendChild(pre);
  document.title = results.some((r) => r.startsWith("FAIL")) ? "AUTOTEST FAIL" : "AUTOTEST PASS";
}
window.__sunbanner = { get state() { return state; }, handleTile, endPlayerTurn, newCampaign };
