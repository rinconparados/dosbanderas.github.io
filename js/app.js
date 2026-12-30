/* LÓGICA DEL JUEGO: GUERRA EN EL PUENTE CON BOTS ARMADOS, BÓVEDA, ENERGIZANTES, TANQUE, LLUVIA, ESCONDITES Y RADIO */
const BridgeWarEngine = {
  lastShotAt: {},
  lastFlagSyncAt: 0,

  isInBridge(x, z) {
    return (
      x >= GAME_CONFIG.riverMinX - 2 &&
      x <= GAME_CONFIG.riverMaxX + 2 &&
      z >= GAME_CONFIG.bridgeMinZ - 2 &&
      z <= GAME_CONFIG.bridgeMaxZ + 2
    );
  },

  getAlivePlayers() {
    const list = [];
    if (state.started && !state.dead && (state.player?.hp || 0) > 0) {
      list.push({ user: state.player.user || state.playerId, faction: state.player.faction, x: state.player.x, z: state.player.z, isLocal: true });
    }
    Object.entries(state.otherPlayers || {}).forEach(([id, p]) => {
      if (!p || p.dead || (p.hp !== undefined && p.hp <= 0)) return;
      list.push({ user: p.user || id, faction: p.faction, x: p.x, z: p.z, isLocal: false });
    });
    return list;
  },

  getAllWarBots() {
    const list = [];
    (World3D.armyBots || []).forEach((b, i) => {
      if (!b || b.dead || !b.mesh) return;
      list.push({ id: b.id || ("army_" + i), kind: "army", faction: b.faction || (b.homeX < 0 ? "pueblo" : "orden"), ref: b });
    });
    (World3D.policeBots || []).forEach((b, i) => {
      if (!b || b.dead || !b.mesh) return;
      const faction = b.faction || (b.city || (b.mesh.position.x < 0 ? "pueblo" : "orden"));
      list.push({ id: b.id || ("pol_" + i), kind: "police", faction, ref: b });
    });
    (World3D.npcs || []).forEach((b, i) => {
      if (!b || b.dead || b.inTaxi || !b.mesh) return;
      const faction = b.faction || (b.baseX < 0 ? "pueblo" : "orden");
      list.push({ id: b.id || ("npc_" + i), kind: "npc", faction, ref: b });
    });
    return list;
  },

  claimFlagByPlayer() {
    const faction = state.player.faction;
    if (!state.war.active) {
      NetSync.setFlag(faction);
      SoundFX.coin();
      showToast("🚩 ¡Bandera reclamada!");
      return;
    }
    state.war.flagLockedByPlayer = { user: state.player.user || state.playerId, faction };
    state.bridgeFlag = faction;
    NetSync.setFlag(faction);
    NetSync.saveWar({ ...state.war, flagLockedByPlayer: state.war.flagLockedByPlayer, winnerFaction: faction });
    SoundFX.coin();
    showToast(`🚩 ¡${state.player.name} bloqueó la bandera para ${faction.toUpperCase()}!`);
  },

  update(dt, totalGameHours) {
    if (!state.war.active) return;

    const bots = this.getAllWarBots();
    const players = this.getAlivePlayers();
    const now = performance.now();

    let puebloInBridge = 0;
    let ordenInBridge = 0;

    for (const bot of bots) {
      const m = bot.ref.mesh;
      const bx = m.position.x, bz = m.position.z;
      const inBridge = this.isInBridge(bx, bz);
      if (inBridge) {
        if (bot.faction === "pueblo") puebloInBridge++;
        else ordenInBridge++;
      }

      let best = null, bestDist = 30;
      for (const other of bots) {
        if (other.faction === bot.faction || other.ref.dead) continue;
        const d = Math.hypot(other.ref.mesh.position.x - bx, other.ref.mesh.position.z - bz);
        if (d < bestDist) { bestDist = d; best = { type: "bot", target: other, x: other.ref.mesh.position.x, z: other.ref.mesh.position.z }; }
      }
      for (const pl of players) {
        if (pl.faction === bot.faction) continue;
        const d = Math.hypot(pl.x - bx, pl.z - bz);
        if (d < bestDist) { bestDist = d; best = { type: "player", target: pl, x: pl.x, z: pl.z }; }
      }

      const sideSign = bot.faction === "pueblo" ? -1 : 1;
      const seed = bot.id.charCodeAt(bot.id.length - 1) || 1;
      const targetX = sideSign * (2.5 + (seed % 5) * 1.4);
      const targetZ = ((seed * 7) % 15) - 7;
      const dx = targetX - bx, dz = targetZ - bz;
      const dist = Math.hypot(dx, dz);

      let movingSpeed = 0;
      if (!inBridge || (!best && dist > 1.8)) {
        movingSpeed = bot.kind === "army" ? 6.6 : bot.kind === "police" ? 6.0 : 5.4;
        m.position.x += (dx / (dist || 1)) * movingSpeed * dt;
        m.position.z += (dz / (dist || 1)) * movingSpeed * dt;
        m.rotation.y = Math.atan2(dx, dz);
      }

      let atkAnim = 0;
      if (best) {
        m.rotation.y = Math.atan2(best.x - bx, best.z - bz);
        const cd = 850 + (seed % 5) * 160;
        const elapsedShot = now - (this.lastShotAt[bot.id] || 0);
        if (elapsedShot < 260) atkAnim = 1 - elapsedShot / 260;
        if (elapsedShot >= cd) {
          this.lastShotAt[bot.id] = now;
          atkAnim = 1;
          const distMe = Math.hypot(bx - state.player.x, bz - state.player.z);
          const vol = SoundFX.volForDist(distMe, 65);
          if (vol > 0.02) SoundFX.shot(vol * 0.65);
          World3D.spawnTracer(bx, bz, m.rotation.y, false);
          state.war.lastAttackGameHours = totalGameHours;

          if (best.type === "bot") {
            best.target.ref.hp = (best.target.ref.hp ?? 100) - 9;
            if (best.target.ref.hp <= 0) {
              best.target.ref.dead = true;
              best.target.ref.respawnAt = serverNow() + 9000;
              best.target.ref.mesh.visible = false;
            }
          } else if (best.type === "player" && best.target.isLocal && !state.player.inTank && serverNow() >= (state.player.hiddenUntil || 0)) {
            state.player.hp = Math.max(0, state.player.hp - 7);
            if (state.player.hp <= 0) Game.triggerDeath("hospital");
          }
        }
      }

      World3D.animateHumanoid(m, movingSpeed, dt, null, false, atkAnim, "gun");
    }

    const sNow = serverNow();
    (World3D.armyBots || []).forEach(b => {
      if (b.dead && b.respawnAt && sNow >= b.respawnAt) {
        b.dead = false;
        b.hp = 140;
        b.mesh.visible = true;
        b.mesh.position.set(b.homeX ?? (b.faction === "orden" ? 13 : -13), 0, b.homeZ ?? 0);
      }
    });
    (World3D.policeBots || []).forEach(b => {
      if (b.dead && b.respawnAt && sNow >= b.respawnAt) {
        b.dead = false;
        b.hp = 220;
        b.mesh.visible = true;
        b.mesh.position.set(b.homeX ?? (b.city === "orden" ? 46 : -46), 0, b.homeZ ?? 0);
      }
    });
    (World3D.npcs || []).forEach(b => {
      if (b.dead && b.respawnAt && sNow >= b.respawnAt) {
        b.dead = false;
        b.hp = 60;
        b.mesh.visible = true;
        b.mesh.position.set(b.baseX ?? 0, 0, b.baseZ ?? -9);
      }
    });

    const lock = state.war.flagLockedByPlayer;
    let nextFlag = state.bridgeFlag;
    if (lock) {
      const aliveOfLock = players.filter(p => p.faction === lock.faction).length;
      const rival = lock.faction === "pueblo" ? "orden" : "pueblo";
      const rivalBots = rival === "pueblo" ? puebloInBridge : ordenInBridge;
      const lockBots = lock.faction === "pueblo" ? puebloInBridge : ordenInBridge;
      if (aliveOfLock === 0 && rivalBots > lockBots) {
        state.war.flagLockedByPlayer = null;
        nextFlag = rival;
      } else {
        nextFlag = lock.faction;
      }
    } else {
      if (puebloInBridge > ordenInBridge) nextFlag = "pueblo";
      else if (ordenInBridge > puebloInBridge) nextFlag = "orden";
    }

    if (nextFlag !== state.bridgeFlag) {
      state.bridgeFlag = nextFlag;
      state.war.winnerFaction = nextFlag;
      World3D.updateFlagVisual();
      if (state.isHost && now - this.lastFlagSyncAt > 1200) {
        this.lastFlagSyncAt = now;
        NetSync.setFlag(nextFlag);
        NetSync.saveWar({ ...state.war, winnerFaction: nextFlag });
      }
    }
  }
};

