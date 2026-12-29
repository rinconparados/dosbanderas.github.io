/* MOTOR 3D: DOS BANDERAS (THREE.JS) */
const World3D = {
  scene: null,
  camera: null,
  renderer: null,
  playerMesh: null,
  speakerMesh: null,
  flagMesh: null,
  sunLight: null,
  ambientLight: null,
  otherMeshes: {},
  interactables: [],
  hidingSpots: [],
  cars: [],
  houseMeshes: {},
  colliders: [],

  init() {
    const canvas = document.getElementById("game-canvas");
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 90, 290);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 420);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 0.85);
    this.sunLight.position.set(80, 120, 60);
    this.scene.add(this.sunLight);

    this.buildTerrain();
    this.buildRoads();
    this.buildCities();
    this.buildHidingSpots();
    this.buildTrafficCars();
    this.buildPlayer();

    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  },

  buildTerrain() {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(520, 520),
      new THREE.MeshLambertMaterial({ color: 0x166534 })
    );
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);

    // Río
    const river = new THREE.Mesh(
      new THREE.PlaneGeometry(GAME_CONFIG.riverMaxX - GAME_CONFIG.riverMinX, 520),
      new THREE.MeshLambertMaterial({ color: 0x0ea5e9 })
    );
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, 0.05, 0);
    this.scene.add(river);

    // Puente central
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(28, 0.6, 20),
      new THREE.MeshLambertMaterial({ color: 0x64748b })
    );
    bridge.position.set(0, 0.2, 0);
    this.scene.add(bridge);

    // Asta y bandera del puente
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 12, 8),
      new THREE.MeshLambertMaterial({ color: 0xe2e8f0 })
    );
    pole.position.set(0, 6, -8.5);
    this.scene.add(pole);

    this.flagMesh = new THREE.Mesh(
      new THREE.BoxGeometry(4.5, 2.4, 0.2),
      new THREE.MeshLambertMaterial({ color: 0xf8fafc })
    );
    this.flagMesh.position.set(2.3, 10.6, -8.5);
    this.scene.add(this.flagMesh);

    this.interactables.push({
      id: "bridge_flag", type: "flag", label: "🏳️ Capturar Bandera", x: 0, z: -7.5, radius: 5
    });
  },

  updateBridgeFlag(faction) {
    if (!this.flagMesh) return;
    const color = faction === "pueblo" ? 0xfacc15 : faction === "orden" ? 0x3b82f6 : 0xf8fafc;
    this.flagMesh.material.color.setHex(color);
  },

  buildRoads() {
    const matRoad = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    const matLine = new THREE.MeshLambertMaterial({ color: 0xf8fafc });

    [-138, -92, -46, 0, 46, 92, 138].forEach(z => {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(312, 10), matRoad);
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, 0.08, z);
      this.scene.add(road);

      const line = new THREE.Mesh(new THREE.PlaneGeometry(300, 0.35), matLine);
      line.rotation.x = -Math.PI / 2;
      line.position.set(0, 0.1, z);
      this.scene.add(line);
    });

    [-152, -110, -68, -26, 26, 68, 110, 152].forEach(x => {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(9, 286), matRoad);
      road.rotation.x = -Math.PI / 2;
      road.position.set(x, 0.08, 0);
      this.scene.add(road);
    });
  },

  buildBlock6(cx, cz, blockId, slots) {
    // 2 filas x 3 columnas = 6 lotes por cuadra
    const offsets = [
      [-12, -8], [0, -8], [12, -8],
      [-12, 8], [0, 8], [12, 8]
    ];
    slots.forEach((slot, i) => {
      const [ox, oz] = offsets[i];
      const wx = cx + ox;
      const wz = cz + oz;
      const id = slot.id || `${blockId}_${i}`;

      // Base del lote / andén
      const base = new THREE.Mesh(
        new THREE.BoxGeometry(10.5, 0.25, 11),
        new THREE.MeshLambertMaterial({ color: 0x475569 })
      );
      base.position.set(wx, 0.12, wz);
      this.scene.add(base);

      if (slot.kind === "building") {
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(8.5, 7, 8.5),
          new THREE.MeshLambertMaterial({ color: slot.color || 0x3b82f6 })
        );
        b.position.set(wx, 3.6, wz);
        this.scene.add(b);
        this.colliders.push({ x: wx, z: wz, hw: 4.5, hd: 4.5 });
        this.interactables.push({
          id, type: slot.type, label: `${slot.emoji} ${slot.label}`, x: wx, z: wz + 6, radius: 4.5
        });
      } else if (slot.kind === "built_house") {
        const h = new THREE.Mesh(
          new THREE.BoxGeometry(7.2, 4.5, 7.2),
          new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
        );
        h.position.set(wx, 2.35, wz);
        this.scene.add(h);
        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(5.6, 2.5, 4),
          new THREE.MeshLambertMaterial({ color: 0x7c2d12 })
        );
        roof.rotation.y = Math.PI / 4;
        roof.position.set(wx, 5.8, wz);
        this.scene.add(roof);
        this.houseMeshes[id] = h;
        this.colliders.push({ x: wx, z: wz, hw: 3.8, hd: 3.8 });
        this.interactables.push({
          id, type: "house", label: `🏠 ${slot.label} (${fmtCOP(slot.price)})`, price: slot.price, x: wx, z: wz + 5.5, radius: 4
        });
      } else if (slot.kind === "bot_work") {
        const w = new THREE.Mesh(
          new THREE.BoxGeometry(6.5, 2.2, 6.5),
          new THREE.MeshLambertMaterial({ color: 0xd97706 })
        );
        w.position.set(wx, 1.2, wz);
        this.scene.add(w);
        this.colliders.push({ x: wx, z: wz, hw: 3.4, hd: 3.4 });
        this.interactables.push({
          id, type: "lot", label: `🚧 ${slot.label} (${fmtCOP(slot.price)})`, price: slot.price, x: wx, z: wz + 5, radius: 4
        });
      } else {
        this.interactables.push({
          id, type: "lot", label: `🟩 ${slot.label} (${fmtCOP(slot.price)})`, price: slot.price, x: wx, z: wz, radius: 4.5
        });
      }
    });
  },

  buildCities() {
    // PUEBLO: 3 negocios del gobierno a cada lado de la calle del puente, cara a cara
    this.buildBlock6(-47, -23, "p_gov", [
      { kind: "empty_lot", label: "Lote Gobierno", price: 80000 },
      { kind: "bot_work", label: "Obra Gobierno", price: 90000 },
      { kind: "built_house", label: "Casa Gobierno", price: 105000 },
      { kind: "building", id: "gov_p", label: "Gobernación Pueblo", emoji: "🏛️", type: "governor", color: 0x854d0e },
      { kind: "building", id: "pol_p", label: "Estación Policía Pueblo", emoji: "🚔", type: "police_station", color: 0x1e3a8a },
      { kind: "building", id: "hosp_p", label: "Hospital Pueblo", emoji: "🏥", type: "hospital", color: 0xf8fafc }
    ]);

    this.buildBlock6(-47, 23, "p_out_c2", [
      { kind: "building", id: "tienda_p", label: "Tienda Pueblo", emoji: "🏪", type: "shop", color: 0xfacc15 },
      { kind: "building", id: "ferret_p", label: "Ferretería Pueblo", emoji: "🛠️", type: "hardware", color: 0xd97706 },
      { kind: "building", id: "taller_p", label: "Taller Pueblo", emoji: "🔧", type: "workshop", color: 0x334155 },
      { kind: "empty_lot", label: "Lote Central", price: 75000 },
      { kind: "bot_work", label: "Obra Central", price: 85000 },
      { kind: "built_house", label: "Casa Central", price: 98000 }
    ]);

    const puebloOuterBlocks = [
      [-89, -23, "p_out_b1"], [-89, 23, "p_out_b2"],
      [-131, -23, "p_out_a1"], [-131, 23, "p_out_a2"]
    ];
    puebloOuterBlocks.forEach(([bx, bz, bid]) => {
      this.buildBlock6(bx, bz, bid, [
        { kind: "built_house", label: "Casa Pueblo", price: 90000 },
        { kind: "empty_lot", label: "Lote Pueblo", price: 70000 },
        { kind: "bot_work", label: "Obra Pueblo", price: 82000 },
        { kind: "empty_lot", label: "Lote Pueblo", price: 70000 },
        { kind: "built_house", label: "Casa Pueblo", price: 92000 },
        { kind: "bot_work", label: "Obra Pueblo", price: 80000 }
      ]);
    });

    // ORDEN: 3 negocios del gobierno a cada lado de la calle del puente, cara a cara
    this.buildBlock6(47, -23, "o_gov", [
      { kind: "empty_lot", label: "Lote Gobierno", price: 95000 },
      { kind: "bot_work", label: "Obra Gobierno", price: 110000 },
      { kind: "built_house", label: "Casa Gobierno", price: 125000 },
      { kind: "building", id: "gov_o", label: "Gobernación Orden", emoji: "🏛️", type: "governor", color: 0x1e3a8a },
      { kind: "building", id: "pol_o", label: "Estación Policía Orden", emoji: "🚔", type: "police_station", color: 0x1e3a8a },
      { kind: "building", id: "hosp_o", label: "Clínica Central", emoji: "🏥", type: "hospital", color: 0xf8fafc }
    ]);

    this.buildBlock6(47, 23, "o_out_c2", [
      { kind: "building", id: "tienda_o", label: "Supermercado Orden", emoji: "🏪", type: "shop", color: 0x3b82f6 },
      { kind: "building", id: "ferret_o", label: "Ferretería Orden", emoji: "🛠️", type: "hardware", color: 0xd97706 },
      { kind: "building", id: "taller_o", label: "Taller Orden", emoji: "🔧", type: "workshop", color: 0x334155 },
      { kind: "empty_lot", label: "Lote Central", price: 95000 },
      { kind: "bot_work", label: "Obra Central", price: 110000 },
      { kind: "built_house", label: "Casa Central", price: 125000 }
    ]);

    const ordenOuterBlocks = [
      [89, -23, "o_out_b1"], [89, 23, "o_out_b2"],
      [131, -23, "o_out_a1"], [131, 23, "o_out_a2"]
    ];
    ordenOuterBlocks.forEach(([bx, bz, bid]) => {
      this.buildBlock6(bx, bz, bid, [
        { kind: "built_house", label: "Casa Orden", price: 115000 },
        { kind: "empty_lot", label: "Lote Orden", price: 90000 },
        { kind: "bot_work", label: "Obra Orden", price: 105000 },
        { kind: "empty_lot", label: "Lote Orden", price: 90000 },
        { kind: "built_house", label: "Casa Orden", price: 118000 },
        { kind: "bot_work", label: "Obra Orden", price: 105000 }
      ]);
    });
  },

  buildHidingSpots() {
    const coords = [
      { id: "hide_1", x: -34, z: -46 },
      { id: "hide_2", x: -68, z: 46 },
      { id: "hide_3", x: 34, z: -46 },
      { id: "hide_4", x: 68, z: 46 }
    ];
    coords.forEach(c => {
      const ring = new THREE.Mesh(
        new THREE.CircleGeometry(3.2, 24),
        new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.72 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(c.x, 0.14, c.z);
      this.scene.add(ring);
      const ref = { id: c.id, x: c.x, z: c.z, mesh: ring };
      this.hidingSpots.push(ref);
      this.interactables.push({
        id: c.id, type: "hide_spot", spotRef: ref, label: "⚫ Esconderse (Sigilo)", x: c.x, z: c.z, radius: 4
      });
    });
  },

  buildCarMesh(colorHex = 0xe11d48) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.1, 4.6), new THREE.MeshLambertMaterial({ color: colorHex }));
    body.position.y = 0.9;
    g.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 2.4), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    cabin.position.set(0, 1.75, -0.2);
    g.add(cabin);
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.35, 12);
    const wheelMat = new THREE.MeshLambertMaterial({ color: 0x09090b });
    [[-1.2, 0.42, 1.4], [1.2, 0.42, 1.4], [-1.2, 0.42, -1.4], [1.2, 0.42, -1.4]].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, wy, wz);
      g.add(w);
    });
    return g;
  },

  buildTrafficCars() {
    const starts = [
      { id: "car_1", x: -32, z: 0, color: 0xe11d48 },
      { id: "car_2", x: 32, z: 0, color: 0x2563eb },
      { id: "car_3", x: -75, z: -46, color: 0x16a34a },
      { id: "car_4", x: 75, z: 46, color: 0xf59e0b }
    ];
    starts.forEach(s => {
      const mesh = this.buildCarMesh(s.color);
      mesh.position.set(s.x, 0, s.z);
      this.scene.add(mesh);
      this.cars.push({ id: s.id, x: s.x, z: s.z, rotY: Math.PI / 2, mesh, driver: null });
    });
  },

  createHumanoid(colorHex = 0xfacc15) {
    const g = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 0.55), new THREE.MeshLambertMaterial({ color: colorHex }));
    torso.position.y = 1.65;
    g.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 12), new THREE.MeshLambertMaterial({ color: 0xf1c27d }));
    head.position.y = 2.68;
    g.add(head);
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.0, 0.45), new THREE.MeshLambertMaterial({ color: 0x1e293b }));
    legs.position.y = 0.5;
    g.add(legs);
    return g;
  },

  setHumanoidOpacity(obj, opacity) {
    if (!obj) return;
    obj.traverse(ch => {
      if (ch.isMesh && ch.material) {
        ch.material.transparent = opacity < 1;
        ch.material.opacity = opacity;
      }
    });
  },

  buildPlayer() {
    this.playerMesh = this.createHumanoid(0xfacc15);
    this.playerMesh.position.set(state.player.x, 0, state.player.z);
    this.scene.add(this.playerMesh);

    this.speakerMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.35, 0.35),
      new THREE.MeshLambertMaterial({ color: 0x111827 })
    );
    this.speakerMesh.position.set(0.65, 1.8, 0.25);
    this.speakerMesh.visible = false;
    this.playerMesh.add(this.speakerMesh);
  },

  syncHouses(houses) {
    Object.entries(houses || {}).forEach(([id, h]) => {
      if (this.houseMeshes[id] && h && h.owner) {
        this.houseMeshes[id].material.color.setHex(h.owner === state.player.user ? 0x22c55e : 0x3b82f6);
      }
    });
  },

  syncOtherPlayers(others) {
    const active = new Set(Object.keys(others));
    Object.keys(this.otherMeshes).forEach(u => {
      if (!active.has(u)) {
        this.scene.remove(this.otherMeshes[u]);
        delete this.otherMeshes[u];
      }
    });
    Object.entries(others).forEach(([u, p]) => {
      let mesh = this.otherMeshes[u];
      if (!mesh) {
        mesh = this.createHumanoid(p.faction === "orden" ? 0x3b82f6 : 0xfacc15);
        this.scene.add(mesh);
        this.otherMeshes[u] = mesh;
      }
      mesh.position.set(p.x || 0, 0, p.z || 0);
      mesh.rotation.y = p.rotY || 0;
      this.setHumanoidOpacity(mesh, p.hid ? 0.16 : 1.0);
    });
  },

  render() {
    this.renderer.render(this.scene, this.camera);
  }
};
