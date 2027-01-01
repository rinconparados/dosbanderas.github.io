/* MOTOR 3D: MAPA 400x400, GOBIERNO EN CALLE DEL PUENTE, 6 ESCONDITES, LLUVIA, PARLANTE, CASAS NV 1-3, TANQUE, NPCs Y TAXIS */
window.World3D = {
  scene: null, camera: null, renderer: null, sunLight: null, hemiLight: null,
  waterMesh: null, flagMesh: null, camYawOffset: 0, manualCamActive: false,
  colliders: [], places: [], mapBuildings: [], traffic: [], policeCars: [], npcs: [], policeBots: [],
  armyBots: [], workerBots: [], trafficLights: [],
  trafficMats: { red: null, green: null },
  hidingSpots: [],
  rainSystem: null,
  streetDogs: [], petDogMesh: null, petDogAttackCd: 0, otherDogMeshes: {}, otherTankMeshes: {}, otherCarMeshes: {},
  streetLights: [], windowLights: [],
  cows: [], bulls: [], forestAnimals: [], tracers: [],
  houseMeshes: {}, playerMesh: null, otherMeshes: {}, otherTargets: {},
  fishingRodGroup: null, workSackMesh: null, knifeMesh: null, pistolMesh: null, speakerMesh: null,
  flashlight: null, flashlightTarget: null,
  eventCrateMesh: null,
  taxiMarkerGroup: null,

  init() {
    if (this.renderer) return;
    this.colliders = [];
    this.places = [];
    this.mapBuildings = [];
    const container = document.getElementById("game-container");
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 85, 290);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 480);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = false;
    container.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x3f6212, 0.78);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.0);
    this.sunLight.position.set(65, 95, 55);
    this.scene.add(this.sunLight);

    this.buildTerrain();
    this.buildRoadMarkingsAndLights();
    this.buildEnvironment();
    this.buildForestBorders();
    this.buildHidingSpots();
    this.buildRainSystem();
    this.buildCities();
    this.buildTaxiMarker();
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

  buildTaxiMarker() {
    if (this.taxiMarkerGroup) return;
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.7, 32),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide, transparent: true, opacity: 0.78, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.22;
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 10.5, 10),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.24, depthWrite: false })
    );
    beacon.position.y = 5.25;
    g.add(ring, beacon);
    g.visible = false;
    this.scene.add(g);
    this.taxiMarkerGroup = g;
  },

  setTaxiMarker(x, z, mode = "pickup") {
    if (!this.taxiMarkerGroup) this.buildTaxiMarker();
    this.taxiMarkerGroup.position.set(x, 0, z);
    const col = mode === "dropoff" ? 0x4ade80 : 0x22c55e;
    this.taxiMarkerGroup.children.forEach(ch => {
      if (ch.material) ch.material.color.setHex(col);
    });
    this.taxiMarkerGroup.visible = true;
  },

  clearTaxiMarker() {
    if (this.taxiMarkerGroup) this.taxiMarkerGroup.visible = false;
  },

  buildTerrain() {
    const H = GAME_CONFIG.worldHalf;
    const west = new THREE.Mesh(new THREE.BoxGeometry(H - 12, 1, H * 2), new THREE.MeshLambertMaterial({ color: 0x65a30d }));
    west.position.set(-(H + 12) / 2, -0.5, 0);
    this.scene.add(west);

    const east = new THREE.Mesh(new THREE.BoxGeometry(H - 12, 1, H * 2), new THREE.MeshLambertMaterial({ color: 0x64748b }));
    east.position.set((H + 12) / 2, -0.5, 0);
    this.scene.add(east);

    const eastForestGrass = new THREE.Mesh(new THREE.BoxGeometry(44, 0.96, H * 2), new THREE.MeshLambertMaterial({ color: 0x4d7c0f }));
    eastForestGrass.position.set(178, -0.49, 0);
    this.scene.add(eastForestGrass);

    this.waterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(24, H * 2),
      new THREE.MeshPhongMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.82, shininess: 90 })
    );
    this.waterMesh.rotation.x = -Math.PI / 2;
    this.waterMesh.position.y = -0.35;
    this.scene.add(this.waterMesh);

    const roadMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const mainRoad = new THREE.Mesh(new THREE.BoxGeometry(314, 0.14, 15), roadMat);
    mainRoad.position.set(0, 0.02, 0);
    this.scene.add(mainRoad);

    [-138, -92, -46, 46, 92, 138].forEach(z => {
      const rW = new THREE.Mesh(new THREE.BoxGeometry(134, 0.14, 10), roadMat);
      rW.position.set(-89, 0.02, z);
      const rE = new THREE.Mesh(new THREE.BoxGeometry(134, 0.14, 10), roadMat);
      rE.position.set(89, 0.02, z);
      this.scene.add(rW, rE);
    });

    [-152, -110, -68, -26, 26, 68, 110, 152].forEach(x => {
      const vR = new THREE.Mesh(new THREE.BoxGeometry(9, 0.14, 286), roadMat);
      vR.position.set(x, 0.02, 0);
      this.scene.add(vR);
    });

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(28, 0.5, 17), new THREE.MeshLambertMaterial({ color: 0x475569 }));
    bridge.position.set(0, -0.15, 0);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 7), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    pole.position.set(0, 3.5, -8);
    this.flagMesh = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.4, 0.15), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.flagMesh.position.set(1.4, 6.2, -8);
    this.scene.add(bridge, pole, this.flagMesh);
    this.places.push({ id: "flag", label: "Reclamar Bandera (+10%)", emoji: "🚩", type: "flag", x: 0, z: -6.5, radius: 5 });

    const raft = new THREE.Mesh(new THREE.BoxGeometry(25, 0.4, 8), new THREE.MeshLambertMaterial({ color: 0x92400e }));
    raft.position.set(0, -0.1, GAME_CONFIG.raftZ);
    this.scene.add(raft);
    this.places.push({ id: "raft", label: "Paso Ilegal (Balsa)", emoji: "🛶", type: "raft", x: 0, z: GAME_CONFIG.raftZ, radius: 8 });

    [[-16, -24, "pesca_p"], [16, -24, "pesca_o"]].forEach(([x, z, id]) => {
      const dock = new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, 6), new THREE.MeshLambertMaterial({ color: 0x78350f }));
      dock.position.set(x, 0.15, z);
      const booth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.8, 2.2), new THREE.MeshLambertMaterial({ color: 0x0284c7 }));
      booth.position.set(x + (x < 0 ? -4 : 4), 1.4, z);
      this.scene.add(dock, booth);
      this.places.push({ id, label: "Vitrina / Pesca ($1.500)", emoji: "🎣", type: "fishing", x, z, radius: 6.5 });
    });

    [[-168, 118, "cultivo_p", "Cultivos Pueblo"], [168, 118, "cultivo_o", "Cultivos Orden"]].forEach(([x, z, id, label]) => {
      const field = new THREE.Mesh(new THREE.BoxGeometry(18, 0.25, 14), new THREE.MeshLambertMaterial({ color: 0x713f12 }));
      field.position.set(x, 0.12, z);
      this.scene.add(field);
      for (let i = -6; i <= 6; i += 4) {
        const row = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.7, 11), new THREE.MeshLambertMaterial({ color: 0x16a34a }));
        row.position.set(x + i, 0.55, z);
        this.scene.add(row);
      }
      this.places.push({ id, label, emoji: "🌾", type: "farm", x, z, radius: 10 });
    });
  },

  buildRoadMarkingsAndLights() {
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const postMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const boxMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });

    this.trafficMats.red = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    this.trafficMats.green = new THREE.MeshBasicMaterial({ color: 0x166534 });

    for (let x = -152; x <= 152; x += 8) {
      if (x > -14 && x < 14) continue;
      const d = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 0.28), dashMat);
      d.position.set(x, 0.05, 0);
      this.scene.add(d);
    }

    const postGeo = new THREE.CylinderGeometry(0.14, 0.16, 5.2, 6);
    const boxGeo = new THREE.BoxGeometry(0.55, 1.5, 0.55);
    const bulbGeo = new THREE.SphereGeometry(0.2, 6, 6);
    const zebraGeo = new THREE.BoxGeometry(2.4, 0.17, 0.9);

    const xs = [-152, -110, -68, -26, 26, 68, 110, 152];
    const zs = [-138, -92, -46, 0, 46, 92, 138];

    zs.forEach(iz => {
      xs.forEach(ix => {
        const zSpan = iz === 0 ? 5.5 : 3.6;
        for (let oz = -zSpan; oz <= zSpan; oz += 2.2) {
          const sL = new THREE.Mesh(zebraGeo, whiteMat);
          sL.position.set(ix - 5.8, 0.05, iz + oz);
          const sR = new THREE.Mesh(zebraGeo, whiteMat);
          sR.position.set(ix + 5.8, 0.05, iz + oz);
          this.scene.add(sL, sR);
        }

        const pz = iz === 0 ? 8.2 : 6.0;
        const bulbs = [];
        [[ix + 5.8, -pz, 1], [ix - 5.8, pz, -1]].forEach(([sx, sz, faceDir]) => {
          const post = new THREE.Mesh(postGeo, postMat);
          post.position.set(sx, 2.6, sz);
          const box = new THREE.Mesh(boxGeo, boxMat);
          box.position.set(sx, 5.0, sz);
          const rLight = new THREE.Mesh(bulbGeo, this.trafficMats.red);
          rLight.position.set(sx + faceDir * 0.28, 5.35, sz);
          const gLight = new THREE.Mesh(bulbGeo, this.trafficMats.green);
          gLight.position.set(sx + faceDir * 0.28, 4.65, sz);
          this.scene.add(post, box, rLight, gLight);
          bulbs.push(rLight, gLight);
        });

        this.trafficLights.push({ x: ix, z: iz, bulbs });
      });
    });
  },

  buildEnvironment() {
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const armMat = new THREE.MeshLambertMaterial({ color: 0x475569 });
    const bulbGeo = new THREE.BoxGeometry(0.75, 0.28, 0.75);
    const haloGeo = new THREE.CircleGeometry(4.2, 12);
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
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(0, 0.08, faceZ * 1.6);
      g.add(pole, arm, bulb, halo);
      g.position.set(x, 0, z);
      this.scene.add(g);
      this.streetLights.push({ bulbMat, haloMat });
    };
    for (let x = -148; x <= 148; x += 28) {
      if (x > -14 && x < 14) continue;
      addStreetLight(x, -8.5, 1);
      addStreetLight(x, 8.5, -1);
    }
  },

  buildForestBorders() {
    const spots = [];
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 360; i++) {
      const side = i % 4;
      let x = 0, z = 0;
      if (side === 0) { x = -160 - rand() * 36; z = -194 + rand() * 388; }
      else if (side === 1) { x = 160 + rand() * 36; z = -194 + rand() * 388; }
      else if (side === 2) { x = -194 + rand() * 388; z = -146 - rand() * 48; }
      else { x = -194 + rand() * 388; z = 146 + rand() * 48; }

      if (Math.abs(x) < 16) continue;
      if (Math.abs(x) > 156 && z > 106 && z < 130) continue;
      spots.push({ x, z, s: 0.8 + rand() * 0.75 });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.0, 5);
    const crownGeo = new THREE.ConeGeometry(2.1, 4.6, 6);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x5c3a21 });
    const crownMat = new THREE.MeshLambertMaterial({ color: 0x166534 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, spots.length);
    const dummy = new THREE.Object3D();

    spots.forEach((sp, i) => {
      dummy.position.set(sp.x, 1.5 * sp.s, sp.z);
      dummy.scale.set(sp.s, sp.s, sp.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(sp.x, 4.6 * sp.s, sp.z);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
    });
    this.scene.add(trunks, crowns);
  },

  buildHidingSpots() {
    const coords = [
      { id: "hide_0", x: -176, z: 0 },
      { id: "hide_1", x: -90, z: -170 },
      { id: "hide_2", x: -90, z: 170 },
      { id: "hide_3", x: 176, z: 0 },
      { id: "hide_4", x: 90, z: -170 },
      { id: "hide_5", x: 90, z: 170 }
    ];
    const geo = new THREE.CircleGeometry(3.2, 20);
    coords.forEach(c => {
      const mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false });
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(c.x, 0.08, c.z);
      this.scene.add(m);
      const spot = { id: c.id, x: c.x, z: c.z, mesh: m };
      this.hidingSpots.push(spot);
      this.places.push({ id: c.id, label: "Esconderse (nadie te ve)", emoji: "⚫", type: "hide_spot", spotRef: spot, x: c.x, z: c.z, radius: 4.5 });
    });
  },

  buildRainSystem() {
    const count = 450;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 90;
      positions[i * 3 + 1] = Math.random() * 28;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: 0xbae6fd, size: 0.35, transparent: true, opacity: 0.65 });
    this.rainSystem = new THREE.Points(geo, mat);
    this.rainSystem.visible = false;
    this.scene.add(this.rainSystem);
  },

  buildBlock6(cx, cz, prefix, slots) {
    const offsets = [
      [-11, -8.5], [0, -8.5], [11, -8.5],
      [-11,  8.5], [0,  8.5], [11,  8.5]
    ];
    for (let i = 0; i < 6; i++) {
      const [ox, oz] = offsets[i];
      const x = cx + ox, z = cz + oz;
      const spec = slots[i] || { kind: "empty_lot", price: 140000 };
      const id = `${prefix}_${i}`;
      if (spec.kind === "building") {
        this.buildBuilding(x, z, spec.id || id, spec.label, spec.emoji, spec.type, spec.color, 8.2, 6.8, spec.h || 4.6);
      } else if (spec.kind === "park") {
        this.buildParkSlot(x, z, spec.id || id, spec.label || "Parque");
      } else {
        this.buildHousePlot(x, z, spec.id || id, spec.label || (spec.kind === "bot_work" ? "Obra" : spec.kind === "built_house" ? "Casa en venta" : "Lote"), spec.price || 160000, spec.kind);
      }
    }
  },

  buildGovernmentPair6(cx, prefix, cityTitle, govColor, polColor, hospColor, extraColor) {
    const xs = [-11, 0, 11];
    const topSpecs = [
      { id: `${prefix}_gov`, label: `Gobernación ${cityTitle}`, emoji: "🏛️", type: "governor", color: govColor },
      { id: `${prefix}_pol`, label: `Policía ${cityTitle}`, emoji: "🚔", type: "police_station", color: polColor },
      { id: `${prefix}_hosp`, label: `Hospital ${cityTitle}`, emoji: "🏥", type: "hospital", color: hospColor }
    ];
    const botSpecs = [
      { id: `${prefix}_notaria`, label: `Notaría ${cityTitle}`, emoji: "📜", type: "governor", color: extraColor },
      { id: `${prefix}_fiscalia`, label: `Fiscalía ${cityTitle}`, emoji: "⚖️", type: "police_station", color: polColor },
      { id: `${prefix}_clinica`, label: `Clínica ${cityTitle}`, emoji: "🩺", type: "hospital", color: hospColor }
    ];
    xs.forEach((ox, i) => {
      const t = topSpecs[i];
      this.buildBuilding(cx + ox, -14.5, t.id, t.label, t.emoji, t.type, t.color, 8.2, 6.4, 4.8);
      const b = botSpecs[i];
      this.buildBuilding(cx + ox, 14.5, b.id, b.label, b.emoji, b.type, b.color, 8.2, 6.4, 4.6);
    });
  },

  buildCities() {
    this.buildGovernmentPair6(-47, "gov_p", "Pueblo", 0x854d0e, 0x1e3a8a, 0xf8fafc, 0xa16207);
    this.buildBlock6(-47, -69, "p_cn", [
      { kind: "building", id: "tienda_p", label: "Tienda Pueblo", emoji: "🏪", type: "shop", color: 0xfacc15 },
      { kind: "building", id: "ferret_p", label: "Ferretería Pueblo", emoji: "🛠️", type: "hardware", color: 0xd97706 },
      { kind: "building", id: "taller_p", label: "Taller Pueblo", emoji: "🔧", type: "workshop", color: 0x334155 },
      { kind: "empty_lot", label: "Lote Central", price: 145000 },
      { kind: "bot_work", label: "Obra Central", price: 165000 },
      { kind: "built_house", label: "Casa Central", price: 195000 }
    ]);
    this.buildBlock6(-89, 69, "p_pk", [
      { kind: "park", id: "park_p", label: "Parque Pueblo" },
      { kind: "bot_work", label: "Obra Parque", price: 165000 },
      { kind: "empty_lot", label: "Lote Parque", price: 135000 },
      { kind: "empty_lot", label: "Lote Parque", price: 135000 },
      { kind: "built_house", label: "Casa Parque", price: 185000 },
      { kind: "bot_work", label: "Obra Parque", price: 165000 }
    ]);
    this.buildBlock6(-47, 69, "p_res", [
      { kind: "bot_work", label: "Obra Pueblo", price: 165000 },
      { kind: "empty_lot", label: "Lote Pueblo", price: 135000 },
      { kind: "built_house", label: "Casa Pueblo", price: 185000 },
      { kind: "empty_lot", label: "Lote Pueblo", price: 135000 },
      { kind: "bot_work", label: "Obra Pueblo", price: 165000 },
      { kind: "empty_lot", label: "Lote Pueblo", price: 135000 }
    ]);
    this.buildBlock6(-89, -115, "p_bm", [
      { kind: "building", id: "black_market", label: "Clandestino (Nv 6+)", emoji: "🕶️", type: "illegal", color: 0x18181b, h: 3.8 },
      { kind: "empty_lot", label: "Lote Norte", price: 150000 },
      { kind: "bot_work", label: "Obra Norte", price: 165000 },
      { kind: "built_house", label: "Casa Norte", price: 190000 },
      { kind: "empty_lot", label: "Lote Norte", price: 150000 },
      { kind: "bot_work", label: "Obra Norte", price: 165000 }
    ]);

    const puebloOuterBlocks = [
      [-89, -23, "p_out_w1"], [-89, 23, "p_out_w2"], [-47, 23, "p_out_c2"],
      [-131, -69, "p_out_w3"], [-131, -23, "p_out_w4"], [-131, 23, "p_out_w5"], [-131, 69, "p_out_w6"],
      [-47, -115, "p_out_n1"], [-131, -115, "p_out_n3"],
      [-47, 115, "p_out_s1"], [-89, 115, "p_out_s2"], [-131, 115, "p_out_s3"]
    ];
    puebloOuterBlocks.forEach(([bx, bz, pfx], idx) => {
      this.buildBlock6(bx, bz, pfx, [
        { kind: idx % 2 === 0 ? "empty_lot" : "built_house", price: 145000 },
        { kind: "bot_work", price: 160000 },
        { kind: "empty_lot", price: 140000 },
        { kind: "built_house", price: 185000 },
        { kind: "empty_lot", price: 140000 },
        { kind: idx % 3 === 0 ? "park" : "bot_work", label: idx % 3 === 0 ? "Parquecito Barrial" : "Obra Barrial", price: 160000 }
      ]);
    });

    this.buildGovernmentPair6(47, "gov_o", "Orden", 0x1e3a8a, 0x1d4ed8, 0xf8fafc, 0x0f172a);
    this.buildBlock6(47, -69, "o_cn", [
      { kind: "building", id: "tienda_o", label: "Supermercado Orden", emoji: "🏪", type: "shop", color: 0x3b82f6 },
      { kind: "building", id: "ferret_o", label: "Ferretería Orden", emoji: "🛠️", type: "hardware", color: 0xd97706 },
      { kind: "building", id: "taller_o", label: "Taller Orden", emoji: "🔧", type: "workshop", color: 0x334155 },
      { kind: "empty_lot", label: "Lote Central", price: 185000 },
      { kind: "bot_work", label: "Obra Central", price: 210000 },
      { kind: "built_house", label: "Casa Central", price: 245000 }
    ]);
    this.buildBlock6(89, 69, "o_pk", [
      { kind: "park", id: "park_o", label: "Parque Entrenamiento" },
      { kind: "bot_work", label: "Obra Parque", price: 210000 },
      { kind: "empty_lot", label: "Lote Parque", price: 175000 },
      { kind: "empty_lot", label: "Lote Parque", price: 175000 },
      { kind: "built_house", label: "Casa Parque", price: 230000 },
      { kind: "bot_work", label: "Obra Parque", price: 210000 }
    ]);
    this.buildBlock6(47, 69, "o_res", [
      { kind: "bot_work", label: "Obra Orden", price: 210000 },
      { kind: "empty_lot", label: "Lote Orden", price: 175000 },
      { kind: "built_house", label: "Casa Orden", price: 230000 },
      { kind: "empty_lot", label: "Lote Orden", price: 175000 },
      { kind: "bot_work", label: "Obra Orden", price: 210000 },
      { kind: "empty_lot", label: "Lote Orden", price: 175000 }
    ]);

    const ordenOuterBlocks = [
      [89, -23, "o_out_e1"], [89, 23, "o_out_e2"], [47, 23, "o_out_c2"],
      [131, -69, "o_out_e3"], [131, -23, "o_out_e4"], [131, 23, "o_out_e5"], [131, 69, "o_out_e6"],
      [47, -115, "o_out_n1"], [89, -115, "o_out_n2"], [131, -115, "o_out_n3"],
      [47, 115, "o_out_s1"], [89, 115, "o_out_s2"], [131, 115, "o_out_s3"]
    ];
    ordenOuterBlocks.forEach(([bx, bz, pfx], idx) => {
      this.buildBlock6(bx, bz, pfx, [
        { kind: idx % 2 === 0 ? "built_house" : "empty_lot", price: 185000 },
        { kind: "bot_work", price: 205000 },
        { kind: "empty_lot", price: 175000 },
        { kind: "empty_lot", price: 175000 },
        { kind: "built_house", price: 235000 },
        { kind: idx % 3 === 0 ? "park" : "bot_work", label: idx % 3 === 0 ? "Plaza Orden" : "Obra Orden", price: 205000 }
      ]);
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
    } else if (type === "deer") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.85, 1.65), mat); body.position.y = 1.15;
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.75, 0.32), mat); neck.position.set(0, 1.65, 0.75);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.55), mat); head.position.set(0, 2.02, 0.95);
      const antlerMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
      const aL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), antlerMat); aL.position.set(-0.18, 2.38, 0.88); aL.rotation.z = 0.35;
      const aR = aL.clone(); aR.position.x = 0.18; aR.rotation.z = -0.35;
      const legGeo = new THREE.BoxGeometry(0.16, 0.85, 0.16);
      [[-0.24, 0.6], [0.24, 0.6], [-0.24, -0.6], [0.24, -0.6]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, mat); leg.position.set(lx, 0.42, lz); g.add(leg);
      });
      g.add(body, neck, head, aL, aR);
    } else if (type === "sheep") {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 1.35), mat); body.position.y = 0.85;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.48), new THREE.MeshLambertMaterial({ color: 0x1f2937 })); head.position.set(0, 1.05, 0.82);
      const legGeo = new THREE.BoxGeometry(0.16, 0.5, 0.16);
      [[-0.28, 0.45], [0.28, 0.45], [-0.28, -0.45], [0.28, -0.45]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, new THREE.MeshLambertMaterial({ color: 0x1f2937 })); leg.position.set(lx, 0.25, lz); g.add(leg);
      });
      g.add(body, head);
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
      mesh.position.set(d.x, 0, d.z);
      this.scene.add(mesh);
      const dogObj = { id: d.id, mesh, homeX: d.x, homeZ: d.z, dir: 1, tamed: false };
      this.streetDogs.push(dogObj);
      this.places.push({ id: d.id, label: "Domar Perro (Hueso)", emoji: "🐶", type: "dog", dogRef: dogObj, x: d.x, z: d.z, radius: 4.5 });
    });

    [
      [-168, 96], [-174, 96], [-162, 92], [-171, 88],
      [168, 96], [174, 96], [162, 92], [171, 88]
    ].forEach(([x, z], i) => {
      const mesh = this.createAnimalMesh("cow", 0xf8fafc);
      mesh.position.set(x, 0, z);
      this.scene.add(mesh);
      const stake = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, 0.9, 6),
        new THREE.MeshLambertMaterial({ color: 0x78350f })
      );
      stake.position.set(x, 0.45, z);
      stake.visible = false;
      this.scene.add(stake);

      const cowObj = {
        id: `cow_${i}`, mesh, stakeMesh: stake,
        homeX: x, homeZ: z, anchorX: x, anchorZ: z,
        dir: i % 2 === 0 ? 1 : -1, wanderTimer: 0, wanderAngle: 0,
        tied: false, anchored: false, busy: false, hp: 75, dead: false, respawnAt: 0
      };
      this.cows.push(cowObj);
      this.places.push({ id: `cow_${i}`, label: "Vaca (Ordeñar / Cuerda)", emoji: "🐄", type: "cow", cowRef: cowObj, x, z, radius: 5.5 });
    });

    [[-168, -86], [-168, -20], [168, -86], [168, 20]].forEach(([x, z], i) => {
      const mesh = this.createAnimalMesh("bull", 0x1c1917);
      mesh.position.set(x, 0, z);
      this.scene.add(mesh);
      this.bulls.push({ id: `bull_${i}`, mesh, homeX: x, homeZ: z, hitCd: 0, hp: 90, dead: false, respawnAt: 0, angryUntil: 0 });
    });

    [
      { type: "deer", x: -175, z: -130, col: 0xb45309 },
      { type: "deer", x: 175, z: -130, col: 0xa16207 },
      { type: "deer", x: -90, z: 162, col: 0x92400e },
      { type: "deer", x: 90, z: -162, col: 0x92400e },
      { type: "sheep", x: -172, z: 45, col: 0xf1f5f9 },
      { type: "sheep", x: 172, z: -45, col: 0xe2e8f0 },
      { type: "sheep", x: -45, z: -160, col: 0xf8fafc },
      { type: "sheep", x: 45, z: 160, col: 0xf8fafc }
    ].forEach((a, i) => {
      const mesh = this.createAnimalMesh(a.type, a.col);
      mesh.position.set(a.x, 0, a.z);
      this.scene.add(mesh);
      this.forestAnimals.push({ id: `fa_${i}`, type: a.type, mesh, homeX: a.x, homeZ: a.z, dir: i % 2 === 0 ? 1 : -1, hp: 55, dead: false, respawnAt: 0 });
    });
  },

  spawnPetDog() {
    if (this.petDogMesh) return;
    this.petDogMesh = this.createAnimalMesh("dog", 0xb45309);
    this.petDogMesh.position.set(state.player.x + 1.5, 0, state.player.z + 1.5);
    this.scene.add(this.petDogMesh);
  },

  createTankMesh(colorHex = 0x3f6212) {
    const tank = new THREE.Group();
    const hullMat = new THREE.MeshLambertMaterial({ color: colorHex });
    const trackMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.25, 3.1), hullMat);
    hull.position.y = 0.95;
    const trackL = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.72, 0.65), trackMat); trackL.position.set(0, 0.42, 1.38);
    const trackR = trackL.clone(); trackR.position.z = -1.38;
    const turret = new THREE.Group();
    turret.position.set(-0.2, 1.85, 0);
    const dome = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.78, 2.2), hullMat);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.4, 8), trackMat);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(2.4, 0.05, 0);
    turret.add(dome, barrel);
    tank.add(hull, trackL, trackR, turret);
    tank.userData = { turret };
    return tank;
  },

  spawnMyTank() {
    if (this.myTankMesh) return this.myTankMesh;
    const col = state.player.faction === "orden" ? 0x1e3a8a : 0x3f6212;
    this.myTankMesh = this.createTankMesh(col);
    this.myTankMesh.position.set(state.player.x, 0, state.player.z);
    this.scene.add(this.myTankMesh);
    return this.myTankMesh;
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

    const speaker = new THREE.Group();
    const spBody = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.95), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    const spCone = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 10), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    spCone.rotation.z = Math.PI / 2; spCone.position.set(-0.23, 0, 0.22);
    const spCone2 = spCone.clone(); spCone2.position.z = -0.22;
    speaker.add(spBody, spCone, spCone2);
    speaker.position.set(-0.55, 2.45, 0.05);
    speaker.visible = false;
    this.speakerMesh = speaker;
    this.playerMesh.add(speaker);

    const knife = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.75), new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
    knife.position.set(0.62, 1.55, 0.55); knife.visible = false;
    this.knifeMesh = knife; this.playerMesh.add(knife);

    const pistol = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 0.52), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
    pistol.position.set(0.62, 1.62, 0.45); pistol.visible = false;
    this.pistolMesh = pistol; this.playerMesh.add(pistol);

    this.flashlight = new THREE.SpotLight(0xfffbeb, 0, 28, Math.PI / 4, 0.4, 1);
    this.flashlight.position.set(0, 2.1, 0.4);
    this.flashlightTarget = new THREE.Object3D();
    this.flashlightTarget.position.set(0, 0.5, 8);
    this.playerMesh.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;
  },

  setHumanoidOpacity(mesh, op) {
    if (!mesh) return;
    mesh.traverse(ch => {
      if (ch.isMesh && ch.material) {
        ch.material.transparent = op < 0.99;
        ch.material.opacity = op;
      }
    });
  },

  restoreGaragedCar() {
    if (!state.player.garagedCar) return;
    const gc = state.player.garagedCar;
    const mesh = this.createCarMesh(gc.color || 0xef4444, !!gc.neon);
    mesh.position.set(gc.x, 0, gc.z); mesh.rotation.y = gc.rotY || 0;
    this.scene.add(mesh);
    this.traffic.push({ id: "garage_" + cleanUser(state.player.user), mesh, axis: "x", dir: 1, speed: 0, parked: true, color: gc.color || 0xef4444, saved: true });
  },

  restoreStolenCar() {
    const saved = state.player.stolenCar;
    if (!saved || !/^car_\d+$/.test(saved.id || "") ||
        !Number.isFinite(Number(saved.x)) || !Number.isFinite(Number(saved.z))) return;
    let car = this.traffic.find(item => item.id === saved.id);
    if (!car) {
      const mesh = this.createCarMesh(saved.color || 0xef4444, !!saved.neon);
      this.scene.add(mesh);
      car = { id: saved.id, mesh, axis: "x", dir: 1, speed: 0, parked: true, color: saved.color || 0xef4444 };
      this.traffic.push(car);
    }
    car.mesh.position.set(Number(saved.x), 0, Number(saved.z));
    car.mesh.rotation.y = Number.isFinite(Number(saved.rotY)) ? Number(saved.rotY) : 0;
    car.parked = true;
    car.driver = null;
    car.stolen = true;
    car.saved = false;
  },

  spawnEventCrate(x, z) {
    this.clearEventCrate();
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.0, 2.4), new THREE.MeshLambertMaterial({ color: 0xfacc15 })); box.position.y = 1.0;
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 18), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.45 })); beacon.position.y = 9;
    g.add(box, beacon); g.position.set(x, 0, z);
    this.scene.add(g); this.eventCrateMesh = g;
  },

  setEventCrate(x, z) {
    this.spawnEventCrate(x, z);
  },

  clearEventCrate() {
    if (this.eventCrateMesh) { this.scene.remove(this.eventCrateMesh); this.eventCrateMesh = null; }
  },

  addBoxCollider(x, z, w, d) {
    this.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  },

  canMoveTo(x, z, radius = 0.8) {
    const h = GAME_CONFIG.worldHalf - 5;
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
    this.mapBuildings.push({ id, x, z, w, d, type });
    this.places.push({ id, label, emoji, type, x, z: z + (z < 0 ? d / 2 + 2.2 : -d / 2 - 2.2), radius: 5.5 });
  },

  buildParkSlot(x, z, id, label) {
    const g = new THREE.Group();
    const p = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.22, 6.8), new THREE.MeshLambertMaterial({ color: 0x22c55e }));
    p.position.y = 0.11;
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 0.8), new THREE.MeshLambertMaterial({ color: 0x78350f }));
    bench.position.set(-2.2, 0.4, 1.8);
    const metal = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.18), metal); postL.position.set(1.2, 1.2, -1.2);
    const postR = postL.clone(); postR.position.x = 3.0;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.0, 8), new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
    bar.rotation.z = Math.PI / 2; bar.position.set(2.1, 2.2, -1.2);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.6), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    rack.position.set(2.1, 0.55, 1.5);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 2.0, 6), new THREE.MeshLambertMaterial({ color: 0x5c3a21 }));
    trunk.position.set(-2.8, 1.0, -1.8);
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), new THREE.MeshLambertMaterial({ color: 0x15803d }));
    crown.position.set(-2.8, 2.6, -1.8);
    g.add(p, bench, postL, postR, bar, rack, trunk, crown);
    g.position.set(x, 0, z);
    this.scene.add(g);
    this.mapBuildings.push({ id, x, z, w: 8.5, d: 6.8, type: "park" });
    this.places.push({ id, label, emoji: "💪", type: "gym", x, z, radius: 5.5 });
  },

  buildHousePlot(x, z, id, label, price, kind = "bot_work") {
    const g = new THREE.Group();
    const floor = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.3, 6.6), new THREE.MeshLambertMaterial({ color: kind === "empty_lot" ? 0x4ade80 : 0x94a3b8 }));
    floor.position.y = 0.15; g.add(floor);
    const signPost = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.0, 0.18), new THREE.MeshLambertMaterial({ color: 0xffffff })); signPost.position.set(0, 1.0, 2.5);
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.9, 0.16), new THREE.MeshBasicMaterial({ color: 0xfacc15 })); signBoard.position.set(0, 2.0, 2.5);
    const forSaleSign = new THREE.Group(); forSaleSign.add(signPost, signBoard);
    forSaleSign.visible = (kind === "empty_lot" || kind === "built_house");
    g.add(forSaleSign);

    const walls = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.2, 5.2), new THREE.MeshLambertMaterial({ color: 0xfed7aa })); walls.position.y = 1.7;
    walls.visible = (kind === "built_house"); g.add(walls);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.0, 0.15), new THREE.MeshLambertMaterial({ color: 0x451a03 })); door.position.set(0, 1.0, 2.65);
    door.visible = (kind === "built_house"); g.add(door);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.8, 2.3, 4), new THREE.MeshLambertMaterial({ color: 0xb91c1c })); roof.position.y = 4.5; roof.rotation.y = Math.PI / 4;
    roof.visible = (kind === "built_house"); g.add(roof);

    const floor2 = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.6, 5.4), new THREE.MeshLambertMaterial({ color: 0xfde68a }));
    floor2.position.y = 4.5; floor2.visible = false; g.add(floor2);
    const balcony = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 1.2), new THREE.MeshLambertMaterial({ color: 0x334155 }));
    balcony.position.set(0, 3.6, 3.1); balcony.visible = false; g.add(balcony);

    const bunkerArmor = new THREE.Mesh(new THREE.BoxGeometry(6.7, 5.9, 5.7), new THREE.MeshLambertMaterial({ color: 0x334155, transparent: true, opacity: 0.35 }));
    bunkerArmor.position.y = 3.1; bunkerArmor.visible = false; g.add(bunkerArmor);

    const roofTurret = new THREE.Group();
    roofTurret.position.set(0, 6.3, 0);
    const tBase = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 0.55, 8), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    const tGun = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 2.2), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    tGun.position.set(0, 0.25, 1.0);
    roofTurret.add(tBase, tGun);
    roofTurret.visible = false; g.add(roofTurret);

    const alarmBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    alarmBeacon.position.set(2.8, 5.9, 2.2); alarmBeacon.visible = false; g.add(alarmBeacon);

    const fireMesh = new THREE.Mesh(
      new THREE.ConeGeometry(3.4, 5.8, 7),
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.78 })
    );
    fireMesh.position.y = 4.2; fireMesh.visible = false; g.add(fireMesh);

    g.position.set(x, 0, z); this.scene.add(g);
    this.houseMeshes[id] = { walls, door, roof, floor2, balcony, bunkerArmor, roofTurret, alarmBeacon, fireMesh, forSaleSign, kind };
    this.mapBuildings.push({ id, x, z, w: 8.2, d: 6.6, type: kind });
    this.places.push({
      id, label, kind, price,
      emoji: kind === "empty_lot" ? "🟩" : kind === "built_house" ? "🏡" : "🧱",
      type: "house", x, z: z + (z < 0 ? 4.4 : -4.4), radius: 5.0
    });

    if (kind === "bot_work") {
      const worker = this.createHumanoid(0xf97316, false, 0xfacc15);
      worker.position.set(x + 2.0, 0, z + 1.2);
      worker.rotation.y = -Math.PI / 2;
      this.scene.add(worker);
      this.workerBots.push({ mesh: worker, label: "👷 Obrero" });
    }
  },

  updateHouseVisuals() {
    const now = serverNow();
    Object.entries(this.houseMeshes).forEach(([id, parts]) => {
      const defaultProg = parts.kind === "built_house" ? 100 : (parts.kind === "bot_work" ? 10 : 0);
      const h = state.houses[id] || { progress: defaultProg, owner: null, level: 1, hp: 320 };
      const lvl = Math.max(1, Math.min(3, Number(h.level || 1)));
      const isBurning = now < (state.burningHouses[id] || 0);

      parts.walls.visible = h.progress >= 40;
      parts.door.visible = h.progress >= 40;
      parts.roof.visible = h.progress >= 100 && lvl === 1;
      parts.floor2.visible = h.progress >= 100 && lvl >= 2;
      parts.balcony.visible = h.progress >= 100 && lvl >= 2;
      parts.bunkerArmor.visible = h.progress >= 100 && lvl >= 3;
      parts.roofTurret.visible = h.progress >= 100 && lvl >= 3;
      parts.alarmBeacon.visible = h.progress >= 100 && lvl >= 3;
      if (parts.fireMesh) parts.fireMesh.visible = isBurning;

      parts.forSaleSign.visible = !h.owner && (parts.kind === "empty_lot" || h.progress >= 100);
      const p = this.places.find(pl => pl.id === id);
      if (p) {
        if (isBurning) {
          p.emoji = "🔥";
          p.label = `Casa en llamas (${id})`;
        } else if (h.progress >= 100) {
          p.emoji = lvl >= 3 ? "🏰" : (h.owner ? "🏠" : "🏡");
          p.label = h.owner ? `Casa Nv.${lvl} de @${h.owner}` : "Casa Terminada";
        } else {
          p.emoji = parts.kind === "empty_lot" ? "🟩" : "🧱";
          if (h.owner) p.label = `En construcción (${h.progress}%)`;
        }
      }
    });
  },

  createHumanoid(torsoColor = 0xeab308, isFemale = false, capColor = null) {
    const g = new THREE.Group();
    const skin = new THREE.MeshLambertMaterial({ color: 0xf1c27d });
    const hair = new THREE.MeshLambertMaterial({ color: isFemale ? 0x451a03 : 0x1f2937 });
    const shirt = new THREE.MeshLambertMaterial({ color: torsoColor });
    const pants = new THREE.MeshLambertMaterial({ color: 0x0f172a });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), skin); head.position.y = 2.65;
    const hairMesh = new THREE.Mesh(isFemale ? new THREE.SphereGeometry(0.45, 10, 8) : new THREE.SphereGeometry(0.43, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair);
    hairMesh.position.y = isFemale ? 2.58 : 2.7;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const eyeGeo = new THREE.SphereGeometry(0.055, 6, 6);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat); eyeL.position.set(-0.14, 2.68, 0.38);
    const eyeR = eyeL.clone(); eyeR.position.x = 0.14;
    g.add(head, hairMesh, eyeL, eyeR);
    if (capColor !== null) {
      const capMat = new THREE.MeshLambertMaterial({ color: capColor });
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.43, 0.24, 10), capMat); crown.position.y = 2.98;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.36), capMat); visor.position.set(0, 2.90, 0.36);
      g.add(crown, visor);
    }
    const torso = new THREE.Mesh(new THREE.BoxGeometry(isFemale ? 0.78 : 0.9, 1.05, 0.42), shirt); torso.position.y = 1.7;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), skin); armL.position.set(-0.58, 1.65, 0);
    const armR = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.9, 0.25), skin); armR.position.set(0.58, 1.65, 0);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.05, 0.32), pants); legL.position.set(-0.22, 0.58, 0);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.05, 0.32), pants); legR.position.set(0.22, 0.58, 0);
    g.add(torso, armL, armR, legL, legR);
    g.userData = { armL, armR, legL, legR, torso, head, walkPhase: Math.random() * Math.PI * 2 };
    return g;
  },

  animateHumanoid(mesh, speed, dt, actionMode = null, carryingSpeaker = false, attackAnim = 0, weaponMode = "punch") {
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
        armL.rotation.x = carryingSpeaker ? -2.35 : a * 0.85;
        armR.rotation.x = -a * 0.85;
        legL.rotation.x = -a; legR.rotation.x = a;
      } else {
        armL.rotation.x = carryingSpeaker ? -2.35 : armL.rotation.x * 0.82;
        armR.rotation.x *= 0.82;
        legL.rotation.x *= 0.82; legR.rotation.x *= 0.82;
      }
    }

    if (attackAnim > 0) {
      const curve = Math.sin(Math.min(1, attackAnim) * Math.PI);
      if (weaponMode === "gun") {
        armR.rotation.x = -Math.PI / 2 - curve * 0.32;
        armR.position.z = curve * 0.22;
      } else {
        armR.rotation.x = -1.55 * curve;
        armR.position.z = curve * 0.52;
      }
    } else {
      armR.position.z = 0;
    }
  },

  createCarMesh(colorHex = 0xef4444, neon = false, isPoliceCar = false, isTaxi = false) {
    const car = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 0.95, 2.2),
      new THREE.MeshLambertMaterial({ color: isPoliceCar ? 0x0f172a : isTaxi ? 0xfacc15 : colorHex })
    );
    body.position.y = 0.85;
    car.add(body);

    if (isPoliceCar) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.97, 2.24), new THREE.MeshLambertMaterial({ color: 0xffffff }));
      stripe.position.y = 0.85;
      car.add(stripe);
    }
    if (isTaxi) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.44, 0.22, 2.24), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
      stripe.position.y = 0.85;
      car.add(stripe);
    }

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.78, 1.92), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    cabin.position.set(-0.15, 1.65, 0);
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.12, 1.8),
      new THREE.MeshLambertMaterial({ color: isPoliceCar ? 0xffffff : isTaxi ? 0xfacc15 : colorHex })
    );
    roof.position.set(-0.15, 2.06, 0);
    car.add(cabin, roof);

    if (isPoliceCar) {
      const sirenL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.65), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
      const sirenR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.65), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
      sirenL.position.set(-0.15, 2.22, 0.35);
      sirenR.position.set(-0.15, 2.22, -0.35);
      car.add(sirenL, sirenR);
      car.userData = { sirenL, sirenR };
    }
    if (isTaxi) {
      const taxiSign = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.28, 1.05), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
      taxiSign.position.set(-0.15, 2.24, 0);
      car.add(taxiSign);
    }

    const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.32, 10);
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x111827 });
    [[1.35, 1.12], [1.35, -1.12], [-1.35, 1.12], [-1.35, -1.12]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.45, wz);
      car.add(w);
    });
    if (neon) {
      const under = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.08, 1.8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
      under.position.set(0, 0.34, 0);
      car.add(under);
    }
    return car;
  },

  buildTraffic() {
    const specs = [
      { id: "car_0", axis: "x", x: -140, dir: 1, z: 3.8, color: 0xef4444, isTaxi: false },
      { id: "car_1", axis: "x", x: -65,  dir: 1, z: 3.8, color: 0xfacc15, isTaxi: true },
      { id: "car_2", axis: "x", x: 10,   dir: 1, z: 3.8, color: 0xa855f7, isTaxi: false },
      { id: "car_3", axis: "x", x: 85,   dir: 1, z: 3.8, color: 0xe11d48, isTaxi: false },
      { id: "car_4", axis: "x", x: 140,  dir: -1, z: -3.8, color: 0x3b82f6, isTaxi: false },
      { id: "car_5", axis: "x", x: 65,   dir: -1, z: -3.8, color: 0xfacc15, isTaxi: true },
      { id: "car_6", axis: "x", x: -10,  dir: -1, z: -3.8, color: 0x10b981, isTaxi: false },
      { id: "car_7", axis: "x", x: -85,  dir: -1, z: -3.8, color: 0x0ea5e9, isTaxi: false },
      { id: "car_8",  axis: "z", x: -66.2, dir: 1,  z: -115, color: 0xf97316, isTaxi: false },
      { id: "car_9",  axis: "z", x: -69.8, dir: -1, z: 115,  color: 0x06b6d4, isTaxi: true },
      { id: "car_10", axis: "z", x: 66.2,  dir: 1,  z: -115, color: 0x8b5cf6, isTaxi: false },
      { id: "car_11", axis: "z", x: 69.8,  dir: -1, z: 115,  color: 0xec4899, isTaxi: true }
    ];
    specs.forEach(c => {
      const mesh = this.createCarMesh(c.color, false, false, c.isTaxi);
      mesh.position.set(c.x, 0, c.z);
      mesh.rotation.y = c.axis === "x" ? (c.dir === 1 ? 0 : Math.PI) : (c.dir === 1 ? -Math.PI / 2 : Math.PI / 2);
      this.scene.add(mesh);
      this.traffic.push({
        id: c.id, mesh, axis: c.axis, dir: c.dir, laneX: c.x, laneZ: c.z, speed: c.isTaxi ? 11 : 12,
        parked: false, color: c.color, driver: null,
        city: c.x >= 0 ? "orden" : "pueblo",
        isTaxi: c.isTaxi, taxiState: "patrol", taxiTimer: 0, taxiTarget: null, passengerNpcId: null,
        taxiStopTimer: 0, passengerBot: null
      });
    });
  },

  buildPoliceCars() {
    [
      { id: "pcar_0", x: -95, z: -46, dir: 1, minX: -148, maxX: -14, homeZ: -46, city: "pueblo" },
      { id: "pcar_1", x: 95, z: -46, dir: -1, minX: 14, maxX: 148, homeZ: -46, city: "orden" },
      { id: "pcar_2", x: -85, z: 46, dir: -1, minX: -148, maxX: -14, homeZ: 46, city: "pueblo" },
      { id: "pcar_3", x: 85, z: 46, dir: 1, minX: 14, maxX: 148, homeZ: 46, city: "orden" }
    ].forEach(p => {
      const mesh = this.createCarMesh(0x0f172a, false, true, false);
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = p.dir === 1 ? 0 : Math.PI;
      this.scene.add(mesh);
      this.policeCars.push({
        id: p.id, mesh, dir: p.dir, minX: p.minX, maxX: p.maxX, homeZ: p.homeZ,
        city: p.city, hitCd: 0, hp: 350, dead: false, respawnAt: 0, officerOut: false
      });
    });
  },

  buildNPCs() {
    const puebloCoords = [
      [-152, -9], [-110, -9], [-68, -9], [-26, -9],
      [-152, 9], [-110, 9], [-68, 9], [-26, 9],
      [-131, -46], [-89, -46], [-47, -46], [-131, 46],
      [-89, 46], [-47, 46], [-110, -92], [-68, -92],
      [-110, 92], [-68, 92], [-152, -138], [-68, -138],
      [-152, 138], [-68, 138]
    ];
    const ordenCoords = [
      [26, -9], [68, -9], [110, -9], [152, -9],
      [26, 9], [68, 9], [110, 9], [152, 9],
      [47, -46], [89, -46], [131, -46], [47, 46],
      [89, 46], [131, 46], [68, -92], [110, -92],
      [68, 92], [110, 92], [68, -138], [152, 138]
    ];

    puebloCoords.forEach(([x, z], i) => {
      const m = this.createHumanoid(i % 2 === 0 ? 0xf59e0b : 0xfacc15, i % 3 === 1, null);
      m.position.set(x, 0, z);
      this.scene.add(m);
      this.npcs.push({
        id: `npc_p_${i}`, faction: "pueblo", mesh: m,
        dir: i % 2 === 0 ? 1 : -1, baseX: x, baseZ: z, homeX: x, homeZ: z,
        hp: 60, dead: false, respawnAt: 0, hitCd: 0, inTaxi: false, reservedByPlayer: false
      });
    });

    ordenCoords.forEach(([x, z], i) => {
      const m = this.createHumanoid(i % 2 === 0 ? 0x38bdf8 : 0x60a5fa, i % 3 === 1, null);
      m.position.set(x, 0, z);
      this.scene.add(m);
      this.npcs.push({
        id: `npc_o_${i}`, faction: "orden", mesh: m,
        dir: i % 2 === 0 ? -1 : 1, baseX: x, baseZ: z, homeX: x, homeZ: z,
        hp: 60, dead: false, respawnAt: 0, hitCd: 0, inTaxi: false, reservedByPlayer: false
      });
    });
  },

  buildPoliceBots() {
    [
      [-46, 8, "pueblo"], [-86, -12, "pueblo"],
      [46, -8, "orden"], [86, -12, "orden"]
    ].forEach(([x, z, city], i) => {
      const m = this.createHumanoid(0x1e3a8a, false, 0x0f172a);
      m.position.set(x, 0, z);
      this.scene.add(m);
      this.policeBots.push({ id: `pbot_${i}`, label: "👮 Policía", city, mesh: m, homeX: x, homeZ: z, hitCd: 0, hp: 220, dead: false, respawnAt: 0 });
    });
  },

  buildBridgeArmy() {
    const armyHp = GAME_CONFIG.armyMaxHp || 450;
    [
      { id: "army_0", x: -13, z: -4.5, faction: "pueblo", homeCity: "pueblo", minX: -24, maxX: -12, label: "⚔️ Ejército Pueblo", col: 0x365314, cap: 0xfacc15, dir: 1 },
      { id: "army_1", x: -13, z: 4.5, faction: "pueblo", homeCity: "pueblo", minX: -24, maxX: -12, label: "⚔️ Ejército Pueblo", col: 0x365314, cap: 0xfacc15, dir: -1 },
      { id: "army_2", x: 13, z: -4.5, faction: "orden", homeCity: "orden", minX: 12, maxX: 24, label: "⚔️ Ejército Orden", col: 0x1e3a8a, cap: 0x3b82f6, dir: 1 },
      { id: "army_3", x: 13, z: 4.5, faction: "orden", homeCity: "orden", minX: 12, maxX: 24, label: "⚔️ Ejército Orden", col: 0x1e3a8a, cap: 0x3b82f6, dir: -1 }
    ].forEach(a => {
      const m = this.createHumanoid(a.col, false, a.cap);
      m.position.set(a.x, 0, a.z);
      m.rotation.y = a.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2;
      this.scene.add(m);
      this.armyBots.push({
        id: a.id, hp: armyHp, dead: false, respawnAt: 0,
        mesh: m, homeX: a.x, homeZ: a.z, faction: a.faction, homeCity: a.homeCity,
        minX: a.minX, maxX: a.maxX, label: a.label, dir: a.dir, hitCd: 0
      });
    });
  },

  spawnTracer(x, z, rotY, isTank = false) {
    const t = new THREE.Mesh(
      new THREE.BoxGeometry(isTank ? 0.35 : 0.06, isTank ? 0.35 : 0.06, isTank ? 12 : 7),
      new THREE.MeshBasicMaterial({ color: isTank ? 0xf97316 : 0xfde047 })
    );
    t.position.set(x + Math.sin(rotY) * (isTank ? 6.2 : 3.8), isTank ? 1.85 : 1.55, z + Math.cos(rotY) * (isTank ? 6.2 : 3.8));
    t.rotation.y = rotY;
    this.scene.add(t);
    this.tracers.push({ mesh: t, life: isTank ? 0.22 : 0.10 });
  },

  removeOtherMap(map, keepFn) {
    Object.keys(map).forEach(id => {
      if (!keepFn(id)) {
        this.scene.remove(map[id]);
        delete map[id];
      }
    });
  },

  removeOtherPlayer(id) {
    if (!id) return;
    [this.otherMeshes, this.otherDogMeshes, this.otherTankMeshes, this.otherCarMeshes].forEach(map => {
      if (map[id]) {
        this.scene.remove(map[id]);
        delete map[id];
      }
    });
    delete this.otherTargets[id];
    delete state.otherAttackUntil[id];
  },

  updateOtherPlayer(id, p) {
    if (!id || !p || !this.scene) return;
    this.syncOtherPlayers({ ...(state.otherPlayers || {}), [id]: p });
  },

  syncOtherPlayers(data) {
    this.removeOtherMap(this.otherMeshes, id => {
      if (data[id]) return true;
      delete this.otherTargets[id];
      delete state.otherAttackUntil[id];
      return false;
    });
    this.removeOtherMap(this.otherDogMeshes, id => !!(data[id] && data[id].hasDog));
    this.removeOtherMap(this.otherTankMeshes, id => !!(data[id] && data[id].tank));
    this.removeOtherMap(this.otherCarMeshes, id => {
      const p = data[id];
      return !!(p && (String(p.carId || "").startsWith("garage_") || p.carParked));
    });

    Object.entries(data).forEach(([id, p]) => {
      if (!this.otherMeshes[id]) {
        this.otherMeshes[id] = this.createHumanoid(p.faction === "orden" ? 0x2563eb : 0xeab308, p.gender === "mujer", p.isPolice ? 0x0f172a : null);
        this.otherMeshes[id].position.set(p.x, 0, p.z);
        this.scene.add(this.otherMeshes[id]);
      }
      if (p.hasDog && !this.otherDogMeshes[id]) {
        const dm = this.createAnimalMesh("dog", 0xb45309);
        dm.position.set(p.x + 1.5, 0, p.z + 1.5);
        this.scene.add(dm);
        this.otherDogMeshes[id] = dm;
      }
      if (p.tank && !this.otherTankMeshes[id]) {
        const tm = this.createTankMesh(p.faction === "orden" ? 0x1e3a8a : 0x3f6212);
        tm.position.set(p.x, 0, p.z);
        this.scene.add(tm);
        this.otherTankMeshes[id] = tm;
      }
      if ((String(p.carId || "").startsWith("garage_") || p.carParked) && !this.otherCarMeshes[id]) {
        const car = this.createCarMesh(p.carColor || 0xef4444, !!p.carNeon, false, false);
        car.position.set(p.carParked ? p.garageX : p.x, 0, p.carParked ? p.garageZ : p.z);
        car.rotation.y = p.carParked ? p.garageRotY || 0 : (p.rotY || 0) - Math.PI / 2;
        this.scene.add(car);
        this.otherCarMeshes[id] = car;
      }
      this.otherTargets[id] = p;
    });
  },

  interpolateOtherPlayers(dt) {
    const factor = Math.min(1, dt * 14);
    const now = serverNow();
    Object.entries(this.otherTargets).forEach(([id, p]) => {
      const m = this.otherMeshes[id];
      if (!m) return;
      const dist = Math.hypot(p.x - m.position.x, p.z - m.position.z);
      m.position.x += (p.x - m.position.x) * factor;
      m.position.z += (p.z - m.position.z) * factor;
      m.rotation.y = p.rotY || 0;
      m.visible = !p.carId && !p.tank;
      this.setHumanoidOpacity(m, p.hid ? 0.35 : 1.0);
      const atkRem = Math.max(0, ((state.otherAttackUntil[id] || state.otherAttackUntil[p.user] || 0) - now) / 280);
      this.animateHumanoid(m, dist > 0.08 ? 8.5 : 0, dt, null, !!p.spk, atkRem, "gun");

      const tm = this.otherTankMeshes[id];
      if (tm) {
        tm.visible = !!p.tank;
        tm.position.x += (p.x - tm.position.x) * factor;
        tm.position.z += (p.z - tm.position.z) * factor;
        tm.rotation.y = (p.rotY || 0) - Math.PI / 2;
      }

      const dm = this.otherDogMeshes[id];
      if (dm) {
        dm.position.x += ((p.x + 1.6) - dm.position.x) * Math.min(1, dt * 6);
        dm.position.z += ((p.z + 1.6) - dm.position.z) * Math.min(1, dt * 6);
        dm.rotation.y = p.rotY || 0;
      }

      const car = this.otherCarMeshes[id];
      if (car) {
        const driving = String(p.carId || "").startsWith("garage_");
        car.visible = driving || !!p.carParked;
        const targetX = driving ? p.x : p.garageX;
        const targetZ = driving ? p.z : p.garageZ;
        car.position.x += (targetX - car.position.x) * factor;
        car.position.z += (targetZ - car.position.z) * factor;
        car.rotation.y = driving ? (p.rotY || 0) - Math.PI / 2 : (p.garageRotY || 0);
      }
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
