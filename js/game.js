const Game = {
  lastSave: 0, lastNet: 0, lastEntityNet: 0,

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
    const isGun = w === "pistola", isKnife = w === "cuchillo";
    const range = isGun ? 28 : isKnife ? 4.8 : 3.8;
    const dmg = isGun ? 32 : isKnife ? (15 + Math.floor(state.player.strength * 0.8)) : (8 + Math.floor(state.player.strength * 0.4));

    if (isGun) { SoundFX.shot(); World3D.spawnTracer(state.player.x, state.player.z, state.player.rotY); World3D.alertNearbyNPCs(state.player.x, state.player.z); }
    else SoundFX.hit();

    let hitSomething = false;
    Object.values(state.otherPlayers).forEach(op => {
      if (Math.hypot(op.x - state.player.x, op.z - state.player.z) <= range) {
        NetSync.sendCombatHit(op.user, dmg, w); hitSomething = true;
        showToast(`🎯 Impactaste a @${op.user} (-${dmg} HP)`);
      }
    });

    World3D.policeBots.forEach(pb => {
      if (!pb.dead && Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) <= range) {
        pb.hp -= dmg; hitSomething = true; state.player.wantedUntil = Date.now() + 40000;
        World3D.alertNearbyNPCs(state.player.x, state.player.z);
        if (pb.hp <= 0) { pb.dead = true; pb.respawnAt = Date.now() + 8000; pb.mesh.visible = false; state.player.money += 4000; showToast("👮 Policía eliminado (+$4.000)"); }
        else showToast(`🎯 Policía -${dmg} HP (${pb.hp}/220)`);
      }
    });

    World3D.armyBots.forEach(ab => {
      if (!ab.dead && ab.faction !== state.player.faction && Math.hypot(ab.mesh.position.x - state.player.x, ab.mesh.position.z - state.player.z) <= range) {
        ab.hp -= dmg; hitSomething = true;
        if (ab.hp <= 0) { ab.dead = true; ab.respawnAt = Date.now() + 12000; ab.mesh.visible = false; state.player.money += 4500; showToast("🪖 Soldado derrotado (+$4.500)"); }
        else showToast(`🪖 Soldado -${dmg} HP (${ab.hp}/260)`);
      }
    });

    World3D.policeCars.forEach(pc => {
      if (!pc.dead && Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z) <= range + 1.5) {
        pc.hp -= dmg; hitSomething = true; state.player.wantedUntil = Date.now() + 45000;
        if (pc.hp <= 0) { pc.dead = true; pc.respawnAt = Date.now() + 12000; pc.mesh.visible = false; state.player.money += 7500; showToast("🚓 ¡Patrulla destruida! (+$7.500)"); }
        else showToast(`🚓 Patrulla -${dmg} HP (${pc.hp}/350)`);
      }
    });

    World3D.bulls.forEach(b => {
      if (!b.dead && Math.hypot(b.mesh.position.x - state.player.x, b.mesh.position.z - state.player.z) <= range) {
        b.hp -= dmg; hitSomething = true; state.bullsAngryUntil = Date.now() + 25000;
        if (b.hp <= 0) { b.dead = true; b.respawnAt = Date.now() + 15000; b.mesh.visible = false; state.player.money += 3500; showToast("🐂 Toro derrotado (+$3.500)"); }
        else showToast(`🐂 ¡Toro enfurecido! -${dmg} HP (${b.hp}/90)`);
      }
    });

    World3D.npcs.forEach(n => {
      if (!n.dead && Math.hypot(n.mesh.position.x - state.player.x, n.mesh.position.z - state.player.z) <= range) {
        n.hp -= dmg; hitSomething = true; World3D.alertNearbyNPCs(state.player.x, state.player.z);
        if (n.hp <= 0) { n.dead = true; n.respawnAt = Date.now() + 8000; n.mesh.visible = false; state.player.money += 1500; showToast("💥 Peatón eliminado (+$1.500)"); }
        else showToast(`🎯 Peatón -${dmg} HP (${n.hp}/60)`);
      }
    });

    if (!hitSomething) showToast(isGun ? "🔫 Disparo al aire" : isKnife ? "🔪 Tajo al aire" : "👊 Golpe al aire");
  },

  registerPoliceHit(dmg, msg) {
    const now = Date.now();
    if (now - (state.lastCopHitAt || 0) > 30000) state.copHits = 0;
    state.lastCopHitAt = now;
    state.copHits = (state.copHits || 0) + 1;
    state.player.hp = Math.max(0, state.player.hp - dmg);
    state.shakeTime = 0.22; SoundFX.hit();
    showToast(`${msg} (Golpe ${state.copHits}/8)`);
    if (state.copHits >= 8 || state.player.hp <= 0) this.triggerDeath("jail");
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
        clearInterval(timer); state.miniGame = null; this.closeModal();
        if (pos >= greenStart && pos <= greenEnd) onWin(); else if (onLose) onLose();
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
      if (state.player.level === 10) { state.player.verified = true; showToast("👑 ¡Nivel 10 Patrón: Verificado ✓, +35% Pagos y Policía!"); }
    }
  },

  cycleCamera() {
    state.camMode = (state.camMode + 1) % 3;
    document.getElementById("cam-label").textContent = ["N", "A", "C"][state.camMode];
  },

  openChatPrompt() {
    const txt = prompt("Mensaje sobre tu cabeza (visible para todos):");
    if (!txt) return;
    state.chatBubbles[state.playerId] = { text: txt.slice(0, 60), ts: Date.now() };
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY);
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

  sellStolenOrOwnedCar() {
    if (!state.inVehicle && !state.player.ownedCar && state.player.garagedCars.length === 0) {
      return showToast("No tienes ningún carro para vender.");
    }
    const payout = state.inVehicle?.owned ? 22000 : 12000;
    if (state.inVehicle && !state.inVehicle.owned) {
      World3D.scene.remove(state.inVehicle.mesh);
      state.inVehicle = null;
    } else {
      state.player.ownedCar = null;
      state.player.garagedCars = [];
      state.inVehicle = null;
      if (state.myCarMesh) { World3D.scene.remove(state.myCarMesh); state.myCarMesh = null; }
      document.getElementById("btn-spawn-car").classList.add("hidden");
    }
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
    state.player.money += payout;
    SoundFX.coin(); showToast(`💸 Vendiste el carro por ${fmtCOP(payout)}`);
    this.saveProfile(); this.updateHUD(); this.closeModal();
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
    SoundFX.coin(); showToast("✨ ¡Mejora aplicada a tu carro!");
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },

  storeCurrentCar() {
    if (!state.inVehicle) return;
    const saved = { x: Number(state.player.x.toFixed(2)), z: Number(state.player.z.toFixed(2)), rotY: Number(state.player.rotY.toFixed(2)), color: state.inVehicle.color || 0xef4444, neon: !!state.player.ownedCar?.neon };
    state.player.garagedCars = [saved];
    state.inVehicle.parked = true; state.inVehicle = null;
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
    document.getElementById("btn-spawn-car").classList.remove("hidden");
    this.saveProfile(); showToast("🅿️ Carro guardado (máx. 1)");
  },

  exitVehicle() {
    if (!state.inVehicle) return;
    state.inVehicle.parked = true; state.inVehicle = null;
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
    state.dead = true; state.deathCause = cause; state.copHits = 0; state.lastCopHitAt = 0;
    if (cause === "jail") {
      const lost = Math.round(state.player.money * 0.10);
      state.player.money = Math.max(0, state.player.money - lost);
      const hadWeapons = (state.player.bag.cuchillo || 0) > 0 || (state.player.bag.pistola || 0) > 0;
      state.player.bag.cuchillo = 0; state.player.bag.pistola = 0; state.player.equippedWeapon = null;
      this.updateWeaponButton();
      document.getElementById("death-title").textContent = "🚔 CAPTURADO POR LA POLICÍA";
      document.getElementById("death-summary").textContent = `Te capturaron tras 8 golpes. Perdiste ${fmtCOP(lost)} (10%)${hadWeapons ? " y todas tus armas" : ""}.`;
      document.getElementById("death-btn").textContent = "🚔 Salir de la Estación de Policía";
    } else {
      const lost = Math.round(state.player.money * 0.15);
      state.player.money = Math.max(0, state.player.money - lost);
      document.getElementById("death-title").textContent = "💀 CAÍSTE INCONSCIENTE";
      document.getElementById("death-summary").textContent = `Perdiste ${fmtCOP(lost)} al ser derrotado.`;
      document.getElementById("death-btn").textContent = "🏥 Reaparecer en el Hospital";
    }
    document.getElementById("death-screen").classList.remove("hidden");
    this.saveProfile();
  },

  respawnAfterDown() {
    state.dead = false; state.copHits = 0; state.lastCopHitAt = 0;
    state.player.hp = getMaxHP(); state.player.hunger = 60; state.player.thirst = 60; state.player.energy = 50;
    state.player.wantedUntil = 0;
    if (state.deathCause === "jail") { state.player.x = state.player.faction === "pueblo" ? -96 : 96; state.player.z = -10; }
    else { state.player.x = state.player.faction === "pueblo" ? -76 : 76; state.player.z = 11; }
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
      showToast("🎣 Alquilaste vara x5 ($500)");
      this.updateHUD();
    }
    state.player.rodUses--;
    this.runTimedAction("fish", "🎣 Lanzando caña", 2000, () => {
      this.openTimingMiniGame({
        title: "🎣 ¡Picó un pez!",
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
    });
  },

  startFarming() {
    if (state.busyAction) return;
    const ms = Math.max(3000, 5000 - Math.max(0, state.player.strength - 10) * 80);
    this.runTimedAction("farm", "🌾 Cosechando cultivo", ms, () => {
      state.player.bag.cosecha = (state.player.bag.cosecha || 0) + 1;
      const pay = Math.round(2500 * getPayMultiplier());
      state.player.money += pay; this.addXP(30); SoundFX.coin();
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
      if ((state.player.bag.hueso || 0) <= 0) return showToast("🦴 Necesitas un Hueso de la tienda.");
      state.player.bag.hueso--; state.player.hasDog = true; t.ref.tamed = true; t.ref.mesh.visible = false;
      World3D.spawnPetDog(); SoundFX.bark();
      showToast("🐕 ¡Domaste al perro callejero!"); this.saveProfile(); this.updateHUD();
    } else if (t.type === "cow") {
      if ((state.player.bag.balde || 0) <= 0) return showToast("🪣 Compra un Balde en la Ferretería.");
      this.runTimedAction("work", "🐄 Ordeñando vaca", 3500, () => {
        state.player.bag.leche = (state.player.bag.leche || 0) + 1;
        state.bullsAngryUntil = Date.now() + 25000; this.addXP(20); SoundFX.alert();
        showToast("🥛 ¡Ordeñaste +1 Leche! ¡Toros enfurecidos!"); this.saveProfile(); this.updateHUD();
      });
    } else if (t.type === "finca_info") {
      showToast("🏡 Finca pública: ordeña las vacas con un Balde.");
    } else if (t.type === "event_crate" && state.worldEvent) {
      NetSync.claimWorldEvent((reward) => {
        state.player.money += reward; state.player.wantedUntil = Date.now() + 30000;
        this.addXP(80); SoundFX.coin();
        NetSync.publishPost({ author: "Sistema", faction: state.player.faction, type: "alert", scope: "global", text: `💰 ¡${state.player.name} abrió el Camión Blindado y se llevó ${fmtCOP(reward)}!` });
        showToast(`💰 ¡Reclamaste ${fmtCOP(reward)}!`);
        this.saveProfile(); this.updateHUD();
      });
    } else if (t.type === "mission") {
      this.runTimedAction("work", "📦 Entregando paquete", 4000, () => {
        const pay = state.activeMission.reward;
        state.player.money += pay; state.player.wantedUntil = Date.now() + (state.player.level >= 8 ? 25000 : 40000);
        state.activeMission = null; World3D.setMissionMarker(null, null);
        document.getElementById("hud-mission").classList.add("hidden");
        this.addXP(65); SoundFX.alert(); showToast(`✅ Entrega lista: +${fmtCOP(pay)} (¡BUSCADO!)`);
        this.saveProfile(); this.updateHUD();
      });
    } else if (t.type === "governor") {
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🛡️ Guardia / Ejército</strong><small>Refuerza el puente</small></div><button class="action-btn" onclick="NetSync.publishPost({author:'${t.label}',faction:state.player.faction,type:'alert',scope:'global',text:'⚔️ ¡La gobernación activó la guardia!'});showToast('Guardia alertada');Game.closeModal();">Activar</button></div>
        <div class="action-item"><div><strong>📜 Indulto de Ciudad</strong><small>Limpia BUSCADO ($5.000)</small></div><button class="action-btn" onclick="if(state.player.money>=5000){state.player.money-=5000;state.player.wantedUntil=0;state.copHits=0;showToast('✅ Estado BUSCADO limpiado');Game.updateHUD();Game.closeModal();}else showToast('Necesitas $5.000');">Pagar</button></div>
      `);
    } else if (t.type === "fishing") this.startFishing();
    else if (t.type === "farm") this.startFarming();
    else if (t.type === "hardware") {
      const disc = getDiscountMultiplier();
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🪣 Balde</strong><small>${fmtCOP(3500 * disc)}</small></div><button class="action-btn" onclick="Game.buyItem('balde',${Math.round(3500 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🧰 Ganzúa</strong><small>${fmtCOP(9000 * disc)}</small></div><button class="action-btn" onclick="Game.buyItem('ganzua',${Math.round(9000 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🪢 Cuerda</strong><small>${fmtCOP(2500 * disc)}</small></div><button class="action-btn" onclick="Game.buyItem('cuerda',${Math.round(2500 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🔦 Linterna</strong><small>${fmtCOP(4500 * disc)}</small></div><button class="action-btn" onclick="Game.buyItem('linterna',${Math.round(4500 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🔨 Martillo</strong><small>${fmtCOP(6000 * disc)}</small></div><button class="action-btn" onclick="Game.buyItem('martillo',${Math.round(6000 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🔩 Clavos</strong><small>${fmtCOP(1500 * disc)}</small></div><button class="action-btn" onclick="Game.buyItem('clavos',${Math.round(1500 * disc)})">Comprar</button></div>
      `);
    } else if (t.type === "shop") {
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🍞 Pan</strong><small>$2.000 (+40 Hambre)</small></div><div class="btn-group"><button class="action-btn" onclick="Game.buyAndEat('pan',2000)">Comer</button><button class="action-btn" onclick="Game.buyItem('pan',2000)">Bolsa</button></div></div>
        <div class="action-item"><div><strong>💧 Agua</strong><small>$1.500 (+50 Sed)</small></div><div class="btn-group"><button class="action-btn" onclick="Game.buyAndEat('agua',1500)">Beber</button><button class="action-btn" onclick="Game.buyItem('agua',1500)">Bolsa</button></div></div>
        <div class="action-item"><div><strong>🦴 Hueso</strong><small>$2.500</small></div><button class="action-btn" onclick="Game.buyItem('hueso',2500)">Comprar</button></div>
        <div class="action-item"><div><strong>🩹 Botiquín</strong><small>$8.000</small></div><button class="action-btn" onclick="Game.buyItem('botiquin',8000)">Comprar</button></div>
        <div class="action-item"><div><strong>🥛 Vender Leche</strong><small>+$3.800</small></div><button class="action-btn" onclick="Game.sellItem('leche',3800)">Vender</button></div>
        <div class="action-item"><div><strong>🐟 Vender Pescado</strong><small>+$4.000</small></div><button class="action-btn" onclick="Game.sellItem('pescado',4000)">Vender</button></div>
        <div class="action-item"><div><strong>🌾 Vender Cosecha</strong><small>+$3.500</small></div><button class="action-btn" onclick="Game.sellItem('cosecha',3500)">Vender</button></div>
      `);
    } else if (t.type === "workshop") {
      const disc = getDiscountMultiplier();
      this.openModal(t.label, `
        <div class="action-item"><div><strong>🚗 Sedán Urbano (máx. 1)</strong><small>${fmtCOP(45000 * disc)}</small></div><button class="action-btn" onclick="Game.buyCar(${Math.round(45000 * disc)}, 0x22c55e)">Comprar</button></div>
        <div class="action-item"><div><strong>🏎️ Deportivo (máx. 1)</strong><small>${fmtCOP(95000 * disc)}</small></div><button class="action-btn" onclick="Game.buyCar(${Math.round(95000 * disc)}, 0xf97316)">Comprar</button></div>
        <div class="action-item"><div><strong>💸 Vender Carro</strong><small>Vende tu carro propio o robado</small></div><button class="action-btn dark" onclick="Game.sellStolenOrOwnedCar()">Vender</button></div>
        ${state.player.ownedCar ? `
          <div class="action-item"><div><strong>💡 Luz Neón</strong><small>${fmtCOP(12000 * disc)}</small></div><button class="action-btn" onclick="Game.upgradeMyCar('neon',${Math.round(12000 * disc)})">Poner/Quitar</button></div>
          <div class="action-item"><div><strong>🎨 Pintura</strong><small>${fmtCOP(5000 * disc)}</small></div><button class="action-btn" onclick="Game.upgradeMyCar('color',${Math.round(5000 * disc)})">Pintar</button></div>
          <div class="action-item"><div><strong>⚙️ Motor +Velocidad</strong><small>${fmtCOP(18000 * disc)}</small></div><button class="action-btn" onclick="Game.upgradeMyCar('engine',${Math.round(18000 * disc)})">Mejorar</button></div>
        ` : ""}
      `);
    } else if (t.type === "illegal") {
      if (state.player.level < 6) return showToast("🔒 Requiere Nivel 6.");
      const disc = getDiscountMultiplier();
      this.openModal("🕶️ Lugar Clandestino (Nv 6+)", `
        <div class="action-item"><div><strong>🔪 Cuchillo</strong><small>${fmtCOP(12000 * disc)}</small></div><button class="action-btn dark" onclick="Game.buyWeapon('cuchillo',${Math.round(12000 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>🔫 Pistola</strong><small>${fmtCOP(28000 * disc)}</small></div><button class="action-btn dark" onclick="Game.buyWeapon('pistola',${Math.round(28000 * disc)})">Comprar</button></div>
        <div class="action-item"><div><strong>📦 Misión Ilícita</strong><small>+$${Math.round(18000 * getPayMultiplier()).toLocaleString("es-CO")}</small></div><button class="action-btn dark" onclick="Game.startIllegalMission()">Aceptar</button></div>
      `);
    } else if (t.type === "house") {
      const h = state.houses[t.id] || { progress: t.kind === "bot_work" ? 10 : 0, owner: null, residents: [] };
      const residents = h.residents || [];
      const isMine = h.owner === state.player.user;
      const isGuest = residents.includes(state.player.user);
      const myHouseId = getMyHouseId();

      if (t.kind === "bot_work" && h.progress < 100 && !h.owner) {
        this.openModal(t.label, `
          <div class="action-item"><div><strong>Obra del Bot: ${h.progress}%</strong><small>Trabaja cargando costal</small></div></div>
          <button class="btn-primary" onclick="Game.workHouse('${t.id}')">🧱 Trabajar (+${fmtCOP(5500 * getPayMultiplier())})</button>
        `);
      } else if (!h.owner) {
        if (myHouseId) {
          this.openModal(t.label, `<p style="font-size:13px;color:#cbd5e1;">Ya tienes una casa (${myHouseId}). Véndela al Estado desde tu casa si quieres cambiar de ubicación.</p>`);
        } else {
          this.openModal(t.label, `
            <div class="action-item"><div><strong>${h.progress >= 100 ? "Casa Terminada" : "Lote Vacío"}</strong><small>${fmtCOP(t.price)}</small></div></div>
            <button class="btn-primary" onclick="Game.buyProperty('${t.id}', ${t.price})">💰 Comprar</button>
          `);
        }
      } else if (h.progress < 100 && isMine) {
        this.openModal("Mi Terreno + Garaje", `
          <button class="btn-primary" onclick="Game.buildMyHouseStep('${t.id}')">🧱 Avanzar construcción (${h.progress}%)</button>
          <button class="action-btn dark" onclick="Game.sellHouseToState('${t.id}', ${t.price})">🏛️ Vender al Estado (70%)</button>
        `);
      } else if (isMine || isGuest) {
        this.openModal(isMine ? "Mi Casa + Garaje" : `Casa de @${h.owner}`, `
          <div class="action-item"><div><strong>Habitantes (${residents.length}/3)</strong><small>${residents.map(r => "@" + r).join(", ") || "Solo tú"}</small></div></div>
          <button class="action-btn" onclick="Game.sleepAtHome()">🛏️ Dormir gratis (3s)</button>
          ${isMine ? `
            <button class="action-btn" onclick="Game.inviteRealUser('${t.id}')">👥 Invitar usuario real</button>
            <button class="action-btn dark" onclick="Game.sellHouseToState('${t.id}', ${t.price})">🏛️ Vender al Estado (${fmtCOP(t.price * 0.7)})</button>
            ${residents.map(r => `<div class="action-item"><strong>@${r}</strong><button class="action-btn dark" onclick="Game.kickFromHouse('${t.id}', '${r}')">Sacar</button></div>`).join("")}
          ` : ""}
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
      else showToast("🚔 Estación de Policía · Requiere Nivel 10");
    } else if (t.type === "gym") {
      if (state.player.energy < 12) return showToast("Necesitas más energía");
      state.player.energy -= 12; state.player.strength += 2; this.addXP(20);
      showToast(`💪 +2 Fuerza (Vida máx: ${getMaxHP()})`); this.saveProfile(); this.updateHUD();
    } else if (t.type === "flag") {
      NetSync.setFlag(state.player.faction); SoundFX.coin();
      NetSync.publishPost({ author: "Sistema", faction: state.player.faction, type: "alert", scope: "global", text: `🚩 ${state.player.name} tomó la bandera del puente (+100 pts y +10% pago).` });
      showToast("¡Bandera reclamada! (+10% pago)");
    } else if (t.type === "car") {
      if (t.ref.parked) {
        state.inVehicle = t.ref;
        document.getElementById("btn-exit-car").classList.remove("hidden");
        document.getElementById("btn-store-car").classList.remove("hidden");
        showToast("🚗 Subiste al carro"); return;
      }
      if (state.player.level < 6 && (state.player.bag.ganzua || 0) <= 0) return showToast("🔒 Requiere Nivel 6 o Ganzúa.");
      if ((state.player.bag.ganzua || 0) > 0) state.player.bag.ganzua--;
      this.openTimingMiniGame({
        title: "🧰 Forzando Cerradura",
        subtitle: "Detén la barra en la zona verde.",
        btnLabel: "🔓 ¡Forzar ahora!",
        greenStart: 38, greenEnd: 62, speed: 2.6,
        onWin: () => {
          World3D.spawnFleeingBot(t.ref.mesh.position.x, t.ref.mesh.position.z + 2.5);
          state.inVehicle = t.ref; t.ref.parked = true;
          document.getElementById("btn-exit-car").classList.remove("hidden");
          document.getElementById("btn-store-car").classList.remove("hidden");
          showToast("🚗 Carro robado en silencio");
        },
        onLose: () => { state.player.wantedUntil = Date.now() + 35000; SoundFX.alert(); showToast("🚨 ¡Sonó la alarma!"); this.updateHUD(); }
      });
    }
  },

  buyAndEat(key, price) {
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price; this.closeModal();
    this.runTimedAction(key === "agua" ? "drink" : "eat", key === "agua" ? "💧 Bebiendo agua" : "🍞 Comiendo pan", 2500, () => {
      if (key === "agua") { state.player.thirst = Math.min(100, state.player.thirst + 50); state.player.energy = Math.min(100, state.player.energy + 12); }
      else { state.player.hunger = Math.min(100, state.player.hunger + 40); state.player.energy = Math.min(100, state.player.energy + 15); state.player.hp = Math.min(getMaxHP(), state.player.hp + 8); }
      SoundFX.coin(); showToast("✅ Estado recuperado"); this.saveProfile(); this.updateHUD();
    });
  },

  buyWeapon(key, price) {
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price; state.player.bag[key] = 1; state.player.equippedWeapon = key;
    this.updateWeaponButton(); SoundFX.coin(); showToast(`⚔️ Equipaste ${key}`);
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
      state.player.energy = Math.max(0, state.player.energy - 10); state.player.money += pay;
      this.addXP(35); NetSync.saveHouse(id, h); SoundFX.coin();
      showToast(`🧱 +${fmtCOP(pay)} · Obra al ${h.progress}%`); this.saveProfile(); this.updateHUD();
    });
  },

  buyProperty(id, price) {
    if (getMyHouseId()) return showToast("Solo puedes tener 1 casa. Vende la actual al Estado.");
    if (state.player.money < price) return showToast(`Necesitas ${fmtCOP(price)}`);
    state.player.money -= price; state.player.power += 25;
    const prev = state.houses[id] || { progress: 0 };
    NetSync.saveHouse(id, { progress: prev.progress || 0, owner: state.player.user, residents: [] });
    SoundFX.coin(); showToast("🏠 ¡Propiedad comprada!"); this.saveProfile(); this.updateHUD(); this.closeModal();
  },

  sellHouseToState(id, price) {
    const payout = Math.round((price || 50000) * 0.7);
    const prev = state.houses[id] || { progress: 0 };
    NetSync.saveHouse(id, { progress: prev.progress || 0, owner: null, residents: [] });
    state.player.money += payout;
    state.player.power = Math.max(0, state.player.power - 25);
    SoundFX.coin(); showToast(`🏛️ Vendiste tu casa al Estado por ${fmtCOP(payout)}`);
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },

  buildMyHouseStep(id) {
    this.closeModal();
    this.runTimedAction("work", "🏗️ Construyendo tu casa", 5000, () => {
      const h = state.houses[id] || { progress: 0, owner: state.player.user, residents: [] };
      h.progress = Math.min(100, h.progress + 25);
      NetSync.saveHouse(id, h); SoundFX.coin(); showToast(`🏠 Tu casa está al ${h.progress}%`);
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
      showToast("😴 Dormiste gratis en casa (+100⚡)"); this.saveProfile(); this.updateHUD();
    });
  },

  buyItem(key, price) {
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price; state.player.bag[key] = (state.player.bag[key] || 0) + 1;
    SoundFX.coin(); showToast(`Guardado en Bolsa: ${key}`); this.saveProfile(); this.updateHUD();
  },

  sellItem(key, basePrice) {
    if ((state.player.bag[key] || 0) <= 0) return showToast(`No tienes ${key}`);
    const pay = Math.round(basePrice * getPayMultiplier());
    state.player.bag[key]--; state.player.money += pay;
    SoundFX.coin(); showToast(`Vendido (+${fmtCOP(pay)})`); this.saveProfile(); this.updateHUD();
  },

  buyCar(price, color) {
    if (state.player.ownedCar) return showToast("Solo puedes tener 1 carro. Vende el actual primero.");
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price; state.player.ownedCar = { color, neon: false, engineLvl: 1 };
    document.getElementById("btn-spawn-car").classList.remove("hidden");
    SoundFX.coin(); showToast("🚗 ¡Compraste tu carro!"); this.saveProfile(); this.updateHUD(); this.closeModal();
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

  if (atkBtn) atkBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); Game.useWeapon(); });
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

