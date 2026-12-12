// Contrôle rogue-lite : graines, équité des étages, règles de mort, durée des runs et intérêt du choix
// « continuer / encaisser ». Joue avec les vraies fonctions de run du jeu (src/90-main.js), pas une copie.
// Usage : node tools/runcheck.mjs [combats-par-bot] [mondes] [sans]   (« sans » = runs joués sans jamais prendre de faveur)
import fs from 'fs'; import vm from 'vm'; import path from 'path'; import { fileURLToPath } from 'url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src');
const read = f => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n');
const main = read('90-main.js');
const cut = (a, b) => { const i = main.indexOf(a), j = main.indexOf(b, i); if (i < 0 || j < 0) throw new Error('repère introuvable dans 90-main.js : ' + (i < 0 ? a : b)); return main.slice(i, j); };
const logic = [
  'let S = null, alloc = null, _enemies = {}; const INV_MAX = 60; const save = () => {}; const toast = () => {}; const setTimeout = () => {};',
  cut('const heroStats = ', '/* ---------- Rendu racine'),
  cut('function resolvePendingFight()', 'function floorHint'),
].join('\n');
const files = fs.readdirSync(dir).filter(f => /^[0-5]\d-.*\.js$/.test(f)).sort();
const ctx = { console, Math: Object.create(Math, Object.getOwnPropertyDescriptors(Math)), Date }; vm.createContext(ctx);
vm.runInContext(files.map(read).join('\n') + '\n' + logic + `
;globalThis.G = { get S() { return S; }, set S(v) { S = v; _enemies = {}; },
  newGame, startRun, endRun, applyOutcome, takeBoon, flaskHeal, rollBoons, BOONS, BOON_IDS, BOON_CATS, BOON_EVERY, enemyAt, heroStats, myPets, heroFor, resolvePendingFight, autoEquipAll,
  makeEnemy, createFight, computeStats, teamPower, targetPower, winChance, makeRng, rollChoice, makePet, petSlots, petStats, learnActive,
  xpReward, salvageValue, recommendLoadout, enemyTraits, ORIGINS, STAT_KEYS, DEATH_XP_KEEP, TOWER_TOP };`, ctx);
const G = ctx.G;
const FIGHTS = +process.argv[2] || 900, WORLDS = +process.argv[3] || 500;
const NO_BOONS = process.argv[4] === 'sans';
const SEC_PER_STRIKE = 1.1, SEC_BETWEEN = 12, SEC_NEW_RUN = 8; // mêmes estimations que rpgcheck ; + retour au camp
const fails = [], clone = o => JSON.parse(JSON.stringify(o));
const check = (ok, label, detail) => { console.log(`${ok ? 'OK   ' : 'ÉCHEC'} ${label}${detail ? ' : ' + detail : ''}`); if (!ok) fails.push(label); };
const avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const q = (a, p) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))];
const pc = v => Math.round(v * 100) + ' %';
const bare = o => JSON.stringify(o, (k, v) => (k === 'id' ? undefined : v)); // les id d'objets sont aléatoires exprès
/* Hasard du jeu (butin, graines de combat) rendu reproductible pour que deux passages donnent les mêmes chiffres */
const seedMath = n => { const r = G.makeRng(n); ctx.Math.random = () => r(); };

