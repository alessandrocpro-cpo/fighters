// Contrôle RPG : une ligne par palier (coups pour tuer, coups encaissés, durée des combats) et rythme des niveaux,
// mesurés sur le bot de tools/balance.mjs (mêmes règles, mêmes choix). Échoue (code 1) si une ligne sort des cibles.
// Le bot prend une faveur au hasard à chaque proposition, comme dans un vrai run.
// Usage : node tools/rpgcheck.mjs [combats-par-bot] [bots] [sans]   (« sans » = sans jamais prendre de faveur)
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src');
const files = fs.readdirSync(dir).filter(f => /^[0-5]\d-.*\.js$/.test(f)).sort();
const ctx = { console, Math, Date }; vm.createContext(ctx);
vm.runInContext(files.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n') + '\n;globalThis.A={boonVal,rollBoons,boonDue,BOON_XP,FLASK_HEAL,newHero,computeStats,makeEnemy,createFight,simulateFight,winChance,lootForFloor,makeItem,makeRng,xpReward,xpToNext,grantXp,rollChoice,salvageValue,ORIGINS,starterWeapon,petStats,petSlots,makePet,teamPower,STAT_KEYS,WIN_HEAL,DEATH_XP_KEEP,learnActive,recommendLoadout,enemyTraits,clamp,dmgScale};', ctx);
const A = ctx.A;
const FIGHTS = +process.argv[2] || 1500, BOTS = +process.argv[3] || 4;

/* Cibles validées par Alessandro le 2026-12-06 : combats de durée stable (25 à 45 s), fin de tour très difficile
   mais atteignable, façon souls-like (le talent compte, le grind ne doit pas dégoûter) */
const T = {
  killNormal: [5, 24],   // attaques du héros pour battre un adversaire d'étage normal (esquives comprises) ; la durée prime
  killBoss: [10, 28],    // idem pour un boss (tous les 10 étages)
  survive: [5, 16],      // coups adverses que le héros encaisse, PV pleins
  surviveBoss: [4, 16],  // boss : on peut mourir en 4 coups non parés (façon souls-like)
  fightSec: [25, 45],    // durée d'un combat en x1 (estimée), à partir de l'étage 10
  fightSecEarly: [8, 45],// étages 1 à 14 : combats d'apprentissage, courts (tueries d'un coup ignorées avant l'étage 5)
  levelMin: { 5: [1, 6], 20: [5, 25], 50: [10, 45], 75: [15, 60] }, // minutes pour passer un niveau, autour de ces niveaux
  hoursTo: { 50: [1, 8], 100: [6, 22], 101: [7, 26] }, // heures de jeu automatique (sans réflexes) pour atteindre l'étage
  skillEdge100: .15,     // au boss de l'étage 100, un joueur habile gagne au moins 15 points de plus que le jeu auto
};
const SEC_PER_STRIKE = 1.1, SEC_BETWEEN = 12; // estimations : animation d'un échange en x1, menus entre 2 combats

/* Dégâts moyens d'une attaque, esquive, parade, critique et armure comprises */
function effHit(a, d, g) {
  const hit = (1 - A.clamp(d.evade - a.acc, .02, .6)) * (1 - d.block);
  const crit = 1 + a.crit * (a.critMult - 1);
  const arm = d.armor * (1 - a.pierce);
  return a.dmg * (g || 1) * crit * (50 / (50 + arm)) * hit;
}
function fightLen(hero, eq, pets, hp, en, n) {
  let strikes = 0, wins = 0;
  for (let i = 0; i < n; i++) {
    const F = A.createFight(hero, eq, pets, hp, en, 7919 * i + 13);
    const ev = F.runAuto();
    strikes += ev.filter(e => e.type === 'atk').length; if (F.winner === 'L') wins++;
  }
  return { strikes: strikes / n, win: wins / n };
}

/* Joueur qui réussit une part des coups parfaits et des parades (moyen 50 %, habile 70 %) */
function skilledWin(hero, eq, pets, hp, en, n, rate) {
  let w = 0; const rr = A.makeRng(4242);
  for (let i = 0; i < n; i++) {
    const F = A.createFight(hero, eq, pets, hp, en, 7919 * i + 13); let g = 0;
    while (!F.over && g++ < 5000) {
      F.autoActives(); const nx = F.next(); if (!nx) break;
      if (nx.strike) F.resolve({ perfect: nx.strike.heroStrike && rr() < rate, parry: nx.strike.telegraph && rr() < rate });
    }
    if (F.winner === 'L') w++;
  }
  return w / n;
}
const floorRows = {}, levelRows = {}, reachRows = {}, fails = [];
for (let b = 0; b < BOTS; b++) {
  const origin = Object.keys(A.ORIGINS)[b % 4], world = 1000 + b, r = A.makeRng(b * 99 + 7);
  const hero = A.newHero('Bot', {}, origin); const eq = { weapon: A.starterWeapon(origin) }; let pets = [];
  let portals = [1], best = 0, fights = 0, strikesTot = 0, lastLvFights = 0, lastLvStrikes = 0;
  const hours = () => (strikesTot * SEC_PER_STRIKE + fights * SEC_BETWEEN) / 3600;
  const st = () => A.computeStats(hero, eq);
  const grant = x => {
    const before = hero.level; A.grantXp(hero, x);
    for (let L = before; L < hero.level; L++) {
      const f = fights - lastLvFights, s = strikesTot - lastLvStrikes;
      (levelRows[L] = levelRows[L] || []).push({ fights: f, min: (s * SEC_PER_STRIKE + f * SEC_BETWEEN) / 60 / (hero.level - before) });
      if (L === hero.level - 1) { lastLvFights = fights; lastLvStrikes = strikesTot; }
    }
  };
  const takeItem = it => {
    if (it.slot === 'pet') { pets.push(it); pets.sort((x, y) => A.petStats(y).power - A.petStats(x).power); while (pets.length > A.petSlots(hero.level)) grant(A.salvageValue(pets.pop())); return; }
    const slot = it.slot === 'talisman' ? (!eq.tal1 ? 'tal1' : !eq.tal2 ? 'tal2' : (A.computeStats(hero, { ...eq, tal1: it }).power >= A.computeStats(hero, { ...eq, tal2: it }).power ? 'tal1' : 'tal2')) : it.slot;
    if (A.computeStats(hero, { ...eq, [slot]: it }).power > st().power) { if (eq[slot]) grant(A.salvageValue(eq[slot])); eq[slot] = it; } else grant(A.salvageValue(it));
  };
  const spend = () => {
    while (hero.choices > 0) {
      hero.choices--;
      const opts = A.rollChoice(hero, pets.length < A.petSlots(hero.level), r); let bo = opts[0], bp = -1;
      for (const o of opts) {
        const h2 = JSON.parse(JSON.stringify(hero)); let p2 = pets.slice();
        if (o.type === 'skill') h2.skills.push(o.id); else if (o.type === 'hp') h2.base.hp += o.v; else if (o.type === 'points') h2.points += o.v; else p2 = [...pets, A.makePet(r, hero.level, o.rarity, o.species)];
        const p = A.teamPower(A.computeStats(h2, eq), p2); if (p > bp) { bp = p; bo = o; }
      }
      if (bo.type === 'skill') hero.skills.push(bo.id); else if (bo.type === 'hp') hero.base.hp += bo.v; else if (bo.type === 'points') hero.points += bo.v; else pets.push(A.makePet(r, hero.level, bo.rarity, bo.species));
    }
    for (const id of ['devaste', 'bouclier', 'brise', 'cri', 'balayage', 'soin'].flatMap(x => [x, x, x])) if (!A.learnActive(hero, id) && hero.tp < 1) break;
    while (hero.points > 0) { let bk = 'str', bp = -1; for (const k of A.STAT_KEYS) { hero.base[k]++; const p = st().power; hero.base[k]--; if (p > bp) { bp = p; bk = k; } } hero.base[bk]++; hero.points--; }
  };
  while (fights < FIGHTS) {
    let floor = Math.max(...portals), hp = st().maxHp, flasks = 3, runXp = 0, runLoot = [], wins = 0, taken = 0;
    const boons = hero.boons = {}, bv = id => A.boonVal(boons, id);
    while (true) {
      const en = A.makeEnemy(floor, world);
      hero.loadout = A.recommendLoadout(hero, A.enemyTraits(en, st()));
      let wc = A.winChance(hero, eq, pets, hp, en, 24);
      while (wc < .6 && flasks > 0 && hp < st().maxHp * .7) { flasks--; hp = Math.min(st().maxHp, hp + Math.round(st().maxHp * (bv('alchimie') || A.FLASK_HEAL))); wc = A.winChance(hero, eq, pets, hp, en, 24); }
      if (floor > Math.max(...portals) && (wc < .35 || wc * A.xpReward(floor) < (1 - wc) * (runXp * (1 - A.DEATH_XP_KEEP) + runLoot.length * 30))) break;
      if (floor > best && floor === 101) (reachRows[101] = reachRows[101] || []).push({ fights, hours: hours(), lvl: hero.level });
      if (floor > best && (floor <= 10 || floor % 5 === 0)) { // première fois à cet étage : photo de l'équilibre
        const hs = st(), es = A.computeStats(en, en.equip), len = fightLen(hero, eq, pets, hs.maxHp, en, 30), g = A.dmgScale(floor);
        (floorRows[floor] = floorRows[floor] || []).push({ lvl: hero.level, hp: hs.maxHp, dmg: hs.dmg * g, ehp: es.maxHp, kill: es.maxHp / effHit(hs, es, g), survive: hs.maxHp / effHit(es, hs, g), sec: len.strikes * SEC_PER_STRIKE, win: len.win, boss: en.boss,
          skill: en.boss ? skilledWin(hero, eq, pets, hs.maxHp, en, 30, .7) : null, mid: en.boss ? skilledWin(hero, eq, pets, hs.maxHp, en, 30, .5) : null });
        (reachRows[floor] = reachRows[floor] || []).push({ fights, hours: hours(), lvl: hero.level });
      }
      fights++;
      const F = A.createFight(hero, eq, pets, hp, en, r.int(0, 1e9)); strikesTot += F.runAuto().filter(e => e.type === 'atk').length;
      const res = F.result([]);
      if (res.winner !== 'L') { runLoot = []; runXp = Math.floor(runXp * A.DEATH_XP_KEEP); break; }
      wins++; for (const id of res.spent) delete boons[id];
      runXp += Math.round(A.xpReward(floor) * (1 + st().xpBonus + bv('avarice') + A.BOON_XP * taken));
      runLoot.push(...A.lootForFloor(r, floor, floor % 10 === 0, bv('flair')));
      hp = Math.min(st().maxHp, res.heroHp + Math.round(st().maxHp * (A.WIN_HEAL + bv('festin'))));
      if (floor > best) best = floor;
      if (floor % 5 === 0) { hp = st().maxHp; flasks = 3; }
      if (floor % 10 === 0 && !portals.includes(floor + 1)) portals.push(floor + 1);
      if (process.argv[4] !== 'sans' && A.boonDue(wins)) { const o = A.rollBoons(boons, r, pets.length > 0); if (o.length) { const id = r.pick(o); boons[id] = (boons[id] || 0) + 1; taken++; if (id === 'alchimie') flasks = Math.min(3, flasks + 1); } }
      floor++;
      if (fights >= FIGHTS) break;
    }
    runLoot.forEach(takeItem); grant(runXp); spend();
  }
}

const avg = (a, k) => a.reduce((s, x) => s + x[k], 0) / a.length;
const out = (v, [lo, hi]) => v < lo || v > hi;
const f1 = v => v.toFixed(1).padStart(5);
console.log('Étage | boss | niv | PV héros | dégâts | PV adv | coups pour tuer | coups encaissés | combat (s) | victoire');
for (const f of Object.keys(floorRows).map(Number).sort((a, b) => a - b)) {
  const R = floorRows[f], boss = R[0].boss, kill = avg(R, 'kill'), surv = avg(R, 'survive'), sec = avg(R, 'sec');
  const flags = [f >= 5 && out(kill, boss ? T.killBoss : T.killNormal) && 'tuer', f >= 5 && out(surv, boss ? T.surviveBoss : T.survive) && 'encaisser', out(sec, f < 15 ? T.fightSecEarly : T.fightSec) && 'durée'].filter(Boolean);
  if (flags.length) fails.push(`étage ${f} : ${flags.join(', ')}`);
  const sk = boss ? ` (moyen ${Math.round(avg(R, 'mid') * 100)}%, habile ${Math.round(avg(R, 'skill') * 100)}%)` : '';
  console.log(`${String(f).padStart(5)} | ${boss ? 'oui ' : '    '} | ${f1(avg(R, 'lvl'))} | ${f1(avg(R, 'hp'))}    | ${f1(avg(R, 'dmg'))}  | ${f1(avg(R, 'ehp'))}  | ${f1(kill)}           | ${f1(surv)}           | ${f1(sec)}      | ${Math.round(avg(R, 'win') * 100)}%${sk}${flags.length ? '   ← ' + flags.join(', ') : ''}`);
}
const r100 = floorRows[100];
if (r100) { const edge = avg(r100, 'skill') - avg(r100, 'win'); if (edge < T.skillEdge100) fails.push(`boss 100 : le talent n'apporte que ${Math.round(edge * 100)} points`); }
console.log('\nÉtage atteint | combats (auto) | heures (estimées) | niveau');
for (const f of [10, 20, 30, 50, 70, 100, 101]) {
  const R = reachRows[f]; if (!R) { if (T.hoursTo[f]) fails.push(`étage ${f} jamais atteint`); continue; }
  const hrs = avg(R, 'hours'), tgt = T.hoursTo[f], bad = tgt && out(hrs, tgt); if (bad) fails.push(`étage ${f} : ${hrs.toFixed(1)} h (cible ${tgt.join('-')})`);
  console.log(`${String(f).padStart(13)} | ${f1(avg(R, 'fights'))}          | ${f1(hrs)}             | ${f1(avg(R, 'lvl'))}${bad ? '   ← hors cible' : ''}`);
}
console.log('\nNiveau | XP requise | combats pour passer | minutes (estimées)');
for (const L of Object.keys(levelRows).map(Number).sort((a, b) => a - b)) {
  const R = levelRows[L]; if (L % 5 && L !== 1) continue;
  const min = avg(R, 'min'), tgt = Object.entries(T.levelMin).find(([k]) => Math.abs(L - k) <= 2);
  const bad = tgt && out(min, tgt[1]); if (bad) fails.push(`niveau ${L} : ${min.toFixed(1)} min (cible ${tgt[1].join('-')})`);
  console.log(`${String(L).padStart(6)} | ${String(A.xpToNext(L)).padStart(10)} | ${f1(avg(R, 'fights'))}               | ${f1(min)}${bad ? '   ← hors cible' : ''}`);
}

/* Équiper puis retirer chaque objet rend exactement les mêmes stats (stats recalculées depuis la base) */
const rr = A.makeRng(42), hero = A.newHero('T', {}, 'brute'); hero.level = 30; let leaks = 0;
for (let i = 0; i < 300; i++) {
  const slot = ['weapon', 'armor', 'talisman'][i % 3], it = A.makeItem(rr, slot, 1 + (i % 100), i % 4);
  const eq0 = { weapon: A.starterWeapon('brute') }, before = JSON.stringify(A.computeStats(hero, eq0));
  A.computeStats(hero, { ...eq0, [slot === 'talisman' ? 'tal1' : slot]: it });
  if (JSON.stringify(A.computeStats(hero, eq0)) !== before) leaks++;
}
console.log(`\nÉquiper / retirer 300 objets : ${leaks ? leaks + ' écarts' : 'stats identiques'}`);
if (leaks) fails.push('stats modifiées après retrait d\'objet');
console.log(fails.length ? `\n${fails.length} hors cible :\n- ${fails.join('\n- ')}` : '\nTout dans les cibles.');
process.exitCode = fails.length ? 1 : 0;
