const PhoneUI = {
  currentTab: "social",

  init() {
    const phoneModal = document.getElementById("phone-modal");
    document.getElementById("open-phone-btn").addEventListener("click", () => {
      phoneModal.classList.toggle("hidden");
      this.render();
    });
    document.getElementById("close-phone-btn").addEventListener("click", () => {
      phoneModal.classList.add("hidden");
    });

    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        this.currentTab = btn.dataset.tab;
        this.render();
      });
    });

    document.getElementById("send-post-btn").addEventListener("click", () => {
      const input = document.getElementById("post-input");
      const text = input.value.trim();
      if (!text) return;
      this.addPost(state.player.name, text, state.player.verified, state.player.faction);
      input.value = "";
    });
  },

  addPost(author, text, verified = false, faction = state.player.faction) {
    const post = { author, text, verified, faction };
    if (NetSync.enabled) {
      NetSync.publishPost(post);
    } else {
      state.socialPosts.unshift(post);
      if (!document.getElementById("phone-modal").classList.contains("hidden")) {
        this.render();
      }
    }
  },

  render() {
    const body = document.getElementById("phone-body");
    const composer = document.getElementById("phone-composer");
    body.innerHTML = "";

    if (this.currentTab === "social") {
      composer.classList.remove("hidden");

      const filterBar = document.createElement("div");
      filterBar.style.cssText = "display:flex;gap:4px;margin-bottom:6px;";
      filterBar.innerHTML = `
        <button id="f-global" style="flex:1;padding:5px;border:none;border-radius:6px;font-size:11px;font-weight:700;background:${state.socialFilter === 'global' ? '#2563eb' : '#334155'};color:#fff;">🌎 Global</button>
        <button id="f-city" style="flex:1;padding:5px;border:none;border-radius:6px;font-size:11px;font-weight:700;background:${state.socialFilter === 'city' ? '#2563eb' : '#334155'};color:#fff;">🏙️ Mi Ciudad</button>
      `;
      body.appendChild(filterBar);

      filterBar.querySelector("#f-global").addEventListener("click", () => {
        state.socialFilter = "global";
        this.render();
      });
      filterBar.querySelector("#f-city").addEventListener("click", () => {
        state.socialFilter = "city";
        this.render();
      });

      const list = state.socialFilter === "global"
        ? state.socialPosts
        : state.socialPosts.filter(p => p.faction === state.player.faction);

      list.forEach(p => {
        const div = document.createElement("div");
        div.className = `post ${p.verified ? "verified" : ""}`;
        const badge = p.verified ? `<span class="badge">✔</span>` : "";
        const cityTag = p.faction === "pueblo" ? "🟡" : "🔵";
        div.innerHTML = `<strong>${cityTag} ${p.author}${badge}</strong><p>${p.text}</p>`;
        body.appendChild(div);
      });
    } else {
      composer.classList.add("hidden");

      if (this.currentTab === "map") {
        const info = document.createElement("div");
        info.innerHTML = `<p style="color:#94a3b8;margin-bottom:6px;">📍 GPS en vivo (${GAME_CONFIG.factions[state.player.faction].name})</p>`;
        const canvas = document.createElement("canvas");
        canvas.id = "mini-map-canvas";
        canvas.width = 240;
        canvas.height = 170;
        canvas.style.cssText = "width:100%;border-radius:10px;border:1px solid #334155;background:#1e293b;";
        body.appendChild(info);
        body.appendChild(canvas);
        this.drawMiniMap(canvas);
      } else if (this.currentTab === "calls") {
        const players = Object.values(state.otherPlayers);
        if (players.length === 0) {
          body.innerHTML = `<div class="post"><p style="color:#94a3b8;">No hay otros jugadores cerca todavía. Conecta Firebase para ver a tus amigos.</p></div>`;
        } else {
          players.forEach(pl => {
            const card = document.createElement("div");
            card.className = "post";
            card.innerHTML = `
              <strong>${pl.name}</strong>
              <p>${pl.faction === "pueblo" ? "Ciudad del Pueblo" : "Ciudad del Orden"}</p>
              <button style="margin-top:6px;padding:6px;border:none;border-radius:6px;background:#10b981;color:#fff;width:100%;font-weight:600;">
                📞 Solicitar audio en vivo
              </button>
            `;
            card.querySelector("button").addEventListener("click", () => {
              showToast(`Solicitud de audio enviada a ${pl.name}`);
            });
            body.appendChild(card);
          });
        }
      } else if (this.currentTab === "wallet") {
        const faction = GAME_CONFIG.factions[state.player.faction];
        const card = document.createElement("div");
        card.className = "post";
        card.innerHTML = `
          <strong>Cuenta Bancaria</strong>
          <p style="font-size:18px;margin-top:6px;">$${state.player.money.toLocaleString("es-CO")}</p>
          <p style="color:#94a3b8;margin-top:4px;">Ciudad: ${faction.name}</p>
          <p style="color:#38bdf8;margin-top:2px;">${state.player.verified ? "Cuenta Verificada ✔" : "Ciudadano"}</p>
          <p style="color:#94a3b8;margin-top:6px;">XP: ${state.player.xp}/100 (Nv.${state.player.level})</p>
        `;
        body.appendChild(card);
      }
    }
  },

  drawMiniMap(canvas) {
    if (!World3D.playerMesh) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    const toX = x => (x + 45) * (w / 90);
    const toY = z => (z + 25) * (h / 55);

    ctx.fillStyle = "#163020";
    ctx.fillRect(0, 0, w, h);

    // Carretera
    ctx.fillStyle = "#334155";
    ctx.fillRect(0, toY(0), w, 24);

    // Lugares
    World3D.zones.forEach(z => {
      ctx.fillStyle = z.color || "#38bdf8";
      ctx.fillRect(toX(z.x) - 5, toY(z.z) - 5, 10, 10);
      ctx.fillStyle = "#f8fafc";
      ctx.font = "9px sans-serif";
      ctx.fillText(z.shortName, toX(z.x) - 14, toY(z.z) - 8);
    });

    // Otros jugadores
    Object.values(state.otherPlayers).forEach(pl => {
      ctx.fillStyle = pl.faction === "pueblo" ? "#facc15" : "#60a5fa";
      ctx.beginPath();
      ctx.arc(toX(pl.x), toY(pl.z), 4, 0, Math.PI * 2);
      ctx.fill();
    });

    // Tú
    const p = state.inCar ? World3D.parkedCar.position : World3D.playerMesh.position;
    ctx.fillStyle = "#22c55e";
    ctx.beginPath();
    ctx.arc(toX(p.x), toY(p.z), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
};
