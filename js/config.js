/* CONFIGURACIÓN GLOBAL, ESTADO, RELOJ DE SERVIDOR Y SISTEMA DE AUDIO ESPACIAL + RADIO MP3 */
const GAME_CONFIG = {
  worldHalf: 200,                            // Mapa 400 x 400
  riverMinX: -12,
  riverMaxX: 12,
  bridgeMinZ: -10,
  bridgeMaxZ: 10,
  raftZ: 74,
  walkSpeed: 8.5,
  sprintSpeed: 15,
  carSpeed: 26,
  rodRentCost: 500,
  netPlayerMs: 100,                          // Envío rápido de posición (10/seg)
  netHostMs: 140,                            // Host sincroniza entidades en vivo
  postTtlUserMs: 2 * 24 * 60 * 60 * 1000,    // 2 días
  postTtlSystemMs: 2 * 60 * 60 * 1000,       // 2 horas
  policeGiveUpGameHours: 1.5                 // Hora y media DEL JUEGO sin atraparte
};

const RADIO_STATIONS = [
  { id: 0, name: "Reggaetón", file: "reggaeton.mp3", bpm: 96, base: [130.81, 146.83, 164.81, 196.0], wave: "sawtooth" },
  { id: 1, name: "Salsa", file: "salsa.mp3", bpm: 112, base: [196.0, 220.0, 246.94, 261.63], wave: "square" }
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
  busyAction: null,
  playerId: null,
  isHost: false,
  hostId: null,
  serverTimeOffset: 0,
  activeMission: null,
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
  hidingSpotsUsed: {},
  radioOn: false,
  radioStation: 0,
  wantedCity: null,
  wantedStartGameTime: 0,
  lastSentPos: { x: 0, z: 0, r: 0, chat: "", car: "", dog: 0, hid: 0, wnt: 0, spk: 0, rst: 0 },
  remoteEntities: {
    cars: {},
    policeCars: {},
    policeBots: {},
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
    strength: 10, level: 1, xp: 0, power: 0, money: 15000,
    bag: {
      pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 1,
      botiquin: 0, ganzua: 1, balde: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0,
      parlante: 0, pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0
    },
    hasDog: false,
    equippedWeapon: null,
    rodUses: 0,
    ownedCar: null,
    garagedCar: null,
    children: [],
    contacts: [],
    wantedUntil: 0,
    hiddenUntil: 0,
    lastSeen: Date.now(),
    x: -36, z: 0, rotY: Math.PI / 2
  },
  inVehicle: null,
  myCarMesh: null,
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
  attackAnimTime: 0
};

function serverNow() {
  return Date.now() + (state.serverTimeOffset || 0);
}

const fmtCOP = (n) => "$" + Math.round(n || 0).toLocaleString("es-CO");
const cleanUser = (u) => (u || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
const r1 = (n) => Math.round((n || 0) * 10) / 10;

function getMaxHP() {
  return 100 + Math.max(0, state.player.strength - 10) * 2;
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

/* SISTEMA DE AUDIO ESPACIAL (disparo realista + radio MP3 con salto aleatorio) */
const SoundFX = {
  ctx: null,
  _step: 0,
  _lastBeat: 0,
  _noiseBuf: null,
  _radioAudios: {},
  _activeStation: null,

  ensure() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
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

  // Disparo realista: ruido blanco explosivo filtrado + golpe grave seco + cola
  shot(vol = 1) {
    if (vol <= 0.02) return;
    try {
      this.ensure();
      const now = this.ctx.currentTime;
      const dur = 0.28;
      if (!this._noiseBuf) {
        const len = Math.floor(this.ctx.sampleRate * dur);
        this._noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this._noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.055));
        }
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = this._noiseBuf;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.18);
      filter.Q.value = 0.7;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.45 * Math.min(1, vol), now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);

      // Golpe grave (kick de la pólvora)
      const osc = this.ctx.createOscillator();
      const oGain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);
      oGain.gain.setValueAtTime(0.35 * Math.min(1, vol), now);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(oGain);
      oGain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    } catch (_) {}
  },

  bark(vol = 1) { this.play(420, 0.07, "square", vol); setTimeout(() => this.play(340, 0.09, "square", vol), 90); },
  honk(vol = 1) { this.play(410, 0.22, "sawtooth", vol * 0.7); this.play(515, 0.22, "sawtooth", vol * 0.5); },
  moo(vol = 1) { this.play(135, 0.38, "sawtooth", vol * 0.55); setTimeout(() => this.play(110, 0.25, "sawtooth", vol * 0.4), 180); },

  // Radio MP3 real (reggaeton.mp3 / salsa.mp3) con salto aleatorio de tiempo
  _getRadioAudio(stationIdx) {
    const st = RADIO_STATIONS[stationIdx % RADIO_STATIONS.length] || RADIO_STATIONS[0];
    if (!this._radioAudios[st.id]) {
      const a = new Audio(st.file);
      a.loop = true;
      a.preload = "auto";
      this._radioAudios[st.id] = a;
    }
    return this._radioAudios[st.id];
  },

  jumpRadioStation(stationIdx) {
    const st = RADIO_STATIONS[stationIdx % RADIO_STATIONS.length] || RADIO_STATIONS[0];
    const audio = this._getRadioAudio(st.id);
    // Pausar el otro género
    Object.entries(this._radioAudios).forEach(([id, a]) => {
      if (Number(id) !== st.id) { a.pause(); }
    });
    const doJump = () => {
      try {
        if (audio.duration && isFinite(audio.duration) && audio.duration > 10) {
          audio.currentTime = Math.random() * (audio.duration - 8);
        }
      } catch (_) {}
      audio.volume = 0.65;
      audio.play().catch(() => {});
    };
    if (audio.readyState >= 1) doJump();
    else {
      audio.addEventListener("loadedmetadata", doJump, { once: true });
      audio.play().catch(() => {});
    }
    this._activeStation = st.id;
  },

  stopRadio() {
    Object.values(this._radioAudios).forEach(a => {
      try { a.pause(); } catch (_) {}
    });
    this._activeStation = null;
  },

  tickRadio(stationIdx, vol = 1) {
    if (vol <= 0.03) {
      this.stopRadio();
      return;
    }
    const st = RADIO_STATIONS[stationIdx % RADIO_STATIONS.length] || RADIO_STATIONS[0];
    const audio = this._getRadioAudio(st.id);
    if (this._activeStation !== st.id) {
      this.jumpRadioStation(st.id);
    }
    audio.volume = Math.max(0, Math.min(1, vol * 0.75));
    if (audio.paused) {
      audio.play().catch(() => {});
    }
  }
};
