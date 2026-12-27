// =========================================================================
// KONFIGURASI UTAMA — GASs Serang
// =========================================================================

// 1. BACKEND SUPABASE (Leaderboard Global)
// Isi URL & ANON_KEY dari Supabase Dashboard > Project Settings > API
// lalu ubah ENABLED menjadi true. Selama false, game otomatis pakai localStorage.
const SUPABASE_CONFIG = {
  ENABLED: true,
  URL: 'https://hbulovixtckmjszhqkpf.supabase.co',
  ANON_KEY: 'sb_publishable_LfzoRJjhek32-qYc8S_WFg_kNnW5tWg',
  TABLE: 'leaderboard'
};

// 2. ASET 3D (.glb)
// Model bus yang sudah tersedia diaktifkan; model lain tetap fallback prosedural
// sampai file GLB resminya ditambahkan ke folder assets/.
const ASSET_CONFIG = {
  USE_GLB_MODELS: true,
  MODELS: {
    playerBike: null,
    car: null,
    bus: 'assets/bus.glb',
    npcBike: null
  }
};

// 3. ATURAN SKOR
const SCORE_CONFIG = {
  START_SCORE: 12000,
  TIME_PENALTY_PER_SEC: 30,
  CRASH_PENALTY: 250,
  RED_LIGHT_PENALTY: 500,
  SIDEWALK_PENALTY_SEC: 120,
  NEAR_MISS_BONUS: 60,
  ITEM_BONUS: 150
};

// 4. DAFTAR RUTE (Default: Kab. Serang)
const ROUTES = [
  {
    id: 'serang_teras_bendung',
    name: 'Kab. Serang — Teras Bendung, Lebak Wangi',
    shortName: 'TERAS BENDUNG - LEBAK WANGI',
    startLabel: 'Teras Bendung',
    endLabel: 'Lebak Wangi',
    startBanner: 'START TERAS BENDUNG',
    startSub: 'GASs SERANG — JALAN DESA',
    finishBanner: 'FINISH LEBAK WANGI',
    length: 1050,
    skyTop: '#79b9e8',
    skyBottom: '#dcebd2',
    fogColor: 0xc7d9c1,
    environmentType: 'rural',
    hasTollRoad: false,
    hasWarung: true,
    redLightPositions: [360, 760],
    trafficCount: 38
  },
  {
    id: 'serang_ciruas_cikande',
    name: 'Kab. Serang — Jl. Raya Serang (Ciruas–Cikande)',
    shortName: 'JL. RAYA SERANG - KAB. SERANG',
    startLabel: 'Ciruas',
    endLabel: 'Cikande',
    startBanner: 'START CIRUAS',
    startSub: 'GASs SERANG — TEROBOS MACET!',
    finishBanner: 'FINISH CIKANDE',
    length: 1450,
    skyTop: '#d18a68',
    skyBottom: '#e8c7a8',
    fogColor: 0xb9a89e,
    hasTollRoad: false,
    hasWarung: true,
    redLightPositions: [340, 740, 1120],
    trafficCount: 68
  },
  {
    id: 'serang_kragilan_modern',
    name: 'Kab. Serang — Kragilan–Kawasan Modern',
    shortName: 'KRAGILAN - MODERN CIKANDE',
    startLabel: 'Kragilan',
    endLabel: 'Modern Cikande',
    startBanner: 'START KRAGILAN',
    startSub: 'JALUR INDUSTRI KAB. SERANG',
    finishBanner: 'FINISH MODERN',
    length: 1380,
    skyTop: '#4f86c6',
    skyBottom: '#e5e7eb',
    fogColor: 0xd1d5db,
    hasTollRoad: true,
    hasWarung: true,
    redLightPositions: [360, 780, 1150],
    trafficCount: 72
  },
  {
    id: 'serang_kramatwatu_anyer',
    name: 'Kab. Serang — Kramatwatu–Anyer',
    shortName: 'KRAMATWATU - ANYER',
    startLabel: 'Kramatwatu',
    endLabel: 'Anyer',
    startBanner: 'START KRAMATWATU',
    startSub: 'MENUJU PANTAI ANYER!',
    finishBanner: 'FINISH ANYER',
    length: 1550,
    skyTop: '#38bdf8',
    skyBottom: '#e0f2fe',
    fogColor: 0xdbeafe,
    hasTollRoad: false,
    hasWarung: true,
    redLightPositions: [390, 840, 1260],
    trafficCount: 62
  },
  {
    id: 'jakarta_tb_simatupang',
    name: 'Jakarta — TB Simatupang (Bonus)',
    shortName: 'TB SIMATUPANG - JAKARTA',
    startLabel: 'Lebak Bulus',
    endLabel: 'Pasar Rebo',
    startBanner: 'START LEBAK BULUS',
    startSub: 'TEROBOS MACET TB SIMATUPANG',
    finishBanner: 'FINISH PASAR REBO',
    length: 1450,
    skyTop: '#5b8ec9',
    skyBottom: '#d8dee9',
    fogColor: 0xcbd5e1,
    hasTollRoad: true,
    hasWarung: true,
    redLightPositions: [360, 760, 1140],
    trafficCount: 46
  }
];

// 5. DAFTAR MOTOR
const MOTOR_LIST = [
  { id: 0, name: 'Matic 110 Putih', color: 0xf8fafc, maxSpeed: 28, agility: 10.5 },
  { id: 1, name: 'Matic 125 Hitam', color: 0x1e293b, maxSpeed: 30, agility: 10.0 },
  { id: 2, name: 'Matic 150 Merah', color: 0xdc2626, maxSpeed: 32, agility: 10.2 },
  { id: 3, name: 'Matic Maxi Biru', color: 0x2563eb, maxSpeed: 34, agility: 9.0 },
  { id: 4, name: 'Bebek Sport Hijau', color: 0x059669, maxSpeed: 31, agility: 11.2 },
  { id: 5, name: 'Sport 150 Kuning', color: 0xd97706, maxSpeed: 36, agility: 9.6 },
  { id: 6, name: 'Skuter Retro Krem', color: 0xfde68a, maxSpeed: 27, agility: 11.0 },
  { id: 7, name: 'Trail Oranye', color: 0xea580c, maxSpeed: 30, agility: 11.5 },
  { id: 8, name: 'Matic 160 Abu', color: 0x64748b, maxSpeed: 35, agility: 9.5 },
  { id: 9, name: 'Sport 250 Ungu', color: 0x7c3aed, maxSpeed: 39, agility: 9.2 }
];

const TRAFFIC_CONFIG = {
  ROAD_WIDTH: 12.6,
  LANES: [-4.4, -1.5, 1.5, 4.4],
  SIDEWALK_LIMIT: 5.8
};
