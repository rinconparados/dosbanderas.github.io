/* CONFIGURACIÓN GLOBAL, ESTADO, RELOJ DE SERVIDOR Y UTILIDADES */
const GAME_CONFIG = {
  worldHalf: 200,                            // Mapa ampliado al doble (400 x 400)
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
  postTtlSystemMs: 2 * 60 * 60 * 1000        // 2 horas
};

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
  lastSentPos: { x: 0, z: 0, r: 0, chat: "", car: "", dog: 0 },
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
      pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0
    },
    hasDog: false,
    equippedWeapon: null,
    rodUses: 0,
    ownedCar: null,
    garagedCar: null,
    children: [],
    contacts: [],
    wantedUntil: 0,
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

/* FIX: Ahora sí usa #toast-container del index.html */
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

const SoundFX = {
  ctx: null,
  play(freq = 520, dur = 0.08, type = "sine") {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.setValueAtTime(0.06, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g); g.connect(this.ctx.destination);
      o.start(); o.stop(this.ctx.currentTime + dur);
    } catch (_) {}
  },
  coin() { this.play(880, 0.07, "triangle"); setTimeout(() => this.play(1180, 0.1, "triangle"), 60); },
  alert() { this.play(320, 0.18, "sawtooth"); setTimeout(() => this.play(220, 0.22, "sawtooth"), 160); },
  hit() { this.play(120, 0.22, "square"); },
  shot() { this.play(180, 0.12, "sawtooth"); setTimeout(() => this.play(90, 0.14, "square"), 40); },
  bark() { this.play(420, 0.07, "square"); setTimeout(() => this.play(340, 0.09, "square"), 90); }
};
