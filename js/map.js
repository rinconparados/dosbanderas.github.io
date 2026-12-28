const MapRenderer = {
  draw(ctx, canvas) {
    const faction = GAME_CONFIG.factions[state.player.faction];

    // Fondo de la ciudad actual
    ctx.fillStyle = faction.bgColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Letrero de la ciudad en el suelo
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.font = "bold 20px sans-serif";
    ctx.fillText(faction.name.toUpperCase(), 20, 82);

    // Carretera principal
    ctx.fillStyle = "#334155";
    ctx.fillRect(0, 410, canvas.width, 85);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 16]);
    ctx.beginPath();
    ctx.moveTo(0, 452);
    ctx.lineTo(canvas.width, 452);
    ctx.stroke();
    ctx.setLineDash([]);

    // Tienda del bot
    const b = state.botStore;
    ctx.fillStyle = "#065f46";
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = "#ecfdf5";
    ctx.font = "bold 11px sans-serif";
    ctx.fillText("🏪 TIENDA BOT", b.x + 12, b.y + 32);

    // Carro parqueado
    const pc = state.parkedCar;
    ctx.fillStyle = pc.alarm ? "#ef4444" : "#3b82f6";
    ctx.fillRect(pc.x, pc.y, pc.w, pc.h);
    ctx.fillStyle = "#fff";
    ctx.font = "10px sans-serif";
    ctx.fillText("Parqueado", pc.x + 6, pc.y - 5);

    // Carro en movimiento
    const mc = state.movingCar;
    ctx.fillStyle = "#f97316";
    ctx.fillRect(mc.x, mc.y, mc.w, mc.h);
    ctx.fillStyle = "#fff";
    ctx.fillText("En movimiento", mc.x - 4, mc.y - 5);

    // Otro jugador en la calle
    const np = state.nearbyPlayer;
    ctx.fillStyle = "#60a5fa";
    ctx.beginPath();
    ctx.arc(np.x, np.y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "10px sans-serif";
    ctx.fillText(np.name, np.x - 24, np.y - 18);

    // Jugador principal
    const p = state.player;
    ctx.fillStyle = faction.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
    ctx.fill();

    // Globo de texto encima del personaje
    if (p.bubbleTimer > 0 && p.bubbleText) {
      ctx.font = "bold 11px sans-serif";
      const textWidth = ctx.measureText(p.bubbleText).width;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(p.x - textWidth / 2 - 8, p.y - 42, textWidth + 16, 22);
      ctx.fillStyle = "#0f172a";
      ctx.fillText(p.bubbleText, p.x - textWidth / 2, p.y - 27);
    }
  }
};
