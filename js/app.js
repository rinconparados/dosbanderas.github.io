/* APLICACIÓN PRINCIPAL: AUTH, MANDO UNIFICADO CON CÁMARA, POLICÍA POR FRONTERA, SOLDADOS 450 HP, GUERRA CON TODOS LOS BOTS, TELÉFONO, BOLSA Y GPS */
const AuthUI = {
  mode: "login", gender: "hombre", faction: "pueblo",
  switchTab(m) {
    this.mode = m;
    document.getElementById("tab-login").classList.toggle("active", m === "login");
    document.getElementById("tab-register").classList.toggle("active", m === "register");
    document.getElementById("register-fields").classList.toggle("hidden", m !== "register");
    document.getElementById("auth-submit").textContent = m === "login" ? "Iniciar Sesión" : "Crear Cuenta";
  },
  selectGender(g) { this.gender = g; document.querySelectorAll(".gender-btn").forEach(b => b.classList.toggle("selected", b.dataset.gender === g)); },
  selectFaction(f) { this.faction = f; document.querySelectorAll(".faction-btn").forEach(b => b.classList.toggle("selected", b.dataset.faction === f)); },
  showError(msg) { const el = document.getElementById("auth-error"); el.textContent = msg; el.classList.remove("hidden"); },
  async submit() {
    const u = cleanUser(document.getElementById("auth-user").value);
    const p = document.getElementById("auth-pass").value;
    const remember = document.getElementById("auth-remember").checked;
    if (u.length < 3 || p.length < 4) return this.showError("Usuario mín. 3 letras y contraseña mín. 4.");
    const passHash = await hashPass(p);
    NetSync.init();
    if (this.mode === "register") {
      const name = (document.getElementById("auth-name").value || u).trim().slice(0, 24);
      if (await NetSync.userExists(u)) return this.showError("Ese usuario ya existe.");
      const profile = {
        user: u, name, gender: this.gender, faction: this.faction,
        verified: false, isPolice: false, hp: 100, hunger: 100, thirst: 100, energy: 100,
        strength: 10, level: 1, xp: 0, power: 0, money: 25000,
        bag: { pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 1, botiquin: 1, ganzua: 1, balde: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0, parlante: 0, pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0, municionPesada: 0, antorcha: 0, explosivo: 0 },
        vault: { money: 0, items: {} },
        hasDog: false, equippedWeapon: null, rodUses: 0, ownedCar: null, garagedCar: null, ownedTank: null, inTank: false,
        children: [], contacts: [], wantedUntil: 0, hiddenUntil: 0,
        x: this.faction === "orden" ? 36 : -36, z: 0, rotY: this.faction === "orden" ? -Math.PI / 2 : Math.PI / 2
      };
      if (NetSync.enabled) await NetSync.db.ref("users/" + u).set({ passHash, profile });
      if (remember) localStorage.setItem("db_session_user", u);
      Game.start(profile);
    } else {
      if (!NetSync.enabled) return this.showError("Sin conexión a Firebase.");
      const snap = await NetSync.db.ref("users/" + u).once("value");
      if (!snap.exists()) return this.showError("Usuario no encontrado.");
      const data = snap.val();
      if (data.passHash !== passHash) return this.showError("Contraseña incorrecta.");
      const profile = data.profile || { user: u, name: u, faction: "pueblo", money: 25000 };
      if (remember) localStorage.setItem("db_session_user", u);
      Game.start(profile);
    }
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

    // 1. Soldados (armyBots) corren al puente a defender/atacar
    World3D.armyBots.forEach(a => {
      if (a.dead) {
        if (now >= a.respawnAt) {
          a.dead = false;
          a.hp = armyCap;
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
        return;
      }

      const rivals = a.faction === "pueblo" ? oBots.filter(r => !r.dead) : pBots.filter(r => !r.dead);
      let target = null, bestD = 48;
      rivals.forEach(r => {
        const d = Math.hypot(r.mesh.position.x - a.mesh.position.x, r.mesh.position.z - a.mesh.position.z);
        if (d < bestD) { bestD = d; target = r; }
      });

      if (target) {
        const dx = target.mesh.position.x - a.mesh.position.x;
        const dz = target.mesh.position.z - a.mesh.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        a.mesh.rotation.y = Math.atan2(dx, dz);
        if (dist > 6.5) {
          a.mesh.position.x = Math.max(-18, Math.min(18, a.mesh.position.x + (dx / dist) * 7.5 * dt));
          a.mesh.position.z = Math.max(-8.5, Math.min(8.5, a.mesh.position.z + (dz / dist) * 7.5 * dt));
        }
        a.hitCd = Math.max(0, (a.hitCd || 0) - dt);
        if (a.hitCd <= 0) {
          a.hitCd = 1.05;
          World3D.spawnTracer(a.mesh.position.x, a.mesh.position.z, a.mesh.rotation.y, false);
          const dPlayer = Math.hypot(a.mesh.position.x - state.player.x, a.mesh.position.z - state.player.z);
          SoundFX.shot(SoundFX.volForDist(dPlayer, 55));
          target.hp -= 16;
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
        const targetX = a.faction === "pueblo" ? -3 : 3;
        const dx = targetX - a.mesh.position.x;
        const dz = 0 - a.mesh.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (dist > 1.2) {
          a.mesh.position.x += (dx / dist) * 7.5 * dt;
          a.mesh.position.z += (dz / dist) * 7.5 * dt;
          a.mesh.rotation.y = Math.atan2(dx, dz);
        }
      }
      World3D.animateHumanoid(a.mesh, 6.5, dt, null, false, a.hitCd > 0.7 ? 0.8 : 0, "gun");
    });

    // 2. Policías y NPCs de ambos pueblos también corren al puente en guerra
    if (state.war.active) {
      World3D.policeBots.forEach((pb, i) => {
        if (pb.dead) return;
        const targetX = pb.city === "pueblo" ? -6 - (i % 2) * 3 : 6 + (i % 2) * 3;
        const targetZ = (i % 2 === 0 ? -4 : 4);
        const dx = targetX - pb.mesh.position.x;
        const dz = targetZ - pb.mesh.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (dist > 1.2) {
          pb.mesh.position.x += (dx / dist) * 8.2 * dt;
          pb.mesh.position.z += (dz / dist) * 8.2 * dt;
          pb.mesh.rotation.y = Math.atan2(dx, dz);
          World3D.animateHumanoid(pb.mesh, 8.2, dt, null, false, 0, "gun");
        }
      });

      World3D.npcs.forEach((n, i) => {
        if (n.dead) return;
        const isPueblo = i < 3;
        const targetX = isPueblo ? -9 - (i % 3) * 2.2 : 9 + (i % 3) * 2.2;
        const targetZ = (i % 2 === 0 ? -5.5 : 5.5);
        const dx = targetX - n.mesh.position.x;
        const dz = targetZ - n.mesh.position.z;
        const dist = Math.hypot(dx, dz) || 1;
        if (dist > 1.2) {
          n.mesh.position.x += (dx / dist) * 6.8 * dt;
          n.mesh.position.z += (dz / dist) * 6.8 * dt;
          n.mesh.rotation.y = Math.atan2(dx, dz);
          World3D.animateHumanoid(n.mesh, 6.8, dt);
        }
      });
    }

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
      text: `⚔️ ¡GUERRA EN EL PUENTE! ${attackerFaction.toUpperCase()} vs ${defenderFaction.toUpperCase()} (sin policía durante la guerra)`
    });
    showToast("⚔️ ¡Guerra activa en el puente! La policía no interviene.");
  },

  registerAttack(attackerFaction) {
    const clock = getGameClock();
    const side = attackerFaction === "orden" ? "orden" : "pueblo";
    const def = side === "orden" ? "pueblo" : "orden";
    if (!state.war.active) {
      this.startWar(side, def, clock.totalGameHours, clock.dayIndex);
    } else {
      NetSync.saveWar({ lastAttackGameHours: clock.totalGameHours, attackerFaction: side });
    }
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

const Game = {
  keys: {}, lastTime: 0, netAccum: 0, hostAccum: 0, hudAccum: 0, saveAccum: 0, eventAccum: 0,

  start(profile) {
    Object.assign(state.player, profile);
    state.player.bag = { ...state.player.bag, ...(profile.bag || {}) };
    state.player.vault = { money: 0, items: {}, ...(profile.vault || {}) };
    state.player.hp = Math.min(getMaxHP(), state.player.hp || 100);
    state.playerId = state.player.user + "_" + Math.random().toString(36).slice(2, 7);
    state.started = true;
    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("hud").classList.remove("hidden");
    World3D.init();
    World3D.restoreGaragedCar();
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
    jz.addEventListener("pointerup", endJoy); jz.addEventListener("pointercancel", endJoy);

    const camZone = document.getElementById("camera-drag-zone");
    camZone.addEventListener("pointerdown", e => { camDrag = true; lastCamX = e.clientX; World3D.manualCamActive = true; });
    window.addEventListener("pointermove", e => {
      if (!camDrag) return;
      World3D.camYawOffset -= (e.clientX - lastCamX) * 0.0085;
      lastCamX = e.clientX;
    });
    window.addEventListener("pointerup", () => { camDrag = false; });

    const atkBtn = document.getElementById("btn-attack");
    let atkTapTimer = null;
    atkBtn.addEventListener("pointerdown", e => {
      e.preventDefault();
      this.useWeapon();
      atkTapTimer = setTimeout(() => { atkTapTimer = "cycle"; this.cycleWeapon(); }, 460);
    });
    atkBtn.addEventListener("pointerup", () => { if (atkTapTimer && atkTapTimer !== "cycle") clearTimeout(atkTapTimer); atkTapTimer = null; });

    const spBtn = document.getElementById("btn-sprint");
    spBtn.addEventListener("pointerdown", () => { state.sprinting = true; });
    spBtn.addEventListener("pointerup", () => { state.sprinting = false; });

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
    } else if (key === "leche") {
      p.bag[key]--;
      p.hunger = Math.min(100, p.hunger + 15);
      p.thirst = Math.min(100, p.thirst + 25);
      p.hp = Math.min(getMaxHP(), p.hp + 15);
      showToast("🥛 Bebiste leche (+15 HP, +25 sed).");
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
    if (state.inVehicle) this.exitVehicle();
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
        hitAny = true;
        if (Math.abs(p.x) < 28 && Math.abs(p.z) < 16) BridgeWarEngine.registerAttack(p.faction);
      }
    });

    World3D.armyBots.forEach(a => {
      if (a.dead) return;
      if (Math.hypot(a.mesh.position.x - p.x, a.mesh.position.z - p.z) <= range) {
        a.hp = (a.hp ?? armyCap) - dmg;
        hitAny = true;
        if (Math.abs(p.x) < 28 && Math.abs(p.z) < 16) BridgeWarEngine.registerAttack(p.faction);
        if (a.hp <= 0) {
          a.dead = true;
          a.respawnAt = serverNow() + 14000;
          a.mesh.visible = false;
          p.money += Math.round(9000 * getPayMultiplier());
          this.gainXP(18);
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
        if (!state.war.active) this.setWanted();
        if (pb.hp <= 0) {
          pb.dead = true; pb.respawnAt = serverNow() + 20000; pb.mesh.visible = false;
          p.money += Math.round(7500 * getPayMultiplier()); this.gainXP(14);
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
        if (!state.war.active) this.setWanted();
        if (pc.hp <= 0) {
          pc.dead = true; pc.respawnAt = serverNow() + 26000; pc.mesh.visible = false;
          p.money += Math.round(14000 * getPayMultiplier()); this.gainXP(20);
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
        n.hp -= dmg; hitAny = true;
        if (!state.war.active) this.setWanted();
        if (n.hp <= 0) {
          n.dead = true; n.respawnAt = serverNow() + 22000; n.mesh.visible = false;
          NetSync.updateEntityDamage("npcs", n.id, 0, true);
        }
      }
    });

    World3D.bulls.forEach(b => {
      if (b.dead) return;
      if (Math.hypot(b.mesh.position.x - p.x, b.mesh.position.z - p.z) <= range + 1.5) {
        b.hp -= dmg; b.angryUntil = serverNow() + 20000; state.bullsAngryUntil = b.angryUntil; hitAny = true;
        if (b.hp <= 0) {
          b.dead = true; b.respawnAt = serverNow() + 25000; b.mesh.visible = false;
          p.bag.pescado = (p.bag.pescado || 0) + 2; this.gainXP(15);
          NetSync.updateEntityDamage("bulls", b.id, 0, true);
          showToast("🐂 Toro cazado (+2 carne).");
        }
      }
    });

    if (!hitAny && weapon !== "Cañón de tanque") showToast(weapon === "Pistola" ? "🔫 Disparo." : "👊 Golpe al aire.");
  },

  updateWorld(dt) {
    const p = state.player, now = serverNow();
    const clock = getGameClock();
    state.dayTime = clock.dayTime;
    state.dayIndex = clock.dayIndex;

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
    if (World3D.rainSystem) {
      World3D.rainSystem.visible = state.isRaining;
      if (state.isRaining) {
        World3D.rainSystem.position.set(p.x, 0, p.z);
        const pos = World3D.rainSystem.geometry.attributes.position;
        for (let i = 1; i < pos.count * 3; i += 3) { pos.array[i] -= 36 * dt; if (pos.array[i] < 0) pos.array[i] = 28; }
        pos.needsUpdate = true;
      }
    }

    const skyHex = isNight ? 0x0f172a : (state.isRaining ? 0x64748b : 0x87ceeb);
    World3D.scene.background.setHex(skyHex);
    World3D.scene.fog.color.setHex(skyHex);
    World3D.hemiLight.intensity = isNight ? 0.34 : (state.isRaining ? 0.55 : 0.78);
    World3D.sunLight.intensity = isNight ? 0.16 : (state.isRaining ? 0.45 : 1.0);
    World3D.streetLights.forEach(sl => { sl.bulbMat.color.setHex(isNight ? 0xfef08a : 0x64748b); sl.haloMat.opacity = isNight ? 0.36 : 0; });
    World3D.windowLights.forEach(wm => wm.color.setHex(isNight ? 0xfde047 : 0x334155));

    if (World3D.waterMesh) World3D.waterMesh.position.y = -0.35 + Math.sin(now * 0.002) * 0.08;
    p.hunger = Math.max(0, p.hunger - dt * 0.09);
    p.thirst = Math.max(0, p.thirst - dt * 0.13);
    if (p.hunger <= 0 || p.thirst <= 0) { p.hp = Math.max(0, p.hp - dt * 1.6); if (p.hp <= 0) this.triggerDeath("hospital"); }
    if (!state.sprinting) p.energy = Math.min(100, p.energy + dt * 2.2);

    if (state.energyCrashAt && now - state.energyCrashAt < 18000) {
      p.energy = Math.max(5, p.energy - GAME_CONFIG.economy.energyDrink.crashEnergyDrain * dt * 0.12);
    }

    const isHidden = now < (p.hiddenUntil || 0);
    const isWanted = !state.war.active && now < (p.wantedUntil || 0);
    let maxSirenVol = 0;

    if (state.isHost) {
      const rem = state.remoteEntities || {};
      World3D.traffic.forEach(c => {
        if (c.saved || c.driver === p.user) return;
        const rc = rem.cars?.[c.id];
        if (rc && rc.sold) { c.mesh.visible = false; return; }
        c.mesh.visible = true;
        if (c.parked) return;
        const atLight = World3D.trafficLights.some(tl => {
          if (c.axis === "x") {
            const d = (tl.x - c.mesh.position.x) * c.dir;
            return d > 3.5 && d < 12.5 && Math.abs(tl.z - c.mesh.position.z) < 12;
          }
          const d = (tl.z - c.mesh.position.z) * c.dir;
          return d > 3.5 && d < 12.5 && Math.abs(tl.x - c.mesh.position.x) < 12;
        }) && ((c.axis === "x" && state.trafficPhase >= 1) || (c.axis === "z" && state.trafficPhase < 1));
        if (!atLight) {
          if (c.axis === "x") {
            c.mesh.position.x += c.dir * c.speed * dt;
            if (c.mesh.position.x > 165) c.mesh.position.x = -165;
            if (c.mesh.position.x < -165) c.mesh.position.x = 165;
          } else {
            c.mesh.position.z += c.dir * c.speed * dt;
            if (c.mesh.position.z > 165) c.mesh.position.z = -165;
            if (c.mesh.position.z < -165) c.mesh.position.z = 165;
          }
        }
      });

      World3D.policeCars.forEach(pc => {
        if (pc.dead) { if (now >= pc.respawnAt) { pc.dead = false; pc.hp = 350; pc.mesh.visible = true; } return; }
        const chasing = isWanted && !isHidden && pc.city === state.wantedCity;
        let vx = pc.dir * 13;
        if (chasing) {
          const dx = p.x - pc.mesh.position.x, dz = p.z - pc.mesh.position.z, dist = Math.hypot(dx, dz) || 1;
          const nextX = pc.mesh.position.x + (dx / dist) * 16.5 * dt;
          if (pc.city === "pueblo" && nextX > -14) pc.mesh.position.x = -14;
          else if (pc.city === "orden" && nextX < 14) pc.mesh.position.x = 14;
          else { pc.mesh.position.x = nextX; pc.mesh.position.z += (dz / dist) * 16.5 * dt; }
          pc.mesh.rotation.y = Math.atan2(dz, dx);
          if (dist < 4.5 && !p.inTank) { p.hp -= 18 * dt; if (p.hp <= 0) this.triggerDeath("jail"); }
          maxSirenVol = Math.max(maxSirenVol, SoundFX.volForDist(dist, 55));
        } else {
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
        if (state.war.active) return; // En guerra corren al puente con BridgeWarEngine
        const chasing = isWanted && !isHidden && pb.city === state.wantedCity;
        const dx = p.x - pb.mesh.position.x, dz = p.z - pb.mesh.position.z, dist = Math.hypot(dx, dz) || 1;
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
            const dmg = p.inTank ? 3 : 13;
            p.hp = Math.max(0, p.hp - dmg);
            if (p.hp <= 0) this.triggerDeath("jail");
          }
          maxSirenVol = Math.max(maxSirenVol, SoundFX.volForDist(dist, 36));
        } else {
          pb.mesh.position.x += (pb.homeX - pb.mesh.position.x) * Math.min(1, dt * 3);
          pb.mesh.position.z += (pb.homeZ - pb.mesh.position.z) * Math.min(1, dt * 3);
        }
        World3D.animateHumanoid(pb.mesh, chasing ? 7.8 : 0, dt, null, false, pb.hitCd > 0.9 ? 0.8 : 0, "gun");
      });

      World3D.npcs.forEach(n => {
        if (n.dead) { if (now >= n.respawnAt) { n.dead = false; n.hp = 60; n.mesh.visible = true; } return; }
        if (state.war.active) return; // En guerra corren al puente con BridgeWarEngine
        n.mesh.position.x += n.dir * 2.5 * dt;
        if (Math.abs(n.mesh.position.x - n.baseX) > 12) n.dir *= -1;
        n.mesh.rotation.y = n.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
        World3D.animateHumanoid(n.mesh, 2.5, dt);
      });

      World3D.cows.forEach(c => {
        if (c.dead) { if (now >= c.respawnAt) { c.dead = false; c.hp = 75; c.mesh.visible = true; } return; }
        if (c.tied) { c.mesh.position.x += (p.x - 1.5 - c.mesh.position.x) * Math.min(1, dt * 4); c.mesh.position.z += (p.z - 1.5 - c.mesh.position.z) * Math.min(1, dt * 4); }
        else { c.mesh.position.x += c.dir * 1.4 * dt; if (Math.abs(c.mesh.position.x - c.homeX) > 6) c.dir *= -1; }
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

      BridgeWarEngine.update(dt);
    } else {
      const rem = state.remoteEntities || {};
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
      applyRem(World3D.npcs, rem.npcs);
      applyRem(World3D.bulls, rem.bulls);
    }

    if (!state.war.active) {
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

    this.checkNearbyTarget();
    this.updateWarBoard();
    this.updateHUD();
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
      const rem = Math.max(0, (state.war.nextWarGameHours || 24) - clock.totalGameHours);
      el.textContent = `🕊️ Próxima guerra: ${rem.toFixed(1)}h · ${flagTxt}`;
      el.classList.remove("active");
    }
  },

  checkNearbyTarget() {
    const p = state.player, btn = document.getElementById("interact-btn"), txt = document.getElementById("interact-text");
    state.nearbyTarget = null;
    if (state.inVehicle) { btn.classList.add("hidden"); return; }
    for (const pl of World3D.places) {
      if (Math.hypot(pl.x - p.x, pl.z - p.z) <= pl.radius) {
        state.nearbyTarget = pl;
        txt.textContent = `${pl.emoji} ${pl.label}`;
        btn.classList.remove("hidden");
        return;
      }
    }
    for (const c of World3D.traffic) {
      if (c.mesh.visible && !c.saved && Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z) <= 4.4) {
        state.nearbyTarget = { type: "car", carRef: c };
        txt.textContent = c.parked ? "🚗 Subir" : "🚗 Robar / Subir";
        btn.classList.remove("hidden");
        return;
      }
    }
    btn.classList.add("hidden");
  },

  interact() {
    if (state.dead || state.busyAction) return;
    const t = state.nearbyTarget, p = state.player;
    if (!t) return;
    if (t.type === "car") {
      const c = t.carRef;
      if (c.saved && c.id !== "garage_" + p.user) return showToast("Ese carro pertenece a otro jugador.");
      this.enterVehicle(c); return;
    }
    if (t.type === "flag") {
      if (state.war.active && state.war.flagLockedByPlayer && state.war.flagLockedByPlayer !== p.faction) {
        return showToast("🚩 La bandera está en disputa durante la guerra.");
      }
      NetSync.setFlag(p.faction);
      if (state.war.active) NetSync.saveWar({ flagLockedByPlayer: p.faction });
      this.gainXP(15); showToast(`🚩 ¡Bandera de ${p.faction.toUpperCase()} izada!`); return;
    }
    if (t.type === "raft") {
      const destX = p.x < 0 ? 22 : -22;
      p.x = destX; p.z = GAME_CONFIG.raftZ;
      World3D.playerMesh.position.set(p.x, 0, p.z);
      this.gainXP(10); showToast("🛶 Cruzaste el río en balsa."); return;
    }
    if (t.type === "hide_spot") {
      const now = serverNow();
      const lastUsed = state.hidingSpotsUsed[t.id] || 0;
      if (now - lastUsed < 45000) return showToast("Escondite en enfriamiento.");
      state.hidingSpotsUsed[t.id] = now;
      p.hiddenUntil = now + 18000;
      p.wantedUntil = 0;
      state.wantedCity = null;
      showToast("⚫ Oculto por 18s (nadie te ve).");
      NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
      return;
    }
    if (t.type === "fishing") {
      if (p.money < GAME_CONFIG.rodRentCost) return showToast("Necesitas $1.500.");
      p.money -= GAME_CONFIG.rodRentCost; p.rodUses = 3;
      this.startTimedAction("fishing", "Pescando...", 4200, () => {
        p.bag.pescado = (p.bag.pescado || 0) + 2;
        this.gainXP(12); showToast("🐟 Pescado x2.");
      }); return;
    }
    if (t.type === "farm") {
      this.startTimedAction("farm", "Cosechando...", 4200, () => {
        p.bag.cosecha = (p.bag.cosecha || 0) + 2;
        this.gainXP(12); showToast("🌾 Cosecha x2.");
      }); return;
    }
    if (t.type === "cow") {
      const c = t.cowRef;
      if ((p.bag.cuerda || 0) > 0 && !c.tied && !state.tiedCow) {
        p.bag.cuerda--; c.tied = true; state.tiedCow = c; showToast("🪢 Vaca amarrada."); return;
      }
      this.startTimedAction("work", "Ordeñando...", 3200, () => {
        p.bag.leche = (p.bag.leche || 0) + 2; this.gainXP(10); showToast("🥛 Leche x2.");
      }); return;
    }
    if (t.type === "dog") {
      if ((p.bag.hueso || 0) <= 0) return showToast("Necesitas un hueso.");
      p.bag.hueso--; p.hasDog = true; t.dogRef.tamed = true; t.dogRef.mesh.visible = false;
      World3D.spawnPetDog(); showToast("🐶 ¡Perro domado!"); return;
    }
    if (t.type === "gym") {
      const eco = GAME_CONFIG.economy.gym;
      if (serverNow() - state.lastGymAt < eco.cooldownMs) return showToast("Descansa un poco antes de entrenar.");
      if (p.money < eco.cost) return showToast(`Entrenar cuesta ${fmtCOP(eco.cost)}.`);
      if (p.energy < eco.energyCost) return showToast("Te falta energía.");
      p.money -= eco.cost; p.energy -= eco.energyCost; state.lastGymAt = serverNow();
      this.startTimedAction("work", "Entrenando fuerza...", 3500, () => {
        p.strength = Math.min(eco.maxStrength, p.strength + 2);
        p.hp = Math.min(getMaxHP(), p.hp + 8);
        this.gainXP(16);
        showToast(`💪 Fuerza ${p.strength} (HP máx ${getMaxHP()}).`);
      }); return;
    }
    if (t.type === "shop") this.openShopModal();
    else if (t.type === "hardware") this.openHardwareModal();
    else if (t.type === "workshop") this.openWorkshopModal();
    else if (t.type === "illegal") {
      if (p.level < 6) return showToast("Mercado clandestino requiere Nivel 6.");
      this.openBlackMarketModal();
    } else if (t.type === "hospital") {
      p.hp = getMaxHP(); p.hunger = 100; p.thirst = 100;
      showToast("🏥 Salud restaurada."); this.updateHUD();
    } else if (t.type === "police_station") {
      p.wantedUntil = 0; state.wantedCity = null; p.isPolice = !p.isPolice;
      showToast(p.isPolice ? "🚔 Servicio policial activado." : "Servicio policial desactivado.");
    } else if (t.type === "governor") this.openGovernorModal();
    else if (t.type === "house") this.openHouseModal(t);
  },

  startTimedAction(type, label, ms, onDone) {
    const wrap = document.getElementById("action-bar-wrap"), fill = document.getElementById("action-bar-fill"), lbl = document.getElementById("action-bar-label");
    lbl.textContent = label; wrap.classList.remove("hidden");
    const start = performance.now();
    state.busyAction = { type, onDone };
    const step = now => {
      const pct = Math.min(100, ((now - start) / ms) * 100);
      fill.style.width = pct + "%";
      if (pct < 100 && state.busyAction) requestAnimationFrame(step);
      else { wrap.classList.add("hidden"); fill.style.width = "0%"; const cb = state.busyAction?.onDone; state.busyAction = null; if (cb) cb(); this.saveProfile(); this.updateHUD(); }
    };
    requestAnimationFrame(step);
  },

  openShopModal() {
    const pr = GAME_CONFIG.economy.shop;
    this.openModal("Tienda", `
      <div class="modal-list">
        <button onclick="Game.buyItem('pan',${pr.pan},25,0)">🥖 Pan (${fmtCOP(pr.pan)})</button>
        <button onclick="Game.buyItem('agua',${pr.agua},0,30)">💧 Agua (${fmtCOP(pr.agua)})</button>
        <button onclick="Game.buyItem('cafe',${pr.cafe},10,20)">☕ Café (${fmtCOP(pr.cafe)})</button>
        <button onclick="Game.buyItem('botiquin',${pr.botiquin},0,0)">🩺 Botiquín (${fmtCOP(pr.botiquin)})</button>
        <button onclick="Game.sellBag('pescado',${pr.pescado})">🐟 Vender Pescado (${fmtCOP(pr.pescado)} c/u)</button>
        <button onclick="Game.sellBag('cosecha',${pr.cosecha})">🌾 Vender Cosecha (${fmtCOP(pr.cosecha)} c/u)</button>
        <button onclick="Game.sellBag('leche',${pr.leche})">🥛 Vender Leche (${fmtCOP(pr.leche)} c/u)</button>
      </div>
    `);
  },
  openHardwareModal() {
    const pr = GAME_CONFIG.economy.hardware;
    this.openModal("Ferretería", `
      <div class="modal-list">
        <button onclick="Game.buyItem('parlante',${pr.parlante},0,0)">🔊 Parlante Bluetooth (${fmtCOP(pr.parlante)})</button>
        <button onclick="Game.buyItem('balde',${pr.balde},0,0)">🪣 Balde de agua (${fmtCOP(pr.balde)})</button>
        <button onclick="Game.buyItem('cuerda',${pr.cuerda},0,0)">🪢 Cuerda (${fmtCOP(pr.cuerda)})</button>
        <button onclick="Game.buyItem('linterna',${pr.linterna},0,0)">🔦 Linterna (${fmtCOP(pr.linterna)})</button>
        <button onclick="Game.buyItem('martillo',${pr.martillo},0,0)">🔨 Martillo (${fmtCOP(pr.martillo)})</button>
        <button onclick="Game.buyItem('ganzua',${pr.ganzua},0,0)">🗝️ Ganzúa (${fmtCOP(pr.ganzua)})</button>
      </div>
    `);
  },
  openBlackMarketModal() {
    const pr = GAME_CONFIG.economy.blackMarket;
    this.openModal("Mercado Clandestino", `
      <div class="modal-list">
        <button onclick="Game.buyItem('cuchillo',${pr.cuchillo},0,0)">🔪 Cuchillo (${fmtCOP(pr.cuchillo)})</button>
        <button onclick="Game.buyItem('pistola',${pr.pistola},0,0)">🔫 Pistola (${fmtCOP(pr.pistola)})</button>
        <button onclick="Game.buyItem('municionPesada',${pr.municionPesada},0,0)">📦 Munición x12 (${fmtCOP(pr.municionPesada)})</button>
        <button onclick="Game.buyItem('antorcha',${pr.antorcha},0,0)">🔥 Antorcha incendiaria (${fmtCOP(pr.antorcha)})</button>
        <button onclick="Game.buyItem('explosivo',${pr.explosivo},0,0)">💣 Explosivo (${fmtCOP(pr.explosivo)})</button>
      </div>
    `);
  },
  openWorkshopModal() {
    const p = state.player, v = GAME_CONFIG.economy.vehicles;
    this.openModal("Taller", `
      <div class="modal-list">
        <button onclick="Game.buyCar()">🚗 Comprar Carro (${fmtCOP(v.carPrice)})</button>
        <button onclick="Game.paintCar()">🎨 Pintar / Neón ($35.000)</button>
        <button onclick="Game.sellCar()">💵 Vender Carro (${fmtCOP(v.carSellRefund)})</button>
        <small>Saldo: ${fmtCOP(p.money)}</small>
      </div>
    `);
  },
  openGovernorModal() {
    const p = state.player, t = GAME_CONFIG.economy.vehicles;
    const f = p.faction;
    const govBal = state.govFunds[f] || 0;
    this.openModal("Gobernación", `
      <div class="modal-list">
        <small>Fondos ${f.toUpperCase()}: <strong>${fmtCOP(govBal)}</strong></small>
        <button onclick="Game.donateGov(25000)">🏛️ Donar $25.000 a ${f.toUpperCase()}</button>
        <button onclick="Game.buyTank()">🛡️ Comprar Tanque (Nv.${t.tankMinLevel}+ · ${fmtCOP(t.tankPrice)})</button>
        <button onclick="Game.requestGovHouseRepair()">🚒 Reparar Casa Incendiada (${fmtCOP(GAME_CONFIG.economy.houses.govRepairCost)})</button>
        <button onclick="Game.claimVerification()">✓ Solicitar Verificación (Nv.10+)</button>
      </div>
    `);
  },
  claimVerification() {
    const p = state.player;
    if (p.level < 10) return showToast("Requiere Nivel 10 o superior.");
    p.verified = true;
    this.saveProfile(); this.updateHUD();
    showToast("✓ ¡Cuenta verificada!"); this.closeModal();
  },
  donateGov(amt) {
    const p = state.player;
    if (p.money < amt) return showToast("Dinero insuficiente.");
    p.money -= amt; NetSync.addGovFunds(p.faction, amt); this.gainXP(10);
    showToast(`🏛️ Donaste ${fmtCOP(amt)}.`); this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  buyTank() {
    const p = state.player, t = GAME_CONFIG.economy.vehicles;
    if (p.level < t.tankMinLevel) return showToast(`Requiere Nivel ${t.tankMinLevel}.`);
    if (p.ownedTank) return showToast("Ya tienes un tanque.");
    if (p.money < t.tankPrice) return showToast("Dinero insuficiente.");
    p.money -= t.tankPrice; p.ownedTank = { faction: p.faction, boughtAt: Date.now() };
    World3D.spawnMyTank(); this.updateVehicleButtons(); this.saveProfile(); this.updateHUD();
    showToast("🛡️ ¡Tanque adquirido!"); this.closeModal();
  },
  requestGovHouseRepair() {
    const p = state.player, id = getMyOwnedHouseId(), cost = GAME_CONFIG.economy.houses.govRepairCost;
    if (!id) return showToast("No tienes casa propia.");
    if (!(state.burningHouses[id] > serverNow())) return showToast("Tu casa no está incendiada.");
    if (p.money < cost) return showToast("Dinero insuficiente.");
    p.money -= cost; delete state.burningHouses[id];
    const h = state.houses[id] || { owner: p.user, level: 1, progress: 100 };
    h.hp = GAME_CONFIG.economy.houses.levels[h.level || 1].maxHp;
    NetSync.saveHouse(id, h); this.saveProfile(); this.updateHUD();
    showToast("🚒 ¡Bomberos apagaron el incendio!"); this.closeModal();
  },
  openHouseModal(t) {
    const p = state.player, h = state.houses[t.id] || { owner: null, progress: t.kind === "built_house" ? 100 : 0, level: 1, hp: 320, vault: { money: 0, items: {} } };
    const lvl = Math.max(1, Math.min(3, Number(h.level || 1)));
    const cfg = GAME_CONFIG.economy.houses.levels[lvl];
    const nextCfg = GAME_CONFIG.economy.houses.levels[lvl + 1];
    const isOwner = h.owner === p.user;
    const isBurning = (state.burningHouses[t.id] || 0) > serverNow();
    const btns = [];
    if (!h.owner) btns.push(`<button onclick="Game.buyHouse('${t.id}',${t.price || 150000})">🏠 Comprar (${fmtCOP(t.price || 150000)})</button>`);
    if (isOwner && (h.progress || 0) < 100) btns.push(`<button onclick="Game.buildHouseStep('${t.id}')">🧱 Construir (+25%)</button>`);
    if (isOwner && nextCfg) btns.push(`<button onclick="Game.upgradeHouse('${t.id}')">⬆️ Subir a Nv.${lvl + 1} (${fmtCOP(nextCfg.upgradeCost)})</button>`);
    if (isOwner) {
      btns.push(`<button onclick="Game.depositVault('${t.id}',25000)">🔒 Guardar $25.000 en bóveda</button>`);
      btns.push(`<button onclick="Game.withdrawVault('${t.id}',25000)">🔓 Retirar $25.000 de bóveda</button>`);
    }
    if (!isOwner && h.owner) {
      if ((p.bag.antorcha || 0) > 0) btns.push(`<button onclick="Game.burnHouse('${t.id}')">🔥 Incendiar casa (Antorcha)</button>`);
      if ((p.bag.explosivo || 0) > 0) btns.push(`<button onclick="Game.raidHouse('${t.id}')">💣 Asaltar bóveda (Explosivo)</button>`);
    }
    if (isBurning && (p.bag.balde || 0) > 0) btns.push(`<button onclick="Game.extinguishHouse('${t.id}')">🪣 Apagar incendio (Balde)</button>`);
    this.openModal(`${t.label} · Nv.${lvl} (${cfg.name})`, `
      <div class="modal-list">
        <small>Dueño: ${h.owner ? "@" + h.owner : "Disponible"} · HP: ${h.hp ?? cfg.maxHp}/${cfg.maxHp} · Bóveda: ${fmtCOP(h.vault?.money || 0)}</small>
        ${btns.join("")}
      </div>
    `);
  },
  buyHouse(id, price) {
    const p = state.player;
    if (p.money < price) return showToast("Dinero insuficiente.");
    p.money -= price;
    const h = state.houses[id] || { progress: 0, level: 1, vault: { money: 0, items: {} } };
    h.owner = p.user; h.level = h.level || 1; h.hp = GAME_CONFIG.economy.houses.levels[h.level].maxHp;
    NetSync.saveHouse(id, h); this.gainXP(25); this.saveProfile(); this.updateHUD();
    showToast("🏠 ¡Propiedad adquirida!"); this.closeModal();
  },
  buildHouseStep(id) {
    const p = state.player;
    const h = state.houses[id];
    if (!h || h.owner !== p.user) return;
    h.progress = Math.min(100, (h.progress || 0) + 25);
    NetSync.saveHouse(id, h); this.gainXP(15); this.saveProfile(); this.updateHUD();
    showToast(`🧱 Construcción al ${h.progress}%.`); this.closeModal();
  },
  upgradeHouse(id) {
    const p = state.player, h = state.houses[id];
    if (!h || h.owner !== p.user) return;
    const curLvl = h.level || 1, nextCfg = GAME_CONFIG.economy.houses.levels[curLvl + 1];
    if (!nextCfg || p.money < nextCfg.upgradeCost) return showToast("Dinero insuficiente.");
    p.money -= nextCfg.upgradeCost; h.level = curLvl + 1; h.hp = nextCfg.maxHp; h.progress = 100;
    NetSync.saveHouse(id, h); this.gainXP(35); this.saveProfile(); this.updateHUD();
    showToast(`🏰 ¡Casa mejorada a Nv.${h.level}!`); this.closeModal();
  },
  depositVault(id, amt) {
    const p = state.player, h = state.houses[id];
    if (!h || h.owner !== p.user || p.money < amt) return showToast("Dinero insuficiente.");
    p.money -= amt; h.vault = h.vault || { money: 0, items: {} }; h.vault.money += amt;
    NetSync.saveHouse(id, h); this.saveProfile(); this.updateHUD(); showToast("🔒 Dinero guardado en bóveda."); this.closeModal();
  },
  withdrawVault(id, amt) {
    const p = state.player, h = state.houses[id];
    if (!h || h.owner !== p.user) return;
    const take = Math.min(amt, h.vault?.money || 0);
    if (take <= 0) return showToast("Bóveda vacía.");
    h.vault.money -= take; p.money += take;
    NetSync.saveHouse(id, h); this.saveProfile(); this.updateHUD(); showToast(`🔓 Retiraste ${fmtCOP(take)}.`); this.closeModal();
  },
  burnHouse(id) {
    const p = state.player, h = state.houses[id];
    if (!h || !h.owner || (p.bag.antorcha || 0) <= 0) return;
    p.bag.antorcha--;
    state.burningHouses[id] = serverNow() + GAME_CONFIG.economy.houses.burnDurationMs;
    const cfg = GAME_CONFIG.economy.houses.levels[h.level || 1];
    h.hp = Math.max(0, (h.hp ?? cfg.maxHp) - Math.round(140 * (1 - cfg.defense)));
    NetSync.saveHouse(id, h);
    if (!state.war.active) this.setWanted();
    NetSync.publishPost({ author: "Sistema", faction: "libre", type: "alert", scope: "global", text: `🔥 ¡Incendio reportado en casa de @${h.owner}!` });
    this.saveProfile(); this.updateHUD(); showToast("🔥 ¡Casa incendiada!"); this.closeModal();
  },
  raidHouse(id) {
    const p = state.player, h = state.houses[id];
    if (!h || !h.owner || (p.bag.explosivo || 0) <= 0) return;
    p.bag.explosivo--;
    const cfg = GAME_CONFIG.economy.houses.levels[h.level || 1];
    h.hp = Math.max(0, (h.hp ?? cfg.maxHp) - Math.round(280 * (1 - cfg.defense)));
    const loot = Math.min(45000, Math.round((h.vault?.money || 0) * 0.35));
    if (loot > 0) { h.vault.money -= loot; p.money += loot; }
    NetSync.saveHouse(id, h);
    if (!state.war.active) this.setWanted();
    this.saveProfile(); this.updateHUD();
    showToast(loot > 0 ? `💣 ¡Botín de ${fmtCOP(loot)}!` : "💣 Daño causado a la estructura."); this.closeModal();
  },
  extinguishHouse(id) {
    const p = state.player;
    if ((p.bag.balde || 0) <= 0) return;
    p.bag.balde--; delete state.burningHouses[id];
    World3D.updateHouseVisuals(); this.saveProfile(); this.updateHUD(); showToast("🪣 Incendio apagado."); this.closeModal();
  },

  buyItem(k, cost, h, t) {
    const p = state.player; if (p.money < cost) return showToast("Dinero insuficiente.");
    p.money -= cost;
    if (k === "municionPesada") p.bag[k] = (p.bag[k] || 0) + 12;
    else p.bag[k] = (p.bag[k] || 0) + 1;
    p.hunger = Math.min(100, p.hunger + h); p.thirst = Math.min(100, p.thirst + t);
    this.updateWeaponUI(); this.saveProfile(); this.updateHUD(); showToast("Comprado.");
  },
  sellBag(k, price) {
    const p = state.player, c = p.bag[k] || 0; if (c <= 0) return showToast("No tienes.");
    p.bag[k] = 0; const gain = Math.round(c * price * getPayMultiplier());
    p.money += gain; this.gainXP(c * 5); this.saveProfile(); this.updateHUD(); showToast(`Vendiste +${fmtCOP(gain)}.`);
  },
  buyCar() {
    const p = state.player, price = GAME_CONFIG.economy.vehicles.carPrice;
    if (p.money < price) return showToast("Dinero insuficiente.");
    p.money -= price; p.ownedCar = { color: 0xef4444, neon: false };
    this.updateVehicleButtons(); this.saveProfile(); this.updateHUD(); showToast("🚗 ¡Carro comprado!");
  },
  paintCar() {
    const p = state.player; if (!p.ownedCar) return showToast("Compra un carro primero.");
    if (p.money < 35000) return showToast("Necesitas $35.000.");
    p.money -= 35000; p.ownedCar.color = 0x38bdf8; p.ownedCar.neon = true;
    if (World3D.myCarMesh) { World3D.scene.remove(World3D.myCarMesh); World3D.myCarMesh = null; }
    this.saveProfile(); this.updateHUD(); showToast("🎨 ¡Neón instalado!");
  },
  sellCar() {
    const p = state.player; if (!p.ownedCar && !p.garagedCar) return showToast("No tienes carro.");
    if (state.inVehicle?.id === "my_car") this.exitVehicle();
    if (World3D.myCarMesh) { World3D.scene.remove(World3D.myCarMesh); World3D.myCarMesh = null; }
    p.ownedCar = null; p.garagedCar = null; p.money += GAME_CONFIG.economy.vehicles.carSellRefund;
    this.updateVehicleButtons(); this.saveProfile(); this.updateHUD(); showToast("Carro vendido.");
  },
  toggleMyCar() {
    const p = state.player; if (!p.ownedCar) return showToast("Compra un carro.");
    if (state.inVehicle?.id === "my_car") { this.exitVehicle(); return; }
    if (!World3D.myCarMesh) {
      World3D.myCarMesh = World3D.createCarMesh(p.ownedCar.color || 0xef4444, !!p.ownedCar.neon);
      World3D.scene.add(World3D.myCarMesh);
    }
    const start = p.garagedCar || { x: p.x + 2, z: p.z, rotY: p.rotY };
    World3D.myCarMesh.position.set(start.x, 0, start.z); World3D.myCarMesh.rotation.y = start.rotY || 0;
    this.enterVehicle({ id: "my_car", mesh: World3D.myCarMesh, saved: true, isMine: true });
  },
  storeCurrentCar() {
    if (!state.inVehicle) return;
    const p = state.player, v = state.inVehicle;
    p.garagedCar = { x: v.mesh.position.x, z: v.mesh.position.z, rotY: v.mesh.rotation.y, color: p.ownedCar?.color || 0xef4444, neon: !!p.ownedCar?.neon };
    this.exitVehicle(); this.saveProfile(); showToast("🅿️ Carro guardado.");
  },
  enterVehicle(c) {
    state.player.inTank = false;
    state.inVehicle = c; c.parked = false; c.driver = state.player.user;
    World3D.playerMesh.visible = false;
    this.updateVehicleButtons();
    NetSync.updateDrivenCar(c.id, c.mesh.position.x, c.mesh.position.z, c.mesh.rotation.y, false, false);
    showToast("Conduciendo.");
  },
  exitVehicle() {
    if (!state.inVehicle) return;
    const c = state.inVehicle; c.parked = true; c.driver = null;
    state.player.x = c.mesh.position.x + 2.5; state.player.z = c.mesh.position.z;
    World3D.playerMesh.visible = true; World3D.playerMesh.position.set(state.player.x, 0, state.player.z);
    SoundFX.setHornHold(false);
    NetSync.updateDrivenCar(c.id, c.mesh.position.x, c.mesh.position.z, c.mesh.rotation.y, true, false);
    state.inVehicle = null; this.updateVehicleButtons();
  },
  updateVehicleButtons() {
    const p = state.player, inCar = !!state.inVehicle;
    document.getElementById("btn-spawn-car").classList.toggle("hidden", !p.ownedCar || p.inTank);
    document.getElementById("btn-toggle-tank").classList.toggle("hidden", !p.ownedTank);
    document.getElementById("btn-honk").classList.toggle("hidden", !inCar && !p.inTank);
    document.getElementById("btn-store-car").classList.toggle("hidden", !inCar);
    document.getElementById("btn-exit-car").classList.toggle("hidden", !inCar);
  },

  gainXP(amt) {
    const p = state.player; p.xp += amt; p.power += Math.round(amt * 0.6);
    const need = p.level * 100;
    if (p.xp >= need) { p.xp -= need; p.level++; p.hp = getMaxHP(); showToast(`⭐ ¡Subiste a Nivel ${p.level}!`); }
  },
  triggerDeath(cause) {
    if (state.dead) return;
    state.dead = true; state.deathCause = cause;
    const p = state.player, loss = Math.round(p.money * 0.15);
    p.money = Math.max(0, p.money - loss); p.wantedUntil = 0; state.wantedCity = null;
    if (state.inVehicle) this.exitVehicle();
    p.inTank = false;
    document.getElementById("death-title").textContent = cause === "jail" ? "🚔 CAPTURADO POR LA POLICÍA" : "💀 FUERA DE COMBATE";
    document.getElementById("death-msg").textContent = `Perdiste ${fmtCOP(loss)} en mano. Tu bóveda en casa sigue a salvo.`;
    document.getElementById("death-screen").classList.remove("hidden"); this.saveProfile();
  },
  respawnAfterDown() {
    const p = state.player; state.dead = false; p.hp = getMaxHP(); p.hunger = 80; p.thirst = 80; p.energy = 100;
    if (state.deathCause === "jail") { p.x = p.faction === "orden" ? 47 : -47; p.z = 14.5; }
    else { p.x = p.faction === "orden" ? 47 : -47; p.z = -14.5; }
    World3D.playerMesh.visible = true; World3D.playerMesh.position.set(p.x, 0, p.z);
    document.getElementById("death-screen").classList.add("hidden");
    this.updateWeaponUI(); this.updateVehicleButtons(); this.updateHUD();
  },

  openChatPrompt() {
    this.openModal("Chat sobre la cabeza", `<div class="modal-list"><input id="chat-input-box" type="text" maxlength="80" placeholder="Escribe algo..." /><button onclick="Game.sendOverheadChat()">Enviar</button></div>`);
  },
  sendOverheadChat() {
    const inp = document.getElementById("chat-input-box"); const text = (inp?.value || "").trim();
    if (!text) return;
    state.chatBubbles[state.playerId] = { text, ts: serverNow() };
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    this.closeModal();
  },

  cycleCamera() {
    state.camMode = (state.camMode + 1) % 3;
    World3D.manualCamActive = false; World3D.camYawOffset = 0;
    document.getElementById("cam-label").textContent = ["N", "C", "A"][state.camMode];
  },
  toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); },
  openModal(title, html) { document.getElementById("modal-title").textContent = title; document.getElementById("modal-body").innerHTML = html; document.getElementById("action-modal").classList.remove("hidden"); },
  closeModal() { document.getElementById("action-modal").classList.add("hidden"); },
  openBigMap() { PhoneUI.open("gps"); },
  saveProfile() { if (NetSync.enabled && state.player.user) NetSync.saveUserProfile(state.player.user, { ...state.player, x: r1(state.player.x), z: r1(state.player.z), rotY: r1(state.player.rotY) }); },

  updateHUD() {
    const p = state.player, now = serverNow();
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-badge").classList.toggle("hidden", !(p.verified || p.level >= 10));
    document.getElementById("hud-wanted").classList.toggle("hidden", state.war.active || now >= (p.wantedUntil || 0));
    document.getElementById("hud-money").textContent = fmtCOP(p.money);
    document.getElementById("hud-level").textContent = p.level;
    const totalMin = Math.floor(state.dayTime * 24 * 60), hh = String(Math.floor(totalMin / 60)).padStart(2, "0"), mm = String(totalMin % 60).padStart(2, "0");
    document.getElementById("hud-time").textContent = `${state.dayTime < 0.22 || state.dayTime > 0.78 ? "🌙" : "☀️"} ${hh}:${mm}`;
    document.getElementById("hud-zone").textContent = Math.abs(p.x) < 12 ? "📍 Puente" : p.x < 0 ? "📍 Pueblo" : "📍 Orden";
    document.getElementById("bar-hp").style.width = Math.max(0, Math.min(100, (p.hp / getMaxHP()) * 100)) + "%";
    document.getElementById("bar-hunger").style.width = p.hunger + "%";
    document.getElementById("bar-thirst").style.width = p.thirst + "%";
    document.getElementById("bar-energy").style.width = p.energy + "%";

    const gpsEl = document.getElementById("hud-gps-guide");
    if (state.gpsTarget) {
      const dist = Math.round(Math.hypot(state.gpsTarget.x - p.x, state.gpsTarget.z - p.z));
      gpsEl.textContent = `🧭 GPS: ${state.gpsTarget.label} (${dist}m)`;
      gpsEl.classList.remove("hidden");
    } else gpsEl.classList.add("hidden");

    this.renderMinimap();
    this.renderLabels();
  },

  renderMinimap() {
    const cv = document.getElementById("minimap-canvas"); if (!cv) return;
    const ctx = cv.getContext("2d"), w = cv.width, h = cv.height, scale = w / (GAME_CONFIG.worldHalf * 2);
    const toX = x => (x + GAME_CONFIG.worldHalf) * scale, toY = z => (z + GAME_CONFIG.worldHalf) * scale;
    ctx.fillStyle = "#4d7c0f"; ctx.fillRect(0, 0, w / 2 - 3, h);
    ctx.fillStyle = "#64748b"; ctx.fillRect(w / 2 + 3, 0, w / 2 - 3, h);
    ctx.fillStyle = "#0ea5e9"; ctx.fillRect(toX(-12), 0, toX(12) - toX(-12), h);
    ctx.fillStyle = "#94a3b8"; ctx.fillRect(toX(-14), toY(-8.5), toX(14) - toX(-14), 6);
    ctx.fillStyle = "#78350f"; ctx.fillRect(toX(-12), toY(GAME_CONFIG.raftZ - 4), 8, 4);
    ctx.fillStyle = "#1e293b"; ctx.fillRect(0, toY(-7.5), w, 5);
    World3D.mapBuildings.forEach(b => {
      ctx.fillStyle = b.type === "governor" ? "#facc15" : b.type === "police_station" ? "#3b82f6" : b.type === "hospital" ? "#f8fafc" : b.type === "park" ? "#22c55e" : "#cbd5e1";
      ctx.fillRect(toX(b.x) - 2, toY(b.z) - 2, 4, 4);
    });
    World3D.hidingSpots.forEach(hs => { ctx.fillStyle = "#000000"; ctx.beginPath(); ctx.arc(toX(hs.x), toY(hs.z), 2.6, 0, Math.PI * 2); ctx.fill(); });
    if (state.gpsTarget) {
      const px = toX(state.player.x), py = toY(state.player.z), tx = toX(state.gpsTarget.x), ty = toY(state.gpsTarget.z);
      ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = "#38bdf8"; ctx.beginPath(); ctx.arc(tx, ty, 4, 0, Math.PI * 2); ctx.fill();
    }
    Object.values(state.otherPlayers).forEach(op => { ctx.fillStyle = op.faction === "orden" ? "#60a5fa" : "#fde047"; ctx.beginPath(); ctx.arc(toX(op.x), toY(op.z), 3, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(toX(state.player.x), toY(state.player.z), 4, 0, Math.PI * 2); ctx.fill();
  },

  renderLabels() {
    const layer = document.getElementById("labels-layer"); if (!layer || !World3D.camera) return;
    const now = serverNow(), items = [];
    const proj = (x, y, z, text, cls = "") => {
      const v = new THREE.Vector3(x, y, z).project(World3D.camera);
      if (v.z > 1) return;
      const sx = (v.x * 0.5 + 0.5) * window.innerWidth, sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
      if (sx < -60 || sx > window.innerWidth + 60 || sy < -40 || sy > window.innerHeight + 40) return;
      items.push(`<div class="world-label ${cls}" style="transform:translate(-50%,-100%) translate(${sx.toFixed(0)}px,${sy.toFixed(0)}px)">${text}</div>`);
    };
    const myBubble = state.chatBubbles[state.playerId];
    if (myBubble && now - myBubble.ts < 8000) proj(state.player.x, 3.8, state.player.z, myBubble.text, "chat");
    Object.entries(state.otherPlayers).forEach(([id, op]) => {
      const d = Math.hypot(op.x - state.player.x, op.z - state.player.z);
      if (d < 46) {
        proj(op.x, 3.55, op.z, `${op.name}${op.verified ? " ✓" : ""}`);
        const b = state.chatBubbles[id];
        if (b && now - b.ts < 8000) proj(op.x, 4.15, op.z, b.text, "chat");
      }
    });
    World3D.armyBots.forEach(a => {
      if (!a.dead && Math.hypot(a.mesh.position.x - state.player.x, a.mesh.position.z - state.player.z) < 34) {
        proj(a.mesh.position.x, 3.5, a.mesh.position.z, `${a.label} (${a.hp ?? 450} HP)`);
      }
    });
    layer.innerHTML = items.join("");
  },

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000 || 0.016);
    this.lastTime = now;
    this.animate(dt);
    this.netAccum += dt; this.hostAccum += dt; this.hudAccum += dt; this.saveAccum += dt; this.eventAccum += dt;
    if (this.netAccum >= GAME_CONFIG.netPlayerMs / 1000) { this.netAccum = 0; NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY); }
    if (this.hostAccum >= GAME_CONFIG.netHostMs / 1000) { this.hostAccum = 0; NetSync.ensureHostClaim(); NetSync.pushEntities(); }
    if (this.hudAccum >= 0.12) { this.hudAccum = 0; this.updateHUD(); }
    if (this.saveAccum >= 18) { this.saveAccum = 0; this.saveProfile(); }
    if (this.eventAccum >= 150 && state.isHost) { this.eventAccum = 0; NetSync.spawnWorldEvent(); }
    requestAnimationFrame(t => this.loop(t));
  },

  animate(dt) {
    const p = state.player;
    let moveForward = 0, moveRight = 0;
    if (joy.active) { moveForward = -joy.y; moveRight = joy.x; }
    if (this.keys["w"] || this.keys["arrowup"]) moveForward += 1;
    if (this.keys["s"] || this.keys["arrowdown"]) moveForward -= 1;
    if (this.keys["a"] || this.keys["arrowleft"]) moveRight -= 1;
    if (this.keys["d"] || this.keys["arrowright"]) moveRight += 1;

    const rawMag = Math.hypot(moveRight, moveForward);
    const inputMag = Math.min(1, rawMag);
    const camYaw = World3D.camYawOffset || 0;

    // Adelante = hacia donde mira la cámara; derecha = derecha de la pantalla
    const fwdX = Math.sin(camYaw), fwdZ = Math.cos(camYaw);
    const rightX = -Math.cos(camYaw), rightZ = Math.sin(camYaw);

    let worldMoveX = 0, worldMoveZ = 0;
    let facingYaw = p.rotY;
    const isReversing = moveForward < -0.15 && Math.abs(moveForward) >= Math.abs(moveRight);

    if (inputMag > 0.06) {
      const nx = moveRight / (rawMag || 1);
      const nz = moveForward / (rawMag || 1);
      worldMoveX = fwdX * nz + rightX * nx;
      worldMoveZ = fwdZ * nz + rightZ * nx;

      // Al ir atrás retrocede en contra de la pantalla manteniendo el frente
      facingYaw = isReversing
        ? Math.atan2(-worldMoveX, -worldMoveZ)
        : Math.atan2(worldMoveX, worldMoveZ);
    }

    const turnSmooth = (cur, target, rate) => {
      let diff = target - cur;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return cur + diff * Math.min(1, dt * rate);
    };

    if (state.inVehicle) {
      const c = state.inVehicle;
      if (inputMag > 0.06) {
        const speed = GAME_CONFIG.carSpeed * (this.keys["shift"] ? 1.35 : 1) * (isReversing ? 0.65 : 1);
        const nx = c.mesh.position.x + worldMoveX * speed * dt;
        const nz = c.mesh.position.z + worldMoveZ * speed * dt;
        if (World3D.canMoveTo(nx, nz, 1.8)) {
          c.mesh.position.x = nx;
          c.mesh.position.z = nz;
        }
        p.rotY = turnSmooth(p.rotY, facingYaw, 10);
        c.mesh.rotation.y = p.rotY - Math.PI / 2;
      }
      p.x = c.mesh.position.x;
      p.z = c.mesh.position.z;
      NetSync.updateDrivenCar(c.id, c.mesh.position.x, c.mesh.position.z, c.mesh.rotation.y, false, false);
    } else if (p.inTank && World3D.myTankMesh) {
      if (inputMag > 0.06) {
        const speed = GAME_CONFIG.tankSpeed * (isReversing ? 0.7 : 1);
        const nx = p.x + worldMoveX * speed * dt;
        const nz = p.z + worldMoveZ * speed * dt;
        if (World3D.canMoveTo(nx, nz, 2.2)) { p.x = nx; p.z = nz; }
        p.rotY = turnSmooth(p.rotY, facingYaw, 9);
      }
      World3D.myTankMesh.position.set(p.x, 0, p.z);
      World3D.myTankMesh.rotation.y = p.rotY - Math.PI / 2;
    } else {
      let speed = GAME_CONFIG.walkSpeed;
      if ((state.sprinting || this.keys["shift"]) && p.energy > 2 && inputMag > 0.1) {
        speed = GAME_CONFIG.sprintSpeed;
        p.energy = Math.max(0, p.energy - dt * 12);
      }
      if (serverNow() < state.energyBoostUntil) speed *= GAME_CONFIG.economy.energyDrink.boostSpeedMult;
      if (isReversing) speed *= 0.75;

      if (inputMag > 0.06) {
        const nx = p.x + worldMoveX * speed * dt;
        const nz = p.z + worldMoveZ * speed * dt;
        if (World3D.canMoveTo(nx, nz, 0.75)) { p.x = nx; p.z = nz; }
        p.rotY = turnSmooth(p.rotY, facingYaw, 14);
      }
      World3D.playerMesh.position.set(p.x, 0, p.z);
      World3D.playerMesh.rotation.y = p.rotY;
      World3D.setHumanoidOpacity(World3D.playerMesh, serverNow() < (p.hiddenUntil || 0) ? 0.35 : 1.0);
      state.attackAnimTime = Math.max(0, state.attackAnimTime - dt);
      const animMode = state.busyAction?.type === "farm" ? "farm" : state.busyAction?.type === "work" ? "work" : null;
      World3D.animateHumanoid(World3D.playerMesh, inputMag > 0.06 ? speed : 0, dt, animMode, state.radioOn && (p.bag.parlante || 0) > 0, state.attackAnimTime > 0 ? state.attackAnimTime / 0.3 : 0, state.attackMode);
    }

    const prevSide = state.lastTollCrossedSide;
    const curSide = p.x < -14 ? "pueblo" : p.x > 14 ? "orden" : null;
    if (prevSide && curSide && prevSide !== curSide && !state.war.active && Math.abs(p.z) < 12) {
      if (p.money >= GAME_CONFIG.tollCost) {
        p.money -= GAME_CONFIG.tollCost;
        NetSync.addGovFunds(curSide, GAME_CONFIG.tollCost);
        showToast(`🌉 Peaje del puente: -${fmtCOP(GAME_CONFIG.tollCost)}`);
      }
    }
    if (curSide) state.lastTollCrossedSide = curSide;

    this.updateWorld(dt);
    World3D.interpolateOtherPlayers(dt);
    for (let i = World3D.tracers.length - 1; i >= 0; i--) {
      const tr = World3D.tracers[i]; tr.life -= dt;
      if (tr.life <= 0) { World3D.scene.remove(tr.mesh); World3D.tracers.splice(i, 1); }
    }

    const yaw = World3D.camYawOffset || 0;
    const dist = state.camMode === 1 ? 7.5 : state.camMode === 2 ? 22 : 13.5;
    const height = state.camMode === 1 ? 3.5 : state.camMode === 2 ? 14 : 7.2;
    let shakeX = 0, shakeY = 0;
    if (state.shakeTime > 0) { state.shakeTime = Math.max(0, state.shakeTime - dt); shakeX = (Math.random() - 0.5) * 0.65; shakeY = (Math.random() - 0.5) * 0.65; }
    World3D.camera.position.set(p.x - Math.sin(yaw) * dist + shakeX, height + shakeY, p.z - Math.cos(yaw) * dist);
    World3D.camera.lookAt(p.x + Math.sin(yaw) * 3, 2.0, p.z + Math.cos(yaw) * 3);
    World3D.renderer.render(World3D.scene, World3D.camera);
  }
};

const PhoneUI = {
  tab: "social",
  open(t = null) { if (t) this.tab = t; document.getElementById("phone-modal").classList.remove("hidden"); this.render(); },
  close() { document.getElementById("phone-modal").classList.add("hidden"); },
  switchTab(t) { this.tab = t; document.querySelectorAll(".phone-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === t)); this.render(); },
  setGPS(x, z, label) { state.gpsTarget = { x, z, label }; showToast("🧭 Ruta GPS fijada: " + label); this.close(); },
  clearGPS() { state.gpsTarget = null; showToast("GPS cancelado."); this.render(); },
  render() {
    const box = document.getElementById("phone-content");
    document.querySelectorAll(".phone-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === this.tab));
    if (this.tab === "social") {
      const posts = state.socialPosts.map(m => `<div class="post"><b>${m.author}</b> <small>(${m.faction})</small><div>${m.text}</div>${(m.author === state.player.name || m.authorUser === state.player.user) ? `<button onclick="NetSync.deletePost('${m.id}')">Borrar</button>` : ""}</div>`).join("") || "<small>Sin publicaciones.</small>";
      box.innerHTML = `<textarea id="post-text" rows="2" placeholder="Publicar en la red..."></textarea><button class="btn-primary" onclick="PhoneUI.publish()">Publicar</button><div class="posts-list">${posts}</div>`;
    } else if (this.tab === "gps") {
      const dests = [
        { label: "Puente / Bandera", x: 0, z: 0 }, { label: "Balsa Ilegal", x: 0, z: GAME_CONFIG.raftZ },
        { label: "Gobernación Pueblo", x: -47, z: -14.5 }, { label: "Gobernación Orden", x: 47, z: -14.5 },
        { label: "Tienda Pueblo", x: -58, z: -60 }, { label: "Supermercado Orden", x: 36, z: -60 },
        { label: "Clandestino (Nv.6+)", x: -100, z: -106 }, { label: "Cultivos Pueblo", x: -168, z: 118 }
      ];
      box.innerHTML = `<div class="modal-list">${dests.map(d => `<button onclick="PhoneUI.setGPS(${d.x},${d.z},'${d.label}')">🧭 ${d.label}</button>`).join("")}<button onclick="PhoneUI.clearGPS()">❌ Cancelar GPS</button></div>`;
    } else if (this.tab === "contacts") {
      const users = Object.keys(state.allUsers).filter(u => u !== state.player.user);
      const peer = state.activeChatPeer || users[0] || "";
      const msgs = state.privateMessages.map(m => `<div class="post"><b>@${m.from}:</b> ${m.text}</div>`).join("") || "<small>Sin mensajes.</small>";
      box.innerHTML = `<select id="chat-peer" onchange="NetSync.openPrivateChat(this.value)">${users.map(u => `<option value="${u}" ${u === peer ? "selected" : ""}>@${u}</option>`).join("")}</select><div class="posts-list">${msgs}</div><input id="pm-input" placeholder="Mensaje..." /><button class="btn-primary" onclick="PhoneUI.sendPM()">Enviar</button>`;
      if (peer && !state.activeChatPeer) NetSync.openPrivateChat(peer);
    } else if (this.tab === "bag") {
      const labels = {
        botiquin: ["🩺 Botiquín", "+60 HP"],
        pan: ["🥖 Pan", "+30 hambre"],
        agua: ["💧 Agua", "+35 sed"],
        cafe: ["☕ Café", "+45 energía"],
        leche: ["🥛 Leche", "+15 HP, +25 sed"],
        pescado: ["🐟 Pescado", "+40 hambre"],
        cosecha: ["🌾 Cosecha", "+25 hambre"],
        linterna: ["🔦 Linterna", "Encender/apagar"],
        parlante: ["🔊 Parlante", state.radioOn ? "Apagar radio" : "Encender radio"],
        pistola: ["🔫 Pistola", "Equipar arma"],
        cuchillo: ["🔪 Cuchillo", "Equipar arma"],
        municionPesada: ["📦 Munición", "Para pistola"],
        hueso: ["🦴 Hueso", "Domar perro"],
        cuerda: ["🪢 Cuerda", "Amarrar vaca"],
        balde: ["🪣 Balde", "Apagar fuego"],
        antorcha: ["🔥 Antorcha", "Incendiar casa"],
        explosivo: ["💣 Explosivo", "Asaltar bóveda"],
        martillo: ["🔨 Martillo", "Construcción"],
        ganzua: ["🗝️ Ganzúa", "Herramienta"]
      };
      const usable = new Set(["botiquin", "pan", "agua", "cafe", "leche", "pescado", "cosecha", "linterna", "parlante", "pistola", "cuchillo"]);
      const entries = Object.entries(state.player.bag).filter(([, v]) => v > 0);
      const itemsHtml = entries.map(([k, v]) => {
        const [title, desc] = labels[k] || [k, "Objeto"];
        const btn = usable.has(k) ? `<button class="bag-use-btn" onclick="Game.useItem('${k}')">Usar</button>` : "";
        return `<div class="bag-item"><div class="bag-item-info">${title} <b>x${v}</b><small>${desc}</small></div>${btn}</div>`;
      }).join("") || "<small>Bolsa vacía.</small>";
      box.innerHTML = `<button class="btn-primary" onclick="Game.cycleWeapon()">🔄 Cambiar arma</button><div class="posts-list">${itemsHtml}</div>`;
    } else if (this.tab === "bank") {
      const users = Object.keys(state.allUsers).filter(u => u !== state.player.user);
      box.innerHTML = `<p>Saldo: <b>${fmtCOP(state.player.money)}</b></p><p>Fondos Pueblo: <b>${fmtCOP(state.govFunds.pueblo)}</b> · Orden: <b>${fmtCOP(state.govFunds.orden)}</b></p><select id="tr-user">${users.map(u => `<option value="${u}">@${u}</option>`).join("")}</select><input id="tr-amt" type="number" placeholder="Monto COP" /><button class="btn-primary" onclick="PhoneUI.transfer()">Transferir</button>`;
    } else {
      const p = state.player;
      box.innerHTML = `<div class="post"><b>${p.name}</b> (@${p.user})</div><div class="post">Bando: ${p.faction} · Nv.${p.level} · Fuerza ${p.strength} · HP máx ${getMaxHP()}</div><div class="post">Tanque: ${p.ownedTank ? "Sí" : "No"} · Carro: ${p.ownedCar ? "Sí" : "No"} · Perro: ${p.hasDog ? "Sí" : "No"}</div>`;
    }
  },
  publish() {
    const t = (document.getElementById("post-text")?.value || "").trim(); if (!t) return;
    NetSync.publishPost({ author: state.player.name, authorUser: state.player.user, faction: state.player.faction, type: "post", scope: "global", text: t });
    document.getElementById("post-text").value = "";
  },
  sendPM() {
    const peer = document.getElementById("chat-peer")?.value || state.activeChatPeer;
    const t = (document.getElementById("pm-input")?.value || "").trim(); if (!peer || !t) return;
    NetSync.sendPrivateMsg(peer, t); document.getElementById("pm-input").value = "";
  },
  transfer() {
    const to = document.getElementById("tr-user")?.value, amt = Number(document.getElementById("tr-amt")?.value || 0);
    if (!to || amt <= 0 || state.player.money < amt) return showToast("Monto inválido.");
    state.player.money -= amt; NetSync.sendTransfer(to, amt); Game.saveProfile(); Game.updateHUD(); showToast("Transferencia enviada.");
  }
};

window.addEventListener("DOMContentLoaded", () => {
  const saved = localStorage.getItem("db_session_user");
  if (saved) document.getElementById("auth-user").value = saved;
});
