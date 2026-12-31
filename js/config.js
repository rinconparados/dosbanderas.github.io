const GAME_CONFIG = {
  worldHalf: 200,
  riverMinX: -12,
  riverMaxX: 12,
  bridgeMinZ: -10,
  bridgeMaxZ: 10,
  raftZ: 74,
  walkSpeed: 8.5,
  sprintSpeed: 15,
  carSpeed: 26,
  tankSpeed: 14.5,
  rodRentCost: 1500,
  taxiFareBase: 14000,
  taxiFarePerMeter: 180,
  netPlayerMs: 180,
  netHostMs: 500,
  gameEpochMs: 1735689600000,
  postTtlUserMs: 2 * 24 * 60 * 60 * 1000,
  postTtlSystemMs: 2 * 60 * 60 * 1000,
  policeGiveUpGameHours: 1.5,
  warIdleEndGameHours: 1.0,
  warCycleGameHours: 24.0,
  tollCost: 3500,
  houseTaxRate: 0.04,
  armyMaxHp: 450,
  armyRegenDelayMs: 7000,
  armyRegenPerSec: 10,
  cowStakeRadius: 3.0,
  hideDurationMs: 36000,
  govDonateCooldownMs: 120000,
  govDonateXP: 5,
  cowLeashFollowDist: 2.0,
  cowAnchorRadius: 3.0,
  sleepDrainPerGameHour: 100 / 24,
  sleepLowThreshold: 15,
  hotelSleepCost: 65000,
  economy: {
    shop: { pan: 5500, agua: 4000, cafe: 7500, botiquin: 22000, pescado: 11000, cosecha: 8500, leche: 9500 },
    hardware: { parlante: 48000, balde: 4500, cuerda: 9500, linterna: 11000, martillo: 19000, ganzua: 16000 },
    blackMarket: { cuchillo: 65000, pistola: 195000, municionPesada: 85000, antorcha: 140000, explosivo: 260000 },
    vehicles: { carPrice: 145000, carSellRefund: 65000, tankMinLevel: 20, tankPrice: 1850000, tankBaseDamage: 14, tankDamagePerLevel: 2.2, tankRamBaseDamage: 10, tankRamPerLevel: 1.8 },
    gym: { cost: 12000, cooldownMs: 25000, energyCost: 22, maxStrength: 45, hpPerStrength: 2 },
    energyDrink: { boostEnergy: 45, boostSpeedMult: 1.25, boostDurationMs: 14000, crashThirst: 28, crashEnergyDrain: 18 },
    houses: {
      levels: {
        1: { name: "Base", maxHp: 320, shield: 120, defense: 0.12, counterReflect: 0, maxGuests: 0, maxVault: 100000, roofTurret: false, alarm: false, vaultSlots: 4, upgradeCost: 0, rent: 12000 },
        2: { name: "2.º Piso", maxHp: 850, shield: 380, defense: 0.32, counterReflect: 0.18, maxGuests: 2, maxVault: 500000, roofTurret: false, alarm: false, vaultSlots: 8, upgradeCost: 280000, rent: 24000 },
        3: { name: "Búnker + Torreta", maxHp: 2200, shield: 950, defense: 0.58, counterReflect: 0.32, maxGuests: 4, maxVault: 2000000, roofTurret: true, alarm: true, vaultSlots: 14, upgradeCost: 620000, rent: 42000 }
      },
      turretRange: 26, turretDamage: 18, turretCooldownMs: 1250, burnDurationMs: 45000, govRepairCost: 45000
    }
  },
  audio: { shotSrc: "shot.mp3", hornSrc: "horn.mp3", sirenSrc: "siren.mp3", hornCooldownMs: 320 }
};

const RADIO_STATIONS = [
  { id: 0, name: "Reggaetón", src: "reggaeton.mp3", offsets: [0, 28, 64, 102, 145], bpm: 96, base: [130.81, 146.83, 164.81, 196.0], wave: "square" },
  { id: 1, name: "Salsa", src: "salsa.mp3", offsets: [0, 35, 78, 118, 160], bpm: 112, base: [196.0, 220.0, 246.94, 261.63], wave: "square" },
  { id: 2, name: "Laura", src: "laura.mp3", offsets: [0, 24, 58, 96, 134], bpm: 100, base: [146.83, 174.61, 196.0, 220.0], wave: "triangle" }
];

const DAILY_OBJECTIVES = [
  { id: "work", label: "Completa 3 labores", target: 3, rewardMoney: 18000, rewardXP: 45 },
  { id: "sell", label: "Vende 5 productos", target: 5, rewardMoney: 15000, rewardXP: 45 },
  { id: "train", label: "Entrena en el gimnasio", target: 1, rewardMoney: 12000, rewardXP: 50 },
  { id: "flag", label: "Reclama la bandera del puente", target: 1, rewardMoney: 16000, rewardXP: 40 }
];

const SHORT_MISSIONS = [
  { id: "delivery", label: "Entrega rápida entre ciudades", destX: 36, destZ: -60, altX: -58, altZ: -60, rewardMoney: 22000, rewardXP: 35, emoji: "📦", dailyLimit: 3 },
  { id: "smuggle", label: "Contrabando por la balsa", destX: 0, destZ: 74, rewardMoney: 28000, rewardXP: 45, emoji: "🛶", dailyLimit: 3 },
  { id: "escort", label: "Escolta al puente central", destX: 0, destZ: 0, rewardMoney: 24000, rewardXP: 40, emoji: "🛡️", dailyLimit: 3 },
  { id: "fire", label: "Apagar un incendio (o llegar con balde)", destX: 47, destZ: -14.5, altX: -47, altZ: -14.5, rewardMoney: 26000, rewardXP: 45, emoji: "🧯", dailyLimit: 3 }
];

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDc-GmTkCoDAN57dlM4fnlFStB-Y-vjIfs",
  authDomain: "dosbanderas-7032c.firebaseapp.com",
  databaseURL: "https://dosbanderas-7032c-default-rtdb.firebaseio.com",
  projectId: "dosbanderas-7032c",
  storageBucket: "dosbanderas-7032c.firebasestorage.app",
  messagingSenderId: "979436708668",
  appId: "1:979436708668:web:14345802b3937b9c113439",
  measurementId: "G-D2MME8X1L9"
};
