// =========================================================================
// 1. AUDIO & HAPTIC
// =========================================================================
let isMuted = false;
const AudioSys = {
  ctx: null,
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
  },
  beep(freq, dur, type = 'sine', vol = 0.08) {
    if (isMuted || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = vol;
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + dur);
  },
  horn() {
    if (isMuted || !this.ctx) return;
    const now = this.ctx.currentTime;
    [420, 525].forEach(f => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    });
  },
  crash() {
    if (isMuted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.28);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }
};

function vibrate(pattern) {
  if (navigator.vibrate) navigator.vibrate(pattern);
}

// =========================================================================
// 2. BACKEND SUPABASE (REST API) + FALLBACK LOCALSTORAGE
// =========================================================================
const Backend = {
  isEnabled() {
    return (
      typeof SUPABASE_CONFIG !== 'undefined' &&
      SUPABASE_CONFIG.ENABLED &&
      SUPABASE_CONFIG.URL &&
      !SUPABASE_CONFIG.URL.includes('YOUR-PROJECT-ID') &&
      SUPABASE_CONFIG.ANON_KEY &&
      !SUPABASE_CONFIG.ANON_KEY.includes('YOUR-SUPABASE-ANON')
    );
  },
  headers() {
    return {
      'apikey': SUPABASE_CONFIG.ANON_KEY,
      'Authorization': 'Bearer ' + SUPABASE_CONFIG.ANON_KEY,
      'Content-Type': 'application/json'
    };
  },
  getLocal(routeId) {
    try { return JSON.parse(localStorage.getItem('gass_serang_lb_' + routeId)) || []; }
    catch (e) { return []; }
  },
  saveLocal(routeId, name, score) {
    const list = this.getLocal(routeId);
    list.push({
      player_name: name || 'Pengendara',
      score: Math.max(0, Math.round(score)),
      created_at: new Date().toISOString()
    });
    list.sort((a, b) => b.score - a.score);
    try { localStorage.setItem('gass_serang_lb_' + routeId, JSON.stringify(list.slice(0, 10))); }
    catch (e) {}
  },
  async saveScore(routeId, name, score, motorName) {
    const cleanName = (name || 'Pengendara').slice(0, 16);
    const cleanScore = Math.max(0, Math.round(score));
    this.saveLocal(routeId, cleanName, cleanScore);

    if (!this.isEnabled()) return { synced: false, msg: 'Tersimpan lokal (Supabase belum aktif)' };
    try {
      const res = await fetch(`${SUPABASE_CONFIG.URL}/rest/v1/${SUPABASE_CONFIG.TABLE}`, {
        method: 'POST',
        headers: { ...this.headers(), 'Prefer': 'return=minimal' },
        body: JSON.stringify({
          route_id: routeId,
          player_name: cleanName,
          score: cleanScore,
          motor_name: motorName || ''
        })
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return { synced: true, msg: 'Skor tersimpan ke Leaderboard Global Supabase' };
    } catch (e) {
      return { synced: false, msg: 'Offline — skor disimpan lokal' };
    }
  },
  async fetchLeaderboard(routeId) {
    if (!this.isEnabled()) return { rows: this.getLocal(routeId).slice(0, 5), online: false };
    try {
      const url = `${SUPABASE_CONFIG.URL}/rest/v1/${SUPABASE_CONFIG.TABLE}?route_id=eq.${encodeURIComponent(routeId)}&select=player_name,score,motor_name&order=score.desc&limit=5`;
      const res = await fetch(url, { headers: this.headers() });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      return { rows: data, online: true };
    } catch (e) {
      return { rows: this.getLocal(routeId).slice(0, 5), online: false };
    }
  }
};

// =========================================================================
// 3. GENERATOR TEKSTUR PROSEDURAL (CANVAS PBR)
// =========================================================================
function createAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1f2329';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const v = 22 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  ctx.fillStyle = 'rgba(8,10,14,0.38)';
  [70, 110, 195, 235, 285, 325, 410, 450].forEach(x => ctx.fillRect(x, 0, 18, 512));
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 55);
  return tex;
}

function createSidewalkTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9b8d7f';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#75685d';
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = (x + y) % 64 === 0 ? '#a89a8c' : '#968779';
      ctx.fillRect(x, y, 32, 32);
      ctx.strokeRect(x, y, 32, 32);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 95);
  return tex;
}

function createCurbTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(0, 64, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 160);
  return tex;
}

function createBuildingTexture(baseColor) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 16; y < 240; y += 36) {
    for (let x = 14; x < 242; x += 32) {
      ctx.fillStyle = Math.random() > 0.35 ? '#475569' : '#1e293b';
      ctx.fillRect(x, y, 20, 22);
      ctx.fillStyle = 'rgba(203,213,225,0.22)';
      ctx.fillRect(x + 2, y + 2, 16, 6);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createBannerTexture(title, subtitle, bg = '#b91c1c') {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 996, 228);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 74px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 512, 128);
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(subtitle, 512, 192);
  return new THREE.CanvasTexture(c);
}

