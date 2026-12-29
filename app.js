/* =========================================================
   DOS BANDERAS — VERSIÓN ACTUALIZADA:
   PIES INDIVIDUALES NATURALES, VACAS VISIBLES,
   8 GOLPES PARA CÁRCEL (SE REINICIAN TRAS 30s),
   3 PATRULLAS MÁS LENTAS, POLICÍAS CON MÁS VIDA,
   TOROS SOLO ATACAN AL ORDEÑAR O SI LES PEGAN
   ========================================================= */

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
  nextEventAt: Date.now() + 45000,
  allUsers: {},
  carHitPlayerCd: 0,
  miniGame: null,
  copHits: 0,
  lastCopHitAt: 0,
  bullsAngryUntil: 0,
  player: {
    user: "",
    name: "Jugador",
    gender: "hombre",
    faction: "pueblo",
    verified: false,
    isPolice: false,
    hp: 100,
    hunger: 100,
    thirst: 100,
    energy: 100,
    strength: 10,
    level: 1,
    xp: 0,
    power: 0,
    money: 15000,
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
    x: -36,
    z: 0,
    rotY: Math.PI / 2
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

// FIREBASE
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
    } catch (err) {
      console.error("Error Firebase:", err);
    }
  },

  listenUsers() {
    this.db.ref("users").on("value", snap => {
      state.allUsers = snap.val() || {};
    });
  },

  listenPosts() {
    this.db.ref("posts").limitToLast(25).on("value", snap => {
      const data = snap.val();
      if (!data) { state.socialPosts = []; return; }
      state.socialPosts = Object.entries(data)
        .map(([id, val]) => ({ id, ...val }))
        .sort((a, b) => (b.ts || 0) - (a.ts || 0));
      if (!document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "social") PhoneUI.render();
    });
  },

  publishPost(post) {
    if (!this.enabled) return;
    const postsRef = this.db.ref("posts");
    postsRef.push({ ...post, ts: Date.now() }).then(() => {
      postsRef.once("value", snap => {
        const data = snap.val();
        if (!data) return;
        const keys = Object.keys(data);
        if (keys.length > 20) {
          keys.slice(0, keys.length - 20).forEach(k => postsRef.child(k).remove());
        }
      });
    });
  },

  deletePost(key) {
    if (this.enabled && key) this.db.ref("posts/" + key).remove();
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
    const ref = this.db.ref("players/" + state.playerId);
    ref.set({
      user: state.player.user, name: state.player.name, gender: state.player.gender || "hombre",
      faction: state.player.faction, verified: state.player.verified || state.player.level >= 10,
      isPolice: !!state.player.isPolice, power: state.player.power || 0, money: state.player.money || 0,
      x: Number(x.toFixed(2)), z: Number(z.toFixed(2)), rotY: Number(rotY.toFixed(2)),
      chat: state.chatBubbles[state.playerId]?.text || "", chatTs: state.chatBubbles[state.playerId]?.ts || 0,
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
          state.shakeTime = 0.25;
          SoundFX.hit();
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

// AUTENTICACIÓN
const AuthUI = {
  mode: "login", faction: "pueblo", gender: "hombre",

  switchTab(mode) {
    this.mode = mode;
    document.getElementById("tab-login").classList.toggle("active", mode === "login");
    document.getElementById("tab-register").classList.toggle("active", mode === "register");
    document.getElementById("register-fields").classList.toggle("hidden", mode !== "register");
    document.getElementById("auth-submit").textContent = mode === "login" ? "Iniciar Sesión" : "Crear Cuenta y Jugar";
    document.getElementById("auth-error").classList.add("hidden");
  },
  selectFaction(f) {
    this.faction = f;
    document.querySelectorAll(".faction-btn").forEach(b => b.classList.toggle("selected", b.dataset.faction === f));
  },
  selectGender(g) {
    this.gender = g;
    document.querySelectorAll(".gender-btn").forEach(b => b.classList.toggle("selected", b.dataset.gender === g));
  },
  error(msg) {
    const el = document.getElementById("auth-error");
    el.textContent = msg; el.classList.remove("hidden");
  },

  async submit() {
    const rawUser = document.getElementById("auth-user").value.trim();
    const pass = document.getElementById("auth-pass").value;
    const userKey = cleanUser(rawUser);
    if (userKey.length < 3) return this.error("Mínimo 3 letras o números.");
    if (pass.length < 4) return this.error("Contraseña mínima de 4 caracteres.");

    const passHash = await hashPass(pass);
    const btn = document.getElementById("auth-submit");
    btn.disabled = true;

    try {
      if (this.mode === "register") {
        const snap = NetSync.enabled ? await NetSync.db.ref("users/" + userKey).once("value") : null;
        if (snap && snap.exists()) { btn.disabled = false; return this.error("Ese usuario ya existe."); }
        const profile = {
          user: userKey, name: rawUser, gender: this.gender, faction: this.faction,
          verified: false, isPolice: false, hp: 100, hunger: 100, thirst: 100, energy: 100,
          strength: 10, level: 1, xp: 0, power: 0, money: 15000,
          bag: {
            pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 1,
            botiquin: 0, ganzua: 1, balde: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0,
            pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0
          },
          hasDog: false,
          equippedWeapon: null, rodUses: 0, ownedCar: null, garagedCars: [], children: [], contacts: [], wantedUntil: 0,
          lastSeen: Date.now(),
          x: this.faction === "pueblo" ? -38 : 38, z: 0, rotY: this.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2
        };
        if (NetSync.enabled) await NetSync.db.ref("users/" + userKey).set({ passHash, profile });
        localStorage.setItem("db_user_" + userKey, JSON.stringify({ passHash, profile }));
        this.enterGame(profile);
      } else {
        let record = null;
        if (NetSync.enabled) {
          const snap = await NetSync.db.ref("users/" + userKey).once("value");
          record = snap.val();
        }
        if (!record) {
          const local = localStorage.getItem("db_user_" + userKey);
          if (local) record = JSON.parse(local);
        }
        if (!record) { btn.disabled = false; return this.error("Usuario no encontrado."); }
        if (record.passHash !== passHash) { btn.disabled = false; return this.error("Contraseña incorrecta."); }
        this.enterGame(record.profile);
      }
    } catch (_) {
      this.error("Error de conexión. Intenta de nuevo.");
    } finally {
      btn.disabled = false;
    }
  },

  enterGame(profile) {
    state.player = {
      ...state.player, ...profile,
      bag: {
        pan: 0, agua: 0, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 0,
        botiquin: 0, ganzua: 0, balde: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0,
        pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0, ...(profile.bag || {})
      },
      garagedCars: profile.garagedCars || [],
      contacts: profile.contacts || [], children: profile.children || [],
      lastSeen: Date.now()
    };
    state.player.hp = Math.max(35, state.player.hp || getMaxHP());
    state.copHits = 0;
    state.lastCopHitAt = 0;
    if (state.player.level >= 10) state.player.verified = true;
    state.playerId = "u_" + state.player.user;
    state.started = true;

    if (document.getElementById("auth-remember")?.checked) {
      localStorage.setItem("db_last_session", state.player.user);
    } else {
      localStorage.removeItem("db_last_session");
    }

    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("hud").classList.remove("hidden");
    if (state.player.ownedCar || state.player.garagedCars.length > 0) {
      document.getElementById("btn-spawn-car").classList.remove("hidden");
    }

    World3D.init();
    World3D.updateHouseVisuals();
    World3D.updateFlagVisual();
    World3D.restoreGaragedCars();
    if (state.player.hasDog) World3D.spawnPetDog();
    Game.updateWeaponButton();
    Game.updateHUD();
    showToast(`Bienvenido a Dos Banderas, ${state.player.name}`);
  }
};

// TELÉFONO Y ESTADÍSTICAS
const PhoneUI = {
  tab: "social", socialFilter: "global",
  open() { document.getElementById("phone-modal").classList.remove("hidden"); this.render(); },
  close() { document.getElementById("phone-modal").classList.add("hidden"); },
  switchTab(t) {
    this.tab = t;
    document.querySelectorAll(".phone-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === t));
    this.render();
  },
  setFilter(f) { this.socialFilter = f; this.render(); },

  togglePoliceRole() {
    if (state.player.level < 10) return showToast("Requiere Nivel 10 para ser Policía.");
    state.player.isPolice = !state.player.isPolice;
    if (state.player.isPolice && state.player.bag.pistola <= 0) {
      state.player.bag.pistola = 1;
      state.player.equippedWeapon = "pistola";
      Game.updateWeaponButton();
    }
    showToast(state.player.isPolice ? "👮 Ahora estás de servicio como Policía Oficial" : "Saliste de servicio policial");
    Game.saveProfile(); Game.updateHUD(); this.render();
  },

  publish() {
    const inp = document.getElementById("post-input");
    const txt = (inp?.value || "").trim();
    if (!txt) return;
    NetSync.publishPost({ author: state.player.name, faction: state.player.faction, verified: state.player.verified || state.player.level >= 10, type: "user", scope: this.socialFilter, text: txt.slice(0, 140) });
    inp.value = ""; SoundFX.play(660, 0.06);
  },

  sendSOS() {
    NetSync.publishPost({ author: state.player.name, faction: state.player.faction, type: "alert", scope: "city", text: `🆘 Ayuda en ${Game.getSectorLabel()}` });
    SoundFX.alert(); showToast("Alerta enviada");
  },

  addContact(u, name) {
    const key = cleanUser(u);
    if (!key || key === state.player.user) return;
    if (!state.player.contacts.find(c => c.user === key)) {
      state.player.contacts.push({ user: key, name: name || u });
      Game.saveProfile(); showToast(`✅ ${name || u} agregado`);
    }
    this.render();
  },

  giveCashPrompt(toUser) {
    const amt = Math.floor(Number(prompt(`¿Cuánta plata en COP le das a @${toUser}?`) || 0));
    if (amt <= 0 || amt > state.player.money) return showToast("Monto inválido o insuficiente");
    state.player.money -= amt;
    NetSync.sendTransfer(toUser, amt);
    Game.saveProfile(); Game.updateHUD(); SoundFX.coin();
    showToast(`💸 Le diste ${fmtCOP(amt)} a @${toUser}`);
  },

  openChat(u) { NetSync.openPrivateChat(u); this.render(); },
  sendPM() {
    const inp = document.getElementById("pm-input");
    const txt = (inp?.value || "").trim();
    if (!txt || !state.activeChatPeer) return;
    NetSync.sendPrivateMsg(state.activeChatPeer, txt.slice(0, 160));
    inp.value = ""; SoundFX.play(700, 0.06);
  },

  equipWeapon(w) {
    state.player.equippedWeapon = state.player.equippedWeapon === w ? null : w;
    Game.updateWeaponButton(); Game.saveProfile(); this.render();
  },

  useItem(key) {
    if (state.busyAction) return showToast("Termina tu acción actual primero");
    if (!state.player.bag[key] || state.player.bag[key] <= 0) return;

    this.close();
    const foodMap = {
      pan: { gain: 40, type: "hunger", txt: "🍞 Comiendo pan" },
      galletas: { gain: 25, type: "hunger", txt: "🍪 Comiendo galletas" },
      pescado: { gain: 50, type: "hunger", txt: "🐟 Comiendo pescado" },
      cosecha: { gain: 35, type: "hunger", txt: "🌾 Comiendo cosecha" },
      agua: { gain: 50, type: "thirst", txt: "💧 Tomando agua" },
      jugo: { gain: 45, type: "thirst", txt: "🧃 Tomando jugo" },
      cafe: { gain: 35, type: "energy", txt: "☕ Tomando café" },
      leche: { gain: 40, type: "both", txt: "🥛 Tomando leche fresca" }
    };

    if (foodMap[key]) {
      state.player.bag[key]--;
      const info = foodMap[key];
      Game.runTimedAction(info.type === "thirst" ? "drink" : "eat", info.txt, 2500, () => {
        if (info.type === "hunger") state.player.hunger = Math.min(100, state.player.hunger + info.gain);
        if (info.type === "thirst") state.player.thirst = Math.min(100, state.player.thirst + info.gain);
        if (info.type === "energy") state.player.energy = Math.min(100, state.player.energy + info.gain);
        if (info.type === "both") {
          state.player.hunger = Math.min(100, state.player.hunger + 35);
          state.player.thirst = Math.min(100, state.player.thirst + 35);
          state.player.hp = Math.min(getMaxHP(), state.player.hp + 15);
        }
        state.player.energy = Math.min(100, state.player.energy + 10);
        SoundFX.coin(); showToast(`✅ Usaste ${key}`);
        Game.saveProfile(); Game.updateHUD();
      });
    } else if (key === "botiquin") {
      state.player.bag.botiquin--;
      state.player.hp = Math.min(getMaxHP(), state.player.hp + 60);
      SoundFX.coin(); showToast("🩹 +60 Vida");
      Game.saveProfile(); Game.updateHUD();
    }
  },

  transfer() {
    const to = cleanUser(document.getElementById("bank-to")?.value || "");
    const amt = Math.floor(Number(document.getElementById("bank-amt")?.value || 0));
    if (!to || to === state.player.user) return showToast("Usuario destino inválido");
    if (amt <= 0 || amt > state.player.money) return showToast("Monto inválido o insuficiente");
    state.player.money -= amt;
    NetSync.sendTransfer(to, amt);
    Game.saveProfile(); Game.updateHUD();
    SoundFX.coin(); showToast(`Enviaste ${fmtCOP(amt)} a @${to}`);
    this.render();
  },

  render() {
    const el = document.getElementById("phone-content");
    if (!el) return;

    if (this.tab === "social") {
      const posts = state.socialPosts.filter(p => this.socialFilter === "global" || p.scope === "global" || p.faction === state.player.faction);
      el.innerHTML = `
        <div class="sub-tabs">
          <button class="sub-tab ${this.socialFilter === "global" ? "active" : ""}" onclick="PhoneUI.setFilter('global')">🌍 Global</button>
          <button class="sub-tab ${this.socialFilter === "city" ? "active" : ""}" onclick="PhoneUI.setFilter('city')">🏙️ Mi Ciudad</button>
        </div>
        <div class="row-input"><input id="post-input" maxlength="140" placeholder="Publicar en el muro..." /><button class="action-btn" onclick="PhoneUI.publish()">Enviar</button></div>
        <button class="action-btn" style="background:#dc2626" onclick="PhoneUI.sendSOS()">🆘 Botón de Pánico</button>
        ${posts.map(p => `
          <div class="post-card ${p.type === "alert" ? "alert" : p.faction}">
            <div class="post-meta">
              ${p.author || "Sistema"} ${p.verified ? "✓" : ""} · ${p.faction === "orden" ? "Azul" : "Amarillo"}
              ${(p.author === state.player.name || state.player.level >= 10) ? `<button class="mini-btn" style="float:right;padding:2px 6px;" onclick="NetSync.deletePost('${p.id}')">🗑️</button>` : ""}
            </div>
            <div class="post-text">${(p.text || "").replace(/</g, "&lt;")}</div>
          </div>`).join("") || "<small>Sin publicaciones.</small>"}
      `;
    } else if (this.tab === "stats") {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const weeklyProfiles = Object.values(state.allUsers || {}).map(u => u.profile).filter(p => p && (p.lastSeen || 0) >= weekAgo);
      if (!weeklyProfiles.find(p => p.user === state.player.user)) weeklyProfiles.push(state.player);
      const pStats = weeklyProfiles.filter(u => u.faction === "pueblo");
      const oStats = weeklyProfiles.filter(u => u.faction === "orden");
      const pScore = pStats.reduce((a, b) => a + (b.power || 0), 0) + (state.bridgeFlag === "pueblo" ? 100 : 0);
      const oScore = oStats.reduce((a, b) => a + (b.power || 0), 0) + (state.bridgeFlag === "orden" ? 100 : 0);
      const winner = pScore === oScore ? "Empate" : pScore > oScore ? "🟡 Ciudad Pueblo" : "🔵 Ciudad Orden";
      el.innerHTML = `
        <div class="stat-box">
          <strong>🏆 Mejor Ciudad (últimos 7 días): ${winner}</strong>
          <div class="stat-grid">
            <div class="stat-card"><strong style="color:#facc15">Pueblo</strong><br/><small>${pStats.length} act. · ${pScore} pts</small></div>
            <div class="stat-card"><strong style="color:#60a5fa">Orden</strong><br/><small>${oStats.length} act. · ${oScore} pts</small></div>
          </div>
        </div>
        <div class="stat-box">
          <strong>🐕 Mascota</strong><br/>
          <small>${state.player.hasDog ? "✅ Tienes un perro fiel que te sigue y defiende." : "Encuentra un perro callejero y dómale con un 🦴 Hueso (de la tienda)."}</small>
        </div>
        <div class="stat-box">
          <strong>👮 Cuerpo de Policía (Nivel 10+)</strong>
          ${state.player.level >= 10
            ? `<button class="btn-primary" onclick="PhoneUI.togglePoliceRole()">${state.player.isPolice ? "Salir de servicio policial" : "Entrar como Policía Oficial"}</button>`
            : `<button class="btn-primary" disabled style="opacity:0.5">🔒 Requiere Nivel 10 (Tienes Nv ${state.player.level})</button>`}
        </div>
      `;
    } else if (this.tab === "contacts") {
      const nearby = Object.values(state.otherPlayers).filter(op => Math.hypot(op.x - state.player.x, op.z - state.player.z) < 22);
      if (state.activeChatPeer) {
        el.innerHTML = `
          <button class="mini-btn" onclick="state.activeChatPeer=null; PhoneUI.render()">← Volver</button>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:190px;overflow-y:auto;">
            ${state.privateMessages.map(m => `<div class="post-card ${m.from === state.player.user ? "pueblo" : ""}"><div class="post-meta">${m.name || m.from}</div><div class="post-text">${(m.text || "").replace(/</g, "&lt;")}</div></div>`).join("") || "<small>Inicia el chat.</small>"}
          </div>
          <div class="row-input"><input id="pm-input" placeholder="Mensaje..." /><button class="action-btn" onclick="PhoneUI.sendPM()">Enviar</button></div>
        `;
      } else {
        el.innerHTML = `
          <strong style="font-size:12px;color:#fde68a;">Cerca de ti:</strong>
          ${nearby.map(n => `<div class="action-item"><div><strong>${n.name}</strong><small>${n.faction === "orden" ? "Azul" : "Amarillo"}</small></div><div class="btn-group"><button class="action-btn" onclick="PhoneUI.giveCashPrompt('${n.user || n.name}')">💸 Dar plata</button><button class="action-btn" onclick="PhoneUI.addContact('${n.user || n.name}', '${n.name}')">➕ Agendar</button></div></div>`).join("") || "<small style='color:#94a3b8'>Acércate a otro jugador.</small>"}
          <strong style="font-size:12px;color:#93c5fd;margin-top:6px;">Mis Contactos:</strong>
          ${state.player.contacts.map(c => `<div class="action-item"><div><strong>${c.name}</strong><small>@${c.user}</small></div><div class="btn-group"><button class="action-btn" onclick="PhoneUI.openChat('${c.user}')">💬 Chat</button><button class="action-btn" onclick="PhoneUI.giveCashPrompt('${c.user}')">💸 Dar plata</button></div></div>`).join("") || "<small style='color:#94a3b8'>Sin contactos.</small>"}
        `;
      }
    } else if (this.tab === "gps") {
      el.innerHTML = `<canvas id="gps-canvas" width="340" height="300"></canvas><small style="color:#cbd5e1;text-align:center;">🏛️ Gob · 🏥 Hosp · 🚔 Pol · 🏪 Tienda · 🛠️ Ferret · 🐄 Finca · 🌾 Cultivo · 🎣 Pesca</small>`;
      this.drawGPS();
    } else if (this.tab === "bag") {
      const b = state.player.bag;
      el.innerHTML = `
        <div class="action-item"><div><strong>🍞 Pan (${b.pan || 0})</strong><small>+40 Hambre</small></div><button class="action-btn" onclick="PhoneUI.useItem('pan')">Comer</button></div>
        <div class="action-item"><div><strong>💧 Agua (${b.agua || 0})</strong><small>+50 Sed</small></div><button class="action-btn" onclick="PhoneUI.useItem('agua')">Beber</button></div>
        <div class="action-item"><div><strong>🧃 Jugo (${b.jugo || 0})</strong><small>+45 Sed</small></div><button class="action-btn" onclick="PhoneUI.useItem('jugo')">Beber</button></div>
        <div class="action-item"><div><strong>🍪 Galletas (${b.galletas || 0})</strong><small>+25 Hambre</small></div><button class="action-btn" onclick="PhoneUI.useItem('galletas')">Comer</button></div>
        <div class="action-item"><div><strong>☕ Café (${b.cafe || 0})</strong><small>+35 Energía</small></div><button class="action-btn" onclick="PhoneUI.useItem('cafe')">Tomar</button></div>
        <div class="action-item"><div><strong>🥛 Leche (${b.leche || 0})</strong><small>Ordeñada en la Finca</small></div><button class="action-btn" onclick="PhoneUI.useItem('leche')">Tomar</button></div>
        <div class="action-item"><div><strong>🐟 Pescado (${b.pescado || 0})</strong><small>+50 Hambre / vender</small></div><button class="action-btn" onclick="PhoneUI.useItem('pescado')">Comer</button></div>
        <div class="action-item"><div><strong>🌾 Cosecha (${b.cosecha || 0})</strong><small>+35 Hambre / vender</small></div><button class="action-btn" onclick="PhoneUI.useItem('cosecha')">Comer</button></div>
        <div class="action-item"><div><strong>🩹 Botiquín (${b.botiquin || 0})</strong><small>+60 Vida</small></div><button class="action-btn" onclick="PhoneUI.useItem('botiquin')">Usar</button></div>
        <div class="action-item"><div><strong>🦴 Hueso (${b.hueso || 0})</strong><small>Para domar perros callejeros</small></div></div>
        <div class="action-item"><div><strong>🪣 Balde (${b.balde || 0})</strong><small>Para ordeñar vacas</small></div></div>
        <div class="action-item"><div><strong>🧰 Ganzúa (${b.ganzua || 0})</strong><small>Abrir carros</small></div></div>
        <div class="action-item"><div><strong>🛠️ Herramientas</strong><small>Cuerda: ${b.cuerda||0} · Linterna: ${b.linterna||0} · Martillo: ${b.martillo||0} · Clavos: ${b.clavos||0}</small></div></div>
        ${b.cuchillo > 0 ? `<div class="action-item"><div><strong>🔪 Cuchillo</strong><small>Daño: ${15 + Math.floor(state.player.strength * 0.8)}</small></div><button class="action-btn dark" onclick="PhoneUI.equipWeapon('cuchillo')">${state.player.equippedWeapon === "cuchillo" ? "Guardar" : "Equipar"}</button></div>` : ""}
        ${b.pistola > 0 ? `<div class="action-item"><div><strong>🔫 Pistola</strong><small>Daño: 32 (largo alcance)</small></div><button class="action-btn dark" onclick="PhoneUI.equipWeapon('pistola')">${state.player.equippedWeapon === "pistola" ? "Guardar" : "Equipar"}</button></div>` : ""}
      `;
    } else if (this.tab === "bank") {
      el.innerHTML = `
        <div class="action-item"><div><strong>Saldo</strong><small style="color:#4ade80;font-size:16px;font-weight:800;">${fmtCOP(state.player.money)}</small></div></div>
        <div class="form-group"><label>Usuario destino</label><input id="bank-to" placeholder="usuario" /></div>
        <div class="form-group"><label>Monto en COP</label><input id="bank-amt" type="number" placeholder="5000" /></div>
        <button class="btn-primary" onclick="PhoneUI.transfer()">Enviar Transferencia</button>
      `;
    }
  },

  drawGPS() {
    const c = document.getElementById("gps-canvas");
    if (!c) return;
    const ctx = c.getContext("2d");
    const w = c.width, h = c.height;
    const mapX = (x) => ((x + GAME_CONFIG.worldHalf) / (GAME_CONFIG.worldHalf * 2)) * w;
    const mapZ = (z) => ((z + GAME_CONFIG.worldHalf) / (GAME_CONFIG.worldHalf * 2)) * h;

    ctx.fillStyle = "#166534"; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(mapX(GAME_CONFIG.riverMinX), 0, mapX(GAME_CONFIG.riverMaxX) - mapX(GAME_CONFIG.riverMinX), h);

    ctx.fillStyle = "#475569";
    ctx.fillRect(0, mapZ(-7), w, mapZ(7) - mapZ(-7));
    ctx.fillRect(0, mapZ(-46), mapX(GAME_CONFIG.riverMinX), 10);
    ctx.fillRect(mapX(GAME_CONFIG.riverMaxX), mapZ(-46), w - mapX(GAME_CONFIG.riverMaxX), 10);
    ctx.fillRect(0, mapZ(44), mapX(GAME_CONFIG.riverMinX), 10);
    ctx.fillRect(mapX(GAME_CONFIG.riverMaxX), mapZ(44), w - mapX(GAME_CONFIG.riverMaxX), 10);

    ctx.font = "11px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    World3D.places.forEach(p => { if (p.emoji) ctx.fillText(p.emoji, mapX(p.x), mapZ(p.z)); });
    if (state.activeMission) ctx.fillText("📦", mapX(state.activeMission.x), mapZ(state.activeMission.z));
    if (state.worldEvent) ctx.fillText("💰", mapX(state.worldEvent.x), mapZ(state.worldEvent.z));

    World3D.policeCars.forEach(pc => {
      if (pc.dead) return;
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(mapX(pc.mesh.position.x) - 3, mapZ(pc.mesh.position.z) - 3, 6, 6);
    });

    Object.values(state.otherPlayers).forEach(op => {
      ctx.fillStyle = op.faction === "orden" ? "#60a5fa" : "#facc15";
      ctx.beginPath(); ctx.arc(mapX(op.x), mapZ(op.z), 4.5, 0, Math.PI * 2); ctx.fill();
    });

    ctx.fillStyle = "#22c55e"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mapX(state.player.x), mapZ(state.player.z), 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
};

// MOTOR 3D
window.World3D = {
  scene: null, camera: null, renderer: null, sunLight: null, hemiLight: null,
  waterMesh: null, flagMesh: null, camYawOffset: 0, manualCamActive: false,
  colliders: [], places: [], traffic: [], policeCars: [], npcs: [], policeBots: [],
  streetDogs: [], petDogMesh: null, petDogAttackCd: 0,
  streetLights: [], windowLights: [],
  cows: [], bulls: [], fleeingBots: [], tracers: [],
  houseMeshes: {}, playerMesh: null, otherMeshes: {},
  fishingRodGroup: null, workSackMesh: null, knifeMesh: null, pistolMesh: null, missionMarker: null, eventCrateMesh: null,

  init() {
    if (this.renderer) return;
    const container = document.getElementById("game-container");
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 65, 225);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 360);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 0.72);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.0);
    this.sunLight.position.set(55, 85, 45);
    this.sunLight.castShadow = true;
    this.scene.add(this.sunLight);

    this.buildTerrain();
    this.buildEnvironment();
    this.buildCities();
    this.buildTraffic();
    this.buildPoliceCars();
    this.buildNPCs();
    this.buildPoliceBots();
    this.buildAnimals();

    this.playerMesh = this.createHumanoid(
      state.player.faction === "orden" ? 0x2563eb : 0xeab308,
      state.player.gender === "mujer"
    );
    this.attachPlayerProps();
    this.playerMesh.position.set(state.player.x, 0, state.player.z);
    this.playerMesh.rotation.y = state.player.rotY;
    this.scene.add(this.playerMesh);

    window.addEventListener("resize", () => {
      if (!this.camera || !this.renderer) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  },

  buildEnvironment() {
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const armMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const bulbGeo = new THREE.BoxGeometry(0.75, 0.28, 0.75);
    const haloGeo = new THREE.CircleGeometry(4.2, 16);

    const addStreetLight = (x, z, faceZ = 1) => {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6.5, 6), poleMat);
      pole.position.y = 3.25;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 1.5), armMat);
      arm.position.set(0, 6.4, faceZ * 0.7);
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(0, 6.25, faceZ * 1.25);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a, transparent: true, opacity: 0.0, depthWrite: false
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(0, 0.08, faceZ * 1.6);

      g.add(pole, arm, bulb, halo);
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.streetLights.push({ bulbMat, haloMat });
    };

    for (let x = -100; x <= 100; x += 22) {
      if (x > -14 && x < 14) continue;
      addStreetLight(x, -8.5, 1);
      addStreetLight(x, 8.5, -1);
    }
    [-86, -42, 42, 86].forEach(x => {
      addStreetLight(x, -52, 1);
      addStreetLight(x, 50, -1);
    });

    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });
    const leafDark = new THREE.MeshLambertMaterial({ color: 0x15803d });
    const leafLight = new THREE.MeshLambertMaterial({ color: 0x22c55e });

    const addTree = (x, z, scale = 1, isLight = false) => {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.4 * scale, 2.8 * scale, 6), trunkMat);
      trunk.position.y = 1.4 * scale;
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85 * scale, 0), isLight ? leafLight : leafDark);
      crown.position.y = 3.8 * scale;
      g.add(trunk, crown);
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.addBoxCollider(x, z, 1.1 * scale, 1.1 * scale);
    };

    [
      [-20, -34, 1.1], [-22, 34, 1.2], [-44, 34, 1.0], [-62, 34, 1.15],
      [-92, 14, 1.3], [-108, 12, 1.2], [-108, 46, 1.3], [-84, 52, 1.1],
      [-24, -76, 1.2], [-54, -78, 1.3], [-88, -78, 1.1], [-106, -50, 1.25],
      [-22, 78, 1.15], [-56, 82, 1.2], [-80, 96, 1.3], [-18, -56, 1.0]
    ].forEach(([x, z, s], i) => addTree(x, z, s, i % 2 === 0));

    [
      [22, -34, 1.0], [22, 34, 1.0], [66, 56, 1.1], [86, 56, 1.1],
      [66, 68, 1.0], [86, 68, 1.0], [104, 48, 1.15], [106, -52, 1.1],
      [24, -78, 1.1], [58, -80, 1.2], [92, -78, 1.15], [22, 78, 1.1]
    ].forEach(([x, z, s], i) => addTree(x, z, s, i % 2 === 1));
  },

  createAnimalMesh(type, color) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color });
    if (type === "dog") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 1.1), mat); body.position.y = 0.55;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 0.45), mat); head.position.set(0, 0.85, 0.65);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.4, 0.12), mat); tail.position.set(0, 0.85, -0.58); tail.rotation.x = -0.5;
      g.add(body, head, tail);
    } else if (type === "cow" || type === "bull") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.15, 2.3), mat); body.position.y = 1.15;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.8, 0.9), mat); head.position.set(0, 1.5, 1.35);
      // Patas para que las vacas/toros se vean bien
      const legGeo = new THREE.BoxGeometry(0.28, 0.85, 0.28);
      const legMat = new THREE.MeshLambertMaterial({ color: type === "cow" ? 0x1f2937 : 0x090d16 });
      [[-0.45, 0.75], [0.45, 0.75], [-0.45, -0.75], [0.45, -0.75]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, legMat); leg.position.set(lx, 0.42, lz); g.add(leg);
      });
      if (type === "cow") {
        // Manchas negras de vaca
        const spotMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
        const s1 = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.5, 0.65), spotMat); s1.position.set(0, 1.25, -0.35);
        const s2 = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.4, 0.55), spotMat); s2.position.set(0, 1.0, 0.65);
        g.add(s1, s2);
      }
      if (type === "bull") {
        const hornMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
        const hL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 0.14), hornMat); hL.position.set(-0.4, 1.95, 1.4); hL.rotation.z = 0.5;
        const hR = hL.clone(); hR.position.x = 0.4; hR.rotation.z = -0.5;
        g.add(hL, hR);
      }
      g.add(body, head);
    }
    return g;
  },

  buildAnimals() {
    [
      { x: -28, z: -12, col: 0x92400e },
      { x: -64, z: 12, col: 0xd97706 },
      { x: 28, z: 12, col: 0x78350f },
      { x: 64, z: -12, col: 0x4b5563 },
      { x: -46, z: 36, col: 0x0f172a }
    ].forEach(d => {
      const mesh = this.createAnimalMesh("dog", d.col);
      mesh.position.set(d.x, 0, d.z);
      this.scene.add(mesh);
      this.streetDogs.push({ mesh, homeX: d.x, homeZ: d.z, dir: 1, tamed: false });
    });

    // Finca pública + vacas visibles cerca del centro para encontrarlas fácil
    const farmFence = new THREE.Mesh(new THREE.BoxGeometry(24, 0.25, 20), new THREE.MeshLambertMaterial({ color: 0x3f6212 }));
    farmFence.position.set(-96, 0.12, 34);
    this.scene.add(farmFence);

    const cowPositions = [
      [-42, 26], [-49, 26], // Vacas visibles cerca del taller/pueblo
      [-101, 30], [-91, 30], [-101, 38], [-91, 38] // Finca Pública
    ];
    cowPositions.forEach(([x, z]) => {
      const mesh = this.createAnimalMesh("cow", 0xf8fafc);
      mesh.position.set(x, 0, z);
      this.scene.add(mesh);
      this.cows.push({ mesh, homeX: x, homeZ: z, dir: 1, cooldown: 0 });
      this.places.push({ id: `cow_${x}_${z}`, label: "Ordeñar Vaca (Balde)", emoji: "🐄", type: "cow", x, z, radius: 5.0 });
    });
    this.places.push({ id: "finca_publica", label: "Finca Pública (Ordeñar)", emoji: "🏡", type: "finca_info", x: -96, z: 22, radius: 6 });

    // Toros bravos (pacíficos hasta que ordeñes o les pegues)
    [
      { x: -108, z: -86 }, { x: -108, z: -20 }, { x: -108, z: 75 },
      { x: 108, z: -86 }, { x: 108, z: 20 }, { x: 108, z: 75 }
    ].forEach(b => {
      const mesh = this.createAnimalMesh("bull", 0x1c1917);
      mesh.position.set(b.x, 0, b.z);
      this.scene.add(mesh);
      this.bulls.push({ mesh, homeX: b.x, homeZ: b.z, hitCd: 0, hp: 90, dead: false, respawnAt: 0 });
    });
  },

  spawnPetDog() {
    if (this.petDogMesh) return;
    this.petDogMesh = this.createAnimalMesh("dog", 0xb45309);
    this.petDogMesh.position.set(state.player.x + 1.5, 0, state.player.z + 1.5);
    this.scene.add(this.petDogMesh);
  },

  attachPlayerProps() {
    const rod = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 3.6), new THREE.MeshLambertMaterial({ color: 0x78350f }));
    pole.rotation.x = Math.PI / 3; pole.position.set(0.45, 2.0, 1.5);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 2.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    line.position.set(0.45, 1.2, 3.0);
    const bobber = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    bobber.position.set(0.45, 0.1, 3.0);
    rod.add(pole, line, bobber); rod.visible = false;
    this.fishingRodGroup = rod; this.playerMesh.add(rod);

    const sack = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.5, 0.55), new THREE.MeshLambertMaterial({ color: 0xd6d3d1 }));
    sack.position.set(0.38, 2.35, -0.05); sack.visible = false;
    this.workSackMesh = sack; this.playerMesh.add(sack);

    const knife = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.75), new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
    knife.position.set(0.62, 1.55, 0.55); knife.visible = false;
    this.knifeMesh = knife; this.playerMesh.add(knife);

    const pistol = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.52), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
    pistol.position.set(0.62, 1.62, 0.45); pistol.visible = false;
    this.pistolMesh = pistol; this.playerMesh.add(pistol);
  },

  restoreGaragedCars() {
    (state.player.garagedCars || []).forEach(gc => {
      const mesh = this.createCarMesh(gc.color || 0xef4444, gc.neon || false);
      mesh.position.set(gc.x, 0, gc.z);
      mesh.rotation.y = gc.rotY || 0;
      this.scene.add(mesh);
      this.traffic.push({ mesh, dir: 1, speed: 0, parked: true, color: gc.color || 0xef4444, saved: true });
    });
  },

  setMissionMarker(x, z) {
    if (this.missionMarker) { this.scene.remove(this.missionMarker); this.missionMarker = null; }
    if (x == null || z == null) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
    m.position.set(x, 1.2, z); this.scene.add(m);
    this.missionMarker = m;
  },

  spawnEventCrate(x, z) {
    if (this.eventCrateMesh) this.scene.remove(this.eventCrateMesh);
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.0, 2.4), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
    box.position.y = 1.0;
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 18), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.45 }));
    beacon.position.y = 9;
    g.add(box, beacon);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.eventCrateMesh = g;
  },

  clearEventCrate() {
    if (this.eventCrateMesh) { this.scene.remove(this.eventCrateMesh); this.eventCrateMesh = null; }
  },

  addBoxCollider(x, z, w, d) {
    this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  },

  canMoveTo(x, z, radius = 0.8) {
    const h = GAME_CONFIG.worldHalf - 2;
    if (x < -h || x > h || z < -h || z > h) return false;
    const inRiver = x + radius > GAME_CONFIG.riverMinX && x - radius < GAME_CONFIG.riverMaxX;
    const onBridge = z >= GAME_CONFIG.bridgeMinZ + 0.5 && z <= GAME_CONFIG.bridgeMaxZ - 0.5;
    const onRaft = z >= GAME_CONFIG.raftZ - 4 && z <= GAME_CONFIG.raftZ + 4;
    if (inRiver && !onBridge && !onRaft) return false;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) return false;
    }
    return true;
  },

  buildTerrain() {
    const west = new THREE.Mesh(new THREE.BoxGeometry(108, 1, 240), new THREE.MeshLambertMaterial({ color: 0x65a30d }));
    west.position.set(-66, -0.5, 0); west.receiveShadow = true; this.scene.add(west);
    const east = new THREE.Mesh(new THREE.BoxGeometry(108, 1, 240), new THREE.MeshLambertMaterial({ color: 0x64748b }));
    east.position.set(66, -0.5, 0); east.receiveShadow = true; this.scene.add(east);

    this.waterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 240, 8, 24),
      new THREE.MeshPhongMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.82, shininess: 90 })
    );
    this.waterMesh.rotation.x = -Math.PI / 2; this.waterMesh.position.y = -0.35; this.scene.add(this.waterMesh);

    const roadMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const mainRoad = new THREE.Mesh(new THREE.BoxGeometry(228, 0.14, 15), roadMat);
    mainRoad.position.set(0, 0.02, 0); mainRoad.receiveShadow = true; this.scene.add(mainRoad);

    [-46, 44].forEach(z => {
      const rW = new THREE.Mesh(new THREE.BoxGeometry(96, 0.14, 10), roadMat);
      rW.position.set(-62, 0.02, z); rW.receiveShadow = true; this.scene.add(rW);
      const rE = new THREE.Mesh(new THREE.BoxGeometry(96, 0.14, 10), roadMat);
      rE.position.set(62, 0.02, z); rE.receiveShadow = true; this.scene.add(rE);
    });
    [-58, 58].forEach(x => {
      const vR = new THREE.Mesh(new THREE.BoxGeometry(9, 0.14, 110), roadMat);
      vR.position.set(x, 0.02, 0); vR.receiveShadow = true; this.scene.add(vR);
    });

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(28, 0.5, 17), new THREE.MeshLambertMaterial({ color: 0x475569 }));
    bridge.position.set(0, -0.15, 0); this.scene.add(bridge);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 7), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    pole.position.set(0, 3.5, -8); this.scene.add(pole);
    this.flagMesh = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.4, 0.15), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.flagMesh.position.set(1.4, 6.2, -8); this.scene.add(this.flagMesh);
    this.places.push({ id: "flag", label: "Reclamar Bandera (+10%)", emoji: "🚩", type: "flag", x: 0, z: -6.5, radius: 5 });

    const raft = new THREE.Mesh(new THREE.BoxGeometry(25, 0.4, 8), new THREE.MeshLambertMaterial({ color: 0x92400e }));
    raft.position.set(0, -0.1, GAME_CONFIG.raftZ); this.scene.add(raft);
    this.places.push({ id: "raft", label: "Balsa Ilegal", emoji: "🛶", type: "raft", x: 0, z: GAME_CONFIG.raftZ, radius: 8 });

    [[-16, -24, "pesca_p"], [16, -24, "pesca_o"]].forEach(([x, z, id]) => {
      const dock = new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, 6), new THREE.MeshLambertMaterial({ color: 0x78350f }));
      dock.position.set(x, 0.15, z); this.scene.add(dock);
      const booth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 2.2), new THREE.MeshLambertMaterial({ color: 0x0284c7 }));
      booth.position.set(x + (x < 0 ? -4 : 4), 1.4, z); this.scene.add(booth);
      this.places.push({ id, label: "Vitrina / Pesca ($500)", emoji: "🎣", type: "fishing", x, z, radius: 6.5 });
    });

    [[-98, 86, "cultivo_p", "Cultivos Pueblo"], [98, 86, "cultivo_o", "Cultivos Orden"]].forEach(([x, z, id, label]) => {
      const field = new THREE.Mesh(new THREE.BoxGeometry(20, 0.25, 16), new THREE.MeshLambertMaterial({ color: 0x713f12 }));
      field.position.set(x, 0.12, z); this.scene.add(field);
      for (let i = -7; i <= 7; i += 4.5) {
        const row = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 13), new THREE.MeshLambertMaterial({ color: 0x16a34a }));
        row.position.set(x + i, 0.55, z); this.scene.add(row);
      }
      this.places.push({ id, label, emoji: "🌾", type: "farm", x, z, radius: 10 });
    });
  },

  buildBuilding(x, z, id, label, emoji, type, color, w = 10, d = 8, h = 5) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    base.position.y = h / 2; g.add(base);

    const winMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
    const winGeo = new THREE.BoxGeometry(1.3, 1.1, 0.16);
    const faceZ = z < 0 ? d / 2 + 0.05 : -d / 2 - 0.05;
    [-w * 0.25, w * 0.25].forEach(wx => {
      const win = new THREE.Mesh(winGeo, winMat);
      win.position.set(wx, Math.min(2.6, h * 0.55), faceZ);
      g.add(win);
    });
    this.windowLights.push(winMat);

    if (type === "hospital") {
      const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.2, 0.35), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 0.35), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      crossV.position.set(0, h + 1.1, d / 2 - 0.1); crossH.position.set(0, h + 1.1, d / 2 - 0.1);
      g.add(crossV, crossH);
    } else if (type === "police_station") {
      const lightL = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.8), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
      const lightR = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      lightL.position.set(-0.7, h + 0.3, 0); lightR.position.set(0.7, h + 0.3, 0);
      g.add(lightL, lightR);
    } else if (type === "shop" || type === "hardware") {
      const awning = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.35, 1.8), new THREE.MeshLambertMaterial({ color: type === "hardware" ? 0xf59e0b : 0xef4444 }));
      awning.position.set(0, 2.8, d / 2 + 0.6); g.add(awning);
    } else if (type === "governor") {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.8, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
      dome.position.set(0, h, 0); g.add(dome);
    }

    g.position.set(x, 0, z); this.scene.add(g);
    this.addBoxCollider(x, z, w, d);
    this.places.push({ id, label, emoji, type, x, z: z + (z < 0 ? d / 2 + 2.5 : -d / 2 - 2.5), radius: 6.2 });
  },

  buildHousePlot(x, z, id, label, price, kind = "bot_work") {
    const g = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.35, 9), new THREE.MeshLambertMaterial({ color: kind === "empty_lot" ? 0x4ade80 : 0x94a3b8 }));
    floor.position.y = 0.18; g.add(floor);
    const garagePad = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.12, 6), new THREE.MeshLambertMaterial({ color: 0x334155 }));
    garagePad.position.set(6.8, 0.12, 0); g.add(garagePad);

    const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.2, 0.2), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    signPost.position.set(0, 1.1, 3.8);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.0, 0.18), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    signBoard.position.set(0, 2.2, 3.8);
    const forSaleSign = new THREE.Group(); forSaleSign.add(signPost, signBoard);
    forSaleSign.visible = kind === "empty_lot"; g.add(forSaleSign);

    const walls = new THREE.Mesh(new THREE.BoxGeometry(8, 3.6, 7), new THREE.MeshLambertMaterial({ color: 0xfed7aa }));
    walls.position.y = 1.9; walls.visible = false; g.add(walls);

    const winMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
    const winGroup = new THREE.Group();
    [[-2.2, 2.2, 3.56], [2.2, 2.2, 3.56], [-2.2, 2.2, -3.56], [2.2, 2.2, -3.56]].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.0, 0.14), winMat);
      w.position.set(wx, wy, wz);
      winGroup.add(w);
    });
    winGroup.visible = false;
    g.add(winGroup);
    this.windowLights.push(winMat);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(6.3, 2.6, 4), new THREE.MeshLambertMaterial({ color: 0xb91c1c }));
    roof.position.y = 5.0; roof.rotation.y = Math.PI / 4; roof.visible = false; g.add(roof);

    g.position.set(x, 0, z); this.scene.add(g);
    this.houseMeshes[id] = { walls, winGroup, roof, forSaleSign, kind };
    this.places.push({
      id, label, kind, price, emoji: kind === "empty_lot" ? "🟩" : "🧱",
      type: "house", x, z: z + (z < 0 ? 6.5 : -6.5), radius: 7.5
    });
  },

  updateHouseVisuals() {
    Object.entries(this.houseMeshes).forEach(([id, parts]) => {
      const h = state.houses[id] || { progress: parts.kind === "bot_work" ? 10 : 0, owner: null };
      parts.walls.visible = h.progress >= 40;
      parts.winGroup.visible = h.progress >= 40;
      parts.roof.visible = h.progress >= 100;
      parts.forSaleSign.visible = !h.owner && (parts.kind === "empty_lot" || h.progress >= 100);
      const p = this.places.find(pl => pl.id === id);
      if (p) {
        if (h.progress >= 100) {
          p.emoji = h.owner ? "🏠" : "🏡";
          p.label = h.owner ? `Casa de @${h.owner}` : "Casa Terminada (Garaje)";
        } else {
          p.emoji = parts.kind === "empty_lot" ? "🟩" : "🧱";
          if (h.owner) p.label = `En construcción (${h.progress}%)`;
        }
      }
    });
  },

  buildCities() {
    // --- CIUDAD DEL PUEBLO ---
    this.buildBuilding(-34, -18, "tienda_p", "Tienda Pueblo", "🏪", "shop", 0xfacc15, 9, 7, 4.4);
    this.buildBuilding(-48, -18, "ferret_p", "Ferretería Pueblo", "🛠️", "hardware", 0xd97706, 9, 7, 4.4);
    this.buildBuilding(-76, -18, "hotel_p", "Hotel La Plaza", "🏨", "hotel", 0xf97316, 10, 8, 6.2);
    this.buildBuilding(-96, -18, "pol_p", "Estación Policía Pueblo", "🚔", "police_station", 0x1e3a8a, 10, 8, 5.2);

    this.buildBuilding(-76, 18, "hosp_p", "Hospital Pueblo", "🏥", "hospital", 0xf8fafc, 11, 8, 5.2);
    this.buildBuilding(-34, 18, "taller_p", "Taller Pueblo", "🔧", "workshop", 0x334155, 10, 8, 4.6);
    this.buildBuilding(-56, -42, "gov_p", "Gobernación (El Profe)", "🏛️", "governor", 0x854d0e, 12, 9, 6);
    this.buildBuilding(-96, -64, "black_market", "Clandestino / Armas (Nv 6+)", "🕶️", "illegal", 0x18181b, 7, 6, 3.6);

    this.buildHousePlot(-96, -34, "lote_pol_p1", "Lote Policía Pueblo 1", 25000, "empty_lot");
    this.buildHousePlot(-80, -34, "lote_pol_p2", "Lote Policía Pueblo 2", 26000, "empty_lot");
    this.buildHousePlot(-34, -64, "obra_p1", "Obra Bot Pueblo 1", 40000, "bot_work");
    this.buildHousePlot(-76, -64, "obra_p2", "Obra Bot Pueblo 2", 45000, "bot_work");
    this.buildHousePlot(-34, 62, "lote_p1", "Lote Vacío (Garaje)", 28000, "empty_lot");
    this.buildHousePlot(-76, 62, "lote_p2", "Lote Vacío (Garaje)", 32000, "empty_lot");

    // --- CIUDAD DEL ORDEN ---
    this.buildBuilding(34, -18, "tienda_o", "Supermercado Orden", "🏪", "shop", 0x3b82f6, 9, 7, 4.4);
    this.buildBuilding(48, -18, "ferret_o", "Ferretería Orden", "🛠️", "hardware", 0xd97706, 9, 7, 4.4);
    this.buildBuilding(76, -18, "hotel_o", "Hotel Torre Azul", "🏨", "hotel", 0x1d4ed8, 10, 8, 6.2);
    this.buildBuilding(96, -18, "pol_o", "Estación Policía Orden", "🚔", "police_station", 0x1e3a8a, 10, 8, 5.2);

    this.buildBuilding(76, 18, "hosp_o", "Clínica Central", "🏥", "hospital", 0xf8fafc, 11, 8, 5.2);
    this.buildBuilding(34, 18, "taller_o", "Taller Orden", "🔧", "workshop", 0x334155, 10, 8, 4.6);
    this.buildBuilding(56, -42, "gov_o", "Gobernación (Abel)", "🏛️", "governor", 0x1e3a8a, 12, 9, 6);

    this.buildHousePlot(96, -34, "lote_pol_o1", "Lote Policía Orden 1", 38000, "empty_lot");
    this.buildHousePlot(80, -34, "lote_pol_o2", "Lote Policía Orden 2", 40000, "empty_lot");
    this.buildHousePlot(34, -64, "obra_o1", "Obra Bot Orden 1", 60000, "bot_work");
    this.buildHousePlot(76, -64, "lote_o1", "Lote Vacío (Garaje)", 45000, "empty_lot");
    this.buildHousePlot(34, 62, "lote_o2", "Lote Vacío (Garaje)", 50000, "empty_lot");

    const park = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 10), new THREE.MeshLambertMaterial({ color: 0x22c55e }));
    park.position.set(76, 0.1, 62); this.scene.add(park);
    this.places.push({ id: "park_o", label: "Parque Entrenamiento", emoji: "💪", type: "gym", x: 76, z: 62, radius: 6 });
  },

  createHumanoid(torsoColor = 0xeab308, isFemale = false) {
    const g = new THREE.Group();
    const skin = new THREE.MeshLambertMaterial({ color: 0xf1c27d });
    const hair = new THREE.MeshLambertMaterial({ color: isFemale ? 0x451a03 : 0x1f2937 });
    const shirt = new THREE.MeshLambertMaterial({ color: torsoColor });
    const pants = new THREE.MeshLambertMaterial({ color: 0x0f172a });

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 14), skin); head.position.y = 2.65; g.add(head);
    const hairMesh = new THREE.Mesh(isFemale ? new THREE.SphereGeometry(0.45, 12, 10) : new THREE.SphereGeometry(0.43, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairMesh.position.y = isFemale ? 2.58 : 2.7; g.add(hairMesh);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(isFemale ? 0.78 : 0.9, 1.05, 0.42), shirt); torso.position.y = 1.7; g.add(torso);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), skin); armL.position.set(-0.58, 1.65, 0);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), skin); armR.position.set(0.58, 1.65, 0);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.05, 0.32), pants); legL.position.set(-0.22, 0.58, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.05, 0.32), pants); legR.position.set(0.22, 0.58, 0);
    g.add(armL, armR, legL, legR);
    g.userData = { armL, armR, legL, legR, walkPhase: Math.random() * Math.PI * 2 };
    return g;
  },

  animateHumanoid(mesh, speed, dt) {
    if (!mesh || !mesh.userData) return;
    const { armL, armR, legL, legR } = mesh.userData;
    if (speed > 0.3) {
      // Fase propia por personaje: caminado natural y sin acelerarse
      mesh.userData.walkPhase = (mesh.userData.walkPhase || 0) + dt * (speed > 10 ? 7.0 : 4.5);
      const s = Math.sin(mesh.userData.walkPhase) * 0.28;
      armL.rotation.x = s * 0.8; armR.rotation.x = -s * 0.8;
      legL.rotation.x = -s; legR.rotation.x = s;
    } else {
      armL.rotation.x *= 0.82; armR.rotation.x *= 0.82;
      legL.rotation.x *= 0.82; legR.rotation.x *= 0.82;
    }
  },

  createCarMesh(colorHex = 0xef4444, neon = false, isPoliceCar = false) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.95, 2.2), new THREE.MeshLambertMaterial({ color: isPoliceCar ? 0x0f172a : colorHex }));
    body.position.y = 0.85; car.add(body);

    if (isPoliceCar) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.97, 2.24), new THREE.MeshLambertMaterial({ color: 0xffffff }));
      stripe.position.y = 0.85; car.add(stripe);
    }

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.78, 1.92), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    cabin.position.set(-0.15, 1.65, 0); car.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 1.8), new THREE.MeshLambertMaterial({ color: isPoliceCar ? 0xffffff : colorHex }));
    roof.position.set(-0.15, 2.06, 0); car.add(roof);

    if (isPoliceCar) {
      const sirenL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.65), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
      const sirenR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.65), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      sirenL.position.set(-0.15, 2.22, 0.35);
      sirenR.position.set(-0.15, 2.22, -0.35);
      car.add(sirenL, sirenR);
      car.userData = { sirenL, sirenR };
    }

    const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.32, 12);
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.34, 8);
    const rimMat = new THREE.MeshBasicMaterial({ color: 0xd1d5db });
    [[1.35, 1.12], [1.35, -1.12], [-1.35, 1.12], [-1.35, -1.12]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2; w.position.set(wx, 0.45, wz);
      const r = new THREE.Mesh(rimGeo, rimMat);
      r.rotation.x = Math.PI / 2; r.position.set(wx, 0.45, wz);
      car.add(w, r);
    });

    const headL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.48), new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));
    const headR = headL.clone();
    headL.position.set(2.2, 0.85, 0.68); headR.position.set(2.2, 0.85, -0.68);
    const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 0.46), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    const tailR = tailL.clone();
    tailL.position.set(-2.2, 0.85, 0.68); tailR.position.set(-2.2, 0.85, -0.68);
    car.add(headL, headR, tailL, tailR);

    const plateF = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.72), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    const plateB = plateF.clone();
    plateF.position.set(2.22, 0.56, 0); plateB.position.set(-2.22, 0.56, 0);
    car.add(plateF, plateB);

    if (neon) {
      const under = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 1.8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      under.position.set(0, 0.34, 0); car.add(under);
    }

    return car;
  },

  buildTraffic() {
    [
      { x: -60, dir: 1, color: 0xef4444 },
      { x: 60, dir: -1, color: 0x3b82f6 },
      { x: -20, dir: 1, color: 0xf59e0b },
      { x: 25, dir: -1, color: 0x10b981 }
    ].forEach(c => {
      const mesh = this.createCarMesh(c.color, false, false);
      mesh.position.set(c.x, 0, c.dir === 1 ? 3.8 : -3.8);
      mesh.rotation.y = c.dir === 1 ? 0 : Math.PI;
      this.scene.add(mesh);
      this.traffic.push({ mesh, dir: c.dir, speed: 12, parked: false, color: c.color });
    });
  },

  buildPoliceCars() {
    [
      { x: -75, z: -46, dir: 1, homeX: -75, homeZ: -46 },
      { x: 75, z: -46, dir: -1, homeX: 75, homeZ: -46 },
      { x: -30, z: 44, dir: -1, homeX: -30, homeZ: 44 }
    ].forEach(p => {
      const mesh = this.createCarMesh(0x0f172a, false, true);
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = p.dir === 1 ? 0 : Math.PI;
      this.scene.add(mesh);
      this.policeCars.push({
        mesh, dir: p.dir, homeX: p.homeX, homeZ: p.homeZ,
        hitCd: 0, hp: 350, dead: false, respawnAt: 0
      });
    });
  },

  buildNPCs() {
    const phrases = [
      "¡Qué calor hace hoy!", "En la ferretería venden baldes",
      "¡Cuidado con los toros si ordeñas!", "Buen día vecino",
      "Un hueso doma a los perros callejeros", "En la finca hay vacas"
    ];
    [
      { x: -34, z: -60, color: 0xf59e0b },
      { x: -76, z: -60, color: 0xf59e0b },
      { x: -45, z: 12, color: 0xeab308 },
      { x: -22, z: -12, color: 0xf97316 },
      { x: 34, z: -60, color: 0x38bdf8 },
      { x: 76, z: -60, color: 0x38bdf8 },
      { x: 45, z: 12, color: 0x60a5fa },
      { x: 22, z: -12, color: 0x0ea5e9 }
    ].forEach((n, idx) => {
      const m = this.createHumanoid(n.color, idx % 2 === 1);
      m.position.set(n.x, 0, n.z); this.scene.add(m);
      this.npcs.push({
        mesh: m, dir: idx % 2 === 0 ? 1 : -1, baseX: n.x, baseZ: n.z,
        hitCd: 0, hp: 60, dead: false, respawnAt: 0,
        panicUntil: 0, panicVx: 0, panicVz: 0,
        phrase: phrases[idx % phrases.length]
      });
    });
  },

  buildPoliceBots() {
    [
      [-46, 8], [-16, -8], [-86, -12], [-96, -8],
      [46, -8], [16, 8], [86, -12], [96, -8]
    ].forEach(([x, z]) => {
      const m = this.createHumanoid(0x1e3a8a, false);
      m.position.set(x, 0, z); this.scene.add(m);
      this.policeBots.push({ mesh: m, homeX: x, homeZ: z, hitCd: 0, hp: 220, dead: false, respawnAt: 0 });
    });
  },

  alertNearbyNPCs(x, z) {
    this.npcs.forEach(n => {
      if (n.dead) return;
      const dx = n.mesh.position.x - x;
      const dz = n.mesh.position.z - z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < 26) {
        n.panicUntil = Date.now() + 6000;
        n.panicVx = (dx / d) * 11;
        n.panicVz = (dz / d) * 11;
      }
    });
  },

  spawnFleeingBot(x, z) {
    const m = this.createHumanoid(0xef4444, false);
    m.position.set(x, 0, z); this.scene.add(m);
    const ang = Math.random() * Math.PI * 2;
    this.fleeingBots.push({ mesh: m, vx: Math.cos(ang) * 11, vz: Math.sin(ang) * 11, life: 7 });
  },

  spawnTracer(x, z, rotY) {
    const geo = new THREE.BoxGeometry(0.12, 0.12, 16);
    const mat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    const t = new THREE.Mesh(geo, mat);
    t.position.set(x + Math.sin(rotY) * 8, 1.6, z + Math.cos(rotY) * 8);
    t.rotation.y = rotY;
    this.scene.add(t);
    this.tracers.push({ mesh: t, life: 0.12 });
  },

  syncOtherPlayers(data) {
    Object.keys(this.otherMeshes).forEach(id => {
      if (!data[id]) { this.scene.remove(this.otherMeshes[id]); delete this.otherMeshes[id]; }
    });
    Object.entries(data).forEach(([id, p]) => {
      if (!this.otherMeshes[id]) {
        this.otherMeshes[id] = this.createHumanoid(p.faction === "orden" ? 0x2563eb : 0xeab308, p.gender === "mujer");
        this.scene.add(this.otherMeshes[id]);
      }
      const m = this.otherMeshes[id];
      m.position.x += (p.x - m.position.x) * 0.25;
      m.position.z += (p.z - m.position.z) * 0.25;
      m.rotation.y = p.rotY || 0;
    });
  },

  updateFlagVisual() {
    if (!this.flagMesh) return;
    const c = state.bridgeFlag === "pueblo" ? 0xfacc15 : state.bridgeFlag === "orden" ? 0x3b82f6 : 0xffffff;
    this.flagMesh.material.color.setHex(c);
    const el = document.getElementById("hud-flag-status");
    if (el) {
      el.textContent =
        state.bridgeFlag === "libre" ? "🏳️ Puente libre" : state.bridgeFlag === "pueblo" ? "🚩 Pueblo (+10%)" : "🚩 Orden (+10%)";
    }
  }
};

