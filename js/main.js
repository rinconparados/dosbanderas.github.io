const actionBtn = document.getElementById("action-btn");
let activeTarget = null;
let survivalTick = 0;
let netTick = 0;

// Arrastre manual de cámara (declarado arriba para evitar errores)
let camDrag = false;
let lastCamX = 0;

// Estado del joystick circular (táctil, ratón y S-Pen)
const joy = { x: 0, y: 0, active: false };
const joyBase = document.getElementById("joystick-base");
const joyKnob = document.getElementById("joystick-knob");

function handleJoyMove(clientX, clientY) {
  const rect = joyBase.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const maxR = 38;
  const d = Math.hypot(dx, dy);
  if (d > maxR) {
    dx = (dx / d) * maxR;
    dy = (dy / d) * maxR;
  }
  joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  joy.x = dx / maxR;
  joy.y = dy / maxR;
}

const resetJoy = () => {
  joy.active = false;
  joy.x = 0;
  joy.y = 0;
  joyKnob.style.transform = `translate(0px, 0px)`;
};

joyBase.addEventListener("pointerdown", e => {
  e.preventDefault();
  e.stopPropagation();
  joy.active = true;
  joyBase.setPointerCapture(e.pointerId);
  handleJoyMove(e.clientX, e.clientY);
});

joyBase.addEventListener("pointermove", e => {
  e.preventDefault();
  if (!joy.active) return;
  handleJoyMove(e.clientX, e.clientY);
});

joyBase.addEventListener("pointerup", resetJoy);
joyBase.addEventListener("pointercancel", resetJoy);

function updateHUD() {
  const p = state.player;
  document.getElementById("hud-city").textContent = p.faction === "pueblo" ? "🟡 Pueblo" : "🔵 Orden";
  document.getElementById("hud-level").textContent = p.level;
  document.getElementById("hud-money").textContent = p.money.toLocaleString("es-CO");
  document.getElementById("hud-power").textContent = p.power;
  document.getElementById("hud-hp").textContent = Math.max(0, Math.round(p.hp));
  document.getElementById("hud-hunger").textContent = Math.max(0, Math.round(p.hunger));
  document.getElementById("hud-thirst").textContent = Math.max(0, Math.round(p.thirst));
  document.getElementById("hud-energy").textContent = Math.max(0, Math.round(p.energy));
  document.getElementById("hud-strength").textContent = p.strength;

  if (p.hp <= 0 && state.started) {
    state.started = false;
    document.getElementById("death-screen").classList.remove("hidden");
  }
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => toast.classList.add("hidden"), 2800);
}

// Registro / Inicio
document.getElementById("start-game-btn").addEventListener("click", () => {
  const nameInput = document.getElementById("reg-name").value.trim();
  const faction = document.getElementById("reg-faction").value;
  const role = document.getElementById("reg-role").value;

  const p = state.player;
  p.hp = 100; p.hunger = 100; p.thirst = 100; p.energy = 100; p.xp = 0;

  if (role === "lider_pueblo") {
    p.name = GAME_CONFIG.factions.pueblo.leaderName;
    p.faction = "pueblo"; p.verified = true; p.money = 5000000; p.level = 10; p.power = 100; p.strength = 40;
  } else if (role === "lider_orden") {
    p.name = GAME_CONFIG.factions.orden.leaderName;
    p.faction = "orden"; p.verified = true; p.money = 5000000; p.level = 10; p.power = 100; p.strength = 40;
  } else if (role === "calle") {
    p.name = nameInput || "Ciudadano_Nv6";
    p.faction = faction; p.verified = false; p.money = 50000; p.level = 6; p.power = 15; p.strength = 30;
  } else {
    p.name = nameInput || "Ciudadano";
    p.faction = faction; p.verified = false; p.money = 50000; p.level = 1; p.power = 0; p.strength = 10;
  }

  state.started = true;
  state.inCar = false;
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("hud").classList.remove("hidden");
  document.getElementById("controls").classList.remove("hidden");

  World3D.init(p.faction);
  updateHUD();
  showToast(`Bienvenido a ${GAME_CONFIG.factions[p.faction].name}, ${p.name}`);
});

document.getElementById("respawn-btn").addEventListener("click", () => location.reload());

