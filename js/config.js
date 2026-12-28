const GAME_CONFIG = {
  title: "Dos Banderas",
  factions: {
    pueblo: {
      id: "pueblo",
      name: "Ciudad del Pueblo",
      leaderName: "El Profe",
      color: "#eab308",
      bgColor: "#1e293b"
    },
    orden: {
      id: "orden",
      name: "Ciudad del Orden",
      leaderName: "Abele",
      color: "#3b82f6",
      bgColor: "#172554"
    }
  },
  // Catálogo inicial de los bots (sin casa)
  botShopItems: [
    { id: "agua", name: "Agua y Pan", price: 5000, energy: 25 },
    { id: "almuerzo", name: "Corrientazo", price: 15000, energy: 60 },
    { id: "ganzua", name: "Kit de Ganzúa (+Robo)", price: 35000, stealBoost: 1 }
  ]
};