/* Un combat complet. rate = part des coups parfaits et parades réussis (0 = automatique) */
function fight(rate, seed, rr) {
  const S = G.S, f = S.run.floor, en = G.enemyAt(f);
  const F = G.createFight(clone(G.heroFor(f)), S.equip, G.myPets(), S.run.hp, en, seed);
  let strikes = 0, g = 0;
  while (!F.over && g++ < 5000) {
    F.autoActives(); const n = F.next(); if (!n) break; if (!n.strike) continue;
    strikes++; F.resolve({ perfect: n.strike.heroStrike && rr() < rate, parry: n.strike.telegraph && rr() < rate });
  }
  return { res: { winner: F.winner, heroHp: Math.max(0, Math.round(F.U.L.hp)), orbXp: 0, spent: F.spent }, strikes };
}
/* Faveur proposée : le bot en prend une au hasard (joueur qui ne cherche pas à optimiser) */
const pickBoon = r => { const R = G.S.run; if (!R || !R.offer) return; if (NO_BOONS) R.offer = null; else G.takeBoon(r.pick(R.offer)); };
/* Dépense points, choix et techniques comme un joueur appliqué */
function spend(r) {
  const S = G.S, H = S.hero, st = () => G.computeStats(H, S.equip).power;
  while (H.choices > 0) {
    H.choices--; const slots = G.petSlots(H.level), free = S.pets.slice(0, slots).findIndex(p => !p);
    const o = G.rollChoice(H, free >= 0, r).find(x => x.type === 'skill') || { type: 'points', v: 2 };
    if (o.type === 'skill') H.skills.push(o.id); else H.points += o.v;
  }
  for (const id of ['devaste', 'bouclier', 'brise', 'cri', 'balayage', 'soin'].flatMap(x => [x, x, x])) G.learnActive(H, id);
  while (H.points > 0) { let b = 'str', bp = -1; for (const k of G.STAT_KEYS) { H.base[k]++; const p = st(); H.base[k]--; if (p > bp) { bp = p; b = k; } } H.base[b]++; H.points--; }
}
const drink = () => { const R = G.S.run, mx = G.heroStats().maxHp; R.flasks--; R.hp = Math.min(mx, R.hp + Math.round(mx * G.flaskHeal())); };
const wc = () => { const S = G.S, f = S.run.floor; return G.winChance(G.heroFor(f), S.equip, G.myPets(), S.run.hp, G.enemyAt(f), 24); };
const newSave = (origin, world) => { G.newGame('Bot', {}, origin); G.S.world = world; G.S = G.S; };
const originOf = i => Object.keys(G.ORIGINS)[i % 4];

console.log('--- Graines');
{
  const a = [], b = []; seedMath(1);
  for (let f = 1; f <= 120; f++) a.push(bare(G.makeEnemy(f, 777)));
  newSave('lame', 777); G.startRun(1); const rr = G.makeRng(5); for (let i = 0; i < 3 && G.S.run; i++) { const x = fight(0, i, rr); G.applyOutcome(G.enemyAt(G.S.run.floor), x.res); }
  for (let f = 1; f <= 120; f++) b.push(bare(G.makeEnemy(f, 777)));
  check(a.every((x, i) => x === b[i]), 'même monde = mêmes adversaires (étages 1 à 120), même après avoir joué');
  const diff = []; for (let f = 1; f <= 120; f++) diff.push(bare(G.makeEnemy(f, 778)) !== a[f - 1]);
  check(diff.every(Boolean), 'un autre monde = d\'autres adversaires');
  newSave('brute', 777); G.startRun(1); const h = s => bare(fight(.5, s, G.makeRng(9)));
  check(h(42) === h(42) && h(42) !== h(43), 'même graine de combat = même combat');
}

console.log(`\n--- Étages acceptables (${WORLDS} mondes)`);
{
  let n = 0, bad = 0, worst = 0;
  for (let w = 0; w < WORLDS; w++) for (const f of [1, 2, 3, 5, 10, 20, 35, 50, 75, 100]) {
    const en = G.makeEnemy(f, 5000 + w), t = G.targetPower(f), p = G.teamPower(G.computeStats({ ...en, boss: false }, en.equip), en.pets), d = Math.abs(p - t) / t;
    n++; worst = Math.max(worst, d); if (d > .05) bad++;
  }
  check(bad / n < .02, 'puissance de l\'adversaire à ±5 % de la courbe', `${bad} rejets sur ${n} (${(bad / n * 100).toFixed(2)} %), pire écart ${pc(worst)}`);
}

