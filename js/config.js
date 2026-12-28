const GAME_CONFIG = {
  title: "Dos Banderas 3D",
  factions: {
    pueblo: {
      id: "pueblo",
      name: "Ciudad del Pueblo",
      leaderName: "El Profe",
      color: 0xeab308,
      skyDay: 0x87ceeb,
      skyNight: 0x0b1120
    },
    orden: {
      id: "orden",
      name: "Ciudad del Orden",
      leaderName: "Abele",
      color: 0x2563eb,
      skyDay: 0x6fa8dc,
      skyNight: 0x081226
    }
  },
  shopItems: [
    { id: "agua", name: "Botella de agua", price: 3000, thirst: 45, hunger: 0, energy: 0 },
    { id: "corrientazo", name: "Corrientazo + jugo", price: 14000, thirst: 25, hunger: 60, energy: 10 },
    { id: "energizante", name: "Energizante", price: 8000, thirst: 15, hunger: 0, energy: 45 }
  ],
  hotelNightPrice: 25000,
  hospitalPrice: 20000,
  housePrice: 1500000,
  workPay: 18000
};
