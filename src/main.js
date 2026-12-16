import * as THREE from 'three';
// Entry point: boot screen, title screen, starting the game.
import { Game, QUALITY } from './core/game.js';
import { log, bus } from './core/log.js';
import { loadSettings } from './save/settings.js';
import { installSystems } from './systems.js';

const $ = (id) => document.getElementById(id);
const TIPS = [
  'F 키로 가까운 차에 타고 내릴 수 있어요.',
  'M 키로 전체 지도를 열고, 클릭하면 GPS 경로가 표시돼요.',
  '해변의 선라이즈 커피에서 배달 일을 받을 수 있어요.',
  '노바 타워는 340m로 도시에서 가장 높아요.',
  '밤에는 가로등과 건물 창문에 불이 켜져요.',
  '도시 곳곳에 숨겨진 노바 스타 30개를 찾아보세요.',
  '친구와 함께 플레이를 누르면 같은 도시에서 만날 수 있어요.',
];

async function boot() {
  $('bootTip').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  const settings = loadSettings();
  const game = new Game($('game'), settings);
  window.__game = game; game.QUALITY = QUALITY; // debug + automated tests
  game.THREE = THREE;
  game.__logErrors = () => log.entries().filter((e) => e.level !== 'info').map((e) => e.level + ': ' + e.msg.slice(0, 300));
  installSystems(game);
  bus.on('fatal', (e) => showFatal(e));
  try {
    await game.init((p, msg) => {
      $('bootBar').style.width = Math.round(p * 100) + '%';
      if (msg) $('bootMsg').textContent = msg;
    });
  } catch (e) {
    log.error('init failed', e);
    showFatal(e);
    return;
  }
  game.start();
  game.ui?.showTitle();
  $('boot').classList.add('hidden');
}

function showFatal(e) {
  $('fatal').classList.remove('hidden');
  $('fatalMsg').textContent = String(e && e.message ? e.message : e);
}

window.addEventListener('error', (e) => log.error('window error', e.message));
window.addEventListener('unhandledrejection', (e) => log.error('unhandled rejection', e.reason?.message || e.reason));
boot();
