const World3D = {
  scene: null, camera: null, renderer: null,
  playerMesh: null, knifeMesh: null, pistolMesh: null, fishingRodGroup: null, workSackMesh: null,
  flagMesh: null, missionMarker: null, eventCrateMesh: null, petDogMesh: null,
  hemiLight: null, sunLight: null,
  streetLights: [], windowLights: [],
  camYawOffset: 0, manualCamActive: false,
  otherMeshes: {}, traffic: [], policeCars: [], policeBots: [], armyBots: [],
  npcs: [], bulls: [], cows: [], streetDogs: [],
  places: [], colliders: [], houseMeshes: {}, trafficLights: [],

  init() {
    if (this.renderer) return;
    const container = document.getElementById("game-container");
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 90, 260);

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 420);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 0.8);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xffffff, 1.0);
    this.sunLight.position.set(80, 120, 60);
    this.scene.add(this.sunLight);

    this.buildTerrain();
    this.buildRoadMarkings();
    this.buildTrafficLights();
    this.buildCorePlaces();
    this.buildExpansionBlocks();
    this.buildEntities();

    this.playerMesh = this.createHumanoid(state.player.faction === "orden" ? 0x2563eb : 0xeab308, 0xfde68a);
    this.knifeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.9), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
    this.knifeMesh.position.set(0.55, 1.25, 0.55);
    this.knifeMesh.visible = false;
    this.playerMesh.add(this.knifeMesh);

    this.pistolMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.55), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
    this.pistolMesh.position.set(0.55, 1.25, 0.48);
    this.pistolMesh.visible = false;
    this.playerMesh.add(this.pistolMesh);

    this.scene.add(this.playerMesh);

    window.addEventListener("resize", () => {
      if (!this.camera || !this.renderer) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  },

  buildTerrain() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(460, 460),
      new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);

    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 460),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.3 })
    );
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, 0.02, 0);
    this.scene.add(river);

    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(28, 0.4, 20),
      new THREE.MeshStandardMaterial({ color: 0x64748b })
    );
    bridge.position.set(0, 0.05, 0);
    this.scene.add(bridge);

    const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
    [-46, 0, 44].forEach(z => {
      [-112, 112].forEach(x => {
        const r = new THREE.Mesh(new THREE.PlaneGeometry(200, z === 0 ? 14 : 11), roadMat);
        r.rotation.x = -Math.PI / 2;
        r.position.set(x, 0.03, z);
        this.scene.add(r);
      });
    });

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 9, 8), new THREE.MeshStandardMaterial({ color: 0x94a3b8 }));
    pole.position.set(0, 4.5, -8.5);
    this.scene.add(pole);

    this.flagMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.8, 0.12), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    this.flagMesh.position.set(1.6, 8, -8.5);
    this.scene.add(this.flagMesh);
    this.places.push({ type: "flag", x: 0, z: -6, radius: 5, emoji: "🚩", label: "Bandera del Puente" });
  },

  buildRoadMarkings() {
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const zRoads = [-90, -46, 0, 44, 90];

    zRoads.forEach(z => {
      for (let x = -205; x <= 205; x += 12) {
        if (x > -14 && x < 14) continue;
        const dash = new THREE.Mesh(new THREE.PlaneGeometry(5, 0.45), lineMat);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(x, 0.06, z);
        this.scene.add(dash);
      }
    });

    const xCross = [-135, -75, -35, 35, 75, 135];
    xCross.forEach(x => {
      zRoads.forEach(z => {
        for (let i = -3; i <= 3; i++) {
          const zebra = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), lineMat);
          zebra.rotation.x = -Math.PI / 2;
          zebra.position.set(x, 0.06, z + i * 1.4);
          this.scene.add(zebra);
        }
      });
    });
  },

  buildTrafficLights() {
    this.trafficLights = [];
    const positions = [
      { x: -38, z: -7 }, { x: 38, z: -7 },
      { x: -78, z: -53 }, { x: 78, z: -53 },
      { x: -78, z: 37 }, { x: 78, z: 37 },
      { x: -138, z: -7 }, { x: 138, z: -7 }
    ];

    positions.forEach((p, idx) => {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 6, 8), new THREE.MeshStandardMaterial({ color: 0x334155 }));
      pole.position.y = 3; g.add(pole);

      const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.2, 0.7), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
      box.position.y = 5.4; g.add(box);

      const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const yellowMat = new THREE.MeshBasicMaterial({ color: 0x451a03 });
      const greenMat = new THREE.MeshBasicMaterial({ color: 0x14532d });

      const red = new THREE.Mesh(new THREE.CircleGeometry(0.24, 12), redMat); red.position.set(0, 6.0, 0.37);
      const yellow = new THREE.Mesh(new THREE.CircleGeometry(0.24, 12), yellowMat); yellow.position.set(0, 5.4, 0.37);
      const green = new THREE.Mesh(new THREE.CircleGeometry(0.24, 12), greenMat); green.position.set(0, 4.8, 0.37);
      g.add(red, yellow, green);

      g.position.set(p.x, 0, p.z);
      this.scene.add(g);
      this.trafficLights.push({ x: p.x, z: p.z, redMat, yellowMat, greenMat, state: idx % 2 === 0 ? "green" : "red" });
    });
  },

  addBuilding(x, z, w, h, d, color, type, label, emoji, price = 0) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
    b.position.set(x, h / 2, z);
    this.scene.add(b);
    this.colliders.push({ x, z, w: w / 2 + 0.8, d: d / 2 + 0.8 });
    this.places.push({ type, x, z: z + d / 2 + 2.8, radius: 6, label, emoji, price });
  },

  buildCorePlaces() {
    this.addBuilding(-52, 18, 12, 8, 10, 0xf59e0b, "shop", "Tienda Pueblo", "🛒");
    this.addBuilding(52, 18, 12, 8, 10, 0x3b82f6, "shop", "Tienda Orden", "🛒");
    this.addBuilding(-76, 18, 14, 10, 12, 0xf8fafc, "hospital", "Hospital Pueblo", "🏥");
    this.addBuilding(76, 18, 14, 10, 12, 0xf8fafc, "hospital", "Hospital Orden", "🏥");
    this.addBuilding(-96, -18, 12, 9, 10, 0x1e3a8a, "police_station", "Policía Pueblo", "🚔");
    this.addBuilding(96, -18, 12, 9, 10, 0x1e3a8a, "police_station", "Policía Orden", "🚔");
    this.addBuilding(-52, -62, 14, 7, 10, 0xd97706, "workshop", "Taller Pueblo", "🔧");
    this.addBuilding(52, -62, 14, 7, 10, 0x0284c7, "workshop", "Taller Orden", "🔧");
    this.addBuilding(-74, -62, 12, 7, 10, 0x475569, "hardware", "Ferretería", "🧰");
    this.addBuilding(74, -62, 12, 7, 10, 0x475569, "hardware", "Ferretería", "🧰");
    this.addBuilding(-96, -62, 12, 7, 10, 0x7c3aed, "gym", "Gimnasio", "💪");
    this.addBuilding(96, -62, 12, 7, 10, 0x7c3aed, "gym", "Gimnasio", "💪");
  },

  buildExpansionBlocks() {
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
    [-90, 90].forEach(z => {
      [-112, 112].forEach(x => {
        const road = new THREE.Mesh(new THREE.PlaneGeometry(195, 11), roadMat);
        road.rotation.x = -Math.PI / 2;
        road.position.set(x, 0.03, z);
        this.scene.add(road);
      });
    });

    [-135, -180, 135, 180].forEach(x => {
      const ave = new THREE.Mesh(new THREE.PlaneGeometry(10, 220), roadMat);
      ave.rotation.x = -Math.PI / 2;
      ave.position.set(x, 0.03, 0);
      this.scene.add(ave);
    });

    const newLots = [
      { id: "ord_n_4", x: 52, z: -26, label: "Lote Orden Norte 4", price: 48000, kind: "sale" },
      { id: "ord_n_5", x: 74, z: -26, label: "Lote Orden Norte 5", price: 48000, kind: "sale" },
      { id: "ord_n_6", x: 96, z: -26, label: "Obra Gob. Orden 6", price: 52000, kind: "bot_work" },

      { id: "pue_n_4", x: -52, z: -26, label: "Lote Pueblo Norte 4", price: 45000, kind: "sale" },
      { id: "pue_n_5", x: -74, z: -26, label: "Obra Gob. Pueblo 5", price: 48000, kind: "bot_work" },
      { id: "pue_n_6", x: -96, z: -26, label: "Lote Pueblo Norte 6", price: 45000, kind: "sale" },

      { id: "ord_e_1", x: 155, z: -68, label: "Lote Nuevo Orden 1", price: 50000, kind: "sale" },
      { id: "ord_e_2", x: 155, z: -26, label: "Obra Gob. Orden 2", price: 55000, kind: "bot_work" },
      { id: "ord_e_3", x: 155, z: 24, label: "Lote Nuevo Orden 3", price: 50000, kind: "sale" },
      { id: "ord_e_4", x: 155, z: 68, label: "Obra Gob. Orden 4", price: 55000, kind: "bot_work" },

      { id: "pue_w_1", x: -155, z: -68, label: "Lote Nuevo Pueblo 1", price: 46000, kind: "sale" },
      { id: "pue_w_2", x: -155, z: -26, label: "Obra Gob. Pueblo 2", price: 50000, kind: "bot_work" },
      { id: "pue_w_3", x: -155, z: 24, label: "Lote Nuevo Pueblo 3", price: 46000, kind: "sale" },
      { id: "pue_w_4", x: -155, z: 68, label: "Obra Gob. Pueblo 4", price: 50000, kind: "bot_work" }
    ];

    const lotMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
    const botMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.8 });

    newLots.forEach(lot => {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(14, 0.25, 12), lot.kind === "bot_work" ? botMat : lotMat);
      pad.position.set(lot.x, 0.12, lot.z);
      this.scene.add(pad);

      if (lot.kind === "bot_work") {
        const brick = new THREE.Mesh(new THREE.BoxGeometry(10, 3.2, 8), new THREE.MeshStandardMaterial({ color: 0x9a3412 }));
        brick.position.set(lot.x, 1.7, lot.z);
        this.scene.add(brick);
      }

      this.places.push({
        id: lot.id, type: "house", kind: lot.kind, price: lot.price,
        x: lot.x, z: lot.z, radius: 8,
        emoji: lot.kind === "bot_work" ? "🏗️" : "🏷️",
        label: lot.label
      });
    });
  },

  buildEntities() {
    this.traffic = [];
    this.policeCars = [];
    this.policeBots = [];
    this.armyBots = [];
    this.npcs = [];
    this.bulls = [];
    this.streetDogs = [];

    const carColors = [0xef4444, 0x3b82f6, 0xeab308, 0x10b981, 0xf97316];
    for (let i = 0; i < 6; i++) {
      const mesh = this.createCarMesh(carColors[i % carColors.length], false);
      const z = i % 2 === 0 ? -3.2 : 3.2;
      const dir = i % 2 === 0 ? 1 : -1;
      mesh.position.set(-160 + i * 60, 0, z);
      mesh.rotation.y = dir === 1 ? 0 : Math.PI;
      this.scene.add(mesh);
      this.traffic.push({ mesh, dir, speed: 9 + (i % 3) * 2, parked: false });
    }

    [{ x: -60, z: -46, dir: 1 }, { x: 60, z: -46, dir: -1 }].forEach(p => {
      const mesh = this.createCarMesh(0x0f172a, false, true);
      mesh.position.set(p.x, 0, p.z);
      this.scene.add(mesh);
      this.policeCars.push({ mesh, homeX: p.x, homeZ: p.z, dir: p.dir, hp: 350, dead: false, hitCd: 0 });
    });

    [{ x: -20, z: -5, f: "pueblo" }, { x: 20, z: -5, f: "orden" }].forEach(a => {
      const mesh = this.createHumanoid(a.f === "orden" ? 0x1d4ed8 : 0x854d0e, 0xfde68a);
      mesh.position.set(a.x, 0, a.z);
      this.scene.add(mesh);
      this.armyBots.push({ mesh, faction: a.f, homeX: a.x, homeZ: a.z, hp: 260, dead: false, hitCd: 0 });
    });
  },

  createCarMesh(color, neon = false, isPolice = false) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.3, 2.2), new THREE.MeshStandardMaterial({ color }));
    body.position.y = 0.85; g.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.9, 1.9), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
    cabin.position.set(-0.2, 1.8, 0); g.add(cabin);
    if (isPolice) {
      const sL = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.25, 0.6), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
      sL.position.set(-0.2, 2.35, -0.4); g.add(sL);
      const sR = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.25, 0.6), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      sR.position.set(-0.2, 2.35, 0.4); g.add(sR);
      g.userData.sirenL = sL; g.userData.sirenR = sR;
    }
    if (neon) {
      const glow = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.1, 2.4), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      glow.position.y = 0.15; g.add(glow);
    }
    return g;
  },

  createHumanoid(shirtColor, skinColor) {
    const g = new THREE.Group();
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.0, 0.35), new THREE.MeshStandardMaterial({ color: 0x0f172a }));
    legL.position.set(-0.22, 0.5, 0); g.add(legL);
    const legR = legL.clone(); legR.position.x = 0.22; g.add(legR);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.5), new THREE.MeshStandardMaterial({ color: shirtColor }));
    body.position.y = 1.55; g.add(body);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.3), new THREE.MeshStandardMaterial({ color: skinColor }));
    armL.position.set(-0.62, 1.55, 0); g.add(armL);
    const armR = armL.clone(); armR.position.x = 0.62; g.add(armR);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 10), new THREE.MeshStandardMaterial({ color: skinColor }));
    head.position.y = 2.45; g.add(head);
    g.userData = { legL, legR, armL, armR, walkT: 0 };
    return g;
  },

  animateHumanoid(mesh, speed, dt) {
    if (!mesh || !mesh.userData) return;
    if (speed > 0.3) {
      mesh.userData.walkT += dt * speed * 1.1;
      const swing = Math.sin(mesh.userData.walkT) * 0.55;
      mesh.userData.legL.rotation.x = swing;
      mesh.userData.legR.rotation.x = -swing;
      mesh.userData.armL.rotation.x = -swing * 0.8;
      mesh.userData.armR.rotation.x = swing * 0.8;
    } else {
      mesh.userData.legL.rotation.x = 0; mesh.userData.legR.rotation.x = 0;
      mesh.userData.armL.rotation.x = 0; mesh.userData.armR.rotation.x = 0;
    }
  },

  canMoveTo(x, z, r = 0.7) {
    if (Math.abs(x) > GAME_CONFIG.worldHalf || Math.abs(z) > GAME_CONFIG.worldHalf) return false;
    if (x > GAME_CONFIG.riverMinX && x < GAME_CONFIG.riverMaxX && (z < GAME_CONFIG.bridgeMinZ || z > GAME_CONFIG.bridgeMaxZ)) return false;
    for (const c of this.colliders) {
      if (Math.abs(x - c.x) < c.w + r && Math.abs(z - c.z) < c.d + r) return false;
    }
    return true;
  },

  syncOtherPlayers(data) {
    Object.keys(this.otherMeshes).forEach(id => {
      if (!data[id]) { this.scene.remove(this.otherMeshes[id]); delete this.otherMeshes[id]; }
    });
    Object.entries(data).forEach(([id, p]) => {
      if (!this.otherMeshes[id]) {
        const m = this.createHumanoid(p.faction === "orden" ? 0x3b82f6 : 0xfacc15, 0xfde68a);
        this.scene.add(m);
        this.otherMeshes[id] = m;
      }
      this.otherMeshes[id].position.set(p.x, 0, p.z);
      this.otherMeshes[id].rotation.y = p.rotY || 0;
    });
  },

  updateFlagVisual() {
    if (!this.flagMesh) return;
    const col = state.bridgeFlag === "orden" ? 0x3b82f6 : state.bridgeFlag === "pueblo" ? 0xfacc15 : 0xffffff;
    this.flagMesh.material.color.setHex(col);
  },

  updateHouseVisuals() {},
  spawnTracer() {},
  alertNearbyNPCs() {},
  spawnFleeingBot() {},
  spawnPetDog() {},
  setMissionMarker() {},
  spawnEventCrate() {},
  clearEventCrate() {}
};
