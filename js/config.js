const GAME_CONFIG = {
  worldHalf: 118,
  riverMinX: -12,
  riverMaxX: 12,
  bridgeMinZ: -10,
  bridgeMaxZ: 10,
  raftZ: 68,
  walkSpeed: 8.5,
  sprintSpeed: 15,
  carSpeed: 24,
  rodRentCost: 500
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
  activeMission: null,
  worldEvent: null,
  gpsTarget: null,
  syncedEntities: null,
  allUsers: {},
  carHitPlayerCd: 0,
  miniGame: null,
  copHits: 0,
  lastCopHitAt: 0,
  bullsAngryUntil: 0,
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
    garagedCars: [],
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

const fmtCOP = (n) => "$" + Math.round(n || 0).toLocaleString("es-CO");
const cleanUser = (u) => (u || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");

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

function getDiscountMultiplier() {
  return state.player.level >= 8 ? 0.80 : 1.0;
}

function getMyHouseId() {
  const found = Object.entries(state.houses || {}).find(([, h]) => h && h.owner === state.player.user);
  return found ? found[0] : null;
}

async function hashPass(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("2B_" + str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function showToast(msg, ms = 2800) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), ms);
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

const NetSync = {
  db: null, enabled: false,

  init() {
    try {
      firebase.initializeApp(FIREBASE_CONFIG);
      this.db = firebase.database();
      this.enabled = true;
      this.listenPosts();
      this.listenPlayers();
      this.listenUsers();
      this.listenFlag();
      this.listenHouses();
      this.listenTransfers();
      this.listenCombatHits();
      this.listenWorldEvent();
      this.listenWorldEntities();
    } catch (err) {
      console.error("Error Firebase:", err);
    }
  },

  isHost() {
    const ids = [state.playerId, ...Object.keys(state.otherPlayers || {})].sort();
    return ids[0] === state.playerId;
  },

  listenWorldEntities() {
    this.db.ref("world/entities").on("value", snap => {
      const data = snap.val();
      if (!data || this.isHost() || !window.World3D || !World3D.scene) return;
      state.syncedEntities = data;
    });
  },

  syncWorldEntities() {
    if (!this.enabled || !this.isHost() || !window.World3D) return;
    const round = (n) => Math.round(n * 10) / 10;
    const payload = {
      pc: World3D.policeCars.map(p => [round(p.mesh.position.x), round(p.mesh.position.z), round(p.mesh.rotation.y), p.dead ? 1 : 0]),
      pb: World3D.policeBots.map(p => [round(p.mesh.position.x), round(p.mesh.position.z), round(p.mesh.rotation.y), p.dead ? 1 : 0]),
      ab: World3D.armyBots.map(p => [round(p.mesh.position.x), round(p.mesh.position.z), round(p.mesh.rotation.y), p.dead ? 1 : 0]),
      np: World3D.npcs.map(n => [round(n.mesh.position.x), round(n.mesh.position.z), round(n.mesh.rotation.y), n.dead ? 1 : 0]),
      bl: World3D.bulls.map(b => [round(b.mesh.position.x), round(b.mesh.position.z), round(b.mesh.rotation.y), b.dead ? 1 : 0]),
      dg: World3D.streetDogs.map(d => [round(d.mesh.position.x), round(d.mesh.position.z), round(d.mesh.rotation.y), d.tamed ? 1 : 0])
    };
    this.db.ref("world/entities").set(payload);
  },

  listenUsers() {
    this.db.ref("users").on("value", snap => { state.allUsers = snap.val() || {}; });
  },

  listenPosts() {
    this.db.ref("posts").limitToLast(50).on("value", snap => {
      const data = snap.val();
      if (!data) { state.socialPosts = []; return; }
      const now = Date.now();
      const TWO_DAYS = 48 * 60 * 60 * 1000;
      const TWO_HOURS = 2 * 60 * 60 * 1000;
      const valid = [];

      Object.entries(data).forEach(([id, val]) => {
        const maxAge = (val.type === "alert" || val.author === "Sistema") ? TWO_HOURS : TWO_DAYS;
        if (now - (val.ts || 0) > maxAge) {
          this.db.ref("posts/" + id).remove();
        } else {
          valid.push({ id, ...val });
        }
      });

      state.socialPosts = valid.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      if (!document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "social") PhoneUI.render();
    });
  },

  publishPost(post) {
    if (!this.enabled) return;
    this.db.ref("posts").push({ ...post, ts: Date.now() });
  },

  deletePost(key) {
    if (this.enabled && key) this.db.ref("posts/" + key).remove();
  },

  listenWorldEvent() {
    this.db.ref("world/event").on("value", snap => {
      const ev = snap.val();
      if (!ev || ev.claimed || Date.now() > (ev.expiresAt || 0)) {
        state.worldEvent = null;
        if (window.World3D && World3D.clearEventCrate) World3D.clearEventCrate();
      } else {
        state.worldEvent = ev;
        if (window.World3D && World3D.spawnEventCrate) World3D.spawnEventCrate(ev.x, ev.z);
      }
    });
  },

  spawnWorldEvent() {
    if (!this.enabled) return;
    const ev = { id: "ev_" + Date.now(), x: 0, z: 3.5, reward: 22000, claimed: false, expiresAt: Date.now() + 90000 };
    this.db.ref("world/event").set(ev);
  },

  claimWorldEvent(cb) {
    if (!this.enabled || !state.worldEvent) return;
    const ref = this.db.ref("world/event");
    ref.transaction(current => {
      if (!current || current.claimed || Date.now() > (current.expiresAt || 0)) return;
      return { ...current, claimed: true, claimedBy: state.player.user };
    }, (err, committed, snap) => {
      if (committed && snap.val()?.claimedBy === state.player.user) cb(snap.val().reward || 22000);
      else showToast("❌ Alguien ya reclamó este botín.");
    });
  },

  listenPlayers() {
    this.db.ref("players").on("value", snap => {
      const data = snap.val() || {};
      delete data[state.playerId];
      state.otherPlayers = data;
      if (window.World3D && World3D.scene) World3D.syncOtherPlayers(data);
    });
  },

  updateMyPosition(x, z, rotY) {
    if (!this.enabled || !state.started) return;
    const bubble = state.chatBubbles[state.playerId];
    const activeChat = bubble && (Date.now() - bubble.ts < 8000) ? bubble : null;
    const ref = this.db.ref("players/" + state.playerId);
    ref.set({
      user: state.player.user, name: state.player.name, gender: state.player.gender || "hombre",
      faction: state.player.faction, verified: state.player.verified || state.player.level >= 10,
      isPolice: !!state.player.isPolice, power: state.player.power || 0, money: state.player.money || 0,
      x: Number(x.toFixed(2)), z: Number(z.toFixed(2)), rotY: Number(rotY.toFixed(2)),
      chat: activeChat ? activeChat.text : "", chatTs: activeChat ? activeChat.ts : 0,
      ts: Date.now()
    });
    ref.onDisconnect().remove();
  },

  listenCombatHits() {
    this.db.ref("combatHits").limitToLast(20).on("value", snap => {
      const data = snap.val();
      if (!data || !state.started || state.dead) return;
      Object.entries(data).forEach(([k, h]) => {
        if (h.targetUser === state.player.user && !h.applied) {
          this.db.ref("combatHits/" + k + "/applied").set(true);
          state.player.hp = Math.max(0, state.player.hp - Number(h.dmg || 15));
          state.shakeTime = 0.25; SoundFX.hit();
          showToast(`💥 @${h.from} te atacó (${h.weapon}) -${h.dmg} HP`);
          if (state.player.hp <= 0) Game.triggerDeath(h.byCop ? "jail" : "hospital");
          Game.updateHUD();
        }
      });
    });
  },

  sendCombatHit(targetUser, dmg, weapon) {
    if (!this.enabled || !targetUser) return;
    this.db.ref("combatHits").push({
      from: state.player.user, targetUser, dmg, weapon, byCop: !!state.player.isPolice, applied: false, ts: Date.now()
    });
  },

  listenFlag() {
    const localFlag = localStorage.getItem("db_bridge_flag");
    if (localFlag) state.bridgeFlag = localFlag;
    this.db.ref("world/bridgeFlag").on("value", snap => {
      if (snap.val()) {
        state.bridgeFlag = snap.val();
        localStorage.setItem("db_bridge_flag", state.bridgeFlag);
      }
      if (window.World3D && World3D.updateFlagVisual) World3D.updateFlagVisual();
    });
  },

  setFlag(faction) {
    state.bridgeFlag = faction;
    localStorage.setItem("db_bridge_flag", faction);
    if (this.enabled) this.db.ref("world/bridgeFlag").set(faction);
    if (window.World3D) World3D.updateFlagVisual();
  },

  listenHouses() {
    this.db.ref("world/houses").on("value", snap => {
      state.houses = snap.val() || {};
      if (window.World3D && World3D.updateHouseVisuals) World3D.updateHouseVisuals();
    });
  },

  saveHouse(houseId, data) {
    state.houses[houseId] = data;
    if (this.enabled) this.db.ref("world/houses/" + houseId).set(data);
    if (window.World3D) World3D.updateHouseVisuals();
  },

  async userExists(userKey) {
    if (!this.enabled) return false;
    const snap = await this.db.ref("users/" + userKey).once("value");
    return snap.exists();
  },

  chatRoomId(u1, u2) { return [cleanUser(u1), cleanUser(u2)].sort().join("__"); },

  openPrivateChat(peer) {
    state.activeChatPeer = peer;
    if (!this.enabled) return;
    const room = this.chatRoomId(state.player.user, peer);
    this.db.ref("chats/" + room).limitToLast(30).off();
    this.db.ref("chats/" + room).limitToLast(30).on("value", snap => {
      const data = snap.val() || {};
      state.privateMessages = Object.values(data).sort((a, b) => (a.ts || 0) - (b.ts || 0));
      if (!document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "contacts") PhoneUI.render();
    });
  },

  sendPrivateMsg(peer, text) {
    if (!this.enabled || !peer || !text) return;
    this.db.ref("chats/" + this.chatRoomId(state.player.user, peer)).push({
      from: state.player.user, name: state.player.name, text, ts: Date.now()
    });
  },

  listenTransfers() {
    this.db.ref("transfers").limitToLast(15).on("value", snap => {
      const data = snap.val();
      if (!data || !state.started) return;
      Object.entries(data).forEach(([k, t]) => {
        if (t.to === state.player.user && !t.claimed) {
          state.player.money += Number(t.amount || 0);
          this.db.ref("transfers/" + k + "/claimed").set(true);
          SoundFX.coin();
          showToast(`💸 Recibiste ${fmtCOP(t.amount)} de @${t.from}`);
          Game.saveProfile(); Game.updateHUD();
        }
      });
    });
  },

  sendTransfer(toUser, amount) {
    if (this.enabled) this.db.ref("transfers").push({ from: state.player.user, to: toUser, amount, claimed: false, ts: Date.now() });
  },

  saveUserProfile(userKey, profileData) {
    if (this.enabled) this.db.ref("users/" + userKey + "/profile").set(profileData);
  }
};
