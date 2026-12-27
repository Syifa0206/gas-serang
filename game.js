// =========================================================================
// 1. AUDIO & HAPTIC
// =========================================================================
let isMuted = false;
const AudioSys = {
  ctx: null,
  engine: null,
  ambience: null,
  init() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    if (this.ctx && !this.engine) this.startEngine();
    if (this.ctx && !this.ambience) this.startAmbience();
  },
  startEngine() {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth'; sub.type = 'triangle';
    osc.frequency.value = 72; sub.frequency.value = 36;
    filter.type = 'lowpass'; filter.frequency.value = 260;
    gain.gain.value = 0.0001;
    osc.connect(filter); sub.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
    osc.start(); sub.start();
    this.engine = { osc, sub, filter, gain };
  },
  startAmbience() {
    const ctx = this.ctx;
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * 0.22;
    const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 520;
    const gain = ctx.createGain(); gain.gain.value = 0.018;
    src.connect(filter); filter.connect(gain); gain.connect(ctx.destination); src.start();
    this.ambience = { src, filter, gain };
  },
  updateEngine(speed, running) {
    if (!this.ctx || !this.engine) return;
    const e = this.engine;
    const throttle = running ? 1 : 0;
    const rpm = 48 + Math.max(0, speed) * 7.2;
    e.osc.frequency.setTargetAtTime(rpm, this.ctx.currentTime, 0.08);
    e.sub.frequency.setTargetAtTime(rpm * 0.48, this.ctx.currentTime, 0.08);
    e.filter.frequency.setTargetAtTime(180 + rpm * 2.1, this.ctx.currentTime, 0.12);
    e.gain.gain.setTargetAtTime(isMuted ? 0.0001 : (running ? 0.035 : 0.0001), this.ctx.currentTime, 0.16);
    if (this.ambience) this.ambience.gain.gain.setTargetAtTime(isMuted ? 0.0001 : 0.018, this.ctx.currentTime, 0.2);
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

const UMKM_BANNERS = [
  { title: 'JAYA ABADI', sub: 'Asbes Gelombang & Bahan Bangunan', bg: '#0f766e' },
  { title: 'KOPI CIRUAS', sub: 'Racikan Sore — Serang', bg: '#7c2d12' },
  { title: 'WARUNG TEGAL SERANG', sub: 'Makan Siang Cepat & Hemat', bg: '#b91c1c' },
  { title: 'BENGKEL CIKANDE', sub: 'Servis CVT & Ban Tubeless', bg: '#1d4ed8' }
];

function attachUmkmRearBanner(group, busLength, index = 0) {
  const item = UMKM_BANNERS[index % UMKM_BANNERS.length];
  const tex = createBannerTexture(item.title, item.sub, item.bg);
  const panel = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.5),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  );
  panel.position.set(0, 1.55, busLength / 2 + 0.08);
  group.add(panel);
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
  el.replaceChildren();
  if (!rows.length) {
    const empty = document.createElement('div');
    empty.style.color = '#94a3b8';
    empty.textContent = 'Belum ada skor tersimpan.';
    el.appendChild(empty);
    return;
  }
  rows.forEach((item, i) => {
    const row = document.createElement('div');
    row.className = 'lb-row';
    const player = document.createElement('span');
    player.textContent = `#${i + 1} ${String(item.player_name || 'Pengendara').slice(0, 24)}`;
    const points = document.createElement('b');
    const numericScore = Number(item.score);
    points.textContent = (Number.isFinite(numericScore) ? Math.max(0, Math.round(numericScore)) : 0).toLocaleString('id-ID');
    row.append(player, points);
    el.appendChild(row);
  });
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

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 280);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
container.appendChild(renderer.domElement);

const hemiLight = new THREE.HemisphereLight(0xe6f4ff, 0x435b35, 0.82);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff1d6, 1.65);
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

