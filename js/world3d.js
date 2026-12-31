const World3D = {
  scene: null, camera: null, renderer: null, sun: null, hemi: null, ambient: null,
  playerMesh: null, otherMeshes: {}, traffic: [], policeCars: [], policeBots: [],
  armyBots: [], npcs: [], cows: [], bulls: [], dogs: [], forestAnimals: [],
  houses: [], houseSpots: [], stakes: [], tracers: [], flagMesh: null,
  rainPoints: null, flashlight: null, houseEntryMarkers: [],
  _labelNodes: [], _sharedBox: new THREE.BoxGeometry(1, 1, 1),

  init(container) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7dd3fc);
    this.scene.fog = new THREE.FogExp2(0x93c5fd, 0.0042);

    this.camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.5, 420);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    container.innerHTML = "";
    container.appendChild(this.renderer.domElement);

    this.hemi = new THREE.HemisphereLight(0xdbeafe, 0x3f6212, 0.95);
    this.scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.25);
    this.scene.add(this.ambient);
    this.sun = new THREE.DirectionalLight(0xfffbeb, 1.05);
    this.sun.position.set(85, 130, 60);
    this.scene.add(this.sun);

    this.buildTerrainAndRiver();
    this.buildBridgeAndFlag();
    this.buildCityBlocks();
    this.buildEntities();
    this.buildRain();

    this.playerMesh = this.createHumanoidMesh(0xfacc15, "hombre", "Jugador");
    this.scene.add(this.playerMesh);
    this.flashlight = new THREE.SpotLight(0xfef9c3, 0, 48, Math.PI / 5, 0.45, 1.2);
    this.scene.add(this.flashlight);
  },

  resize(container) {
    if (!this.renderer || !this.camera) return;
    this.camera.aspect = container.clientWidth / container.clientHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(container.clientWidth, container.clientHeight);
  },

  buildTerrainAndRiver() {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(460, 460), new THREE.MeshLambertMaterial({ color: 0x3f8f4b }));
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);

    const river = new THREE.Mesh(new THREE.PlaneGeometry(24, 460), new THREE.MeshLambertMaterial({ color: 0x0284c7 }));
    river.rotation.x = -Math.PI / 2;
    river.position.set(0, 0.08, 0);
    this.scene.add(river);

    const raft = new THREE.Mesh(new THREE.BoxGeometry(8, 0.4, 8), new THREE.MeshLambertMaterial({ color: 0x92400e }));
    raft.position.set(0, 0.25, GAME_CONFIG.raftZ);
    this.scene.add(raft);

    const roadMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    [-60, 0, 60].forEach(z => {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(360, 12), roadMat);
      r.rotation.x = -Math.PI / 2; r.position.set(0, 0.12, z); this.scene.add(r);
    });
    [-115, -48, 48, 115].forEach(x => {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(12, 360), roadMat);
      r.rotation.x = -Math.PI / 2; r.position.set(x, 0.12, 0); this.scene.add(r);
    });
  },

  buildBridgeAndFlag() {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(28, 1.1, 20), new THREE.MeshLambertMaterial({ color: 0x475569 }));
    deck.position.set(0, 1.1, 0);
    this.scene.add(deck);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 9, 8), new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }));
    pole.position.set(0, 5.6, 0);
    this.scene.add(pole);

    this.flagMesh = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.0, 0.25), new THREE.MeshLambertMaterial({ color: 0xe2e8f0 }));
    this.flagMesh.position.set(1.8, 8.6, 0);
    this.scene.add(this.flagMesh);
  },

  buildCityBlocks() {
    const specs = [
      { id: "p_shop", x: -48, z: -26, w: 14, h: 9, d: 12, color: 0x0ea5e9, label: "🛒 Tienda Pueblo" },
      { id: "p_hw", x: -72, z: -26, w: 12, h: 8, d: 12, color: 0xd97706, label: "🔧 Ferretería" },
      { id: "p_bank", x: -48, z: 26, w: 14, h: 11, d: 12, color: 0xfacc15, label: "🏦 Banco Pueblo" },
      { id: "p_gym", x: -72, z: 26, w: 12, h: 8, d: 12, color: 0x16a34a, label: "💪 Gimnasio" },
      { id: "p_hotel", x: -96, z: 0, w: 14, h: 13, d: 14, color: 0x6366f1, label: "🏨 Hotel" },
      { id: "o_shop", x: 48, z: -26, w: 14, h: 9, d: 12, color: 0x2563eb, label: "🛒 Tienda Orden" },
      { id: "o_bm", x: 72, z: -26, w: 12, h: 8, d: 12, color: 0x7f1d1d, label: "🕶️ Mercado Negro" },
      { id: "o_bank", x: 48, z: 26, w: 14, h: 11, d: 12, color: 0x3b82f6, label: "🏦 Banco Orden" },
      { id: "o_pol", x: 72, z: 26, w: 14, h: 10, d: 12, color: 0x1d4ed8, label: "🚨 Estación Policía" }
    ];
    specs.forEach(s => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), new THREE.MeshLambertMaterial({ color: s.color }));
      m.position.set(s.x, s.h / 2, s.z);
      this.scene.add(m);
      this.houses.push({ id: s.id, x: s.x, z: s.z, label: s.label, mesh: m });
    });

    const lotCoords = [
      [-115, -30], [-115, 30], [115, -30], [115, 30],
      [-48, -90], [48, -90], [-48, 90], [48, 90]
    ];
    lotCoords.forEach(([x, z], idx) => {
      const id = "casa_" + (idx + 1);
      const marker = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 10), new THREE.MeshLambertMaterial({ color: 0x64748b }));
      marker.position.set(x, 2.5, z);
      this.scene.add(marker);
      this.houseSpots.push({ id, x, z, label: "🏠 Lote " + (idx + 1), mesh: marker });
    });
  },

  createHumanoidMesh(color, gender = "hombre", name = "") {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 0.55), new THREE.MeshLambertMaterial({ color }));
    body.position.y = 1.35;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.65, 0.65), new THREE.MeshLambertMaterial({ color: 0xfdba74 }));
    head.position.y = 2.4;
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.85, 0.4), new THREE.MeshLambertMaterial({ color: 0x1e293b }));
    legL.position.set(-0.22, 0.42, 0);
    const legR = legL.clone();
    legR.position.x = 0.22;
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.85, 0.32), new THREE.MeshLambertMaterial({ color }));
    armL.position.set(-0.62, 1.45, 0);
    const armR = armL.clone();
    armR.position.x = 0.62;
    g.add(body, head, legL, legR, armL, armR);
    g.userData = { body, head, legL, legR, armL, armR, gender, name };
    return g;
  },

  createCarMesh(color = 0x38bdf8, neon = false) {
    const g = new THREE.Group();
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.0, 4.4), new THREE.MeshLambertMaterial({ color }));
    chassis.position.y = 0.9;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.75, 2.2), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    cabin.position.set(0, 1.7, -0.2);
    g.add(chassis, cabin);
    if (neon) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.14, 4.5), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
      strip.position.y = 0.35;
      g.add(strip);
    }
    return g;
  },

  createTankMesh(color = 0x4d7c0f) {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.35, 5.6), new THREE.MeshLambertMaterial({ color }));
    hull.position.y = 1.05;
    const turret = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.9, 2.4), new THREE.MeshLambertMaterial({ color }));
    turret.position.y = 2.1;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.2, 8), new THREE.MeshLambertMaterial({ color: 0x1e293b }));
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 2.1, 2.4);
    g.add(hull, turret, barrel);
    return g;
  },

  createAnimalMesh(kind) {
    const colors = { cow: 0xf8fafc, bull: 0x451a03, dog: 0xd97706, forest: 0x92400e };
    const dims = { cow: [1.3, 1.2, 2.2], bull: [1.5, 1.4, 2.5], dog: [0.6, 0.65, 1.1], forest: [0.7, 0.7, 1.2] };
    const [w, h, l] = dims[kind] || [1, 1, 1.5];
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshLambertMaterial({ color: colors[kind] || 0xffffff }));
    m.position.y = h / 2;
    const g = new THREE.Group();
    g.add(m);
    return g;
  },

  buildEntities() {
    for (let i = 0; i < 8; i++) {
      const car = this.createCarMesh([0xef4444, 0x3b82f6, 0x10b981, 0xf59e0b][i % 4], false);
      const x = -90 + i * 26, z = i % 2 === 0 ? -60 : 60;
      car.position.set(x, 0, z);
      this.scene.add(car);
      this.traffic.push({ id: "car_" + i, mesh: car, axis: "x", dir: i % 2 === 0 ? 1 : -1, speed: 12, parked: false, color: 0x3b82f6, isMine: false, saved: false });
    }
    for (let i = 0; i < 2; i++) {
      const pc = this.createCarMesh(0x1d4ed8, true);
      pc.position.set(i === 0 ? -55 : 55, 0, 26);
      this.scene.add(pc);
      this.policeCars.push({ id: "pol_car_" + i, mesh: pc, chasing: false });
    }
    for (let i = 0; i < 4; i++) {
      const pb = this.createHumanoidMesh(0x1e40af, "hombre", "Policía");
      pb.position.set(i < 2 ? -55 : 55, 0, 26);
      this.scene.add(pb);
      this.policeBots.push({ id: "pol_" + i, mesh: pb, hp: 140, dead: false, respawnAt: 0, hitCd: 0 });
    }
    for (let i = 0; i < 8; i++) {
      const faction = i < 4 ? "pueblo" : "orden";
      const ab = this.createHumanoidMesh(faction === "pueblo" ? 0xeab308 : 0x2563eb, "hombre", "Soldado");
      const homeX = faction === "pueblo" ? -10.5 : 10.5;
      const homeZ = -6 + (i % 4) * 4;
      ab.position.set(homeX, 0, homeZ);
      this.scene.add(ab);
      this.armyBots.push({ id: "army_" + i, mesh: ab, faction, homeX, homeZ, hp: GAME_CONFIG.armyMaxHp, dead: false, respawnAt: 0, lastCombatAt: 0, hitCd: 0 });
    }
    for (let i = 0; i < 6; i++) {
      const c = this.createAnimalMesh("cow");
      c.position.set(-85 + i * 4, 0, -45);
      this.scene.add(c);
      this.cows.push({ id: "cow_" + i, mesh: c, hp: 80, dead: false, milk: 2, respawnAt: 0 });
    }
    for (let i = 0; i < 2; i++) {
      const b = this.createAnimalMesh("bull");
      b.position.set(85 + i * 5, 0, -45);
      this.scene.add(b);
      this.bulls.push({ id: "bull_" + i, mesh: b, hp: 190, dead: false, respawnAt: 0, hitCd: 0 });
    }
    for (let i = 0; i < 3; i++) {
      const d = this.createAnimalMesh("dog");
      d.position.set(-40 + i * 35, 0, 14);
      this.scene.add(d);
      this.dogs.push({ id: "dog_" + i, mesh: d, hp: 70, dead: false, respawnAt: 0 });
    }
    for (let i = 0; i < 4; i++) {
      const f = this.createAnimalMesh("forest");
      f.position.set(-140 + i * 10, 0, -120);
      this.scene.add(f);
      this.forestAnimals.push({ id: "fauna_" + i, mesh: f, hp: 65, dead: false, respawnAt: 0 });
    }
    for (let i = 0; i < 6; i++) {
      const n = this.createHumanoidMesh(0x94a3b8, i % 2 ? "mujer" : "hombre", "Ciudadano");
      n.position.set(-30 + i * 14, 0, -58);
      this.scene.add(n);
      this.npcs.push({ id: "npc_" + i, mesh: n, hp: 90, dead: false, respawnAt: 0, homeX: -30 + i * 14, homeZ: -58 });
    }
  },

  buildRain() {
    const count = 420;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 180;
      pos[i * 3 + 1] = Math.random() * 45;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 180;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.rainPoints = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbae6fd, size: 0.45, transparent: true, opacity: 0.65 }));
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);
  },

  placeStakeMarker(x, z) {
    const stake = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.12, 1.1, 6),
      new THREE.MeshLambertMaterial({ color: 0x78350f })
    );
    stake.position.set(x, 0.55, z);
    this.scene.add(stake);
    this.stakes.push(stake);
    return stake;
  },

  restoreGaragedCar() {
    if (!state.player.garagedCar) return;
    const gc = state.player.garagedCar;
    const id = gc.id || ("garage_" + cleanUser(state.player.user));
    let entry = this.traffic.find(t => t.id === id);
    if (!entry) {
      const mesh = this.createCarMesh(gc.color || 0xef4444, !!gc.neon);
      this.scene.add(mesh);
      entry = { id, mesh, axis: "x", dir: 1, speed: 0, parked: true, color: gc.color || 0xef4444, saved: true, isMine: true };
      this.traffic.push(entry);
    }
    entry.mesh.visible = true;
    entry.mesh.position.set(gc.x, 0, gc.z);
    entry.mesh.rotation.y = gc.rotY || 0;
  },

  spawnTracer(x, z, rotY, isTank = false) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(isTank ? 0.5 : 0.14, isTank ? 0.5 : 0.14, isTank ? 3.2 : 2.2), new THREE.MeshBasicMaterial({ color: isTank ? 0xf97316 : 0xfde047 }));
    mesh.position.set(x, 1.6, z);
    mesh.rotation.y = rotY;
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.22, vx: Math.sin(rotY) * 95, vz: Math.cos(rotY) * 95 });
  },

  animateHumanoid(mesh, speed, dt, moveDir, isTank, atkAnim = 0, mode = "punch") {
    if (!mesh || !mesh.userData) return;
    const { legL, legR, armL, armR } = mesh.userData;
    if (legL && legR) {
      const swing = speed > 0.5 ? Math.sin(performance.now() * 0.012) * 0.65 : 0;
      legL.rotation.x = swing; legR.rotation.x = -swing;
    }
    if (armR && armL) {
      if (atkAnim > 0) {
        armR.rotation.x = mode === "gun" ? -Math.PI / 2 : -1.25;
      } else {
        armR.rotation.x = 0; armL.rotation.x = 0;
      }
    }
  },

  syncRemotePlayers() {
    const activeIds = new Set(Object.keys(state.otherPlayers || {}));
    Object.keys(this.otherMeshes).forEach(id => {
      if (!activeIds.has(id)) {
        this.scene.remove(this.otherMeshes[id]);
        delete this.otherMeshes[id];
      }
    });
    Object.entries(state.otherPlayers || {}).forEach(([id, p]) => {
      let m = this.otherMeshes[id];
      if (!m) {
        const col = p.faction === "orden" ? 0x3b82f6 : 0xfacc15;
        m = this.createHumanoidMesh(col, p.gender || "hombre", p.name || p.user);
        this.scene.add(m);
        this.otherMeshes[id] = m;
      }
      m.visible = !p.hidden;
      m.position.lerp(new THREE.Vector3(p.x || 0, 0, p.z || 0), 0.35);
      m.rotation.y = p.rotY || 0;
    });
  },

  syncRemoteEntities() {
    if (state.isHost) return;
    const re = state.remoteEntities || {};
    const applyGroup = (arr, map) => {
      if (!map) return;
      arr.forEach(item => {
        const d = map[item.id];
        if (!d) return;
        item.hp = Number(d.hp ?? item.hp);
        item.dead = !!d.dead;
        item.mesh.visible = !item.dead;
        item.mesh.position.lerp(new THREE.Vector3(d.x || item.mesh.position.x, 0, d.z || item.mesh.position.z), 0.35);
        item.mesh.rotation.y = d.rotY ?? item.mesh.rotation.y;
      });
    };
    applyGroup(this.policeBots, re.policeBots);
    applyGroup(this.armyBots, re.armyBots);
    applyGroup(this.npcs, re.npcs);
    applyGroup(this.cows, re.cows);
    applyGroup(this.bulls, re.bulls);
    applyGroup(this.dogs, re.dogs);
    applyGroup(this.forestAnimals, re.forestAnimals);
  },

  update(dt) {
    if (!this.scene || !this.renderer || !this.camera) return;
    const clock = getGameClock();
    state.dayTime = clock.dayTime;
    state.dayIndex = clock.dayIndex;

    const sunAngle = state.dayTime * Math.PI * 2;
    const isDay = Math.sin(sunAngle) > -0.15;
    this.sun.intensity = isDay ? 1.05 : 0.25;
    this.scene.background.setHex(isDay ? 0x7dd3fc : 0x0b132b);
    this.scene.fog.color.setHex(isDay ? 0x93c5fd : 0x0b132b);

    if (this.flagMesh) {
      const fCol = state.bridgeFlag === "pueblo" ? 0xfacc15 : (state.bridgeFlag === "orden" ? 0x2563eb : 0xe2e8f0);
      this.flagMesh.material.color.setHex(fCol);
    }

    const p = state.player;
    const activeMesh = state.player.inTank && state.myTankMesh ? state.myTankMesh : this.playerMesh;
    if (this.playerMesh) {
      this.playerMesh.visible = !state.player.inTank;
      this.playerMesh.position.set(p.x, 0, p.z);
      this.playerMesh.rotation.y = p.rotY;
    }
    if (state.myTankMesh) {
      state.myTankMesh.visible = !!state.player.inTank;
      state.myTankMesh.position.set(p.x, 0, p.z);
      state.myTankMesh.rotation.y = p.rotY;
    }

    if (this.flashlight) {
      this.flashlight.intensity = state.flashlightOn ? 3.2 : 0;
      this.flashlight.position.set(p.x, 2.2, p.z);
      this.flashlight.target.position.set(p.x + Math.sin(p.rotY) * 20, 0.5, p.z + Math.cos(p.rotY) * 20);
      this.scene.add(this.flashlight.target);
    }

    const camDist = state.camMode === 1 ? 7.5 : (state.camMode === 2 ? 24 : 13.5);
    const camHeight = state.camMode === 2 ? 22 : 6.4;
    const desiredCam = new THREE.Vector3(
      p.x - Math.sin(p.rotY) * camDist,
      camHeight,
      p.z - Math.cos(p.rotY) * camDist
    );
    this.camera.position.lerp(desiredCam, Math.min(1, dt * 8));
    if (state.shakeTime > 0) {
      state.shakeTime = Math.max(0, state.shakeTime - dt);
      this.camera.position.x += (Math.random() - 0.5) * 0.6;
      this.camera.position.y += (Math.random() - 0.5) * 0.6;
    }
    this.camera.lookAt(activeMesh ? activeMesh.position.x : p.x, 1.8, activeMesh ? activeMesh.position.z : p.z);

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      tr.mesh.position.x += tr.vx * dt;
      tr.mesh.position.z += tr.vz * dt;
      if (tr.life <= 0) { this.scene.remove(tr.mesh); this.tracers.splice(i, 1); }
    }

    if (this.rainPoints) {
      this.rainPoints.visible = !!state.isRaining;
      if (state.isRaining) {
        const arr = this.rainPoints.geometry.attributes.position.array;
        for (let i = 1; i < arr.length; i += 3) {
          arr[i] -= 36 * dt;
          if (arr[i] < 0) arr[i] = 45;
        }
        this.rainPoints.geometry.attributes.position.needsUpdate = true;
      }
    }

    if (state.isHost) {
      this.traffic.forEach(c => {
        if (c.parked || c.saved || c.isMine) return;
        c.mesh.position.x += c.dir * c.speed * dt;
        if (c.mesh.position.x > 165) c.mesh.position.x = -165;
        if (c.mesh.position.x < -165) c.mesh.position.x = 165;
        c.mesh.rotation.y = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      });
    }

    this.syncRemotePlayers();
    this.syncRemoteEntities();
    this.renderer.render(this.scene, this.camera);
  },

  projectToScreen(x, y, z) {
    if (!this.camera) return null;
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    if (v.z > 1) return null;
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight
    };
  }
};