function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.58)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function createSkyTexture(topHex, bottomHex) {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, topHex);
  g.addColorStop(1, bottomHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  return new THREE.CanvasTexture(c);
}

// =========================================================================
// 4. STATE & UI MENU
// =========================================================================
let selectedRoute = ROUTES[0];
let selectedMotor = MOTOR_LIST[0];
let camMode = 'third';
let gameRunning = false;
let isPaused = false;

const badgeMode = document.getElementById('lb-mode-badge');
if (Backend.isEnabled()) {
  badgeMode.textContent = 'ONLINE';
  badgeMode.classList.add('online');
}

const routeSelect = document.getElementById('route-select');
const motorGrid = document.getElementById('motor-grid');

ROUTES.forEach(r => {
  const opt = document.createElement('option');
  opt.value = r.id;
  opt.textContent = r.name;
  routeSelect.appendChild(opt);
});
routeSelect.addEventListener('change', () => {
  selectedRoute = ROUTES.find(r => r.id === routeSelect.value) || ROUTES[0];
  if (document.getElementById('lb-panel').style.display !== 'none') renderLeaderboard();
});

function renderMotors() {
  motorGrid.innerHTML = '';
  MOTOR_LIST.forEach(m => {
    const div = document.createElement('div');
    div.className = 'motor-item' + (m.id === selectedMotor.id ? ' selected' : '');
    const hex = '#' + m.color.toString(16).padStart(6, '0');
    div.innerHTML = `<span class="color-dot" style="background:${hex}"></span>
      <span><b>${m.name}</b><br><span style="color:#94a3b8;font-size:10px;">Top ${Math.round(m.maxSpeed * 3.6)} km/j</span></span>`;
    div.onclick = () => { selectedMotor = m; renderMotors(); };
    motorGrid.appendChild(div);
  });
}
renderMotors();

async function renderLeaderboard() {
  const el = document.getElementById('lb-list');
  document.getElementById('lb-title').textContent = 'Leaderboard — ' + selectedRoute.shortName;
  el.innerHTML = '<div style="color:#94a3b8;">Memuat skor...</div>';
  const { rows, online } = await Backend.fetchLeaderboard(selectedRoute.id);
  document.getElementById('lb-title').textContent =
    (online ? '🌐 Global — ' : '📱 Lokal — ') + selectedRoute.shortName;
  if (!rows.length) {
    el.innerHTML = '<div style="color:#94a3b8;">Belum ada skor tersimpan.</div>';
    return;
  }
  el.innerHTML = rows.map((item, i) =>
    `<div class="lb-row"><span>#${i + 1} ${item.player_name}</span><b>${Number(item.score).toLocaleString('id-ID')}</b></div>`
  ).join('');
}

document.getElementById('btn-show-lb').onclick = () => {
  const p = document.getElementById('lb-panel');
  const show = p.style.display === 'none';
  p.style.display = show ? 'block' : 'none';
  if (show) renderLeaderboard();
};

// =========================================================================
// 5. SETUP THREE.JS & LIGHTING (KONTRAS & KABUT TIPIS)
// =========================================================================
const container = document.getElementById('game-container');
const scene = new THREE.Scene();

const skyColor = 0xcbd5e1;
scene.background = new THREE.Color(skyColor);
scene.fog = new THREE.FogExp2(skyColor, 0.0032);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 240);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
container.appendChild(renderer.domElement);

const hemiLight = new THREE.HemisphereLight(0xcbd5e1, 0x1e293b, 0.55);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffedd5, 1.15);
sunLight.position.set(45, 70, 35);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 1024;
sunLight.shadow.mapSize.height = 1024;
sunLight.shadow.camera.near = 10;
sunLight.shadow.camera.far = 220;
sunLight.shadow.camera.left = -40;
sunLight.shadow.camera.right = 40;
sunLight.shadow.camera.top = 120;
sunLight.shadow.camera.bottom = -40;
scene.add(sunLight);

const contactShadowTex = createContactShadowTexture();
const asphaltTex = createAsphaltTexture();
const sidewalkTex = createSidewalkTexture();
const curbTex = createCurbTexture();
const buildingTextures = [
  createBuildingTexture('#9ca3af'),
  createBuildingTexture('#78716c'),
  createBuildingTexture('#94a3b8'),
  createBuildingTexture('#64748b')
];

let worldGroup = new THREE.Group();
scene.add(worldGroup);

// =========================================================================
// 6. GLTFLOADER (OPSIONAL: MODEL .GLB ASLI)
// =========================================================================
const gltfLoader = (typeof THREE.GLTFLoader === 'function') ? new THREE.GLTFLoader() : null;
const loadedTemplates = { playerBike: null, car: null, bus: null, npcBike: null };

