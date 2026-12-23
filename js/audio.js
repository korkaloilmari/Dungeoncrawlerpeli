// Procedural 1994 DOS Daggerfall / Dungeon Synth Music & Retro SFX Engine (Web Audio API)
// Zero external dependencies — works offline and on file://
window.DF = window.DF || {};

(function (DF) {
  'use strict';

  var STORAGE_KEY = 'df_audio_settings_v1';

  // ===================== MIDI / NOTE HELPERS =====================
  function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  // Note constants (D minor / D Phrygian / D Dorian dark fantasy palette)
  var N = {
    A1: 33, Bb1: 34, B1: 35,
    C2: 36, Cs2: 37, D2: 38, Eb2: 39, E2: 40, F2: 41, Fs2: 42, G2: 43, Ab2: 44, A2: 45, Bb2: 46, B2: 47,
    C3: 48, Cs3: 49, D3: 50, Eb3: 51, E3: 52, F3: 53, Fs3: 54, G3: 55, Ab3: 56, A3: 57, Bb3: 58, B3: 59,
    C4: 60, Cs4: 61, D4: 62, Eb4: 63, E4: 64, F4: 65, Fs4: 66, G4: 67, Ab4: 68, A4: 69, Bb4: 70, B4: 71,
    C5: 72, Cs5: 73, D5: 74, Eb5: 75, E5: 76, F5: 77, Fs5: 78, G5: 79, Ab5: 80, A5: 81, Bb5: 82, B5: 83,
    C6: 84, D6: 86, E6: 88
  };

  // ===================== MUSICAL PATTERNS (16th-note / compound grids) =====================
  // 1) TITLE THEME — 92 BPM, 96 steps (8 bars of hypnotic 6/8 waltz), Psychedelic Dark-Medieval Jester Swirl
  //    D Harmonic Minor / Hungarian Minor descending chromatic bass (D -> C# -> C -> B -> Bb -> G -> Eb -> A7b9)
  var TITLE_TRACK = {
    bpm: 92,
    steps: 96,
    barSteps: 12,
    // Swirling warped cathedral organ chords (12 steps per waltz bar)
    chords: {
      0:  [N.D2,  N.A2,  N.F3,  N.E4],          // Dm(add9)
      12: [N.Cs2, N.A2,  N.F3,  N.E4],          // Dm/C# (chromatic psychedelic slip)
      24: [N.C2,  N.A2,  N.F3,  N.Eb4],         // F/C -> Cm6 warp
      36: [N.B1,  N.Ab2, N.F3,  N.D4],          // Bdim7 (jester tritone!)
      48: [N.Bb1, N.F2,  N.D3,  N.A3,  N.E4],   // BbMaj7(#11) dreamy dark bloom
      60: [N.G2,  N.D3,  N.Bb3, N.Fs4],         // Gm(maj7) haunted mystery
      72: [N.Eb2, N.Bb2, N.G3,  N.D4],          // EbMaj7 (Neapolitan swirl)
      84: [N.A1,  N.E2,  N.Cs3, N.G3,  N.Bb3]   // A7(b9) cursed medieval pull
    },
    // Hypnotic spiraling warped harpsichord/lute waltz arpeggios
    harp: {
      0: N.D4,  2: N.A4,  4: N.F4,  6: N.E5,  8: N.A4,  10: N.F4,
      12: N.Cs4, 14: N.A4, 16: N.F4, 18: N.E5, 20: N.A4, 22: N.E4,
      24: N.C4,  26: N.A4, 28: N.Eb5, 30: N.D5, 32: N.A4, 34: N.F4,
      36: N.B3,  38: N.Ab4, 40: N.F4, 42: N.D5, 44: N.Ab4, 46: N.F4,
      48: N.Bb3, 50: N.F4, 52: N.A4, 54: N.E5, 56: N.D5, 58: N.A4,
      60: N.G3,  62: N.D4, 64: N.Bb4, 66: N.Fs5, 68: N.D5, 70: N.Bb4,
      72: N.Eb4, 74: N.Bb4, 76: N.G4, 78: N.D5, 80: N.C5, 82: N.Bb4,
      84: N.A3,  86: N.E4, 88: N.Bb4, 90: N.Cs5, 92: N.G4, 94: N.E4
    },
    // Alternate dizzying ascending swirl on odd loops
    harpAlt: {
      0: N.D4,  2: N.F4,  4: N.A4,  6: N.D5,  8: N.E5,  10: N.F5,
      12: N.E5, 14: N.Cs5, 16: N.A4, 18: N.F4, 20: N.A4, 22: N.E5,
      24: N.Eb5, 26: N.C5, 28: N.A4, 30: N.F4, 32: N.A4, 34: N.Eb5,
      36: N.D5,  38: N.B4, 40: N.Ab4, 42: N.F4, 44: N.Ab4, 46: N.D5,
      48: N.E5,  50: N.D5, 52: N.A4, 54: N.F4, 56: N.A4, 58: N.E5,
      60: N.Fs5, 62: N.D5, 64: N.Bb4, 66: N.G4, 68: N.Bb4, 70: N.D5,
      72: N.D5,  74: N.Bb4, 76: N.G4, 78: N.Eb4, 80: N.G4, 82: N.D5,
      84: N.Cs5, 86: N.Bb4, 88: N.G4, 90: N.E4, 92: N.G4, 94: N.Cs5
    },
    // Subtle, sparse haunted medieval reed phrases (leaves breathing room for the organ & harp bed)
    lead: {
      24: [N.A4, 6],  30: [N.C5, 5],
      36: [N.D5, 4],  40: [N.Ab4, 6],
      72: [N.G4, 5],  78: [N.Bb4, 5],
      84: [N.Bb4, 4], 88: [N.A4, 6]
    },
    // Hypnotic deep medieval frame-drum pulse + distant jester-bell shimmer
    pulse: {
      0: 'D',  4: 'J',  6: 'd',  10: 'J',
      12: 'D', 16: 'J', 18: 'd', 22: 'J',
      24: 'D', 28: 'J', 30: 'd', 34: 'J',
      36: 'D', 40: 'J', 42: 'd', 44: 'S',
      48: 'D', 52: 'J', 54: 'd', 58: 'J',
      60: 'D', 64: 'J', 66: 'd', 70: 'J',
      72: 'D', 76: 'J', 78: 'd', 82: 'J',
      84: 'D', 88: 'J', 90: 'd', 92: 'S'
    },
    // Deep haunted cathedral bells & tritone chimes
    bells: {
      0: N.D3,
      36: N.Ab3,
      48: N.Bb2,
      84: N.A2
    }
  };

  // 2) DUNGEON EXPLORATION — 78 BPM, 128 steps (8 bars), mysterious subterranean atmosphere
  var EXPLORE_TRACK = {
    bpm: 78,
    steps: 128,
    chords: {
      0:   [N.D2, N.A2, N.F3],
      16:  [N.D2, N.A2, N.E3],
      32:  [N.C2, N.G2, N.Eb3],
      48:  [N.A1, N.E2, N.D3],
      64:  [N.Bb1, N.F2, N.D3],
      80:  [N.G2, N.D3, N.Bb3],
      96:  [N.Eb2, N.Bb2, N.G3],
      112: [N.A1, N.E2, N.Cs3]
    },
    harp: {
      0: N.D4, 4: N.A4, 6: N.F4, 10: N.D4, 12: N.E4,
      16: N.D4, 20: N.A4, 24: N.E4, 28: N.F4, 30: N.G4,
      32: N.C4, 36: N.G4, 40: N.Eb4, 44: N.C4,
      48: N.A3, 52: N.E4, 56: N.D4, 60: N.Cs4, 62: N.E4,
      64: N.Bb3, 68: N.F4, 70: N.D4, 74: N.A4, 78: N.F4,
      80: N.G3, 84: N.D4, 88: N.Bb4, 92: N.G4, 94: N.F4,
      96: N.Eb4, 100: N.Bb4, 104: N.G4, 108: N.Eb4,
      112: N.A3, 116: N.E4, 120: N.G4, 124: N.F4, 126: N.E4
    },
    // Alternate sparser phrase on odd loops for organic variety
    harpAlt: {
      0: N.D4, 3: N.F4, 6: N.A4, 12: N.G4, 14: N.F4,
      16: N.E4, 20: N.A4, 26: N.F4, 30: N.D4,
      32: N.C4, 36: N.Eb4, 40: N.G4, 44: N.F4,
      48: N.E4, 54: N.D4, 58: N.Cs4,
      64: N.D4, 68: N.Bb4, 72: N.A4, 76: N.F4,
      80: N.G4, 84: N.D4, 88: N.F4, 92: N.Eb4,
      96: N.Eb4, 100: N.G4, 104: N.Bb4, 108: N.A4,
      112: N.A4, 118: N.G4, 122: N.F4, 124: N.E4
    },
    flute: {
      16:  [N.A4, 6], 22: [N.G4, 2], 24: [N.F4, 6],
      40:  [N.Eb4, 6], 48: [N.E4, 10],
      68:  [N.F5, 4], 72: [N.E5, 4], 76: [N.D5, 6],
      88:  [N.Bb4, 6], 96: [N.G4, 8],
      112: [N.A4, 8], 120: [N.E4, 6]
    },
    bells: {
      0: N.D3,
      64: N.Bb2
    }
  };

  // 3) COMBAT THEME — 116 BPM, 64 steps (4 bars), driving Daggerfall dungeon battle
  var COMBAT_TRACK = {
    bpm: 116,
    steps: 64,
    // Staccato bass ostinato (D Phrygian tension)
    bass: {
      0: N.D2, 2: N.D2, 3: N.D2, 4: N.D2, 6: N.Eb2, 8: N.D2, 10: N.D2, 12: N.C2, 14: N.Eb2,
      16: N.D2, 18: N.D2, 19: N.D2, 20: N.D2, 22: N.F2, 24: N.Eb2, 26: N.D2, 28: N.C2, 30: N.A1,
      32: N.Bb1, 34: N.Bb1, 35: N.Bb1, 36: N.Bb1, 38: N.C2, 40: N.D2, 42: N.Bb1, 44: N.G2, 46: N.F2,
      48: N.Eb2, 50: N.Eb2, 52: N.D2, 54: N.C2, 56: N.A1, 58: N.A1, 60: N.Cs2, 62: N.E2
    },
    // Intense rhythmic harpsichord stab chords
    harp: {
      0: N.D4, 2: N.A4, 4: N.F4, 6: N.Eb4, 8: N.D4, 10: N.A4, 12: N.F4, 14: N.G4,
      16: N.D4, 18: N.A4, 20: N.F4, 22: N.A4, 24: N.Eb5, 26: N.D5, 28: N.C5, 30: N.A4,
      32: N.Bb3, 34: N.F4, 36: N.D4, 38: N.F4, 40: N.Bb4, 42: N.A4, 44: N.G4, 46: N.F4,
      48: N.Eb4, 50: N.Bb4, 52: N.G4, 54: N.Eb4, 56: N.A3, 58: N.E4, 60: N.A4, 62: N.Cs5
    },
    // Dramatic battle horn / reed melody
    lead: {
      0:  [N.D5, 4], 4:  [N.F5, 2], 6:  [N.Eb5, 2], 8:  [N.D5, 4], 12: [N.C5, 2], 14: [N.Eb5, 2],
      16: [N.D5, 6], 22: [N.A4, 2], 24: [N.F5, 4], 28: [N.E5, 4],
      32: [N.D5, 4], 36: [N.Bb4, 2], 38: [N.D5, 2], 40: [N.G5, 4], 44: [N.F5, 4],
      48: [N.Eb5, 4], 52: [N.D5, 4], 56: [N.Cs5, 6], 62: [N.A4, 2]
    },
    // War drum patterns: 'K' = deep timpani, 'S' = iron snare/crack, 'T' = tom, 'A' = anvil hit
    drums: {
      0: 'K', 3: 'T', 4: 'S', 6: 'K', 8: 'K', 10: 'T', 12: 'S', 14: 'K', 15: 'T',
      16: 'K', 18: 'T', 20: 'S', 22: 'K', 24: 'K', 26: 'T', 28: 'S', 30: 'A',
      32: 'K', 35: 'T', 36: 'S', 38: 'K', 40: 'K', 42: 'T', 44: 'S', 46: 'K', 47: 'T',
      48: 'K', 50: 'T', 52: 'S', 54: 'K', 56: 'K', 58: 'S', 60: 'K', 62: 'A'
    }
  };

  // ===================== ENGINE STATE =====================
  var engine = {
    ctx: null,
    masterGain: null,
    compressor: null,
    musicBus: null,
    sfxBus: null,
    ambienceBus: null,
    reverbNode: null,
    reverbSend: null,
    musicFilter: null,
    noiseBuffer: null,

    unlocked: false,
    muted: false,
    musicVol: 0.45,
    sfxVol: 0.72,

    currentMode: 'title', // 'title' | 'explore' | 'combat' | 'death' | 'none'
    desiredMode: 'title',
    dungeonDepth: 1,
    torchLit: false,

    // Sequencer
    schedTimer: null,
    nextNoteTime: 0,
    stepIdx: 0,
    loopCount: 0,

    // Ambience
    windSrc: null,
    windGain: null,
    windFilter: null,
    dripTimer: null,
    torchTimer: null,
    footstepParity: 0,

    // UI references
    uiInitialized: false,
    lastLogCount: 0
  };

  // ===================== SETTINGS PERSISTENCE =====================
  function loadSettings() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (typeof parsed.muted === 'boolean') engine.muted = parsed.muted;
      if (typeof parsed.musicVol === 'number') engine.musicVol = clamp(parsed.musicVol, 0, 1);
      if (typeof parsed.sfxVol === 'number') engine.sfxVol = clamp(parsed.sfxVol, 0, 1);
    } catch (e) {
      // Ignore storage errors on restricted file:// origins
    }
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        muted: engine.muted,
        musicVol: engine.musicVol,
        sfxVol: engine.sfxVol
      }));
    } catch (e) {
      // Ignore storage errors
    }
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function randRange(lo, hi) {
    return lo + Math.random() * (hi - lo);
  }

  // ===================== WEB AUDIO GRAPH INITIALIZATION =====================
  function createNoiseBuffer(ctx) {
    var len = ctx.sampleRate * 2;
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  // Procedural dark stone cathedral / dungeon reverb impulse response
  function createStoneReverbBuffer(ctx) {
    var duration = 2.1;
    var rate = ctx.sampleRate;
    var length = Math.floor(rate * duration);
    var impulse = ctx.createBuffer(2, length, rate);

    for (var ch = 0; ch < 2; ch++) {
      var data = impulse.getChannelData(ch);
      var lp = 0;
      for (var i = 0; i < length; i++) {
        var t = i / length;
        // Exponential stone hall decay + slight early reflection bumps
        var env = Math.pow(1 - t, 2.8);
        var white = Math.random() * 2 - 1;
        // One-pole lowpass so the reverb sounds like damp stone, not tinny hiss
        lp = lp * 0.72 + white * 0.28;
        data[i] = lp * env * 0.65;
      }
      // Subtle early stone reflections
      var taps = [0.018, 0.037, 0.061, 0.094];
      for (var k = 0; k < taps.length; k++) {
        var idx = Math.floor(taps[k] * rate) + ch * 19;
        if (idx < length) {
          data[idx] += (0.25 - k * 0.04) * (ch === 0 ? 1 : -1);
        }
      }
    }
    return impulse;
  }

  function initContext() {
    if (engine.ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;

    try {
      var ctx = new AC();
      engine.ctx = ctx;

      // Master compressor prevents any clipping when combat + music overlap
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;

      var master = ctx.createGain();
      master.gain.value = engine.muted ? 0 : 0.92;

      var musicFilter = ctx.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = 2600;
      musicFilter.Q.value = 0.7;

      var musicBus = ctx.createGain();
      musicBus.gain.value = engine.musicVol;

      var ambienceBus = ctx.createGain();
      ambienceBus.gain.value = engine.musicVol * 0.55;

      var sfxBus = ctx.createGain();
      sfxBus.gain.value = engine.sfxVol;

      // Shared stone dungeon reverb
      var reverb = ctx.createConvolver();
      reverb.buffer = createStoneReverbBuffer(ctx);
      var reverbSend = ctx.createGain();
      reverbSend.gain.value = 0.42;

      musicFilter.connect(musicBus);
      musicBus.connect(comp);
      musicBus.connect(reverbSend);

      ambienceBus.connect(comp);
      ambienceBus.connect(reverbSend);

      sfxBus.connect(comp);

      reverbSend.connect(reverb);
      reverb.connect(comp);

      comp.connect(master);
      master.connect(ctx.destination);

      engine.compressor = comp;
      engine.masterGain = master;
      engine.musicFilter = musicFilter;
      engine.musicBus = musicBus;
      engine.ambienceBus = ambienceBus;
      engine.sfxBus = sfxBus;
      engine.reverbNode = reverb;
      engine.reverbSend = reverbSend;
      engine.noiseBuffer = createNoiseBuffer(ctx);

      startAmbienceBed();
      return true;
    } catch (e) {
      return false;
    }
  }

  function applyVolumes() {
    if (!engine.ctx) return;
    var now = engine.ctx.currentTime;
    var mTarget = engine.muted ? 0.0001 : 0.92;
    engine.masterGain.gain.cancelScheduledValues(now);
    engine.masterGain.gain.setTargetAtTime(engine.muted ? 0 : mTarget, now, 0.03);

    engine.musicBus.gain.cancelScheduledValues(now);
    engine.musicBus.gain.setTargetAtTime(engine.musicVol, now, 0.04);

    engine.ambienceBus.gain.cancelScheduledValues(now);
    engine.ambienceBus.gain.setTargetAtTime(engine.musicVol * 0.58, now, 0.06);

    engine.sfxBus.gain.cancelScheduledValues(now);
    engine.sfxBus.gain.setTargetAtTime(engine.sfxVol, now, 0.02);
  }

  function unlock() {
    if (!initContext()) return;
    if (engine.ctx.state === 'suspended') {
      engine.ctx.resume().catch(function () {});
    }
    if (!engine.unlocked) {
      engine.unlocked = true;
      applyVolumes();
      startMusicScheduler();
      updateUiElements();
    }
  }

  // ===================== CONTINUOUS DUNGEON AMBIENCE =====================
  function startAmbienceBed() {
    if (!engine.ctx || engine.windSrc) return;
    var ctx = engine.ctx;

    // Subterranean wind / stone draft loop
    var src = ctx.createBufferSource();
    src.buffer = engine.noiseBuffer;
    src.loop = true;

    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 185;
    bp.Q.value = 2.4;

    // Slow LFO modulates wind resonance
    var lfo = ctx.createOscillator();
    var lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 55;
    lfo.connect(lfoGain);
    lfoGain.connect(bp.frequency);

    var windGain = ctx.createGain();
    windGain.gain.value = 0.055;

    src.connect(bp);
    bp.connect(windGain);
    windGain.connect(engine.ambienceBus);

    src.start();
    lfo.start();

    engine.windSrc = src;
    engine.windFilter = bp;
    engine.windGain = windGain;

    scheduleNextDrip();
    scheduleNextTorchCrackle();
  }

  function scheduleNextDrip() {
    if (engine.dripTimer) clearTimeout(engine.dripTimer);
    var delayMs = 3800 + Math.random() * 6800;
    engine.dripTimer = setTimeout(function () {
      if (engine.unlocked && !engine.muted && engine.musicVol > 0.02 &&
          (engine.currentMode === 'explore' || engine.currentMode === 'death')) {
        playWaterDrip();
      }
      scheduleNextDrip();
    }, delayMs);
  }

  function playWaterDrip() {
    var ctx = engine.ctx;
    if (!ctx || ctx.state !== 'running') return;
    var now = ctx.currentTime;
    var baseFreq = randRange(780, 1450);

    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * 0.72, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.055);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.045, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    osc.connect(g);
    g.connect(engine.ambienceBus);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  function scheduleNextTorchCrackle() {
    if (engine.torchTimer) clearTimeout(engine.torchTimer);
    var delayMs = 260 + Math.random() * 620;
    engine.torchTimer = setTimeout(function () {
      if (engine.unlocked && !engine.muted && engine.musicVol > 0.02 &&
          engine.torchLit && (engine.currentMode === 'explore' || engine.currentMode === 'combat')) {
        playTorchPop();
      }
      scheduleNextTorchCrackle();
    }, delayMs);
  }

  function playTorchPop() {
    var ctx = engine.ctx;
    if (!ctx || ctx.state !== 'running') return;
    var now = ctx.currentTime;
    var src = ctx.createBufferSource();
    src.buffer = engine.noiseBuffer;

    var hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = randRange(1600, 4200);
    hp.Q.value = 3.5;

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(randRange(0.014, 0.032), now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + randRange(0.015, 0.038));

    src.connect(hp);
    hp.connect(g);
    g.connect(engine.ambienceBus);
    src.start(now, Math.random() * 1.5, 0.05);
  }

  // ===================== SYNTHESIS INSTRUMENTS (OPL2 / DUNGEON SYNTH) =====================
  function playOrganChord(notes, time, dur, vol) {
    var ctx = engine.ctx;
    if (!ctx || !notes || notes.length === 0) return;

    var chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, time);
    chordGain.gain.linearRampToValueAtTime(vol, time + 0.28);
    chordGain.gain.setValueAtTime(vol * 0.85, time + Math.max(0.32, dur - 0.35));
    chordGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.15);

    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    // Deeper dungeon floors feel darker and more oppressive
    var depthCut = Math.max(420, 920 - (engine.dungeonDepth - 1) * 55);
    lp.frequency.setValueAtTime(depthCut, time);

    chordGain.connect(lp);
    lp.connect(engine.musicFilter);

    for (var i = 0; i < notes.length; i++) {
      var freq = midiToFreq(notes[i]);
      var osc1 = ctx.createOscillator();
      var osc2 = ctx.createOscillator();
      osc1.type = i === 0 ? 'sawtooth' : 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq, time);
      // Slight medieval pipe detune
      osc2.frequency.setValueAtTime(freq * (i === 0 ? 0.5 : 1.003), time);

      var noteGain = ctx.createGain();
      noteGain.gain.value = (i === 0 ? 0.36 : 0.24) / Math.sqrt(notes.length);

      osc1.connect(noteGain);
      osc2.connect(noteGain);
      noteGain.connect(chordGain);

      osc1.start(time);
      osc2.start(time);
      osc1.stop(time + dur + 0.18);
      osc2.stop(time + dur + 0.18);
    }
  }

  // OPL2 FM Medieval Harpsichord / Lute pluck
  function playHarpPluck(midiNote, time, vol, bright) {
    var ctx = engine.ctx;
    if (!ctx) return;
    var freq = midiToFreq(midiNote);

    var carrier = ctx.createOscillator();
    var mod = ctx.createOscillator();
    var modGain = ctx.createGain();
    var env = ctx.createGain();

    carrier.type = 'triangle';
    carrier.frequency.setValueAtTime(freq, time);

    // 2:1 or 3:1 OPL2 FM ratio for medieval plucked harpsichord/lute shimmer
    mod.type = 'sine';
    mod.frequency.setValueAtTime(freq * (bright ? 3 : 2), time);

    var modIndex = freq * (bright ? 1.8 : 1.15);
    modGain.gain.setValueAtTime(modIndex, time);
    modGain.gain.exponentialRampToValueAtTime(1, time + 0.22);

    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vol, time + 0.005);
    env.gain.exponentialRampToValueAtTime(vol * 0.28, time + 0.14);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.65);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(engine.musicFilter);

    carrier.start(time);
    mod.start(time);
    carrier.stop(time + 0.7);
    mod.stop(time + 0.7);
  }

  // Haunting Medieval Flute / Recorder
  function playFluteNote(midiNote, time, dur, vol) {
    var ctx = engine.ctx;
    if (!ctx) return;
    var freq = midiToFreq(midiNote);

    var osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    // Gentle expressive vibrato
    var vib = ctx.createOscillator();
    var vibG = ctx.createGain();
    vib.type = 'sine';
    vib.frequency.value = 5.2;
    vibG.gain.setValueAtTime(0.01, time);
    vibG.gain.linearRampToValueAtTime(freq * 0.009, time + Math.min(0.35, dur * 0.5));
    vib.connect(vibG);
    vibG.connect(osc.frequency);

    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1550, time);

    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vol, time + 0.075);
    env.gain.setValueAtTime(vol * 0.82, time + Math.max(0.09, dur - 0.1));
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.12);

    osc.connect(lp);
    lp.connect(env);
    env.connect(engine.musicFilter);

    osc.start(time);
    vib.start(time);
    osc.stop(time + dur + 0.15);
    vib.stop(time + dur + 0.15);
  }

  // OPL2 Dark Brass / Bowed Cello Bass (for combat ostinato)
  function playCombatBass(midiNote, time, dur, vol) {
    var ctx = engine.ctx;
    if (!ctx) return;
    var freq = midiToFreq(midiNote);

    var osc = ctx.createOscillator();
    var sub = ctx.createOscillator();
    osc.type = 'sawtooth';
    sub.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    sub.frequency.setValueAtTime(freq * 0.5, time);

    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(640, time);
    lp.frequency.exponentialRampToValueAtTime(260, time + dur);
    lp.Q.value = 2.0;

    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vol, time + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.04);

    osc.connect(lp);
    sub.connect(lp);
    lp.connect(env);
    env.connect(engine.musicFilter);

    osc.start(time);
    sub.start(time);
    osc.stop(time + dur + 0.06);
    sub.stop(time + dur + 0.06);
  }

  // FM Dark Battle Horn / Reed Lead
  function playBattleLead(midiNote, time, dur, vol) {
    var ctx = engine.ctx;
    if (!ctx) return;
    var freq = midiToFreq(midiNote);

    var osc = ctx.createOscillator();
    var osc2 = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc2.type = 'square';
    osc.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 0.996, time);

    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, time);
    lp.frequency.linearRampToValueAtTime(1650, time + 0.06);
    lp.frequency.exponentialRampToValueAtTime(750, time + dur);
    lp.Q.value = 1.6;

    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vol, time + 0.025);
    env.gain.setValueAtTime(vol * 0.78, time + Math.max(0.04, dur - 0.06));
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.06);

    osc.connect(lp);
    osc2.connect(lp);
    lp.connect(env);
    env.connect(engine.musicFilter);

    osc.start(time);
    osc2.start(time);
    osc.stop(time + dur + 0.08);
    osc2.stop(time + dur + 0.08);
  }

  // Gothic Cathedral Tubular Bell
  function playCathedralBell(midiNote, time, vol, dest) {
    var ctx = engine.ctx;
    if (!ctx) return;
    var freq = midiToFreq(midiNote);
    var out = dest || engine.musicFilter;

    // Metallic inharmonic bell partials
    var ratios = [1.0, 2.0, 2.76, 4.07];
    var gains = [0.55, 0.26, 0.16, 0.09];
    var decays = [2.8, 1.9, 1.2, 0.7];

    for (var i = 0; i < ratios.length; i++) {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * ratios[i], time);

      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol * gains[i], time + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, time + decays[i]);

      osc.connect(g);
      g.connect(out);
      osc.start(time);
      osc.stop(time + decays[i] + 0.05);
    }
  }

  // Combat War Drum Percussion
  function playWarDrum(kind, time, vol) {
    var ctx = engine.ctx;
    if (!ctx) return;

    if (kind === 'K' || kind === 'T') {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'triangle';
      var startF = kind === 'K' ? 115 : 165;
      var endF = kind === 'K' ? 42 : 78;
      osc.frequency.setValueAtTime(startF, time);
      osc.frequency.exponentialRampToValueAtTime(endF, time + 0.14);

      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol * (kind === 'K' ? 1.0 : 0.65), time + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, time + (kind === 'K' ? 0.28 : 0.16));

      osc.connect(g);
      g.connect(engine.musicFilter);
      osc.start(time);
      osc.stop(time + 0.3);
    } else if (kind === 'S') {
      var src = ctx.createBufferSource();
      src.buffer = engine.noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1150;
      bp.Q.value = 1.2;

      var g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, time);
      g2.gain.linearRampToValueAtTime(vol * 0.55, time + 0.004);
      g2.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);

      src.connect(bp);
      bp.connect(g2);
      g2.connect(engine.musicFilter);
      src.start(time, Math.random(), 0.15);
    } else if (kind === 'A') {
      // Metallic iron anvil clang
      var freqs = [520, 815, 1340];
      for (var i = 0; i < freqs.length; i++) {
        var o = ctx.createOscillator();
        var ga = ctx.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(freqs[i], time);
        ga.gain.setValueAtTime(0.0001, time);
        ga.gain.linearRampToValueAtTime(vol * 0.14, time + 0.003);
        ga.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
        o.connect(ga);
        ga.connect(engine.musicFilter);
        o.start(time);
        o.stop(time + 0.25);
      }
    }
  }

  // ===================== PSYCHEDELIC DARK-MEDIEVAL TITLE SYNTH VOICES =====================
  // Warped swirling cathedral pipe organ with resonant phaser-like filter sweep & subtle tape pitch drift
  function playPsychedelicOrgan(notes, time, dur, vol) {
    var ctx = engine.ctx;
    if (!ctx || !notes || notes.length === 0) return;

    var chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, time);
    chordGain.gain.linearRampToValueAtTime(vol, time + 0.32);
    chordGain.gain.setValueAtTime(vol * 0.88, time + Math.max(0.36, dur - 0.35));
    chordGain.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.22);

    // Swirling resonant lowpass phaser sweep (hypnotic crimson/violet vortex feel)
    var lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 3.8;
    lp.frequency.setValueAtTime(460, time);
    lp.frequency.exponentialRampToValueAtTime(1480, time + dur * 0.48);
    lp.frequency.exponentialRampToValueAtTime(520, time + dur);

    // Secondary swirling notch/band LFO for gentle psychedelic phasing movement
    var phaser = ctx.createBiquadFilter();
    phaser.type = 'peaking';
    phaser.Q.value = 2.8;
    phaser.gain.value = 5.0;
    phaser.frequency.setValueAtTime(580, time);
    var sweepLfo = ctx.createOscillator();
    var sweepDepth = ctx.createGain();
    sweepLfo.type = 'sine';
    sweepLfo.frequency.value = 0.45;
    sweepDepth.gain.value = 260;
    sweepLfo.connect(sweepDepth);
    sweepDepth.connect(phaser.frequency);

    // Subtle cursed tape warble LFO shared across chord voices
    var tapeLfo = ctx.createOscillator();
    tapeLfo.type = 'sine';
    tapeLfo.frequency.value = 1.35;

    chordGain.connect(lp);
    lp.connect(phaser);
    phaser.connect(engine.musicFilter);

    for (var i = 0; i < notes.length; i++) {
      var freq = midiToFreq(notes[i]);
      var osc1 = ctx.createOscillator();
      var osc2 = ctx.createOscillator();
      osc1.type = i === 0 ? 'sawtooth' : 'triangle';
      osc2.type = i === notes.length - 1 ? 'sine' : 'sawtooth';
      osc1.frequency.setValueAtTime(freq, time);
      // Slight haunting medieval organ detune + octave shimmer on top voice
      osc2.frequency.setValueAtTime(freq * (i === 0 ? 0.5 : 1.005), time);

      // Gentle slow tape pitch drift
      var wob = ctx.createGain();
      wob.gain.value = freq * 0.0032;
      tapeLfo.connect(wob);
      wob.connect(osc1.frequency);
      wob.connect(osc2.frequency);

      var noteGain = ctx.createGain();
      noteGain.gain.value = (i === 0 ? 0.34 : 0.20) / Math.sqrt(notes.length);

      osc1.connect(noteGain);
      osc2.connect(noteGain);
      noteGain.connect(chordGain);

      osc1.start(time);
      osc2.start(time);
      osc1.stop(time + dur + 0.25);
      osc2.stop(time + dur + 0.25);
    }

    sweepLfo.start(time);
    tapeLfo.start(time);
    sweepLfo.stop(time + dur + 0.25);
    tapeLfo.stop(time + dur + 0.25);
  }

  // Warped medieval harpsichord/lute with drifting psychedelic stereo echo
  function playWarpedHarp(midiNote, time, vol, step, stepDur) {
    var ctx = engine.ctx;
    if (!ctx) return;

    function triggerPluck(t0, v0, detuneRatio, panVal) {
      var freq = midiToFreq(midiNote) * detuneRatio;
      var carrier = ctx.createOscillator();
      var mod = ctx.createOscillator();
      var modGain = ctx.createGain();
      var bp = ctx.createBiquadFilter();
      var env = ctx.createGain();

      carrier.type = 'triangle';
      carrier.frequency.setValueAtTime(freq, t0);
      // Subtle eerie downward micro-pitch sag like warped tape
      carrier.frequency.exponentialRampToValueAtTime(freq * 0.995, t0 + 0.48);

      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * 3.01, t0);
      modGain.gain.setValueAtTime(freq * 1.5, t0);
      modGain.gain.exponentialRampToValueAtTime(2, t0 + 0.24);

      bp.type = 'lowpass';
      bp.frequency.setValueAtTime(1850, t0);
      bp.frequency.exponentialRampToValueAtTime(720, t0 + 0.45);
      bp.Q.value = 1.8;

      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(v0, t0 + 0.006);
      env.gain.exponentialRampToValueAtTime(v0 * 0.24, t0 + 0.16);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.62);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(bp);
      bp.connect(env);

      if (typeof ctx.createStereoPanner === 'function') {
        var panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(panVal, t0);
        env.connect(panner);
        panner.connect(engine.musicFilter);
      } else {
        env.connect(engine.musicFilter);
      }

      carrier.start(t0);
      mod.start(t0);
      carrier.stop(t0 + 0.66);
      mod.stop(t0 + 0.66);
    }

    // Swirl stereo panning smoothly across the waltz pattern
    var pan = Math.sin(step * 0.55) * 0.62;
    triggerPluck(time, vol, 1.0, pan);
    // Ghostly detuned psychedelic tape-delay echo (3 steps later, opposite stereo ear!)
    triggerPluck(time + stepDur * 3.0, vol * 0.42, 0.994, -pan * 0.9);
  }

  // Soft, warm haunted medieval reed lead with subtle vibrato (sits gently behind the organ bed)
  function playJesterLead(midiNote, time, dur, vol) {
    var ctx = engine.ctx;
    if (!ctx) return;
    var freq = midiToFreq(midiNote);

    var osc = ctx.createOscillator();
    var sub = ctx.createOscillator();
    osc.type = 'triangle';
    sub.type = 'sine';

    // Gentle soft pitch settle into the note
    osc.frequency.setValueAtTime(freq * 0.992, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + Math.min(0.08, dur * 0.3));
    sub.frequency.setValueAtTime(freq * 0.5, time);

    // Subtle expressive vibrato (tamed so it doesn't overpower the dark background)
    var vib = ctx.createOscillator();
    var vibG = ctx.createGain();
    vib.type = 'sine';
    vib.frequency.value = 4.6;
    vibG.gain.setValueAtTime(0.01, time);
    vibG.gain.linearRampToValueAtTime(freq * 0.0055, time + Math.min(0.32, dur * 0.5));
    vib.connect(vibG);
    vibG.connect(osc.frequency);

    // Warm muted lowpass filter
    var flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.Q.value = 1.8;
    flt.frequency.setValueAtTime(500, time);
    flt.frequency.exponentialRampToValueAtTime(1150, time + Math.min(0.24, dur * 0.45));
    flt.frequency.exponentialRampToValueAtTime(580, time + dur);

    var env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(vol, time + 0.065);
    env.gain.setValueAtTime(vol * 0.78, time + Math.max(0.08, dur - 0.1));
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur + 0.18);

    var subG = ctx.createGain();
    subG.gain.value = 0.45;

    osc.connect(flt);
    sub.connect(subG);
    subG.connect(flt);
    flt.connect(env);
    env.connect(engine.musicFilter);

    osc.start(time);
    sub.start(time);
    vib.start(time);
    osc.stop(time + dur + 0.22);
    sub.stop(time + dur + 0.22);
    vib.stop(time + dur + 0.22);
  }

  // Hypnotic medieval frame drum throb + ghostly distant jester-bell shimmer + void reverse swell
  function playTitlePulse(kind, time, vol, stepDur) {
    var ctx = engine.ctx;
    if (!ctx) return;

    if (kind === 'D' || kind === 'd') {
      // Deep warm medieval bodhrán / ritual frame-drum pulse
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'sine';
      var isAccent = kind === 'D';
      osc.frequency.setValueAtTime(isAccent ? 98 : 78, time);
      osc.frequency.exponentialRampToValueAtTime(38, time + 0.22);

      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(vol * (isAccent ? 0.95 : 0.48), time + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, time + (isAccent ? 0.34 : 0.20));

      osc.connect(g);
      g.connect(engine.musicFilter);
      osc.start(time);
      osc.stop(time + 0.36);
    } else if (kind === 'J') {
      // Distant haunted jester-bell metallic shimmer tick
      var bellFreqs = [1760, 2637, 3720];
      for (var i = 0; i < bellFreqs.length; i++) {
        var o = ctx.createOscillator();
        var gb = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(bellFreqs[i] * (0.99 + Math.random() * 0.02), time);
        gb.gain.setValueAtTime(0.0001, time);
        gb.gain.linearRampToValueAtTime(vol * (0.05 / (i + 1)), time + 0.004);
        gb.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
        o.connect(gb);
        gb.connect(engine.musicFilter);
        o.start(time);
        o.stop(time + 0.16);
      }
    } else if (kind === 'S') {
      // Eerie psychedelic reverse-tape shimmer swell before bar turnaround
      var swDur = stepDur * 3.8;
      var src = ctx.createBufferSource();
      src.buffer = engine.noiseBuffer;
      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 4.2;
      bp.frequency.setValueAtTime(340, time);
      bp.frequency.exponentialRampToValueAtTime(1250, time + swDur);

      var gs = ctx.createGain();
      gs.gain.setValueAtTime(0.0001, time);
      gs.gain.exponentialRampToValueAtTime(vol * 0.16, time + swDur * 0.9);
      gs.gain.exponentialRampToValueAtTime(0.0001, time + swDur + 0.04);

      src.connect(bp);
      bp.connect(gs);
      gs.connect(engine.musicFilter);
      src.start(time, Math.random() * 0.8, swDur + 0.06);
    }
  }

  // ===================== ADAPTIVE MUSIC SEQUENCER =====================
  function getActiveTrack() {
    if (engine.currentMode === 'title') return TITLE_TRACK;
    if (engine.currentMode === 'explore') return EXPLORE_TRACK;
    if (engine.currentMode === 'combat') return COMBAT_TRACK;
    return null;
  }

  function scheduleStep(track, step, time, stepDur) {
    if (engine.muted || engine.musicVol <= 0.005) return;

    if (engine.currentMode === 'title') {
      if (track.chords[step]) {
        playPsychedelicOrgan(track.chords[step], time, stepDur * 11.8, 0.27);
      }
      var titleHarpMap = (engine.loopCount % 2 === 1 && track.harpAlt) ? track.harpAlt : track.harp;
      if (titleHarpMap[step]) {
        playWarpedHarp(titleHarpMap[step], time, 0.15, step, stepDur);
      }
      if (track.lead[step] && engine.loopCount % 3 !== 2) {
        playJesterLead(track.lead[step][0], time, stepDur * track.lead[step][1], 0.06);
      }
      if (track.pulse[step]) {
        playTitlePulse(track.pulse[step], time, 0.25, stepDur);
      }
      if (track.bells[step]) {
        playCathedralBell(track.bells[step], time, 0.22);
      }
    } else if (engine.currentMode === 'explore') {
      if (track.chords[step]) {
        playOrganChord(track.chords[step], time, stepDur * 15.8, 0.20);
      }
      var harpMap = (engine.loopCount % 2 === 1 && track.harpAlt) ? track.harpAlt : track.harp;
      if (harpMap[step]) {
        // Subtle organic velocity variation
        playHarpPluck(harpMap[step], time, randRange(0.11, 0.15), false);
      }
      // Flute enters gently on every loop, occasionally resting a phrase for atmosphere
      if (track.flute[step] && (engine.loopCount % 3 !== 2 || step >= 64)) {
        playFluteNote(track.flute[step][0], time, stepDur * track.flute[step][1], 0.12);
      }
      if (track.bells[step] && engine.loopCount % 2 === 0) {
        playCathedralBell(track.bells[step], time, 0.16);
      }
    } else if (engine.currentMode === 'combat') {
      if (track.bass[step]) {
        playCombatBass(track.bass[step], time, stepDur * 1.7, 0.28);
      }
      if (track.harp[step]) {
        playHarpPluck(track.harp[step], time, 0.13, true);
      }
      if (track.lead[step] && (engine.loopCount % 3 !== 2 || step < 32)) {
        playBattleLead(track.lead[step][0], time, stepDur * track.lead[step][1] * 0.92, 0.13);
      }
      if (track.drums[step]) {
        playWarDrum(track.drums[step], time, 0.26);
      }
    }
  }

  function schedulerTick() {
    var ctx = engine.ctx;
    if (!ctx || ctx.state !== 'running') return;

    // Handle pending mode switch cleanly
    if (engine.currentMode !== engine.desiredMode) {
      engine.currentMode = engine.desiredMode;
      engine.stepIdx = 0;
      engine.loopCount = 0;
      engine.nextNoteTime = ctx.currentTime + 0.08;
      if (engine.currentMode === 'death') {
        playDeathRequiem();
      }
    }

    var track = getActiveTrack();
    if (!track) return;

    var lookahead = 0.18;
    var stepDur = 60 / track.bpm / 4; // 16th note duration

    // Recover gracefully if tab was backgrounded
    if (engine.nextNoteTime < ctx.currentTime - 0.35) {
      engine.nextNoteTime = ctx.currentTime + 0.06;
    }

    while (engine.nextNoteTime < ctx.currentTime + lookahead) {
      scheduleStep(track, engine.stepIdx, engine.nextNoteTime, stepDur);
      engine.nextNoteTime += stepDur;
      engine.stepIdx += 1;
      if (engine.stepIdx >= track.steps) {
        engine.stepIdx = 0;
        engine.loopCount += 1;
      }
    }
  }

  function startMusicScheduler() {
    if (engine.schedTimer) return;
    if (engine.ctx) {
      engine.nextNoteTime = engine.ctx.currentTime + 0.08;
    }
    engine.schedTimer = setInterval(schedulerTick, 55);
  }

  function playDeathRequiem() {
    var ctx = engine.ctx;
    if (!ctx || engine.muted || engine.musicVol <= 0.005) return;
    var t = ctx.currentTime + 0.05;
    playCathedralBell(N.D2, t, 0.42);
    playCathedralBell(N.A2, t + 0.04, 0.28);
    playOrganChord([N.D2, N.A2, N.D3, N.F3], t + 0.2, 2.2, 0.26);
    playOrganChord([N.Bb1, N.F2, N.Bb2, N.D3], t + 2.4, 2.0, 0.22);
    playOrganChord([N.A1, N.E2, N.A2, N.Cs3], t + 4.4, 2.2, 0.20);
    playOrganChord([N.D2, N.A2, N.D3], t + 6.6, 3.6, 0.18);
  }

  // ===================== SOUND EFFECTS (SFX) =====================
  function canPlaySfx() {
    if (!engine.unlocked) unlock();
    if (!engine.ctx || engine.muted || engine.sfxVol <= 0.005) return false;
    if (engine.ctx.state === 'suspended') {
      engine.ctx.resume().catch(function () {});
    }
    return true;
  }

  // Helper: filtered noise burst
  function noiseBurst(time, dur, filterType, freqStart, freqEnd, q, vol, sendReverb) {
    var ctx = engine.ctx;
    var src = ctx.createBufferSource();
    src.buffer = engine.noiseBuffer;

    var flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(freqStart, time);
    if (freqEnd && freqEnd !== freqStart) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), time + dur);
    }
    if (q) flt.Q.value = q;

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + Math.min(0.012, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(engine.sfxBus);
    if (sendReverb && engine.reverbSend) {
      var revG = ctx.createGain();
      revG.gain.value = sendReverb;
      g.connect(revG);
      revG.connect(engine.reverbSend);
    }

    src.start(time, Math.random() * 1.1, dur + 0.04);
  }

  // Helper: pitched tone envelope
  function toneEnv(type, fStart, fEnd, time, dur, vol, attack, sendReverb) {
    var ctx = engine.ctx;
    var osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, time);
    if (fEnd && fEnd !== fStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), time + dur);
    }

    var g = ctx.createGain();
    var atk = attack != null ? attack : 0.006;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vol, time + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(g);
    g.connect(engine.sfxBus);
    if (sendReverb && engine.reverbSend) {
      var revG = ctx.createGain();
      revG.gain.value = sendReverb;
      g.connect(revG);
      revG.connect(engine.reverbSend);
    }

    osc.start(time);
    osc.stop(time + dur + 0.04);
  }

  var SFX = {
    // --- MOVEMENT & DUNGEON ---
    footstep: function () {
      var now = engine.ctx.currentTime;
      engine.footstepParity = 1 - engine.footstepParity;
      var pitch = (engine.footstepParity ? 1.06 : 0.94) * randRange(0.95, 1.05);
      // Heavy boot thud on stone
      toneEnv('triangle', 105 * pitch, 38 * pitch, now, 0.095, 0.24, 0.004, 0.25);
      // Gritty gravel/stone scuff
      noiseBurst(now, 0.085, 'bandpass', 520 * pitch, 240 * pitch, 1.4, 0.14, 0.3);
    },

    turn: function () {
      var now = engine.ctx.currentTime;
      noiseBurst(now, 0.055, 'bandpass', randRange(340, 440), 220, 1.8, 0.055, 0.1);
    },

    bump: function () {
      var now = engine.ctx.currentTime;
      toneEnv('sine', 92, 34, now, 0.12, 0.28, 0.003, 0.2);
      noiseBurst(now, 0.07, 'lowpass', 240, 90, 1.0, 0.16, 0.15);
    },

    stairs: function () {
      var now = engine.ctx.currentTime;
      // Grinding ancient stone door
      noiseBurst(now, 0.65, 'bandpass', 180, 95, 2.2, 0.26, 0.5);
      toneEnv('sawtooth', 72, 44, now, 0.6, 0.14, 0.04, 0.45);
      // Three descending echoing footsteps
      for (var i = 0; i < 3; i++) {
        var t = now + 0.18 + i * 0.21;
        toneEnv('triangle', 100 - i * 8, 36, t, 0.09, 0.18 - i * 0.03, 0.005, 0.5);
        noiseBurst(t, 0.08, 'bandpass', 480 - i * 60, 210, 1.5, 0.11, 0.45);
      }
      // Ominous low descent bell
      playCathedralBell(N.D2, now + 0.45, 0.30, engine.sfxBus);
    },

    chestOpen: function () {
      var now = engine.ctx.currentTime;
      // Iron latch clink
      toneEnv('square', 780, 520, now, 0.055, 0.12, 0.002, 0.2);
      // Creaking heavy wood lid
      toneEnv('sawtooth', 165, 290, now + 0.06, 0.24, 0.09, 0.03, 0.3);
      noiseBurst(now + 0.05, 0.22, 'bandpass', 420, 700, 3.0, 0.10, 0.25);
    },

    doorOpen: function () {
      var now = engine.ctx.currentTime;
      // Heavy iron latch clank
      toneEnv('square', 460, 290, now, 0.055, 0.12, 0.002, 0.22);
      // Deep creaking wooden dungeon door sliding open
      toneEnv('sawtooth', 112, 188, now + 0.05, 0.32, 0.10, 0.03, 0.36);
      noiseBurst(now + 0.04, 0.34, 'bandpass', 240, 440, 2.6, 0.15, 0.34);
      // Low wood-on-stone settle thud
      toneEnv('triangle', 86, 42, now + 0.34, 0.10, 0.16, 0.004, 0.25);
    },

    relicDoorOpen: function () {
      var now = engine.ctx.currentTime;
      // Heavy bronze vault latch + resonant grinding stone/oak leaves
      toneEnv('triangle', 620, 440, now, 0.07, 0.14, 0.003, 0.32);
      toneEnv('sawtooth', 84, 128, now + 0.05, 0.40, 0.12, 0.04, 0.42);
      noiseBurst(now + 0.04, 0.42, 'bandpass', 180, 310, 2.2, 0.18, 0.4);
      toneEnv('sine', 528, 792, now + 0.18, 0.26, 0.07, 0.02, 0.55);
    },

    // --- CARDS & COMBAT ---
    cardPlay: function () {
      var now = engine.ctx.currentTime;
      // Crisp parchment snap
      noiseBurst(now, 0.09, 'highpass', 1100, 2800, 0.9, 0.15, 0.12);
      toneEnv('triangle', 320, 540, now, 0.06, 0.07, 0.004, 0.1);
    },

    swordSlash: function () {
      var now = engine.ctx.currentTime;
      var p = randRange(0.92, 1.12);
      // Fast metallic blade whoosh
      noiseBurst(now, 0.14, 'bandpass', 2200 * p, 480 * p, 2.0, 0.26, 0.25);
      // Sharp steel ring + meaty cleave thud
      toneEnv('sawtooth', 980 * p, 260 * p, now + 0.035, 0.11, 0.14, 0.003, 0.3);
      toneEnv('triangle', 155 * p, 48, now + 0.04, 0.12, 0.28, 0.003, 0.2);
    },

    critHit: function () {
      var now = engine.ctx.currentTime;
      // Heavy steel impact + high metallic chime + visceral bass punch
      noiseBurst(now, 0.18, 'bandpass', 2800, 380, 1.6, 0.34, 0.35);
      toneEnv('triangle', 190, 38, now, 0.22, 0.42, 0.002, 0.3);
      toneEnv('square', 1320, 880, now + 0.02, 0.24, 0.14, 0.003, 0.5);
      toneEnv('sine', 1760, 1320, now + 0.03, 0.32, 0.16, 0.004, 0.6);
    },

    shieldBlock: function () {
      var now = engine.ctx.currentTime;
      var p = randRange(0.94, 1.06);
      // Solid oak/iron shield brace
      toneEnv('triangle', 180 * p, 68 * p, now, 0.16, 0.30, 0.003, 0.3);
      toneEnv('square', 440 * p, 310 * p, now + 0.01, 0.14, 0.11, 0.003, 0.35);
      noiseBurst(now, 0.09, 'bandpass', 820 * p, 350, 2.4, 0.18, 0.2);
    },

    fireball: function () {
      var now = engine.ctx.currentTime;
      // Whoosh launch
      noiseBurst(now, 0.22, 'bandpass', 420, 1850, 1.5, 0.22, 0.3);
      // Fiery detonation boom
      toneEnv('sine', 130, 32, now + 0.09, 0.34, 0.38, 0.01, 0.45);
      noiseBurst(now + 0.08, 0.38, 'lowpass', 1400, 180, 0.9, 0.32, 0.5);
      // Crackling embers
      noiseBurst(now + 0.16, 0.22, 'highpass', 2600, 1200, 1.2, 0.12, 0.3);
    },

    frostSpell: function () {
      var now = engine.ctx.currentTime;
      // Crystalline ice shards
      var notes = [N.A5, N.E6, N.C6, N.Fs5];
      for (var i = 0; i < notes.length; i++) {
        toneEnv('sine', midiToFreq(notes[i]), midiToFreq(notes[i]) * 1.02, now + i * 0.035, 0.26, 0.14, 0.004, 0.55);
      }
      noiseBurst(now + 0.04, 0.24, 'highpass', 3200, 1400, 2.2, 0.16, 0.4);
    },

    push: function () {
      var now = engine.ctx.currentTime;
      // Heavy kinetic shove + air burst
      noiseBurst(now, 0.22, 'bandpass', 720, 140, 1.1, 0.28, 0.35);
      toneEnv('triangle', 145, 42, now, 0.20, 0.34, 0.005, 0.3);
    },

    bowShot: function () {
      var now = engine.ctx.currentTime;
      // Bowstring twang
      toneEnv('triangle', 260, 115, now, 0.11, 0.22, 0.002, 0.2);
      // Arrow zip through air
      noiseBurst(now + 0.02, 0.12, 'bandpass', 3200, 950, 2.8, 0.18, 0.25);
    },

    heal: function () {
      var now = engine.ctx.currentTime;
      var arp = [N.D4, N.F4, N.A4, N.D5, N.F5];
      for (var i = 0; i < arp.length; i++) {
        toneEnv('triangle', midiToFreq(arp[i]), midiToFreq(arp[i]), now + i * 0.065, 0.42, 0.14, 0.015, 0.6);
      }
    },

    magicChime: function () {
      var now = engine.ctx.currentTime;
      var arp = [N.A4, N.Cs5, N.E5, N.A5];
      for (var i = 0; i < arp.length; i++) {
        toneEnv('sine', midiToFreq(arp[i]), midiToFreq(arp[i]) * 1.005, now + i * 0.05, 0.34, 0.12, 0.008, 0.55);
      }
    },

    // --- ENEMY & PLAYER EVENTS ---
    enemyAlertOrc: function () {
      var now = engine.ctx.currentTime;
      // Guttural low orc grunt
      toneEnv('sawtooth', 125, 72, now, 0.24, 0.22, 0.025, 0.4);
      toneEnv('square', 92, 58, now + 0.03, 0.22, 0.12, 0.02, 0.35);
      noiseBurst(now, 0.22, 'bandpass', 420, 220, 2.5, 0.12, 0.3);
    },

    enemyAlertSkeleton: function () {
      var now = engine.ctx.currentTime;
      // Dry rattling bone clatter
      for (var i = 0; i < 4; i++) {
        var t = now + i * 0.055;
        var f = randRange(750, 1350);
        toneEnv('triangle', f, f * 0.65, t, 0.045, 0.14, 0.002, 0.35);
        noiseBurst(t, 0.035, 'bandpass', f * 1.4, f * 0.8, 3.0, 0.12, 0.3);
      }
    },

    enemyHitPlayer: function () {
      var now = engine.ctx.currentTime;
      // Visceral heavy blow on player
      toneEnv('sawtooth', 135, 36, now, 0.20, 0.36, 0.003, 0.25);
      noiseBurst(now, 0.16, 'lowpass', 780, 140, 1.0, 0.28, 0.2);
    },

    enemyBlocked: function () {
      var now = engine.ctx.currentTime;
      // Metallic deflection clang!
      toneEnv('square', 680, 420, now, 0.14, 0.18, 0.002, 0.4);
      toneEnv('triangle', 1020, 660, now + 0.008, 0.18, 0.14, 0.002, 0.45);
      noiseBurst(now, 0.08, 'highpass', 1800, 900, 1.8, 0.16, 0.25);
    },

    enemyDieOrc: function () {
      var now = engine.ctx.currentTime;
      // Dying groan + heavy collapse thud
      toneEnv('sawtooth', 130, 46, now, 0.38, 0.24, 0.015, 0.45);
      noiseBurst(now + 0.18, 0.18, 'lowpass', 360, 85, 1.0, 0.26, 0.35);
      toneEnv('triangle', 88, 30, now + 0.19, 0.20, 0.30, 0.004, 0.35);
    },

    enemyDieSkeleton: function () {
      var now = engine.ctx.currentTime;
      // Crumbling cascade of bones hitting stone floor
      for (var i = 0; i < 6; i++) {
        var t = now + i * 0.055 + Math.random() * 0.02;
        var f = randRange(580, 1480);
        toneEnv('triangle', f, f * 0.55, t, 0.055, 0.16 - i * 0.018, 0.002, 0.45);
        noiseBurst(t, 0.04, 'bandpass', f * 1.5, f * 0.9, 2.5, 0.12, 0.4);
      }
    },

    playerDie: function () {
      var now = engine.ctx.currentTime;
      toneEnv('sawtooth', 110, 32, now, 0.55, 0.30, 0.01, 0.5);
      playCathedralBell(N.D2, now + 0.05, 0.42, engine.sfxBus);
    },

    levelUp: function () {
      var now = engine.ctx.currentTime;
      // Triumphant medieval RPG fanfare (D minor -> D major Picardie!)
      var notes = [
        [N.D4, 0.00, 0.16],
        [N.F4, 0.12, 0.16],
        [N.A4, 0.24, 0.18],
        [N.D5, 0.38, 0.55],
        [N.Fs5, 0.40, 0.55]
      ];
      for (var i = 0; i < notes.length; i++) {
        toneEnv('triangle', midiToFreq(notes[i][0]), midiToFreq(notes[i][0]), now + notes[i][1], notes[i][2], 0.19, 0.01, 0.6);
        toneEnv('sawtooth', midiToFreq(notes[i][0]) * 0.5, midiToFreq(notes[i][0]) * 0.5, now + notes[i][1], notes[i][2], 0.08, 0.015, 0.5);
      }
    },

    gearBreak: function () {
      var now = engine.ctx.currentTime;
      noiseBurst(now, 0.18, 'bandpass', 1800, 420, 1.5, 0.30, 0.3);
      toneEnv('square', 480, 140, now, 0.22, 0.18, 0.002, 0.3);
    },

    torchOut: function () {
      var now = engine.ctx.currentTime;
      noiseBurst(now, 0.36, 'bandpass', 2400, 520, 1.2, 0.18, 0.35);
    },

    sandThrow: function () {
      var now = engine.ctx.currentTime;
      noiseBurst(now, 0.20, 'bandpass', 1800, 3600, 0.9, 0.24, 0.22);
      noiseBurst(now + 0.05, 0.16, 'highpass', 2400, 1200, 1.4, 0.15, 0.18);
    },

    battleCry: function () {
      var now = engine.ctx.currentTime;
      // Bold medieval brass warhorn fifth (D4 -> A4)
      toneEnv('sawtooth', midiToFreq(N.D4), midiToFreq(N.D4), now, 0.22, 0.16, 0.015, 0.45);
      toneEnv('sawtooth', midiToFreq(N.A4), midiToFreq(N.A4), now + 0.09, 0.34, 0.19, 0.015, 0.55);
      toneEnv('triangle', midiToFreq(N.D5), midiToFreq(N.D5), now + 0.12, 0.32, 0.12, 0.015, 0.5);
    },

    arcaneBolt: function () {
      var now = engine.ctx.currentTime;
      toneEnv('triangle', 980, 420, now, 0.16, 0.18, 0.004, 0.45);
      toneEnv('sine', 1480, 740, now + 0.02, 0.18, 0.12, 0.005, 0.55);
      noiseBurst(now, 0.11, 'bandpass', 2400, 900, 2.2, 0.12, 0.3);
    },

    bloodSacrifice: function () {
      var now = engine.ctx.currentTime;
      toneEnv('sawtooth', 125, 48, now, 0.22, 0.24, 0.005, 0.3);
      toneEnv('sine', midiToFreq(N.A4), midiToFreq(N.D5), now + 0.08, 0.34, 0.16, 0.015, 0.55);
    },

    enemyAlertSpider: function () {
      var now = engine.ctx.currentTime;
      // Creepy arachnid hiss + rapid mandible chittering
      noiseBurst(now, 0.26, 'bandpass', 3200, 1400, 3.2, 0.18, 0.35);
      for (var i = 0; i < 4; i++) {
        var t = now + i * 0.042;
        toneEnv('square', randRange(1200, 1950), 680, t, 0.028, 0.09, 0.002, 0.25);
      }
    },

    spiderSpawn: function () {
      var now = engine.ctx.currentTime;
      // Frantic skittering of tiny legs hatching
      noiseBurst(now, 0.18, 'highpass', 2400, 4200, 1.8, 0.14, 0.3);
      for (var i = 0; i < 6; i++) {
        var t = now + 0.03 + i * 0.038;
        toneEnv('triangle', randRange(950, 1750), 520, t, 0.025, 0.10, 0.002, 0.25);
      }
    },

    poisonTick: function () {
      var now = engine.ctx.currentTime;
      // Toxic bubbling acid sizzle
      noiseBurst(now, 0.28, 'bandpass', 1650, 620, 2.4, 0.18, 0.3);
      toneEnv('sine', 290, 145, now, 0.22, 0.14, 0.01, 0.25);
      toneEnv('sine', 420, 210, now + 0.09, 0.18, 0.11, 0.01, 0.25);
    },

    enemyDieSpider: function () {
      var now = engine.ctx.currentTime;
      // Chitinous squish + descending shrill hiss
      noiseBurst(now, 0.28, 'bandpass', 2600, 480, 1.6, 0.24, 0.35);
      toneEnv('sawtooth', 520, 110, now, 0.30, 0.16, 0.004, 0.4);
      toneEnv('triangle', 125, 38, now + 0.05, 0.18, 0.22, 0.005, 0.3);
    },

    enemyAlertGhost: function () {
      var now = engine.ctx.currentTime;
      // Haunting hollow spectral wail drifting downward
      toneEnv('sine', 640, 410, now, 0.55, 0.16, 0.08, 0.7);
      toneEnv('triangle', 960, 615, now + 0.04, 0.48, 0.08, 0.08, 0.7);
      noiseBurst(now, 0.45, 'bandpass', 1200, 520, 4.0, 0.09, 0.6);
    },

    manaDrain: function () {
      var now = engine.ctx.currentTime;
      // Eerie descending crystalline mana siphon
      toneEnv('sine', 880, 260, now, 0.32, 0.15, 0.01, 0.6);
      toneEnv('triangle', 1320, 390, now + 0.04, 0.28, 0.09, 0.01, 0.55);
    },

    enemyDieGhost: function () {
      var now = engine.ctx.currentTime;
      // Dissolving ethereal sigh fading into cathedral reverb
      toneEnv('sine', 720, 220, now, 0.62, 0.18, 0.03, 0.75);
      noiseBurst(now, 0.52, 'bandpass', 1900, 420, 2.8, 0.14, 0.65);
    },

    enemyAlertBoss: function () {
      var now = engine.ctx.currentTime;
      // Deep cavernous Minotaur bull bellow + ominous dungeon horn
      toneEnv('sawtooth', 98, 52, now, 0.68, 0.28, 0.04, 0.55);
      toneEnv('sawtooth', 146, 78, now + 0.03, 0.62, 0.16, 0.05, 0.55);
      noiseBurst(now, 0.48, 'lowpass', 620, 190, 2.2, 0.22, 0.5);
    },

    minotaurCharge: function () {
      var now = engine.ctx.currentTime;
      // Heavy pawing hoof thuds + rising furious bull snort
      toneEnv('triangle', 95, 42, now, 0.12, 0.24, 0.005, 0.25);
      toneEnv('triangle', 95, 42, now + 0.14, 0.12, 0.26, 0.005, 0.25);
      noiseBurst(now + 0.08, 0.34, 'bandpass', 480, 1150, 2.0, 0.22, 0.4);
      toneEnv('sawtooth', 85, 138, now + 0.18, 0.32, 0.20, 0.02, 0.45);
    },

    minotaurCrash: function () {
      var now = engine.ctx.currentTime;
      // Colossal stone wall impact + stunned ringing chime
      noiseBurst(now, 0.42, 'lowpass', 850, 120, 1.2, 0.36, 0.55);
      toneEnv('sawtooth', 110, 34, now, 0.34, 0.28, 0.004, 0.45);
      toneEnv('sine', 780, 520, now + 0.12, 0.38, 0.11, 0.01, 0.65);
    },

    bossPhase2: function () {
      var now = engine.ctx.currentTime;
      // Thunderous enraged roar + brass warning triad
      toneEnv('sawtooth', 112, 62, now, 0.72, 0.30, 0.02, 0.6);
      toneEnv('sawtooth', 168, 93, now + 0.04, 0.66, 0.20, 0.03, 0.6);
      noiseBurst(now, 0.52, 'bandpass', 720, 260, 1.8, 0.26, 0.55);
    },

    enemyDieBoss: function () {
      var now = engine.ctx.currentTime;
      // Heavy beast collapse followed by triumphant medieval brass fanfare!
      noiseBurst(now, 0.52, 'lowpass', 760, 130, 1.4, 0.32, 0.55);
      toneEnv('sawtooth', 102, 30, now, 0.52, 0.26, 0.008, 0.5);
      toneEnv('triangle', midiToFreq(N.D4), midiToFreq(N.D4), now + 0.30, 0.26, 0.18, 0.015, 0.55);
      toneEnv('triangle', midiToFreq(N.A4), midiToFreq(N.A4), now + 0.46, 0.30, 0.20, 0.015, 0.6);
      toneEnv('triangle', midiToFreq(N.D5), midiToFreq(N.D5), now + 0.64, 0.56, 0.22, 0.02, 0.7);
    },

    turnEnd: function () {
      var now = engine.ctx.currentTime;
      toneEnv('triangle', 260, 185, now, 0.065, 0.10, 0.004, 0.15);
      noiseBurst(now, 0.045, 'bandpass', 620, 320, 2.0, 0.06, 0.1);
    },

    // --- UI & DAYZ INVENTORY ---
    uiClick: function () {
      var now = engine.ctx.currentTime;
      toneEnv('triangle', 460, 280, now, 0.032, 0.11, 0.002, 0.05);
      noiseBurst(now, 0.022, 'highpass', 1400, 900, 1.0, 0.06, 0);
    },

    uiError: function () {
      var now = engine.ctx.currentTime;
      toneEnv('sawtooth', 160, 118, now, 0.09, 0.13, 0.003, 0.08);
      toneEnv('sawtooth', 135, 96, now + 0.075, 0.10, 0.13, 0.003, 0.08);
    },

    invOpen: function () {
      var now = engine.ctx.currentTime;
      noiseBurst(now, 0.14, 'bandpass', 380, 980, 1.3, 0.14, 0.1);
      toneEnv('triangle', 190, 280, now, 0.08, 0.08, 0.006, 0.08);
    },

    invClose: function () {
      var now = engine.ctx.currentTime;
      noiseBurst(now, 0.11, 'bandpass', 880, 320, 1.4, 0.12, 0.1);
      toneEnv('triangle', 260, 165, now, 0.07, 0.08, 0.004, 0.08);
    },

    itemPickup: function () {
      var now = engine.ctx.currentTime;
      noiseBurst(now, 0.055, 'bandpass', 650, 1100, 1.6, 0.11, 0.05);
      toneEnv('triangle', 310, 420, now, 0.045, 0.09, 0.003, 0.05);
    },

    itemRotate: function () {
      var now = engine.ctx.currentTime;
      toneEnv('square', 620, 460, now, 0.028, 0.07, 0.002, 0.04);
    },

    itemDropMetal: function () {
      var now = engine.ctx.currentTime;
      toneEnv('square', 720, 510, now, 0.08, 0.11, 0.002, 0.2);
      toneEnv('triangle', 1120, 840, now + 0.01, 0.10, 0.09, 0.002, 0.25);
    },

    itemDropGlass: function () {
      var now = engine.ctx.currentTime;
      toneEnv('sine', 1650, 1480, now, 0.09, 0.13, 0.002, 0.25);
      toneEnv('sine', 2480, 2320, now + 0.012, 0.07, 0.08, 0.002, 0.2);
    },

    itemDropCloth: function () {
      var now = engine.ctx.currentTime;
      noiseBurst(now, 0.085, 'lowpass', 520, 160, 1.0, 0.16, 0.08);
      toneEnv('triangle', 145, 78, now, 0.065, 0.12, 0.004, 0.06);
    },

    itemDropRelic: function () {
      var now = engine.ctx.currentTime;
      toneEnv('sine', midiToFreq(N.A5), midiToFreq(N.E5), now, 0.28, 0.13, 0.004, 0.5);
      toneEnv('triangle', midiToFreq(N.D5), midiToFreq(N.D5), now + 0.03, 0.30, 0.10, 0.005, 0.5);
    },

    itemEquip: function () {
      var now = engine.ctx.currentTime;
      noiseBurst(now, 0.09, 'bandpass', 950, 420, 1.8, 0.16, 0.15);
      toneEnv('triangle', 380, 220, now, 0.08, 0.16, 0.003, 0.2);
      toneEnv('square', 840, 620, now + 0.04, 0.08, 0.10, 0.002, 0.2);
    },

    consumeEat: function () {
      var now = engine.ctx.currentTime;
      for (var i = 0; i < 3; i++) {
        noiseBurst(now + i * 0.095, 0.065, 'bandpass', randRange(950, 1650), 420, 1.8, 0.16, 0.05);
      }
    },

    consumeDrink: function () {
      var now = engine.ctx.currentTime;
      // Liquid gulps
      toneEnv('sine', 240, 420, now, 0.09, 0.14, 0.015, 0.1);
      toneEnv('sine', 270, 480, now + 0.11, 0.10, 0.14, 0.015, 0.1);
      toneEnv('sine', 300, 520, now + 0.22, 0.11, 0.12, 0.015, 0.12);
    },

    consumeRepair: function () {
      var now = engine.ctx.currentTime;
      // Whetstone sharpening blade scrape
      noiseBurst(now, 0.16, 'bandpass', 2400, 3800, 4.0, 0.14, 0.2);
      noiseBurst(now + 0.18, 0.18, 'bandpass', 2700, 4200, 4.2, 0.15, 0.25);
      toneEnv('triangle', 1240, 1680, now + 0.02, 0.12, 0.06, 0.01, 0.2);
    },

    draftAppear: function () {
      var now = engine.ctx.currentTime;
      var arp = [N.D4, N.A4, N.D5, N.F5];
      for (var i = 0; i < arp.length; i++) {
        toneEnv('triangle', midiToFreq(arp[i]), midiToFreq(arp[i]), now + i * 0.075, 0.45, 0.13, 0.01, 0.55);
      }
    },

    draftPick: function () {
      var now = engine.ctx.currentTime;
      toneEnv('triangle', midiToFreq(N.A4), midiToFreq(N.A4), now, 0.22, 0.15, 0.005, 0.4);
      toneEnv('triangle', midiToFreq(N.D5), midiToFreq(N.D5), now + 0.08, 0.38, 0.18, 0.005, 0.55);
      toneEnv('sine', midiToFreq(N.A5), midiToFreq(N.A5), now + 0.14, 0.42, 0.12, 0.01, 0.6);
    },

    titleSurge: function () {
      var now = engine.ctx.currentTime;
      // Deep subterranean stone rumble diving into the dark corridor (~0.95s)
      toneEnv('sawtooth', 82, 30, now, 0.96, 0.22, 0.05, 0.72);
      toneEnv('sine', 112, 42, now, 0.92, 0.25, 0.04, 0.65);
      // Accelerating rushing corridor wind + stone tunnel pressure
      noiseBurst(now, 0.94, 'bandpass', 210, 1480, 1.8, 0.25, 0.76);
      noiseBurst(now + 0.10, 0.80, 'lowpass', 640, 170, 1.1, 0.20, 0.70);
      // Faint eerie dark-dungeon harmonic bend echoing into the depths
      toneEnv('triangle', midiToFreq(N.D4), midiToFreq(N.D4) * 0.95, now + 0.04, 0.86, 0.09, 0.14, 0.84);
      toneEnv('sine', midiToFreq(N.A4), midiToFreq(N.A4 - 1), now + 0.12, 0.82, 0.07, 0.18, 0.88);
    }
  };

  function playSfx(name) {
    if (!canPlaySfx()) return;
    var fn = SFX[name];
    if (typeof fn === 'function') {
      try {
        fn();
      } catch (e) {
        // Never break gameplay on audio error
      }
    }
  }

  function playItemDropSound(item) {
    if (!item) {
      playSfx('itemDropCloth');
      return;
    }
    if (item.category === 'relic') {
      playSfx('itemDropRelic');
    } else if (item.id === 'health_potion' || item.id === 'mana_potion') {
      playSfx('itemDropGlass');
    } else if (item.category === 'weapon' || item.category === 'shield' || item.id === 'chain_tunic') {
      playSfx('itemDropMetal');
    } else {
      playSfx('itemDropCloth');
    }
  }

  function playConsumableSound(item) {
    if (!item) {
      playSfx('consumeEat');
      return;
    }
    var tpl = DF.Inventory ? DF.Inventory.getTemplate(item) : null;
    if (tpl && (tpl.repairAll || tpl.repairOne)) {
      playSfx('consumeRepair');
    } else if (tpl && (tpl.thirst >= 8 && !tpl.hunger)) {
      playSfx('consumeDrink');
    } else {
      playSfx('consumeEat');
    }
  }

  // ===================== GAMEPLAY EVENT ROUTING =====================
  function setMusicMode(mode) {
    engine.desiredMode = mode || 'explore';
    if (!engine.unlocked) return;
    if (engine.currentMode !== engine.desiredMode) {
      // Scheduler handles the transition cleanly within <=55ms
      schedulerTick();
    }
  }

  // Inspect live game state to smoothly switch between explore/combat/death & torch crackle
  function syncGameState(state) {
    if (!state || !state.player) {
      engine.torchLit = false;
      setMusicMode('title');
      return;
    }

    engine.dungeonDepth = (state.dungeon && state.dungeon.depth) ? state.dungeon.depth : 1;

    // Check if player holds a lit torch
    var lit = false;
    if (state.inventory) {
      var hands = [state.inventory.rightHand, state.inventory.leftHand];
      for (var h = 0; h < hands.length; h++) {
        var it = hands[h];
        if (!it || (DF.Inventory && DF.Inventory.isBroken(it))) continue;
        var tpl = DF.Inventory ? DF.Inventory.getTemplate(it) : null;
        if (tpl && tpl.category === 'light') {
          lit = true;
          break;
        }
      }
    }
    engine.torchLit = lit;

    if (state.player.dead) {
      setMusicMode('death');
      return;
    }

    // Combat mode if any alive enemy is alerted
    var inCombat = false;
    if (state.dungeon && state.dungeon.enemies) {
      var enemies = state.dungeon.enemies;
      for (var i = 0; i < enemies.length; i++) {
        if (enemies[i] && enemies[i].hp > 0 && enemies[i].alerted) {
          inCombat = true;
          break;
        }
      }
    }

    setMusicMode(inCombat ? 'combat' : 'explore');
  }

  function findEnemyById(state, enemyId) {
    if (!state || !state.dungeon || !state.dungeon.enemies || !enemyId) return null;
    var arr = state.dungeon.enemies;
    for (var i = 0; i < arr.length; i++) {
      if (arr[i] && arr[i].id === enemyId) return arr[i];
    }
    return null;
  }

  function checkGearBreakWarning(state) {
    if (!state || !state.log) return;
    var len = state.log.length;
    if (len < engine.lastLogCount) engine.lastLogCount = 0;
    for (var i = engine.lastLogCount; i < len; i++) {
      var entry = state.log[i];
      if (entry && entry.type === 'danger' && entry.text && entry.text.indexOf('VAROITUS:') === 0) {
        setTimeout(function () { playSfx('gearBreak'); }, 90);
        break;
      }
    }
    engine.lastLogCount = len;
  }

  // Plays appropriate layered SFX for a played card result
  function handleCardResult(state, res) {
    if (!res) return;
    if (!res.ok) {
      playSfx('uiError');
      return;
    }

    playSfx('cardPlay');
    var cs = res.card;
    var events = res.events || [];
    var hadCrit = false;
    var hadEmber = false;
    var hadMagicProc = false;
    var hadLevelUp = false;
    var hadDash = false;
    var hadStepBack = false;
    var hadBonusDraw = false;
    var hadBattleCry = false;
    var hadRepair = false;
    var diedEnemy = null;

    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (ev.type === 'card_hit' && ev.crit) hadCrit = true;
      if (ev.type === 'ember_burst') hadEmber = true;
      if (ev.type === 'blood_chalice' || ev.type === 'bone_dice') hadMagicProc = true;
      if (ev.type === 'level_up') hadLevelUp = true;
      if (ev.type === 'player_dash') hadDash = true;
      if (ev.type === 'player_step_back') hadStepBack = true;
      if (ev.type === 'bonus_draw') hadBonusDraw = true;
      if (ev.type === 'battle_cry') hadBattleCry = true;
      if (ev.type === 'repair') hadRepair = true;
      if (ev.type === 'enemy_died') diedEnemy = findEnemyById(state, ev.enemyId);
    }

    if (hadDash) {
      playSfx('footstep');
    }

    // Primary card action sound
    if (cs.selfDmg > 0) {
      playSfx('bloodSacrifice');
    } else if (cs.cardId === 'hiekan_heitto') {
      playSfx('sandThrow');
    } else if (cs.dmg > 0) {
      var hitCount = Math.max(1, Math.min(4, cs.hits || 1));
      var baseSfx = cs.damageType === 'fire' ? 'fireball'
        : (cs.damageType === 'frost' ? 'frostSpell'
          : (cs.damageType === 'arcane' ? 'arcaneBolt'
            : (cs.requires === 'bow' ? 'bowShot'
              : (cs.requires === 'shield' ? 'shieldBlock'
                : (hadCrit ? 'critHit' : 'swordSlash')))));
      for (var h = 0; h < hitCount; h++) {
        (function (delayMs, sfxName) {
          if (delayMs === 0) playSfx(sfxName);
          else setTimeout(function () { playSfx(sfxName); }, delayMs);
        })(h * 95 + (hadDash ? 65 : 0), baseSfx);
      }
    } else if (cs.pushToDist > 0) {
      playSfx('push');
    } else if (hadBattleCry) {
      playSfx('battleCry');
    } else if (hadRepair) {
      playSfx('consumeRepair');
      setTimeout(function () { playSfx('shieldBlock'); }, 120);
    } else if (cs.block > 0 && cs.heal > 0) {
      playSfx('heal');
      setTimeout(function () { playSfx('shieldBlock'); }, 80);
    } else if (cs.block > 0) {
      playSfx('shieldBlock');
    } else if (cs.heal > 0) {
      playSfx('heal');
    } else if (cs.gainMana > 0 || cs.spellBoost || cs.lightTurns > 0) {
      playSfx('magicChime');
    } else if (cs.draw > 0) {
      playSfx('magicChime');
    }

    if (cs.draw > 0) {
      for (var dr = 0; dr < Math.min(4, cs.draw); dr++) {
        (function (dly) {
          setTimeout(function () { playSfx('cardPlay'); }, dly);
        })(90 + dr * 85);
      }
    }

    if (hadBonusDraw) {
      setTimeout(function () { playSfx('cardPlay'); }, 115);
    }

    if (hadStepBack) {
      setTimeout(function () { playSfx('footstep'); }, 110);
    }

    if (hadEmber) {
      setTimeout(function () { playSfx('fireball'); }, 110);
    }
    if (hadMagicProc) {
      setTimeout(function () { playSfx('magicChime'); }, 140);
    }
    if (diedEnemy) {
      var dieSfx = diedEnemy.templateId === 'skeleton' ? 'enemyDieSkeleton'
        : ((diedEnemy.templateId === 'spider' || diedEnemy.templateId === 'mini_spider') ? 'enemyDieSpider'
          : (diedEnemy.templateId === 'ghost' ? 'enemyDieGhost'
            : (diedEnemy.templateId === 'boss_minotaur' ? 'enemyDieBoss' : 'enemyDieOrc')));
      setTimeout(function () { playSfx(dieSfx); }, 130);
    }
    var cardEvs = (res && res.events) ? res.events : [];
    for (var bci = 0; bci < cardEvs.length; bci++) {
      if (cardEvs[bci].type === 'boss_phase2') {
        setTimeout(function () { playSfx('bossPhase2'); }, 150);
      }
    }
    if (hadLevelUp) {
      setTimeout(function () { playSfx('levelUp'); }, 260);
    }

    checkGearBreakWarning(state);
    syncGameState(state);
  }

  // Plays appropriate SFX for turn resolution events (enemy attacks, alerts, deaths, torches)
  function handleTurnResult(state, tr) {
    if (!tr) {
      syncGameState(state);
      return;
    }
    var events = tr.events || [];
    var alertedPlayed = false;
    var atkDelay = 0;

    for (var i = 0; i < events.length; i++) {
      (function (ev) {
        if (ev.type === 'torch_out') {
          playSfx('torchOut');
        } else if (ev.type === 'enemy_alerted' && !alertedPlayed) {
          alertedPlayed = true;
          var eAlert = findEnemyById(state, ev.enemyId);
          var alertSfx = (eAlert && eAlert.templateId === 'skeleton') ? 'enemyAlertSkeleton'
            : ((eAlert && (eAlert.templateId === 'spider' || eAlert.templateId === 'mini_spider')) ? 'enemyAlertSpider'
              : ((eAlert && (eAlert.templateId === 'ghost' || eAlert.templateId === 'dark_wizard')) ? 'enemyAlertGhost'
                : ((eAlert && eAlert.templateId === 'boss_minotaur') ? 'enemyAlertBoss' : 'enemyAlertOrc')));
          setTimeout(function () { playSfx(alertSfx); }, 60);
        } else if (ev.type === 'minotaur_charge') {
          setTimeout(function () { playSfx('minotaurCharge'); }, 80);
        } else if (ev.type === 'minotaur_crash') {
          setTimeout(function () { playSfx('minotaurCrash'); }, 90);
        } else if (ev.type === 'boss_phase2') {
          setTimeout(function () { playSfx('bossPhase2'); }, 140);
        } else if (ev.type === 'spider_spawn') {
          setTimeout(function () { playSfx('spiderSpawn'); }, 80);
        } else if (ev.type === 'mana_drain' || ev.type === 'mana_curse') {
          setTimeout(function () { playSfx('manaDrain'); }, 110);
        } else if (ev.type === 'wizard_push') {
          setTimeout(function () { playSfx('frostSpell'); }, 90);
        } else if (ev.type === 'poison_dmg' || ev.type === 'player_poisoned') {
          setTimeout(function () { playSfx('poisonTick'); }, 90);
        } else if (ev.type === 'enemy_defend') {
          setTimeout(function () { playSfx('shieldBlock'); }, 70);
        } else if (ev.type === 'enemy_attack') {
          var eAtk = findEnemyById(state, ev.enemyId);
          var isRanged = eAtk && (eAtk.attackRange || 1) > 1;
          var isWizardAtk = !!(eAtk && eAtk.isWizard);
          var dly = atkDelay;
          atkDelay += 130;
          setTimeout(function () {
            if (isWizardAtk) playSfx('fireball');
            else if (isRanged) playSfx('bowShot');
            if (ev.dmg > 0) {
              setTimeout(function () { playSfx('enemyHitPlayer'); }, isRanged ? 75 : 0);
            } else if (ev.blocked) {
              setTimeout(function () { playSfx('enemyBlocked'); }, isRanged ? 75 : 0);
            }
          }, dly);
        } else if (ev.type === 'reflect') {
          setTimeout(function () { playSfx('magicChime'); }, 120);
        } else if (ev.type === 'enemy_died') {
          var eDie = findEnemyById(state, ev.enemyId);
          var dieSfxT = (eDie && eDie.templateId === 'skeleton') ? 'enemyDieSkeleton'
            : ((eDie && (eDie.templateId === 'spider' || eDie.templateId === 'mini_spider')) ? 'enemyDieSpider'
              : ((eDie && eDie.templateId === 'ghost') ? 'enemyDieGhost'
                : ((eDie && eDie.templateId === 'boss_minotaur') ? 'enemyDieBoss' : 'enemyDieOrc')));
          setTimeout(function () { playSfx(dieSfxT); }, 180);
        } else if (ev.type === 'level_up') {
          setTimeout(function () { playSfx('levelUp'); }, 280);
        } else if (ev.type === 'player_died') {
          setTimeout(function () { playSfx('playerDie'); }, 120);
        } else if (ev.type === 'survival_dmg') {
          playSfx('enemyHitPlayer');
        }
      })(events[i]);
    }

    checkGearBreakWarning(state);
    syncGameState(state);
  }

  // ===================== VOLUME / MUTE CONTROLS & UI =====================
  function toggleMute() {
    unlock();
    engine.muted = !engine.muted;
    applyVolumes();
    saveSettings();
    updateUiElements();
    if (!engine.muted) {
      playSfx('uiClick');
    }
    return engine.muted;
  }

  function setMusicVolume(val) {
    unlock();
    engine.musicVol = clamp(Number(val), 0, 1);
    if (engine.musicVol > 0 && engine.muted) engine.muted = false;
    applyVolumes();
    saveSettings();
    updateUiElements();
  }

  function setSfxVolume(val) {
    unlock();
    engine.sfxVol = clamp(Number(val), 0, 1);
    if (engine.sfxVol > 0 && engine.muted) engine.muted = false;
    applyVolumes();
    saveSettings();
    updateUiElements();
  }

  function updateUiElements() {
    var menuBtns = document.querySelectorAll('.js-audio-menu-btn');
    for (var k = 0; k < menuBtns.length; k++) {
      var mb = menuBtns[k];
      if (engine.muted) {
        mb.textContent = '♪ POIS';
        mb.classList.add('audio-muted');
      } else {
        mb.textContent = '♪ Ääni';
        mb.classList.remove('audio-muted');
      }
    }

    var btns = document.querySelectorAll('.js-audio-toggle-btn');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      if (engine.muted) {
        b.textContent = '[M] Ääni: POIS';
        b.classList.add('audio-muted');
      } else {
        b.textContent = '[M] Ääni: PÄÄLLÄ';
        b.classList.remove('audio-muted');
      }
    }

    var mSliders = document.querySelectorAll('.js-audio-music-vol');
    for (var m = 0; m < mSliders.length; m++) {
      mSliders[m].value = Math.round(engine.musicVol * 100);
    }
    var sSliders = document.querySelectorAll('.js-audio-sfx-vol');
    for (var s = 0; s < sSliders.length; s++) {
      sSliders[s].value = Math.round(engine.sfxVol * 100);
    }
    var mVals = document.querySelectorAll('.js-audio-music-lbl');
    for (var mv = 0; mv < mVals.length; mv++) {
      mVals[mv].textContent = Math.round(engine.musicVol * 100) + '%';
    }
    var sVals = document.querySelectorAll('.js-audio-sfx-lbl');
    for (var sv = 0; sv < sVals.length; sv++) {
      sVals[sv].textContent = Math.round(engine.sfxVol * 100) + '%';
    }
  }

  function bindUiControls() {
    if (engine.uiInitialized) return;
    engine.uiInitialized = true;

    // Unlock Web Audio on very first pointer or keyboard interaction anywhere
    var onFirstGesture = function () {
      unlock();
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    };
    window.addEventListener('pointerdown', onFirstGesture, true);
    window.addEventListener('keydown', onFirstGesture, true);

    // Pause cleanly if browser tab is hidden, resume when visible again
    document.addEventListener('visibilitychange', function () {
      if (!engine.ctx) return;
      if (document.hidden) {
        engine.ctx.suspend().catch(function () {});
      } else if (engine.unlocked) {
        engine.ctx.resume().catch(function () {});
      }
    });

    // Audio mixer toggle & sliders (both title screen & in-game HUD)
    var popovers = document.querySelectorAll('.audio-popover');
    var menuBtns = document.querySelectorAll('.js-audio-menu-btn');
    for (var i = 0; i < menuBtns.length; i++) {
      (function (btn) {
        btn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          unlock();
          playSfx('uiClick');
          var wrap = btn.closest('.audio-control-wrap');
          var pop = wrap ? wrap.querySelector('.audio-popover') : null;
          if (!pop) return;
          var wasHidden = pop.classList.contains('hidden');
          for (var p = 0; p < popovers.length; p++) popovers[p].classList.add('hidden');
          if (wasHidden) pop.classList.remove('hidden');
        });
      })(menuBtns[i]);
    }

    document.addEventListener('click', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('.audio-control-wrap')) return;
      for (var p = 0; p < popovers.length; p++) popovers[p].classList.add('hidden');
    });

    var toggleBtns = document.querySelectorAll('.js-audio-toggle-btn');
    for (var t = 0; t < toggleBtns.length; t++) {
      toggleBtns[t].addEventListener('click', function (ev) {
        ev.stopPropagation();
        toggleMute();
      });
    }

    var mSliders = document.querySelectorAll('.js-audio-music-vol');
    for (var m = 0; m < mSliders.length; m++) {
      mSliders[m].addEventListener('input', function (ev) {
        setMusicVolume(Number(ev.target.value) / 100);
      });
    }

    var sSliders = document.querySelectorAll('.js-audio-sfx-vol');
    for (var s = 0; s < sSliders.length; s++) {
      sSliders[s].addEventListener('input', function (ev) {
        setSfxVolume(Number(ev.target.value) / 100);
      });
      sSliders[s].addEventListener('change', function () {
        playSfx('uiClick');
      });
    }

    // Global 'M' key shortcut for quick mute toggle
    window.addEventListener('keydown', function (ev) {
      if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
      if (ev.key && ev.key.toLowerCase() === 'm' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        toggleMute();
      }
    });

    updateUiElements();
  }

  // Load saved volume settings immediately
  loadSettings();

  window.addEventListener('DOMContentLoaded', function () {
    bindUiControls();
  });

  DF.Audio = {
    unlock: unlock,
    play: playSfx,
    playItemDrop: playItemDropSound,
    playConsumable: playConsumableSound,
    setMusicMode: setMusicMode,
    syncGameState: syncGameState,
    handleCardResult: handleCardResult,
    handleTurnResult: handleTurnResult,
    toggleMute: toggleMute,
    setMusicVolume: setMusicVolume,
    setSfxVolume: setSfxVolume,
    isMuted: function () { return engine.muted; },
    getMode: function () { return engine.currentMode; }
  };

})(window.DF);
