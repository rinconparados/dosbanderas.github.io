/* MOTOR 3D: CUADRÍCULA CALLES 1-5 / CARRERAS 1-4, SEMÁFOROS, EJÉRCITO DEL PUENTE,
   GRÁFICOS MEJORADOS (OJOS, GORRAS, PUERTAS, PATAS Y OREJAS EN PERROS) */
window.World3D = {
  scene: null, camera: null, renderer: null, sunLight: null, hemiLight: null,
  waterMesh: null, flagMesh: null, camYawOffset: 0, manualCamActive: false,
  colliders: [], places: [], traffic: [], policeCars: [], npcs: [], policeBots: [],
  armyBots: [], trafficLights: [],
  streetDogs: [], petDogMesh: null, petDogAttackCd: 0,
  streetLights: [], windowLights: [],
  cows: [], bulls: [], fleeingBots: [], tracers: [],
  houseMeshes: {}, playerMesh: null, otherMeshes: {},
  fishingRodGroup: null, workSackMesh: null, knifeMesh: null, pistolMesh: null,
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
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 0.72);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.0);
    this.sunLight.position.set(55, 85, 45);
    this.sunLight.castShadow = true;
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
    west.position.set(-75, -0.5, 0); west.receiveShadow = true; this.scene.add(west);
    const east = new THREE.Mesh(new THREE.BoxGeometry(126, 1, 280), new THREE.MeshLambertMaterial({ color: 0x64748b }));
    east.position.set(75, -0.5, 0); east.receiveShadow = true; this.scene.add(east);

    this.waterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 280, 8, 24),
      new THREE.MeshPhongMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.82, shininess: 90 })
    );
    this.waterMesh.rotation.x = -Math.PI / 2; this.waterMesh.position.y = -0.35; this.scene.add(this.waterMesh);

    // Calles principales horizontales (Calles 1, 2, 3, 4, 5)
    const roadMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const mainRoad = new THREE.Mesh(new THREE.BoxGeometry(264, 0.14, 15), roadMat);
    mainRoad.position.set(0, 0.02, 0); mainRoad.receiveShadow = true; this.scene.add(mainRoad);

    [-46, 46, -92, 92].forEach(z => {
      const rW = new THREE.Mesh(new THREE.BoxGeometry(118, 0.14, 10), roadMat);
      rW.position.set(-71, 0.02, z); rW.receiveShadow = true; this.scene.add(rW);
      const rE = new THREE.Mesh(new THREE.BoxGeometry(118, 0.14, 10), roadMat);
      rE.position.set(71, 0.02, z); rE.receiveShadow = true; this.scene.add(rE);
    });

    // Carreras verticales (1-4)
    [-26, -68, -110, 26, 68, 110].forEach(x => {
      const vR = new THREE.Mesh(new THREE.BoxGeometry(9, 0.14, 210), roadMat);
      vR.position.set(x, 0.02, 0); vR.receiveShadow = true; this.scene.add(vR);
    });

    // Puente principal
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(28, 0.5, 17), new THREE.MeshLambertMaterial({ color: 0x475569 }));
    bridge.position.set(0, -0.15, 0); this.scene.add(bridge);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 7), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    pole.position.set(0, 3.5, -8); this.scene.add(pole);
    this.flagMesh = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.4, 0.15), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.flagMesh.position.set(1.4, 6.2, -8); this.scene.add(this.flagMesh);
    this.places.push({ id: "flag", label: "Reclamar Bandera (+10%)", emoji: "🚩", type: "flag", x: 0, z: -6.5, radius: 5 });

    // Paso ilegal (balsa)
    const raft = new THREE.Mesh(new THREE.BoxGeometry(25, 0.4, 8), new THREE.MeshLambertMaterial({ color: 0x92400e }));
    raft.position.set(0, -0.1, GAME_CONFIG.raftZ); this.scene.add(raft);
    this.places.push({ id: "raft", label: "Paso Ilegal (Balsa)", emoji: "🛶", type: "raft", x: 0, z: GAME_CONFIG.raftZ, radius: 8 });

    // Muelles de pesca
    [[-16, -24, "pesca_p"], [16, -24, "pesca_o"]].forEach(([x, z, id]) => {
      const dock = new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, 6), new THREE.MeshLambertMaterial({ color: 0x78350f }));
      dock.position.set(x, 0.15, z); this.scene.add(dock);
      const booth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 2.2), new THREE.MeshLambertMaterial({ color: 0x0284c7 }));
      booth.position.set(x + (x < 0 ? -4 : 4), 1.4, z); this.scene.add(booth);
      this.places.push({ id, label: "Vitrina / Pesca ($500)", emoji: "🎣", type: "fishing", x, z, radius: 6.5 });
    });

    // Cultivos
    [[-118, 92, "cultivo_p", "Cultivos Pueblo"], [118, 92, "cultivo_o", "Cultivos Orden"]].forEach(([x, z, id, label]) => {
      const field = new THREE.Mesh(new THREE.BoxGeometry(20, 0.25, 16), new THREE.MeshLambertMaterial({ color: 0x713f12 }));
      field.position.set(x, 0.12, z); this.scene.add(field);
      for (let i = -7; i <= 7; i += 4.5) {
        const row = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 13), new THREE.MeshLambertMaterial({ color: 0x16a34a }));
        row.position.set(x + i, 0.55, z); this.scene.add(row);
      }
      this.places.push({ id, label, emoji: "🌾", type: "farm", x, z, radius: 10 });
    });
  },

  buildRoadMarkingsAndLights() {
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // Rayas divisorias de carril en la avenida central
    for (let x = -124; x <= 124; x += 8) {
      if (x > -14 && x < 14) continue;
      const d = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 0.28), dashMat);
      d.position.set(x, 0.05, 0);
      this.scene.add(d);
    }

    // Cebras peatonales y semáforos en intersecciones
    [-68, -26, 26, 68].forEach(ix => {
      // Cebras horizontales
      for (let oz = -5.5; oz <= 5.5; oz += 2.2) {
        const sL = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.17, 1.0), whiteMat);
        sL.position.set(ix - 6.2, 0.05, oz);
        const sR = sL.clone(); sR.position.x = ix + 6.2;
        this.scene.add(sL, sR);
      }
      // Semáforo
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 5.2, 6), new THREE.MeshLambertMaterial({ color: 0x334155 }));
      post.position.set(ix + 6, 2.6, -8.5);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.6, 0.6), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
      box.position.set(ix + 6, 5.0, -8.5);
      const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const greenMat = new THREE.MeshBasicMaterial({ color: 0x166534 });
      const rLight = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), redMat);
      rLight.position.set(ix + 6, 5.4, -8.18);
      const gLight = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), greenMat);
      gLight.position.set(ix + 6, 4.6, -8.18);
      this.scene.add(post, box, rLight, gLight);
      this.trafficLights.push({ x: ix, redMat, greenMat });
    });
  },

  buildEnvironment() {
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const armMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const bulbGeo = new THREE.BoxGeometry(0.75, 0.28, 0.75);
    const haloGeo = new THREE.CircleGeometry(4.2, 16);

    const addStreetLight = (x, z, faceZ = 1) => {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6.5, 6), poleMat);
      pole.position.y = 3.25;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 1.5), armMat);
      arm.position.set(0, 6.4, faceZ * 0.7);
      const bulbMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(0, 6.25, faceZ * 1.25);
      const haloMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.0, depthWrite: false });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = -Math.PI / 2; halo.position.set(0, 0.08, faceZ * 1.6);
      g.add(pole, arm, bulb, halo);
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.streetLights.push({ bulbMat, haloMat });
    };

    for (let x = -112; x <= 112; x += 28) {
      if (x > -14 && x < 14) continue;
      addStreetLight(x, -8.5, 1);
      addStreetLight(x, 8.5, -1);
    }

    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });
    const leafMat = new THREE.MeshLambertMaterial({ color: 0x15803d });
    [[-18, -32], [-18, 32], [18, -32], [18, 32], [-126, -20], [126, -20], [-126, 40], [126, 40]].forEach(([x, z]) => {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 2.8, 6), trunkMat); trunk.position.y = 1.4;
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 0), leafMat); crown.position.y = 3.8;
      g.add(trunk, crown); g.position.set(x, 0, z);
      this.scene.add(g);
    });
  },

  createAnimalMesh(type, color) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color });
    if (type === "dog") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 1.1), mat); body.position.y = 0.62;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.42, 0.45), mat); head.position.set(0, 0.92, 0.65);
      // Orejas del perro
      const earGeo = new THREE.BoxGeometry(0.12, 0.24, 0.14);
      const earL = new THREE.Mesh(earGeo, mat); earL.position.set(-0.18, 1.16, 0.62);
      const earR = earL.clone(); earR.position.x = 0.18;
      // Patas del perro
      const legGeo = new THREE.BoxGeometry(0.14, 0.42, 0.14);
      [[-0.18, 0.4], [0.18, 0.4], [-0.18, -0.4], [0.18, -0.4]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, mat); leg.position.set(lx, 0.21, lz); g.add(leg);
      });
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.1), mat); tail.position.set(0, 0.88, -0.58); tail.rotation.x = -0.5;
      g.add(body, head, earL, earR, tail);
    } else if (type === "cow" || type === "bull") {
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
      }
      if (type === "bull") {
        const hornMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
        const hL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.45, 0.14), hornMat); hL.position.set(-0.4, 1.95, 1.4); hL.rotation.z = 0.5;
        const hR = hL.clone(); hR.position.x = 0.4; hR.rotation.z = -0.5;
        g.add(hL, hR);
      }
      g.add(body, head);
    }
    return g;
  },

  buildAnimals() {
    [
      { x: -36, z: -12, col: 0x92400e },
      { x: -80, z: 12, col: 0xd97706 },
      { x: 36, z: 12, col: 0x78350f },
      { x: 80, z: -12, col: 0x4b5563 }
    ].forEach(d => {
      const mesh = this.createAnimalMesh("dog", d.col);
      mesh.position.set(d.x, 0, d.z);
      this.scene.add(mesh);
      this.streetDogs.push({ mesh, homeX: d.x, homeZ: d.z, dir: 1, tamed: false });
    });

    const cowPositions = [[-42, 26], [-50, 26], [-116, 32], [-106, 32], [-116, 40], [-106, 40]];
    cowPositions.forEach(([x, z]) => {
      const mesh = this.createAnimalMesh("cow", 0xf8fafc);
      mesh.position.set(x, 0, z);
      this.scene.add(mesh);
      this.cows.push({ mesh, homeX: x, homeZ: z, dir: 1 });
      this.places.push({ id: `cow_${x}_${z}`, label: "Ordeñar Vaca (Balde)", emoji: "🐄", type: "cow", x, z, radius: 5.0 });
    });

    [{ x: -120, z: -86 }, { x: -120, z: -20 }, { x: -120, z: 75 }, { x: 120, z: -86 }, { x: 120, z: 20 }, { x: 120, z: 75 }].forEach(b => {
      const mesh = this.createAnimalMesh("bull", 0x1c1917);
      mesh.position.set(b.x, 0, b.z);
      this.scene.add(mesh);
      this.bulls.push({ mesh, homeX: b.x, homeZ: b.z, hitCd: 0, hp: 90, dead: false, respawnAt: 0 });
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
  },

  restoreGaragedCar() {
    if (!state.player.garagedCar) return;
    const gc = state.player.garagedCar;
    const mesh = this.createCarMesh(gc.color || 0xef4444, !!gc.neon);
    mesh.position.set(gc.x, 0, gc.z);
    mesh.rotation.y = gc.rotY || 0;
    this.scene.add(mesh);
    this.traffic.push({ mesh, dir: 1, speed: 0, parked: true, color: gc.color || 0xef4444, saved: true });
  },

  setMissionMarker(x, z) {
    if (this.missionMarker) { this.scene.remove(this.missionMarker); this.missionMarker = null; }
    if (x == null || z == null) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 1.8), new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
    m.position.set(x, 1.2, z); this.scene.add(m);
    this.missionMarker = m;
  },

  spawnEventCrate(x, z) {
    if (this.eventCrateMesh) this.scene.remove(this.eventCrateMesh);
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.0, 2.4), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
    box.position.y = 1.0;
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 18), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.45 }));
    beacon.position.y = 9;
    g.add(box, beacon); g.position.set(x, 0, z);
    this.scene.add(g);
    this.eventCrateMesh = g;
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

  buildBuilding(x, z, id, label, emoji, type, color, w = 8, d = 7, h = 4.6) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color }));
    base.position.y = h / 2; g.add(base);

    const faceZ = z < 0 ? d / 2 + 0.06 : -d / 2 - 0.06;
    // Puerta
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 0.14), new THREE.MeshLambertMaterial({ color: 0x451a03 }));
    door.position.set(0, 1.1, faceZ);
    g.add(door);

    // Ventanas
    const winMat = new THREE.MeshBasicMaterial({ color: 0x334155 });
    const winGeo = new THREE.BoxGeometry(1.2, 1.0, 0.16);
    [-w * 0.28, w * 0.28].forEach(wx => {
      const win = new THREE.Mesh(winGeo, winMat);
      win.position.set(wx, Math.min(2.6, h * 0.6), faceZ);
      g.add(win);
    });
    this.windowLights.push(winMat);

    if (type === "governor") {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
      dome.position.set(0, h, 0); g.add(dome);
    }

    g.position.set(x, 0, z); this.scene.add(g);
    this.addBoxCollider(x, z, w, d);
    this.places.push({ id, label, emoji, type, x, z: z + (z < 0 ? d / 2 + 2.4 : -d / 2 - 2.4), radius: 5.5 });
  },

  buildHousePlot(x, z, id, label, price, kind = "bot_work") {
    const g = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.3, 8), new THREE.MeshLambertMaterial({ color: kind === "empty_lot" ? 0x4ade80 : 0x94a3b8 }));
    floor.position.y = 0.15; g.add(floor);

    const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.0, 0.18), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    signPost.position.set(0, 1.0, 3.2);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 0.16), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    signBoard.position.set(0, 2.0, 3.2);
    const forSaleSign = new THREE.Group(); forSaleSign.add(signPost, signBoard);
    forSaleSign.visible = kind === "empty_lot"; g.add(forSaleSign);

    const walls = new THREE.Mesh(new THREE.BoxGeometry(7.2, 3.4, 6.2), new THREE.MeshLambertMaterial({ color: 0xfed7aa }));
    walls.position.y = 1.8; walls.visible = false; g.add(walls);

    const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.0, 0.15), new THREE.MeshLambertMaterial({ color: 0x451a03 }));
    door.position.set(0, 1.0, 3.15); door.visible = false; g.add(door);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.4, 4), new THREE.MeshLambertMaterial({ color: 0xb91c1c }));
    roof.position.y = 4.7; roof.rotation.y = Math.PI / 4; roof.visible = false; g.add(roof);

    g.position.set(x, 0, z); this.scene.add(g);
    this.houseMeshes[id] = { walls, door, roof, forSaleSign, kind };
    this.places.push({
      id, label, kind, price, emoji: kind === "empty_lot" ? "🟩" : "🧱",
      type: "house", x, z: z + (z < 0 ? 5.6 : -5.6), radius: 6.0
    });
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
        if (h.progress >= 100) {
          p.emoji = h.owner ? "🏠" : "🏡";
          p.label = h.owner ? `Casa de @${h.owner}` : "Casa Terminada";
        } else {
          p.emoji = parts.kind === "empty_lot" ? "🟩" : "🧱";
          if (h.owner) p.label = `En construcción (${h.progress}%)`;
        }
      }
    });
  },

  buildCities() {
    // --- EDIFICIOS PRINCIPALES (Gobernaciones reubicadas dentro de cuadra, NO en la calle) ---
    this.buildBuilding(-47, -23, "tienda_p", "Tienda Pueblo", "🏪", "shop", 0xfacc15);
    this.buildBuilding(-47, -69, "gov_p", "Gobernación Pueblo", "🏛️", "governor", 0x854d0e, 10, 8, 5.8);
    this.buildBuilding(-89, -23, "ferret_p", "Ferretería Pueblo", "🛠️", "hardware", 0xd97706);
    this.buildBuilding(-89, 23, "hosp_p", "Hospital Pueblo", "🏥", "hospital", 0xf8fafc);
    this.buildBuilding(-47, 23, "taller_p", "Taller Pueblo", "🔧", "workshop", 0x334155);
    this.buildBuilding(-89, -69, "pol_p", "Estación Policía Pueblo", "🚔", "police_station", 0x1e3a8a);
    this.buildBuilding(-100, -108, "black_market", "Clandestino (Nv 6+)", "🕶️", "illegal", 0x18181b, 7, 6, 3.6);

    this.buildBuilding(47, -23, "tienda_o", "Supermercado Orden", "🏪", "shop", 0x3b82f6);
    this.buildBuilding(47, -69, "gov_o", "Gobernación Orden", "🏛️", "governor", 0x1e3a8a, 10, 8, 5.8);
    this.buildBuilding(89, -23, "ferret_o", "Ferretería Orden", "🛠️", "hardware", 0xd97706);
    this.buildBuilding(89, 23, "hosp_o", "Clínica Central", "🏥", "hospital", 0xf8fafc);
    this.buildBuilding(47, 23, "taller_o", "Taller Orden", "🔧", "workshop", 0x334155);
    this.buildBuilding(89, -69, "pol_o", "Estación Policía Orden", "🚔", "police_station", 0x1e3a8a);

    // --- 6 LOTES/CASAS POR CUADRA (Más de 72 lotes en cada ciudad con precios más retadores) ---
    const blockRows = [-69, -23, 23, 69];
    const westCols = [-47, -89, -124];
    const eastCols = [47, 89, 124];
    const offsets = [[-10, -8], [0, -8], [10, -8], [-10, 8], [0, 8], [10, 8]];

    westCols.forEach((bx, ci) => {
      blockRows.forEach((bz, ri) => {
        offsets.forEach(([ox, oz], oi) => {
          const x = bx + ox, z = bz + oz;
          const tooClose = this.places.some(p => Math.hypot(p.x - x, p.z - z) < 9);
          if (tooClose) return;
          const id = `lp_${ci}_${ri}_${oi}`;
          const isWork = oi === 0 && ri === 0;
          const price = isWork ? 85000 : 65000 + (ri * 8000);
          this.buildHousePlot(x, z, id, isWork ? "Obra Pueblo" : `Lote P${ci}${ri}-${oi+1}`, price, isWork ? "bot_work" : "empty_lot");
        });
      });
    });

    eastCols.forEach((bx, ci) => {
      blockRows.forEach((bz, ri) => {
        offsets.forEach(([ox, oz], oi) => {
          const x = bx + ox, z = bz + oz;
          const tooClose = this.places.some(p => Math.hypot(p.x - x, p.z - z) < 9);
          if (tooClose) return;
          const id = `lo_${ci}_${ri}_${oi}`;
          const isWork = oi === 0 && ri === 0;
          const price = isWork ? 110000 : 85000 + (ri * 10000);
          this.buildHousePlot(x, z, id, isWork ? "Obra Orden" : `Lote O${ci}${ri}-${oi+1}`, price, isWork ? "bot_work" : "empty_lot");
        });
      });
    });

    const park = new THREE.Mesh(new THREE.BoxGeometry(12, 0.2, 10), new THREE.MeshLambertMaterial({ color: 0x22c55e }));
    park.position.set(89, 0.1, 69); this.scene.add(park);
    this.places.push({ id: "park_o", label: "Parque Entrenamiento", emoji: "💪", type: "gym", x: 89, z: 69, radius: 6 });
  },

  createHumanoid(torsoColor = 0xeab308, isFemale = false, capColor = null) {
    const g = new THREE.Group();
    const skin = new THREE.MeshLambertMaterial({ color: 0xf1c27d });
    const hair = new THREE.MeshLambertMaterial({ color: isFemale ? 0x451a03 : 0x1f2937 });
    const shirt = new THREE.MeshLambertMaterial({ color: torsoColor });
    const pants = new THREE.MeshLambertMaterial({ color: 0x0f172a });

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 14), skin); head.position.y = 2.65; g.add(head);
    const hairMesh = new THREE.Mesh(isFemale ? new THREE.SphereGeometry(0.45, 12, 10) : new THREE.SphereGeometry(0.43, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairMesh.position.y = isFemale ? 2.58 : 2.7; g.add(hairMesh);

    // Ojos
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const eyeGeo = new THREE.SphereGeometry(0.055, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat); eyeL.position.set(-0.14, 2.68, 0.38);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.14;
    g.add(eyeL, eyeR);

    // Gorra (policías / ejército)
    if (capColor !== null) {
      const capMat = new THREE.MeshLambertMaterial({ color: capColor });
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.43, 0.24, 12), capMat);
      crown.position.y = 2.98;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.36), capMat);
      visor.position.set(0, 2.90, 0.36);
      g.add(crown, visor);
    }

    const torso = new THREE.Mesh(new THREE.BoxGeometry(isFemale ? 0.78 : 0.9, 1.05, 0.42), shirt); torso.position.y = 1.7; g.add(torso);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), skin); armL.position.set(-0.58, 1.65, 0);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), skin); armR.position.set(0.58, 1.65, 0);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.05, 0.32), pants); legL.position.set(-0.22, 0.58, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.05, 0.32), pants); legR.position.set(0.22, 0.58, 0);
    g.add(armL, armR, legL, legR);
    g.userData = { armL, armR, legL, legR, walkPhase: Math.random() * Math.PI * 2 };
    return g;
  },

  animateHumanoid(mesh, speed, dt) {
    if (!mesh || !mesh.userData) return;
    const { armL, armR, legL, legR } = mesh.userData;
    if (speed > 0.3) {
      mesh.userData.walkPhase = (mesh.userData.walkPhase || 0) + dt * (speed > 10 ? 7.0 : 4.5);
      const s = Math.sin(mesh.userData.walkPhase) * 0.28;
      armL.rotation.x = s * 0.8; armR.rotation.x = -s * 0.8;
      legL.rotation.x = -s; legR.rotation.x = s;
    } else {
      armL.rotation.x *= 0.82; armR.rotation.x *= 0.82;
      legL.rotation.x *= 0.82; legR.rotation.x *= 0.82;
    }
  },

  createCarMesh(colorHex = 0xef4444, neon = false, isPoliceCar = false) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.95, 2.2), new THREE.MeshLambertMaterial({ color: isPoliceCar ? 0x0f172a : colorHex }));
    body.position.y = 0.85; car.add(body);
    if (isPoliceCar) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.97, 2.24), new THREE.MeshLambertMaterial({ color: 0xffffff }));
      stripe.position.y = 0.85; car.add(stripe);
    }
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.78, 1.92), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    cabin.position.set(-0.15, 1.65, 0); car.add(cabin);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 1.8), new THREE.MeshLambertMaterial({ color: isPoliceCar ? 0xffffff : colorHex }));
    roof.position.set(-0.15, 2.06, 0); car.add(roof);
    if (isPoliceCar) {
      const sirenL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.65), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
      const sirenR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.65), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      sirenL.position.set(-0.15, 2.22, 0.35); sirenR.position.set(-0.15, 2.22, -0.35);
      car.add(sirenL, sirenR);
      car.userData = { sirenL, sirenR };
    }
    const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.32, 12);
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    [[1.35, 1.12], [1.35, -1.12], [-1.35, 1.12], [-1.35, -1.12]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2; w.position.set(wx, 0.45, wz);
      car.add(w);
    });
    if (neon) {
      const under = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 1.8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      under.position.set(0, 0.34, 0); car.add(under);
    }
    return car;
  },

  buildTraffic() {
    [
      { x: -80, dir: 1, color: 0xef4444 },
      { x: 80, dir: -1, color: 0x3b82f6 },
      { x: -20, dir: 1, color: 0xf59e0b },
      { x: 35, dir: -1, color: 0x10b981 }
    ].forEach(c => {
      const mesh = this.createCarMesh(c.color, false, false);
      mesh.position.set(c.x, 0, c.dir === 1 ? 3.8 : -3.8);
      mesh.rotation.y = c.dir === 1 ? 0 : Math.PI;
      this.scene.add(mesh);
      this.traffic.push({ mesh, dir: c.dir, speed: 12, parked: false, color: c.color });
    });
  },

  buildPoliceCars() {
    [
      { x: -75, z: -46, dir: 1, homeX: -75, homeZ: -46 },
      { x: 75, z: -46, dir: -1, homeX: 75, homeZ: -46 },
      { x: -30, z: 46, dir: -1, homeX: -30, homeZ: 46 }
    ].forEach(p => {
      const mesh = this.createCarMesh(0x0f172a, false, true);
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = p.dir === 1 ? 0 : Math.PI;
      this.scene.add(mesh);
      this.policeCars.push({ mesh, dir: p.dir, homeX: p.homeX, homeZ: p.homeZ, hitCd: 0, hp: 350, dead: false, respawnAt: 0 });
    });
  },

  buildNPCs() {
    const spots = [-68, -26, 26, 68];
    spots.forEach((ix, i) => {
      const m = this.createHumanoid(i < 2 ? 0xf59e0b : 0x38bdf8, i % 2 === 1, null);
      m.position.set(ix - 6, 0, -9);
      this.scene.add(m);
      this.npcs.push({ mesh: m, dir: 1, crossX: ix - 6, baseX: ix - 6, baseZ: -9, crossMode: true, hp: 60, dead: false, respawnAt: 0, panicUntil: 0, hitCd: 0 });
    });
    [[-45, 12], [-85, 12], [45, 12], [85, 12]].forEach(([x, z], i) => {
      const m = this.createHumanoid(x < 0 ? 0xeab308 : 0x60a5fa, i % 2 === 0, null);
      m.position.set(x, 0, z); this.scene.add(m);
      this.npcs.push({ mesh: m, dir: i % 2 === 0 ? 1 : -1, baseX: x, baseZ: z, crossMode: false, hp: 60, dead: false, respawnAt: 0, panicUntil: 0, hitCd: 0 });
    });
  },

  buildPoliceBots() {
    [[-46, 8], [-86, -12], [46, -8], [86, -12]].forEach(([x, z]) => {
      const m = this.createHumanoid(0x1e3a8a, false, 0x0f172a);
      m.position.set(x, 0, z); this.scene.add(m);
      this.policeBots.push({ mesh: m, homeX: x, homeZ: z, hitCd: 0, hp: 220, dead: false, respawnAt: 0 });
    });
  },

  // Ejército del puente: gorra amarilla (Pueblo) y azul (Orden)
  buildBridgeArmy() {
    [
      { x: -13, z: -4.5, faction: "pueblo", col: 0x365314, cap: 0xfacc15 },
      { x: -13, z: 4.5, faction: "pueblo", col: 0x365314, cap: 0xfacc15 },
      { x: 13, z: -4.5, faction: "orden", col: 0x1e3a8a, cap: 0x3b82f6 },
      { x: 13, z: 4.5, faction: "orden", col: 0x1e3a8a, cap: 0x3b82f6 }
    ].forEach(a => {
      const m = this.createHumanoid(a.col, false, a.cap);
      m.position.set(a.x, 0, a.z);
      m.rotation.y = a.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2;
      this.scene.add(m);
      this.armyBots.push({ mesh: m, homeX: a.x, homeZ: a.z, faction: a.faction, hitCd: 0 });
    });
  },

  alertNearbyNPCs(x, z) {
    this.npcs.forEach(n => {
      if (n.dead) return;
      const dx = n.mesh.position.x - x, dz = n.mesh.position.z - z;
      const d = Math.hypot(dx, dz) || 1;
      if (d < 26) { n.panicUntil = Date.now() + 6000; n.panicVx = (dx / d) * 10; n.panicVz = (dz / d) * 10; }
    });
  },

  spawnTracer(x, z, rotY) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 16), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
    t.position.set(x + Math.sin(rotY) * 8, 1.6, z + Math.cos(rotY) * 8);
    t.rotation.y = rotY;
    this.scene.add(t);
    this.tracers.push({ mesh: t, life: 0.12 });
  },

  syncOtherPlayers(data) {
    Object.keys(this.otherMeshes).forEach(id => {
      if (!data[id]) { this.scene.remove(this.otherMeshes[id]); delete this.otherMeshes[id]; }
    });
    Object.entries(data).forEach(([id, p]) => {
      if (!this.otherMeshes[id]) {
        this.otherMeshes[id] = this.createHumanoid(p.faction === "orden" ? 0x2563eb : 0xeab308, p.gender === "mujer", p.isPolice ? 0x0f172a : null);
        this.scene.add(this.otherMeshes[id]);
      }
      const m = this.otherMeshes[id];
      m.position.x += (p.x - m.position.x) * 0.25;
      m.position.z += (p.z - m.position.z) * 0.25;
      m.rotation.y = p.rotY || 0;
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
