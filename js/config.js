/* CONFIGURACIÓN, AUDIO REALISTA (DISPARO, PITO, MUGIDO, LADRIDO) Y RADIO MP3 CON SALTO DE TIEMPO */
const FIREBASE_CONFIG = {
  apiKey: "TU_API_KEY",
  authDomain: "dos-banderas.firebaseapp.com",
  databaseURL: "https://dos-banderas-default-rtdb.firebaseio.com",
  projectId: "dos-banderas",
  storageBucket: "dos-banderas.appspot.com",
  messagingSenderId: "TU_SENDER_ID",
  appId: "TU_APP_ID"
};

const GAME_CONFIG = {
  worldHalf: 220,
  riverMinX: -12,
  riverMaxX: 12,
  walkSpeed: 10,
  sprintSpeed: 14,
  carSpeed: 28,
  netPlayerMs: 85,
  netHostMs: 120,
  rodRentCost: 500,
  policeGiveUpGameHours: 1.5
};

const RADIO_STATIONS = [
  { id: 0, name: "Reggaetón", file: "reggaeton.mp3?v=2" },
  { id: 1, name: "Salsa", file: "salsa.mp3?v=2" }
];

const state = {
  started: false,
  dead: false,
  deathCause: "hospital",
  playerId: null,
  isHost: false,
  busyAction: null,
  miniGame: null,
  inVehicle: null,
  myCarMesh: null,
  tiedCow: null,
  sprinting: false,
  camMode: 0,
  nearbyTarget: null,
  gpsTarget: null,
  radioOn: false,
  radioStation: 0,
  flashlightOn: false,
  isRaining: false,
  dayTime: 0.45,
  dayIndex: 0,
  lastPeriodKey: "",
  hidingSpotsUsed: {},
  trafficPhase: 0,
  serverOffset: 0,
  attackAnimTime: 0,
  armyHitCd: 0,
  bullsAngryUntil: 0,
  copHits: 0,
  wantedCity: null,
  wantedStartGameTime: 0,
  worldEvent: null,
  activeChatPeer: null,
  socialPosts: [],
  chatBubbles: {},
  otherPlayers: {},
  houses: {},
  remoteEntities: { cars: {}, policeCars: {}, policeBots: {}, npcs: {}, cows: {}, bulls: {}, dogs: {} },
  player: {
    user: "", name: "Jugador", gender: "hombre", faction: "pueblo",
    verified: false, isPolice: false,
    hp: 100, hunger: 100, thirst: 100, energy: 100,
    strength: 10, level: 1, xp: 0, power: 0, money: 15000,
    bag: {
      pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 1, botiquin: 0,
      ganzua: 1, balde: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0, parlante: 0,
      pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0
    },
    hasDog: false, equippedWeapon: null, rodUses: 0, ownedCar: null, garagedCar: null,
    children: [], contacts: [], wantedUntil: 0, hiddenUntil: 0,
    lastSeen: Date.now(), x: -38, z: 0, rotY: Math.PI / 2
  }
};

const joy = { active: false, pointerId: null, originX: 0, originY: 0, x: 0, y: 0 };
let camDrag = false, lastCamX = 0;

function serverNow() { return Date.now() + (state.serverOffset || 0); }
function cleanUser(s) { return (s || "").toLowerCase().replace(/[^a-z0-9_]/g, ""); }
function fmtCOP(n) { return "$" + Math.round(n || 0).toLocaleString("es-CO"); }
function r1(n) { return Math.round((n || 0) * 10) / 10; }
function getMaxHP() { return 100 + Math.max(0, (state.player.level || 1) - 1) * 5; }
function getPayMultiplier() { return 1 + Math.max(0, (state.player.level || 1) - 1) * 0.04; }
function getMyOwnedHouseId() {
  const hit = Object.entries(state.houses).find(([, h]) => h && h.owner === state.player.user);
  return hit ? hit[0] : null;
}

