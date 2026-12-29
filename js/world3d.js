/* MOTOR 3D: PERROS DOMABLES, TRAZADOR LIMPIO, 6 ESPACIOS POR CUADRA Y PARQUES CON MÁQUINAS */
window.World3D = {
  scene: null, camera: null, renderer: null, sunLight: null, hemiLight: null,
  waterMesh: null, flagMesh: null, camYawOffset: 0, manualCamActive: false,
  colliders: [], places: [], traffic: [], policeCars: [], npcs: [], policeBots: [],
  armyBots: [], workerBots: [], trafficLights: [],
  streetDogs: [], petDogMesh: null, petDogAttackCd: 0,
  streetLights: [], windowLights: [],
  cows: [], bulls: [], tracers: [],
  houseMeshes: {}, playerMesh: null, otherMeshes: {}, otherTargets: {},
  fishingRodGroup: null, workSackMesh: null, knifeMesh: null, pistolMesh: null,
  flashlight: null, flashlightTarget: null,
  missionMarker: null, eventCrateMesh: null,

  init() {
    if (this.renderer) return;
    const container = document.getElementById("game-container");
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 70, 250);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 420);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = false;
    container.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 0.78);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.0);
    this.sunLight.position.set(55, 85, 45);
    this.scene.add(this.sunLight);

    this.buildTerrain();
    this.buildRoadMarkingsAndLights();
    this.buildEnvironment();
    this.buildCities();
    this.buildTraffic();
    this.buildPoliceCars();
    this.buildNPCs();
    this.buildPoliceBots();
    this.buildBridgeArmy();
    this.buildAnimals();

    this.playerMesh = this.createHumanoid(
      state.player.faction === "orden" ? 0x2563eb : 0xeab308,
      state.player.gender === "mujer",
      null
    );
    this.attachPlayerProps();
    this.playerMesh.position.set(state.player.x, 0, state.player.z);
    this.playerMesh.rotation.y = state.player.rotY;
    this.scene.add(this.playerMesh);

    window.addEventListener("resize", () => {
      if (!this.camera || !this.renderer) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  },

  buildTerrain() {
    const west = new THREE.Mesh(new THREE.BoxGeometry(126, 1, 280), new THREE.MeshLambertMaterial({ color: 0x65a30d }));
    west.position.set(-75, -0.5, 0); this.scene.add(west);
    const east = new THREE.Mesh(new THREE.BoxGeometry(126, 1, 280), new THREE.MeshLambertMaterial({ color: 0x64748b }));
    east.position.set(75, -0.5, 0); this.scene.add(east);

    this.waterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 280),
      new THREE.MeshPhongMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.82, shininess: 90 })
    );
    this.waterMesh.rotation.x = -Math.PI / 2; this.waterMesh.position.y = -0.35; this.scene.add(this.waterMesh);

    const roadMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const mainRoad = new THREE.Mesh(new THREE.BoxGeometry(264, 0.14, 15), roadMat);
    mainRoad.position.set(0, 0.02, 0); this.scene.add(mainRoad);

    [-46, 46, -92, 92].forEach(z => {
      const rW = new THREE.Mesh(new THREE.BoxGeometry(118, 0.14, 10), roadMat);
      rW.position.set(-71, 0.02, z); this.scene.add(rW);
      const rE = new THREE.Mesh(new THREE.BoxGeometry(118, 0.14, 10), roadMat);
      rE.position.set(71, 0.02, z); this.scene.add(rE);
    });

    [-26, -68, -110, 26, 68, 110].forEach(x => {
      const vR = new THREE.Mesh(new THREE.BoxGeometry(9, 0.14, 210), roadMat);
      vR.position.set(x, 0.02, 0); this.scene.add(vR);
    });

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(28, 0.5, 17), new THREE.MeshLambertMaterial({ color: 0x475569 }));
    bridge.position.set(0, -0.15, 0); this.scene.add(bridge);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 7), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    pole.position.set(0, 3.5, -8); this.scene.add(pole);
    this.flagMesh = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.4, 0.15), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.flagMesh.position.set(1.4, 6.2, -8); this.scene.add(this.flagMesh);
    this.places.push({ id: "flag", label: "Reclamar Bandera (+10%)", emoji: "🚩", type: "flag", x: 0, z: -6.5, radius: 5 });

    const raft = new THREE.Mesh(new THREE.BoxGeometry(25, 0.4, 8), new THREE.MeshLambertMaterial({ color: 0x92400e }));
    raft.position.set(0, -0.1, GAME_CONFIG.raftZ); this.scene.add(raft);
    this.places.push({ id: "raft", label: "Paso Ilegal (Balsa)", emoji: "🛶", type: "raft", x: 0, z: GAME_CONFIG.raftZ, radius: 8 });

    [[-16, -24, "pesca_p"], [16, -24, "pesca_o"]].forEach(([x, z, id]) => {
      const dock = new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, 6), new THREE.MeshLambertMaterial({ color: 0x78350f }));
      dock.position.set(x, 0.15, z); this.scene.add(dock);
      const booth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 2.2), new THREE.MeshLambertMaterial({ color: 0x0284c7 }));
      booth.position.set(x + (x < 0 ? -4 : 4), 1.4, z); this.scene.add(booth);
      this.places.push({ id, label: "Vitrina / Pesca ($500)", emoji: "🎣", type: "fishing", x, z, radius: 6.5 });
    });

    [[-124, 112, "cultivo_p", "Cultivos Pueblo"], [124, 112, "cultivo_o", "Cultivos Orden"]].forEach(([x, z, id, label]) => {
      const field = new THREE.Mesh(new THREE.BoxGeometry(18, 0.25, 14), new THREE.MeshLambertMaterial({ color: 0x713f12 }));
      field.position.set(x, 0.12, z); this.scene.add(field);
      for (let i = -6; i <= 6; i += 4) {
        const row = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 11), new THREE.MeshLambertMaterial({ color: 0x16a34a }));
        row.position.set(x + i, 0.55, z); this.scene.add(row);
      }
      this.places.push({ id, label, emoji: "🌾", type: "farm", x, z, radius: 10 });
    });
  },

  buildRoadMarkingsAndLights() {
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (let x = -124; x <= 124; x += 8) {
      if (x > -14 && x < 14) continue;
      const d = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 0.28), dashMat);
      d.position.set(x, 0.05, 0); this.scene.add(d);
    }
    [-68, -26, 26, 68].forEach(ix => {
      for (let oz = -5.5; oz <= 5.5; oz += 2.2) {
        const sL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.17, 1.0), whiteMat);
        sL.position.set(ix - 6.2, 0.05, oz);
        const sR = sL.clone(); sR.position.x = ix + 6.2;
        this.scene.add(sL, sR);
      }
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 5.2, 6), new THREE.MeshLambertMaterial({ color: 0x334155 }));
      post.position.set(ix + 6, 2.6, -8.5);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.6, 0.6), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
      box.position.set(ix + 6, 5.0, -8.5);
      const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const greenMat = new THREE.MeshBasicMaterial({ color: 0x166534 });
      const rLight = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), redMat); rLight.position.set(ix + 6, 5.4, -8.18);
      const gLight = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), greenMat); gLight.position.set(ix + 6, 4.6, -8.18);
      this.scene.add(post, box, rLight, gLight);
      this.trafficLights.push({ x: ix, redMat, greenMat });
    });
  },

  buildEnvironment() {
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const armMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const bulbGeo = new THREE.BoxGeometry(0.75, 0.28, 0.75);
    const haloGeo = new THREE.CircleGeometry(4.2, 12);
    const addStreetLight = (x, z, faceZ = 1) => {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6.5, 6), poleMat); pole.position.y = 3.25;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 1.5), armMat); arm.position.set(0, 6.4, faceZ * 0.7);
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
      const bulb = new THREE.Mesh(bulbGeo, bulbMat); bulb.position.set(0, 6.25, faceZ * 1.25);
      const haloMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.0, depthWrite: false });
      const halo = new THREE.Mesh(haloGeo, haloMat); halo.rotation.x = -Math.PI / 2; halo.position.set(0, 0.08, faceZ * 1.6);
      g.add(pole, arm, bulb, halo); g.position.set(x, 0, z);
      this.scene.add(g);
      this.streetLights.push({ bulbMat, haloMat });
    };
    for (let x = -112; x <= 112; x += 28) {
      if (x > -14 && x < 14) continue;
      addStreetLight(x, -8.5, 1); addStreetLight(x, 8.5, -1);
    }
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x15803d });
    [[-18, -32], [-18, 32], [18, -32], [18, 32], [-126, -20], [126, -20], [-126, 40], [126, 40]].forEach(([x, z]) => {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 2.8, 6), trunkMat); trunk.position.y = 1.4;
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 0), leafMat); crown.position.y = 3.8;
      g.add(trunk, crown); g.position.set(x, 0, z); this.scene.add(g);
    });
  },

  createAnimalMesh(type, color) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color });
    if (type === "dog") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 1.1), mat); body.position.y = 0.62;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 0.45), mat); head.position.set(0, 0.92, 0.65);
      const earGeo = new THREE.BoxGeometry(0.12, 0.24, 0.14);
      const earL = new THREE.Mesh(earGeo, mat); earL.position.set(-0.18, 1.16, 0.62);
      const earR = earL.clone(); earR.position.x = 0.18;
      const legGeo = new THREE.BoxGeometry(0.14, 0.42, 0.14);
      [[-0.18, 0.4], [0.18, 0.4], [-0.18, -0.4], [0.18, -0.4]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, mat); leg.position.set(lx, 0.21, lz); g.add(leg);
      });
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.1), mat); tail.position.set(0, 0.88, -0.58); tail.rotation.x = -0.5;
      g.add(body, head, earL, earR, tail);
    } else {
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.15, 2.3), mat); body.position.y = 1.15;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.8, 0.9), mat); head.position.set(0, 1.5, 1.35);
      const legGeo = new THREE.BoxGeometry(0.28, 0.85, 0.28);
      const legMat = new THREE.MeshLambertMaterial({ color: type === "cow" ? 0x1f2937 : 0x090d16 });
      [[-0.45, 0.75], [0.45, 0.75], [-0.45, -0.75], [0.45, -0.75]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, legMat); leg.position.set(lx, 0.42, lz); g.add(leg);
      });
      if (type === "cow") {
        const spotMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
        const s1 = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.5, 0.65), spotMat); s1.position.set(0, 1.25, -0.35);
        const s2 = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.4, 0.55), spotMat); s2.position.set(0, 1.0, 0.65);
        g.add(s1, s2);
      } else {
        const hornMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
        const hL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 0.14), hornMat); hL.position.set(-0.4, 1.95, 1.4); hL.rotation.z = 0.5;
        const hR = hL.clone(); hR.position.x = 0.4; hR.rotation.z = -0.5; g.add(hL, hR);
      }
      g.add(body, head);
    }
    return g;
  },

  buildAnimals() {
    [
      { id: "dog_0", x: -36, z: -12, col: 0x92400e },
      { id: "dog_1", x: -80, z: 12, col: 0xd97706 },
      { id: "dog_2", x: 36, z: 12, col: 0x78350f },
      { id: "dog_3", x: 80, z: -12, col: 0x4b5563 }
    ].forEach(d => {
      const mesh = this.createAnimalMesh("dog", d.col);
      mesh.position.set(d.x, 0, d.z); this.scene.add(mesh);
      const dogObj = { id: d.id, mesh, homeX: d.x, homeZ: d.z, dir: 1, tamed: false };
      this.streetDogs.push(dogObj);
      this.places.push({ id: d.id, label: "Domar Perro (Hueso)", emoji: "🐶", type: "dog", dogRef: dogObj, x: d.x, z: d.z, radius: 4.5 });
    });

    [[-42, 26], [-50, 26], [-118, -32], [-126, -32]].forEach(([x, z], i) => {
      const mesh = this.createAnimalMesh("cow", 0xf8fafc);
      mesh.position.set(x, 0, z); this.scene.add(mesh);
      const cowObj = { id: `cow_${i}`, mesh, homeX: x, homeZ: z, dir: 1, tied: false };
      this.cows.push(cowObj);
      this.places.push({ id: `cow_${i}`, label: "Vaca (Ordeñar / Cuerda)", emoji: "🐄", type: "cow", cowRef: cowObj, x, z, radius: 5.2 });
    });

    [[-122, -86], [-122, -20], [122, -86], [122, 20]].forEach(([x, z], i) => {
      const mesh = this.createAnimalMesh("bull", 0x1c1917);
      mesh.position.set(x, 0, z); this.scene.add(mesh);
      this.bulls.push({ id: `bull_${i}`, mesh, homeX: x, homeZ: z, hitCd: 0, hp: 90, dead: false, respawnAt: 0 });
    });
  },

  spawnPetDog() {
    if (this.petDogMesh) return;
    this.petDogMesh = this.createAnimalMesh("dog", 0xb45309);
    this.petDogMesh.position.set(state.player.x + 1.5, 0, state.player.z + 1.5);
    this.scene.add(this.petDogMesh);
  },

  attachPlayerProps() {
    const rod = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 3.6), new THREE.MeshLambertMaterial({ color: 0x78350f }));
    pole.rotation.x = Math.PI / 3; pole.position.set(0.45, 2.0, 1.5);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 2.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    line.position.set(0.45, 1.2, 3.0);
    const bobber = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    bobber.position.set(0.45, 0.1, 3.0);
    rod.add(pole, line, bobber); rod.visible = false;
    this.fishingRodGroup = rod; this.playerMesh.add(rod);

    const sack = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.5, 0.55), new THREE.MeshLambertMaterial({ color: 0xd6d3d1 }));
    sack.position.set(0.38, 2.35, -0.05); sack.visible = false;
    this.workSackMesh = sack; this.playerMesh.add(sack);

    const knife = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.75), new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
    knife.position.set(0.62, 1.55, 0.55); knife.visible = false;
    this.knifeMesh = knife; this.playerMesh.add(knife);

    const pistol = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.52), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
    pistol.position.set(0.62, 1.62, 0.45); pistol.visible = false;
    this.pistolMesh = pistol; this.playerMesh.add(pistol);

    this.flashlight = new THREE.SpotLight(0xfffbeb, 0, 26, Math.PI / 4, 0.4, 1);
    this.flashlight.position.set(0, 2.1, 0.4);
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0, 0.5, 8);
    this.playerMesh.add(this.flashlight);
    this.playerMesh.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;
  },

  restoreGaragedCar() {
    if (!state.player.garagedCar) return;
    const gc = state.player.garagedCar;
    const mesh = this.createCarMesh(gc.color || 0xef4444, !!gc.neon);
    mesh.position.set(gc.x, 0, gc.z); mesh.rotation.y = gc.rotY || 0;
    this.scene.add(mesh);
    this.traffic.push({ id: "garage_" + state.player.user, mesh, dir: 1, speed: 0, parked: true, color: gc.color || 0xef4444, saved: true });
  },

  spawnEventCrate(x, z) {
    if (this.eventCrateMesh) this.scene.remove(this.eventCrateMesh);
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.0, 2.4), new THREE.MeshLambertMaterial({ color: 0xfacc15 })); box.position.y = 1.0;
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 18), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.45 })); beacon.position.y = 9;
    g.add(box, beacon); g.position.set(x, 0, z);
    this.scene.add(g); this.eventCrateMesh = g;
  },

  clearEventCrate() {
    if (this.eventCrateMesh) { this.scene.remove(this.eventCrateMesh); this.eventCrateMesh = null; }
  },

  addBoxCollider(x, z, w, d) {
    this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  },

  canMoveTo(x, z, radius = 0.8) {
    const h = GAME_CONFIG.worldHalf - 2;
    if (x < -h || x > h || z < -h || z > h) return false;
    const inRiver = x + radius > GAME_CONFIG.riverMinX && x - radius < GAME_CONFIG.riverMaxX;
    const onBridge = z >= GAME_CONFIG.bridgeMinZ + 0.5 && z <= GAME_CONFIG.bridgeMaxZ - 0.5;
    const onRaft = z >= GAME_CONFIG.raftZ - 4 && z <= GAME_CONFIG.raftZ + 4;
    if (inRiver && !onBridge && !onRaft) return false;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ) return false;
    }
    return true;
  },

  buildBuilding(x, z, id, label, emoji, type, color, w = 8.2, d = 6.8, h = 4.6) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    base.position.y = h / 2; g.add(base);
    const faceZ = z < 0 ? d / 2 + 0.06 : -d / 2 - 0.06;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 0.14), new THREE.MeshLambertMaterial({ color: 0x451a03 }));
    door.position.set(0, 1.1, faceZ); g.add(door);
    const winMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
    const winGeo = new THREE.BoxGeometry(1.1, 0.95, 0.16);
    [-w * 0.28, w * 0.28].forEach(wx => {
      const win = new THREE.Mesh(winGeo, winMat); win.position.set(wx, Math.min(2.5, h * 0.58), faceZ); g.add(win);
    });
    this.windowLights.push(winMat);
    if (type === "governor") {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
      dome.position.set(0, h, 0); g.add(dome);
    }
    g.position.set(x, 0, z); this.scene.add(g);
    this.addBoxCollider(x, z, w, d);
    this.places.push({ id, label, emoji, type, x, z: z + (z < 0 ? d / 2 + 2.2 : -d / 2 - 2.2), radius: 5.5 });
  },

  buildParkSlot(x, z, id, label) {
    const g = new THREE.Group();
    const p = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.22, 6.8), new THREE.MeshLambertMaterial({ color: 0x22c55e }));
    p.position.y = 0.11; g.add(p);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 0.8), new THREE.MeshLambertMaterial({ color: 0x78350f }));
    bench.position.set(-2.2, 0.4, 1.8); g.add(bench);
    const metal = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.18), metal); postL.position.set(1.2, 1.2, -1.2);
    const postR = postL.clone(); postR.position.x = 3.0;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.0, 8), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
    bar.rotation.z = Math.PI / 2; bar.position.set(2.1, 2.2, -1.2);
    g.add(postL, postR, bar);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.6), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    rack.position.set(2.1, 0.55, 1.5); g.add(rack);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 2.0, 6), new THREE.MeshLambertMaterial({ color: 0x5c3a21 }));
    trunk.position.set(-2.8, 1.0, -1.8);
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), new THREE.MeshLambertMaterial({ color: 0x15803d }));
    crown.position.set(-2.8, 2.6, -1.8);
    g.add(trunk, crown);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.places.push({ id, label, emoji: "💪", type: "gym", x, z, radius: 5.5 });
  },

  buildHousePlot(x, z, id, label, price, kind = "bot_work") {
    const g = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.3, 6.6), new THREE.MeshLambertMaterial({ color: kind === "empty_lot" ? 0x4ade80 : 0x94a3b8 }));
    floor.position.y = 0.15; g.add(floor);
    const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.0, 0.18), new THREE.MeshLambertMaterial({ color: 0xffffff })); signPost.position.set(0, 1.0, 2.5);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 0.16), new THREE.MeshBasicMaterial({ color: 0xfacc15 })); signBoard.position.set(0, 2.0, 2.5);
    const forSaleSign = new THREE.Group(); forSaleSign.add(signPost, signBoard); forSaleSign.visible = kind === "empty_lot"; g.add(forSaleSign);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.2, 5.2), new THREE.MeshLambertMaterial({ color: 0xfed7aa })); walls.position.y = 1.7; walls.visible = false; g.add(walls);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.0, 0.15), new THREE.MeshLambertMaterial({ color: 0x451a03 })); door.position.set(0, 1.0, 2.65); door.visible = false; g.add(door);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.8, 2.3, 4), new THREE.MeshLambertMaterial({ color: 0xb91c1c })); roof.position.y = 4.5; roof.rotation.y = Math.PI / 4; roof.visible = false; g.add(roof);
    g.position.set(x, 0, z); this.scene.add(g);
    this.houseMeshes[id] = { walls, door, roof, forSaleSign, kind };
    this.places.push({ id, label, kind, price, emoji: kind === "empty_lot" ? "🟩" : "🧱", type: "house", x, z: z + (z < 0 ? 4.4 : -4.4), radius: 5.0 });

    if (kind === "bot_work") {
      const worker = this.createHumanoid(0xf97316, false, 0xfacc15);
      worker.position.set(x + 2.0, 0, z + 1.2);
      worker.rotation.y = -Math.PI / 2;
      this.scene.add(worker);
      this.workerBots.push({ mesh: worker, label: "👷 Obrero" });
    }
  },

  updateHouseVisuals() {
    Object.entries(this.houseMeshes).forEach(([id, parts]) => {
      const h = state.houses[id] || { progress: parts.kind === "bot_work" ? 10 : 0, owner: null };
      parts.walls.visible = h.progress >= 40;
      parts.door.visible = h.progress >= 40;
      parts.roof.visible = h.progress >= 100;
      parts.forSaleSign.visible = !h.owner && (parts.kind === "empty_lot" || h.progress >= 100);
      const p = this.places.find(pl => pl.id === id);
      if (p) {
        if (h.progress >= 100) { p.emoji = h.owner ? "🏠" : "🏡"; p.label = h.owner ? `Casa de @${h.owner}` : "Casa Terminada"; }
        else { p.emoji = parts.kind === "empty_lot" ? "🟩" : "🧱"; if (h.owner) p.label = `En construcción (${h.progress}%)`; }
      }
    });
  },

  buildCities() {
    this.buildBuilding(-57, -15, "tienda_p", "Tienda Pueblo", "🏪", "shop", 0xfacc15);
    this.buildBuilding(-47, -15, "ferret_p", "Ferretería Pueblo", "🛠️", "hardware", 0xd97706);
    this.buildBuilding(-37, -15, "taller_p", "Taller Pueblo", "🔧", "workshop", 0x334155);
    this.buildHousePlot(-57, -31, "lp_cn_0", "Lote Central Pueblo", 75000, "empty_lot");
    this.buildHousePlot(-47, -31, "lp_cn_1", "Obra Central Pueblo", 85000, "bot_work");
    this.buildHousePlot(-37, -31, "lp_cn_2", "Lote Central Pueblo", 75000, "empty_lot");

    this.buildBuilding(-57, -61, "gov_p", "Gobernación Pueblo", "🏛️", "governor", 0x854d0e);
    this.buildBuilding(-47, -61, "pol_p", "Estación Policía Pueblo", "🚔", "police_station", 0x1e3a8a);
    this.buildBuilding(-37, -61, "hosp_p", "Hospital Pueblo", "🏥", "hospital", 0xf8fafc);
    this.buildHousePlot(-57, -77, "lp_gov_0", "Lote Gobierno", 80000, "empty_lot");
    this.buildHousePlot(-47, -77, "lp_gov_1", "Obra Gobierno", 90000, "bot_work");
    this.buildHousePlot(-37, -77, "lp_gov_2", "Lote Gobierno", 80000, "empty_lot");

    this.buildParkSlot(-99, 61, "park_p", "Parque Pueblo");
    this.buildHousePlot(-89, 61, "lp_pk_0", "Obra Parque", 85000, "bot_work");
    this.buildHousePlot(-79, 61, "lp_pk_1", "Lote Parque", 70000, "empty_lot");
    this.buildHousePlot(-99, 77, "lp_pk_2", "Lote Parque", 70000, "empty_lot");
    this.buildHousePlot(-89, 77, "lp_pk_3", "Lote Parque", 70000, "empty_lot");
    this.buildHousePlot(-79, 77, "lp_pk_4", "Obra Parque", 85000, "bot_work");

    [[-10, -7], [0, -7], [10, -7], [-10, 7], [0, 7], [10, 7]].forEach(([ox, oz], i) => {
      this.buildHousePlot(-47 + ox, 69 + oz, `lp_res_${i}`, i % 3 === 0 ? "Obra Pueblo" : `Lote Pueblo ${i + 1}`, i % 3 === 0 ? 85000 : 70000, i % 3 === 0 ? "bot_work" : "empty_lot");
    });

    this.buildBuilding(-100, -108, "black_market", "Clandestino (Nv 6+)", "🕶️", "illegal", 0x18181b, 7.5, 6, 3.8);

    this.buildBuilding(37, -15, "tienda_o", "Supermercado Orden", "🏪", "shop", 0x3b82f6);
    this.buildBuilding(47, -15, "ferret_o", "Ferretería Orden", "🛠️", "hardware", 0xd97706);
    this.buildBuilding(57, -15, "taller_o", "Taller Orden", "🔧", "workshop", 0x334155);
    this.buildHousePlot(37, -31, "lo_cn_0", "Lote Central Orden", 95000, "empty_lot");
    this.buildHousePlot(47, -31, "lo_cn_1", "Obra Central Orden", 110000, "bot_work");
    this.buildHousePlot(57, -31, "lo_cn_2", "Lote Central Orden", 95000, "empty_lot");

    this.buildBuilding(37, -61, "gov_o", "Gobernación Orden", "🏛️", "governor", 0x1e3a8a);
    this.buildBuilding(47, -61, "pol_o", "Estación Policía Orden", "🚔", "police_station", 0x1e3a8a);
    this.buildBuilding(57, -61, "hosp_o", "Clínica Central", "🏥", "hospital", 0xf8fafc);
    this.buildHousePlot(37, -77, "lo_gov_0", "Lote Gobierno", 95000, "empty_lot");
    this.buildHousePlot(47, -77, "lo_gov_1", "Obra Gobierno", 110000, "bot_work");
    this.buildHousePlot(57, -77, "lo_gov_2", "Lote Gobierno", 95000, "empty_lot");

    this.buildParkSlot(79, 61, "park_o", "Parque Entrenamiento");
    this.buildHousePlot(89, 61, "lo_pk_0", "Obra Parque", 110000, "bot_work");
    this.buildHousePlot(99, 61, "lo_pk_1", "Lote Parque", 90000, "empty_lot");
    this.buildHousePlot(79, 77, "lo_pk_2", "Lote Parque", 90000, "empty_lot");
    this.buildHousePlot(89, 77, "lo_pk_3", "Lote Parque", 90000, "empty_lot");
    this.buildHousePlot(99, 77, "lo_pk_4", "Obra Parque", 110000, "bot_work");

    [[-10, -7], [0, -7], [10, -7], [-10, 7], [0, 7], [10, 7]].forEach(([ox, oz], i) => {
      this.buildHousePlot(47 + ox, 69 + oz, `lo_res_${i}`, i % 3 === 0 ? "Obra Orden" : `Lote Orden ${i + 1}`, i % 3 === 0 ? 110000 : 90000, i % 3 === 0 ? "bot_work" : "empty_lot");
    });
  },

  createHumanoid(torsoColor = 0xeab308, isFemale = false, capColor = null) {
    const g = new THREE.Group();
    const skin = new THREE.MeshLambertMaterial({ color: 0xf1c27d });
    const hair = new THREE.MeshLambertMaterial({ color: isFemale ? 0x451a03 : 0x1f2937 });
    const shirt = new THREE.MeshLambertMaterial({ color: torsoColor });
    const pants = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), skin); head.position.y = 2.65; g.add(head);
    const hairMesh = new THREE.Mesh(isFemale ? new THREE.SphereGeometry(0.45, 10, 8) : new THREE.SphereGeometry(0.43, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairMesh.position.y = isFemale ? 2.58 : 2.7; g.add(hairMesh);
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const eyeGeo = new THREE.SphereGeometry(0.055, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat); eyeL.position.set(-0.14, 2.68, 0.38);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.14; g.add(eyeL, eyeR);
    if (capColor !== null) {
      const capMat = new THREE.MeshLambertMaterial({ color: capColor });
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.43, 0.24, 10), capMat); crown.position.y = 2.98;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.36), capMat); visor.position.set(0, 2.90, 0.36);
      g.add(crown, visor);
    }
    const torso = new THREE.Mesh(new THREE.BoxGeometry(isFemale ? 0.78 : 0.9, 1.05, 0.42), shirt); torso.position.y = 1.7; g.add(torso);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), skin); armL.position.set(-0.58, 1.65, 0);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), skin); armR.position.set(0.58, 1.65, 0);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.05, 0.32), pants); legL.position.set(-0.22, 0.58, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.05, 0.32), pants); legR.position.set(0.22, 0.58, 0);
    g.add(armL, armR, legL, legR);
    g.userData = { armL, armR, legL, legR, torso, head, walkPhase: Math.random() * Math.PI * 2 };
    return g;
  },

  animateHumanoid(mesh, speed, dt, actionMode = null) {
    if (!mesh || !mesh.userData) return;
    const { armL, armR, legL, legR } = mesh.userData;
    mesh.userData.walkPhase = (mesh.userData.walkPhase || 0) + dt * (actionMode ? 8.5 : (speed > 10 ? 7.5 : 4.8));
    const s = Math.sin(mesh.userData.walkPhase);

    if (actionMode === "farm") {
      mesh.rotation.x = 0.45;
      mesh.position.y = -0.32 + Math.abs(s) * 0.08;
      armL.rotation.x = -0.9 + s * 0.35;
      armR.rotation.x = -0.9 - s * 0.35;
      legL.rotation.x = -0.35;
      legR.rotation.x = -0.35;
    } else if (actionMode === "work") {
      mesh.rotation.x = 0.22;
      mesh.position.y = -0.14;
      armR.rotation.x = -1.2 + s * 0.7;
      armL.rotation.x = -0.5;
      legL.rotation.x = -0.15;
      legR.rotation.x = 0.15;
    } else {
      mesh.rotation.x = 0;
      mesh.position.y = 0;
      if (speed > 0.3) {
        const a = s * 0.32;
        armL.rotation.x = a * 0.85; armR.rotation.x = -a * 0.85;
        legL.rotation.x = -a; legR.rotation.x = a;
      } else {
        armL.rotation.x *= 0.82; armR.rotation.x *= 0.82;
        legL.rotation.x *= 0.82; legR.rotation.x *= 0.82;
      }
    }
  },

  createCarMesh(colorHex = 0xef4444, neon = false, isPoliceCar = false) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.95, 2.2), new THREE.MeshLambertMaterial({ color: isPoliceCar ? 0x0f172a : colorHex })); body.position.y = 0.85; car.add(body);
    if (isPoliceCar) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.97, 2.24), new THREE.MeshLambertMaterial({ color: 0xffffff })); stripe.position.y = 0.85; car.add(stripe);
    }
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.78, 1.92), new THREE.MeshLambertMaterial({ color: 0x0f172a })); cabin.position.set(-0.15, 1.65, 0); car.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 1.8), new THREE.MeshLambertMaterial({ color: isPoliceCar ? 0xffffff : colorHex })); roof.position.set(-0.15, 2.06, 0); car.add(roof);
    if (isPoliceCar) {
      const sirenL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.65), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
      const sirenR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.65), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      sirenL.position.set(-0.15, 2.22, 0.35); sirenR.position.set(-0.15, 2.22, -0.35); car.add(sirenL, sirenR);
      car.userData = { sirenL, sirenR };
    }
    const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.32, 10);
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    [[1.35, 1.12], [1.35, -1.12], [-1.35, 1.12], [-1.35, -1.12]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat); w.rotation.x = Math.PI / 2; w.position.set(wx, 0.45, wz); car.add(w);
    });
    if (neon) {
      const under = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 1.8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 })); under.position.set(0, 0.34, 0); car.add(under);
    }
    return car;
  },

  buildTraffic() {
    [
      { id: "car_0", x: -80, dir: 1, color: 0xef4444 },
      { id: "car_1", x: 80, dir: -1, color: 0x3b82f6 },
      { id: "car_2", x: -20, dir: 1, color: 0xf59e0b },
      { id: "car_3", x: 35, dir: -1, color: 0x10b981 }
    ].forEach(c => {
      const mesh = this.createCarMesh(c.color, false, false);
      mesh.position.set(c.x, 0, c.dir === 1 ? 3.8 : -3.8);
      mesh.rotation.y = c.dir === 1 ? 0 : Math.PI;
      this.scene.add(mesh);
      this.traffic.push({ id: c.id, mesh, dir: c.dir, speed: 12, parked: false, color: c.color, driver: null });
    });
  },

  buildPoliceCars() {
    [
      { id: "pcar_0", x: -75, z: -46, dir: 1, minX: -115, maxX: -20, homeZ: -46 },
      { id: "pcar_1", x: 75, z: -46, dir: -1, minX: 20, maxX: 115, homeZ: -46 },
      { id: "pcar_2", x: -65, z: 46, dir: -1, minX: -115, maxX: -20, homeZ: 46 }
    ].forEach(p => {
      const mesh = this.createCarMesh(0x0f172a, false, true);
      mesh.position.set(p.x, 0, p.z); mesh.rotation.y = p.dir === 1 ? 0 : Math.PI;
      this.scene.add(mesh);
      this.policeCars.push({ id: p.id, mesh, dir: p.dir, minX: p.minX, maxX: p.maxX, homeZ: p.homeZ, hitCd: 0, hp: 350, dead: false, respawnAt: 0 });
    });
  },

  buildNPCs() {
    [-68, -26, 26, 68].forEach((ix, i) => {
      const m = this.createHumanoid(i < 2 ? 0xf59e0b : 0x38bdf8, i % 2 === 1, null);
      m.position.set(ix - 6, 0, -9); this.scene.add(m);
      this.npcs.push({ id: `npc_${i}`, mesh: m, dir: 1, baseX: ix - 6, baseZ: -9, hp: 60, dead: false, respawnAt: 0, hitCd: 0 });
    });
  },

  buildPoliceBots() {
    [[-46, 8], [-86, -12], [46, -8], [86, -12]].forEach(([x, z], i) => {
      const m = this.createHumanoid(0x1e3a8a, false, 0x0f172a);
      m.position.set(x, 0, z); this.scene.add(m);
      this.policeBots.push({ id: `pbot_${i}`, label: "👮 Policía", mesh: m, homeX: x, homeZ: z, hitCd: 0, hp: 220, dead: false, respawnAt: 0 });
    });
  },

  buildBridgeArmy() {
    [
      { x: -13, z: -4.5, faction: "pueblo", label: "⚔️ Ejército Pueblo", col: 0x365314, cap: 0xfacc15, dir: 1 },
      { x: -13, z: 4.5, faction: "pueblo", label: "⚔️ Ejército Pueblo", col: 0x365314, cap: 0xfacc15, dir: -1 },
      { x: 13, z: -4.5, faction: "orden", label: "⚔️ Ejército Orden", col: 0x1e3a8a, cap: 0x3b82f6, dir: 1 },
      { x: 13, z: 4.5, faction: "orden", label: "⚔️ Ejército Orden", col: 0x1e3a8a, cap: 0x3b82f6, dir: -1 }
    ].forEach(a => {
      const m = this.createHumanoid(a.col, false, a.cap);
      m.position.set(a.x, 0, a.z);
      m.rotation.y = a.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2;
      this.scene.add(m);
      this.armyBots.push({ mesh: m, homeX: a.x, homeZ: a.z, faction: a.faction, label: a.label, dir: a.dir, hitCd: 0 });
    });
  },

  spawnTracer(x, z, rotY) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 7), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    t.position.set(x + Math.sin(rotY) * 3.8, 1.55, z + Math.cos(rotY) * 3.8);
    t.rotation.y = rotY;
    this.scene.add(t);
    this.tracers.push({ mesh: t, life: 0.08 });
  },

  syncOtherPlayers(data) {
    Object.keys(this.otherMeshes).forEach(id => {
      if (!data[id]) {
        this.scene.remove(this.otherMeshes[id]);
        delete this.otherMeshes[id];
        delete this.otherTargets[id];
      }
    });
    Object.entries(data).forEach(([id, p]) => {
      if (!this.otherMeshes[id]) {
        this.otherMeshes[id] = this.createHumanoid(p.faction === "orden" ? 0x2563eb : 0xeab308, p.gender === "mujer", p.isPolice ? 0x0f172a : null);
        this.otherMeshes[id].position.set(p.x, 0, p.z);
        this.scene.add(this.otherMeshes[id]);
      }
      this.otherTargets[id] = p;
    });
  },

  interpolateOtherPlayers(dt) {
    const factor = Math.min(1, dt * 14);
    Object.entries(this.otherTargets).forEach(([id, p]) => {
      const m = this.otherMeshes[id];
      if (!m) return;
      const dist = Math.hypot(p.x - m.position.x, p.z - m.position.z);
      m.position.x += (p.x - m.position.x) * factor;
      m.position.z += (p.z - m.position.z) * factor;
      m.rotation.y = p.rotY || 0;
      m.visible = !p.carId;
      this.animateHumanoid(m, dist > 0.08 ? 8.5 : 0, dt);
    });
  },

  updateFlagVisual() {
    if (!this.flagMesh) return;
    const c = state.bridgeFlag === "pueblo" ? 0xfacc15 : state.bridgeFlag === "orden" ? 0x3b82f6 : 0xffffff;
    this.flagMesh.material.color.setHex(c);
    const el = document.getElementById("hud-flag-status");
    if (el) el.textContent = state.bridgeFlag === "libre" ? "🏳️ Puente libre" : state.bridgeFlag === "pueblo" ? "🚩 Pueblo (+10%)" : "🚩 Orden (+10%)";
  }
};
