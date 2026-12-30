/* LÓGICA DEL JUEGO: LLUVIA, ESCONDITES DEL BOSQUE, PARLANTE/RADIO, POLICÍA POR CIUDAD Y LÍMITE DE 1.5H DEL JUEGO */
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
          bag: { pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 1, botiquin: 0, ganzua: 1, balde: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0, parlante: 0, pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0 },
          hasDog: false, equippedWeapon: null, rodUses: 0, ownedCar: null, garagedCar: null, children: [], contacts: [], wantedUntil: 0, hiddenUntil: 0,
          lastSeen: serverNow(), x: this.faction === "pueblo" ? -38 : 38, z: 0, rotY: this.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2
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
    } catch (_) { this.error("Error de conexión."); } finally { btn.disabled = false; }
  },
  enterGame(profile) {
    state.player = { ...state.player, ...profile, bag: { ...state.player.bag, ...(profile.bag || {}) }, garagedCar: profile.garagedCar || null, contacts: profile.contacts || [], lastSeen: serverNow() };
    state.player.hp = Math.max(35, state.player.hp || getMaxHP());
    state.playerId = "u_" + state.player.user;
    state.started = true;
    state.flashlightOn = false;
    state.tiedCow = null;
    if (document.getElementById("auth-remember")?.checked) localStorage.setItem("db_last_session", state.player.user);
    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("hud").classList.remove("hidden");
    if (state.player.ownedCar || state.player.garagedCar) document.getElementById("btn-spawn-car").classList.remove("hidden");
    World3D.init();
    World3D.updateHouseVisuals();
    World3D.updateFlagVisual();
    World3D.restoreGaragedCar();
    if (state.player.hasDog) World3D.spawnPetDog();
    NetSync.ensureHostClaim();
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    Game.updateWeaponButton();
    Game.updateHUD();
    showToast(`Bienvenido a Dos Banderas, ${state.player.name}`);
  }
};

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
  toggleRadio() {
    if ((state.player.bag.parlante || 0) <= 0) return showToast("Compra un 🔊 Parlante en la Ferretería primero");
    state.radioOn = !state.radioOn;
    SoundFX.ensure();
    if (state.radioOn) {
      SoundFX.playRadioStation(state.radioStation, false);
      showToast(`🔊 Parlante encendido: ${RADIO_STATIONS[state.radioStation].name}`);
    } else {
      SoundFX.stopRadioAudio();
      showToast("🔇 Parlante apagado");
    }
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    this.render();
  },
  setStation(idx) {
    const sameStation = state.radioOn && state.radioStation === idx;
    state.radioStation = idx;
    state.radioOn = true;
    SoundFX.ensure();
    SoundFX.playRadioStation(idx, sameStation);
    const st = RADIO_STATIONS[idx] || RADIO_STATIONS[0];
    const jumpIdx = (state.radioJumpIndex?.[st.id] || 0) + 1;
    showToast(`📻 ${st.name}${st.offsets?.length > 1 ? ` · salto #${jumpIdx}` : ""}`);
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    this.render();
  },
  publish() {
    const inp = document.getElementById("post-input");
    const txt = (inp?.value || "").trim();
    if (!txt) return;
    const ts = serverNow();
    NetSync.publishPost({ author: state.player.name, faction: state.player.faction, verified: state.player.verified || state.player.level >= 10, type: "user", scope: this.socialFilter, text: txt.slice(0, 140) });
    state.chatBubbles[state.playerId] = { text: `📢 ${txt.slice(0, 60)}`, ts };
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    inp.value = ""; SoundFX.play(660, 0.06);
  },
  sendSOS() {
    NetSync.publishPost({ author: state.player.name, faction: state.player.faction, type: "alert", scope: "city", text: `🆘 Ayuda en ${Game.getSectorLabel()}` });
    SoundFX.alert(); showToast("Alerta enviada");
  },
  setGpsTarget(x, z, label) { state.gpsTarget = { x, z, label }; showToast(`🧭 GPS fijado: ${label}`); this.close(); },
  clearGpsTarget() { state.gpsTarget = null; this.render(); },
  openChat(u) { NetSync.openPrivateChat(u); this.render(); },
  sendPM() {
    const inp = document.getElementById("pm-input");
    const txt = (inp?.value || "").trim();
    if (!txt || !state.activeChatPeer) return;
    NetSync.sendPrivateMsg(state.activeChatPeer, txt.slice(0, 160));
    inp.value = ""; SoundFX.play(700, 0.06);
  },
  toggleFlashlight() {
    if ((state.player.bag.linterna || 0) <= 0) return showToast("Compra una linterna en la Ferretería");
    state.flashlightOn = !state.flashlightOn;
    if (World3D.flashlight) World3D.flashlight.intensity = state.flashlightOn ? 3.2 : 0;
    showToast(state.flashlightOn ? "🔦 Linterna encendida" : "🔦 Linterna apagada");
    this.render();
  },
  useItem(key) {
    if (state.busyAction || !state.player.bag[key]) return;
    this.close();
    const map = { pan: [40, "hunger"], galletas: [25, "hunger"], pescado: [50, "hunger"], cosecha: [35, "hunger"], agua: [50, "thirst"], jugo: [45, "thirst"], cafe: [35, "energy"], leche: [40, "both"] };
    if (map[key]) {
      state.player.bag[key]--;
      Game.runTimedAction("eat", `Usando ${key}`, 2200, () => {
        const [gain, t] = map[key];
        if (t === "hunger") state.player.hunger = Math.min(100, state.player.hunger + gain);
        if (t === "thirst") state.player.thirst = Math.min(100, state.player.thirst + gain);
        if (t === "energy") state.player.energy = Math.min(100, state.player.energy + gain);
        if (t === "both") { state.player.hunger = Math.min(100, state.player.hunger + 35); state.player.thirst = Math.min(100, state.player.thirst + 35); }
        SoundFX.coin(); Game.saveProfile(); Game.updateHUD();
      });
    } else if (key === "botiquin") {
      state.player.bag.botiquin--; state.player.hp = Math.min(getMaxHP(), state.player.hp + 60);
      SoundFX.coin(); showToast("🩹 +60 Vida"); Game.saveProfile(); Game.updateHUD();
    }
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
        <div class="row-input"><input id="post-input" maxlength="140" placeholder="Publicar (dura 2 días)..." /><button class="action-btn" onclick="PhoneUI.publish()">Enviar</button></div>
        <button class="action-btn danger" onclick="PhoneUI.sendSOS()">🆘 Botón de Pánico (dura 2h)</button>
        ${posts.map(p => `<div class="post-card ${p.type === "alert" ? "alert" : p.faction}"><div class="post-meta">${p.author || "Sistema"} ${p.verified ? "✓" : ""}</div><div class="post-text">${(p.text || "").replace(/</g, "&lt;")}</div></div>`).join("") || "<small>Sin publicaciones.</small>"}
      `;
    } else if (this.tab === "gps") {
      const myHouseId = getMyOwnedHouseId();
      const myHouse = myHouseId ? World3D.places.find(p => p.id === myHouseId) : null;
      const targets = World3D.places.filter(p => ["shop", "hardware", "workshop", "hospital", "governor", "police_station", "fishing", "farm"].includes(p.type));
      el.innerHTML = `
        <canvas id="gps-canvas" width="340" height="300"></canvas>
        <div class="action-item">
          <strong>🧭 Guía GPS Avanzada</strong>
          ${state.gpsTarget ? `<button class="mini-btn" onclick="PhoneUI.clearGpsTarget()">Quitar</button>` : ""}
        </div>
        ${myHouse ? `<button class="action-btn" onclick="PhoneUI.setGpsTarget(${myHouse.x},${myHouse.z},'Mi Casa')">🏠 Ir a Mi Casa</button>` : ""}
        <div style="display:flex;flex-wrap:wrap;gap:5px;">
          ${targets.slice(0, 12).map(t => `<button class="mini-btn" onclick="PhoneUI.setGpsTarget(${t.x},${t.z},'${t.label}')">${t.emoji} ${t.label.split(" ")[0]}</button>`).join("")}
        </div>
      `;
      this.drawGPS();
    } else if (this.tab === "contacts") {
      const nearby = Object.values(state.otherPlayers).filter(op => Math.hypot(op.x - state.player.x, op.z - state.player.z) < 28);
      el.innerHTML = `
        <strong style="font-size:12px;color:#fde68a;">Cerca:</strong>
        ${nearby.map(n => `<div class="action-item"><strong>${n.name}</strong><button class="action-btn" onclick="PhoneUI.openChat('${n.user || n.name}')">💬 Chat</button></div>`).join("") || "<small>Nadie cerca.</small>"}
        ${state.activeChatPeer ? `
          <div style="max-height:130px;overflow-y:auto;background:rgba(15,23,42,0.75);border-radius:10px;padding:8px;margin-bottom:6px;font-size:11px;">
            ${state.privateMessages.map(m => `<div style="margin-bottom:4px;"><b>${m.name || m.from}:</b> ${(m.text || "").replace(/</g, "&lt;")}</div>`).join("") || "<small>Sin mensajes.</small>"}
          </div>
          <div class="row-input"><input id="pm-input" placeholder="Mensaje..." /><button class="action-btn" onclick="PhoneUI.sendPM()">Enviar</button></div>
        ` : ""}
      `;
    } else if (this.tab === "bag") {
      const b = state.player.bag;
      el.innerHTML = `
        <div class="action-item"><div><strong>📻 Radio / Parlante (${b.parlante || 0})</strong><small>Suena en tu hombro y lo escuchan todos</small></div><button class="action-btn" onclick="PhoneUI.toggleRadio()">${state.radioOn ? "Apagar" : "Prender"}</button></div>
        ${b.parlante > 0 ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;">${RADIO_STATIONS.map(s => `<button class="mini-btn" onclick="PhoneUI.setStation(${s.id})">${state.radioStation === s.id && state.radioOn ? "▶️ " : ""}${s.name}</button>`).join("")}</div>` : ""}
        <div class="action-item"><div><strong>🍞 Pan (${b.pan || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('pan')">Comer</button></div>
        <div class="action-item"><div><strong>💧 Agua (${b.agua || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('agua')">Beber</button></div>
        <div class="action-item"><div><strong>☕ Energizante/Café (${b.cafe || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('cafe')">Tomar</button></div>
        <div class="action-item"><div><strong>🥛 Leche (${b.leche || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('leche')">Tomar</button></div>
        <div class="action-item"><div><strong>🐟 Pescado (${b.pescado || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('pescado')">Comer</button></div>
        <div class="action-item"><div><strong>🦴 Hueso (${b.hueso || 0})</strong><small>Sirve para domar un perro</small></div></div>
        <div class="action-item"><div><strong>🩹 Botiquín (${b.botiquin || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('botiquin')">Usar</button></div>
        <div class="action-item"><div><strong>🔦 Linterna (${b.linterna || 0})</strong></div><button class="action-btn" onclick="PhoneUI.toggleFlashlight()">${state.flashlightOn ? "Apagar" : "Encender"}</button></div>
        <div class="action-item"><div><strong>🪣 Balde (${b.balde || 0}) · 🪢 Cuerda (${b.cuerda || 0}) · 🔨 Martillo (${b.martillo || 0})</strong></div></div>
      `;
    } else if (this.tab === "bank") {
      el.innerHTML = `<div class="action-item"><div><strong>Saldo</strong><small style="color:#4ade80;font-size:16px;font-weight:800;">${fmtCOP(state.player.money)}</small></div></div>`;
    } else if (this.tab === "stats") {
      el.innerHTML = `<div class="stat-box"><strong>🏆 Nivel ${state.player.level}</strong><small>Poder: ${state.player.power} · Fuerza: ${state.player.strength} · ${state.isHost ? "🌐 Host Sala" : "⚡ Cliente"} · ${state.isRaining ? "🌧️ Lloviendo" : "☀️ Despejado"}</small></div>`;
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
    (World3D.mapBuildings || []).forEach(b => {
      ctx.fillStyle =
        b.type === "governor" ? "#eab308" :
        b.type === "police_station" ? "#2563eb" :
        b.type === "hospital" ? "#ef4444" :
        (b.type === "shop" || b.type === "hardware" || b.type === "workshop") ? "#f97316" :
        b.type === "park" ? "#22c55e" : "#94a3b8";
      ctx.fillRect(mapX(b.x - b.w / 2), mapZ(b.z - b.d / 2), (b.w / (GAME_CONFIG.worldHalf * 2)) * w, (b.d / (GAME_CONFIG.worldHalf * 2)) * h);
    });
    ctx.fillStyle = "#2563eb"; ctx.fillRect(mapX(GAME_CONFIG.riverMinX), 0, mapX(GAME_CONFIG.riverMaxX) - mapX(GAME_CONFIG.riverMinX), h);
    ctx.fillStyle = "#475569";
    [-138, -92, -46, 0, 46, 92, 138].forEach(z => ctx.fillRect(mapX(-156), mapZ(z - 4), mapX(156) - mapX(-156), 3));
    [-152, -110, -68, -26, 26, 68, 110, 152].forEach(x => ctx.fillRect(mapX(x - 4), mapZ(-142), 3, mapZ(142) - mapZ(-142)));
    World3D.places.forEach(p => { if (p.emoji && p.type !== "house" && p.type !== "hide_spot") ctx.fillText(p.emoji, mapX(p.x), mapZ(p.z)); });
    if (state.gpsTarget) {
      ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2.5; ctx.beginPath();
      ctx.moveTo(mapX(state.player.x), mapZ(state.player.z));
      ctx.lineTo(mapX(state.gpsTarget.x), mapZ(state.gpsTarget.z));
      ctx.stroke();
      ctx.fillStyle = "#38bdf8"; ctx.beginPath(); ctx.arc(mapX(state.gpsTarget.x), mapZ(state.gpsTarget.z), 5, 0, Math.PI * 2); ctx.fill();
    }
    Object.values(state.otherPlayers).forEach(op => {
      if (op.hid) return;
      ctx.fillStyle = op.faction === "orden" ? "#60a5fa" : "#facc15";
      ctx.beginPath(); ctx.arc(mapX(op.x), mapZ(op.z), 4, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = "#22c55e"; ctx.beginPath(); ctx.arc(mapX(state.player.x), mapZ(state.player.z), 5, 0, Math.PI * 2); ctx.fill();
  }
};

function drawMiniMap() {
  const c = document.getElementById("minimap-canvas");
  if (!c) return;
  const ctx = c.getContext("2d");
  const w = c.width, h = c.height, cx = w / 2, cy = h / 2;
  const scale = 1.15;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.fillStyle = "#14532d";
  ctx.fillRect(0, 0, w, h);
  ctx.translate(cx, cy);
  ctx.rotate(state.player.rotY - Math.PI);
  const toX = (wx) => (wx - state.player.x) * scale;
  const toY = (wz) => (wz - state.player.z) * scale;

  ctx.fillStyle = "#1e293b";
  ctx.fillRect(toX(-158), toY(-145), 146 * scale, 290 * scale);
  ctx.fillRect(toX(12), toY(-145), 146 * scale, 290 * scale);

  (World3D.mapBuildings || []).forEach(b => {
    ctx.fillStyle =
      b.type === "governor" ? "#eab308" :
      b.type === "police_station" ? "#2563eb" :
      b.type === "hospital" ? "#ef4444" :
      (b.type === "shop" || b.type === "hardware" || b.type === "workshop") ? "#f97316" :
      b.type === "park" ? "#22c55e" : "#94a3b8";
    ctx.fillRect(toX(b.x - b.w / 2), toY(b.z - b.d / 2), b.w * scale, b.d * scale);
  });

  ctx.fillStyle = "#0ea5e9";
  ctx.fillRect(toX(GAME_CONFIG.riverMinX), toY(-205), (GAME_CONFIG.riverMaxX - GAME_CONFIG.riverMinX) * scale, 410 * scale);

  ctx.fillStyle = "#475569";
  [-138, -92, -46, 0, 46, 92, 138].forEach(z => ctx.fillRect(toX(-156), toY(z - 4.5), 312 * scale, 9 * scale));
  [-152, -110, -68, -26, 26, 68, 110, 152].forEach(x => ctx.fillRect(toX(x - 4), toY(-142), 8 * scale, 284 * scale));

  if (state.gpsTarget) {
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(toX(state.gpsTarget.x), toY(state.gpsTarget.z));
    ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath(); ctx.arc(toX(state.gpsTarget.x), toY(state.gpsTarget.z), 4.5, 0, Math.PI * 2); ctx.fill();
  }

  Object.values(state.otherPlayers).forEach(op => {
    if (op.hid) return;
    ctx.fillStyle = op.faction === "orden" ? "#60a5fa" : "#facc15";
    ctx.beginPath(); ctx.arc(toX(op.x), toY(op.z), 4, 0, Math.PI * 2); ctx.fill();
  });
  ctx.restore();
  ctx.fillStyle = "#22c55e";
  ctx.beginPath();
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx - 5, cy + 6);
  ctx.lineTo(cx + 5, cy + 6);
  ctx.closePath();
  ctx.fill();
}

const Game = {
  lastSave: 0, lastNet: 0, lastHostPush: 0, lastLabels: 0, lastEventCheck: 0, lastAmbientSfx: 0, _wasHidden: false, _honkTimer: null,
  toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); },
  getSectorLabel() {
    const city = state.player.x < 0 ? "Pueblo" : "Orden";
    if (Math.abs(state.player.x) > 158 || Math.abs(state.player.z) > 144) return `${city} · Bosque`;
    return `${city} · ${state.player.z < -26 ? "Zona Norte" : state.player.z > 24 ? "Zona Sur" : "Av. Principal"}`;
  },
  openBigMap() {
    PhoneUI.open();
    PhoneUI.switchTab("gps");
  },
  honkCar() {
    if (!state.inVehicle) return showToast("Súbete a un carro para pitar");
    SoundFX.honk(1);
    NetSync.broadcastHorn(state.player.x, state.player.z);
  },
  startHonkHold() {
    if (!state.inVehicle) return showToast("Súbete a un carro para pitar");
    this.stopHonkHold();
    SoundFX.setHornHold(true, 1);
    NetSync.broadcastHorn(state.player.x, state.player.z);
    this._honkTimer = setInterval(() => {
      if (!state.inVehicle) return this.stopHonkHold();
      SoundFX.setHornHold(true, 1);
      NetSync.broadcastHorn(state.player.x, state.player.z);
    }, 300);
  },
  stopHonkHold() {
    if (this._honkTimer) {
      clearInterval(this._honkTimer);
      this._honkTimer = null;
    }
    SoundFX.setHornHold(false);
  },
  setWanted() {
    const nowMs = serverNow();
    state.player.wantedUntil = nowMs + 120000;
    state.wantedCity = state.player.x < 0 ? "pueblo" : "orden";
    state.wantedStartGameTime = (nowMs / 1000) * 0.0018 * 24;
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
  },
  saveProfile() {
    const key = state.player.user; if (!key) return;
    state.player.lastSeen = serverNow();
    const p = { ...state.player };
    NetSync.saveUserProfile(key, p);
    localStorage.setItem("db_user_" + key, JSON.stringify({ ...JSON.parse(localStorage.getItem("db_user_" + key) || "{}"), profile: p }));
  },
  buyItem(key, price, label) {
    if (state.player.money < price) return showToast(`Necesitas ${fmtCOP(price)}`);
    state.player.money -= price;
    state.player.bag[key] = (state.player.bag[key] || 0) + 1;
    SoundFX.coin(); showToast(`✅ Compraste ${label}`);
    this.saveProfile(); this.updateHUD();
  },
  sellItem(key, price, label) {
    if ((state.player.bag[key] || 0) <= 0) return showToast(`No tienes ${label} para vender`);
    state.player.bag[key]--;
    state.player.money += price;
    SoundFX.coin(); showToast(`💸 Vendiste ${label} (+${fmtCOP(price)})`);
    this.saveProfile(); this.updateHUD();
  },
  updateWeaponButton() {
    const btn = document.getElementById("btn-attack");
    const w = state.player.equippedWeapon;
    if (World3D.knifeMesh) World3D.knifeMesh.visible = w === "cuchillo";
    if (World3D.pistolMesh) World3D.pistolMesh.visible = w === "pistola";
    if (btn) btn.textContent = w === "pistola" ? "🔫 Disparar" : w === "cuchillo" ? "🔪 Acuchillar" : "👊 Golpear";
  },
  useWeapon() {
    state.attackAnimTime = 0.25;
    const w = state.player.equippedWeapon || "puño";
    const isGun = w === "pistola";
    const range = isGun ? 30 : 4.4;
    const dmg = isGun ? 32 : 10 + Math.floor(state.player.strength * 0.4);
    if (isGun) {
      SoundFX.shot(1);
      World3D.spawnTracer(state.player.x, state.player.z, state.player.rotY);
      NetSync.broadcastShot(state.player.x, state.player.z, state.player.rotY);
    } else SoundFX.hit(1);

    if (state.player.hasDog) SoundFX.bark(0.9);

    Object.values(state.otherPlayers).forEach(op => {
      if (op.hid) return;
      const d = Math.hypot(op.x - state.player.x, op.z - state.player.z);
      if (d <= range && op.user) {
        NetSync.sendCombatHit(op.user, dmg, w);
        this.setWanted();
        if (op.hasDog) SoundFX.bark(SoundFX.volForDist(d, 40));
        showToast(`🎯 Impactaste a @${op.user} (-${dmg} HP)`);
      }
    });

    World3D.policeBots.forEach(pb => {
      if (!pb.dead && Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) <= range) {
        pb.hp -= dmg; this.setWanted();
        if (pb.hp <= 0) { pb.dead = true; pb.respawnAt = serverNow() + 8000; pb.mesh.visible = false; state.player.money += 4000; showToast("👮 Policía eliminado (+$4.000)"); }
        NetSync.updateEntityDamage("policeBots", pb.id, pb.hp, pb.dead);
      }
    });

    World3D.policeCars.forEach(pc => {
      if (!pc.dead && Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z) <= range + 1.5) {
        pc.hp -= dmg; this.setWanted();
        if (pc.hp <= 0) { pc.dead = true; pc.respawnAt = serverNow() + 12000; pc.mesh.visible = false; pc.officerOut = false; state.player.money += 7500; showToast("🚓 ¡Patrulla destruida! (+$7.500)"); }
        NetSync.updateEntityDamage("policeCars", pc.id, pc.hp, pc.dead);
      }
    });

    World3D.npcs.forEach(n => {
      if (!n.dead && !n.inTaxi && Math.hypot(n.mesh.position.x - state.player.x, n.mesh.position.z - state.player.z) <= range) {
        n.hp -= dmg; this.setWanted();
        if (n.hp <= 0) { n.dead = true; n.respawnAt = serverNow() + 10000; n.mesh.visible = false; state.player.money += 1200; showToast("💥 +$1.200"); }
        NetSync.updateEntityDamage("npcs", n.id, n.hp, n.dead);
      }
    });

    World3D.bulls.forEach(b => {
      if (!b.dead && Math.hypot(b.mesh.position.x - state.player.x, b.mesh.position.z - state.player.z) <= range + 1.2) {
        b.hp -= dmg;
        b.angryUntil = serverNow() + 22000;
        state.bullsAngryUntil = serverNow() + 22000;
        SoundFX.moo(1);
        showToast("🐂 ¡El toro enfureció y te persigue!");
        if (b.hp <= 0) { b.dead = true; b.respawnAt = serverNow() + 15000; b.mesh.visible = false; state.player.money += 3000; showToast("🐂 Toro derrotado (+$3.000)"); }
        NetSync.updateEntityDamage("bulls", b.id, b.hp, b.dead);
      }
    });
  },
  runTimedAction(type, label, durMs, onDone) {
    if (state.busyAction) return;
    state.busyAction = type;
    if (type === "fish" && World3D.fishingRodGroup) World3D.fishingRodGroup.visible = true;
    if (type === "work" && World3D.workSackMesh) World3D.workSackMesh.visible = true;
    const wrap = document.getElementById("action-bar-wrap"), fill = document.getElementById("action-bar-fill"), lbl = document.getElementById("action-bar-label");
    wrap.classList.remove("hidden");
    const start = Date.now();
    const tick = setInterval(() => {
      const elapsed = Date.now() - start;
      fill.style.width = `${Math.min(100, (elapsed / durMs) * 100)}%`;
      lbl.textContent = `${label}... ${Math.max(0, Math.ceil((durMs - elapsed) / 1000))}s`;
      if (elapsed >= durMs) {
        clearInterval(tick); wrap.classList.add("hidden");
        if (World3D.fishingRodGroup) World3D.fishingRodGroup.visible = false;
        if (World3D.workSackMesh) World3D.workSackMesh.visible = false;
        state.busyAction = null;
        if (onDone) onDone();
      }
    }, 100);
  },
  openTimingMiniGame({ title, subtitle, btnLabel, greenStart, greenEnd, speed, onWin, onLose }) {
    if (state.miniGame) return;
    this.openModal(title, `<p style="font-size:13px;color:#cbd5e1;margin-bottom:10px;">${subtitle}</p><div style="position:relative;height:28px;background:#0f172a;border-radius:10px;border:1px solid #334155;overflow:hidden;margin-bottom:14px;"><div style="position:absolute;left:${greenStart}%;width:${greenEnd - greenStart}%;top:0;bottom:0;background:#22c55e;opacity:0.75;"></div><div id="mg-cursor" style="position:absolute;left:0%;top:0;bottom:0;width:6px;background:#facc15;"></div></div><button class="btn-primary" id="mg-hit-btn">${btnLabel}</button>`);
    let pos = 0, dir = 1;
    const timer = setInterval(() => { pos += dir * speed; if (pos >= 98 || pos <= 0) dir *= -1; const cur = document.getElementById("mg-cursor"); if (cur) cur.style.left = pos + "%"; }, 25);
    state.miniGame = { timer };
    document.getElementById("mg-hit-btn").onclick = () => {
      clearInterval(timer); state.miniGame = null; this.closeModal();
      if (pos >= greenStart && pos <= greenEnd) onWin(); else if (onLose) onLose();
    };
  },
  startFishing() {
    if (state.busyAction) return;
    if ((state.player.rodUses || 0) <= 0) {
      if (state.player.money < GAME_CONFIG.rodRentCost) return showToast("Necesitas $500 para la vara");
      state.player.money -= GAME_CONFIG.rodRentCost; state.player.rodUses = 5;
    }
    state.player.rodUses--;
    this.runTimedAction("fish", "🎣 Pescando", 2000, () => {
      this.openTimingMiniGame({
        title: "🎣 ¡Picó un pez!", subtitle: "Toca justo en la zona verde.", btnLabel: "🎣 ¡Jalar!",
        greenStart: 36, greenEnd: 64, speed: 2.3,
        onWin: () => { state.player.bag.pescado++; this.addXP(30); SoundFX.coin(); showToast("🐟 +1 Pescado"); this.saveProfile(); this.updateHUD(); },
        onLose: () => { SoundFX.hit(); showToast("💦 Se soltó..."); }
      });
    });
  },
  addXP(a) { state.player.xp += a; if (state.player.xp >= state.player.level * 100) { state.player.xp -= state.player.level * 100; state.player.level++; showToast(`🎉 ¡Nivel ${state.player.level}!`); } },
  cycleCamera() { state.camMode = (state.camMode + 1) % 3; document.getElementById("cam-label").textContent = ["N", "A", "C"][state.camMode]; },
  openChatPrompt() {
    this.openModal("💬 Mensaje visible", `
      <div class="row-input">
        <input id="quick-chat-input" maxlength="60" placeholder="Escribe algo para todos..." />
        <button class="action-btn" id="quick-chat-send">Enviar</button>
      </div>
    `);
    const inp = document.getElementById("quick-chat-input");
    const send = () => {
      const txt = (inp?.value || "").trim();
      if (!txt) return;
      state.chatBubbles[state.playerId] = { text: txt.slice(0, 60), ts: serverNow() };
      NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
      this.closeModal();
    };
    document.getElementById("quick-chat-send").onclick = send;
    inp?.addEventListener("keydown", e => { if (e.key === "Enter") send(); });
  },
  toggleMyCar() {
    if (!state.player.ownedCar && !state.player.garagedCar) return showToast("No tienes carro");
    if (state.inVehicle) return this.exitVehicle();
    if (!state.myCarMesh) {
      const col = state.player.ownedCar?.color || state.player.garagedCar?.color || 0x22c55e;
      state.myCarMesh = World3D.createCarMesh(col, !!state.player.ownedCar?.neon);
      World3D.scene.add(state.myCarMesh);
    }
    state.inVehicle = { id: "my_" + state.player.user, mesh: state.myCarMesh, parked: true, owned: true, color: state.player.ownedCar?.color || 0x22c55e };
    document.getElementById("btn-exit-car").classList.remove("hidden");
    document.getElementById("btn-store-car").classList.remove("hidden");
    document.getElementById("btn-honk").classList.remove("hidden");
  },
  storeCurrentCar() {
    this.stopHonkHold();
    if (!state.inVehicle) return;
    if (state.inVehicle.id && !state.inVehicle.owned) {
      state.inVehicle.driver = null;
      NetSync.updateDrivenCar(state.inVehicle.id, state.player.x, state.player.z, state.player.rotY - Math.PI / 2, true);
    }
    state.player.garagedCar = { x: r1(state.player.x), z: r1(state.player.z), rotY: r1(state.player.rotY), color: state.inVehicle.color || 0xef4444 };
    state.inVehicle = null;
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
    document.getElementById("btn-honk").classList.add("hidden");
    document.getElementById("btn-spawn-car").classList.remove("hidden");
    this.saveProfile(); showToast("🅿️ Carro guardado (máx. 1)");
  },
  sellMyCar() {
    this.stopHonkHold();
    if (!state.player.ownedCar && !state.player.garagedCar && !state.inVehicle) return showToast("No tienes carro para vender");
    state.player.money += 22000;
    state.player.ownedCar = null;
    state.player.garagedCar = null;

    if (state.inVehicle) {
      const car = state.inVehicle;
      if (car.mesh && !car.owned) {
        car.mesh.position.set(car.dir === 1 ? -148 : 148, 0, car.dir === 1 ? 3.8 : -3.8);
        car.parked = false;
        car.driver = null;
      }
      if (car.id && !car.owned) NetSync.updateDrivenCar(car.id, car.dir === 1 ? -148 : 148, car.dir === 1 ? 3.8 : -3.8, 0, false, true);
      state.inVehicle = null;
    }
    if (state.myCarMesh) {
      World3D.scene.remove(state.myCarMesh);
      state.myCarMesh = null;
    }

    document.getElementById("btn-spawn-car").classList.add("hidden");
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
    document.getElementById("btn-honk").classList.add("hidden");
    SoundFX.coin(); showToast("💸 Carro vendido y reemplazado en tráfico (+$22.000)");
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  exitVehicle() {
    this.stopHonkHold();
    if (!state.inVehicle) return;
    state.inVehicle.parked = true;
    state.inVehicle.driver = null;
    if (state.inVehicle.id && !state.inVehicle.owned) NetSync.updateDrivenCar(state.inVehicle.id, state.player.x, state.player.z, state.player.rotY - Math.PI / 2, true);
    state.inVehicle = null;
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
    document.getElementById("btn-honk").classList.add("hidden");
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
  },
  closeModal() {
    if (state.miniGame) { clearInterval(state.miniGame.timer); state.miniGame = null; }
    if (window._activeCowRef) window._activeCowRef.busy = false;
    document.getElementById("action-modal").classList.add("hidden");
  },
  openModal(title, html) { document.getElementById("modal-title").textContent = title; document.getElementById("modal-body").innerHTML = html; document.getElementById("action-modal").classList.remove("hidden"); },
  buyProperty(id, price) {
    const ownedId = getMyOwnedHouseId();
    const stillExists = ownedId && World3D.places.some(p => p.id === ownedId && p.type === "house");
    if (stillExists) return showToast("Solo puedes tener 1 casa. Vende la actual al Estado primero.");
    if (state.player.money < price) return showToast(`Necesitas ${fmtCOP(price)}`);
    state.player.money -= price; state.player.power += 25;
    const prev = state.houses[id] || { progress: 0 };
    NetSync.saveHouse(id, { progress: prev.progress || 0, owner: state.player.user, residents: [] });
    SoundFX.coin(); showToast("🏠 ¡Casa/Lote comprado!");
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  sellHouseToState(id, price) {
    const refund = Math.round(price * 0.70);
    state.player.money += refund;
    NetSync.saveHouse(id, { progress: 100, owner: null, residents: [] });
    SoundFX.coin(); showToast(`🏛️ Vendiste tu casa al Estado por ${fmtCOP(refund)}`);
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  workHouse(id) {
    this.closeModal();
    const hasHammer = (state.player.bag.martillo || 0) > 0;
    const dur = hasHammer ? 3000 : 4500;
    this.runTimedAction("work", hasHammer ? "🔨 Trabajando (con martillo)" : "🧱 Trabajando en obra", dur, () => {
      const h = state.houses[id] || { progress: 10, owner: null, residents: [] };
      h.progress = Math.min(100, h.progress + (hasHammer ? 25 : 15));
      const basePay = 5500 + (hasHammer ? 2000 : 0);
      const pay = Math.round(basePay * getPayMultiplier());
      state.player.money += pay; this.addXP(35); NetSync.saveHouse(id, h);
      SoundFX.coin(); showToast(`🧱 +${fmtCOP(pay)} · Obra al ${h.progress}%`);
      this.saveProfile(); this.updateHUD();
    });
  },
  tieOrUntieCow(cowRef) {
    this.closeModal();
    if (state.tiedCow === cowRef) {
      state.tiedCow = null; cowRef.tied = false;
      showToast("🪢 Soltaste la vaca");
    } else {
      if ((state.player.bag.cuerda || 0) <= 0) return showToast("Compra una 🪢 Cuerda en la Ferretería");
      if (state.tiedCow) state.tiedCow.tied = false;
      state.tiedCow = cowRef; cowRef.tied = true;
      showToast("🐄 ¡Vaca atada! Camina y te seguirá");
    }
  },
  milkCow(cowRef) {
    this.closeModal();
    if ((state.player.bag.balde || 0) <= 0) return showToast("Necesitas un 🪣 Balde (cómpralo en la Ferretería)");
    if (cowRef) cowRef.busy = true;
    this.runTimedAction("farm", "🐄 Ordeñando vaca", 3000, () => {
      if (cowRef) cowRef.busy = false;
      state.player.bag.leche = (state.player.bag.leche || 0) + 1;
      SoundFX.coin(); SoundFX.moo(0.8); showToast("🥛 +1 Leche fresca");
      this.saveProfile(); this.updateHUD();
    });
  },
  async interact() {
    const t = state.nearbyTarget;
    if (!t || state.busyAction) return;
    if (t.type === "hide_spot") {
      const spot = t.spotRef;
      state.hidingSpotsUsed[spot.id] = state.lastPeriodKey;
      spot.mesh.visible = false;
      state.player.hiddenUntil = serverNow() + 65000;
      NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
      showToast("⚫ ¡Te escondiste! Nadie te ve mientras estés oculto.");
    } else if (t.type === "event_crate" && state.worldEvent) {
      const reward = state.worldEvent.reward || 35000;
      const ok = await NetSync.claimWorldEventOnce();
      if (!ok) return showToast("Otro jugador ya reclamó el botín.");
      state.worldEvent = null; World3D.clearEventCrate();
      state.player.money += reward; this.setWanted();
      SoundFX.coin(); showToast(`💰 ¡Reclamaste ${fmtCOP(reward)}!`);
      this.saveProfile(); this.updateHUD();
    } else if (t.type === "dog") {
      if (state.player.hasDog) return showToast("Ya tienes un perro mascota");
      if ((state.player.bag.hueso || 0) <= 0) return showToast("Necesitas un 🦴 Hueso (Bolsa)");
      state.player.bag.hueso--;
      state.player.hasDog = true;
      t.dogRef.tamed = true;
      t.dogRef.mesh.visible = false;
      World3D.spawnPetDog();
      SoundFX.bark();
      showToast("🐶 ¡Domaste un perro! Ahora te sigue a todos lados");
      NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
      this.saveProfile();
    } else if (t.type === "fishing") this.startFishing();
    else if (t.type === "farm") {
      this.runTimedAction("farm", "🌾 Cosechando", 4000, () => {
        state.player.bag.cosecha++; const pay = Math.round(2500 * getPayMultiplier());
        state.player.money += pay; SoundFX.coin(); showToast(`🌾 +1 Cosecha y +${fmtCOP(pay)}`);
        this.saveProfile(); this.updateHUD();
      });
    } else if (t.type === "cow") {
      const cow = t.cowRef;
      cow.busy = true;
      const isTied = state.tiedCow === cow;
      window._activeCowRef = cow;
      this.openModal("🐄 Vaca", `
        <div class="action-item"><strong>🥛 Ordeñar (requiere Balde)</strong><button class="action-btn" onclick="Game.milkCow(window._activeCowRef)">Ordeñar</button></div>
        <div class="action-item"><strong>${isTied ? "🪢 Soltar vaca" : "🪢 Llevar con cuerda"}</strong><button class="action-btn" onclick="Game.tieOrUntieCow(window._activeCowRef)">${isTied ? "Soltar" : "Atar"}</button></div>
      `);
    } else if (t.type === "illegal") {
      this.openModal("🕶️ Mercado Clandestino", `
        <div class="action-item"><strong>🔪 Cuchillo ($12.000)</strong><button class="action-btn" onclick="Game.buyItem('cuchillo',12000,'Cuchillo');state.player.equippedWeapon='cuchillo';Game.updateWeaponButton();">Comprar</button></div>
        <div class="action-item"><strong>🔫 Pistola ($35.000)</strong><button class="action-btn danger" onclick="Game.buyItem('pistola',35000,'Pistola');state.player.equippedWeapon='pistola';Game.updateWeaponButton();">Comprar</button></div>
      `);
    } else if (t.type === "raft") {
      state.player.x = state.player.x < 0 ? 15 : -15;
      showToast("🛶 Cruzaste el río en la balsa ilegal");
    } else if (t.type === "shop") {
      this.openModal(t.label, `
        <h4 style="color:#fde047;margin:4px 0;">🛒 Comprar</h4>
        <div class="action-item"><strong>🍞 Pan ($2.000)</strong><button class="action-btn" onclick="Game.buyItem('pan',2000,'Pan')">Comprar</button></div>
        <div class="action-item"><strong>💧 Agua ($1.500)</strong><button class="action-btn" onclick="Game.buyItem('agua',1500,'Agua')">Comprar</button></div>
        <div class="action-item"><strong>☕ Energizante/Café ($3.000)</strong><button class="action-btn" onclick="Game.buyItem('cafe',3000,'Energizante')">Comprar</button></div>
        <div class="action-item"><strong>🩹 Botiquín ($8.000)</strong><button class="action-btn" onclick="Game.buyItem('botiquin',8000,'Botiquín')">Comprar</button></div>
        <h4 style="color:#4ade80;margin:8px 0 4px;">💰 Vender</h4>
        <div class="action-item"><strong>🐟 Pescado (+$4.500)</strong><button class="action-btn" onclick="Game.sellItem('pescado',4500,'Pescado')">Vender</button></div>
        <div class="action-item"><strong>🌾 Cosecha (+$3.500)</strong><button class="action-btn" onclick="Game.sellItem('cosecha',3500,'Cosecha')">Vender</button></div>
        <div class="action-item"><strong>🥛 Leche (+$4.000)</strong><button class="action-btn" onclick="Game.sellItem('leche',4000,'Leche')">Vender</button></div>
      `);
    } else if (t.type === "hardware") {
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🔊 Parlante ($18.000)</strong><small>Música en el hombro sincronizada</small></div><button class="action-btn" onclick="Game.buyItem('parlante',18000,'Parlante')">Comprar</button></div>
        <div class="action-item"><div><strong>🪣 Balde ($5.000)</strong><small>Ordeñar vacas</small></div><button class="action-btn" onclick="Game.buyItem('balde',5000,'Balde')">Comprar</button></div>
        <div class="action-item"><div><strong>🪢 Cuerda ($3.500)</strong><small>Llevar vacas contigo</small></div><button class="action-btn" onclick="Game.buyItem('cuerda',3500,'Cuerda')">Comprar</button></div>
        <div class="action-item"><div><strong>🔦 Linterna ($4.000)</strong><small>Alumbrar de noche (Bolsa)</small></div><button class="action-btn" onclick="Game.buyItem('linterna',4000,'Linterna')">Comprar</button></div>
        <div class="action-item"><div><strong>🔨 Martillo ($7.000)</strong><small>+$2.000 y más rápido en obras</small></div><button class="action-btn" onclick="Game.buyItem('martillo',7000,'Martillo')">Comprar</button></div>
        <div class="action-item"><div><strong>🧰 Ganzúa ($6.000)</strong><small>Forzar carros</small></div><button class="action-btn" onclick="Game.buyItem('ganzua',6000,'Ganzúa')">Comprar</button></div>
      `);
    } else if (t.type === "governor") {
      const wanted = serverNow() < (state.player.wantedUntil || 0);
      this.openModal(t.label, `
        <div class="action-item"><div><strong>📜 Indulto Oficial</strong><small>Quita tu nivel de buscado</small></div><button class="action-btn danger" onclick="if(state.player.money>=15000){state.player.money-=15000;state.player.wantedUntil=0;SoundFX.coin();showToast('✅ Indulto pagado, ya no te buscan');Game.saveProfile();Game.updateHUD();Game.closeModal();}else showToast('Necesitas $15.000');">${wanted ? "Pagar $15.000" : "Limpio ($15k)"}</button></div>
        <div class="action-item"><div><strong>💵 Subsidio Ciudadano</strong><small>Ayuda del gobierno</small></div><button class="action-btn" onclick="state.player.money+=2500;SoundFX.coin();showToast('💵 +$2.500 recibidos');Game.saveProfile();Game.updateHUD();Game.closeModal();">Reclamar</button></div>
      `);
    } else if (t.type === "hospital") {
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🩺 Curación Completa</strong><small>Recupera toda tu salud</small></div><button class="action-btn" onclick="if(state.player.money>=3500){state.player.money-=3500;state.player.hp=getMaxHP();SoundFX.coin();showToast('❤️ Salud al 100%');Game.saveProfile();Game.updateHUD();Game.closeModal();}else showToast('Necesitas $3.500');">Curar ($3.500)</button></div>
        <div class="action-item"><strong>🩹 Comprar Botiquín ($8.000)</strong><button class="action-btn" onclick="Game.buyItem('botiquin',8000,'Botiquín')">Comprar</button></div>
      `);
    } else if (t.type === "police_station") {
      this.openModal(t.label, `
        <div class="action-item"><div><strong>⚖️ Pagar Fianza</strong><small>Limpia antecedentes</small></div><button class="action-btn" onclick="if(state.player.money>=10000){state.player.money-=10000;state.player.wantedUntil=0;SoundFX.coin();showToast('✅ Fianza pagada');Game.saveProfile();Game.updateHUD();Game.closeModal();}else showToast('Necesitas $10.000');">Pagar $10.000</button></div>
      `);
    } else if (t.type === "gym") {
      this.runTimedAction("work", "💪 Entrenando", 3000, () => {
        state.player.strength++; state.player.energy = Math.max(0, state.player.energy - 12);
        SoundFX.coin(); showToast(`💪 +1 Fuerza (Total: ${state.player.strength})`);
        this.saveProfile(); this.updateHUD();
      });
    } else if (t.type === "workshop") {
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🚗 Sedán</strong><small>$40.000</small></div><button class="action-btn" onclick="Game.buyCar(40000, 0x22c55e)">Comprar</button></div>
        <div class="action-item"><div><strong>💸 Vender carro actual / robado</strong><small>+$22.000</small></div><button class="action-btn danger" onclick="Game.sellMyCar()">Vender</button></div>
      `);
    } else if (t.type === "house") {
      const defaultProg = t.kind === "built_house" ? 100 : (t.kind === "bot_work" ? 10 : 0);
      const h = state.houses[t.id] || { progress: defaultProg, owner: null, residents: [] };
      const isMine = h.owner === state.player.user;
      if (t.kind === "bot_work" && h.progress < 100 && !h.owner) this.openModal(t.label, `<button class="btn-primary" onclick="Game.workHouse('${t.id}')">🧱 Trabajar (+${fmtCOP((5500 + ((state.player.bag.martillo || 0) > 0 ? 2000 : 0)) * getPayMultiplier())})</button>`);
      else if (!h.owner) this.openModal(t.label, `<p>${fmtCOP(t.price)}</p><button class="btn-primary" onclick="Game.buyProperty('${t.id}', ${t.price})">💰 Comprar</button>`);
      else if (isMine) this.openModal("Mi Casa", `<button class="action-btn" onclick="Game.closeModal();Game.runTimedAction('sleep','😴 Durmiendo',3000,()=>{state.player.energy=100;Game.updateHUD();})">🛏️ Dormir gratis</button><button class="action-btn danger" onclick="Game.sellHouseToState('${t.id}', ${t.price})">🏛️ Vender al Estado (70%)</button>`);
      else this.openModal("Propiedad Privada", `<p>Pertenece a <b>@${h.owner}</b>.</p>`);
    } else if (t.type === "car") {
      const enter = () => {
        state.inVehicle = t.ref; t.ref.parked = true; t.ref.driver = state.playerId;
        document.getElementById("btn-exit-car").classList.remove("hidden");
        document.getElementById("btn-store-car").classList.remove("hidden");
        document.getElementById("btn-honk").classList.remove("hidden");
        NetSync.updateDrivenCar(t.ref.id, state.player.x, state.player.z, state.player.rotY - Math.PI / 2, false);
        NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
      };
      if (t.ref.parked) { enter(); return; }
      this.openTimingMiniGame({
        title: "🧰 Forzando Cerradura", subtitle: "Detén en verde.", btnLabel: "🔓 ¡Forzar!",
        greenStart: 38, greenEnd: 62, speed: 2.6,
        onWin: () => { enter(); showToast("🚗 Carro robado en tiempo real"); },
        onLose: () => { this.setWanted(); SoundFX.alert(); showToast("🚨 ¡Alarma!"); }
      });
    } else if (t.type === "flag") { NetSync.setFlag(state.player.faction); SoundFX.coin(); showToast("🚩 ¡Bandera reclamada!"); }
  },
  buyCar(price, color) {
    if (state.player.ownedCar || state.player.garagedCar) return showToast("Solo puedes tener 1 carro.");
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price; state.player.ownedCar = { color, neon: false };
    document.getElementById("btn-spawn-car").classList.remove("hidden");
    SoundFX.coin(); this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  triggerDeath(cause = "hospital") {
    Game.stopHonkHold();
    state.dead = true; state.deathCause = cause;
    if (cause === "jail") {
      state.player.money = Math.max(0, state.player.money - 3000);
      showToast("🚔 Multa policial: -$3.000");
    } else {
      state.player.money = Math.max(0, state.player.money - 1500);
      showToast("🏥 Atención médica: -$1.500");
    }
    document.getElementById("death-title").textContent = cause === "jail" ? "🚔 CAPTURADO" : "💀 INCONSCIENTE";
    document.getElementById("death-screen").classList.remove("hidden");
  },
  respawnAfterDown() {
    const wasJail = state.deathCause === "jail";
    state.dead = false; state.copHits = 0; state.player.hp = getMaxHP();
    state.player.hunger = Math.max(50, state.player.hunger);
    state.player.thirst = Math.max(50, state.player.thirst);
    state.player.energy = Math.max(50, state.player.energy);
    state.player.wantedUntil = 0;
    state.player.hiddenUntil = 0;
    if (wasJail) {
      state.player.x = state.player.faction === "pueblo" ? -47 : 47;
      state.player.z = -6.5;
      showToast("🚔 Reapareciste en la Estación de Policía");
    } else {
      state.player.x = state.player.faction === "pueblo" ? -89 : 89;
      state.player.z = 11;
    }
    document.getElementById("death-screen").classList.add("hidden");
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    this.saveProfile(); this.updateHUD();
  },
  updateHUD() {
    const p = state.player;
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-money").textContent = fmtCOP(p.money);
    document.getElementById("hud-level").textContent = p.level;
    document.getElementById("hud-zone").textContent = "📍 " + this.getSectorLabel();
    document.getElementById("hud-wanted").classList.toggle("hidden", serverNow() > (p.wantedUntil || 0));
    document.getElementById("bar-hp").style.width = `${Math.max(0, (p.hp / getMaxHP()) * 100)}%`;
    document.getElementById("bar-hunger").style.width = `${Math.max(0, p.hunger)}%`;
    document.getElementById("bar-thirst").style.width = `${Math.max(0, p.thirst)}%`;
    document.getElementById("bar-energy").style.width = `${Math.max(0, p.energy)}%`;
    const gEl = document.getElementById("hud-gps-guide");
    if (state.gpsTarget) {
      const dist = Math.round(Math.hypot(state.gpsTarget.x - p.x, state.gpsTarget.z - p.z));
      gEl.textContent = `🧭 ${state.gpsTarget.label} (${dist}m)`; gEl.classList.remove("hidden");
      if (dist < 6) { showToast(`✅ Llegaste a ${state.gpsTarget.label}`); state.gpsTarget = null; }
    } else gEl.classList.add("hidden");
    const hour = Math.floor(state.dayTime * 24), min = Math.floor((state.dayTime * 24 - hour) * 60);
    const icon = state.isRaining ? "🌧️" : (hour >= 6 && hour < 19 ? "☀️" : "🌙");
    document.getElementById("hud-time").textContent = `${icon} ${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  }
};

function setupControls() {
  const joyZone = document.getElementById("joystick-zone"), stick = document.getElementById("joystick-stick");
  const camZone = document.getElementById("camera-drag-zone"), sprintBtn = document.getElementById("btn-sprint");
  const honkBtn = document.getElementById("btn-honk");
  document.getElementById("btn-attack").addEventListener("pointerdown", e => { e.preventDefault(); Game.useWeapon(); });
  if (honkBtn) {
    honkBtn.addEventListener("pointerdown", e => { e.preventDefault(); Game.startHonkHold(); });
    ["pointerup", "pointercancel", "pointerleave"].forEach(ev => honkBtn.addEventListener(ev, () => Game.stopHonkHold()));
  }
  joyZone.addEventListener("pointerdown", e => { joy.active = true; joy.pointerId = e.pointerId; const r = joyZone.getBoundingClientRect(); joy.originX = r.left + r.width / 2; joy.originY = r.top + r.height / 2; joyZone.setPointerCapture(e.pointerId); });
  joyZone.addEventListener("pointermove", e => { if (!joy.active || e.pointerId !== joy.pointerId) return; const dx = e.clientX - joy.originX, dy = e.clientY - joy.originY, maxR = 42, cl = Math.min(Math.hypot(dx, dy), maxR), ang = Math.atan2(dy, dx); joy.x = (Math.cos(ang) * cl) / maxR; joy.y = (Math.sin(ang) * cl) / maxR; stick.style.transform = `translate(${joy.x * maxR}px, ${joy.y * maxR}px)`; });
  const endJoy = e => { if (e.pointerId !== joy.pointerId) return; joy.active = false; joy.x = 0; joy.y = 0; stick.style.transform = "translate(0,0)"; };
  joyZone.addEventListener("pointerup", endJoy); joyZone.addEventListener("pointercancel", endJoy);
  camZone.addEventListener("pointerdown", e => { camDrag = true; World3D.manualCamActive = true; lastCamX = e.clientX; });
  camZone.addEventListener("pointermove", e => { if (!camDrag) return; World3D.camYawOffset -= (e.clientX - lastCamX) * 0.008; lastCamX = e.clientX; });
  camZone.addEventListener("pointerup", () => { camDrag = false; World3D.manualCamActive = false; });
  sprintBtn.addEventListener("pointerdown", () => { state.sprinting = true; sprintBtn.classList.add("active"); });
  sprintBtn.addEventListener("pointerup", () => { state.sprinting = false; sprintBtn.classList.remove("active"); });
}

/* Reutilización de nodos DOM para evitar parpadeo en burbujas de chat y etiquetas */
const _labelNodes = {
  places: new Map(),
  players: new Map(),
  bubbles: new Map()
};

function _syncTagNode(map, key, className, text, sp, animateOnce = false) {
  let el = map.get(key);
  if (!sp) {
    if (el && el.parentNode) el.parentNode.removeChild(el);
    map.delete(key);
    return;
  }
  if (!el) {
    el = document.createElement("div");
    el.className = className;
    if (animateOnce) el.classList.add("bubble-enter");
    document.getElementById("labels-layer").appendChild(el);
    map.set(key, el);
  }
  if (el.textContent !== text) el.textContent = text;
  el.style.left = `${sp.x}px`;
  el.style.top = `${sp.y}px`;
}

function updateLabels() {
  const layer = document.getElementById("labels-layer");
  if (!layer || !World3D.camera) return;
  const now = serverNow();
  const proj = (x, y, z) => {
    const v = new THREE.Vector3(x, y, z).project(World3D.camera);
    return v.z > 1 ? null : { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  };

  const activePlaces = new Set();
  World3D.places.forEach((p, idx) => {
    if (p.spotRef && !p.spotRef.mesh.visible) return;
    const px = p.cowRef ? p.cowRef.mesh.position.x : p.dogRef ? p.dogRef.mesh.position.x : p.x;
    const pz = p.cowRef ? p.cowRef.mesh.position.z : p.dogRef ? p.dogRef.mesh.position.z : p.z;
    if (p.dogRef && p.dogRef.tamed) return;
    if (Math.hypot(px - state.player.x, pz - state.player.z) < 22) {
      const key = "p_" + (p.id || idx);
      activePlaces.add(key);
      _syncTagNode(_labelNodes.places, key, "place-tag", `${p.emoji || ""} ${p.label}`, proj(px, 4.2, pz));
    }
  });
  World3D.policeBots.forEach((pb, i) => {
    if (pb.dead) return;
    if (Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) < 28) {
      const key = "pb_" + (pb.id || i);
      activePlaces.add(key);
      _syncTagNode(_labelNodes.places, key, "place-tag", pb.label || "👮 Policía", proj(pb.mesh.position.x, 3.6, pb.mesh.position.z));
    }
  });
  World3D.armyBots.forEach((ab, i) => {
    if (Math.hypot(ab.mesh.position.x - state.player.x, ab.mesh.position.z - state.player.z) < 30) {
      const key = "ab_" + i;
      activePlaces.add(key);
      _syncTagNode(_labelNodes.places, key, "place-tag", ab.label, proj(ab.mesh.position.x, 3.6, ab.mesh.position.z));
    }
  });
  World3D.workerBots.forEach((wb, i) => {
    if (Math.hypot(wb.mesh.position.x - state.player.x, wb.mesh.position.z - state.player.z) < 24) {
      const key = "wb_" + i;
      activePlaces.add(key);
      _syncTagNode(_labelNodes.places, key, "place-tag", wb.label, proj(wb.mesh.position.x, 3.6, wb.mesh.position.z));
    }
  });
  for (const [key, el] of _labelNodes.places.entries()) {
    if (!activePlaces.has(key)) { el.remove(); _labelNodes.places.delete(key); }
  }

  const activePlayers = new Set();
  const activeBubbles = new Set();

  const myB = state.chatBubbles[state.playerId];
  if (myB && now - myB.ts < 8000) {
    const bKey = state.playerId + "_" + myB.ts;
    activeBubbles.add(bKey);
    _syncTagNode(_labelNodes.bubbles, bKey, "chat-bubble", myB.text, proj(state.player.x, 4.1, state.player.z), true);
  }

  Object.entries(state.otherPlayers).forEach(([id, op]) => {
    if (op.hid) return;
    const m = World3D.otherMeshes[id];
    const ox = m ? m.position.x : op.x, oz = m ? m.position.z : op.z;
    activePlayers.add(id);
    _syncTagNode(_labelNodes.players, id, "name-tag", `${op.name} ${op.verified ? "✓" : ""}`, proj(ox, 3.4, oz));
    const ob = state.chatBubbles[id];
    if (ob && now - ob.ts < 8000) {
      const bKey = id + "_" + ob.ts;
      activeBubbles.add(bKey);
      _syncTagNode(_labelNodes.bubbles, bKey, "chat-bubble", ob.text, proj(ox, 4.3, oz), true);
    }
  });

  for (const [key, el] of _labelNodes.players.entries()) {
    if (!activePlayers.has(key)) { el.remove(); _labelNodes.players.delete(key); }
  }
  for (const [key, el] of _labelNodes.bubbles.entries()) {
    if (!activeBubbles.has(key)) { el.remove(); _labelNodes.bubbles.delete(key); }
  }
}

let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  if (!state.started || state.dead) return;
  const target = state.inVehicle ? state.inVehicle.mesh : World3D.playerMesh;
  if (!World3D.renderer || !target) return;

  const sNow = serverNow();
  const totalGameHours = (sNow / 1000) * 0.0018 * 24;
  state.dayIndex = Math.floor(totalGameHours / 24);
  state.dayTime = (totalGameHours % 24) / 24;
  const isDay = state.dayTime >= 0.25 && state.dayTime < 0.78;
  const periodKey = `${state.dayIndex}_${isDay ? "D" : "N"}`;

  if (periodKey !== state.lastPeriodKey) {
    state.lastPeriodKey = periodKey;
    state.hidingSpotsUsed = {};
    World3D.hidingSpots.forEach(s => { s.mesh.visible = true; });
  }

  const rainDay = state.dayIndex % 2 === 0;
  const rainAtDay = Math.floor(state.dayIndex / 2) % 2 === 0;
  state.isRaining = rainDay && (rainAtDay ? isDay : !isDay);
  if (World3D.rainSystem) {
    World3D.rainSystem.visible = state.isRaining;
    if (state.isRaining) {
      const pos = World3D.rainSystem.geometry.attributes.position.array;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] -= 28 * dt;
        if (pos[i + 1] < 0) pos[i + 1] = 28;
      }
      World3D.rainSystem.geometry.attributes.position.needsUpdate = true;
      World3D.rainSystem.position.set(state.player.x, 0, state.player.z);
    }
  }

  const nightAmt = Math.max(0, Math.min(1, Math.sin((state.dayTime - 0.72) * Math.PI * 2) * 0.5 + 0.5));
  World3D.scene.background.copy(new THREE.Color(state.isRaining ? 0x64748b : 0x87ceeb)).lerp(new THREE.Color(0x1e293b), nightAmt * 0.72);
  World3D.scene.fog.color.copy(World3D.scene.background);
  World3D.hemiLight.intensity = 0.75 - nightAmt * 0.25 - (state.isRaining ? 0.12 : 0);
  World3D.sunLight.intensity = 1.05 - nightAmt * 0.45 - (state.isRaining ? 0.28 : 0);
  World3D.streetLights.forEach(sl => { sl.bulbMat.color.setHex(nightAmt > 0.4 ? 0xfef08a : 0x64748b); sl.haloMat.opacity = nightAmt * 0.25; });
  World3D.windowLights.forEach(wm => wm.color.setHex(nightAmt > 0.4 ? 0xfde047 : 0x334155));

  if (state.radioOn && (state.player.bag.parlante || 0) > 0) {
    SoundFX.tickRadio(state.radioStation, 0.85, state.radioSyncStart);
  } else {
    let bestVol = 0, bestSt = 0, bestStart = null;
    Object.values(state.otherPlayers).forEach(op => {
      if (!op.spk) return;
      const d = Math.hypot(op.x - state.player.x, op.z - state.player.z);
      const v = SoundFX.volForDist(d, 42);
      if (v > bestVol) { bestVol = v; bestSt = op.rst || 0; bestStart = op.rStart ?? null; }
    });
    if (bestVol > 0.03) SoundFX.tickRadio(bestSt, bestVol, bestStart);
    else SoundFX.stopRadioAudio();
  }

  // Sirena de patrullas cercanas por distancia
  let sirenVol = 0;
  World3D.policeCars.forEach(pc => {
    if (pc.dead) return;
    const d = Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z);
    const isChasing = sNow < (state.player.wantedUntil || 0) && pc.city === (state.player.x < 0 ? "pueblo" : "orden");
    const v = SoundFX.volForDist(d, isChasing ? 55 : 28) * (isChasing ? 1 : 0.45);
    if (v > sirenVol) sirenVol = v;
  });
  SoundFX.tickSiren(sirenVol);

  if (now - Game.lastAmbientSfx > 9500) {
    Game.lastAmbientSfx = now;
    if (!state.inVehicle) {
      const nearCar = World3D.traffic.find(c => Math.hypot(c.mesh.position.x - state.player.x, c.mesh.position.z - state.player.z) < 35);
      if (nearCar && Math.random() < 0.5) SoundFX.honk(SoundFX.volForDist(Math.hypot(nearCar.mesh.position.x - state.player.x, nearCar.mesh.position.z - state.player.z), 40));
    }
    const nearCow = World3D.cows.find(c => Math.hypot(c.mesh.position.x - state.player.x, c.mesh.position.z - state.player.z) < 30);
    if (nearCow && Math.random() < 0.4) SoundFX.moo(SoundFX.volForDist(Math.hypot(nearCow.mesh.position.x - state.player.x, nearCow.mesh.position.z - state.player.z), 35));
  }

  state.trafficPhase = Math.floor(sNow / 8000) % 2;
  const horizRed = state.trafficPhase === 1;
  if (World3D.trafficMats.red && World3D.trafficMats.green) {
    World3D.trafficMats.red.color.setHex(horizRed ? 0xef4444 : 0x450a0a);
    World3D.trafficMats.green.color.setHex(horizRed ? 0x14532d : 0x22c55e);
  }

  for (let i = World3D.tracers.length - 1; i >= 0; i--) {
    const tr = World3D.tracers[i];
    tr.life -= dt;
    if (tr.life <= 0) {
      World3D.scene.remove(tr.mesh);
      World3D.tracers.splice(i, 1);
    }
  }

  const inputMag = Math.hypot(joy.x, joy.y);
  let moveSpeed = 0;
  const canSprint = state.sprinting && state.player.energy > 10 && !state.inVehicle;
  if (inputMag > 0.08 && !state.busyAction) {
    const baseSpeed = state.inVehicle ? GAME_CONFIG.carSpeed : (canSprint ? GAME_CONFIG.sprintSpeed * 1.55 : GAME_CONFIG.walkSpeed);
    moveSpeed = baseSpeed * inputMag;
    const fwdX = -Math.sin(World3D.camYawOffset), fwdZ = -Math.cos(World3D.camYawOffset);
    const rgtX = Math.cos(World3D.camYawOffset), rgtZ = -Math.sin(World3D.camYawOffset);
    const dirX = fwdX * (-joy.y) + rgtX * joy.x, dirZ = fwdZ * (-joy.y) + rgtZ * joy.x;
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = state.player.x + (dirX / len) * moveSpeed * dt;
    const nz = state.player.z + (dirZ / len) * moveSpeed * dt;

    if (World3D.canMoveTo(nx, state.player.z)) state.player.x = nx;
    if (World3D.canMoveTo(state.player.x, nz)) state.player.z = nz;
    state.player.rotY = Math.atan2(dirX, dirZ);

    if (canSprint) state.player.energy = Math.max(0, state.player.energy - 5.5 * dt);
    else state.player.energy = Math.max(0, state.player.energy - 0.5 * dt);
  } else {
    state.player.energy = Math.min(100, state.player.energy + 2.0 * dt);
  }

  state.player.hunger = Math.max(0, state.player.hunger - 0.06 * dt);
  state.player.thirst = Math.max(0, state.player.thirst - 0.08 * dt);
  if (state.player.hunger <= 0 || state.player.thirst <= 0) {
    state.player.hp = Math.max(0, state.player.hp - 1.0 * dt);
    if (state.player.hp <= 0) Game.triggerDeath("hospital");
  }

  const nearHideSpot = World3D.hidingSpots.some(s => Math.hypot(s.x - state.player.x, s.z - state.player.z) < 5.2);
  if (Game._wasHidden && !nearHideSpot && sNow < (state.player.hiddenUntil || 0)) {
    state.player.hiddenUntil = 0;
    showToast("👁️ Saliste del escondite: visibilidad y detección restauradas");
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
  }
  const isHidden = sNow < (state.player.hiddenUntil || 0);
  Game._wasHidden = isHidden;

  const carryingSpeaker = state.radioOn && (state.player.bag.parlante || 0) > 0;
  if (World3D.speakerMesh) World3D.speakerMesh.visible = carryingSpeaker;
  World3D.setHumanoidOpacity(World3D.playerMesh, isHidden ? 0.35 : 1.0);

  target.position.set(state.player.x, 0, state.player.z);
  target.rotation.y = state.inVehicle ? state.player.rotY - Math.PI / 2 : state.player.rotY;
  World3D.playerMesh.visible = !state.inVehicle;
  if (!state.inVehicle) {
    const mode = state.busyAction === "farm" ? "farm" : state.busyAction === "work" ? "work" : null;
    World3D.animateHumanoid(World3D.playerMesh, moveSpeed, dt, mode, carryingSpeaker);
  }

  if (sNow < (state.player.wantedUntil || 0)) {
    if (totalGameHours - (state.wantedStartGameTime || totalGameHours) >= GAME_CONFIG.policeGiveUpGameHours) {
      state.player.wantedUntil = 0;
      showToast("😮‍💨 La policía dejó de buscarte tras 1.5h del juego");
    }
  }

  if (World3D.petDogMesh) {
    const dx = (state.player.x - Math.sin(state.player.rotY) * 1.8) - World3D.petDogMesh.position.x;
    const dz = (state.player.z - Math.cos(state.player.rotY) * 1.8) - World3D.petDogMesh.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 2.2) {
      World3D.petDogMesh.position.x += (dx / dist) * 7.5 * dt;
      World3D.petDogMesh.position.z += (dz / dist) * 7.5 * dt;
      World3D.petDogMesh.rotation.y = Math.atan2(dx, dz);
    }
  }

  World3D.workerBots.forEach(wb => {
    if (Math.hypot(wb.mesh.position.x - state.player.x, wb.mesh.position.z - state.player.z) < 60) {
      World3D.animateHumanoid(wb.mesh, 0, dt, "work");
    }
  });

  World3D.forestAnimals.forEach(fa => {
    if (Math.hypot(fa.mesh.position.x - state.player.x, fa.mesh.position.z - state.player.z) > 95) return;
    fa.mesh.position.x += fa.dir * 0.9 * dt;
    if (Math.abs(fa.mesh.position.x - fa.homeX) > 6) fa.dir *= -1;
    fa.mesh.rotation.y = fa.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  });

  World3D.interpolateOtherPlayers(dt);

  if (state.tiedCow) {
    const cow = state.tiedCow;
    const dx = state.player.x - cow.mesh.position.x;
    const dz = state.player.z - cow.mesh.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 3.2) {
      cow.mesh.position.x += (dx / dist) * 5.2 * dt;
      cow.mesh.position.z += (dz / dist) * 5.2 * dt;
      cow.mesh.rotation.y = Math.atan2(dx, dz);
    }
  }

  const lerpF = Math.min(1, dt * 10);
  const re = state.remoteEntities;
  const playerCity = state.player.x < 0 ? "pueblo" : "orden";
  const isWanted = sNow < (state.player.wantedUntil || 0) && !isHidden;
  const activeWantedCity = state.wantedCity || playerCity;

  if (state.isHost) {
    World3D.policeBots.forEach(pb => {
      if (pb.dead && sNow >= pb.respawnAt) { pb.dead = false; pb.hp = 220; pb.mesh.position.set(pb.homeX, 0, pb.homeZ); pb.mesh.visible = true; }
    });
    World3D.policeCars.forEach(pc => {
      if (pc.dead && sNow >= pc.respawnAt) { pc.dead = false; pc.hp = 350; pc.officerOut = false; pc.mesh.position.set(pc.minX + 10, 0, pc.homeZ); pc.mesh.visible = true; }
    });
    World3D.npcs.forEach(n => {
      if (n.dead && sNow >= n.respawnAt) { n.dead = false; n.hp = 60; n.inTaxi = false; n.mesh.position.set(n.baseX, 0, n.baseZ); n.mesh.visible = true; }
    });
    World3D.bulls.forEach(b => {
      if (b.dead && sNow >= b.respawnAt) { b.dead = false; b.hp = 90; b.angryUntil = 0; b.mesh.position.set(b.homeX, 0, b.homeZ); b.mesh.visible = true; }
    });

    World3D.traffic.forEach(c => {
      if (c.parked || c.driver) return;
      if (c.isTaxi && c.taxiStopTimer > 0) { c.taxiStopTimer -= dt; return; }

      const queuedCount = World3D.traffic.filter(o => !o.parked && o.dir === c.dir && Math.abs(o.mesh.position.x - c.mesh.position.x) < 42).length;
      const stopAtLight = horizRed && queuedCount < 4 && World3D.trafficLights.some(tl => {
        if (Math.abs(tl.z - (c.laneZ || 0)) > 6) return false;
        const dist = (tl.x - c.mesh.position.x) * c.dir;
        return dist > 3 && dist < 11;
      });
      if (stopAtLight) return;

      const blockedAhead = World3D.traffic.some(other => {
        if (other === c || other.parked) return false;
        if (Math.abs(other.mesh.position.z - c.mesh.position.z) > 2.2) return false;
        const dist = (other.mesh.position.x - c.mesh.position.x) * c.dir;
        return dist > 0 && dist < 16;
      });
      if (blockedAhead) return;

      if (c.isTaxi) {
        if (!c.passengerBot) {
          const nearbyBot = World3D.npcs.find(n => !n.dead && !n.inTaxi && Math.hypot(n.mesh.position.x - c.mesh.position.x, n.mesh.position.z - c.mesh.position.z) < 7.5);
          if (nearbyBot) { c.passengerBot = nearbyBot; nearbyBot.inTaxi = true; nearbyBot.mesh.visible = false; c.taxiStopTimer = 1.6; return; }
        } else if (Math.abs(c.mesh.position.x) > 135) {
          const bot = c.passengerBot; bot.inTaxi = false;
          bot.mesh.position.set(c.mesh.position.x, 0, c.mesh.position.z + (c.dir === 1 ? 3.5 : -3.5));
          bot.mesh.visible = true; c.passengerBot = null; c.taxiStopTimer = 1.5; return;
        }
      }

      c.mesh.position.x += c.dir * c.speed * dt;
      if (c.mesh.position.x > 152) c.mesh.position.x = -152;
      if (c.mesh.position.x < -152) c.mesh.position.x = 152;
    });

    const wantedTargets = [];
    if (isWanted) wantedTargets.push({ x: state.player.x, z: state.player.z, city: activeWantedCity });
    Object.values(state.otherPlayers).forEach(op => {
      if (op.wnt && !op.hid) wantedTargets.push({ x: op.x, z: op.z, city: op.x < 0 ? "pueblo" : "orden" });
    });

    World3D.policeCars.forEach((pc, idx) => {
      if (pc.dead) return;
      const cityTargets = wantedTargets.filter(wt => wt.city === pc.city);
      if (cityTargets.length > 0 && pc.city === playerCity) {
        const t = cityTargets[idx % cityTargets.length];
        const dx = t.x - pc.mesh.position.x, dz = t.z - pc.mesh.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 8.5) {
          const stepX = pc.mesh.position.x + (dx / dist) * 12.2 * dt;
          const stepZ = pc.mesh.position.z + (dz / dist) * 12.2 * dt;
          if ((pc.city === "pueblo" ? stepX < -13 : stepX > 13)) pc.mesh.position.x = stepX;
          pc.mesh.position.z = stepZ;
          pc.mesh.rotation.y = Math.atan2(dx, dz) - Math.PI / 2;
        } else if (!pc.officerOut) {
          pc.officerOut = true;
          const pbot = World3D.policeBots[idx];
          if (pbot) { pbot.dead = false; pbot.hp = 220; pbot.mesh.visible = true; pbot.mesh.position.set(pc.mesh.position.x + 2.4, 0, pc.mesh.position.z + 2.0); }
        }
      } else {
        pc.officerOut = false;
        pc.mesh.position.z += (pc.homeZ - pc.mesh.position.z) * 0.8 * dt;
        pc.mesh.position.x += pc.dir * 6 * dt;
        if (pc.mesh.position.x <= pc.minX) { pc.mesh.position.x = pc.minX; pc.dir = 1; }
        if (pc.mesh.position.x >= pc.maxX) { pc.mesh.position.x = pc.maxX; pc.dir = -1; }
        pc.mesh.rotation.y = pc.dir === 1 ? 0 : Math.PI;
      }
    });

    World3D.npcs.forEach(n => {
      if (n.dead || n.inTaxi) return;
      n.mesh.position.x += n.dir * 1.6 * dt;
      if (Math.abs(n.mesh.position.x - n.baseX) > 6) n.dir *= -1;
      n.mesh.rotation.y = n.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      World3D.animateHumanoid(n.mesh, 3.2, dt);
    });

    World3D.cows.forEach(c => {
      if (c.tied || c.busy) return;
      c.mesh.position.x += c.dir * 0.7 * dt;
      if (Math.abs(c.mesh.position.x - c.homeX) > 2.5) c.dir *= -1;
      c.mesh.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    });

    World3D.bulls.forEach(b => {
      if (b.dead || isHidden) return;
      const dx = state.player.x - b.mesh.position.x, dz = state.player.z - b.mesh.position.z;
      const d = Math.hypot(dx, dz);
      const bullAngry = sNow < (b.angryUntil || 0) || sNow < state.bullsAngryUntil;
      if (bullAngry && d < 35 && d > 1.4) {
        b.mesh.position.x += (dx / d) * 7.6 * dt;
        b.mesh.position.z += (dz / d) * 7.6 * dt;
        b.mesh.rotation.y = Math.atan2(dx, dz);
      }
      b.hitCd = (b.hitCd || 0) - dt;
      if (bullAngry && d < 2.6 && b.hitCd <= 0) {
        b.hitCd = 1.2;
        state.player.hp = Math.max(0, state.player.hp - 14);
        state.shakeTime = 0.2;
        SoundFX.hit(1);
        showToast("🐂 ¡El toro te embistió! (-14 HP)");
        if (state.player.hp <= 0) Game.triggerDeath("hospital");
      }
    });

    World3D.streetDogs.forEach(d => {
      if (d.tamed) return;
      d.mesh.position.x += d.dir * 1.2 * dt;
      if (Math.abs(d.mesh.position.x - d.homeX) > 4.0) d.dir *= -1;
      d.mesh.rotation.y = d.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    });

    if (now - Game.lastHostPush > GAME_CONFIG.netHostMs) { Game.lastHostPush = now; NetSync.pushEntities(); }
    if (now - Game.lastEventCheck > 180000) { Game.lastEventCheck = now; if (!state.worldEvent) NetSync.spawnWorldEvent(); }
  } else {
    World3D.traffic.forEach(c => {
      if (state.inVehicle?.id === c.id) return;
      const d = re.cars?.[c.id]; if (!d) return;
      c.parked = !!d.p; c.driver = d.drv || null;
      c.mesh.position.x += (d.x - c.mesh.position.x) * lerpF; c.mesh.position.z += (d.z - c.mesh.position.z) * lerpF; c.mesh.rotation.y = d.r || 0;
    });
    World3D.policeCars.forEach(pc => {
      const d = re.policeCars?.[pc.id]; if (!d) return;
      pc.dead = !!d.d; pc.hp = d.h ?? pc.hp; pc.mesh.visible = !pc.dead;
      pc.mesh.position.x += (d.x - pc.mesh.position.x) * lerpF; pc.mesh.position.z += (d.z - pc.mesh.position.z) * lerpF; pc.mesh.rotation.y = d.r || 0;
    });
    World3D.policeBots.forEach(pb => {
      const d = re.policeBots?.[pb.id]; if (!d) return;
      pb.dead = !!d.d; pb.hp = d.h ?? pb.hp; pb.mesh.visible = !pb.dead;
      if (d.x !== undefined && d.z !== undefined) {
        const moveD = Math.hypot(d.x - pb.mesh.position.x, d.z - pb.mesh.position.z);
        pb.mesh.position.x += (d.x - pb.mesh.position.x) * lerpF; pb.mesh.position.z += (d.z - pb.mesh.position.z) * lerpF; pb.mesh.rotation.y = d.r || 0;
        World3D.animateHumanoid(pb.mesh, moveD > 0.05 ? 6.5 : 0, dt);
      }
    });
    World3D.npcs.forEach(n => {
      const d = re.npcs?.[n.id]; if (!d) return;
      n.dead = !!d.d; n.hp = d.h ?? n.hp; n.mesh.visible = !n.dead;
      if (d.x !== undefined && d.z !== undefined) { n.mesh.position.x += (d.x - n.mesh.position.x) * lerpF; n.mesh.position.z += (d.z - n.mesh.position.z) * lerpF; n.mesh.rotation.y = d.r || 0; World3D.animateHumanoid(n.mesh, 3.2, dt); }
    });
    World3D.cows.forEach(c => {
      if (c.tied || c.busy) return;
      const d = re.cows?.[c.id]; if (!d) return;
      c.mesh.position.x += (d.x - c.mesh.position.x) * lerpF; c.mesh.position.z += (d.z - c.mesh.position.z) * lerpF; c.mesh.rotation.y = d.r || 0;
    });
    World3D.bulls.forEach(b => {
      const d = re.bulls?.[b.id]; if (!d) return;
      b.dead = !!d.d; b.hp = d.h ?? b.hp; b.mesh.visible = !b.dead;
      if (d.x !== undefined && d.z !== undefined) { b.mesh.position.x += (d.x - b.mesh.position.x) * lerpF; b.mesh.position.z += (d.z - b.mesh.position.z) * lerpF; b.mesh.rotation.y = d.r || 0; }
    });
    World3D.streetDogs.forEach(dg => {
      const d = re.dogs?.[dg.id]; if (!d) return;
      dg.tamed = !!d.t; dg.mesh.visible = !dg.tamed;
      if (!dg.tamed && d.x !== undefined && d.z !== undefined) { dg.mesh.position.x += (d.x - dg.mesh.position.x) * lerpF; dg.mesh.position.z += (d.z - dg.mesh.position.z) * lerpF; dg.mesh.rotation.y = d.r || 0; }
    });
  }

  World3D.policeBots.forEach(pb => {
    if (pb.dead || pb.city !== playerCity) return;
    if (isWanted) {
      const dx = state.player.x - pb.mesh.position.x, dz = state.player.z - pb.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 2.0) {
        const px = pb.mesh.position.x + (dx / dist) * 7.2 * dt;
        const pz = pb.mesh.position.z + (dz / dist) * 7.2 * dt;
        if ((pb.city === "pueblo" ? px < -13 : px > 13)) pb.mesh.position.x = px;
        pb.mesh.position.z = pz;
        pb.mesh.rotation.y = Math.atan2(dx, dz);
        World3D.animateHumanoid(pb.mesh, 7.8, dt);
      }
      pb.hitCd = (pb.hitCd || 0) - dt;
      if (dist < 2.8 && pb.hitCd <= 0) {
        pb.hitCd = 1.3;
        state.player.hp = Math.max(0, state.player.hp - 12);
        SoundFX.hit(); showToast("👮 ¡La policía te golpeó!");
        if (state.player.hp <= 0) Game.triggerDeath("jail");
      }
    }
  });

  if (state.armyHitCd > 0) state.armyHitCd -= dt;
  const inEnemyCity = playerCity !== state.player.faction;
  World3D.armyBots.forEach(a => {
    const dx = state.player.x - a.mesh.position.x, dz = state.player.z - a.mesh.position.z;
    const d = Math.hypot(dx, dz);
    if (!isHidden && inEnemyCity && a.faction === playerCity && d < 28) {
      if (d > 2.5) {
        const ax = a.mesh.position.x + (dx / d) * 5.8 * dt;
        const az = a.mesh.position.z + (dz / d) * 5.8 * dt;
        if (a.homeCity === "pueblo" ? ax < -2 : ax > 2) a.mesh.position.x = ax;
        a.mesh.position.z = az;
        a.mesh.rotation.y = Math.atan2(dx, dz);
        World3D.animateHumanoid(a.mesh, 6.4, dt);
      }
      if (d < 4.2 && state.armyHitCd <= 0) {
        state.armyHitCd = 1.25; state.player.hp = Math.max(0, state.player.hp - 14);
        SoundFX.hit(); showToast(`⚔️ ¡Ejército de ${a.faction === "pueblo" ? "Pueblo" : "Orden"} te atacó por invadir!`);
        if (state.player.hp <= 0) Game.triggerDeath("hospital");
      }
    } else {
      a.mesh.position.x += (a.homeX - a.mesh.position.x) * 2.5 * dt;
      a.mesh.position.z += a.dir * 1.4 * dt;
      if (Math.abs(a.mesh.position.z - a.homeZ) > 2.2) a.dir *= -1;
      a.mesh.rotation.y = a.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2;
      World3D.animateHumanoid(a.mesh, 4.0, dt);
    }
  });

  const camDist = state.camMode === 1 ? 26 : state.camMode === 2 ? 7 : 13;
  const camH = state.camMode === 1 ? 28 : state.camMode === 2 ? 4.5 : 7.5;
  World3D.camera.position.set(state.player.x + Math.sin(World3D.camYawOffset) * camDist, camH, state.player.z + Math.cos(World3D.camYawOffset) * camDist);
  World3D.camera.lookAt(state.player.x, 1.8, state.player.z);

  let found = null;
  if (state.worldEvent && Math.hypot(state.worldEvent.x - state.player.x, state.worldEvent.z - state.player.z) < 6) {
    found = { type: "event_crate", label: "Abrir Camión Blindado ($35k)" };
  }
  if (!found) {
    for (const p of World3D.places) {
      if (p.spotRef && !p.spotRef.mesh.visible) continue;
      if (p.dogRef && p.dogRef.tamed) continue;
      const px = p.cowRef ? p.cowRef.mesh.position.x : p.dogRef ? p.dogRef.mesh.position.x : p.x;
      const pz = p.cowRef ? p.cowRef.mesh.position.z : p.dogRef ? p.dogRef.mesh.position.z : p.z;
      if (Math.hypot(px - state.player.x, pz - state.player.z) < p.radius) { found = p; break; }
    }
  }
  if (!found && !state.inVehicle) {
    for (const c of World3D.traffic) {
      if (Math.hypot(c.mesh.position.x - state.player.x, c.mesh.position.z - state.player.z) < 5.2) {
        found = { type: "car", label: c.parked ? "Subir al carro" : (c.isTaxi ? "Robar Taxi" : "Robar Carro"), ref: c }; break;
      }
    }
  }
  state.nearbyTarget = found;
  const ib = document.getElementById("interact-btn");
  if (found && !state.busyAction) { document.getElementById("interact-text").textContent = found.label; ib.classList.remove("hidden"); } else ib.classList.add("hidden");

  if (now - Game.lastNet > GAME_CONFIG.netPlayerMs) {
    Game.lastNet = now;
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY);
    if (state.inVehicle?.id && !state.inVehicle.owned) {
      NetSync.updateDrivenCar(state.inVehicle.id, state.player.x, state.player.z, state.player.rotY - Math.PI / 2, false);
    }
    Game.updateHUD();
  }
  if (now - Game.lastLabels > 80) { Game.lastLabels = now; updateLabels(); }
  if (now - Game.lastSave > 10000) { Game.lastSave = now; Game.saveProfile(); }

  drawMiniMap();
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