// Correr
document.getElementById("run-btn").addEventListener("click", (e) => {
  state.isRunning = !state.isRunning;
  e.target.textContent = state.isRunning ? "🏃" : "🚶";
  showToast(state.isRunning ? "Corriendo (gasta más energía)" : "Caminando");
});

// Cambiar cámara
document.getElementById("cam-btn").addEventListener("click", () => {
  state.cameraMode = (state.cameraMode + 1) % 3;
  showToast(["Cámara Normal", "Cámara Aérea", "Cámara Cerca"][state.cameraMode]);
});

// Dormir en la calle
document.getElementById("sleep-street-btn").addEventListener("click", () => {
  const p = state.player;
  p.energy = Math.min(100, p.energy + 30);
  p.hunger = Math.max(0, p.hunger - 25);
  p.thirst = Math.max(0, p.thirst - 30);
  p.hp = Math.max(0, p.hp - 15);
  showToast("Dormiste en la calle: amaneciste débil y con hambre/sed.");
  updateHUD();
});

// Chat de proximidad
document.getElementById("open-chat-btn").addEventListener("click", () => {
  document.getElementById("chat-bar").classList.toggle("hidden");
});
document.getElementById("close-chat-btn").addEventListener("click", () => {
  document.getElementById("chat-bar").classList.add("hidden");
});
document.getElementById("send-chat-btn").addEventListener("click", () => {
  const input = document.getElementById("chat-input");
  const text = input.value.trim();
  if (!text) return;
  const bubble = document.getElementById("speech-bubble");
  bubble.textContent = `${state.player.name}: ${text}`;
  bubble.classList.remove("hidden");
  clearTimeout(window.bubbleTimer);
  window.bubbleTimer = setTimeout(() => bubble.classList.add("hidden"), 4000);
  input.value = "";
  document.getElementById("chat-bar").classList.add("hidden");
});