const qualitySelect = document.getElementById('quality-select');
const QUALITY_PRESETS = {
  low: { pixelRatio: 0.85, shadows: false },
  medium: { pixelRatio: 1.15, shadows: true },
  high: { pixelRatio: 1.5, shadows: true }
};
function applyGraphicsQuality(choice, persist = false) {
  const isSmallDevice = window.matchMedia('(max-width: 700px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  const selected = choice === 'auto' ? (isSmallDevice ? 'low' : 'medium') : choice;
  const preset = QUALITY_PRESETS[selected] || QUALITY_PRESETS.medium;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
  renderer.shadowMap.enabled = preset.shadows;
  sunLight.castShadow = preset.shadows;
  if (qualitySelect && qualitySelect.value !== choice) qualitySelect.value = choice;
  if (persist) {
    try { localStorage.setItem('gass_serang_graphics', choice); } catch (_) {}
  }
}
let savedGraphics = 'auto';
try { savedGraphics = localStorage.getItem('gass_serang_graphics') || 'auto'; } catch (_) {}
if (!['auto', 'low', 'medium', 'high'].includes(savedGraphics)) savedGraphics = 'auto';
if (qualitySelect) {
  qualitySelect.value = savedGraphics;
  qualitySelect.addEventListener('change', () => applyGraphicsQuality(qualitySelect.value, true));
}
applyGraphicsQuality(savedGraphics);
let adaptiveFrameCount = 0;
let adaptiveWindowStart = performance.now();
let adaptivePixelRatio = Math.min(window.devicePixelRatio || 1, savedGraphics === 'auto' && /Android|iPhone|iPad/i.test(navigator.userAgent) ? 0.85 : 1.15);
let adaptiveCooldownUntil = 0;
function updateAdaptiveGraphics(now) {
  if (savedGraphics !== 'auto') return;
  if (now < adaptiveCooldownUntil) { adaptiveFrameCount = 0; adaptiveWindowStart = now; return; }
  adaptiveFrameCount++;
  const elapsed = now - adaptiveWindowStart;
  if (elapsed < 5000) return;
  const fps = adaptiveFrameCount * 1000 / elapsed;
  const isSmallDevice = window.matchMedia('(max-width: 700px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
  const minRatio = isSmallDevice ? 0.65 : 0.8;
  const maxRatio = Math.min(window.devicePixelRatio || 1, isSmallDevice ? 1.0 : 1.5);
  let nextRatio = adaptivePixelRatio;
  if (fps < 42) nextRatio = Math.max(minRatio, adaptivePixelRatio - 0.1);
  else if (fps > 56) nextRatio = Math.min(maxRatio, adaptivePixelRatio + 0.05);
  if (Math.abs(nextRatio - adaptivePixelRatio) >= 0.04) {
    adaptivePixelRatio = nextRatio;
    renderer.setPixelRatio(adaptivePixelRatio);
    adaptiveCooldownUntil = now + 3000;
  }
  adaptiveFrameCount = 0;
  adaptiveWindowStart = now;
}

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
// 6. GLTFLOADER + SANITIZER (ANTI DINDING RAKSASA)
// =========================================================================
const gltfLoader = (typeof THREE.GLTFLoader === 'function') ? new THREE.GLTFLoader() : null;
const loadedTemplates = { playerBike: null, car: null, bus: null, npcBike: null };

const GLB_SPECS = {
  playerBike: { targetLength: 1.95, maxHeight: 2.1, maxWidth: 1.2 },
  npcBike:    { targetLength: 1.90, maxHeight: 2.0, maxWidth: 1.1 },
  car:        { targetLength: 4.10, maxHeight: 2.3, maxWidth: 2.2 },
  bus:        { targetLength: 7.60, maxHeight: 3.8, maxWidth: 2.75 }
};

function sanitizeGLBModel(rawScene, spec) {
  if (!rawScene || !spec) return null;
  const model = rawScene.clone(true);
  const root = new THREE.Group();

  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);

  const longest = Math.max(size.x || 0, size.y || 0, size.z || 0);
  if (!Number.isFinite(longest) || longest <= 0.0001) return null;

  model.scale.multiplyScalar(spec.targetLength / longest);

  box.setFromObject(model);
  box.getSize(size);
  if (size.y > spec.maxHeight || size.x > spec.maxWidth) {
    const clampFactor = Math.min(
      spec.maxHeight / (size.y || spec.maxHeight),
      spec.maxWidth / (size.x || spec.maxWidth)
    );
    model.scale.multiplyScalar(clampFactor);
    box.setFromObject(model);
    box.getSize(size);
  }

  if (size.z > spec.targetLength * 2.2 || size.x > spec.maxWidth * 1.8) {
    return null;
  }

  const center = new THREE.Vector3();
  box.getCenter(center);
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= box.min.y;

  model.traverse(child => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      child.frustumCulled = false;
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach(m => {
          if (m && m.color && m.color.getHex() === 0x000000) {
            m.color.setHex(0x888888);
          }
          if (m) m.needsUpdate = true;
        });
      }
    }
  });

  root.add(model);
  return root;
}

function tryLoadGLBAssets() {
  if (!ASSET_CONFIG || !ASSET_CONFIG.USE_GLB_MODELS || !gltfLoader) return;
  Object.keys(ASSET_CONFIG.MODELS).forEach(key => {
    const url = ASSET_CONFIG.MODELS[key];
    const spec = GLB_SPECS[key];
    if (!url || !spec) return;
    gltfLoader.load(
      url,
      gltf => {
        const clean = sanitizeGLBModel(gltf.scene, spec);
        if (!clean) {
          console.warn('[GLB Rejected] Dimensi tidak wajar, pakai fallback:', url);
          loadedTemplates[key] = null;
          return;
        }
        loadedTemplates[key] = clean;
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
  bikeVisual.add(loadedTemplates.playerBike.clone(true));
}
tryLoadGLBAssets();

function addContactShadow(group, w, l) {
  const sh = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 1.45, l * 1.25),
    new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, depthWrite: false })
  );
  sh.rotation.x = -Math.PI / 2; sh.position.y = 0.03; group.add(sh);
}

