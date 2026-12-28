const actionBtn = document.getElementById("action-btn");
const keys = { up: false, down: false, left: false, right: false };
let activeTarget = null;
let survivalTick = 0;

function updateHUD() {
  const p = state.player;
  document.getElementById("hud-city").textContent =
    p.faction === "pueblo" ? "🟡 Pueblo" : "🔵 Orden";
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
  p.hp = 100; p.hunger = 100; p.thirst = 100; p.energy = 100;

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

// Morir y empezar de cero
document.getElementById("respawn-btn").addEventListener("click", () => {
  location.reload();
});

// D-Pad táctil
document.querySelectorAll(".d-btn").forEach(btn => {
  const dir = btn.dataset.dir;
  btn.addEventListener("touchstart", e => { e.preventDefault(); keys[dir] = true; });
  btn.addEventListener("touchend", e => { e.preventDefault(); keys[dir] = false; });
  btn.addEventListener("mousedown", () => keys[dir] = true);
  btn.addEventListener("mouseup", () => keys[dir] = false);
});

// Dormir en la calle
document.getElementById("sleep-street-btn").addEventListener("click", () => {
  const p = state.player;
  p.energy = Math.min(100, p.energy + 30);
  p.hunger = Math.max(0, p.hunger - 25);
  p.thirst = Math.max(0, p.thirst - 30);
  p.hp = Math.max(0, p.hp - 15);
  showToast("Dormiste en la calle: +Energía, pero amaneciste débil y con hambre/sed.");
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

// Modal de lugares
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
  } else if (id === "hotel") {
    title.textContent = "🏨 Hotel";
    const row = document.createElement("div");
    row.className = "shop-item";
    row.innerHTML = `<span>Pasar la noche ($${GAME_CONFIG.hotelNightPrice.toLocaleString("es-CO")})</span><button>Dormir</button>`;
    row.querySelector("button").addEventListener("click", () => {
      if (state.player.money < GAME_CONFIG.hotelNightPrice) return showToast("No tienes para el hotel. Toca dormir en la calle.");
      state.player.money -= GAME_CONFIG.hotelNightPrice;
      state.player.energy = 100;
      state.player.hp = Math.min(100, state.player.hp + 20);
      showToast("Dormiste seguro en el hotel. Energía al 100%.");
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
  } else if (id === "parque") {
    title.textContent = "🌳 Parque";
    const row = document.createElement("div");
    row.className = "shop-item";
    row.innerHTML = `<span>Entrenar físico (+Fuerza, -Energía)</span><button>Entrenar</button>`;
    row.querySelector("button").addEventListener("click", () => {
      if (state.player.energy < 15) return showToast("Estás muy cansado para entrenar.");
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

// Botón contextual (Lugares o Subirse al carro)
actionBtn.addEventListener("click", () => {
  if (!activeTarget) return;

  if (activeTarget === "exitCar") {
    state.inCar = false;
    World3D.playerMesh.visible = true;
    World3D.playerMesh.position.copy(World3D.parkedCar.position).add(new THREE.Vector3(0, 0, -2.5));
    showToast("Te bajaste del carro.");
  } else if (activeTarget === "parkedCar") {
    if (state.player.level < 6 || state.player.strength < 25) {
      showToast("Necesitas Nivel 6 y Fuerza 25 para forzar y robar este carro.");
      PhoneUI.addPost("Alarma Ciudadana", `🚨 ${state.player.name} intentó abrir un carro sin saber.`);
    } else {
      state.inCar = true;
      World3D.playerMesh.visible = false;
      showToast("¡Robaste el carro! Ahora es tuyo, manéjalo con cuidado.");
      PhoneUI.addPost("Reporte Policial", `🚗 Se reporta carro robado cerca del centro.`);
    }
  } else {
    openPlaceModal(activeTarget);
  }
});

function animate() {
  requestAnimationFrame(animate);
  if (!state.started || !World3D.renderer) return;

  const target = state.inCar ? World3D.parkedCar : World3D.playerMesh;
  const speed = state.inCar ? 0.32 : 0.14;
  let moving = false;

  if (keys.up) { target.position.z -= speed; moving = true; }
  if (keys.down) { target.position.z += speed; moving = true; }
  if (keys.left) { target.position.x -= speed; moving = true; }
  if (keys.right) { target.position.x += speed; moving = true; }

  if (!state.inCar) World3D.animateWalk(moving);

  // Carro en movimiento por la carretera
  World3D.movingCar.position.x += 0.22;
  if (World3D.movingCar.position.x > 45) World3D.movingCar.position.x = -45;

  // Atropello si estás a pie en el carril
  if (!state.inCar && World3D.playerMesh.position.distanceTo(World3D.movingCar.position) < 2.2) {
    state.player.hp = Math.max(0, state.player.hp - 25);
    World3D.playerMesh.position.z = 1;
    showToast("¡Te atropelló un carro! -25% de vida.");
    updateHUD();
  }

  // Desgaste vital realista
  survivalTick++;
  if (survivalTick % 180 === 0) {
    state.player.hunger = Math.max(0, state.player.hunger - 1);
    state.player.thirst = Math.max(0, state.player.thirst - 2);
    if (moving && !state.inCar) state.player.energy = Math.max(0, state.player.energy - 1);
    if (state.player.hunger === 0 || state.player.thirst === 0) {
      state.player.hp = Math.max(0, state.player.hp - 3);
    }
    updateHUD();
  }

  // Detectar cercanía a lugares o carro
  if (state.inCar) {
    activeTarget = "exitCar";
    actionBtn.textContent = "Bajarse del carro";
    actionBtn.classList.remove("hidden");
  } else {
    let found = null;
    for (const z of World3D.zones) {
      const d = Math.hypot(target.position.x - z.x, target.position.z - z.z);
      if (d < z.radius) {
        found = z;
        break;
      }
    }
    const carDist = target.position.distanceTo(World3D.parkedCar.position);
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

  World3D.updateCamera(target);
  World3D.renderer.render(World3D.scene, World3D.camera);
}

PhoneUI.init();
animate();