// Modales de lugares
function openPlaceModal(id) {
  const modal = document.getElementById("interaction-modal");
  const title = document.getElementById("modal-title");
  const body = document.getElementById("modal-body");
  body.innerHTML = "";

  if (id === "tienda") {
    title.textContent = "🏪 Tienda del Bot";
    GAME_CONFIG.shopItems.forEach(item => {
      const row = document.createElement("div");
      row.className = "shop-item";
      row.innerHTML = `<span>${item.name} ($${item.price.toLocaleString("es-CO")})</span><button>Comprar</button>`;
      row.querySelector("button").addEventListener("click", () => {
        if (state.player.money < item.price) return showToast("No te alcanza la plata.");
        state.player.money -= item.price;
        state.player.hunger = Math.min(100, state.player.hunger + item.hunger);
        state.player.thirst = Math.min(100, state.player.thirst + item.thirst);
        state.player.energy = Math.min(100, state.player.energy + item.energy);
        showToast(`Consumiste ${item.name}.`);
        updateHUD();
      });
      body.appendChild(row);
    });
  } else if (id === "obra") {
    title.textContent = "🧱 Obra en Construcción";
    const row = document.createElement("div");
    row.className = "shop-item";
    row.innerHTML = `<span>Cargar bultos (+$${GAME_CONFIG.workPay.toLocaleString("es-CO")}, +XP, -Energía)</span><button>Trabajar</button>`;
    row.querySelector("button").addEventListener("click", () => {
      if (state.player.energy < 20) return showToast("Estás muy cansado para trabajar.");
      state.player.energy -= 20;
      state.player.hunger = Math.max(0, state.player.hunger - 12);
      state.player.thirst = Math.max(0, state.player.thirst - 15);
      state.player.money += GAME_CONFIG.workPay;
      state.player.xp += state.player.level === 5 ? 10 : 25;
      if (state.player.xp >= 100) {
        state.player.xp = 0;
        state.player.level += 1;
        showToast(`¡Subiste a Nivel ${state.player.level}!`);
      } else {
        showToast(`Trabajaste duro: +$${GAME_CONFIG.workPay.toLocaleString("es-CO")}`);
      }
      updateHUD();
    });
    body.appendChild(row);
  } else if (id === "hotel") {
    title.textContent = "🏨 Hotel";
    const row = document.createElement("div");
    row.className = "shop-item";
    row.innerHTML = `<span>Pasar la noche ($${GAME_CONFIG.hotelNightPrice.toLocaleString("es-CO")})</span><button>Dormir</button>`;
    row.querySelector("button").addEventListener("click", () => {
      if (state.player.money < GAME_CONFIG.hotelNightPrice) return showToast("No te alcanza para el hotel.");
      state.player.money -= GAME_CONFIG.hotelNightPrice;
      state.player.energy = 100;
      state.player.hp = Math.min(100, state.player.hp + 20);
      showToast("Dormiste seguro en el hotel.");
      updateHUD();
      modal.classList.add("hidden");
    });
    body.appendChild(row);
  } else if (id === "hospital") {
    title.textContent = "🏥 Hospital";
    const row = document.createElement("div");
    row.className = "shop-item";
    row.innerHTML = `<span>Atención médica ($${GAME_CONFIG.hospitalPrice.toLocaleString("es-CO")})</span><button>Curarme</button>`;
    row.querySelector("button").addEventListener("click", () => {
      if (state.player.money < GAME_CONFIG.hospitalPrice) return showToast("No tienes suficiente plata.");
      state.player.money -= GAME_CONFIG.hospitalPrice;
      state.player.hp = 100;
      showToast("Recuperaste tu salud al 100%.");
      updateHUD();
      modal.classList.add("hidden");
    });
    body.appendChild(row);
  } else if (id === "casa_venta") {
    title.textContent = "🏠 Casa en Venta";
    const row = document.createElement("div");
    row.className = "shop-item";
    row.innerHTML = `<span>Comprar propiedad ($${GAME_CONFIG.housePrice.toLocaleString("es-CO")})</span><button>Comprar</button>`;
    row.querySelector("button").addEventListener("click", () => {
      if (state.player.money < GAME_CONFIG.housePrice) return showToast("No tienes suficiente dinero.");
      state.player.money -= GAME_CONFIG.housePrice;
      state.player.power += 20;
      showToast("¡Compraste la casa! +20 Poder.");
      updateHUD();
      modal.classList.add("hidden");
    });
    body.appendChild(row);
  } else if (id === "parque") {
    title.textContent = "🌳 Parque";
    const row = document.createElement("div");
    row.className = "shop-item";
    row.innerHTML = `<span>Entrenar físico (+3 Fuerza)</span><button>Entrenar</button>`;
    row.querySelector("button").addEventListener("click", () => {
      if (state.player.energy < 15) return showToast("Estás muy cansado.");
      state.player.energy -= 15;
      state.player.hunger = Math.max(0, state.player.hunger - 10);
      state.player.thirst = Math.max(0, state.player.thirst - 12);
      state.player.strength += 3;
      showToast("¡Entrenaste! +3 Fuerza.");
      updateHUD();
    });
    body.appendChild(row);
  }

  modal.classList.remove("hidden");
}

document.getElementById("close-modal-btn").addEventListener("click", () => {
  document.getElementById("interaction-modal").classList.add("hidden");
});

// Botón contextual
actionBtn.addEventListener("click", () => {
  if (!activeTarget) return;
  if (activeTarget === "exitCar") {
    state.inCar = false;
    World3D.playerMesh.visible = true;
    World3D.playerMesh.position.copy(World3D.parkedCar.position).add(new THREE.Vector3(0, 0, -2.5));
    showToast("Te bajaste del carro.");
  } else if (activeTarget === "parkedCar") {
    if (state.player.level < 6 || state.player.strength < 25) {
      showToast("Necesitas Nivel 6 y Fuerza 25 para robar este carro.");
      PhoneUI.addPost("Alarma Ciudadana", `🚨 ${state.player.name} intentó abrir un carro.`);
    } else {
      state.inCar = true;
      World3D.playerMesh.visible = false;
      showToast("¡Robaste el carro! Ahora es tuyo.");
      PhoneUI.addPost("Reporte Policial", `🚗 Se reporta carro robado en el centro.`);
    }
  } else {
    openPlaceModal(activeTarget);
  }
});

