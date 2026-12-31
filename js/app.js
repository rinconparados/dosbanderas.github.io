/* APLICACIÓN PRINCIPAL: AUTH, MANDO DESACOPLADO DE CÁMARA, POLICÍA POR FRONTERA, SOLDADOS 450 HP, GUERRA, TAXIS, GANADERÍA Y GPS */
alert("✅ Script v3");

const AuthUI = {
  mode: "login", gender: "hombre", faction: "pueblo", submitting: false,
  switchTab(m) {
    this.mode = m;
    document.getElementById("tab-login").classList.toggle("active", m === "login");
    document.getElementById("tab-register").classList.toggle("active", m === "register");
    document.getElementById("tab-login").setAttribute("aria-selected", String(m === "login"));
    document.getElementById("tab-register").setAttribute("aria-selected", String(m === "register"));
    document.getElementById("register-fields").classList.toggle("hidden", m !== "register");
    document.getElementById("auth-submit").innerHTML = m === "login" ? 'Iniciar sesión <span aria-hidden="true">→</span>' : 'Crear cuenta <span aria-hidden="true">→</span>';
    document.getElementById("auth-error").classList.add("hidden");
  },
  selectGender(g) {
    this.gender = g;
    document.querySelectorAll(".gender-btn").forEach(b => {
      const selected = b.dataset.gender === g;
      b.classList.toggle("selected", selected);
      b.setAttribute("aria-pressed", String(selected));
    });
  },
  selectFaction(f) {
    this.faction = f;
    document.querySelectorAll(".faction-btn").forEach(b => {
      const selected = b.dataset.faction === f;
      b.classList.toggle("selected", selected);
      b.setAttribute("aria-pressed", String(selected));
    });
  },
  showError(msg) { const el = document.getElementById("auth-error"); el.textContent = msg; el.classList.remove("hidden"); },
  async submit() {
    if (this.submitting) return;
    const mode = this.mode;
    const button = document.getElementById("auth-submit");
    const tabs = [document.getElementById("tab-login"), document.getElementById("tab-register")];
    this.submitting = true;
    button.disabled = true;
    tabs.forEach(tab => { tab.disabled = true; });
    button.textContent = mode === "login" ? "Conectando..." : "Creando cuenta...";
    document.getElementById("auth-error").classList.add("hidden");

    try {
      const u = cleanUser(document.getElementById("auth-user").value);
      const p = document.getElementById("auth-pass").value;
      const remember = document.getElementById("auth-remember").checked;
      if (u.length < 3 || p.length < 4) {
        this.showError("Usuario mín. 3 letras y contraseña mín. 4.");
        return;
      }

      NetSync.init();
      if (!NetSync.enabled || !NetSync.db) {
        this.showError("No hay conexión con el servidor. Revisa tu conexión e inténtalo de nuevo.");
        return;
      }
      const passHash = await hashPass(p);

      if (mode === "register") {
        const name = (document.getElementById("auth-name").value || u).trim().slice(0, 24);
        const profile = {
          user: u, name, gender: this.gender, faction: this.faction,
          verified: false, isPolice: false, hp: 100, hunger: 100, thirst: 100, energy: 100,
          strength: 10, level: 1, xp: 0, power: 0, money: 25000,
          bag: { pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, carne: 0, hueso: 1, botiquin: 1, ganzua: 1, balde: 0, baldeAgua: 0, baldeLeche: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0, parlante: 0, pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0, municionPesada: 0, antorcha: 0, explosivo: 0 },
          vault: { money: 0, items: {} },
          hasDog: false, equippedWeapon: null, rodUses: 0, ownedCar: null, garagedCar: null, stolenCar: null, ownedTank: null, inTank: false,
          children: [], contacts: [], wantedUntil: 0, hiddenUntil: 0,
          x: this.faction === "orden" ? 36 : -36, z: 0, rotY: this.faction === "orden" ? -Math.PI / 2 : Math.PI / 2
        };
        const result = await NetSync.db.ref("users/" + u).transaction(current => {
          if (current !== null) return;
          return { passHash, profile };
        });
        if (!result.committed) {
          this.showError("Ese usuario ya existe.");
          return;
        }
        this.rememberUser(remember, u);
        Game.start(profile);
      } else {
        const snap = await NetSync.db.ref("users/" + u).once("value");
        if (!snap.exists()) {
          this.showError("Usuario no encontrado.");
          return;
        }
        const data = snap.val();
        if (data.passHash !== passHash) {
          this.showError("Contraseña incorrecta.");
          return;
        }
        const profile = data.profile || { user: u, name: u, faction: "pueblo", money: 25000 };
        this.rememberUser(remember, u);
        Game.start(profile);
      }
    } catch (err) {
      console.error("No se pudo completar el acceso:", err);
      this.showError(err?.message || "No se pudo completar el acceso. Revisa tu conexión e inténtalo de nuevo.");
    } finally {
      this.submitting = false;
      button.disabled = false;
      tabs.forEach(tab => { tab.disabled = false; });
      if (!state.started) button.innerHTML = this.mode === "login" ? 'Iniciar sesión <span aria-hidden="true">→</span>' : 'Crear cuenta <span aria-hidden="true">→</span>';
    }
  },
  rememberUser(remember, user) {
    if (remember) localStorage.setItem("db_session_user", user);
    else localStorage.removeItem("db_session_user");
  }
};

const BridgeWarEngine = {
  update(dt) {
    if (!state.started || !state.isHost || !window.World3D) return;
    const now = serverNow();
    const clock = getGameClock();
    const armyCap = GAME_CONFIG.armyMaxHp || 450;

    if (!state.war.active) {
      const currentDay = Math.max(1, clock.dayIndex);
      if (currentDay > (state.war.lastTriggeredDay || 0) && clock.dayTime < 0.08) {
        this.startWar("auto", "pueblo", clock.totalGameHours, currentDay);
      }
    } else {
      const idleHours = clock.totalGameHours - (state.war.lastAttackGameHours || state.war.startedAtGameHours || clock.totalGameHours);
      if (idleHours >= (GAME_CONFIG.warIdleEndGameHours || 1.0)) {
        this.finishWar(state.bridgeFlag === "libre" ? (state.war.attackerFaction || "pueblo") : state.bridgeFlag, "sin ataques por 1h del juego");
        return;
      }
    }

    const pBots = World3D.armyBots.filter(a => a.faction === "pueblo");
    const oBots = World3D.armyBots.filter(a => a.faction === "orden");
    const pAlive = pBots.filter(a => !a.dead).length;
    const oAlive = oBots.filter(a => !a.dead).length;

    World3D.armyBots.forEach(a => {
      if (a.dead) {
        if (now >= a.respawnAt) {
          a.dead = false;
          a.hp = armyCap;
          a.lastCombatAt = 0;
          a.mesh.visible = true;
          a.mesh.position.set(a.homeX, 0, a.homeZ);
          NetSync.updateEntityDamage("armyBots", a.id, a.hp, false);
        }
        return;
      }

      if (!state.war.active) {
        a.mesh.position.x += (a.homeX - a.mesh.position.x) * Math.min(1, dt * 4);
        a.mesh.position.z += (a.homeZ - a.mesh.position.z) * Math.min(1, dt * 4);
        a.mesh.rotation.y = a.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2;
        if (a.hp < armyCap && now - (a.lastCombatAt || 0) >= (GAME_CONFIG.armyRegenDelayMs || 7000)) {
          a.hp = Math.min(armyCap, a.hp + (GAME_CONFIG.armyRegenPerSec || 10) * dt);
        }
        return;
      }

      const rivals = a.faction === "pueblo" ? oBots.filter(r => !r.dead) : pBots.filter(r => !r.dead);
      let target = null, bestD = 90;
      rivals.forEach(r => {
        const d = Math.hypot(r.mesh.position.x - a.mesh.position.x, r.mesh.position.z - a.mesh.position.z);
        if (d < bestD) { bestD = d; target = r; }
      });

      if (target) {
        a.lastCombatAt = now;
        const dx = target.mesh.position.x - a.mesh.position.x;
        const dz = target.mesh.position.z - a.mesh.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        a.mesh.rotation.y = Math.atan2(dx, dz);
        if (dist > 6.5) {
          const nx = a.mesh.position.x + (dx / dist) * 7.2 * dt;
          const nz = a.mesh.position.z + (dz / dist) * 7.2 * dt;
          if (nx >= -11 && nx <= 11) {
            a.mesh.position.x = nx;
            a.mesh.position.z = Math.max(-8.5, Math.min(8.5, nz));
          }
        }
        a.hitCd = Math.max(0, (a.hitCd || 0) - dt);
        if (a.hitCd <= 0) {
          a.hitCd = 0.95;
          World3D.spawnTracer(a.mesh.position.x, a.mesh.position.z, a.mesh.rotation.y, false);
          const dPlayer = Math.hypot(a.mesh.position.x - state.player.x, a.mesh.position.z - state.player.z);
          SoundFX.shot(SoundFX.volForDist(dPlayer, 55));
          target.hp -= 18;
          target.lastCombatAt = now;
          Game.spawnFloatingText(target.mesh.position.x, 3.2, target.mesh.position.z, "-18", "dmg");
          if (target.hp <= 0) {
            target.dead = true;
            target.respawnAt = now + 12000;
            target.mesh.visible = false;
            NetSync.addGovFunds(a.faction, 8500);
            NetSync.updateEntityDamage("armyBots", target.id, 0, true);
          } else {
            NetSync.updateEntityDamage("armyBots", target.id, target.hp, false);
          }
        }
      } else {
        if (a.hp < armyCap && now - (a.lastCombatAt || 0) >= (GAME_CONFIG.armyRegenDelayMs || 7000)) {
          a.hp = Math.min(armyCap, a.hp + (GAME_CONFIG.armyRegenPerSec || 10) * dt);
        }
        const goalX = a.faction === "pueblo" ? -3 : 3;
        const dx = goalX - a.mesh.position.x;
        a.mesh.position.x += Math.sign(dx) * 4.5 * dt;
        a.mesh.rotation.y = dx >= 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      World3D.animateHumanoid(a.mesh, 5.5, dt, null, false, a.hitCd > 0.7 ? 0.8 : 0, "gun");
    });

    if (state.war.active && (pAlive === 0 || oAlive === 0)) {
      const winner = pAlive > 0 ? "pueblo" : "orden";
      this.finishWar(winner, "ejército rival eliminado en el puente");
    }
  },

  startWar(attackerFaction = "pueblo", defenderFaction = "orden", gameHours = null, dayIdx = null) {
    const clock = getGameClock();
    const gh = gameHours ?? clock.totalGameHours;
    const prevFlag = state.bridgeFlag;
    NetSync.saveWar({
      active: true,
      startedAtGameHours: gh,
      lastAttackGameHours: gh,
      nextWarGameHours: gh + (GAME_CONFIG.warCycleGameHours || 24),
      attackerFaction,
      defenderFaction,
      flagLockedByPlayer: prevFlag !== "libre" ? prevFlag : null,
      winnerFaction: null,
      lastTriggeredDay: dayIdx ?? clock.dayIndex
    });
    state.player.wantedUntil = 0;
    state.wantedCity = null;
    NetSync.publishPost({
      author: "Sistema", faction: "libre", type: "alert", scope: "global",
      text: `⚔️ ¡GUERRA EN EL PUENTE! ${attackerFaction.toUpperCase()} vs ${defenderFaction.toUpperCase()} (NPCs y soldados en combate)`
    });
    showToast("⚔️ ¡Guerra activa en el puente! NPCs y soldados avanzan.");
  },

  registerAttack(attackerFaction) {
    if (!state.war.active) return;
    const clock = getGameClock();
    const side = attackerFaction === "orden" ? "orden" : "pueblo";
    NetSync.saveWar({ lastAttackGameHours: clock.totalGameHours, attackerFaction: side });
  },

  finishWar(winnerFaction, reason = "") {
    const winner = winnerFaction === "orden" ? "orden" : "pueblo";
    const loser = winner === "orden" ? "pueblo" : "orden";
    const clock = getGameClock();
    const loot = Math.min(80000, Math.round((state.govFunds[loser] || 0) * 0.25));
    if (loot > 0) {
      NetSync.addGovFunds(loser, -loot);
      NetSync.addGovFunds(winner, loot + 35000);
    } else {
      NetSync.addGovFunds(winner, 35000);
    }
    NetSync.setFlag(winner);
    NetSync.saveWar({
      active: false,
      winnerFaction: winner,
      flagLockedByPlayer: winner,
      nextWarGameHours: clock.totalGameHours + (GAME_CONFIG.warCycleGameHours || 24)
    });
    NetSync.publishPost({
      author: "Sistema", faction: winner, type: "alert", scope: "global",
      text: `🏆 ¡${winner.toUpperCase()} ganó la guerra del puente (${reason}) y tomó la bandera!`
    });
    showToast(`🏆 Victoria de ${winner.toUpperCase()} en el puente.`);
  }
};

const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
}[char]));

