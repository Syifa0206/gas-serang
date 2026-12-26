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

    if (!
