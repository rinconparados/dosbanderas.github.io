const Game = {
  lastSave: 0, lastNet: 0, lastEntityNet: 0,

  toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  },

  getSectorLabel() {
    const city = state.player.x < 0 ? "Pueblo" : "Orden";
    const street = state.player.z < -70 ? "Zona Norte Ext." : state.player.z < -26 ? "Calle Norte" : state.player.z > 70 ? "Zona Sur Ext." : state.player.z > 24 ? "Calle Sur" : "Av. Principal";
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

    if (isGun) { SoundFX.shot(); World3D.spawnTracer(state.player.x, state.player.z, state.player.rotY); }
    else SoundFX.hit();

    let hitSomething = false;
    Object.values(state.otherPlayers).forEach(op => {
      if (Math.hypot(op.x - state.player.x, op.z - state.player.z) <= range) {
        NetSync.sendCombatHit(op.user, dmg, w); hitSomething = true;
        showToast(`🎯 Impactaste a @${op.user} (-${dmg} HP)`);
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

  runTimedAction(type, label, durMs, onDone) {
    if (state.busyAction) return;
    state.busyAction = type;
    const wrap = document.getElementById("action-bar-wrap");
    const fill = document.getElementById("action-bar-fill");
    const lbl = document.getElementById("action-bar-label");
    wrap.classList.remove("hidden");

    const start = Date.now();
    const tick = setInterval(() => {
      const elapsed = Date.now() - start;
      fill.style.width = Math.min(100, (elapsed / durMs) * 100) + "%";
      lbl.textContent = `${label}... ${Math.max(0, Math.ceil((durMs - elapsed) / 1000))}s`;
      if (elapsed >= durMs) {
        clearInterval(tick); wrap.classList.add("hidden"); state.busyAction = null;
        if (onDone) onDone();
      }
    }, 100);
  },

  addXP(amount) {
    state.player.xp += amount;
    if (state.player.xp >= state.player.level * 100) {
      state.player.xp -= state.player.level * 100; state.player.level++;
      SoundFX.coin(); showToast(`🎉 ¡Subiste a Nivel ${state.player.level}!`);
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
    if (!state.player.ownedCar && state.player.garagedCars.length === 0) return showToast("Compra o guarda un carro");
    if (state.inVehicle) return this.exitVehicle();
    if (!state.myCarMesh) {
      state.myCarMesh = World3D.createCarMesh(state.player.ownedCar?.color || 0x22c55e, !!state.player.ownedCar?.neon);
      World3D.scene.add(state.myCarMesh);
    }
    state.inVehicle = { mesh: state.myCarMesh, parked: true, owned: true, color: state.player.ownedCar?.color || 0x22c55e };
    document.getElementById("btn-exit-car").classList.remove("hidden");
    document.getElementById("btn-store-car").classList.remove("hidden");
  },

  storeCurrentCar() {
    if (!state.inVehicle) return;
    state.inVehicle.parked = true; state.inVehicle = null;
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
    showToast("🅿️ Carro guardado");
  },

  exitVehicle() {
    if (!state.inVehicle) return;
    state.inVehicle.parked = true; state.inVehicle = null;
    document.getElementById("btn-exit-car").classList.add("hidden");
    document.getElementById("btn-store-car").classList.add("hidden");
  },

  closeModal() { document.getElementById("action-modal").classList.add("hidden"); },
  openModal(title, html) {
    document.getElementById("modal-title").textContent = title;
    document.getElementById("modal-body").innerHTML = html;
    document.getElementById("action-modal").classList.remove("hidden");
  },

  triggerDeath(cause = "hospital") {
    state.dead = true; state.deathCause = cause;
    document.getElementById("death-screen").classList.remove("hidden");
    this.saveProfile();
  },

  respawnAfterDown() {
    state.dead = false; state.player.hp = getMaxHP();
    state.player.x = state.player.faction === "pueblo" ? -76 : 76; state.player.z = 11;
    document.getElementById("death-screen").classList.add("hidden");
    this.saveProfile(); this.updateHUD();
  },

  interact() {
    const t = state.nearbyTarget;
    if (!t || state.busyAction) return;
    if (t.type === "flag") {
      NetSync.setFlag(state.player.faction); SoundFX.coin();
      showToast("¡Bandera reclamada! (+10% pago)");
    } else if (t.type === "house") {
      const h = state.houses[t.id] || { progress: t.kind === "bot_work" ? 10 : 0, owner: null, residents: [] };
      if (t.kind === "bot_work" && h.progress < 100 && !h.owner) {
        this.openModal(t.label, `<p>Obra del Gobierno: ${h.progress}%</p><button class="btn-primary" onclick="Game.workHouse('${t.id}')">🧱 Trabajar</button>`);
      } else if (!h.owner) {
        this.openModal(t.label, `<p>Precio: ${fmtCOP(t.price)}</p><button class="btn-primary" onclick="Game.buyProperty('${t.id}', ${t.price})">💰 Comprar</button>`);
      } else {
        this.openModal(t.label, `<p>Propiedad de @${h.owner}</p>`);
      }
    } else if (t.type === "car") {
      state.inVehicle = t.ref; t.ref.parked = true;
      document.getElementById("btn-exit-car").classList.remove("hidden");
    } else {
      showToast(`${t.emoji || ""} ${t.label}`);
    }
  },

  workHouse(id) {
    this.closeModal();
    this.runTimedAction("work", "🧱 Trabajando en obra", 3500, () => {
      const h = state.houses[id] || { progress: 10, owner: null, residents: [] };
      h.progress = Math.min(100, h.progress + 15);
      state.player.money += Math.round(5500 * getPayMultiplier());
      this.addXP(35); NetSync.saveHouse(id, h); SoundFX.coin();
      showToast(`🧱 Obra al ${h.progress}%`); this.saveProfile(); this.updateHUD();
    });
  },

  buyProperty(id, price) {
    if (state.player.money < price) return showToast("Dinero insuficiente");
    state.player.money -= price;
    NetSync.saveHouse(id, { progress: 100, owner: state.player.user, residents: [] });
    SoundFX.coin(); showToast("🏠 ¡Propiedad comprada!"); this.saveProfile(); this.updateHUD(); this.closeModal();
  },

  updateHUD() {
    const p = state.player;
    const maxHp = getMaxHP();
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-money").textContent = fmtCOP(p.money);
    document.getElementById("hud-level").textContent = p.level;
    document.getElementById("hud-str").textContent = p.strength;
    document.getElementById("hud-power").textContent = p.power;
    document.getElementById("hud-zone").textContent = "📍 " + this.getSectorLabel();
    document.getElementById("bar-hp").style.width = `${Math.max(0, Math.min(100, (p.hp / maxHp) * 100))}%`;
    document.getElementById("bar-hunger").style.width = `${Math.max(0, p.hunger)}%`;
    document.getElementById("bar-thirst").style.width = `${Math.max(0, p.thirst)}%`;
    document.getElementById("bar-energy").style.width = `${Math.max(0, p.energy)}%`;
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
}

function drawMinimap() {
  const c = document.getElementById("minimap-canvas");
  if (!c || !state.started) return;
  const ctx = c.getContext("2d");
  const w = c.width, h = c.height, scale = 1.2;
  const toX = (x) => w / 2 + (x - state.player.x) * scale;
  const toZ = (z) => h / 2 + (z - state.player.z) * scale;

  ctx.clearRect(0, 0, w, h);
  ctx.save(); ctx.beginPath(); ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = "#14532d"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#2563eb"; ctx.fillRect(toX(GAME_CONFIG.riverMinX), 0, (GAME_CONFIG.riverMaxX - GAME_CONFIG.riverMinX) * scale, h);
  ctx.fillStyle = "#475569";
  [-90, -46, 0, 44, 90].forEach(z => ctx.fillRect(0, toZ(z - 5), w, 10 * scale));
  ctx.fillStyle = "#22c55e"; ctx.beginPath(); ctx.arc(w / 2, h / 2, 4, 0, Math.PI * 2); ctx.fill();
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
  World3D.places.forEach(p => {
    if (Math.hypot(p.x - state.player.x, p.z - state.player.z) < 28) {
      const sp = proj(p.x, 4.2, p.z);
      if (sp) html += `<div class="place-tag" style="left:${sp.x}px;top:${sp.y}px">${p.emoji || ""} ${p.label}</div>`;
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

  const inputMag = Math.hypot(joy.x, joy.y);
  let moveSpeed = 0;
  if (inputMag > 0.08 && !state.busyAction) {
    moveSpeed = (state.inVehicle ? GAME_CONFIG.carSpeed : (state.sprinting ? GAME_CONFIG.sprintSpeed : GAME_CONFIG.walkSpeed)) * inputMag;
    const fwdX = -Math.sin(World3D.camYawOffset), fwdZ = -Math.cos(World3D.camYawOffset);
    const rgtX = Math.cos(World3D.camYawOffset), rgtZ = -Math.sin(World3D.camYawOffset);
    const dirX = fwdX * (-joy.y) + rgtX * joy.x, dirZ = fwdZ * (-joy.y) + rgtZ * joy.x;
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = state.player.x + (dirX / len) * moveSpeed * dt;
    const nz = state.player.z + (dirZ / len) * moveSpeed * dt;
    if (World3D.canMoveTo(nx, nz)) { state.player.x = nx; state.player.z = nz; }
    state.player.rotY = Math.atan2(dirX, dirZ);
  }

  target.position.set(state.player.x, 0, state.player.z);
  target.rotation.y = state.inVehicle ? state.player.rotY - Math.PI / 2 : state.player.rotY;
  World3D.playerMesh.visible = !state.inVehicle;
  World3D.animateHumanoid(World3D.playerMesh, moveSpeed, dt);

  // Ciclo automático de semáforos y frenado de carros en rojo
  const cycle = Math.floor(now / 1000) % 16;
  const phase = cycle < 7 ? "green" : cycle < 9 ? "yellow" : "red";
  if (World3D.trafficLights) {
    World3D.trafficLights.forEach((tl, idx) => {
      const s = idx % 2 === 0 ? phase : (phase === "green" ? "red" : phase === "red" ? "green" : "yellow");
      tl.state = s;
      tl.redMat.color.setHex(s === "red" ? 0xef4444 : 0x450a0a);
      tl.yellowMat.color.setHex(s === "yellow" ? 0xfacc15 : 0x451a03);
      tl.greenMat.color.setHex(s === "green" ? 0x22c55e : 0x14532d);
    });
  }

  World3D.traffic.forEach(c => {
    if (c.parked) return;
    let mustStop = false;
    if (World3D.trafficLights) {
      for (const tl of World3D.trafficLights) {
        if (tl.state !== "red") continue;
        const distZ = Math.abs(c.mesh.position.z - (tl.z + 7));
        const aheadX = (tl.x - c.mesh.position.x) * c.dir;
        if (distZ < 10 && aheadX > 2 && aheadX < 10) { mustStop = true; break; }
      }
    }
    if (!mustStop) {
      c.mesh.position.x += c.dir * c.speed * dt;
      if (c.mesh.position.x > 205) c.mesh.position.x = -205;
      if (c.mesh.position.x < -205) c.mesh.position.x = 205;
    }
  });

  const camDist = state.camMode === 1 ? 26 : state.camMode === 2 ? 7 : 13;
  const camH = state.camMode === 1 ? 28 : state.camMode === 2 ? 4.5 : 7.5;
  World3D.camera.position.set(
    state.player.x + Math.sin(World3D.camYawOffset) * camDist,
    camH,
    state.player.z + Math.cos(World3D.camYawOffset) * camDist
  );
  World3D.camera.lookAt(state.player.x, 1.8, state.player.z);

  let found = null;
  for (const p of World3D.places) {
    if (Math.hypot(p.x - state.player.x, p.z - state.player.z) < p.radius) { found = p; break; }
  }
  state.nearbyTarget = found;
  const ib = document.getElementById("interact-btn");
  if (found && !state.busyAction) { document.getElementById("interact-text").textContent = found.label; ib.classList.remove("hidden"); }
  else ib.classList.add("hidden");

  if (now - Game.lastNet > 220) {
    Game.lastNet = now;
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY);
    Game.updateHUD();
  }
  if (now - Game.lastEntityNet > 280 && NetSync.isHost()) {
    Game.lastEntityNet = now;
    NetSync.syncWorldEntities();
  }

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
