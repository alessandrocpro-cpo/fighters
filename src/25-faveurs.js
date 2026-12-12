/* ===== FAVEURS : bonus choisis pendant le run, perdus quand il se termine =====
   Dès la 1re victoire puis toutes les BOON_EVERY victoires, le joueur en garde une parmi trois : toujours une d'attaque, une de défense et
   une de soutien. Déjà possédée, une faveur peut revenir au rang 2. Chacune change une règle du combat ou du run.
   Ajouter une faveur = une ligne ici + son effet dans createFight (combat) ou applyOutcome / drink (run). */
const BOON_EVERY = 2;
const BOON_XP = .2; // chaque faveur prise dans le run augmente aussi l'XP des victoires suivantes : c'est ce qui rend « continuer » payant
const boonDue = wins => wins % BOON_EVERY === 1 % BOON_EVERY;
const fr = v => v.toString().replace('.', ',');
const BOONS = {
  // attaque
  elan:     { cat: 'atk', ic: 'bolt',       name: 'Élan',        val: [30, 55],   desc: v => `Commence chaque combat avec ${v} de rage en plus.` },
  executeur:{ cat: 'atk', ic: 'skull',      name: 'Exécuteur',   val: [.12, .18], desc: v => `Tes coups achèvent tout adversaire sous ${pct(v)} de ses PV.` },
  braise:   { cat: 'atk', ic: 'flame',      name: 'Braise',      val: [.06, .09],desc: v => `Tes critiques enflamment : ${pct(v)} des PV max perdus à chacun de ses 3 prochains tours.` },
  choc:     { cat: 'atk', ic: 't_cri',      name: 'Onde de choc',val: [1, 2],     desc: v => `Ton premier coup qui touche étourdit l'adversaire ${v > 1 ? v + ' tours' : '1 tour'}.` },
  pacte:    { cat: 'atk', ic: 'sk_soif',    name: 'Pacte de sang',val: [.35, .6], desc: v => `Tu infliges ${pct(v)} de dégâts en plus, mais tu en reçois ${pct(v * PACT_COST)} de plus.` },
  meute:    { cat: 'atk', ic: 'paw',        name: 'Chef de meute',val: [1.5, 2.5], pets: true, desc: v => `Tes familiers ont ${pct(v)} de dégâts et de PV en plus.` },
  // défense
  rempart:  { cat: 'def', ic: 'shield',     name: 'Rempart',     val: [2, 3],     desc: v => `À chaque combat, les ${v} premiers coups que tu reçois perdent la moitié de leurs dégâts.` },
  contre:   { cat: 'def', ic: 'sk_riposte', name: 'Renvoi',      val: [.6, 1],    desc: v => `Une parade réussie renvoie ${pct(v)} du coup à l'attaquant.` },
  lamevive: { cat: 'def', ic: 'epee',       name: 'Lame vive',   val: [.045, .07], desc: v => `Chaque coup parfait te rend ${pct(v)} de tes PV max.` },
  phenix:   { cat: 'def', ic: 'phenix',     name: 'Phénix',      val: [.3],       desc: v => `Une fois : au lieu de tomber, tu te relèves avec ${pct(v)} de tes PV.` },
  // soutien
  festin:   { cat: 'sup', ic: 'heart',      name: 'Festin',      val: [.12, .22], desc: v => `Chaque victoire te rend ${pct(v)} de PV en plus.` },
  alchimie: { cat: 'sup', ic: 'flask',      name: 'Alchimie',    val: [.65, .9],  desc: v => `Une fiole tout de suite, et boire rend ${pct(v)} de tes PV au lieu de ${pct(FLASK_HEAL)}.` },
  avarice:  { cat: 'sup', ic: 'xp',         name: 'Avarice',     val: [.3, .6],   desc: v => `Chaque victoire rapporte ${pct(v)} d'XP en plus.` },
  flair:    { cat: 'sup', ic: 'bag',        name: 'Flair',       val: [.3, .55],  desc: v => `${pct(v)} de chances en plus de trouver un objet à chaque étage normal.` },
};
const BOON_IDS = Object.keys(BOONS);
const BOON_CATS = { atk: { name: 'Attaque', col: '#ffb994' }, def: { name: 'Défense', col: '#9cc9ff' }, sup: { name: 'Soutien', col: '#94e2bd' } };
const FLASK_HEAL = .4, PACT_COST = .4; // part des PV rendue par une fiole ; contrepartie du Pacte de sang
/* Valeur de la faveur possédée (0 si absente) */
const boonVal = (boons, id) => { const n = boons && boons[id] || 0; return n ? BOONS[id].val[n - 1] : 0; };
/* Trois propositions, une par famille ; une famille épuisée laisse sa place aux autres. r = tirage reproductible. */
function rollBoons(boons, r, hasPets) {
  const open = r.shuffle(BOON_IDS.filter(id => ((boons && boons[id]) || 0) < BOONS[id].val.length && (hasPets || !BOONS[id].pets)));
  const out = Object.keys(BOON_CATS).map(c => open.find(id => BOONS[id].cat === c)).filter(Boolean);
  for (const id of open) if (out.length < 3 && !out.includes(id)) out.push(id);
  return out;
}