function tryLoadGLBAssets() {
  if (!ASSET_CONFIG.USE_GLB_MODELS || !gltfLoader) return;
  Object.keys(ASSET_CONFIG.MODELS).forEach(key => {
    const url = ASSET_CONFIG.MODELS[key];
    gltfLoader.load(
      url,
      gltf => {
        loadedTemplates[key] = gltf.scene;
        if (key === 'playerBike') applyPlayerGLB();
      },
      undefined,
      () => { console.warn('[GLB Fallback] File belum ada:', url); }
    );
  });
}

// =========================================================================
// 7. MODEL MOTOR PEMAIN, TRAFFIC & PROPERTI KHAS SERANG
// =========================================================================
const player = new THREE.Group();
const bikeVisual = new THREE.Group();
player.add(bikeVisual);

const bikeBodyMat = new THREE.MeshStandardMaterial({ color: selectedMotor.color, roughness: 0.25, metalness: 0.45 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
const riderJacketMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
const backpackMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });
const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.15, metalness: 0.2 });

const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.5, 1.55), bikeBodyMat);
chassis.position.set(0, 0.6, 0.05); chassis.castShadow = true; bikeVisual.add(chassis);
const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.44), bikeBodyMat);
fairing.position.set(0, 0.9, -0.56); fairing.rotation.x = 0.22; bikeVisual.add(fairing);
const bar = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.07, 0.07), darkMat);
bar.position.set(0, 1.24, -0.48); bikeVisual.add(bar);
const tailLamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.06), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
tailLamp.position.set(0, 0.8, 0.84); bikeVisual.add(tailLamp);
const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.04), new THREE.MeshStandardMaterial({ color: 0x09090b }));
plate.position.set(0, 0.62, 0.85); bikeVisual.add(plate);

const wheelF = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.19, 14), darkMat);
wheelF.rotation.z = Math.PI / 2; wheelF.position.set(0, 0.31, -0.68); bikeVisual.add(wheelF);
const wheelB = wheelF.clone(); wheelB.position.set(0, 0.31, 0.68); bikeVisual.add(wheelB);

const riderTorso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.7, 0.34), riderJacketMat);
riderTorso.position.set(0, 1.32, 0.14); riderTorso.rotation.x = 0.16; riderTorso.castShadow = true; bikeVisual.add(riderTorso);
const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.52, 0.22), backpackMat);
backpack.position.set(0, 1.32, 0.34); backpack.rotation.x = 0.16; bikeVisual.add(backpack);
const riderHead = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 14), helmetMat);
riderHead.position.set(0, 1.88, 0.08); riderHead.castShadow = true; bikeVisual.add(riderHead);
const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.16), darkMat);
visor.position.set(0, 1.89, -0.09); bikeVisual.add(visor);

const playerShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(1.6, 2.7),
  new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, depthWrite: false })
);
playerShadow.rotation.x = -Math.PI / 2; playerShadow.position.y = 0.03; player.add(playerShadow);
scene.add(player);

function applyPlayerGLB() {
  if (!loadedTemplates.playerBike) return;
  bikeVisual.clear();
  bikeVisual.add(loadedTemplates.playerBike.clone());
}
tryLoadGLBAssets();

function addContactShadow(group, w, l) {
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 1.45, l * 1.25),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, depthWrite: false })
  );
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; group.add(sh);
}

