/* APLICACIÓN PRINCIPAL: AUTH, MANDO DESACOPLADO DE CÁMARA, POLICÍA POR FRONTERA, SOLDADOS 450 HP, GUERRA, TAXIS, GANADERÍA Y GPS */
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
          verified: false, isPolice: false, hp: 100, hunger: 100, thirst: 100, energy: 100, sleep: 100,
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
  camPointerId: null,
  _controlsBound: false,
  _loopRunning: false,

  spawnFloatingText(x, y, z, text, cls = "dmg") {
    state.floatingTexts.push({ x, y, z, text, cls, life: 1.05, maxLife: 1.05 });
  },

  findSafeExitPos(baseX, baseZ, radius = 0.8) {
    const candidates = [
      [baseX + 2.4, baseZ],
      [baseX - 2.4, baseZ],
      [baseX, baseZ + 2.6],
      [baseX, baseZ - 2.6],
      [baseX + 3.2, baseZ + 2.2],
      [baseX - 3.2, baseZ - 2.2]
    ];
    for (const [cx, cz] of candidates) {
      if (World3D.canMoveTo(cx, cz, radius)) return { x: cx, z: cz };
    }
    return { x: baseX, z: baseZ };
  },

  start(profile) {
    Object.assign(state.player, profile);
    state.player.bag = { ...state.player.bag, ...(profile.bag || {}) };
    state.player.vault = { money: 0, items: {}, ...(profile.vault || {}) };
    state.player.sleep = Number.isFinite(Number(profile.sleep)) ? Math.max(0, Math.min(100, Number(profile.sleep))) : 100;
    state.player.hunger = Number.isFinite(Number(profile.hunger)) ? Math.max(0, Math.min(100, Number(profile.hunger))) : 100;
    state.player.thirst = Number.isFinite(Number(profile.thirst)) ? Math.max(0, Math.min(100, Number(profile.thirst))) : 100;
    state.player.energy = Number.isFinite(Number(profile.energy)) ? Math.max(0, Math.min(100, Number(profile.energy))) : 100;
    state.player.hp = Math.max(10, Math.min(getMaxHP(), Number(profile.hp) || 100));
    state.player.x = Number.isFinite(Number(profile.x)) ? Number(profile.x) : (state.player.faction === "orden" ? 36 : -36);
    state.player.z = Number.isFinite(Number(profile.z)) ? Number(profile.z) : 0;
    state.player.rotY = Number.isFinite(Number(profile.rotY)) ? Number(profile.rotY) : (state.player.faction === "orden" ? -Math.PI / 2 : Math.PI / 2);
    state.player.inTank = false;
    state.inVehicle = null;
    state.dead = false;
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

    // Cámara desacoplada del rotY del personaje: arranca mirando igual que el personaje
    World3D.camYawOffset = state.player.rotY;
    World3D.camYawTarget = state.player.rotY;

    state.started = true;
    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("hud").classList.remove("hidden");

    if (World3D.renderer && World3D.camera) {
      World3D.camera.aspect = window.innerWidth / window.innerHeight;
      World3D.camera.updateProjectionMatrix();
      World3D.renderer.setSize(window.innerWidth, window.innerHeight);
    }
    if (World3D.playerMesh) {
      World3D.playerMesh.visible = true;
      World3D.playerMesh.position.set(state.player.x, 0, state.player.z);
      World3D.playerMesh.rotation.y = state.player.rotY;
    }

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
    if (!this._loopRunning) {
      this._loopRunning = true;
      requestAnimationFrame(t => this.loop(t));
    }
  },

  bindControls() {
    if (this._controlsBound) return;
    this._controlsBound = true;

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
      e.preventDefault();
      e.stopPropagation();
      if (joy.active) return;
      try { jz.setPointerCapture(e.pointerId); } catch (_) {}
      const rect = jz.getBoundingClientRect();
      joy = { active: true, pointerId: e.pointerId, x: 0, y: 0, originX: rect.left + rect.width / 2, originY: rect.top + rect.height / 2 };
    });
    jz.addEventListener("pointermove", e => {
      if (!joy.active || e.pointerId !== joy.pointerId) return;
      e.stopPropagation();
      const dx = e.clientX - joy.originX, dy = e.clientY - joy.originY, maxR = 42, dist = Math.hypot(dx, dy);
      const c = dist > maxR ? maxR / dist : 1;
      joy.x = (dx * c) / maxR; joy.y = (dy * c) / maxR;
      stick.style.transform = `translate(${joy.x * maxR}px, ${joy.y * maxR}px)`;
    });
    const endJoy = e => {
      if (!joy.active || e.pointerId !== joy.pointerId) return;
      e.stopPropagation();
      joy.active = false; joy.pointerId = null; joy.x = 0; joy.y = 0; stick.style.transform = "translate(0,0)";
    };
    jz.addEventListener("pointerup", endJoy);
    jz.addEventListener("pointercancel", endJoy);
    jz.addEventListener("lostpointercapture", endJoy);

    // Zona de arrastre de cámara SUAVE y sin saltos bruscos
    const camZone = document.getElementById("camera-drag-zone");
    const stopCamDrag = e => {
      if (e && this.camPointerId !== null && e.pointerId !== this.camPointerId) return;
      this.camPointerId = null;
      camDrag = false;
    };
    camZone.addEventListener("pointerdown", e => {
      if (joy.active && e.pointerId === joy.pointerId) return;
      if (this.camPointerId !== null) return;
      e.preventDefault();
      try { camZone.setPointerCapture(e.pointerId); } catch (_) {}
      this.camPointerId = e.pointerId;
      camDrag = true;
      lastCamX = e.clientX;
      if (typeof World3D.camYawTarget !== "number") World3D.camYawTarget = World3D.camYawOffset || 0;
      World3D.manualCamActive = true;
    });
    camZone.addEventListener("pointermove", e => {
      if (!camDrag || e.pointerId !== this.camPointerId) return;
      if (joy.active && e.pointerId === joy.pointerId) return;
      const rawDx = e.clientX - lastCamX;
      // Limite estricto de delta para evitar tirones en pantallas de alta tasa de refresco
      const clampedDx = Math.max(-35, Math.min(35, rawDx));
      World3D.camYawTarget = (typeof World3D.camYawTarget === "number" ? World3D.camYawTarget : World3D.camYawOffset || 0) - clampedDx * 0.0022;
      lastCamX = e.clientX;
    });
    camZone.addEventListener("pointerup", stopCamDrag);
    camZone.addEventListener("pointercancel", stopCamDrag);
    camZone.addEventListener("lostpointercapture", stopCamDrag);

    const atkBtn = document.getElementById("btn-attack");
    let atkTapTimer = null;
    atkBtn.addEventListener("pointerdown", e => {
      e.preventDefault();
      try { atkBtn.setPointerCapture(e.pointerId); } catch (_) {}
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
      try { spBtn.setPointerCapture(e.pointerId); } catch (_) {}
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
      try { hornBtn.setPointerCapture(e.pointerId); } catch (_) {}
      SoundFX.setHornHold(true, 1);
      NetSync.broadcastHorn(state.player.x, state.player.z);
    });
    const stopHorn = () => SoundFX.setHornHold(false);
    hornBtn.addEventListener("pointerup", stopHorn);
    hornBtn.addEventListener("pointercancel", stopHorn);
    hornBtn.addEventListener("lostpointercapture", stopHorn);
    hornBtn.addEventListener("pointerleave", stopHorn);
    hornBtn.addEventListener("touchcancel", stopHorn);

    window.addEventListener("blur", () => {
      this.keys = {};
      state.sprinting = false;
      joy.active = false;
      joy.pointerId = null;
      joy.x = 0;
      joy.y = 0;
      this.camPointerId = null;
      camDrag = false;
      SoundFX.setHornHold(false);
      stick.style.transform = "translate(0,0)";
      spBtn.classList.remove("active");
    });
  },

  // Base horizontal pura de la cámara: hacia adelante = hacia donde mira la pantalla
  getCameraBasis() {
    const yaw = World3D.camYawOffset || 0;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    // Vector derecha en el plano XZ relativo a la pantalla
    const rightX = -Math.cos(yaw);
    const rightZ = Math.sin(yaw);
    return { fwdX, fwdZ, rightX, rightZ };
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
    } else if (key === "galletas") {
      p.bag[key]--;
      p.hunger = Math.min(100, p.hunger + 22);
      p.energy = Math.min(100, p.energy + 10);
      showToast("🍪 Comiste galletas (+22 hambre, +10 energía).");
    } else if (key === "agua") {
      p.bag[key]--;
      p.thirst = Math.min(100, p.thirst + 35);
      showToast("💧 Bebiste agua (+35 sed).");
    } else if (key === "jugo") {
      p.bag[key]--;
      p.thirst = Math.min(100, p.thirst + 30);
      p.energy = Math.min(100, p.energy + 15);
      showToast("🧃 Bebiste jugo (+30 sed, +15 energía).");
    } else if (key === "balde") {
      if (Math.abs(p.x) <= 22) {
        p.bag.balde--;
        p.bag.baldeAgua = (p.bag.baldeAgua || 0) + 1;
        showToast("🪣 Llenaste el balde con agua del río.");
      } else {
        return showToast("Acércate al río para llenar el balde o a una vaca para ordeñar.");
      }
    } else if (key === "baldeAgua") {
      p.bag.baldeAgua--;
      p.bag.balde = (p.bag.balde || 0) + 1;
      p.thirst = Math.min(100, p.thirst + 40);
      showToast("💧 Bebiste agua del balde (+40 sed).");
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
      return showToast("Este objeto se usa interactuando en el mundo (carros, vacas, casas o perros).");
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
      World3D.playerMesh.visible = true;
      World3D.playerMesh.position.set(state.player.x, 0, state.player.z);
      SoundFX.setHornHold(false);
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
          NetSync.updateEntityDamage("forestAnimals", fa.id, 0, true);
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
        const isStaked = !!(c.staked || c.anchored);
        const ax = c.anchorX ?? c.stakeX ?? c.homeX;
        const az = c.anchorZ ?? c.stakeZ ?? c.homeZ;
        if (isStaked) {
          const dx = c.mesh.position.x - ax;
          const dz = c.mesh.position.z - az;
          const r = Math.hypot(dx, dz);
          const maxR = GAME_CONFIG.cowStakeRadius || 3.0;
          if (r > maxR) {
            c.mesh.position.x = ax + (dx / r) * maxR;
            c.mesh.position.z = az + (dz / r) * maxR;
            c.dir *= -1;
          } else {
            c.mesh.position.x += c.dir * 0.85 * dt;
            if (Math.hypot(c.mesh.position.x - ax, c.mesh.position.z - az) > maxR) c.dir *= -1;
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
      if (rem.cows) {
        World3D.cows.forEach(c => {
          const r = rem.cows[c.id]; if (!r) return;
          c.dead = !!r.d; if (typeof r.h === "number") c.hp = r.h;
          c.tied = !!r.tied; c.anchored = !!r.anchored; c.staked = !!r.anchored;
          if (typeof r.ax === "number") { c.anchorX = r.ax; c.stakeX = r.ax; }
          if (typeof r.az === "number") { c.anchorZ = r.az; c.stakeZ = r.az; }
          c.mesh.visible = !c.dead;
          if (!c.dead && c.mesh) {
            c.mesh.position.x += (r.x - c.mesh.position.x) * Math.min(1, dt * 10);
            c.mesh.position.z += (r.z - c.mesh.position.z) * Math.min(1, dt * 10);
            c.mesh.rotation.y = r.r || 0;
          }
        });
      }
    }

    World3D.updateRopeVisuals();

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
    const dx = target.x - p.x, dz = target.z - p.z;
    const dist = Math.round(Math.hypot(dx, dz));
    const worldAngle = Math.atan2(dx, dz);
    const relAngle = worldAngle - (World3D.camYawOffset || 0);
    const dirs = ["⬆️", "↗️", "➡️", "↘️", "⬇️", "↙️", "⬅️", "↖️"];
    const idx = Math.round((((relAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
    el.textContent = `🧭 ${dirs[idx]} ${target.label} (${dist}m)`;
    el.classList.remove("hidden");
  },

  updatePlayer(dt) {
    if (state.dead) return;
    const p = state.player;
    const clock = getGameClock();
    if (state.lastClockGameHours === null) state.lastClockGameHours = clock.totalGameHours;
    const dHours = Math.max(0, clock.totalGameHours - state.lastClockGameHours);
    state.lastClockGameHours = clock.totalGameHours;
    p.sleep = Math.max(0, (p.sleep ?? 100) - dHours * (GAME_CONFIG.sleepDrainPerGameHour || (100 / 24)));
    if (p.sleep <= (GAME_CONFIG.sleepLowThreshold || 15) && Math.random() < dt * 0.08) {
      showToast("😴 Tienes mucho sueño. Ve a tu casa o a un Hotel (🏨) a dormir.");
    }
    const sleepSpeedMult = p.sleep <= 0 ? 0.65 : (p.sleep <= 15 ? 0.85 : 1.0);
    const boostMult = serverNow() < (state.energyBoostUntil || 0) ? GAME_CONFIG.economy.energyDrink.boostSpeedMult : 1.0;

    if (state.busyAction) {
      const b = state.busyAction, elapsed = Date.now() - b.startedAt, pct = Math.min(100, (elapsed / b.duration) * 100);
      document.getElementById("action-bar-wrap").classList.remove("hidden");
      document.getElementById("action-bar-label").textContent = b.label;
      document.getElementById("action-bar-fill").style.width = pct + "%";
      World3D.animateHumanoid(World3D.playerMesh, 12, dt, b.animMode || "work");
      if (elapsed >= b.duration) { const cb = b.onDone; state.busyAction = null; document.getElementById("action-bar-wrap").classList.add("hidden"); if (cb) cb(); }
      return;
    }

    // Suavizado del ángulo de cámara (evita giros bruscos en móvil)
    if (typeof World3D.camYawTarget !== "number") World3D.camYawTarget = World3D.camYawOffset || 0;
    World3D.camYawOffset += (World3D.camYawTarget - World3D.camYawOffset) * Math.min(1, dt * 10);

    let moveX = 0, moveZ = 0;
    if (!document.getElementById("action-modal").classList.contains("hidden") || !document.getElementById("phone-modal").classList.contains("hidden")) {
      moveX = 0; moveZ = 0;
    } else {
      const { fwdX, fwdZ, rightX, rightZ } = this.getCameraBasis();
      let forwardInput = 0, strafeInput = 0;
      if (this.keys["w"] || this.keys["arrowup"]) forwardInput += 1;
      if (this.keys["s"] || this.keys["arrowdown"]) forwardInput -= 1;
      if (this.keys["d"] || this.keys["arrowright"]) strafeInput += 1;
      if (this.keys["a"] || this.keys["arrowleft"]) strafeInput -= 1;
      if (joy.active) {
        forwardInput += -joy.y;
        strafeInput += joy.x;
      }
      moveX = fwdX * forwardInput + rightX * strafeInput;
      moveZ = fwdZ * forwardInput + rightZ * strafeInput;
    }

    const mag = Math.hypot(moveX, moveZ);
    if (mag > 0.001) { moveX /= mag; moveZ /= mag; }
    const moving = mag > 0.08;
    const isTank = !!p.inTank;
    const wantSprint = (state.sprinting || this.keys["shift"]) && moving && p.energy > 2 && !state.inVehicle && !isTank;
    if (wantSprint) p.energy = Math.max(0, p.energy - dt * 11);

    let speed = (wantSprint ? GAME_CONFIG.sprintSpeed : GAME_CONFIG.walkSpeed) * sleepSpeedMult * boostMult;
    if (isTank) speed = GAME_CONFIG.tankSpeed * sleepSpeedMult;
    if (state.inVehicle) speed = GAME_CONFIG.carSpeed * sleepSpeedMult * boostMult;

    if (state.inVehicle) {
      const v = state.inVehicle;
      if (moving) {
        // El carro ahora avanza y gira directamente hacia donde apunta el joystick respecto a la pantalla/cámara
        const nx = v.mesh.position.x + moveX * speed * dt;
        const nz = v.mesh.position.z + moveZ * speed * dt;
        const targetRotY = Math.atan2(moveX, moveZ) - Math.PI / 2;
        if (World3D.canMoveTo(nx, nz, 1.8)) {
          v.mesh.position.set(nx, 0, nz);
          p.x = nx; p.z = nz;
        } else if (World3D.canMoveTo(nx, v.mesh.position.z, 1.8)) {
          v.mesh.position.x = nx;
          p.x = nx;
        } else if (World3D.canMoveTo(v.mesh.position.x, nz, 1.8)) {
          v.mesh.position.z = nz;
          p.z = nz;
        }
        v.mesh.rotation.y = targetRotY;
        p.rotY = targetRotY + Math.PI / 2;
        if (v.isMine && p.garagedCar) {
          p.garagedCar.x = p.x; p.garagedCar.z = p.z; p.garagedCar.rotY = targetRotY;
        }
        const sideNow = p.x < -14 ? "pueblo" : (p.x > 14 ? "orden" : null);
        if (sideNow && state.lastTollCrossedSide && state.lastTollCrossedSide !== sideNow && Math.abs(p.z) < 12) {
          const toll = GAME_CONFIG.tollCost || 3500;
          if (p.money >= toll) { p.money -= toll; NetSync.addGovFunds(sideNow, toll); showToast(`🛣️ Peaje del puente: -${fmtCOP(toll)}`); }
        }
        if (sideNow) state.lastTollCrossedSide = sideNow;
        if (v.id && v.id.startsWith("car_")) {
          p.stolenCar = { id: v.id, x: r1(p.x), z: r1(p.z), rotY: r1(targetRotY), color: v.color || 0xef4444, neon: !!v.neon };
        }
        NetSync.updateDrivenCar(v.id, p.x, p.z, targetRotY, false);
      }
      World3D.playerMesh.visible = false;
      if (World3D.myTankMesh) World3D.myTankMesh.visible = false;
    } else if (isTank) {
      if (moving) {
        const nx = p.x + moveX * speed * dt, nz = p.z + moveZ * speed * dt;
        const targetYaw = Math.atan2(moveX, moveZ);
        if (World3D.canMoveTo(nx, nz, 2.2)) { p.x = nx; p.z = nz; }
        else if (World3D.canMoveTo(nx, p.z, 2.2)) { p.x = nx; }
        else if (World3D.canMoveTo(p.x, nz, 2.2)) { p.z = nz; }
        p.rotY = targetYaw;
        this.applyTankRamDamage(p.x, p.z);
      }
      World3D.playerMesh.visible = false;
      const tm = World3D.spawnMyTank();
      tm.visible = true;
      tm.position.set(p.x, 0, p.z);
      tm.rotation.y = p.rotY - Math.PI / 2;
      if (tm.userData?.turret) tm.userData.turret.rotation.y = 0;
    } else {
      World3D.playerMesh.visible = true;
      if (World3D.myTankMesh) World3D.myTankMesh.visible = false;
      if (moving) {
        const nx = p.x + moveX * speed * dt, nz = p.z + moveZ * speed * dt;
        const targetYaw = Math.atan2(moveX, moveZ);
        if (World3D.canMoveTo(nx, nz, 0.8)) { p.x = nx; p.z = nz; }
        else if (World3D.canMoveTo(nx, p.z, 0.8)) { p.x = nx; }
        else if (World3D.canMoveTo(p.x, nz, 0.8)) { p.z = nz; }
        p.rotY = targetYaw;
      }
      World3D.playerMesh.position.set(p.x, 0, p.z);
      World3D.playerMesh.rotation.y = p.rotY;
      World3D.setHumanoidOpacity(World3D.playerMesh, now < (p.hiddenUntil || 0) ? 0.35 : 1.0);
      state.attackAnimTime = Math.max(0, state.attackAnimTime - dt);
      this.animatePlayerAttack(dt, moving ? speed : 0);
    }

    if (state.tiedCow && !state.tiedCow.dead) {
      const c = state.tiedCow;
      const dx = p.x - c.mesh.position.x, dz = p.z - c.mesh.position.z, dist = Math.hypot(dx, dz);
      const followDist = GAME_CONFIG.cowLeashFollowDist || 2.0;
      if (dist > followDist) {
        const nx = c.mesh.position.x + (dx / dist) * (dist - followDist);
        const nz = c.mesh.position.z + (dz / dist) * (dist - followDist);
        if (World3D.canMoveTo(nx, nz, 1.0)) { c.mesh.position.x = nx; c.mesh.position.z = nz; }
        c.mesh.rotation.y = Math.atan2(dx, dz);
      }
    }
    World3D.updateRopeVisuals();

    if (World3D.flashlight && state.flashlightOn) {
      World3D.flashlight.position.set(p.x, 2.2, p.z);
      World3D.flashlightTarget.position.set(p.x + Math.sin(p.rotY) * 14, 0.4, p.z + Math.cos(p.rotY) * 14);
    }

    let best = null, bestD = 999;
    World3D.places.forEach(pl => { const d = Math.hypot(pl.x - p.x, pl.z - p.z); if (d <= pl.radius && d < bestD) { best = pl; bestD = d; } });
    if (!state.inVehicle && !isTank) {
      World3D.traffic.forEach(c => {
        if (c.saved) return;
        const d = Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z);
        if (d < 5.2 && d < bestD) {
          const isMine = !!(p.garagedCar && c.id === p.garagedCar.id);
          best = {
            id: c.id,
            label: isMine ? "Subir a Mi Carro" : (c.isTaxi ? "Tomar Taxi / Conducir" : "Robar Carro (Ganzúa)"),
            emoji: isMine ? "🚗" : (c.isTaxi ? "🚕" : "🔓"),
            type: "car", carRef: c, isMine
          };
          bestD = d;
        }
      });
    }
    state.nearbyTarget = best;
    const ib = document.getElementById("interact-btn");
    if (best && !state.inVehicle && !isTank) { document.getElementById("interact-text").textContent = best.label; ib.classList.remove("hidden"); } else ib.classList.add("hidden");

    // La cámara orbita únicamente con World3D.camYawOffset (desacoplada de p.rotY)
    const camDist = state.camMode === 1 ? 21 : (state.camMode === 2 ? 6.5 : 13.5);
    const camH = state.camMode === 1 ? 16 : (state.camMode === 2 ? 3.2 : 7.8);
    const yaw = World3D.camYawOffset || 0;
    const tx = p.x - Math.sin(yaw) * camDist;
    const tz = p.z - Math.cos(yaw) * camDist;
    World3D.camera.position.x += (tx - World3D.camera.position.x) * Math.min(1, dt * 10);
    World3D.camera.position.y += (camH - World3D.camera.position.y) * Math.min(1, dt * 10);
    World3D.camera.position.z += (tz - World3D.camera.position.z) * Math.min(1, dt * 10);
    if (state.shakeTime > 0) {
      state.shakeTime = Math.max(0, state.shakeTime - dt);
      World3D.camera.position.x += (Math.random() - 0.5) * 0.55;
      World3D.camera.position.y += (Math.random() - 0.5) * 0.45;
    }
    World3D.camera.lookAt(p.x, 1.8, p.z);
  },

  animatePlayerAttack(dt, speed) {
    const eq = state.player.equippedWeapon;
    const mode = eq === "pistol" ? "gun" : "punch";
    const anim = state.attackAnimTime > 0 ? Math.min(1, state.attackAnimTime / 0.26) : 0;
    World3D.animateHumanoid(World3D.playerMesh, speed, dt, null, state.radioOn && (state.player.bag.parlante || 0) > 0, anim, mode);
  },

  applyTankRamDamage(x, z) {
    const p = state.player;
    const ramDmg = getTankRamDamage(p.level);
    state.carHitPlayerCd = Math.max(0, state.carHitPlayerCd - 0.016);
    if (state.carHitPlayerCd > 0) return;
    World3D.armyBots.forEach(a => {
      if (!a.dead && Math.hypot(a.mesh.position.x - x, a.mesh.position.z - z) < 3.6) {
        a.hp = (a.hp ?? GAME_CONFIG.armyMaxHp) - ramDmg;
        this.spawnFloatingText(a.mesh.position.x, 3.2, a.mesh.position.z, `-${ramDmg}`, "dmg");
        state.carHitPlayerCd = 0.45;
        if (a.hp <= 0) { a.dead = true; a.respawnAt = serverNow() + 14000; a.mesh.visible = false; NetSync.updateEntityDamage("armyBots", a.id, 0, true); }
      }
    });
    World3D.policeBots.forEach(pb => {
      if (!pb.dead && Math.hypot(pb.mesh.position.x - x, pb.mesh.position.z - z) < 3.4) {
        pb.hp -= ramDmg; this.spawnFloatingText(pb.mesh.position.x, 3.0, pb.mesh.position.z, `-${ramDmg}`, "dmg"); state.carHitPlayerCd = 0.45;
        if (pb.hp <= 0) { pb.dead = true; pb.respawnAt = serverNow() + 20000; pb.mesh.visible = false; NetSync.updateEntityDamage("policeBots", pb.id, 0, true); }
      }
    });
    World3D.policeCars.forEach(pc => {
      if (!pc.dead && Math.hypot(pc.mesh.position.x - x, pc.mesh.position.z - z) < 4.4) {
        pc.hp -= ramDmg; this.spawnFloatingText(pc.mesh.position.x, 2.8, pc.mesh.position.z, `-${ramDmg}`, "dmg"); state.carHitPlayerCd = 0.45;
        if (pc.hp <= 0) { pc.dead = true; pc.respawnAt = serverNow() + 26000; pc.mesh.visible = false; NetSync.updateEntityDamage("policeCars", pc.id, 0, true); }
      }
    });
  },

  toggleMyCar() {
    const p = state.player;
    if (!p.ownedCar) return showToast("Compra un carro en el Taller.");
    if (state.inVehicle) return this.exitVehicle();
    if (p.inTank) { p.inTank = false; if (World3D.myTankMesh) World3D.myTankMesh.visible = false; }
    const carId = "garage_" + cleanUser(p.user);
    let car = World3D.traffic.find(c => c.id === carId);
    const sx = p.garagedCar?.x ?? (p.x + Math.sin(p.rotY) * 3.5);
    const sz = p.garagedCar?.z ?? (p.z + Math.cos(p.rotY) * 3.5);
    const srot = p.garagedCar?.rotY ?? (p.rotY - Math.PI / 2);
    if (!car) {
      const mesh = World3D.createCarMesh(p.ownedCar.color || 0xef4444, !!p.ownedCar.neon);
      World3D.scene.add(mesh);
      car = { id: carId, mesh, axis: "x", dir: 1, speed: 0, parked: false, color: p.ownedCar.color || 0xef4444, neon: !!p.ownedCar.neon, isMine: true };
      World3D.traffic.push(car);
    }
    car.mesh.visible = true;
    car.mesh.position.set(sx, 0, sz);
    car.mesh.rotation.y = srot;
    car.parked = false; car.driver = p.user;
    state.inVehicle = car;
    p.garagedCar = { id: carId, x: sx, z: sz, rotY: srot, color: p.ownedCar.color || 0xef4444, neon: !!p.ownedCar.neon };
    this.updateVehicleButtons();
    NetSync.updateDrivenCar(carId, sx, sz, srot, false);
    NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
    showToast("🚗 Subiste a tu carro.");
  },

  storeCurrentCar() {
    const p = state.player;
    if (!state.inVehicle) return showToast("No estás en un carro.");
    const v = state.inVehicle;
    const x = v.mesh.position.x, z = v.mesh.position.z, rotY = v.mesh.rotation.y;
    v.parked = true; v.driver = null; v.saved = true;
    if (v.isMine || String(v.id || "").startsWith("garage_")) {
      p.garagedCar = { id: v.id, x: r1(x), z: r1(z), rotY: r1(rotY), color: v.color || 0xef4444, neon: !!v.neon };
    } else {
      p.stolenCar = { id: v.id, x: r1(x), z: r1(z), rotY: r1(rotY), color: v.color || 0xef4444, neon: !!v.neon };
    }
    state.inVehicle = null;
    const exitPos = this.findSafeExitPos(x, z, 0.8);
    p.x = exitPos.x; p.z = exitPos.z;
    if (World3D.playerMesh) {
      World3D.playerMesh.visible = true;
      World3D.playerMesh.position.set(p.x, 0, p.z);
    }
    if (World3D.camera) World3D.camera.lookAt(p.x, 1.8, p.z);
    SoundFX.setHornHold(false);
    this.updateVehicleButtons();
    NetSync.updateDrivenCar(v.id, x, z, rotY, true);
    NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
    this.saveProfile();
    showToast("🅿️ Carro guardado en su posición.");
  },

  exitVehicle() {
    if (!state.inVehicle) return false;
    const v = state.inVehicle;
    const x = v.mesh.position.x, z = v.mesh.position.z, rotY = v.mesh.rotation.y;
    v.driver = null; v.parked = true;
    if (v.isMine || String(v.id || "").startsWith("garage_")) {
      state.player.garagedCar = { id: v.id, x: r1(x), z: r1(z), rotY: r1(rotY), color: v.color || 0xef4444, neon: !!v.neon };
    }
    state.inVehicle = null;
    const exitPos = this.findSafeExitPos(x, z, 0.8);
    state.player.x = exitPos.x; state.player.z = exitPos.z;
    if (World3D.playerMesh) {
      World3D.playerMesh.visible = true;
      World3D.playerMesh.position.set(state.player.x, 0, state.player.z);
    }
    if (World3D.camera) World3D.camera.lookAt(state.player.x, 1.8, state.player.z);
    SoundFX.setHornHold(false);
    this.updateVehicleButtons();
    NetSync.updateDrivenCar(v.id, x, z, rotY, true);
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    this.saveProfile();
    return true;
  },

  updateVehicleButtons() {
    const p = state.player;
    const inCar = !!state.inVehicle;
    document.getElementById("btn-spawn-car").classList.toggle("hidden", !p.ownedCar || inCar || p.inTank);
    document.getElementById("btn-toggle-tank").classList.toggle("hidden", !p.ownedTank || inCar);
    document.getElementById("btn-honk").classList.toggle("hidden", !inCar && !p.inTank);
    document.getElementById("btn-store-car").classList.toggle("hidden", !inCar);
    document.getElementById("btn-exit-car").classList.toggle("hidden", !inCar);
  },

  interact() {
    if (state.dead || state.busyAction) return;
    const p = state.player;
    if (state.worldEvent && Math.hypot(state.worldEvent.x - p.x, state.worldEvent.z - p.z) < 7) {
      NetSync.claimWorldEventOnce().then(ok => {
        if (!ok) return showToast("Otro jugador ya reclamó el camión.");
        const amt = state.worldEvent.reward || 95000;
        p.money += amt; state.sessionEarned += amt; this.gainXP(50);
        World3D.clearEventCrate(); state.worldEvent = null;
        SoundFX.coin(1); this.saveProfile(); this.updateHUD();
        showToast(`💰 ¡Botín del puente reclamado! +${fmtCOP(amt)}`);
      });
      return;
    }
    const t = state.nearbyTarget; if (!t) return showToast("Acércate a un lugar, casa, vehículo o animal.");
    if (t.type === "car") {
      const c = t.carRef;
      if (t.isMine || c.isTaxi || (p.bag.ganzua || 0) > 0) {
        if (!t.isMine && !c.isTaxi) { p.bag.ganzua--; this.setWanted(); }
        c.parked = false; c.saved = false; c.driver = p.user; state.inVehicle = c;
        if (c.isTaxi && !state.taxiFare) {
          const dest = c.mesh.position.x < 0 ? { x: 47, z: -14.5, label: "Orden" } : { x: -47, z: -14.5, label: "Pueblo" };
          state.taxiFare = { destX: dest.x, destZ: dest.z, label: dest.label, pay: 19500 };
          state.gpsTarget = { x: dest.x, z: dest.z, label: `Taxi a ${dest.label}`, isTaxi: true };
          showToast(`🚕 Pasajero pidió ir a ${dest.label}. Sigue el GPS.`);
        }
        this.updateVehicleButtons();
        NetSync.updateDrivenCar(c.id, c.mesh.position.x, c.mesh.position.z, c.mesh.rotation.y, false);
        NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
        showToast(t.isMine ? "🚗 Subiste a tu carro." : (c.isTaxi ? "🚕 Conduciendo taxi." : "🔓 ¡Carro robado!"));
      } else showToast("Necesitas una ganzúa de la ferretería.");
    } else if (t.type === "flag") {
      if (state.war.active) return showToast("⚔️ Durante la guerra la bandera se decide por combate.");
      if (state.war.flagLockedByPlayer === p.faction) return showToast("🚩 Tu bando ya controla la bandera de esta guerra.");
      const bonus = Math.round(14000 * getPayMultiplier());
      p.money += bonus; state.sessionEarned += bonus; this.gainXP(22); this.recordDailyObjective("flag");
      NetSync.setFlag(p.faction); SoundFX.coin(1); this.saveProfile();
      showToast(`🚩 ¡Bandera reclamada para ${p.faction.toUpperCase()}! +${fmtCOP(bonus)}`);
    } else if (t.type === "raft") {
      const toX = p.x < 0 ? 22 : -22;
      p.x = toX; p.z = GAME_CONFIG.raftZ;
      World3D.playerMesh.position.set(p.x, 0, p.z);
      this.setWanted();
      showToast("🛶 Cruzaste el río en balsa. ¡Policía alertada!");
    } else if (t.type === "fishing") {
      if (p.money < GAME_CONFIG.rodRentCost && (p.rodUses || 0) <= 0) return showToast("Necesitas $1.500 para alquilar caña.");
      if ((p.rodUses || 0) <= 0) { p.money -= GAME_CONFIG.rodRentCost; p.rodUses = 4; }
      this.runTimedAction("🎣 Pescando...", 3200, "work", () => {
        p.rodUses = Math.max(0, (p.rodUses || 0) - 1);
        p.bag.pescado = (p.bag.pescado || 0) + 1;
        this.recordDailyObjective("work"); this.gainXP(12); SoundFX.coin(1); this.saveProfile();
        showToast("🐟 ¡Pescaste un pescado!");
      });
    } else if (t.type === "farm") {
      this.runTimedAction("🌾 Cosechando...", 2800, "farm", () => {
        p.bag.cosecha = (p.bag.cosecha || 0) + 2;
        this.recordDailyObjective("work"); this.gainXP(12); SoundFX.coin(1); this.saveProfile();
        showToast("🌾 ¡Cosechaste +2!");
      });
    } else if (t.type === "gym") {
      this.openGymModal(t);
    } else if (t.type === "hide_spot") {
      const spotId = t.id;
      if (state.hidingSpotsUsedDay[spotId] === state.dayIndex) return showToast("Ya usaste este escondite hoy.");
      state.hidingSpotsUsedDay[spotId] = state.dayIndex;
      state.activeHideSpotId = spotId;
      p.hiddenUntil = serverNow() + (GAME_CONFIG.hideDurationMs || 36000);
      p.wantedUntil = 0; state.wantedCity = null;
      if (t.spotRef?.mesh) t.spotRef.mesh.visible = false;
      NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
      showToast("⚫ Escondido por 36s. Nadie te ve.");
    } else if (t.type === "dog") {
      if (p.hasDog) return showToast("Ya tienes un perro.");
      if ((p.bag.hueso || 0) <= 0) return showToast("Necesitas un hueso.");
      p.bag.hueso--; p.hasDog = true; World3D.spawnPetDog(); SoundFX.bark(1); this.saveProfile();
      showToast("🐶 ¡Perro domado!");
    } else if (t.type === "cow") {
      this.openCowModal(t.cowRef);
    } else if (t.type === "shop") {
      this.openShopModal("shop", t.label);
    } else if (t.type === "hardware") {
      this.openShopModal("hardware", t.label);
    } else if (t.type === "workshop") {
      this.openWorkshopModal(t.label);
    } else if (t.type === "illegal") {
      if (p.level < 6) return showToast("Necesitas nivel 6+ para el mercado clandestino.");
      this.openShopModal("illegal", t.label);
    } else if (t.type === "hospital") {
      const cost = 15000;
      if (p.money < cost) return showToast("Necesitas $15.000 para atención médica.");
      p.money -= cost; p.hp = getMaxHP(); p.hunger = Math.max(p.hunger, 70); p.thirst = Math.max(p.thirst, 70);
      SoundFX.coin(1); this.saveProfile(); this.updateHUD(); showToast("🏥 Curación completa (-$15.000).");
    } else if (t.type === "hotel") {
      const cost = GAME_CONFIG.hotelSleepCost || GAME_CONFIG.economy.hotelSleepCost || 65000;
      if (p.money < cost) return showToast(`Necesitas ${fmtCOP(cost)} para dormir en el Hotel.`);
      this.runTimedAction("🏨 Durmiendo en el Hotel...", 3000, "work", () => {
        p.money -= cost; p.sleep = 100; p.energy = 100; p.hp = Math.min(getMaxHP(), p.hp + 25);
        this.saveProfile(); this.updateHUD(); showToast(`🏨 Descanso completo (-${fmtCOP(cost)}).`);
      });
    } else if (t.type === "police_station") {
      if (serverNow() < (p.wantedUntil || 0)) {
        const fine = 25000;
        if (p.money >= fine) { p.money -= fine; p.wantedUntil = 0; state.wantedCity = null; NetSync.addGovFunds(p.faction, fine); this.saveProfile(); showToast("🚔 Multa pagada (-$25.000)."); }
        else showToast("Necesitas $25.000 para pagar la multa.");
      } else {
        this.openPoliceModal(t.label);
      }
    } else if (t.type === "governor") {
      this.openGovernorModal(t.label);
    } else if (t.type === "house") {
      this.openHouseModal(t);
    }
  },

  runTimedAction(label, duration, animMode, onDone) {
    state.busyAction = { label, duration, animMode, startedAt: Date.now(), onDone };
  },

  openCowModal(cow) {
    if (!cow || cow.dead) return showToast("Esta vaca no está disponible.");
    const p = state.player;
    const isStaked = !!(cow.staked || cow.anchored);
    const hasEmptyBucket = (p.bag.balde || 0) > 0;
    const hasRope = (p.bag.cuerda || 0) > 0;
    const tiedToMe = state.tiedCow === cow;
    const html = `
      <p>🐄 <strong>Vaca</strong> · HP: ${Math.round(cow.hp ?? 75)} · ${tiedToMe ? "Atada a ti" : (isStaked ? "Estacada" : "Suelta")}</p>
      <div class="shop-list">
        <div class="shop-row"><span>🥛 Ordeñar (requiere balde vacío)</span><button class="btn-mini" ${hasEmptyBucket ? "" : "disabled"} onclick="Game.milkCow('${cow.id}')">Ordeñar</button></div>
        <div class="shop-row"><span>🪢 ${tiedToMe ? "Soltar cuerda" : "Atar con cuerda"}</span><button class="btn-mini" ${(!tiedToMe && !hasRope) ? "disabled" : ""} onclick="Game.toggleCowTie('${cow.id}')">${tiedToMe ? "Soltar" : "Atar"}</button></div>
        <div class="shop-row"><span>📌 ${isStaked ? "Quitar estaca" : "Clavar estaca aquí (3m)"}</span><button class="btn-mini" onclick="Game.toggleCowStake('${cow.id}')">${isStaked ? "Quitar" : "Estacar"}</button></div>
      </div>`;
    this.openModal("🐄 Ganadería", html);
  },

  milkCow(cowId) {
    const cow = World3D.cows.find(c => c.id === cowId);
    const p = state.player;
    if (!cow || cow.dead) return;
    if ((p.bag.balde || 0) <= 0) return showToast("Compra un balde vacío en la ferretería.");
    this.closeModal();
    this.runTimedAction("🥛 Ordeñando vaca...", 2600, "farm", () => {
      p.bag.balde--;
      p.bag.baldeLeche = (p.bag.baldeLeche || 0) + 1;
      p.bag.leche = (p.bag.leche || 0) + 1;
      this.recordDailyObjective("work");
      this.gainXP(15);
      SoundFX.moo(0.9);
      this.saveProfile();
      showToast("🥛 ¡Ordeñaste la vaca! Obtuviste 1 balde de leche.");
    });
  },

  toggleCowTie(cowId) {
    const cow = World3D.cows.find(c => c.id === cowId);
    const p = state.player;
    if (!cow) return;
    if (state.tiedCow === cow) {
      state.tiedCow = null;
      cow.tied = false;
      this.closeModal();
      showToast("Soltaste la cuerda de la vaca.");
      return;
    }
    if ((p.bag.cuerda || 0) <= 0) return showToast("Compra una cuerda en la ferretería.");
    p.bag.cuerda--;
    state.tiedCow = cow;
    cow.tied = true;
    cow.staked = false;
    cow.anchored = false;
    cow.anchorOwner = p.user;
    if (cow.stakeMesh) cow.stakeMesh.visible = false;
    this.closeModal();
    this.saveProfile();
    showToast("🪢 Ataste la vaca a ti. Camina para llevarla.");
  },

  toggleCowStake(cowId) {
    const cow = World3D.cows.find(c => c.id === cowId);
    const p = state.player;
    if (!cow) return;
    if (cow.staked || cow.anchored) {
      cow.staked = false;
      cow.anchored = false;
      cow.anchorOwner = "";
      if (cow.stakeMesh) cow.stakeMesh.visible = false;
      this.closeModal();
      showToast("📌 Quitaste la estaca de la vaca.");
      return;
    }
    if (state.tiedCow === cow) {
      state.tiedCow = null;
      cow.tied = false;
    }
    const sx = r1(cow.mesh.position.x), sz = r1(cow.mesh.position.z);
    cow.staked = true;
    cow.anchored = true;
    cow.anchorX = sx;
    cow.anchorZ = sz;
    cow.stakeX = sx;
    cow.stakeZ = sz;
    cow.anchorOwner = p.user;
    if (!cow.stakeMesh && World3D.placeStakeMarker) cow.stakeMesh = World3D.placeStakeMarker(sx, sz);
    if (cow.stakeMesh) { cow.stakeMesh.position.set(sx, 0.45, sz); cow.stakeMesh.visible = true; }
    this.closeModal();
    NetSync.pushEntities();
    showToast("📌 Vaca estacada en un radio de 3m.");
  },

  openGymModal(place) {
    const p = state.player;
    const eco = GAME_CONFIG.economy.gym;
    const remMs = Math.max(0, eco.cooldownMs - (Date.now() - (state.lastGymAt || 0)));
    const html = `
      <p>💪 Fuerza actual: <strong>${p.strength}</strong> / ${eco.maxStrength} · Vida máx: <strong>${getMaxHP()}</strong></p>
      <p>Costo: <strong>${fmtCOP(eco.cost)}</strong> · Energía: -${eco.energyCost}</p>
      <button class="btn-primary" ${remMs > 0 ? "disabled" : ""} onclick="Game.trainGym()">${remMs > 0 ? `Espera ${Math.ceil(remMs / 1000)}s` : "Entrenar (+1 Fuerza)"}</button>`;
    this.openModal(place.label || "Gimnasio", html);
  },

  trainGym() {
    const p = state.player;
    const eco = GAME_CONFIG.economy.gym;
    if (Date.now() - (state.lastGymAt || 0) < eco.cooldownMs) return showToast("Espera un poco para volver a entrenar.");
    if (p.money < eco.cost) return showToast("No tienes dinero suficiente.");
    if (p.energy < eco.energyCost) return showToast("No tienes suficiente energía.");
    this.closeModal();
    this.runTimedAction("💪 Entrenando...", 2800, "work", () => {
      p.money -= eco.cost;
      p.energy = Math.max(0, p.energy - eco.energyCost);
      p.strength = Math.min(eco.maxStrength, p.strength + 1);
      p.hp = Math.min(getMaxHP(), p.hp + eco.hpPerStrength);
      state.lastGymAt = Date.now();
      this.recordDailyObjective("train");
      this.gainXP(18);
      this.saveProfile();
      this.updateHUD();
      showToast(`💪 ¡Fuerza aumentada a ${p.strength}!`);
    });
  },

  openShopModal(kind, title) {
    const p = state.player;
    const prices = kind === "hardware" ? GAME_CONFIG.economy.hardware : kind === "illegal" ? GAME_CONFIG.economy.blackMarket : GAME_CONFIG.economy.shop;
    const labels = {
      pan: "🥖 Pan", agua: "💧 Agua", jugo: "🧃 Jugo", galletas: "🍪 Galletas", cafe: "☕ Café", botiquin: "🩺 Botiquín", pescado: "🐟 Pescado", cosecha: "🌾 Cosecha", leche: "🥛 Leche", hueso: "🦴 Hueso",
      parlante: "🔊 Parlante", balde: "🪣 Balde vacío", cuerda: "🪢 Cuerda", linterna: "🔦 Linterna", martillo: "🔨 Martillo", clavos: "🔩 Clavos", ganzua: "🔓 Ganzúa",
      cuchillo: "🔪 Cuchillo", pistola: "🔫 Pistola", municionPesada: "🔫 Munición", antorcha: "🔥 Antorcha", explosivo: "💣 Explosivo"
    };
    const buyRows = Object.entries(prices).map(([k, price]) =>
      `<div class="shop-row"><span>${labels[k] || k} · ${fmtCOP(price)}</span><button class="btn-mini" onclick="Game.buyItem('${k}',${price})">Comprar</button></div>`
    ).join("");
    const sellRows = ["pescado", "cosecha", "leche", "baldeLeche"].filter(k => (p.bag[k] || 0) > 0).map(k => {
      const val = k === "pescado" ? 13000 : k === "cosecha" ? 10500 : 12000;
      return `<div class="shop-row"><span>Vender ${k} (x${p.bag[k]}) · ${fmtCOP(val)} c/u</span><button class="btn-mini" onclick="Game.sellItem('${k}',${val})">Vender</button></div>`;
    }).join("");
    this.openModal(title, `<div class="shop-list">${buyRows}${sellRows}</div>`);
  },

  buyItem(key, price) {
    const p = state.player;
    if (p.money < price) return showToast("Dinero insuficiente.");
    p.money -= price;
    p.bag[key] = (p.bag[key] || 0) + 1;
    if (key === "pistola") p.bag.municionPesada = (p.bag.municionPesada || 0) + 12;
    SoundFX.coin(0.8);
    this.saveProfile();
    this.updateHUD();
    showToast(`Compraste ${key}.`);
  },

  sellItem(key, price) {
    const p = state.player;
    if ((p.bag[key] || 0) <= 0) return;
    p.bag[key]--;
    const total = Math.round(price * getPayMultiplier());
    p.money += total;
    state.sessionEarned += total;
    this.recordDailyObjective("sell");
    this.gainXP(10);
    SoundFX.coin(1);
    this.saveProfile();
    this.updateHUD();
    showToast(`Vendiste ${key} (+${fmtCOP(total)}).`);
  },

  openWorkshopModal(title) {
    const p = state.player;
    const vEco = GAME_CONFIG.economy.vehicles;
    const html = `
      <div class="shop-list">
        <div class="shop-row"><span>🚗 Comprar Carro (${fmtCOP(vEco.carPrice)})</span><button class="btn-mini" ${p.ownedCar ? "disabled" : ""} onclick="Game.buyCar()">${p.ownedCar ? "Ya tienes" : "Comprar"}</button></div>
        <div class="shop-row"><span>💸 Vender Carro (${fmtCOP(vEco.carSellRefund)})</span><button class="btn-mini" ${p.ownedCar ? "" : "disabled"} onclick="Game.sellCar()">Vender</button></div>
        <div class="shop-row"><span>🔧 Reparar / Mejorar Neón ($25.000)</span><button class="btn-mini" ${p.ownedCar ? "" : "disabled"} onclick="Game.upgradeCarNeon()">Mejorar</button></div>
      </div>`;
    this.openModal(title, html);
  },

  buyCar() {
    const p = state.player;
    const price = GAME_CONFIG.economy.vehicles.carPrice;
    if (p.ownedCar) return showToast("Ya tienes un carro.");
    if (p.money < price) return showToast("Dinero insuficiente.");
    p.money -= price;
    const color = p.faction === "orden" ? 0x2563eb : 0xef4444;
    p.ownedCar = { color, neon: false };
    p.garagedCar = { id: "garage_" + cleanUser(p.user), x: p.x + 3.5, z: p.z, rotY: 0, color, neon: false };
    World3D.restoreGaragedCar();
    this.updateVehicleButtons();
    this.saveProfile();
    this.updateHUD();
    this.closeModal();
    showToast("🚗 ¡Compraste tu carro!");
  },

  sellCar() {
    const p = state.player;
    if (!p.ownedCar) return;
    if (state.inVehicle?.isMine) state.inVehicle = null;
    const id = p.garagedCar?.id;
    if (id) {
      const idx = World3D.traffic.findIndex(c => c.id === id);
      if (idx >= 0) { World3D.scene.remove(World3D.traffic[idx].mesh); World3D.traffic.splice(idx, 1); }
      NetSync.updateDrivenCar(id, 0, 0, 0, false, true);
    }
    p.ownedCar = null;
    p.garagedCar = null;
    p.money += GAME_CONFIG.economy.vehicles.carSellRefund;
    this.updateVehicleButtons();
    this.saveProfile();
    this.updateHUD();
    this.closeModal();
    showToast(`💸 Vendiste tu carro (+${fmtCOP(GAME_CONFIG.economy.vehicles.carSellRefund)}).`);
  },

  upgradeCarNeon() {
    const p = state.player;
    if (!p.ownedCar || p.money < 25000) return showToast("Necesitas $25.000.");
    p.money -= 25000;
    p.ownedCar.neon = true;
    if (p.garagedCar) p.garagedCar.neon = true;
    this.saveProfile();
    this.updateHUD();
    showToast("✨ Neón instalado en tu carro.");
  },

  openPoliceModal(title) {
    const p = state.player;
    const html = `
      <p>Estado: <strong>${p.isPolice ? "Agente activo" : "Civil"}</strong></p>
      <button class="btn-primary" onclick="Game.togglePoliceDuty()">${p.isPolice ? "Salir de servicio" : "Entrar de servicio policial"}</button>`;
    this.openModal(title, html);
  },

  togglePoliceDuty() {
    state.player.isPolice = !state.player.isPolice;
    this.saveProfile();
    this.closeModal();
    showToast(state.player.isPolice ? "👮 Estás en servicio policial." : "Saliste de servicio.");
  },

  openGovernorModal(title) {
    const p = state.player;
    const side = p.faction === "orden" ? "orden" : "pueblo";
    const funds = state.govFunds[side] || 0;
    const tEco = GAME_CONFIG.economy.vehicles;
    const canTank = p.level >= tEco.tankMinLevel && !p.ownedTank;
    const html = `
      <p>🏛️ Fondos ${side.toUpperCase()}: <strong>${fmtCOP(funds)}</strong></p>
      <div class="shop-list">
        <div class="shop-row"><span>💰 Donar $20.000 (+XP)</span><button class="btn-mini" onclick="Game.donateGov(20000)">Donar</button></div>
        <div class="shop-row"><span>⚔️ Declarar guerra en el puente</span><button class="btn-mini" ${state.war.active ? "disabled" : ""} onclick="Game.declareWar()">Declarar</button></div>
        <div class="shop-row"><span>🛡️ Tanque (Nv.${tEco.tankMinLevel}+ · ${fmtCOP(tEco.tankPrice)})</span><button class="btn-mini" ${canTank ? "" : "disabled"} onclick="Game.buyTank()">${p.ownedTank ? "Ya tienes" : "Comprar"}</button></div>
      </div>`;
    this.openModal(title, html);
  },

  donateGov(amount) {
    const p = state.player;
    if (Date.now() - (state.lastGovDonateAt || 0) < GAME_CONFIG.govDonateCooldownMs) return showToast("Espera para volver a donar.");
    if (p.money < amount) return showToast("Dinero insuficiente.");
    p.money -= amount;
    state.lastGovDonateAt = Date.now();
    NetSync.addGovFunds(p.faction, amount);
    this.gainXP(GAME_CONFIG.govDonateXP || 5);
    this.saveProfile();
    this.updateHUD();
    showToast(`🏛️ Donaste ${fmtCOP(amount)} a tu ciudad.`);
  },

  declareWar() {
    if (state.war.active) return showToast("La guerra ya está activa.");
    const rival = state.player.faction === "orden" ? "pueblo" : "orden";
    BridgeWarEngine.startWar(state.player.faction, rival);
    this.closeModal();
  },

  buyTank() {
    const p = state.player;
    const tEco = GAME_CONFIG.economy.vehicles;
    if (p.level < tEco.tankMinLevel) return showToast(`Requiere nivel ${tEco.tankMinLevel}.`);
    if (p.ownedTank) return showToast("Ya tienes tanque.");
    if (p.money < tEco.tankPrice) return showToast("Dinero insuficiente.");
    p.money -= tEco.tankPrice;
    p.ownedTank = true;
    World3D.spawnMyTank();
    this.updateVehicleButtons();
    this.saveProfile();
    this.updateHUD();
    this.closeModal();
    showToast("🛡️ ¡Compraste un tanque!");
  },

  openHouseModal(place) {
    const p = state.player;
    const id = place.id;
    const h = state.houses[id] || { progress: place.kind === "built_house" ? 100 : 0, owner: null, level: 1, hp: 320, turretOn: true };
    const lvl = Math.max(1, Math.min(3, Number(h.level || 1)));
    const lvlCfg = GAME_CONFIG.economy.houses.levels[lvl];
    const isOwner = h.owner === p.user;
    const isBurning = serverNow() < (state.burningHouses[id] || 0);
    const upgCfg = GAME_CONFIG.economy.houses.levels[lvl + 1];
    let html = `<p>🏠 Estado: <strong>${h.owner ? `De @${h.owner}` : "Disponible"}</strong> · Nivel ${lvl} (${lvlCfg.name}) · Progreso ${h.progress || 0}%</p>`;
    if (!h.owner) {
      const price = place.price || 160000;
      html += `<button class="btn-primary" onclick="Game.buyHouse('${id}',${price})">Comprar propiedad (${fmtCOP(price)})</button>`;
    }
    if (isOwner) {
      html += `<div class="shop-list">`;
      if ((h.progress || 0) < 100) {
        html += `<div class="shop-row"><span>🧱 Construir (+25%)</span><button class="btn-mini" onclick="Game.buildHouseStep('${id}')">Construir</button></div>`;
      } else if (upgCfg) {
        html += `<div class="shop-row"><span>⬆️ Subir a Nv.${lvl + 1} (${fmtCOP(upgCfg.upgradeCost)})</span><button class="btn-mini" onclick="Game.upgradeHouse('${id}')">Mejorar</button></div>`;
      }
      html += `<div class="shop-row"><span>😴 Dormir en casa (+sueño)</span><button class="btn-mini" onclick="Game.sleepAtHome()">Dormir</button></div>`;
      html += `</div>`;
    }
    if (isBurning && (p.bag.baldeAgua || 0) > 0) {
      html += `<button class="btn-primary" onclick="Game.useBucketOnFire('${id}')">🧯 Apagar incendio</button>`;
    }
    if (!isOwner && h.owner && h.owner !== p.user && ((p.bag.antorcha || 0) > 0 || (p.bag.explosivo || 0) > 0)) {
      html += `<button class="btn-danger" onclick="Game.raidHouse('${id}')">🔥 Atacar / Incendiar casa</button>`;
    }
    this.openModal(place.label || id, html);
  },

  buyHouse(id, price) {
    const p = state.player;
    if (p.money < price) return showToast("Dinero insuficiente.");
    p.money -= price;
    const h = state.houses[id] || { progress: 0, level: 1, hp: 320, turretOn: true };
    h.owner = p.user;
    NetSync.saveHouse(id, h);
    this.saveProfile();
    this.updateHUD();
    this.closeModal();
    showToast("🏠 ¡Propiedad adquirida!");
  },

  buildHouseStep(id) {
    const p = state.player;
    const h = state.houses[id];
    if (!h || h.owner !== p.user) return;
    this.closeModal();
    this.runTimedAction("🧱 Construyendo...", 2500, "work", () => {
      h.progress = Math.min(100, (h.progress || 0) + 25);
      NetSync.saveHouse(id, h);
      this.gainXP(15);
      showToast(`🧱 Progreso de construcción: ${h.progress}%`);
    });
  },

  upgradeHouse(id) {
    const p = state.player;
    const h = state.houses[id];
    if (!h || h.owner !== p.user) return;
    const nextLvl = Math.min(3, (h.level || 1) + 1);
    const cfg = GAME_CONFIG.economy.houses.levels[nextLvl];
    if (!cfg || p.money < cfg.upgradeCost) return showToast("Dinero insuficiente para mejorar.");
    p.money -= cfg.upgradeCost;
    h.level = nextLvl;
    h.hp = cfg.maxHp;
    NetSync.saveHouse(id, h);
    this.saveProfile();
    this.updateHUD();
    this.closeModal();
    showToast(`🏰 ¡Casa mejorada a Nivel ${nextLvl}!`);
  },

  sleepAtHome() {
    this.closeModal();
    this.runTimedAction("😴 Durmiendo en casa...", 2600, "work", () => {
      state.player.sleep = 100;
      state.player.energy = 100;
      state.player.hp = Math.min(getMaxHP(), state.player.hp + 20);
      this.saveProfile();
      this.updateHUD();
      showToast("😴 Descansaste en casa.");
    });
  },

  raidHouse(id) {
    const p = state.player;
    const h = state.houses[id];
    if (!h) return;
    const isExplosive = (p.bag.explosivo || 0) > 0;
    if (isExplosive) p.bag.explosivo--;
    else if ((p.bag.antorcha || 0) > 0) p.bag.antorcha--;
    else return showToast("Necesitas antorcha o explosivo.");
    const dmg = isExplosive ? 320 : 120;
    h.hp = Math.max(0, (h.hp || 320) - dmg);
    const burnUntil = serverNow() + GAME_CONFIG.economy.houses.burnDurationMs;
    NetSync.setHouseBurning(id, burnUntil);
    NetSync.saveHouse(id, h);
    if (!state.war.active) this.setWanted();
    this.saveProfile();
    this.closeModal();
    showToast("🔥 ¡Casa incendiada!");
  },

  useBucketOnFire(id) {
    const p = state.player;
    if ((p.bag.baldeAgua || 0) <= 0) return;
    p.bag.baldeAgua--;
    p.bag.balde = (p.bag.balde || 0) + 1;
    NetSync.setHouseBurning(id, 0);
    const reward = Math.round(16000 * getPayMultiplier());
    p.money += reward; state.sessionEarned += reward; this.gainXP(20);
    this.saveProfile(); this.updateHUD(); this.closeModal();
    showToast(`🧯 ¡Incendio apagado! +${fmtCOP(reward)}`);
  },

  recordDailyObjective(id) {
    const p = state.player;
    if (!p.dailyObjectives) p.dailyObjectives = {};
    const cur = p.dailyObjectives[id] || { count: 0, claimed: false };
    cur.count++;
    p.dailyObjectives[id] = cur;
  },

  gainXP(amount) {
    const p = state.player;
    p.xp = (p.xp || 0) + amount;
    state.sessionXP += amount;
    const needed = (p.level || 1) * 100;
    if (p.xp >= needed) {
      p.xp -= needed;
      p.level = (p.level || 1) + 1;
      p.hp = getMaxHP();
      showToast(`⭐ ¡Subiste a Nivel ${p.level}!`);
    }
  },

  triggerDeath(cause = "hospital") {
    if (state.dead) return;
    state.dead = true;
    state.deathCause = cause;
    state.respawnEndAt = Date.now() + 5000;
    state.inVehicle = null;
    state.player.inTank = false;
    SoundFX.setHornHold(false);
    const lost = Math.round(state.player.money * 0.15);
    state.player.money = Math.max(0, state.player.money - lost);
    document.getElementById("death-title").textContent = cause === "jail" ? "🚔 ARRESTADO" : "💀 FUERA DE COMBATE";
    document.getElementById("death-msg").textContent = cause === "jail"
      ? `Te llevaron a la estación. Perdiste ${fmtCOP(lost)} en mano.`
      : `Te llevaron al hospital. Perdiste ${fmtCOP(lost)} en mano.`;
    document.getElementById("death-summary").textContent = `Ganado en sesión: ${fmtCOP(state.sessionEarned)} · XP: +${state.sessionXP}`;
    document.getElementById("death-screen").classList.remove("hidden");
    this.saveProfile();
  },

  respawnAfterDown() {
    if (Date.now() < state.respawnEndAt) return;
    const p = state.player;
    state.dead = false;
    p.hp = getMaxHP();
    p.hunger = Math.max(p.hunger, 65);
    p.thirst = Math.max(p.thirst, 65);
    p.wantedUntil = 0; state.wantedCity = null;
    p.x = p.faction === "orden" ? 47 : -47;
    p.z = state.deathCause === "jail" ? -14.5 : -14.5;
    if (World3D.playerMesh) {
      World3D.playerMesh.visible = true;
      World3D.playerMesh.position.set(p.x, 0, p.z);
    }
    document.getElementById("death-screen").classList.add("hidden");
    this.updateVehicleButtons();
    this.updateHUD();
    NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
  },

  openModal(title, html) {
    document.getElementById("modal-title").textContent = title;
    document.getElementById("modal-body").innerHTML = html;
    document.getElementById("action-modal").classList.remove("hidden");
  },

  closeModal() { document.getElementById("action-modal").classList.add("hidden"); },

  openChatPrompt() {
    this.openModal("💬 Chat local", `
      <input id="quick-chat-input" type="text" maxlength="90" placeholder="Escribe un mensaje..." style="width:100%;padding:10px;border-radius:10px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2);margin-bottom:10px;" />
      <button class="btn-primary" onclick="Game.sendQuickChat()">Enviar</button>`);
  },

  sendQuickChat() {
    const inp = document.getElementById("quick-chat-input");
    const text = (inp?.value || "").trim();
    if (!text) return;
    const ts = serverNow();
    state.chatBubbles[state.playerId] = { text: `💬 ${text}`, ts };
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    this.closeModal();
    showToast("Mensaje enviado.");
  },

  cycleCamera() {
    state.camMode = (state.camMode + 1) % 3;
    document.getElementById("cam-label").textContent = ["N", "A", "C"][state.camMode];
  },

  toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  },

  openBigMap() { PhoneUI.open("gps"); },

  saveProfile() {
    if (!state.player.user) return;
    const p = state.player;
    NetSync.saveUserProfile(p.user, {
      user: p.user, name: p.name, gender: p.gender, faction: p.faction,
      verified: p.verified || p.level >= 10, isPolice: !!p.isPolice,
      hp: p.hp, hunger: p.hunger, thirst: p.thirst, energy: p.energy, sleep: p.sleep,
      strength: p.strength, level: p.level, xp: p.xp, power: p.power, money: p.money,
      bag: p.bag, vault: p.vault, hasDog: p.hasDog, equippedWeapon: p.equippedWeapon,
      rodUses: p.rodUses, ownedCar: p.ownedCar, garagedCar: p.garagedCar, stolenCar: p.stolenCar,
      ownedTank: p.ownedTank, contacts: p.contacts, dailyObjectives: p.dailyObjectives,
      x: r1(p.x), z: r1(p.z), rotY: r1(p.rotY)
    });
  },

  updateHUD() {
    const p = state.player, maxHp = getMaxHP();
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-badge").classList.toggle("hidden", !(p.verified || p.level >= 10));
    document.getElementById("hud-wanted").classList.toggle("hidden", !(serverNow() < (p.wantedUntil || 0)));
    document.getElementById("hud-money").textContent = fmtCOP(p.money);
    document.getElementById("hud-level").textContent = p.level || 1;
    const totalMins = Math.floor(state.dayTime * 24 * 60);
    const hh = String(Math.floor(totalMins / 60)).padStart(2, "0");
    const mm = String(totalMins % 60).padStart(2, "0");
    const isNight = state.dayTime < 0.22 || state.dayTime > 0.78;
    document.getElementById("hud-time").textContent = `${isNight ? "🌙" : "☀️"} ${hh}:${mm}`;
    document.getElementById("hud-zone").textContent = Math.abs(p.x) < 14 ? "📍 Puente" : (p.x < 0 ? "📍 Pueblo" : "📍 Orden");
    document.getElementById("bar-hp").style.width = Math.max(0, Math.min(100, (p.hp / maxHp) * 100)) + "%";
    document.getElementById("bar-hunger").style.width = Math.max(0, Math.min(100, p.hunger)) + "%";
    document.getElementById("bar-thirst").style.width = Math.max(0, Math.min(100, p.thirst)) + "%";
    document.getElementById("bar-energy").style.width = Math.max(0, Math.min(100, p.energy)) + "%";
    document.getElementById("bar-sleep").style.width = Math.max(0, Math.min(100, p.sleep ?? 100)) + "%";
    this.updateWarBoard();
    this.updateGPSGuide();
  },

  // Dibujo unificado de mapa real (calles, río, puente, balsa, gobernación, casas y propiedades propias destacadas)
  drawRealMap(ctx, w, h, isBig = false) {
    const p = state.player;
    const H = GAME_CONFIG.worldHalf;
    const scaleX = w / (H * 2);
    const scaleY = h / (H * 2);
    const toX = x => (x + H) * scaleX;
    const toY = z => (z + H) * scaleY;

    ctx.clearRect(0, 0, w, h);

    // Zonas base (bosque oeste / ciudad este)
    ctx.fillStyle = "#3f6212";
    ctx.fillRect(0, 0, toX(-12), h);
    ctx.fillStyle = "#334155";
    ctx.fillRect(toX(12), 0, w - toX(12), h);
    // Franja de bosque este
    ctx.fillStyle = "#365314";
    ctx.fillRect(toX(156), 0, w - toX(156), h);

    // Río con orillas
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(toX(-14), 0, toX(14) - toX(-14), h);
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(toX(-12), 0, toX(12) - toX(-12), h);

    // Calles y avenidas (asfalto real)
    ctx.fillStyle = "#1e293b";
    // Avenida principal este-oeste
    ctx.fillRect(toX(-156), toY(-7.5), toX(156) - toX(-156), Math.max(3, 15 * scaleY));
    // Calles horizontales secundarias
    [-138, -92, -46, 46, 92, 138].forEach(z => {
      const roadH = Math.max(2, 10 * scaleY);
      ctx.fillRect(toX(-156), toY(z - 5), toX(-22) - toX(-156), roadH);
      ctx.fillRect(toX(22), toY(z - 5), toX(156) - toX(22), roadH);
    });
    // Calles verticales
    [-152, -110, -68, -26, 26, 68, 110, 152].forEach(x => {
      ctx.fillRect(toX(x - 4.5), toY(-143), Math.max(2, 9 * scaleX), toY(143) - toY(-143));
    });

    // Línea amarilla central en avenida principal
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = isBig ? 1.2 : 0.8;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(toX(-152), toY(0));
    ctx.lineTo(toX(-14), toY(0));
    ctx.moveTo(toX(14), toY(0));
    ctx.lineTo(toX(152), toY(0));
    ctx.stroke();
    ctx.setLineDash([]);

    // Puente central y balsa
    ctx.fillStyle = "#64748b";
    ctx.fillRect(toX(-14), toY(-9.5), toX(14) - toX(-14), Math.max(4, 19 * scaleY));
    ctx.fillStyle = "#92400e";
    ctx.fillRect(toX(-12.5), toY(GAME_CONFIG.raftZ - 4), toX(12.5) - toX(-12.5), Math.max(3, 8 * scaleY));

    // Edificios, parques y casas (propiedades propias resaltadas)
    const ownedIds = [];
    World3D.mapBuildings.forEach(b => {
      const bx = toX(b.x - b.w / 2);
      const by = toY(b.z - b.d / 2);
      const bw = Math.max(2.5, b.w * scaleX);
      const bh = Math.max(2.5, b.d * scaleY);
      const houseData = state.houses?.[b.id];
      const isOwnedByMe = !!(houseData && houseData.owner === p.user);

      if (isOwnedByMe) {
        ownedIds.push({ x: toX(b.x), y: toY(b.z), bw, bh });
        return;
      }

      if (b.type === "governor") {
        ctx.fillStyle = "#eab308";
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = isBig ? 1.4 : 0.9;
        ctx.strokeRect(bx, by, bw, bh);
      } else if (b.type === "police_station") {
        ctx.fillStyle = "#2563eb";
        ctx.fillRect(bx, by, bw, bh);
      } else if (b.type === "hospital") {
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(bx, by, bw, bh);
      } else if (b.type === "hotel") {
        ctx.fillStyle = "#a855f7";
        ctx.fillRect(bx, by, bw, bh);
      } else if (b.type === "shop") {
        ctx.fillStyle = "#facc15";
        ctx.fillRect(bx, by, bw, bh);
      } else if (b.type === "hardware") {
        ctx.fillStyle = "#f97316";
        ctx.fillRect(bx, by, bw, bh);
      } else if (b.type === "workshop") {
        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(bx, by, bw, bh);
      } else if (b.type === "illegal") {
        ctx.fillStyle = "#dc2626";
        ctx.fillRect(bx, by, bw, bh);
      } else if (b.type === "park") {
        ctx.fillStyle = "#16a34a";
        ctx.fillRect(bx, by, bw, bh);
      } else {
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(bx, by, bw, bh);
      }
    });

    // Propiedades propias dibujadas encima para que sobresalgan con borde blanco y estrella
    ownedIds.forEach(o => {
      const rx = o.x - Math.max(4, o.bw * 0.7);
      const ry = o.y - Math.max(4, o.bh * 0.7);
      const rw = Math.max(8, o.bw * 1.4);
      const rh = Math.max(8, o.bh * 1.4);
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = "#fef08a";
      ctx.lineWidth = isBig ? 2.2 : 1.5;
      ctx.strokeRect(rx, ry, rw, rh);
      if (isBig) {
        ctx.font = "11px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("🏠", o.x, o.y);
      }
    });

    // Etiquetas en el mapa grande
    if (isBig) {
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("PUEBLO", toX(-85), toY(-165));
      ctx.fillText("ORDEN", toX(85), toY(-165));
      ctx.fillText("RÍO", toX(0), toY(-110));
      ctx.fillText("Puente", toX(0), toY(-18));
      ctx.fillText("Balsa", toX(0), toY(GAME_CONFIG.raftZ + 14));
      ctx.fillStyle = "#fde047";
      ctx.fillText("Gob. Pueblo", toX(-47), toY(-28));
      ctx.fillText("Gob. Orden", toX(47), toY(-28));
    }

    // Ruta GPS
    const gpsTarget = state.gpsTarget || (state.activeMission ? { x: state.activeMission.destX, z: state.activeMission.destZ } : (state.taxiFare ? { x: state.taxiFare.destX, z: state.taxiFare.destZ } : null));
    if (gpsTarget) {
      const gx = toX(gpsTarget.x), gy = toY(gpsTarget.z);
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = isBig ? 2.2 : 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(toX(p.x), toY(p.z));
      ctx.lineTo(gx, gy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#22d3ee";
      ctx.beginPath();
      ctx.arc(gx, gy, isBig ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Posición y dirección del jugador
    const px = toX(p.x), py = toY(p.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-(World3D.camYawOffset || 0));
    ctx.fillStyle = "#22c55e";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, isBig ? -7 : -5.5);
    ctx.lineTo(isBig ? 5 : 4, isBig ? 5 : 4);
    ctx.lineTo(0, isBig ? 2.5 : 2);
    ctx.lineTo(isBig ? -5 : -4, isBig ? 5 : 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  },

  renderLabelsAndMinimap() {
    if (!window.World3D || !World3D.camera) return;
    const layer = document.getElementById("labels-layer");
    const p = state.player, now = serverNow();
    const items = [];
    Object.entries(state.otherPlayers).forEach(([id, op]) => {
      const bubble = state.chatBubbles[id];
      const chatTxt = bubble && now - bubble.ts < 8000 ? bubble.text : "";
      items.push({ x: op.x, y: 3.5, z: op.z, text: `${op.name} (${op.faction === "orden" ? "🔵" : "🟡"})${op.wnt ? " 🚨" : ""}`, sub: chatTxt, cls: "player-label" });
    });
    const myBubble = state.chatBubbles[state.playerId];
    if (myBubble && now - myBubble.ts < 8000) items.push({ x: p.x, y: 3.5, z: p.z, text: p.name, sub: myBubble.text, cls: "player-label" });
    World3D.armyBots.forEach(a => {
      if (!a.dead) items.push({ x: a.mesh.position.x, y: 3.5, z: a.mesh.position.z, text: `${a.label} ${Math.round(a.hp ?? GAME_CONFIG.armyMaxHp)}HP`, cls: "npc-label" });
    });
    World3D.policeBots.forEach(pb => {
      if (!pb.dead) items.push({ x: pb.mesh.position.x, y: 3.4, z: pb.mesh.position.z, text: `${pb.label} ${Math.round(pb.hp)}HP`, cls: "npc-label" });
    });
    state.floatingTexts = state.floatingTexts.filter(ft => {
      ft.life -= 0.03; ft.y += 0.04;
      if (ft.life > 0) items.push({ x: ft.x, y: ft.y, z: ft.z, text: ft.text, cls: `float-txt ${ft.cls}` });
      return ft.life > 0;
    });

    const frag = document.createDocumentFragment();
    items.forEach(it => {
      const v = new THREE.Vector3(it.x, it.y, it.z).project(World3D.camera);
      if (v.z > 1) return;
      const sx = (v.x * 0.5 + 0.5) * window.innerWidth, sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
      if (sx < -80 || sx > window.innerWidth + 80 || sy < -40 || sy > window.innerHeight + 40) return;
      const div = document.createElement("div"); div.className = it.cls; div.style.transform = `translate(-50%,-50%) translate(${sx}px,${sy}px)`;
      div.innerHTML = escapeHTML(it.text) + (it.sub ? `<div class="chat-bubble">${escapeHTML(it.sub)}</div>` : "");
      frag.appendChild(div);
    });
    layer.replaceChildren(frag);

    const canvas = document.getElementById("minimap-canvas");
    if (!canvas) return;
    this.drawRealMap(canvas.getContext("2d"), canvas.width, canvas.height, false);
  },

  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000 || 0.016); this.lastTime = now;
    if (!state.started || !window.World3D || !World3D.renderer || !World3D.scene || !World3D.camera) return;
    this.updatePlayer(dt); this.updateWorld(dt); World3D.interpolateOtherPlayers(dt);
    World3D.tracers = World3D.tracers.filter(tr => { tr.life -= dt; if (tr.life <= 0) { World3D.scene.remove(tr.mesh); return false; } return true; });
    World3D.renderer.render(World3D.scene, World3D.camera);
    this.hudAccum += dt; if (this.hudAccum >= 0.12) { this.hudAccum = 0; this.updateHUD(); }
    this.uiAccum += dt; if (this.uiAccum >= 0.06) { this.uiAccum = 0; this.renderLabelsAndMinimap(); }
    this.netAccum += dt; if (this.netAccum >= GAME_CONFIG.netPlayerMs / 1000) { this.netAccum = 0; NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY); }
    this.hostAccum += dt; if (this.hostAccum >= GAME_CONFIG.netHostMs / 1000) { this.hostAccum = 0; NetSync.ensureHostClaim(); NetSync.pushEntities(); }
    this.eventAccum += dt; if (this.eventAccum >= 45) { this.eventAccum = 0; if (state.isHost && !state.worldEvent && Math.random() < 0.45) NetSync.spawnWorldEvent(); }
    this.saveAccum += dt; if (this.saveAccum >= 25) { this.saveAccum = 0; this.saveProfile(); }
  }
};

const PhoneUI = {
  tab: "social",
  open(tab = null) { if (tab) this.tab = tab; document.getElementById("phone-modal").classList.remove("hidden"); this.render(); },
  close() { document.getElementById("phone-modal").classList.add("hidden"); },
  switchTab(tab) { this.tab = tab; document.querySelectorAll(".phone-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab)); this.render(); },
  render() {
    document.querySelectorAll(".phone-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === this.tab));
    const el = document.getElementById("phone-content");
    if (this.tab === "social") this.renderSocial(el);
    else if (this.tab === "gps") this.renderGPS(el);
    else if (this.tab === "objectives") this.renderObjectives(el);
    else if (this.tab === "contacts") this.renderContacts(el);
    else if (this.tab === "bag") this.renderBag(el);
    else if (this.tab === "bank") this.renderBank(el);
    else this.renderStats(el);
  },
  renderSocial(el) {
    const posts = state.socialPosts.slice(0, 20).map(pt => {
      const canDel = pt.author === state.player.name && pt.id;
      const delBtn = canDel ? ` <button class="btn-mini" onclick="NetSync.deletePost('${escapeHTML(pt.id)}')">Borrar</button>` : "";
      return `<div class="post-card"><strong>${escapeHTML(pt.author)}</strong>${delBtn}<small>${escapeHTML(pt.text)}</small></div>`;
    }).join("") || "<p>Sin publicaciones.</p>";
    el.innerHTML = `<textarea id="post-text" rows="2" placeholder="Publicar en la red..." style="width:100%;border-radius:10px;padding:8px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2);"></textarea><button class="btn-primary" style="margin:8px 0;" onclick="PhoneUI.publish()">Publicar</button>${posts}`;
  },
  publish() {
    const txt = (document.getElementById("post-text").value || "").trim(); if (!txt) return;
    NetSync.publishPost({ author: state.player.name, faction: state.player.faction, type: "post", scope: "global", text: txt });
    document.getElementById("post-text").value = "";
  },
  renderGPS(el) {
    const p = state.player, clock = getGameClock();
    const dayKey = String(clock.dayIndex);
    if (state.missionDailyCounts.dayKey !== dayKey) state.missionDailyCounts = { dayKey, counts: {} };
    const counts = state.missionDailyCounts.counts;
    const mHtml = SHORT_MISSIONS.map(m => {
      const doneToday = counts[m.id] || 0;
      const limit = m.dailyLimit || 3;
      const destX = (m.altX !== undefined && p.x < 0) ? m.altX : m.destX;
      const destZ = (m.altZ !== undefined && p.x < 0) ? m.altZ : m.destZ;
      const dist = Math.round(Math.hypot(destX - p.x, destZ - p.z));
      const tooClose = dist < (m.minDistance || 35);
      const disabled = doneToday >= limit || tooClose;
      return `<div class="shop-row"><span>${m.emoji} ${m.label} (${doneToday}/${limit} · ${dist}m · ${fmtCOP(m.rewardMoney)})</span><button class="btn-mini" ${disabled ? "disabled" : ""} onclick="PhoneUI.startMission('${m.id}')">${doneToday >= limit ? "Agotada" : (tooClose ? "Lejos" : "Iniciar")}</button></div>`;
    }).join("");
    const places = [
      { label: "🚩 Puente", x: 0, z: 0 }, { label: "🛶 Balsa", x: 0, z: GAME_CONFIG.raftZ },
      { label: "🏪 Tienda Pueblo", x: -47, z: -64 }, { label: "🛠️ Ferretería Pueblo", x: -36, z: -64 },
      { label: "🔧 Taller Pueblo", x: -25, z: -64 }, { label: "🏨 Hotel Pueblo", x: -47, z: 14.5 },
      { label: "🏪 Supermercado Orden", x: 47, z: -64 }, { label: "🛠️ Ferretería Orden", x: 58, z: -64 },
      { label: "🔧 Taller Orden", x: 69, z: -64 }, { label: "🏨 Hotel Orden", x: 47, z: 14.5 },
      { label: "🌾 Cultivos Pueblo", x: -168, z: 118 }, { label: "🐄 Ganadería Pueblo", x: -168, z: 96 }
    ].map(pl => `<button class="btn-mini" onclick="PhoneUI.setGPS(${pl.x},${pl.z},'${pl.label}')">${pl.label}</button>`).join(" ");
    const legend = `<div style="display:flex;flex-wrap:wrap;gap:8px;font-size:11px;margin:4px 0 8px;opacity:0.9;">
      <span>🟩🏠 Mi propiedad</span><span>🟨 Gob.</span><span>🟦 Policía</span><span>🟥 Hospital</span><span>🟪 Hotel</span>
    </div>`;
    el.innerHTML = `<canvas id="bigmap-canvas" width="320" height="220" style="width:100%;border-radius:12px;background:#0f172a;border:1px solid rgba(255,255,255,0.15);"></canvas>${legend}<div style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0;">${places}</div><h4>Misiones cortas (máx. 3/día)</h4><div class="shop-list">${mHtml}</div>`;
    const c = document.getElementById("bigmap-canvas");
    Game.drawRealMap(c.getContext("2d"), c.width, c.height, true);
  },
  setGPS(x, z, label) { state.gpsTarget = { x, z, label }; this.close(); showToast(`🧭 GPS fijado en ${label}`); },
  startMission(id) {
    const m = SHORT_MISSIONS.find(x => x.id === id); if (!m) return;
    const p = state.player, clock = getGameClock(), dayKey = String(clock.dayIndex);
    if (state.missionDailyCounts.dayKey !== dayKey) state.missionDailyCounts = { dayKey, counts: {} };
    const counts = state.missionDailyCounts.counts;
    const limit = m.dailyLimit || 3;
    if ((counts[id] || 0) >= limit) return showToast("Ya completaste esta misión hoy.");
    const destX = (m.altX !== undefined && p.x < 0) ? m.altX : m.destX;
    const destZ = (m.altZ !== undefined && p.x < 0) ? m.altZ : m.destZ;
    const dist = Math.hypot(destX - p.x, destZ - p.z);
    if (dist < (m.minDistance || 35)) return showToast("Acéptala desde la otra zona para recorrer distancia.");
    if (m.requiresBag) {
      const hasAny = Object.entries(m.requiresBag).some(([k, qty]) => (p.bag[k] || 0) >= qty);
      if (!hasAny) return showToast("Necesitas un balde de agua o balde vacío para esta misión.");
    }
    counts[id] = (counts[id] || 0) + 1;
    state.activeMission = { ...m, destX, destZ, stayMs: 0, reqStayMs: m.stayMs || 4000, isMission: true };
    state.gpsTarget = { x: destX, z: destZ, label: m.label, isMission: true };
    this.close();
    showToast(`${m.emoji} Misión activa. Sigue el GPS.`);
  },
  renderObjectives(el) {
    const p = state.player; if (!p.dailyObjectives) p.dailyObjectives = {};
    el.innerHTML = DAILY_OBJECTIVES.map(o => {
      const cur = p.dailyObjectives[o.id] || { count: 0, claimed: false };
      const ready = cur.count >= o.target && !cur.claimed;
      return `<div class="shop-row"><span>${o.label} (${Math.min(cur.count, o.target)}/${o.target}) · ${fmtCOP(o.rewardMoney)}</span><button class="btn-mini" ${ready ? "" : "disabled"} onclick="PhoneUI.claimObj('${o.id}')">${cur.claimed ? "Listo" : "Reclamar"}</button></div>`;
    }).join("");
  },
  claimObj(id) {
    const o = DAILY_OBJECTIVES.find(x => x.id === id), cur = state.player.dailyObjectives[id];
    if (!o || !cur || cur.count < o.target || cur.claimed) return;
    cur.claimed = true; state.player.money += o.rewardMoney; Game.gainXP(o.rewardXP); SoundFX.coin(1); Game.saveProfile(); this.render();
  },
  renderContacts(el) {
    const p = state.player, peer = state.activeChatPeer;
    const users = Object.keys(state.allUsers || {}).filter(u => u !== p.user).slice(0, 20);
    const list = users.map(u => `<button class="btn-mini" onclick="NetSync.openPrivateChat('${u}')">@${u}</button>`).join(" ");
    const msgs = state.privateMessages.slice(-15).map(m => `<div class="post-card"><strong>@${escapeHTML(m.from)}:</strong> ${escapeHTML(m.text)}</div>`).join("");
    el.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">${list || "Sin otros usuarios."}</div>${peer ? `<h4>Chat con @${escapeHTML(peer)}</h4>${msgs}<div style="display:flex;gap:6px;margin-top:8px;"><input id="dm-input" style="flex:1;padding:8px;border-radius:8px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2);" /><button class="btn-mini" onclick="PhoneUI.sendDM()">Enviar</button></div>` : "<p>Elige un jugador.</p>"}`;
  },
  sendDM() { const t = (document.getElementById("dm-input").value || "").trim(); if (t && state.activeChatPeer) { NetSync.sendPrivateMsg(state.activeChatPeer, t); document.getElementById("dm-input").value = ""; } },
  renderBag(el) {
    const p = state.player, st = RADIO_STATIONS[state.radioStation] || RADIO_STATIONS[0];
    const hasSpk = (p.bag.parlante || 0) > 0;
    const radioBox = `<div class="post-card" style="margin-bottom:8px;"><strong>📻 Radio: ${st.name}</strong> · ${state.radioOn && hasSpk ? "Encendida" : "Apagada"}<div style="display:flex;gap:6px;margin-top:6px;"><button class="btn-mini" onclick="Game.cycleRadioStation()">Cambiar emisora</button><button class="btn-mini" ${hasSpk ? "" : "disabled"} onclick="Game.useItem('parlante')">${state.radioOn ? "Apagar" : "Encender"}</button></div></div>`;
    const rows = Object.entries(p.bag).filter(([, v]) => v > 0).map(([k, v]) => `<div class="shop-row"><span>${k} (x${v})</span><button class="btn-mini" onclick="Game.useItem('${k}')">Usar</button></div>`).join("") || "<p>Bolsa vacía.</p>";
    el.innerHTML = radioBox + rows;
  },
  renderBank(el) {
    const p = state.player;
    el.innerHTML = `<p>Efectivo: <strong>${fmtCOP(p.money)}</strong> · Bóveda: <strong>${fmtCOP(p.vault.money || 0)}</strong></p><input id="tr-user" placeholder="usuario destino" style="width:100%;padding:8px;margin:6px 0;border-radius:8px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2);" /><input id="tr-amt" type="number" placeholder="Monto COP" style="width:100%;padding:8px;margin:6px 0;border-radius:8px;background:#0f172a;color:#fff;border:1px solid rgba(255,255,255,0.2);" /><button class="btn-primary" onclick="PhoneUI.transfer()">Transferir</button>`;
  },
  async transfer() {
    const to = cleanUser(document.getElementById("tr-user").value), amt = Math.round(Number(document.getElementById("tr-amt").value || 0));
    if (!to || amt <= 0 || state.player.money < amt) return showToast("Datos o saldo inválidos.");
    if (!(await NetSync.userExists(to))) return showToast("Usuario no existe.");
    state.player.money -= amt; await NetSync.sendTransfer(to, amt); Game.saveProfile(); Game.updateHUD(); this.render(); showToast("Transferencia enviada.");
  },
  renderStats(el) {
    const p = state.player, side = p.faction === "orden" ? "orden" : "pueblo";
    el.innerHTML = `<p><strong>${escapeHTML(p.name)}</strong> (@${escapeHTML(p.user)}) · ${p.faction.toUpperCase()}</p><p>Nivel ${p.level} · XP ${p.xp} · Fuerza ${p.strength} · Sueño ${Math.round(p.sleep ?? 100)}%</p><p>Fondos ${side.toUpperCase()}: ${fmtCOP(state.govFunds[side] || 0)}</p><p>Ganado sesión: ${fmtCOP(state.sessionEarned)}</p><button class="btn-secondary" onclick="localStorage.removeItem('db_session_user');location.reload();">Cerrar sesión</button>`;
  }
};

window.addEventListener("DOMContentLoaded", () => {
  NetSync.init();
  const savedUser = localStorage.getItem("db_session_user");
  if (savedUser) document.getElementById("auth-user").value = savedUser;
});