function animate() {
  requestAnimationFrame(animate);
  if (!state.started || !World3D.renderer || !World3D.scene || !World3D.camera) return;

  const target = state.inCar ? World3D.parkedCar : World3D.playerMesh;
  if (!target) return;

  const speed = state.inCar ? 0.55 : (state.isRunning ? 0.26 : 0.14);

  const joyLen = Math.hypot(joy.x, joy.y);
  const moving = joyLen > 0.1;

  if (moving) {
    // Dirección hacia adelante y derecha según hacia donde esté mirando la cámara
    const forwardX = Math.sin(World3D.camYawOffset);
    const forwardZ = Math.cos(World3D.camYawOffset);
    const rightX = -forwardZ;
    const rightZ = forwardX;

    // Vector real de movimiento 360° (funciona en cualquier diagonal y en círculo)
    const inputX = joy.x;
    const inputY = -joy.y;
    let moveX = rightX * inputX + forwardX * inputY;
    let moveZ = rightZ * inputX + forwardZ * inputY;

    const mag = Math.hypot(moveX, moveZ) || 1;
    moveX /= mag;
    moveZ /= mag;

    // Mueve al muñeco en esa dirección exacta
    target.position.x += moveX * speed * Math.min(1, joyLen);
    target.position.z += moveZ * speed * Math.min(1, joyLen);

    // Gira suavemente el cuerpo del muñeco hacia la dirección en la que camina
    const targetAngle = Math.atan2(moveX, moveZ);
    let diff = targetAngle - target.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    target.rotation.y += diff * 0.2;
  }

  if (!state.inCar) World3D.animateWalk(moving, state.isRunning);

  // Tráfico
  if (World3D.movingCar) {
    World3D.movingCar.position.x += 0.42;
    if (World3D.movingCar.position.x > 55) World3D.movingCar.position.x = -55;

    if (!state.inCar && World3D.playerMesh.position.distanceTo(World3D.movingCar.position) < 2.2) {
      state.player.hp = Math.max(0, state.player.hp - 25);
      World3D.playerMesh.position.z = 1;
      showToast("¡Te atropelló un carro! -25% de vida.");
      updateHUD();
    }
  }

  // Día y noche
  World3D.updateDayNight(state.player.faction);

  // Desgaste vital
  survivalTick++;
  if (survivalTick % 180 === 0) {
    state.player.hunger = Math.max(0, state.player.hunger - 1);
    state.player.thirst = Math.max(0, state.player.thirst - 2);
    if (moving && !state.inCar) {
      state.player.energy = Math.max(0, state.player.energy - (state.isRunning ? 3 : 1));
    }
    if (state.player.hunger === 0 || state.player.thirst === 0) {
      state.player.hp = Math.max(0, state.player.hp - 3);
    }
    updateHUD();
  }

  // Enviar posición a Firebase
  netTick++;
  if (netTick % 12 === 0) {
    NetSync.updateMyPosition(target.position.x, target.position.z, target.rotation.y);
    const mini = document.getElementById("mini-map-canvas");
    if (mini && PhoneUI.currentTab === "map") PhoneUI.drawMiniMap(mini);
  }

  // Cercanía a zonas o carro
  if (state.inCar) {
    activeTarget = "exitCar";
    actionBtn.textContent = "Bajarse del carro";
    actionBtn.classList.remove("hidden");
  } else {
    let found = null;
    for (const z of World3D.zones) {
      if (Math.hypot(target.position.x - z.x, target.position.z - z.z) < z.radius) {
        found = z;
        break;
      }
    }
    const carDist = World3D.parkedCar ? target.position.distanceTo(World3D.parkedCar.position) : 999;
    if (found) {
      activeTarget = found.id;
      actionBtn.textContent = found.label;
      actionBtn.classList.remove("hidden");
    } else if (carDist < 3.6) {
      activeTarget = "parkedCar";
      actionBtn.textContent = "Intentar robar carro";
      actionBtn.classList.remove("hidden");
    } else {
      activeTarget = null;
      actionBtn.classList.add("hidden");
    }
  }

  World3D.updateCamera(target, moving, camDrag);
  World3D.renderer.render(World3D.scene, World3D.camera);
}

// Girar la cámara deslizando en el lado derecho de la pantalla
const gameContainer = document.getElementById("game-container");
gameContainer.addEventListener("pointerdown", e => {
  camDrag = true;
  lastCamX = e.clientX;
});
gameContainer.addEventListener("pointermove", e => {
  if (!camDrag || !state.started) return;
  const dx = e.clientX - lastCamX;
  lastCamX = e.clientX;
  World3D.camYawOffset -= dx * 0.008;
});
gameContainer.addEventListener("pointerup", () => { camDrag = false; });
gameContainer.addEventListener("pointercancel", () => { camDrag = false; });

NetSync.init();
PhoneUI.init();
animate();
