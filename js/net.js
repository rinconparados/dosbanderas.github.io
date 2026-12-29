/* SINCRONIZACIÓN FIREBASE: MURO CON EXPIRACIÓN, CHAT FLOTANTE Y BOTÍN ÚNICO */
const NetSync = {
  db: null, enabled: false,

  init() {
    try {
      firebase.initializeApp(FIREBASE_CONFIG);
      this.db = firebase.database();
      this.enabled = true;
      this.listenPosts();
      this.listenPlayers();
      this.listenUsers();
      this.listenFlag();
      this.listenHouses();
      this.listenTransfers();
      this.listenCombatHits();
      this.listenWorldEvent();
    } catch (err) {
      console.error("Error Firebase:", err);
    }
  },

  listenUsers() {
    this.db.ref("users").on("value", snap => { state.allUsers = snap.val() || {}; });
  },

  listenPosts() {
    this.db.ref("posts").limitToLast(40).on("value", snap => {
      const data = snap.val();
      if (!data) { state.socialPosts = []; return; }
      const now = Date.now();
      const valid = [];
      Object.entries(data).forEach(([id, val]) => {
        const isAuto = val.type === "alert" || val.author === "Sistema";
        const ttl = isAuto ? GAME_CONFIG.postTtlSystemMs : GAME_CONFIG.postTtlUserMs;
        if (now - (val.ts || 0) > ttl) {
          this.db.ref("posts/" + id).remove();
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
    this.db.ref("posts").push({ ...post, ts: Date.now() });
  },

  deletePost(key) {
    if (this.enabled && key) this.db.ref("posts/" + key).remove();
  },

  listenPlayers() {
    this.db.ref("players").on("value", snap => {
      const data = snap.val() || {};
      delete data[state.playerId];
      state.otherPlayers = data;
      // Sincroniza burbujas de chat de otros jugadores (duran 8 segundos)
      const now = Date.now();
      Object.entries(data).forEach(([id, p]) => {
        if (p.chat && p.chatTs && now - p.chatTs < 8000) {
          state.chatBubbles[id] = { text: p.chat, ts: p.chatTs };
        }
      });
      if (window.World3D && World3D.scene) World3D.syncOtherPlayers(data);
    });
  },

  updateMyPosition(x, z, rotY) {
    if (!this.enabled || !state.started) return;
    const bubble = state.chatBubbles[state.playerId];
    const activeChat = bubble && (Date.now() - bubble.ts < 8000) ? bubble : null;
    const ref = this.db.ref("players/" + state.playerId);
    ref.set({
      user: state.player.user, name: state.player.name, gender: state.player.gender || "hombre",
      faction: state.player.faction, verified: state.player.verified || state.player.level >= 10,
      isPolice: !!state.player.isPolice, power: state.player.power || 0, money: state.player.money || 0,
      x: Number(x.toFixed(2)), z: Number(z.toFixed(2)), rotY: Number(rotY.toFixed(2)),
      chat: activeChat ? activeChat.text : "", chatTs: activeChat ? activeChat.ts : 0,
      ts: Date.now()
    });
    ref.onDisconnect().remove();
  },

  listenWorldEvent() {
    this.db.ref("world/event").on("value", snap => {
      const ev = snap.val();
      if (!ev || ev.claimed || Date.now() > ev.expiresAt) {
        state.worldEvent = null;
        if (window.World3D) World3D.clearEventCrate();
        return;
      }
      state.worldEvent = ev;
      if (window.World3D && !World3D.eventCrateMesh) World3D.spawnEventCrate(ev.x, ev.z);
    });
  },

  spawnWorldEvent(ev) {
    state.worldEvent = ev;
    if (this.enabled) this.db.ref("world/event").set(ev);
    if (window.World3D) World3D.spawnEventCrate(ev.x, ev.z);
  },

  async claimWorldEventOnce() {
    if (!state.worldEvent) return false;
    if (!this.enabled) {
      state.worldEvent = null;
      return true;
    }
    const res = await this.db.ref("world/event").transaction(cur => {
      if (!cur || cur.claimed) return;
      return { ...cur, claimed: true, claimedBy: state.player.user };
    });
    return !!(res.committed && res.snapshot.val()?.claimedBy === state.player.user);
  },

  listenCombatHits() {
    this.db.ref("combatHits").limitToLast(20).on("value", snap => {
      const data = snap.val();
      if (!data || !state.started || state.dead) return;
      Object.entries(data).forEach(([k, h]) => {
        if (h.targetUser === state.player.user && !h.applied) {
          this.db.ref("combatHits/" + k + "/applied").set(true);
          state.player.hp = Math.max(0, state.player.hp - Number(h.dmg || 15));
          state.shakeTime = 0.25;
          SoundFX.hit();
          showToast(`💥 @${h.from} te atacó (${h.weapon}) -${h.dmg} HP`);
          if (state.player.hp <= 0) Game.triggerDeath(h.byCop ? "jail" : "hospital");
          Game.updateHUD();
        }
      });
    });
  },

  sendCombatHit(targetUser, dmg, weapon) {
    if (!this.enabled || !targetUser) return;
    this.db.ref("combatHits").push({
      from: state.player.user, targetUser, dmg, weapon, byCop: !!state.player.isPolice, applied: false, ts: Date.now()
    });
  },

  listenFlag() {
    const localFlag = localStorage.getItem("db_bridge_flag");
    if (localFlag) state.bridgeFlag = localFlag;
    this.db.ref("world/bridgeFlag").on("value", snap => {
      if (snap.val()) {
        state.bridgeFlag = snap.val();
        localStorage.setItem("db_bridge_flag", state.bridgeFlag);
      }
      if (window.World3D && World3D.updateFlagVisual) World3D.updateFlagVisual();
    });
  },

  setFlag(faction) {
    state.bridgeFlag = faction;
    localStorage.setItem("db_bridge_flag", faction);
    if (this.enabled) this.db.ref("world/bridgeFlag").set(faction);
    if (window.World3D) World3D.updateFlagVisual();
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
    if (!this.enabled) return false;
    const snap = await this.db.ref("users/" + userKey).once("value");
    return snap.exists();
  },

  chatRoomId(u1, u2) { return [cleanUser(u1), cleanUser(u2)].sort().join("__"); },

  openPrivateChat(peer) {
    state.activeChatPeer = peer;
    if (!this.enabled) return;
    const room = this.chatRoomId(state.player.user, peer);
    this.db.ref("chats/" + room).limitToLast(30).off();
    this.db.ref("chats/" + room).limitToLast(30).on("value", snap => {
      const data = snap.val() || {};
      state.privateMessages = Object.values(data).sort((a, b) => (a.ts || 0) - (b.ts || 0));
      if (!document.getElementById("phone-modal").classList.contains("hidden") && PhoneUI.tab === "contacts") PhoneUI.render();
    });
  },

  sendPrivateMsg(peer, text) {
    if (!this.enabled || !peer || !text) return;
    this.db.ref("chats/" + this.chatRoomId(state.player.user, peer)).push({
      from: state.player.user, name: state.player.name, text, ts: Date.now()
    });
    // También muestra la burbuja flotante encima del remitente
    state.chatBubbles[state.playerId] = { text: `💬 ${text}`, ts: Date.now() };
    this.updateMyPosition(state.player.x, state.player.z, state.player.rotY);
  },

  listenTransfers() {
    this.db.ref("transfers").limitToLast(15).on("value", snap => {
      const data = snap.val();
      if (!data || !state.started) return;
      Object.entries(data).forEach(([k, t]) => {
        if (t.to === state.player.user && !t.claimed) {
          state.player.money += Number(t.amount || 0);
          this.db.ref("transfers/" + k + "/claimed").set(true);
          SoundFX.coin();
          showToast(`💸 Recibiste ${fmtCOP(t.amount)} de @${t.from}`);
          Game.saveProfile(); Game.updateHUD();
        }
      });
    });
  },

  sendTransfer(toUser, amount) {
    if (this.enabled) this.db.ref("transfers").push({ from: state.player.user, to: toUser, amount, claimed: false, ts: Date.now() });
  },

  saveUserProfile(userKey, profileData) {
    if (this.enabled) this.db.ref("users/" + userKey + "/profile").set(profileData);
  }
};
