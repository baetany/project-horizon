// Settings persisted in localStorage (with safe fallbacks).
const KEY = 'horizon.settings.v1';
export const DEFAULT_SETTINGS = {
  quality: guessQuality(), sensitivity: 1, invertY: false, volume: 0.8, music: 0.5,
  timeScale: 60, showFps: false, adaptive: true, playerName: '', autoWeather: true,
};
function guessQuality() {
  try {
    const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    const cores = navigator.hardwareConcurrency || 4;
    if (mobile || cores <= 2) return 0;
    if (cores >= 8) return 2;
    return 1;
  } catch { return 1; }
}
export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...s };
  } catch { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch { return false; }
}