function createTrafficVehicle(isBus, isBike, color, index = 0) {
  const g = new THREE.Group();
  let w = 1.82, l = 4.0;

  if (isBus && loadedTemplates.bus) {
    w = 2.25; l = 7.5;
    g.add(loadedTemplates.bus.clone(true));
    attachUmkmRearBanner(g, l, index);
    addContactShadow(g, w, l);
    return { mesh: g, w, l, brakeLightMat: null };
  }
  if (isBike && loadedTemplates.npcBike) {
    w = 0.72; l = 1.9;
    g.add(loadedTemplates.npcBike.clone(true));
    addContactShadow(g, w, l);
    return { mesh: g, w, l, brakeLightMat: null };
  }
  if (!isBus && !isBike && loadedTemplates.car) {
    g.add(loadedTemplates.car.clone(true));
    addContactShadow(g, w, l);
    return { mesh: g, w, l, brakeLightMat: null };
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
    attachUmkmRearBanner(g, l, index);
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

function createStreetLight(x, z, side = -1) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x3f4852, metalness: 0.72, roughness: 0.34 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.12, 6.8, 10), metal);
  pole.position.y = 3.4; g.add(pole);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.55, 8), metal);
  arm.rotation.z = Math.PI / 2; arm.position.set(side * 0.68, 6.65, 0); g.add(arm);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.22), new THREE.MeshStandardMaterial({
    color: 0xfff7df, emissive: 0xffd28a, emissiveIntensity: 0.28, roughness: 0.3
  }));
  lamp.position.set(side * 1.38, 6.56, 0); g.add(lamp);
  g.position.set(x, 0, z); return g;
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
  const bark = new THREE.MeshStandardMaterial({ color: 0x62452f, roughness: 1 });
  const foliage = new THREE.MeshStandardMaterial({ color: 0x285b2d, roughness: 0.96 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.23, 3.1, 9), bark);
  trunk.position.y = 1.55; trunk.castShadow = true; g.add(trunk);
  [[0,3.2,0,1.35],[-0.72,3.05,0.12,0.95],[0.68,3.45,-0.12,1.05],[0.1,4.0,0.05,0.9]].forEach(([px,py,pz,r]) => {
    const crown = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), foliage);
    crown.position.set(px, py, pz); crown.scale.y = 0.82; crown.castShadow = true; g.add(crown);
  });
  g.position.set(x, 0, z);
  return g;
}

function createRicePaddy(x, z, width = 15, length = 22) {
  const g = new THREE.Group();
  const soil = new THREE.Mesh(new THREE.PlaneGeometry(width, length), new THREE.MeshStandardMaterial({ color: 0x806b3d, roughness: 1 }));
  soil.rotation.x = -Math.PI / 2; soil.position.y = -0.035; g.add(soil);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.8, length - 0.8), new THREE.MeshStandardMaterial({ color: 0x6f9c83, roughness: 0.22, metalness: 0.12, transparent: true, opacity: 0.72 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.005; g.add(water);
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x638044, roughness: 1 });
  [-1,1].forEach(side => {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.55,0.22,length), ridgeMat);
    ridge.position.set(side * (width/2 - 0.15),0.08,0); g.add(ridge);
  });
  const cropMat = new THREE.MeshStandardMaterial({ color: 0x8cae4d, roughness: 1 });
  for(let i=0;i<22;i++){
    const crop = new THREE.Mesh(new THREE.ConeGeometry(0.055,0.48,4),cropMat);
    crop.position.set((Math.random()-0.5)*(width-1.5),0.24,(Math.random()-0.5)*(length-1.5));
    g.add(crop);
  }
  g.position.set(x,0,z); return g;
}

function createVillageHouse(x, z, seed = 0) {
  const g = new THREE.Group();
  const wallColors = [0xd8c8a8,0xc9d0c4,0xe4d9c5,0xb9c4b4];
  const wallMat = new THREE.MeshStandardMaterial({color:wallColors[seed % wallColors.length],roughness:0.94});
  const roofMat = new THREE.MeshStandardMaterial({color:seed%2?0x76513b:0x8a5140,roughness:0.9});
  const walls = new THREE.Mesh(new THREE.BoxGeometry(5.2,2.65,4.5),wallMat);
  walls.position.y=1.35; walls.castShadow=true; walls.receiveShadow=true; g.add(walls);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.9,1.65,4),roofMat);
  roof.rotation.y=Math.PI/4; roof.position.y=3.45; roof.scale.z=0.82; roof.castShadow=true; g.add(roof);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9,1.8,0.08),new THREE.MeshStandardMaterial({color:0x60452f,roughness:0.8}));
  door.position.set(0,0.92,2.29); g.add(door);
  const windowMat = new THREE.MeshStandardMaterial({color:0x34505a,roughness:0.35,metalness:0.15});
  [-1.55,1.55].forEach(px=>{const win=new THREE.Mesh(new THREE.BoxGeometry(0.85,0.75,0.08),windowMat);win.position.set(px,1.75,2.3);g.add(win);});
  g.position.set(x,0,z); return g;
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
function releaseAllControls() {
  Object.keys(keys).forEach(key => { keys[key] = false; });
  document.querySelectorAll('.dpad-btn.active, .round-action.active').forEach(el => el.classList.remove('active'));
}
window.addEventListener('keydown', e => {
  const controlKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'];
  if (gameRunning && controlKeys.includes(e.code)) e.preventDefault();
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = true;
  if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.gas = true;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.brake = true;
  if (!e.repeat && e.code === 'KeyH') { AudioSys.init(); AudioSys.horn(); showToast('TIN! TIN!', '#fde047'); }
  if (!e.repeat && e.code === 'KeyV') toggleCamera();
  if (!e.repeat && e.code === 'Escape' && gameRunning && !isPaused) document.getElementById('btn-pause').click();
});
window.addEventListener('keyup', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.right = false;
  if (e.code === 'ArrowUp' || e.code === 'KeyW') keys.gas = false;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') keys.brake = false;
});
window.addEventListener('blur', releaseAllControls);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    releaseAllControls();
    if (gameRunning && !isPaused) document.getElementById('btn-pause').click();
  }
});

