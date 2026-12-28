/* =========================================================
   DOS BANDERAS — MOTOR 3D, FIREBASE, TELÉFONO Y CONTROLES
   ========================================================= */

// 1. CONFIGURACIÓN Y ESTADO GLOBAL
const GAME_CONFIG = {
  worldHalf: 110,
  riverMinX: -12,
  riverMaxX: 12,
  bridgeMinZ: -10,
  bridgeMaxZ: 10,
  raftZ: 62,
  walkSpeed: 8.5,
  sprintSpeed: 15,
  carSpeed: 24,
  tollCost: 1500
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

// Variables globales de control (requeridas)
let camDrag = false;
let lastCamX = 0;
let joy = { active: false, pointerId: null, x: 0, y: 0, originX: 0, originY: 0 };

const state = {
  started: false,
  dead: false,
  playerId: null,
  player: {
    user: "",
    name: "Jugador",
    faction: "pueblo",
    verified: false,
    hp: 100,
    hunger: 100,
    thirst: 100,
    energy: 100,
    strength: 10,
    level: 1,
    xp: 0,
    power: 0,
    money: 15000,
    bag: { pan: 1, agua: 1, botiquin: 0, ganzua: 0 },
    properties: [],
    wantedUntil: 0,
    x: -36,
    z: 0,
    rotY: Math.PI / 2
  },
  inVehicle: null,
  sprinting: false,
  camMode: 0, // 0 Normal, 1 Aérea, 2 Cerca
  zone: "pueblo",
  bridgeFlag: "libre",
  socialPosts: [],
  otherPlayers: {},
  chatBubbles: {},
  dayTime: 0.35, // 0..1 (0.5 = mediodía)
  nearbyTarget: null,
  tollPaidUntil: 0,
  shakeTime: 0
};

const fmtCOP = (n) => "$" + Math.round(n || 0).toLocaleString("es-CO");

async function hashPass(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("2B_" + str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function showToast(msg, ms = 2600) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), ms);
}

// Audio procedural ligero (Web Audio API)
const SoundFX = {
  ctx: null,
  play(freq = 520, dur = 0.08, type = "sine") {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.06, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start();
      o.stop(this.ctx.currentTime + dur);
    } catch (_) {}
  },
  coin() { this.play(880, 0.07, "triangle"); setTimeout(() => this.play(1180, 0.1, "triangle"), 60); },
  alert() { this.play(320, 0.18, "sawtooth"); setTimeout(() => this.play(220, 0.22, "sawtooth"), 160); },
  hit() { this.play(120, 0.22, "square"); }
};

// 2. SINCRONIZACIÓN CON FIREBASE (NetSync)
const NetSync = {
  db: null,
  enabled: false,

  init() {
    try {
      firebase.initializeApp(FIREBASE_CONFIG);
      this.db = firebase.database();
      this.enabled = true;
      this.listenPosts();
      this.listenPlayers();
      this.listenFlag();
      this.listenTransfers();
      console.log("Firebase conectado a Dos Banderas");
    } catch (err) {
      console.error("Error al iniciar Firebase:", err);
    }
  },

  listenPosts() {
    this.db.ref("posts").limitToLast(40).on("value", snap => {
      const data = snap.val();
      if (!data) return;
      const list = Object.values(data).sort((a, b) => (b.ts || 0) - (a.ts || 0));
      state.socialPosts = list;
      if (!document.getElementById("phone-modal").classList.contains("hidden")) {
        PhoneUI.render();
      }
    });
  },

  publishPost(post) {
    if (!this.enabled) return;
    this.db.ref("posts").push({
      ...post,
      ts: Date.now()
    });
  },

  listenPlayers() {
    this.db.ref("players").on("value", snap => {
      const data = snap.val() || {};
      delete data[state.playerId];
      state.otherPlayers = data;
      if (window.World3D && World3D.scene) {
        World3D.syncOtherPlayers(data);
      }
    });
  },

  updateMyPosition(x, z, rotY) {
    if (!this.enabled || !state.started) return;
    const ref = this.db.ref("players/" + state.playerId);
    ref.set({
      name: state.player.name,
      faction: state.player.faction,
      verified: state.player.verified,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      rotY: Number(rotY.toFixed(2)),
      chat: state.chatBubbles[state.playerId]?.text || "",
      chatTs: state.chatBubbles[state.playerId]?.ts || 0,
      ts: Date.now()
    });
    ref.onDisconnect().remove();
  },

  listenFlag() {
    this.db.ref("world/bridgeFlag").on("value", snap => {
      const v = snap.val();
      if (v) state.bridgeFlag = v;
      if (window.World3D && World3D.updateFlagVisual) World3D.updateFlagVisual();
    });
  },

  setFlag(faction) {
    state.bridgeFlag = faction;
    if (this.enabled) this.db.ref("world/bridgeFlag").set(faction);
    if (window.World3D) World3D.updateFlagVisual();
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
          showToast(`💸 Recibiste ${fmtCOP(t.amount)} de ${t.from}`);
          Game.saveProfile();
        }
      });
    });
  },

  sendTransfer(toUser, amount) {
    if (!this.enabled) return;
    this.db.ref("transfers").push({
      from: state.player.user,
      to: toUser,
      amount,
      claimed: false,
      ts: Date.now()
    });
  },

  saveUserProfile(userKey, profileData) {
    if (!this.enabled) return;
    this.db.ref("users/" + userKey + "/profile").set(profileData);
  }
};

