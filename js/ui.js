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
          bag: {
            pan: 2, agua: 2, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 1,
            botiquin: 0, ganzua: 1, balde: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0,
            pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0
          },
          hasDog: false, equippedWeapon: null, rodUses: 0,
          ownedCar: null, garagedCars: [], children: [], contacts: [], wantedUntil: 0,
          lastSeen: Date.now(),
          x: this.faction === "pueblo" ? -38 : 38, z: 0, rotY: this.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2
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
    } catch (_) {
      this.error("Error de conexión. Intenta de nuevo.");
    } finally {
      btn.disabled = false;
    }
  },

  enterGame(profile) {
    state.player = {
      ...state.player, ...profile,
      bag: {
        pan: 0, agua: 0, jugo: 0, galletas: 0, cafe: 0, leche: 0, hueso: 0,
        botiquin: 0, ganzua: 0, balde: 0, cuerda: 0, linterna: 0, martillo: 0, clavos: 0,
        pescado: 0, cosecha: 0, cuchillo: 0, pistola: 0, ...(profile.bag || {})
      },
      garagedCars: (profile.garagedCars || []).slice(0, 1),
      contacts: profile.contacts || [], children: profile.children || [],
      lastSeen: Date.now()
    };
    state.player.hp = Math.max(35, state.player.hp || getMaxHP());
    state.copHits = 0; state.lastCopHitAt = 0;
    if (state.player.level >= 10) state.player.verified = true;
    state.playerId = "u_" + state.player.user;
    state.started = true;

    if (document.getElementById("auth-remember")?.checked) localStorage.setItem("db_last_session", state.player.user);
    else localStorage.removeItem("db_last_session");

    document.getElementById("auth-screen").classList.add("hidden");
    document.getElementById("hud").classList.remove("hidden");
    if (state.player.ownedCar || state.player.garagedCars.length > 0) document.getElementById("btn-spawn-car").classList.remove("hidden");

    World3D.init();
    World3D.updateHouseVisuals();
    World3D.updateFlagVisual();
    World3D.restoreGaragedCars();
    if (state.player.hasDog) World3D.spawnPetDog();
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

  setGpsGuide(x, z, label) {
    state.gpsTarget = { x, z, label };
    if (window.World3D && World3D.setGpsBeam) World3D.setGpsBeam(x, z);
    showToast(`🧭 GPS guiando a: ${label}`);
    this.render();
  },
  clearGpsGuide() {
    state.gpsTarget = null;
    if (window.World3D && World3D.setGpsBeam) World3D.setGpsBeam(null, null);
    showToast("GPS desactivado");
    this.render();
  },

  togglePoliceRole() {
    if (state.player.level < 10) return showToast("Requiere Nivel 10 para ser Policía.");
    state.player.isPolice = !state.player.isPolice;
    if (state.player.isPolice && state.player.bag.pistola <= 0) {
      state.player.bag.pistola = 1; state.player.equippedWeapon = "pistola"; Game.updateWeaponButton();
    }
    showToast(state.player.isPolice ? "👮 Ahora estás de servicio como Policía Oficial" : "Saliste de servicio policial");
    Game.saveProfile(); Game.updateHUD(); this.render();
  },

  publish() {
    const inp = document.getElementById("post-input");
    const txt = (inp?.value || "").trim();
    if (!txt) return;
    NetSync.publishPost({ author: state.player.name, faction: state.player.faction, verified: state.player.verified || state.player.level >= 10, type: "user", scope: this.socialFilter, text: txt.slice(0, 140) });
    inp.value = ""; SoundFX.play(660, 0.06);
  },

  sendSOS() {
    NetSync.publishPost({ author: state.player.name, faction: state.player.faction, type: "alert", scope: "city", text: `🆘 Ayuda en ${Game.getSectorLabel()}` });
    SoundFX.alert(); showToast("Alerta enviada");
  },

  addContact(u, name) {
    const key = cleanUser(u);
    if (!key || key === state.player.user) return;
    if (!state.player.contacts.find(c => c.user === key)) {
      state.player.contacts.push({ user: key, name: name || u });
      Game.saveProfile(); showToast(`✅ ${name || u} agregado`);
    }
    this.render();
  },

  giveCashPrompt(toUser) {
    const amt = Math.floor(Number(prompt(`¿Cuánta plata en COP le das a @${toUser}?`) || 0));
    if (amt <= 0 || amt > state.player.money) return showToast("Monto inválido o insuficiente");
    state.player.money -= amt;
    NetSync.sendTransfer(toUser, amt);
    Game.saveProfile(); Game.updateHUD(); SoundFX.coin();
    showToast(`💸 Le diste ${fmtCOP(amt)} a @${toUser}`);
  },

  openChat(u) { NetSync.openPrivateChat(u); this.render(); },
  sendPM() {
    const inp = document.getElementById("pm-input");
    const txt = (inp?.value || "").trim();
    if (!txt || !state.activeChatPeer) return;
    NetSync.sendPrivateMsg(state.activeChatPeer, txt.slice(0, 160));
    inp.value = ""; SoundFX.play(700, 0.06);
  },

  equipWeapon(w) {
    state.player.equippedWeapon = state.player.equippedWeapon === w ? null : w;
    Game.updateWeaponButton(); Game.saveProfile(); this.render();
  },

  useItem(key) {
    if (state.busyAction) return showToast("Termina tu acción actual primero");
    if (!state.player.bag[key] || state.player.bag[key] <= 0) return;
    this.close();
    const foodMap = {
      pan: { gain: 40, type: "hunger", txt: "🍞 Comiendo pan" },
      galletas: { gain: 25, type: "hunger", txt: "🍪 Comiendo galletas" },
      pescado: { gain: 50, type: "hunger", txt: "🐟 Comiendo pescado" },
      cosecha: { gain: 35, type: "hunger", txt: "🌾 Comiendo cosecha" },
      agua: { gain: 50, type: "thirst", txt: "💧 Tomando agua" },
      jugo: { gain: 45, type: "thirst", txt: "🧃 Tomando jugo" },
      cafe: { gain: 35, type: "energy", txt: "☕ Tomando café" },
      leche: { gain: 40, type: "both", txt: "🥛 Tomando leche fresca" }
    };
    if (foodMap[key]) {
      state.player.bag[key]--;
      const info = foodMap[key];
      Game.runTimedAction(info.type === "thirst" ? "drink" : "eat", info.txt, 2500, () => {
        if (info.type === "hunger") state.player.hunger = Math.min(100, state.player.hunger + info.gain);
        if (info.type === "thirst") state.player.thirst = Math.min(100, state.player.thirst + info.gain);
        if (info.type === "energy") state.player.energy = Math.min(100, state.player.energy + info.gain);
        if (info.type === "both") { state.player.hunger = Math.min(100, state.player.hunger + 35); state.player.thirst = Math.min(100, state.player.thirst + 35); state.player.hp = Math.min(getMaxHP(), state.player.hp + 15); }
        state.player.energy = Math.min(100, state.player.energy + 10);
        SoundFX.coin(); showToast(`✅ Usaste ${key}`);
        Game.saveProfile(); Game.updateHUD();
      });
    } else if (key === "botiquin") {
      state.player.bag.botiquin--;
      state.player.hp = Math.min(getMaxHP(), state.player.hp + 60);
      SoundFX.coin(); showToast("🩹 +60 Vida");
      Game.saveProfile(); Game.updateHUD();
    }
  },

  transfer() {
    const to = cleanUser(document.getElementById("bank-to")?.value || "");
    const amt = Math.floor(Number(document.getElementById("bank-amt")?.value || 0));
    if (!to || to === state.player.user) return showToast("Usuario destino inválido");
    if (amt <= 0 || amt > state.player.money) return showToast("Monto inválido o insuficiente");
    state.player.money -= amt;
    NetSync.sendTransfer(to, amt);
    Game.saveProfile(); Game.updateHUD(); SoundFX.coin();
    showToast(`Enviaste ${fmtCOP(amt)} a @${to}`); this.render();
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
        <div class="row-input"><input id="post-input" maxlength="140" placeholder="Publicar en el muro (dura 2 días)..." /><button class="action-btn" onclick="PhoneUI.publish()">Enviar</button></div>
        <button class="action-btn" style="background:#dc2626" onclick="PhoneUI.sendSOS()">🆘 Botón de Pánico</button>
        ${posts.map(p => `
          <div class="post-card ${p.type === "alert" ? "alert" : p.faction}">
            <div class="post-meta">
              ${p.author || "Sistema"} ${p.verified ? "✓" : ""} · ${p.type === "alert" ? "⏳ 2h" : "📅 48h"}
              ${(p.author === state.player.name || state.player.level >= 10) ? `<button class="mini-btn" style="float:right;padding:2px 6px;" onclick="NetSync.deletePost('${p.id}')">🗑️</button>` : ""}
            </div>
            <div class="post-text">${(p.text || "").replace(/</g, "&lt;")}</div>
          </div>`).join("") || "<small>Sin publicaciones.</small>"}
      `;
    } else if (this.tab === "stats") {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const weeklyProfiles = Object.values(state.allUsers || {}).map(u => u.profile).filter(p => p && (p.lastSeen || 0) >= weekAgo);
      if (!weeklyProfiles.find(p => p.user === state.player.user)) weeklyProfiles.push(state.player);
      const pStats = weeklyProfiles.filter(u => u.faction === "pueblo");
      const oStats = weeklyProfiles.filter(u => u.faction === "orden");
      const pScore = pStats.reduce((a, b) => a + (b.power || 0), 0) + (state.bridgeFlag === "pueblo" ? 100 : 0);
      const oScore = oStats.reduce((a, b) => a + (b.power || 0), 0) + (state.bridgeFlag === "orden" ? 100 : 0);
      const winner = pScore === oScore ? "Empate" : pScore > oScore ? "🟡 Ciudad Pueblo" : "🔵 Ciudad Orden";
      el.innerHTML = `
        <div class="stat-box">
          <strong>🏆 Mejor Ciudad (últimos 7 días): ${winner}</strong>
          <div class="stat-grid">
            <div class="stat-card"><strong style="color:#facc15">Pueblo</strong><br/><small>${pStats.length} act. · ${pScore} pts</small></div>
            <div class="stat-card"><strong style="color:#60a5fa">Orden</strong><br/><small>${oStats.length} act. · ${oScore} pts</small></div>
          </div>
        </div>
        <div class="stat-box">
          <strong>🐕 Mascota</strong><br/>
          <small>${state.player.hasDog ? "✅ Tienes un perro fiel que te sigue y defiende." : "Encuentra un perro callejero y dómale con un 🦴 Hueso."}</small>
        </div>
        <div class="stat-box">
          <strong>👮 Cuerpo de Policía (Nivel 10+)</strong>
          ${state.player.level >= 10
            ? `<button class="btn-primary" onclick="PhoneUI.togglePoliceRole()">${state.player.isPolice ? "Salir de servicio policial" : "Entrar como Policía Oficial"}</button>`
            : `<button class="btn-primary" disabled style="opacity:0.5">🔒 Requiere Nivel 10 (Tienes Nv ${state.player.level})</button>`}
        </div>
      `;
    } else if (this.tab === "contacts") {
      const nearby = Object.values(state.otherPlayers).filter(op => Math.hypot(op.x - state.player.x, op.z - state.player.z) < 22);
      if (state.activeChatPeer) {
        el.innerHTML = `
          <button class="mini-btn" onclick="state.activeChatPeer=null; PhoneUI.render()">← Volver</button>
          <div style="display:flex;flex-direction:column;gap:6px;max-height:190px;overflow-y:auto;">
            ${state.privateMessages.map(m => `<div class="post-card ${m.from === state.player.user ? "pueblo" : ""}"><div class="post-meta">${m.name || m.from}</div><div class="post-text">${(m.text || "").replace(/</g, "&lt;")}</div></div>`).join("") || "<small>Inicia el chat.</small>"}
          </div>
          <div class="row-input"><input id="pm-input" placeholder="Mensaje..." /><button class="action-btn" onclick="PhoneUI.sendPM()">Enviar</button></div>
        `;
      } else {
        el.innerHTML = `
          <strong style="font-size:12px;color:#fde68a;">Cerca de ti:</strong>
          ${nearby.map(n => `<div class="action-item"><div><strong>${n.name}</strong><small>${n.faction === "orden" ? "Azul" : "Amarillo"}</small></div><div class="btn-group"><button class="action-btn" onclick="PhoneUI.giveCashPrompt('${n.user || n.name}')">💸 Dar plata</button><button class="action-btn" onclick="PhoneUI.addContact('${n.user || n.name}', '${n.name}')">➕ Agendar</button></div></div>`).join("") || "<small style='color:#94a3b8'>Acércate a otro jugador.</small>"}
          <strong style="font-size:12px;color:#93c5fd;margin-top:6px;">Mis Contactos:</strong>
          ${state.player.contacts.map(c => `<div class="action-item"><div><strong>${c.name}</strong><small>@${c.user}</small></div><div class="btn-group"><button class="action-btn" onclick="PhoneUI.openChat('${c.user}')">💬 Chat</button><button class="action-btn" onclick="PhoneUI.giveCashPrompt('${c.user}')">💸 Dar plata</button></div></div>`).join("") || "<small style='color:#94a3b8'>Sin contactos.</small>"}
        `;
      }
    } else if (this.tab === "gps") {
      const myHouseId = getMyHouseId();
      const myHouse = myHouseId ? World3D.places.find(p => p.id === myHouseId) : null;
      const guides = [
        { label: "Mi Casa", x: myHouse?.x, z: myHouse?.z, emoji: "🏠" },
        { label: "Tienda Pueblo", x: -36, z: -12, emoji: "🏪" },
        { label: "Tienda Orden", x: 36, z: -12, emoji: "🏪" },
        { label: "Taller Pueblo", x: -34, z: 12, emoji: "🔧" },
        { label: "Taller Orden", x: 34, z: 12, emoji: "🔧" },
        { label: "Hospital Pueblo", x: -76, z: 12, emoji: "🏥" },
        { label: "Clínica Orden", x: 76, z: 12, emoji: "🏥" },
        { label: "Pesca Pueblo", x: -16, z: -24, emoji: "🎣" },
        { label: "Finca Pública", x: -96, z: 22, emoji: "🐄" },
        { label: "Puente", x: 0, z: 0, emoji: "🚩" }
      ].filter(g => g.x != null);

      el.innerHTML = `
        <canvas id="gps-canvas" width="340" height="270"></canvas>
        <div style="display:flex;flex-wrap:wrap;gap:4px;justify-content:center;margin-top:6px;">
          ${guides.map(g => `<button class="mini-btn" onclick="PhoneUI.setGpsGuide(${g.x}, ${g.z}, '${g.label}')">${g.emoji} ${g.label}</button>`).join("")}
          ${state.gpsTarget ? `<button class="mini-btn" style="background:#7f1d1d" onclick="PhoneUI.clearGpsGuide()">✕ Quitar Guía</button>` : ""}
        </div>
      `;
      this.drawGPS();
    } else if (this.tab === "bag") {
      const b = state.player.bag;
      el.innerHTML = `
        <div class="action-item"><div><strong>🍞 Pan (${b.pan || 0})</strong><small>+40 Hambre</small></div><button class="action-btn" onclick="PhoneUI.useItem('pan')">Comer</button></div>
        <div class="action-item"><div><strong>💧 Agua (${b.agua || 0})</strong><small>+50 Sed</small></div><button class="action-btn" onclick="PhoneUI.useItem('agua')">Beber</button></div>
        <div class="action-item"><div><strong>🧃 Jugo (${b.jugo || 0})</strong><small>+45 Sed</small></div><button class="action-btn" onclick="PhoneUI.useItem('jugo')">Beber</button></div>
        <div class="action-item"><div><strong>🍪 Galletas (${b.galletas || 0})</strong><small>+25 Hambre</small></div><button class="action-btn" onclick="PhoneUI.useItem('galletas')">Comer</button></div>
        <div class="action-item"><div><strong>☕ Café (${b.cafe || 0})</strong><small>+35 Energía</small></div><button class="action-btn" onclick="PhoneUI.useItem('cafe')">Tomar</button></div>
        <div class="action-item"><div><strong>🥛 Leche (${b.leche || 0})</strong><small>Ordeñada en la Finca</small></div><button class="action-btn" onclick="PhoneUI.useItem('leche')">Tomar</button></div>
        <div class="action-item"><div><strong>🐟 Pescado (${b.pescado || 0})</strong><small>+50 Hambre / vender</small></div><button class="action-btn" onclick="PhoneUI.useItem('pescado')">Comer</button></div>
        <div class="action-item"><div><strong>🌾 Cosecha (${b.cosecha || 0})</strong><small>+35 Hambre / vender</small></div><button class="action-btn" onclick="PhoneUI.useItem('cosecha')">Comer</button></div>
        <div class="action-item"><div><strong>🩹 Botiquín (${b.botiquin || 0})</strong><small>+60 Vida</small></div><button class="action-btn" onclick="PhoneUI.useItem('botiquin')">Usar</button></div>
        <div class="action-item"><div><strong>🦴 Hueso (${b.hueso || 0})</strong><small>Para domar perros callejeros</small></div></div>
        <div class="action-item"><div><strong>🪣 Balde (${b.balde || 0})</strong><small>Para ordeñar vacas</small></div></div>
        <div class="action-item"><div><strong>🧰 Ganzúa (${b.ganzua || 0})</strong><small>Abrir carros</small></div></div>
        <div class="action-item"><div><strong>🛠️ Herramientas</strong><small>Cuerda: ${b.cuerda||0} · Linterna: ${b.linterna||0} · Martillo: ${b.martillo||0} · Clavos: ${b.clavos||0}</small></div></div>
        ${b.cuchillo > 0 ? `<div class="action-item"><div><strong>🔪 Cuchillo</strong><small>Daño: ${15 + Math.floor(state.player.strength * 0.8)}</small></div><button class="action-btn dark" onclick="PhoneUI.equipWeapon('cuchillo')">${state.player.equippedWeapon === "cuchillo" ? "Guardar" : "Equipar"}</button></div>` : ""}
        ${b.pistola > 0 ? `<div class="action-item"><div><strong>🔫 Pistola</strong><small>Daño: 32 (largo alcance)</small></div><button class="action-btn dark" onclick="PhoneUI.equipWeapon('pistola')">${state.player.equippedWeapon === "pistola" ? "Guardar" : "Equipar"}</button></div>` : ""}
      `;
    } else if (this.tab === "bank") {
      el.innerHTML = `
        <div class="action-item"><div><strong>Saldo</strong><small style="color:#4ade80;font-size:16px;font-weight:800;">${fmtCOP(state.player.money)}</small></div></div>
        <div class="form-group"><label>Usuario destino</label><input id="bank-to" placeholder="usuario" /></div>
        <div class="form-group"><label>Monto en COP</label><input id="bank-amt" type="number" placeholder="5000" /></div>
        <button class="btn-primary" onclick="PhoneUI.transfer()">Enviar Transferencia</button>
      `;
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
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(mapX(GAME_CONFIG.riverMinX), 0, mapX(GAME_CONFIG.riverMaxX) - mapX(GAME_CONFIG.riverMinX), h);

    ctx.fillStyle = "#475569";
    ctx.fillRect(0, mapZ(-7), w, mapZ(7) - mapZ(-7));
    ctx.fillRect(0, mapZ(-46), mapX(GAME_CONFIG.riverMinX), 10);
    ctx.fillRect(mapX(GAME_CONFIG.riverMaxX), mapZ(-46), w - mapX(GAME_CONFIG.riverMaxX), 10);
    ctx.fillRect(0, mapZ(44), mapX(GAME_CONFIG.riverMinX), 10);
    ctx.fillRect(mapX(GAME_CONFIG.riverMaxX), mapZ(44), w - mapX(GAME_CONFIG.riverMaxX), 10);

    // Guía avanzada (línea verde punteada hacia el destino)
    if (state.gpsTarget) {
      ctx.save();
      ctx.strokeStyle = "#4ade80";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(mapX(state.player.x), mapZ(state.player.z));
      ctx.lineTo(mapX(state.gpsTarget.x), mapZ(state.gpsTarget.z));
      ctx.stroke();
      ctx.restore();
    }

    const myHouseId = getMyHouseId();
    ctx.font = "11px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    World3D.places.forEach(p => {
      if (p.id === myHouseId) ctx.fillText("🏡", mapX(p.x), mapZ(p.z));
      else if (p.emoji) ctx.fillText(p.emoji, mapX(p.x), mapZ(p.z));
    });
    if (state.activeMission) ctx.fillText("📦", mapX(state.activeMission.x), mapZ(state.activeMission.z));
    if (state.worldEvent) ctx.fillText("💰", mapX(state.worldEvent.x), mapZ(state.worldEvent.z));

    World3D.policeCars.forEach(pc => {
      if (pc.dead) return;
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(mapX(pc.mesh.position.x) - 3, mapZ(pc.mesh.position.z) - 3, 6, 6);
    });
    Object.values(state.otherPlayers).forEach(op => {
      ctx.fillStyle = op.faction === "orden" ? "#60a5fa" : "#facc15";
      ctx.beginPath(); ctx.arc(mapX(op.x), mapZ(op.z), 4.5, 0, Math.PI * 2); ctx.fill();
    });

    ctx.fillStyle = "#22c55e"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(mapX(state.player.x), mapZ(state.player.z), 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
};