function bindTouch(id, prop) {
  const el = document.getElementById(id);
  if (!el) return;
  const on = e => {
    if (e.cancelable) e.preventDefault();
    if (!gameRunning || isPaused) return;
    keys[prop] = true;
    el.classList.add('active');
    if (el.setPointerCapture && e.pointerId !== undefined) {
      try { el.setPointerCapture(e.pointerId); } catch (_) {}
    }
  };
  const off = e => {
    if (e && e.cancelable) e.preventDefault();
    keys[prop] = false;
    el.classList.remove('active');
  };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('lostpointercapture', off);
  el.addEventListener('contextmenu', e => e.preventDefault());
}
bindTouch('btn-left', 'left');
bindTouch('btn-right', 'right');
bindTouch('btn-gas', 'gas');
bindTouch('btn-brake', 'brake');
bindTouch('btn-brake-d', 'brake');

document.getElementById('btn-horn').onclick = () => {
  AudioSys.init(); AudioSys.horn(); showToast('TIN! TIN!', '#fde047');
};
document.getElementById('btn-mute').onclick = () => {
  isMuted = !isMuted;
  AudioSys.updateEngine(speed, gameRunning && !isPaused);
  document.getElementById('btn-mute').textContent = isMuted ? '🔇' : '🔊';
};
document.getElementById('btn-pause').onclick = () => {
  if (!gameRunning) return;
  isPaused = true;
  AudioSys.updateEngine(0, false);
  document.getElementById('pause-screen').style.display = 'flex';
};
document.getElementById('btn-resume').onclick = () => {
  isPaused = false;
  AudioSys.updateEngine(speed, true);
  document.getElementById('pause-screen').style.display = 'none';
};
document.getElementById('btn-pause-menu').onclick = () => {
  isPaused = false; gameRunning = false;
  document.getElementById('pause-screen').style.display = 'none';
  document.getElementById('hud').style.display = 'none';
  document.getElementById('menu-screen').style.display = 'flex';
};

function toggleCamera() { camMode = camMode === 'third' ? 'first' : 'third'; }
document.getElementById('btn-cam').onclick = toggleCamera;

// =========================================================================
// 9. DUNIA & GAMEPLAY
// =========================================================================
let traffic = [], items = [], redLights = [], particles = [];
let score = SCORE_CONFIG.START_SCORE;
let speed = 13;
let lateralVel = 0;
let steerSmooth = 0;
let shakeIntensity = 0;
let distance = 0;
let runTime = 0;
let stats = { nearmiss: 0, crash: 0, redlight: 0, item: 0 };
let toastTimer = null;
let crashCooldown = 0;
let sidewalkWarnTimer = 0;
const flashEl = document.getElementById('crash-flash');

function showToast(text, color = '#34d399') {
  const t = document.getElementById('event-toast');
  t.textContent = text; t.style.background = color; t.style.color = '#0f172a';
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 950);
}

function formatTimer(sec) {
  const m = Math.floor(sec / 60).toString().padStart(2, '0');
  const s = Math.floor(sec % 60).toString().padStart(2, '0');
  const d = Math.floor((sec % 1) * 10);
  return `${m}:${s},${d}`;
}

function spawnSparks(pos) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  for (let i = 0; i < 12; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), mat);
    p.position.copy(pos); p.position.y += 0.8; worldGroup.add(p);
    particles.push({
      mesh: p,
      vx: (Math.random() - 0.5) * 10, vy: 2 + Math.random() * 5, vz: (Math.random() - 0.5) * 8,
      life: 0.45 + Math.random() * 0.25
    });
  }
}

function triggerCrashFeedback(carX) {
  shakeIntensity = 0.65;
  vibrate([120, 40, 80]);
  AudioSys.crash();
  flashEl.style.opacity = '1';
  setTimeout(() => { flashEl.style.opacity = '0'; }, 140);
  lateralVel = (player.position.x >= carX ? 1 : -1) * 8.5;
  spawnSparks(player.position);
}

