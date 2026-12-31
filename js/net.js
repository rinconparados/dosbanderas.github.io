const NetSync = {
  db: null, roomRef: null, playersRef: null, worldRef: null, usersRef: null,
  _lastPlayerPush: 0, _lastHostPush: 0, _lastChatPush: 0, _lastEntitySync: 0,
  _disconnectCarRef: null,

  init() {
    try {
      if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
      this.db = firebase.database();
      this.usersRef = this.db.ref("users");
      this.roomRef = this.db.ref("rooms/dos_banderas_v2");
      this.playersRef = this.roomRef.child("players");
      this.worldRef = this.roomRef.child("world");

      this.db.ref(".info/serverTimeOffset").on("value", snap => {
        state.serverTimeOffset = Number(snap.val() || 0);
      });

      this.usersRef.on("value", snap => {
        state.allUsers = snap.val() || {};
      });

      this.worldRef.child("flag").on("value", snap => {
        state.bridgeFlag = snap.val() || "libre";
      });

      this.worldRef.child("war").on("value", snap => {
        const w = snap.val() || {};
        state.war = {
          active: !!w.active,
          startedAtGameHours: Number(w.startedAtGameHours || 0),
          lastAttackGameHours: Number(w.lastAttackGameHours || 0),
          nextWarGameHours: Number(w.nextWarGameHours || 24),
          attackerFaction: w.attackerFaction || null,
          defenderFaction: w.defenderFaction || null,
          flagLockedByPlayer: w.flagLockedByPlayer || null,
          winnerFaction: w.winnerFaction || null,
          lastTriggeredDay: Number(w.lastTriggeredDay || 0)
        };
      });

      this.worldRef.child("govFunds").on("value", snap => {
        const g = snap.val() || {};
        state.govFunds = {
          pueblo: Number(g.pueblo ?? 120000),
          orden: Number(g.orden ?? 120000)
        };
      });

      this.worldRef.child("burningHouses").on("value", snap => {
        state.burningHouses = snap.val() || {};
      });

      this.worldRef.child("houses").on("value", snap => {
        state.houses = snap.val() || {};
      });

      this.worldRef.child("posts").limitToLast(45).on("value", snap => {
        const raw = snap.val() || {};
        const now = serverNow();
        state.socialPosts = Object.entries(raw)
          .map(([id, p]) => ({ id, ...p }))
          .filter(p => (p.expiresAt || (p.ts + GAME_CONFIG.postTtlUserMs)) > now)
          .sort((a, b) => (b.ts || 0) - (a.ts || 0));
      });

      this.worldRef.child("entities").on("value", snap => {
        const e = snap.val() || {};
        state.remoteEntities = {
          cars: e.cars || {},
          policeCars: e.policeCars || {},
          policeBots: e.policeBots || {},
          armyBots: e.armyBots || {},
          npcs: e.npcs || {},
          cows: e.cows || {},
          bulls: e.bulls || {},
          dogs: e.dogs || {},
          forestAnimals: e.forestAnimals || {}
        };
      });

      this.playersRef.on("value", snap => {
        const raw = snap.val() || {};
        const now = serverNow();
        const others = {};
        Object.entries(raw).forEach(([id, p]) => {
          if (id === state.playerId) return;
          if (now - (p.ts || 0) > 25000) return;
          others[id] = p;
        });
        state.otherPlayers = others;
        this.electHost(raw, now);
      });

      this.worldRef.child("transfers").limitToLast(20).on("child_added", snap => {
        const t = snap.val();
        if (!t || !state.started || t.toUser !== state.player.user || t.applied) return;
        snap.ref.transaction(curr => {
          if (!curr || curr.applied) return curr;
          return { ...curr, applied: true, appliedAt: serverNow() };
        }, (err, committed) => {
          if (err || !committed) return;
          if (t.kind === "money") {
            state.player.money += Number(t.amount || 0);
            showToast(`💸 Recibiste ${fmtCOP(t.amount)} de ${t.fromName || t.fromUser}`);
          } else if (t.kind === "dm") {
            state.privateMessages.push({
              id: snap.key,
              from: t.fromUser,
              fromName: t.fromName || t.fromUser,
              to: state.player.user,
              text: t.text,
              ts: t.ts || serverNow()
            });
            showToast(`💬 Mensaje de ${t.fromName || t.fromUser}`);
          }
        });
      });

      return true;
    } catch (e) {
      console.error("Firebase init error:", e);
      return false;
    }
  },

  electHost(rawPlayers, now) {
    const alive = Object.entries(rawPlayers || {})
      .filter(([, p]) => now - (p.ts || 0) < 16000)
      .sort((a, b) => a[0].localeCompare(b[0]));
    const winner = alive.length ? alive[0][0] : state.playerId;
    state.hostId = winner;
    state.isHost = winner === state.playerId;
  },

  joinRoom() {
    if (!this.playersRef) return;
    if (!state.playerId) state.playerId = "p_" + cleanUser(state.player.user) + "_" + Math.random().toString(36).slice(2, 7);
    const ref = this.playersRef.child(state.playerId);
    ref.onDisconnect().remove();
    this.pushPlayer(true);
  },

  bindCarDisconnect(carId) {
    if (!this.worldRef || !carId) return;
    if (this._disconnectCarRef) this._disconnectCarRef.cancel().catch(() => {});
    const ref = this.worldRef.child("entities/cars/" + carId);
    ref.onDisconnect().remove();
    this._disconnectCarRef = ref;
  },

  clearCarDisconnect() {
    if (this._disconnectCarRef) {
      this._disconnectCarRef.cancel().catch(() => {});
      this._disconnectCarRef = null;
    }
  },

  pushPlayer(force = false) {
    if (!this.playersRef || !state.playerId || !state.started) return;
    const now = performance.now();
    if (!force && now - this._lastPlayerPush < GAME_CONFIG.netPlayerMs) return;
    this._lastPlayerPush = now;

    const p = state.player;
    const bubble = state.chatBubbles[state.playerId];
    const chatText = bubble && bubble.until > serverNow() ? bubble.text : "";
    const chatTs = bubble && bubble.until > serverNow() ? bubble.until : 0;
    const car = state.inVehicle && state.inVehicle.kind === "car" ? state.inVehicle : null;
    const gc = p.garagedCar || null;

    this.playersRef.child(state.playerId).set({
      user: p.user, name: p.name, gender: p.gender, faction: p.faction,
      verified: !!p.verified, isPolice: !!p.isPolice, level: p.level || 1, hp: Math.round(p.hp || 100),
      x: r1(p.x), z: r1(p.z), rotY: r1(p.rotY),
      inCar: !!car, carId: car ? car.id : "", carColor: car ? (car.color || 0x38bdf8) : 0,
      carNeon: car && car.neon ? 1 : 0,
      garageCar: gc ? { id: gc.id, x: r1(gc.x), z: r1(gc.z), rotY: r1(gc.rotY || 0), color: gc.color || 0xef4444, neon: !!gc.neon } : null,
      inTank: !!p.inTank, hasDog: !!p.hasDog,
      hidden: serverNow() < (p.hiddenUntil || 0),
      wanted: serverNow() < (p.wantedUntil || 0),
      speaker: !!p.bag.parlante && !!state.radioOn,
      radioStation: state.radioStation || 0,
      radioSyncStart: state.radioSyncStart || 0,
      chat: chatText, chatTs, ts: serverNow()
    }).catch(() => {});
  },

  pushChat(text) {
    if (!this.playersRef || !state.playerId) return;
    const now = performance.now();
    if (now - this._lastChatPush < 500) return;
    this._lastChatPush = now;
    state.chatBubbles[state.playerId] = { text, until: serverNow() + 6500 };
    this.pushPlayer(true);
  },

  setFlag(faction) { if (this.worldRef) this.worldRef.child("flag").set(faction).catch(() => {}); },
  saveWar(warObj) { if (this.worldRef) this.worldRef.child("war").update(warObj).catch(() => {}); },
  addGovFunds(faction, delta) {
    if (!this.worldRef || !faction) return;
    this.worldRef.child("govFunds/" + faction).transaction(v => Math.max(0, Number(v || 0) + Number(delta || 0))).catch(() => {});
  },
  setHouseBurning(houseId, untilTs) {
    if (!this.worldRef || !houseId) return;
    this.worldRef.child("burningHouses/" + houseId).set(untilTs || null).catch(() => {});
  },
  saveHouse(houseId, data) { if (this.worldRef && houseId) this.worldRef.child("houses/" + houseId).set(data).catch(() => {}); },
  updateEntityDamage(group, id, hp, dead) {
    if (!this.worldRef || !group || !id) return;
    this.worldRef.child(`entities/${group}/${id}`).update({ hp: Math.max(0, Math.round(hp)), dead: !!dead, ts: serverNow() }).catch(() => {});
  },
  publishPost(post) {
    if (!this.worldRef) return;
    const now = serverNow();
    const ttl = post.type === "alert" ? GAME_CONFIG.postTtlSystemMs : GAME_CONFIG.postTtlUserMs;
    this.worldRef.child("posts").push({ ...post, ts: now, expiresAt: now + ttl }).catch(() => {});
  },
  sendTransfer(payload) { if (this.worldRef) this.worldRef.child("transfers").push({ ...payload, ts: serverNow(), applied: false }).catch(() => {}); },

  pushEntities(force = false) {
    if (!this.worldRef || !state.isHost || !window.World3D) return;
    const now = performance.now();
    if (!force && now - this._lastEntitySync < GAME_CONFIG.netHostMs) return;
    this._lastEntitySync = now;

    const pack = (arr, mapper) => {
      const out = {};
      arr.forEach(item => { out[item.id] = mapper(item); });
      return out;
    };

    this.worldRef.child("entities").update({
      cars: pack(World3D.traffic.filter(c => !c.saved && !c.isMine), c => ({ x: r1(c.mesh.position.x), z: r1(c.mesh.position.z), rotY: r1(c.mesh.rotation.y), color: c.color, parked: !!c.parked })),
      policeCars: pack(World3D.policeCars, c => ({ x: r1(c.mesh.position.x), z: r1(c.mesh.position.z), rotY: r1(c.mesh.rotation.y), chasing: !!c.chasing })),
      policeBots: pack(World3D.policeBots, b => ({ x: r1(b.mesh.position.x), z: r1(b.mesh.position.z), rotY: r1(b.mesh.rotation.y), hp: Math.round(b.hp), dead: !!b.dead })),
      armyBots: pack(World3D.armyBots, a => ({ x: r1(a.mesh.position.x), z: r1(a.mesh.position.z), rotY: r1(a.mesh.rotation.y), hp: Math.round(a.hp), dead: !!a.dead, faction: a.faction })),
      npcs: pack(World3D.npcs, n => ({ x: r1(n.mesh.position.x), z: r1(n.mesh.position.z), rotY: r1(n.mesh.rotation.y), hp: Math.round(n.hp), dead: !!n.dead })),
      cows: pack(World3D.cows, c => ({ x: r1(c.mesh.position.x), z: r1(c.mesh.position.z), rotY: r1(c.mesh.rotation.y), hp: Math.round(c.hp), dead: !!c.dead, milk: c.milk })),
      bulls: pack(World3D.bulls, b => ({ x: r1(b.mesh.position.x), z: r1(b.mesh.position.z), rotY: r1(b.mesh.rotation.y), hp: Math.round(b.hp), dead: !!b.dead })),
      dogs: pack(World3D.dogs, d => ({ x: r1(d.mesh.position.x), z: r1(d.mesh.position.z), rotY: r1(d.mesh.rotation.y), hp: Math.round(d.hp), dead: !!d.dead })),
      forestAnimals: pack(World3D.forestAnimals, f => ({ x: r1(f.mesh.position.x), z: r1(f.mesh.position.z), rotY: r1(f.mesh.rotation.y), hp: Math.round(f.hp), dead: !!f.dead }))
    }).catch(() => {});
  },

  saveUserProfile(userObj) {
    if (!this.usersRef || !userObj || !userObj.user) return Promise.resolve();
    return this.usersRef.child(cleanUser(userObj.user)).set(userObj).catch(() => {});
  }
};
