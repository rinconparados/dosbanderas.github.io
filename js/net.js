/* SINCRONIZACIÓN FIREBASE: HOST AUTOMÁTICO, ENTIDADES, DISPAROS, BOCINAS, RADIO, GUERRA Y ESCONDITES */
const NetSync = {
  db: null, enabled: false, _discSet: false, _chatRef: null, _chatCb: null, _lastHornSent: 0, _disconnectCarId: null,

  init() {
    if (this.enabled && this.db) return;
    try {
      firebase.initializeApp(FIREBASE_CONFIG);
      this.db = firebase.database();
      this.enabled = true;
      this.listenServerTime();
      this.listenHost();
      this.listenEntities();
      this.listenShots();
      this.listenHorns();
      this.listenPosts();
      this.listenPlayers();
      this.listenUsers();
      this.listenFlag();
      this.listenWar();
      this.listenGovFunds();
      this.listenHouses();
      this.listenTransfers();
      this.listenCombatHits();
      this.listenWorldEvent();
    } catch (err) {
      console.error("Error Firebase:", err);
    }
  },

  listenServerTime() {
    this.db.ref(".info/serverTimeOffset").on("value", snap => {
      state.serverTimeOffset = snap.val() || 0;
    });
  },

  listenHost() {
    const hostRef = this.db.ref("world/host");
    hostRef.on("value", snap => {
      const val = snap.val();
      state.hostId = val || null;
      if (!val && state.started && state.playerId) {
        hostRef.transaction(cur => cur || state.playerId).then(res => {
          if (res.committed && res.snapshot.val() === state.playerId) {
            state.isHost = true;
            hostRef.onDisconnect().remove();
          }
        });
      } else {
        state.isHost = (val === state.playerId);
        if (state.isHost) hostRef.onDisconnect().remove();
      }
    });
  },

  ensureHostClaim() {
    if (!this.enabled || !state.playerId) return;
    if (!state.hostId) {
      const hostRef = this.db.ref("world/host");
      hostRef.transaction(cur => cur || state.playerId).then(res => {
        if (res.committed && res.snapshot.val() === state.playerId) {
          state.isHost = true;
          hostRef.onDisconnect().remove();
        }
      });
    }
  },

  pushEntities() {
    if (!this.enabled || !state.isHost || !window.World3D) return;
    const armyCap = GAME_CONFIG.armyMaxHp || 450;
    const payload = {
      cars: {},
      policeCars: {},
      policeBots: {},
      armyBots: {},
      npcs: {},
      cows: {},
      bulls: {},
      dogs: {},
      ts: serverNow()
    };
    World3D.traffic.forEach(c => {
      if (!c.id || c.driver || c.saved) return;
      if (state.remoteEntities?.cars?.[c.id]?.drv) return;
      payload.cars[c.id] = { x: r1(c.mesh.position.x), z: r1(c.mesh.position.z), r: r1(c.mesh.rotation.y), p: c.parked ? 1 : 0 };
    });
    World3D.policeCars.forEach(pc => {
      payload.policeCars[pc.id] = { x: r1(pc.mesh.position.x), z: r1(pc.mesh.position.z), r: r1(pc.mesh.rotation.y), d: pc.dead ? 1 : 0, h: pc.hp };
    });
    World3D.policeBots.forEach(pb => {
      payload.policeBots[pb.id] = { x: r1(pb.mesh.position.x), z: r1(pb.mesh.position.z), r: r1(pb.mesh.rotation.y), d: pb.dead ? 1 : 0, h: pb.hp };
    });
    World3D.armyBots.forEach(a => {
      if (!a.id) return;
      payload.armyBots[a.id] = { x: r1(a.mesh.position.x), z: r1(a.mesh.position.z), r: r1(a.mesh.rotation.y), d: a.dead ? 1 : 0, h: a.hp ?? armyCap };
    });
    World3D.npcs.forEach(n => {
      payload.npcs[n.id] = { x: r1(n.mesh.position.x), z: r1(n.mesh.position.z), r: r1(n.mesh.rotation.y), d: n.dead ? 1 : 0, h: n.hp };
    });
    World3D.cows.forEach(c => {
      payload.cows[c.id] = { x: r1(c.mesh.position.x), z: r1(c.mesh.position.z), r: r1(c.mesh.rotation.y), d: c.dead ? 1 : 0, h: c.hp ?? 75 };
    });
    World3D.bulls.forEach(b => {
      payload.bulls[b.id] = { x: r1(b.mesh.position.x), z: r1(b.mesh.position.z), r: r1(b.mesh.rotation.y), d: b.dead ? 1 : 0, h: b.hp };
    });
    World3D.streetDogs.forEach(d => {
      payload.dogs[d.id] = { x: r1(d.mesh.position.x), z: r1(d.mesh.position.z), r: r1(d.mesh.rotation.y), t: d.tamed ? 1 : 0 };
    });
    const cars = payload.cars;
    delete payload.cars;
    this.db.ref("world/entities").update(payload);
    this.db.ref("world/entities/cars").update(cars);
  },

  listenEntities() {
    this.db.ref("world/entities").on("value", snap => {
      const data = snap.val();
      if (!data) return;
      state.remoteEntities = data;
    });
  },

  updateDrivenCar(carId, x, z, rotY, parked = false, sold = false) {
    if (!this.enabled || !carId) return;
    const ref = this.db.ref("world/entities/cars/" + carId);
    if (sold) {
      ref.update({ sold: 1, drv: null, p: 0 });
      if (this._disconnectCarId === carId) {
        ref.onDisconnect().cancel().catch(err => console.error("No se pudo cancelar la desconexión del carro vendido:", err));
        this._disconnectCarId = null;
      }
      return;
    }
    ref.update({
      x: r1(x), z: r1(z), r: r1(rotY), p: parked ? 1 : 0, drv: parked ? null : state.playerId, sold: 0
    });
    if (parked && this._disconnectCarId === carId) {
      ref.onDisconnect().cancel().catch(err => console.error("No se pudo cancelar la desconexión del carro:", err));
      this._disconnectCarId = null;
    } else if (!parked && this._disconnectCarId !== carId) {
      ref.onDisconnect().update({ drv: null, p: 1 }).catch(err => console.error("No se pudo preparar el carro al desconectar:", err));
      this._disconnectCarId = carId;
    }
  },

  updateEntityDamage(group, id, hp, dead) {
    if (!this.enabled || !id) return;
    this.db.ref(`world/entities/${group}/${id}`).update({ h: hp, d: dead ? 1 : 0 });
  },

  broadcastShot(x, z, rotY, isTank = false) {
    if (!this.enabled || !state.playerId) return;
    this.db.ref("shots").push({ by: state.playerId, byUser: state.player.user, x: r1(x), z: r1(z), r: r1(rotY), tank: isTank ? 1 : 0, ts: serverNow() });
  },

  listenShots() {
    this.db.ref("shots").limitToLast(12).on("child_added", snap => {
      const s = snap.val();
      if (!s || !state.started) return;
      if (s.by === state.playerId) return;
      if (serverNow() - (s.ts || 0) > 2500) return;
      state.otherAttackUntil[s.by] = serverNow() + 280;
      if (s.byUser) state.otherAttackUntil[s.byUser] = serverNow() + 280;
      if (window.World3D) {
        World3D.spawnTracer(s.x, s.z, s.r, !!s.tank);
        const dist = Math.hypot(s.x - state.player.x, s.z - state.player.z);
        SoundFX.shot(SoundFX.volForDist(dist, s.tank ? 85 : 55));
      }
    });
  },

  broadcastHorn(x, z) {
    if (!this.enabled || !state.playerId) return;
    const now = Date.now();
    if (now - this._lastHornSent < (GAME_CONFIG.audio?.hornCooldownMs || 320)) return;
    this._lastHornSent = now;
    this.db.ref("horns").push({ by: state.playerId, x: r1(x), z: r1(z), ts: serverNow() });
  },

  listenHorns() {
    this.db.ref("horns").limitToLast(10).on("child_added", snap => {
      const h = snap.val();
      if (!h || !state.started) return;
      if (h.by === state.playerId) return;
      if (serverNow() - (h.ts || 0) > 1500) return;
      const dist = Math.hypot(h.x - state.player.x, h.z - state.player.z);
      SoundFX.honk(SoundFX.volForDist(dist, 48));
    });
  },

  listenUsers() {
    this.db.ref("users").on("value", snap => { state.allUsers = snap.val() || {}; });
  },

  listenPosts() {
    this.db.ref("posts").limitToLast(45).on("value", snap => {
      const data = snap.val();
      if (!data) { state.socialPosts = []; return; }
      const now = serverNow();
      const valid = [];
      Object.entries(data).forEach(([id, val]) => {
        const isAuto = val.type === "alert" || val.author === "Sistema";
        const ttl = isAuto ? GAME_CONFIG.postTtlSystemMs : GAME_CONFIG.postTtlUserMs;
        if (now - (val.ts || 0) > ttl) {
          if (state.isHost) this.db.ref("posts/" + id).remove();
        } else {
          valid.push({ id, ...val });
        }
      });
      state.socialPosts = valid.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      if (!document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "social") PhoneUI.render();
    });
  },

  publishPost(post) {
    if (!this.enabled) return;
    this.db.ref("posts").push({ ...post, ts: serverNow() });
  },

  deletePost(key) {
    if (this.enabled && key) this.db.ref("posts/" + key).remove();
  },

  listenPlayers() {
    this.db.ref("players").on("value", snap => {
      const data = snap.val() || {};
      delete data[state.playerId];
      const now = serverNow();
      state.otherPlayers = Object.fromEntries(Object.entries(data).filter(([, p]) =>
        p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.z)) &&
        Number.isFinite(Number(p.ts)) && now - Number(p.ts) <= 15000
      ));
      Object.entries(state.otherPlayers).forEach(([id, p]) => {
        if (p.chat && p.chatTs && now - p.chatTs < 8000) {
          const cur = state.chatBubbles[id];
          if (!cur || p.chatTs > cur.ts) {
            state.chatBubbles[id] = { text: p.chat, ts: p.chatTs };
          }
        }
      });
      if (window.World3D && World3D.scene) World3D.syncOtherPlayers(state.otherPlayers);
    });
  },

  updateMyPosition(x, z, rotY, force = false) {
    if (!this.enabled || !state.started) return;
    const now = serverNow();
    const bubble = state.chatBubbles[state.playerId];
    const activeChat = bubble && (now - bubble.ts < 8000) ? bubble : null;
    const chatStr = activeChat ? activeChat.text : "";
    const chatTs = activeChat ? activeChat.ts : 0;
    const carId = state.inVehicle?.id || "";
    const carColor = state.player.ownedCar?.color || 0xef4444;
    const carNeon = state.player.ownedCar?.neon ? 1 : 0;
    const garageCar = state.player.garagedCar;
    const carParked = !carId && !!garageCar ? 1 : 0;
    const garageX = carParked ? r1(garageCar.x) : 0;
    const garageZ = carParked ? r1(garageCar.z) : 0;
    const garageRotY = carParked ? r1(garageCar.rotY || 0) : 0;
    const tank = state.player.inTank ? 1 : 0;
    const hasDog = state.player.hasDog ? 1 : 0;
    const hid = now < (state.player.hiddenUntil || 0) ? 1 : 0;
    const wnt = now < (state.player.wantedUntil || 0) ? 1 : 0;
    const spk = state.radioOn && (state.player.bag.parlante || 0) > 0 ? 1 : 0;
    const rst = state.radioStation || 0;
    const rStart = spk ? Math.round(state.radioSyncStart || 0) : 0;
    const rx = r1(x), rz = r1(z), rr = r1(rotY);

    const lp = state.lastSentPos;
    const unchanged = rx === lp.x && rz === lp.z && rr === lp.r && chatStr === lp.chat && chatTs === lp.chatTs && carId === lp.car && carColor === lp.carColor && carNeon === lp.carNeon && carParked === lp.carParked && garageX === lp.garageX && garageZ === lp.garageZ && garageRotY === lp.garageRotY && tank === lp.tank && hasDog === lp.dog && hid === lp.hid && wnt === lp.wnt && spk === lp.spk && rst === lp.rst && rStart === lp.rStart;
    if (!force && unchanged && now - (lp.ts || 0) < 5000) return;
    state.lastSentPos = { x: rx, z: rz, r: rr, chat: chatStr, chatTs, car: carId, carColor, carNeon, carParked, garageX, garageZ, garageRotY, tank, dog: hasDog, hid, wnt, spk, rst, rStart, ts: now };

    const ref = this.db.ref("players/" + state.playerId);
    ref.update({
      user: state.player.user, name: state.player.name, gender: state.player.gender || "hombre",
      faction: state.player.faction, verified: state.player.verified || state.player.level >= 10,
      isPolice: !!state.player.isPolice, power: state.player.power || 0, level: state.player.level || 1,
      carColor, carNeon, carParked, garageX, garageZ, garageRotY,
      hasDog, hid, wnt, spk, rst, rStart, tank,
      x: rx, z: rz, rotY: rr, carId,
      chat: chatStr, chatTs,
      ts: now
    });
    if (carId && state.inVehicle?.mesh) {
      this.updateDrivenCar(carId, state.inVehicle.mesh.position.x, state.inVehicle.mesh.position.z, state.inVehicle.mesh.rotation.y);
    }
    if (!this._discSet) {
      this._discSet = true;
      ref.onDisconnect().remove();
    }
  },

  spawnWorldEvent() {
    if (!this.enabled || !state.isHost) return;
    const ev = {
      x: 0, z: 0, reward: 95000, claimed: false, claimedBy: null, expiresAt: serverNow() + 90000
    };
    this.db.ref("world/event").set(ev);
    this.publishPost({ author: "Sistema", faction: "libre", type: "alert", scope: "global", text: "💰 ¡Camión blindado con $95.000 apareció en el puente!" });
  },

  listenWorldEvent() {
    this.db.ref("world/event").on("value", snap => {
      const ev = snap.val();
      if (!ev || ev.claimed || serverNow() > ev.expiresAt) {
        state.worldEvent = null;
        if (window.World3D) World3D.clearEventCrate();
        return;
      }
      state.worldEvent = ev;
      if (window.World3D && !World3D.eventCrateMesh) World3D.spawnEventCrate(ev.x, ev.z);
    });
  },

  async claimWorldEventOnce() {
    if (!state.worldEvent) return false;
    if (!this.enabled) { state.worldEvent = null; return true; }
    const res = await this.db.ref("world/event").transaction(cur => {
      if (!cur || cur.claimed) return;
      return { ...cur, claimed: true, claimedBy: state.player.user };
    });
    return !!(res.committed && res.snapshot.val()?.claimedBy === state.player.user);
  },

  listenCombatHits() {
    this.db.ref("combatHits").limitToLast(25).on("value", snap => {
      const data = snap.val();
      if (!data || !state.started || state.dead) return;
      Object.entries(data).forEach(([k, h]) => {
        if (h.targetUser === state.player.user && !h.applied) {
          this.db.ref("combatHits/" + k + "/applied").set(true);
          if (state.war.active && h.fromFaction && h.fromFaction === state.player.faction) return;
          if (serverNow() < (state.player.hiddenUntil || 0)) return;
          state.otherAttackUntil[h.from] = serverNow() + 280;
          const dmg = state.player.inTank ? Math.max(2, Math.round(Number(h.dmg || 15) * 0.25)) : Number(h.dmg || 15);
          state.player.hp = Math.max(0, state.player.hp - dmg);
          state.shakeTime = 0.25;
          SoundFX.hit(1);
          if (state.player.hasDog) SoundFX.bark(1);
          showToast(`💥 @${h.from} te atacó (${h.weapon}) -${dmg} HP`);
          if (state.player.hp <= 0) Game.triggerDeath(h.byCop ? "jail" : "hospital");
          Game.updateHUD();
        }
      });
    });
  },

  sendCombatHit(targetUser, dmg, weapon, byCop = false) {
    if (!this.enabled || !targetUser) return;
    this.db.ref("combatHits").push({
      from: state.player.user, fromFaction: state.player.faction, targetUser, dmg, weapon, byCop: byCop || !!state.player.isPolice, applied: false, ts: serverNow()
    });
  },

  listenFlag() {
    const localFlag = localStorage.getItem("db_bridge_flag");
    if (localFlag) state.bridgeFlag = localFlag;
    this.db.ref("world/bridgeFlag").on("value", snap => {
      if (snap.val()) { state.bridgeFlag = snap.val(); localStorage.setItem("db_bridge_flag", state.bridgeFlag); }
      if (window.World3D && World3D.updateFlagVisual) World3D.updateFlagVisual();
    });
  },

  setFlag(faction) {
    state.bridgeFlag = faction;
    localStorage.setItem("db_bridge_flag", faction);
    if (this.enabled) this.db.ref("world/bridgeFlag").set(faction);
    if (window.World3D) World3D.updateFlagVisual();
  },

  listenWar() {
    this.db.ref("world/war").on("value", snap => {
      const w = snap.val();
      if (!w) return;
      state.war = { ...state.war, ...w };
      if (window.Game && Game.updateWarBoard) Game.updateWarBoard();
    });
  },

  saveWar(warData) {
    state.war = { ...state.war, ...warData };
    if (this.enabled) this.db.ref("world/war").set(state.war);
    if (window.Game && Game.updateWarBoard) Game.updateWarBoard();
  },

  listenGovFunds() {
    this.db.ref("world/govFunds").on("value", snap => {
      const g = snap.val();
      if (!g) return;
      state.govFunds = { pueblo: Number(g.pueblo || 0), orden: Number(g.orden || 0) };
    });
  },

  addGovFunds(faction, amount) {
    const side = faction === "orden" ? "orden" : "pueblo";
    const delta = Math.round(amount || 0);
    if (!delta) return;
    state.govFunds[side] = Math.max(0, (state.govFunds[side] || 0) + delta);
    if (this.enabled) {
      this.db.ref("world/govFunds/" + side).transaction(cur => Math.max(0, (cur || 0) + delta));
    }
  },

  listenHouses() {
    this.db.ref("world/houses").on("value", snap => {
      state.houses = snap.val() || {};
      if (window.World3D && World3D.updateHouseVisuals) World3D.updateHouseVisuals();
    });
  },

  saveHouse(houseId, data) {
    state.houses[houseId] = data;
    if (this.enabled) this.db.ref("world/houses/" + houseId).set(data);
    if (window.World3D) World3D.updateHouseVisuals();
  },

  async userExists(userKey) {
    if (!this.enabled) throw new Error("Firebase no está conectado.");
    const snap = await this.db.ref("users/" + userKey).once("value");
    return snap.exists();
  },

  chatRoomId(u1, u2) { return [cleanUser(u1), cleanUser(u2)].sort().join("__"); },

  openPrivateChat(peer) {
    state.activeChatPeer = peer;
    if (!this.enabled) return;
    const room = this.chatRoomId(state.player.user, peer);
    const ref = this.db.ref("chats/" + room).limitToLast(30);
    if (this._chatRef && this._chatCb) this._chatRef.off("value", this._chatCb);
    this._chatRef = ref;
    this._chatCb = snap => {
      const data = snap.val() || {};
      state.privateMessages = Object.values(data).sort((a, b) => (a.ts || 0) - (b.ts || 0));
      if (!document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "contacts") PhoneUI.render();
    };
    ref.on("value", this._chatCb);
  },

  sendPrivateMsg(peer, text) {
    if (!this.enabled || !peer || !text) return;
    const ts = serverNow();
    this.db.ref("chats/" + this.chatRoomId(state.player.user, peer)).push({
      from: state.player.user, name: state.player.name, text, ts
    });
    state.chatBubbles[state.playerId] = { text: `💬 ${text}`, ts };
    this.updateMyPosition(state.player.x, state.player.z, state.player.rotY, true);
  },

  listenTransfers() {
    this.db.ref("transfers").limitToLast(15).on("value", snap => {
      const data = snap.val();
      if (!data || !state.started) return;
      Object.entries(data).forEach(([k, t]) => {
        if (t.to === state.player.user && !t.claimed) {
          this.db.ref("transfers/" + k).transaction(current => {
            if (!current || current.to !== state.player.user || current.claimed) return;
            return { ...current, claimed: true };
          }).then(result => {
            if (!result.committed) return;
            const transfer = result.snapshot.val();
            state.player.money += Number(transfer.amount || 0);
            SoundFX.coin(1);
            showToast(`💸 Recibiste ${fmtCOP(transfer.amount)} de @${transfer.from}`);
            Game.saveProfile(); Game.updateHUD();
          }).catch(err => {
            console.error("No se pudo reclamar la transferencia:", err);
            showToast("No se pudo recibir una transferencia. Revisa la conexión.");
          });
        }
      });
    });
  },

  async sendTransfer(toUser, amount) {
    if (!this.enabled) throw new Error("Firebase no está conectado.");
    await this.db.ref("transfers").push({ from: state.player.user, to: toUser, amount, claimed: false, ts: serverNow() });
  },

  saveUserProfile(userKey, profileData) {
    if (this.enabled) this.db.ref("users/" + userKey + "/profile").set(profileData);
  }
};
