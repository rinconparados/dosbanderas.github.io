/* CONFIGURACIÓN GLOBAL, ESTADO, RELOJ DE SERVIDOR Y SISTEMA DE AUDIO ESPACIAL */
const GAME_CONFIG = {
  worldHalf: 200,
  riverMinX: -12,
  riverMaxX: 12,
  bridgeMinZ: -10,
  bridgeMaxZ: 10,
  raftZ: 74,
  walkSpeed: 8.5,
  sprintSpeed: 15,
  carSpeed: 26,
  tankSpeed: 14.5,
  rodRentCost: 1500,
  netPlayerMs: 180,
  netHostMs: 500,
  gameEpochMs: 1735689600000,
  postTtlUserMs: 2 * 24 * 60 * 60 * 1000,
  postTtlSystemMs: 2 * 60 * 60 * 1000,
  policeGiveUpGameHours: 1.5,
  warIdleEndGameHours: 1.0,
  warCycleGameHours: 24.0,
  tollCost: 3500,
  houseTaxRate: 0.04,
  armyMaxHp: 450,
  armyRegenPerSec: 10,
  armyRegenDelayMs: 7000,
  cowStakeRadius: 3.0,
  taxiFareBase: 9000,
  taxiFarePerMeter: 140,
  hideDurationMs: 36000,
  govDonateCooldownMs: 120000,
  govDonateXP: 5,
  economy: {
    shop: { pan: 5500, agua: 4000, cafe: 7500, botiquin: 22000, pescado: 11000, cosecha: 8500, leche: 9500, carne: 13500 },
    hardware: { parlante: 48000, balde: 8500, cuerda: 9500, linterna: 11000, martillo: 19000, ganzua: 16000 },
    blackMarket: {
      cuchillo: 65000,
      pistola: 195000,
      municionPesada: 85000,
      antorcha: 140000,
      explosivo: 260000
    },
    vehicles: {
      carPrice: 145000,
      carSellRefund: 65000,
      tankMinLevel: 20,
      tankPrice: 1850000,
      tankBaseDamage: 14,
      tankDamagePerLevel: 2.2,
      tankRamBaseDamage: 10,
      tankRamPerLevel: 1.8
    },
    gym: {
      cost: 12000,
      cooldownMs: 25000,
      energyCost: 22,
      maxStrength: 45,
      hpPerStrength: 2
    },
    energyDrink: {
      boostEnergy: 45,
      boostSpeedMult: 1.25,
      boostDurationMs: 14000,
      crashThirst: 28,
      crashEnergyDrain: 18
    },
    houses: {
      levels: {
        1: { name: "Base", maxHp: 320, defense: 0.12, roofTurret: false, alarm: false, vaultSlots: 4, upgradeCost: 0, rent: 12000 },
        2: { name: "2.º Piso", maxHp: 850, defense: 0.32, roofTurret: false, alarm: false, vaultSlots: 8, upgradeCost: 280000, rent: 24000 },
        3: { name: "Búnker + Alarma", maxHp: 2200, defense: 0.58, roofTurret: true, alarm: true, vaultSlots: 14, upgradeCost: 620000, rent: 42000 }
      },
      turretRange: 26,
      turretDamage: 16,
      turretCooldownMs: 1300,
      burnDurationMs: 45000,
      govRepairCost: 45000
    }
  },
  audio: {
    shotSrc: "shot.mp3",
    hornSrc: "horn.mp3",
    sirenSrc: "siren.mp3",
    hornCooldownMs: 320
  }
};

const RADIO_STATIONS = [
  { id: 0, name: "Reggaetón", src: "reggaeton.mp3", offsets: [0, 28, 64, 102, 145], bpm: 96, base: [130.81, 146.83, 164.81, 196.0], wave: "square" },
  { id: 1, name: "Salsa", src: "salsa.mp3", offsets: [0, 35, 78, 118, 160], bpm: 112, base: [196.0, 220.0, 246.94, 261.63], wave: "square" },
  { id: 2, name: "Laura", src: "laura.mp3", offsets: [0, 24, 58, 96, 134], bpm: 100, base: [146.83, 174.61, 196.0, 220.0], wave: "triangle" }
];

