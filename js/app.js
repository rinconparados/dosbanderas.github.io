/* APLICACIÓN PRINCIPAL: AUTH, MANDO UNIFICADO RELATIVO A CÁMARA, POLICÍA POR FRONTERA, SOLDADOS 450 HP, GUERRA 24H, NPCs DEFENSORES, TAXIS REALES, TELÉFONO, BOLSA Y GPS */
const ALLOWED_BAG_KEYS = [
  "pan", "agua", "botiquin", "pescado", "cosecha", "leche",
  "balde", "baldeAgua", "cuerda", "linterna", "parlante",
  "cuchillo", "pistola", "municionPesada", "antorcha", "explosivo",
  "chaleco", "kitReparacion", "hueso"
];

function sanitizeBag(rawBag) {
  const clean = {};
  ALLOWED_BAG_KEYS.forEach(k => {
    const val = Math.max(0, Math.floor(Number(rawBag?.[k] || 0)));
    clean[k] = val;
  });
  return clean;
}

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
          verified: false, isPolice: false, hp: 100, armor: 0, hunger: 100, thirst: 100, energy: 100, sleep: 100,
          strength: 10, level: 1, xp: 0, power: 0, money: 25000,
          bag: sanitizeBag({ pan: 2, agua: 2, hueso: 1, botiquin: 1 }),
          vault: { money: 0, items: {} },
          hasDog: false, equippedWeapon: null, rodUses: 0, ownedCar: null, garagedCar: null, stolenCar: null, ownedTank: null, inTank: false,
          children: [], contacts: [], wantedUntil: 0, hiddenUntil: 0,
          x: this.faction === "orden" ? 36 : -36, z: 0, rotY: this.faction === "orden" ? -Math.PI / 2 : Math.PI / 2
        };
        const result = await NetSync.db.ref("users/" + u).transaction(current => current !== null ? undefined : { passHash, profile });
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

const normFaction = f => f === "orden" ? "orden" : "pueblo";
const isRemoteHidden = (op, now = serverNow()) => {
  if (!op || !op.hid) return false;
  if (op.hid === 1 || op.hid === true) return true;
  return Number(op.hid) > now;
};

const HOUSE_TIERS = {
  1: { name: "Casa Básica", maxHp: 350, vaultMax: 100000, freeGuests: 0, counterDmg: 0, defense: 0.08, rent: 12000, upgradeCost: 220000 },
  2: { name: "Casa Reforzada", maxHp: 750, vaultMax: 500000, freeGuests: 2, counterDmg: 28, defense: 0.22, rent: 24000, upgradeCost: 520000 },
  3: { name: "Fortaleza", maxHp: 1400, vaultMax: 2000000, freeGuests: 4, counterDmg: 55, defense: 0.36, rent: 42000, upgradeCost: 0 }
};

const getHouseTier = lvl => HOUSE_TIERS[Math.max(1, Math.min(3, Number(lvl || 1)))];

const BridgeWarEngine = {
  update(dt) {
    if (!state.started || !state.isHost || !window.World3D) return;
    const now = serverNow();
    const clock = getGameClock();
    const cycleHours = GAME_CONFIG.warCycleGameHours || 24;
    const armyCap = GAME_CONFIG.armyMaxHp || 450;

    if (!state.war.nextWarGameHours) {
      state.war.nextWarGameHours = clock.totalGameHours + cycleHours;
    }

    if (!state.war.active) {
      const currentDay = Math.max(1, clock.dayIndex);
      const dueByCycle = clock.totalGameHours >= state.war.nextWarGameHours;
      const dueByDay = currentDay > (state.war.lastTriggeredDay || 0) && clock.dayTime < 0.08;
      if (dueByCycle || dueByDay) {
        this.startWar("pueblo", "orden", clock.totalGameHours, currentDay);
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
          a.dead = false; a.hp = armyCap; a.mesh.visible = true;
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
      const rivals = (a.faction === "pueblo" ? oBots : pBots).filter(r => !r.dead);
      let target = null, bestD = 90;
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
          Game.spawnFloatingText(target.mesh.position.x, 3.2, target.mesh.position.z, "-18", "dmg");
          if (target.hp <= 0) {
            target.dead = true; target.respawnAt = now + 12000; target.mesh.visible = false;
            NetSync.addGovFunds(a.faction, 8500);
            NetSync.updateEntityDamage("armyBots", target.id, 0, true);
          } else {
            NetSync.updateEntityDamage("armyBots", target.id, target.hp, false);
          }
        }
      } else {
        const goalX = a.faction === "pueblo" ? -3 : 3;
        const dx = goalX - a.mesh.position.x;
        a.mesh.position.x += Math.sign(dx) * 4.5 * dt;
        a.mesh.rotation.y = dx >= 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      World3D.animateHumanoid(a.mesh, 5.5, dt, null, false, a.hitCd > 0.7 ? 0.8 : 0, "gun");
    });

    if (state.war.active && (pAlive === 0 || oAlive === 0)) {
      this.finishWar(pAlive > 0 ? "pueblo" : "orden", "ejército rival eliminado en el puente");
    }
  },

  startWar(attackerFaction = "pueblo", defenderFaction = "orden", gameHours = null, dayIdx = null) {
    const clock = getGameClock();
    const gh = gameHours ?? clock.totalGameHours;
    const prevFlag = state.bridgeFlag;
    const atk = normFaction(attackerFaction);
    const def = normFaction(defenderFaction);
    NetSync.saveWar({
      active: true,
      startedAtGameHours: gh,
      lastAttackGameHours: gh,
      nextWarGameHours: gh + (GAME_CONFIG.warCycleGameHours || 24),
      attackerFaction: atk,
      defenderFaction: def,
      flagLockedByPlayer: prevFlag !== "libre" ? prevFlag : null,
      winnerFaction: null,
      lastTriggeredDay: dayIdx ?? clock.dayIndex
    });
    state.player.wantedUntil = 0;
    state.wantedCity = null;
    NetSync.publishPost({
      author: "Sistema", faction: "libre", type: "alert", scope: "global",
      text: `⚔️ ¡GUERRA EN EL PUENTE! ${atk.toUpperCase()} vs ${def.toUpperCase()} · ¡NPCs salen a defender!`
    });
    showToast("⚔️ ¡Guerra activa en el puente! NPCs de ambas ciudades salen a defender.");
  },

  registerAttack(attackerFaction) {
    if (!state.war.active) return;
    NetSync.saveWar({ lastAttackGameHours: getGameClock().totalGameHours, attackerFaction: normFaction(attackerFaction) });
  },

  finishWar(winnerFaction, reason = "") {
    const winner = normFaction(winnerFaction);
    const loser = winner === "orden" ? "pueblo" : "orden";
    const clock = getGameClock();
    const loot = Math.min(80000, Math.round((state.govFunds[loser] || 0) * 0.25));
    NetSync.addGovFunds(loser, -loot);
    NetSync.addGovFunds(winner, loot + 35000);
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

const TAXI_DESTINATIONS = [
  { label: "Puente Central", x: 0, z: 0 },
  { label: "Tienda Pueblo", x: -47, z: -77.5 },
  { label: "Ferretería Pueblo", x: -36, z: -77.5 },
  { label: "Taller Pueblo", x: -25, z: -77.5 },
  { label: "Parque Pueblo", x: -89, z: 69 },
  { label: "Cultivos Pueblo", x: -168, z: 118 },
  { label: "Supermercado Orden", x: 47, z: -77.5 },
  { label: "Ferretería Orden", x: 58, z: -77.5 },
  { label: "Taller Orden", x: 69, z: -77.5 },
  { label: "Parque Entrenamiento", x: 89, z: 69 },
  { label: "Cultivos Orden", x: 168, z: 118 }
];

const TAXI_RULE_CONFIG = {
  minDist: 45,
  maxDist: 175,
  laneOffset: 4.8,
  baseFare: 6000,
  ratePerMeter: 180,
  minFare: 5000,
  fareStep: 1000,
  streetsX: [-152, -110, -68, -26, 26, 68, 110, 152],
  streetsZ: [-138, -92, -46, 46, 92, 138]
};

function snapToCurb(x, z, laneOffset = TAXI_RULE_CONFIG.laneOffset) {
  const { streetsX, streetsZ } = TAXI_RULE_CONFIG;
  const sxList = Array.isArray(window.World3D?.streetsX) && window.World3D.streetsX.length ? window.World3D.streetsX : streetsX;
  const szList = Array.isArray(window.World3D?.streetsZ) && window.World3D.streetsZ.length ? window.World3D.streetsZ : streetsZ;
  const nearX = sxList.reduce((a, b) => Math.abs(b - x) < Math.abs(a - x) ? b : a);
  const nearZ = szList.reduce((a, b) => Math.abs(b - z) < Math.abs(a - z) ? b : a);
  const dx = Math.abs(nearX - x);
  const dz = Math.abs(nearZ - z);

  // Evita caer dentro del canal del río (-18..18)
  const clampRiver = v => (Math.abs(v) < 22 ? (v < 0 ? -24 : 24) : v);
  const clampWorld = v => Math.max(-156, Math.min(156, v));

  if (dx <= dz) {
    const side = x >= nearX ? 1 : -1;
    const cx = clampWorld(clampRiver(nearX + side * laneOffset));
    const cz = clampWorld(z);
    return { x: cx, z: cz, label: `Calle Z ${nearZ}` };
  }
  const side = z >= nearZ ? 1 : -1;
  const cx = clampWorld(clampRiver(x));
  const cz = clampWorld(nearZ + side * laneOffset);
  return { x: cx, z: cz, label: `Carrera X ${nearX}` };
}

function pickTaxiRouteByRule(originX, originZ, sameCityOnly = true) {
  const { minDist, maxDist, baseFare, ratePerMeter, minFare, fareStep, streetsX, streetsZ } = TAXI_RULE_CONFIG;
  const sxList = Array.isArray(window.World3D?.streetsX) && window.World3D.streetsX.length ? window.World3D.streetsX : streetsX;
  const szList = Array.isArray(window.World3D?.streetsZ) && window.World3D.streetsZ.length ? window.World3D.streetsZ : streetsZ;
  const candidates = [];

  for (const sx of sxList) {
    if (sameCityOnly && ((originX < 0 && sx > -22) || (originX > 0 && sx < 22))) continue;
    for (const sz of szList) {
      const pt = snapToCurb(sx, sz);
      if (window.World3D?.canMoveTo && !World3D.canMoveTo(pt.x, pt.z, 1.4)) continue;
      const d = Math.hypot(pt.x - originX, pt.z - originZ);
      if (d >= minDist && d <= maxDist) candidates.push({ ...pt, dist: d });
    }
  }

  let chosen;
  if (candidates.length) {
    chosen = candidates[Math.floor(Math.random() * candidates.length)];
  } else {
    const fallbackDirX = originX < 0 ? 75 : -75;
    const fallbackDirZ = originZ < 0 ? 65 : -65;
    const fallbackPt = snapToCurb(originX + fallbackDirX, originZ + fallbackDirZ);
    const d = Math.max(minDist, Math.min(maxDist, Math.hypot(fallbackPt.x - originX, fallbackPt.z - originZ)));
    chosen = { ...fallbackPt, dist: d };
  }

  const distM = Math.round(chosen.dist);
  const mult = typeof getPayMultiplier === "function" ? getPayMultiplier() : 1;
  const rawFare = (baseFare + distM * ratePerMeter) * mult;
  const fare = Math.max(minFare, Math.round(rawFare / fareStep) * fareStep);

  return {
    x: chosen.x,
    z: chosen.z,
    distM,
    fare,
    label: `${chosen.label} (${distM} m)`
  };
}

const TaxiSystem = {
  ensurePopulation() {
    if (!window.World3D) return;
    if (!Array.isArray(World3D.npcs)) World3D.npcs = [];
    if (World3D.npcs.length < 36 && World3D.scene && typeof World3D.createHumanoid === "function") {
      const puebloCount = 22, ordenCount = 20;
      const streetsX = [-152, -110, -68, -26];
      const streetsZ = [-138, -92, -46, 46, 92, 138];
      for (let i = World3D.npcs.length; i < puebloCount + ordenCount; i++) {
        const isOrden = i >= puebloCount;
        const faction = isOrden ? "orden" : "pueblo";
        const baseX = (isOrden ? 1 : -1) * Math.abs(streetsX[i % streetsX.length]);
        const baseZ = streetsZ[(i * 3) % streetsZ.length] + ((i % 2 === 0) ? -6 : 6);
        const mesh = World3D.createHumanoid(isOrden ? 0x60a5fa : 0xfde047, i % 2 === 1, null);
        mesh.position.set(baseX, 0, baseZ);
        World3D.scene.add(mesh);
        World3D.npcs.push({
          id: `npc_city_${i}`, mesh, faction,
          dir: i % 2 === 0 ? 1 : -1,
          baseX, baseZ, homeX: baseX, homeZ: baseZ,
          hp: 60, dead: false, respawnAt: 0, hitCd: 0,
          inTaxi: false, taxiId: null, reservedByPlayer: false
        });
      }
    }
    World3D.npcs.forEach(n => {
      if (!n.faction) n.faction = (n.baseX ?? n.mesh?.position?.x ?? 0) >= 0 ? "orden" : "pueblo";
      if (typeof n.homeX !== "number") n.homeX = n.baseX ?? n.mesh?.position?.x ?? -40;
      if (typeof n.homeZ !== "number") n.homeZ = n.baseZ ?? n.mesh?.position?.z ?? 0;
    });

    if (Array.isArray(World3D.traffic)) {
      World3D.traffic.forEach((c, idx) => {
        if (!c.isTaxi) return;
        c.taxiState = c.taxiState || "patrol";
        c.taxiTimer = c.taxiTimer || 0;
        c.taxiTarget = c.taxiTarget || null;
        c.passengerNpcId = c.passengerNpcId || null;
        c.city = (c.laneX ?? c.mesh?.position?.x ?? 0) >= 0 ? "orden" : "pueblo";
        c.taxiId = c.id || `taxi_${idx}`;
      });
    }
  },

  updateBotTaxis(dt) {
    if (!state.isHost || !window.World3D) return;
    this.ensurePopulation();
    const now = serverNow();

    World3D.traffic.forEach(c => {
      if (!c.isTaxi || !c.mesh || !c.mesh.visible || c.saved || c.driver) return;
      if (state.remoteEntities?.cars?.[c.id]?.drv) return;
      if (state.taxiJob?.carId === c.id) return;

      const city = c.city || (c.mesh.position.x >= 0 ? "orden" : "pueblo");
      const cx = c.mesh.position.x, cz = c.mesh.position.z;

      if (c.taxiState === "picking_wait" || c.taxiState === "dropping_wait") {
        c.taxiTimer -= dt;
        if (c.taxiTimer <= 0) {
          if (c.taxiState === "picking_wait") {
            const npc = World3D.npcs.find(n => n.id === c.passengerNpcId);
            if (npc) { npc.inTaxi = true; npc.taxiId = c.id; npc.mesh.visible = false; }
            const dest = pickTaxiRouteByRule(cx, cz, true);
            c.taxiTarget = { x: dest.x, z: dest.z };
            c.taxiState = "dropping";
          } else {
            const npc = World3D.npcs.find(n => n.id === c.passengerNpcId);
            if (npc && !npc.dead) {
              const curbDrop = snapToCurb(cx + (city === "orden" ? -3.2 : 3.2), cz + 2.5);
              npc.inTaxi = false; npc.taxiId = null; npc.mesh.visible = true;
              npc.mesh.position.set(curbDrop.x, 0, curbDrop.z);
              npc.baseX = curbDrop.x; npc.baseZ = curbDrop.z;
            }
            c.passengerNpcId = null;
            c.taxiTarget = null;
            c.taxiState = "patrol";
            NetSync.addGovFunds(city, 1200);
          }
        }
        return;
      }

      if (c.taxiState === "patrol" && Math.random() < dt * 0.14) {
        const candidate = World3D.npcs.find(n => !n.dead && !n.inTaxi && !n.reservedByPlayer && n.faction === city && Math.hypot(n.mesh.position.x - cx, n.mesh.position.z - cz) < 75);
        if (candidate) {
          const curbPick = snapToCurb(candidate.mesh.position.x, candidate.mesh.position.z);
          c.passengerNpcId = candidate.id;
          c.taxiTarget = { x: curbPick.x, z: curbPick.z };
          c.taxiState = "picking";
        }
      }

      if (c.taxiTarget && (c.taxiState === "picking" || c.taxiState === "dropping")) {
        const dx = c.taxiTarget.x - cx, dz = c.taxiTarget.z - cz, dist = Math.hypot(dx, dz) || 1;
        if (dist <= 6.2) {
          c.taxiTimer = 1.6;
          c.taxiState = c.taxiState === "picking" ? "picking_wait" : "dropping_wait";
          return;
        }
        const spd = 11.5;
        const nx = cx + (dx / dist) * spd * dt;
        const nz = cz + (dz / dist) * spd * dt;
        if (World3D.canMoveTo(nx, nz, 1.8)) {
          c.mesh.position.set(nx, 0, nz);
          c.mesh.rotation.y = Math.atan2(dz, dx);
        }
      }
    });

    World3D.npcs.forEach(n => {
      if (n.dead) {
        if (now >= n.respawnAt) { n.dead = false; n.hp = 60; n.inTaxi = false; n.mesh.visible = true; n.mesh.position.set(n.homeX, 0, n.homeZ); }
        return;
      }
      if (n.inTaxi || n.reservedByPlayer) return;

      if (state.war.active) {
        const goalX = n.faction === "pueblo" ? -8.5 : 8.5;
        const goalZ = ((n.id.charCodeAt(n.id.length - 1) % 5) - 2) * 3.1;
        const dx = goalX - n.mesh.position.x, dz = goalZ - n.mesh.position.z, dist = Math.hypot(dx, dz) || 1;
        if (dist > 2.2) {
          const spd = 7.4;
          const nx = n.mesh.position.x + (dx / dist) * spd * dt;
          const nz = n.mesh.position.z + (dz / dist) * spd * dt;
          if (nx >= -26 && nx <= 26) { n.mesh.position.x = nx; n.mesh.position.z = nz; }
          n.mesh.rotation.y = Math.atan2(dx, dz);
        } else {
          n.mesh.rotation.y = n.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2;
        }
        n.hitCd = Math.max(0, (n.hitCd || 0) - dt);
        const enemyBot = World3D.armyBots.find(a => !a.dead && a.faction !== n.faction && Math.hypot(a.mesh.position.x - n.mesh.position.x, a.mesh.position.z - n.mesh.position.z) < 22);
        if (enemyBot && n.hitCd <= 0) {
          n.hitCd = 2.2;
          enemyBot.hp -= 6;
          World3D.spawnTracer(n.mesh.position.x, n.mesh.position.z, Math.atan2(enemyBot.mesh.position.x - n.mesh.position.x, enemyBot.mesh.position.z - n.mesh.position.z), false);
          if (enemyBot.hp <= 0) {
            enemyBot.dead = true; enemyBot.respawnAt = now + 12000; enemyBot.mesh.visible = false;
            NetSync.updateEntityDamage("armyBots", enemyBot.id, 0, true);
          }
        }
        World3D.animateHumanoid(n.mesh, dist > 2.2 ? 7.8 : 0, dt, null, false, n.hitCd > 1.85 ? 0.8 : 0, "gun");
        return;
      }

      n.mesh.position.x += n.dir * 2.5 * dt;
      if (Math.abs(n.mesh.position.x - n.baseX) > 12) n.dir *= -1;
      n.mesh.rotation.y = n.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      World3D.animateHumanoid(n.mesh, 2.5, dt);
    });
  },

  startPlayerJob(car) {
    this.ensurePopulation();
    const p = state.player;
    const pool = (World3D.npcs || []).filter(n => !n.dead && !n.inTaxi && !n.reservedByPlayer);
    const passenger = pool.sort((a, b) => Math.hypot(a.mesh.position.x - p.x, a.mesh.position.z - p.z) - Math.hypot(b.mesh.position.x - p.x, b.mesh.position.z - p.z))[0];
    if (!passenger) return showToast("No hay pasajeros disponibles cerca ahora.");
    passenger.reservedByPlayer = true;
    const pickupCurb = snapToCurb(passenger.mesh.position.x, passenger.mesh.position.z);
    const dest = pickTaxiRouteByRule(pickupCurb.x, pickupCurb.z, true);
    const pickup = { x: pickupCurb.x, z: pickupCurb.z, label: "Pasajero (Orilla)" };
    const dropoff = { x: dest.x, z: dest.z, label: `Destino: ${dest.label}` };
    const distM = dest.distM;
    const fare = dest.fare;

    state.taxiJob = {
      active: true, phase: "to_pickup", carId: car?.id || null,
      passengerId: passenger.id, pickup, dropoff, distM, fare, dwellTimer: 0
    };
    state.gpsTarget = { label: pickup.label, x: pickup.x, z: pickup.z, isTaxi: true, color: "#22c55e" };
    World3D.setTaxiMarker?.(pickup.x, pickup.z, "pickup");
    showToast(`🚕 Servicio de taxi activo (${distM} m). Ve al círculo verde a recoger al pasajero (${fmtCOP(fare)}).`);
    Game.updateHUD();
  },

  updatePlayerJob(dt) {
    const job = state.taxiJob;
    if (!job || !job.active) return;
    if (!state.inVehicle || (job.carId && state.inVehicle.id !== job.carId)) {
      this.cancelPlayerJob("Saliste del taxi; turno cancelado.");
      return;
    }
    const p = state.player;
    const target = job.phase === "to_pickup" ? job.pickup : job.dropoff;
    const dist = Math.hypot(p.x - target.x, p.z - target.z);

    if (dist <= 7.8) {
      job.dwellTimer = (job.dwellTimer || 0) + dt;
      if (job.dwellTimer >= 1.1) {
        job.dwellTimer = 0;
        if (job.phase === "to_pickup") {
          const npc = (World3D.npcs || []).find(n => n.id === job.passengerId);
          if (npc) { npc.inTaxi = true; npc.mesh.visible = false; }
          job.phase = "to_dropoff";
          state.gpsTarget = { label: job.dropoff.label, x: job.dropoff.x, z: job.dropoff.z, isTaxi: true, color: "#22c55e" };
          World3D.setTaxiMarker?.(job.dropoff.x, job.dropoff.z, "dropoff");
          SoundFX.coin?.(0.7);
          showToast(`🙋 Pasajero a bordo. Llévalo a la orilla de destino (${job.distM} m).`);
          Game.updateHUD();
        } else {
          const npc = (World3D.npcs || []).find(n => n.id === job.passengerId);
          if (npc && !npc.dead) {
            const curbDrop = snapToCurb(p.x + 3.0, p.z + 2.2);
            npc.inTaxi = false; npc.reservedByPlayer = false; npc.mesh.visible = true;
            npc.mesh.position.set(curbDrop.x, 0, curbDrop.z);
            npc.baseX = curbDrop.x; npc.baseZ = curbDrop.z;
          }
          const reward = job.fare;
          p.money += reward; state.sessionEarned += reward;
          Game.recordDailyObjective("work");
          Game.gainXP(20);
          Game.spawnFloatingText(p.x, 3.6, p.z, `+${fmtCOP(reward)}`, "heal");
          SoundFX.coin?.(1);
          showToast(`🚕 ¡Viaje completado! +${fmtCOP(reward)} y +20 XP.`);
          state.taxiJob = null;
          if (state.gpsTarget?.isTaxi) state.gpsTarget = null;
          World3D.clearTaxiMarker?.();
          Game.saveProfile();
          Game.updateHUD();
        }
      }
    } else {
      job.dwellTimer = 0;
    }
  },

  cancelPlayerJob(msg = "") {
    const job = state.taxiJob;
    if (job?.passengerId) {
      const npc = (World3D.npcs || []).find(n => n.id === job.passengerId);
      if (npc) { npc.inTaxi = false; npc.reservedByPlayer = false; npc.mesh.visible = true; }
    }
    state.taxiJob = null;
    if (state.gpsTarget?.isTaxi) state.gpsTarget = null;
    World3D.clearTaxiMarker?.();
    if (msg) showToast(msg);
  }
};

const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
}[char]));

