import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const fail = (message) => { console.error('FAIL:', message); process.exitCode = 1; };
const pass = (message) => console.log('PASS:', message);

for (const file of ['config.js', 'game.js']) {
  try { new vm.Script(read(file), { filename: file }); pass(file + ' syntax'); }
  catch (error) { fail(file + ': ' + error.message); }
}

const html = read('index.html');
const js = read('game.js');
const configSource = read('config.js');
const context = {};
try {
  vm.runInNewContext(configSource + '\n;globalThis.__GASS_CONFIG__ = { ROUTES, MOTOR_LIST, TRAFFIC_CONFIG, SCORE_CONFIG, ASSET_CONFIG, SUPABASE_CONFIG };', context);
  const cfg = context.__GASS_CONFIG__;
  if (!Array.isArray(cfg.ROUTES) || cfg.ROUTES.length < 1) fail('At least one route must be configured');
  else {
    const ids = cfg.ROUTES.map(route => route.id);
    if (new Set(ids).size !== ids.length) fail('Route IDs must be unique');
    else pass(cfg.ROUTES.length + ' routes configured with unique IDs');
    for (const route of cfg.ROUTES) {
      if (!route.id || !route.name || !(route.length > 0) || !Array.isArray(route.redLightPositions)) fail('Invalid route configuration: ' + (route.id || '(unnamed)'));
    }
  }
  if (!Array.isArray(cfg.MOTOR_LIST) || cfg.MOTOR_LIST.length !== 10) fail('Expected exactly 10 selectable motorcycles');
  else if (cfg.MOTOR_LIST.some(m => !m.name || !(m.maxSpeed > 0) || !(m.agility > 0))) fail('Motorcycle entries need name, maxSpeed and agility');
  else pass('10 motorcycle configurations valid');
  if (cfg.ASSET_CONFIG?.USE_GLB_MODELS) {
    const configuredAssets = Object.entries(cfg.ASSET_CONFIG.MODELS || {}).filter(([, asset]) => Boolean(asset));
    if (!configuredAssets.length) fail('GLB mode is enabled but no model assets are configured');
    for (const [name, asset] of configuredAssets) {
      if (!asset.toLowerCase().endsWith('.glb')) fail('Configured 3D asset must use .glb: ' + name);
      if (!fs.existsSync(path.join(root, asset))) fail('Missing enabled GLB asset ' + name + ': ' + asset);
      else pass('GLB asset available: ' + name + ' (' + asset + ')');
    }
    for (const [name, asset] of Object.entries(cfg.ASSET_CONFIG.MODELS || {})) {
      if (!asset) pass('Procedural fallback retained: ' + name);
    }
  } else {
    pass('GLB loading disabled; procedural models remain active');
  }
  if (cfg.SUPABASE_CONFIG?.ENABLED && (!/^https:\/\//.test(cfg.SUPABASE_CONFIG.URL) || !cfg.SUPABASE_CONFIG.TABLE || !cfg.SUPABASE_CONFIG.ANON_KEY)) fail('Supabase configuration is incomplete');
  else pass('Backend configuration shape valid');
} catch (error) { fail('Configuration evaluation: ' + error.message); }

for (const match of html.matchAll(/(?:src|href)="(?!https?:|#)([^"]+)"/g)) {
  const target = match[1].split('?')[0];
  if (!fs.existsSync(path.join(root, target))) fail('Missing local HTML dependency: ' + target);
}
pass('Local HTML dependencies checked');

if (!html.includes('id="quality-select"')) fail('Graphics quality selector is missing from the menu');
if (!js.includes('function applyGraphicsQuality') || !js.includes('QUALITY_PRESETS')) fail('Adaptive graphics presets are missing');
else pass('Adaptive graphics quality controls are wired');

if (!js.includes('function updateAdaptiveGraphics') || !js.includes('adaptivePixelRatio')) fail('Automatic adaptive resolution scaling is missing');
else pass('Automatic adaptive resolution scaling is wired');

const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
const referencedIds = new Set([...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map(m => m[1]));
const missingIds = [...referencedIds].filter(id => !htmlIds.has(id));
if (missingIds.length) fail('DOM IDs referenced by game.js but absent from index.html: ' + missingIds.join(', '));
else pass('All statically referenced game DOM IDs exist');

if (process.exitCode) process.exit(process.exitCode);
console.log('GASs Serang smoke checks completed.');
