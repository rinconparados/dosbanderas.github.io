const World3D = {
  scene: null,
  camera: null,
  renderer: null,
  playerMesh: null,
  parts: {},
  parkedCar: null,
  movingCar: null,
  walkTime: 0,
  zones: [
    { id: "tienda", label: "Entrar a Tienda Bot", x: -10, z: -8, radius: 5 },
    { id: "hotel", label: "Entrar al Hotel", x: 10, z: -8, radius: 5 },
    { id: "hospital", label: "Ir al Hospital", x: 22, z: -8, radius: 5 },
    { id: "parque", label: "Entrenar en el Parque", x: -20, z: 12, radius: 6 }
  ],

  init(factionKey) {
    const container = document.getElementById("game-container");
    container.innerHTML = "";

    const faction = GAME_CONFIG.factions[factionKey];
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(faction.skyColor);
    this.scene.fog = new THREE.Fog(faction.skyColor, 28, 95);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 150);
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);

    // Luces
    const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.9);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 0.85);
    sun.position.set(20, 35, 15);
    this.scene.add(sun);

    // Suelo / Pasto
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x3b6e38 })
    );
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);

    // Carretera principal
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155 })
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.02, 4);
    this.scene.add(road);

    // Línea amarilla discontinua
    for (let x = -60; x < 60; x += 6) {
      const dash = new THREE.Mesh(
        new THREE.PlaneGeometry(3, 0.25),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.03, 4);
      this.scene.add(dash);
    }

    // Construir lugares reconocibles
    this.buildShop(-10, -8);
    this.buildHotel(10, -8);
    this.buildHospital(22, -8);
    this.buildHouse(-22, -8);
    this.buildPark(-20, 14);

    // Carros
    this.parkedCar = this.buildCar(0x2563eb, 4, 0.5, 0.5);
    this.movingCar = this.buildCar(0xf97316, -28, 0.5, 6);

    // Personaje humanoide animado
    this.buildPlayer(faction.color);
    this.playerMesh.position.set(0, 0, -1);

    window.addEventListener("resize", () => {
      if (!this.camera || !this.renderer) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  },

  buildPlayer(shirtColor) {
    const group = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c27d });
    const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b });

    // Cabeza
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), skinMat);
    head.position.y = 1.9;
    group.add(head);

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.8, 0.35), shirtMat);
    torso.position.y = 1.25;
    group.add(torso);

    // Piernas articuladas
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.8, 0.25), pantsMat);
    leftLeg.position.set(-0.18, 0.45, 0);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.8, 0.25), pantsMat);
    rightLeg.position.set(0.18, 0.45, 0);
    group.add(leftLeg, rightLeg);

    // Brazos articulados
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.2), shirtMat);
    leftArm.position.set(-0.46, 1.25, 0);
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.7, 0.2), shirtMat);
    rightArm.position.set(0.46, 1.25, 0);
    group.add(leftArm, rightArm);

    this.parts = { leftLeg, rightLeg, leftArm, rightArm };
    this.playerMesh = group;
    this.scene.add(group);
  },

  animateWalk(isMoving) {
    if (isMoving) {
      this.walkTime += 0.22;
      const swing = Math.sin(this.walkTime) * 0.55;
      this.parts.leftLeg.rotation.x = swing;
      this.parts.rightLeg.rotation.x = -swing;
      this.parts.leftArm.rotation.x = -swing * 0.8;
      this.parts.rightArm.rotation.x = swing * 0.8;
    } else {
      this.parts.leftLeg.rotation.x = 0;
      this.parts.rightLeg.rotation.x = 0;
      this.parts.leftArm.rotation.x = 0;
      this.parts.rightArm.rotation.x = 0;
    }
  },

  buildShop(x, z) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(7, 3.8, 5),
      new THREE.MeshStandardMaterial({ color: 0x065f46 })
    );
    base.position.y = 1.9;
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.4, 2),
      new THREE.MeshStandardMaterial({ color: 0xfacc15 })
    );
    awning.position.set(0, 2.7, 2.9);
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 2.2, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x78350f })
    );
    door.position.set(0, 1.1, 2.52);
    g.add(base, awning, door);
    g.position.set(x, 0, z);
    this.scene.add(g);
  },

  buildHotel(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(7, 6.5, 5),
      new THREE.MeshStandardMaterial({ color: 0x475569 })
    );
    body.position.y = 3.25;
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 2.3, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b })
    );
    door.position.set(0, 1.15, 2.52);
    g.add(body, door);
    g.position.set(x, 0, z);
    this.scene.add(g);
  },

  buildHospital(x, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(8, 5.5, 6),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc })
    );
    body.position.y = 2.75;
    const crossH = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.6, 0.2),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    crossH.position.set(0, 4.1, 3.05);
    const crossV = new THREE.Mesh(
      new THREE.BoxGeometry(0.6, 2.2, 0.2),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    crossV.position.set(0, 4.1, 3.05);
    g.add(body, crossH, crossV);
    g.position.set(x, 0, z);
    this.scene.add(g);
  },

  buildHouse(x, z) {
    const g = new THREE.Group();
    const walls = new THREE.Mesh(
      new THREE.BoxGeometry(5.5, 3, 5),
      new THREE.MeshStandardMaterial({ color: 0xfde68a })
    );
    walls.position.y = 1.5;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(4.4, 2.2, 4),
      new THREE.MeshStandardMaterial({ color: 0x991b1b })
    );
    roof.position.y = 4.1;
    roof.rotation.y = Math.PI / 4;
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.9, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x78350f })
    );
    door.position.set(0, 0.95, 2.52);
    g.add(walls, roof, door);
    g.position.set(x, 0, z);
    this.scene.add(g);
  },

  buildPark(x, z) {
    for (let i = 0; i < 4; i++) {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.3, 2),
        new THREE.MeshStandardMaterial({ color: 0x78350f })
      );
      const leaves = new THREE.Mesh(
        new THREE.SphereGeometry(1.4, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x16a34a })
      );
      const ox = (i % 2) * 5;
      const oz = Math.floor(i / 2) * 5;
      trunk.position.set(x + ox, 1, z + oz);
      leaves.position.set(x + ox, 2.8, z + oz);
      this.scene.add(trunk, leaves);
    }
  },

  buildCar(color, x, y, z) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1, 1.7),
      new THREE.MeshStandardMaterial({ color })
    );
    body.position.y = 0.5;
    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.7, 1.5),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0 })
    );
    cabin.position.set(-0.2, 1.2, 0);
    g.add(body, cabin);
    g.position.set(x, y, z);
    this.scene.add(g);
    return g;
  },

  updateCamera(targetMesh) {
    const offset = new THREE.Vector3(0, 7.5, 11);
    const desired = targetMesh.position.clone().add(offset);
    this.camera.position.lerp(desired, 0.12);
    this.camera.lookAt(targetMesh.position);
  }
};
