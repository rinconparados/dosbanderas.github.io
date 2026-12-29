/* LÓGICA DEL JUEGO: ROBAR=DELITO, COMBATE NPCs CON DAÑO/RECOMPENSA, GUARDAR ARMA, HUESOS/PERROS, GPS Y PROPIEDADES */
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
          bag: { pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 1, botiquin: 0, ganzua: 1, balde: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0, pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0 },
          hasDog: false, equippedWeapon: null, rodUses: 0, ownedCar: null, garagedCar: null, children: [], contacts: [], wantedUntil: 0,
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
  publish() {
    const inp = document.getElementById("post-input");
    const txt = (inp?.value || "").trim();
    if (!txt) return;
    NetSync.publishPost({ author: state.player.name, faction: state.player.faction, verified: state.player.verified || state.player.level >= 10, type: "user", scope: this.socialFilter, text: txt.slice(0, 140) });
    state.chatBubbles[state.playerId] = { text: `📢 ${txt.slice(0, 60)}`, ts: serverNow() };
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
  toggleWeapon(w) {
    if ((state.player.bag[w] || 0) <= 0) return showToast(`No tienes ${w}`);
    state.player.equippedWeapon = state.player.equippedWeapon === w ? null : w;
    Game.updateWeaponButton();
    showToast(state.player.equippedWeapon ? `⚔️ Equipado: ${w}` : "🙌 Arma guardada");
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
          ${targets.slice(0, 14).map(t => `<button class="mini-btn" onclick="PhoneUI.setGpsTarget(${t.x},${t.z},'${t.label}')">${t.emoji} ${t.label.split(" ")[0]}</button>`).join("")}
        </div>
      `;
      this.drawGPS();
    } else if (this.tab === "contacts") {
      const nearby = Object.values(state.otherPlayers).filter(op => Math.hypot(op.x - state.player.x, op.z - state.player.z) < 22);
      el.innerHTML = `
        <strong style="font-size:12px;color:#fde68a;">Cerca:</strong>
        ${nearby.map(n => `<div class="action-item"><strong>${n.name}</strong><button class="action-btn" onclick="PhoneUI.openChat('${n.user || n.name}')">💬 Chat</button></div>`).join("") || "<small>Nadie cerca.</small>"}
        ${state.activeChatPeer ? `<div class="row-input"><input id="pm-input" placeholder="Mensaje..." /><button class="action-btn" onclick="PhoneUI.sendPM()">Enviar</button></div>` : ""}
      `;
    } else if (this.tab === "bag") {
      const b = state.player.bag;
      el.innerHTML = `
        <div class="action-item"><div><strong>🍞 Pan (${b.pan || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('pan')">Comer</button></div>
        <div class="action-item"><div><strong>💧 Agua (${b.agua || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('agua')">Beber</button></div>
        <div class="action-item"><div><strong>☕ Energizante/Café (${b.cafe || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('cafe')">Tomar</button></div>
        <div class="action-item"><div><strong>🥛 Leche (${b.leche || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('leche')">Tomar</button></div>
        <div class="action-item"><div><strong>🐟 Pescado (${b.pescado || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('pescado')">Comer</button></div>
        <div class="action-item"><div><strong>🩹 Botiquín (${b.botiquin || 0})</strong></div><button class="action-btn" onclick="PhoneUI.useItem('botiquin')">Usar</button></div>
        <div class="action-item"><div><strong>🔦 Linterna (${b.linterna || 0})</strong></div><button class="action-btn" onclick="PhoneUI.toggleFlashlight()">${state.flashlightOn ? "Apagar" : "Encender"}</button></div>
        ${(b.cuchillo || 0) > 0 ? `<div class="action-item"><div><strong>🔪 Cuchillo</strong></div><button class="action-btn" onclick="PhoneUI.toggleWeapon('cuchillo')">${state.player.equippedWeapon === "cuchillo" ? "Guardar" : "Equipar"}</button></div>` : ""}
        ${(b.pistola || 0) > 0 ? `<div class="action-item"><div><strong>🔫 Pistola</strong></div><button class="action-btn danger" onclick="PhoneUI.toggleWeapon('pistola')">${state.player.equippedWeapon === "pistola" ? "Guardar" : "Equipar"}</button></div>` : ""}
        <div class="action-item"><div><strong>🦴 Hueso (${b.hueso || 0}) · 🪣 Balde (${b.balde || 0}) · 🪢 Cuerda (${b.cuerda || 0}) · 🔨 Martillo (${b.martillo || 0})</strong></div></div>
      `;
    } else if (this.tab === "bank") {
      el.innerHTML = `<div class="action-item"><div><strong>Saldo</strong><small style="color:#4ade80;font-size:16px;font-weight:800;">${fmtCOP(state.player.money)}</small></div></div>`;
    } else if (this.tab === "stats") {
      el.innerHTML = `<div class="stat-box"><strong>🏆 Nivel ${state.player.level}</strong><small>Poder: ${state.player.power} · Fuerza: ${state.player.strength} · ${state.isHost ? "🌐 Host Sala" : "⚡ Cliente"}</small></div>`;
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
    ctx.fillStyle = "#2563eb"; ctx.fillRect(mapX(GAME_CONFIG.riverMinX), 0, mapX(GAME_CONFIG.riverMaxX) - mapX(GAME_CONFIG.riverMinX), h);
    ctx.fillStyle = "#475569"; ctx.fillRect(0, mapZ(-7), w, mapZ(7) - mapZ(-7));
    const myHouseId = getMyOwnedHouseId();
    World3D.places.forEach(p => {
      if (p.id === myHouseId) ctx.fillText("🏠", mapX(p.x), mapZ(p.z));
      else if (p.emoji && p.type !== "house") ctx.fillText(p.emoji, mapX(p.x), mapZ(p.z));
    });
    if (state.gpsTarget) {
      ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(mapX(state.player.x), mapZ(state.player.z));
      ctx.lineTo(mapX(state.gpsTarget.x), mapZ(state.gpsTarget.z));
      ctx.stroke();
    }
    ctx.fillStyle = "#22c55e"; ctx.beginPath(); ctx.arc(mapX(state.player.x), mapZ(state.player.z), 5, 0, Math.PI * 2); ctx.fill();
  }
};

function drawMiniMap() {
  const c = document.getElementById("minimap-canvas");
  if (!c) return;
  const ctx = c.getContext("2d");
  const w = c.width, h = c.height, cx = w / 2, cy = h / 2;
  const scale = 1.6;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.fillStyle = "#166534";
  ctx.fillRect(0, 0, w, h);
  ctx.translate(cx, cy);
  ctx.rotate(state.player.rotY - Math.PI);
  const toX = (wx) => (wx - state.player.x) * scale;
  const toY = (wz) => (wz - state.player.z) * scale;
  ctx.fillStyle = "#0ea5e9";
  ctx.fillRect(toX(GAME_CONFIG.riverMinX), -300, (GAME_CONFIG.riverMaxX - GAME_CONFIG.riverMinX) * scale, 600);
  ctx.fillStyle = "#334155";
  [-92, -46, 0, 46, 92].forEach(z => ctx.fillRect(-300, toY(z - 5), 600, 10 * scale));
  [-110, -68, -26, 26, 68, 110].forEach(x => ctx.fillRect(toX(x - 4.5), -300, 9 * scale, 600));
  const myHouseId = getMyOwnedHouseId();
  World3D.places.forEach(p => {
    if (p.type === "house" && p.id === myHouseId) {
      ctx.fillStyle = "#facc15"; ctx.beginPath(); ctx.arc(toX(p.x), toY(p.z), 5, 0, Math.PI * 2); ctx.fill();
    } else if (["shop", "hardware", "workshop", "hospital", "governor", "police_station"].includes(p.type)) {
      ctx.fillStyle = "rgba(255,255,255,0.65)"; ctx.fillRect(toX(p.x) - 2.5, toY(p.z) - 2.5, 5, 5);
    }
  });
  if (state.gpsTarget) {
    ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2.5; ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(toX(state.gpsTarget.x), toY(state.gpsTarget.z)); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = "#22c55e";
  ctx.beginPath(); ctx.moveTo(cx, cy - 8); ctx.lineTo(cx - 5, cy + 6); ctx.lineTo(cx + 5, cy + 6); ctx.closePath(); ctx.fill();
}

const Game = {
  lastSave: 0, lastNet: 0, lastHostPush: 0,
  toggleFullscreen() { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); else document.exitFullscreen?.().catch(() => {}); },
  getSectorLabel() { return `${state.player.x < 0 ? "Pueblo" : "Orden"} · ${state.player.z < -26 ? "Calle Norte" : state.player.z > 24 ? "Calle Sur" : "Av. Principal"}`; },
  saveProfile() {
    const key = state.player.user; if (!key) return;
    state.player.lastSeen = serverNow();
    const p = { ...state.player };
    NetSync.saveUserProfile(key, p);
    localStorage.setItem("db_user_" + key, JSON.stringify({ ...JSON.parse(localStorage.getItem("db_user_" + key) || "{}"), profile: p }));
  },
  buyItem(key, price, label) {
    if (state.player.money < price) return showToast(`Necesitas ${fmtCOP(price)}`);
    state.player.money -= price; state.player.bag[key] = (state.player.bag[key] || 0) + 1;
    SoundFX.coin(); showToast(`✅ Compraste ${label}`); this.saveProfile(); this.updateHUD();
  },
  sellItem(key, price, label) {
    if ((state.player.bag[key] || 0) <= 0) return showToast(`No tienes ${label} para vender`);
    state.player.bag[key]--; state.player.money += price;
    SoundFX.coin(); showToast(`💸 Vendiste ${label} (+${fmtCOP(price)})`); this.saveProfile(); this.updateHUD();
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
    const range = isGun ? 32 : 4.5;
    const dmg = isGun ? 35 : (w === "cuchillo" ? 24 : 12 + Math.floor(state.player.strength * 0.4));
    if (isGun) { SoundFX.shot(); World3D.spawnTracer(state.player.x, state.player.z, state.player.rotY); } else SoundFX.hit();

    let hitSomething = false;

    World3D.npcs.forEach(n => {
      if (!n.dead && Math.hypot(n.mesh.position.x - state.player.x, n.mesh.position.z - state.player.z) <= range) {
        hitSomething = true;
        n.hp = Math.max(0, (n.hp ?? 100) - dmg);
        state.player.wantedUntil = serverNow() + 35000;
        if (n.hp <= 0) {
          n.dead = true; n.respawnAt = serverNow() + 10000; n.mesh.visible = false;
          state.player.money += 1800; SoundFX.coin();
          showToast(`💀 Ciudadano eliminado · Recompensa +$1.800`);
          this.saveProfile(); this.updateHUD();
        } else {
          showToast(`💥 -${dmg} daño (Vida NPC: ${n.hp})`);
        }
      }
    });

    World3D.policeBots.forEach(pb => {
      if (!pb.dead && Math.hypot(pb.mesh.position.x - state.player.x, pb.mesh.position.z - state.player.z) <= range) {
        hitSomething = true;
        pb.hp = Math.max(0, (pb.hp ?? 100) - dmg);
        state.player.wantedUntil = serverNow() + 45000;
        if (pb.hp <= 0) {
          pb.dead = true; pb.respawnAt = serverNow() + 8000; pb.mesh.visible = false;
          state.player.money += 4000; SoundFX.coin();
          showToast(`👮 Policía eliminado · Recompensa +$4.000`);
          this.saveProfile(); this.updateHUD();
        } else {
          showToast(`💥 -${dmg} daño (Vida Policía: ${pb.hp})`);
        }
        NetSync.updateEntityDamage("policeBots", pb.id, pb.hp, pb.dead);
      }
    });

    World3D.policeCars.forEach(pc => {
      if (!pc.dead && Math.hypot(pc.mesh.position.x - state.player.x, pc.mesh.position.z - state.player.z) <= range + 1.5) {
        hitSomething = true;
        pc.hp = Math.max(0, (pc.hp ?? 150) - dmg);
        state.player.wantedUntil = serverNow() + 45000;
        if (pc.hp <= 0) {
          pc.dead = true; pc.respawnAt = serverNow() + 12000; pc.mesh.visible = false;
          state.player.money += 7500; SoundFX.coin();
          showToast(`🚓 ¡Patrulla destruida! · Recompensa +$7.500`);
          this.saveProfile(); this.updateHUD();
        } else {
          showToast(`💥 -${dmg} daño (Patrulla: ${pc.hp} HP)`);
        }
        NetSync.updateEntityDamage("policeCars", pc.id, pc.hp, pc.dead);
      }
    });

    if (!hitSomething && isGun) showToast("🔫 Disparo al aire (sin objetivo en rango)");
  },
  runTimedAction(type, label, durMs, onDone) {
    if (state.busyAction) return;
    state.busyAction = type;
    const wrap = document.getElementById("action-bar-wrap"), fill = document.getElementById("action-bar-fill"), lbl = document.getElementById("action-bar-label");
    wrap.classList.remove("hidden");
    const start = Date.now();
    const tick = setInterval(() => {
      const elapsed = Date.now() - start;
      fill.style.width = `${Math.min(100, (elapsed / durMs) * 100)}%`;
      lbl.textContent = `${label}... ${Math.max(0, Math.ceil((durMs - elapsed) / 1000))}s`;
      if (elapsed >= durMs) {
        clearInterval(tick); wrap.classList.add("hidden"); state.busyAction = null;
        if (onDone) onDone();
      }
    }, 100);
  },
  cycleCamera() { state.camMode = (state.camMode + 1) % 3; document.getElementById("cam-label").textContent = ["N", "A", "C"][state.camMode]; },
  openChatPrompt() {
    const txt = prompt("Mensaje visible encima de ti:");
    if (!txt) return;
    state.chatBubbles[state.playerId] = { text: txt.slice(0, 60), ts: serverNow() };
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
  },
  closeModal() { document.getElementById("action-modal").classList.add("hidden"); },
  openModal(title, html) { document.getElementById("modal-title").textContent = title; document.getElementById("modal-body").innerHTML = html; document.getElementById("action-modal").classList.remove("hidden"); },
  buyProperty(id, price) {
    if (state.player.money < price) return showToast(`Necesitas ${fmtCOP(price)}`);
    state.player.money -= price; state.player.power += 25;
    NetSync.saveHouse(id, { progress: 0, owner: state.player.user, residents: [] });
    SoundFX.coin(); showToast("🏠 ¡Casa/Lote comprado!");
    this.saveProfile(); this.updateHUD(); this.closeModal();
  },
  workHouse(id) {
    this.closeModal();
    this.runTimedAction("work", "🧱 Trabajando en obra", 3500, () => {
      const h = state.houses[id] || { progress: 10, owner: null, residents: [] };
      h.progress = Math.min(100, h.progress + 20);
      state.player.money += 5500; NetSync.saveHouse(id, h);
      SoundFX.coin(); showToast(`🧱 +$5.500 · Obra al ${h.progress}%`);
      this.saveProfile(); this.updateHUD();
    });
  },
  async interact() {
    const t = state.nearbyTarget;
    if (!t || state.busyAction) return;
    if (t.type === "house") {
      const h = state.houses[t.id] || { progress: t.kind === "bot_work" ? 10 : 0, owner: null };
      if (!h.owner && t.kind === "bot_work") this.openModal(t.label, `<button class="btn-primary" onclick="Game.workHouse('${t.id}')">🧱 Trabajar (+$5.500)</button>`);
      else if (!h.owner) this.openModal(t.label, `<p>${fmtCOP(t.price)}</p><button class="btn-primary" onclick="Game.buyProperty('${t.id}', ${t.price})">💰 Comprar</button>`);
      else this.openModal("Propiedad Privada", `<p>Pertenece a <b>@${h.owner}</b>.</p>`);
    } else if (t.type === "flag") { NetSync.setFlag(state.player.faction); SoundFX.coin(); showToast("🚩 ¡Bandera reclamada!"); }
    else if (t.type === "shop") this.openModal(t.label, `<div class="action-item"><strong>🍞 Pan ($2.000)</strong><button class="action-btn" onclick="Game.buyItem('pan',2000,'Pan')">Comprar</button></div><div class="action-item"><strong>💧 Agua ($1.500)</strong><button class="action-btn" onclick="Game.buyItem('agua',1500,'Agua')">Comprar</button></div><div class="action-item"><strong>🦴 Hueso ($1.500)</strong><button class="action-btn" onclick="Game.buyItem('hueso',1500,'Hueso')">Comprar</button></div>`);
    else if (t.type === "governor") this.openModal(t.label, `<div class="action-item"><strong>💵 Subsidio ($2.500)</strong><button class="action-btn" onclick="state.player.money+=2500;SoundFX.coin();showToast('+$2.500');Game.saveProfile();Game.updateHUD();Game.closeModal();">Reclamar</button></div>`);
    else if (t.type === "hospital") this.openModal(t.label, `<div class="action-item"><strong>🩺 Curar ($3.500)</strong><button class="action-btn" onclick="if(state.player.money>=3500){state.player.money-=3500;state.player.hp=getMaxHP();SoundFX.coin();Game.saveProfile();Game.updateHUD();Game.closeModal();}">Curar</button></div>`);
  },
  toggleMyCar() {}, storeCurrentCar() {}, exitVehicle() {},
  triggerDeath() { state.dead = true; document.getElementById("death-screen").classList.remove("hidden"); },
  respawnAfterDown() { state.dead = false; state.player.hp = getMaxHP(); state.player.x = state.player.faction === "pueblo" ? -89 : 89; state.player.z = 11; document.getElementById("death-screen").classList.add("hidden"); this.updateHUD(); },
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
  }
};

function setupControls() {
  const joyZone = document.getElementById("joystick-zone"), stick = document.getElementById("joystick-stick");
  const camZone = document.getElementById("camera-drag-zone"), sprintBtn = document.getElementById("btn-sprint");
  document.getElementById("btn-attack").addEventListener("pointerdown", e => { e.preventDefault(); Game.useWeapon(); });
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

function updateLabels() {
  const layer = document.getElementById("labels-layer");
  if (!layer || !World3D.camera) return;
  let html = "";
  const proj = (x, y, z) => {
    const v = new THREE.Vector3(x, y, z).project(World3D.camera);
    return v.z > 1 ? null : { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
  };
  World3D.places.forEach(p => {
    if (Math.hypot(p.x - state.player.x, p.z - state.player.z) < 26) {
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
  if (!state.started || state.dead || !World3D.renderer || !World3D.playerMesh) return;

  const inputMag = Math.hypot(joy.x, joy.y);
  let moveSpeed = 0;
  if (inputMag > 0.08 && !state.busyAction) {
    const baseSpeed = state.sprinting ? GAME_CONFIG.sprintSpeed * 1.65 : GAME_CONFIG.walkSpeed;
    moveSpeed = baseSpeed * inputMag;
    const fwdX = -Math.sin(World3D.camYawOffset), fwdZ = -Math.cos(World3D.camYawOffset);
    const rgtX = Math.cos(World3D.camYawOffset), rgtZ = -Math.sin(World3D.camYawOffset);
    const dirX = fwdX * (-joy.y) + rgtX * joy.x, dirZ = fwdZ * (-joy.y) + rgtZ * joy.x;
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = state.player.x + (dirX / len) * moveSpeed * dt, nz = state.player.z + (dirZ / len) * moveSpeed * dt;
    if (World3D.canMoveTo(nx, nz)) { state.player.x = nx; state.player.z = nz; }
    state.player.rotY = Math.atan2(dirX, dirZ);
  }
  World3D.playerMesh.position.set(state.player.x, 0, state.player.z);
  World3D.playerMesh.rotation.y = state.player.rotY;
  World3D.animateHumanoid(World3D.playerMesh, moveSpeed, dt);

  World3D.tracers = World3D.tracers.filter(tr => {
    tr.life -= dt; if (tr.life <= 0) { World3D.scene.remove(tr.mesh); return false; } return true;
  });

  const camDist = state.camMode === 1 ? 26 : state.camMode === 2 ? 7 : 13;
  const camH = state.camMode === 1 ? 28 : state.camMode === 2 ? 4.5 : 7.5;
  World3D.camera.position.set(state.player.x + Math.sin(World3D.camYawOffset) * camDist, camH, state.player.z + Math.cos(World3D.camYawOffset) * camDist);
  World3D.camera.lookAt(state.player.x, 1.8, state.player.z);

  let found = null;
  for (const p of World3D.places) {
    if (Math.hypot(p.x - state.player.x, p.z - state.player.z) < p.radius) { found = p; break; }
  }
  state.nearbyTarget = found;
  const ib = document.getElementById("interact-btn");
  if (found && !state.busyAction) { document.getElementById("interact-text").textContent = found.label; ib.classList.remove("hidden"); } else ib.classList.add("hidden");

  if (now - Game.lastNet > GAME_CONFIG.netPlayerMs) {
    Game.lastNet = now;
    NetSync.updateMyPosition(state.player.x, state.player.z, state.player.rotY);
    Game.updateHUD();
  }
  drawMiniMap();
  updateLabels();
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