console.log('\n--- Premier run d\'un nouveau joueur (continue toujours, boit sous 60 % de chances)');
for (const [rate, label] of [[0, 'sans réflexes'], [.3, 'débutant 30 %'], [.6, 'bon 60 %']]) {
  const min = [], fl = [];
  for (let w = 0; w < 120; w++) {
    seedMath(100 + w); newSave(originOf(w), 9000 + w); G.startRun(1); const rr = G.makeRng(w + 1); let sec = 0;
    while (G.S.run) {
      while (G.S.run.flasks > 0 && G.S.run.hp < G.heroStats().maxHp * .7 && wc() < .6) drink();
      const f = G.S.run.floor, x = fight(rate, rr.int(0, 1e9), rr); sec += x.strikes * SEC_PER_STRIKE + SEC_BETWEEN;
      const o = G.applyOutcome(G.enemyAt(f), x.res); if (!o.win) fl.push(f); pickBoon(rr);
    }
    min.push(sec / 60);
  }
  console.log(`${label.padEnd(14)} première mort : étage médian ${q(fl, .5)} (10-90 % : ${q(fl, .1)}-${q(fl, .9)}), ${q(min, .5).toFixed(1)} min (${q(min, .1).toFixed(1)}-${q(min, .9).toFixed(1)}) ; morts dès l'étage 1 : ${pc(fl.filter(x => x === 1).length / fl.length)}`);
  if (rate === .3) check(q(min, .5) >= 3 && q(min, .5) <= 15, 'première mort d\'un débutant entre 3 et 15 min', q(min, .5).toFixed(1) + ' min');
}

console.log('\n--- Runs du bot (encaisse quand le risque dépasse le gain)');
const shots = {}, runs = [], decisions = [], firstTry = {};
for (let b = 0; b < 4; b++) {
  seedMath(b * 31 + 3); const r = G.makeRng(b * 99 + 7), rr = G.makeRng(b + 50); newSave(originOf(b), 1000 + b); let fights = 0;
  while (fights < FIGHTS) {
    const p = Math.max(...G.S.portals); if (!shots[p + ':' + b]) shots[p + ':' + b] = clone(G.S);
    G.startRun(p); let sec = SEC_NEW_RUN, n = 0;
    while (G.S.run) {
      let R = G.S.run, w = wc(); while (w < .6 && R.flasks > 0 && R.hp < G.heroStats().maxHp * .7) { drink(); w = wc(); }
      if (n) {
        decisions.push(w);
        const gain = w * G.xpReward(R.floor), risk = (1 - w) * (R.xp * (1 - G.DEATH_XP_KEEP) + R.loot.reduce((a, it) => a + G.salvageValue(it), 0));
        if (w < .35 || gain < risk) { runs.push({ n, min: sec / 60, start: R.start, end: 'encaissé' }); G.endRun('retreat'); break; }
      }
      if (R.floor % 10 === 0 && R.floor > G.S.best && R.hp > 0) { const k = R.floor; (firstTry[k] = firstTry[k] || []).push({ S: clone(G.S) }); }
      const f = R.floor, x = fight(0, rr.int(0, 1e9), rr); sec += x.strikes * SEC_PER_STRIKE + SEC_BETWEEN; n++; fights++;
      const o = G.applyOutcome(G.enemyAt(f), x.res); if (!o.win) runs.push({ n, min: sec / 60, start: R.start, end: 'mort' }); pickBoon(rr);
    }
    spend(r); G.autoEquipAll();
  }
}
const dead = runs.filter(x => x.end === 'mort').length;
console.log(`${runs.length} runs : ${q(runs.map(x => x.n), .5)} combats et ${q(runs.map(x => x.min), .5).toFixed(1)} min en médiane (10-90 % : ${q(runs.map(x => x.min), .1).toFixed(1)}-${q(runs.map(x => x.min), .9).toFixed(1)} min) ; ${pc(dead / runs.length)} finissent par une mort`);
console.log(`décisions continuer/encaisser : ${pc(decisions.filter(x => x >= .9).length / decisions.length)} évidentes (90 % de chances ou plus), ${pc(decisions.filter(x => x < .9 && x >= .4).length / decisions.length)} tendues (40 à 90 %), ${pc(decisions.filter(x => x < .4).length / decisions.length)} perdues d'avance`);

