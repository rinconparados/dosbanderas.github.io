const state = {
  started: false,
  inCar: false,
  isRunning: false,
  cameraMode: 0, // 0: Normal detrás, 1: Aérea, 2: Cerca
  socialFilter: "global", // "global" | "city"
  playerId: "p_" + Math.random().toString(36).slice(2, 9),
  player: {
    name: "Ciudadano",
    faction: "pueblo",
    verified: false,
    money: 50000,
    level: 1,
    xp: 0,
    power: 0,
    hp: 100,
    hunger: 100,
    thirst: 100,
    energy: 100,
    strength: 10
  },
  socialPosts: [
    {
      author: GAME_CONFIG.factions.pueblo.leaderName,
      faction: "pueblo",
      verified: true,
      text: "Saludos desde Ciudad del Pueblo. Trabajen, cuiden su salud y apoyen a los suyos."
    },
    {
      author: GAME_CONFIG.factions.orden.leaderName,
      faction: "orden",
      verified: true,
      text: "En Ciudad del Orden la ley y la seguridad son prioridad. Cero tolerancia al robo."
    }
  ],
  otherPlayers: {} // Jugadores conectados desde Firebase
};
