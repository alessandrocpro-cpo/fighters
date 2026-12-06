/* ===== MUSIQUE : séquenceur WebAudio procédural (aucun fichier, aucun droit d'auteur) =====
   Trois morceaux de 8 mesures en deux parties (A puis B) : 'menu' (calme, do majeur), 'fight' (rythmé, la mineur)
   et 'boss' (ré mineur harmonique, plus lourd). Chaque palier de la tour transpose le morceau et en change le tempo
   et le timbre du thème : la musique évolue en montant. Musique adaptative :
   - couche d'intensité (doubles croches, basse doublée) quand le boss passe sous la moitié de ses PV, ajoutée sur une barre de mesure ;
   - musique étouffée (filtre passe-bas) quand le héros est en danger ;
   - musique baissée sous les gros bruitages (entrée du boss, chute) via un bus dédié, qui ne touche pas au réglage du joueur.
   Graphe : voix -> bus du morceau (fondu) -> filtre danger -> bus « duck » -> maître -> limiteur commun (Sfx.out). */
const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
const _ = null;
const TRACKS = {
  menu: {
    bpm: 92, bpmStep: 1, swing: .08, vol: .55,
    chords: [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62], [57, 60, 64], [52, 55, 59], [53, 57, 60], [55, 59, 62]],
    bass: [48, 45, 41, 43, 45, 40, 41, 43], bassSteps: [0, 6, 8, 14],
    lead: [
      76, _, _, 79, _, _, 81, _, 79, _, 76, _, 74, _, _, _,
      72, _, _, 76, _, _, 74, _, 72, _, 69, _, 72, _, _, _,
      69, _, 72, _, 74, _, 76, _, 77, _, 76, _, 74, _, _, _,
      74, _, _, 76, _, _, 79, _, 81, _, 79, _, 76, _, 74, _,
      72, _, _, 76, _, _, 77, _, 76, _, 72, _, 69, _, _, _,
      71, _, _, 74, _, _, 76, _, 79, _, 76, _, 74, _, 71, _,
      69, _, 72, _, 77, _, _, 76, _, 74, _, 72, _, _, 74, _,
      74, _, _, _, 79, _, _, _, 77, _, 76, _, 74, _, _, _,
    ],
    kick: [0, 8], snare: [], hat: [2, 6, 10, 14], leadVol: .09, leadDecay: .32, cutoff: 2600, echo: .3,
    waves: ['triangle', 'triangle', 'sine', 'triangle', 'sine', 'triangle', 'triangle', 'sine', 'triangle', 'triangle'],
  },
  fight: {
    bpm: 138, bpmStep: 1.6, swing: 0, vol: .5,
    chords: [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62], [53, 57, 60], [55, 59, 62], [52, 55, 59], [57, 60, 64]],
    bass: [45, 41, 48, 43, 41, 43, 40, 45], bassSteps: [0, 2, 4, 6, 8, 10, 12, 14], bassOct: true,
    lead: [
      81, _, 76, _, 72, _, 76, _, 81, _, 84, _, 83, _, 81, _,
      77, _, 72, _, 69, _, 72, _, 77, _, 81, _, 79, _, 77, _,
      79, _, 76, _, 72, _, 76, _, 79, _, 84, _, 83, _, 79, _,
      79, _, 74, _, 71, _, 74, _, 79, _, 83, _, 86, _, 83, _,
      77, _, _, 81, _, _, 84, _, 81, _, 77, _, 72, _, 77, _,
      79, _, _, 83, _, _, 86, _, 83, _, 79, _, 74, _, 79, _,
      76, _, 79, _, 83, _, 79, _, 76, _, 71, _, 76, _, 79, _,
      81, _, _, _, 76, _, _, _, 72, _, _, _, 69, _, _, _,
    ],
    kick: [0, 4, 8, 12], snare: [4, 12], hat: [0, 2, 4, 6, 8, 10, 12, 14], leadVol: .045, leadDecay: .14, cutoff: 2400, echo: .22,
    waves: ['square', 'square', 'sawtooth', 'square', 'triangle', 'sawtooth', 'square', 'sawtooth', 'triangle', 'square'],
  },
  boss: {
    bpm: 148, bpmStep: 1.2, swing: 0, vol: .55,
    chords: [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52], [50, 53, 57], [43, 46, 50], [46, 50, 53], [45, 49, 52]],
    bass: [50, 46, 43, 45, 50, 43, 46, 45], bassSteps: [0, 2, 3, 6, 8, 10, 11, 14], bassOct: true,
    lead: [
      74, _, 77, _, 81, _, 77, _, 74, _, 77, _, 81, _, 82, _,
      82, _, 77, _, 74, _, 77, _, 82, _, 81, _, 77, _, 74, _,
      79, _, 74, _, 70, _, 74, _, 79, _, 82, _, 81, _, 79, _,
      81, _, _, _, 73, _, 76, _, 81, _, _, _, 85, _, _, _,
      86, _, _, 84, _, _, 81, _, _, _, 77, _, 81, _, _, _,
      82, _, _, 81, _, _, 79, _, _, _, 74, _, 79, _, _, _,
      77, _, _, 79, _, _, 81, _, 82, _, 81, _, 77, _, 74, _,
      73, _, 76, _, 79, _, 82, _, 81, _, _, _, _, _, _, _,
    ],
    kick: [0, 4, 8, 10, 12], snare: [4, 12], hat: [2, 6, 10, 14], tom: [8, 10, 12, 14], leadVol: .042, leadDecay: .16, cutoff: 2000, echo: .25,
    waves: ['sawtooth', 'square', 'sawtooth', 'sawtooth', 'square', 'sawtooth', 'sawtooth', 'square', 'sawtooth', 'sawtooth'],
  },
};
// transposition (demi-tons) de chaque palier : chaque monde a sa tonalité
const TIER_KEY = [0, -2, 3, -3, 2, -5, 1, -1, 4, 5];

