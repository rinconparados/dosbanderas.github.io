const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDc-GmTkCoDAN57dlM4fnlFStB-Y-vjIfs",
  authDomain: "dosbanderas-7032c.firebaseapp.com",
  databaseURL: "https://dosbanderas-7032c-default-rtdb.firebaseio.com",
  projectId: "dosbanderas-7032c",
  storageBucket: "dosbanderas-7032c.firebasestorage.app",
  messagingSenderId: "979436708668",
  appId: "1:979436708668:web:14345802b3937b9c113439",
  measurementId: "G-D2MME8X1L9"
};

const NetSync = {
  db: null,
  enabled: false,

  init() {
    try {
      firebase.initializeApp(FIREBASE_CONFIG);
      this.db = firebase.database();
      this.enabled = true;
      this.listenPosts();
      this.listenPlayers();
      console.log("Firebase conectado a Dos Banderas");
    } catch (err) {
      console.error("Error al iniciar Firebase:", err);
    }
  },

  listenPosts() {
    this.db.ref("posts").limitToLast(40).on("value", snap => {
      const data = snap.val();
      if (!data) return;
      const list = Object.values(data).sort((a, b) => (b.ts || 0) - (a.ts || 0));
      state.socialPosts = list;
      if (!document.getElementById("phone-modal").classList.contains("hidden")) {
        PhoneUI.render();
      }
    });
  },

  publishPost(post) {
    if (!this.enabled) return;
    this.db.ref("posts").push({
      ...post,
      ts: Date.now()
    });
  },

  listenPlayers() {
    this.db.ref("players").on("value", snap => {
      const data = snap.val() || {};
      delete data[state.playerId];
      state.otherPlayers = data;
      if (window.World3D && World3D.scene) {
        World3D.syncOtherPlayers(data);
      }
    });
  },

  updateMyPosition(x, z, rotY) {
    if (!this.enabled || !state.started) return;
    const ref = this.db.ref("players/" + state.playerId);
    ref.set({
      name: state.player.name,
      faction: state.player.faction,
      verified: state.player.verified,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      rotY: Number(rotY.toFixed(2)),
      ts: Date.now()
    });
    ref.onDisconnect().remove();
  }
};