// AUTENTICACIÓN SIN CORREO (Usuario + Contraseña)
const AuthUI = {
  mode: "login",
  faction: "pueblo",

  switchTab(mode) {
    this.mode = mode;
    document.getElementById("tab-login").classList.toggle("active", mode === "login");
    document.getElementById("tab-register").classList.toggle("active", mode === "register");
    document.getElementById("register-fields").classList.toggle("hidden", mode !== "register");
    document.getElementById("auth-submit").textContent = mode === "login" ? "Iniciar Sesión" : "Registrar y Jugar";
    document.getElementById("auth-error").classList.add("hidden");
  },

  selectFaction(f) {
    this.faction = f;
    document.querySelectorAll(".faction-btn").forEach(b => {
      b.classList.toggle("selected", b.dataset.faction === f);
    });
  },

  error(msg) {
    const el = document.getElementById("auth-error");
    el.textContent = msg;
    el.classList.remove("hidden");
  },

  async submit() {
    const rawUser = document.getElementById("auth-user").value.trim();
    const pass = document.getElementById("auth-pass").value;
    const userKey = rawUser.toLowerCase().replace(/[^a-z0-9_]/g, "");

    if (userKey.length < 3) return this.error("El usuario debe tener al menos 3 letras o números.");
    if (pass.length < 4) return this.error("La contraseña debe tener al menos 4 caracteres.");

    const passHash = await hashPass(pass);
    const btn = document.getElementById("auth-submit");
    btn.disabled = true;

    try {
      if (this.mode === "register") {
        const snap = NetSync.enabled ? await NetSync.db.ref("users/" + userKey).once("value") : null;
        if (snap && snap.exists()) {
          btn.disabled = false;
          return this.error("Ese usuario ya existe. Elige otro o inicia sesión.");
        }

        const role = document.getElementById("auth-role").value;
        const startX = this.faction === "pueblo" ? -38 : 38;
        const profile = {
          user: userKey,
          name: rawUser,
          faction: this.faction,
          verified: role === "lider",
          hp: 100,
          hunger: 100,
          thirst: 100,
          energy: 100,
          strength: role === "lider" ? 40 : role === "calle" ? 25 : 10,
          level: role === "lider" ? 10 : role === "calle" ? 6 : 1,
          xp: 0,
          power: role === "lider" ? 50 : 0,
          money: role === "lider" ? 5000000 : role === "calle" ? 60000 : 15000,
          bag: { pan: 1, agua: 1, botiquin: 0, ganzua: role === "calle" ? 1 : 0 },
          properties: [],
          wantedUntil: 0,
          x: startX,
          z: 0,
          rotY: this.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2
        };

        if (NetSync.enabled) {
          await NetSync.db.ref("users/" + userKey).set({ passHash, profile });
        }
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
        if (!record) {
          btn.disabled = false;
          return this.error("Usuario no encontrado. Crea una cuenta primero.");
        }
        if (record.passHash !== passHash) {
          btn.disabled = false;
          return this.error("Contraseña incorrecta.");
        }
        this.enterGame(record.profile);
      }
    } catch (e) {
      this.error("Error de conexión. Intenta de nuevo.");
    } finally {
      btn.disabled = false;
    }
  },

  enterGame(profile) {
    state.player = { ...state.player, ...profile };
    state.player.hp = Math.max(25, state.player.hp || 100);
    state.playerId = "u_" + profile.user;
    state.zone = profile.x < 0 ? "pueblo" : "orden";
    state.started = true;

    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("hud").classList.remove("hidden");

    World3D.init();
    Game.updateHUD();
    showToast(`Bienvenido a Dos Banderas, ${state.player.name}`);
  }
};

