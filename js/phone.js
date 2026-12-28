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
      this.addPost(state.player.name, text, state.player.verified);
      input.value = "";
    });
  },

  addPost(author, text, verified = false) {
    state.socialPosts.unshift({ author, text, verified });
    if (!document.getElementById("phone-modal").classList.contains("hidden")) {
      this.render();
    }
  },

  render() {
    const body = document.getElementById("phone-body");
    const composer = document.getElementById("phone-composer");
    body.innerHTML = "";

    if (this.currentTab === "social") {
      composer.classList.remove("hidden");
      state.socialPosts.forEach(p => {
        const div = document.createElement("div");
        div.className = `post ${p.verified ? "verified" : ""}`;
        const badge = p.verified ? `<span class="badge">✔</span>` : "";
        div.innerHTML = `<strong>${p.author}${badge}</strong><p>${p.text}</p>`;
        body.appendChild(div);
      });
    } else {
      composer.classList.add("hidden");
      if (this.currentTab === "calls") {
        const card = document.createElement("div");
        card.className = "post";
        card.innerHTML = `
          <strong>${state.nearbyPlayer.name}</strong>
          <p>Jugador cercano en la calle</p>
          <button id="call-audio-btn" style="margin-top:6px;padding:6px;border:none;border-radius:6px;background:#10b981;color:#fff;width:100%;font-weight:600;">
            📞 Solicitar audio en vivo
          </button>
        `;
        body.appendChild(card);
        document.getElementById("call-audio-btn").addEventListener("click", () => {
          showToast(`Solicitud de audio enviada a ${state.nearbyPlayer.name} (WebRTC listo para conectar)`);
        });
      } else if (this.currentTab === "wallet") {
        const faction = GAME_CONFIG.factions[state.player.faction];
        const card = document.createElement("div");
        card.className = "post";
        card.innerHTML = `
          <strong>Cuenta Bancaria</strong>
          <p style="font-size:18px;margin-top:6px;">$${state.player.money.toLocaleString("es-CO")}</p>
          <p style="color:#94a3b8;margin-top:4px;">Ciudad: ${faction.name}</p>
          <p style="color:#38bdf8;margin-top:2px;">${state.player.verified ? "Cuenta Verificada ✔" : "Ciudadano estándar"}</p>
        `;
        body.appendChild(card);
      }
    }
  }
};
