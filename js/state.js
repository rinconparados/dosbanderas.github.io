const state = {
  started: false,
  inCar: false,
  player: {
    name: "Ciudadano",
    faction: "pueblo",
    verified: false,
    money: 50000,
    level: 1,
    power: 0,
    hp: 100,
    hunger: 100,
    thirst: 100,
    energy: 100,
    strength: 10,
    bubbleText: "",
    bubbleTimer: 0
  },
  // Las dos únicas cuentas verificadas del juego
  socialPosts: [
    {
      author: GAME_CONFIG.factions.pueblo.leaderName,
      verified: true,
      text: "Saludos desde Ciudad del Pueblo. Trabajen, cuiden su salud y apoyen a los suyos."
    },
    {
      author: GAME_CONFIG.factions.orden.leaderName,
      verified: true,
      text: "En Ciudad del Orden la ley y la seguridad son prioridad. Cero tolerancia al robo."
    }
  ],
  nearbyPlayer: {
    name: "Mateo_RP",
    faction: "orden"
  }
};