const Music = {
  on: true, want: null, wantV: 0, cur: null, curV: 0, bus: null, master: null, step: 0, next: 0, timer: null,
  level: 0, wantLevel: 0, isDanger: false,
  get ctx() { return Sfx.ctx; },
  /* À appeler sur chaque geste utilisateur : crée/relance l'audio si besoin */
  wake() {
    Sfx.init();
    const a = this.ctx; if (!a) return;
    if (a.state === 'suspended') a.resume().catch(() => {});
    if (!this.master) {
      this.master = a.createGain(); this.master.gain.value = .32; this.master.connect(Sfx.out);
      this.duckBus = a.createGain(); this.duckBus.connect(this.master);
      this.filter = a.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 18000; this.filter.Q.value = .7; this.filter.connect(this.duckBus);
      // écho (croche pointée) en envoi : donne de l'espace au thème sans brouiller le rythme
      this.delay = a.createDelay(1); this.fb = a.createGain(); this.fb.gain.value = .3; const damp = a.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2200;
      this.wet = a.createGain(); this.wet.gain.value = .22;
      this.delay.connect(damp); damp.connect(this.fb); this.fb.connect(this.delay); damp.connect(this.wet); this.wet.connect(this.filter);
    }
    if (!this.timer) this.timer = setInterval(() => this.tick(), 25);
    this.apply();
  },
  set(name, variant) { this.want = name; this.wantV = variant || 0; if (name !== this.cur) this.wantLevel = 0; this.apply(); },
  setOn(v) { this.on = v; this.apply(); },
  /* Couche d'intensité (0 ou 1), prise en compte à la prochaine barre de mesure */
  intensity(n) { this.wantLevel = n ? 1 : 0; },
  /* Héros en danger : la musique s'étouffe (passe-bas), elle revient quand il s'en sort */
  danger(on) {
    this.isDanger = !!on; const a = this.ctx; if (!a || !this.filter) return;
    const t = a.currentTime, f = this.filter.frequency;
    f.cancelScheduledValues(t); f.setValueAtTime(f.value, t); f.exponentialRampToValueAtTime(on ? 700 : 18000, t + (on ? .5 : .9));
  },
  /* Baisse la musique sous un gros bruitage, puis la remonte */
  duck(to, ms) {
    const a = this.ctx; if (!a || !this.duckBus) return;
    const t = a.currentTime, g = this.duckBus.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(to, t + .06); g.setValueAtTime(to, t + ms / 1000 * .5); g.linearRampToValueAtTime(1, t + ms / 1000);
  },
  apply() {
    const a = this.ctx; if (!a || !this.master) return;
    const target = this.on ? this.want : null;
    if (target === this.cur && (!target || this.wantV === this.curV)) return;
    const t = a.currentTime;
    if (this.bus) { const old = this.bus; old.gain.cancelScheduledValues(t); old.gain.setValueAtTime(old.gain.value, t); old.gain.linearRampToValueAtTime(0, t + .6); setTimeout(() => { try { old.disconnect(); } catch (e) { } }, 900); }
    this.cur = target; this.curV = this.wantV; this.bus = null; this.level = 0;
    if (this.isDanger) this.danger(false);
    if (!target) return;
    const T = TRACKS[target];
    const bus = a.createGain(); bus.gain.setValueAtTime(0, t); bus.gain.linearRampToValueAtTime(T.vol, t + .8);
    bus.connect(this.filter); this.bus = bus;
    this.send = a.createGain(); this.send.gain.value = T.echo; this.send.connect(this.delay); bus.connect(this.send);
    this.step = 0; this.next = t + .05;
  },
  tick() {
    const a = this.ctx; if (!a || !this.bus || !this.cur) return;
    const T = TRACKS[this.cur], v = this.curV || 0, bpm = T.bpm + v * T.bpmStep, dur = 60 / bpm / 4;
    if (this.delay) this.delay.delayTime.setTargetAtTime(dur * 3, a.currentTime, .05);
    while (this.next < a.currentTime + .15) {
      if (this.step % 16 === 0) this.level = this.wantLevel; // les couches entrent et sortent sur la barre de mesure
      const sw = (this.step % 2) ? dur * T.swing : 0;
      this.play(T, this.step, this.next + sw, dur, TIER_KEY[v % TIER_KEY.length], T.waves[v % T.waves.length]);
      this.next += dur; this.step = (this.step + 1) % T.lead.length;
    }
  },
  play(T, step, t, dur, tr, wave) {
    const bar = Math.floor(step / 16), s = step % 16, out = this.bus, hi = this.level > 0, nb = T.chords.length;
    const ch = T.chords[bar % nb], root = T.bass[bar % nb] + tr;
    if (s === 0) for (const m of ch) this.voice(out, 'triangle', midiHz(m + tr), t, dur * 15, .028, .2, 1.2);
    // partie B : nappe tenue une octave au-dessus, pour que le morceau respire
    if (s === 0 && bar >= nb / 2) this.voice(out, 'sine', midiHz(ch[2] + tr + 12), t, dur * 15, .014, .4, 1);
    const bi = T.bassSteps.indexOf(s);
    if (bi >= 0 || (hi && T.bassOct && s % 2 === 1)) { const m = root + (T.bassOct && (bi % 2 || bi < 0) ? 12 : 0) - 12; this.voice(out, T.bassOct ? 'sawtooth' : 'triangle', midiHz(m), t, dur * 1.6, T.bassOct ? .07 : .12, .005, .12, 600); }
    const n = T.lead[step];
    if (n) {
      this.voice(out, wave, midiHz(n + tr), t, dur * 1.5, T.leadVol, .005, T.leadDecay, T.cutoff);
      if (hi) this.voice(out, wave, midiHz(n + tr - 12), t, dur * 1.5, T.leadVol * .6, .005, T.leadDecay, T.cutoff * .7);
    }
    if (T.kick.includes(s)) this.kick(out, t);
    if (T.snare.includes(s)) this.noise(out, t, .12, 1800, 'bandpass', .22);
    if (T.hat.includes(s) || (hi && s % 2 === 1)) this.noise(out, t, .035, 7000, 'highpass', hi && !T.hat.includes(s) ? .035 : .06);
    if (T.tom && bar % 4 === 3 && T.tom.includes(s)) this.tom(out, t, 150 - T.tom.indexOf(s) * 18);
  },
  voice(out, type, f, t, len, vol, att, rel, cutoff) {
    const a = this.ctx, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.setValueAtTime(vol, t + Math.max(att, len * .3)); g.gain.exponentialRampToValueAtTime(.0005, t + len + rel);
    let node = o;
    if (cutoff) { const fl = a.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cutoff; o.connect(fl); node = fl; }
    node.connect(g); g.connect(out); o.start(t); o.stop(t + len + rel + .05);
  },
  kick(out, t) {
    const a = this.ctx, o = a.createOscillator(), g = a.createGain();
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + .12);
    g.gain.setValueAtTime(.45, t); g.gain.exponentialRampToValueAtTime(.001, t + .16);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + .18);
  },
  tom(out, t, f) {
    const a = this.ctx, o = a.createOscillator(), g = a.createGain();
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .55, t + .2);
    g.gain.setValueAtTime(.3, t); g.gain.exponentialRampToValueAtTime(.001, t + .24);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + .26);
  },
  _nb: null,
  noise(out, t, len, freq, type, vol) {
    const a = this.ctx;
    if (!this._nb) { const b = a.createBuffer(1, a.sampleRate * .3, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this._nb = b; }
    const n = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    n.buffer = this._nb; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    n.connect(f); f.connect(g); g.connect(out); n.start(t); n.stop(t + len + .02);
  },
};
/* L'audio ne peut démarrer qu'après un geste du joueur : on se branche sur tous les appuis */
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', () => Music.wake(), true);
  document.addEventListener('keydown', () => Music.wake(), true);
  document.addEventListener('visibilitychange', () => { const a = Sfx.ctx; if (!a) return; if (document.hidden) a.suspend().catch(() => {}); else a.resume().catch(() => {}); });
}