function buildWorld(route) {
  scene.remove(worldGroup);
  worldGroup = new THREE.Group();
  scene.add(worldGroup);
  traffic = []; items = []; redLights = []; particles = [];

  const fogHex = route.fogColor || skyColor;
  scene.background = new THREE.Color(fogHex);
  scene.fog = new THREE.Fog(fogHex, 65, 250);
  bikeBodyMat.color.setHex(selectedMotor.color);

  const totalLen = route.length + 180;
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(TRAFFIC_CONFIG.ROAD_WIDTH, totalLen),
    new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.88 })
  );
  road.rotation.x = -Math.PI / 2;
  road.position.z = -totalLen / 2 + 40;
  road.receiveShadow = true;
  worldGroup.add(road);

  const swMat = new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.9 });
  const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.8 });
  [-1, 1].forEach(side => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(6, 0.34, totalLen), swMat);
    sw.position.set(side * (TRAFFIC_CONFIG.ROAD_WIDTH / 2 + 3), 0.17, -totalLen / 2 + 40);
    sw.receiveShadow = true;
    worldGroup.add(sw);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, totalLen), curbMat);
    curb.position.set(side * (TRAFFIC_CONFIG.ROAD_WIDTH / 2 + 0.14), 0.18, -totalLen / 2 + 40);
    worldGroup.add(curb);
  });

  const dashMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  for (let z = 25; z > -route.length; z -= 8.5) {
    [-2.95, 0, 2.95].forEach(x => {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 3.2), dashMat);
      dash.rotation.x = -Math.PI / 2; dash.position.set(x, 0.02, z); worldGroup.add(dash);
    });
  }

  worldGroup.add(createArchBanner(-26, route.startBanner, route.startSub, '#b91c1c'));
  worldGroup.add(createArchBanner(-route.length, route.finishBanner, 'GASs SERANG — SELAMAT SAMPAI', '#0f766e'));

  worldGroup.add(createRoadSign(['↑  CIRUAS / CIKANDE', '←  KOTA SERANG'], -5.8, -120));
  if (route.length > 360) {
    worldGroup.add(createRoadSign(['↑  KRAGILAN / MODERN', '→  PONTANG'], 5.8, -320));
  }
  if (route.length > 560) {
    worldGroup.add(createRoadSign(['↑  CIKANDE', '←  TOL SERANG TIMUR'], -5.8, -520));
  }

  if (route.hasTollRoad) {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(10, 1.1, totalLen), new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 }));
    deck.position.set(13.5, 9.2, -totalLen / 2 + 40); worldGroup.add(deck);
    const fence = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.5, totalLen), new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.7 }));
    fence.position.set(8.2, 0.95, -totalLen / 2 + 40); worldGroup.add(fence);
    for (let z = 10; z > -route.length; z -= 36) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 9.2, 1.8), new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.95 }));
      pillar.position.set(12.2, 4.6, z); worldGroup.add(pillar);
    }
  }

  if (route.environmentType === 'rural') {
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x72904c, roughness: 1 });
    [-1,1].forEach(side => {
      const verge = new THREE.Mesh(new THREE.PlaneGeometry(17,totalLen),grassMat);
      verge.rotation.x=-Math.PI/2;
      verge.position.set(side*15.8,-0.025,-totalLen/2+40);
      verge.receiveShadow=true; worldGroup.add(verge);
    });
    for(let z=4;z>-route.length;z-=48){
      [-1,1].forEach((side,index)=>{
        worldGroup.add(createRicePaddy(side*25,z,17,39));
        if(Math.random()<0.72) worldGroup.add(createTree(side*(9.5+Math.random()*3),z-10));
        if(Math.random()<0.42) worldGroup.add(createVillageHouse(side*(15+Math.random()*5),z-20,Math.floor(Math.random()*8)));
        if(Math.random()<0.2) worldGroup.add(createWarung(side*10.5,z-3));
      });
    }
  }

  for (let z = 10; z > -route.length; z -= 26) {
    [-1, 1].forEach(side => {
      if (side === 1 && route.hasTollRoad && Math.random() < 0.65) return;
      const h = 10 + Math.random() * 24;
      const w = 9 + Math.random() * 6;
      const tex = buildingTextures[Math.floor(Math.random() * buildingTextures.length)];
      const building = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, 15 + Math.random() * 6),
        new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })
      );
      building.position.set(side * (16 + Math.random() * 4), h / 2, z);
      worldGroup.add(building);

      // Vegetasi berada di luar bahu jalan, pada sisi yang sama dengan bangunan.
      if (Math.random() < 0.62) {
        worldGroup.add(createTree(side * (8.2 + Math.random() * 1.2), z + 8));
      }
      if (route.hasWarung && Math.random() < 0.11) {
        worldGroup.add(createWarung(side * 8.4, z - 5));
      }
      if (z % 52 === 10 && side === -1) {
        worldGroup.add(createStreetLight(-7.2, z - 6, -1));
      }
      if (Math.random() < 0.06) {
        const billboard = createRoadSign(
          [Math.random() < 0.5 ? 'TOKO / WARUNG' : 'BENGKEL MOTOR', 'KABUPATEN SERANG'],
          side * 8.0, z - 10
        );
        billboard.scale.setScalar(0.55);
        worldGroup.add(billboard);
      }
    });
  }

  route.redLightPositions.forEach((pos, idx) => {
    const z = -pos;
    const gate = new THREE.Group();

    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5 });
    const poleL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 5.4, 0.36), poleMat);
    poleL.position.set(-7.0, 2.7, z);
    poleL.castShadow = true;
    const poleR = poleL.clone();
    poleR.position.set(7.0, 2.7, z);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.32, 0.32), poleMat);
    arm.position.set(0, 5.1, z);
    gate.add(poleL, poleR, arm);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.15, 0.55),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
    );
    box.position.set(0, 4.9, z);
    gate.add(box);

    const redMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const yellowMat = new THREE.MeshBasicMaterial({ color: 0x3b2f0b });
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x064e3b });

    const lampR = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 14), redMat);
    lampR.position.set(-0.95, 4.9, z + 0.25);
    const lampY = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 14), yellowMat);
    lampY.position.set(0, 4.9, z + 0.25);
    const lampG = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 14), greenMat);
    lampG.position.set(0.95, 4.9, z + 0.25);
    gate.add(lampR, lampY, lampG);

    const stopLine = new THREE.Mesh(
      new THREE.PlaneGeometry(TRAFFIC_CONFIG.ROAD_WIDTH, 0.65),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    stopLine.rotation.x = -Math.PI / 2;
    stopLine.position.set(0, 0.04, z + 1.5);
    gate.add(stopLine);

    for (let x = -5.2; x <= 5.2; x += 1.7) {
      const zebra = new THREE.Mesh(
        new THREE.PlaneGeometry(0.75, 2.5),
        new THREE.MeshBasicMaterial({ color: 0xe2e8f0 })
      );
      zebra.rotation.x = -Math.PI / 2;
      zebra.position.set(x, 0.03, z - 0.8);
      gate.add(zebra);
    }

    worldGroup.add(gate);
    redLights.push({
      z,
      redMat, yellowMat, greenMat,
      cycleOffset: idx * 3.5,
      state: 'green',
      isRed: false,
      checked: false
    });
  });

  const carColors = [0xdc2626, 0x2563eb, 0xe2e8f0, 0x334155, 0x0f172a, 0x059669, 0xd97706];
  for (let i = 0; i < route.trafficCount; i++) {
    const lane = TRAFFIC_CONFIG.LANES[Math.floor(Math.random() * TRAFFIC_CONFIG.LANES.length)];
    const z = -50 - Math.random() * (route.length - 90);
    const isBus = Math.random() < 0.11;
    const isBike = !isBus && Math.random() < 0.38;
    const color = isBus ? 0xf97316 : carColors[Math.floor(Math.random() * carColors.length)];
    const veh = createTrafficVehicle(isBus, isBike, color, i);
    veh.mesh.position.set(lane, 0, z); worldGroup.add(veh.mesh);
    const baseSpeed = isBus ? 4 + Math.random() * 3 : 6 + Math.random() * 6;
    traffic.push({
      mesh: veh.mesh,
      w: veh.w,
      l: veh.l,
      baseSpeed,
      currentSpeed: baseSpeed,
      brakeLightMat: veh.brakeLightMat,
      nearMissed: false,
      hit: false
    });
  }

  for (let i = 0; i < 10; i++) {
    const x = TRAFFIC_CONFIG.LANES[Math.floor(Math.random() * TRAFFIC_CONFIG.LANES.length)];
    const z = -95 - i * ((route.length - 170) / 10);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.7 }));
    orb.position.set(x, 1.3, z); worldGroup.add(orb);
    items.push({ mesh: orb, collected: false });
  }
}

