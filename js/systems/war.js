const BridgeWarEngine = {
  update(dt) {
    if (!state.started || !state.isHost || !window.World3D) return;
    const now = serverNow(), clock = getGameClock(), armyCap = GAME_CONFIG.armyMaxHp || 450;

    if (!state.war.active) {
      const currentDay = Math.max(1, clock.dayIndex);
      if (currentDay > (state.war.lastTriggeredDay || 0) && clock.dayTime < 0.08) {
        this.startWar("auto", "pueblo", clock.totalGameHours, currentDay);
      }
    } else {
      const idleHours = clock.totalGameHours - (state.war.lastAttackGameHours || state.war.startedAtGameHours || clock.totalGameHours);
      if (idleHours >= (GAME_CONFIG.warIdleEndGameHours || 1.0)) {
        this.finishWar(state.bridgeFlag === "libre" ? (state.war.attackerFaction || "pueblo") : state.bridgeFlag, "sin ataques por 1h del juego");
        return;
      }
    }

    const pBots = World3D.armyBots.filter(a => a.faction === "pueblo");
    const oBots = World3D.armyBots.filter(a => a.faction === "orden");
    const pAlive = pBots.filter(a => !a.dead).length;
    const oAlive = oBots.filter(a => !a.dead).length;

    World3D.armyBots.forEach(a => {
      if (a.dead) {
        if (now >= a.respawnAt) {
          a.dead = false; a.hp = armyCap; a.lastCombatAt = 0; a.mesh.visible = true;
          a.mesh.position.set(a.homeX, 0, a.homeZ);
          NetSync.updateEntityDamage("armyBots", a.id, a.hp, false);
        }
        return;
      }
      if (!state.war.active) {
        a.mesh.position.x += (a.homeX - a.mesh.position.x) * Math.min(1, dt * 4);
        a.mesh.position.z += (a.homeZ - a.mesh.position.z) * Math.min(1, dt * 4);
        a.mesh.rotation.y = a.faction === "pueblo" ? Math.PI / 2 : -Math.PI / 2;
        if (a.hp < armyCap && now - (a.lastCombatAt || 0) >= GAME_CONFIG.armyRegenDelayMs) {
          a.hp = Math.min(armyCap, a.hp + GAME_CONFIG.armyRegenPerSec * dt);
        }
        return;
      }
      const rivals = (a.faction === "pueblo" ? oBots : pBots).filter(r => !r.dead);
      let target = null, bestD = 90;
      rivals.forEach(r => {
        const d = Math.hypot(r.mesh.position.x - a.mesh.position.x, r.mesh.position.z - a.mesh.position.z);
        if (d < bestD) { bestD = d; target = r; }
      });
      if (target) {
        a.lastCombatAt = now;
        const dx = target.mesh.position.x - a.mesh.position.x, dz = target.mesh.position.z - a.mesh.position.z, dist = Math.hypot(dx, dz) || 1;
        a.mesh.rotation.y = Math.atan2(dx, dz);
        if (dist > 6.5) {
          const nx = a.mesh.position.x + (dx / dist) * 7.2 * dt, nz = a.mesh.position.z + (dz / dist) * 7.2 * dt;
          if (nx >= -11 && nx <= 11) { a.mesh.position.x = nx; a.mesh.position.z = Math.max(-8.5, Math.min(8.5, nz)); }
        }
        a.hitCd = Math.max(0, (a.hitCd || 0) - dt);
        if (a.hitCd <= 0) {
          a.hitCd = 0.95;
          World3D.spawnTracer(a.mesh.position.x, a.mesh.position.z, a.mesh.rotation.y, false);
          SoundFX.shot(SoundFX.volForDist(Math.hypot(a.mesh.position.x - state.player.x, a.mesh.position.z - state.player.z), 55));
          target.hp -= 18; target.lastCombatAt = now;
          Game.spawnFloatingText(target.mesh.position.x, 3.2, target.mesh.position.z, "-18", "dmg");
          if (target.hp <= 0) {
            target.dead = true; target.respawnAt = now + 12000; target.mesh.visible = false;
            NetSync.addGovFunds(a.faction, 8500);
            NetSync.updateEntityDamage("armyBots", target.id, 0, true);
          } else NetSync.updateEntityDamage("armyBots", target.id, target.hp, false);
        }
      }
      World3D.animateHumanoid(a.mesh, 5.5, dt, null, false, a.hitCd > 0.7 ? 0.8 : 0, "gun");
    });

    if (state.war.active && (pAlive === 0 || oAlive === 0)) {
      this.finishWar(pAlive > 0 ? "pueblo" : "orden", "ejército rival eliminado en el puente");
    }
  },
  startWar(attackerFaction = "pueblo", defenderFaction = "orden", gameHours = null, dayIdx = null) {
    const clock = getGameClock(), gh = gameHours ?? clock.totalGameHours, prevFlag = state.bridgeFlag;
    NetSync.saveWar({
      active: true, startedAtGameHours: gh, lastAttackGameHours: gh,
      nextWarGameHours: gh + GAME_CONFIG.warCycleGameHours, attackerFaction, defenderFaction,
      flagLockedByPlayer: prevFlag !== "libre" ? prevFlag : null, winnerFaction: null,
      lastTriggeredDay: dayIdx ?? clock.dayIndex
    });
    state.player.wantedUntil = 0; state.wantedCity = null;
    NetSync.publishPost({ author: "Sistema", faction: "libre", type: "alert", scope: "global", text: `⚔️ ¡GUERRA EN EL PUENTE! ${attackerFaction.toUpperCase()} vs ${defenderFaction.toUpperCase()}` });
  },
  registerAttack(attackerFaction) {
    if (!state.war.active) return;
    NetSync.saveWar({ lastAttackGameHours: getGameClock().totalGameHours, attackerFaction: attackerFaction === "orden" ? "orden" : "pueblo" });
  },
  finishWar(winnerFaction, reason = "") {
    const winner = winnerFaction === "orden" ? "orden" : "pueblo", loser = winner === "orden" ? "pueblo" : "orden", clock = getGameClock();
    const loot = Math.min(80000, Math.round((state.govFunds[loser] || 0) * 0.25));
    if (loot > 0) { NetSync.addGovFunds(loser, -loot); NetSync.addGovFunds(winner, loot + 35000); }
    else NetSync.addGovFunds(winner, 35000);
    NetSync.setFlag(winner);
    NetSync.saveWar({ active: false, winnerFaction: winner, flagLockedByPlayer: winner, nextWarGameHours: clock.totalGameHours + GAME_CONFIG.warCycleGameHours });
    NetSync.publishPost({ author: "Sistema", faction: winner, type: "alert", scope: "global", text: `🏆 ¡${winner.toUpperCase()} ganó la guerra del puente (${reason})!` });
  }
};