const DAILY_OBJECTIVES = [
  { id: "work", label: "Completa 3 labores", target: 3, rewardMoney: 18000, rewardXP: 45 },
  { id: "sell", label: "Vende 5 productos", target: 5, rewardMoney: 15000, rewardXP: 45 },
  { id: "train", label: "Entrena en el gimnasio", target: 1, rewardMoney: 12000, rewardXP: 50 },
  { id: "flag", label: "Reclama la bandera del puente", target: 1, rewardMoney: 16000, rewardXP: 40 }
];

const SHORT_MISSIONS = [
  {
    id: "delivery",
    label: "Entrega pesada inter-barrio",
    destX: 47, destZ: -69, altX: -47, altZ: -69,
    minDistance: 65,
    stayMs: 3500,
    dailyLimit: 3,
    requiresBag: { cosecha: 1 },
    consumeBag: { cosecha: 1 },
    rewardMoney: 34000, rewardXP: 55, emoji: "📦"
  },
  {
    id: "smuggle",
    label: "Contrabando en balsa (carga + cruce)",
    destX: 0, destZ: 74,
    minDistance: 45,
    stayMs: 6500,
    dailyLimit: 2,
    requiresBag: { cosecha: 2 },
    consumeBag: { cosecha: 1 },
    rewardMoney: 48000, rewardXP: 75, emoji: "🛶"
  },
  {
    id: "escort",
    label: "Asegurar puente bajo fuego",
    destX: 0, destZ: 0,
    minDistance: 35,
    stayMs: 8000,
    dailyLimit: 3,
    requiresBag: { botiquin: 1 },
    consumeBag: null,
    rewardMoney: 38000, rewardXP: 65, emoji: "🛡️"
  },
  {
    id: "fire",
    label: "Operativo hidráulico con balde",
    destX: 47, destZ: -14.5, altX: -47, altZ: -14.5,
    minDistance: 45,
    stayMs: 4500,
    dailyLimit: 3,
    requiresBag: { baldeAgua: 1 },
    consumeBag: { baldeAgua: 1 },
    rewardMoney: 36000, rewardXP: 60, emoji: "🧯"
  }
];

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDc-GmTkCoDAN57dlM4fnlFStB-Y-vjIfs",
  authDomain: "dosbanderas-7032c.firebaseapp.com",
  databaseURL: "https://dosbanderas-7032c-default-rtdb.firebaseio.com",
  projectId: "dosbanderas-7032c",
  storageBucket: "dosbanderas-7032c.firebasestorage.app",
  messagingSenderId: "979436708668",
  appId: "1:979436708668:web:14345802b3937b9c113439",
  measurementId: "G-D2MME8X1L9"
};

let camDrag = false;
let lastCamX = 0;
let joy = { active: false, pointerId: null, x: 0, y: 0, originX: 0, originY: 0 };

