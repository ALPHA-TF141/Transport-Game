// config.js — Tamil Nadu data: cities, road & rail network, vehicles, palette

// World is a stylised map of Tamil Nadu. Coordinates are in world pixels.
// y grows downward; "north" is up. Cities are placed at geographically
// plausible relative positions (Chennai NE, Kanyakumari S tip, Coimbatore W).

export const WORLD = { w: 10000, h: 14200 };

// Districts / cities. t = Tamil name, en = English.
export const CITIES = [
  { id: "chennai",    t: "சென்னை",       en: "Chennai",      x: 8132, y: 2156,  landmark: "marina",  rail: true,  fuel: true },
  { id: "vellore",    t: "வேலூர்",        en: "Vellore",      x: 6308, y: 2462,  landmark: "fort",   rail: true,  fuel: true },
  { id: "hosur",      t: "ஒசூர்",         en: "Hosur",        x: 4228, y: 2768,  landmark: "hill",   rail: false, fuel: true },
  { id: "salem",      t: "சேலம்",         en: "Salem",        x: 4740, y: 4712,  landmark: "steel",  rail: true,  fuel: true },
  { id: "coimbatore", t: "கோயம்புத்தூர்", en: "Coimbatore",   x: 2820, y: 5900,  landmark: "ooty",   rail: false, fuel: true },
  { id: "tiruppur",   t: "திருப்பூர்",     en: "Tiruppur",     x: 3460, y: 5720,  landmark: "textile",rail: false, fuel: true },
  { id: "erode",      t: "ஈரோடு",         en: "Erode",        x: 4052, y: 5288,  landmark: "turmeric",rail: true,  fuel: true },
  { id: "madurai",    t: "மதுரை",         en: "Madurai",      x: 4692, y: 8626,  landmark: "meenakshi",rail: true,  fuel: true },
  { id: "trichy",     t: "திருச்சி",       en: "Trichy",       x: 5620, y: 7078,  landmark: "rockfort",rail: false, fuel: true },
  { id: "thanjavur",  t: "தஞ்சாவூர்",      en: "Thanjavur",    x: 6324, y: 7096,  landmark: "bigtemple",rail: false, fuel: true },
  { id: "tirunelveli",t: "திருநெல்வேலி",   en: "Tirunelveli",  x: 4020, y: 11840, landmark: "temple",rail: true,  fuel: true },
  { id: "thoothukudi",t: "தூத்துக்குடி",    en: "Thoothukudi",  x: 4724, y: 11732, landmark: "port",   rail: false, fuel: true },
  { id: "rameswaram", t: "ராமேஸ்வரம்",     en: "Rameswaram",   x: 6612, y: 10796, landmark: "corridor",rail: false, fuel: true },
  { id: "kanyakumari",t: "கன்னியாகுமரி",   en: "Kanyakumari",  x: 3764, y: 12942, landmark: "seatip", rail: true,  fuel: true },
];

export const CITY_BY_ID = Object.fromEntries(CITIES.map((c) => [c.id, c]));

// Road network (edges between city ids) — used by truck & bus.
export const ROADS = [
  ["chennai", "vellore"],
  ["chennai", "hosur"],
  ["vellore", "salem"],
  ["hosur", "salem"],
  ["hosur", "coimbatore"],
  ["salem", "coimbatore"],
  ["salem", "erode"],
  ["coimbatore", "tiruppur"],
  ["tiruppur", "erode"],
  ["erode", "madurai"],
  ["madurai", "trichy"],
  ["trichy", "thanjavur"],
  ["trichy", "salem"],
  ["madurai", "tirunelveli"],
  ["tirunelveli", "thoothukudi"],
  ["tirunelveli", "kanyakumari"],
  ["kanyakumari", "thoothukudi"],
  ["thoothukudi", "rameswaram"],
  ["rameswaram", "madurai"],
];

// Iconic train route: Chennai → Kanyakumari (the famous Tamil Nadu express).
export const RAIL_LINE = [
  "chennai", "vellore", "salem", "erode", "madurai", "tirunelveli", "kanyakumari",
];

// Vehicle specifications. Speeds in world-px/sec; displayed km/h via SPEED_KMH.
export const SPEED_KMH = 0.42;

export const VEHICLES = {
  truck: {
    id: "truck",
    t: "லாரி",
    en: "GOODS TRUCK",
    desc: "மாநிலம் முழுவதும் சரக்கு ஏற்றும் கனரக லாரி. Heavy goods carrier.",
    platePrefix: "TN 01",
    color: "#1f6f3a",
    accent: "#f4c430",
    maxSpeed: 360,
    accel: 130,
    brake: 260,
    reverse: 110,
    turn: 1.7,          // rad/sec at full effect
    drag: 60,
    length: 96,
    width: 40,
    offRoadPenalty: 0.55, // max-speed multiplier on grass
    fuelUse: 1.0,
    kind: "road",
  },
  bus: {
    id: "bus",
    t: "பேருந்து",
    en: "TNSTC BUS",
    desc: "TNSTC / SETC பேருந்து — மக்களை நகரங்களுக்கிடையே அழைத்துச் செல்லும். State bus.",
    platePrefix: "TN 29",
    color: "#b5212b",
    accent: "#f4f4f4",
    maxSpeed: 340,
    accel: 165,
    brake: 300,
    reverse: 130,
    turn: 2.2,
    drag: 70,
    length: 84,
    width: 34,
    offRoadPenalty: 0.5,
    fuelUse: 0.85,
    kind: "road",
  },
  train: {
    id: "train",
    t: "ரயில்",
    en: "EXPRESS TRAIN",
    desc: "சென்னை → கன்னியாகுமரி அதிவேக ரயில். Runs only on the track.",
    platePrefix: "TN RLY",
    color: "#15489c",
    accent: "#f4c430",
    maxSpeed: 560,
    accel: 95,
    brake: 220,
    reverse: 160,
    turn: 0, // locked to rails
    drag: 30,
    length: 64,    // per carriage; multiple carriages drawn
    width: 34,
    carriages: 6,
    offRoadPenalty: 1,
    fuelUse: 0.6,
    kind: "rail",
  },
};

// Tamil Nadu cultural palette
export const PALETTE = {
  land: "#7cae54",
  landDark: "#6b9c47",
  field: "#c9c24b",
  field2: "#a7b84a",
  hill: "#8a6b3f",
  hillDark: "#6f5430",
  water: "#2f8fc4",
  waterDeep: "#1f6fa3",
  road: "#3a3f47",
  roadLine: "#f4d03f",
  rail: "#5a4632",
  sand: "#e6d7a8",
  tree: "#2f7d32",
  trunk: "#6b4a2b",
};
