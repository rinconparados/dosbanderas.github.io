let camDrag = false;
let lastCamX = 0;
let joy = { active: false, pointerId: null, x: 0, y: 0, originX: 0, originY: 0 };

const state = {
  started: false, dead: false, deathCause: "hospital", respawnEndAt: 0,
  sessionEarned: 0, sessionXP: 0, busyAction: null, playerId: null, isHost: false,
  hostId: null, serverTimeOffset: 0, activeMission: null,
  missionDailyCounts: { dayKey: "", counts: {} },
  taxiFare: null, worldEvent: null, allUsers: {}, carHitPlayerCd: 0,
  miniGame: null, copHits: 0, lastCopHitAt: 0, armyHitCd: 0, bullsAngryUntil: 0,
  gpsTarget: null, trafficPhase: 0, flashlightOn: false, tiedCow: null,
  isRaining: false, lastPeriodKey: "", hidingSpotsUsedDay: {}, activeHideSpotId: null,
  floatingTexts: [], turretCd: {}, lastGovDonateAt: 0, lastRentClaimAt: 0,
  lastClockGameHours: null, houseEntryWarned: {}, radioOn: false, radioStation: 0,
  radioJumpIndex: {}, radioSyncStart: 0, wantedCity: null, wantedStartGameTime: 0,
  lastGymAt: 0, energyCrashAt: 0, energyBoostUntil: 0, lastTaxGameDay: -1,
  lastPresidentPostDay: -1, lastTollCrossedSide: null,
  war: {
    active: false, startedAtGameHours: 0, lastAttackGameHours: 0,
    nextWarGameHours: 24, bridgeBreachedBy: null, attackerFaction: null,
    flagLockedByPlayer: null, winnerFaction: null, lastTriggeredDay: 0
  },
  govFunds: { pueblo: 120000, orden: 120000 },
  burningHouses: {}, otherAttackUntil: {},
  lastSentPos: { x: 0, z: 0, r: 0, chat: "", chatTs: 0, car: "", carColor: 0, carNeon: 0, carParked: 0, garageX: 0, garageZ: 0, garageRotY: 0, tank: 0, dog: 0, hid: 0, wnt: 0, spk: 0, rst: 0, rStart: 0 },
  remoteEntities: { cars: {}, policeCars: {}, policeBots: {}, armyBots: {}, npcs: {}, cows: {}, bulls: {}, dogs: {}, forestAnimals: {} },
  player: {
    user: "", name: "Jugador", gender: "hombre", faction: "pueblo", verified: false, isPolice: false,
    hp: 100, hunger: 100, thirst: 100, energy: 100, sleep: 100, strength: 10, level: 1, xp: 0, power: 0, money: 25000,
    bag: { pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 1, botiquin: 0, ganzua: 1, balde: 0, baldeAgua: 0, baldeLeche: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0, parlante: 0, pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0, municionPesada: 0, antorcha: 0, explosivo: 0 },
    vault: { money: 0, items: {} }, hasDog: false, equippedWeapon: null, rodUses: 0, ownedCar: null, garagedCar: null, stolenCar: null, ownedTank: null, inTank: false,
    children: [], contacts: [], dailyObjectives: null, wantedUntil: 0, hiddenUntil: 0, lastSeen: Date.now(), x: -36, z: 0, rotY: Math.PI / 2
  },
  inVehicle: null, myCarMesh: null, myTankMesh: null, sprinting: false, camMode: 0,
  bridgeFlag: "libre", houses: {}, socialPosts: [], privateMessages: [], activeChatPeer: null,
  otherPlayers: {}, chatBubbles: {}, dayTime: 0.35, dayIndex: 0, nearbyTarget: null,
  shakeTime: 0, attackAnimTime: 0, attackMode: "punch"
};

function serverNow() { return Date.now() + (state.serverTimeOffset || 0); }

function getGameClock() {
  const elapsedSec = Math.max(0, (serverNow() - GAME_CONFIG.gameEpochMs) / 1000);
  const totalGameHours = elapsedSec * 0.0018 * 24;
  return { totalGameHours, dayIndex: Math.floor(totalGameHours / 24), dayTime: (totalGameHours % 24) / 24 };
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
  return Math.round(t.tankBaseDamage + Math.max(0, (level || 1) - t.tankMinLevel) * t.tankDamagePerLevel);
}

function getTankRamDamage(level = state.player.level) {
  const t = GAME_CONFIG.economy.vehicles;
  return Math.round(t.tankRamBaseDamage + Math.max(0, (level || 1) - t.tankMinLevel) * t.tankRamPerLevel);
}

function getPayMultiplier() {
  let mult = state.player.level >= 10 ? 1.35 : (state.player.level >= 8 ? 1.20 : 1);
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
  while (container.children.length > 3) container.removeChild(container.firstChild);
  setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, ms);
}

const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
}[char]));