function applyRemoteEntities(dt) {
  if (state.isHost || !state.remoteEntities || !window.World3D) return;
  const f = Math.min(1, dt * 10);
  const re = state.remoteEntities;
  const sNow = serverNow();

  if (re.cars) {
    World3D.traffic.forEach(c => {
      const d = re.cars[c.id];
      if (!d || c.driver === state.playerId || c.saved) return;
      c.mesh.position.x += (d.x - c.mesh.position.x) * f;
      c.mesh.position.z += (d.z - c.mesh.position.z) * f;
      c.mesh.rotation.y = d.r || 0;
      c.parked = !!d.p;
    });
  }
  const syncList = (arr, map, isHuman = true, respMs = 9000) => {
    if (!map) return;
    arr.forEach(ent => {
      const d = map[ent.id];
      if (!d) return;
      const dist = Math.hypot(d.x - ent.mesh.position.x, d.z - ent.mesh.position.z);
      ent.mesh.position.x += (d.x - ent.mesh.position.x) * f;
      ent.mesh.position.z += (d.z - ent.mesh.position.z) * f;
      ent.mesh.rotation.y = d.r || 0;
      if (ent.dead && ent.respawnAt && sNow >= ent.respawnAt && d.d) {
        // Evita ocultar un bot ya reaparecido localmente por un snapshot viejo
      } else {
        ent.dead = !!d.d;
        if (d.h !== undefined) ent.hp = d.h;
        if (ent.dead && !ent.respawnAt) ent.respawnAt = sNow + respMs;
      }
      ent.mesh.visible = !ent.dead;
      if (isHuman && !ent.dead) World3D.animateHumanoid(ent.mesh, dist > 0.08 ? 6 : 0, dt);
    });
  };
  syncList(World3D.policeCars, re.policeCars, false, 12000);
  syncList(World3D.policeBots, re.policeBots, true, 8000);
  syncList(World3D.armyBots, re.armyBots, true, 9000);
  syncList(World3D.npcs, re.npcs, true, 10000);
  syncList(World3D.bulls, re.bulls, false, 15000);
  syncList(World3D.cows, re.cows, false, 18000);
  syncList(World3D.streetDogs, re.dogs, false, 10000);
}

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
          strength: 10, level: 1, xp: 0, power: 0, money: 25000,
          bag: { pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 1, botiquin: 0, ganzua: 1, balde: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0, parlante: 0, pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0, municionPesada: 0, antorcha: 0, explosivo: 0 },
          vault: { money: 0, items: {} },
          hasDog: false, equippedWeapon: null, rodUses: 0, ownedCar: null, garagedCar: null, ownedTank: null, inTank: false, children: [], contacts: [], wantedUntil: 0, hiddenUntil: 0,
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
    state.player = {
      ...state.player,
      ...profile,
      bag: { ...state.player.bag, ...(profile.bag || {}) },
      vault: { money: Number(profile.vault?.money || 0), items: { ...(profile.vault?.items || {}) } },
      garagedCar: profile.garagedCar || null,
      ownedTank: profile.ownedTank || null,
      inTank: false,
      contacts: profile.contacts || [],
      lastSeen: serverNow()
    };
    state.player.hp = Math.max(35, Math.min(getMaxHP(), state.player.hp || getMaxHP()));
    state.playerId = "u_" + state.player.user;
    state.started = true;
    state.flashlightOn = false;
    state.tiedCow = null;
    state.lastTollCrossedSide = state.player.x < 0 ? "pueblo" : "orden";
    if (document.getElementById("auth-remember")?.checked) localStorage.setItem("db_last_session", state.player.user);
    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("hud").classList.remove("hidden");
    if (state.player.ownedCar || state.player.garagedCar) document.getElementById("btn-spawn-car").classList.remove("hidden");
    if (state.player.ownedTank) document.getElementById("btn-toggle-tank")?.classList.remove("hidden");
    World3D.init();
    World3D.updateHouseVisuals();
    World3D.updateFlagVisual();
    World3D.restoreGaragedCar();
    if (state.player.hasDog) World3D.spawnPetDog();
    NetSync.ensureHostClaim();
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    Game.updateWeaponButton();
    Game.updateWarBoard();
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
    showToast(`📻 ${st.name}`);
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
    const map = { pan: [40, "hunger"], galletas: [25, "hunger"], pescado: [50, "hunger"], cosecha: [35, "hunger"], agua: [50, "thirst"], jugo: [45, "thirst"], leche: [40, "both"] };
    if (key === "cafe") {
      state.player.bag.cafe--;
      Game.runTimedAction("eat", "Tomando energizante", 1500, () => {
        const ed = GAME_CONFIG.economy.energyDrink;
        state.player.energy = Math.min(100, state.player.energy + ed.boostEnergy);
        state.energyBoostUntil = serverNow() + ed.boostDurationMs;
        state.energyCrashAt = serverNow() + ed.boostDurationMs;
        SoundFX.coin();
        showToast("⚡ ¡Impulso energizante! Luego vendrá el bajón y sed");
        Game.saveProfile(); Game.updateHUD();
      });
      return;
    }
    if (map[key]) {
      state.player.bag[key]--;
      Game.runTimedAction("eat", `Usando ${key}`, 2200, () => {
        const [gain, t] = map[key];
        if (t === "hunger") state.player.hunger = Math.min(100, state.player.hunger + gain);
        if (t === "thirst") state.player.thirst = Math.min(100, state.player.thirst + gain);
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
    const esc = (s) => String(s || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    if (this.tab === "social") {
      const posts = state.socialPosts.filter(p => this.socialFilter === "global" || p.scope === "global" || p.faction === state.player.faction);
      el.innerHTML = `
        <div class="sub-tabs">
          <button class="sub-tab ${this.socialFilter === "global" ? "active" : ""}" onclick="PhoneUI.setFilter('global')">🌍 Global</button>
          <button class="sub-tab ${this.socialFilter === "city" ? "active" : ""}" onclick="PhoneUI.setFilter('city')">🏙️ Mi Ciudad</button>
        </div>
        <div class="row-input"><input id="post-input" maxlength="140" placeholder="Publicar (dura 2 días)..." /><button class="action-btn" onclick="PhoneUI.publish()">Enviar</button></div>
        <button class="action-btn danger" onclick="PhoneUI.sendSOS()">🆘 Botón de Pánico (dura 2h)</button>
        ${posts.map(p => `<div class="post-card ${p.type === "alert" ? "alert" : p.faction}"><div class="post-meta">${esc(p.author || "Sistema")} ${p.verified ? "✓" : ""}</div><div class="post-text">${esc(p.text)}</div></div>`).join("") || "<small>Sin publicaciones.</small>"}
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
          ${targets.slice(0, 12).map(t => `<button class="mini-btn" onclick="PhoneUI.setGpsTarget(${t.x},${t.z},'${esc(t.label)}')">${t.emoji} ${esc(t.label.split(" ")[0])}</button>`).join("")}
        </div>
      `;
      this.drawGPS();
    } else if (this.tab === "contacts") {
      const nearby = Object.values(state.otherPlayers).filter(op => Math.hypot(op.x - state.player.x, op.z - state.player.z) < 28);
      el.innerHTML = `
        <strong style="font-size:12px;color:#fde68a;">Cerca:</strong>
        ${nearby.map(n => `<div class="action-item"><strong>${esc(n.name)}</strong><button class="action-btn" onclick="PhoneUI.openChat('${esc(n.user || n.name)}')">💬 Chat</button></div>`).join("") || "<small>Nadie cerca.</small>"}
        ${state.activeChatPeer ? `
          <div style="max-height:130px;overflow-y:auto;background:rgba(15,23,42,0.75);border-radius:10px;padding:8px;margin-bottom:6px;font-size:11px;">
            ${state.privateMessages.map(m => `<div style="margin-bottom:4px;"><b>${esc(m.name || m.from)}:</b> ${esc(m.text)}</div>`).join("") || "<small>Sin mensajes.</small>"}
          </div>
          <div class="row-input"><input id="pm-input" placeholder="Mensaje..." /><button class="action-btn" onclick="PhoneUI.sendPM()">Enviar</button></div>
        ` : ""}
      `;
    } else if (this.tab === "bag") {
      const b = state.player.bag;
      el.innerHTML = `
        <div class="action-item"><div><strong>📻 Radio / Parlante (${b.parlante || 0})</strong><small>Suena en tu hombro y lo escuchan todos</small></div><button class="action-btn" onclick="PhoneUI.toggleRadio()">${state.radioOn ? "Apagar" : "Prender"}</button></div>
        ${b.parlante > 0 ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;">${RADIO_STATIONS.map(s => `<button class="mini-btn" onclick="PhoneUI.setStation(${s.id})">${state.radioStation === s.id && state.radioOn ? "▶️ " : ""}${esc(s.name)}</button>`).join("")}</div>` : ""}
        <div class="action-item"><div><strong>🍞 Pan (${b.pan || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('pan')">Comer</button></div>
        <div class="action-item"><div><strong>💧 Agua (${b.agua || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('agua')">Beber</button></div>
        <div class="action-item"><div><strong>⚡ Energizante (${b.cafe || 0})</strong><small>Impulso + rebote con sed</small></div><button class="action-btn" onclick="PhoneUI.useItem('cafe')">Tomar</button></div>
        <div class="action-item"><div><strong>🥛 Leche (${b.leche || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('leche')">Tomar</button></div>
        <div class="action-item"><div><strong>🐟 Pescado (${b.pescado || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('pescado')">Comer</button></div>
        <div class="action-item"><div><strong>🦴 Hueso (${b.hueso || 0})</strong><small>Sirve para domar un perro</small></div></div>
        <div class="action-item"><div><strong>🩹 Botiquín (${b.botiquin || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('botiquin')">Usar</button></div>
        <div class="action-item"><div><strong>🔥 Antorcha (${b.antorcha || 0}) · 💣 Explosivo (${b.explosivo || 0}) · 🔫 Mun. (${b.municionPesada || 0})</strong></div></div>
        <div class="action-item"><div><strong>🔦 Linterna (${b.linterna || 0})</strong></div><button class="action-btn" onclick="PhoneUI.toggleFlashlight()">${state.flashlightOn ? "Apagar" : "Encender"}</button></div>
      `;
    } else if (this.tab === "bank") {
      el.innerHTML = `
        <div class="action-item"><div><strong>Saldo en mano</strong><small style="color:#4ade80;font-size:16px;font-weight:800;">${fmtCOP(state.player.money)}</small></div></div>
        <div class="action-item"><div><strong>Bóveda en casa (a salvo)</strong><small style="color:#38bdf8;font-size:14px;font-weight:800;">${fmtCOP(state.player.vault?.money || 0)}</small></div></div>
        <div class="action-item"><div><strong>Fondos Gobierno</strong><small>🟡 Pueblo: ${fmtCOP(state.govFunds.pueblo)} · 🔵 Orden: ${fmtCOP(state.govFunds.orden)}</small></div></div>
      `;
    } else if (this.tab === "stats") {
      el.innerHTML = `<div class="stat-box"><strong>🏆 Nivel ${state.player.level}</strong><small>Poder: ${state.player.power} · Fuerza: ${state.player.strength}/${GAME_CONFIG.economy.gym.maxStrength} · HP Máx: ${getMaxHP()} · Tanque Nv.20+ (Daño ${getTankDamage()}) · ${state.isHost ? "🌐 Host Sala" : "⚡ Cliente"}</small></div>`;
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
  lastSave: 0, lastNet: 0, lastHostPush: 0, lastLabels: 0, lastEventCheck: 0, lastAmbientSfx: 0, lastTurretShot: 0, lastTankRamCd: 0, lastCopChaseHit: 0, _wasHidden: false, _honkTimer: null,
  toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); },
  getSectorLabel() {
    const city = state.player.x < 0 ? "Pueblo" : "Orden";
    if (Math.abs(state.player.x) > 158 || Math.abs(state.player.z) > 144) return `${city} · Bosque`;
    return `${city} · ${state.player.z < -26 ? "Zona Norte" : state.player.z > 24 ? "Zona Sur" : "Av. Principal"}`;
  },
  openBigMap() { PhoneUI.open(); PhoneUI.switchTab("gps"); },
  honkCar() {
    if (!state.inVehicle && !state.player.inTank) return showToast("Súbete a un carro o tanque para pitar");
    SoundFX.honk(1);
    NetSync.broadcastHorn(state.player.x, state.player.z);
  },
  startHonkHold() {
    if (!state.inVehicle && !state.player.inTank) return showToast("Súbete a un carro o tanque para pitar");
    this.stopHonkHold();
    SoundFX.setHornHold(true, 1);
    NetSync.broadcastHorn(state.player.x, state.player.z);
    this._honkTimer = setInterval(() => {
      if (!state.inVehicle && !state.player.inTank) return this.stopHonkHold();
      SoundFX.setHornHold(true, 1);
      NetSync.broadcastHorn(state.player.x, state.player.z);
    }, 300);
  },
  stopHonkHold() {
    if (this._honkTimer) { clearInterval(this._honkTimer); this._honkTimer = null; }
    SoundFX.setHornHold(false);
  },
  registerWarAttack(attackerFaction, bridgeSide) {
    const gameHours = getGameClock().totalGameHours;
    const isBridgeBreak = Math.abs(state.player.x) < 11 && Math.abs(state.player.z) < 9;
    const nextWar = {
      ...state.war,
      active: true,
      startedAtGameHours: state.war.active ? state.war.startedAtGameHours : gameHours,
      lastAttackGameHours: gameHours,
      attackerFaction: attackerFaction || state.player.faction,
      bridgeBreachedBy: isBridgeBreak ? (attackerFaction || state.player.faction) : (state.war.bridgeBreachedBy || bridgeSide || null)
    };
    NetSync.saveWar(nextWar);
  },
  setWanted() {
    if (state.war.active) return;
    const nowMs = serverNow();
    state.player.wantedUntil = nowMs + 120000;
    state.wantedCity = state.player.x < 0 ? "pueblo" : "orden";
    state.wantedStartGameTime = getGameClock().totalGameHours;
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
  },
  saveProfile() {
    const key = state.player.user; if (!key) return;
    state.player.lastSeen = serverNow();
    const p = { ...state.player };
    NetSync.saveUserProfile(key, p);
    localStorage.setItem("db_user_" + key, JSON.stringify({ ...JSON.parse(localStorage.getItem("db_user_" + key) || "{}"), profile: p }));
  },
  buyItem(key, price, label, isIllegal = false) {
    if (isIllegal && state.player.level < 6) return showToast("Necesitas Nivel 6+ para el Mercado Clandestino");
    if (state.player.money < price) return showToast(`Necesitas ${fmtCOP(price)}`);
    state.player.money -= price;
    state.player.bag[key] = (state.player.bag[key] || 0) + 1;
    NetSync.addGovFunds(state.player.x < 0 ? "pueblo" : "orden", Math.round(price * 0.08));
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
    if (btn) btn.textContent = state.player.inTank ? "💥 Cañón" : w === "pistola" ? "🔫 Disparar" : w === "cuchillo" ? "🔪 Acuchillar" : "👊 Golpear";
  },
  useWeapon() {
    state.attackAnimTime = 0.28;
    if (state.player.inTank) {
      state.attackMode = "gun";
      if ((state.player.bag.municionPesada || 0) <= 0) return showToast("Necesitas Munición Pesada (Mercado Clandestino)");
      state.player.bag.municionPesada--;
      const dmg = getTankDamage(state.player.level);
      SoundFX.shot(1.2);
      World3D.spawnTracer(state.player.x, state.player.z, state.player.rotY, true);
      NetSync.broadcastShot(state.player.x, state.player.z, state.player.rotY, true);
      this.registerWarAttack(state.player.faction, state.player.faction);
      this.applyAreaDamage(36, dmg, "tanque");
      this.saveProfile();
      return;
    }

    const w = state.player.equippedWeapon || "puño";
    const isGun = w === "pistola";
    state.attackMode = isGun ? "gun" : "punch";
    const range = isGun ? 30 : 4.4;
    const dmg = isGun ? 32 : 10 + Math.floor(state.player.strength * 0.4);
    if (isGun) {
      SoundFX.shot(1);
      World3D.spawnTracer(state.player.x, state.player.z, state.player.rotY, false);
      NetSync.broadcastShot(state.player.x, state.player.z, state.player.rotY, false);
    } else SoundFX.hit(1);

    if (state.player.hasDog) SoundFX.bark(0.9);
    this.applyAreaDamage(range, dmg, w);
  },
  applyAreaDamage(range, dmg, weapon) {
    Object.values(state.otherPlayers).forEach(op => {
      if (op.hid) return;
      if (state.war.active && op.faction === state.player.faction) return;
      const d = Math.hypot(op.x - state.player.x, op.z - state.player.z);
      if (d <= range && op.user) {
        NetSync.sendCombatHit(op.user, dmg, weapon);
        if (Math.abs(state.player.x) < 28 || state.war.active) this.registerWarAttack(state.player.faction, state.player.faction);
        this.setWanted();
        if (op.hasDog) SoundFX.bark(SoundFX.volForDist(d, 40));
        showToast(`🎯 Impactaste a @${op.user} (-${dmg} HP)`);
      }
    });

    World3D.policeBots.forEach(pb => {
      if (state.war.active && pb.city === state.player.faction) return;
      if (!pb.dead && Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) <= range) {
        pb.hp -= dmg; this.setWanted();
        if (pb.hp <= 0) { pb.dead = true; pb.respawnAt = serverNow() + 8000; pb.mesh.visible = false; state.player.money += 8500; showToast("👮 Policía eliminado (+$8.500)"); }
        NetSync.updateEntityDamage("policeBots", pb.id, pb.hp, pb.dead);
      }
    });

    World3D.policeCars.forEach(pc => {
      if (state.war.active && pc.city === state.player.faction) return;
      if (!pc.dead && Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z) <= range + 1.5) {
        pc.hp -= dmg; this.setWanted();
        if (pc.hp <= 0) { pc.dead = true; pc.respawnAt = serverNow() + 12000; pc.mesh.visible = false; pc.officerOut = false; state.player.money += 16000; showToast("🚓 ¡Patrulla destruida! (+$16.000)"); }
        NetSync.updateEntityDamage("policeCars", pc.id, pc.hp, pc.dead);
      }
    });

    World3D.npcs.forEach(n => {
      if (!n.dead && !n.inTaxi && Math.hypot(n.mesh.position.x - state.player.x, n.mesh.position.z - state.player.z) <= range) {
        n.hp -= dmg; this.setWanted();
        if (n.hp <= 0) { n.dead = true; n.respawnAt = serverNow() + 10000; n.mesh.visible = false; state.player.money += 2800; showToast("💥 +$2.800"); }
        NetSync.updateEntityDamage("npcs", n.id, n.hp, n.dead);
      }
    });

    World3D.cows.forEach(c => {
      if (!c.dead && Math.hypot(c.mesh.position.x - state.player.x, c.mesh.position.z - state.player.z) <= range + 1.2) {
        c.hp = (c.hp ?? 75) - dmg;
        SoundFX.moo(0.9);
        if (c.hp <= 0) {
          c.dead = true; c.respawnAt = serverNow() + 18000; c.mesh.visible = false;
          if (state.tiedCow === c) { state.tiedCow.tied = false; state.tiedCow = null; }
          state.player.bag.pescado = (state.player.bag.pescado || 0) + 2;
          state.player.money += 6000;
          showToast("🐄 Vaca abatida: +$6.000 y +2 suministros");
        }
        NetSync.updateEntityDamage("cows", c.id, c.hp, c.dead);
      }
    });

    World3D.forestAnimals.forEach(a => {
      if (!a.dead && Math.hypot(a.mesh.position.x - state.player.x, a.mesh.position.z - state.player.z) <= range + 1.2) {
        a.hp = (a.hp ?? 55) - dmg;
        if (a.hp <= 0) {
          a.dead = true; a.respawnAt = serverNow() + 16000; a.mesh.visible = false;
          const bonus = a.type === "deer" ? 7500 : 4500;
          state.player.money += bonus;
          state.player.bag.cosecha = (state.player.bag.cosecha || 0) + 1;
          showToast(`🦌 ${a.type === "deer" ? "Ciervo" : "Oveja"} cazado: +${fmtCOP(bonus)}`);
        }
      }
    });

    World3D.bulls.forEach(b => {
      if (!b.dead && Math.hypot(b.mesh.position.x - state.player.x, b.mesh.position.z - state.player.z) <= range + 1.2) {
        b.hp -= dmg;
        b.angryUntil = serverNow() + 22000;
        state.bullsAngryUntil = serverNow() + 22000;
        SoundFX.moo(1);
        showToast("🐂 ¡El toro enfureció y te persigue!");
        if (b.hp <= 0) { b.dead = true; b.respawnAt = serverNow() + 15000; b.mesh.visible = false; state.player.money += 7000; showToast("🐂 Toro derrotado (+$7.000)"); }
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
      if (state.player.money < GAME_CONFIG.rodRentCost) return showToast(`Necesitas ${fmtCOP(GAME_CONFIG.rodRentCost)} para la vara`);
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
  addXP(a) { state.player.xp += a; if (state.player.xp >= state.player.level * 100) { state.player.xp -= state.player.level * 100; state.player.level++; showToast(`🎉 ¡Nivel ${state.player.level}!`); if (state.player.level >= 20) showToast("🛡️ ¡Desbloqueaste el Tanque de Guerra!"); } },
  cycleCamera() { state.camMode = (state.camMode + 1) % 3; document.getElementById("cam-label").textContent = ["N", "A", "C"][state.camMode]; },
  openChatPrompt() {
    this.openModal("💬 Mensaje visible", `<div class="row-input"><input id="quick-chat-input" maxlength="60" placeholder="Escribe algo para todos..." /><button class="action-btn" id="quick-chat-send">Enviar</button></div>`);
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
    if (state.player.inTank) this.toggleTank();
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
  toggleTank() {
    if (!state.player.ownedTank) return showToast("Compra el Tanque en el Taller (Nv 20+)");
    if (state.inVehicle) this.exitVehicle();
    state.player.inTank = !state.player.inTank;
    if (state.player.inTank) {
      World3D.spawnMyTank();
      document.getElementById("btn-honk").classList.remove("hidden");
      showToast(`🛡️ Subiste al Tanque (Daño ${getTankDamage()})`);
    } else {
      document.getElementById("btn-honk").classList.add("hidden");
      showToast("🚪 Bajaste del tanque");
    }
    this.updateWeaponButton();
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
  },
  storeCurrentCar() {
    this.stopHonkHold();
    if (!state.inVehicle) return;
    if (state.inVehicle.id && !state.inVehicle.owned) {
      state.inVehicle.driver = null;
      const carRot = state.inVehicle.axis === "z" ? (state.inVehicle.dir === 1 ? -Math.PI / 2 : Math.PI / 2) : (state.player.rotY - Math.PI / 2);
      NetSync.updateDrivenCar(state.inVehicle.id, state.player.x, state.player.z, carRot, true);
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
    const refund = GAME_CONFIG.economy.vehicles.carSellRefund;
    state.player.money += refund;
    state.player.ownedCar = null;
    state.player.garagedCar = null;
    if (state.inVehicle) {
      const car = state.inVehicle;
      if (car.mesh && !car.owned) { car.mesh.position.set(car.dir === 1 ? -148 : 148, 0, car.dir === 1 ? 3.8 : -3.8); car.parked = false; car.driver = null; }
      if (car.id && !car.owned) NetSync.updateDrivenCar(car.id, car.dir === 1 ? -148 : 148, car.dir === 1 ? 3.8 : -3.8, 0, false, true);
      state.inVehicle = null;
    }
    if (state.myCarMesh) { World3D.scene.remove(state.myCarMesh); state.myCarMesh = null; }
    document.getElementById("btn-spawn-car").classList.add("hidden");
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
    document.getElementById("btn-honk").classList.add("hidden");
    SoundFX.coin(); showToast(`💸 Carro vendido (+${fmtCOP(refund)})`);
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  exitVehicle() {
    this.stopHonkHold();
    if (state.player.inTank) { this.toggleTank(); return; }
    if (!state.inVehicle) return;
    state.inVehicle.parked = true;
    state.inVehicle.driver = null;
    if (state.inVehicle.id && !state.inVehicle.owned) {
      const carRot = state.inVehicle.axis === "z" ? (state.inVehicle.dir === 1 ? -Math.PI / 2 : Math.PI / 2) : (state.player.rotY - Math.PI / 2);
      NetSync.updateDrivenCar(state.inVehicle.id, state.player.x, state.player.z, carRot, true);
    }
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
    NetSync.addGovFunds(state.player.x < 0 ? "pueblo" : "orden", Math.round(price * 0.12));
    const prev = state.houses[id] || { progress: 100 };
    const lvlCfg = GAME_CONFIG.economy.houses.levels[1];
    NetSync.saveHouse(id, { progress: Math.max(100, prev.progress || 0), owner: state.player.user, level: 1, hp: lvlCfg.maxHp, residents: [] });
    SoundFX.coin(); showToast("🏠 ¡Casa/Lote comprado (Nv. 1)!");
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  upgradeHouse(id) {
    const h = state.houses[id] || { level: 1, owner: state.player.user, progress: 100 };
    const curLvl = Number(h.level || 1);
    if (curLvl >= 3) return showToast("Ya está en Nivel 3 (Búnker + Torreta)");
    const nextLvl = curLvl + 1;
    const cfg = GAME_CONFIG.economy.houses.levels[nextLvl];
    if (state.player.money < cfg.upgradeCost) return showToast(`Necesitas ${fmtCOP(cfg.upgradeCost)}`);
    state.player.money -= cfg.upgradeCost;
    h.level = nextLvl;
    h.hp = cfg.maxHp;
    NetSync.saveHouse(id, h);
    SoundFX.coin(); showToast(`🏰 ¡Casa mejorada a Nivel ${nextLvl}: ${cfg.name}!`);
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  vaultDeposit() {
    const amt = Math.min(state.player.money, 25000);
    if (amt <= 0) return showToast("Sin dinero en mano");
    state.player.money -= amt;
    state.player.vault.money = (state.player.vault.money || 0) + amt;
    SoundFX.coin(); showToast(`🔒 Guardaste ${fmtCOP(amt)} en la bóveda`);
    this.saveProfile(); this.updateHUD();
  },
  vaultWithdraw() {
    const amt = Math.min(state.player.vault.money || 0, 25000);
    if (amt <= 0) return showToast("Bóveda vacía");
    state.player.vault.money -= amt;
    state.player.money += amt;
    SoundFX.coin(); showToast(`🔓 Retiraste ${fmtCOP(amt)} de la bóveda`);
    this.saveProfile(); this.updateHUD();
  },
  burnEnemyHouse(id, houseOwner) {
    const houseCity = World3D.mapBuildings.find(b => b.id === id)?.x < 0 ? "pueblo" : "orden";
    if (houseCity === state.player.faction) return showToast("No puedes quemar casas de tu propio bando");
    const bridgeCleared = state.war.active && (state.war.bridgeBreachedBy === state.player.faction || state.bridgeFlag === state.player.faction);
    if (!bridgeCleared) return showToast("⚔️ Primero debes romper el cruce y reclamar el puente en guerra");
    const hasTorch = (state.player.bag.antorcha || 0) > 0;
    const hasBomb = (state.player.bag.explosivo || 0) > 0;
    if (!hasTorch && !hasBomb) return showToast("Necesitas Antorcha o Explosivo (Mercado Clandestino)");

    if (hasBomb) state.player.bag.explosivo--; else state.player.bag.antorcha--;
    const h = state.houses[id] || { level: 1, hp: 320, owner: houseOwner, progress: 100 };
    const lvl = Number(h.level || 1);
    const dmg = hasBomb ? 950 : 280;
    h.hp = Math.max(0, Number(h.hp || GAME_CONFIG.economy.houses.levels[lvl].maxHp) - dmg);
    state.burningHouses[id] = serverNow() + GAME_CONFIG.economy.houses.burnDurationMs;
    NetSync.saveHouse(id, h);
    this.registerWarAttack(state.player.faction, state.player.faction);
    SoundFX.shot(1.1);
    showToast(`🔥 ¡Casa rival en llamas! (-${dmg} HP)`);
    this.saveProfile(); this.closeModal();
  },
  repairHouseByGov(id) {
    const city = World3D.mapBuildings.find(b => b.id === id)?.x < 0 ? "pueblo" : "orden";
    const cost = GAME_CONFIG.economy.houses.govRepairCost;
    if ((state.govFunds[city] || 0) < cost) return showToast("Fondos del gobierno insuficientes");
    NetSync.addGovFunds(city, -cost);
    const h = state.houses[id] || { level: 1, owner: null, progress: 100 };
    h.hp = GAME_CONFIG.economy.houses.levels[Number(h.level || 1)].maxHp;
    delete state.burningHouses[id];
    NetSync.saveHouse(id, h);
    SoundFX.coin(); showToast(`🏛️ Gobierno reparó la casa (-${fmtCOP(cost)} fondo estatal)`);
    this.closeModal();
  },
  sellHouseToState(id, price) {
    const refund = Math.round(price * 0.65);
    state.player.money += refund;
    NetSync.saveHouse(id, { progress: 100, owner: null, level: 1, hp: 320, residents: [] });
    SoundFX.coin(); showToast(`🏛️ Vendiste tu casa al Estado por ${fmtCOP(refund)}`);
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  workHouse(id) {
    this.closeModal();
    const hasHammer = (state.player.bag.martillo || 0) > 0;
    const dur = hasHammer ? 3000 : 4500;
    this.runTimedAction("work", hasHammer ? "🔨 Trabajando (con martillo)" : "🧱 Trabajando en obra", dur, () => {
      const h = state.houses[id] || { progress: 10, owner: null, level: 1, hp: 320, residents: [] };
      h.progress = Math.min(100, h.progress + (hasHammer ? 25 : 15));
      const basePay = 11000 + (hasHammer ? 4500 : 0);
      const pay = Math.round(basePay * getPayMultiplier());
      state.player.money += pay; this.addXP(35); NetSync.saveHouse(id, h);
      SoundFX.coin(); showToast(`🧱 +${fmtCOP(pay)} · Obra al ${h.progress}%`);
      this.saveProfile(); this.updateHUD();
    });
  },
  tieOrUntieCow(cowRef) {
    this.closeModal();
    if (state.tiedCow === cowRef) { state.tiedCow = null; cowRef.tied = false; showToast("🪢 Soltaste la vaca"); }
    else {
      if ((state.player.bag.cuerda || 0) <= 0) return showToast("Compra una 🪢 Cuerda en la Ferretería");
      if (state.tiedCow) state.tiedCow.tied = false;
      state.tiedCow = cowRef; cowRef.tied = true; showToast("🐄 ¡Vaca atada! Te seguirá en rango de 3 m");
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
      const reward = state.worldEvent.reward || 95000;
      const ok = await NetSync.claimWorldEventOnce();
      if (!ok) return showToast("Otro jugador ya reclamó el botín.");
      state.worldEvent = null; World3D.clearEventCrate();
      state.player.money += reward; this.setWanted();
      SoundFX.coin(); showToast(`💰 ¡Reclamaste ${fmtCOP(reward)}!`);
      this.saveProfile(); this.updateHUD();
    } else if (t.type === "dog") {
      if (state.player.hasDog) return showToast("Ya tienes un perro mascota");
      if ((state.player.bag.hueso || 0) <= 0) return showToast("Necesitas un 🦴 Hueso (Bolsa)");
      state.player.bag.hueso--; state.player.hasDog = true; t.dogRef.tamed = true; t.dogRef.mesh.visible = false;
      World3D.spawnPetDog(); SoundFX.bark(); showToast("🐶 ¡Domaste un perro!");
      NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true); this.saveProfile();
    } else if (t.type === "fishing") this.startFishing();
    else if (t.type === "farm") {
      this.runTimedAction("farm", "🌾 Cosechando", 4000, () => {
        state.player.bag.cosecha++; const pay = Math.round(6500 * getPayMultiplier());
        state.player.money += pay; SoundFX.coin(); showToast(`🌾 +1 Cosecha y +${fmtCOP(pay)}`);
        this.saveProfile(); this.updateHUD();
      });
    } else if (t.type === "cow") {
      const cow = t.cowRef; cow.busy = true; const isTied = state.tiedCow === cow; window._activeCowRef = cow;
      this.openModal("🐄 Vaca", `
        <div class="action-item"><strong>🥛 Ordeñar (requiere Balde)</strong><button class="action-btn" onclick="Game.milkCow(window._activeCowRef)">Ordeñar</button></div>
        <div class="action-item"><strong>${isTied ? "🪢 Soltar vaca" : "🪢 Llevar con cuerda"}</strong><button class="action-btn" onclick="Game.tieOrUntieCow(window._activeCowRef)">${isTied ? "Soltar" : "Atar"}</button></div>
      `);
    } else if (t.type === "illegal") {
      const bm = GAME_CONFIG.economy.blackMarket;
      this.openModal("🕶️ Mercado Clandestino (Nv 6+)", `
        <div class="action-item"><strong>🔪 Cuchillo (${fmtCOP(bm.cuchillo)})</strong><button class="action-btn" onclick="Game.buyItem('cuchillo',${bm.cuchillo},'Cuchillo',true);state.player.equippedWeapon='cuchillo';Game.updateWeaponButton();">Comprar</button></div>
        <div class="action-item"><strong>🔫 Pistola (${fmtCOP(bm.pistola)})</strong><button class="action-btn danger" onclick="Game.buyItem('pistola',${bm.pistola},'Pistola',true);state.player.equippedWeapon='pistola';Game.updateWeaponButton();">Comprar</button></div>
        <div class="action-item"><strong>💥 Munición Pesada (${fmtCOP(bm.municionPesada)})</strong><button class="action-btn" onclick="Game.buyItem('municionPesada',${bm.municionPesada},'Munición Pesada',true)">Comprar</button></div>
        <div class="action-item"><strong>🔥 Antorcha (${fmtCOP(bm.antorcha)})</strong><button class="action-btn danger" onclick="Game.buyItem('antorcha',${bm.antorcha},'Antorcha',true)">Comprar</button></div>
        <div class="action-item"><strong>💣 Explosivo (${fmtCOP(bm.explosivo)})</strong><button class="action-btn danger" onclick="Game.buyItem('explosivo',${bm.explosivo},'Explosivo',true)">Comprar</button></div>
      `);
    } else if (t.type === "raft") {
      state.player.x = state.player.x < 0 ? 15 : -15;
      state.lastTollCrossedSide = state.player.x < 0 ? "pueblo" : "orden";
      showToast("🛶 Cruzaste el río en la balsa ilegal");
    } else if (t.type === "shop") {
      const s = GAME_CONFIG.economy.shop;
      this.openModal(t.label, `
        <h4 style="color:#fde047;margin:4px 0;">🛒 Comprar</h4>
        <div class="action-item"><strong>🍞 Pan (${fmtCOP(s.pan)})</strong><button class="action-btn" onclick="Game.buyItem('pan',${s.pan},'Pan')">Comprar</button></div>
        <div class="action-item"><strong>💧 Agua (${fmtCOP(s.agua)})</strong><button class="action-btn" onclick="Game.buyItem('agua',${s.agua},'Agua')">Comprar</button></div>
        <div class="action-item"><strong>⚡ Energizante (${fmtCOP(s.cafe)})</strong><button class="action-btn" onclick="Game.buyItem('cafe',${s.cafe},'Energizante')">Comprar</button></div>
        <div class="action-item"><strong>🩹 Botiquín (${fmtCOP(s.botiquin)})</strong><button class="action-btn" onclick="Game.buyItem('botiquin',${s.botiquin},'Botiquín')">Comprar</button></div>
        <h4 style="color:#4ade80;margin:8px 0 4px;">💰 Vender</h4>
        <div class="action-item"><strong>🐟 Pescado (+${fmtCOP(s.pescado)})</strong><button class="action-btn" onclick="Game.sellItem('pescado',${s.pescado},'Pescado')">Vender</button></div>
        <div class="action-item"><strong>🌾 Cosecha (+${fmtCOP(s.cosecha)})</strong><button class="action-btn" onclick="Game.sellItem('cosecha',${s.cosecha},'Cosecha')">Vender</button></div>
        <div class="action-item"><strong>🥛 Leche (+${fmtCOP(s.leche)})</strong><button class="action-btn" onclick="Game.sellItem('leche',${s.leche},'Leche')">Vender</button></div>
      `);
    } else if (t.type === "hardware") {
      const hw = GAME_CONFIG.economy.hardware;
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🔊 Parlante (${fmtCOP(hw.parlante)})</strong><small>Música en hombro</small></div><button class="action-btn" onclick="Game.buyItem('parlante',${hw.parlante},'Parlante')">Comprar</button></div>
        <div class="action-item"><div><strong>🪣 Balde (${fmtCOP(hw.balde)})</strong><small>Ordeñar vacas</small></div><button class="action-btn" onclick="Game.buyItem('balde',${hw.balde},'Balde')">Comprar</button></div>
        <div class="action-item"><div><strong>🪢 Cuerda (${fmtCOP(hw.cuerda)})</strong><small>Atar vacas</small></div><button class="action-btn" onclick="Game.buyItem('cuerda',${hw.cuerda},'Cuerda')">Comprar</button></div>
        <div class="action-item"><div><strong>🔦 Linterna (${fmtCOP(hw.linterna)})</strong><small>Alumbrar de noche</small></div><button class="action-btn" onclick="Game.buyItem('linterna',${hw.linterna},'Linterna')">Comprar</button></div>
        <div class="action-item"><div><strong>🔨 Martillo (${fmtCOP(hw.martillo)})</strong><small>Obras más rápidas</small></div><button class="action-btn" onclick="Game.buyItem('martillo',${hw.martillo},'Martillo')">Comprar</button></div>
        <div class="action-item"><div><strong>🧰 Ganzúa (${fmtCOP(hw.ganzua)})</strong><small>Forzar carros</small></div><button class="action-btn" onclick="Game.buyItem('ganzua',${hw.ganzua},'Ganzúa')">Comprar</button></div>
      `);
    } else if (t.type === "governor") {
      const side = t.x < 0 ? "pueblo" : "orden";
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🏛️ Fondo Estatal</strong><small>${fmtCOP(state.govFunds[side] || 0)}</small></div></div>
        <div class="action-item"><div><strong>📜 Indulto Oficial</strong><small>Quita buscado</small></div><button class="action-btn danger" onclick="if(state.player.money>=35000){state.player.money-=35000;state.player.wantedUntil=0;NetSync.addGovFunds('${side}',35000);SoundFX.coin();showToast('✅ Indulto pagado');Game.saveProfile();Game.updateHUD();Game.closeModal();}else showToast('Necesitas $35.000');">Pagar $35k</button></div>
        <div class="action-item"><div><strong>💵 Subsidio Ciudadano</strong><small>Ayuda del gobierno</small></div><button class="action-btn" onclick="state.player.money+=5000;SoundFX.coin();showToast('💵 +$5.000 recibidos');Game.saveProfile();Game.updateHUD();Game.closeModal();">Reclamar</button></div>
      `);
    } else if (t.type === "hospital") {
      this.openModal(t.label, `<div class="action-item"><div><strong>🩺 Curación Completa</strong></div><button class="action-btn" onclick="if(state.player.money>=9000){state.player.money-=9000;state.player.hp=getMaxHP();SoundFX.coin();showToast('❤️ Salud al 100%');Game.saveProfile();Game.updateHUD();Game.closeModal();}else showToast('Necesitas $9.000');">Curar ($9k)</button></div>`);
    } else if (t.type === "police_station") {
      this.openModal(t.label, `<div class="action-item"><div><strong>⚖️ Pagar Fianza</strong></div><button class="action-btn" onclick="if(state.player.money>=24000){state.player.money-=24000;state.player.wantedUntil=0;NetSync.addGovFunds('${t.x < 0 ? "pueblo" : "orden"}',24000);SoundFX.coin();showToast('✅ Fianza pagada');Game.saveProfile();Game.updateHUD();Game.closeModal();}else showToast('Necesitas $24.000');">Pagar $24k</button></div>`);
    } else if (t.type === "gym") {
      const gym = GAME_CONFIG.economy.gym;
      const remCd = Math.ceil((gym.cooldownMs - (Date.now() - state.lastGymAt)) / 1000);
      if (remCd > 0) return showToast(`⏳ Gimnasio en enfriamiento (${remCd}s)`);
      if (state.player.strength >= gym.maxStrength) return showToast(`Fuerza máxima alcanzada (${gym.maxStrength})`);
      if (state.player.money < gym.cost) return showToast(`Necesitas ${fmtCOP(gym.cost)}`);
      if (state.player.energy < gym.energyCost) return showToast("Necesitas más energía para entrenar");
      state.player.money -= gym.cost;
      state.lastGymAt = Date.now();
      this.runTimedAction("work", "💪 Entrenando", 3000, () => {
        state.player.strength = Math.min(gym.maxStrength, state.player.strength + 1);
        state.player.energy = Math.max(0, state.player.energy - gym.energyCost);
        state.player.hp = Math.min(getMaxHP(), state.player.hp + 2);
        SoundFX.coin(); showToast(`💪 +1 Fuerza (${state.player.strength}/${gym.maxStrength})`);
        this.saveProfile(); this.updateHUD();
      });
    } else if (t.type === "workshop") {
      const v = GAME_CONFIG.economy.vehicles;
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🚗 Sedán</strong><small>${fmtCOP(v.carPrice)}</small></div><button class="action-btn" onclick="Game.buyCar(${v.carPrice}, 0x22c55e)">Comprar</button></div>
        <div class="action-item"><div><strong>🛡️ Tanque (Nv ${v.tankMinLevel}+)</strong><small>${fmtCOP(v.tankPrice)}</small></div><button class="action-btn danger" onclick="Game.buyTank()">Comprar</button></div>
        <div class="action-item"><div><strong>💸 Vender carro</strong><small>+${fmtCOP(v.carSellRefund)}</small></div><button class="action-btn danger" onclick="Game.sellMyCar()">Vender</button></div>
      `);
    } else if (t.type === "house") {
      const defaultProg = t.kind === "built_house" ? 100 : (t.kind === "bot_work" ? 10 : 0);
      const h = state.houses[t.id] || { progress: defaultProg, owner: null, level: 1, hp: 320, residents: [] };
      const lvl = Math.max(1, Math.min(3, Number(h.level || 1)));
      const cfg = GAME_CONFIG.economy.houses.levels[lvl];
      const isMine = h.owner === state.player.user;
      const isEnemy = h.owner && !isMine;
      if (t.kind === "bot_work" && h.progress < 100 && !h.owner) {
        this.openModal(t.label, `<button class="btn-primary" onclick="Game.workHouse('${t.id}')">🧱 Trabajar</button>`);
      } else if (!h.owner) {
        this.openModal(t.label, `<p>${fmtCOP(t.price)}</p><button class="btn-primary" onclick="Game.buyProperty('${t.id}', ${t.price})">💰 Comprar</button>`);
      } else if (isMine) {
        const nextCfg = GAME_CONFIG.economy.houses.levels[lvl + 1];
        this.openModal(`Mi Casa · Nv.${lvl} (${cfg.name})`, `
          <p style="font-size:12px;margin-bottom:6px;">HP Casa: <b>${h.hp ?? cfg.maxHp}/${cfg.maxHp}</b> · Defensa: ${Math.round(cfg.defense * 100)}%${cfg.roofTurret ? " · 🎯 Torreta activa" : ""}</p>
          <div class="action-item"><strong>🔒 Bóveda (${fmtCOP(state.player.vault?.money || 0)})</strong><div style="display:flex;gap:5px;"><button class="mini-btn" onclick="Game.vaultDeposit()">+25k</button><button class="mini-btn" onclick="Game.vaultWithdraw()">-25k</button></div></div>
          ${nextCfg ? `<button class="btn-primary" onclick="Game.upgradeHouse('${t.id}')">⬆️ Mejorar a Nv.${lvl + 1} (${fmtCOP(nextCfg.upgradeCost)})</button>` : ""}
          <button class="action-btn" onclick="Game.closeModal();Game.runTimedAction('sleep','😴 Durmiendo',3000,()=>{state.player.energy=100;Game.updateHUD();})">🛏️ Dormir gratis</button>
          <button class="action-btn danger" onclick="Game.sellHouseToState('${t.id}', ${t.price})">🏛️ Vender al Estado (65%)</button>
        `);
      } else if (isEnemy) {
        this.openModal(`Casa de @${h.owner} · Nv.${lvl}`, `
          <p style="font-size:12px;margin-bottom:8px;">HP: ${h.hp ?? cfg.maxHp}/${cfg.maxHp}</p>
          <button class="btn-primary" style="background:#ef4444;color:#fff;margin-bottom:6px;" onclick="Game.burnEnemyHouse('${t.id}','${h.owner}')">🔥 Quemar / Asediar Casa</button>
          <button class="action-btn" onclick="Game.repairHouseByGov('${t.id}')">🏛️ Reparar con Fondo Estatal (${fmtCOP(GAME_CONFIG.economy.houses.govRepairCost)})</button>
        `);
      }
    } else if (t.type === "car") {
      const enter = () => {
        state.inVehicle = t.ref; t.ref.parked = true; t.ref.driver = state.playerId;
        document.getElementById("btn-exit-car").classList.remove("hidden");
        document.getElementById("btn-store-car").classList.remove("hidden");
        document.getElementById("btn-honk").classList.remove("hidden");
        const carRot = t.ref.axis === "z" ? (t.ref.dir === 1 ? -Math.PI / 2 : Math.PI / 2) : (state.player.rotY - Math.PI / 2);
        NetSync.updateDrivenCar(t.ref.id, state.player.x, state.player.z, carRot, false);
        NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
      };
      if (t.ref.parked) { enter(); return; }
      this.openTimingMiniGame({
        title: "🧰 Forzando Cerradura", subtitle: "Detén en verde.", btnLabel: "🔓 ¡Forzar!",
        greenStart: 38, greenEnd: 62, speed: 2.6,
        onWin: () => { enter(); showToast("🚗 Carro robado en tiempo real"); },
        onLose: () => { this.setWanted(); SoundFX.alert(); showToast("🚨 ¡Alarma!"); }
      });
    } else if (t.type === "flag") {
      BridgeWarEngine.claimFlagByPlayer();
    }
  },
  buyCar(price, color) {
    if (state.player.ownedCar || state.player.garagedCar) return showToast("Solo puedes tener 1 carro.");
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price; state.player.ownedCar = { color, neon: false };
    document.getElementById("btn-spawn-car").classList.remove("hidden");
    SoundFX.coin(); this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  buyTank() {
    const v = GAME_CONFIG.economy.vehicles;
    if (state.player.level < v.tankMinLevel) return showToast(`Necesitas Nivel ${v.tankMinLevel}+ para el tanque`);
    if (state.player.ownedTank) return showToast("Ya tienes un tanque");
    if (state.player.money < v.tankPrice) return showToast(`Necesitas ${fmtCOP(v.tankPrice)}`);
    state.player.money -= v.tankPrice;
    state.player.ownedTank = { boughtAt: serverNow() };
    document.getElementById("btn-toggle-tank")?.classList.remove("hidden");
    SoundFX.coin(); showToast("🛡️ ¡Tanque de guerra comprado!");
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  triggerDeath(cause = "hospital") {
    Game.stopHonkHold();
    state.dead = true; state.deathCause = cause;
    const lostMoney = Math.round(state.player.money * (cause === "jail" ? 0.35 : 0.22));
    state.player.money = Math.max(0, state.player.money - lostMoney);
    NetSync.addGovFunds(state.player.x < 0 ? "pueblo" : "orden", lostMoney);
    showToast(cause === "jail" ? `🚔 Multa y fondo estatal: -${fmtCOP(lostMoney)} (bóveda a salvo)` : `🏥 Gastos médicos: -${fmtCOP(lostMoney)} (bóveda a salvo)`);
    document.getElementById("death-title").textContent = cause === "jail" ? "🚔 CAPTURADO" : "💀 INCONSCIENTE";
    document.getElementById("death-screen").classList.remove("hidden");
  },
  respawnAfterDown() {
    const wasJail = state.deathCause === "jail";
    state.dead = false; state.copHits = 0; state.player.inTank = false; state.player.hp = getMaxHP();
    state.player.hunger = Math.max(50, state.player.hunger);
    state.player.thirst = Math.max(50, state.player.thirst);
    state.player.energy = Math.max(50, state.player.energy);
    state.player.wantedUntil = 0; state.player.hiddenUntil = 0;
    if (wasJail) { state.player.x = state.player.faction === "pueblo" ? -47 : 47; state.player.z = -6.5; }
    else { state.player.x = state.player.faction === "pueblo" ? -89 : 89; state.player.z = 11; }
    document.getElementById("death-screen").classList.add("hidden");
    this.updateWeaponButton();
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    this.saveProfile(); this.updateHUD();
  },
  updateWarBoard() {
    const el = document.getElementById("hud-war-board");
    if (!el) return;
    const gameHours = getGameClock().totalGameHours;
    if (state.war.active) {
      const idleLeft = Math.max(0, GAME_CONFIG.warIdleEndGameHours - (gameHours - (state.war.lastAttackGameHours || gameHours)));
      const lockTxt = state.war.flagLockedByPlayer ? " 🔒" : "";
      el.textContent = `⚔️ GUERRA ACTIVA · Tregua en ${idleLeft.toFixed(1)}h · 🚩 ${state.bridgeFlag.toUpperCase()}${lockTxt}`;
    } else {
      const nextIn = Math.max(0, GAME_CONFIG.warCycleGameHours - (gameHours % GAME_CONFIG.warCycleGameHours));
      el.textContent = `🕊️ Próxima guerra: ${nextIn.toFixed(1)}h · 🚩 ${state.bridgeFlag.toUpperCase()}`;
    }
  },
  updateHUD() {
    const p = state.player;
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-money").textContent = fmtCOP(p.money);
    document.getElementById("hud-level").textContent = p.level;
    document.getElementById("hud-zone").textContent = "📍 " + this.getSectorLabel();
    document.getElementById("hud-wanted").classList.toggle("hidden", state.war.active || serverNow() > (p.wantedUntil || 0));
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
    this.updateWarBoard();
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

const _labelNodes = { places: new Map(), players: new Map(), bubbles: new Map() };
function _syncTagNode(map, key, className, text, sp, animateOnce = false) {
  let el = map.get(key);
  if (!sp) { if (el && el.parentNode) el.parentNode.removeChild(el); map.delete(key); return; }
  if (!el) { el = document.createElement("div"); el.className = className; if (animateOnce) el.classList.add("bubble-enter"); document.getElementById("labels-layer").appendChild(el); map.set(key, el); }
  if (el.textContent !== text) el.textContent = text;
  el.style.left = `${sp.x}px`; el.style.top = `${sp.y}px`;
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
      const key = "p_" + (p.id || idx); activePlaces.add(key);
      _syncTagNode(_labelNodes.places, key, "place-tag", `${p.emoji || ""} ${p.label}`, proj(px, 4.2, pz));
    }
  });
  World3D.policeBots.forEach((pb, i) => {
    if (pb.dead) return;
    if (Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) < 28) {
      const key = "pb_" + (pb.id || i); activePlaces.add(key);
      _syncTagNode(_labelNodes.places, key, "place-tag", pb.label || "👮 Policía", proj(pb.mesh.position.x, 3.6, pb.mesh.position.z));
    }
  });
  World3D.armyBots.forEach((ab, i) => {
    if (ab.dead) return;
    if (Math.hypot(ab.mesh.position.x - state.player.x, ab.mesh.position.z - state.player.z) < 30) {
      const key = "ab_" + i; activePlaces.add(key);
      _syncTagNode(_labelNodes.places, key, "place-tag", ab.label, proj(ab.mesh.position.x, 3.6, ab.mesh.position.z));
    }
  });
  for (const [key, el] of _labelNodes.places.entries()) { if (!activePlaces.has(key)) { el.remove(); _labelNodes.places.delete(key); } }

  const activePlayers = new Set(), activeBubbles = new Set();
  const myB = state.chatBubbles[state.playerId];
  if (myB && now - myB.ts < 8000) { const bKey = state.playerId + "_" + myB.ts; activeBubbles.add(bKey); _syncTagNode(_labelNodes.bubbles, bKey, "chat-bubble", myB.text, proj(state.player.x, 4.1, state.player.z), true); }
  Object.entries(state.otherPlayers).forEach(([id, op]) => {
    if (op.hid) return;
    const m = World3D.otherMeshes[id]; const ox = m ? m.position.x : op.x, oz = m ? m.position.z : op.z;
    activePlayers.add(id); _syncTagNode(_labelNodes.players, id, "name-tag", `${op.name} ${op.verified ? "✓" : ""}`, proj(ox, 3.4, oz));
    const ob = state.chatBubbles[id];
    if (ob && now - ob.ts < 8000) { const bKey = id + "_" + ob.ts; activeBubbles.add(bKey); _syncTagNode(_labelNodes.bubbles, bKey, "chat-bubble", ob.text, proj(ox, 4.3, oz), true); }
  });
  for (const [key, el] of _labelNodes.players.entries()) { if (!activePlayers.has(key)) { el.remove(); _labelNodes.players.delete(key); } }
  for (const [key, el] of _labelNodes.bubbles.entries()) { if (!activeBubbles.has(key)) { el.remove(); _labelNodes.bubbles.delete(key); } }
}

let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  if (!state.started || state.dead) return;
  const target = state.player.inTank && World3D.myTankMesh ? World3D.myTankMesh : (state.inVehicle ? state.inVehicle.mesh : World3D.playerMesh);
  if (!World3D.renderer || !target) return;

  const sNow = serverNow();
  const clk = getGameClock();
  const totalGameHours = clk.totalGameHours;
  state.dayIndex = clk.dayIndex;
  state.dayTime = clk.dayTime;
  const isDay = state.dayTime >= 0.25 && state.dayTime < 0.78;
  const periodKey = `${state.dayIndex}_${isDay ? "D" : "N"}`;

  if (state.isHost) {
    if (!state.war.active && state.dayIndex > 0 && state.dayIndex !== state.war.lastTriggeredDay) {
      NetSync.saveWar({
        ...state.war,
        active: true,
        lastTriggeredDay: state.dayIndex,
        startedAtGameHours: totalGameHours,
        lastAttackGameHours: totalGameHours,
        bridgeBreachedBy: null,
        flagLockedByPlayer: null,
        winnerFaction: null
      });
      NetSync.publishPost({ author: "Sistema", faction: "libre", type: "alert", scope: "global", text: "⚔️ ¡Comenzó la guerra periódica por el puente y la bandera!" });
    } else if (state.war.active && totalGameHours - (state.war.lastAttackGameHours || totalGameHours) >= GAME_CONFIG.warIdleEndGameHours) {
      const winner = state.war.winnerFaction || state.bridgeFlag || "libre";
      NetSync.saveWar({ ...state.war, active: false, bridgeBreachedBy: null, flagLockedByPlayer: null });
      NetSync.publishPost({ author: "Sistema", faction: "libre", type: "alert", scope: "global", text: `🕊️ ¡Tregua en el puente! Ganador: ${winner.toUpperCase()}.` });
    }
  }

  if (periodKey !== state.lastPeriodKey) {
    state.lastPeriodKey = periodKey;
    const weatherSeed = (state.dayIndex * 7 + (isDay ? 1 : 3)) % 10;
    state.isRaining = weatherSeed >= 7;
    World3D.hidingSpots.forEach(sp => { sp.mesh.visible = state.hidingSpotsUsed[sp.id] !== periodKey; });
    if (state.dayIndex > state.lastTaxGameDay) {
      state.lastTaxGameDay = state.dayIndex;
      const myHouseId = getMyOwnedHouseId();
      if (myHouseId) {
        const h = state.houses[myHouseId] || {};
        const tax = Math.round((h.level || 1) * 4500);
        if (state.player.money >= tax) {
          state.player.money -= tax;
          NetSync.addGovFunds(state.player.x < 0 ? "pueblo" : "orden", tax);
          showToast(`🏛️ Impuesto predial pagado: -${fmtCOP(tax)}`);
        }
      }
    }
  }

  if (World3D.rainSystem) {
    World3D.rainSystem.visible = state.isRaining;
    if (state.isRaining) {
      const pos = World3D.rainSystem.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - 24 * dt;
        if (y < 0) y = 26;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;
      World3D.rainSystem.position.set(state.player.x, 0, state.player.z);
    }
  }

  const sky = new THREE.Color(isDay ? (state.isRaining ? 0x64748b : 0x87ceeb) : 0x0b1120);
  World3D.scene.background.lerp(sky, 0.04); World3D.scene.fog.color.copy(World3D.scene.background);
  World3D.sunLight.intensity = isDay ? (state.isRaining ? 0.55 : 1.0) : 0.22;
  World3D.hemiLight.intensity = isDay ? 0.78 : 0.34;
  World3D.streetLights.forEach(sl => { sl.bulbMat.color.setHex(isDay ? 0x64748b : 0xfef08a); sl.haloMat.opacity = isDay ? 0 : 0.32; });
  World3D.windowLights.forEach(wm => wm.color.setHex(isDay ? 0x334155 : 0xfde047));

  if (state.energyCrashAt && sNow >= state.energyCrashAt) {
    state.energyCrashAt = 0;
    const ed = GAME_CONFIG.economy.energyDrink;
    state.player.thirst = Math.max(0, state.player.thirst - ed.crashThirst);
    state.player.energy = Math.max(0, state.player.energy - ed.crashEnergyDrain);
    showToast("😵 Bajón del energizante: te dio sed y cansancio");
  }

  const isHidden = sNow < (state.player.hiddenUntil || 0);
  if (isHidden) {
    state.player.wantedUntil = 0;
    state.wantedCity = null;
  } else if (state._wasHidden) {
    showToast("👁️ Saliste del escondite: ya eres visible");
  }
  state._wasHidden = isHidden;
  World3D.setHumanoidOpacity(World3D.playerMesh, isHidden ? 0.35 : 1.0);

  if (!state.war.active && sNow < (state.player.wantedUntil || 0)) {
    const elapsedGame = totalGameHours - (state.wantedStartGameTime || totalGameHours);
    if (elapsedGame >= GAME_CONFIG.policeGiveUpGameHours) {
      state.player.wantedUntil = 0; state.wantedCity = null;
      showToast("🕊️ La policía perdió tu rastro");
    }
  }

  state.trafficPhase += dt * 0.45;
  const phaseMod = state.trafficPhase % 4;
  const horizRed = phaseMod >= 2;
  const vertRed = !horizRed;
  World3D.trafficLights.forEach(tl => {
    if (!tl.bulbs || tl.bulbs.length < 4) return;
    tl.bulbs[0].material = horizRed ? World3D.trafficMats.red : World3D.trafficMats.green;
    tl.bulbs[1].material = horizRed ? World3D.trafficMats.green : World3D.trafficMats.red;
    tl.bulbs[2].material = horizRed ? World3D.trafficMats.red : World3D.trafficMats.green;
    tl.bulbs[3].material = horizRed ? World3D.trafficMats.green : World3D.trafficMats.red;
  });

  if (state.war.active && state.isHost) {
    BridgeWarEngine.update(dt, totalGameHours);
  }

  const boostMult = sNow < (state.energyBoostUntil || 0) ? GAME_CONFIG.economy.energyDrink.boostSpeedMult : 1.0;
  let moveX = joy.x, moveZ = joy.y;
  const mag = Math.hypot(moveX, moveZ);
  if (mag > 0.08 && !state.busyAction) {
    const yaw = Math.atan2(moveX, moveZ) + World3D.camYawOffset;
    const isTank = state.player.inTank;
    const spd = (isTank ? GAME_CONFIG.tankSpeed : state.inVehicle ? GAME_CONFIG.carSpeed : (state.sprinting && state.player.energy > 5 ? GAME_CONFIG.sprintSpeed : GAME_CONFIG.walkSpeed)) * boostMult;
    const nx = state.player.x + Math.sin(yaw) * spd * dt, nz = state.player.z + Math.cos(yaw) * spd * dt;
    const canCross = isTank || !!state.inVehicle || World3D.canMoveTo(nx, nz, isTank ? 2.4 : 0.75);
    if (canCross) { state.player.x = nx; state.player.z = nz; }
    state.player.rotY = yaw;
    if (state.sprinting && !state.inVehicle && !isTank) state.player.energy = Math.max(0, state.player.energy - 5 * dt);
    if (isTank && now - Game.lastTankRamCd > 650) {
      const ramDmg = getTankRamDamage(state.player.level);
      World3D.policeCars.forEach(pc => {
        if (!pc.dead && Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z) < 5.5) {
          pc.hp -= ramDmg; Game.lastTankRamCd = now;
          if (pc.hp <= 0) { pc.dead = true; pc.respawnAt = sNow + 12000; pc.mesh.visible = false; state.player.money += 16000; showToast("🛡️ ¡Patrulla embestida!"); }
        }
      });
    }
    if (state.inVehicle && state.inVehicle.id && !state.inVehicle.owned) {
      NetSync.updateDrivenCar(state.inVehicle.id, state.player.x, state.player.z, state.player.rotY - Math.PI / 2, false);
    }
  }

  const curSide = state.player.x < -12 ? "pueblo" : state.player.x > 12 ? "orden" : null;
  if (curSide && state.lastTollCrossedSide && curSide !== state.lastTollCrossedSide && !state.war.active && !state.player.inTank) {
    if (state.player.money >= GAME_CONFIG.tollCost) {
      state.player.money -= GAME_CONFIG.tollCost;
      NetSync.addGovFunds(curSide, GAME_CONFIG.tollCost);
      showToast(`🌉 Peaje del puente: -${fmtCOP(GAME_CONFIG.tollCost)}`);
    }
  }
  if (curSide) state.lastTollCrossedSide = curSide;

  state.attackAnimTime = Math.max(0, state.attackAnimTime - dt);
  const atkAnim = Math.min(1, state.attackAnimTime * 3.8);

  if (state.player.inTank && World3D.myTankMesh) {
    World3D.myTankMesh.position.set(state.player.x, 0, state.player.z);
    World3D.myTankMesh.rotation.y = state.player.rotY - Math.PI / 2;
    World3D.playerMesh.visible = false;
    if (state.myCarMesh) state.myCarMesh.visible = false;
  } else if (state.inVehicle) {
    state.inVehicle.mesh.visible = true;
    state.inVehicle.mesh.position.set(state.player.x, 0, state.player.z);
    state.inVehicle.mesh.rotation.y = state.player.rotY - Math.PI / 2;
    World3D.playerMesh.visible = false;
    if (World3D.myTankMesh) World3D.myTankMesh.visible = false;
  } else {
    World3D.playerMesh.visible = true;
    World3D.playerMesh.position.set(state.player.x, 0, state.player.z);
    World3D.playerMesh.rotation.y = state.player.rotY;
    if (World3D.myTankMesh) World3D.myTankMesh.visible = false;
    if (World3D.speakerMesh) World3D.speakerMesh.visible = !!(state.radioOn && (state.player.bag.parlante || 0) > 0);
    World3D.animateHumanoid(World3D.playerMesh, mag > 0.08 ? 8.5 : 0, dt, state.busyAction, !!(state.radioOn && (state.player.bag.parlante || 0) > 0), atkAnim, state.attackMode);
  }

  if (World3D.petDogMesh) {
    const dx = state.player.x - World3D.petDogMesh.position.x, dz = state.player.z - World3D.petDogMesh.position.z, dist = Math.hypot(dx, dz);
    if (dist > 3.2) {
      World3D.petDogMesh.position.x += (dx / dist) * 11 * dt;
      World3D.petDogMesh.position.z += (dz / dist) * 11 * dt;
      World3D.petDogMesh.rotation.y = Math.atan2(dx, dz);
    }
    World3D.animateAnimal(World3D.petDogMesh, dist > 3.2, dt);
  }

  if (state.tiedCow && !state.tiedCow.dead && state.tiedCow.mesh) {
    const cm = state.tiedCow.mesh;
    const dx = state.player.x - cm.position.x, dz = state.player.z - cm.position.z, dist = Math.hypot(dx, dz);
    const moving = dist > 3.0;
    if (moving) {
      const followSpd = Math.min(9.5, (dist - 2.3) * 3.0);
      cm.position.x += (dx / dist) * followSpd * dt;
      cm.position.z += (dz / dist) * followSpd * dt;
      cm.rotation.y = Math.atan2(dx, dz);
    }
    World3D.animateAnimal(cm, moving, dt);
  }

  const isNearCross = (x, z) => {
    const nearX = [-152, -110, -68, -26, 26, 68, 110, 152].some(ix => Math.abs(x - ix) < 11);
    const nearZ = [-138, -92, -46, 0, 46, 92, 138].some(iz => Math.abs(z - iz) < 10);
    return nearX && nearZ;
  };
  World3D.traffic.forEach(c => {
    if (c.parked || c.driver || c.saved) return;
    if (c.axis === "z") {
      if (isNearCross(c.mesh.position.x, c.mesh.position.z) && vertRed) return;
      c.mesh.position.z += c.dir * c.speed * dt;
      if (c.mesh.position.z > 142) c.mesh.position.z = -142;
      if (c.mesh.position.z < -142) c.mesh.position.z = 142;
    } else {
      if (isNearCross(c.mesh.position.x, c.mesh.position.z) && horizRed) return;
      c.mesh.position.x += c.dir * c.speed * dt;
      if (c.mesh.position.x > 152) c.mesh.position.x = -152;
      if (c.mesh.position.x < -152) c.mesh.position.x = 152;
    }
  });

  const isWanted = !state.war.active && !isHidden && sNow < (state.player.wantedUntil || 0);
  let nearestCopDist = 999;
  World3D.policeCars.forEach(pc => {
    if (pc.dead) { if (sNow >= pc.respawnAt) { pc.dead = false; pc.hp = 350; pc.mesh.visible = true; } return; }
    const distP = Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z);
    if (isWanted && pc.city === state.wantedCity && distP < 75) {
      nearestCopDist = Math.min(nearestCopDist, distP);
      const dx = state.player.x - pc.mesh.position.x, dz = state.player.z - pc.mesh.position.z, d = Math.hypot(dx, dz) || 1;
      pc.mesh.position.x += (dx / d) * 16.5 * dt;
      pc.mesh.position.z += (dz / d) * 16.5 * dt;
      pc.mesh.rotation.y = Math.atan2(dx, dz) - Math.PI / 2;
      if (state.isHost && distP < 6.5 && now - Game.lastCopChaseHit > 1400) {
        Game.lastCopChaseHit = now;
        state.player.hp = Math.max(0, state.player.hp - 12);
        SoundFX.hit(1);
        if (state.player.hp <= 0) Game.triggerDeath("jail");
      }
    } else if (!state.war.active) {
      pc.mesh.position.x += pc.dir * 12 * dt;
      pc.mesh.position.z += (pc.homeZ - pc.mesh.position.z) * Math.min(1, dt * 3);
      pc.mesh.rotation.y = pc.dir === 1 ? 0 : Math.PI;
      if (pc.mesh.position.x > pc.maxX) pc.dir = -1;
      if (pc.mesh.position.x < pc.minX) pc.dir = 1;
    }
  });

  World3D.policeBots.forEach(pb => {
    if (pb.dead) { if (!state.war.active && sNow >= pb.respawnAt) { pb.dead = false; pb.hp = 220; pb.mesh.visible = true; } return; }
    const distP = Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z);
    if (isWanted && pb.city === state.wantedCity && distP < 42) {
      nearestCopDist = Math.min(nearestCopDist, distP);
      const dx = state.player.x - pb.mesh.position.x, dz = state.player.z - pb.mesh.position.z, d = Math.hypot(dx, dz) || 1;
      if (distP > 4.5) {
        pb.mesh.position.x += (dx / d) * 8.2 * dt;
        pb.mesh.position.z += (dz / d) * 8.2 * dt;
        World3D.animateHumanoid(pb.mesh, 8.2, dt, null, false, 0, "gun");
      }
      pb.mesh.rotation.y = Math.atan2(dx, dz);
      if (distP < 18 && now - (pb.hitCd || 0) > 1300) {
        pb.hitCd = now;
        World3D.animateHumanoid(pb.mesh, 0, dt, null, false, 1, "gun");
        World3D.spawnTracer(pb.mesh.position.x, pb.mesh.position.z, pb.mesh.rotation.y, false);
        SoundFX.shot(SoundFX.volForDist(distP, 45) * 0.7);
        if (state.isHost) {
          state.player.hp = Math.max(0, state.player.hp - 10);
          if (state.player.hp <= 0) Game.triggerDeath("jail");
        }
      }
    }
  });

  World3D.cows.forEach(c => {
    if (c.dead) { if (sNow >= c.respawnAt) { c.dead = false; c.hp = 75; c.mesh.visible = true; } return; }
    if (!c.tied && !c.busy) {
      c.mesh.position.x += c.dir * 1.4 * dt;
      if (Math.abs(c.mesh.position.x - c.homeX) > 6) c.dir *= -1;
      World3D.animateAnimal(c.mesh, true, dt);
    }
  });
  World3D.forestAnimals.forEach(a => {
    if (a.dead) { if (sNow >= a.respawnAt) { a.dead = false; a.hp = 55; a.mesh.visible = true; } return; }
    a.mesh.position.x += a.dir * 2.1 * dt;
    if (Math.abs(a.mesh.position.x - a.homeX) > 10) a.dir *= -1;
    a.mesh.rotation.y = a.dir === 1 ? 0 : Math.PI;
    World3D.animateAnimal(a.mesh, true, dt);
  });
  World3D.bulls.forEach(b => {
    if (b.dead) { if (sNow >= b.respawnAt) { b.dead = false; b.hp = 90; b.mesh.visible = true; } return; }
    const distP = Math.hypot(b.mesh.position.x - state.player.x, b.mesh.position.z - state.player.z);
    if (!isHidden && (sNow < (b.angryUntil || 0) || sNow < state.bullsAngryUntil) && distP < 34) {
      const dx = state.player.x - b.mesh.position.x, dz = state.player.z - b.mesh.position.z, d = Math.hypot(dx, dz) || 1;
      b.mesh.position.x += (dx / d) * 10.2 * dt; b.mesh.position.z += (dz / d) * 10.2 * dt; b.mesh.rotation.y = Math.atan2(dx, dz);
      World3D.animateAnimal(b.mesh, true, dt);
      if (distP < 2.6 && now - b.hitCd > 1200) { b.hitCd = now; state.player.hp = Math.max(0, state.player.hp - 18); SoundFX.hit(1); if (state.player.hp <= 0) Game.triggerDeath("hospital"); }
    }
  });

  if (now - Game.lastTurretShot > GAME_CONFIG.economy.houses.turretCooldownMs) {
    Object.entries(state.houses || {}).forEach(([hid, h]) => {
      if (!h || Number(h.level || 1) < 3 || !h.owner) return;
      const parts = World3D.houseMeshes[hid];
      if (!parts || !parts.roofTurret) return;
      const bld = World3D.mapBuildings.find(b => b.id === hid);
      if (!bld) return;
      const ownerFaction = (state.allUsers?.[h.owner]?.profile?.faction) || (bld.x < 0 ? "pueblo" : "orden");
      if (ownerFaction === state.player.faction || isHidden) return;
      const d = Math.hypot(state.player.x - bld.x, state.player.z - bld.z);
      if (d <= GAME_CONFIG.economy.houses.turretRange) {
        Game.lastTurretShot = now;
        const yaw = Math.atan2(state.player.x - bld.x, state.player.z - bld.z);
        parts.roofTurret.rotation.y = yaw;
        World3D.spawnTracer(bld.x, bld.z, yaw, false);
        SoundFX.shot(SoundFX.volForDist(d, 45) * 0.6);
        state.player.hp = Math.max(0, state.player.hp - GAME_CONFIG.economy.houses.turretDamage);
        if (state.player.hp <= 0) Game.triggerDeath("hospital");
      }
    });
  }

  for (let i = World3D.tracers.length - 1; i >= 0; i--) {
    const tr = World3D.tracers[i]; tr.life -= dt;
    if (tr.life <= 0) { World3D.scene.remove(tr.mesh); World3D.tracers.splice(i, 1); }
  }

  World3D.interpolateOtherPlayers(dt);
  applyRemoteEntities(dt);

  if (now - Game.lastAmbientSfx > 240) {
    Game.lastAmbientSfx = now;
    const sirenVol = isWanted ? SoundFX.volForDist(Math.min(nearestCopDist, 26), 55) : 0;
    SoundFX.tickSiren(sirenVol);

    let bestRadio = null, bestVol = 0;
    if (state.radioOn && (state.player.bag.parlante || 0) > 0) { bestRadio = { st: state.radioStation, start: state.radioSyncStart }; bestVol = 1; }
    Object.values(state.otherPlayers).forEach(op => {
      if (!op.spk) return;
      const d = Math.hypot(op.x - state.player.x, op.z - state.player.z);
      const v = SoundFX.volForDist(d, 34);
      if (v > bestVol) { bestVol = v; bestRadio = { st: op.rst || 0, start: op.rStart || 0 }; }
    });
    if (bestRadio && bestVol > 0.03) SoundFX.tickRadio(bestRadio.st, bestVol, bestRadio.start);
    else SoundFX.tickRadio(0, 0);
  }

  const camDist = state.camMode === 1 ? 22 : state.camMode === 2 ? 7 : 13, camH = state.camMode === 1 ? 18 : state.camMode === 2 ? 3.2 : 7.5;
  const yaw = state.player.rotY + World3D.camYawOffset;
  let shakeX = 0, shakeY = 0;
  if (state.shakeTime > 0) { state.shakeTime = Math.max(0, state.shakeTime - dt); shakeX = (Math.random() - 0.5) * 0.6; shakeY = (Math.random() - 0.5) * 0.6; }
  World3D.camera.position.lerp(new THREE.Vector3(state.player.x - Math.sin(yaw) * camDist + shakeX, camH + shakeY, state.player.z - Math.cos(yaw) * camDist), 0.14);
  World3D.camera.lookAt(state.player.x + Math.sin(yaw) * 4, 2.0, state.player.z + Math.cos(yaw) * 4);
  World3D.renderer.render(World3D.scene, World3D.camera);

  let best = null, bestD = 999;
  if (state.worldEvent && World3D.eventCrateMesh) {
    const d = Math.hypot(state.worldEvent.x - state.player.x, state.worldEvent.z - state.player.z);
    if (d < 8) { best = { type: "event_crate", label: "Botín Blindado", emoji: "💰" }; bestD = d; }
  }
  World3D.places.forEach(p => {
    if (p.spotRef && !p.spotRef.mesh.visible) return;
    if (p.dogRef && p.dogRef.tamed) return;
    const px = p.cowRef ? p.cowRef.mesh.position.x : p.dogRef ? p.dogRef.mesh.position.x : p.x;
    const pz = p.cowRef ? p.cowRef.mesh.position.z : p.dogRef ? p.dogRef.mesh.position.z : p.z;
    const d = Math.hypot(px - state.player.x, pz - state.player.z);
    if (d < p.radius && d < bestD) { best = p; bestD = d; }
  });
  World3D.traffic.forEach(c => {
    if (c.saved) return;
    const d = Math.hypot(c.mesh.position.x - state.player.x, c.mesh.position.z - state.player.z);
    if (d < 5.2 && d < bestD) { best = { type: "car", label: c.parked ? "Subir" : "Robar Carro", emoji: "🚗", ref: c }; bestD = d; }
  });
  state.nearbyTarget = best;
  const iBtn = document.getElementById("btn-interact");
  if (best) { iBtn.classList.remove("hidden"); iBtn.textContent = `${best.emoji} ${best.label.split(" ")[0]}`; } else iBtn.classList.add("hidden");

  if (now - Game.lastLabels > 55) { Game.lastLabels = now; updateLabels(); drawMiniMap(); }
  if (now - Game.lastNet > 250) { Game.lastNet = now; NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY); }
  if (state.isHost && now - Game.lastHostPush > 250) { Game.lastHostPush = now; NetSync.pushEntities(); }
  if (state.isHost && now - Game.lastEventCheck > 45000) { Game.lastEventCheck = now; if (!state.worldEvent && Math.random() < 0.35) NetSync.spawnWorldEvent(); }
  if (now - Game.lastSave > 15000) { Game.lastSave = now; Game.saveProfile(); Game.updateHUD(); }
}

window.addEventListener("DOMContentLoaded", () => {
  setupControls(); NetSync.init();
  const lastUser = localStorage.getItem("db_last_session");
  if (lastUser) document.getElementById("auth-user").value = lastUser;
  requestAnimationFrame(animate);
});
