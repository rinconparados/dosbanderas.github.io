const AuthUI = {
  mode: "login",
  gender: "hombre",
  faction: "pueblo",

  init() {
    const savedUser = localStorage.getItem("dos_banderas_user");
    if (savedUser) {
      const inp = document.getElementById("auth-user");
      if (inp) inp.value = savedUser;
    }
  },

  switchTab(mode) {
    this.mode = mode;
    document.getElementById("tab-login").classList.toggle("active", mode === "login");
    document.getElementById("tab-register").classList.toggle("active", mode === "register");
    document.getElementById("register-fields").classList.toggle("hidden", mode !== "register");
    document.getElementById("auth-submit").innerHTML = mode === "login" ? 'Iniciar sesión <span aria-hidden="true">→</span>' : 'Crear cuenta <span aria-hidden="true">→</span>';
    this.setError("");
  },

  selectGender(g) {
    this.gender = g;
    document.querySelectorAll(".gender-btn").forEach(b => {
      const active = b.dataset.gender === g;
      b.classList.toggle("selected", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });
  },

  selectFaction(f) {
    this.faction = f;
    document.querySelectorAll(".faction-btn").forEach(b => {
      const active = b.dataset.faction === f;
      b.classList.toggle("selected", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });
  },

  setError(msg) {
    const el = document.getElementById("auth-error");
    if (!el) return;
    el.textContent = msg || "";
    el.classList.toggle("hidden", !msg);
  },

  async submit() {
    const rawUser = document.getElementById("auth-user").value;
    const pass = document.getElementById("auth-pass").value;
    const user = cleanUser(rawUser);
    if (user.length < 3) return this.setError("El usuario debe tener al menos 3 caracteres.");
    if (pass.length < 4) return this.setError("La contraseña debe tener al menos 4 caracteres.");

    const btn = document.getElementById("auth-submit");
    btn.disabled = true;
    this.setError("");

    try {
      NetSync.init();
      const passHash = await hashPass(pass);
      const snap = await NetSync.usersRef.child(user).get();
      const existing = snap.val();

      if (this.mode === "login") {
        if (!existing) return this.setError("Usuario no encontrado.");
        if (existing.passHash !== passHash) return this.setError("Contraseña incorrecta.");
        this.applyUser(existing);
      } else {
        if (existing) return this.setError("Ese usuario ya existe.");
        const name = (document.getElementById("auth-name").value || rawUser).trim().slice(0, 24) || user;
        const newUser = {
          ...state.player,
          user,
          passHash,
          name,
          gender: this.gender,
          faction: this.faction,
          x: this.faction === "pueblo" ? -36 : 36,
          z: 0,
          lastSeen: serverNow()
        };
        await NetSync.saveUserProfile(newUser);
        this.applyUser(newUser);
      }

      if (document.getElementById("auth-remember").checked) {
        localStorage.setItem("dos_banderas_user", user);
      }
      Game.start();
    } catch (e) {
      this.setError("No se pudo conectar con el servidor.");
      console.error(e);
    } finally {
      btn.disabled = false;
    }
  },

  applyUser(u) {
    state.player = {
      ...state.player,
      ...u,
      bag: { ...state.player.bag, ...(u.bag || {}) },
      vault: { ...state.player.vault, ...(u.vault || {}) }
    };
    state.player.hp = Math.min(getMaxHP(), Number(state.player.hp || 100));
  }
};

const PhoneUI = {
  tab: "social",
  open() { document.getElementById("phone-modal").classList.remove("hidden"); this.render(); },
  close() { document.getElementById("phone-modal").classList.add("hidden"); },
  switchTab(t) {
    this.tab = t;
    document.querySelectorAll(".phone-tab").forEach(el => el.classList.toggle("active", el.dataset.tab === t));
    this.render();
  },
  render() {
    const body = document.getElementById("phone-content");
    if (!body) return;
    const p = state.player;
    if (this.tab === "social") {
      const posts = (state.socialPosts || []).slice(0, 20);
      body.innerHTML = `<div class="shop-row"><input id="post-input" placeholder="Publicar en la red..." style="flex:1;padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #334155;" /><button class="btn-mini" onclick="PhoneUI.publish()">Enviar</button></div>` +
        (posts.map(pt => `<div class="post-card"><strong>${escapeHTML(pt.author || "Sistema")}</strong><p style="font-size:12px;margin-top:4px;">${escapeHTML(pt.text || "")}</p></div>`).join("") || `<p style="font-size:12px;color:#94a3b8;">Sin publicaciones recientes.</p>`);
    } else if (this.tab === "gps") {
      body.innerHTML = SHORT_MISSIONS.map(m => {
        const used = (state.missionDailyCounts.counts && state.missionDailyCounts.counts[m.id]) || 0;
        return `<div class="shop-row"><div><strong>${m.emoji} ${m.label}</strong><small style="display:block;color:#94a3b8;">Hoy: ${used}/${m.dailyLimit} · ${fmtCOP(m.rewardMoney)}</small></div><button class="btn-mini" onclick="PhoneUI.startMission('${m.id}')">GPS</button></div>`;
      }).join("");
    } else if (this.tab === "bag") {
      const items = Object.entries(p.bag || {}).filter(([, q]) => Number(q) > 0);
      body.innerHTML = items.map(([k, q]) => `<div class="shop-row"><span>${escapeHTML(k)}</span><strong>x${q}</strong></div>`).join("") || `<p style="color:#94a3b8;">Bolsa vacía.</p>`;
    } else if (this.tab === "bank") {
      body.innerHTML = `<div class="post-card"><strong>Efectivo:</strong> ${fmtCOP(p.money)}<br><strong>Bóveda:</strong> ${fmtCOP(p.vault?.money || 0)}</div><button class="btn-primary" onclick="Game.toggleRadio()">📻 Radio: ${state.radioOn ? "ON" : "OFF"} (${RADIO_STATIONS[state.radioStation]?.name || ""})</button>`;
    } else {
      body.innerHTML = `<div class="post-card"><strong>${escapeHTML(p.name)}</strong> (@${escapeHTML(p.user)})<br>Bando: ${p.faction.toUpperCase()} · Nivel ${p.level} · HP ${Math.round(p.hp)}/${getMaxHP()}</div>`;
    }
  },
  publish() {
    const inp = document.getElementById("post-input");
    const txt = (inp && inp.value || "").trim();
    if (!txt) return;
    NetSync.publishPost({ author: state.player.name, faction: state.player.faction, type: "user", scope: "global", text: txt });
    inp.value = "";
    this.render();
  },
  startMission(id) {
    const m = SHORT_MISSIONS.find(x => x.id === id);
    if (!m) return;
    const dayKey = String(state.dayIndex);
    if (state.missionDailyCounts.dayKey !== dayKey) state.missionDailyCounts = { dayKey, counts: {} };
    const used = state.missionDailyCounts.counts[id] || 0;
    if (used >= m.dailyLimit) return showToast("Límite diario alcanzado para esta misión.");
    state.missionDailyCounts.counts[id] = used + 1;
    state.activeMission = m;
    state.gpsTarget = { x: m.destX, z: m.destZ, label: m.label };
    showToast("🧭 GPS activado: " + m.label);
    this.close();
  }
};

const Game = {
  _boundControls: false,
  _rafId: null,
  _lastTime: 0,
  _keys: {},

  start() {
    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("hud").classList.remove("hidden");
    const container = document.getElementById("game-container");
    World3D.init(container);
    World3D.restoreGaragedCar();
    NetSync.joinRoom();
    this.bindControls();
    state.started = true;
    this._lastTime = performance.now();
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._rafId = requestAnimationFrame(t => this.loop(t));
  },

  bindControls() {
    if (this._boundControls) return;
    this._boundControls = true;

    window.addEventListener("resize", () => World3D.resize(document.getElementById("game-container")));
    window.addEventListener("keydown", e => { this._keys[e.key.toLowerCase()] = true; if (e.key.toLowerCase() === "e") this.interact(); });
    window.addEventListener("keyup", e => { this._keys[e.key.toLowerCase()] = false; });

    const dragZone = document.getElementById("camera-drag-zone");
    dragZone.addEventListener("pointerdown", e => { camDrag = true; lastCamX = e.clientX; });
    window.addEventListener("pointermove", e => {
      if (!camDrag) return;
      const dx = e.clientX - lastCamX;
      lastCamX = e.clientX;
      state.player.rotY -= dx * 0.008;
    });
    window.addEventListener("pointerup", () => { camDrag = false; });

    const joyZone = document.getElementById("joystick-zone");
    const stick = document.getElementById("joystick-stick");
    joyZone.addEventListener("pointerdown", e => {
      joy.active = true; joy.pointerId = e.pointerId;
      const r = joyZone.getBoundingClientRect();
      joy.originX = r.left + r.width / 2; joy.originY = r.top + r.height / 2;
    });
    window.addEventListener("pointermove", e => {
      if (!joy.active || e.pointerId !== joy.pointerId) return;
      const dx = e.clientX - joy.originX, dy = e.clientY - joy.originY;
      const max = 38, d = Math.hypot(dx, dy) || 1, cl = Math.min(max, d);
      joy.x = (dx / d) * (cl / max); joy.y = (dy / d) * (cl / max);
      stick.style.transform = `translate(${joy.x * max}px, ${joy.y * max}px)`;
    });
    const endJoy = e => {
      if (joy.active && e.pointerId === joy.pointerId) {
        joy.active = false; joy.x = 0; joy.y = 0;
        stick.style.transform = "translate(0px, 0px)";
      }
    };
    window.addEventListener("pointerup", endJoy);
    window.addEventListener("pointercancel", endJoy);

    const btnAtk = document.getElementById("btn-attack");
    if (btnAtk) btnAtk.addEventListener("click", () => this.attack());

    const btnSprint = document.getElementById("btn-sprint");
    if (btnSprint) btnSprint.addEventListener("click", () => { state.sprinting = !state.sprinting; btnSprint.classList.toggle("active", state.sprinting); });

    const btnHonk = document.getElementById("btn-honk");
    if (btnHonk) {
      btnHonk.addEventListener("pointerdown", () => SoundFX.setHornHold(true, 1));
      btnHonk.addEventListener("pointerup", () => SoundFX.setHornHold(false));
    }
  },

  loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this._lastTime) / 1000));
    this._lastTime = now;

    this.updatePlayer(dt);
    BridgeWarEngine.update(dt);
    World3D.update(dt);
    this.updateHudAndMinimap();
    NetSync.pushPlayer(false);
    NetSync.pushEntities(false);

    this._rafId = requestAnimationFrame(t => this.loop(t));
  },

  updatePlayer(dt) {
    if (state.dead) return;
    let mx = joy.x, mz = -joy.y;
    if (this._keys["w"] || this._keys["arrowup"]) mz += 1;
    if (this._keys["s"] || this._keys["arrowdown"]) mz -= 1;
    if (this._keys["a"] || this._keys["arrowleft"]) mx -= 1;
    if (this._keys["d"] || this._keys["arrowright"]) mx += 1;

    const len = Math.hypot(mx, mz);
    const p = state.player;
    if (len > 0.05) {
      mx /= len; mz /= len;
      const spd = p.inTank ? GAME_CONFIG.tankSpeed : (state.inVehicle ? GAME_CONFIG.carSpeed : (state.sprinting ? GAME_CONFIG.sprintSpeed : GAME_CONFIG.walkSpeed));
      const fwdX = Math.sin(p.rotY), fwdZ = Math.cos(p.rotY);
      const rightX = Math.cos(p.rotY), rightZ = -Math.sin(p.rotY);
      p.x = Math.max(-GAME_CONFIG.worldHalf, Math.min(GAME_CONFIG.worldHalf, p.x + (fwdX * mz + rightX * mx) * spd * dt));
      p.z = Math.max(-GAME_CONFIG.worldHalf, Math.min(GAME_CONFIG.worldHalf, p.z + (fwdZ * mz + rightZ * mx) * spd * dt));
      if (state.inVehicle) {
        state.inVehicle.x = p.x; state.inVehicle.z = p.z; state.inVehicle.rotY = p.rotY;
      }
      if (p.garagedCar && state.inVehicle && state.inVehicle.id === p.garagedCar.id) {
        p.garagedCar.x = p.x; p.garagedCar.z = p.z; p.garagedCar.rotY = p.rotY;
      }
    }

    if (state.gpsTarget) {
      const d = Math.hypot(state.gpsTarget.x - p.x, state.gpsTarget.z - p.z);
      if (d < 10 && state.activeMission) {
        p.money += state.activeMission.rewardMoney;
        p.xp += state.activeMission.rewardXP;
        showToast(`✅ Misión completada: +${fmtCOP(state.activeMission.rewardMoney)}`);
        state.activeMission = null;
        state.gpsTarget = null;
      }
    }

    if (state.radioOn) {
      SoundFX.tickRadio(state.radioStation, 0.85, state.radioSyncStart);
    }
  },

  updateHudAndMinimap() {
    const p = state.player, maxHp = getMaxHP();
    document.getElementById("hud-name").textContent = p.name;
    document.getElementById("hud-money").textContent = fmtCOP(p.money);
    document.getElementById("hud-level").textContent = p.level || 1;
    const hr = Math.floor(state.dayTime * 24), mn = Math.floor((state.dayTime * 24 - hr) * 60);
    document.getElementById("hud-time").textContent = `${hr >= 6 && hr < 18 ? "☀️" : "🌙"} ${String(hr).padStart(2, "0")}:${String(mn).padStart(2, "0")}`;
    document.getElementById("bar-hp").style.width = `${Math.max(0, Math.min(100, (p.hp / maxHp) * 100))}%`;
    document.getElementById("bar-hunger").style.width = `${p.hunger}%`;
    document.getElementById("bar-thirst").style.width = `${p.thirst}%`;
    document.getElementById("bar-energy").style.width = `${p.energy}%`;
    document.getElementById("bar-sleep").style.width = `${p.sleep}%`;

    const warEl = document.getElementById("hud-war-board");
    if (warEl) {
      warEl.classList.toggle("active", !!state.war.active);
      warEl.textContent = state.war.active
        ? `⚔️ GUERRA ACTIVA · 🚩 ${state.bridgeFlag.toUpperCase()}`
        : `🕊️ Próxima guerra: ${Math.max(0, (state.war.nextWarGameHours - getGameClock().totalGameHours)).toFixed(1)}h · 🚩 ${state.bridgeFlag.toUpperCase()}`;
    }

    const gpsEl = document.getElementById("hud-gps-guide");
    if (gpsEl) {
      if (state.gpsTarget) {
        const dist = Math.round(Math.hypot(state.gpsTarget.x - p.x, state.gpsTarget.z - p.z));
        gpsEl.classList.remove("hidden");
        gpsEl.textContent = `🧭 ${state.gpsTarget.label} (${dist}m)`;
      } else gpsEl.classList.add("hidden");
    }

    const tankBtn = document.getElementById("btn-toggle-tank");
    if (tankBtn) tankBtn.classList.toggle("hidden", (p.level || 1) < GAME_CONFIG.economy.vehicles.tankMinLevel && !p.ownedTank);
    const spawnCarBtn = document.getElementById("btn-spawn-car");
    if (spawnCarBtn) spawnCarBtn.classList.toggle("hidden", !p.ownedCar && !p.garagedCar);
    const exitBtn = document.getElementById("btn-exit-car");
    if (exitBtn) exitBtn.classList.toggle("hidden", !state.inVehicle && !p.inTank);
    const honkBtn = document.getElementById("btn-honk");
    if (honkBtn) honkBtn.classList.toggle("hidden", !state.inVehicle && !p.inTank);

    const canvas = document.getElementById("minimap-canvas");
    if (canvas) {
      const ctx = canvas.getContext("2d");
      const w = canvas.width, h = canvas.height, scale = w / (GAME_CONFIG.worldHalf * 2);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#14532d"; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#0284c7"; ctx.fillRect(w / 2 - 4, 0, 8, h);
      if (state.gpsTarget) {
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.arc(w / 2 + state.gpsTarget.x * scale, h / 2 + state.gpsTarget.z * scale, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(w / 2 + p.x * scale, h / 2 + p.z * scale, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  },

  spawnFloatingText(x, y, z, text, kind = "") {
    state.floatingTexts.push({ x, y, z, text, kind, life: 1.1 });
  },

  interact() {
    const p = state.player;
    if (Math.hypot(p.x, p.z) < 16) {
      const fac = p.faction === "orden" ? "orden" : "pueblo";
      NetSync.setFlag(fac);
      BridgeWarEngine.registerAttack(fac);
      showToast("🚩 Bandera del puente reclamada para " + fac.toUpperCase());
      return;
    }
    const cow = World3D.cows.find(c => !c.dead && Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z) < 5);
    if (cow) {
      if ((p.bag.balde || 0) > 0 && cow.milk > 0) {
        p.bag.balde--; p.bag.baldeLeche = (p.bag.baldeLeche || 0) + 1; cow.milk--;
        return showToast("🥛 Ordeñaste una vaca (+1 balde con leche)");
      }
      if ((p.bag.cuerda || 0) > 0) {
        World3D.placeStakeMarker(p.x, p.z);
        state.tiedCow = cow.id;
        return showToast("🪢 Vaca atada a la estaca");
      }
    }
    showToast("Nada interactuable cerca.");
  },

  attack() {
    const p = state.player;
    const isTank = !!p.inTank;
    World3D.spawnTracer(p.x, p.z, p.rotY, isTank);
    SoundFX.shot(1);
    if (isTank) state.shakeTime = 0.25;
    const dmg = isTank ? getTankDamage(p.level) : (14 + Math.floor((p.strength || 10) * 0.6));
    const hitBot = World3D.armyBots.find(a => !a.dead && a.faction !== p.faction && Math.hypot(a.mesh.position.x - p.x, a.mesh.position.z - p.z) < 28);
    if (hitBot) {
      hitBot.hp -= dmg;
      hitBot.lastCombatAt = serverNow();
      BridgeWarEngine.registerAttack(p.faction);
      if (hitBot.hp <= 0) {
        hitBot.dead = true; hitBot.respawnAt = serverNow() + 12000; hitBot.mesh.visible = false;
        p.money += 12000; p.xp += 20;
        NetSync.updateEntityDamage("armyBots", hitBot.id, 0, true);
        showToast("⚔️ Bot rival eliminado (+$12.000)");
      }
    }
  },

  toggleMyCar() {
    const p = state.player;
    if (state.inVehicle) return this.exitVehicle();
    const gc = p.garagedCar || { id: "car_" + cleanUser(p.user), x: p.x + 2, z: p.z, rotY: p.rotY, color: 0x38bdf8, neon: true };
    p.garagedCar = gc;
    state.inVehicle = { id: gc.id, kind: "car", x: p.x, z: p.z, rotY: p.rotY, color: gc.color, neon: gc.neon };
    NetSync.bindCarDisconnect(gc.id);
    showToast("🚗 Subiste a tu carro");
  },

  storeCurrentCar() {
    if (!state.inVehicle) return;
    state.player.garagedCar = { ...state.inVehicle, x: state.player.x, z: state.player.z, rotY: state.player.rotY };
    NetSync.clearCarDisconnect();
    state.inVehicle = null;
    World3D.restoreGaragedCar();
    showToast("🅿️ Vehículo guardado");
  },

  toggleTank() {
    const p = state.player;
    if (p.inTank) { p.inTank = false; showToast("🚪 Bajaste del tanque"); return; }
    if ((p.level || 1) < GAME_CONFIG.economy.vehicles.tankMinLevel && !p.ownedTank) return showToast("Requiere nivel 20.");
    if (!state.myTankMesh) { state.myTankMesh = World3D.createTankMesh(p.faction === "orden" ? 0x1e3a8a : 0x4d7c0f); World3D.scene.add(state.myTankMesh); }
    p.inTank = true;
    showToast("🛡️ Tanque activado");
  },

  exitVehicle() {
    if (state.inVehicle) { NetSync.clearCarDisconnect(); state.inVehicle = null; }
    state.player.inTank = false;
    SoundFX.setHornHold(false);
    showToast("🚪 Descendiste del vehículo");
  },

  toggleRadio() {
    state.radioOn = !state.radioOn;
    if (state.radioOn) {
      state.radioStation = (state.radioStation + 1) % RADIO_STATIONS.length;
      SoundFX.playRadioStation(state.radioStation, true);
    } else SoundFX.stopRadioAudio();
    NetSync.pushPlayer(true);
    PhoneUI.render();
  },

  cycleCamera() { state.camMode = (state.camMode + 1) % 3; document.getElementById("cam-label").textContent = ["N", "C", "A"][state.camMode]; },
  toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); },
  openChatPrompt() { const txt = prompt("Mensaje:"); if (txt) NetSync.pushChat(txt.slice(0, 90)); },
  openBigMap() { PhoneUI.switchTab("gps"); PhoneUI.open(); },
  closeModal() { document.getElementById("action-modal").classList.add("hidden"); },
  respawnAfterDown() {
    state.dead = false;
    state.player.hp = getMaxHP();
    state.player.x = state.player.faction === "orden" ? 56 : -56;
    state.player.z = 26;
    document.getElementById("death-screen").classList.add("hidden");
  }
};

window.addEventListener("DOMContentLoaded", () => AuthUI.init());