const Game = {
  keys: {}, lastTime: 0, netAccum: 0, hostAccum: 0, hudAccum: 0, uiAccum: 0, saveAccum: 0, eventAccum: 0,
  policeTargetAccum: 0, policeTargets: { pueblo: [], orden: [] },
  lastLightingKey: "",

  spawnFloatingText(x, y, z, text, cls = "dmg") {
    state.floatingTexts.push({ x, y, z, text, cls, life: 1.05, maxLife: 1.05 });
  },

  start(profile) {
    Object.assign(state.player, profile);
    state.player.bag = { ...state.player.bag, ...(profile.bag || {}) };
    state.player.vault = { money: 0, items: {}, ...(profile.vault || {}) };
    state.player.hp = Math.min(getMaxHP(), state.player.hp || 100);
    state.playerId = state.player.user + "_" + Math.random().toString(36).slice(2, 7);
    try {
      World3D.init();
    } catch (err) {
      console.error("No se pudo iniciar el mundo 3D:", err);
      World3D.renderer?.dispose();
      World3D.renderer?.domElement.remove();
      World3D.renderer = null;
      World3D.scene = null;
      World3D.camera = null;
      state.started = false;
      AuthUI.showError("No se pudo cargar el mundo 3D. Comprueba tu conexión y que tu navegador admita WebGL.");
      return;
    }
    state.started = true;
    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("hud").classList.remove("hidden");
    World3D.restoreGaragedCar();
    World3D.restoreStolenCar();
    if (state.player.hasDog) World3D.spawnPetDog();
    if (state.player.ownedTank) World3D.spawnMyTank();
    World3D.updateFlagVisual();
    World3D.updateHouseVisuals();
    this.bindControls();
    this.updateWeaponUI();
    this.updateVehicleButtons();
    this.updateHUD();
    NetSync.ensureHostClaim();
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    showToast(`Bienvenido, ${state.player.name}.`);
    this.lastTime = performance.now();
    requestAnimationFrame(t => this.loop(t));
  },

  bindControls() {
    window.addEventListener("keydown", e => {
      const k = e.key.toLowerCase();
      this.keys[k] = true;
      if (k === "e") this.interact();
      if (k === "f") this.toggleFlashlight();
      if (k === "h") { SoundFX.setHornHold(true, 1); NetSync.broadcastHorn(state.player.x, state.player.z); }
      if (k === "q") this.cycleWeapon();
      if (k === "r") this.toggleTank();
    });
    window.addEventListener("keyup", e => {
      const k = e.key.toLowerCase();
      this.keys[k] = false;
      if (k === "h") SoundFX.setHornHold(false);
    });

    const jz = document.getElementById("joystick-zone"), stick = document.getElementById("joystick-stick");
    jz.addEventListener("pointerdown", e => {
      e.preventDefault(); jz.setPointerCapture(e.pointerId);
      const rect = jz.getBoundingClientRect();
      joy = { active: true, pointerId: e.pointerId, x: 0, y: 0, originX: rect.left + rect.width / 2, originY: rect.top + rect.height / 2 };
    });
    jz.addEventListener("pointermove", e => {
      if (!joy.active || e.pointerId !== joy.pointerId) return;
      const dx = e.clientX - joy.originX, dy = e.clientY - joy.originY, maxR = 42, dist = Math.hypot(dx, dy);
      const c = dist > maxR ? maxR / dist : 1;
      joy.x = (dx * c) / maxR; joy.y = (dy * c) / maxR;
      stick.style.transform = `translate(${joy.x * maxR}px, ${joy.y * maxR}px)`;
    });
    const endJoy = e => {
      if (e.pointerId !== joy.pointerId) return;
      joy.active = false; joy.x = 0; joy.y = 0; stick.style.transform = "translate(0,0)";
    };
    jz.addEventListener("pointerup", endJoy);
    jz.addEventListener("pointercancel", endJoy);
    jz.addEventListener("lostpointercapture", endJoy);

    const camZone = document.getElementById("camera-drag-zone");
    camZone.addEventListener("pointerdown", e => {
      e.preventDefault();
      camZone.setPointerCapture(e.pointerId);
      camDrag = true; lastCamX = e.clientX; World3D.manualCamActive = true;
    });
    camZone.addEventListener("pointermove", e => {
      if (!camDrag || !camZone.hasPointerCapture(e.pointerId)) return;
      World3D.camYawOffset -= (e.clientX - lastCamX) * 0.0085;
      lastCamX = e.clientX;
    });
    const stopCamDrag = () => { camDrag = false; };
    camZone.addEventListener("pointerup", stopCamDrag);
    camZone.addEventListener("pointercancel", stopCamDrag);
    camZone.addEventListener("lostpointercapture", stopCamDrag);

    const atkBtn = document.getElementById("btn-attack");
    let atkTapTimer = null;
    atkBtn.addEventListener("pointerdown", e => {
      e.preventDefault();
      atkBtn.setPointerCapture(e.pointerId);
      this.useWeapon();
      atkTapTimer = setTimeout(() => { atkTapTimer = "cycle"; this.cycleWeapon(); }, 460);
    });
    const stopAttackPress = () => { if (atkTapTimer && atkTapTimer !== "cycle") clearTimeout(atkTapTimer); atkTapTimer = null; };
    atkBtn.addEventListener("pointerup", stopAttackPress);
    atkBtn.addEventListener("pointercancel", stopAttackPress);
    atkBtn.addEventListener("lostpointercapture", stopAttackPress);

    const spBtn = document.getElementById("btn-sprint");
    spBtn.addEventListener("pointerdown", e => {
      e.preventDefault();
      spBtn.setPointerCapture(e.pointerId);
      state.sprinting = true;
      spBtn.classList.add("active");
    });
    const stopSprint = () => { state.sprinting = false; spBtn.classList.remove("active"); };
    spBtn.addEventListener("pointerup", stopSprint);
    spBtn.addEventListener("pointercancel", stopSprint);
    spBtn.addEventListener("lostpointercapture", stopSprint);

    const hornBtn = document.getElementById("btn-honk");
    hornBtn.addEventListener("pointerdown", e => {
      e.preventDefault();
      SoundFX.setHornHold(true, 1);
      NetSync.broadcastHorn(state.player.x, state.player.z);
    });
    const stopHorn = () => SoundFX.setHornHold(false);
    hornBtn.addEventListener("pointerup", stopHorn);
    hornBtn.addEventListener("pointercancel", stopHorn);
    hornBtn.addEventListener("pointerleave", stopHorn);
    window.addEventListener("blur", () => {
      this.keys = {};
      state.sprinting = false;
      joy.active = false;
      joy.x = 0;
      joy.y = 0;
      camDrag = false;
      stopHorn();
      stick.style.transform = "translate(0,0)";
      spBtn.classList.remove("active");
    });
  },

  useItem(key) {
    const p = state.player;
    const count = p.bag[key] || 0;
    if (count <= 0) return showToast("No tienes ese objeto.");

    if (key === "botiquin") {
      const maxHp = getMaxHP();
      if (p.hp >= maxHp) return showToast("Ya tienes la vida al máximo.");
      p.bag[key]--;
      p.hp = Math.min(maxHp, p.hp + 60);
      showToast("🩺 Usaste botiquín (+60 HP).");
    } else if (key === "pan") {
      p.bag[key]--;
      p.hunger = Math.min(100, p.hunger + 30);
      showToast("🥖 Comiste pan (+30 hambre).");
    } else if (key === "agua") {
      p.bag[key]--;
      p.thirst = Math.min(100, p.thirst + 35);
      showToast("💧 Bebiste agua (+35 sed).");
    } else if (key === "cafe") {
      p.bag[key]--;
      p.energy = Math.min(100, p.energy + 45);
      p.thirst = Math.min(100, p.thirst + 15);
      state.energyBoostUntil = serverNow() + GAME_CONFIG.economy.energyDrink.boostDurationMs;
      showToast("☕ Bebiste café (+45 energía y velocidad).");
    } else if (key === "leche" || key === "baldeLeche") {
      p.bag[key]--;
      if (key === "baldeLeche") p.bag.balde = (p.bag.balde || 0) + 1;
      p.hunger = Math.min(100, p.hunger + 15);
      p.thirst = Math.min(100, p.thirst + 25);
      p.hp = Math.min(getMaxHP(), p.hp + 15);
      showToast("🥛 Bebiste leche (+15 HP, +25 sed).");
    } else if (key === "carne") {
      p.bag[key]--;
      p.hunger = Math.min(100, p.hunger + 48);
      p.hp = Math.min(getMaxHP(), p.hp + 14);
      showToast("🥩 Comiste carne (+48 hambre, +14 HP).");
    } else if (key === "pescado") {
      p.bag[key]--;
      p.hunger = Math.min(100, p.hunger + 40);
      p.hp = Math.min(getMaxHP(), p.hp + 10);
      showToast("🐟 Comiste pescado (+40 hambre, +10 HP).");
    } else if (key === "cosecha") {
      p.bag[key]--;
      p.hunger = Math.min(100, p.hunger + 25);
      showToast("🌾 Comiste cosecha (+25 hambre).");
    } else if (key === "linterna") {
      this.toggleFlashlight();
      return;
    } else if (key === "parlante") {
      state.radioOn = !state.radioOn;
      if (state.radioOn) SoundFX.playRadioStation(state.radioStation);
      else SoundFX.stopRadioAudio();
      showToast(state.radioOn ? "🔊 Parlante encendido." : "🔇 Parlante apagado.");
      NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
      PhoneUI.render();
      return;
    } else if (key === "pistola") {
      p.equippedWeapon = "pistol";
      this.updateWeaponUI();
      showToast("🔫 Pistola equipada.");
      return;
    } else if (key === "cuchillo") {
      p.equippedWeapon = "knife";
      this.updateWeaponUI();
      showToast("🔪 Cuchillo equipado.");
      return;
    } else {
      return showToast("Este objeto se usa en el mundo.");
    }

    this.saveProfile();
    this.updateHUD();
    if (!document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "bag") {
      PhoneUI.render();
    }
  },

  cycleWeapon() {
    const b = state.player.bag;
    const opts = [null];
    if ((b.cuchillo || 0) > 0) opts.push("knife");
    if ((b.pistola || 0) > 0) opts.push("pistol");
    const idx = opts.indexOf(state.player.equippedWeapon);
    state.player.equippedWeapon = opts[(idx + 1) % opts.length];
    this.updateWeaponUI();
    const label = state.player.equippedWeapon === "pistol" ? "🔫 Pistola" : state.player.equippedWeapon === "knife" ? "🔪 Cuchillo" : "👊 Puños";
    showToast("Arma equipada: " + label);
  },

  cycleRadioStation() {
    state.radioStation = (state.radioStation + 1) % RADIO_STATIONS.length;
    if (state.radioOn && (state.player.bag.parlante || 0) > 0) {
      SoundFX.playRadioStation(state.radioStation);
      NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    }
    PhoneUI.render();
    showToast(`📻 ${RADIO_STATIONS[state.radioStation].name}`);
  },

  updateWeaponUI() {
    const eq = state.player.equippedWeapon;
    if (World3D.knifeMesh) World3D.knifeMesh.visible = eq === "knife" && !state.player.inTank;
    if (World3D.pistolMesh) World3D.pistolMesh.visible = eq === "pistol" && !state.player.inTank;
    const btn = document.getElementById("btn-attack");
    if (state.player.inTank) btn.textContent = "💥 Cañón";
    else if (eq === "pistol") btn.textContent = "🔫 Disparar";
    else if (eq === "knife") btn.textContent = "🔪 Cuchillo";
    else btn.textContent = "👊 Golpear";
  },

  toggleFlashlight() {
    if ((state.player.bag.linterna || 0) <= 0) return showToast("Compra una linterna en la ferretería.");
    state.flashlightOn = !state.flashlightOn;
    if (World3D.flashlight) World3D.flashlight.intensity = state.flashlightOn ? 3.2 : 0;
    showToast(state.flashlightOn ? "🔦 Linterna encendida" : "Linterna apagada");
  },

  toggleTank() {
    if (!state.player.ownedTank) return showToast("Compra un tanque en la Gobernación (Nv. 20+).");
    if (state.inVehicle && !this.exitVehicle()) return;
    state.player.inTank = !state.player.inTank;
    if (state.player.inTank) {
      World3D.spawnMyTank();
      World3D.myTankMesh.position.set(state.player.x, 0, state.player.z);
      World3D.myTankMesh.rotation.y = state.player.rotY - Math.PI / 2;
      showToast("🛡️ Subiste al tanque.");
    } else {
      showToast("Bajaste del tanque.");
    }
    this.updateWeaponUI();
    this.updateVehicleButtons();
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
  },

  isNearPoliceForShot(range = 45) {
    const nearBot = World3D.policeBots.some(pb => !pb.dead && Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) <= range);
    const nearCar = World3D.policeCars.some(pc => !pc.dead && Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z) <= range);
    return nearBot || nearCar;
  },

  setWanted() {
    if (state.war.active) {
      state.player.wantedUntil = 0;
      state.wantedCity = null;
      return;
    }
    const now = serverNow();
    if (now < (state.player.hiddenUntil || 0)) return;
    const wasWanted = now < (state.player.wantedUntil || 0);
    state.player.wantedUntil = now + 45000;
    state.wantedCity = state.player.x < 0 ? "pueblo" : "orden";
    if (!wasWanted) state.wantedStartGameTime = getGameClock().totalGameHours;
    SoundFX.alert(1);
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
  },

  getWantedTargets(city) {
    if (state.war.active) return null;
    const targets = [];
    const player = state.player;
    if (serverNow() < (player.wantedUntil || 0) && serverNow() >= (player.hiddenUntil || 0) &&
      (player.x < 0 ? "pueblo" : "orden") === city) {
      targets.push({ x: player.x, z: player.z, user: player.user, inTank: player.inTank, isLocal: true });
    }
    Object.entries(state.otherPlayers || {}).forEach(([id, remote]) => {
      if (Number(remote.wnt) !== 1 || Number(remote.hid) === 1 ||
        !Number.isFinite(Number(remote.x)) || !Number.isFinite(Number(remote.z))) return;
      if ((Number(remote.x) < 0 ? "pueblo" : "orden") !== city) return;
      targets.push({
        x: Number(remote.x), z: Number(remote.z), user: remote.user || id,
        inTank: Number(remote.tank) === 1, isLocal: false
      });
    });
    return targets;
  },

  findWantedTarget(targets, fromX, fromZ) {
    let nearest = null, nearestDistance = Infinity;
    for (const target of targets || []) {
      const distance = Math.hypot(target.x - fromX, target.z - fromZ);
      if (distance < nearestDistance) {
        nearest = target;
        nearestDistance = distance;
      }
    }
    return nearest;
  },

  getCarMotion(rotation, throttle, steering, dt, speed) {
    const turn = Math.abs(throttle) > 0.06
      ? steering * 1.8 * dt * Math.sign(throttle)
      : 0;
    const rotY = rotation + turn;
    return {
      rotY,
      x: Math.cos(rotY) * speed * throttle * dt,
      z: -Math.sin(rotY) * speed * throttle * dt
    };
  },

  useWeapon() {
    if (state.dead || state.busyAction) return;
    const p = state.player;

    if (p.inTank) {
      state.attackAnimTime = 0.28;
      state.attackMode = "gun";
      state.shakeTime = 0.22;
      SoundFX.shot(1);
      World3D.spawnTracer(p.x, p.z, p.rotY, true);
      NetSync.broadcastShot(p.x, p.z, p.rotY, true);
      if (!state.war.active && this.isNearPoliceForShot(55)) this.setWanted();
      this.applyAreaDamage(34, getTankDamage(p.level), "Cañón de tanque");
      return;
    }

    const eq = p.equippedWeapon;
    const isGun = eq === "pistol";
    if (isGun && (p.bag.municionPesada || 0) <= 0) {
      p.equippedWeapon = null; this.updateWeaponUI();
      return showToast("Sin munición. Cambiaste a puños.");
    }
    if (isGun) p.bag.municionPesada--;
    const dmg = isGun ? 34 : (eq === "knife" ? 24 : p.strength);
    const range = isGun ? 28 : 4.6;
    state.attackAnimTime = isGun ? 0.22 : 0.30;
    state.attackMode = isGun ? "gun" : "punch";
    if (isGun) {
      SoundFX.shot(1);
      World3D.spawnTracer(p.x, p.z, p.rotY, false);
      NetSync.broadcastShot(p.x, p.z, p.rotY, false);
      if (!state.war.active && this.isNearPoliceForShot(45)) this.setWanted();
    } else {
      SoundFX.hit(0.7);
    }
    this.applyAreaDamage(range, dmg, isGun ? "Pistola" : eq === "knife" ? "Cuchillo" : "Golpe");
    if (isGun && Math.abs(p.x) < 28 && Math.abs(p.z) < 16) BridgeWarEngine.registerAttack(p.faction);
    this.updateHUD();
  },

  applyAreaDamage(range, dmg, weapon) {
    const p = state.player;
    let hitAny = false;
    const armyCap = GAME_CONFIG.armyMaxHp || 450;

    Object.entries(state.otherPlayers).forEach(([id, op]) => {
      if (state.war.active && op.faction === p.faction) return;
      if (serverNow() < (op.hid || 0)) return;
      if (Math.hypot(op.x - p.x, op.z - p.z) <= range) {
        NetSync.sendCombatHit(op.user, dmg, weapon);
        this.spawnFloatingText(op.x, 3.3, op.z, `-${dmg}`, "dmg");
        hitAny = true;
        if (Math.abs(p.x) < 28 && Math.abs(p.z) < 16) BridgeWarEngine.registerAttack(p.faction);
      }
    });

    World3D.armyBots.forEach(a => {
      if (a.dead) return;
      if (Math.hypot(a.mesh.position.x - p.x, a.mesh.position.z - p.z) <= range) {
        a.hp = (a.hp ?? armyCap) - dmg;
        a.lastCombatAt = serverNow();
        const ang = Math.atan2(a.mesh.position.x - p.x, a.mesh.position.z - p.z);
        const kx = a.mesh.position.x + Math.sin(ang) * 0.9;
        const kz = a.mesh.position.z + Math.cos(ang) * 0.9;
        if (kx >= a.minX && kx <= a.maxX) a.mesh.position.x = kx;
        a.mesh.position.z = Math.max(-9, Math.min(9, kz));
        this.spawnFloatingText(a.mesh.position.x, 3.4, a.mesh.position.z, `-${dmg}`, "dmg");
        hitAny = true;
        if (Math.abs(p.x) < 28 && Math.abs(p.z) < 16) BridgeWarEngine.registerAttack(p.faction);
        if (a.hp <= 0) {
          a.dead = true;
          a.respawnAt = serverNow() + 14000;
          a.mesh.visible = false;
          const reward = Math.round(9000 * getPayMultiplier());
          p.money += reward;
          state.sessionEarned += reward;
          this.gainXP(18);
          this.spawnFloatingText(a.mesh.position.x, 3.8, a.mesh.position.z, `+${fmtCOP(reward)}`, "heal");
          NetSync.addGovFunds(p.faction, 8500);
          NetSync.updateEntityDamage("armyBots", a.id, 0, true);
          showToast("⚔️ ¡Soldado abatido! Reaparecerá en 14s.");
        } else {
          NetSync.updateEntityDamage("armyBots", a.id, a.hp, false);
        }
      }
    });

    World3D.policeBots.forEach(pb => {
      if (pb.dead) return;
      if (Math.hypot(pb.mesh.position.x - p.x, pb.mesh.position.z - p.z) <= range) {
        pb.hp -= dmg; hitAny = true;
        this.spawnFloatingText(pb.mesh.position.x, 3.3, pb.mesh.position.z, `-${dmg}`, "dmg");
        if (!state.war.active) this.setWanted();
        if (pb.hp <= 0) {
          pb.dead = true; pb.respawnAt = serverNow() + 20000; pb.mesh.visible = false;
          const reward = Math.round(7500 * getPayMultiplier());
          p.money += reward; state.sessionEarned += reward; this.gainXP(14);
          NetSync.updateEntityDamage("policeBots", pb.id, 0, true);
          showToast("👮 Policía neutralizado.");
        } else {
          NetSync.updateEntityDamage("policeBots", pb.id, pb.hp, false);
        }
      }
    });

    World3D.policeCars.forEach(pc => {
      if (pc.dead) return;
      if (Math.hypot(pc.mesh.position.x - p.x, pc.mesh.position.z - p.z) <= range + 2) {
        pc.hp -= dmg; hitAny = true;
        this.spawnFloatingText(pc.mesh.position.x, 2.8, pc.mesh.position.z, `-${dmg}`, "dmg");
        if (!state.war.active) this.setWanted();
        if (pc.hp <= 0) {
          pc.dead = true; pc.respawnAt = serverNow() + 26000; pc.mesh.visible = false;
          const reward = Math.round(14000 * getPayMultiplier());
          p.money += reward; state.sessionEarned += reward; this.gainXP(20);
          NetSync.updateEntityDamage("policeCars", pc.id, 0, true);
          showToast("🚔 ¡Patrulla destruida!");
        } else {
          NetSync.updateEntityDamage("policeCars", pc.id, pc.hp, false);
        }
      }
    });

    World3D.npcs.forEach(n => {
      if (n.dead) return;
      if (Math.hypot(n.mesh.position.x - p.x, n.mesh.position.z - p.z) <= range) {
        n.hp -= dmg; n.lastHitAt = serverNow(); hitAny = true;
        this.spawnFloatingText(n.mesh.position.x, 3.2, n.mesh.position.z, `-${dmg}`, "dmg");
        if (!state.war.active) this.setWanted();
        if (n.hp <= 0) {
          n.dead = true; n.respawnAt = serverNow() + 22000; n.mesh.visible = false;
          NetSync.updateEntityDamage("npcs", n.id, 0, true);
        }
      }
    });

    World3D.cows.forEach(c => {
      if (c.dead) return;
      if (Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z) <= range + 1.2) {
        c.hp = (c.hp ?? 75) - dmg; hitAny = true;
        this.spawnFloatingText(c.mesh.position.x, 2.4, c.mesh.position.z, `-${dmg}`, "dmg");
        if (c.hp <= 0) {
          c.dead = true; c.respawnAt = serverNow() + 26000; c.mesh.visible = false;
          p.bag.carne = (p.bag.carne || 0) + 2;
          this.gainXP(14);
          NetSync.updateEntityDamage("cows", c.id, 0, true);
          showToast("🐄 Vaca cazada (+2 carne).");
        }
      }
    });

    World3D.bulls.forEach(b => {
      if (b.dead) return;
      if (Math.hypot(b.mesh.position.x - p.x, b.mesh.position.z - p.z) <= range + 1.5) {
        b.hp -= dmg; b.angryUntil = serverNow() + 20000; state.bullsAngryUntil = b.angryUntil; hitAny = true;
        this.spawnFloatingText(b.mesh.position.x, 2.6, b.mesh.position.z, `-${dmg}`, "dmg");
        if (b.hp <= 0) {
          b.dead = true; b.respawnAt = serverNow() + 25000; b.mesh.visible = false;
          p.bag.carne = (p.bag.carne || 0) + 3; p.bag.pescado = (p.bag.pescado || 0) + 1; this.gainXP(18);
          NetSync.updateEntityDamage("bulls", b.id, 0, true);
          showToast("🐂 Toro cazado (+3 carne).");
        }
      }
    });

    World3D.forestAnimals.forEach(fa => {
      if (fa.dead) return;
      if (Math.hypot(fa.mesh.position.x - p.x, fa.mesh.position.z - p.z) <= range + 1.2) {
        fa.hp -= dmg; hitAny = true;
        this.spawnFloatingText(fa.mesh.position.x, 2.2, fa.mesh.position.z, `-${dmg}`, "dmg");
        if (fa.hp <= 0) {
          fa.dead = true; fa.respawnAt = serverNow() + 24000; fa.mesh.visible = false;
          p.bag.carne = (p.bag.carne || 0) + 2; this.gainXP(12);
          showToast("🦌 Animal cazado (+2 carne).");
        }
      }
    });

    if (!hitAny && weapon !== "Cañón de tanque") showToast(weapon === "Pistola" ? "🔫 Disparo." : "👊 Golpe al aire.");
  },

  updateWorld(dt) {
    const p = state.player, now = serverNow();
    const isHidden = now < (p.hiddenUntil || 0);
    const clock = getGameClock();
    state.dayTime = clock.dayTime;
    state.dayIndex = clock.dayIndex;

    if (!isHidden && state.activeHideSpotId) {
      const spot = World3D.hidingSpots.find(s => s.id === state.activeHideSpotId);
      if (spot?.mesh) spot.mesh.visible = false;
      state.activeHideSpotId = null;
    }
    World3D.hidingSpots.forEach(spot => {
      if (spot.mesh) spot.mesh.visible = state.hidingSpotsUsedDay[spot.id] !== state.dayIndex;
    });

    if (state.isHost) {
      const tRange = GAME_CONFIG.economy.houses.turretRange;
      const tDmg = GAME_CONFIG.economy.houses.turretDamage;
      const tCd = GAME_CONFIG.economy.houses.turretCooldownMs;
      Object.entries(state.houses || {}).forEach(([hId, h]) => {
        if (!h || (h.level || 1) < 3 || (h.progress || 0) < 100) return;
        const parts = World3D.houseMeshes?.[hId];
        const bld = World3D.mapBuildings.find(b => b.id === hId);
        if (!bld || !parts?.roofTurret) return;
        if (now - (state.turretCd[hId] || 0) < tCd) return;
        const intruder = Object.values(state.otherPlayers).find(op => {
          if (op.user === h.owner) return false;
          if (now < (op.hid || 0)) return false;
          const isEnemy = op.faction !== p.faction || (op.wnt === 1);
          return isEnemy && Math.hypot(op.x - bld.x, op.z - bld.z) <= tRange;
        });
        if (intruder) {
          state.turretCd[hId] = now;
          const yaw = Math.atan2(intruder.x - bld.x, intruder.z - bld.z);
          parts.roofTurret.rotation.y = yaw;
          World3D.spawnTracer(bld.x, bld.z, yaw, false);
          NetSync.sendCombatHit(intruder.user, tDmg, "Torreta de casa", false);
          this.spawnFloatingText(intruder.x, 3.2, intruder.z, `-${tDmg}`, "dmg");
        }
      });
    }

    if (state.war.active) {
      p.wantedUntil = 0;
      state.wantedCity = null;
    } else if (now < (p.wantedUntil || 0)) {
      state.wantedCity = p.x < 0 ? "pueblo" : "orden";
      const elapsedGameHours = clock.totalGameHours - (state.wantedStartGameTime || clock.totalGameHours);
      if (elapsedGameHours >= GAME_CONFIG.policeGiveUpGameHours) {
        p.wantedUntil = 0; state.wantedCity = null;
        showToast("🕊️ La policía perdió tu rastro.");
      }
    } else {
      state.wantedCity = null;
    }

    if (state.dayIndex !== state.lastTaxGameDay) {
      state.lastTaxGameDay = state.dayIndex;
      const ownedCount = Object.values(state.houses || {}).filter(h => h && h.owner === p.user).length;
      if (ownedCount > 0) {
        const tax = Math.round(ownedCount * 14000 * GAME_CONFIG.houseTaxRate * 10);
        if (p.money >= tax) { p.money -= tax; NetSync.addGovFunds(p.faction, tax); showToast(`🏛️ Impuesto predial: -${fmtCOP(tax)}`); }
      }
      if (p.level >= 10 && state.dayIndex !== state.lastPresidentPostDay) {
        state.lastPresidentPostDay = state.dayIndex;
        NetSync.publishPost({ author: p.name, faction: p.faction, type: "alert", scope: "global", text: `🏛️ Mensaje del líder ${p.name} (${p.faction.toUpperCase()}): ¡Defiendan su ciudad!` });
      }
    }

    state.trafficPhase = (state.trafficPhase + dt * 0.14) % 2;
    const nsGreen = state.trafficPhase < 1;
    if (World3D.trafficMats.red && World3D.trafficMats.green) {
      World3D.trafficMats.red.color.setHex(nsGreen ? 0x450a0a : 0xef4444);
      World3D.trafficMats.green.color.setHex(nsGreen ? 0x22c55e : 0x14532d);
    }

    const isNight = state.dayTime < 0.22 || state.dayTime > 0.78;
    const periodKey = isNight ? "night" : "day";
    if (periodKey !== state.lastPeriodKey) {
      state.lastPeriodKey = periodKey;
      state.isRaining = Math.random() < (isNight ? 0.35 : 0.22);
    }
    const lightingKey = `${periodKey}:${state.isRaining}`;
    if (lightingKey !== this.lastLightingKey) {
      this.lastLightingKey = lightingKey;
      const skyHex = isNight ? 0x0f172a : (state.isRaining ? 0x64748b : 0x87ceeb);
      World3D.scene.background.setHex(skyHex);
      World3D.scene.fog.color.setHex(skyHex);
      World3D.hemiLight.intensity = isNight ? 0.34 : (state.isRaining ? 0.55 : 0.78);
      World3D.sunLight.intensity = isNight ? 0.16 : (state.isRaining ? 0.45 : 1.0);
      World3D.streetLights.forEach(sl => { sl.bulbMat.color.setHex(isNight ? 0xfef08a : 0x64748b); sl.haloMat.opacity = isNight ? 0.36 : 0; });
      World3D.windowLights.forEach(wm => wm.color.setHex(isNight ? 0xfde047 : 0x334155));
    }
    if (World3D.rainSystem) {
      World3D.rainSystem.visible = state.isRaining;
      if (state.isRaining) {
        World3D.rainSystem.position.set(p.x, 0, p.z);
        const pos = World3D.rainSystem.geometry.attributes.position;
        for (let i = 1; i < pos.count * 3; i += 3) { pos.array[i] -= 36 * dt; if (pos.array[i] < 0) pos.array[i] = 28; }
        pos.needsUpdate = true;
      }
    }

    if (World3D.waterMesh) World3D.waterMesh.position.y = -0.35 + Math.sin(now * 0.002) * 0.08;
    p.hunger = Math.max(0, p.hunger - dt * 0.09);
    p.thirst = Math.max(0, p.thirst - dt * 0.13);
    if (p.hunger <= 0 || p.thirst <= 0) { p.hp = Math.max(0, p.hp - dt * 1.6); if (p.hp <= 0) this.triggerDeath("hospital"); }
    if (!state.sprinting) p.energy = Math.min(100, p.energy + dt * 2.2);

    if (state.energyCrashAt && now - state.energyCrashAt < 18000) {
      p.energy = Math.max(5, p.energy - GAME_CONFIG.economy.energyDrink.crashEnergyDrain * dt * 0.12);
    }

    let maxSirenVol = 0;

    const rem = state.remoteEntities || {};
    if (state.isHost) {
      this.policeTargetAccum -= dt;
      if (this.policeTargetAccum <= 0) {
        this.policeTargets = {
          pueblo: this.getWantedTargets("pueblo"),
          orden: this.getWantedTargets("orden")
        };
        this.policeTargetAccum = 0.2;
      }
    }
    const wantedTargets = this.policeTargets;
    if (state.isHost) {
      const roadXs = [-152, -110, -68, -26, 26, 68, 110, 152];
      const roadZs = [-138, -92, -46, 0, 46, 92, 138];
      World3D.traffic.forEach(c => {
        if (c.saved || c.driver === p.user) return;
        const rc = rem.cars?.[c.id];
        if (rc && rc.sold) { c.mesh.visible = false; return; }
        if (rc && rc.drv && rc.drv !== state.playerId) {
          c.driver = rc.drv;
          c.parked = false;
          c.mesh.visible = true;
          c.mesh.position.set(rc.x, 0, rc.z);
          c.mesh.rotation.y = rc.r || 0;
          return;
        }
        if (c.driver && c.driver !== p.user && (!rc || !rc.drv)) {
          c.driver = null;
          c.parked = true;
          if (rc && Number.isFinite(rc.x) && Number.isFinite(rc.z)) {
            c.mesh.position.set(rc.x, 0, rc.z);
            c.mesh.rotation.y = rc.r || 0;
          }
        }
        c.mesh.visible = true;
        if (c.parked) return;

        // Parada de taxi para recoger/dejar NPCs dentro de su ciudad
        if (c.isTaxi && (c.taxiStopTimer || 0) > 0) {
          c.taxiStopTimer = Math.max(0, c.taxiStopTimer - dt);
          if (c.taxiStopTimer === 0 && c.passengerBot) {
            c.passengerBot.inTaxi = false;
            c.passengerBot.mesh.visible = true;
            c.passengerBot.mesh.position.set(c.mesh.position.x + 2.6, 0, c.mesh.position.z);
            c.passengerBot = null;
          }
          return;
        }

        const atLight = World3D.trafficLights.some(tl => {
          if (c.axis === "x") {
            const d = (tl.x - c.mesh.position.x) * c.dir;
            return d > 3.5 && d < 12.5 && Math.abs(tl.z - c.mesh.position.z) < 12;
          }
          const d = (tl.z - c.mesh.position.z) * c.dir;
          return d > 3.5 && d < 12.5 && Math.abs(tl.x - c.mesh.position.x) < 12;
        }) && ((c.axis === "x" && state.trafficPhase >= 1) || (c.axis === "z" && state.trafficPhase < 1));
        if (!atLight) {
          const minX = c.city === "orden" ? 18 : -154;
          const maxX = c.city === "orden" ? 154 : -18;
          if (c.axis === "x") {
            c.mesh.position.x += c.dir * c.speed * dt;
            if (c.mesh.position.x > maxX) { c.mesh.position.x = maxX; c.dir = -1; }
            if (c.mesh.position.x < minX) { c.mesh.position.x = minX; c.dir = 1; }
            c.mesh.rotation.y = c.dir === 1 ? 0 : Math.PI;
          } else {
            c.mesh.position.z += c.dir * c.speed * dt;
            if (c.mesh.position.z > 140) { c.mesh.position.z = 140; c.dir = -1; }
            if (c.mesh.position.z < -140) { c.mesh.position.z = -140; c.dir = 1; }
            c.mesh.rotation.y = c.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
          }

          // Giro irregular entre cuadras sin salir de su ciudad
          c.turnCd = Math.max(0, (c.turnCd || 0) - dt);
          if (c.turnCd <= 0) {
            const nearIx = roadXs.find(ix => Math.abs(ix - c.mesh.position.x) < 2.2);
            const nearIz = roadZs.find(iz => Math.abs(iz - c.mesh.position.z) < 2.2);
            if (nearIx !== undefined && nearIz !== undefined && Math.random() < 0.45) {
              c.axis = c.axis === "x" ? "z" : "x";
              c.dir = Math.random() < 0.5 ? 1 : -1;
              c.turnCd = 4.5 + Math.random() * 4;
            }
          }

          // NPCs paran el taxi
          if (c.isTaxi && !c.passengerBot && Math.random() < 0.015) {
            const hailer = World3D.npcs.find(n => !n.dead && !n.inTaxi && n.faction === c.city &&
              Math.hypot(n.mesh.position.x - c.mesh.position.x, n.mesh.position.z - c.mesh.position.z) < 7.5);
            if (hailer) {
              hailer.inTaxi = true;
              hailer.mesh.visible = false;
              c.passengerBot = hailer;
              c.taxiStopTimer = 3.2;
            }
          }
        }
      });

      World3D.policeCars.forEach(pc => {
        if (pc.dead) { if (now >= pc.respawnAt) { pc.dead = false; pc.hp = 350; pc.mesh.visible = true; pc.officerOut = false; } return; }
        const target = this.findWantedTarget(wantedTargets[pc.city], pc.mesh.position.x, pc.mesh.position.z);
        const chasing = !!target;
        let vx = pc.dir * 13;
        if (chasing) {
          const dx = target.x - pc.mesh.position.x, dz = target.z - pc.mesh.position.z, dist = Math.hypot(dx, dz) || 1;
          if (dist < 18) {
            pc.officerOut = true;
            const freeBot = World3D.policeBots.find(pb => !pb.dead && pb.city === pc.city);
            if (freeBot && Math.hypot(freeBot.mesh.position.x - pc.mesh.position.x, freeBot.mesh.position.z - pc.mesh.position.z) > 12) {
              freeBot.mesh.position.set(pc.mesh.position.x + 2.5, 0, pc.mesh.position.z + 1.5);
            }
          } else {
            pc.officerOut = false;
            const nextX = pc.mesh.position.x + (dx / dist) * 16.5 * dt;
            if (pc.city === "pueblo" && nextX > -14) pc.mesh.position.x = -14;
            else if (pc.city === "orden" && nextX < 14) pc.mesh.position.x = 14;
            else { pc.mesh.position.x = nextX; pc.mesh.position.z += (dz / dist) * 16.5 * dt; }
            pc.mesh.rotation.y = Math.atan2(dz, dx);
          }
          maxSirenVol = Math.max(maxSirenVol, SoundFX.volForDist(dist, 55));
        } else {
          pc.officerOut = false;
          pc.mesh.position.x += vx * dt;
          pc.mesh.position.z += (pc.homeZ - pc.mesh.position.z) * Math.min(1, dt * 2);
          if (pc.mesh.position.x > pc.maxX) { pc.mesh.position.x = pc.maxX; pc.dir = -1; }
          if (pc.mesh.position.x < pc.minX) { pc.mesh.position.x = pc.minX; pc.dir = 1; }
          pc.mesh.rotation.y = pc.dir === 1 ? 0 : Math.PI;
        }
        if (pc.mesh.userData?.sirenL) {
          const flash = Math.floor(now / 180) % 2 === 0;
          pc.mesh.userData.sirenL.material.color.setHex(chasing && flash ? 0x60a5fa : 0x1d4ed8);
          pc.mesh.userData.sirenR.material.color.setHex(chasing && !flash ? 0xf87171 : 0x991b1b);
        }
      });

      World3D.policeBots.forEach(pb => {
        if (pb.dead) { if (now >= pb.respawnAt) { pb.dead = false; pb.hp = 220; pb.mesh.visible = true; } return; }
        const target = this.findWantedTarget(wantedTargets[pb.city], pb.mesh.position.x, pb.mesh.position.z);
        const dx = (target?.x ?? pb.mesh.position.x) - pb.mesh.position.x;
        const dz = (target?.z ?? pb.mesh.position.z) - pb.mesh.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        const chasing = !!target && dist < 34;
        if (chasing && dist < 34) {
          pb.mesh.rotation.y = Math.atan2(dx, dz);
          if (dist > 4.2) {
            const nx = pb.mesh.position.x + (dx / dist) * 7.8 * dt;
            const nz = pb.mesh.position.z + (dz / dist) * 7.8 * dt;
            if (pb.city === "pueblo" && nx > -14) pb.mesh.position.x = -14;
            else if (pb.city === "orden" && nx < 14) pb.mesh.position.x = 14;
            else { pb.mesh.position.x = nx; pb.mesh.position.z = nz; }
          }
          pb.hitCd = Math.max(0, pb.hitCd - dt);
          if (pb.hitCd <= 0 && dist < 19) {
            pb.hitCd = 1.25;
            World3D.spawnTracer(pb.mesh.position.x, pb.mesh.position.z, pb.mesh.rotation.y, false);
            SoundFX.shot(SoundFX.volForDist(dist, 50));
            if (target.isLocal) {
              const dmg = p.inTank ? 3 : 13;
              p.hp = Math.max(0, p.hp - dmg);
              this.spawnFloatingText(p.x, 3.2, p.z, `-${dmg}`, "dmg");
              if (p.hp <= 0) this.triggerDeath("jail");
            } else {
              NetSync.sendCombatHit(target.user, target.inTank ? 3 : 13, "policía", true);
            }
          }
          maxSirenVol = Math.max(maxSirenVol, SoundFX.volForDist(dist, 36));
        } else {
          pb.mesh.position.x += (pb.homeX - pb.mesh.position.x) * Math.min(1, dt * 3);
          pb.mesh.position.z += (pb.homeZ - pb.mesh.position.z) * Math.min(1, dt * 3);
        }
        World3D.animateHumanoid(pb.mesh, chasing ? 7.8 : 0, dt, null, false, pb.hitCd > 0.9 ? 0.8 : 0, "gun");
      });

      World3D.cows.forEach(c => {
        if (c.dead) { if (now >= c.respawnAt) { c.dead = false; c.hp = 75; c.mesh.visible = true; } return; }
        if (c.staked) {
          const dx = c.mesh.position.x - c.stakeX;
          const dz = c.mesh.position.z - c.stakeZ;
          const r = Math.hypot(dx, dz);
          const maxR = GAME_CONFIG.cowStakeRadius || 3.0;
          if (r > maxR) {
            c.mesh.position.x = c.stakeX + (dx / r) * maxR;
            c.mesh.position.z = c.stakeZ + (dz / r) * maxR;
            c.dir *= -1;
          } else {
            c.mesh.position.x += c.dir * 0.85 * dt;
            if (Math.hypot(c.mesh.position.x - c.stakeX, c.mesh.position.z - c.stakeZ) > maxR) c.dir *= -1;
          }
        } else {
          c.mesh.position.x += c.dir * 1.4 * dt;
          if (Math.abs(c.mesh.position.x - c.homeX) > 6) c.dir *= -1;
        }
      });

      World3D.bulls.forEach(b => {
        if (b.dead) { if (now >= b.respawnAt) { b.dead = false; b.hp = 90; b.mesh.visible = true; } return; }
        const dx = p.x - b.mesh.position.x, dz = p.z - b.mesh.position.z, dist = Math.hypot(dx, dz) || 1;
        if (now < b.angryUntil && dist < 24 && !isHidden) {
          b.mesh.position.x += (dx / dist) * 9.5 * dt; b.mesh.position.z += (dz / dist) * 9.5 * dt; b.mesh.rotation.y = Math.atan2(dx, dz);
          if (dist < 3.2 && b.hitCd <= 0) { b.hitCd = 1.1; p.hp = Math.max(0, p.hp - (p.inTank ? 3 : 16)); state.shakeTime = 0.25; SoundFX.hit(1); if (p.hp <= 0) this.triggerDeath("hospital"); }
        }
        b.hitCd = Math.max(0, b.hitCd - dt);
      });

    } else {
      const applyRem = (arr, map) => {
        if (!map) return;
        arr.forEach(it => {
          const r = map[it.id]; if (!r) return;
          it.dead = !!r.d; if (typeof r.h === "number") it.hp = r.h;
          it.mesh.visible = !it.dead;
          if (!it.dead && it.mesh) {
            it.mesh.position.x += (r.x - it.mesh.position.x) * Math.min(1, dt * 10);
            it.mesh.position.z += (r.z - it.mesh.position.z) * Math.min(1, dt * 10);
            it.mesh.rotation.y = r.r || 0;
          }
        });
      };
      applyRem(World3D.policeCars, rem.policeCars);
      applyRem(World3D.policeBots, rem.policeBots);
      applyRem(World3D.armyBots, rem.armyBots);
      applyRem(World3D.bulls, rem.bulls);
    }

    World3D.npcs.forEach(n => {
      const remote = rem.npcs?.[n.id];
      if (!state.isHost && remote) {
        n.dead = !!remote.d;
        if (typeof remote.h === "number") n.hp = remote.h;
        n.mesh.visible = !n.dead;
      }
      if (n.dead) {
        if (state.isHost && now >= n.respawnAt) {
          n.dead = false; n.hp = 60; n.fightTarget = null; n.mesh.visible = true;
        }
        return;
      }
      if (n.inTaxi) return;
      if (state.isHost) {
        // Apoyo en guerra: corren hacia el puente
        if (state.war.active) {
          const goalX = n.faction === "pueblo" ? -8 : 8;
          const dx = goalX - n.mesh.position.x, dz = 0 - n.mesh.position.z, dist = Math.hypot(dx, dz) || 1;
          n.mesh.rotation.y = Math.atan2(dx, dz);
          if (dist > 4) {
            n.mesh.position.x += (dx / dist) * 6.4 * dt;
            n.mesh.position.z += (dz / dist) * 6.4 * dt;
          }
          n.hitCd = Math.max(0, (n.hitCd || 0) - dt);
          const rivalArmy = World3D.armyBots.find(a => !a.dead && a.faction !== n.faction &&
            Math.hypot(a.mesh.position.x - n.mesh.position.x, a.mesh.position.z - n.mesh.position.z) < 12);
          if (rivalArmy && n.hitCd <= 0) {
            n.hitCd = 1.3;
            rivalArmy.hp -= 10;
            rivalArmy.lastCombatAt = now;
            this.spawnFloatingText(rivalArmy.mesh.position.x, 3.1, rivalArmy.mesh.position.z, "-10", "dmg");
          }
          World3D.animateHumanoid(n.mesh, 6.4, dt, null, false, n.hitCd > 1.0 ? 0.8 : 0, "punch");
          return;
        }

        // Peleas callejeras ocasionales entre NPCs
        if (!n.fightTarget && Math.random() < 0.002) {
          const other = World3D.npcs.find(o => o.id !== n.id && !o.dead && !o.inTaxi &&
            Math.hypot(o.mesh.position.x - n.mesh.position.x, o.mesh.position.z - n.mesh.position.z) < 9);
          if (other) { n.fightTarget = other; other.fightTarget = n; }
        }
        if (n.fightTarget && !n.fightTarget.dead) {
          const dx = n.fightTarget.mesh.position.x - n.mesh.position.x;
          const dz = n.fightTarget.mesh.position.z - n.mesh.position.z;
          const dist = Math.hypot(dx, dz) || 1;
          n.mesh.rotation.y = Math.atan2(dx, dz);
          if (dist > 2.0) {
            n.mesh.position.x += (dx / dist) * 4.2 * dt;
            n.mesh.position.z += (dz / dist) * 4.2 * dt;
          }
          n.hitCd = Math.max(0, (n.hitCd || 0) - dt);
          if (n.hitCd <= 0 && dist < 2.6) {
            n.hitCd = 1.1;
            n.fightTarget.hp -= 14;
            n.fightTarget.lastHitAt = now;
            this.spawnFloatingText(n.fightTarget.mesh.position.x, 3.0, n.fightTarget.mesh.position.z, "-14", "dmg");
            if (n.fightTarget.hp <= 0) {
              n.fightTarget.dead = true;
              n.fightTarget.respawnAt = now + 22000;
              n.fightTarget.mesh.visible = false;
              n.fightTarget = null;
            }
          }
          World3D.animateHumanoid(n.mesh, 4.2, dt, null, false, n.hitCd > 0.8 ? 0.8 : 0, "punch");
          return;
        }

        // Regeneración fuera de pelea y caminata entre cuadras
        if (n.hp < 60 && now - (n.lastHitAt || 0) > 6000) n.hp = Math.min(60, n.hp + 5 * dt);
        n.turnCd = Math.max(0, (n.turnCd || 0) - dt);
        if (n.turnCd <= 0) {
          n.axis = n.axis === "x" ? "z" : "x";
          n.dir = Math.random() < 0.5 ? 1 : -1;
          n.turnCd = 3.5 + Math.random() * 4;
        }
        if (n.axis === "x") {
          n.mesh.position.x += n.dir * 2.5 * dt;
          if (Math.abs(n.mesh.position.x - n.baseX) > 16) n.dir *= -1;
          n.mesh.rotation.y = n.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          n.mesh.position.z += n.dir * 2.5 * dt;
          if (Math.abs(n.mesh.position.z - n.baseZ) > 16) n.dir *= -1;
          n.mesh.rotation.y = n.dir === 1 ? 0 : Math.PI;
        }
        World3D.animateHumanoid(n.mesh, 2.5, dt);
      } else if (remote) {
        n.mesh.position.x += (remote.x - n.mesh.position.x) * Math.min(1, dt * 10);
        n.mesh.position.z += (remote.z - n.mesh.position.z) * Math.min(1, dt * 10);
        n.mesh.rotation.y = remote.r || 0;
        n.mesh.visible = !remote.d;
      }
    });
    if (state.isHost) BridgeWarEngine.update(dt);

    if (!state.war.active && state.isHost) {
      state.armyHitCd = Math.max(0, (state.armyHitCd || 0) - dt);
      World3D.armyBots.forEach(a => {
        if (a.dead) return;
        const dx = p.x - a.mesh.position.x, dz = p.z - a.mesh.position.z, dist = Math.hypot(dx, dz) || 1;
        const isEnemySide = (a.faction === "pueblo" && p.x > -10 && p.x < 16) || (a.faction === "orden" && p.x < 10 && p.x > -16);
        const isRivalFaction = a.faction !== p.faction && dist < 24;
        if ((isEnemySide || isRivalFaction) && !isHidden && dist < 26) {
          a.mesh.rotation.y = Math.atan2(dx, dz);
          if (state.armyHitCd <= 0) {
            state.armyHitCd = 1.25;
            World3D.spawnTracer(a.mesh.position.x, a.mesh.position.z, a.mesh.rotation.y, false);
            SoundFX.shot(SoundFX.volForDist(dist, 50));
            const dmg = p.inTank ? 3 : 12;
            p.hp = Math.max(0, p.hp - dmg);
            state.shakeTime = 0.14;
            if (p.hp <= 0) this.triggerDeath("hospital");
          }
          World3D.animateHumanoid(a.mesh, 0, dt, null, false, state.armyHitCd > 0.95 ? 0.8 : 0, "gun");
        } else {
          a.mesh.rotation.y = a.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2;
        }
      });
    }

    SoundFX.tickSiren(maxSirenVol);

    if (World3D.petDogMesh) {
      const dx = p.x - World3D.petDogMesh.position.x, dz = p.z - World3D.petDogMesh.position.z, d = Math.hypot(dx, dz);
      if (d > 3.2) { World3D.petDogMesh.position.x += (dx / d) * 8.5 * dt; World3D.petDogMesh.position.z += (dz / d) * 8.5 * dt; World3D.petDogMesh.rotation.y = Math.atan2(dx, dz); }
    }

    // Oficio de taxista para el jugador
    if (state.taxiFare && state.inVehicle?.isTaxi) {
      const d = Math.hypot(state.taxiFare.destX - p.x, state.taxiFare.destZ - p.z);
      if (d <= 9) {
        const pay = Math.round(state.taxiFare.pay * getPayMultiplier());
        p.money += pay; state.sessionEarned += pay;
        this.recordDailyObjective("work");
        this.gainXP(22);
        this.spawnFloatingText(p.x, 3.6, p.z, `+${fmtCOP(pay)}`, "heal");
        showToast(`🚕 ¡Carrera completada! Pasajero pagó ${fmtCOP(pay)}.`);
        state.taxiFare = null;
        if (state.gpsTarget?.isTaxi) state.gpsTarget = null;
        this.saveProfile();
      }
    }

    // Misiones reales con permanencia y requisitos
    if (state.activeMission) {
      const m = state.activeMission;
      const d = Math.hypot(m.destX - p.x, m.destZ - p.z);
      if (d <= 8.5) {
        m.stayMs = (m.stayMs || 0) + dt * 1000;
        const needStay = m.reqStayMs || 4000;
        if (m.stayMs >= needStay) {
          if (m.consumeBag) {
            Object.entries(m.consumeBag).forEach(([k, qty]) => {
              p.bag[k] = Math.max(0, (p.bag[k] || 0) - qty);
            });
          }
          const reward = Math.round(m.rewardMoney * getPayMultiplier());
          p.money += reward; state.sessionEarned += reward;
          this.gainXP(m.rewardXP);
          this.spawnFloatingText(p.x, 3.6, p.z, `+${fmtCOP(reward)}`, "heal");
          showToast(`${m.emoji} ¡Misión completada! +${fmtCOP(reward)}`);
          state.activeMission = null;
          if (state.gpsTarget?.isMission) state.gpsTarget = null;
          this.saveProfile();
        }
      } else {
        m.stayMs = 0;
      }
    }

    const eq = p.equippedWeapon;
    if (World3D.fishingRodGroup) World3D.fishingRodGroup.visible = state.busyAction?.type === "fishing";
    if (World3D.workSackMesh) World3D.workSackMesh.visible = state.busyAction?.type === "work";
    if (World3D.speakerMesh) World3D.speakerMesh.visible = state.radioOn && (p.bag.parlante || 0) > 0 && !p.inTank;
    if (World3D.knifeMesh) World3D.knifeMesh.visible = eq === "knife" && !p.inTank;
    if (World3D.pistolMesh) World3D.pistolMesh.visible = eq === "pistol" && !p.inTank;

    if (state.radioOn && (p.bag.parlante || 0) > 0) SoundFX.tickRadio(state.radioStation, 1, state.radioSyncStart);
    else {
      let bestVol = 0, bestStation = 0, bestSync = null;
      Object.values(state.otherPlayers).forEach(op => {
        if (op.spk) {
          const dist = Math.hypot(op.x - p.x, op.z - p.z);
          const v = SoundFX.volForDist(dist, 42);
          if (v > bestVol) { bestVol = v; bestStation = op.rst || 0; bestSync = typeof op.rStart === "number" ? op.rStart : null; }
        }
      });
      if (bestVol > 0.03) SoundFX.tickRadio(bestStation, bestVol, bestSync);
      else SoundFX.stopRadioAudio();
    }

    if (state.dead && state.respawnEndAt) {
      const remSec = Math.max(0, Math.ceil((state.respawnEndAt - Date.now()) / 1000));
      const btn = document.getElementById("death-respawn-btn");
      if (btn) {
        btn.disabled = remSec > 0;
        btn.textContent = remSec > 0 ? `Espectando... (${remSec}s)` : "Continuar";
      }
    }
  },

  updateWarBoard() {
    const el = document.getElementById("hud-war-board");
    if (!el) return;
    const clock = getGameClock();
    const flagTxt = state.bridgeFlag === "libre" ? "🚩 LIBRE" : `🚩 ${state.bridgeFlag.toUpperCase()}`;
    if (state.war.active) {
      const rem = Math.max(0, (GAME_CONFIG.warIdleEndGameHours || 1) - (clock.totalGameHours - (state.war.lastAttackGameHours || clock.totalGameHours)));
      el.textContent = `⚔️ GUERRA ACTIVA · ${flagTxt} · Fin ~${rem.toFixed(1)}h`;
      el.classList.add("active");
    } else {
      const next = Math.max(0.1, (state.war.nextWarGameHours || 24) - clock.totalGameHours);
      el.textContent = `🕊️ Próxima guerra: ${next.toFixed(1)}h · ${flagTxt}`;
      el.classList.remove("active");
    }
  },

  updateGPSGuide() {
    const el = document.getElementById("hud-gps-guide");
    if (!el) return;
    const p = state.player;
    let target = state.gpsTarget;
    if (!target && state.activeMission) target = { label: state.activeMission.label, x: state.activeMission.destX, z: state.activeMission.destZ };
    if (!target && state.taxiFare) target = { label: `Pasajero a ${state.taxiFare.label}`, x: state.taxiFare.destX, z: state.taxiFare.destZ };
    if (!target && state.worldEvent) target = { label: "Camión blindado", x: state.worldEvent.x, z: state.worldEvent.z };
    if (!target) { el.classList.add("hidden"); return; }
    const dx = target.x - p.x, dz = target.z - p.z, dist = Math.round(Math.hypot(dx, dz));
    const ang = Math.atan2(dx, dz) - p.rotY;
    const dirs = ["⬆️", "↗️", "➡️", "↘️", "⬇️", "↙️", "⬅️", "↖️"];
    const idx = Math.round(((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 4)) % 8;
    const stayTxt = state.activeMission?.stayMs ? ` · ${Math.round(state.activeMission.stayMs / 1000)}s` : "";
    el.textContent = `${dirs[idx]} GPS: ${target.label} (${dist}m${stayTxt})`;
    el.classList.remove("hidden");
  },

  updatePlayer(dt) {
    const p = state.player;
    if (state.dead) return;
    const isHidden = serverNow() < (p.hiddenUntil || 0);
    if (state.busyAction) {
      const b = state.busyAction, prog = Math.min(1, (Date.now() - b.start) / b.dur);
      document.getElementById("action-bar-fill").style.width = `${prog * 100}%`;
      if (prog >= 1) { state.busyAction = null; document.getElementById("action-bar-wrap").classList.add("hidden"); if (b.onDone) b.onDone(); }
      return;
    }

    let forward = 0, turn = 0;
    if (this.keys["w"] || this.keys["arrowup"]) forward += 1;
    if (this.keys["s"] || this.keys["arrowdown"]) forward -= 1;
    if (this.keys["a"] || this.keys["arrowleft"]) turn += 1;
    if (this.keys["d"] || this.keys["arrowright"]) turn -= 1;
    if (joy.active) { forward -= joy.y; turn -= joy.x; }

    const boostActive = serverNow() < (state.energyBoostUntil || 0);
    const boostMult = boostActive ? GAME_CONFIG.economy.energyDrink.boostSpeedMult : 1;

    if (p.inTank) {
      p.rotY += turn * 1.45 * dt;
      const spd = forward * GAME_CONFIG.tankSpeed * boostMult;
      const nx = p.x + Math.sin(p.rotY) * spd * dt, nz = p.z + Math.cos(p.rotY) * spd * dt;
      if (World3D.canMoveTo(nx, nz, 1.9)) { p.x = nx; p.z = nz; }
      if (Math.abs(spd) > 1) {
        const ramDmg = getTankRamDamage(p.level);
        World3D.armyBots.forEach(a => {
          if (!a.dead && Math.hypot(a.mesh.position.x - p.x, a.mesh.position.z - p.z) < 4.2) {
            a.hp -= ramDmg * dt * 2.5;
            a.lastCombatAt = serverNow();
            if (a.hp <= 0) { a.dead = true; a.respawnAt = serverNow() + 14000; a.mesh.visible = false; NetSync.updateEntityDamage("armyBots", a.id, 0, true); }
          }
        });
      }
      World3D.playerMesh.visible = false;
      if (World3D.myTankMesh) {
        World3D.myTankMesh.visible = true;
        World3D.myTankMesh.position.set(p.x, 0, p.z);
        World3D.myTankMesh.rotation.y = p.rotY - Math.PI / 2;
      }
    } else if (state.inVehicle) {
      const car = state.inVehicle;
      const speed = GAME_CONFIG.carSpeed * boostMult;
      const motion = this.getCarMotion(car.mesh.rotation.y, forward, turn, dt, speed);
      const nx = car.mesh.position.x + motion.x, nz = car.mesh.position.z + motion.z;
      if (World3D.canMoveTo(nx, nz, 1.4)) { car.mesh.position.x = nx; car.mesh.position.z = nz; }
      car.mesh.rotation.y = motion.rotY;
      p.x = car.mesh.position.x; p.z = car.mesh.position.z; p.rotY = car.mesh.rotation.y + Math.PI / 2;
      World3D.playerMesh.visible = false;
      if (World3D.myTankMesh) World3D.myTankMesh.visible = false;

      if (car.isTaxi && !state.taxiFare && Math.abs(forward) > 0.2 && Math.random() < 0.008) {
        const dest = World3D.places.filter(pl => ["shop", "hardware", "governor", "gym", "house"].includes(pl.type) &&
          Math.hypot(pl.x - p.x, pl.z - p.z) > 45);
        if (dest.length) {
          const pick = dest[Math.floor(Math.random() * dest.length)];
          const dist = Math.hypot(pick.x - p.x, pick.z - p.z);
          state.taxiFare = {
            label: pick.label, destX: pick.x, destZ: pick.z,
            pay: Math.round(GAME_CONFIG.taxiFareBase + dist * GAME_CONFIG.taxiFarePerMeter)
          };
          state.gpsTarget = { label: `🚕 ${pick.label}`, x: pick.x, z: pick.z, isTaxi: true };
          showToast(`🚕 ¡Pasajero subió! Llévalo a ${pick.label}.`);
        }
      }
    } else {
      p.rotY += turn * 2.5 * dt;
      const sprint = (this.keys["shift"] || state.sprinting) && p.energy > 5 && forward > 0;
      if (sprint) p.energy = Math.max(0, p.energy - dt * 11);
      const spd = (sprint ? GAME_CONFIG.sprintSpeed : GAME_CONFIG.walkSpeed) * boostMult;
      const nx = p.x + Math.sin(p.rotY) * forward * spd * dt, nz = p.z + Math.cos(p.rotY) * forward * spd * dt;
      if (World3D.canMoveTo(nx, nz, 0.75)) { p.x = nx; p.z = nz; }
      World3D.playerMesh.visible = true;
      if (World3D.myTankMesh) World3D.myTankMesh.visible = false;
      World3D.playerMesh.position.set(p.x, 0, p.z);
      World3D.playerMesh.rotation.y = p.rotY;
      state.attackAnimTime = Math.max(0, state.attackAnimTime - dt);
      World3D.animateHumanoid(World3D.playerMesh, Math.abs(forward) * spd, dt, null, state.radioOn && (p.bag.parlante || 0) > 0, state.attackAnimTime / 0.25, state.attackMode);
    }

    World3D.setHumanoidOpacity(World3D.playerMesh, isHidden ? 0.35 : 1.0);
    if (World3D.myTankMesh && p.inTank) World3D.setHumanoidOpacity(World3D.myTankMesh, isHidden ? 0.45 : 1.0);

    if (!state.war.active && Math.abs(p.x) < 12 && Math.abs(p.z) < 9.5) {
      const side = p.x < 0 ? "pueblo" : "orden";
      if (state.lastTollCrossedSide && state.lastTollCrossedSide !== side) {
        if (p.money >= GAME_CONFIG.tollCost) {
          p.money -= GAME_CONFIG.tollCost;
          NetSync.addGovFunds(side, GAME_CONFIG.tollCost);
          showToast(`🚧 Peaje del puente: -${fmtCOP(GAME_CONFIG.tollCost)}`);
        }
      }
      state.lastTollCrossedSide = side;
    }

    const camDist = p.inTank ? 16 : (state.inVehicle ? 12.5 : (state.camMode === 1 ? 18 : 9.5));
    const camHeight = p.inTank ? 8.2 : (state.inVehicle ? 6.2 : (state.camMode === 1 ? 16 : 5.2));
    const yaw = p.rotY + World3D.camYawOffset;
    const tx = p.x - Math.sin(yaw) * camDist, tz = p.z - Math.cos(yaw) * camDist;
    World3D.camera.position.lerp(new THREE.Vector3(tx, camHeight, tz), Math.min(1, dt * 8));
    if (state.shakeTime > 0) { state.shakeTime = Math.max(0, state.shakeTime - dt); World3D.camera.position.x += (Math.random() - 0.5) * 0.45; }
    World3D.camera.lookAt(p.x, p.inTank ? 2.2 : 1.7, p.z);

    let best = null, bestD = 8.5;
    World3D.places.forEach(pl => { const d = Math.hypot(pl.x - p.x, pl.z - p.z); if (d < Math.min(bestD, pl.radius || 8)) { bestD = d; best = pl; } });
    if (!state.inVehicle && !p.inTank) {
      World3D.traffic.forEach(c => {
        if (!c.mesh.visible) return;
        const d = Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z);
        if (d < 6.2 && d < bestD) { bestD = d; best = { type: "car", carRef: c, label: c.isTaxi ? "Taxi (Conducir/Trabajar)" : (c.saved ? "Tu Carro Guardado" : "Carro") }; }
      });
    }
    state.nearbyTarget = best;
    const btn = document.getElementById("interact-btn");
    if (best && !state.inVehicle && !p.inTank) { btn.classList.remove("hidden"); document.getElementById("interact-text").textContent = best.label; }
    else btn.classList.add("hidden");
  },

  startBusy(label, dur, onDone, type = "work") {
    state.busyAction = { label, start: Date.now(), dur, onDone, type };
    document.getElementById("action-bar-label").textContent = label;
    document.getElementById("action-bar-fill").style.width = "0%";
    document.getElementById("action-bar-wrap").classList.remove("hidden");
  },

  interact() {
    const t = state.nearbyTarget, p = state.player;
    if (!t || state.busyAction || state.dead) return;
    if (t.type === "hide_spot") {
      const spotId = t.id;
      if (state.hidingSpotsUsedDay[spotId] === state.dayIndex) return showToast("Ya usaste este escondite hoy. Busca otro.");
      state.hidingSpotsUsedDay[spotId] = state.dayIndex;
      state.activeHideSpotId = spotId;
      p.hiddenUntil = serverNow() + GAME_CONFIG.hideDurationMs;
      p.wantedUntil = 0; state.wantedCity = null;
      if (t.spotRef?.mesh) t.spotRef.mesh.visible = false;
      NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
      showToast("⚫ Oculto por 36s. Nadie te ve.");
      return;
    }
    if (t.type === "car") {
      const c = t.carRef;
      if (c.saved && c.isMine) {
        this.enterVehicle(c, false);
        return;
      }
      if ((p.bag.ganzua || 0) <= 0 && !c.saved) return showToast("Necesitas una ganzúa para robar.");
      if (!c.saved) p.bag.ganzua = Math.max(0, (p.bag.ganzua || 0) - 1);
      this.enterVehicle(c, !c.saved);
      return;
    }
    if (t.type === "flag") {
      if (state.war.active && state.war.flagLockedByPlayer && state.war.flagLockedByPlayer !== p.faction) {
        return showToast("🚩 La bandera está bloqueada durante la guerra.");
      }
      this.startBusy("Reclamando bandera...", 3500, () => {
        NetSync.setFlag(p.faction);
        this.recordDailyObjective("flag");
        this.gainXP(22);
        NetSync.publishPost({ author: "Sistema", faction: p.faction, type: "alert", scope: "global", text: `🚩 ${p.name} reclamó el puente para ${p.faction.toUpperCase()}.` });
        showToast("🚩 ¡Puente reclamado (+10% pagos)!");
      });
      return;
    }
    if (t.type === "raft") {
      const destX = p.x < 0 ? 18 : -18;
      if ((p.bag.cosecha || 0) < 1) return showToast("🛶 Necesitas al menos 1 cosecha para cruzar con carga.");
      this.startBusy("Cruzando balsa con contrabando...", 4500, () => {
        p.x = destX; p.z = GAME_CONFIG.raftZ;
        p.bag.cosecha = Math.max(0, (p.bag.cosecha || 0) - 1);
        const bonus = Math.round(9000 * getPayMultiplier());
        p.money += bonus; state.sessionEarned += bonus;
        this.gainXP(15);
        if (!state.war.active) this.setWanted();
        showToast(`🛶 Cruzaste el río con carga (+${fmtCOP(bonus)}).`);
      });
      return;
    }
    if (t.type === "fishing") {
      this.openModal("🎣 Río — Pesca y Agua", `
        <button class="btn-primary" onclick="Game.closeModal(); Game.startFishing();">Pescar ($1.500)</button>
        <button class="btn-secondary" style="margin-top:8px" onclick="Game.fillBucketWater();">🪣 Llenar balde con agua del río</button>
      `);
      return;
    }
    if (t.type === "farm") {
      this.startBusy("Cosechando...", 4000, () => {
        p.bag.cosecha = (p.bag.cosecha || 0) + 2;
        this.recordDailyObjective("work"); this.gainXP(14);
        showToast("🌾 +2 cosechas.");
      }, "farm");
      return;
    }
    if (t.type === "gym") { this.openGymModal(); return; }
    if (t.type === "cow") { this.openCowModal(t.cowRef); return; }
    if (t.type === "dog") {
      if ((p.bag.hueso || 0) <= 0) return showToast("Necesitas un hueso.");
      p.bag.hueso--; p.hasDog = true; t.dogRef.tamed = true; t.dogRef.mesh.visible = false;
      World3D.spawnPetDog(); showToast("🐶 ¡Perro domesticado!"); this.saveProfile(); return;
    }
    if (t.type === "shop") this.openShopModal("Tienda", GAME_CONFIG.economy.shop, false);
    else if (t.type === "hardware") this.openShopModal("Ferretería", GAME_CONFIG.economy.hardware, false);
    else if (t.type === "illegal") {
      if (p.level < 6) return showToast("Requiere Nivel 6.");
      this.openShopModal("Mercado Clandestino", GAME_CONFIG.economy.blackMarket, true);
    } else if (t.type === "workshop") this.openWorkshopModal();
    else if (t.type === "hospital") {
      const cost = 12000;
      if (p.money < cost) return showToast("Necesitas $12.000.");
      p.money -= cost; p.hp = getMaxHP(); p.hunger = 100; p.thirst = 100; p.energy = 100;
      showToast("🏥 Salud restaurada."); this.updateHUD(); this.saveProfile();
    } else if (t.type === "police_station") this.openPoliceModal();
    else if (t.type === "governor") this.openGovernorModal();
    else if (t.type === "house") this.openHouseModal(t);
  },

  fillBucketWater() {
    const p = state.player;
    if ((p.bag.balde || 0) <= 0) return showToast("Compra un balde vacío en la ferretería.");
    p.bag.balde--;
    p.bag.baldeAgua = (p.bag.baldeAgua || 0) + 1;
    this.closeModal();
    showToast("🪣 Balde llenado con agua del río.");
    this.saveProfile();
    this.updateHUD();
  },

  openCowModal(cow) {
    const p = state.player;
    const stakeTxt = cow.staked ? "📌 Quitar estaca (liberar)" : "📌 Clavar estaca aquí (radio 3m)";
    this.openModal("🐄 Ganadería", `
      <button class="btn-primary" onclick="Game.milkCow('${cow.id}')">🥛 Ordeñar vaca (requiere balde)</button>
      <button class="btn-secondary" style="margin-top:8px" onclick="Game.toggleCowStake('${cow.id}')">${stakeTxt}</button>
      <p style="opacity:0.8;font-size:0.85rem;margin-top:8px;">También puedes cazarla para obtener carne (HP: ${Math.round(cow.hp || 75)}).</p>
    `);
  },

  milkCow(cowId) {
    const cow = World3D.cows.find(c => c.id === cowId);
    const p = state.player;
    if (!cow || cow.dead) return;
    if ((p.bag.balde || 0) <= 0) return showToast("Necesitas un balde vacío.");
    p.bag.balde--;
    p.bag.baldeLeche = (p.bag.baldeLeche || 0) + 1;
    this.gainXP(10);
    this.closeModal();
    showToast("🥛 Balde llenado con leche fresca.");
    this.saveProfile();
    this.updateHUD();
  },

  toggleCowStake(cowId) {
    const cow = World3D.cows.find(c => c.id === cowId);
    const p = state.player;
    if (!cow) return;
    if (!cow.staked) {
      if ((p.bag.cuerda || 0) <= 0) return showToast("Necesitas una cuerda de la ferretería.");
      p.bag.cuerda--;
      cow.staked = true;
      cow.stakeX = p.x;
      cow.stakeZ = p.z;
      cow.mesh.position.set(p.x, 0, p.z);
      if (!cow.stakeMesh) cow.stakeMesh = World3D.placeStakeMarker(p.x, p.z);
      else cow.stakeMesh.position.set(p.x, 0, p.z);
      cow.stakeMesh.visible = true;
      const place = World3D.places.find(pl => pl.id === cow.id);
      if (place) { place.x = p.x; place.z = p.z; }
      showToast("📌 Estaca clavada. La vaca se moverá en un radio de 3m.");
    } else {
      cow.staked = false;
      if (cow.stakeMesh) cow.stakeMesh.visible = false;
      showToast("🐄 Estaca retirada.");
    }
    this.closeModal();
    this.saveProfile();
  },

  startFishing() {
    const p = state.player;
    if (p.rodUses <= 0) {
      if (p.money < GAME_CONFIG.rodRentCost) return showToast("Necesitas $1.500.");
      p.money -= GAME_CONFIG.rodRentCost; p.rodUses = 5;
    }
    this.startBusy("Pescando...", 4500, () => {
      p.rodUses--; p.bag.pescado = (p.bag.pescado || 0) + 1;
      this.recordDailyObjective("work"); this.gainXP(14);
      showToast("🐟 ¡Pescado atrapado!");
    }, "fishing");
  },

  openGymModal() {
    const p = state.player, eco = GAME_CONFIG.economy.gym;
    const remMs = Math.max(0, eco.cooldownMs - (Date.now() - state.lastGymAt));
    this.openModal("💪 Gimnasio", `
      <p>Fuerza: <strong>${p.strength}/${eco.maxStrength}</strong> · Vida máx: <strong>${getMaxHP()}</strong></p>
      <button class="btn-primary" ${remMs > 0 ? "disabled" : ""} onclick="Game.trainGym()">Entrenar (${fmtCOP(eco.cost)} · -${eco.energyCost} ⚡)</button>
    `);
  },

  trainGym() {
    const p = state.player, eco = GAME_CONFIG.economy.gym;
    if (p.money < eco.cost) return showToast("Sin dinero.");
    if (p.energy < eco.energyCost) return showToast("Poca energía.");
    p.money -= eco.cost; p.energy -= eco.energyCost; state.lastGymAt = Date.now();
    this.closeModal();
    this.startBusy("Entrenando...", 4000, () => {
      p.strength = Math.min(eco.maxStrength, p.strength + 2);
      p.hp = Math.min(getMaxHP(), p.hp + 15);
      this.recordDailyObjective("train"); this.gainXP(24);
      showToast(`💪 ¡Fuerza ${p.strength}!`);
    }, "work");
  },

  openShopModal(title, prices, isIllegal) {
    const p = state.player;
    const labels = {
      pan: "🥖 Pan", agua: "💧 Agua", cafe: "☕ Café", botiquin: "🩺 Botiquín",
      pescado: "🐟 Pescado", cosecha: "🌾 Cosecha", leche: "🥛 Leche", carne: "🥩 Carne",
      parlante: "🔊 Parlante", balde: "🪣 Balde vacío", cuerda: "🪢 Cuerda",
      linterna: "🔦 Linterna", martillo: "🔨 Martillo", ganzua: "🗝️ Ganzúa",
      cuchillo: "🔪 Cuchillo", pistola: "🔫 Pistola", municionPesada: "💥 Munición",
      antorcha: "🔥 Antorcha", explosivo: "💣 Explosivo"
    };
    const buyRows = Object.entries(prices).map(([k, price]) =>
      `<div class="shop-row"><span>${labels[k] || k}</span><button class="btn-mini" onclick="Game.buyItem('${k}',${price},${isIllegal})">Comprar ${fmtCOP(price)}</button></div>`
    ).join("");
    const sellRows = ["pescado", "cosecha", "leche", "carne", "baldeLeche"].filter(k => (p.bag[k] || 0) > 0).map(k =>
      `<div class="shop-row"><span>Vender ${labels[k] || k} (${p.bag[k]})</span><button class="btn-mini" onclick="Game.sellItem('${k}')">Vender</button></div>`
    ).join("");
    this.openModal(title, buyRows + (sellRows ? `<hr style="margin:10px 0;opacity:0.25">${sellRows}` : ""));
  },

  buyItem(key, price, isIllegal) {
    const p = state.player;
    if (p.money < price) return showToast("Sin dinero.");
    p.money -= price; p.bag[key] = (p.bag[key] || 0) + 1;
    if (isIllegal && !state.war.active && Math.random() < 0.35) this.setWanted();
    showToast(`Compraste ${key}.`); this.updateHUD(); this.saveProfile();
  },

  sellItem(key) {
    const p = state.player;
    if ((p.bag[key] || 0) <= 0) return;
    const base = { pescado: 9500, cosecha: 7500, leche: 8500, carne: 12000, baldeLeche: 14000 }[key] || 7000;
    const val = Math.round(base * getPayMultiplier());
    p.bag[key]--;
    if (key === "baldeLeche") p.bag.balde = (p.bag.balde || 0) + 1;
    p.money += val; state.sessionEarned += val;
    this.recordDailyObjective("sell"); this.gainXP(10);
    showToast(`Vendiste ${key} por ${fmtCOP(val)}.`); this.updateHUD(); this.saveProfile();
  },

  openWorkshopModal() {
    const p = state.player, v = GAME_CONFIG.economy.vehicles;
    this.openModal("🔧 Taller", `
      <button class="btn-primary" onclick="Game.buyCar()">Comprar Carro (${fmtCOP(v.carPrice)})</button>
      ${p.ownedCar ? `<button class="btn-secondary" style="margin-top:8px" onclick="Game.sellCar()">Vender Carro (${fmtCOP(v.carSellRefund)})</button>` : ""}
      <button class="btn-secondary" style="margin-top:8px" onclick="Game.repairCar()">Reparar / Nitro ($18.000)</button>
    `);
  },

  buyCar() {
    const p = state.player, price = GAME_CONFIG.economy.vehicles.carPrice;
    if (p.money < price) return showToast("Sin dinero.");
    p.money -= price;
    p.ownedCar = { color: p.faction === "orden" ? 0x2563eb : 0xf59e0b, neon: true };
    const garageId = "garage_" + cleanUser(p.user);
    p.garagedCar = { id: garageId, x: p.x + 4, z: p.z, rotY: p.rotY, color: p.ownedCar.color, neon: true };
    World3D.restoreGaragedCar();
    this.updateVehicleButtons(); this.closeModal(); this.saveProfile();
    showToast("🚗 ¡Carro comprado y listo en tu garaje!");
  },

  sellCar() {
    const p = state.player;
    if (!p.ownedCar) return;
    const oldId = p.garagedCar?.id || ("garage_" + cleanUser(p.user));
    p.money += GAME_CONFIG.economy.vehicles.carSellRefund;
    p.ownedCar = null; p.garagedCar = null;
    if (state.inVehicle?.id === oldId) state.inVehicle = null;
    const idx = World3D.traffic.findIndex(t => t.id === oldId);
    if (idx >= 0) { World3D.scene.remove(World3D.traffic[idx].mesh); World3D.traffic.splice(idx, 1); }
    NetSync.updateDrivenCar(oldId, 0, 0, 0, false, true);
    this.updateVehicleButtons(); this.closeModal(); this.saveProfile();
    showToast("Carro vendido.");
  },

  repairCar() {
    const p = state.player;
    if (p.money < 18000) return showToast("Sin dinero.");
    p.money -= 18000;
    if (p.ownedCar) p.ownedCar.neon = true;
    showToast("🔧 Carro listo."); this.closeModal(); this.saveProfile();
  },

  openPoliceModal() {
    const p = state.player, fine = 25000;
    this.openModal("🚔 Policía", `
      <p>Estado: ${serverNow() < (p.wantedUntil || 0) ? "🚨 Buscado" : "Limpio"}</p>
      <button class="btn-primary" onclick="Game.payFine(${fine})">Pagar multa (${fmtCOP(fine)})</button>
    `);
  },

  payFine(fine) {
    const p = state.player;
    if (p.money < fine) return showToast("Sin dinero.");
    p.money -= fine; p.wantedUntil = 0; state.wantedCity = null;
    NetSync.addGovFunds(p.faction, fine);
    showToast("Multa pagada."); this.closeModal(); this.updateHUD(); this.saveProfile();
  },

  openGovernorModal() {
    const p = state.player, funds = state.govFunds[p.faction] || 0, tankCfg = GAME_CONFIG.economy.vehicles;
    const canTank = p.level >= tankCfg.tankMinLevel;
    const burningHouseId = Object.entries(state.burningHouses || {}).find(([, until]) => serverNow() < until)?.[0];
    this.openModal("🏛️ Gobernación", `
      <p>Fondo ${p.faction.toUpperCase()}: <strong>${fmtCOP(funds)}</strong></p>
      <button class="btn-primary" onclick="Game.donateGov(25000)">Donar $25.000 (+XP)</button>
      <button class="btn-secondary" style="margin-top:8px" onclick="Game.claimSubsidy()">Subsidio ($18.000)</button>
      ${burningHouseId ? `<button class="btn-secondary" style="margin-top:8px" onclick="Game.extinguishHouse('${burningHouseId}')">🧯 Apagar incendio (${fmtCOP(GAME_CONFIG.economy.houses.govRepairCost)})</button>` : ""}
      <hr style="margin:10px 0;opacity:0.25">
      <button class="btn-primary" ${!canTank || p.ownedTank ? "disabled" : ""} onclick="Game.buyTank()">${p.ownedTank ? "Tanque ya adquirido" : `Comprar Tanque Nv.${tankCfg.tankMinLevel}+ (${fmtCOP(tankCfg.tankPrice)})`}</button>
    `);
  },

  extinguishHouse(houseId) {
    const p = state.player, cost = GAME_CONFIG.economy.houses.govRepairCost;
    if (p.money < cost) return showToast("Sin dinero para apagar el incendio.");
    p.money -= cost;
    delete state.burningHouses[houseId];
    World3D.updateHouseVisuals();
    this.closeModal(); this.saveProfile(); this.updateHUD();
    showToast("🧯 Incendio apagado.");
  },

  buyTank() {
    const p = state.player, cfg = GAME_CONFIG.economy.vehicles;
    if (p.level < cfg.tankMinLevel) return showToast(`Requiere Nivel ${cfg.tankMinLevel}.`);
    if (p.money < cfg.tankPrice) return showToast("Sin dinero.");
    p.money -= cfg.tankPrice; p.ownedTank = { boughtAt: Date.now() }; p.inTank = true;
    World3D.spawnMyTank();
    this.updateWeaponUI(); this.updateVehicleButtons(); this.closeModal(); this.saveProfile();
    showToast("🛡️ ¡Tanque comprado!");
  },

  donateGov(amt) {
    const p = state.player, now = Date.now();
    if (now - state.lastGovDonateAt < GAME_CONFIG.govDonateCooldownMs) return showToast("Espera un momento para volver a donar.");
    if (p.money < amt) return showToast("Sin dinero.");
    p.money -= amt; state.lastGovDonateAt = now;
    NetSync.addGovFunds(p.faction, amt); this.gainXP(GAME_CONFIG.govDonateXP);
    showToast(`Donaste ${fmtCOP(amt)}.`); this.closeModal(); this.updateHUD(); this.saveProfile();
  },

  claimSubsidy() {
    const p = state.player;
    if (p.money > 40000) return showToast("Solo disponible con saldo bajo.");
    p.money += 18000; showToast("Subsidio +$18.000."); this.closeModal(); this.updateHUD(); this.saveProfile();
  },

  openHouseModal(place) {
    const p = state.player, h = state.houses[place.id] || { progress: place.kind === "built_house" ? 100 : 0, owner: null, level: 1, hp: 320 };
    const lvl = Math.max(1, Math.min(3, Number(h.level || 1)));
    const cfg = GAME_CONFIG.economy.houses.levels[lvl];
    const nextCfg = GAME_CONFIG.economy.houses.levels[lvl + 1];
    const isOwner = h.owner === p.user;
    const isBurning = serverNow() < (state.burningHouses[place.id] || 0);
    let html = `<p>Estado: <strong>${h.progress || 0}%</strong> · Nv.<strong>${lvl}</strong> (${cfg.name}) · Dueño: <strong>${h.owner ? "@" + h.owner : "Libre"}</strong></p>`;
    if (!h.owner) html += `<button class="btn-primary" onclick="Game.buyHouse('${place.id}',${place.price || 160000})">Comprar (${fmtCOP(place.price || 160000)})</button>`;
    if (isOwner && (h.progress || 0) < 100) html += `<button class="btn-secondary" style="margin-top:8px" onclick="Game.buildHouseStep('${place.id}')">Construir (+35%)</button>`;
    if (isOwner && (h.progress || 0) >= 100 && nextCfg) html += `<button class="btn-primary" style="margin-top:8px" onclick="Game.upgradeHouse('${place.id}')">Mejorar a Nv.${lvl + 1} (${fmtCOP(nextCfg.upgradeCost)})</button>`;
    if (isOwner) html += `<button class="btn-secondary" style="margin-top:8px" onclick="Game.openVaultModal('${place.id}')">🔐 Bóveda</button>`;
    if (isBurning && (p.bag.baldeAgua || 0) > 0) html += `<button class="btn-primary" style="margin-top:8px" onclick="Game.useBucketOnFire('${place.id}')">🪣 Apagar con balde de agua</button>`;
    if (!isOwner && h.owner && (h.progress || 0) >= 100) html += `<button class="btn-danger" style="margin-top:8px" onclick="Game.raidHouse('${place.id}')">🔥 Asaltar / Quemar</button>`;
    this.openModal(place.label || "Propiedad", html);
  },

  useBucketOnFire(houseId) {
    const p = state.player;
    if ((p.bag.baldeAgua || 0) <= 0) return showToast("Necesitas un balde con agua.");
    p.bag.baldeAgua--;
    p.bag.balde = (p.bag.balde || 0) + 1;
    delete state.burningHouses[houseId];
    World3D.updateHouseVisuals();
    this.gainXP(18);
    this.closeModal(); this.saveProfile(); this.updateHUD();
    showToast("🪣 ¡Incendio apagado con balde de agua!");
  },

  buyHouse(id, price) {
    const p = state.player;
    if (p.money < price) return showToast("Sin dinero.");
    p.money -= price;
    const cur = state.houses[id] || { progress: 100, level: 1 };
    NetSync.saveHouse(id, { ...cur, owner: p.user, level: cur.level || 1, hp: GAME_CONFIG.economy.houses.levels[cur.level || 1].maxHp });
    showToast("🏡 ¡Propiedad comprada!"); this.closeModal(); this.saveProfile();
  },

  buildHouseStep(id) {
    const p = state.player;
    if (p.money < 25000) return showToast("Sin dinero.");
    p.money -= 25000;
    const cur = state.houses[id] || { progress: 0, owner: p.user, level: 1 };
    const nextProg = Math.min(100, (cur.progress || 0) + 35);
    NetSync.saveHouse(id, { ...cur, progress: nextProg, level: cur.level || 1, hp: GAME_CONFIG.economy.houses.levels[cur.level || 1].maxHp });
    this.gainXP(20); showToast(`🧱 Construcción ${nextProg}%.`); this.closeModal(); this.saveProfile();
  },

  upgradeHouse(id) {
    const p = state.player, cur = state.houses[id];
    if (!cur || cur.owner !== p.user) return;
    const lvl = Math.max(1, Math.min(3, Number(cur.level || 1)));
    const nextCfg = GAME_CONFIG.economy.houses.levels[lvl + 1];
    if (!nextCfg) return;
    if (p.money < nextCfg.upgradeCost) return showToast("Sin dinero para mejorar.");
    p.money -= nextCfg.upgradeCost;
    NetSync.saveHouse(id, { ...cur, level: lvl + 1, hp: nextCfg.maxHp, progress: 100 });
    this.gainXP(35); showToast(`🏰 Casa mejorada a Nv.${lvl + 1} (${nextCfg.name}).`); this.closeModal(); this.saveProfile();
  },

  openVaultModal(houseId) {
    const p = state.player, h = state.houses[houseId] || { level: 1 };
    const slots = GAME_CONFIG.economy.houses.levels[Math.max(1, Math.min(3, h.level || 1))].vaultSlots;
    const vMoney = p.vault?.money || 0;
    this.openModal("🔐 Bóveda Privada", `
      <p>Saldo: <strong>${fmtCOP(vMoney)}</strong> · Capacidad: <strong>${slots}</strong></p>
      <button class="btn-primary" onclick="Game.vaultMoveMoney(25000,true)">Guardar $25.000</button>
      <button class="btn-secondary" style="margin-top:8px" onclick="Game.vaultMoveMoney(25000,false)">Retirar $25.000</button>
    `);
  },

  vaultMoveMoney(amt, deposit) {
    const p = state.player;
    p.vault = p.vault || { money: 0, items: {} };
    if (deposit) {
      if (p.money < amt) return showToast("Sin dinero.");
      p.money -= amt; p.vault.money += amt;
    } else {
      const take = Math.min(amt, p.vault.money || 0);
      if (take <= 0) return showToast("Bóveda vacía.");
      p.vault.money -= take; p.money += take;
    }
    this.openVaultModal(getMyOwnedHouseId()); this.updateHUD(); this.saveProfile();
  },

  raidHouse(id) {
    const p = state.player, h = state.houses[id];
    if (!h || !h.owner) return;
    if ((p.bag.antorcha || 0) <= 0 && (p.bag.explosivo || 0) <= 0) return showToast("Necesitas antorcha o explosivo.");
    if ((p.bag.antorcha || 0) > 0) p.bag.antorcha--; else p.bag.explosivo--;
    const lvl = Math.max(1, Math.min(3, Number(h.level || 1)));
    const def = GAME_CONFIG.economy.houses.levels[lvl].defense;
    const burnMs = Math.round(GAME_CONFIG.economy.houses.burnDurationMs * (1 - def * 0.4));
    state.burningHouses[id] = serverNow() + burnMs;
    World3D.updateHouseVisuals();
    if (!state.war.active) this.setWanted();
    const loot = Math.round(18000 * (1 - def * 0.5));
    p.money += loot; state.sessionEarned += loot; this.gainXP(22);
    showToast(`🔥 ¡Casa en llamas! Botín ${fmtCOP(loot)}.`); this.closeModal(); this.saveProfile();
  },

  enterVehicle(car, stolen = false) {
    const p = state.player;
    state.inVehicle = car;
    car.parked = false;
    car.driver = p.user;
    if (stolen) {
      p.stolenCar = { id: car.id, x: car.mesh.position.x, z: car.mesh.position.z, rotY: car.mesh.rotation.y, color: car.color, neon: !!car.neon };
      if (!state.war.active) this.setWanted();
      showToast("🚗 Robaste el carro.");
    } else if (car.isTaxi) {
      showToast("🚕 Subiste al taxi. ¡Conduce para recoger pasajeros!");
    } else {
      showToast("🚗 Subiste al carro.");
    }
    this.updateVehicleButtons();
    NetSync.updateDrivenCar(car.id, car.mesh.position.x, car.mesh.position.z, car.mesh.rotation.y, false);
    NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
  },

  storeCurrentCar() {
    const p = state.player;
    if (!state.inVehicle) return;
    const car = state.inVehicle;
    const garageId = "garage_" + cleanUser(p.user);
    p.ownedCar = { color: car.color || p.ownedCar?.color || 0xef4444, neon: !!(car.neon || p.ownedCar?.neon) };
    p.garagedCar = {
      id: garageId,
      x: car.mesh.position.x,
      z: car.mesh.position.z,
      rotY: car.mesh.rotation.y,
      color: p.ownedCar.color,
      neon: p.ownedCar.neon
    };
    const prevId = car.id;
    car.id = garageId;
    car.saved = true;
    car.isMine = true;
    car.parked = true;
    car.driver = null;
    if (prevId !== garageId) {
      NetSync.updateDrivenCar(prevId, car.mesh.position.x, car.mesh.position.z, car.mesh.rotation.y, true);
    }
    NetSync.updateDrivenCar(garageId, car.mesh.position.x, car.mesh.position.z, car.mesh.rotation.y, true);
    state.inVehicle = null;
    World3D.restoreGaragedCar();
    this.updateVehicleButtons();
    this.saveProfile();
    NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
    showToast("🅿️ Carro guardado en tu garaje.");
  },

  exitVehicle() {
    const p = state.player;
    if (p.inTank) {
      p.inTank = false;
      this.updateWeaponUI();
      this.updateVehicleButtons();
      NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
      showToast("Bajaste del tanque.");
      return true;
    }
    if (!state.inVehicle) return false;
    const car = state.inVehicle;
    car.parked = true;
    car.driver = null;
    if (car.saved || car.isMine) {
      p.garagedCar = {
        id: car.id, x: car.mesh.position.x, z: car.mesh.position.z,
        rotY: car.mesh.rotation.y, color: car.color, neon: !!car.neon
      };
    }
    p.x = car.mesh.position.x + 2.6; p.z = car.mesh.position.z;
    if (car.stolen) p.stolenCar = { id: car.id, x: car.mesh.position.x, z: car.mesh.position.z, rotY: car.mesh.rotation.y, color: car.color, neon: !!car.neon };
    NetSync.updateDrivenCar(car.id, car.mesh.position.x, car.mesh.position.z, car.mesh.rotation.y, true);
    state.inVehicle = null;
    this.updateVehicleButtons();
    NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
    showToast("Bajaste del vehículo.");
    return true;
  },

  toggleMyCar() {
    const p = state.player;
    const garageId = "garage_" + cleanUser(p.user);
    if (!p.ownedCar && !p.garagedCar) return showToast("Compra o guarda un carro primero.");
    if (state.inVehicle?.id === garageId) { this.exitVehicle(); return; }
    if (state.inVehicle && !this.exitVehicle()) return;
    p.garagedCar = p.garagedCar || { id: garageId, x: p.x + 3.5, z: p.z, rotY: p.rotY, color: p.ownedCar.color, neon: !!p.ownedCar.neon };
    p.garagedCar.id = garageId;
    p.garagedCar.x = p.x + 3.5;
    p.garagedCar.z = p.z;
    p.garagedCar.rotY = p.rotY;
    World3D.restoreGaragedCar();
    const myCar = World3D.traffic.find(t => t.id === garageId);
    if (myCar) {
      myCar.saved = true;
      myCar.isMine = true;
      this.enterVehicle(myCar, false);
      showToast("🚗 Llamaste tu carro.");
    }
  },

  updateVehicleButtons() {
    const p = state.player, inCar = !!state.inVehicle;
    const hasCar = !!(p.ownedCar || p.garagedCar);
    document.getElementById("btn-spawn-car").classList.toggle("hidden", !hasCar && !inCar);
    document.getElementById("btn-toggle-tank").classList.toggle("hidden", !p.ownedTank);
    document.getElementById("btn-honk").classList.toggle("hidden", !inCar && !p.inTank);
    document.getElementById("btn-store-car").classList.toggle("hidden", !inCar);
    document.getElementById("btn-exit-car").classList.toggle("hidden", !inCar && !p.inTank);
  },

  triggerDeath(cause = "hospital") {
    if (state.dead) return;
    const p = state.player;
    state.dead = true; state.deathCause = cause; state.respawnEndAt = Date.now() + 5000;
    const lost = Math.round(p.money * 0.14); p.money = Math.max(0, p.money - lost);
    if (cause === "jail") { p.wantedUntil = 0; state.wantedCity = null; }
    document.getElementById("death-title").textContent = cause === "jail" ? "🚔 ARRESTADO" : "💀 FUERA DE COMBATE";
    document.getElementById("death-msg").textContent = cause === "jail" ? `Multa/fianza: -${fmtCOP(lost)}.` : `Perdiste ${fmtCOP(lost)} en mano.`;
    document.getElementById("death-summary").textContent = `Ganado: ${fmtCOP(state.sessionEarned)} · XP: +${state.sessionXP}`;
    document.getElementById("death-screen").classList.remove("hidden");
    this.saveProfile();
  },

  respawnAfterDown() {
    if (Date.now() < state.respawnEndAt) return;
    const p = state.player;
    state.dead = false; state.inVehicle = null; p.inTank = false;
    p.hp = getMaxHP(); p.hunger = Math.max(55, p.hunger); p.thirst = Math.max(55, p.thirst); p.energy = 100;
    p.x = p.faction === "orden" ? 47 : -47; p.z = -14.5;
    document.getElementById("death-screen").classList.add("hidden");
    this.updateWeaponUI(); this.updateVehicleButtons(); this.updateHUD();
    NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
  },

  ensureDailyObjectives() {
    const p = state.player;
    if (!p.dailyObjectives || p.dailyObjectives.day !== state.dayIndex) {
      p.dailyObjectives = { day: state.dayIndex, progress: { work: 0, sell: 0, train: 0, flag: 0 }, claimed: {} };
    }
  },

  recordDailyObjective(id) { this.ensureDailyObjectives(); state.player.dailyObjectives.progress[id] = (state.player.dailyObjectives.progress[id] || 0) + 1; },

  claimObjective(id) {
    this.ensureDailyObjectives();
    const def = DAILY_OBJECTIVES.find(o => o.id === id), d = state.player.dailyObjectives;
    if (!def || d.claimed[id] || (d.progress[id] || 0) < def.target) return;
    d.claimed[id] = true;
    state.player.money += def.rewardMoney; state.sessionEarned += def.rewardMoney;
    this.gainXP(def.rewardXP); SoundFX.coin(1);
    showToast(`🎯 Recompensa ${fmtCOP(def.rewardMoney)}!`); PhoneUI.render(); this.updateHUD(); this.saveProfile();
  },

  gainXP(amt) {
    const p = state.player; p.xp += amt; state.sessionXP += amt;
    while (p.xp >= p.level * 100) { p.xp -= p.level * 100; p.level++; p.hp = getMaxHP(); showToast(`⭐ ¡Nivel ${p.level}!`); }
    p.power = p.level * 12 + p.strength * 2;
    if (p.level >= 10) p.verified = true;
  },

  openChatPrompt() {
    this.openModal("💬 Mensaje rápido", `<input id="quick-chat-input" type="text" maxlength="80" placeholder="Escribe..." style="width:100%;padding:10px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:#0f172a;color:#fff" /><button class="btn-primary" style="margin-top:10px" onclick="Game.sendQuickChat()">Enviar</button>`);
  },

  sendQuickChat() {
    const inp = document.getElementById("quick-chat-input"), txt = (inp?.value || "").trim();
    if (!txt) return;
    state.chatBubbles[state.playerId] = { text: txt, ts: serverNow() };
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    this.closeModal();
  },

  openBigMap() { PhoneUI.open("gps"); },
  cycleCamera() { state.camMode = (state.camMode + 1) % 2; document.getElementById("cam-label").textContent = state.camMode === 0 ? "N" : "A"; },
  toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); },
  openModal(title, html) { document.getElementById("modal-title").textContent = title; document.getElementById("modal-body").innerHTML = html; document.getElementById("action-modal").classList.remove("hidden"); },
  closeModal() { document.getElementById("action-modal").classList.add("hidden"); },
  saveProfile() { if (state.player.user) NetSync.saveUserProfile(state.player.user, state.player); },

  updateHUD() {
    const p = state.player, now = serverNow();
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-badge").classList.toggle("hidden", !(p.verified || p.level >= 10));
    document.getElementById("hud-wanted").classList.toggle("hidden", !(now < (p.wantedUntil || 0) && now >= (p.hiddenUntil || 0)));
    document.getElementById("hud-money").textContent = fmtCOP(p.money);
    document.getElementById("hud-level").textContent = p.level;
    const hr = Math.floor(state.dayTime * 24), mn = Math.floor((state.dayTime * 24 - hr) * 60);
    document.getElementById("hud-time").textContent = `${hr < 6 || hr > 19 ? "🌙" : "☀️"} ${String(hr).padStart(2, "0")}:${String(mn).padStart(2, "0")}`;
    document.getElementById("hud-zone").textContent = Math.abs(p.x) < 13 ? "📍 Puente" : (p.x < 0 ? "📍 Pueblo" : "📍 Orden");
    document.getElementById("bar-hp").style.width = `${Math.max(0, Math.min(100, (p.hp / getMaxHP()) * 100))}%`;
    document.getElementById("bar-hunger").style.width = `${p.hunger}%`;
    document.getElementById("bar-thirst").style.width = `${p.thirst}%`;
    document.getElementById("bar-energy").style.width = `${p.energy}%`;
    this.updateWarBoard();
    this.updateGPSGuide();
  },

  drawMapCanvas(canvas, isBig = false) {
    if (!canvas || !window.World3D) return;
    const ctx = canvas.getContext("2d"), w = canvas.width, h = canvas.height, scale = w / (GAME_CONFIG.worldHalf * 2);
    const toX = x => (x + GAME_CONFIG.worldHalf) * scale, toY = z => (z + GAME_CONFIG.worldHalf) * scale;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = "#365314"; ctx.fillRect(0, 0, w * 0.5, h);
    ctx.fillStyle = "#1e3a8a"; ctx.fillRect(w * 0.5, 0, w * 0.5, h);
    ctx.fillStyle = "#0284c7"; ctx.fillRect(toX(-12), 0, 24 * scale, h);

    ctx.fillStyle = "#334155";
    ctx.fillRect(toX(-156), toY(-7.5), 312 * scale, 15 * scale);
    [-138, -92, -46, 46, 92, 138].forEach(z => {
      ctx.fillRect(toX(-156), toY(z - 5), 134 * scale, 10 * scale);
      ctx.fillRect(toX(22), toY(z - 5), 134 * scale, 10 * scale);
    });
    [-152, -110, -68, -26, 26, 68, 110, 152].forEach(x => {
      ctx.fillRect(toX(x - 4.5), toY(-143), 9 * scale, 286 * scale);
    });

    ctx.fillStyle = "#94a3b8"; ctx.fillRect(toX(-14), toY(-8.5), 28 * scale, 17 * scale);

    ctx.font = `${isBig ? 13 : 8}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    World3D.places.forEach(pl => {
      const houseData = state.houses?.[pl.id];
      const isMine = !!(houseData && houseData.owner === state.player.user);
      if (isMine) {
        ctx.fillStyle = "rgba(34,197,94,0.45)";
        ctx.beginPath();
        ctx.arc(toX(pl.x), toY(pl.z), isBig ? 9 : 5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (pl.type === "hide_spot" && !isBig) return;
      const emoji = isMine ? "🟢" : (pl.emoji || "📍");
      ctx.fillText(emoji, toX(pl.x), toY(pl.z));
    });

    World3D.traffic.filter(c => c.isTaxi && c.mesh?.visible).forEach(tx => {
      ctx.fillText("🚕", toX(tx.mesh.position.x), toY(tx.mesh.position.z));
    });

    if (state.gpsTarget) {
      ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(toX(state.player.x), toY(state.player.z)); ctx.lineTo(toX(state.gpsTarget.x), toY(state.gpsTarget.z)); ctx.stroke();
      ctx.fillText("🎯", toX(state.gpsTarget.x), toY(state.gpsTarget.z));
    }

    Object.values(state.otherPlayers).forEach(op => {
      ctx.fillStyle = op.faction === "orden" ? "#60a5fa" : "#facc15";
      ctx.beginPath(); ctx.arc(toX(op.x), toY(op.z), isBig ? 5 : 3, 0, Math.PI * 2); ctx.fill();
    });

    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(toX(state.player.x), toY(state.player.z), isBig ? 6 : 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#ef4444"; ctx.lineWidth = 2; ctx.stroke();
  },

  updateLabels() {
    const layer = document.getElementById("labels-layer");
    if (!layer || !World3D.camera) return;
    const w = window.innerWidth, h = window.innerHeight, proj = v => { const c = v.clone().project(World3D.camera); return c.z > 1 ? null : { x: (c.x * 0.5 + 0.5) * w, y: (-c.y * 0.5 + 0.5) * h }; };
    const items = [];
    const pushLabel = (x, y, z, text, cls = "") => { const pt = proj(new THREE.Vector3(x, y, z)); if (pt && pt.x > -80 && pt.x < w + 80 && pt.y > -40 && pt.y < h + 40) items.push(`<div class="world-label ${cls}" style="transform:translate(${pt.x}px,${pt.y}px)">${escapeHTML(text)}</div>`); };

    const myBubble = state.chatBubbles[state.playerId];
    if (myBubble && serverNow() - myBubble.ts < 8000) pushLabel(state.player.x, state.player.inTank ? 4.2 : 3.8, state.player.z, myBubble.text, "chat");
    Object.entries(state.otherPlayers).forEach(([id, op]) => {
      if (Math.hypot(op.x - state.player.x, op.z - state.player.z) > 65) return;
      const b = state.chatBubbles[id];
      const tag = `${op.verified ? "✓ " : ""}${op.name}${op.hid ? " 🕶️" : ""}${op.wnt ? " 🚨" : ""}${op.tank ? " 🛡️" : ""}`;
      pushLabel(op.x, op.tank ? 4.2 : 3.7, op.z, tag, op.faction === "orden" ? "orden" : "pueblo");
      if (b && serverNow() - b.ts < 8000) pushLabel(op.x, 4.5, op.z, b.text, "chat");
    });
    World3D.armyBots.forEach(a => { if (!a.dead && Math.hypot(a.mesh.position.x - state.player.x, a.mesh.position.z - state.player.z) < 42) pushLabel(a.mesh.position.x, 3.6, a.mesh.position.z, `${a.label} ${Math.round(a.hp)}HP`, a.faction); });
    World3D.policeBots.forEach(pb => { if (!pb.dead && Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) < 38) pushLabel(pb.mesh.position.x, 3.6, pb.mesh.position.z, pb.label, "orden"); });
    World3D.cows.forEach(c => { if (!c.dead && Math.hypot(c.mesh.position.x - state.player.x, c.mesh.position.z - state.player.z) < 28) pushLabel(c.mesh.position.x, 2.7, c.mesh.position.z, c.staked ? "📌🐄 (3m)" : "🐄", ""); });
    World3D.bulls.forEach(b => { if (!b.dead && Math.hypot(b.mesh.position.x - state.player.x, b.mesh.position.z - state.player.z) < 28) pushLabel(b.mesh.position.x, 2.8, b.mesh.position.z, "🐂", ""); });
    if (state.worldEvent) pushLabel(state.worldEvent.x, 4.2, state.worldEvent.z, "💰 CAMIÓN $95.000", "chat");

    state.floatingTexts = state.floatingTexts.filter(ft => ft.life > 0);
    state.floatingTexts.forEach(ft => {
      ft.life -= 0.018;
      ft.y += 0.035;
      pushLabel(ft.x, ft.y, ft.z, ft.text, `dmg-float ${ft.cls}`);
    });
    layer.innerHTML = items.join("");
  },

  loop(now) {
    if (!state.started) return;
    const dt = Math.min(0.05, (now - this.lastTime) / 1000); this.lastTime = now;
    this.updatePlayer(dt); this.updateWorld(dt);
    World3D.interpolateOtherPlayers(dt);
    World3D.tracers.forEach(tr => { tr.life -= dt; if (tr.life <= 0) World3D.scene.remove(tr.mesh); });
    World3D.tracers = World3D.tracers.filter(tr => tr.life > 0);
    World3D.renderer.render(World3D.scene, World3D.camera);
    this.updateLabels();

    this.netAccum += dt; this.hostAccum += dt; this.hudAccum += dt; this.uiAccum += dt; this.saveAccum += dt; this.eventAccum += dt;
    if (this.netAccum >= GAME_CONFIG.netPlayerMs / 1000) { this.netAccum = 0; NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY); }
    if (this.hostAccum >= GAME_CONFIG.netHostMs / 1000) { this.hostAccum = 0; NetSync.ensureHostClaim(); if (state.isHost) NetSync.pushEntities(); }
    if (this.hudAccum >= 0.25) { this.hudAccum = 0; this.updateHUD(); this.drawMapCanvas(document.getElementById("minimap-canvas"), false); }
    if (this.uiAccum >= 1.0 && !document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "gps") { this.uiAccum = 0; this.drawMapCanvas(document.getElementById("bigmap-canvas"), true); }
    if (this.saveAccum >= 25) { this.saveAccum = 0; this.saveProfile(); }
    if (this.eventAccum >= 180) { this.eventAccum = 0; if (state.isHost && !state.worldEvent) NetSync.spawnWorldEvent(); }
    requestAnimationFrame(t => this.loop(t));
  }
};

const PhoneUI = {
  tab: "social",
  open(tab = null) { if (tab) this.tab = tab; document.getElementById("phone-modal").classList.remove("hidden"); this.render(); },
  close() { document.getElementById("phone-modal").classList.add("hidden"); },
  switchTab(tab) { this.tab = tab; document.querySelectorAll(".phone-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab)); this.render(); },
  render() {
    const body = document.getElementById("phone-content");
    if (this.tab === "social") this.renderSocial(body);
    else if (this.tab === "gps") this.renderGPS(body);
    else if (this.tab === "objectives") this.renderObjectives(body);
    else if (this.tab === "contacts") this.renderContacts(body);
    else if (this.tab === "bag") this.renderBag(body);
    else if (this.tab === "bank") this.renderBank(body);
    else if (this.tab === "stats") this.renderStats(body);
  },
  renderSocial(body) {
    const posts = state.socialPosts.slice(0, 25).map(post => `<div class="post-card"><strong>${escapeHTML(post.author || "Jugador")}</strong> <small>(${escapeHTML(post.scope || "global")})</small><p>${escapeHTML(post.text || "")}</p></div>`).join("");
    body.innerHTML = `<textarea id="post-input" rows="2" placeholder="Publicar en la red..." style="width:100%;border-radius:10px;padding:8px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2)"></textarea><button class="btn-primary" style="margin-top:6px" onclick="PhoneUI.publish()">Publicar</button><div style="margin-top:10px">${posts || "<p>Sin publicaciones.</p>"}</div>`;
  },
  publish() { const t = (document.getElementById("post-input")?.value || "").trim(); if (!t) return; NetSync.publishPost({ author: state.player.name, faction: state.player.faction, type: "post", scope: "global", text: t }); document.getElementById("post-input").value = ""; },
  renderGPS(body) {
    const missionCounts = state.missionDailyCounts.dayKey === String(state.dayIndex) ? state.missionDailyCounts.counts : {};
    const mHtml = SHORT_MISSIONS.map(m => {
      const doneCount = missionCounts[m.id] || 0;
      const left = Math.max(0, (m.dailyLimit || 3) - doneCount);
      const reqs = Object.entries(m.requiresBag || {}).map(([k, q]) => `${q} ${k}`).join(", ");
      return `<button class="btn-secondary" style="margin-bottom:6px;text-align:left" onclick="PhoneUI.startMission('${m.id}')">${m.emoji} ${m.label} (${fmtCOP(m.rewardMoney)}) · Restan: ${left}/${m.dailyLimit || 3}${reqs ? `<br><small>Requiere: ${reqs}</small>` : ""}</button>`;
    }).join("");
    const places = World3D.places.filter(pl => ["shop", "hardware", "workshop", "governor", "police_station", "hospital", "gym", "flag", "raft"].includes(pl.type))
      .map(pl => `<button class="btn-mini" style="margin:3px" onclick="PhoneUI.setGPS(${pl.x},${pl.z},'${escapeHTML(pl.label)}')">${pl.emoji || "📍"} ${escapeHTML(pl.label)}</button>`).join("");
    body.innerHTML = `<canvas id="bigmap-canvas" width="320" height="320" style="width:100%;border-radius:12px;background:#0f172a"></canvas><div style="margin:8px 0"><strong>Leyenda:</strong> 🟢 Tus propiedades · 💪 Gimnasio · 🏪 Tiendas · 🏛️ Gobierno · 🚕 Taxis</div><div style="margin:8px 0">${places}</div><h4>Misiones diarias</h4>${mHtml}`;
    Game.drawMapCanvas(document.getElementById("bigmap-canvas"), true);
  },
  setGPS(x, z, label) { state.gpsTarget = { x, z, label }; showToast("GPS fijado: " + label); Game.updateGPSGuide(); },
  startMission(id) {
    const m = SHORT_MISSIONS.find(x => x.id === id); if (!m) return;
    const p = state.player;
    if (state.missionDailyCounts.dayKey !== String(state.dayIndex)) {
      state.missionDailyCounts = { dayKey: String(state.dayIndex), counts: {} };
    }
    const used = state.missionDailyCounts.counts[id] || 0;
    if (used >= (m.dailyLimit || 3)) return showToast("Ya alcanzaste el límite diario de esta misión.");

    for (const [itemKey, qty] of Object.entries(m.requiresBag || {})) {
      if ((p.bag[itemKey] || 0) < qty) return showToast(`Necesitas ${qty}x ${itemKey} en tu bolsa.`);
    }

    const useAlt = m.altX !== undefined && Math.hypot(m.destX - p.x, m.destZ - p.z) < (m.minDistance || 40);
    const destX = useAlt ? m.altX : m.destX;
    const destZ = useAlt ? m.altZ : m.destZ;
    if (Math.hypot(destX - p.x, destZ - p.z) < (m.minDistance || 35)) {
      return showToast("Aléjate más del destino para iniciar esta misión.");
    }

    state.missionDailyCounts.counts[id] = used + 1;
    state.activeMission = {
      ...m, destX, destZ, stayMs: 0, reqStayMs: m.stayMs || 4000, isMission: true
    };
    state.gpsTarget = { x: destX, z: destZ, label: m.label, isMission: true };
    this.close();
    showToast(`Misión activa: ${m.label}. Permanece ${Math.round((m.stayMs || 4000) / 1000)}s en la zona.`);
  },
  renderObjectives(body) {
    Game.ensureDailyObjectives();
    const d = state.player.dailyObjectives;
    body.innerHTML = DAILY_OBJECTIVES.map(o => {
      const cur = d.progress[o.id] || 0, done = cur >= o.target, claimed = !!d.claimed[o.id];
      return `<div class="shop-row"><div><strong>${o.label}</strong><br><small>${cur}/${o.target} · ${fmtCOP(o.rewardMoney)}</small></div><button class="btn-mini" ${!done || claimed ? "disabled" : ""} onclick="Game.claimObjective('${o.id}')">${claimed ? "Listo" : "Reclamar"}</button></div>`;
    }).join("");
  },
  renderContacts(body) {
    const users = Object.keys(state.allUsers || {}).filter(u => u !== state.player.user).slice(0, 20);
    const peer = state.activeChatPeer || users[0] || "";
    const msgs = state.privateMessages.slice(-15).map(m => `<div class="post-card"><strong>@${escapeHTML(m.from)}</strong>: ${escapeHTML(m.text)}</div>`).join("");
    body.innerHTML = `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${users.map(u => `<button class="btn-mini" onclick="NetSync.openPrivateChat('${u}')">@${u}</button>`).join("")}</div><div style="max-height:180px;overflow:auto">${msgs || "<p>Sin mensajes.</p>"}</div><input id="dm-input" placeholder="Mensaje a @${peer}" style="width:100%;padding:8px;border-radius:8px;margin-top:8px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2)" /><button class="btn-primary" style="margin-top:6px" onclick="PhoneUI.sendDM('${peer}')">Enviar</button>`;
  },
  sendDM(peer) { const t = (document.getElementById("dm-input")?.value || "").trim(); if (!peer || !t) return; NetSync.sendPrivateMsg(peer, t); document.getElementById("dm-input").value = ""; },
  renderBag(body) {
    const b = state.player.bag;
    const labels = {
      pan: "🥖 Pan", agua: "💧 Agua", cafe: "☕ Café", botiquin: "🩺 Botiquín",
      pescado: "🐟 Pescado", cosecha: "🌾 Cosecha", leche: "🥛 Leche", carne: "🥩 Carne",
      balde: "🪣 Balde vacío", baldeAgua: "🌊 Balde agua", baldeLeche: "🥛 Balde leche",
      cuerda: "🪢 Cuerda", linterna: "🔦 Linterna", martillo: "🔨 Martillo", ganzua: "🗝️ Ganzúa",
      parlante: "🔊 Parlante", cuchillo: "🔪 Cuchillo", pistola: "🔫 Pistola",
      municionPesada: "💥 Munición", antorcha: "🔥 Antorcha", explosivo: "💣 Explosivo", hueso: "🦴 Hueso"
    };
    const owned = Object.entries(b).filter(([, q]) => q > 0);
    const radioCard = (b.parlante || 0) > 0 ? `<div class="shop-row"><span>📻 ${RADIO_STATIONS[state.radioStation].name}</span><button class="btn-mini" onclick="Game.cycleRadioStation()">Cambiar</button></div>` : "";
    const rows = owned.map(([k, q]) => `<div class="shop-row"><span>${labels[k] || k} x${q}</span><button class="btn-mini" onclick="Game.useItem('${k}')">Usar</button></div>`).join("");
    body.innerHTML = radioCard + (rows || "<p>Bolsa vacía.</p>");
  },
  renderBank(body) {
    body.innerHTML = `<p>Efectivo: <strong>${fmtCOP(state.player.money)}</strong></p><input id="tr-user" placeholder="Usuario destino" style="width:100%;padding:8px;border-radius:8px;margin-bottom:6px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2)" /><input id="tr-amt" type="number" placeholder="Monto COP" style="width:100%;padding:8px;border-radius:8px;margin-bottom:6px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2)" /><button class="btn-primary" onclick="PhoneUI.transfer()">Transferir</button>`;
  },
  async transfer() { const to = cleanUser(document.getElementById("tr-user")?.value || ""), amt = Math.round(Number(document.getElementById("tr-amt")?.value || 0)); if (!to || amt <= 0 || state.player.money < amt) return showToast("Datos inválidos."); state.player.money -= amt; await NetSync.sendTransfer(to, amt); showToast("Transferencia enviada."); Game.updateHUD(); Game.saveProfile(); },
  renderStats(body) { const p = state.player; body.innerHTML = `<p><strong>${escapeHTML(p.name)}</strong> (@${escapeHTML(p.user)})</p><p>Bando: ${p.faction.toUpperCase()} · Nivel ${p.level} · XP ${p.xp}</p><p>Fuerza: ${p.strength} · Vida máx: ${getMaxHP()} · Poder: ${p.power}</p><p>Carro: ${p.ownedCar ? "Sí" : "No"} · Tanque: ${p.ownedTank ? "Sí" : "No"} · Perro: ${p.hasDog ? "Sí" : "No"}</p>`; }
};

window.addEventListener("DOMContentLoaded", () => {
  const saved = localStorage.getItem("db_session_user");
  if (saved) document.getElementById("auth-user").value = saved;
});
