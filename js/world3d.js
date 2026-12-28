const World3D = {
  scene: null,
  camera: null,
  renderer: null,
  sunLight: null,
  hemiLight: null,
  playerMesh: null,
  parts: {},
  parkedCar: null,
  movingCar: null,
  builderBots: [],
  otherMeshes: {},
  walkTime: 0,
  camYawOffset: 0,
  dayTime: 0,
  zones: [
    { id: "tienda", shortName: "Tienda", label: "Tienda Bot", x: -10, z: -8, radius: 5, color: "#10b981" },
    { id: "hotel", shortName: "Hotel", label: "Hotel", x: 10, z: -8, radius: 5, color: "#f59e0b" },
    { id: "hospital", shortName: "Hosp", label: "Hospital", x: 22, z: -8, radius: 5, color: "#ef4444" },
    { id: "casa_venta", shortName: "Casa", label: "Ver Casa en Venta", x: -22, z: -8, radius: 5, color: "#fde047" },
    { id: "obra", shortName: "Obra", label: "Trabajar en la Obra", x: -34, z: -8, radius: 6, color: "#f97316" },
    { id: "parque", shortName: "Parque", label: "Entrenar en Parque", x: -20, z: 12, radius: 6, color: "#22c55e" }
  ],

  init(factionKey) {
    const container = document.getElementById("game-container");
    container.innerHTML = "";

    const faction = GAME_CONFIG.factions[factionKey] || GAME_CONFIG.factions.pueblo;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(faction.skyDay);
    this.scene.fog = new THREE.Fog(faction.skyDay, 34, 115);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 180);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Luces
    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 0.85);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight(0xffffff, 0.95);
    this.sunLight.position.set(25, 40, 20);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.scene.add(this.sunLight);

    // Suelo
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ color: 0x3b6e38 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Carretera y andenes
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 8),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.02, 4);
    road.receiveShadow = true;
    this.scene.add(road);

    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
    [-0.8, 8.8].forEach(z => {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(160, 0.15, 1.8), sidewalkMat);
      sw.position.set(0, 0.07, z);
      sw.receiveShadow = true;
      this.scene.add(sw);
    });

    for (let x = -70; x < 70; x += 6) {
      const dash = new THREE.Mesh(
        new THREE.PlaneGeometry(3, 0.25),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.03, 4);
      this.scene.add(dash);
    }

    // Edificios y zonas
    this.builderBots = [];
    this.buildShop(-10, -8);
    this.buildHotel(10, -8);
    this.buildHospital(22, -8);
    this.buildHouseForSale(-22, -8);
    this.buildHouseForSale(34, -8);
    this.buildConstructionSite(-34, -8);
    this.buildPark(-20, 14);

    // Postes de luz
    [-25, -5, 15, 35].forEach(x => this.buildLampPost(x, -0.8));

    // Carros
    this.parkedCar = this.buildCar(0x2563eb, 4, 0.45, 0.5);
    this.movingCar = this.buildCar(0xf97316, -28, 0.45, 6);

    // Humano detallado
    const pData = this.createHumanMesh(faction.color);
    this.playerMesh = pData.group;
    this.parts = pData.parts;
    this.playerMesh.position.set(0, 0, -1);
    this.scene.add(this.playerMesh);

    // Posición inicial garantizada de la cámara mirando al jugador y las calles
    this.camYawOffset = 0;
    this.camera.position.set(0, 4.2, -9.5);
    this.camera.lookAt(0, 1.5, 1);

    window.addEventListener("resize", () => {
      if (!this.camera || !this.renderer) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  },

  createHumanMesh(shirtColor) {
    const group = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe6b89c });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x261b12 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a });

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), skinMat);
    head.position.y = 1.78;
    head.castShadow = true;
    group.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12, 0, Math.PI * 2, 0, Math.PI / 1.8), hairMat);
    hair.position.set(0, 1.81, -0.02);
    group.add(hair);

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    [-0.08, 0.08].forEach(ex => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), eyeMat);
      eye.position.set(ex, 1.79, 0.21);
      group.add(eye);
    });

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.14, 10), skinMat);
    neck.position.y = 1.56;
    group.add(neck);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.64, 0.26), shirtMat);
    torso.position.y = 1.22;
    torso.castShadow = true;
    group.add(torso);

    const hip = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 0.25), pantsMat);
    hip.position.y = 0.85;
    group.add(hip);

    const makeArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.34, 1.48, 0);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.34, 10), shirtMat);
      upper.position.y = -0.17;
      upper.castShadow = true;
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.055, 0.3, 10), skinMat);
      lower.position.y = -0.45;
      lower.castShadow = true;
      pivot.add(upper, lower);
      group.add(pivot);
      return pivot;
    };

    const makeLeg = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.14, 0.8, 0);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.075, 0.72, 10), pantsMat);
      leg.position.y = -0.36;
      leg.castShadow = true;
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.28), shoeMat);
      shoe.position.set(0, -0.75, 0.05);
      shoe.castShadow = true;
      pivot.add(leg, shoe);
      group.add(pivot);
      return pivot;
    };

    return {
      group,
      parts: {
        leftArm: makeArm(-1),
        rightArm: makeArm(1),
        leftLeg: makeLeg(-1),
        rightLeg: makeLeg(1)
      }
    };
  },

  animateWalk(isMoving, isRunning) {
    if (!this.parts || !this.parts.leftLeg) return;
    if (isMoving) {
      this.walkTime += isRunning ? 0.38 : 0.22;
      const swing = Math.sin(this.walkTime) * (isRunning ? 0.82 : 0.52);
      this.parts.leftLeg.rotation.x = swing;
      this.parts.rightLeg.rotation.x = -swing;
      this.parts.leftArm.rotation.x = -swing * 0.8;
      this.parts.rightArm.rotation.x = swing * 0.8;
    } else {
      this.parts.leftLeg.rotation.x *= 0.8;
      this.parts.rightLeg.rotation.x *= 0.8;
      this.parts.leftArm.rotation.x *= 0.8;
      this.parts.rightArm.rotation.x *= 0.8;
    }

    this.builderBots.forEach((bot, i) => {
      bot.position.y = Math.abs(Math.sin(Date.now() * 0.004 + i)) * 0.08;
    });
  },

  syncOtherPlayers(playersMap) {
    if (!this.scene) return;
    Object.keys(this.otherMeshes).forEach(id => {
      if (!playersMap[id]) {
        this.scene.remove(this.otherMeshes[id]);
        delete this.otherMeshes[id];
      }
    });
    Object.entries(playersMap).forEach(([id, p]) => {
      if (!this.otherMeshes[id]) {
        const color = p.faction === "pueblo" ? 0xeab308 : 0x2563eb;
        const m = this.createHumanMesh(color).group;
        this.otherMeshes[id] = m;
        this.scene.add(m);
      }
      this.otherMeshes[id].position.set(p.x, 0, p.z);
      this.otherMeshes[id].rotation.y = p.rotY || 0;
    });
  },

  updateDayNight(factionKey) {
    if (!this.scene || !this.sunLight) return;
    this.dayTime += 0.0005;
    const isNight = Math.sin(this.dayTime) < -0.15;
    const faction = GAME_CONFIG.factions[factionKey] || GAME_CONFIG.factions.pueblo;
    const targetSky = new THREE.Color(isNight ? faction.skyNight : faction.skyDay);
    this.scene.background.lerp(targetSky, 0.02);
    this.scene.fog.color.copy(this.scene.background);
    this.sunLight.intensity = isNight ? 0.25 : 0.95;
    this.hemiLight.intensity = isNight ? 0.35 : 0.85;
    const hudTime = document.getElementById("hud-time");
    if (hudTime) hudTime.textContent = isNight ? "🌙 Noche" : "☀️ Día";
  },

  buildLampPost(x, z) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.5), new THREE.MeshStandardMaterial({ color: 0x334155 }));
    pole.position.set(x, 2.25, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 10), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
    bulb.position.set(x, 4.6, z);
    this.scene.add(pole, bulb);
  },

  buildShop(x, z) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(7, 3.8, 5), new THREE.MeshStandardMaterial({ color: 0x065f46 }));
    base.position.y = 1.9; base.castShadow = true; base.receiveShadow = true;
    const awning = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.4, 2), new THREE.MeshStandardMaterial({ color: 0xfacc15 }));
    awning.position.set(0, 2.7, 2.9); awning.castShadow = true;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.2, 0.1), new THREE.MeshStandardMaterial({ color: 0x78350f }));
    door.position.set(0, 1.1, 2.52);
    g.add(base, awning, door);
    g.position.set(x, 0, z);
    this.scene.add(g);
  },

  buildHotel(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(7, 6.5, 5), new THREE.MeshStandardMaterial({ color: 0x475569 }));
    body.position.y = 3.25; body.castShadow = true; body.receiveShadow = true;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.3, 0.1), new THREE.MeshStandardMaterial({ color: 0xf59e0b }));
    door.position.set(0, 1.15, 2.52);
    g.add(body, door);
    g.position.set(x, 0, z);
    this.scene.add(g);
  },

  buildHospital(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(8, 5.5, 6), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    body.position.y = 2.75; body.castShadow = true; body.receiveShadow = true;
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.6, 0.2), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    crossH.position.set(0, 4.1, 3.05);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.6, 2.2, 0.2), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    crossV.position.set(0, 4.1, 3.05);
    g.add(body, crossH, crossV);
    g.position.set(x, 0, z);
    this.scene.add(g);
  },

  buildHouseForSale(x, z) {
    const g = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(5.5, 3, 5), new THREE.MeshStandardMaterial({ color: 0xfde68a }));
    walls.position.y = 1.5; walls.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(4.4, 2.2, 4), new THREE.MeshStandardMaterial({ color: 0x991b1b }));
    roof.position.y = 4.1; roof.rotation.y = Math.PI / 4; roof.castShadow = true;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.9, 0.1), new THREE.MeshStandardMaterial({ color: 0x78350f }));
    door.position.set(0, 0.95, 2.52);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.6), new THREE.MeshStandardMaterial({ color: 0x475569 }));
    pole.position.set(2.2, 0.8, 3.2);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.1), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    sign.position.set(2.2, 1.4, 3.2);
    g.add(walls, roof, door, pole, sign);
    g.position.set(x, 0, z);
    this.scene.add(g);
  },

  buildConstructionSite(x, z) {
    const brickBase = new THREE.Mesh(new THREE.BoxGeometry(6, 1.4, 4.5), new THREE.MeshStandardMaterial({ color: 0xb45309 }));
    brickBase.position.set(x, 0.7, z);
    brickBase.castShadow = true;
    this.scene.add(brickBase);

    for (let i = 0; i < 2; i++) {
      const bot = this.createHumanMesh(0xf97316).group;
      const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshStandardMaterial({ color: 0xfacc15 }));
      helmet.position.y = 1.9;
      bot.add(helmet);
      bot.position.set(x - 1.6 + i * 3.2, 0, z + 3.4);
      this.scene.add(bot);
      this.builderBots.push(bot);
    }
  },

  buildPark(x, z) {
    for (let i = 0; i < 4; i++) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 2), new THREE.MeshStandardMaterial({ color: 0x78350f }));
      trunk.castShadow = true;
      const leaves = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 8), new THREE.MeshStandardMaterial({ color: 0x16a34a }));
      leaves.castShadow = true;
      const ox = (i % 2) * 5;
      const oz = Math.floor(i / 2) * 5;
      trunk.position.set(x + ox, 1, z + oz);
      leaves.position.set(x + ox, 2.8, z + oz);
      this.scene.add(trunk, leaves);
    }
  },

  buildCar(color, x, y, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1, 1.7), new THREE.MeshStandardMaterial({ color }));
    body.position.y = 0.5; body.castShadow = true;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.7, 1.5), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
    cabin.position.set(-0.2, 1.2, 0); cabin.castShadow = true;
    g.add(body, cabin);
    g.position.set(x, y, z);
    this.scene.add(g);
    return g;
  },

  updateCamera(targetMesh, isMoving, manualCamActive) {
    if (!targetMesh || !this.camera) return;

    // Si caminas y no estás tocando la cámara con el dedo,
    // la cámara gira suavemente detrás de la espalda del muñeco
    if (isMoving && !manualCamActive) {
      let diff = targetMesh.rotation.y - this.camYawOffset;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.camYawOffset += diff * 0.035;
    }

    const dist = state.cameraMode === 0 ? 8.5 : state.cameraMode === 1 ? 22 : 4.2;
    const height = state.cameraMode === 0 ? 4.2 : state.cameraMode === 1 ? 18 : 2.1;
    const angle = this.camYawOffset;

    const desired = new THREE.Vector3(
      targetMesh.position.x - Math.sin(angle) * dist,
      targetMesh.position.y + height,
      targetMesh.position.z - Math.cos(angle) * dist
    );

    this.camera.position.lerp(desired, 0.14);

    // Mira un poco adelante del muñeco para ver siempre el camino
    const lookTarget = new THREE.Vector3(
      targetMesh.position.x + Math.sin(angle) * 2.0,
      targetMesh.position.y + 1.5,
      targetMesh.position.z + Math.cos(angle) * 2.0
    );
    this.camera.lookAt(lookTarget);
  }
};