console.log('\n--- Faut-il pousser ou encaisser ? XP par minute (objets comptés à leur valeur de démantèlement), héros figé');
console.log('portail | encaisse après 1 | 2      | 4      | 5 (sanct.) | 9      | 10 (boss) | jamais | meilleur');
let shortBest = 0, rows = 0;
for (const p of [1, 11, 21, 41, 61, 81]) {
  const base = [0, 1, 2, 3].map(b => shots[p + ':' + b]).filter(Boolean); if (!base.length) continue;
  const res = [1, 2, 4, 5, 9, 10, 99].map(stop => {
    let xp = 0, sec = 0; seedMath(p * 7 + stop); const rr = G.makeRng(p * 13 + stop);
    for (let i = 0; i < 400; i++) {
      G.S = clone(base[i % base.length]); G.startRun(p); sec += SEC_NEW_RUN; let n = 0;
      while (true) {
        const R = G.S.run; while (R.flasks > 0 && R.hp < G.heroStats().maxHp * .6) drink();
        const x = fight(0, rr.int(0, 1e9), rr); sec += x.strikes * SEC_PER_STRIKE + SEC_BETWEEN; n++;
        const keep = R.xp; if (x.res.winner !== 'L') { xp += Math.floor(keep * G.DEATH_XP_KEEP); break; }
        G.applyOutcome(G.enemyAt(R.floor), x.res); pickBoon(rr);
        if (n >= stop) { xp += G.S.run.xp + G.S.run.loot.reduce((a, it) => a + G.salvageValue(it), 0); break; }
      }
    }
    return xp / (sec / 60);
  });
  const bi = res.indexOf(Math.max(...res)), names = ['1', '2', '4', '5', '9', '10', 'jamais']; rows++; if (bi <= 1) shortBest++;
  console.log(`${String(p).padStart(7)} | ${res[0].toFixed(0).padStart(16)} | ${res.slice(1).map((v, i) => v.toFixed(0).padStart([6, 6, 10, 6, 9, 6][i])).join(' | ')} | ${names[bi]}`);
}
check(shortBest <= rows / 2, 'pousser plus loin rapporte mieux que « 1 ou 2 combats puis encaisser »', `${shortBest} portails sur ${rows} où le run très court gagne`);

console.log('\n--- Force de chaque faveur : victoire contre un boss serré, réflexes à 50 %, et dégâts subis');
if (!NO_BOONS) {
  const cases = []; // pour chaque photo, l'étage boss ou normal où le héros gagne entre 25 et 75 %
  for (const k in shots) { G.S = clone(shots[k]); G.startRun(+k.split(':')[0]); for (let f = G.S.run.floor; f < G.S.run.floor + 40; f++) { G.S.run.floor = f; const w = winRate(null, 40); if (w >= .25 && w <= .75) { cases.push([k, f]); break; } } }
  const tight = cases.filter(c => { load(c); return G.myPets().length > 0; }), base = cases.map(c => { load(c); return winRate(null, 300); }), rows = [];
  for (const id of G.BOON_IDS) { const g = [1, 2].map(n => n > G.BOONS[id].val.length ? null : avg((G.BOONS[id].pets ? tight : cases).map(c => { load(c); return winRate({ [id]: n }, 300) - base[cases.indexOf(c)]; }))); rows.push([id, g]); }
  console.log(`${cases.length} situations, victoire moyenne sans faveur : ${pc(avg(base))}`);
  for (const [id, g] of rows.sort((a, b) => b[1][0] - a[1][0])) console.log(`${G.BOONS[id].name.padEnd(14)} ${G.BOON_CATS[G.BOONS[id].cat].name.padEnd(8)} rang 1 : ${g[0] >= 0 ? '+' : ''}${Math.round(g[0] * 100)} points${g[1] == null ? '' : ` ; rang 2 : +${Math.round(g[1] * 100)}`}`);
  const fights = rows.filter(([id]) => G.BOONS[id].cat !== 'sup').map(([id, g]) => [id, g[0]]);
  check(fights.every(([, v]) => v >= .03 && v <= .3), 'aucune faveur de combat inutile ni écrasante (3 à 30 points au rang 1)', fights.filter(([, v]) => v < .03 || v > .3).map(([id, v]) => `${G.BOONS[id].name} ${Math.round(v * 100)}`).join(', '));
}
function load([k, f]) { G.S = clone(shots[k]); G.startRun(+k.split(':')[0]); G.S.run.floor = f; }
function winRate(boons, n) { G.S.run.boons = boons || {}; let w = 0; const rr = G.makeRng(77); for (let i = 0; i < n; i++) if (fight(.5, 1000 + i * 17, rr).res.winner === 'L') w++; return w / n; }

