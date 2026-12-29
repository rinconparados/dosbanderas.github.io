/* MUNDO 3D: DOS CIUDADES, 8 CUADRAS CON LOTES, 3 NEGOCIOS DEL GOBIERNO, SEMÁFOROS Y CEBRAS EN TODAS LAS CALLES */
window.World3D = {
  scene: null, camera: null, renderer: null,
  playerMesh: null, knifeMesh: null, pistolMesh: null, fishingRodGroup: null, workSackMesh: null,
  flashlight: null, petDogMesh: null,
  hemiLight: null, sunLight: null,
  otherMeshes: {}, places: [], traffic: [], policeCars: [], policeBots: [],
  armyBots: [], workerBots: [], npcs: [], cows: [], bulls: [], streetDogs: [],
  streetLights: [], windowLights: [], trafficLights: [], tracers: [],
  houseVisuals: {}, flagMesh: null, eventCrateMesh: null,
  camYawOffset: 0, manualCamActive: false,

  init() {
    if (this.renderer) return;
    const container = document.getElementById("game-container");
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 45, 190);

    this.camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.5, 450);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 0.75);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.0);
    this.sunLight.position.set(60, 120, 40);
    this.scene.add(this.sunLight);

    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    this.buildTerrain();
    this.buildRoadsAndSignals();
    this.buildCityBlocksAndGovernment();
    this.buildFlagAndSpecials();
    this.buildEntities();
    this.buildPlayerMesh();
  },

  buildTerrain() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 340),
      new THREE.MeshLambertMaterial({ color: 0x166534 })
    );
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);

    // Río
    const rw = GAME_CONFIG.riverMaxX - GAME_CONFIG.riverMinX;
    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(rw, 340),
      new THREE.MeshLambertMaterial({ color: 0x0284c7 })
    );
    river.rotation.x = -Math.PI / 2;
    river.position.set((GAME_CONFIG.riverMinX + GAME_CONFIG.riverMaxX) / 2, 0.05, 0);
    this.scene.add(river);

    // Puente principal
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(rw + 10, 0.5, 14),
      new THREE.MeshLambertMaterial({ color: 0x64748b })
    );
    bridge.position.set(0, 0.2, 0);
    this.scene.add(bridge);
  },

  buildRoadsAndSignals() {
    const roadMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const zebraMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

    const hRoads = [-92, -46, 0, 46, 92];
    const vRoads = [-110, -68, -26, 26, 68, 110];

    hRoads.forEach(z => {
      const road = new THREE.Mesh(new THREE.BoxGeometry(260, 0.08, 11), roadMat);
      road.position.set(0, 0.04, z);
      this.scene.add(road);
      for (let x = -120; x <= 120; x += 10) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(4, 0.1, 0.35), lineMat);
        dash.position.set(x, 0.05, z);
        this.scene.add(dash);
      }
    });

    vRoads.forEach(x => {
      const road = new THREE.Mesh(new THREE.BoxGeometry(10, 0.08, 220), roadMat);
      road.position.set(x, 0.04, 0);
      this.scene.add(road);
    });

    // Cebras (sendero peatonal blanco) y semáforos en TODAS las intersecciones
    hRoads.forEach(z => {
      vRoads.forEach(x => {
        // Cebra horizontal
        for (let o = -4; o <= 4; o += 1.6) {
          const s1 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.11, 0.7), zebraMat);
          s1.position.set(x + 6.5, 0.06, z + o);
          this.scene.add(s1);
          const s2 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.11, 0.7), zebraMat);
          s2.position.set(x - 6.5, 0.06, z + o);
          this.scene.add(s2);
          // Cebra vertical
          const s3 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.11, 1.6), zebraMat);
          s3.position.set(x + o, 0.06, z + 6.5);
          this.scene.add(s3);
          const s4 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.11, 1.6), zebraMat);
          s4.position.set(x + o, 0.06, z - 6.5);
          this.scene.add(s4);
        }
        // Semáforo en esquina
        this.createTrafficLight(x + 6.2, z - 6.2);
      });
    });

    // Postes de luz en avenidas
    [-68, -26, 26, 68].forEach(x => {
      [-70, -23, 23, 70].forEach(z => this.createStreetLight(x + 6, z));
    });
  },

  createTrafficLight(x, z) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.6, 8), new THREE.MeshLambertMaterial({ color: 0x334155 }));
    pole.position.y = 2.3; g.add(pole);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.35, 0.45), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    box.position.y = 4.3; g.add(box);
    const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    const rBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), redMat);
    rBulb.position.set(0, 4.6, 0.22); g.add(rBulb);
    const gBulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), greenMat);
    gBulb.position.set(0, 4.0, 0.22); g.add(gBulb);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.trafficLights.push({ x, z, redMat, greenMat });
  },

  createStreetLight(x, z) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 5.2, 6), new THREE.MeshLambertMaterial({ color: 0x475569 }));
    pole.position.y = 2.6; g.add(pole);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), bulbMat);
    bulb.position.y = 5.2; g.add(bulb);
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.18 });
    const halo = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 8), haloMat);
    halo.position.y = 5.2; g.add(halo);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.streetLights.push({ bulbMat, haloMat });
  },

  addBuilding(x, z, w, h, d, color, label, emoji, type, radius = 5.5) {
    const g = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ color });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.y = h / 2;
    g.add(mesh);
    const wm = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    this.windowLights.push(wm);
    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 1.2, 0.12), wm);
    win.position.set(0, h * 0.6, d / 2 + 0.06);
    g.add(win);
    g.position.set(x, 0, z);
    this.scene.add(g);
    if (type) this.places.push({ id: `${type}_${x}_${z}`, type, label, emoji, x, z, radius });
    return g;
  },

  addLotOrHouse(id, x, z, price, label, kind = "sale") {
    const g = new THREE.Group();
    const slab = new THREE.Mesh(new THREE.BoxGeometry(9, 0.25, 8), new THREE.MeshLambertMaterial({ color: 0x64748b }));
    slab.position.y = 0.12; g.add(slab);
    const houseBody = new THREE.Mesh(new THREE.BoxGeometry(7.2, 4.2, 6.2), new THREE.MeshLambertMaterial({ color: kind === "bot_work" ? 0xf59e0b : 0xe2e8f0 }));
    houseBody.position.y = 2.1; g.add(houseBody);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.6, 2.2, 4), new THREE.MeshLambertMaterial({ color: kind === "bot_work" ? 0x92400e : 0x7f1d1d }));
    roof.position.y = 5.2; roof.rotation.y = Math.PI / 4; g.add(roof);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 0.2), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    sign.position.set(0, 1.5, 4.1); g.add(sign);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.houseVisuals[id] = { group: g, houseBody, roof, sign, kind };
    this.places.push({ id, type: "house", kind, price, label, emoji: "🏠", x, z, radius: 6.2 });
  },

  buildCityBlocksAndGovernment() {
    // CUADRA DERECHA (Orden) - cerca del puente: 3 negocios del gobierno
    this.addBuilding(40, -18, 12, 7.5, 9, 0x1d4ed8, "Gobernación Orden", "🏛️", "governor", 7);
    this.addBuilding(54, -18, 10, 6.5, 9, 0xe2e8f0, "Hospital Orden", "🏥", "hospital", 7);
    this.addBuilding(47, -31, 11, 6.0, 8, 0x1e3a8a, "Comisaría Orden", "🚓", "police_station", 7);

    // CUADRA IZQUIERDA (Pueblo) - cerca del puente: 3 negocios del gobierno (YA NO ESTÁ VACÍA)
    this.addBuilding(-40, -18, 12, 7.5, 9, 0xca8a04, "Gobernación Pueblo", "🏛️", "governor", 7);
    this.addBuilding(-54, -18, 10, 6.5, 9, 0xe2e8f0, "Hospital Pueblo", "🏥", "hospital", 7);
    this.addBuilding(-47, -31, 11, 6.0, 8, 0x1e40af, "Comisaría Pueblo", "🚓", "police_station", 7);

    // Negocios básicos en ambas ciudades
    this.addBuilding(-42, 18, 9, 5, 8, 0xf97316, "Tienda Pueblo", "🛒", "shop", 6.5);
    this.addBuilding(-54, 18, 9, 5, 8, 0x475569, "Ferretería Pueblo", "🛠️", "hardware", 6.5);
    this.addBuilding(-48, 31, 10, 5, 8, 0x0f766e, "Taller Pueblo", "🚗", "workshop", 6.5);
    this.addBuilding(-88, 18, 10, 5, 8, 0x9333ea, "Gimnasio Pueblo", "💪", "gym", 6.5);

    this.addBuilding(42, 18, 9, 5, 8, 0xf97316, "Tienda Orden", "🛒", "shop", 6.5);
    this.addBuilding(54, 18, 9, 5, 8, 0x475569, "Ferretería Orden", "🛠️", "hardware", 6.5);
    this.addBuilding(48, 31, 10, 5, 8, 0x0f766e, "Taller Orden", "🚗", "workshop", 6.5);
    this.addBuilding(88, 18, 10, 5, 8, 0x9333ea, "Gimnasio Orden", "💪", "gym", 6.5);

    // LAS 8 CUADRAS (4 en Pueblo y 4 en Orden) con lotes comprables y obras
    const blocks = [
      // Pueblo (izquierda) - 4 cuadras con lotes disponibles
      { id: "p_n1", x: -89, z: -22, price: 45000, label: "Lote Pueblo Norte 1", kind: "sale" },
      { id: "p_n2", x: -89, z: -34, price: 45000, label: "Obra Pueblo Norte 2", kind: "bot_work" },
      { id: "p_nn1", x: -48, z: -69, price: 50000, label: "Lote Pueblo Centro-N 1", kind: "sale" },
      { id: "p_nn2", x: -89, z: -69, price: 50000, label: "Obra Pueblo Centro-N 2", kind: "bot_work" },
      { id: "p_s1", x: -48, z: 69, price: 48000, label: "Lote Pueblo Sur 1", kind: "sale" },
      { id: "p_s2", x: -89, z: 69, price: 48000, label: "Obra Pueblo Sur 2", kind: "bot_work" },
      { id: "p_w1", x: -89, z: 32, price: 42000, label: "Lote Pueblo Oeste 1", kind: "sale" },

      // Orden (derecha) - 4 cuadras con lotes disponibles
      { id: "o_n1", x: 89, z: -22, price: 45000, label: "Lote Orden Norte 1", kind: "sale" },
      { id: "o_n2", x: 89, z: -34, price: 45000, label: "Obra Orden Norte 2", kind: "bot_work" },
      { id: "o_nn1", x: 48, z: -69, price: 50000, label: "Lote Orden Centro-N 1", kind: "sale" },
      { id: "o_nn2", x: 89, z: -69, price: 50000, label: "Obra Orden Centro-N 2", kind: "bot_work" },
      { id: "o_s1", x: 48, z: 69, price: 48000, label: "Lote Orden Sur 1", kind: "sale" },
      { id: "o_s2", x: 89, z: 69, price: 48000, label: "Obra Orden Sur 2", kind: "bot_work" },
      { id: "o_e1", x: 89, z: 32, price: 42000, label: "Lote Orden Este 1", kind: "sale" }
    ];
    blocks.forEach(b => this.addLotOrHouse(b.id, b.x, b.z, b.price, b.label, b.kind));
  },

  buildFlagAndSpecials() {
    // Bandera del puente
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 7, 8), new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }));
    pole.position.set(0, 3.5, -5.5);
    this.scene.add(pole);
    this.flagMesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 0.15), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    this.flagMesh.position.set(1.3, 6.2, -5.5);
    this.scene.add(this.flagMesh);
    this.places.push({ id: "bridge_flag", type: "flag", label: "Reclamar Bandera", emoji: "🚩", x: 0, z: -4, radius: 5 });

    this.places.push({ id: "fishing_p", type: "fishing", label: "Pesca", emoji: "🎣", x: -16, z: 24, radius: 5.5 });
    this.places.push({ id: "farm_p", type: "farm", label: "Granja", emoji: "🌾", x: -18, z: -60, radius: 6 });
    this.places.push({ id: "illegal_m", type: "illegal", label: "Mercado Clandestino", emoji: "🕶️", x: -18, z: 60, radius: 5 });
    this.places.push({ id: "raft_p", type: "raft", label: "Balsa Ilegal", emoji: "🛶", x: -14, z: 42, radius: 5 });
  },

  createHumanoidMesh(shirtColor, pantsColor = 0x0f172a) {
    const g = new THREE.Group();
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), new THREE.MeshLambertMaterial({ color: 0xf1c27d }));
    head.position.y = 2.15; g.add(head);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.95, 0.45), new THREE.MeshLambertMaterial({ color: shirtColor }));
    body.position.y = 1.4; g.add(body);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.85, 0.32), new THREE.MeshLambertMaterial({ color: pantsColor }));
    legL.position.set(-0.22, 0.45, 0); g.add(legL);
    const legR = legL.clone(); legR.position.x = 0.22; g.add(legR);
    g.userData = { legL, legR };
    return g;
  },

  createCarMesh(color, neon = false) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.1, 2.1), new THREE.MeshLambertMaterial({ color }));
    body.position.y = 0.95; g.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.85, 1.85), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    cabin.position.set(-0.2, 1.85, 0); g.add(cabin);
    const wGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.35, 10);
    const wMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    [[-1.3, 1.05], [1.3, 1.05], [-1.3, -1.05], [1.3, -1.05]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wGeo, wMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.42, wz);
      g.add(w);
    });
    if (neon) {
      const n = new THREE.Mesh(new THREE.BoxGeometry(4.3, 0.1, 2.2), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      n.position.y = 0.2; g.add(n);
    }
    return g;
  },

  buildEntities() {
    // Carros NPC
    [[-30, 2, 1, 0x22c55e], [40, -2, -1, 0xef4444], [-70, 44, 1, 0x3b82f6], [55, -48, -1, 0xfacc15]].forEach(([x, z, dir, col], i) => {
      const m = this.createCarMesh(col);
      m.position.set(x, 0, z);
      m.rotation.y = dir === 1 ? 0 : Math.PI;
      this.scene.add(m);
      this.traffic.push({ id: `car_${i}`, mesh: m, dir, speed: 9, parked: false, driver: null, color: col });
    });

    // Patrullas y policías
    [[-48, -10, -80, -25], [48, 10, 25, 80]].forEach(([x, z, minX, maxX], i) => {
      const m = this.createCarMesh(0x1d4ed8, true);
      m.position.set(x, 0, z);
      this.scene.add(m);
      this.policeCars.push({ id: `pcar_${i}`, mesh: m, homeZ: z, minX, maxX, dir: 1, hp: 150, dead: false });
    });
    [[-47, -25], [47, -25], [-47, 10], [47, 10]].forEach(([x, z], i) => {
      const m = this.createHumanoidMesh(0x1e3a8a, 0x0f172a);
      m.position.set(x, 0, z);
      this.scene.add(m);
      this.policeBots.push({ id: `pbot_${i}`, label: "👮 Policía", mesh: m, hp: 100, dead: false });
    });

    // Ciudadanos NPC
    [[-38, 10], [-56, 12], [38, 10], [56, 12], [-45, -40], [45, -40]].forEach(([x, z], i) => {
      const m = this.createHumanoidMesh(i % 2 ? 0xf59e0b : 0x10b981);
      m.position.set(x, 0, z);
      this.scene.add(m);
      this.npcs.push({ id: `npc_${i}`, mesh: m, hp: 100, dead: false });
    });

    // Perro callejero domable
    const dog = new THREE.Group();
    const dBody = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.5), new THREE.MeshLambertMaterial({ color: 0xb45309 }));
    dBody.position.y = 0.55; dog.add(dBody);
    const dHead = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.45), new THREE.MeshLambertMaterial({ color: 0x92400e }));
    dHead.position.set(0.55, 0.85, 0); dog.add(dHead);
    dog.position.set(34, 0, -10);
    this.scene.add(dog);
    const dogObj = { id: "dog_0", mesh: dog, tamed: false };
    this.streetDogs.push(dogObj);
    this.places.push({ id: "dog_0", type: "dog", dogRef: dogObj, label: "Domar perro (Hueso)", emoji: "🐶", x: 34, z: -10, radius: 4 });

    // Vacas
    [[-24, -56], [24, -56]].forEach(([x, z], i) => {
      const c = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.2, 1), new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
      c.position.set(x, 0.8, z);
      this.scene.add(c);
      const cowObj = { id: `cow_${i}`, mesh: c, homeX: x, dir: 1, tied: false };
      this.cows.push(cowObj);
      this.places.push({ id: `cow_${i}`, type: "cow", cowRef: cowObj, label: "Vaca", emoji: "🐄", x, z, radius: 4.5 });
    });
  },

  buildPlayerMesh() {
    this.playerMesh = this.createHumanoidMesh(state.player.faction === "orden" ? 0x2563eb : 0xfacc15);
    this.knifeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.8), new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }));
    this.knifeMesh.position.set(0.55, 1.35, 0.45); this.knifeMesh.visible = false;
    this.playerMesh.add(this.knifeMesh);
    this.pistolMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.55), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    this.pistolMesh.position.set(0.55, 1.38, 0.4); this.pistolMesh.visible = false;
    this.playerMesh.add(this.pistolMesh);
    this.flashlight = new THREE.SpotLight(0xfef08a, 0, 26, Math.PI / 5, 0.4);
    this.flashlight.position.set(0, 1.8, 0.5);
    this.playerMesh.add(this.flashlight);
    this.scene.add(this.playerMesh);
  },

  spawnPetDog() {
    if (this.petDogMesh) return;
    const dog = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.5), new THREE.MeshLambertMaterial({ color: 0xd97706 }));
    dog.position.set(state.player.x + 2, 0.45, state.player.z);
    this.scene.add(dog);
    this.petDogMesh = dog;
  },

  spawnTracer(x, z, rotY) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 2.5), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    m.position.set(x + Math.sin(rotY) * 2, 1.45, z + Math.cos(rotY) * 2);
    m.rotation.y = rotY;
    this.scene.add(m);
    this.tracers.push({ mesh: m, life: 0.12 });
  },

  animateHumanoid(mesh, speed, dt) {
    if (!mesh.userData) return;
    const swing = speed > 0.2 ? Math.sin(performance.now() * 0.012) * 0.45 : 0;
    mesh.userData.legL.rotation.x = swing;
    mesh.userData.legR.rotation.x = -swing;
  },

  canMoveTo(x, z) {
    if (Math.abs(x) > GAME_CONFIG.worldHalf - 4 || Math.abs(z) > GAME_CONFIG.worldHalf - 4) return false;
    if (x > GAME_CONFIG.riverMinX && x < GAME_CONFIG.riverMaxX && Math.abs(z) > 6.5) return false;
    return true;
  },

  updateHouseVisuals() {
    Object.entries(this.houseVisuals).forEach(([id, v]) => {
      const h = state.houses[id];
      const prog = h?.progress ?? (v.kind === "bot_work" ? 10 : 0);
      v.houseBody.visible = prog >= 100 || !!h?.owner || v.kind === "bot_work";
      v.roof.visible = prog >= 100;
      v.sign.visible = !h?.owner;
    });
  },

  updateFlagVisual() {
    if (!this.flagMesh) return;
    const col = state.bridgeFlag === "orden" ? 0x2563eb : state.bridgeFlag === "pueblo" ? 0xfacc15 : 0xffffff;
    this.flagMesh.material.color.setHex(col);
  },

  restoreGaragedCar() {},
  clearEventCrate() { if (this.eventCrateMesh) { this.scene.remove(this.eventCrateMesh); this.eventCrateMesh = null; } },
  spawnEventCrate(x, z) {
    this.clearEventCrate();
    const m = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 4), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
    m.position.set(x, 1, z);
    this.scene.add(m);
    this.eventCrateMesh = m;
  },

  syncOtherPlayers(data) {
    Object.keys(this.otherMeshes).forEach(id => {
      if (!data[id]) { this.scene.remove(this.otherMeshes[id]); delete this.otherMeshes[id]; }
    });
    Object.entries(data).forEach(([id, p]) => {
      if (!this.otherMeshes[id]) {
        const m = this.createHumanoidMesh(p.faction === "orden" ? 0x2563eb : 0xfacc15);
        this.scene.add(m);
        this.otherMeshes[id] = m;
      }
    });
  },

  interpolateOtherPlayers(dt) {
    const f = Math.min(1, dt * 10);
    Object.entries(state.otherPlayers).forEach(([id, p]) => {
      const m = this.otherMeshes[id];
      if (!m) return;
      m.position.x += (p.x - m.position.x) * f;
      m.position.z += (p.z - m.position.z) * f;
      m.rotation.y = p.rotY || 0;
    });
  }
};
