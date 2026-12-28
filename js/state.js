const state = {
  started: false,
  player: {
    name: "Ciudadano",
    faction: "pueblo",
    verified: false,
    x: 180,
    y: 260,
    speed: 3.6,
    money: 50000,
    energy: 100,
    hp: 100,
    stealSkill: 1,
    bubbleText: "",
    bubbleTimer: 0
  },
  // Las dos únicas cuentas verificadas en la red social
  socialPosts: [
    {
      author: GAME_CONFIG.factions.pueblo.leaderName,
      verified: true,
      text: "Saludos desde Ciudad del Pueblo. Trabajen juntos y defiendan nuestra tierra."
    },
    {
      author: GAME_CONFIG.factions.orden.leaderName,
      verified: true,
      text: "En Ciudad del Orden el progreso y la seguridad son prioridad. Reporten cualquier robo."
    }
  ],
  nearbyPlayer: {
    name: "Mateo_RP",
    x: 265,
    y: 225,
    faction: "orden"
  },
  botStore: {
    name: "Bot Tienda Central",
    x: 65,
    y: 120,
    w: 110,
    h: 55
  },
  parkedCar: {
    x: 230,
    y: 355,
    w: 62,
    h: 32,
    alarm: false
  },
  movingCar: {
    x: -80,
    y: 435,
    w: 64,
    h: 34,
    speed: 2.9
  }
};