function startGame() {
  AudioSys.init();
  score = SCORE_CONFIG.START_SCORE;
  speed = 13; lateralVel = 0; steerSmooth = 0; shakeIntensity = 0;
  distance = 0; runTime = 0;
  stats = { nearmiss: 0, crash: 0, redlight: 0, item: 0 };
  crashCooldown = 0; isPaused = false;
  player.position.set(0, 0, 0); player.rotation.set(0, 0, 0);
  buildWorld(selectedRoute);
  document.getElementById('hud-route-badge').textContent = selectedRoute.shortName;
  document.getElementById('cp-start').textContent = selectedRoute.startLabel;
  document.getElementById('cp-end').textContent = selectedRoute.endLabel;
  document.getElementById('cp-1').classList.remove('active');
  document.getElementById('cp-2').classList.remove('active');
  document.getElementById('cp-3').classList.remove('active');
  document.getElementById('menu-screen').style.display = 'none';
  document.getElementById('result-screen').style.display = 'none';
  document.getElementById('pause-screen').style.display = 'none';
  document.getElementById('hud').style.display = 'flex';
  gameRunning = true;
  AudioSys.updateEngine(speed, true);
}

async function finishGame() {
  gameRunning = false;
  const pName = document.getElementById('player-name').value.trim() || 'Pengendara';
  document.getElementById('hud').style.display = 'none';
  document.getElementById('result-screen').style.display = 'flex';
  document.getElementById('res-title').textContent = score > 0 ? 'FINISH!' : 'POIN HABIS';
  document.getElementById('res-route').textContent = selectedRoute.name;
  document.getElementById('res-score').textContent = Math.max(0, Math.round(score)).toLocaleString('id-ID');
  document.getElementById('res-nearmiss').textContent = stats.nearmiss;
  document.getElementById('res-crash').textContent = stats.crash;
  document.getElementById('res-redlight').textContent = stats.redlight;
  document.getElementById('res-item').textContent = stats.item;

  const syncEl = document.getElementById('res-sync');
  syncEl.textContent = 'Menyimpan skor...';
  const result = await Backend.saveScore(selectedRoute.id, pName, score, selectedMotor.name);
  syncEl.textContent = result.msg;
}