const Game = {
  keys: {}, lastTime: 0, netAccum: 0, hostAccum: 0, hudAccum: 0, uiAccum: 0, saveAccum: 0, eventAccum: 0,
  policeTargetAccum: 0, policeTargets: { pueblo: [], orden: [] },
  lastLightingKey: "",
  houseEntryWarned: {},

  syncCowPlace(cowObj) {
    if (!cowObj?.id || !cowObj?.mesh || !window.World3D?.places) return;
    const pl = World3D.places.find(item => item.type === "cow" && item.cowRef === cowObj || item.id === cowObj.id);
    if (pl) {
      pl.x = cowObj.mesh.position.x;
      pl.z = cowObj.mesh.position.z;
    }
  },

  spawnFloatingText(x, y, z, text, cls = "dmg") {
    state.floatingTexts.push({ x, y, z, text, cls, life: 1.05, maxLife: 1.05 });
  },

  applyDamageWithArmor(rawDmg) {
    const p = state.player;
    const dmg = Math.max(1, Number(rawDmg || 0));
    const armor = Math.max(0, Math.min(100, Number(p.armor || 0)));
    if (armor > 0) {
      const absorbed = dmg * 0.5;
      const armorSpent = Math.min(armor, Math.ceil(absorbed));
      p.armor = Math.max(0, armor - armorSpent);
      const hpDmg = Math.max(1, Math.round(dmg - absorbed));
      p.hp = Math.max(0, p.hp - hpDmg);
      return hpDmg;
    }
    p.hp = Math.max(0, p.hp - Math.round(dmg));
    return Math.round(dmg);
  },

  start(profile) {
    Object.assign(state.player, profile);
    state.player.bag = sanitizeBag(profile.bag);
    state.player.armor = Math.max(0, Math.min(100, Number(profile.armor ?? 0)));
    state.player.vault = { money: 0, items: {}, ...(profile.vault || {}) };
    state.player.hp = Math.min(getMaxHP(), state.player.hp || 100);
    state.player.sleep = Math.max(0, Math.min(100, Number(profile.sleep ?? 100)));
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
    TaxiSystem.ensurePopulation();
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
    this.saveProfile();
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
      stick.style.transform = `translate(${joy.x * maxR}px,${joy.y * maxR}px)`;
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
      joy.active = false; joy.x = 0; joy.y = 0;
      camDrag = false;
      stopHorn();
      stick.style.transform = "translate(0,0)";
      spBtn.classList.remove("active");
    });
  },

  applyConsume(key, { hp = 0, hunger = 0, thirst = 0, energy = 0, sleep = 0, msg = "" }) {
    const p = state.player;
    p.bag[key]--;
    if (hp) p.hp = Math.min(getMaxHP(), p.hp + hp);
    if (hunger) p.hunger = Math.min(100, p.hunger + hunger);
    if (thirst) p.thirst = Math.min(100, p.thirst + thirst);
    if (energy) p.energy = Math.min(100, p.energy + energy);
    if (sleep) p.sleep = Math.min(100, (p.sleep ?? 100) + sleep);
    showToast(msg);
  },

  useItem(key) {
    const p = state.player;
    if ((p.bag[key] || 0) <= 0) return showToast("No tienes ese objeto.");

    if (key === "botiquin") {
      if (p.hp >= getMaxHP()) return showToast("Ya tienes la vida al máximo.");
      return this.applyConsume(key, { hp: 60, msg: "🩺 Usaste botiquín (+60 HP)." });
    }
    if (key === "chaleco") {
      if ((p.armor || 0) >= 100) return showToast("Ya tienes el chaleco al 100%.");
      p.bag.chaleco--;
      p.armor = 100;
      this.saveProfile();
      this.updateHUD();
      return showToast("🦺 Chaleco antibalas equipado (Escudo 100 · absorbe 50% del daño).");
    }
    if (key === "kitReparacion") {
      const myHouseId = getMyOwnedHouseId();
      const h = myHouseId ? state.houses[myHouseId] : null;
      const tier = h ? getHouseTier(h.level || 1) : null;
      if (h && (h.hp ?? tier.maxHp) < tier.maxHp) {
        p.bag.kitReparacion--;
        delete state.burningHouses[myHouseId];
        h.hp = Math.min(tier.maxHp, (h.hp ?? tier.maxHp) + 320);
        NetSync.saveHouse(myHouseId, h);
        World3D.updateHouseVisuals();
        this.saveProfile();
        return showToast(`🔧 Reparaste tu casa (+320 HP · ${h.hp}/${tier.maxHp}).`);
      }
      if (p.ownedCar || p.stolenCar || p.ownedTank) {
        p.bag.kitReparacion--;
        this.saveProfile();
        return showToast("🔧 Vehículo revisado y restaurado.");
      }
      return showToast("Tu casa y vehículos ya están en buen estado.");
    }
    if (key === "pan") return this.applyConsume(key, { hunger: 30, msg: "🥖 Comiste pan (+30 hambre)." });
    if (key === "agua") return this.applyConsume(key, { thirst: 35, msg: "💧 Bebiste agua (+35 sed)." });
    if (key === "baldeAgua") {
      p.bag.balde = (p.bag.balde || 0) + 1;
      return this.applyConsume(key, { thirst: 40, hp: 10, msg: "🪣 Bebiste agua del balde (+40 sed, balde vacío recuperado)." });
    }
    if (key === "leche") return this.applyConsume(key, { hunger: 15, thirst: 25, hp: 15, msg: "🥛 Bebiste leche (+15 HP, +25 sed)." });
    if (key === "pescado") return this.applyConsume(key, { hunger: 40, hp: 10, msg: "🐟 Comiste pescado (+40 hambre, +10 HP)." });
    if (key === "cosecha") return this.applyConsume(key, { hunger: 25, msg: "🌾 Comiste cosecha (+25 hambre)." });
    if (key === "linterna") return this.toggleFlashlight();
    if (key === "parlante") {
      state.radioOn = !state.radioOn;
      if (state.radioOn) SoundFX.playRadioStation(state.radioStation);
      else SoundFX.stopRadioAudio();
      showToast(state.radioOn ? "🔊 Parlante encendido." : "🔇 Parlante apagado.");
      NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
      if (!document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "bag") PhoneUI.render();
      return;
    }
    if (key === "pistola" || key === "cuchillo") {
      p.equippedWeapon = key === "pistola" ? "pistol" : "knife";
      this.updateWeaponUI();
      showToast(key === "pistola" ? "🔫 Pistola equipada." : "🔪 Cuchillo equipado.");
      return;
    }
    return showToast("Este objeto se usa en el mundo.");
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
    const p = state.player;
    state.radioStation = (state.radioStation + 1) % RADIO_STATIONS.length;
    if (state.radioOn && (p.bag.parlante || 0) > 0) {
      SoundFX.playRadioStation(state.radioStation, true);
      NetSync.updateMyPosition(p.x, p.z, p.rotY, true);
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
    return World3D.policeBots.some(pb => !pb.dead && Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) <= range)
      || World3D.policeCars.some(pc => !pc.dead && Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z) <= range);
  },

  setWanted() {
    if (state.war.active) { state.player.wantedUntil = 0; state.wantedCity = null; return; }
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
    const now = serverNow();
    if (now < (player.wantedUntil || 0) && now >= (player.hiddenUntil || 0) && (player.x < 0 ? "pueblo" : "orden") === city) {
      targets.push({ x: player.x, z: player.z, user: player.user, inTank: player.inTank, isLocal: true });
    }
    Object.entries(state.otherPlayers || {}).forEach(([id, remote]) => {
      if (Number(remote.wnt) !== 1 || isRemoteHidden(remote, now) || !Number.isFinite(Number(remote.x)) || !Number.isFinite(Number(remote.z))) return;
      if ((Number(remote.x) < 0 ? "pueblo" : "orden") !== city) return;
      targets.push({ x: Number(remote.x), z: Number(remote.z), user: remote.user || id, inTank: Number(remote.tank) === 1, isLocal: false });
    });
    return targets;
  },

  findWantedTarget(targets, fromX, fromZ) {
    let nearest = null, nearestDistance = Infinity;
    for (const target of targets || []) {
      const distance = Math.hypot(target.x - fromX, target.z - fromZ);
      if (distance < nearestDistance) { nearest = target; nearestDistance = distance; }
    }
    return nearest;
  },

  computeCameraRelativeMove(forward, right, camYaw) {
    const fwdX = Math.sin(camYaw);
    const fwdZ = Math.cos(camYaw);
    const rightX = -Math.cos(camYaw);
    const rightZ = Math.sin(camYaw);
    const dx = fwdX * forward + rightX * right;
    const dz = fwdZ * forward + rightZ * right;
    const mag = Math.hypot(dx, dz);
    if (mag < 0.05) return { mag: 0, dirX: 0, dirZ: 0, angle: 0 };
    const clamped = Math.min(1, mag);
    const dirX = dx / mag;
    const dirZ = dz / mag;
    return { mag: clamped, dirX, dirZ, angle: Math.atan2(dirX, dirZ) };
  },

  useWeapon() {
    if (state.dead || state.busyAction) return;
    const p = state.player;

    if (p.inTank) {
      state.attackAnimTime = 0.28; state.attackMode = "gun"; state.shakeTime = 0.22;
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
    const now = serverNow();
    let hitAny = false;
    const armyCap = GAME_CONFIG.armyMaxHp || 450;

    Object.values(state.otherPlayers).forEach(op => {
      if (state.war.active && op.faction === p.faction) return;
      if (isRemoteHidden(op, now)) return;
      if (Math.hypot(op.x - p.x, op.z - p.z) <= range) {
        NetSync.sendCombatHit(op.user, dmg, weapon);
        this.spawnFloatingText(op.x, 3.3, op.z, `-${dmg}`, "dmg");
        hitAny = true;
        if (Math.abs(p.x) < 28 && Math.abs(p.z) < 16) BridgeWarEngine.registerAttack(p.faction);
      }
    });

    World3D.armyBots.forEach(a => {
      if (a.dead || Math.hypot(a.mesh.position.x - p.x, a.mesh.position.z - p.z) > range) return;
      a.hp = (a.hp ?? armyCap) - dmg;
      const ang = Math.atan2(a.mesh.position.x - p.x, a.mesh.position.z - p.z);
      const kx = a.mesh.position.x + Math.sin(ang) * 0.9;
      const kz = a.mesh.position.z + Math.cos(ang) * 0.9;
      if (kx >= a.minX && kx <= a.maxX) a.mesh.position.x = kx;
      a.mesh.position.z = Math.max(-9, Math.min(9, kz));
      this.spawnFloatingText(a.mesh.position.x, 3.4, a.mesh.position.z, `-${dmg}`, "dmg");
      hitAny = true;
      if (Math.abs(p.x) < 28 && Math.abs(p.z) < 16) BridgeWarEngine.registerAttack(p.faction);
      if (a.hp <= 0) {
        a.dead = true; a.respawnAt = now + 14000; a.mesh.visible = false;
        const reward = Math.round(9000 * getPayMultiplier());
        p.money += reward; state.sessionEarned += reward; this.gainXP(18);
        this.spawnFloatingText(a.mesh.position.x, 3.8, a.mesh.position.z, `+${fmtCOP(reward)}`, "heal");
        NetSync.addGovFunds(p.faction, 8500);
        NetSync.updateEntityDamage("armyBots", a.id, 0, true);
        showToast("⚔️ ¡Soldado abatido! Reaparecerá en 14s.");
      } else {
        NetSync.updateEntityDamage("armyBots", a.id, a.hp, false);
      }
    });

    const damageEntity = (arr, group, extraRange, xpGain, baseReward, deadMsg, onKill) => {
      arr.forEach(it => {
        if (it.dead || Math.hypot(it.mesh.position.x - p.x, it.mesh.position.z - p.z) > range + extraRange) return;
        it.hp -= dmg; hitAny = true;
        this.spawnFloatingText(it.mesh.position.x, 3.2, it.mesh.position.z, `-${dmg}`, "dmg");
        if (group !== "cows" && group !== "bulls" && !state.war.active) this.setWanted();
        if (group === "bulls") { it.angryUntil = now + 20000; state.bullsAngryUntil = it.angryUntil; }
        if (it.hp <= 0) {
          it.dead = true; it.respawnAt = now + 22000; it.mesh.visible = false;
          if (onKill) onKill(it);
          if (baseReward > 0) {
            const reward = Math.round(baseReward * getPayMultiplier());
            p.money += reward; state.sessionEarned += reward;
          }
          if (xpGain > 0) this.gainXP(xpGain);
          NetSync.updateEntityDamage(group, it.id, 0, true);
          if (deadMsg) showToast(deadMsg);
        } else if (group !== "bulls") {
          NetSync.updateEntityDamage(group, it.id, it.hp, false);
        }
      });
    };

    damageEntity(World3D.policeBots, "policeBots", 0, 14, 7500, "👮 Policía neutralizado.");
    damageEntity(World3D.policeCars, "policeCars", 2, 20, 14000, "🚔 ¡Patrulla destruida!");
    damageEntity(World3D.npcs, "npcs", 0, 0, 0, "");
    damageEntity(World3D.cows, "cows", 1.2, 12, 0, "🐄 Vaca abatida (+2 carne).", c => {
      if (c.stakeMesh) c.stakeMesh.visible = false;
      if (state.tiedCow === c) { state.tiedCow = null; p.bag.cuerda = (p.bag.cuerda || 0) + 1; }
      c.tied = false; c.anchored = false;
      this.syncCowPlace(c);
      p.bag.pescado = (p.bag.pescado || 0) + 2;
    });
    damageEntity(World3D.bulls, "bulls", 1.5, 15, 0, "🐂 Toro cazado (+2 carne).", () => {
      p.bag.pescado = (p.bag.pescado || 0) + 2;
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

    if (Array.isArray(World3D.mapBuildings)) {
      World3D.mapBuildings.forEach(bld => {
        if (bld.type !== "house") return;
        const h = state.houses?.[bld.id];
        if (!h || !h.owner || h.owner === p.user || isHidden) return;
        const dist = Math.hypot(bld.x - p.x, bld.z - p.z);
        if (dist <= 9.5) {
          if (!this.houseEntryWarned[bld.id] || now - this.houseEntryWarned[bld.id] > 20000) {
            this.houseEntryWarned[bld.id] = now;
            showToast(`⚠️ Estás entrando en la casa de @${h.owner} (Nv.${h.level || 1}).`);
          }
          const tier = getHouseTier(h.level || 1);
          if (tier.counterDmg > 0 && (!state.houseCounterCd?.[bld.id] || now - state.houseCounterCd[bld.id] > 2600)) {
            state.houseCounterCd = state.houseCounterCd || {};
            state.houseCounterCd[bld.id] = now;
            const cDmg = p.inTank ? Math.max(5, Math.round(tier.counterDmg * 0.25)) : tier.counterDmg;
            const applied = this.applyDamageWithArmor(cDmg);
            state.shakeTime = Math.max(state.shakeTime, 0.2);
            SoundFX.shot(0.8);
            this.spawnFloatingText(p.x, 3.2, p.z, `-${applied}`, "dmg");
            if (p.hp <= 0) this.triggerDeath("hospital");
          }
        }
      });
    }

    if (state.isHost) {
      const tRange = GAME_CONFIG.economy?.houses?.turretRange || 26;
      const tDmg = GAME_CONFIG.economy?.houses?.turretDamage || 24;
      const tCd = GAME_CONFIG.economy?.houses?.turretCooldownMs || 1500;
      state.turretCd = state.turretCd || {};
      Object.entries(state.houses || {}).forEach(([hId, h]) => {
        if (!h || (h.level || 1) < 3 || (h.progress || 0) < 100 || h.turretEnabled === false) return;
        const parts = World3D.houseMeshes?.[hId];
        const bld = World3D.mapBuildings.find(b => b.id === hId);
        if (!bld || !parts?.roofTurret || now - (state.turretCd[hId] || 0) < tCd) return;
        const intruder = Object.values(state.otherPlayers).find(op => {
          if (op.user === h.owner || isRemoteHidden(op, now)) return false;
          return (op.faction !== p.faction || op.wnt === 1) && Math.hypot(op.x - bld.x, op.z - bld.z) <= tRange;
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
      p.wantedUntil = 0; state.wantedCity = null;
    } else if (now < (p.wantedUntil || 0)) {
      state.wantedCity = p.x < 0 ? "pueblo" : "orden";
      if (clock.totalGameHours - (state.wantedStartGameTime || clock.totalGameHours) >= GAME_CONFIG.policeGiveUpGameHours) {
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
    if (periodKey !== this.lastPeriodKey) {
      this.lastPeriodKey = periodKey;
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
    const baseSleepDrain = dt * (24 / Math.max(60, (GAME_CONFIG.dayLengthSec || 360) * 12));
    const sleepDrain = (p.sleep ?? 100) < 15 ? baseSleepDrain * 2.4 : baseSleepDrain;
    p.sleep = Math.max(0, (p.sleep ?? 100) - sleepDrain);
    if ((p.sleep ?? 100) < 15) {
      p.energy = Math.max(0, p.energy - dt * 1.15);
    }
    if (p.hunger <= 0 || p.thirst <= 0) { p.hp = Math.max(0, p.hp - dt * 1.6); if (p.hp <= 0) this.triggerDeath("hospital"); }
    if (!state.sprinting) p.energy = Math.min(100, p.energy + dt * ((p.sleep ?? 100) < 15 ? 0.7 : 2.2));
    if (state.energyCrashAt && now - state.energyCrashAt < 18000) {
      p.energy = Math.max(5, p.energy - GAME_CONFIG.economy.energyDrink.crashEnergyDrain * dt * 0.12);
    }

    let maxSirenVol = 0;
    const rem = state.remoteEntities || {};
    if (state.isHost) {
      this.policeTargetAccum -= dt;
      if (this.policeTargetAccum <= 0) {
        this.policeTargets = { pueblo: this.getWantedTargets("pueblo"), orden: this.getWantedTargets("orden") };
        this.policeTargetAccum = 0.2;
      }
    }
    const wantedTargets = this.policeTargets;

    if (state.isHost) {
      World3D.traffic.forEach(c => {
        if (c.saved || c.driver === p.user || c.isTaxi) return;
        const rc = rem.cars?.[c.id];
        if (rc && rc.sold) { c.mesh.visible = false; return; }
        if (rc && rc.drv && rc.drv !== state.playerId) {
          c.driver = rc.drv; c.parked = false; c.mesh.visible = true;
          c.mesh.position.set(rc.x, 0, rc.z); c.mesh.rotation.y = rc.r || 0;
          return;
        }
        if (c.driver && c.driver !== p.user && (!rc || !rc.drv)) {
          c.driver = null; c.parked = true;
          if (rc && Number.isFinite(rc.x) && Number.isFinite(rc.z)) { c.mesh.position.set(rc.x, 0, rc.z); c.mesh.rotation.y = rc.r || 0; }
        }
        c.mesh.visible = true;
        if (c.parked) return;
        const atLight = World3D.trafficLights.some(tl => {
          if (c.axis === "x") { const d = (tl.x - c.mesh.position.x) * c.dir; return d > 3.5 && d < 12.5 && Math.abs(tl.z - c.mesh.position.z) < 12; }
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
        if (pc.dead) { if (now >= pc.respawnAt) { pc.dead = false; pc.hp = 350; pc.mesh.visible = true; pc.officerOut = false; } return; }
        const target = this.findWantedTarget(wantedTargets[pc.city], pc.mesh.position.x, pc.mesh.position.z);
        const chasing = !!target;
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
          pc.mesh.position.x += pc.dir * 13 * dt;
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
        if (chasing) {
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
              const applied = this.applyDamageWithArmor(dmg);
              this.spawnFloatingText(p.x, 3.2, p.z, `-${applied}`, "dmg");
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

      TaxiSystem.updateBotTaxis(dt);

      World3D.cows.forEach(c => {
        if (c.dead) {
          if (c.stakeMesh) c.stakeMesh.visible = false;
          if (now >= c.respawnAt) {
            c.dead = false; c.hp = 75; c.mesh.visible = true;
            c.tied = false; c.anchored = false; c.anchorX = c.homeX; c.anchorZ = c.homeZ;
            c.mesh.position.set(c.homeX, 0, c.homeZ);
            this.syncCowPlace(c);
          }
          return;
        }
        if (c.stakeMesh) {
          c.stakeMesh.visible = !!c.anchored;
          if (c.anchored) c.stakeMesh.position.set(c.anchorX ?? c.homeX, 0.45, c.anchorZ ?? c.homeZ);
        }
        if (c.tied && state.tiedCow === c) {
          const leash = GAME_CONFIG.cowLeashFollowDist || 2.0;
          const dx = p.x - c.mesh.position.x, dz = p.z - c.mesh.position.z, dist = Math.hypot(dx, dz);
          if (dist > leash) {
            const move = Math.min(dist - leash, 8.2 * dt);
            const nx = c.mesh.position.x + (dx / dist) * move, nz = c.mesh.position.z + (dz / dist) * move;
            if (World3D.canMoveTo(nx, nz, 0.8)) { c.mesh.position.x = nx; c.mesh.position.z = nz; c.mesh.rotation.y = Math.atan2(dx, dz); }
          }
        } else if (c.anchored) {
          const rad = GAME_CONFIG.cowAnchorRadius || 3.0;
          const ax = c.anchorX ?? c.homeX, az = c.anchorZ ?? c.homeZ;
          c.wanderTimer = (c.wanderTimer || 0) - dt;
          if (c.wanderTimer <= 0) { c.wanderTimer = 1.6 + Math.random() * 2.2; c.wanderAngle = Math.random() * Math.PI * 2; }
          const nx = c.mesh.position.x + Math.cos(c.wanderAngle) * 1.15 * dt;
          const nz = c.mesh.position.z + Math.sin(c.wanderAngle) * 1.15 * dt;
          if (Math.hypot(nx - ax, nz - az) <= rad && World3D.canMoveTo(nx, nz, 0.7)) {
            c.mesh.position.x = nx; c.mesh.position.z = nz;
            c.mesh.rotation.y = Math.atan2(Math.cos(c.wanderAngle), Math.sin(c.wanderAngle));
          } else {
            c.wanderAngle = Math.atan2(az - c.mesh.position.z, ax - c.mesh.position.x);
          }
        } else {
          c.mesh.position.x += c.dir * 1.4 * dt;
          if (Math.abs(c.mesh.position.x - c.homeX) > 6) c.dir *= -1;
          c.mesh.rotation.y = c.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
        }
        this.syncCowPlace(c);
      });

      World3D.bulls.forEach(b => {
        if (b.dead) { if (now >= b.respawnAt) { b.dead = false; b.hp = 90; b.mesh.visible = true; } return; }
        const dx = p.x - b.mesh.position.x, dz = p.z - b.mesh.position.z, dist = Math.hypot(dx, dz) || 1;
        if (now < b.angryUntil && dist < 24 && !isHidden) {
          b.mesh.position.x += (dx / dist) * 9.5 * dt; b.mesh.position.z += (dz / dist) * 9.5 * dt; b.mesh.rotation.y = Math.atan2(dx, dz);
          if (dist < 3.2 && b.hitCd <= 0) { b.hitCd = 1.1; this.applyDamageWithArmor(p.inTank ? 3 : 16); state.shakeTime = 0.25; SoundFX.hit(1); if (p.hp <= 0) this.triggerDeath("hospital"); }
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
      const myUser = cleanUser(p.user);
      if (rem.cows) {
        World3D.cows.forEach(c => {
          const r = rem.cows[c.id]; if (!r) return;
          c.dead = !!r.d; if (typeof r.h === "number") c.hp = r.h;
          c.mesh.visible = !c.dead;
          const localControlling = state.tiedCow === c || (r.tied && r.tiedBy === myUser);
          if (!localControlling) {
            c.tied = !!r.tied;
            c.anchored = !!r.anchored;
            if (typeof r.ax === "number") c.anchorX = r.ax;
            if (typeof r.az === "number") c.anchorZ = r.az;
          }
          if (c.stakeMesh) {
            c.stakeMesh.visible = !c.dead && !!c.anchored;
            if (c.anchored) c.stakeMesh.position.set(c.anchorX ?? c.homeX, 0.45, c.anchorZ ?? c.homeZ);
          }
          if (!c.dead && state.tiedCow !== c) {
            const distErr = Math.hypot((r.x ?? c.mesh.position.x) - c.mesh.position.x, (r.z ?? c.mesh.position.z) - c.mesh.position.z);
            if (distErr > 0.08) {
              const lerpFactor = distErr > 12 ? 1 : Math.min(1, dt * 10);
              c.mesh.position.x += (r.x - c.mesh.position.x) * lerpFactor;
              c.mesh.position.z += (r.z - c.mesh.position.z) * lerpFactor;
            }
            if (typeof r.r === "number") c.mesh.rotation.y = r.r;
          } else if (!c.dead && state.tiedCow === c) {
            const leash = GAME_CONFIG.cowLeashFollowDist || 2.0;
            const dx = p.x - c.mesh.position.x, dz = p.z - c.mesh.position.z, dist = Math.hypot(dx, dz);
            if (dist > leash) {
              const move = Math.min(dist - leash, 8.2 * dt);
              const nx = c.mesh.position.x + (dx / dist) * move, nz = c.mesh.position.z + (dz / dist) * move;
              if (World3D.canMoveTo(nx, nz, 0.8)) { c.mesh.position.x = nx; c.mesh.position.z = nz; c.mesh.rotation.y = Math.atan2(dx, dz); }
            }
          }
          this.syncCowPlace(c);
        });
      }
      World3D.npcs.forEach(n => {
        const remote = rem.npcs?.[n.id];
        if (!remote) return;
        n.dead = !!remote.d; if (typeof remote.h === "number") n.hp = remote.h;
        n.inTaxi = !!remote.t;
        n.mesh.visible = !n.dead && !n.inTaxi;
        if (!n.dead && !n.inTaxi) {
          n.mesh.position.x += (remote.x - n.mesh.position.x) * Math.min(1, dt * 10);
          n.mesh.position.z += (remote.z - n.mesh.position.z) * Math.min(1, dt * 10);
          n.mesh.rotation.y = remote.r || 0;
        }
      });
    }

    if (state.isHost) BridgeWarEngine.update(dt);
    TaxiSystem.updatePlayerJob(dt);

    if (!state.war.active && state.isHost) {
      state.armyHitCd = Math.max(0, (state.armyHitCd || 0) - dt);
      World3D.armyBots.forEach(a => {
        if (a.dead) return;
        const dx = p.x - a.mesh.position.x, dz = p.z - a.mesh.position.z, dist = Math.hypot(dx, dz) || 1;
        const isEnemySide = (a.faction === "pueblo" && p.x > -10 && p.x < 16) || (a.faction === "orden" && p.x < 10 && p.x > -16);
        if ((isEnemySide || (a.faction !== p.faction && dist < 24)) && !isHidden && dist < 26) {
          a.mesh.rotation.y = Math.atan2(dx, dz);
          if (state.armyHitCd <= 0) {
            state.armyHitCd = 1.25;
            World3D.spawnTracer(a.mesh.position.x, a.mesh.position.z, a.mesh.rotation.y, false);
            SoundFX.shot(SoundFX.volForDist(dist, 50));
            this.applyDamageWithArmor(p.inTank ? 3 : 12);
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

    if (state.activeMission) {
      const m = state.activeMission;
      if (Math.hypot(m.destX - p.x, m.destZ - p.z) <= 8) {
        const reward = Math.round(m.rewardMoney * getPayMultiplier());
        p.money += reward; state.sessionEarned += reward; this.gainXP(m.rewardXP);
        this.spawnFloatingText(p.x, 3.6, p.z, `+${fmtCOP(reward)}`, "heal");
        showToast(`${m.emoji} ¡Misión completada! +${fmtCOP(reward)}`);
        state.activeMission = null;
        if (state.gpsTarget?.isMission) state.gpsTarget = null;
        this.saveProfile();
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
        if (!op.spk) return;
        const v = SoundFX.volForDist(Math.hypot(op.x - p.x, op.z - p.z), 42);
        if (v > bestVol) { bestVol = v; bestStation = op.rst || 0; bestSync = typeof op.rStart === "number" ? op.rStart : null; }
      });
      if (bestVol > 0.03) SoundFX.tickRadio(bestStation, bestVol, bestSync);
      else SoundFX.stopRadioAudio();
    }

    if (state.dead && state.respawnEndAt) {
      const remSec = Math.max(0, Math.ceil((state.respawnEndAt - Date.now()) / 1000));
      const btn = document.getElementById("death-respawn-btn");
      if (btn) { btn.disabled = remSec > 0; btn.textContent = remSec > 0 ? `Espectando... (${remSec}s)` : "Continuar"; }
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
      const rem = Math.max(0, (state.war.nextWarGameHours || 24) - clock.totalGameHours);
      el.textContent = `🕊️ Próxima guerra: ${rem.toFixed(1)}h · ${flagTxt}`;
      el.classList.remove("active");
    }
  },

  checkNearbyTarget() {
    const p = state.player, btn = document.getElementById("interact-btn"), txt = document.getElementById("interact-text");
    state.nearbyTarget = null;
    if (state.inVehicle) { btn.classList.add("hidden"); return; }

    if (state.tiedCow && !state.tiedCow.dead) {
      state.nearbyTarget = { type: "cow", cowRef: state.tiedCow, id: state.tiedCow.id };
      txt.textContent = "🪢 Soltar / Anclar vaca (3 m)";
      btn.classList.remove("hidden");
      return;
    }

    if (state.worldEvent && !state.worldEvent.claimed && World3D.eventCrateMesh &&
      Math.hypot((state.worldEvent.x ?? 0) - p.x, (state.worldEvent.z ?? 0) - p.z) <= 6.5) {
      state.nearbyTarget = { type: "event_crate" };
      txt.textContent = `📦 Reclamar botín (${fmtCOP(state.worldEvent.reward || 95000)})`;
      btn.classList.remove("hidden"); return;
    }

    if (p.isPolice && !state.war.active) {
      const wantedOp = Object.values(state.otherPlayers).find(op => op.wnt === 1 && Math.hypot(op.x - p.x, op.z - p.z) <= 6.0);
      if (wantedOp) {
        state.nearbyTarget = { type: "police_fine", targetUser: wantedOp.user };
        txt.textContent = `🚔 Multar/Arrestar @${wantedOp.user}`;
        btn.classList.remove("hidden"); return;
      }
    }

    for (const pl of World3D.places) {
      const tx = (pl.type === "cow" && pl.cowRef?.mesh) ? pl.cowRef.mesh.position.x : pl.x;
      const tz = (pl.type === "cow" && pl.cowRef?.mesh) ? pl.cowRef.mesh.position.z : pl.z;
      if (Math.hypot(tx - p.x, tz - p.z) <= pl.radius) {
        if (pl.type === "cow" && pl.cowRef?.dead) continue;
        state.nearbyTarget = pl;
        if (pl.type === "hide_spot" && state.hidingSpotsUsedDay[pl.id] === state.dayIndex) txt.textContent = "⚫ Escondite agotado hoy";
        else if (pl.type === "cow" && pl.cowRef) {
          const c = pl.cowRef;
          if (state.tiedCow === c) txt.textContent = "🪢 Soltar / Anclar vaca (3 m)";
          else if (c.anchored) txt.textContent = "🐄 Ordeñar / Desatar vaca";
          else if ((p.bag.cuerda || 0) > 0) txt.textContent = "🐄 Ordeñar / Llevar con manila";
          else txt.textContent = `${pl.emoji} Ordeñar vaca`;
        } else txt.textContent = `${pl.emoji} ${pl.label}`;
        btn.classList.remove("hidden"); return;
      }
    }

    if (Math.abs(p.x) <= 18 && Math.abs(p.z) > 12 && (p.bag.balde || 0) > 0) {
      state.nearbyTarget = { type: "river_fill" };
      txt.textContent = "🪣 Llenar balde en el río";
      btn.classList.remove("hidden"); return;
    }

    for (const c of World3D.traffic) {
      if (c.mesh.visible && !c.saved && Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z) <= 4.4) {
        state.nearbyTarget = { type: "car", carRef: c };
        txt.textContent = c.isTaxi ? "🚕 Trabajar / Subir Taxi" : (c.parked ? "🚗 Subir" : "🚗 Robar / Subir");
        btn.classList.remove("hidden"); return;
      }
    }
    btn.classList.add("hidden");
  },

  async interact() {
    if (state.dead || state.busyAction) return;
    const t = state.nearbyTarget, p = state.player;
    if (!t) return;

    if (t.type === "river_fill") {
      if ((p.bag.balde || 0) <= 0) return showToast("Necesitas un balde vacío.");
      return this.startTimedAction("work", "Llenando balde en el río...", 2200, () => {
        p.bag.balde--; p.bag.baldeAgua = (p.bag.baldeAgua || 0) + 1;
        showToast("🪣 Balde lleno de agua del río.");
      });
    }
    if (t.type === "event_crate") {
      const ok = await NetSync.claimWorldEventOnce();
      if (!ok) return showToast("Otro jugador ya reclamó este botín.");
      const reward = Number(state.worldEvent?.reward || 95000);
      p.money += reward; state.sessionEarned += reward; this.gainXP(25);
      World3D.clearEventCrate(); state.worldEvent = null;
      this.spawnFloatingText(p.x, 3.6, p.z, `+${fmtCOP(reward)}`, "heal");
      showToast(`📦 ¡Botín reclamado! +${fmtCOP(reward)}`);
      this.saveProfile(); this.updateHUD(); return;
    }
    if (t.type === "police_fine") {
      const fine = 18000;
      p.money += fine; state.sessionEarned += fine; this.gainXP(15);
      NetSync.sendCombatHit(t.targetUser, 25, "Arresto policial", true);
      showToast(`🚔 Multa aplicada a @${t.targetUser} (+${fmtCOP(fine)}).`);
      this.saveProfile(); this.updateHUD(); return;
    }
    if (t.type === "car") {
      if (t.carRef.saved && t.carRef.id !== "garage_" + cleanUser(p.user)) return showToast("Ese carro pertenece a otro jugador.");
      return this.enterVehicle(t.carRef);
    }
    if (t.type === "flag") {
      if (state.war.active && state.war.flagLockedByPlayer && state.war.flagLockedByPlayer !== p.faction) return showToast("🚩 La bandera está en disputa durante la guerra.");
      NetSync.setFlag(p.faction);
      if (state.war.active) NetSync.saveWar({ flagLockedByPlayer: p.faction });
      this.recordDailyObjective("flag"); this.gainXP(15); showToast(`🚩 ¡Bandera de ${p.faction.toUpperCase()} izada!`); return;
    }
    if (t.type === "raft") {
      p.x = p.x < 0 ? 22 : -22; p.z = GAME_CONFIG.raftZ;
      World3D.playerMesh.position.set(p.x, 0, p.z);
      this.gainXP(10); showToast("🛶 Cruzaste el río en balsa."); return;
    }
    if (t.type === "hide_spot") {
      if (state.hidingSpotsUsedDay[t.id] === state.dayIndex) return showToast("Ya usaste este escondite hoy. Prueba otro.");
      state.hidingSpotsUsedDay[t.id] = state.dayIndex; state.activeHideSpotId = t.id;
      p.hiddenUntil = serverNow() + (GAME_CONFIG.hideDurationMs || 36000);
      p.wantedUntil = 0; state.wantedCity = null;
      if (t.spotRef?.mesh) t.spotRef.mesh.visible = false;
      showToast("⚫ Oculto por 36s. Al salir este escondite se agotará por hoy.");
      NetSync.updateMyPosition(p.x, p.z, p.rotY, true); return;
    }
    if (t.type === "fishing") {
      if (p.money < GAME_CONFIG.rodRentCost) return showToast("Necesitas $1.500.");
      p.money -= GAME_CONFIG.rodRentCost; p.rodUses = 3;
      return this.startTimedAction("fishing", "Pescando...", 4200, () => {
        p.bag.pescado = (p.bag.pescado || 0) + 2; this.recordDailyObjective("work"); this.gainXP(12); showToast("🐟 Pescado x2.");
      });
    }
    if (t.type === "farm") {
      return this.startTimedAction("farm", "Cosechando...", 4200, () => {
        p.bag.cosecha = (p.bag.cosecha || 0) + 2; this.recordDailyObjective("work"); this.gainXP(12); showToast("🌾 Cosecha x2.");
      });
    }
    if (t.type === "cow") {
      const c = t.cowRef;
      if (state.tiedCow === c) return this.openModal(`Vaca ${c.id}`, `<div class="modal-list"><button onclick="Game.releaseCow('${c.id}', true)">🪢 Soltar vaca y recuperar manila</button><button onclick="Game.anchorCow('${c.id}')">📌 Anclar aquí (se mueve 3 m a la redonda)</button><button onclick="Game.milkCow('${c.id}')">🥛 Ordeñar vaca</button></div>`);
      if (c.anchored) return this.openModal(`Vaca atada ${c.id}`, `<div class="modal-list"><button onclick="Game.milkCow('${c.id}')">🥛 Ordeñar vaca</button><button onclick="Game.untieAnchoredCow('${c.id}')">🪢 Desatar y recuperar manila</button></div>`);
      if ((p.bag.cuerda || 0) > 0 && !state.tiedCow) return this.openModal(`Vaca ${c.id}`, `<div class="modal-list"><button onclick="Game.leadCow('${c.id}')">🪢 Llevar con manila (2 m)</button><button onclick="Game.milkCow('${c.id}')">🥛 Ordeñar vaca</button></div>`);
      return this.milkCow(c.id);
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
      return this.startTimedAction("work", "Entrenando fuerza...", 3500, () => {
        p.strength = Math.min(eco.maxStrength, p.strength + 2);
        p.hp = Math.min(getMaxHP(), p.hp + 8);
        this.recordDailyObjective("train"); this.gainXP(16);
        showToast(`💪 Fuerza ${p.strength} (HP máx ${getMaxHP()}).`);
      });
    }
    if (t.type === "shop") this.openShopModal();
    else if (t.type === "hardware") this.openHardwareModal();
    else if (t.type === "workshop") this.openWorkshopModal();
    else if (t.type === "illegal") { if (p.level < 6) return showToast("Mercado clandestino requiere Nivel 6."); this.openBlackMarketModal(); }
    else if (t.type === "hospital") { p.hp = getMaxHP(); p.hunger = 100; p.thirst = 100; p.sleep = 100; showToast("🏥 Salud restaurada."); this.updateHUD(); }
    else if (t.type === "hotel") this.openHotelModal();
    else if (t.type === "police_station") { p.wantedUntil = 0; state.wantedCity = null; p.isPolice = !p.isPolice; showToast(p.isPolice ? "🚔 Servicio policial activado." : "Servicio policial desactivado."); }
    else if (t.type === "governor") this.openGovernorModal();
    else if (t.type === "house") this.openHouseModal(t);
  },

  openHotelModal() {
    const p = state.player;
    this.openModal("Hotel de Descanso", `<div class="modal-list"><small>Sueño actual: <strong>${Math.round(p.sleep ?? 100)}%</strong> · Energía: <strong>${Math.round(p.energy)}%</strong></small><button onclick="Game.bookHotelRoom(35000, 60, 40)">🛏️ Habitación Estándar ($35.000 · +60 sueño, +40 energía)</button><button onclick="Game.bookHotelRoom(75000, 100, 100)">🏨 Suite Completa ($75.000 · 100% sueño, energía y vida)</button></div>`);
  },
  bookHotelRoom(cost, sleepGain, energyGain) {
    const p = state.player;
    if (p.money < cost) return showToast("Dinero insuficiente para el hotel.");
    p.money -= cost;
    this.closeModal();
    this.startTimedAction("work", "Descansando en el hotel...", 3200, () => {
      p.sleep = Math.min(100, (p.sleep ?? 100) + sleepGain);
      p.energy = Math.min(100, p.energy + energyGain);
      if (sleepGain >= 100) p.hp = Math.min(getMaxHP(), p.hp + 35);
      showToast("🏨 Descanso completado.");
    });
  },

  leadCow(cowId) {
    const c = World3D.cows.find(item => item.id === cowId);
    if (!c || c.dead || (state.player.bag.cuerda || 0) <= 0 || state.tiedCow) return;
    state.player.bag.cuerda--; c.tied = true; c.anchored = false; state.tiedCow = c;
    this.syncCowPlace(c);
    NetSync.pushCowState(c);
    this.saveProfile(); this.closeModal(); showToast("🪢 Llevas la vaca con manila (2 m).");
  },
  anchorCow(cowId) {
    const c = World3D.cows.find(item => item.id === cowId);
    if (!c || state.tiedCow !== c) return;
    c.tied = false; c.anchored = true;
    c.anchorX = state.player.x; c.anchorZ = state.player.z;
    c.mesh.position.set(c.anchorX, 0, c.anchorZ);
    if (c.stakeMesh) { c.stakeMesh.position.set(c.anchorX, 0.45, c.anchorZ); c.stakeMesh.visible = true; }
    state.tiedCow = null;
    this.syncCowPlace(c);
    NetSync.pushCowState(c);
    this.saveProfile();
    this.closeModal(); showToast("📌 Vaca anclada aquí: se moverá 3 m a la redonda.");
  },
  releaseCow(cowId, returnRope = true) {
    const c = World3D.cows.find(item => item.id === cowId);
    if (!c) return;
    if (state.tiedCow === c) state.tiedCow = null;
    c.tied = false; c.anchored = false;
    c.anchorX = c.mesh.position.x; c.anchorZ = c.mesh.position.z;
    c.homeX = c.mesh.position.x; c.homeZ = c.mesh.position.z;
    if (c.stakeMesh) c.stakeMesh.visible = false;
    if (returnRope) state.player.bag.cuerda = (state.player.bag.cuerda || 0) + 1;
    this.syncCowPlace(c);
    NetSync.pushCowState(c);
    this.saveProfile(); this.closeModal(); showToast(returnRope ? "🪢 Soltaste la vaca y recuperaste la manila." : "Vaca soltada.");
  },
  untieAnchoredCow(cowId) {
    const c = World3D.cows.find(item => item.id === cowId);
    if (!c) return;
    c.anchored = false; c.tied = false;
    c.homeX = c.mesh.position.x; c.homeZ = c.mesh.position.z;
    if (c.stakeMesh) c.stakeMesh.visible = false;
    state.player.bag.cuerda = (state.player.bag.cuerda || 0) + 1;
    this.syncCowPlace(c);
    NetSync.pushCowState(c);
    this.saveProfile(); this.closeModal(); showToast("🪢 Desataste la vaca y recuperaste la manila.");
  },
  milkCow(cowId) {
    const c = World3D.cows.find(item => item.id === cowId);
    if (!c || c.dead) return;
    this.closeModal();
    this.startTimedAction("work", "Ordeñando...", 3200, () => {
      state.player.bag.leche = (state.player.bag.leche || 0) + 2;
      this.recordDailyObjective("work"); this.gainXP(10); showToast("🥛 Leche x2.");
    });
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
    this.openModal("Tienda", `<div class="modal-list"><button onclick="Game.buyItem('pan',${pr.pan},30,0)">🥖 Pan (${fmtCOP(pr.pan)} · +30 hambre)</button><button onclick="Game.buyItem('agua',${pr.agua},0,35)">💧 Agua (${fmtCOP(pr.agua)} · +35 sed)</button><button onclick="Game.buyItem('botiquin',${pr.botiquin},0,0)">🩺 Botiquín (${fmtCOP(pr.botiquin)} · +60 HP)</button><button onclick="Game.sellBag('pescado',${pr.pescado})">🐟 Vender Pescado (${fmtCOP(pr.pescado)} c/u)</button><button onclick="Game.sellBag('cosecha',${pr.cosecha})">🌾 Vender Cosecha (${fmtCOP(pr.cosecha)} c/u)</button><button onclick="Game.sellBag('leche',${pr.leche})">🥛 Vender Leche (${fmtCOP(pr.leche)} c/u)</button></div>`);
  },
  openHardwareModal() {
    const pr = GAME_CONFIG.economy.hardware;
    this.openModal("Ferretería", `<div class="modal-list"><button onclick="Game.buyItem('balde',${pr.balde},0,0)">🪣 Balde vacío (${fmtCOP(pr.balde)})</button><button onclick="Game.buyItem('cuerda',${pr.cuerda},0,0)">🪢 Cuerda manila (${fmtCOP(pr.cuerda)})</button><button onclick="Game.buyItem('linterna',${pr.linterna},0,0)">🔦 Linterna (${fmtCOP(pr.linterna)})</button><button onclick="Game.buyItem('parlante',${pr.parlante},0,0)">🔊 Parlante radio (${fmtCOP(pr.parlante)})</button><button onclick="Game.buyItem('kitReparacion',${pr.kitReparacion},0,0)">🔧 Kit de reparación (${fmtCOP(pr.kitReparacion)})</button><button onclick="Game.buyItem('chaleco',${pr.chaleco},0,0)">🦺 Chaleco antibalas (${fmtCOP(pr.chaleco)})</button></div>`);
  },
  openBlackMarketModal() {
    const pr = GAME_CONFIG.economy.blackMarket;
    this.openModal("Mercado Clandestino", `<div class="modal-list"><button onclick="Game.buyItem('cuchillo',${pr.cuchillo},0,0)">🔪 Cuchillo (${fmtCOP(pr.cuchillo)})</button><button onclick="Game.buyItem('pistola',${pr.pistola},0,0)">🔫 Pistola (${fmtCOP(pr.pistola)})</button><button onclick="Game.buyItem('municionPesada',${pr.municionPesada},0,0)">📦 Munición x12 (${fmtCOP(pr.municionPesada)})</button><button onclick="Game.buyItem('antorcha',${pr.antorcha},0,0)">🔥 Antorcha incendiaria (${fmtCOP(pr.antorcha)})</button><button onclick="Game.buyItem('explosivo',${pr.explosivo},0,0)">💣 Explosivo (${fmtCOP(pr.explosivo)})</button><button onclick="Game.buyItem('chaleco',${pr.chaleco},0,0)">🦺 Chaleco antibalas (${fmtCOP(pr.chaleco)})</button></div>`);
  },
  openWorkshopModal() {
    const v = GAME_CONFIG.economy.vehicles;
    this.openModal("Taller", `<div class="modal-list"><button onclick="Game.buyCar()">🚗 Comprar Carro (${fmtCOP(v.carPrice)})</button><button onclick="Game.paintCar()">🎨 Pintar / Neón ($35.000)</button><button onclick="Game.sellCar()">💵 Vender Carro (${fmtCOP(v.carSellRefund)})</button><small>Saldo:${fmtCOP(state.player.money)}</small></div>`);
  },
  openGovernorModal() {
    const p = state.player, t = GAME_CONFIG.economy.vehicles, f = p.faction;
    this.openModal("Gobernación", `<div class="modal-list"><small>Fondos ${f.toUpperCase()}: <strong>${fmtCOP(state.govFunds[f] || 0)}</strong></small><button onclick="Game.donateGov(25000)">🏛️ Donar $25.000 a${f.toUpperCase()} (+5 XP c/2m)</button><button onclick="Game.buyTank()">🛡️ Comprar Tanque (Nv.${t.tankMinLevel}+ ·${fmtCOP(t.tankPrice)})</button><button onclick="Game.requestGovHouseRepair()">🚒 Reparar Casa Incendiada (${fmtCOP(GAME_CONFIG.economy.houses.govRepairCost)})</button><button onclick="Game.claimVerification()">✓ Solicitar Verificación (Nv.10+)</button></div>`);
  },
  claimVerification() {
    if (state.player.level < 10) return showToast("Requiere Nivel 10 o superior.");
    state.player.verified = true; this.saveProfile(); this.updateHUD(); showToast("✓ ¡Cuenta verificada!"); this.closeModal();
  },
  donateGov(amt) {
    if (state.player.money < amt) return showToast("Dinero insuficiente.");
    state.player.money -= amt; NetSync.addGovFunds(state.player.faction, amt);
    if (serverNow() - (state.lastGovDonateAt || 0) >= (GAME_CONFIG.govDonateCooldownMs || 120000)) {
      state.lastGovDonateAt = serverNow(); this.gainXP(GAME_CONFIG.govDonateXP || 5);
    }
    showToast(`🏛️ Donaste ${fmtCOP(amt)}.`); this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  buyTank() {
    const p = state.player, t = GAME_CONFIG.economy.vehicles;
    if (p.level < t.tankMinLevel) return showToast(`Requiere Nivel ${t.tankMinLevel}.`);
    if (p.ownedTank) return showToast("Ya tienes un tanque.");
    if (p.money < t.tankPrice) return showToast("Dinero insuficiente.");
    p.money -= t.tankPrice; p.ownedTank = { faction: p.faction, boughtAt: Date.now() };
    World3D.spawnMyTank(); this.updateVehicleButtons(); this.saveProfile(); this.updateHUD(); showToast("🛡️ ¡Tanque adquirido!"); this.closeModal();
  },
  requestGovHouseRepair() {
    const p = state.player, id = getMyOwnedHouseId(), cost = GAME_CONFIG.economy.houses.govRepairCost;
    if (!id) return showToast("No tienes casa propia.");
    if (!(state.burningHouses[id] > serverNow())) return showToast("Tu casa no está incendiada.");
    if (p.money < cost) return showToast("Dinero insuficiente.");
    p.money -= cost; delete state.burningHouses[id];
    const h = state.houses[id] || { owner: p.user, level: 1, progress: 100 };
    h.hp = getHouseTier(h.level || 1).maxHp;
    NetSync.saveHouse(id, h); this.saveProfile(); this.updateHUD(); showToast("🚒 ¡Bomberos apagaron el incendio!"); this.closeModal();
  },
  openHouseModal(t) {
    const p = state.player;
    const rawH = state.houses[t.id] || { owner: null, progress: t.kind === "built_house" ? 100 : 0, level: 1, vault: { money: 0, items: {} }, turretEnabled: true, guests: [], invitedGuests: [] };
    const lvl = Math.max(1, Math.min(3, Number(rawH.level || 1)));
    const tier = getHouseTier(lvl);
    const nextTier = lvl < 3 ? getHouseTier(lvl + 1) : null;
    const h = {
      ...rawH,
      level: lvl,
      hp: Math.min(tier.maxHp, Number(rawH.hp ?? tier.maxHp)),
      vault: { money: Math.min(tier.vaultMax, Number(rawH.vault?.money || 0)), items: rawH.vault?.items || {} },
      turretEnabled: rawH.turretEnabled !== false,
      guests: Array.isArray(rawH.guests) ? rawH.guests : [],
      invitedGuests: Array.isArray(rawH.invitedGuests) ? rawH.invitedGuests : []
    };
    const isOwner = h.owner === p.user;
    const isInvited = h.invitedGuests.includes(cleanUser(p.user));
    const isGuest = h.guests.includes(cleanUser(p.user));
    const isBurning = (state.burningHouses[t.id] || 0) > serverNow();
    const btns = [];

    if (!h.owner) btns.push(`<button onclick="Game.buyHouse('${t.id}',${t.price || 150000})">🏠 Comprar (${fmtCOP(t.price || 150000)})</button>`);
    if (isOwner && (h.progress || 0) < 100) btns.push(`<button onclick="Game.buildHouseStep('${t.id}')">🧱 Construir (+25%)</button>`);
    if (isOwner && (h.progress || 0) >= 100) btns.push(`<button onclick="Game.claimHouseRent('${t.id}',${tier.rent})">💵 Cobrar alquiler (${fmtCOP(tier.rent)})</button>`);
    if (isOwner && nextTier) btns.push(`<button onclick="Game.upgradeHouse('${t.id}')">⬆️ Subir a Nv.${lvl + 1} (${fmtCOP(nextTier.upgradeCost)})</button>`);
    if (isOwner || isInvited || isGuest) {
      btns.push(`<button onclick="Game.sleepInHouse('${t.id}')">😴 Dormir en casa (${(isOwner || tier.freeGuests > 0) ? "Gratis" : "$15.000"})</button>`);
    }
    if (isOwner && lvl >= 3) {
      btns.push(`<button onclick="Game.toggleHouseTurret('${t.id}')">🛡️ Torreta: ${h.turretEnabled ? "ENCENDIDA (Apagar)" : "APAGADA (Encender)"}</button>`);
    }
    if (isOwner) {
      const maxWithdraw = Math.min(h.vault.money, tier.vaultMax);
      const maxDeposit = Math.min(p.money, Math.max(0, tier.vaultMax - h.vault.money));
      btns.push(`
        <div class="vault-slider-box">
          <div class="vault-slider-labels"><span>🔓 Retirar</span><strong id="vault-slider-readout">$0</strong><span>🔒 Guardar</span></div>
          <input id="vault-zero-slider" type="range" min="${-maxWithdraw}" max="${maxDeposit}" step="1000" value="0" oninput="Game.updateVaultSliderLabel()" />
          <button onclick="Game.applyVaultSlider('${t.id}')">Aplicar movimiento de bóveda</button>
        </div>
      `);
      btns.push(`
        <input id="house-guest-input" type="text" maxlength="24" placeholder="Usuario invitado/huésped..." />
        <button onclick="Game.inviteHouseGuest('${t.id}')">✉️ Invitar jugador</button>
        <button onclick="Game.revokeHouseGuest('${t.id}')">🚫 Revocar invitación</button>
        <button onclick="Game.kickHouseGuest('${t.id}')">🚪 Expulsar huésped</button>
      `);
    }
    if (!isOwner && h.owner) {
      if ((p.bag.antorcha || 0) > 0) btns.push(`<button onclick="Game.burnHouse('${t.id}')">🔥 Incendiar casa (Antorcha)</button>`);
      if ((p.bag.explosivo || 0) > 0) btns.push(`<button onclick="Game.raidHouse('${t.id}')">💣 Asaltar bóveda (Explosivo)</button>`);
    }
    if (isBurning && ((p.bag.baldeAgua || 0) > 0 || (p.bag.balde || 0) > 0)) btns.push(`<button onclick="Game.extinguishHouse('${t.id}')">🪣 Apagar incendio (Balde)</button>`);

    const guestInfo = `Invitados: ${h.invitedGuests.length ? h.invitedGuests.map(u => "@" + escapeHTML(u)).join(", ") : "ninguno"} · Huéspedes: ${h.guests.length}/${tier.freeGuests}`;
    this.openModal(`${t.label} · Nv.${lvl} (${tier.name})`, `<div class="modal-list"><small>Dueño: ${h.owner ? "@" + escapeHTML(h.owner) : "Disponible"} · HP: ${h.hp}/${tier.maxHp} · Bóveda: ${fmtCOP(h.vault.money)}/${fmtCOP(tier.vaultMax)}${lvl >= 3 ? ` · 🛡️ Torreta ${h.turretEnabled ? "ON" : "OFF"}` : ""}</small><small>${guestInfo}</small>${btns.join("")}</div>`);
  },
  updateVaultSliderLabel() {
    const el = document.getElementById("vault-zero-slider");
    const out = document.getElementById("vault-slider-readout");
    if (!el || !out) return;
    const val = Number(el.value || 0);
    if (val < 0) out.textContent = `🔓 Retirar ${fmtCOP(Math.abs(val))}`;
    else if (val > 0) out.textContent = `🔒 Guardar ${fmtCOP(val)}`;
    else out.textContent = "Centro (0)";
  },
  applyVaultSlider(id) {
    const el = document.getElementById("vault-zero-slider");
    if (!el) return;
    const val = Math.round(Number(el.value || 0));
    if (val === 0) return showToast("Mueve el slider a la izquierda para retirar o a la derecha para guardar.");
    if (val > 0) this.depositVault(id, val);
    else this.withdrawVault(id, Math.abs(val));
  },
  sleepInHouse(id) {
    const p = state.player, h = state.houses[id];
    if (!h || !h.owner) return;
    const tier = getHouseTier(h.level || 1);
    const isOwner = h.owner === p.user;
    if (!isOwner && tier.freeGuests <= 0) {
      if (p.money < 15000) return showToast("Necesitas $15.000 para descansar aquí.");
      p.money -= 15000;
    }
    this.closeModal();
    this.startTimedAction("work", "Durmiendo en casa...", 3000, () => {
      p.sleep = 100; p.energy = 100; p.hp = Math.min(getMaxHP(), p.hp + 25);
      showToast("😴 Dormiste en casa (sueño y energía al 100%).");
    });
  },
  toggleHouseTurret(id) {
    const h = state.houses[id];
    if (!h || h.owner !== state.player.user || (h.level || 1) < 3) return;
    h.turretEnabled = h.turretEnabled === false ? true : false;
    NetSync.saveHouse(id, h);
    this.saveProfile();
    showToast(h.turretEnabled ? "🛡️ Torreta de casa encendida." : "🛡️ Torreta de casa apagada.");
    this.closeModal();
  },
  inviteHouseGuest(id) {
    const u = cleanUser(document.getElementById("house-guest-input")?.value || "");
    const h = state.houses[id];
    if (!u || !h || h.owner !== state.player.user) return showToast("Escribe un usuario válido.");
    h.invitedGuests = Array.from(new Set([...(h.invitedGuests || []), u]));
    h.guests = Array.from(new Set([...(h.guests || []), u]));
    NetSync.saveHouse(id, h);
    showToast(`✉️ Invitaste a @${u} a tu casa.`);
    this.closeModal();
  },
  revokeHouseGuest(id) {
    const u = cleanUser(document.getElementById("house-guest-input")?.value || "");
    const h = state.houses[id];
    if (!u || !h || h.owner !== state.player.user) return showToast("Escribe un usuario válido.");
    h.invitedGuests = (h.invitedGuests || []).filter(x => x !== u);
    NetSync.saveHouse(id, h);
    showToast(`🚫 Revocaste la invitación de @${u}.`);
    this.closeModal();
  },
  kickHouseGuest(id) {
    const u = cleanUser(document.getElementById("house-guest-input")?.value || "");
    const h = state.houses[id];
    if (!u || !h || h.owner !== state.player.user) return showToast("Escribe un usuario válido.");
    h.guests = (h.guests || []).filter(x => x !== u);
    h.invitedGuests = (h.invitedGuests || []).filter(x => x !== u);
    NetSync.saveHouse(id, h);
    showToast(`🚪 Expulsaste a @${u} de tu casa.`);
    this.closeModal();
  },
  claimHouseRent(id, rent) {
    if (serverNow() - (state.lastRentClaimAt || 0) < 90000) return showToast("Aún no vence el ciclo de alquiler.");
    state.lastRentClaimAt = serverNow(); state.player.money += rent; state.sessionEarned += rent;
    this.saveProfile(); this.updateHUD(); showToast(`💵 Cobraste ${fmtCOP(rent)} de alquiler.`); this.closeModal();
  },
  buyHouse(id, price) {
    const p = state.player; if (p.money < price) return showToast("Dinero insuficiente.");
    p.money -= price;
    const h = state.houses[id] || { progress: 0, level: 1, vault: { money: 0, items: {} }, turretEnabled: true, guests: [], invitedGuests: [] };
    h.owner = p.user; h.level = h.level || 1; h.hp = getHouseTier(h.level).maxHp;
    NetSync.saveHouse(id, h); this.gainXP(25); this.saveProfile(); this.updateHUD(); showToast("🏠 ¡Propiedad adquirida!"); this.closeModal();
  },
  buildHouseStep(id) {
    const h = state.houses[id]; if (!h || h.owner !== state.player.user) return;
    h.progress = Math.min(100, (h.progress || 0) + 25);
    NetSync.saveHouse(id, h); this.gainXP(15); this.saveProfile(); this.updateHUD(); showToast(`🧱 Construcción al ${h.progress}%.`); this.closeModal();
  },
  upgradeHouse(id) {
    const p = state.player, h = state.houses[id]; if (!h || h.owner !== p.user) return;
    const curLvl = h.level || 1, nextTier = curLvl < 3 ? getHouseTier(curLvl + 1) : null;
    if (!nextTier || p.money < nextTier.upgradeCost) return showToast("Dinero insuficiente.");
    p.money -= nextTier.upgradeCost; h.level = curLvl + 1; h.hp = nextTier.maxHp; h.progress = 100; h.turretEnabled = true;
    NetSync.saveHouse(id, h); this.gainXP(35); this.saveProfile(); this.updateHUD(); showToast(`🏰 ¡Casa mejorada a Nv.${h.level}!`); this.closeModal();
  },
  depositVault(id, amt) {
    const p = state.player, h = state.houses[id]; if (!h || h.owner !== p.user || p.money < amt) return showToast("Dinero insuficiente.");
    const tier = getHouseTier(h.level || 1);
    h.vault = h.vault || { money: 0, items: {} };
    const room = Math.max(0, tier.vaultMax - (h.vault.money || 0));
    const add = Math.min(amt, room);
    if (add <= 0) return showToast(`La bóveda está llena (tope ${fmtCOP(tier.vaultMax)}).`);
    p.money -= add; h.vault.money = (h.vault.money || 0) + add;
    NetSync.saveHouse(id, h); this.saveProfile(); this.updateHUD(); showToast(`🔒 Guardaste ${fmtCOP(add)} en bóveda.`); this.closeModal();
  },
  withdrawVault(id, amt) {
    const p = state.player, h = state.houses[id]; if (!h || h.owner !== p.user) return;
    const take = Math.min(amt, h.vault?.money || 0); if (take <= 0) return showToast("Bóveda vacía.");
    h.vault.money -= take; p.money += take;
    NetSync.saveHouse(id, h); this.saveProfile(); this.updateHUD(); showToast(`🔓 Retiraste ${fmtCOP(take)}.`); this.closeModal();
  },
  burnHouse(id) {
    const p = state.player, h = state.houses[id]; if (!h || !h.owner || (p.bag.antorcha || 0) <= 0) return;
    p.bag.antorcha--; state.burningHouses[id] = serverNow() + GAME_CONFIG.economy.houses.burnDurationMs;
    const tier = getHouseTier(h.level || 1);
    h.hp = Math.max(0, (h.hp ?? tier.maxHp) - Math.round(140 * (1 - tier.defense)));
    NetSync.saveHouse(id, h); if (!state.war.active) this.setWanted();
    NetSync.publishPost({ author: "Sistema", faction: "libre", type: "alert", scope: "global", text: `🔥 ¡Incendio reportado en casa de @${h.owner}!` });
    this.saveProfile(); this.updateHUD(); showToast("🔥 ¡Casa incendiada!"); this.closeModal();
  },
  raidHouse(id) {
    const p = state.player, h = state.houses[id]; if (!h || !h.owner || (p.bag.explosivo || 0) <= 0) return;
    p.bag.explosivo--;
    const tier = getHouseTier(h.level || 1);
    h.hp = Math.max(0, (h.hp ?? tier.maxHp) - Math.round(280 * (1 - tier.defense)));
    const loot = Math.min(45000, Math.round((h.vault?.money || 0) * 0.35));
    if (loot > 0) { h.vault.money -= loot; p.money += loot; }
    NetSync.saveHouse(id, h); if (!state.war.active) this.setWanted();
    this.saveProfile(); this.updateHUD(); showToast(loot > 0 ? `💣 ¡Botín de ${fmtCOP(loot)}!` : "💣 Daño causado a la estructura."); this.closeModal();
  },
  extinguishHouse(id) {
    const p = state.player;
    if ((p.bag.baldeAgua || 0) > 0) { p.bag.baldeAgua--; p.bag.balde = (p.bag.balde || 0) + 1; }
    else if ((p.bag.balde || 0) > 0) p.bag.balde--;
    else return;
    delete state.burningHouses[id]; World3D.updateHouseVisuals(); this.saveProfile(); this.updateHUD(); showToast("🪣 Incendio apagado."); this.closeModal();
  },

  buyItem(k, cost, h, t) {
    const p = state.player; if (p.money < cost) return showToast("Dinero insuficiente.");
    p.money -= cost;
    p.bag[k] = (p.bag[k] || 0) + (k === "municionPesada" ? 12 : 1);
    p.hunger = Math.min(100, p.hunger + h); p.thirst = Math.min(100, p.thirst + t);
    this.updateWeaponUI(); this.saveProfile(); this.updateHUD(); showToast("Comprado.");
  },
  sellBag(k, price) {
    const p = state.player, c = p.bag[k] || 0; if (c <= 0) return showToast("No tienes.");
    p.bag[k] = 0; const gain = Math.round(c * price * getPayMultiplier());
    p.money += gain; state.sessionEarned += gain; this.recordDailyObjective("sell", c); this.gainXP(c * 5);
    this.saveProfile(); this.updateHUD(); showToast(`Vendiste +${fmtCOP(gain)}.`);
  },
  buyCar() {
    const p = state.player, price = GAME_CONFIG.economy.vehicles.carPrice; if (p.money < price) return showToast("Dinero insuficiente.");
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
    const p = state.player;
    if (state.inVehicle?.stolen) this.exitVehicle(true);
    if (p.stolenCar) {
      NetSync.updateDrivenCar(p.stolenCar.id, p.stolenCar.x, p.stolenCar.z, p.stolenCar.rotY, false, true);
      const trafficCar = World3D.traffic.find(car => car.id === p.stolenCar.id);
      if (trafficCar) trafficCar.mesh.visible = false;
      p.stolenCar = null;
      p.money += GAME_CONFIG.economy.vehicles.carSellRefund;
      this.saveProfile(); this.updateHUD(); this.updateVehicleButtons();
      showToast("💵 Carro robado vendido.");
    } else if (p.ownedCar) {
      if (state.inVehicle && !state.inVehicle.stolen) this.exitVehicle(true);
      p.ownedCar = null; p.garagedCar = null;
      if (World3D.myCarMesh) { World3D.scene.remove(World3D.myCarMesh); World3D.myCarMesh = null; }
      const garageCar = World3D.traffic.find(car => car.id === "garage_" + cleanUser(p.user));
      if (garageCar) { World3D.scene.remove(garageCar.mesh); World3D.traffic = World3D.traffic.filter(car => car !== garageCar); }
      p.money += GAME_CONFIG.economy.vehicles.carSellRefund;
      this.saveProfile(); this.updateHUD(); this.updateVehicleButtons();
      showToast("💵 Carro vendido.");
    } else {
      showToast("No tienes carro para vender.");
    }
  },

  enterVehicle(car) {
    if (state.player.inTank) { state.player.inTank = false; this.updateWeaponUI(); }
    state.inVehicle = car; car.parked = false; car.driver = state.player.user;
    if (!car.saved) {
      car.stolen = true;
      state.player.stolenCar = { id: car.id, color: car.color || 0xef4444, neon: false, x: car.mesh.position.x, z: car.mesh.position.z, rotY: car.mesh.rotation.y };
      NetSync.updateDrivenCar(car.id, car.mesh.position.x, car.mesh.position.z, car.mesh.rotation.y, false, false);
    }
    World3D.playerMesh.visible = false;
    this.updateVehicleButtons();
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    if (car.isTaxi && !state.taxiJob?.active) {
      TaxiSystem.startPlayerJob(car);
    } else {
      showToast("🚗 Subiste al vehículo.");
    }
  },
  exitVehicle(silent = false) {
    if (!state.inVehicle) return true;
    const car = state.inVehicle;
    if (state.taxiJob?.active) TaxiSystem.cancelPlayerJob();
    state.player.x = car.mesh.position.x + 2.6; state.player.z = car.mesh.position.z + 1.8;
    World3D.playerMesh.visible = true; World3D.playerMesh.position.set(state.player.x, 0, state.player.z);
    car.driver = null;
    if (car.saved) {
      state.player.garagedCar = { x: car.mesh.position.x, z: car.mesh.position.z, rotY: car.mesh.rotation.y, color: car.color || 0xef4444, neon: !!state.player.ownedCar?.neon };
    } else {
      car.parked = true;
      state.player.stolenCar = { id: car.id, color: car.color || 0xef4444, neon: false, x: car.mesh.position.x, z: car.mesh.position.z, rotY: car.mesh.rotation.y };
      NetSync.updateDrivenCar(car.id, car.mesh.position.x, car.mesh.position.z, car.mesh.rotation.y, true, false);
    }
    state.inVehicle = null; SoundFX.setHornHold(false);
    this.updateVehicleButtons(); this.saveProfile();
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    if (!silent) showToast("🚪 Bajaste del vehículo.");
    return true;
  },
  toggleMyCar() {
    if (!state.player.ownedCar) return showToast("Compra un carro en el taller.");
    if (state.inVehicle) return this.exitVehicle();
    if (state.player.inTank) { state.player.inTank = false; this.updateWeaponUI(); }
    if (!World3D.myCarMesh) World3D.myCarMesh = World3D.createCarMesh(state.player.ownedCar.color || 0xef4444, !!state.player.ownedCar.neon);
    World3D.myCarMesh.position.set(state.player.x, 0, state.player.z);
    World3D.myCarMesh.rotation.y = state.player.rotY - Math.PI / 2;
    if (!World3D.myCarMesh.parent) World3D.scene.add(World3D.myCarMesh);
    state.inVehicle = { id: "garage_" + cleanUser(state.player.user), mesh: World3D.myCarMesh, saved: true, color: state.player.ownedCar.color || 0xef4444 };
    World3D.playerMesh.visible = false;
    this.updateVehicleButtons(); NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
  },
  storeCurrentCar() {
    if (!state.inVehicle) return;
    const car = state.inVehicle;
    if (state.taxiJob?.active) TaxiSystem.cancelPlayerJob();
    state.player.garagedCar = { x: car.mesh.position.x, z: car.mesh.position.z, rotY: car.mesh.rotation.y, color: state.player.ownedCar?.color || car.color || 0xef4444, neon: !!state.player.ownedCar?.neon };
    state.player.ownedCar = state.player.ownedCar || { color: car.color || 0xef4444, neon: false };
    state.player.x = car.mesh.position.x + 2.6; state.player.z = car.mesh.position.z + 1.8;
    World3D.playerMesh.visible = true; World3D.playerMesh.position.set(state.player.x, 0, state.player.z);
    state.inVehicle = null; SoundFX.setHornHold(false);
    this.updateVehicleButtons(); this.saveProfile();
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    showToast("🅿️ Carro guardado en el mapa.");
  },
  updateVehicleButtons() {
    const hasCar = !!state.player.ownedCar || !!state.player.stolenCar;
    document.getElementById("btn-spawn-car").classList.toggle("hidden", !hasCar && !state.inVehicle);
    document.getElementById("btn-toggle-tank").classList.toggle("hidden", !state.player.ownedTank);
    document.getElementById("btn-honk").classList.toggle("hidden", !state.inVehicle && !state.player.inTank);
    document.getElementById("btn-store-car").classList.toggle("hidden", !state.inVehicle);
    document.getElementById("btn-exit-car").classList.toggle("hidden", !state.inVehicle);
  },

  gainXP(amount) {
    const p = state.player; p.xp += amount; state.sessionXP += amount;
    while (p.xp >= p.level * 100) { p.xp -= p.level * 100; p.level++; p.hp = getMaxHP(); showToast(`⭐ ¡Subiste a Nivel ${p.level}!`); }
    p.power = p.level * 25 + p.strength * 5 + (p.ownedTank ? 120 : 0);
  },
  recordDailyObjective(id, step = 1) {
    const p = state.player;
    p.dailyObjectives = p.dailyObjectives || { day: state.dayIndex, progress: {}, claimed: {} };
    if (p.dailyObjectives.day !== state.dayIndex) { p.dailyObjectives = { day: state.dayIndex, progress: {}, claimed: {} }; }
    p.dailyObjectives.progress[id] = (p.dailyObjectives.progress[id] || 0) + step;
  },
  triggerDeath(cause = "hospital") {
    if (state.dead) return;
    state.dead = true; state.deathCause = cause; state.respawnEndAt = Date.now() + 5000;
    if (state.taxiJob?.active) TaxiSystem.cancelPlayerJob();
    if (state.inVehicle) this.exitVehicle(true);
    state.player.inTank = false;
    state.player.armor = 0;
    if (state.tiedCow) {
      const c = state.tiedCow;
      state.tiedCow = null; c.tied = false;
      state.player.bag.cuerda = (state.player.bag.cuerda || 0) + 1;
      NetSync.pushCowState(c);
    }
    const lost = Math.round(state.player.money * 0.12);
    state.player.money = Math.max(0, state.player.money - lost);
    document.getElementById("death-title").textContent = cause === "jail" ? "🚔 ARRESTADO" : "💀 FUERA DE COMBATE";
    document.getElementById("death-msg").textContent = cause === "jail" ? `La policía te capturó. Perdiste ${fmtCOP(lost)}.` : `Perdiste ${fmtCOP(lost)} en mano. Tu bóveda sigue a salvo.`;
    document.getElementById("death-summary").textContent = `Ganado en sesión: ${fmtCOP(state.sessionEarned)} · XP: +${state.sessionXP}`;
    document.getElementById("death-screen").classList.remove("hidden");
    this.saveProfile();
  },
  respawnAfterDown() {
    if (Date.now() < (state.respawnEndAt || 0)) return;
    state.dead = false; state.player.hp = getMaxHP(); state.player.armor = 0; state.player.hunger = 80; state.player.thirst = 80; state.player.wantedUntil = 0; state.wantedCity = null;
    state.player.x = state.player.faction === "orden" ? 36 : -36; state.player.z = 0;
    World3D.playerMesh.position.set(state.player.x, 0, state.player.z);
    document.getElementById("death-screen").classList.add("hidden");
    this.updateWeaponUI(); this.updateVehicleButtons(); this.updateHUD();
  },

  openModal(title, html) { document.getElementById("modal-title").textContent = title; document.getElementById("modal-body").innerHTML = html; document.getElementById("action-modal").classList.remove("hidden"); },
  closeModal() { document.getElementById("action-modal").classList.add("hidden"); },
  openChatPrompt() { this.openModal("Chat Cercano", `<input id="chat-input-box" type="text" maxlength="90" placeholder="Escribe un mensaje..." /><button class="btn-primary" style="margin-top:8px;" onclick="Game.sendChatFromPrompt()">Enviar</button>`); },
  sendChatFromPrompt() {
    const txt = (document.getElementById("chat-input-box")?.value || "").trim(); if (!txt) return;
    state.chatBubbles[state.playerId] = { text: `💬 ${txt}`, ts: serverNow() };
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
    this.closeModal();
  },
  cycleCamera() { state.camMode = (state.camMode + 1) % 3; World3D.manualCamActive = false; World3D.camYawOffset = 0; document.getElementById("cam-label").textContent = ["N", "C", "A"][state.camMode]; },
  toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); },
  openBigMap() { PhoneUI.open("gps"); },
  saveProfile() { state.player.bag = sanitizeBag(state.player.bag); state.player.lastSeen = Date.now(); NetSync.saveUserProfile(state.player.user, state.player); },

  updateHUD() {
    const p = state.player, now = serverNow();
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-badge").classList.toggle("hidden", !(p.verified || p.level >= 10));
    document.getElementById("hud-wanted").classList.toggle("hidden", state.war.active || now >= (p.wantedUntil || 0));
    document.getElementById("hud-money").textContent = fmtCOP(p.money);
    document.getElementById("hud-level").textContent = p.level;
    const hr = Math.floor(state.dayTime * 24), mn = Math.floor((state.dayTime * 24 - hr) * 60);
    document.getElementById("hud-time").textContent = `${state.dayTime < 0.22 || state.dayTime > 0.78 ? "🌙" : "☀️"} ${String(hr).padStart(2, "0")}:${String(mn).padStart(2, "0")}`;
    document.getElementById("hud-zone").textContent = Math.abs(p.x) < 14 ? "📍 Puente" : p.x < 0 ? "📍 Pueblo" : "📍 Orden";
    document.getElementById("bar-hp").style.width = Math.max(0, Math.min(100, (p.hp / getMaxHP()) * 100)) + "%";
    document.getElementById("bar-hunger").style.width = p.hunger + "%";
    document.getElementById("bar-thirst").style.width = p.thirst + "%";
    document.getElementById("bar-energy").style.width = p.energy + "%";
    const sleepEl = document.getElementById("bar-sleep");
    const sleepVal = Math.max(0, Math.min(100, Number(p.sleep ?? 100)));
    sleepEl.style.width = sleepVal + "%";
    sleepEl.classList.toggle("low-sleep", sleepVal < 15);
    const gpsEl = document.getElementById("hud-gps-guide");
    if (state.gpsTarget) {
      const dist = Math.round(Math.hypot(state.gpsTarget.x - p.x, state.gpsTarget.z - p.z));
      gpsEl.textContent = `🧭 GPS: ${state.gpsTarget.label} (${dist} m)`;
      gpsEl.classList.remove("hidden");
    } else gpsEl.classList.add("hidden");

    const targetHud = document.getElementById("target-hud");
    if (targetHud) {
      if (state.taxiJob?.active) {
        targetHud.classList.remove("hidden");
        document.getElementById("target-name").textContent = state.taxiJob.phase === "to_pickup" ? "🟢 Recoger pasajero" : "🟢 Dejar pasajero";
        document.getElementById("target-hp-text").textContent = fmtCOP(state.taxiJob.fare);
        document.getElementById("target-hp-fill").style.width = state.taxiJob.phase === "to_pickup" ? "50%" : "100%";
      } else {
        targetHud.classList.add("hidden");
      }
    }
    this.updateWarBoard();
  },

  drawMinimap() {
    const canvas = document.getElementById("minimap-canvas"); if (!canvas) return;
    const ctx = canvas.getContext("2d"), w = canvas.width, h = canvas.height, p = state.player;
    const cx = w / 2, cy = h / 2, radius = w / 2;
    const zoom = 1.15;

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.clip();

    ctx.fillStyle = "#1e293b"; ctx.fillRect(0, 0, w, h);
    ctx.translate(cx, cy);
    ctx.rotate((p.rotY || 0) + Math.PI);
    ctx.scale(zoom, zoom);
    ctx.translate(-p.x, -p.z);

    const H = GAME_CONFIG.worldHalf;
    ctx.fillStyle = "#365314"; ctx.fillRect(-H, -H, H - 12, H * 2);
    ctx.fillStyle = "#334155"; ctx.fillRect(12, -H, H - 12, H * 2);
    ctx.fillStyle = "#0284c7"; ctx.fillRect(-12, -H, 24, H * 2);
    ctx.fillStyle = "#94a3b8"; ctx.fillRect(-14, -8.5, 28, 17);

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-157, -7.5, 314, 15);
    [-138, -92, -46, 46, 92, 138].forEach(z => {
      ctx.fillRect(-156, z - 5, 134, 10);
      ctx.fillRect(22, z - 5, 134, 10);
    });
    [-152, -110, -68, -26, 26, 68, 110, 152].forEach(x => {
      ctx.fillRect(x - 4.5, -143, 9, 286);
    });

    if (window.World3D?.mapBuildings) {
      World3D.mapBuildings.forEach(b => {
        ctx.fillStyle = b.type === "governor" ? "#eab308" : b.type === "police_station" ? "#2563eb" : b.type === "hospital" ? "#f8fafc" : b.type === "park" ? "#16a34a" : "#64748b";
        ctx.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
      });
    }

    if (state.gpsTarget) {
      const gpsCol = state.gpsTarget.isTaxi ? "#22c55e" : "#38bdf8";
      ctx.strokeStyle = gpsCol; ctx.lineWidth = 1.8; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(p.x, p.z); ctx.lineTo(state.gpsTarget.x, state.gpsTarget.z); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = gpsCol;
      ctx.beginPath(); ctx.arc(state.gpsTarget.x, state.gpsTarget.z, 3.4, 0, Math.PI * 2); ctx.fill();
    }

    Object.values(state.otherPlayers).forEach(op => {
      if (isRemoteHidden(op)) return;
      ctx.fillStyle = op.faction === "orden" ? "#60a5fa" : "#facc15";
      ctx.beginPath(); ctx.arc(op.x, op.z, 1.8, 0, Math.PI * 2); ctx.fill();
    });

    ctx.restore();

    if (state.gpsTarget) {
      const dx = state.gpsTarget.x - p.x, dz = state.gpsTarget.z - p.z, dist = Math.hypot(dx, dz);
      if (dist * zoom > radius - 8) {
        const ang = Math.atan2(dz, dx) + (p.rotY || 0) + Math.PI;
        ctx.fillStyle = state.gpsTarget.isTaxi ? "#22c55e" : "#38bdf8";
        ctx.beginPath(); ctx.arc(cx + Math.cos(ang) * (radius - 7), cy + Math.sin(ang) * (radius - 7), 3.2, 0, Math.PI * 2); ctx.fill();
      }
    }

    ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(3.5, 4); ctx.lineTo(-3.5, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
  },

  updateLabels() {
    const layer = document.getElementById("labels-layer"); if (!layer || !World3D.camera) return;
    const items = [];
    const project = (x, y, z, html, cls = "world-label") => {
      const v = new THREE.Vector3(x, y, z).project(World3D.camera);
      if (v.z > 1) return;
      const sx = (v.x * 0.5 + 0.5) * window.innerWidth, sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
      if (sx < -80 || sx > window.innerWidth + 80 || sy < -40 || sy > window.innerHeight + 40) return;
      items.push({ sx, sy, html, cls });
    };
    const now = serverNow();
    Object.entries(state.otherPlayers).forEach(([id, op]) => {
      if (isRemoteHidden(op, now)) return;
      const b = state.chatBubbles[id];
      if (b && now - b.ts < 8000) project(op.x, 4.1, op.z, escapeHTML(b.text), "chat-bubble");
      project(op.x, 3.5, op.z, `${op.faction === "orden" ? "🔵" : "🟡"} ${escapeHTML(op.name)}${op.verified ? " ✓" : ""}`, "name-tag");
    });
    const myBubble = state.chatBubbles[state.playerId];
    if (myBubble && now - myBubble.ts < 8000) project(state.player.x, 4.1, state.player.z, escapeHTML(myBubble.text), "chat-bubble");
    state.floatingTexts = state.floatingTexts.filter(ft => {
      ft.life -= 0.016; ft.y += 0.025;
      if (ft.life > 0) project(ft.x, ft.y, ft.z, escapeHTML(ft.text), "world-label " + ft.cls);
      return ft.life > 0;
    });
    layer.innerHTML = items.map(it => `<div class="${it.cls}" style="transform:translate(${Math.round(it.sx)}px,${Math.round(it.sy)}px) translate(-50%,-100%)">${it.html}</div>`).join("");
  },

  loop(now) {
    if (!state.started) return;
    const dt = Math.min(0.05, (now - this.lastTime) / 1000 || 0.016);
    this.lastTime = now;
    const p = state.player;
    const yaw = World3D.camYawOffset || 0;

    if (!state.dead && !state.busyAction) {
      const forward = (this.keys["w"] || this.keys["arrowup"] ? 1 : 0) - (this.keys["s"] || this.keys["arrowdown"] ? 1 : 0) - joy.y;
      const right = (this.keys["d"] || this.keys["arrowright"] ? 1 : 0) - (this.keys["a"] || this.keys["arrowleft"] ? 1 : 0) + joy.x;
      const move = this.computeCameraRelativeMove(forward, right, yaw);
      const speedBoost = state.energyBoostUntil > serverNow() ? GAME_CONFIG.economy.energyDrink.boostSpeedMult : 1;

      if (move.mag > 0) {
        if (state.inVehicle) {
          const car = state.inVehicle;
          const spd = GAME_CONFIG.carSpeed * speedBoost * move.mag;
          const nx = car.mesh.position.x + move.dirX * spd * dt;
          const nz = car.mesh.position.z + move.dirZ * spd * dt;
          if (World3D.canMoveTo(nx, nz, 1.8)) {
            car.mesh.position.set(nx, 0, nz);
            car.mesh.rotation.y = move.angle - Math.PI / 2;
            p.x = nx; p.z = nz; p.rotY = move.angle;
          }
        } else {
          const spd = (p.inTank ? GAME_CONFIG.tankSpeed : (state.sprinting && p.energy > 5 ? GAME_CONFIG.sprintSpeed : GAME_CONFIG.walkSpeed)) * speedBoost * move.mag;
          if (state.sprinting && !p.inTank) p.energy = Math.max(0, p.energy - dt * 12);
          const nx = p.x + move.dirX * spd * dt;
          const nz = p.z + move.dirZ * spd * dt;
          if (World3D.canMoveTo(nx, nz, p.inTank ? 2.1 : 0.8)) {
            p.x = nx; p.z = nz; p.rotY = move.angle;
          }
          if (p.inTank && World3D.myTankMesh) {
            World3D.myTankMesh.position.set(p.x, 0, p.z);
            World3D.myTankMesh.rotation.y = p.rotY - Math.PI / 2;
          } else {
            World3D.playerMesh.position.set(p.x, 0, p.z);
            World3D.playerMesh.rotation.y = p.rotY;
          }
        }
      }
    }

    state.attackAnimTime = Math.max(0, state.attackAnimTime - dt);
    World3D.playerMesh.visible = !state.inVehicle && !p.inTank;
    World3D.setHumanoidOpacity(World3D.playerMesh, serverNow() < (p.hiddenUntil || 0) ? 0.35 : 1.0);
    if (World3D.myTankMesh) World3D.myTankMesh.visible = !!p.inTank;
    World3D.animateHumanoid(World3D.playerMesh, magFromJoyAndKeys(this.keys, joy) * 8, dt, state.busyAction?.type || null, state.radioOn && (p.bag.parlante || 0) > 0, state.attackAnimTime > 0 ? 1 : 0, state.attackMode);
    World3D.interpolateOtherPlayers(dt);

    const camDist = state.camMode === 1 ? 7.5 : state.camMode === 2 ? 22 : 12.5;
    const camH = state.camMode === 1 ? 3.8 : state.camMode === 2 ? 15 : 6.6;
    const shakeX = state.shakeTime > 0 ? (Math.random() - 0.5) * 0.6 : 0;
    const shakeY = state.shakeTime > 0 ? (Math.random() - 0.5) * 0.6 : 0;
    state.shakeTime = Math.max(0, state.shakeTime - dt);
    World3D.camera.position.set(p.x - Math.sin(yaw) * camDist + shakeX, camH + shakeY, p.z - Math.cos(yaw) * camDist);
    World3D.camera.lookAt(p.x, 1.8, p.z);

    this.updateWorld(dt);
    World3D.tracers = World3D.tracers.filter(tr => { tr.life -= dt; if (tr.life <= 0) { World3D.scene.remove(tr.mesh); return false; } return true; });
    World3D.renderer.render(World3D.scene, World3D.camera);
    this.updateLabels();

    this.netAccum += dt * 1000; this.hostAccum += dt * 1000; this.hudAccum += dt * 1000; this.saveAccum += dt * 1000; this.eventAccum += dt * 1000;
    if (this.netAccum >= GAME_CONFIG.netPlayerMs) { this.netAccum = 0; NetSync.updateMyPosition(p.x, p.z, p.rotY); }
    if (this.hostAccum >= GAME_CONFIG.netHostMs) { this.hostAccum = 0; NetSync.ensureHostClaim(); if (state.isHost) NetSync.pushEntities(); }
    if (this.hudAccum >= 250) { this.hudAccum = 0; this.checkNearbyTarget(); this.updateHUD(); this.drawMinimap(); }
    if (this.saveAccum >= 12000) { this.saveAccum = 0; this.saveProfile(); }
    if (this.eventAccum >= 120000) { this.eventAccum = 0; NetSync.spawnWorldEvent(); }
    requestAnimationFrame(t => this.loop(t));
  }
};

function magFromJoyAndKeys(keys, j) {
  const f = (keys["w"] || keys["arrowup"] ? 1 : 0) - (keys["s"] || keys["arrowdown"] ? 1 : 0) - j.y;
  const s = (keys["d"] || keys["arrowright"] ? 1 : 0) - (keys["a"] || keys["arrowleft"] ? 1 : 0) + j.x;
  return Math.min(1, Math.hypot(f, s));
}

const PhoneUI = {
  tab: "social",
  open(tab = null) {
    if (tab) this.tab = tab;
    document.getElementById("phone-modal").classList.remove("hidden");
    this.syncTabButtons();
    this.render();
  },
  close() { document.getElementById("phone-modal").classList.add("hidden"); },
  syncTabButtons() {
    document.querySelectorAll(".phone-tab").forEach(b => b.classList.toggle("active", b.dataset.tab === this.tab));
  },
  switchTab(tab) { this.tab = tab; this.syncTabButtons(); this.render(); },
  drawBigMap() {
    const canvas = document.getElementById("gps-big-map");
    if (!canvas) return;
    const ctx = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
    const H = GAME_CONFIG.worldHalf, scale = w / (H * 2);
    const toX = x => (x + H) * scale, toY = z => (z + H) * scale;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#365314"; ctx.fillRect(0, 0, w / 2, h);
    ctx.fillStyle = "#334155"; ctx.fillRect(w / 2, 0, w / 2, h);
    ctx.fillStyle = "#0284c7"; ctx.fillRect(toX(-12), 0, 24 * scale, h);
    ctx.fillStyle = "#94a3b8"; ctx.fillRect(toX(-14), toY(-8.5), 28 * scale, 17 * scale);

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(toX(-157), toY(-7.5), 314 * scale, 15 * scale);
    [-138, -92, -46, 46, 92, 138].forEach(z => {
      ctx.fillRect(toX(-156), toY(z - 5), 134 * scale, 10 * scale);
      ctx.fillRect(toX(22), toY(z - 5), 134 * scale, 10 * scale);
    });
    [-152, -110, -68, -26, 26, 68, 110, 152].forEach(x => {
      ctx.fillRect(toX(x - 4.5), toY(-143), 9 * scale, 286 * scale);
    });

    const p = state.player;
    if (state.gpsTarget) {
      const gpsCol = state.gpsTarget.isTaxi ? "#22c55e" : "#38bdf8";
      ctx.strokeStyle = gpsCol; ctx.lineWidth = 1.6; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(toX(p.x), toY(p.z)); ctx.lineTo(toX(state.gpsTarget.x), toY(state.gpsTarget.z)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = gpsCol; ctx.beginPath(); ctx.arc(toX(state.gpsTarget.x), toY(state.gpsTarget.z), 3.6, 0, Math.PI * 2); ctx.fill();
    }

    Object.values(state.otherPlayers).forEach(op => {
      if (isRemoteHidden(op)) return;
      ctx.fillStyle = op.faction === "orden" ? "#60a5fa" : "#facc15";
      ctx.beginPath(); ctx.arc(toX(op.x), toY(op.z), 2.0, 0, Math.PI * 2); ctx.fill();
    });

    ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(toX(p.x), toY(p.z), 2.8, 0, Math.PI * 2); ctx.fill();
  },
  handleMapClick(e) {
    const canvas = document.getElementById("gps-big-map"); if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width, rz = (e.clientY - rect.top) / rect.height;
    const H = GAME_CONFIG.worldHalf;
    const x = Math.round(rx * H * 2 - H), z = Math.round(rz * H * 2 - H);
    const curb = snapToCurb(x, z);
    state.gpsTarget = { label: `Orilla (${curb.x},${curb.z})`, x: curb.x, z: curb.z };
    Game.updateHUD(); this.drawBigMap(); showToast(`🧭 GPS fijado en la orilla (${curb.x},${curb.z}).`);
  },
  render() {
    const el = document.getElementById("phone-content"), p = state.player;
    if (this.tab === "social") {
      el.innerHTML = `<textarea id="post-text" rows="2" maxlength="180" placeholder="Publica en el muro..."></textarea><button class="btn-primary" onclick="PhoneUI.publish()">Publicar</button><div class="posts-list">${state.socialPosts.map(post => `<div class="post"><b>${escapeHTML(post.author)}</b> <small>(${escapeHTML(post.faction || "libre")})</small><div>${escapeHTML(post.text)}</div>${post.author === p.name ? `<button onclick="NetSync.deletePost('${escapeHTML(post.id)}')">Eliminar</button>` : ""}</div>`).join("")}</div>`;
    } else if (this.tab === "gps") {
      el.innerHTML = `<canvas id="gps-big-map" class="gps-map-canvas" width="300" height="300" onclick="PhoneUI.handleMapClick(event)"></canvas><div class="modal-list"><button onclick="state.gpsTarget=null;TaxiSystem.cancelPlayerJob();Game.updateHUD();PhoneUI.render();">❌ Limpiar GPS / Taxi</button>${TAXI_DESTINATIONS.map(d => `<button onclick="state.gpsTarget={label:'${d.label}',x:${d.x},z:${d.z}};Game.updateHUD();PhoneUI.render();">📍 ${d.label} (${Math.round(Math.hypot(d.x - p.x, d.z - p.z))} m)</button>`).join("")}</div>`;
      this.drawBigMap();
    } else if (this.tab === "objectives") {
      const taxiBtn = state.inVehicle?.isTaxi
        ? `<button onclick="TaxiSystem.startPlayerJob(state.inVehicle);PhoneUI.close();">🚕 Iniciar carrera de taxi (círculo verde)</button>`
        : `<button onclick="showToast('Súbete a un taxi amarillo para iniciar carreras.');">🚕 Taxi: sube a un taxi amarillo</button>`;
      const list = SHORT_MISSIONS.map(m => `<button onclick="state.activeMission={...${JSON.stringify(m)}};state.gpsTarget={label:m.label,x:m.destX,z:m.destZ,isMission:true};showToast('🎯 Misión activada');PhoneUI.close();">${m.emoji} ${m.label} (+${fmtCOP(m.rewardMoney)})</button>`).join("");
      el.innerHTML = `<div class="modal-list">${taxiBtn}${list}</div>`;
    } else if (this.tab === "contacts") {
      const peers = Object.values(state.otherPlayers).map(op => op.user).filter((v, i, a) => v && v !== p.user && a.indexOf(v) === i);
      const msgs = state.privateMessages.map(m => `<div class="post"><b>@${escapeHTML(m.from)}</b>: ${escapeHTML(m.text)}</div>`).join("");
      el.innerHTML = `<select id="chat-peer" onchange="NetSync.openPrivateChat(this.value)"><option value="">Selecciona jugador...</option>${peers.map(u => `<option value="${escapeHTML(u)}" ${state.activeChatPeer === u ? "selected" : ""}>@${escapeHTML(u)}</option>`).join("")}</select><div class="posts-list">${msgs}</div><input id="dm-input" type="text" maxlength="120" placeholder="Mensaje privado..." /><button class="btn-primary" onclick="PhoneUI.sendDM()">Enviar</button>`;
    } else if (this.tab === "bag") {
      const labels = {
        pan: "🥖 Pan", agua: "💧 Agua", botiquin: "🩺 Botiquín",
        pescado: "🐟 Pescado", cosecha: "🌾 Cosecha", leche: "🥛 Leche",
        balde: "🪣 Balde vacío", baldeAgua: "🪣 Balde con agua", cuerda: "🪢 Cuerda",
        linterna: "🔦 Linterna", parlante: "🔊 Parlante", cuchillo: "🔪 Cuchillo",
        pistola: "🔫 Pistola", municionPesada: "📦 Munición", antorcha: "🔥 Antorcha",
        explosivo: "💣 Explosivo", chaleco: "🦺 Chaleco antibalas", kitReparacion: "🔧 Kit reparación",
        hueso: "🦴 Hueso"
      };
      const radioBar = `<div class="bag-item"><div class="bag-item-info">📻 ${RADIO_STATIONS[state.radioStation].name}<small>${state.radioOn ? "Transmitiendo" : "Apagada"}</small></div><button class="bag-use-btn" onclick="Game.cycleRadioStation()">Cambiar</button></div>`;
      const rows = Object.entries(p.bag || {}).filter(([, c]) => c > 0).map(([k, c]) => `<div class="bag-item"><div class="bag-item-info">${labels[k] || k}<small>Cantidad: ${c}</small></div><button class="bag-use-btn" onclick="Game.useItem('${k}')">Usar</button></div>`).join("");
      el.innerHTML = radioBar + (rows || `<div class="stat-box">Bolsa vacía.</div>`);
    } else if (this.tab === "bank") {
      el.innerHTML = `<div class="stat-box">Efectivo: <strong>${fmtCOP(p.money)}</strong> · Fondos ${p.faction.toUpperCase()}: <strong>${fmtCOP(state.govFunds[p.faction] || 0)}</strong></div><input id="tr-to" type="text" placeholder="Usuario destino (ej. miguel_zules)" /><input id="tr-amt" type="number" min="1000" step="1000" placeholder="Monto COP" /><button class="btn-primary" onclick="PhoneUI.transfer()">Enviar transferencia</button>`;
    } else {
      el.innerHTML = `<div class="stat-box"><b>${escapeHTML(p.name)}</b> (@${escapeHTML(p.user)}) · Bando: ${p.faction.toUpperCase()}<br>Nivel ${p.level} · Fuerza ${p.strength} · Poder ${p.power}<br>HP ${Math.round(p.hp)}/${getMaxHP()} · Escudo ${Math.round(p.armor || 0)}/100 · Sueño ${Math.round(p.sleep ?? 100)}% · Dinero ${fmtCOP(p.money)}</div>`;
    }
  },
  publish() {
    const inp = document.getElementById("post-text"), text = (inp?.value || "").trim(); if (!text) return;
    NetSync.publishPost({ author: state.player.name, faction: state.player.faction, type: "post", scope: "global", text });
    inp.value = "";
  },
  sendDM() {
    const peer = document.getElementById("chat-peer")?.value || state.activeChatPeer, inp = document.getElementById("dm-input"), text = (inp?.value || "").trim();
    if (!peer || !text) return showToast("Selecciona un jugador y escribe un mensaje.");
    NetSync.sendPrivateMsg(peer, text); inp.value = "";
  },
  async transfer() {
    const to = cleanUser(document.getElementById("tr-to")?.value || ""), amt = Math.round(Number(document.getElementById("tr-amt")?.value || 0));
    if (!to || amt < 1000 || state.player.money < amt) return showToast("Datos inválidos o saldo insuficiente.");
    try {
      if (!(await NetSync.userExists(to))) return showToast("Ese usuario no existe.");
      state.player.money -= amt;
      await NetSync.sendTransfer(to, amt);
      Game.saveProfile(); Game.updateHUD(); showToast(`💸 Enviaste ${fmtCOP(amt)} a @${to}.`); this.render();
    } catch (err) {
      console.error("No se pudo enviar la transferencia:", err);
      showToast("Error al transferir. Revisa tu conexión.");
    }
  }
};

window.addEventListener("DOMContentLoaded", () => {
  const savedUser = localStorage.getItem("db_session_user");
  if (savedUser) document.getElementById("auth-user").value = savedUser;
  if (typeof RADIO_STATIONS !== "undefined") {
    state.radioStation = Math.min(state.radioStation, RADIO_STATIONS.length - 1);
  }
});
