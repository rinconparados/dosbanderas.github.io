const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const actionBtn = document.getElementById("action-btn");
let activeTarget = null;
const keys = { up: false, down: false, left: false, right: false };

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener("resize", resize);
resize();

function updateHUD() {
  document.getElementById("hud-city").textContent =
    state.player.faction === "pueblo" ? "🟡 Pueblo" : "🔵 Orden";
  document.getElementById("hud-money").textContent = state.player.money.toLocaleString("es-CO");
  document.getElementById("hud-energy").textContent = state.player.energy;
  document.getElementById("hud-hp").textContent = state.player.hp;
  document.getElementById("hud-steal").textContent = state.player.stealSkill;
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => toast.classList.add("hidden"), 2800);
}

// Pantalla de inicio / Registro
document.getElementById("start-game-btn").addEventListener("click", () => {
  const nameInput = document.getElementById("reg-name").value.trim();
  const faction = document.getElementById("reg-faction").value;
  const role = document.getElementById("reg-role").value;

  if (role === "lider_pueblo") {
    state.player.name = GAME_CONFIG.factions.pueblo.leaderName;
    state.player.faction = "pueblo";
    state.player.verified = true;
    state.player.money = 5000000;
  } else if (role === "lider_orden") {
    state.player.name = GAME_CONFIG.factions.orden.leaderName;
    state.player.faction = "orden";
    state.player.verified = true;
    state.player.money = 5000000;
  } else {
    state.player.name = nameInput || "Ciudadano_01";
    state.player.faction = faction;
    state.player.verified = false;
    state.player.money = 50000;
  }

  state.started = true;
  document.getElementById("auth-screen").classList.add("hidden");
  document.getElementById("hud").classList.remove("hidden");
  document.getElementById("controls").classList.remove("hidden");
  updateHUD();
  showToast(`Bienvenido a ${GAME_CONFIG.factions[state.player.faction].name}, ${state.player.name}`);
});

// Controles táctiles D-Pad
document.querySelectorAll(".d-btn").forEach(btn => {
  const dir = btn.dataset.dir;
  btn.addEventListener("touchstart", e => { e.preventDefault(); keys[dir] = true; });
  btn.addEventListener("touchend", e => { e.preventDefault(); keys[dir] = false; });
  btn.addEventListener("mousedown", () => keys[dir] = true);
  btn.addEventListener("mouseup", () => keys[dir] = false);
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
  state.player.bubbleText = text;
  state.player.bubbleTimer = 240;
  input.value = "";
  document.getElementById("chat-bar").classList.add("hidden");
});

// Tienda del bot
function openBotModal() {
  const container = document.getElementById("bot-items");
  container.innerHTML = "";
  GAME_CONFIG.botShopItems.forEach(item => {
    const row = document.createElement("div");
    row.className = "shop-item";
    row.innerHTML = `<span>${item.name} - $${item.price.toLocaleString("es-CO")}</span><button>Comprar</button>`;
    row.querySelector("button").addEventListener("click", () => {
      if (state.player.money < item.price) return showToast("No tienes suficiente dinero.");
      state.player.money -= item.price;
      if (item.energy) state.player.energy = Math.min(100, state.player.energy + item.energy);
      if (item.stealBoost) state.player.stealSkill += item.stealBoost;
      showToast(`Compraste: ${item.name}`);
      updateHUD();
    });
    container.appendChild(row);
  });
  document.getElementById("bot-modal").classList.remove("hidden");
}

document.getElementById("close-bot-btn").addEventListener("click", () => {
  document.getElementById("bot-modal").classList.add("hidden");
});

document.getElementById("bot-steal-btn").addEventListener("click", () => {
  document.getElementById("bot-modal").classList.add("hidden");
  if (state.player.stealSkill < 2) {
    showToast("¡Fallaste! El bot activó la alarma y te expuso en el Muro.");
    PhoneUI.addPost("Sistema Policial", `⚠️ ${state.player.name} intentó robar en la Tienda Bot.`);
  } else {
    state.player.money += 25000;
    showToast("Lograste sacar $25.000 de la caja.");
    updateHUD();
  }
});

// Botón contextual
actionBtn.addEventListener("click", () => {
  if (activeTarget === "bot") {
    openBotModal();
  } else if (activeTarget === "parkedCar") {
    if (state.player.stealSkill < 2) {
      state.parkedCar.alarm = true;
      showToast("No sabes abrir carros todavía. ¡Sonó la alarma!");
      PhoneUI.addPost("Alarma Ciudadana", `🚨 ${state.player.name} intentó abrir un carro parqueado.`);
      setTimeout(() => (state.parkedCar.alarm = false), 3000);
    } else {
      state.player.money += 40000;
      showToast("Abriste el carro parqueado y conseguiste $40.000.");
      updateHUD();
    }
  }
});

function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

function update() {
  if (!state.started) return;

  const p = state.player;
  if (keys.up) p.y -= p.speed;
  if (keys.down) p.y += p.speed;
  if (keys.left) p.x -= p.speed;
  if (keys.right) p.x += p.speed;

  p.x = Math.max(15, Math.min(canvas.width - 15, p.x));
  p.y = Math.max(55, Math.min(canvas.height - 15, p.y));

  if (p.bubbleTimer > 0) p.bubbleTimer--;

  // Carro en movimiento
  const mc = state.movingCar;
  mc.x += mc.speed;
  if (mc.x > canvas.width + 60) mc.x = -80;

  if (p.x > mc.x && p.x < mc.x + mc.w && p.y > mc.y && p.y < mc.y + mc.h) {
    p.hp = Math.max(0, p.hp - 20);
    p.y -= 45;
    showToast("¡Te atropelló un carro en movimiento! -20% de vida.");
    updateHUD();
  }

  const nearBot = dist(p.x, p.y, state.botStore.x + 55, state.botStore.y + 30) < 75;
  const nearCar = dist(p.x, p.y, state.parkedCar.x + 31, state.parkedCar.y + 16) < 60;

  if (nearBot) {
    activeTarget = "bot";
    actionBtn.textContent = "Interactuar / Tienda";
    actionBtn.classList.remove("hidden");
  } else if (nearCar) {
    activeTarget = "parkedCar";
    actionBtn.textContent = "Intentar abrir carro";
    actionBtn.classList.remove("hidden");
  } else {
    activeTarget = null;
    actionBtn.classList.add("hidden");
  }
}

function loop() {
  update();
  MapRenderer.draw(ctx, canvas);
  requestAnimationFrame(loop);
}

PhoneUI.init();
loop();