async function hashPass(pass) {
  const buf = new TextEncoder().encode("db3d_" + pass);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function showToast(msg) {
  const box = document.getElementById("toast-box");
  if (!box) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

const SoundFX = {
  ctx: null,
  radioAudio: null,
  activeStationId: -1,
  lastJumpMs: 0,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
  },
  volForDist(dist, maxDist = 45) {
    if (dist >= maxDist) return 0;
    return Math.pow(1 - dist / maxDist, 1.4);
  },
  play(freq = 440, dur = 0.08, type = "sine", vol = 0.08) {
    try {
      this.ensure();
      if (!this.ctx || vol <= 0.004) return;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(); o.stop(this.ctx.currentTime + dur);
    } catch (_) {}
  },
  coin() { this.play(880, 0.08, "triangle", 0.09); setTimeout(() => this.play(1174, 0.12, "triangle", 0.09), 70); },
  hit() { this.play(120, 0.09, "square", 0.11); },
  alert() { this.play(680, 0.14, "sawtooth", 0.08); setTimeout(() => this.play(520, 0.16, "sawtooth", 0.08), 160); },
  // Disparo realista con ruido filtrado + golpe grave
  shot(vol = 1) {
    try {
      this.ensure();
      if (!this.ctx || vol <= 0.02) return;
      const t = this.ctx.currentTime;
      const bufSize = Math.floor(this.ctx.sampleRate * 0.22);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.18));
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass"; filter.frequency.value = 1100; filter.Q.value = 0.8;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.32 * vol, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      noise.connect(filter); filter.connect(ng); ng.connect(this.ctx.destination);
      noise.start(t);

      const osc = this.ctx.createOscillator(), og = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(190, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      og.gain.setValueAtTime(0.28 * vol, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(og); og.connect(this.ctx.destination);
      osc.start(t); osc.stop(t + 0.14);
    } catch (_) {}
  },
  honk(vol = 1) {
    if (vol <= 0.02) return;
    this.play(392, 0.22, "sawtooth", 0.07 * vol);
    this.play(494, 0.22, "sawtooth", 0.06 * vol);
  },
  moo(vol = 1) {
    try {
      this.ensure();
      if (!this.ctx || vol <= 0.02) return;
      const t = this.ctx.currentTime;
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(145, t);
      o.frequency.linearRampToValueAtTime(102, t + 0.65);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.07 * vol, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(t); o.stop(t + 0.74);
    } catch (_) {}
  },
  bark(vol = 1) {
    if (vol <= 0.02) return;
    this.play(340, 0.07, "square", 0.07 * vol);
    setTimeout(() => this.play(260, 0.09, "square", 0.06 * vol), 90);
  },
  // Radio MP3 con salto aleatorio y reporte de error
  ensureRadioAudio() {
    if (!this.radioAudio) {
      this.radioAudio = new Audio();
      this.radioAudio.loop = true;
      this.radioAudio.preload = "auto";
      this.radioAudio.onerror = () => {
        const st = RADIO_STATIONS[this.activeStationId];
        showToast(`⚠️ No cargó ${st ? st.file : "el audio"}. Revisa nombre o peso en GitHub.`);
      };
    }
    return this.radioAudio;
  },
  jumpRadioStation(stationId) {
    const st = RADIO_STATIONS[stationId] || RADIO_STATIONS[0];
    const audio = this.ensureRadioAudio();
    const sameStation = this.activeStationId === st.id;
    this.activeStationId = st.id;

    const doJump = () => {
      if (audio.duration && isFinite(audio.duration) && audio.duration > 10) {
        audio.currentTime = Math.random() * (audio.duration - 8);
      } else {
        audio.currentTime = Math.random() * 180;
      }
      audio.play().catch(() => {});
    };

    if (!sameStation || !audio.src.includes(st.file)) {
      audio.src = st.file;
      audio.onloadedmetadata = doJump;
      audio.load();
    } else {
      doJump();
    }
    this.lastJumpMs = Date.now();
  },
  tickRadio(stationId, vol = 0.8) {
    const st = RADIO_STATIONS[stationId] || RADIO_STATIONS[0];
    const audio = this.ensureRadioAudio();
    audio.volume = Math.max(0, Math.min(1, vol));
    if (this.activeStationId !== st.id || !audio.src.includes(st.file)) {
      this.jumpRadioStation(st.id);
    } else if (audio.paused) {
      audio.play().catch(() => {});
    }
  },
  stopRadio() {
    if (this.radioAudio && !this.radioAudio.paused) this.radioAudio.pause();
  }
};