const state = {
  started: false,
  dead: false,
  deathCause: "hospital",
  respawnEndAt: 0,
  sessionEarned: 0,
  sessionXP: 0,
  busyAction: null,
  playerId: null,
  isHost: false,
  hostId: null,
  serverTimeOffset: 0,
  activeMission: null,
  missionDailyCounts: { dayKey: "", counts: {} },
  taxiFare: null,
  worldEvent: null,
  allUsers: {},
  carHitPlayerCd: 0,
  miniGame: null,
  copHits: 0,
  lastCopHitAt: 0,
  armyHitCd: 0,
  bullsAngryUntil: 0,
  gpsTarget: null,
  trafficPhase: 0,
  flashlightOn: false,
  tiedCow: null,
  isRaining: false,
  lastPeriodKey: "",
  hidingSpotsUsedDay: {},
  activeHideSpotId: null,
  floatingTexts: [],
  turretCd: {},
  lastGovDonateAt: 0,
  lastRentClaimAt: 0,
  radioOn: false,
  radioStation: 0,
  radioJumpIndex: {},
  radioSyncStart: 0,
  wantedCity: null,
  wantedStartGameTime: 0,
  lastGymAt: 0,
  energyCrashAt: 0,
  energyBoostUntil: 0,
  lastTaxGameDay: -1,
  lastPresidentPostDay: -1,
  lastTollCrossedSide: null,
  war: {
    active: false,
    startedAtGameHours: 0,
    lastAttackGameHours: 0,
    nextWarGameHours: 24,
    bridgeBreachedBy: null,
    attackerFaction: null,
    flagLockedByPlayer: null,
    winnerFaction: null,
    lastTriggeredDay: 0
  },
  govFunds: { pueblo: 120000, orden: 120000 },
  burningHouses: {},
  otherAttackUntil: {},
  lastSentPos: { x: 0, z: 0, r: 0, chat: "", chatTs: 0, car: "", carColor: 0, carNeon: 0, carParked: 0, garageX: 0, garageZ: 0, garageRotY: 0, tank: 0, dog: 0, hid: 0, wnt: 0, spk: 0, rst: 0, rStart: 0 },
  remoteEntities: {
    cars: {},
    policeCars: {},
    policeBots: {},
    armyBots: {},
    npcs: {},
    cows: {},
    bulls: {},
    dogs: {},
    forestAnimals: {}
  },
  player: {
    user: "", name: "Jugador", gender: "hombre", faction: "pueblo",
    verified: false, isPolice: false,
    hp: 100, hunger: 100, thirst: 100, energy: 100,
    strength: 10, level: 1, xp: 0, power: 0, money: 25000,
    bag: {
      pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, carne: 0, hueso: 1,
      botiquin: 0, ganzua: 1, balde: 0, baldeAgua: 0, baldeLeche: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0,
      parlante: 0, pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0,
      municionPesada: 0, antorcha: 0, explosivo: 0
    },
    vault: { money: 0, items: {} },
    hasDog: false,
    equippedWeapon: null,
    rodUses: 0,
    ownedCar: null,
    garagedCar: null,
    stolenCar: null,
    ownedTank: null,
    inTank: false,
    children: [],
    contacts: [],
    dailyObjectives: null,
    wantedUntil: 0,
    hiddenUntil: 0,
    lastSeen: Date.now(),
    x: -36, z: 0, rotY: Math.PI / 2
  },
  inVehicle: null,
  myCarMesh: null,
  myTankMesh: null,
  sprinting: false,
  camMode: 0,
  bridgeFlag: "libre",
  houses: {},
  socialPosts: [],
  privateMessages: [],
  activeChatPeer: null,
  otherPlayers: {},
  chatBubbles: {},
  dayTime: 0.35,
  dayIndex: 0,
  nearbyTarget: null,
  shakeTime: 0,
  attackAnimTime: 0,
  attackMode: "punch"
};

function serverNow() {
  return Date.now() + (state.serverTimeOffset || 0);
}

function getGameClock() {
  const elapsedSec = Math.max(0, (serverNow() - GAME_CONFIG.gameEpochMs) / 1000);
  const totalGameHours = elapsedSec * 0.0018 * 24;
  return {
    totalGameHours,
    dayIndex: Math.floor(totalGameHours / 24),
    dayTime: (totalGameHours % 24) / 24
  };
}