function createTrafficVehicle(isBus, isBike, color) {
  const g = new THREE.Group();
  let w = 1.82, l = 4.0;
  if (isBus && loadedTemplates.bus) {
    w = 2.25; l = 7.6; g.add(loadedTemplates.bus.clone()); addContactShadow(g, w, l); return { mesh: g, w, l, brakeLightMat: null };
  }
  if (isBike && loadedTemplates.npcBike) {
    w = 0.72; l = 1.9; g.add(loadedTemplates.npcBike.clone()); addContactShadow(g, w, l); return { mesh: g, w, l, brakeLightMat: null };
  }
  if (!isBus && !isBike && loadedTemplates.car) {
    g.add(loadedTemplates.car.clone()); addContactShadow(g, w, l); return { mesh: g, w, l, brakeLightMat: null };
  }

  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.35 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.7 });
  const wMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x6b0f0f,
    emissive: 0x220000,
    emissiveIntensity: 0.3,
    roughness: 0.2
  });

  if (isBus) {
    w = 2.25; l = 7.5;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, l), bodyMat); base.position.y = 1.45; base.castShadow = true; g.add(base);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.32, l - 0.25), new THREE.MeshStandardMaterial({ color: 0xf8fafc })); roof.position.y = 2.66; g.add(roof);
    const win = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.74, l - 0.5), glassMat); win.position.y = 1.95; g.add(win);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.16, 0.08), brakeLightMat); tl.position.set(0, 0.85, l / 2 + 0.03); g.add(tl);
    [[-1, -2.2], [1, -2.2], [-1, 2.2], [1, 2.2]].forEach(([sx, lz]) => {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 12), wMat);
      wh.rotation.z = Math.PI / 2; wh.position.set(sx * (w / 2 - 0.05), 0.42, lz); g.add(wh);
    });
  } else if (isBike) {
    w = 0.72; l = 1.9;
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 1.5), bodyMat); b.position.y = 0.58; b.castShadow = true; g.add(b);
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.65, 0.32), new THREE.MeshStandardMaterial({ color: 0x334155 })); r.position.set(0, 1.15, 0.12); r.castShadow = true; g.add(r);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 10), new THREE.MeshStandardMaterial({ color: 0x1e293b })); hd.position.set(0, 1.66, 0.1); g.add(hd);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.06), brakeLightMat); tl.position.set(0, 0.74, 0.78); g.add(tl);
  } else {
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, l), bodyMat); lower.position.y = 0.66; lower.castShadow = true; g.add(lower);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w - 0.24, 0.56, l * 0.54), bodyMat); cabin.position.set(0, 1.28, 0.14); cabin.castShadow = true; g.add(cabin);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.18, 0.4, l * 0.48), glassMat); glass.position.set(0, 1.26, 0.14); g.add(glass);
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), brakeLightMat); tlL.position.set(-0.56, 0.72, l / 2 + 0.03); g.add(tlL);
    const tlR = tlL.clone(); tlR.position.x = 0.56; g.add(tlR);
    [[-1, -1.25], [1, -1.25], [-1, 1.25], [1, 1.25]].forEach(([sx, lz]) => {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12), wMat);
      wh.rotation.z = Math.PI / 2; wh.position.set(sx * (w / 2 - 0.04), 0.32, lz); g.add(wh);
    });
  }
  addContactShadow(g, w, l);
  return { mesh: g, w, l, brakeLightMat };
}

function createRoadSign(lines, x, z) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0f6b3e';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 38px sans-serif';
  ctx.textBaseline = 'middle';
  lines.forEach((text, i) => {
    ctx.fillText(text, 34, 58 + i * 68);
  });

  const tex = new THREE.CanvasTexture(canvas);
  const group = new THREE.Group();

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.4 });
  const poleL = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 6.2, 8), poleMat);
  poleL.position.set(-2.1, 3.1, 0);
  const poleR = poleL.clone();
  poleR.position.set(2.1, 3.1, 0);
  group.add(poleL, poleR);

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 2.1, 0.16),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 })
  );
  board.position.set(0, 5.4, 0.1);
  board.castShadow = true;
  group.add(board);

  group.position.set(x, 0, z);
  return group;
}

function createTree(x, z) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.5, 7), new THREE.MeshStandardMaterial({ color: 0x5c4033 }));
  trunk.position.y = 1.25; g.add(trunk);
  const leaves = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45), new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.92 }));
  leaves.position.y = 3.2; leaves.castShadow = true; g.add(leaves);
  g.position.set(x, 0, z);
  return g;
}

function createWarung(x, z) {
  const g = new THREE.Group();
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 3.2), new THREE.MeshStandardMaterial({ color: 0xea580c }));
  roof.position.y = 2.6; g.add(roof);
  const cart = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 2.3), new THREE.MeshStandardMaterial({ color: 0x92400e }));
  cart.position.y = 0.7; g.add(cart);
  const tarp = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 0.08), new THREE.MeshStandardMaterial({ color: 0xf97316 }));
  tarp.position.set(0, 1.9, 1.4); g.add(tarp);
  g.position.set(x, 0, z);
  return g;
}

function createArchBanner(z, title, sub, bg = '#b91c1c') {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.5 });
  const pL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 7.2, 0.32), poleMat);
  pL.position.set(-7.2, 3.6, z); g.add(pL);
  const pR = pL.clone(); pR.position.x = 7.2; g.add(pR);
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 2.4),
    new THREE.MeshBasicMaterial({ map: createBannerTexture(title, sub, bg), side: THREE.DoubleSide })
  );
  banner.position.set(0, 5.6, z); g.add(banner);
  return g;
}

// =========================================================================
// 8. KONTROL INPUT
// =========================================================================
const keys = { left: false, right: false, gas: false, brake: false };
window.addEventListener('keydown', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
  if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.gas = true;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.brake = true;
  if (e.code === 'KeyH') { AudioSys.horn(); showToast('TIN! TIN!', '#fde047'); }
  if (e.code === 'KeyV') toggleCamera();
});
window.addEventListener('keyup', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.gas = false;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.brake = false;
});

function