document.getElementById('btn-start').onclick = startGame;
document.getElementById('btn-retry').onclick = startGame;
document.getElementById('btn-quit').onclick = () => {
  gameRunning = false; isPaused = false;
  document.getElementById('hud').style.display = 'none';
  document.getElementById('menu-screen').style.display = 'flex';
};
document.getElementById('btn-back-menu').onclick = () => {
  document.getElementById('result-screen').style.display = 'none';
  document.getElementById('menu-screen').style.display = 'flex';
};

// =========================================================================
// 10. LOOP UTAMA
// =========================================================================
const clock = new THREE.Clock();

function animate() {
  const frameNow = performance.now();
  updateAdaptiveGraphics(frameNow);
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  if (gameRunning && !isPaused) {
    runTime += dt;
    score -= SCORE_CONFIG.TIME_PENALTY_PER_SEC * dt;
    if (crashCooldown > 0) crashCooldown -= dt;

    AudioSys.updateEngine(speed, true);
    if (keys.gas) speed += 19 * dt;
    else if (keys.brake) speed -= 30 * dt;
    else speed -= 3.2 * dt;
    speed = Math.max(2, Math.min(selectedMotor.maxSpeed, speed));

    const rawSteer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    steerSmooth = THREE.MathUtils.lerp(steerSmooth, rawSteer, Math.min(1, dt * 8.5));
    const speedFactor = 0.45 + 0.55 * Math.min(1, speed / 18);
    const targetLatVel = steerSmooth * selectedMotor.agility * speedFactor;
    lateralVel = THREE.MathUtils.lerp(lateralVel, targetLatVel, Math.min(1, dt * (rawSteer !== 0 ? 7.5 : 10.0)));

    player.position.x += lateralVel * dt;
    if (player.position.x > 8.4) { player.position.x = 8.4; lateralVel = 0; }
    if (player.position.x < -8.4) { player.position.x = -8.4; lateralVel = 0; }

    player.rotation.z = THREE.MathUtils.lerp(player.rotation.z, THREE.MathUtils.clamp(-lateralVel * 0.042, -0.42, 0.42), Math.min(1, dt * 11));
    player.rotation.y = THREE.MathUtils.lerp(player.rotation.y, THREE.MathUtils.clamp(-lateralVel * 0.028, -0.26, 0.26), Math.min(1, dt * 11));

    player.position.z -= speed * dt;
    wheelF.rotation.x -= speed * dt * 1.4;
    wheelB.rotation.x -= speed * dt * 1.4;
    distance = -player.position.z;

    if (Math.abs(player.position.x) > TRAFFIC_CONFIG.SIDEWALK_LIMIT) {
      score -= SCORE_CONFIG.SIDEWALK_PENALTY_SEC * dt;
      shakeIntensity = Math.max(shakeIntensity, 0.08);
      sidewalkWarnTimer += dt;
      if (sidewalkWarnTimer > 0.65) { showToast('Turun dari Trotoar!', '#fbbf24'); vibrate(40); sidewalkWarnTimer = 0; }
    }

    const nowSec = performance.now() / 1000;
    redLights.forEach(rl => {
      const t = (nowSec + rl.cycleOffset) % 12;
      if (t < 5) {
        rl.state = 'green';
        rl.isRed = false;
        rl.redMat.color.setHex(0x3b0a0a);
        rl.yellowMat.color.setHex(0x3b2f0b);
        rl.greenMat.color.setHex(0x22c55e);
      } else if (t < 7) {
        rl.state = 'yellow';
        rl.isRed = false;
        rl.redMat.color.setHex(0x3b0a0a);
        rl.yellowMat.color.setHex(0xfacc15);
        rl.greenMat.color.setHex(0x064e3b);
      } else {
        rl.state = 'red';
        rl.isRed = true;
        rl.redMat.color.setHex(0xef4444);
        rl.yellowMat.color.setHex(0x3b2f0b);
        rl.greenMat.color.setHex(0x064e3b);
      }

      if (!rl.checked && player.position.z < rl.z) {
        rl.checked = true;
        if (rl.isRed && speed > 4) {
          score -= SCORE_CONFIG.RED_LIGHT_PENALTY; stats.redlight++;
          AudioSys.beep(200, 0.25, 'square', 0.1); vibrate([80, 40, 80]);
          showToast(`-${SCORE_CONFIG.RED_LIGHT_PENALTY} Terobos Lampu Merah!`, '#ef4444');
        }
      }
    });

    traffic.forEach(car => {
      let shouldBrake = false;
      for (const rl of redLights) {
        if (rl.isRed || rl.state === 'yellow') {
          const distToStop = car.mesh.position.z - (rl.z + 2.5);
          if (distToStop > 0 && distToStop < 16) {
            shouldBrake = true;
            break;
          }
        }
      }

      const targetSpeed = shouldBrake ? 0 : car.baseSpeed;
      car.currentSpeed = THREE.MathUtils.lerp(
        car.currentSpeed ?? car.baseSpeed,
        targetSpeed,
        shouldBrake ? 0.14 : 0.05
      );

      if (car.brakeLightMat) {
        car.brakeLightMat.color.setHex(shouldBrake ? 0xff1e1e : 0x6b0f0f);
        car.brakeLightMat.emissive.setHex(shouldBrake ? 0xff0000 : 0x220000);
        car.brakeLightMat.emissiveIntensity = shouldBrake ? 2.2 : 0.3;
      }

      car.mesh.position.z -= car.currentSpeed * dt;
      const dx = Math.abs(player.position.x - car.mesh.position.x);
      const dz = Math.abs(player.position.z - car.mesh.position.z);
      const hitX = (car.w / 2) + 0.42;
      const hitZ = (car.l / 2) + 0.9;

      if (dx < hitX && dz < hitZ) {
        if (!car.hit && crashCooldown <= 0) {
          car.hit = true; score -= SCORE_CONFIG.CRASH_PENALTY; speed *= 0.42;
          stats.crash++; crashCooldown = 0.6;
          triggerCrashFeedback(car.mesh.position.x);
          showToast(`-${SCORE_CONFIG.CRASH_PENALTY} Nabrak!`, '#f87171');
        }
      } else if (!car.nearMissed && !car.hit && dz < hitZ + 0.4 && dx < hitX + 0.95 && speed > 10) {
        car.nearMissed = true; score += SCORE_CONFIG.NEAR_MISS_BONUS; stats.nearmiss++;
        AudioSys.beep(660, 0.08, 'triangle', 0.08);
        showToast(`+${SCORE_CONFIG.NEAR_MISS_BONUS} Nyelip Rapi!`, '#34d399');
      }
    });

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt; p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt; p.mesh.position.y += p.vy * dt; p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(Math.max(0.01, p.life * 2));
      if (p.life <= 0) { worldGroup.remove(p.mesh); particles.splice(i, 1); }
    }

    items.forEach(it => {
      it.mesh.rotation.y += 2.5 * dt;
      if (!it.collected && player.position.distanceTo(it.mesh.position) < 1.65) {
        it.collected = true; it.mesh.visible = false;
        score += SCORE_CONFIG.ITEM_BONUS; stats.item++;
        AudioSys.beep(880, 0.12, 'sine', 0.1);
        showToast(`+${SCORE_CONFIG.ITEM_BONUS} Item Langka!`, '#facc15');
      }
    });

    document.getElementById('hud-timer').textContent = formatTimer(runTime);
    document.getElementById('hud-score').textContent = Math.max(0, Math.round(score)).toLocaleString('id-ID');
    document.getElementById('hud-speed').textContent = Math.round(speed * 3.6);
    const pct = Math.min(100, (distance / selectedRoute.length) * 100);
    document.getElementById('progress-bar').style.width = pct + '%';
    if (pct >= 33) document.getElementById('cp-1').classList.add('active');
    if (pct >= 66) document.getElementById('cp-2').classList.add('active');
    if (pct >= 99) document.getElementById('cp-3').classList.add('active');

    if (distance >= selectedRoute.length || score <= 0) finishGame();
  }

  if (!gameRunning || isPaused) AudioSys.updateEngine(0, false);
  shakeIntensity = Math.max(0, shakeIntensity - dt * 1.9);
  const sx = (Math.random() - 0.5) * shakeIntensity;
  const sy = (Math.random() - 0.5) * shakeIntensity;

  if (camMode === 'third') {
    camera.position.lerp(new THREE.Vector3(player.position.x * 0.78, 3.85, player.position.z + 6.9), 0.14);
    camera.position.x += sx; camera.position.y += sy;
    camera.lookAt(player.position.x * 0.55, 1.35, player.position.z - 14);
    camera.rotation.z += -lateralVel * 0.008;
  } else {
    camera.position.set(player.position.x + sx * 0.5, 1.82 + sy * 0.5, player.position.z - 0.15);
    camera.lookAt(player.position.x - lateralVel * 0.25, 1.5, player.position.z - 18);
    camera.rotation.z += -lateralVel * 0.015;
  }

  renderer.render(scene, camera);
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
