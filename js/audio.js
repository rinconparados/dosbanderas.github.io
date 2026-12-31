const SoundFX = {
  ctx: null, _step: 0, _lastBeat: 0, _audioEl: null, _activeSrc: null, _fallbackSynth: false,
  _sirenAudio: null, _sirenSynthOsc: null, _sirenSynthGain: null, _sirenSynthLfo: null,
  _hornAudio: null, _hornSynth: null, _hornGain: null, _honkPulseTimer: null,
  _shotAudio: null, _noiseBuffer: null,

  ensure() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    if (!this._noiseBuffer && this.ctx) {
      const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.4), this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this._noiseBuffer = buf;
    }
  },
  volForDist(dist, maxDist = 45) { return dist <= 2 ? 1 : (dist >= maxDist ? 0 : Math.max(0, 1 - dist / maxDist)); },
  play(freq = 520, dur = 0.08, type = "sine", vol = 1) {
    if (vol <= 0.02) return;
    try {
      this.ensure();
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0.06 * Math.min(1, vol), this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g); g.connect(this.ctx.destination); o.start(); o.stop(this.ctx.currentTime + dur);
    } catch (_) {}
  },
  coin(vol = 1) { this.play(880, 0.07, "triangle", vol); setTimeout(() => this.play(1180, 0.1, "triangle", vol), 60); },
  alert(vol = 1) { this.play(320, 0.18, "sawtooth", vol); setTimeout(() => this.play(220, 0.22, "sawtooth", vol), 160); },
  hit(vol = 1) { this.play(120, 0.22, "square", vol); },
  bark(vol = 1) { this.play(420, 0.07, "square", vol); setTimeout(() => this.play(340, 0.09, "square", vol), 90); },
  shot(vol = 1) {
    if (vol <= 0.02) return;
    if (GAME_CONFIG.audio?.shotSrc) {
      try {
        if (!this._shotAudio) { this._shotAudio = new Audio(GAME_CONFIG.audio.shotSrc); this._shotAudio.preload = "auto"; }
        const clone = this._shotAudio.cloneNode();
        clone.volume = Math.min(1, Math.max(0.05, vol));
        clone.playbackRate = 0.96 + Math.random() * 0.08;
        clone.play().catch(() => this._synthShot(vol));
        return;
      } catch (_) {}
    }
    this._synthShot(vol);
  },
  _synthShot(vol = 1) {
    try {
      this.ensure();
      const now = this.ctx.currentTime, v = Math.min(1, vol);
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = "triangle"; o.frequency.setValueAtTime(175, now); o.frequency.exponentialRampToValueAtTime(38, now + 0.14);
      g.gain.setValueAtTime(0.45 * v, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      o.connect(g); g.connect(this.ctx.destination); o.start(now); o.stop(now + 0.17);
    } catch (_) {}
  },
  setHornHold(active, vol = 1) {
    if (!active) {
      if (this._hornAudio) try { this._hornAudio.pause(); this._hornAudio.currentTime = 0; } catch (_) {}
      if (this._hornGain && this.ctx) try { this._hornGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.02); } catch (_) {}
      return;
    }
    const v = Math.min(1, Math.max(0.05, vol));
    if (GAME_CONFIG.audio?.hornSrc) {
      try {
        if (!this._hornAudio) { this._hornAudio = new Audio(GAME_CONFIG.audio.hornSrc); this._hornAudio.loop = true; }
        this._hornAudio.volume = v;
        if (this._hornAudio.paused) this._hornAudio.play().catch(() => this._synthHornStart(v));
        return;
      } catch (_) {}
    }
    this._synthHornStart(v);
  },
  _synthHornStart(vol = 1) {
    try {
      this.ensure();
      const now = this.ctx.currentTime;
      if (!this._hornSynth) {
        const o1 = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.ctx.createGain();
        o1.type = "sawtooth"; o2.type = "square"; o1.frequency.value = 392; o2.frequency.value = 493.88; g.gain.value = 0.0001;
        o1.connect(g); o2.connect(g); g.connect(this.ctx.destination); o1.start(now); o2.start(now);
        this._hornSynth = [o1, o2]; this._hornGain = g;
      }
      this._hornGain.gain.setTargetAtTime(0.14 * vol, now, 0.02);
    } catch (_) {}
  },
  honk(vol = 1) { this.setHornHold(true, vol); clearTimeout(this._honkPulseTimer); this._honkPulseTimer = setTimeout(() => this.setHornHold(false), 260); },
  tickSiren(vol = 0) {
    if (vol <= 0.03) {
      if (this._sirenAudio && !this._sirenAudio.paused) this._sirenAudio.volume = 0;
      if (this._sirenSynthGain && this.ctx) try { this._sirenSynthGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08); } catch (_) {}
      return;
    }
    const v = Math.min(1, Math.max(0.04, vol));
    if (GAME_CONFIG.audio?.sirenSrc) {
      try {
        if (!this._sirenAudio) { this._sirenAudio = new Audio(GAME_CONFIG.audio.sirenSrc); this._sirenAudio.loop = true; }
        this._sirenAudio.volume = v * 0.7;
        if (this._sirenAudio.paused) this._sirenAudio.play().catch(() => this._synthSirenTick(v));
        return;
      } catch (_) {}
    }
    this._synthSirenTick(v);
  },
  _synthSirenTick(vol = 0.5) {
    try {
      this.ensure();
      const now = this.ctx.currentTime;
      if (!this._sirenSynthOsc) {
        const osc = this.ctx.createOscillator(), lfo = this.ctx.createOscillator(), lfoGain = this.ctx.createGain(), gain = this.ctx.createGain();
        osc.type = "sine"; osc.frequency.value = 720; lfo.type = "sine"; lfo.frequency.value = 0.45; lfoGain.gain.value = 240; gain.gain.value = 0.0001;
        lfo.connect(lfoGain); lfoGain.connect(osc.frequency); osc.connect(gain); gain.connect(this.ctx.destination);
        osc.start(now); lfo.start(now);
        this._sirenSynthOsc = osc; this._sirenSynthLfo = lfo; this._sirenSynthGain = gain;
      }
      this._sirenSynthGain.gain.setTargetAtTime(0.065 * vol, now, 0.08);
    } catch (_) {}
  },
  playRadioStation(stationIdx, jump = false, syncStartSec = null) {
    const st = RADIO_STATIONS[stationIdx % RADIO_STATIONS.length] || RADIO_STATIONS[0];
    if (!st.src) { this.stopRadioAudio(); this._fallbackSynth = true; return; }
    if (!this._audioEl) {
      this._audioEl = new Audio(); this._audioEl.loop = true; this._audioEl.preload = "metadata";
      this._audioEl.addEventListener("error", () => { this._fallbackSynth = true; });
    }
    const isSame = this._activeSrc === st.src;
    const applySeek = () => {
      try {
        if (typeof syncStartSec === "number") {
          const dur = this._audioEl.duration;
          this._audioEl.currentTime = (Number.isFinite(dur) && dur > 10) ? syncStartSec % Math.max(1, dur - 5) : syncStartSec;
        } else if (jump && isSame && Number.isFinite(this._audioEl.duration) && this._audioEl.duration > 10) {
          this._audioEl.currentTime = this._audioEl.duration * (0.15 + Math.random() * 0.65);
        } else this._audioEl.currentTime = 0;
        state.radioSyncStart = Math.round(this._audioEl.currentTime || 0);
      } catch (_) {}
      this._audioEl.play().then(() => { this._fallbackSynth = false; }).catch(() => { this._fallbackSynth = true; });
    };
    if (!isSame) {
      this._activeSrc = st.src; this._audioEl.src = st.src; this._audioEl.load();
      this._audioEl.addEventListener("loadedmetadata", applySeek, { once: true });
    } else applySeek();
  },
  stopRadioAudio() { if (this._audioEl) try { this._audioEl.pause(); } catch (_) {} this._fallbackSynth = false; },
  tickRadio(stationIdx, vol = 1, syncStartSec = null) {
    if (vol <= 0.03) { if (this._audioEl && !this._audioEl.paused) this._audioEl.volume = 0; return; }
    const st = RADIO_STATIONS[stationIdx % RADIO_STATIONS.length] || RADIO_STATIONS[0];
    if (st.src && this._audioEl && !this._fallbackSynth) {
      if (this._activeSrc !== st.src) this.playRadioStation(stationIdx, false, syncStartSec);
      this._audioEl.volume = Math.min(1, Math.max(0.05, vol * 0.85));
      if (this._audioEl.paused) this._audioEl.play().catch(() => { this._fallbackSynth = true; });
      return;
    }
    const now = performance.now();
    if (now - this._lastBeat < (60000 / st.bpm) / 2) return;
    this._lastBeat = now;
    this.play(st.base[this._step++ % st.base.length], 0.12, st.wave, vol * 0.45);
  }
};