const fmtCOP = (n) => "$" + Math.round(n || 0).toLocaleString("es-CO");
const cleanUser = (u) => (u || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
const r1 = (n) => Math.round((n || 0) * 10) / 10;

function getMaxHP() {
  const eco = GAME_CONFIG.economy.gym;
  const strBonus = Math.min(eco.maxStrength - 10, Math.max(0, state.player.strength - 10)) * eco.hpPerStrength;
  const lvlBonus = Math.max(0, (state.player.level || 1) - 1) * 4;
  return 100 + strBonus + lvlBonus;
}

function getTankDamage(level = state.player.level) {
  const t = GAME_CONFIG.economy.vehicles;
  const extraLvls = Math.max(0, (level || 1) - t.tankMinLevel);
  return Math.round(t.tankBaseDamage + extraLvls * t.tankDamagePerLevel);
}

function getTankRamDamage(level = state.player.level) {
  const t = GAME_CONFIG.economy.vehicles;
  const extraLvls = Math.max(0, (level || 1) - t.tankMinLevel);
  return Math.round(t.tankRamBaseDamage + extraLvls * t.tankRamPerLevel);
}

function getPayMultiplier() {
  let mult = 1;
  if (state.player.level >= 10) mult = 1.35;
  else if (state.player.level >= 8) mult = 1.20;
  if (state.bridgeFlag === state.player.faction) mult += 0.10;
  return mult;
}

function getMyOwnedHouseId() {
  const entry = Object.entries(state.houses || {}).find(([, h]) => h && h.owner === state.player.user);
  return entry ? entry[0] : null;
}

async function hashPass(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("2B_" + str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function showToast(msg, ms = 2800) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  container.appendChild(el);
  while (container.children.length > 3) {
    container.removeChild(container.firstChild);
  }
  setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, ms);
}

/* SISTEMA DE AUDIO ESPACIAL (disparo real, sirena, bocina sostenida y radio sincronizada) */
const SoundFX = {
  ctx: null,
  _step: 0,
  _lastBeat: 0,
  _audioEl: null,
  _activeSrc: null,
  _fallbackSynth: false,
  _sirenAudio: null,
  _sirenSynthOsc: null,
  _sirenSynthGain: null,
  _sirenSynthLfo: null,
  _hornAudio: null,
  _hornSynth: null,
  _hornGain: null,
  _honkPulseTimer: null,
  _shotAudio: null,
  _noiseBuffer: null,

  ensure() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    if (!this._noiseBuffer && this.ctx) {
      const length = Math.floor(this.ctx.sampleRate * 0.4);
      const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this._noiseBuffer = buf;
    }
  },

  volForDist(dist, maxDist = 45) {
    if (dist <= 2) return 1;
    if (dist >= maxDist) return 0;
    return Math.max(0, 1 - dist / maxDist);
  },

  play(freq = 520, dur = 0.08, type = "sine", vol = 1) {
    if (vol <= 0.02) return;
    try {
      this.ensure();
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.06 * Math.min(1, vol), this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start();
      o.stop(this.ctx.currentTime + dur);
    } catch (_) {}
  },

  coin(vol = 1) { this.play(880, 0.07, "triangle", vol); setTimeout(() => this.play(1180, 0.1, "triangle", vol), 60); },
  alert(vol = 1) { this.play(320, 0.18, "sawtooth", vol); setTimeout(() => this.play(220, 0.22, "sawtooth", vol), 160); },
  hit(vol = 1) { this.play(120, 0.22, "square", vol); },
  bark(vol = 1) { this.play(420, 0.07, "square", vol); setTimeout(() => this.play(340, 0.09, "square", vol), 90); },
  moo(vol = 1) { this.play(135, 0.38, "sawtooth", vol * 0.55); setTimeout(() => this.play(110, 0.25, "sawtooth", vol * 0.4), 180); },

  shot(vol = 1) {
    if (vol <= 0.02) return;
    const src = GAME_CONFIG.audio?.shotSrc;
    if (src) {
      try {
        if (!this._shotAudio) {
          this._shotAudio = new Audio(src);
          this._shotAudio.preload = "auto";
        }
        const clone = this._shotAudio.cloneNode();
        clone.volume = Math.min(1, Math.max(0.05, vol));
        clone.playbackRate = 0.96 + Math.random() * 0.08;
        clone.play().then(() => {}).catch(() => this._synthShot(vol));
        return;
      } catch (_) {}
    }
    this._synthShot(vol);
  },

  _synthShot(vol = 1) {
    try {
      this.ensure();
      const now = this.ctx.currentTime;
      const v = Math.min(1, vol);
      const punchOsc = this.ctx.createOscillator();
      const punchGain = this.ctx.createGain();
      punchOsc.type = "triangle";
      punchOsc.frequency.setValueAtTime(175 * (0.95 + Math.random() * 0.1), now);
      punchOsc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
      punchGain.gain.setValueAtTime(0.45 * v, now);
      punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      punchOsc.connect(punchGain);
      punchGain.connect(this.ctx.destination);
      punchOsc.start(now);
      punchOsc.stop(now + 0.17);
      if (this._noiseBuffer) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = this._noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(1350, now);
        filter.Q.value = 0.7;
        const nGain = this.ctx.createGain();
        nGain.gain.setValueAtTime(0.55 * v, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        noise.connect(filter);
        filter.connect(nGain);
        nGain.connect(this.ctx.destination);
        noise.start(now);
        noise.stop(now + 0.23);
      }
    } catch (_) {}
  },

  setHornHold(active, vol = 1) {
    if (!active) {
      if (this._hornAudio) {
        try { this._hornAudio.pause(); this._hornAudio.currentTime = 0; } catch (_) {}
      }
      if (this._hornGain && this.ctx) {
        try { this._hornGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.02); } catch (_) {}
      }
      return;
    }
    const v = Math.min(1, Math.max(0.05, vol));
    const src = GAME_CONFIG.audio?.hornSrc;
    if (src) {
      try {
        if (!this._hornAudio) {
          this._hornAudio = new Audio(src);
          this._hornAudio.loop = true;
          this._hornAudio.preload = "auto";
        }
        this._hornAudio.volume = v;
        if (this._hornAudio.paused) {
          this._hornAudio.play().catch(() => this._synthHornStart(v));
        }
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
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc1.type = "sawtooth";
        osc2.type = "square";
        osc1.frequency.value = 392;
        osc2.frequency.value = 493.88;
        filter.type = "lowpass";
        filter.frequency.value = 1450;
        gain.gain.value = 0.0001;
        osc1.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        osc1.start(now);
        osc2.start(now);
        this._hornSynth = [osc1, osc2];
        this._hornGain = gain;
      }
      this._hornGain.gain.setTargetAtTime(0.14 * vol, now, 0.02);
    } catch (_) {}
  },

  honk(vol = 1) {
    this.setHornHold(true, vol);
    clearTimeout(this._honkPulseTimer);
    this._honkPulseTimer = setTimeout(() => this.setHornHold(false), 260);
  },

  tickSiren(vol = 0) {
    if (vol <= 0.03) {
      if (this._sirenAudio && !this._sirenAudio.paused) this._sirenAudio.volume = 0;
      if (this._sirenSynthGain && this.ctx) {
        try { this._sirenSynthGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08); } catch (_) {}
      }
      return;
    }
    const v = Math.min(1, Math.max(0.04, vol));
    const src = GAME_CONFIG.audio?.sirenSrc;
    if (src) {
      try {
        if (!this._sirenAudio) {
          this._sirenAudio = new Audio(src);
          this._sirenAudio.loop = true;
          this._sirenAudio.preload = "auto";
        }
        this._sirenAudio.volume = v * 0.7;
        if (this._sirenAudio.paused) {
          this._sirenAudio.play().catch(() => this._synthSirenTick(v));
        }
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
        const osc = this.ctx.createOscillator();
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = 720;
        lfo.type = "sine";
        lfo.frequency.value = 0.45;
        lfoGain.gain.value = 240;
        gain.gain.value = 0.0001;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        lfo.start(now);
        this._sirenSynthOsc = osc;
        this._sirenSynthLfo = lfo;
        this._sirenSynthGain = gain;
      }
      this._sirenSynthGain.gain.setTargetAtTime(0.065 * vol, now, 0.08);
    } catch (_) {}
  },

  playRadioStation(stationIdx, jump = false, syncStartSec = null) {
    const st = RADIO_STATIONS[stationIdx % RADIO_STATIONS.length] || RADIO_STATIONS[0];
    if (!st.src) {
      this.stopRadioAudio();
      this._fallbackSynth = true;
      return;
    }
    if (!this._audioEl) {
      this._audioEl = new Audio();
      this._audioEl.loop = true;
      this._audioEl.preload = "metadata";
      this._audioEl.addEventListener("error", () => {
        this._fallbackSynth = true;
      });
    }

    const isLaura = st.src.toLowerCase() === "laura.mp3" || st.id === 2;
    const tapMap = state.radioJumpIndex || (state.radioJumpIndex = {});
    const isSameStation = this._activeSrc === st.src;

    let mode = 1;
    if (isLaura) {
      tapMap[st.id] = 1;
      mode = 1;
    } else if (jump) {
      if (!isSameStation) tapMap[st.id] = 1;
      else tapMap[st.id] = ((tapMap[st.id] || 0) % 3) + 1;
      mode = tapMap[st.id];
    } else {
      mode = 1;
      tapMap[st.id] = 1;
    }

    const applySeekAndPlay = () => {
      try {
        if (typeof syncStartSec === "number") {
          const dur = this._audioEl.duration;
          this._audioEl.currentTime = (Number.isFinite(dur) && dur > 10)
            ? syncStartSec % Math.max(1, dur - 5)
            : syncStartSec;
          state.radioSyncStart = this._audioEl.currentTime;
        } else if (!isLaura && mode === 2 && Number.isFinite(this._audioEl.duration) && this._audioEl.duration > 10) {
          const minT = this._audioEl.duration * 0.15;
          const maxT = this._audioEl.duration * 0.80;
          const randT = minT + Math.random() * (maxT - minT);
          this._audioEl.currentTime = randT;
          state.radioSyncStart = Math.round(randT);
        } else {
          this._audioEl.currentTime = 0;
          state.radioSyncStart = 0;
        }
      } catch (_) {}

      this._audioEl.play().then(() => {
        this._fallbackSynth = false;
      }).catch(() => {
        this._fallbackSynth = true;
      });
    };

    if (!isSameStation) {
      this._activeSrc = st.src;
      this._audioEl.src = st.src;
      this._audioEl.load();
      this._audioEl.addEventListener("loadedmetadata", applySeekAndPlay, { once: true });
    } else {
      applySeekAndPlay();
    }
  },

  stopRadioAudio() {
    if (this._audioEl) {
      try { this._audioEl.pause(); } catch (_) {}
    }
    this._fallbackSynth = false;
  },

  tickRadio(stationIdx, vol = 1, syncStartSec = null) {
    if (vol <= 0.03) {
      if (this._audioEl && !this._audioEl.paused) this._audioEl.volume = 0;
      return;
    }
    const st = RADIO_STATIONS[stationIdx % RADIO_STATIONS.length] || RADIO_STATIONS[0];
    if (st.src && (!this._audioEl || this._activeSrc !== st.src)) {
      this.playRadioStation(stationIdx, false, syncStartSec);
    }
    if (st.src && this._audioEl && !this._fallbackSynth) {
      if (this._activeSrc !== st.src) {
        this.playRadioStation(stationIdx, false, syncStartSec);
      }
      this._audioEl.volume = Math.min(1, Math.max(0.05, vol * 0.85));
      if (this._audioEl.paused) {
        this._audioEl.play().catch(() => { this._fallbackSynth = true; });
      }
      return;
    }
    const now = performance.now();
    const beatMs = (60000 / st.bpm) / 2;
    if (now - this._lastBeat < beatMs) return;
    this._lastBeat = now;
    const freq = st.base[this._step % st.base.length];
    this._step++;
    this.play(freq, 0.12, st.wave, vol * 0.45);
  }
};