function drawMinimap() {
  const c = document.getElementById("minimap-canvas");
  if (!c || !state.started) return;
  const ctx = c.getContext("2d");
  const w = c.width, h = c.height;
  const scale = 1.45;
  const toX = (x) => w / 2 + (x - state.player.x) * scale;
  const toZ = (z) => h / 2 + (z - state.player.z) * scale;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = "#14532d";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "#2563eb";
  ctx.fillRect(toX(GAME_CONFIG.riverMinX), 0, (GAME_CONFIG.riverMaxX - GAME_CONFIG.riverMinX) * scale, h);

  ctx.fillStyle = "#475569";
  ctx.fillRect(0, toZ(-7), w, 14 * scale);
  ctx.fillRect(0, toZ(-46), w, 10 * scale);
  ctx.fillRect(0, toZ(44), w, 10 * scale);

  World3D.places.forEach(p => {
    const px = toX(p.x), pz = toZ(p.z);
    if (px < -10 || px > w + 10 || pz < -10 || pz > h + 10) return;
    ctx.fillStyle = p.type === "shop" ? "#facc15" : p.type === "hospital" ? "#f8fafc" : p.type === "police_station" ? "#3b82f6" : "#94a3b8";
    ctx.fillRect(px - 2, pz - 2, 4, 4);
  });

  if (state.gpsTarget) {
    ctx.strokeStyle = "#4ade80";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w / 2, h / 2);
    ctx.lineTo(toX(state.gpsTarget.x), toZ(state.gpsTarget.z));
    ctx.stroke();
  }

  World3D.policeCars.forEach(pc => {
    if (pc.dead) return;
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(toX(pc.mesh.position.x) - 2, toZ(pc.mesh.position.z) - 2, 4, 4);
  });
  Object.values(state.otherPlayers).forEach(op => {
    ctx.fillStyle = op.faction === "orden" ? "#60a5fa" : "#facc15";
    ctx.beginPath();
    ctx.arc(toX(op.x), toZ(op.z), 3, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = "#22c55e";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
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

  const myChat = state.chatBubbles[state.playerId];
  if (myChat && Date.now() - myChat.ts < 8000) {
    const mp = proj(state.player.x, 4.1, state.player.z);
    if (mp) html += `<div class="chat-bubble" style="left:${mp.x}px;top:${mp.y}px">${(myChat.text || "").replace(/</g, "&lt;")}</div>`;
  }

  World3D.places.forEach(p => {
    if (Math.hypot(p.x - state.player.x, p.z - state.player.z) < 28) {
      const sp = proj(p.x, 4.2, p.z);
      if (sp) html += `<div class="place-tag" style="left:${sp.x}px;top:${sp.y}px">${p.emoji || ""} ${p.label}</div>`;
    }
  });
  if (state.worldEvent) {
    const ep = proj(state.worldEvent.x, 3.4, state.worldEvent.z);
    if (ep) html += `<div class="place-tag" style="left:${ep.x}px;top:${ep.y}px;color:#facc15">💰 Botín $${(state.worldEvent.reward || 22000).toLocaleString("es-CO")}</div>`;
  }

  World3D.armyBots.forEach(ab => {
    if (!ab.dead && Math.hypot(ab.mesh.position.x - state.player.x, ab.mesh.position.z - state.player.z) < 24) {
      const sp = proj(ab.mesh.position.x, 3.6, ab.mesh.position.z);
      if (sp) html += `<div class="name-tag" style="left:${sp.x}px;top:${sp.y}px;background:${ab.faction === "orden" ? "#1d4ed8" : "#854d0e"}">🪖 Ejército</div>`;
    }
  });

  Object.values(state.otherPlayers).forEach(op => {
    const p = proj(op.x, 3.4, op.z);
    if (!p) return;
    html += `<div class="name-tag" style="left:${p.x}px;top:${p.y}px">${op.isPolice ? "👮 " : ""}${op.name} ${op.verified ? "✓" : ""}</div>`;
    if (op.chat && Date.now() - (op.chatTs || 0) < 8000) {
      const cp = proj(op.x, 4.3, op.z);
      if (cp) html += `<div class="chat-bubble" style="left:${cp.x}px;top:${cp.y}px">${op.chat.replace(/</g, "&lt;")}</div>`;
    }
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

  if (state.copHits > 0 && Date.now() - (state.lastCopHitAt || 0) > 30000) state.copHits = 0;

  state.dayTime = (state.dayTime + dt * 0.0022) % 1;
  const sunCurve = Math.max(0, Math.sin((state.dayTime - 0.25) * Math.PI * 2));
  const nightFactor = 1 - sunCurve;
  const skyColor = new THREE.Color(0x87ceeb).lerp(new THREE.Color(0x1e293b), nightFactor);
  World3D.scene.background.copy(skyColor);
  World3D.scene.fog.color.copy(skyColor);
  World3D.hemiLight.intensity = 0.78 - nightFactor * 0.30;
  World3D.sunLight.intensity = 1.05 - nightFactor * 0.55;

  const isNight = nightFactor > 0.55;
  World3D.streetLights.forEach(sl => {
    sl.bulbMat.color.setHex(isNight ? 0xfef08a : 0x64748b);
    sl.haloMat.opacity = isNight ? 0.24 : 0.0;
  });
  const winCol = isNight ? 0xfde047 : 0x334155;
  World3D.windowLights.forEach(wm => wm.color.setHex(winCol));

  state.player.hunger = Math.max(0, state.player.hunger - 0.12 * dt);
  state.player.thirst = Math.max(0, state.player.thirst - 0.16 * dt);

  const inputMag = Math.hypot(joy.x, joy.y);
  let moveSpeed = 0;
  if (inputMag > 0.08 && !state.busyAction) {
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

  target.position.set(state.player.x, 0, state.player.z);
  target.rotation.y = state.inVehicle ? state.player.rotY - Math.PI / 2 : state.player.rotY;
  World3D.playerMesh.visible = !state.inVehicle;

  if (state.busyAction === "work" || state.busyAction === "farm") {
    World3D.animateHumanoid(World3D.playerMesh, 8, dt);
    if (World3D.playerMesh.userData.armR) World3D.playerMesh.userData.armR.rotation.x = Math.sin(now * 0.015) * 0.9 - 0.8;
  } else if (!state.inVehicle) {
    World3D.animateHumanoid(World3D.playerMesh, moveSpeed, dt);
  }

  if (state.attackAnimTime > 0) {
    state.attackAnimTime -= dt;
    if (World3D.playerMesh.userData.armR) World3D.playerMesh.userData.armR.rotation.x = -1.4;
  }

  // Solo el Host mueve la IA de bots y patrullas
  if (NetSync.isHost()) {
    World3D.armyBots.forEach(ab => {
      if (ab.dead) {
        if (Date.now() >= (ab.respawnAt || 0)) { ab.dead = false; ab.hp = 260; ab.mesh.position.set(ab.homeX, 0, ab.homeZ); ab.mesh.visible = true; }
        return;
      }
      if (ab.hitCd > 0) ab.hitCd -= dt;
      if (ab.faction === state.player.faction) return;
      const dx = state.player.x - ab.mesh.position.x, dz = state.player.z - ab.mesh.position.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < 16) {
        ab.mesh.position.x += (dx / d) * 6.0 * dt;
        ab.mesh.position.z += (dz / d) * 6.0 * dt;
        ab.mesh.rotation.y = Math.atan2(dx, dz);
        World3D.animateHumanoid(ab.mesh, 6.0, dt);
        if (d < 2.6 && ab.hitCd <= 0) {
          ab.hitCd = 1.5;
          state.player.hp = Math.max(0, state.player.hp - 10);
          state.shakeTime = 0.18; SoundFX.hit();
          showToast("🪖 ¡El ejército rival te está atacando! (-10 HP)");
          if (state.player.hp <= 0) { Game.triggerDeath("hospital"); return; }
        }
      } else {
        ab.mesh.position.x += (ab.homeX - ab.mesh.position.x) * 2 * dt;
        ab.mesh.position.z += (ab.homeZ - ab.mesh.position.z) * 2 * dt;
      }
    });

    const isWanted = Date.now() < (state.player.wantedUntil || 0);
    if (!isWanted && state.copHits > 0) { state.copHits = 0; state.lastCopHitAt = 0; }
    const flash = Math.floor(now / 220) % 2 === 0;
    World3D.policeCars.forEach(pc => {
      if (pc.dead) {
        if (Date.now() >= (pc.respawnAt || 0)) { pc.dead = false; pc.hp = 350; pc.mesh.position.set(pc.homeX, 0, pc.homeZ); pc.mesh.visible = true; }
        return;
      }
      if (pc.hitCd > 0) pc.hitCd -= dt;
      if (pc.mesh.userData?.sirenL) {
        pc.mesh.userData.sirenL.material.color.setHex(isWanted ? (flash ? 0x3b82f6 : 0x1e3a8a) : 0x3b82f6);
        pc.mesh.userData.sirenR.material.color.setHex(isWanted ? (!flash ? 0xef4444 : 0x7f1d1d) : 0xef4444);
      }
      if (isWanted) {
        const dx = state.player.x - pc.mesh.position.x, dz = state.player.z - pc.mesh.position.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d < 85) {
          const nx = pc.mesh.position.x + (dx / d) * 11.5 * dt, nz = pc.mesh.position.z + (dz / d) * 11.5 * dt;
          if (World3D.canMoveTo(nx, nz, 1.4)) { pc.mesh.position.x = nx; pc.mesh.position.z = nz; }
          pc.mesh.rotation.y = Math.atan2(dx, dz) - Math.PI / 2;
          if (d < 3.6 && pc.hitCd <= 0) { pc.hitCd = 1.6; Game.registerPoliceHit(14, "🚓 ¡La patrulla te embistió!"); }
        }
      } else {
        if (Math.abs(pc.mesh.position.z - pc.homeZ) > 0.6) pc.mesh.position.z += Math.sign(pc.homeZ - pc.mesh.position.z) * 5.0 * dt;
        else pc.mesh.position.z = pc.homeZ;
        const nx = pc.mesh.position.x + pc.dir * 6.5 * dt;
        if (Math.abs(nx - pc.homeX) > 36 || !World3D.canMoveTo(nx, pc.mesh.position.z, 1.4)) pc.dir *= -1;
        else pc.mesh.position.x = nx;
        pc.mesh.rotation.y = pc.dir === 1 ? 0 : Math.PI;
      }
    });
  }

  // Sincronización de entidades (bajo ping con interpolación)
  if (!NetSync.isHost() && state.syncedEntities) {
    const apply = (list, arr) => {
      if (!arr) return;
      list.forEach((ent, i) => {
        const d = arr[i];
        if (!d) return;
        ent.mesh.position.x += (d[0] - ent.mesh.position.x) * 0.25;
        ent.mesh.position.z += (d[1] - ent.mesh.position.z) * 0.25;
        ent.mesh.rotation.y = d[2];
        ent.dead = d[3] === 1;
        ent.mesh.visible = !ent.dead;
      });
    };
    apply(World3D.policeCars, state.syncedEntities.pc);
    apply(World3D.policeBots, state.syncedEntities.pb);
    apply(World3D.armyBots, state.syncedEntities.ab);
    apply(World3D.npcs, state.syncedEntities.np);
    apply(World3D.bulls, state.syncedEntities.bl);
    if (state.syncedEntities.dg) {
      World3D.streetDogs.forEach((dog, i) => {
        const d = state.syncedEntities.dg[i];
        if (!d) return;
        dog.mesh.position.x += (d[0] - dog.mesh.position.x) * 0.25;
        dog.mesh.position.z += (d[1] - dog.mesh.position.z) * 0.25;
        dog.mesh.rotation.y = d[2];
        dog.tamed = d[3] === 1;
        dog.mesh.visible = !dog.tamed;
      });
    }
  } else if (now - Game.lastEntityNet > 280) {
    Game.lastEntityNet = now;
    NetSync.syncWorldEntities();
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

  let found = null;
  if (state.worldEvent && Math.hypot(state.worldEvent.x - state.player.x, state.worldEvent.z - state.player.z) < 6) {
    found = { type: "event_crate", label: "Abrir Camión Blindado" };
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

  drawMinimap();
  updateLabels();
  World3D.renderer.render(World3D.scene, World3D.camera);
}

NetSync.init();
setupControls();
const mm = document.getElementById("minimap-canvas");
if (mm) mm.addEventListener("click", () => { PhoneUI.tab = "gps"; PhoneUI.open(); });

const savedSession = localStorage.getItem("db_last_session");
if (savedSession) {
  const local = JSON.parse(localStorage.getItem("db_user_" + savedSession) || "null");
  if (local && local.profile) AuthUI.enterGame(local.profile);
}
requestAnimationFrame(animate);