console.log('\n--- Recharger la page en plein combat (le combat est rejoué en automatique)');
{
  let man = 0, cheat = 0, n = 0;
  for (const k in firstTry) for (const t of firstTry[k]) for (let i = 0; i < 25; i++) {
    G.S = clone(t.S); const seed = 1000 + i * 17, m = fight(.5, seed, G.makeRng(i + 3)).res.winner === 'L', a = fight(0, seed, () => 1).res.winner === 'L';
    n++; if (m) man++; if (m || a) cheat++;
  }
  check((cheat - man) / n < .02, 'recharger quand on va perdre ne sauve pas le run', `boss gagnés ${pc(man / n)} normalement, ${pc(cheat / n)} en rechargeant avant de tomber (${n} combats)`);
}

console.log('\n--- Mort : ce qui est perdu, ce qui reste');
{
  seedMath(8); G.S = clone(shots['21:0'] || shots['11:0']); const S = G.S; S.autoEquip = false; G.startRun(Math.max(...S.portals));
  const rr = G.makeRng(1); G.applyOutcome(G.enemyAt(S.run.floor), { winner: 'L', heroHp: 50 }); G.applyOutcome(G.enemyAt(S.run.floor), { winner: 'L', heroHp: 50 });
  const keep = bare([S.equip, S.pets, S.inv, S.portals, S.best, S.world, S.hero.base, S.hero.skills]), xp = S.run.xp;
  G.applyOutcome(G.enemyAt(S.run.floor), { winner: 'R', heroHp: 0 });
  check(S.run === null, 'la mort efface le run');
  check(bare([S.equip, S.pets, S.inv, S.portals, S.best, S.world, S.hero.base, S.hero.skills]) === keep, 'la mort ne touche pas au profil (équipement, sac, portails, record)');
  check(S.lastRun.xp === Math.floor(xp * G.DEATH_XP_KEEP), 'la moitié de l\'XP du run est gardée');
  void rr;
}
console.log('\n--- Règles des faveurs');
{
  seedMath(4); newSave('lame', 4242); G.startRun(1); const S = G.S; let bad = 0, n = 0;
  for (let i = 0; i < 400; i++) { const o = G.rollBoons({}, G.makeRng(i), i % 2), cats = new Set(o.map(id => G.BOONS[id].cat)); n++; if (o.length !== 3 || cats.size !== 3 || new Set(o).size !== 3 || (!(i % 2) && o.includes('meute'))) bad++; }
  check(bad === 0, 'chaque proposition = 3 faveurs, une par famille', `${n} tirages`);
  const all = {}; for (const id of G.BOON_IDS) all[id] = G.BOONS[id].val.length;
  check(G.rollBoons(all, G.makeRng(1), true).length === 0, 'plus rien à proposer quand tout est au maximum');
  const win = () => G.applyOutcome(G.enemyAt(S.run.floor), { winner: 'L', heroHp: 50 });
  win(); const first = S.run.offer; S.run.offer = null; win(); const none = S.run.offer; win(); const offer = bare(S.run.offer);
  check(first && !none && S.run.offer && S.run.offer.length === 3, `une proposition dès la 1re victoire, puis toutes les ${G.BOON_EVERY}`);
  const R2 = clone(S.run); R2.boons = {}; check(bare(clone(S).run.offer) === offer && !G.takeBoon('inconnue'), 'proposition enregistrée, choix hors liste refusé');
  const id = S.run.offer[0]; G.takeBoon(id); check(S.run.boons[id] === 1 && !S.run.offer, 'faveur prise une seule fois');
  S.run.boons = { phenix: 1 }; G.applyOutcome(G.enemyAt(S.run.floor), { winner: 'L', heroHp: 50, spent: ['phenix'] }); check(!S.run.boons.phenix, 'Phénix consommé après usage');
  G.applyOutcome(G.enemyAt(S.run.floor), { winner: 'R', heroHp: 0 }); G.startRun(1); check(Object.keys(G.S.run.boons).length === 0, 'faveurs perdues à la fin du run');
}
console.log(fails.length ? `\n${fails.length} point(s) à corriger :\n- ${fails.join('\n- ')}` : '\nTout est bon.');
process.exitCode = fails.length ? 1 : 0;