// 3. TELÉFONO, RED SOCIAL Y MAPA GPS (PhoneUI)
const PhoneUI = {
  tab: "social",
  socialFilter: "global",

  open() {
    document.getElementById("phone-modal").classList.remove("hidden");
    this.render();
  },
  close() {
    document.getElementById("phone-modal").classList.add("hidden");
  },
  switchTab(t) {
    this.tab = t;
    document.querySelectorAll(".phone-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === t));
    this.render();
  },
  setFilter(f) {
    this.socialFilter = f;
    this.render();
  },
  publish() {
    const inp = document.getElementById("post-input");
    const txt = (inp?.value || "").trim();
    if (!txt) return;
    NetSync.publishPost({
      author: state.player.name,
      faction: state.player.faction,
      verified: state.player.verified,
      type: "user",
      scope: this.socialFilter,
      text: txt.slice(0, 140)
    });
    inp.value = "";
    SoundFX.play(660, 0.06);
  },
  sendSOS() {
    NetSync.publishPost({
      author: state.player.name,
      faction: state.player.faction,
      type: "alert",
      scope: "city",
      text: `🆘 Necesito ayuda en (${Math.round(state.player.x)}, ${Math.round(state.player.z)}) — ${state.zone === "pueblo" ? "Pueblo" : "Orden"}`
    });
    SoundFX.alert();
    showToast("Alerta enviada a tu ciudad");
  },
  useItem(key) {
    if (!state.player.bag[key] || state.player.bag[key] <= 0) return;
    state.player.bag[key]--;
    if (key === "pan") { state.player.hunger = Math.min(100, state.player.hunger + 35); state.player.energy = Math.min(100, state.player.energy + 10); }
    if (key === "agua") { state.player.thirst = Math.min(100, state.player.thirst + 40); state.player.energy = Math.min(100, state.player.energy + 10); }
    if (key === "botiquin") { state.player.hp = Math.min(100, state.player.hp + 55); }
    SoundFX.coin();
    Game.saveProfile();
    this.render();
  },
  transfer() {
    const to = (document.getElementById("bank-to")?.value || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
    const amt = Math.floor(Number(document.getElementById("bank-amt")?.value || 0));
    if (!to || to === state.player.user) return showToast("Usuario destino inválido");
    if (amt <= 0 || amt > state.player.money) return showToast("Monto inválido o insuficiente");
    state.player.money -= amt;
    NetSync.sendTransfer(to, amt);
    Game.saveProfile();
    SoundFX.coin();
    showToast(`Enviaste ${fmtCOP(amt)} a ${to}`);
    this.render();
  },

  render() {
    const el = document.getElementById("phone-content");
    if (!el) return;

    if (this.tab === "social") {
      const posts = state.socialPosts.filter(p =>
        this.socialFilter === "global" || p.scope === "global" || p.faction === state.player.faction
      );
      el.innerHTML = `
        <div class="sub-tabs">
          <button class="sub-tab ${this.socialFilter === "global" ? "active" : ""}" onclick="PhoneUI.setFilter('global')">🌍 Global</button>
          <button class="sub-tab ${this.socialFilter === "city" ? "active" : ""}" onclick="PhoneUI.setFilter('city')">🏙️ Mi Ciudad</button>
        </div>
        <div class="row-input">
          <input id="post-input" maxlength="140" placeholder="Publicar en el muro..." />
          <button class="action-btn" onclick="PhoneUI.publish()">Enviar</button>
        </div>
        <button class="action-btn" style="background:#dc2626" onclick="PhoneUI.sendSOS()">🆘 Botón de Pánico (Mi Ciudad)</button>
        ${posts.map(p => `
          <div class="post-card ${p.type === "alert" ? "alert" : p.faction}">
            <div class="post-meta">${p.author || "Sistema"} ${p.verified ? "✓" : ""} · ${p.faction === "orden" ? "Azul" : "Amarillo"}</div>
            <div class="post-text">${(p.text || "").replace(/</g, "&lt;")}</div>
          </div>
        `).join("") || "<small>No hay publicaciones aún.</small>"}
      `;
    } else if (this.tab === "gps") {
      el.innerHTML = `
        <canvas id="gps-canvas" width="340" height="290"></canvas>
        <small style="color:#94a3b8;text-align:center;">🟢 Tú · 🟡 Pueblo · 🔵 Orden · Franja central: Río y Puente</small>
      `;
      this.drawGPS();
    } else if (this.tab === "bag") {
      const b = state.player.bag;
      el.innerHTML = `
        <div class="action-item"><div><strong>🍞 Pan (${b.pan || 0})</strong><small>+35 Hambre, +10 Energía</small></div><button class="action-btn" onclick="PhoneUI.useItem('pan')">Comer</button></div>
        <div class="action-item"><div><strong>💧 Agua (${b.agua || 0})</strong><small>+40 Sed, +10 Energía</small></div><button class="action-btn" onclick="PhoneUI.useItem('agua')">Beber</button></div>
        <div class="action-item"><div><strong>🩹 Botiquín (${b.botiquin || 0})</strong><small>+55 Vida (HP)</small></div><button class="action-btn" onclick="PhoneUI.useItem('botiquin')">Usar</button></div>
        <div class="action-item"><div><strong>🧰 Ganzúa (${b.ganzua || 0})</strong><small>Se usa al robar un carro</small></div></div>
      `;
    } else if (this.tab === "bank") {
      el.innerHTML = `
        <div class="action-item"><div><strong>Saldo disponible</strong><small style="color:#4ade80;font-size:16px;font-weight:800;">${fmtCOP(state.player.money)}</small></div></div>
        <div class="form-group"><label>Usuario destino (ej: juanperez)</label><input id="bank-to" placeholder="usuario" /></div>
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

    // Fondo tierra
    ctx.fillStyle = "#166534";
    ctx.fillRect(0, 0, w, h);

    // Río azul central
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(mapX(GAME_CONFIG.riverMinX), 0, mapX(GAME_CONFIG.riverMaxX) - mapX(GAME_CONFIG.riverMinX), h);

    // Puente principal y carretera
    ctx.fillStyle = "#475569";
    ctx.fillRect(0, mapZ(-9), w, mapZ(9) - mapZ(-9));

    // Paso ilegal (Balsa)
    ctx.fillStyle = "#b45309";
    ctx.fillRect(mapX(GAME_CONFIG.riverMinX) - 2, mapZ(GAME_CONFIG.raftZ - 4), mapX(GAME_CONFIG.riverMaxX) - mapX(GAME_CONFIG.riverMinX) + 4, 14);

    // Lugares clave
    World3D.places.forEach(p => {
      ctx.fillStyle = p.color || "#facc15";
      ctx.beginPath();
      ctx.arc(mapX(p.x), mapZ(p.z), 4.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Otros jugadores
    Object.values(state.otherPlayers).forEach(op => {
      ctx.fillStyle = op.faction === "orden" ? "#60a5fa" : "#facc15";
      ctx.beginPath();
      ctx.arc(mapX(op.x), mapZ(op.z), 5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Yo
    ctx.fillStyle = "#22c55e";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mapX(state.player.x), mapZ(state.player.z), 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
};

// 4. MOTOR 3D, RÍO, PUENTE, CIUDADES, COLISIONES Y CÁMARA (World3D)
window.World3D = {
  scene: null,
  camera: null,
  renderer: null,
  sunLight: null,
  hemiLight: null,
  waterMesh: null,
  flagMesh: null,
  camYawOffset: 0,
  manualCamActive: false,
  colliders: [],
  places: [],
  lampLights: [],
  traffic: [],
  npcs: [],
  playerMesh: null,
  otherMeshes: {},
  walkPhase: 0,

  init() {
    if (this.renderer) return;
    const container = document.getElementById("game-container");
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 60, 210);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 350);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Luces
    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 0.65);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.0);
    this.sunLight.position.set(55, 85, 45);
    this.sunLight.castShadow = true;
    // REGLA OBLIGATORIA: usar shadow.mapSize
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 220;
    this.sunLight.shadow.camera.left = -90;
    this.sunLight.shadow.camera.right = 90;
    this.sunLight.shadow.camera.top = 90;
    this.sunLight.shadow.camera.bottom = -90;
    this.scene.add(this.sunLight);

    this.buildTerrain();
    this.buildCities();
    this.buildTraffic();
    this.buildNPCs();

    // Crear jugador
    this.playerMesh = this.createHumanoid(state.player.faction === "orden" ? 0x2563eb : 0xeab308);
    this.playerMesh.position.set(state.player.x, 0, state.player.z);
    this.playerMesh.rotation.y = state.player.rotY;
    this.scene.add(this.playerMesh);

    // Posición inicial válida de cámara y lookAt desde el primer frame
    this.camera.position.set(state.player.x, 8, state.player.z + 14);
    this.camera.lookAt(state.player.x, 1.5, state.player.z);

    window.addEventListener("resize", () => {
      if (!this.camera || !this.renderer) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  },

  addBoxCollider(x, z, w, d) {
    this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  },

  canMoveTo(x, z, radius = 0.8) {
    const h = GAME_CONFIG.worldHalf - 2;
    if (x < -h || x > h || z < -h || z > h) return false;
    // Bloquear caída al río fuera del puente y la balsa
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
    // Suelo Oeste (Pueblo - cálido) y Este (Orden - moderno)
    const matPueblo = new THREE.MeshLambertMaterial({ color: 0x65a30d });
    const matOrden = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const west = new THREE.Mesh(new THREE.BoxGeometry(100, 1, 224), matPueblo);
    west.position.set(-62, -0.5, 0);
    west.receiveShadow = true;
    this.scene.add(west);

    const east = new THREE.Mesh(new THREE.BoxGeometry(100, 1, 224), matOrden);
    east.position.set(62, -0.5, 0);
    east.receiveShadow = true;
    this.scene.add(east);

    // Río azul translúcido
    const riverGeo = new THREE.PlaneGeometry(24, 224, 8, 24);
    const riverMat = new THREE.MeshPhongMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.78, shininess: 90 });
    this.waterMesh = new THREE.Mesh(riverGeo, riverMat);
    this.waterMesh.rotation.x = -Math.PI / 2;
    this.waterMesh.position.y = -0.35;
    this.scene.add(this.waterMesh);

    // Carretera principal dos carriles
    const road = new THREE.Mesh(new THREE.BoxGeometry(220, 0.14, 18), new THREE.MeshLambertMaterial({ color: 0x1e293b }));
    road.position.set(0, 0.02, 0);
    road.receiveShadow = true;
    this.scene.add(road);

    // Líneas amarillas de la carretera
    for (let x = -100; x <= 100; x += 10) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(5, 0.05, 0.4), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      stripe.position.set(x, 0.1, 0);
      this.scene.add(stripe);
    }

    // Puente principal con barandas
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(28, 0.5, 20), new THREE.MeshLambertMaterial({ color: 0x64748b }));
    bridge.position.set(0, -0.15, 0);
    bridge.receiveShadow = true;
    this.scene.add(bridge);

    const railMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
    [-9.6, 9.6].forEach(z => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(26, 1.3, 0.5), railMat);
      rail.position.set(0, 0.75, z);
      rail.castShadow = true;
      this.scene.add(rail);
    });

    // Mástil de Bandera en el centro del puente
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 7), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    pole.position.set(0, 3.5, -8.8);
    this.scene.add(pole);
    this.flagMesh = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.4, 0.15), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.flagMesh.position.set(1.4, 6.2, -8.8);
    this.scene.add(this.flagMesh);
    this.places.push({ id: "flag", label: "Reclamar Bandera del Puente", type: "flag", x: 0, z: -7, radius: 5, color: "#ffffff" });

    // Paso ilegal (Balsa de madera en Z = 62)
    const raft = new THREE.Mesh(new THREE.BoxGeometry(25, 0.4, 8), new THREE.MeshLambertMaterial({ color: 0x92400e }));
    raft.position.set(0, -0.1, GAME_CONFIG.raftZ);
    raft.receiveShadow = true;
    this.scene.add(raft);
    this.places.push({ id: "raft", label: "Paso Ilegal (Balsa)", type: "raft", x: 0, z: GAME_CONFIG.raftZ, radius: 8, color: "#b45309" });

    // Puesto de peaje en lado Orden
    const toll = new THREE.Mesh(new THREE.BoxGeometry(3, 3.2, 4), new THREE.MeshLambertMaterial({ color: 0x1d4ed8 }));
    toll.position.set(18, 1.6, -12);
    toll.castShadow = true;
    this.scene.add(toll);
    this.addBoxCollider(18, -12, 3, 4);
    this.places.push({ id: "toll", label: "Puesto de Control / Peaje ($1.500)", type: "toll", x: 18, z: -8, radius: 7, color: "#3b82f6" });
  },

  addBuilding(x, z, w, h, d, color, placeInfo = null) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.addBoxCollider(x, z, w, d);
    if (placeInfo) {
      this.places.push({ ...placeInfo, x: placeInfo.px ?? x, z: placeInfo.pz ?? (z + (z < 0 ? d / 2 + 3.5 : -d / 2 - 3.5)), radius: 6 });
    }
  },

  addLamp(x, z, color = 0xfef08a) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6), new THREE.MeshLambertMaterial({ color: 0x1e293b }));
    pole.position.set(x, 3, z);
    this.scene.add(pole);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.35), new THREE.MeshBasicMaterial({ color }));
    bulb.position.set(x, 6.2, z);
    this.scene.add(bulb);
    const light = new THREE.PointLight(color, 0, 22);
    light.position.set(x, 5.8, z);
    this.scene.add(light);
    this.lampLights.push(light);
  },

  buildCities() {
    // CIUDAD 1: PUEBLO (Oeste - Amarillo / Cálido)
    this.addBuilding(-34, -22, 12, 7, 10, 0xfacc15, { id: "tienda_p", label: "Tienda del Pueblo", type: "shop", color: "#facc15" });
    this.addBuilding(-54, -22, 14, 9, 11, 0xf97316, { id: "hotel_p", label: "Hotel La Plaza", type: "hotel", color: "#f97316" });
    this.addBuilding(-74, -22, 14, 11, 12, 0xf8fafc, { id: "hosp_p", label: "Hospital del Pueblo", type: "hospital", color: "#ef4444" });
    this.addBuilding(-34, 24, 14, 5, 12, 0xa16207, { id: "obra_p", label: "Obra en Construcción", type: "work", color: "#d97706" });
    this.addBuilding(-56, 24, 11, 7, 10, 0xfb7185, { id: "casa_p", label: "Casa en Venta ($45.000)", type: "house", price: 45000, power: 15, color: "#fb7185" });

    // Parque para entrenar fuerza
    const park = new THREE.Mesh(new THREE.BoxGeometry(14, 0.2, 12), new THREE.MeshLambertMaterial({ color: 0x22c55e }));
    park.position.set(-76, 0.1, 24);
    this.scene.add(park);
    this.places.push({ id: "park_p", label: "Parque de Entrenamiento", type: "gym", x: -76, z: 24, radius: 7, color: "#22c55e" });

    // CIUDAD 2: ORDEN (Este - Azul / Moderno)
    this.addBuilding(34, -24, 12, 15, 12, 0x3b82f6, { id: "tienda_o", label: "Supermercado Orden", type: "shop", color: "#3b82f6" });
    this.addBuilding(56, -24, 14, 22, 12, 0x1e3a8a, { id: "hotel_o", label: "Hotel Torre Azul", type: "hotel", color: "#1d4ed8" });
    this.addBuilding(78, -24, 15, 16, 13, 0xe2e8f0, { id: "hosp_o", label: "Clínica Central", type: "hospital", color: "#ef4444" });
    this.addBuilding(36, 26, 13, 24, 13, 0x334155, { id: "casa_o", label: "Apartamento Orden ($85.000)", type: "house", price: 85000, power: 30, color: "#38bdf8" });
    this.addBuilding(60, 26, 14, 18, 12, 0x0284c7, { id: "obra_o", label: "Obra Estatal Orden", type: "work", color: "#0ea5e9" });

    // Postes de luz
    [-70, -40, 40, 70].forEach(x => {
      this.addLamp(x, -11, x < 0 ? 0xfef08a : 0xbae6fd);
      this.addLamp(x, 11, x < 0 ? 0xfef08a : 0xbae6fd);
    });
  },

  createHumanoid(torsoColor = 0xeab308) {
    const g = new THREE.Group();
    const skin = new THREE.MeshLambertMaterial({ color: 0xf1c27d });
    const hair = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
    const shirt = new THREE.MeshLambertMaterial({ color: torsoColor });
    const pants = new THREE.MeshLambertMaterial({ color: 0x0f172a });

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 14), skin);
    head.position.y = 2.65;
    head.castShadow = true;
    g.add(head);

    const hairMesh = new THREE.Mesh(new THREE.SphereGeometry(0.43, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairMesh.position.y = 2.7;
    g.add(hairMesh);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.05, 0.45), shirt);
    torso.position.y = 1.7;
    torso.castShadow = true;
    g.add(torso);

    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.9, 0.28), skin);
    armL.position.set(-0.62, 1.65, 0);
    g.add(armL);

    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.9, 0.28), skin);
    armR.position.set(0.62, 1.65, 0);
    g.add(armR);

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.05, 0.34), pants);
    legL.position.set(-0.24, 0.58, 0);
    g.add(legL);

    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.05, 0.34), pants);
    legR.position.set(0.24, 0.58, 0);
    g.add(legR);

    g.userData = { armL, armR, legL, legR };
    return g;
  },

  animateHumanoid(mesh, speed, dt) {
    if (!mesh || !mesh.userData) return;
    const { armL, armR, legL, legR } = mesh.userData;
    if (speed > 0.3) {
      this.walkPhase += dt * (speed > 10 ? 13 : 8.5);
      const s = Math.sin(this.walkPhase) * 0.65;
      armL.rotation.x = s;
      armR.rotation.x = -s;
      legL.rotation.x = -s;
      legR.rotation.x = s;
    } else {
      armL.rotation.x *= 0.85;
      armR.rotation.x *= 0.85;
      legL.rotation.x *= 0.85;
      legR.rotation.x *= 0.85;
    }
  },

  buildTraffic() {
    const colors = [0xef4444, 0x3b82f6, 0xfacc15, 0x10b981];
    for (let i = 0; i < 4; i++) {
      const car = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.1, 2.2), new THREE.MeshLambertMaterial({ color: colors[i] }));
      body.position.y = 0.8;
      body.castShadow = true;
      car.add(body);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 1.9), new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }));
      roof.position.y = 1.65;
      car.add(roof);
      const dir = i % 2 === 0 ? 1 : -1;
      car.position.set(-70 + i * 45, 0, dir === 1 ? 4.4 : -4.4);
      car.rotation.y = dir === 1 ? 0 : Math.PI;
      this.scene.add(car);
      this.traffic.push({ mesh: car, dir, speed: 12 + i * 2, stolen: false });
    }
  },

  buildNPCs() {
    [
      { x: -45, z: -12, color: 0xf59e0b, dir: 1 },
      { x: 45, z: 12, color: 0x38bdf8, dir: -1 }
    ].forEach(n => {
      const m = this.createHumanoid(n.color);
      m.position.set(n.x, 0, n.z);
      this.scene.add(m);
      this.npcs.push({ mesh: m, dir: n.dir, baseX: n.x });
    });
  },

  syncOtherPlayers(data) {
    Object.keys(this.otherMeshes).forEach(id => {
      if (!data[id]) {
        this.scene.remove(this.otherMeshes[id]);
        delete this.otherMeshes[id];
      }
    });
    Object.entries(data).forEach(([id, p]) => {
      if (!this.otherMeshes[id]) {
        this.otherMeshes[id] = this.createHumanoid(p.faction === "orden" ? 0x2563eb : 0xeab308);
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
    document.getElementById("hud-flag-status").textContent =
      state.bridgeFlag === "libre" ? "🏳️ Puente libre" : state.bridgeFlag === "pueblo" ? "🚩 Pueblo (+10% obra)" : "🚩 Orden (+10% obra)";
  }
};

// 5. LÓGICA DEL JUEGO, CONTROLES 360° Y BUCLE PRINCIPAL
const Game = {
  lastSave: 0,
  lastNet: 0,

  saveProfile() {
    const key = state.player.user;
    if (!key) return;
    const p = { ...state.player };
    NetSync.saveUserProfile(key, p);
    const local = JSON.parse(localStorage.getItem("db_user_" + key) || "{}");
    local.profile = p;
    localStorage.setItem("db_user_" + key, JSON.stringify(local));
  },

  addXP(amount) {
    state.player.xp += amount;
    const need = state.player.level * 100;
    if (state.player.xp >= need) {
      state.player.xp -= need;
      state.player.level++;
      SoundFX.coin();
      showToast(`🎉 ¡Subiste a Nivel ${state.player.level}!`);
    }
  },

  cycleCamera() {
    state.camMode = (state.camMode + 1) % 3;
    document.getElementById("cam-label").textContent = ["N", "A", "C"][state.camMode];
  },

  openChatPrompt() {
    const txt = prompt("Mensaje rápido (aparece sobre tu personaje):");
    if (!txt) return;
    state.chatBubbles[state.playerId] = { text: txt.slice(0, 60), ts: Date.now() };
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY);
  },

  sleepStreet() {
    state.player.energy = Math.min(100, state.player.energy + 25);
    state.player.hp = Math.max(5, state.player.hp - 12);
    state.player.hunger = Math.max(0, state.player.hunger - 10);
    state.player.thirst = Math.max(0, state.player.thirst - 10);
    showToast("Dormiste en la calle (+25⚡, -12❤️, -10🍔/💧)");
    this.saveProfile();
  },

  exitVehicle() {
    if (!state.inVehicle) return;
    state.inVehicle.stolen = false;
    state.inVehicle = null;
    document.getElementById("btn-exit-car").classList.add("hidden");
    showToast("Te bajaste del vehículo");
  },

  closeModal() {
    document.getElementById("action-modal").classList.add("hidden");
  },

  openModal(title, html) {
    document.getElementById("modal-title").textContent = title;
    document.getElementById("modal-body").innerHTML = html;
    document.getElementById("action-modal").classList.remove("hidden");
  },

  interact() {
    const t = state.nearbyTarget;
    if (!t) return;

    if (t.type === "shop") {
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🍞 Pan</strong><small>$2.000 · Va a tu bolsa</small></div><button class="action-btn" onclick="Game.buyItem('pan',2000)">Comprar</button></div>
        <div class="action-item"><div><strong>💧 Agua</strong><small>$1.500 · Va a tu bolsa</small></div><button class="action-btn" onclick="Game.buyItem('agua',1500)">Comprar</button></div>
        <div class="action-item"><div><strong>🩹 Botiquín</strong><small>$8.000 · +55 Vida</small></div><button class="action-btn" onclick="Game.buyItem('botiquin',8000)">Comprar</button></div>
        <div class="action-item"><div><strong>🧰 Ganzúa</strong><small>$15.000 · Facilita robo</small></div><button class="action-btn" onclick="Game.buyItem('ganzua',15000)">Comprar</button></div>
      `);
    } else if (t.type === "work") {
      const bonus = state.bridgeFlag === state.player.faction ? 1.1 : 1;
      const pay = Math.round(6500 * bonus);
      if (state.player.energy < 15) return showToast("Necesitas al menos 15 de energía");
      state.player.energy -= 15;
      state.player.hunger = Math.max(0, state.player.hunger - 8);
      state.player.thirst = Math.max(0, state.player.thirst - 8);
      state.player.money += pay;
      this.addXP(35);
      SoundFX.coin();
      showToast(`🧱 Cargaste bultos (+${fmtCOP(pay)}, +35 XP)`);
      this.saveProfile();
    } else if (t.type === "hotel") {
      if (state.player.money < 5000) return showToast("Necesitas $5.000 para dormir");
      state.player.money -= 5000;
      state.player.energy = 100;
      state.player.hp = Math.min(100, state.player.hp + 40);
      SoundFX.coin();
      showToast("🛏️ Dormiste seguro (+100% Energía, +40 HP)");
      this.saveProfile();
    } else if (t.type === "hospital") {
      if (state.player.money < 7000) return showToast("Necesitas $7.000 para curarte");
      state.player.money -= 7000;
      state.player.hp = 100;
      SoundFX.coin();
      showToast("🏥 Curado al 100%");
      this.saveProfile();
    } else if (t.type === "house") {
      if (state.player.properties.includes(t.id)) return showToast("Ya eres dueño de esta propiedad");
      if (state.player.money < t.price) return showToast(`Necesitas ${fmtCOP(t.price)}`);
      state.player.money -= t.price;
      state.player.power += t.power;
      state.player.properties.push(t.id);
      SoundFX.coin();
      showToast(`🏠 ¡Compraste propiedad! (+${t.power} Poder)`);
      this.saveProfile();
    } else if (t.type === "gym") {
      if (state.player.energy < 12) return showToast("Necesitas más energía para entrenar");
      state.player.energy -= 12;
      state.player.strength += 2;
      this.addXP(20);
      showToast("💪 Entrenaste físico (+2 Fuerza, +20 XP)");
      this.saveProfile();
    } else if (t.type === "toll") {
      if (state.player.money < GAME_CONFIG.tollCost) return showToast("No tienes $1.500 para el peaje");
      state.player.money -= GAME_CONFIG.tollCost;
      state.tollPaidUntil = Date.now() + 90000;
      SoundFX.coin();
      showToast("✅ Peaje pagado. Puedes cruzar tranquilo.");
      this.saveProfile();
    } else if (t.type === "flag") {
      NetSync.setFlag(state.player.faction);
      SoundFX.coin();
      NetSync.publishPost({
        author: "Sistema",
        faction: state.player.faction,
        type: "alert",
        scope: "global",
        text: `🚩 ${state.player.name} izó la bandera de ${state.player.faction === "orden" ? "ORDEN" : "PUEBLO"} en el puente.`
      });
      showToast("¡Bandera reclamada para tu ciudad!");
    } else if (t.type === "car") {
      const hasLockpick = (state.player.bag.ganzua || 0) > 0;
      const canSteal = (state.player.level >= 6 && state.player.strength >= 25) || hasLockpick;
      if (!canSteal) {
        SoundFX.alert();
        state.player.wantedUntil = Date.now() + 45000;
        NetSync.publishPost({
          author: "Alerta Policial",
          faction: state.player.faction,
          type: "alert",
          scope: "global",
          text: `🚨 ${state.player.name} intentó robar un vehículo sin éxito (Req. Nv6/Fza25 o Ganzúa).`
        });
        return showToast("Falló el robo: alerta publicada en el Muro");
      }
      if (hasLockpick) state.player.bag.ganzua--;
      state.inVehicle = t.ref;
      t.ref.stolen = true;
      document.getElementById("btn-exit-car").classList.remove("hidden");
      showToast("🚗 Vehículo tomado. Conduce con el joystick.");
    }
  },

  buyItem(key, price) {
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price;
    state.player.bag[key] = (state.player.bag[key] || 0) + 1;
    SoundFX.coin();
    showToast(`Compraste ${key} (guardado en tu bolsa)`);
    this.saveProfile();
  },

  updateHUD() {
    const p = state.player;
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-faction-dot").style.background = p.faction === "orden" ? "#3b82f6" : "#facc15";
    document.getElementById("hud-verified").classList.toggle("hidden", !p.verified);
    document.getElementById("hud-wanted").classList.toggle("hidden", Date.now() > (p.wantedUntil || 0));
    document.getElementById("hud-money").textContent = fmtCOP(p.money);
    document.getElementById("hud-level").textContent = p.level;
    document.getElementById("hud-str").textContent = p.strength;
    document.getElementById("hud-power").textContent = p.power;

    document.getElementById("bar-hp").style.width = `${Math.max(0, p.hp)}%`;
    document.getElementById("bar-hunger").style.width = `${Math.max(0, p.hunger)}%`;
    document.getElementById("bar-thirst").style.width = `${Math.max(0, p.thirst)}%`;
    document.getElementById("bar-energy").style.width = `${Math.max(0, p.energy)}%`;

    const hour = Math.floor(state.dayTime * 24);
    const min = Math.floor((state.dayTime * 24 - hour) * 60);
    const isDay = hour >= 6 && hour < 19;
    document.getElementById("hud-time").textContent = `${isDay ? "☀️" : "🌙"} ${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  }
};

// Configuración de Controles Táctiles (Joystick Pointer Events + Cámara)
function setupControls() {
  const joyZone = document.getElementById("joystick-zone");
  const stick = document.getElementById("joystick-stick");
  const camZone = document.getElementById("camera-drag-zone");
  const sprintBtn = document.getElementById("btn-sprint");

  joyZone.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    joy.active = true;
    joy.pointerId = e.pointerId;
    const rect = joyZone.getBoundingClientRect();
    joy.originX = rect.left + rect.width / 2;
    joy.originY = rect.top + rect.height / 2;
    joyZone.setPointerCapture(e.pointerId);
  });

  joyZone.addEventListener("pointermove", (e) => {
    if (!joy.active || e.pointerId !== joy.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - joy.originX;
    const dy = e.clientY - joy.originY;
    const maxR = 42;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const ang = Math.atan2(dy, dx);
    joy.x = (Math.cos(ang) * clamped) / maxR;
    joy.y = (Math.sin(ang) * clamped) / maxR;
    stick.style.transform = `translate(${joy.x * maxR}px, ${joy.y * maxR}px)`;
  });

  const endJoy = (e) => {
    if (e.pointerId !== joy.pointerId) return;
    e.stopPropagation();
    joy.active = false;
    joy.x = 0;
    joy.y = 0;
    stick.style.transform = "translate(0px, 0px)";
  };
  joyZone.addEventListener("pointerup", endJoy);
  joyZone.addEventListener("pointercancel", endJoy);

  camZone.addEventListener("pointerdown", (e) => {
    camDrag = true;
    World3D.manualCamActive = true;
    lastCamX = e.clientX;
    camZone.setPointerCapture(e.pointerId);
  });
  camZone.addEventListener("pointermove", (e) => {
    if (!camDrag) return;
    const dx = e.clientX - lastCamX;
    lastCamX = e.clientX;
    World3D.camYawOffset -= dx * 0.008;
  });
  const endCam = () => {
    camDrag = false;
    World3D.manualCamActive = false;
  };
  camZone.addEventListener("pointerup", endCam);
  camZone.addEventListener("pointercancel", endCam);

  sprintBtn.addEventListener("pointerdown", (e) => { e.stopPropagation(); state.sprinting = true; sprintBtn.classList.add("active"); });
  sprintBtn.addEventListener("pointerup", (e) => { e.stopPropagation(); state.sprinting = false; sprintBtn.classList.remove("active"); });
  sprintBtn.addEventListener("pointercancel", () => { state.sprinting = false; sprintBtn.classList.remove("active"); });
}

// Etiquetas 2D proyectadas
function updateLabels() {
  const layer = document.getElementById("labels-layer");
  if (!layer || !World3D.camera) return;
  let html = "";
  const proj = (x, y, z) => {
    const v = new THREE.Vector3(x, y, z).project(World3D.camera);
    if (v.z > 1) return null;
    return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  };

  const myChat = state.chatBubbles[state.playerId];
  if (myChat && Date.now() - myChat.ts < 5500) {
    const p = proj(state.player.x, 3.6, state.player.z);
    if (p) html += `<div class="chat-bubble" style="left:${p.x}px;top:${p.y}px">${myChat.text.replace(/</g, "&lt;")}</div>`;
  }

  Object.values(state.otherPlayers).forEach(op => {
    const p = proj(op.x, 3.4, op.z);
    if (!p) return;
    html += `<div class="name-tag" style="left:${p.x}px;top:${p.y}px">${op.name} ${op.verified ? "✓" : ""}</div>`;
    if (op.chat && Date.now() - (op.chatTs || 0) < 5500) {
      html += `<div class="chat-bubble" style="left:${p.x}px;top:${p.y - 18}px">${op.chat.replace(/</g, "&lt;")}</div>`;
    }
  });
  layer.innerHTML = html;
}

// BUCLE PRINCIPAL
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (!state.started || state.dead) return;
  const target = state.inVehicle ? state.inVehicle.mesh : World3D.playerMesh;
  // REGLA OBLIGATORIA: verificar que renderer, scene, camera y target existan
  if (!World3D.renderer || !World3D.scene || !World3D.camera || !target) return;

  // Movimiento 360° real relativo a la cámara
  const inputMag = Math.hypot(joy.x, joy.y);
  let moveSpeed = 0;
  if (inputMag > 0.08) {
    const maxSpd = state.inVehicle
      ? GAME_CONFIG.carSpeed
      : (state.sprinting && state.player.energy > 3 ? GAME_CONFIG.sprintSpeed : GAME_CONFIG.walkSpeed);
    moveSpeed = maxSpd * inputMag;

    const fwdX = -Math.sin(World3D.camYawOffset);
    const fwdZ = -Math.cos(World3D.camYawOffset);
    const rgtX = Math.cos(World3D.camYawOffset);
    const rgtZ = -Math.sin(World3D.camYawOffset);

    const dirX = fwdX * (-joy.y) + rgtX * joy.x;
    const dirZ = fwdZ * (-joy.y) + rgtZ * joy.x;
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = state.player.x + (dirX / len) * moveSpeed * dt;
    const nz = state.player.z + (dirZ / len) * moveSpeed * dt;

    if (World3D.canMoveTo(nx, nz)) {
      state.player.x = nx;
      state.player.z = nz;
    } else if (World3D.canMoveTo(nx, state.player.z)) {
      state.player.x = nx;
    } else if (World3D.canMoveTo(state.player.x, nz)) {
      state.player.z = nz;
    }

    const desiredYaw = Math.atan2(dirX, dirZ);
    let diff = desiredYaw - state.player.rotY;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    state.player.rotY += diff * 0.18;

    if (!state.inVehicle) {
      state.player.energy = Math.max(0, state.player.energy - (state.sprinting ? 4.2 : 1.1) * dt);
    }
  }

  target.position.set(state.player.x, 0, state.player.z);
  target.rotation.y = state.inVehicle ? state.player.rotY - Math.PI / 2 : state.player.rotY;
  if (state.inVehicle) {
    World3D.playerMesh.visible = false;
  } else {
    World3D.playerMesh.visible = true;
    World3D.animateHumanoid(World3D.playerMesh, moveSpeed, dt);
  }

  // Auto-giro suave de cámara detrás del personaje cuando camina y no arrastra
  if (moveSpeed > 0.5 && !World3D.manualCamActive) {
    const behindYaw = state.player.rotY + Math.PI;
    let cDiff = behindYaw - World3D.camYawOffset;
    while (cDiff > Math.PI) cDiff -= Math.PI * 2;
    while (cDiff < -Math.PI) cDiff += Math.PI * 2;
    World3D.camYawOffset += cDiff * 0.035;
  }

  // Modos de cámara (Normal, Aérea, Cerca)
  const camDist = state.camMode === 1 ? 26 : state.camMode === 2 ? 7 : 13;
  const camH = state.camMode === 1 ? 28 : state.camMode === 2 ? 4.5 : 7.5;
  const shake = state.shakeTime > 0 ? (Math.random() - 0.5) * 0.8 : 0;
  if (state.shakeTime > 0) state.shakeTime -= dt;

  World3D.camera.position.set(
    state.player.x + Math.sin(World3D.camYawOffset) * camDist + shake,
    camH,
    state.player.z + Math.cos(World3D.camYawOffset) * camDist + shake
  );
  World3D.camera.lookAt(
    state.player.x - Math.sin(World3D.camYawOffset) * 3,
    1.8,
    state.player.z - Math.cos(World3D.camYawOffset) * 3
  );

  // Indicador de Zona al cruzar el río
  const newZone = state.player.x < 0 ? "pueblo" : "orden";
  if (newZone !== state.zone) {
    state.zone = newZone;
    document.getElementById("hud-zone").textContent = newZone === "pueblo" ? "📍 Pueblo" : "📍 Ciudad del Orden";
    showToast(newZone === "pueblo" ? "📍 Cruzaste a: Pueblo" : "📍 Cruzaste a: Ciudad del Orden");
  }

  // Desgaste de supervivencia
  state.player.hunger = Math.max(0, state.player.hunger - 0.35 * dt);
  state.player.thirst = Math.max(0, state.player.thirst - 0.45 * dt);
  if (state.player.hunger <= 0 || state.player.thirst <= 0) {
    state.player.hp = Math.max(0, state.player.hp - 2.2 * dt);
  }

  // Tráfico y atropello
  World3D.traffic.forEach(c => {
    if (c.stolen) return;
    c.mesh.position.x += c.dir * c.speed * dt;
    if (c.mesh.position.x > 105) c.mesh.position.x = -105;
    if (c.mesh.position.x < -105) c.mesh.position.x = 105;
    if (!state.inVehicle && Math.hypot(c.mesh.position.x - state.player.x, c.mesh.position.z - state.player.z) < 2.6) {
      state.player.hp = Math.max(0, state.player.hp - 25);
      state.player.x += c.dir * 3;
      state.shakeTime = 0.3;
      SoundFX.hit();
      const fl = document.getElementById("damage-flash");
      fl.style.opacity = "1";
      setTimeout(() => fl.style.opacity = "0", 220);
      showToast("💥 ¡Te atropelló un carro! (-25 HP)");
    }
  });

  // NPCs peatones
  World3D.npcs.forEach(n => {
    n.mesh.position.x += n.dir * 2.2 * dt;
    if (Math.abs(n.mesh.position.x - n.baseX) > 18) n.dir *= -1;
    n.mesh.rotation.y = n.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  });

  // Río animado + Ciclo Día/Noche
  if (World3D.waterMesh) World3D.waterMesh.position.y = -0.35 + Math.sin(now * 0.002) * 0.08;
  state.dayTime = (state.dayTime + dt * 0.004) % 1;
  const sunAmt = Math.max(0.15, Math.sin(state.dayTime * Math.PI));
  World3D.sunLight.intensity = sunAmt * 1.1;
  World3D.hemiLight.intensity = 0.25 + sunAmt * 0.55;
  const skyColor = new THREE.Color().setHSL(0.57, 0.55, 0.12 + sunAmt * 0.55);
  World3D.scene.background = skyColor;
  World3D.scene.fog.color = skyColor;
  World3D.lampLights.forEach(l => l.intensity = sunAmt < 0.4 ? 1.4 : 0);

  // Detección de proximidad para botón contextual
  let found = null;
  for (const p of World3D.places) {
    if (Math.hypot(p.x - state.player.x, p.z - state.player.z) < p.radius) { found = p; break; }
  }
  if (!found && !state.inVehicle) {
    for (const c of World3D.traffic) {
      if (Math.hypot(c.mesh.position.x - state.player.x, c.mesh.position.z - state.player.z) < 5.2) {
        found = { type: "car", label: "Tomar / Robar Vehículo", ref: c };
        break;
      }
    }
  }
  state.nearbyTarget = found;
  const ib = document.getElementById("interact-btn");
  if (found) {
    document.getElementById("interact-text").textContent = found.label;
    ib.classList.remove("hidden");
  } else {
    ib.classList.add("hidden");
  }

  // Muerte hardcore
  if (state.player.hp <= 0) {
    state.dead = true;
    document.getElementById("death-screen").classList.remove("hidden");
    return;
  }

  // Sincronización periódica
  if (now - Game.lastNet > 220) {
    Game.lastNet = now;
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY);
    Game.updateHUD();
  }
  if (now - Game.lastSave > 10000) {
    Game.lastSave = now;
    Game.saveProfile();
  }

  updateLabels();
  World3D.renderer.render(World3D.scene, World3D.camera);
}

// Arranque
NetSync.init();
setupControls();
requestAnimationFrame(animate);