// LÓGICA DEL JUEGO
const Game = {
  lastSave: 0, lastNet: 0,

  toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  },

  getSectorLabel() {
    const city = state.player.x < 0 ? "Pueblo" : "Orden";
    const street = state.player.z < -26 ? "Calle Norte" : state.player.z > 24 ? "Calle Sur" : "Av. Principal";
    return `${city} · ${street}`;
  },

  saveProfile() {
    const key = state.player.user;
    if (!key) return;
    state.player.lastSeen = Date.now();
    const p = { ...state.player };
    NetSync.saveUserProfile(key, p);
    const local = JSON.parse(localStorage.getItem("db_user_" + key) || "{}");
    local.profile = p;
    localStorage.setItem("db_user_" + key, JSON.stringify(local));
  },

  updateWeaponButton() {
    const btn = document.getElementById("btn-attack");
    const w = state.player.equippedWeapon;
    if (World3D.knifeMesh) World3D.knifeMesh.visible = w === "cuchillo";
    if (World3D.pistolMesh) World3D.pistolMesh.visible = w === "pistola";
    if (!btn) return;
    if (w === "pistola") btn.textContent = "🔫 Disparar";
    else if (w === "cuchillo") btn.textContent = "🔪 Acuchillar";
    else btn.textContent = "👊 Golpear";
  },

  useWeapon() {
    const w = state.player.equippedWeapon || "puño";
    state.attackAnimTime = 0.25;
    const isGun = w === "pistola";
    const isKnife = w === "cuchillo";
    const range = isGun ? 28 : isKnife ? 4.8 : 3.8;
    const dmg = isGun ? 32 : isKnife ? (15 + Math.floor(state.player.strength * 0.8)) : (8 + Math.floor(state.player.strength * 0.4));

    if (isGun) {
      SoundFX.shot();
      World3D.spawnTracer(state.player.x, state.player.z, state.player.rotY);
      World3D.alertNearbyNPCs(state.player.x, state.player.z);
    } else {
      SoundFX.hit();
    }

    let hitSomething = false;
    Object.values(state.otherPlayers).forEach(op => {
      if (Math.hypot(op.x - state.player.x, op.z - state.player.z) <= range) {
        NetSync.sendCombatHit(op.user, dmg, w);
        hitSomething = true;
        showToast(`🎯 Impactaste a @${op.user} (-${dmg} HP)`);
      }
    });

    World3D.policeBots.forEach(pb => {
      if (!pb.dead && Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) <= range) {
        pb.hp -= dmg; hitSomething = true;
        state.player.wantedUntil = Date.now() + 40000;
        World3D.alertNearbyNPCs(state.player.x, state.player.z);
        if (pb.hp <= 0) {
          pb.dead = true; pb.respawnAt = Date.now() + 8000; pb.mesh.visible = false;
          state.player.money += 4000;
          showToast("👮 Policía eliminado (+$4.000)");
        } else {
          showToast(`🎯 Policía -${dmg} HP (${pb.hp}/220)`);
        }
      }
    });

    World3D.policeCars.forEach(pc => {
      if (!pc.dead && Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z) <= range + 1.5) {
        pc.hp -= dmg; hitSomething = true;
        state.player.wantedUntil = Date.now() + 45000;
        if (pc.hp <= 0) {
          pc.dead = true; pc.respawnAt = Date.now() + 12000; pc.mesh.visible = false;
          state.player.money += 7500;
          showToast("🚓 ¡Patrulla destruida! (+$7.500)");
        } else {
          showToast(`🚓 Patrulla -${dmg} HP (${pc.hp}/350)`);
        }
      }
    });

    World3D.bulls.forEach(b => {
      if (!b.dead && Math.hypot(b.mesh.position.x - state.player.x, b.mesh.position.z - state.player.z) <= range) {
        b.hp -= dmg; hitSomething = true;
        state.bullsAngryUntil = Date.now() + 25000;
        if (b.hp <= 0) {
          b.dead = true; b.respawnAt = Date.now() + 15000; b.mesh.visible = false;
          state.player.money += 3500;
          showToast("🐂 Toro derrotado (+$3.500)");
        } else {
          showToast(`🐂 ¡Toro enfurecido! -${dmg} HP (${b.hp}/90)`);
        }
      }
    });

    World3D.cows.forEach(c => {
      if (Math.hypot(c.mesh.position.x - state.player.x, c.mesh.position.z - state.player.z) <= range) {
        hitSomething = true;
        state.bullsAngryUntil = Date.now() + 25000;
        showToast("🐄 ¡Le pegaste a la vaca! Los toros se enfurecieron.");
      }
    });

    World3D.npcs.forEach(n => {
      if (!n.dead && Math.hypot(n.mesh.position.x - state.player.x, n.mesh.position.z - state.player.z) <= range) {
        n.hp -= dmg; hitSomething = true;
        World3D.alertNearbyNPCs(state.player.x, state.player.z);
        if (n.hp <= 0) {
          n.dead = true; n.respawnAt = Date.now() + 8000; n.mesh.visible = false;
          state.player.money += 1500;
          showToast("💥 Peatón eliminado (+$1.500)");
        } else {
          showToast(`🎯 Peatón -${dmg} HP (${n.hp}/60)`);
        }
      }
    });

    if (!hitSomething) showToast(isGun ? "🔫 Disparo al aire" : isKnife ? "🔪 Tajo al aire" : "👊 Golpe al aire");
  },

  registerPoliceHit(dmg, msg) {
    const now = Date.now();
    // Si han pasado 30 segundos desde el último golpe policial, se reinicia el contador
    if (now - (state.lastCopHitAt || 0) > 30000) {
      state.copHits = 0;
    }
    state.lastCopHitAt = now;
    state.copHits = (state.copHits || 0) + 1;
    state.player.hp = Math.max(0, state.player.hp - dmg);
    state.shakeTime = 0.22;
    SoundFX.hit();
    showToast(`${msg} (Golpe ${state.copHits}/8)`);
    if (state.copHits >= 8 || state.player.hp <= 0) {
      this.triggerDeath("jail");
    }
  },

  openTimingMiniGame({ title, subtitle, btnLabel, greenStart, greenEnd, speed, onWin, onLose }) {
    if (state.miniGame) return;
    this.openModal(title, `
      <p style="font-size:13px;color:#cbd5e1;margin-bottom:10px;">${subtitle}</p>
      <div style="position:relative;height:28px;background:#0f172a;border-radius:10px;border:1px solid #334155;overflow:hidden;margin-bottom:14px;">
        <div style="position:absolute;left:${greenStart}%;width:${greenEnd - greenStart}%;top:0;bottom:0;background:#22c55e;opacity:0.75;"></div>
        <div id="mg-cursor" style="position:absolute;left:0%;top:0;bottom:0;width:6px;background:#facc15;box-shadow:0 0 8px #fff;"></div>
      </div>
      <button class="btn-primary" id="mg-hit-btn">${btnLabel}</button>
    `);

    let pos = 0, dir = 1;
    const timer = setInterval(() => {
      pos += dir * speed;
      if (pos >= 98) { pos = 98; dir = -1; }
      if (pos <= 0) { pos = 0; dir = 1; }
      const cur = document.getElementById("mg-cursor");
      if (cur) cur.style.left = pos + "%";
    }, 25);

    state.miniGame = { timer };
    const btn = document.getElementById("mg-hit-btn");
    if (btn) {
      btn.onclick = () => {
        clearInterval(timer);
        state.miniGame = null;
        this.closeModal();
        if (pos >= greenStart && pos <= greenEnd) onWin();
        else if (onLose) onLose();
      };
    }
  },

  runTimedAction(type, label, durMs, onDone) {
    if (state.busyAction) return;
    state.busyAction = type;
    if (type === "fish" && World3D.fishingRodGroup) World3D.fishingRodGroup.visible = true;
    if ((type === "work" || type === "farm") && World3D.workSackMesh) World3D.workSackMesh.visible = true;

    const wrap = document.getElementById("action-bar-wrap");
    const fill = document.getElementById("action-bar-fill");
    const lbl = document.getElementById("action-bar-label");
    wrap.classList.remove("hidden");

    const start = Date.now();
    const tick = setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, (elapsed / durMs) * 100);
      const rem = Math.max(0, Math.ceil((durMs - elapsed) / 1000));
      fill.style.width = pct + "%";
      lbl.textContent = `${label}... ${rem}s`;
      if (elapsed >= durMs) {
        clearInterval(tick);
        wrap.classList.add("hidden");
        if (World3D.fishingRodGroup) World3D.fishingRodGroup.visible = false;
        if (World3D.workSackMesh) World3D.workSackMesh.visible = false;
        state.busyAction = null;
        if (onDone) onDone();
      }
    }, 100);
  },

  addXP(amount) {
    state.player.xp += amount;
    const need = state.player.level * 100;
    if (state.player.xp >= need) {
      state.player.xp -= need; state.player.level++;
      SoundFX.coin(); showToast(`🎉 ¡Subiste a Nivel ${state.player.level}!`);
      if (state.player.level === 6) showToast("🕶️ ¡Nivel 6: Clandestino, Armas y Robo de Carros!");
      if (state.player.level === 8) showToast("⭐ ¡Nivel 8 Veterano: +20% Pagos y Descuentos!");
      if (state.player.level === 10) {
        state.player.verified = true;
        showToast("👑 ¡Nivel 10 Patrón: Verificado ✓, +35% Pagos y Policía!");
      }
    }
  },

  cycleCamera() {
    state.camMode = (state.camMode + 1) % 3;
    document.getElementById("cam-label").textContent = ["N", "A", "C"][state.camMode];
  },

  openChatPrompt() {
    const txt = prompt("Mensaje rápido:");
    if (!txt) return;
    state.chatBubbles[state.playerId] = { text: txt.slice(0, 60), ts: Date.now() };
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY);
  },

  sleepStreet() {
    this.runTimedAction("sleep", "😴 Durmiendo en la calle", 4000, () => {
      state.player.energy = Math.min(100, state.player.energy + 25);
      state.player.hp = Math.max(10, state.player.hp - 10);
      showToast("Dormiste en la calle (+25⚡, -10❤️)");
      this.saveProfile(); this.updateHUD();
    });
  },

  toggleMyCar() {
    if (!state.player.ownedCar && state.player.garagedCars.length === 0) return showToast("Compra o roba y guarda un carro");
    if (state.inVehicle) return this.exitVehicle();
    if (!state.myCarMesh) {
      const col = state.player.ownedCar?.color || state.player.garagedCars[0]?.color || 0x22c55e;
      const neon = !!state.player.ownedCar?.neon;
      state.myCarMesh = World3D.createCarMesh(col, neon);
      World3D.scene.add(state.myCarMesh);
    }
    state.inVehicle = { mesh: state.myCarMesh, parked: true, owned: true, color: state.player.ownedCar?.color || 0x22c55e };
    document.getElementById("btn-exit-car").classList.remove("hidden");
    document.getElementById("btn-store-car").classList.remove("hidden");
    showToast("🚙 Conduciendo tu carro propio");
  },

  upgradeMyCar(kind, cost) {
    if (!state.player.ownedCar) return showToast("Primero compra un carro en el taller");
    if (state.player.money < cost) return showToast("Dinero insuficiente");
    state.player.money -= cost;
    if (kind === "neon") state.player.ownedCar.neon = !state.player.ownedCar.neon;
    if (kind === "color") state.player.ownedCar.color = Math.floor(Math.random() * 0xffffff);
    if (kind === "engine") state.player.ownedCar.engineLvl = (state.player.ownedCar.engineLvl || 1) + 1;
    if (state.myCarMesh) { World3D.scene.remove(state.myCarMesh); state.myCarMesh = null; }
    state.myCarMesh = World3D.createCarMesh(state.player.ownedCar.color, !!state.player.ownedCar.neon);
    World3D.scene.add(state.myCarMesh);
    SoundFX.coin(); showToast("✨ ¡Mejora visual aplicada a tu carro!");
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },

  storeCurrentCar() {
    if (!state.inVehicle) return;
    const saved = { x: Number(state.player.x.toFixed(2)), z: Number(state.player.z.toFixed(2)), rotY: Number(state.player.rotY.toFixed(2)), color: state.inVehicle.color || 0xef4444, neon: !!state.player.ownedCar?.neon };
    state.player.garagedCars = state.player.garagedCars || [];
    state.player.garagedCars.push(saved);
    state.inVehicle.parked = true;
    state.inVehicle = null;
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
    document.getElementById("btn-spawn-car").classList.remove("hidden");
    this.saveProfile();
    showToast("🅿️ Carro guardado permanentemente");
  },

  exitVehicle() {
    if (!state.inVehicle) return;
    state.inVehicle.parked = true;
    state.inVehicle = null;
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
    showToast("🚗 Carro estacionado aquí");
  },

  closeModal() {
    if (state.miniGame) { clearInterval(state.miniGame.timer); state.miniGame = null; }
    document.getElementById("action-modal").classList.add("hidden");
  },
  openModal(title, html) {
    document.getElementById("modal-title").textContent = title;
    document.getElementById("modal-body").innerHTML = html;
    document.getElementById("action-modal").classList.remove("hidden");
  },

  triggerDeath(cause = "hospital") {
    state.dead = true;
    state.deathCause = cause;
    state.copHits = 0;
    state.lastCopHitAt = 0;

    if (cause === "jail") {
      const lost = Math.round(state.player.money * 0.10);
      state.player.money = Math.max(0, state.player.money - lost);
      const hadWeapons = (state.player.bag.cuchillo || 0) > 0 || (state.player.bag.pistola || 0) > 0;
      state.player.bag.cuchillo = 0;
      state.player.bag.pistola = 0;
      state.player.equippedWeapon = null;
      this.updateWeaponButton();

      document.getElementById("death-title").textContent = "🚔 CAPTURADO POR LA POLICÍA";
      document.getElementById("death-summary").textContent =
        `Te capturaron tras 8 golpes. Perdiste ${fmtCOP(lost)} (10%)${hadWeapons ? " y todas tus armas" : ""}.`;
      document.getElementById("death-btn").textContent = "🚔 Salir de la Estación de Policía";
    } else {
      const lost = Math.round(state.player.money * 0.15);
      state.player.money = Math.max(0, state.player.money - lost);

      const bagKeys = Object.keys(state.player.bag || {}).filter(k => (state.player.bag[k] || 0) > 0);
      let lostItemTxt = "";
      if (bagKeys.length > 0) {
        const randKey = bagKeys[Math.floor(Math.random() * bagKeys.length)];
        state.player.bag[randKey]--;
        lostItemTxt = ` y 1 ${randKey}`;
        if (state.player.equippedWeapon === randKey && state.player.bag[randKey] <= 0) {
          state.player.equippedWeapon = null;
          this.updateWeaponButton();
        }
      }

      document.getElementById("death-title").textContent = "💀 CAÍSTE INCONSCIENTE";
      document.getElementById("death-summary").textContent = `Perdiste ${fmtCOP(lost)}${lostItemTxt} al ser derrotado.`;
      document.getElementById("death-btn").textContent = "🏥 Reaparecer en el Hospital";
    }
    document.getElementById("death-screen").classList.remove("hidden");
    this.saveProfile();
  },

  respawnAfterDown() {
    state.dead = false;
    state.copHits = 0;
    state.lastCopHitAt = 0;
    state.player.hp = getMaxHP(); state.player.hunger = 60; state.player.thirst = 60; state.player.energy = 50;
    state.player.wantedUntil = 0;
    if (state.deathCause === "jail") {
      state.player.x = state.player.faction === "pueblo" ? -96 : 96;
      state.player.z = -10;
      showToast("🚔 Reapareciste en la Estación de Policía");
    } else {
      state.player.x = state.player.faction === "pueblo" ? -76 : 76;
      state.player.z = 11;
      showToast("🏥 Reapareciste en el hospital");
    }
    state.inVehicle = null;
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
    document.getElementById("death-screen").classList.add("hidden");
    this.saveProfile(); this.updateHUD();
  },

  startFishing() {
    if (state.busyAction) return;
    if ((state.player.rodUses || 0) <= 0) {
      if (state.player.money < GAME_CONFIG.rodRentCost) return showToast("Necesitas $500 para la vara");
      state.player.money -= GAME_CONFIG.rodRentCost;
      state.player.rodUses = 5;
      showToast("🎣 Vitrina: Alquilaste vara x5 ($500)");
      this.updateHUD();
    }
    state.player.rodUses--;
    this.openTimingMiniGame({
      title: "🎣 Minijuego de Pesca",
      subtitle: "Toca el botón justo cuando la barra amarilla pase por la zona verde.",
      btnLabel: "🎣 ¡Jalar Anzuelo!",
      greenStart: 36, greenEnd: 64, speed: 2.3,
      onWin: () => {
        state.player.bag.pescado = (state.player.bag.pescado || 0) + 1;
        this.addXP(30); SoundFX.coin();
        showToast("🐟 ¡Atrapaste un pescado! (+30 XP)");
        this.saveProfile(); this.updateHUD();
      },
      onLose: () => { SoundFX.hit(); showToast("💦 Se soltó el pez..."); }
    });
  },

  startFarming() {
    if (state.busyAction) return;
    const ms = Math.max(3000, 5000 - Math.max(0, state.player.strength - 10) * 80);
    this.runTimedAction("farm", "🌾 Cosechando cultivo", ms, () => {
      state.player.bag.cosecha = (state.player.bag.cosecha || 0) + 1;
      const pay = Math.round(2500 * getPayMultiplier());
      state.player.money += pay;
      this.addXP(30); SoundFX.coin();
      showToast(`🌾 +1 Cosecha y +${fmtCOP(pay)}`);
      this.saveProfile(); this.updateHUD();
    });
  },

  startIllegalMission() {
    const dest = Math.random() > 0.5 ? { x: 88, z: 32, name: "Muelle Este" } : { x: -88, z: 32, name: "Callejón Oeste" };
    state.activeMission = { x: dest.x, z: dest.z, reward: Math.round(18000 * getPayMultiplier()), label: `Entrega en ${dest.name}` };
    World3D.setMissionMarker(dest.x, dest.z);
    document.getElementById("hud-mission").textContent = `📦 ${dest.name}`;
    document.getElementById("hud-mission").classList.remove("hidden");
    showToast(`📦 Misión iniciada: lleva el paquete a ${dest.name}`);
    this.closeModal();
  },

  interact() {
    const t = state.nearbyTarget;
    if (!t || state.busyAction) return;

    if (t.type === "street_dog") {
      if (state.player.hasDog) return showToast("🐕 Ya tienes un perro fiel contigo.");
      if ((state.player.bag.hueso || 0) <= 0) return showToast("🦴 Necesitas un Hueso de la tienda para domarlo.");
      state.player.bag.hueso--;
      state.player.hasDog = true;
      t.ref.tamed = true;
      t.ref.mesh.visible = false;
      World3D.spawnPetDog();
      SoundFX.bark();
      showToast("🐕 ¡Domaste al perro callejero! Ahora te sigue y defiende.");
      this.saveProfile(); this.updateHUD();
    } else if (t.type === "cow") {
      if ((state.player.bag.balde || 0) <= 0) return showToast("🪣 Compra un Balde en la Ferretería para ordeñar.");
      this.runTimedAction("work", "🐄 Ordeñando vaca", 3500, () => {
        state.player.bag.leche = (state.player.bag.leche || 0) + 1;
        state.bullsAngryUntil = Date.now() + 25000;
        this.addXP(20); SoundFX.alert();
        showToast("🥛 ¡Ordeñaste +1 Leche! ¡Cuidado, los toros se enfurecieron!");
        this.saveProfile(); this.updateHUD();
      });
    } else if (t.type === "finca_info") {
      showToast("🏡 Finca pública: no se puede comprar, pero puedes ordeñar las vacas con un Balde.");
    } else if (t.type === "event_crate" && state.worldEvent) {
      const reward = state.worldEvent.reward;
      state.worldEvent = null;
      World3D.clearEventCrate();
      state.player.money += reward;
      state.player.wantedUntil = Date.now() + 30000;
      this.addXP(80); SoundFX.coin();
      NetSync.publishPost({ author: "Sistema", faction: state.player.faction, type: "alert", scope: "global", text: `💰 ¡${state.player.name} abrió el Camión Blindado y se llevó ${fmtCOP(reward)}!` });
      showToast(`💰 ¡Reclamaste ${fmtCOP(reward)}!`);
      this.saveProfile(); this.updateHUD();
    } else if (t.type === "mission") {
      this.runTimedAction("work", "📦 Entregando paquete", 4000, () => {
        const pay = state.activeMission.reward;
        state.player.money += pay;
        state.player.wantedUntil = Date.now() + (state.player.level >= 8 ? 25000 : 40000);
        state.activeMission = null;
        World3D.setMissionMarker(null, null);
        document.getElementById("hud-mission").classList.add("hidden");
        this.addXP(65); SoundFX.alert();
        showToast(`✅ Entrega lista: +${fmtCOP(pay)} (¡BUSCADO!)`);
        this.saveProfile(); this.updateHUD();
      });
    } else if (t.type === "governor") {
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🛡️ Guardia / Ejército</strong><small>Refuerza el puente contra la otra ciudad</small></div><button class="action-btn" onclick="NetSync.publishPost({author:'${t.label}',faction:state.player.faction,type:'alert',scope:'global',text:'⚔️ ¡La gobernación activó la guardia de la ciudad!'});showToast('Guardia alertada');Game.closeModal();">Activar</button></div>
        <div class="action-item"><div><strong>📜 Indulto de Ciudad</strong><small>Limpia tu estado BUSCADO ($5.000)</small></div><button class="action-btn" onclick="if(state.player.money>=5000){state.player.money-=5000;state.player.wantedUntil=0;state.copHits=0;state.lastCopHitAt=0;showToast('✅ Estado BUSCADO limpiado');Game.updateHUD();Game.closeModal();}else showToast('Necesitas $5.000');">Pagar</button></div>
      `);
    } else if (t.type === "fishing") this.startFishing();
    else if (t.type === "farm") this.startFarming();
    else if (t.type === "hardware") {
      const disc = getDiscountMultiplier();
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🪣 Balde</strong><small>${fmtCOP(3500 * disc)} · Ordeñar vacas</small></div><button class="action-btn" onclick="Game.buyItem('balde',${Math.round(3500 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🧰 Ganzúa</strong><small>${fmtCOP(9000 * disc)} · Abrir carros</small></div><button class="action-btn" onclick="Game.buyItem('ganzua',${Math.round(9000 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🪢 Cuerda</strong><small>${fmtCOP(2500 * disc)} · Herramienta</small></div><button class="action-btn" onclick="Game.buyItem('cuerda',${Math.round(2500 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🔦 Linterna</strong><small>${fmtCOP(4500 * disc)} · Para la noche</small></div><button class="action-btn" onclick="Game.buyItem('linterna',${Math.round(4500 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🔨 Martillo</strong><small>${fmtCOP(6000 * disc)} · Construcción</small></div><button class="action-btn" onclick="Game.buyItem('martillo',${Math.round(6000 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🔩 Clavos</strong><small>${fmtCOP(1500 * disc)} · Construcción</small></div><button class="action-btn" onclick="Game.buyItem('clavos',${Math.round(1500 * disc)})">Comprar</button></div>
      `);
    } else if (t.type === "shop") {
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🍞 Pan</strong><small>$2.000 (+40 Hambre)</small></div><div class="btn-group"><button class="action-btn" onclick="Game.buyAndEat('pan',2000)">Comer ya</button><button class="action-btn" onclick="Game.buyItem('pan',2000)">Bolsa</button></div></div>
        <div class="action-item"><div><strong>💧 Agua</strong><small>$1.500 (+50 Sed)</small></div><div class="btn-group"><button class="action-btn" onclick="Game.buyAndEat('agua',1500)">Beber ya</button><button class="action-btn" onclick="Game.buyItem('agua',1500)">Bolsa</button></div></div>
        <div class="action-item"><div><strong>🦴 Hueso</strong><small>$2.500 · Domar perro callejero</small></div><button class="action-btn" onclick="Game.buyItem('hueso',2500)">Comprar</button></div>
        <div class="action-item"><div><strong>🧃 Jugo</strong><small>$2.200 (+45 Sed)</small></div><button class="action-btn" onclick="Game.buyItem('jugo',2200)">Comprar</button></div>
        <div class="action-item"><div><strong>🍪 Galletas</strong><small>$1.800 (+25 Hambre)</small></div><button class="action-btn" onclick="Game.buyItem('galletas',1800)">Comprar</button></div>
        <div class="action-item"><div><strong>☕ Café</strong><small>$2.000 (+35 Energía)</small></div><button class="action-btn" onclick="Game.buyItem('cafe',2000)">Comprar</button></div>
        <div class="action-item"><div><strong>🩹 Botiquín</strong><small>$8.000 (+60 Vida)</small></div><button class="action-btn" onclick="Game.buyItem('botiquin',8000)">Comprar</button></div>
        <div class="action-item"><div><strong>🥛 Vender Leche</strong><small>+$3.800 c/u</small></div><button class="action-btn" onclick="Game.sellItem('leche',3800)">Vender</button></div>
        <div class="action-item"><div><strong>🐟 Vender Pescado</strong><small>+$4.000 c/u</small></div><button class="action-btn" onclick="Game.sellItem('pescado',4000)">Vender</button></div>
        <div class="action-item"><div><strong>🌾 Vender Cosecha</strong><small>+$3.500 c/u</small></div><button class="action-btn" onclick="Game.sellItem('cosecha',3500)">Vender</button></div>
      `);
    } else if (t.type === "workshop") {
      const disc = getDiscountMultiplier();
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🚗 Sedán Urbano</strong><small>${fmtCOP(40000 * disc)}</small></div><button class="action-btn" onclick="Game.buyCar(${Math.round(40000 * disc)}, 0x22c55e)">Comprar</button></div>
        <div class="action-item"><div><strong>🏎️ Deportivo</strong><small>${fmtCOP(90000 * disc)}</small></div><button class="action-btn" onclick="Game.buyCar(${Math.round(90000 * disc)}, 0xf97316)">Comprar</button></div>
        ${state.player.ownedCar ? `
          <div class="action-item"><div><strong>💡 Luz Neón</strong><small>${fmtCOP(12000 * disc)}</small></div><button class="action-btn" onclick="Game.upgradeMyCar('neon',${Math.round(12000 * disc)})">Poner/Quitar</button></div>
          <div class="action-item"><div><strong>🎨 Pintura</strong><small>${fmtCOP(5000 * disc)}</small></div><button class="action-btn" onclick="Game.upgradeMyCar('color',${Math.round(5000 * disc)})">Pintar</button></div>
          <div class="action-item"><div><strong>⚙️ Motor +Velocidad</strong><small>${fmtCOP(18000 * disc)}</small></div><button class="action-btn" onclick="Game.upgradeMyCar('engine',${Math.round(18000 * disc)})">Mejorar</button></div>
        ` : ""}
        <div class="action-item"><div><strong>🔧 Reparar</strong><small>${fmtCOP(3000 * disc)}</small></div><button class="action-btn" onclick="Game.repairCar(${Math.round(3000 * disc)})">Reparar</button></div>
      `);
    } else if (t.type === "illegal") {
      if (state.player.level < 6) return showToast("🔒 Requiere Nivel 6 para armas y clandestino.");
      const disc = getDiscountMultiplier();
      this.openModal("🕶️ Lugar Clandestino (Nv 6+)", `
        <div class="action-item"><div><strong>🔪 Cuchillo</strong><small>${fmtCOP(12000 * disc)}</small></div><button class="action-btn dark" onclick="Game.buyWeapon('cuchillo',${Math.round(12000 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🔫 Pistola</strong><small>${fmtCOP(28000 * disc)}</small></div><button class="action-btn dark" onclick="Game.buyWeapon('pistola',${Math.round(28000 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>📦 Misión de Entrega Ilícita</strong><small>+$${Math.round(18000 * getPayMultiplier()).toLocaleString("es-CO")}</small></div><button class="action-btn dark" onclick="Game.startIllegalMission()">Aceptar</button></div>
      `);
    } else if (t.type === "house") {
      const h = state.houses[t.id] || { progress: t.kind === "bot_work" ? 10 : 0, owner: null, residents: [] };
      const residents = h.residents || [];
      const isMine = h.owner === state.player.user;
      const isGuest = residents.includes(state.player.user);

      if (t.kind === "bot_work" && h.progress < 100 && !h.owner) {
        this.openModal(t.label, `
          <div class="action-item"><div><strong>Obra del Bot: ${h.progress}%</strong><small>Trabaja cargando costal</small></div></div>
          <button class="btn-primary" onclick="Game.workHouse('${t.id}')">🧱 Trabajar (+${fmtCOP(5500 * getPayMultiplier())})</button>
        `);
      } else if (!h.owner) {
        this.openModal(t.label, `
          <div class="action-item"><div><strong>${h.progress >= 100 ? "Casa Terminada con Garaje" : "Lote Vacío con Garaje"}</strong><small>${fmtCOP(t.price)}</small></div></div>
          <button class="btn-primary" onclick="Game.buyProperty('${t.id}', ${t.price})">💰 Comprar</button>
        `);
      } else if (h.progress < 100 && isMine) {
        this.openModal("Mi Terreno + Garaje", `<button class="btn-primary" onclick="Game.buildMyHouseStep('${t.id}')">🧱 Avanzar construcción (${h.progress}%)</button>`);
      } else if (isMine || isGuest) {
        this.openModal(isMine ? "Mi Casa + Garaje" : `Casa de @${h.owner}`, `
          <div class="action-item"><div><strong>Habitantes (${residents.length}/3)</strong><small>${residents.map(r => "@" + r).join(", ") || "Solo tú"}</small></div></div>
          <button class="action-btn" onclick="Game.sleepAtHome()">🛏️ Dormir gratis (3s)</button>
          ${isMine ? `<button class="action-btn" onclick="Game.inviteRealUser('${t.id}')">👥 Invitar usuario real</button>${residents.map(r => `<div class="action-item"><strong>@${r}</strong><button class="action-btn dark" onclick="Game.kickFromHouse('${t.id}', '${r}')">Sacar</button></div>`).join("")}` : ""}
        `);
      } else {
        this.openModal("Propiedad Privada", `<p>Pertenece a <b>@${h.owner}</b>.</p>`);
      }
    } else if (t.type === "hotel") {
      if (state.player.money < 5000) return showToast("Necesitas $5.000");
      state.player.money -= 5000;
      this.runTimedAction("sleep", "🏨 Durmiendo en hotel", 3000, () => {
        state.player.energy = 100; state.player.hp = Math.min(getMaxHP(), state.player.hp + 40);
        SoundFX.coin(); showToast("🛏️ Dormiste seguro"); this.saveProfile(); this.updateHUD();
      });
    } else if (t.type === "hospital") {
      if (state.player.money < 7000) return showToast("Necesitas $7.000");
      state.player.money -= 7000; state.player.hp = getMaxHP();
      SoundFX.coin(); showToast("🏥 Curado al 100%"); this.saveProfile(); this.updateHUD();
    } else if (t.type === "police_station") {
      if (state.player.level >= 10) { PhoneUI.tab = "stats"; PhoneUI.open(); }
      else showToast("🚔 Estación de Policía · Requiere Nivel 10 para postularte");
    } else if (t.type === "gym") {
      if (state.player.energy < 12) return showToast("Necesitas más energía");
      state.player.energy -= 12; state.player.strength += 2; this.addXP(20);
      showToast(`💪 +2 Fuerza (Vida máx: ${getMaxHP()})`); this.saveProfile(); this.updateHUD();
    } else if (t.type === "flag") {
      NetSync.setFlag(state.player.faction); SoundFX.coin();
      NetSync.publishPost({ author: "Sistema", faction: state.player.faction, type: "alert", scope: "global", text: `🚩 ${state.player.name} tomó la bandera del puente (+100 pts y +10% pago).` });
      showToast("¡Bandera reclamada! (+10% pago y +100 pts)");
    } else if (t.type === "car") {
      if (t.ref.parked) {
        state.inVehicle = t.ref;
        document.getElementById("btn-exit-car").classList.remove("hidden");
        document.getElementById("btn-store-car").classList.remove("hidden");
        showToast("🚗 Subiste al carro");
        return;
      }
      if (state.player.level < 6 && (state.player.bag.ganzua || 0) <= 0) return showToast("🔒 Robar carros requiere Nivel 6 o Ganzúa.");
      if ((state.player.bag.ganzua || 0) > 0) state.player.bag.ganzua--;

      this.openTimingMiniGame({
        title: "🧰 Forzando Cerradura (Ganzúa)",
        subtitle: "Detén la barra en la zona verde para encender el carro.",
        btnLabel: "🔓 ¡Forzar ahora!",
        greenStart: 38, greenEnd: 62, speed: 2.6,
        onWin: () => {
          World3D.spawnFleeingBot(t.ref.mesh.position.x, t.ref.mesh.position.z + 2.5);
          state.inVehicle = t.ref;
          t.ref.parked = true;
          document.getElementById("btn-exit-car").classList.remove("hidden");
          document.getElementById("btn-store-car").classList.remove("hidden");
          showToast("🚗 Carro robado en silencio");
        },
        onLose: () => {
          state.player.wantedUntil = Date.now() + 35000;
          SoundFX.alert();
          showToast("🚨 ¡Sonó la alarma! La policía viene en camino.");
          this.updateHUD();
        }
      });
    }
  },

  buyAndEat(key, price) {
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price;
    this.closeModal();
    this.runTimedAction(key === "agua" ? "drink" : "eat", key === "agua" ? "💧 Bebiendo agua" : "🍞 Comiendo pan", 2500, () => {
      if (key === "agua") { state.player.thirst = Math.min(100, state.player.thirst + 50); state.player.energy = Math.min(100, state.player.energy + 12); }
      else { state.player.hunger = Math.min(100, state.player.hunger + 40); state.player.energy = Math.min(100, state.player.energy + 15); state.player.hp = Math.min(getMaxHP(), state.player.hp + 8); }
      SoundFX.coin(); showToast("✅ Estado recuperado");
      this.saveProfile(); this.updateHUD();
    });
  },

  buyWeapon(key, price) {
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price;
    state.player.bag[key] = 1;
    state.player.equippedWeapon = key;
    this.updateWeaponButton();
    SoundFX.coin(); showToast(`⚔️ Equipaste ${key}`);
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },

  workHouse(id) {
    if (state.player.energy < 10) return showToast("Necesitas energía");
    this.closeModal();
    const ms = Math.max(3000, 5000 - Math.max(0, state.player.strength - 10) * 80);
    this.runTimedAction("work", "🧱 Cargando costal en obra", ms, () => {
      const h = state.houses[id] || { progress: 10, owner: null, residents: [] };
      h.progress = Math.min(100, h.progress + 15);
      const pay = Math.round(5500 * getPayMultiplier());
      state.player.energy = Math.max(0, state.player.energy - 10);
      state.player.money += pay;
      this.addXP(35); NetSync.saveHouse(id, h); SoundFX.coin();
      showToast(`🧱 +${fmtCOP(pay)} · Obra al ${h.progress}%`);
      this.saveProfile(); this.updateHUD();
    });
  },

  buyProperty(id, price) {
    if (state.player.money < price) return showToast(`Necesitas ${fmtCOP(price)}`);
    state.player.money -= price; state.player.power += 25;
    const prev = state.houses[id] || { progress: 0 };
    NetSync.saveHouse(id, { progress: prev.progress || 0, owner: state.player.user, residents: [] });
    SoundFX.coin(); showToast("🏠 ¡Propiedad con garaje comprada!");
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },

  buildMyHouseStep(id) {
    this.closeModal();
    this.runTimedAction("work", "🏗️ Construyendo tu casa", 5000, () => {
      const h = state.houses[id] || { progress: 0, owner: state.player.user, residents: [] };
      h.progress = Math.min(100, h.progress + 25);
      NetSync.saveHouse(id, h); SoundFX.coin();
      showToast(`🏠 Tu casa está al ${h.progress}%`);
    });
  },

  async inviteRealUser(id) {
    const h = state.houses[id] || { residents: [] };
    h.residents = h.residents || [];
    if (h.residents.length >= 3) return showToast("Máximo 3 personas por casa");
    const key = cleanUser(prompt("Usuario exacto del amigo real:"));
    if (!key || key === state.player.user) return showToast("Usuario inválido");
    if (!(await NetSync.userExists(key))) return showToast(`❌ @${key} no existe.`);
    if (!h.residents.includes(key)) { h.residents.push(key); NetSync.saveHouse(id, h); showToast(`✅ @${key} invitado`); }
    this.closeModal();
  },

  kickFromHouse(id, key) {
    const h = state.houses[id] || { residents: [] };
    h.residents = (h.residents || []).filter(r => r !== key);
    NetSync.saveHouse(id, h); showToast(`🚫 @${key} expulsado`); this.closeModal();
  },

  sleepAtHome() {
    this.closeModal();
    this.runTimedAction("sleep", "😴 Durmiendo en tu casa", 3000, () => {
      state.player.energy = 100; state.player.hp = Math.min(getMaxHP(), state.player.hp + 35);
      showToast("😴 Dormiste gratis en casa (+100⚡)");
      this.saveProfile(); this.updateHUD();
    });
  },

  buyItem(key, price) {
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price;
    state.player.bag[key] = (state.player.bag[key] || 0) + 1;
    SoundFX.coin(); showToast(`Guardado en Bolsa: ${key}`);
    this.saveProfile(); this.updateHUD();
  },

  sellItem(key, basePrice) {
    if ((state.player.bag[key] || 0) <= 0) return showToast(`No tienes ${key}`);
    const pay = Math.round(basePrice * getPayMultiplier());
    state.player.bag[key]--; state.player.money += pay;
    SoundFX.coin(); showToast(`Vendido (+${fmtCOP(pay)})`);
    this.saveProfile(); this.updateHUD();
  },

  buyCar(price, color) {
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price; state.player.ownedCar = { color, neon: false, engineLvl: 1 };
    document.getElementById("btn-spawn-car").classList.remove("hidden");
    SoundFX.coin(); showToast("🚗 ¡Compraste tu carro!");
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },

  repairCar(price) {
    if (state.player.money < price) return showToast(`Necesitas ${fmtCOP(price)}`);
    state.player.money -= price; SoundFX.coin(); showToast("🔧 Carro reparado");
    this.saveProfile(); this.updateHUD();
  },

  updateHUD() {
    const p = state.player;
    const maxHp = getMaxHP();
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-faction-dot").style.background = p.faction === "orden" ? "#3b82f6" : "#facc15";
    document.getElementById("hud-verified").classList.toggle("hidden", !(p.verified || p.level >= 10));
    document.getElementById("hud-cop-badge").classList.toggle("hidden", !p.isPolice);
    document.getElementById("hud-wanted").classList.toggle("hidden", Date.now() > (p.wantedUntil || 0));
    document.getElementById("hud-money").textContent = fmtCOP(p.money);
    document.getElementById("hud-level").textContent = p.level;
    document.getElementById("hud-str").textContent = p.strength;
    document.getElementById("hud-power").textContent = p.power;
    document.getElementById("hud-zone").textContent = "📍 " + this.getSectorLabel();
    document.getElementById("bar-hp").style.width = `${Math.max(0, Math.min(100, (p.hp / maxHp) * 100))}%`;
    document.getElementById("bar-hunger").style.width = `${Math.max(0, p.hunger)}%`;
    document.getElementById("bar-thirst").style.width = `${Math.max(0, p.thirst)}%`;
    document.getElementById("bar-energy").style.width = `${Math.max(0, p.energy)}%`;

    const hour = Math.floor(state.dayTime * 24);
    const min = Math.floor((state.dayTime * 24 - hour) * 60);
    document.getElementById("hud-time").textContent = `${hour >= 6 && hour < 19 ? "☀️" : "🌙"} ${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  }
};

function setupControls() {
  const joyZone = document.getElementById("joystick-zone");
  const stick = document.getElementById("joystick-stick");
  const camZone = document.getElementById("camera-drag-zone");
  const sprintBtn = document.getElementById("btn-sprint");
  const atkBtn = document.getElementById("btn-attack");

  if (atkBtn) {
    atkBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation(); Game.useWeapon();
    });
  }

  joyZone.addEventListener("pointerdown", (e) => {
    e.stopPropagation(); joy.active = true; joy.pointerId = e.pointerId;
    const rect = joyZone.getBoundingClientRect();
    joy.originX = rect.left + rect.width / 2; joy.originY = rect.top + rect.height / 2;
    joyZone.setPointerCapture(e.pointerId);
  });
  joyZone.addEventListener("pointermove", (e) => {
    if (!joy.active || e.pointerId !== joy.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - joy.originX, dy = e.clientY - joy.originY, maxR = 42;
    const clamped = Math.min(Math.hypot(dx, dy), maxR), ang = Math.atan2(dy, dx);
    joy.x = (Math.cos(ang) * clamped) / maxR; joy.y = (Math.sin(ang) * clamped) / maxR;
    stick.style.transform = `translate(${joy.x * maxR}px, ${joy.y * maxR}px)`;
  });
  const endJoy = (e) => {
    if (e.pointerId !== joy.pointerId) return;
    e.stopPropagation(); joy.active = false; joy.x = 0; joy.y = 0;
    stick.style.transform = "translate(0px, 0px)";
  };
  joyZone.addEventListener("pointerup", endJoy);
  joyZone.addEventListener("pointercancel", endJoy);

  camZone.addEventListener("pointerdown", (e) => {
    camDrag = true; World3D.manualCamActive = true; lastCamX = e.clientX;
    camZone.setPointerCapture(e.pointerId);
  });
  camZone.addEventListener("pointermove", (e) => {
    if (!camDrag) return;
    const dx = e.clientX - lastCamX; lastCamX = e.clientX;
    World3D.camYawOffset -= dx * 0.008;
  });
  const endCam = () => { camDrag = false; World3D.manualCamActive = false; };
  camZone.addEventListener("pointerup", endCam);
  camZone.addEventListener("pointercancel", endCam);

  sprintBtn.addEventListener("pointerdown", (e) => { e.stopPropagation(); state.sprinting = true; sprintBtn.classList.add("active"); });
  sprintBtn.addEventListener("pointerup", (e) => { e.stopPropagation(); state.sprinting = false; sprintBtn.classList.remove("active"); });
  sprintBtn.addEventListener("pointercancel", () => { state.sprinting = false; sprintBtn.classList.remove("active"); });
}

function updateLabels() {
  const layer = document.getElementById("labels-layer");
  if (!layer || !World3D.camera) return;
  let html = "";
  const proj = (x, y, z) => {
    const v = new THREE.Vector3(x, y, z).project(World3D.camera);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  };

  World3D.places.forEach(p => {
    if (Math.hypot(p.x - state.player.x, p.z - state.player.z) < 28) {
      const sp = proj(p.x, 4.2, p.z);
      if (sp) html += `<div class="place-tag" style="left:${sp.x}px;top:${sp.y}px">${p.emoji || ""} ${p.label}</div>`;
    }
  });

  if (state.activeMission) {
    const mp = proj(state.activeMission.x, 3.2, state.activeMission.z);
    if (mp) html += `<div class="place-tag" style="left:${mp.x}px;top:${mp.y}px;color:#fde047">📦 Entrega</div>`;
  }
  if (state.worldEvent) {
    const ep = proj(state.worldEvent.x, 3.4, state.worldEvent.z);
    if (ep) html += `<div class="place-tag" style="left:${ep.x}px;top:${ep.y}px;color:#facc15">💰 Botín $35.000</div>`;
  }

  World3D.streetDogs.forEach(d => {
    if (!d.tamed && Math.hypot(d.mesh.position.x - state.player.x, d.mesh.position.z - state.player.z) < 16) {
      const sp = proj(d.mesh.position.x, 2.0, d.mesh.position.z);
      if (sp) html += `<div class="place-tag" style="left:${sp.x}px;top:${sp.y}px">🐕 Perro callejero</div>`;
    }
  });
  World3D.bulls.forEach(b => {
    if (!b.dead && Math.hypot(b.mesh.position.x - state.player.x, b.mesh.position.z - state.player.z) < 24) {
      const sp = proj(b.mesh.position.x, 2.8, b.mesh.position.z);
      if (sp) html += `<div class="name-tag" style="left:${sp.x}px;top:${sp.y}px;background:#7f1d1d">🐂 Toro Bravo</div>`;
    }
  });

  World3D.policeBots.forEach(pb => {
    if (!pb.dead && Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) < 26) {
      const sp = proj(pb.mesh.position.x, 3.5, pb.mesh.position.z);
      if (sp) html += `<div class="name-tag" style="left:${sp.x}px;top:${sp.y}px;background:#1e3a8a">👮 Policía</div>`;
    }
  });
  World3D.policeCars.forEach(pc => {
    if (!pc.dead && Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z) < 32) {
      const sp = proj(pc.mesh.position.x, 3.0, pc.mesh.position.z);
      if (sp) html += `<div class="name-tag" style="left:${sp.x}px;top:${sp.y}px;background:#1d4ed8">🚓 Patrulla</div>`;
    }
  });

  Object.values(state.otherPlayers).forEach(op => {
    const p = proj(op.x, 3.4, op.z);
    if (!p) return;
    html += `<div class="name-tag" style="left:${p.x}px;top:${p.y}px">${op.isPolice ? "👮 " : ""}${op.name} ${op.verified ? "✓" : ""}</div>`;
  });
  layer.innerHTML = html;
}

let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (!state.started || state.dead) return;
  const target = state.inVehicle ? state.inVehicle.mesh : World3D.playerMesh;
  if (!World3D.renderer || !World3D.scene || !World3D.camera || !target) return;

  // Reinicio automático del contador de golpes policiales tras 30s
  if (state.copHits > 0 && Date.now() - (state.lastCopHitAt || 0) > 30000) {
    state.copHits = 0;
  }

  state.dayTime = (state.dayTime + dt * 0.0022) % 1;
  const isNight = state.dayTime < 0.24 || state.dayTime > 0.78;
  World3D.scene.background.setHex(isNight ? 0x090d16 : 0x87ceeb);
  World3D.scene.fog.color.setHex(isNight ? 0x090d16 : 0x87ceeb);
  World3D.hemiLight.intensity = isNight ? 0.28 : 0.75;
  World3D.sunLight.intensity = isNight ? 0.22 : 1.05;

  World3D.streetLights.forEach(sl => {
    sl.bulbMat.color.setHex(isNight ? 0xfef08a : 0x64748b);
    sl.haloMat.opacity = isNight ? 0.26 : 0.0;
  });
  const winCol = isNight ? 0xfde047 : 0x334155;
  World3D.windowLights.forEach(wm => wm.color.setHex(winCol));

  if (!state.worldEvent && Date.now() >= state.nextEventAt) {
    state.worldEvent = { x: 0, z: 3.5, reward: 35000, expiresAt: Date.now() + 90000 };
    World3D.spawnEventCrate(0, 3.5);
    SoundFX.alert();
    showToast("💰 ¡EVENTO: Camión Blindado ($35.000) en el puente!");
  }
  if (state.worldEvent && Date.now() >= state.worldEvent.expiresAt) {
    state.worldEvent = null;
    World3D.clearEventCrate();
    state.nextEventAt = Date.now() + 180000;
  }

  state.player.hunger = Math.max(0, state.player.hunger - 0.12 * dt);
  state.player.thirst = Math.max(0, state.player.thirst - 0.16 * dt);
  const avgNeed = (state.player.hunger + state.player.thirst) / 2;
  const maxHp = getMaxHP();
  if (avgNeed > state.player.hp && state.player.hp < maxHp) {
    state.player.hp = Math.min(maxHp, state.player.hp + 1.2 * dt);
  }

  const inputMag = Math.hypot(joy.x, joy.y);
  let moveSpeed = 0;
  if (inputMag > 0.08 && state.busyAction !== "fish" && state.busyAction !== "sleep") {
    const carBonus = state.player.ownedCar?.engineLvl ? (state.player.ownedCar.engineLvl - 1) * 3 : 0;
    const maxSpd = state.inVehicle ? (GAME_CONFIG.carSpeed + carBonus) : (state.sprinting && state.player.energy > 3 ? GAME_CONFIG.sprintSpeed : GAME_CONFIG.walkSpeed);
    moveSpeed = maxSpd * inputMag;
    const fwdX = -Math.sin(World3D.camYawOffset), fwdZ = -Math.cos(World3D.camYawOffset);
    const rgtX = Math.cos(World3D.camYawOffset), rgtZ = -Math.sin(World3D.camYawOffset);
    const dirX = fwdX * (-joy.y) + rgtX * joy.x, dirZ = fwdZ * (-joy.y) + rgtZ * joy.x;
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = state.player.x + (dirX / len) * moveSpeed * dt;
    const nz = state.player.z + (dirZ / len) * moveSpeed * dt;

    if (World3D.canMoveTo(nx, nz)) { state.player.x = nx; state.player.z = nz; }
    else if (World3D.canMoveTo(nx, state.player.z)) { state.player.x = nx; }
    else if (World3D.canMoveTo(state.player.x, nz)) { state.player.z = nz; }

    const desiredYaw = Math.atan2(dirX, dirZ);
    let diff = desiredYaw - state.player.rotY;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    state.player.rotY += diff * 0.18;

    if (!state.inVehicle) state.player.energy = Math.max(0, state.player.energy - (state.sprinting ? 1.1 : 0.25) * dt);
  }

  // Perro mascota
  if (state.player.hasDog && World3D.petDogMesh) {
    const dx = (state.player.x + 1.8) - World3D.petDogMesh.position.x;
    const dz = (state.player.z + 1.8) - World3D.petDogMesh.position.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d > 2.2) {
      World3D.petDogMesh.position.x += (dx / d) * 10.5 * dt;
      World3D.petDogMesh.position.z += (dz / d) * 10.5 * dt;
      World3D.petDogMesh.rotation.y = Math.atan2(dx, dz);
    }
    if (World3D.petDogAttackCd > 0) World3D.petDogAttackCd -= dt;
    if (World3D.petDogAttackCd <= 0 && Date.now() < (state.player.wantedUntil || 0)) {
      const cop = World3D.policeBots.find(pb => !pb.dead && Math.hypot(pb.mesh.position.x - World3D.petDogMesh.position.x, pb.mesh.position.z - World3D.petDogMesh.position.z) < 6);
      if (cop) {
        World3D.petDogAttackCd = 2.0;
        cop.hp -= 12;
        SoundFX.bark();
        showToast("🐕 ¡Tu perro mordió a un policía! (-12 HP)");
        if (cop.hp <= 0) { cop.dead = true; cop.respawnAt = Date.now() + 8000; cop.mesh.visible = false; }
      }
    }
  }

  World3D.streetDogs.forEach(d => {
    if (d.tamed) return;
    d.mesh.position.x += d.dir * 2.0 * dt;
    if (Math.abs(d.mesh.position.x - d.homeX) > 6) d.dir *= -1;
    d.mesh.rotation.y = d.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  });

  const bullsAngry = Date.now() < (state.bullsAngryUntil || 0);
  World3D.bulls.forEach(b => {
    if (b.dead) {
      if (Date.now() >= (b.respawnAt || 0)) {
        b.dead = false; b.hp = 90; b.mesh.position.set(b.homeX, 0, b.homeZ); b.mesh.visible = true;
      }
      return;
    }
    if (b.hitCd > 0) b.hitCd -= dt;
    if (!bullsAngry) return;
    const dx = state.player.x - b.mesh.position.x;
    const dz = state.player.z - b.mesh.position.z;
    const d = Math.hypot(dx, dz) || 1;
    if (d < 40) {
      b.mesh.position.x += (dx / d) * 9.5 * dt;
      b.mesh.position.z += (dz / d) * 9.5 * dt;
      b.mesh.rotation.y = Math.atan2(dx, dz);
      if (d < 2.6 && b.hitCd <= 0) {
        b.hitCd = 1.6;
        state.player.hp = Math.max(0, state.player.hp - 14);
        state.shakeTime = 0.2; SoundFX.hit();
        showToast("🐂 ¡Un toro te corneó! (-14 HP)");
        if (state.player.hp <= 0) { Game.triggerDeath("hospital"); return; }
      }
    }
  });

  World3D.npcs.forEach(n => {
    if (n.hitCd > 0) n.hitCd -= dt;
    if (n.dead) {
      if (Date.now() >= (n.respawnAt || 0)) {
        n.dead = false; n.hp = 60; n.mesh.position.set(n.baseX, 0, n.baseZ); n.mesh.visible = true;
      }
      return;
    }
    if (Date.now() < (n.panicUntil || 0)) {
      const nx = n.mesh.position.x + n.panicVx * dt;
      const nz = n.mesh.position.z + n.panicVz * dt;
      if (World3D.canMoveTo(nx, nz, 0.6)) {
        n.mesh.position.x = nx; n.mesh.position.z = nz;
        n.mesh.rotation.y = Math.atan2(n.panicVx, n.panicVz);
        World3D.animateHumanoid(n.mesh, 11, dt);
      }
    } else {
      n.mesh.position.x += n.dir * 2.2 * dt;
      if (Math.abs(n.mesh.position.x - n.baseX) > 9) n.dir *= -1;
      n.mesh.rotation.y = n.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      World3D.animateHumanoid(n.mesh, 2.2, dt);
    }
  });

  if (state.inVehicle && moveSpeed > 5) {
    World3D.npcs.forEach(n => {
      if (!n.dead && (n.hitCd || 0) <= 0 && Math.hypot(n.mesh.position.x - state.player.x, n.mesh.position.z - state.player.z) < 2.8) {
        n.hitCd = 1.0; n.hp -= 15; state.shakeTime = 0.15; SoundFX.hit();
        state.player.wantedUntil = Date.now() + 30000;
        if (n.hp <= 0) { n.dead = true; n.respawnAt = Date.now() + 8000; n.mesh.visible = false; showToast("🚗 ¡Atropellaste al peatón!"); }
        else showToast("🚗 Atropellaste a un peatón (-15 HP)");
      }
    });
    if ((state.carHitPlayerCd || 0) > 0) state.carHitPlayerCd -= dt;
    if ((state.carHitPlayerCd || 0) <= 0) {
      Object.values(state.otherPlayers).forEach(op => {
        if (Math.hypot(op.x - state.player.x, op.z - state.player.z) < 3.0) {
          state.carHitPlayerCd = 1.0;
          NetSync.sendCombatHit(op.user, 15, "atropello");
          state.shakeTime = 0.15; SoundFX.hit();
          showToast(`🚗 Atropellaste a @${op.user} (-15 HP)`);
        }
      });
    }
  }

  target.position.set(state.player.x, 0, state.player.z);
  target.rotation.y = state.inVehicle ? state.player.rotY - Math.PI / 2 : state.player.rotY;
  World3D.playerMesh.visible = !state.inVehicle;
  if (!state.inVehicle) World3D.animateHumanoid(World3D.playerMesh, moveSpeed, dt);

  if (state.attackAnimTime > 0) {
    state.attackAnimTime -= dt;
    if (World3D.playerMesh.userData.armR) World3D.playerMesh.userData.armR.rotation.x = -1.4;
  }

  if (moveSpeed > 0.5 && !World3D.manualCamActive) {
    const behindYaw = state.player.rotY + Math.PI;
    let cDiff = behindYaw - World3D.camYawOffset;
    while (cDiff > Math.PI) cDiff -= Math.PI * 2;
    while (cDiff < -Math.PI) cDiff += Math.PI * 2;
    World3D.camYawOffset += cDiff * 0.035;
  }

  const camDist = state.camMode === 1 ? 26 : state.camMode === 2 ? 7 : 13;
  const camH = state.camMode === 1 ? 28 : state.camMode === 2 ? 4.5 : 7.5;
  const shake = state.shakeTime > 0 ? (Math.random() - 0.5) * 0.8 : 0;
  if (state.shakeTime > 0) state.shakeTime -= dt;

  World3D.camera.position.set(
    state.player.x + Math.sin(World3D.camYawOffset) * camDist + shake,
    camH,
    state.player.z + Math.cos(World3D.camYawOffset) * camDist + shake
  );
  World3D.camera.lookAt(state.player.x - Math.sin(World3D.camYawOffset) * 3, 1.8, state.player.z - Math.cos(World3D.camYawOffset) * 3);

  World3D.traffic.forEach(c => {
    if (c.parked) return;
    c.mesh.position.x += c.dir * c.speed * dt;
    if (c.mesh.position.x > 105) c.mesh.position.x = -105;
    if (c.mesh.position.x < -105) c.mesh.position.x = 105;
  });

  const isWanted = Date.now() < (state.player.wantedUntil || 0);
  if (!isWanted && state.copHits > 0) { state.copHits = 0; state.lastCopHitAt = 0; }

  const flash = Math.floor(now / 220) % 2 === 0;
  World3D.policeCars.forEach(pc => {
    if (pc.dead) {
      if (Date.now() >= (pc.respawnAt || 0)) {
        pc.dead = false; pc.hp = 350; pc.mesh.position.set(pc.homeX, 0, pc.homeZ); pc.mesh.visible = true;
      }
      return;
    }
    if (pc.hitCd > 0) pc.hitCd -= dt;
    if (pc.mesh.userData?.sirenL) {
      pc.mesh.userData.sirenL.material.color.setHex(isWanted ? (flash ? 0x3b82f6 : 0x1e3a8a) : 0x3b82f6);
      pc.mesh.userData.sirenR.material.color.setHex(isWanted ? (!flash ? 0xef4444 : 0x7f1d1d) : 0xef4444);
    }
    if (isWanted) {
      const dx = state.player.x - pc.mesh.position.x;
      const dz = state.player.z - pc.mesh.position.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < 85) {
        const nx = pc.mesh.position.x + (dx / d) * 11.5 * dt;
        const nz = pc.mesh.position.z + (dz / d) * 11.5 * dt;
        if (World3D.canMoveTo(nx, nz, 1.4)) { pc.mesh.position.x = nx; pc.mesh.position.z = nz; }
        pc.mesh.rotation.y = Math.atan2(dx, dz) - Math.PI / 2;
        if (d < 3.6 && pc.hitCd <= 0) {
          pc.hitCd = 1.6;
          Game.registerPoliceHit(14, "🚓 ¡La patrulla te embistió!");
          if (state.dead) return;
        }
      }
    } else {
      const nx = pc.mesh.position.x + pc.dir * 6.5 * dt;
      if (Math.abs(nx - pc.homeX) > 36 || !World3D.canMoveTo(nx, pc.mesh.position.z, 1.4)) pc.dir *= -1;
      else pc.mesh.position.x = nx;
      pc.mesh.rotation.y = pc.dir === 1 ? 0 : Math.PI;
    }
  });

  World3D.policeBots.forEach(pb => {
    if (pb.dead) {
      if (Date.now() >= (pb.respawnAt || 0)) {
        pb.dead = false; pb.hp = 220; pb.mesh.position.set(pb.homeX, 0, pb.homeZ); pb.mesh.visible = true;
      }
      return;
    }
    if (pb.hitCd > 0) pb.hitCd -= dt;
    if (isWanted) {
      const dx = state.player.x - pb.mesh.position.x;
      const dz = state.player.z - pb.mesh.position.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < 50) {
        pb.mesh.position.x += (dx / d) * 7.0 * dt;
        pb.mesh.position.z += (dz / d) * 7.0 * dt;
        pb.mesh.rotation.y = Math.atan2(dx, dz);
        World3D.animateHumanoid(pb.mesh, 7.0, dt);
        if (d < 2.8 && pb.hitCd <= 0) {
          pb.hitCd = 1.4;
          Game.registerPoliceHit(12, "👮 ¡La policía te golpea!");
          if (state.dead) return;
        }
      }
    }
  });

  World3D.tracers = World3D.tracers.filter(tr => {
    tr.life -= dt;
    if (tr.life <= 0) { World3D.scene.remove(tr.mesh); return false; }
    return true;
  });

  let found = null;
  if (state.worldEvent && Math.hypot(state.worldEvent.x - state.player.x, state.worldEvent.z - state.player.z) < 6) {
    found = { type: "event_crate", label: "Abrir Camión Blindado ($35k)" };
  }
  if (!found && state.activeMission && Math.hypot(state.activeMission.x - state.player.x, state.activeMission.z - state.player.z) < 7) {
    found = { type: "mission", label: "Entregar paquete" };
  }
  if (!found && !state.player.hasDog) {
    for (const d of World3D.streetDogs) {
      if (!d.tamed && Math.hypot(d.mesh.position.x - state.player.x, d.mesh.position.z - state.player.z) < 4.5) {
        found = { type: "street_dog", label: "Domar Perro (🦴 Hueso)", ref: d }; break;
      }
    }
  }
  if (!found) {
    for (const p of World3D.places) {
      if (Math.hypot(p.x - state.player.x, p.z - state.player.z) < p.radius) { found = p; break; }
    }
  }
  if (!found && !state.inVehicle) {
    for (const c of World3D.traffic) {
      if (Math.hypot(c.mesh.position.x - state.player.x, c.mesh.position.z - state.player.z) < 5.2) {
        found = { type: "car", label: c.parked ? "Subir al carro" : "Robar Carro (Ganzúa)", ref: c }; break;
      }
    }
  }
  state.nearbyTarget = found;
  const ib = document.getElementById("interact-btn");
  if (found && !state.busyAction) { document.getElementById("interact-text").textContent = found.label; ib.classList.remove("hidden"); }
  else { ib.classList.add("hidden"); }

  if (now - Game.lastNet > 220) {
    Game.lastNet = now;
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY);
    Game.updateHUD();
  }
  if (now - Game.lastSave > 10000) { Game.lastSave = now; Game.saveProfile(); }

  updateLabels();
  World3D.renderer.render(World3D.scene, World3D.camera);
}

NetSync.init();
setupControls();

const savedSession = localStorage.getItem("db_last_session");
if (savedSession) {
  const local = JSON.parse(localStorage.getItem("db_user_" + savedSession) || "null");
  if (local && local.profile) AuthUI.enterGame(local.profile);
}

requestAnimationFrame(animate);
