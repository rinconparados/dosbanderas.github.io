/* SINCRONIZACIÓN FIREBASE RTDB: HOST, JUGADORES, GUERRA 24H, NPCs/TAXIS, CASAS, COMBATE Y CHAT */
const NetSync = {
  db: null,
  enabled: false,
  uid: null,
  hostRef: null,
  playersRef: null,
  listenersAttached: false,
  privateChatRef: null,
  activePrivatePeer: null,
  staleSweepTimer: null,
  staleMaxAgeMs: 45000,
  staleSweepIntervalMs: 15000,
  lastEventSpawnAt: 0,
  lastShotSoundAt: 0,
  lastHornSoundAt: 0,
  lastPosPushAt: 0,
  lastPosSnapshot: "",
  pendingProfileTimer: null,
  pendingProfileData: null,

  init() {
    const nextUid = state.playerId || this.uid || ("u_" + Math.random().toString(36).slice(2, 9));
    if (this.enabled && this.db && this.uid === nextUid) {
      this.startStaleSweep();
      this.purgeDuplicateOwnNodes().catch(() => {});
      return;
    }
    this.cleanup();
    try {
      if (typeof firebase === "undefined" || !FIREBASE_CONFIG?.databaseURL) {
        this.enabled = false;
        return;
      }
      if (!firebase.apps.length) {
        firebase.initializeApp(FIREBASE_CONFIG);
      }
      this.db = firebase.database();
      this.enabled = true;
      this.uid = nextUid;
      this.attachListeners();
      this.startStaleSweep();
      this.purgeDuplicateOwnNodes().catch(() => {});
    } catch (e) {
      console.warn("Firebase no disponible:", e);
      this.enabled = false;
    }
  },

  cleanup() {
    if (this.staleSweepTimer) {
      clearInterval(this.staleSweepTimer);
      this.staleSweepTimer = null;
    }
    if (this.playersRef) {
      try { this.playersRef.off(); } catch (_) {}
      this.playersRef = null;
    }
    if (this.privateChatRef) {
      try { this.privateChatRef.off(); } catch (_) {}
      this.privateChatRef = null;
    }
    this.listenersAttached = false;
  },

  notifyPlayersChanged() {
    try {
      if (window.World3D && typeof World3D.syncPlayerLabels === "function") {
        World3D.syncPlayerLabels(state.otherPlayers);
      }
      window.dispatchEvent(new CustomEvent("dosbanderas:players-changed", {
        detail: { uid: this.uid, players: state.otherPlayers }
      }));
    } catch (_) {}
  },

  dropRemotePlayerVisual(id) {
    if (!id) return;
    delete state.otherPlayers[id];
    delete state.chatBubbles[id];
    delete state.otherAttackUntil[id];
    if (window.World3D) {
      if (typeof World3D.removeOtherPlayer === "function") World3D.removeOtherPlayer(id);
      if (typeof World3D.removeOtherLabel === "function") World3D.removeOtherLabel(id);
    }
  },

  async purgeDuplicateOwnNodes() {
    if (!this.enabled || !this.db || !this.uid) return;
    const myUser = cleanUser(state.player.user);
    if (!myUser) return;
    try {
      const snap = await this.db.ref("world/players").once("value");
      const map = snap.val() || {};
      const removals = [];
      Object.entries(map).forEach(([key, val]) => {
        if (key === this.uid) return;
        const entryUser = cleanUser(val?.user || val?.name || "");
        if (entryUser && entryUser === myUser) {
          this.dropRemotePlayerVisual(key);
          removals.push(this.db.ref("world/players/" + key).remove().catch(() => {}));
        }
      });
      if (removals.length) {
        await Promise.all(removals);
        this.notifyPlayersChanged();
      }
    } catch (_) {}
  },

  startStaleSweep() {
    if (this.staleSweepTimer) clearInterval(this.staleSweepTimer);
    this.staleSweepTimer = setInterval(() => {
      this.sweepStalePlayers();
    }, this.staleSweepIntervalMs);
  },

  sweepStalePlayers() {
    const now = Date.now();
    const myUser = cleanUser(state.player.user);
    let changed = false;

    Object.entries(state.otherPlayers || {}).forEach(([id, p]) => {
      const entryUser = cleanUser(p?.user || p?.name || "");
      const ts = Number(p?.ts || 0);
      const validCoords = Number.isFinite(Number(p?.x)) && Number.isFinite(Number(p?.z));
      const isSelfDup = id === this.uid || (myUser && entryUser === myUser);
      const isExpired = !ts || (now - ts > this.staleMaxAgeMs);

      if (isSelfDup || !validCoords || isExpired) {
        this.dropRemotePlayerVisual(id);
        changed = true;
        if (isExpired && this.enabled && this.db && state.isHost) {
          this.db.ref("world/players/" + id).remove().catch(() => {});
        }
      }
    });

    Object.entries(state.chatBubbles || {}).forEach(([id, b]) => {
      if (id === this.uid || !b || (now - Number(b.ts || 0) > 9000)) {
        delete state.chatBubbles[id];
        changed = true;
      }
    });

    if (changed) this.notifyPlayersChanged();
  },

  attachListeners() {
    if (!this.enabled || !this.db || this.listenersAttached) return;
    this.listenersAttached = true;

    this.playersRef = this.db.ref("world/players");
    this.playersRef.on("child_added", snap => this.handleRemotePlayer(snap.key, snap.val()));
    this.playersRef.on("child_changed", snap => this.handleRemotePlayer(snap.key, snap.val()));
    this.playersRef.on("child_removed", snap => {
      const id = snap.key;
      if (!id || id === this.uid) return;
      this.dropRemotePlayerVisual(id);
      this.notifyPlayersChanged();
    });

    this.db.ref("world/state").on("value", snap => {
      const d = snap.val();
      if (!d) return;
      if (d.flag) {
        state.bridgeFlag = d.flag;
        if (window.World3D) World3D.updateFlagVisual();
      }
      if (d.govFunds) {
        state.govFunds.pueblo = Number(d.govFunds.pueblo ?? state.govFunds.pueblo ?? 0);
        state.govFunds.orden = Number(d.govFunds.orden ?? state.govFunds.orden ?? 0);
      }
      if (d.war) {
        state.war = {
          active: !!d.war.active,
          startedAtGameHours: Number(d.war.startedAtGameHours ?? 0),
          lastAttackGameHours: Number(d.war.lastAttackGameHours ?? 0),
          nextWarGameHours: Number(d.war.nextWarGameHours ?? state.war.nextWarGameHours ?? 0),
          attackerFaction: d.war.attackerFaction || "pueblo",
          defenderFaction: d.war.defenderFaction || "orden",
          flagLockedByPlayer: d.war.flagLockedByPlayer || null,
          winnerFaction: d.war.winnerFaction || null,
          lastTriggeredDay: Number(d.war.lastTriggeredDay ?? state.war.lastTriggeredDay ?? 0)
        };
        if (state.war.active) {
          state.player.wantedUntil = 0;
          state.wantedCity = null;
        }
        if (window.Game) Game.updateWarBoard();
      }
      if (d.event) {
        const ev = d.event;
        if (!ev.claimed && Date.now() - (ev.createdAt || 0) < 180000) {
          state.worldEvent = ev;
          if (window.World3D && typeof World3D.setEventCrate === "function") {
            World3D.setEventCrate(ev.x, ev.z, ev.label);
          }
        } else {
          state.worldEvent = null;
          if (window.World3D) World3D.clearEventCrate();
        }
      }
    });

    this.db.ref("world/houses").on("value", snap => {
      const hMap = snap.val() || {};
      const merged = {};
      Object.entries(hMap).forEach(([k, v]) => {
        if (!v) return;
        const prev = state.houses?.[k] || {};
        merged[k] = {
          ...prev,
          ...v,
          turretEnabled: v.turretEnabled !== false,
          guests: Array.isArray(v.guests) ? v.guests : (prev.guests || []),
          invitedGuests: Array.isArray(v.invitedGuests) ? v.invitedGuests : (prev.invitedGuests || []),
          vault: { money: 0, items: {}, ...(prev.vault || {}), ...(v.vault || {}) }
        };
      });
      state.houses = merged;
      if (window.World3D) World3D.updateHouseVisuals();
    });

    this.db.ref("world/entities").on("value", snap => {
      const ent = snap.val();
      if (!ent) return;
      state.remoteEntities = ent;
      if (ent.cars && window.World3D) {
        Object.entries(ent.cars).forEach(([id, rc]) => {
          if (!rc) return;
          const car = World3D.traffic.find(c => c.id === id);
          if (!car) return;
          if (rc.sold) {
            car.mesh.visible = false;
            return;
          }
          if (rc.taxiState) car.taxiState = rc.taxiState;
          if (typeof rc.passengerNpcId !== "undefined") car.passengerNpcId = rc.passengerNpcId;
          if (rc.drv && rc.drv !== this.uid) {
            car.driver = rc.drv;
            car.parked = false;
            car.mesh.visible = true;
            if (Number.isFinite(rc.x) && Number.isFinite(rc.z)) {
              car.mesh.position.set(rc.x, 0, rc.z);
              car.mesh.rotation.y = rc.r || 0;
            }
          } else if (!rc.drv && car.driver && car.driver !== state.player.user) {
            car.driver = null;
            car.parked = !!rc.parked;
          }
        });
      }
    });

    this.db.ref("social/posts").limitToLast(40).on("value", snap => {
      const raw = snap.val() || {};
      const list = Object.entries(raw).map(([id, v]) => ({ id, ...v }));
      list.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      state.socialPosts = list.slice(0, 30);
      if (window.PhoneUI && !document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "social") {
        PhoneUI.render();
      }
    });

    const myUser = cleanUser(state.player.user);
    if (myUser) {
      this.db.ref("combatHits/" + myUser).on("child_added", snap => {
        const hit = snap.val();
        snap.ref.remove().catch(() => {});
        if (!hit || !state.started || state.dead) return;
        const now = serverNow();
        if (hit.respectHide && now < (state.player.hiddenUntil || 0)) return;
        if (state.war.active && hit.attackerFaction && hit.attackerFaction === state.player.faction) return;
        const dmg = Math.max(1, Number(hit.dmg || 0));
        const applied = window.Game?.applyDamageWithArmor ? Game.applyDamageWithArmor(dmg) : (state.player.hp = Math.max(0, state.player.hp - dmg), dmg);
        state.shakeTime = Math.max(state.shakeTime, 0.22);
        SoundFX.hit(0.9);
        if (window.Game) {
          Game.spawnFloatingText(state.player.x, 3.2, state.player.z, `-${applied}`, "dmg");
          if (state.player.hp <= 0) {
            Game.triggerDeath(hit.weapon === "Arresto policial" ? "jail" : "hospital");
          } else {
            Game.updateHUD();
          }
        }
      });

      this.db.ref("transfers/" + myUser).on("child_added", snap => {
        const tr = snap.val();
        snap.ref.remove().catch(() => {});
        if (!tr || !state.started) return;
        const amt = Math.max(0, Number(tr.amount || 0));
        if (amt <= 0) return;
        state.player.money += amt;
        state.sessionEarned += amt;
        showToast(`💸 Recibiste ${fmtCOP(amt)} de @${tr.from || "jugador"}.`);
        if (window.Game) {
          Game.saveProfile();
          Game.updateHUD();
        }
      });
    }

    this.db.ref("world/fx/shots").limitToLast(12).on("child_added", snap => {
      const s = snap.val();
      if (!s || s.from === this.uid || !state.started || !window.World3D) return;
      if (Date.now() - (s.ts || 0) > 4000) return;
      World3D.spawnTracer(s.x || 0, s.z || 0, s.rotY || 0, !!s.heavy);
      const dist = Math.hypot((s.x || 0) - state.player.x, (s.z || 0) - state.player.z);
      const vol = SoundFX.volForDist(dist, 65);
      if (vol > 0.04 && Date.now() - this.lastShotSoundAt > 90) {
        this.lastShotSoundAt = Date.now();
        SoundFX.shot(vol);
      }
    });

    this.db.ref("world/fx/horns").limitToLast(8).on("child_added", snap => {
      const h = snap.val();
      if (!h || h.from === this.uid || !state.started) return;
      if (Date.now() - (h.ts || 0) > 3000) return;
      const dist = Math.hypot((h.x || 0) - state.player.x, (h.z || 0) - state.player.z);
      const vol = SoundFX.volForDist(dist, 55);
      if (vol > 0.05 && Date.now() - this.lastHornSoundAt > 400) {
        this.lastHornSoundAt = Date.now();
        SoundFX.horn(vol);
      }
    });
  },

  handleRemotePlayer(id, data) {
    if (!id || id === this.uid || !data) return;
    const now = Date.now();
    const myUser = cleanUser(state.player.user);
    const entryUser = cleanUser(data.user || data.name || "");
    if (myUser && entryUser === myUser) {
      this.dropRemotePlayerVisual(id);
      if (this.enabled && this.db) {
        this.db.ref("world/players/" + id).remove().catch(() => {});
      }
      this.notifyPlayersChanged();
      return;
    }
    if (!data.ts || (now - Number(data.ts) > this.staleMaxAgeMs)) {
      this.dropRemotePlayerVisual(id);
      this.notifyPlayersChanged();
      return;
    }
    const prev = state.otherPlayers[id] || {};
    const merged = {
      ...prev,
      ...data,
      user: data.user || prev.user || id,
      x: Number.isFinite(Number(data.x)) ? Number(data.x) : (prev.x ?? -36),
      z: Number.isFinite(Number(data.z)) ? Number(data.z) : (prev.z ?? 0),
      rotY: Number.isFinite(Number(data.r)) ? Number(data.r) : (prev.rotY ?? 0),
      ts: Number(data.ts)
    };
    state.otherPlayers[id] = merged;
    if (data.chat && data.chat.text && data.chat.ts && (now - Number(data.chat.ts) < 8500)) {
      const cur = state.chatBubbles[id];
      if (!cur || data.chat.ts > cur.ts) {
        state.chatBubbles[id] = { text: data.chat.text, ts: data.chat.ts };
      }
    }
    if (state.started && window.World3D && typeof World3D.updateOtherPlayer === "function") {
      World3D.updateOtherPlayer(id, merged);
    }
    this.notifyPlayersChanged();
  },

  async ensureHostClaim() {
    if (!this.enabled || !this.db || !this.uid) {
      state.isHost = true;
      return;
    }
    const now = Date.now();
    const ref = this.db.ref("world/host");
    try {
      const res = await ref.transaction(cur => {
        if (!cur || !cur.uid || cur.uid === this.uid || (now - (cur.ts || 0)) > 14000) {
          return { uid: this.uid, user: cleanUser(state.player.user), ts: now };
        }
        return;
      });
      state.isHost = !!(res.committed && res.snapshot?.val()?.uid === this.uid);
      if (state.isHost && !this.hostRef) {
        this.hostRef = ref;
        ref.onDisconnect().remove().catch(() => {});
      }
    } catch {
      state.isHost = false;
    }
  },

  updateMyPosition(x, z, rotY, force = false) {
    if (!this.enabled || !this.db || !this.uid) return;
    const p = state.player;
    const now = serverNow();
    const hidVal = now < (p.hiddenUntil || 0) ? 1 : 0;
    const wntVal = !state.war.active && now < (p.wantedUntil || 0) ? 1 : 0;
    const bubble = state.chatBubbles[this.uid];
    const carId = state.inVehicle?.id || "";
    const payload = {
      user: cleanUser(p.user),
      name: p.name || p.user,
      faction: p.faction || "pueblo",
      verified: !!(p.verified || p.level >= 10),
      isPolice: !!p.isPolice,
      x: r1(x),
      z: r1(z),
      r: r1(rotY),
      carId,
      carColor: p.ownedCar?.color || 0xef4444,
      carNeon: p.ownedCar?.neon ? 1 : 0,
      carParked: p.garagedCar ? 1 : 0,
      garageX: r1(p.garagedCar?.x ?? 0),
      garageZ: r1(p.garagedCar?.z ?? 0),
      garageRotY: r1(p.garagedCar?.rotY ?? 0),
      hasDog: !!p.hasDog,
      tank: p.inTank ? 1 : 0,
      wnt: wntVal,
      hid: hidVal,
      spk: state.radioOn && (p.bag.parlante || 0) > 0 ? 1 : 0,
      rst: state.radioStation || 0,
      rStart: state.radioSyncStart || null,
      ts: Date.now()
    };
    if (bubble && (Date.now() - bubble.ts < 8500)) payload.chat = bubble;

    const snapKey = `${payload.x}|${payload.z}|${payload.r}|${payload.carId}|${payload.tank}|${payload.wnt}|${payload.hid}|${payload.spk}|${payload.rst}|${bubble?.ts || 0}`;
    const elapsed = Date.now() - this.lastPosPushAt;
    if (!force && snapKey === this.lastPosSnapshot && elapsed < 1500) return;
    this.lastPosSnapshot = snapKey;
    this.lastPosPushAt = Date.now();

    const ref = this.db.ref("world/players/" + this.uid);
    if (force) ref.onDisconnect().remove().catch(() => {});
    ref.update(payload).catch(() => {});
  },

  updateDrivenCar(carId, x, z, rotY, parked = false, sold = false) {
    if (!this.enabled || !this.db || !carId) return;
    this.db.ref("world/entities/cars/" + carId).update({
      drv: parked || sold ? null : this.uid,
      parked: !!parked,
      sold: !!sold,
      x: r1(x),
      z: r1(z),
      r: r1(rotY),
      ts: Date.now()
    }).catch(() => {});
  },

  pushCowState(cowObj) {
    if (!this.enabled || !this.db || !cowObj?.id || !cowObj?.mesh) return;
    const payload = {
      x: r1(cowObj.mesh.position.x),
      z: r1(cowObj.mesh.position.z),
      r: r1(cowObj.mesh.rotation.y || 0),
      h: Math.round(cowObj.hp ?? 75),
      d: cowObj.dead ? 1 : 0,
      tied: cowObj.tied ? 1 : 0,
      tiedBy: cowObj.tied ? cleanUser(state.player.user) : null,
      anchored: cowObj.anchored ? 1 : 0,
      ax: r1(cowObj.anchorX ?? cowObj.homeX ?? 0),
      az: r1(cowObj.anchorZ ?? cowObj.homeZ ?? 0),
      ts: Date.now()
    };
    this.db.ref("world/entities/cows/" + cowObj.id).update(payload).catch(() => {});
  },

  pushEntities() {
    if (!this.enabled || !this.db || !state.isHost || !window.World3D) return;
    const pack = arr => {
      const out = {};
      (arr || []).forEach(it => {
        if (!it || !it.id || !it.mesh) return;
        out[it.id] = {
          x: r1(it.mesh.position.x),
          z: r1(it.mesh.position.z),
          r: r1(it.mesh.rotation.y || 0),
          h: Math.round(it.hp ?? 0),
          d: it.dead ? 1 : 0
        };
      });
      return out;
    };
    const cowsOut = {};
    const myUser = cleanUser(state.player.user);
    (World3D.cows || []).forEach(c => {
      if (!c?.id || !c.mesh) return;
      cowsOut[c.id] = {
        x: r1(c.mesh.position.x), z: r1(c.mesh.position.z), r: r1(c.mesh.rotation.y || 0),
        h: Math.round(c.hp ?? 0), d: c.dead ? 1 : 0,
        tied: c.tied ? 1 : 0, tiedBy: c.tied ? myUser : null,
        anchored: c.anchored ? 1 : 0,
        ax: r1(c.anchorX ?? c.homeX ?? 0), az: r1(c.anchorZ ?? c.homeZ ?? 0),
        ts: Date.now()
      };
    });
    const npcsOut = {};
    (World3D.npcs || []).forEach(n => {
      if (!n?.id || !n.mesh) return;
      npcsOut[n.id] = {
        x: r1(n.mesh.position.x), z: r1(n.mesh.position.z), r: r1(n.mesh.rotation.y || 0),
        h: Math.round(n.hp ?? 0), d: n.dead ? 1 : 0, t: n.inTaxi ? 1 : 0
      };
    });
    const taxisOut = {};
    (World3D.traffic || []).forEach(c => {
      if (!c?.isTaxi || !c.id || !c.mesh || c.driver) return;
      taxisOut[c.id] = {
        x: r1(c.mesh.position.x), z: r1(c.mesh.position.z), r: r1(c.mesh.rotation.y || 0),
        taxiState: c.taxiState || "patrol",
        passengerNpcId: c.passengerNpcId || null,
        ts: Date.now()
      };
    });
    this.db.ref("world/entities").update({
      policeCars: pack(World3D.policeCars),
      policeBots: pack(World3D.policeBots),
      armyBots: pack(World3D.armyBots),
      bulls: pack(World3D.bulls),
      cows: cowsOut,
      npcs: npcsOut,
      cars: taxisOut,
      ts: Date.now()
    }).catch(() => {});
  },

  updateEntityDamage(group, id, hp, dead) {
    if (!this.enabled || !this.db || !group || !id) return;
    this.db.ref(`world/entities/${group}/${id}`).update({
      h: Math.max(0, Math.round(hp)),
      d: dead ? 1 : 0,
      ts: Date.now()
    }).catch(() => {});
  },

  sendCombatHit(targetUser, dmg, weapon, respectHide = true) {
    const u = cleanUser(targetUser);
    if (!this.enabled || !this.db || !u) return;
    this.db.ref("combatHits/" + u).push({
      from: cleanUser(state.player.user),
      attackerFaction: state.player.faction,
      dmg: Math.round(dmg),
      weapon,
      respectHide: !!respectHide,
      ts: Date.now()
    }).catch(() => {});
  },

  saveHouse(houseId, houseObj) {
    if (!this.enabled || !this.db || !houseId) return;
    const normalized = {
      ...houseObj,
      turretEnabled: houseObj?.turretEnabled !== false,
      guests: Array.isArray(houseObj?.guests) ? houseObj.guests : [],
      invitedGuests: Array.isArray(houseObj?.invitedGuests) ? houseObj.invitedGuests : [],
      vault: { money: 0, items: {}, ...(houseObj?.vault || {}) }
    };
    state.houses[houseId] = normalized;
    this.db.ref("world/houses/" + houseId).set(normalized).catch(() => {});
  },

  addGovFunds(faction, delta) {
    const f = faction === "orden" ? "orden" : "pueblo";
    const amt = Math.round(Number(delta || 0));
    state.govFunds[f] = Math.max(0, (state.govFunds[f] || 0) + amt);
    if (!this.enabled || !this.db) return;
    this.db.ref("world/state/govFunds/" + f).transaction(cur => Math.max(0, Number(cur || 0) + amt)).catch(() => {});
  },

  setFlag(faction) {
    const f = faction === "orden" ? "orden" : "pueblo";
    state.bridgeFlag = f;
    if (window.World3D) World3D.updateFlagVisual();
    if (!this.enabled || !this.db) return;
    this.db.ref("world/state/flag").set(f).catch(() => {});
  },

  saveWar(patch) {
    state.war = { ...state.war, ...patch };
    if (window.Game) Game.updateWarBoard();
    if (!this.enabled || !this.db) return;
    this.db.ref("world/state/war").update(patch).catch(() => {});
  },

  publishPost(post) {
    if (!this.enabled || !this.db) return;
    this.db.ref("social/posts").push({ ...post, ts: Date.now() }).catch(() => {});
  },

  deletePost(id) {
    if (!this.enabled || !this.db || !id) return;
    this.db.ref("social/posts/" + id).remove().catch(() => {});
  },

  openPrivateChat(peerUser) {
    const peer = cleanUser(peerUser);
    state.activeChatPeer = peer;
    if (this.privateChatRef) {
      this.privateChatRef.off();
      this.privateChatRef = null;
    }
    state.privateMessages = [];
    if (!this.enabled || !this.db || !peer) return;
    const my = cleanUser(state.player.user);
    const room = [my, peer].sort().join("__");
    this.privateChatRef = this.db.ref("messages/" + room).limitToLast(30);
    this.privateChatRef.on("value", snap => {
      const raw = snap.val() || {};
      state.privateMessages = Object.values(raw).sort((a, b) => (a.ts || 0) - (b.ts || 0));
      if (window.PhoneUI && !document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "contacts") {
        PhoneUI.render();
      }
    });
  },

  sendPrivateMsg(peerUser, text) {
    const peer = cleanUser(peerUser);
    const my = cleanUser(state.player.user);
    if (!this.enabled || !this.db || !peer || !my) return;
    const room = [my, peer].sort().join("__");
    this.db.ref("messages/" + room).push({ from: my, to: peer, text, ts: Date.now() }).catch(() => {});
  },

  async userExists(user) {
    const u = cleanUser(user);
    if (!this.enabled || !this.db || !u) return false;
    const snap = await this.db.ref("users/" + u).once("value");
    return snap.exists();
  },

  async sendTransfer(toUser, amount) {
    const to = cleanUser(toUser);
    const from = cleanUser(state.player.user);
    if (!this.enabled || !this.db || !to || !from) throw new Error("Sin conexión");
    await this.db.ref("transfers/" + to).push({ from, to, amount: Math.round(amount), ts: Date.now() });
  },

  saveUserProfile(user, profile) {
    const u = cleanUser(user);
    if (!this.enabled || !this.db || !u) return;
    this.pendingProfileData = { u, profile: { ...profile } };
    if (this.pendingProfileTimer) return;
    this.pendingProfileTimer = setTimeout(() => {
      this.pendingProfileTimer = null;
      const item = this.pendingProfileData;
      this.pendingProfileData = null;
      if (!item) return;
      const pr = item.profile;
      const cleanProfile = {
        user: item.u,
        name: pr.name || item.u,
        gender: pr.gender || "hombre",
        faction: pr.faction || "pueblo",
        verified: !!pr.verified,
        isPolice: !!pr.isPolice,
        hp: Math.round(pr.hp ?? 100),
        armor: Math.round(pr.armor ?? 0),
        hunger: Math.round(pr.hunger ?? 100),
        thirst: Math.round(pr.thirst ?? 100),
        energy: Math.round(pr.energy ?? 100),
        sleep: Math.round(pr.sleep ?? 100),
        strength: Number(pr.strength ?? 10),
        level: Number(pr.level ?? 1),
        xp: Number(pr.xp ?? 0),
        power: Number(pr.power ?? 0),
        money: Math.max(0, Math.round(pr.money ?? 0)),
        bag: pr.bag || {},
        vault: pr.vault || { money: 0, items: {} },
        hasDog: !!pr.hasDog,
        equippedWeapon: pr.equippedWeapon || null,
        rodUses: Number(pr.rodUses || 0),
        ownedCar: pr.ownedCar || null,
        garagedCar: pr.garagedCar || null,
        stolenCar: pr.stolenCar || null,
        ownedTank: pr.ownedTank || null,
        inTank: !!pr.inTank,
        dailyObjectives: pr.dailyObjectives || null,
        x: r1(pr.x ?? -36),
        z: r1(pr.z ?? 0),
        rotY: r1(pr.rotY ?? 0),
        lastSeen: Date.now()
      };
      this.db.ref("users/" + item.u + "/profile").update(cleanProfile).catch(() => {});
    }, 350);
  },

  broadcastShot(x, z, rotY, heavy = false) {
    if (!this.enabled || !this.db) return;
    this.db.ref("world/fx/shots").push({ from: this.uid, x: r1(x), z: r1(z), rotY: r1(rotY), heavy: !!heavy, ts: Date.now() }).catch(() => {});
  },

  broadcastHorn(x, z) {
    if (!this.enabled || !this.db) return;
    this.db.ref("world/fx/horns").push({ from: this.uid, x: r1(x), z: r1(z), ts: Date.now() }).catch(() => {});
  },

  spawnWorldEvent() {
    if (!this.enabled || !this.db || !state.isHost) return;
    const now = Date.now();
    if (now - this.lastEventSpawnAt < 90000) return;
    this.lastEventSpawnAt = now;
    const spots = [
      { x: 0, z: 0, label: "Contenedor del Puente" },
      { x: -68, z: -46, label: "Alijo Pueblo" },
      { x: 68, z: 46, label: "Alijo Orden" }
    ];
    const spot = spots[Math.floor(Math.random() * spots.length)];
    const ev = { id: "ev_" + now, x: spot.x, z: spot.z, label: spot.label, reward: 95000, claimed: false, createdAt: now };
    this.db.ref("world/state/event").set(ev).catch(() => {});
  },

  async claimWorldEventOnce() {
    if (!this.enabled || !this.db) return true;
    const res = await this.db.ref("world/state/event").transaction(cur => {
      if (!cur || cur.claimed) return;
      return { ...cur, claimed: true, claimedBy: cleanUser(state.player.user) };
    });
    return !!res.committed;
  }
};
