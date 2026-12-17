// HUD + menus: title, pause, settings, controls, panels, toasts, prompts,
// subtitles, mission box, speedometer, minimap, full map, chat and touch UI.
import { CityMap, POI_ICONS, drawIcon, drawArrow } from './map.js';
import { DISTRICTS, districtAt, WORLD, LANDMARKS } from '../world/layout.js';
import { clamp, formatMoney } from '../utils/math.js';
import { saveSettings } from '../save/settings.js';
import { QUALITY } from '../core/game.js';
import { WEATHERS } from '../env/environment.js';
import { bus, log } from '../core/log.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CONTROLS = [
  ['W A S D / 방향키', '이동, 운전'], ['마우스', '시점 회전'], ['휠', '카메라 거리'], ['Shift', '달리기'], ['Space', '점프, 핸드브레이크'],
  ['Alt / Ctrl', '천천히 걷기'], ['F', '차량 타기 / 내리기'], ['E', '상호작용, 대화'], ['H', '경적'], ['L', '전조등'], ['Z / X', '방향지시등'],
  ['V', '시점 변경'], ['C', '뒤돌아보기'], ['M', '지도'], ['G', '휴대폰 (임무, 차량 호출)'], ['J', '일지'], ['P', '사진 모드'],
  ['Q', '손 흔들기'], ['R', '라디오 채널 (차 안), 재장전 (걸을 때)'], ['Enter / T', '채팅'], ['Backspace', '차량 도로로 복귀'], ['ESC', '일시정지'],
  ['마우스 오른쪽 / C', '조준 (맨주먹이면 가드)'], ['마우스 왼쪽 / X', '공격, 발사 (주먹 연타: 잽, 스트레이트, 훅)'], ['1 ~ 6', '무기 바로 고르기'], ['Tab (누르고 있기)', '무기 휠'], ['B', '집중 모드 (슬로 모션)'],
  ['차 안에서 마우스 오른쪽 + 왼쪽', '창밖으로 쏘기 (권총, SMG)'], ['F (멈춘 차 옆에서)', '차 빼앗기'],
  ['N', '점착 폭탄 던지기, 한 번 더 누르면 터뜨리기'], ['총 들고 C (행인에게)', '위협해서 지갑 뺏기'], ['E (주차된 차 옆)', '창문 깨고 차 안 뒤지기'], ['G → 의뢰', '범죄 의뢰 (청부, 밀수, 습격, 해킹 등)'],
  ['헬기 (항구 헬기장에서 F)', 'W S 앞뒤, A D 방향, Space 상승, Shift 하강'],
];

export class UI {
  constructor(game) {
    this.game = game;
    this.map = new CityMap(game);
    this.mm = $('minimap'); this.mmCtx = this.mm.getContext('2d');
    this.sp = $('speedoCanvas'); this.spCtx = this.sp.getContext('2d');
    this.promptReq = null;
    this.subT = 0; this.bigT = 0;
    this.panelOpen = false; this.mapOpen = false;
    this.blockDriving = false;
    this.mapView = { x: 0, z: 0, scale: 0.35 };
    this.waypoint = null; this.route = null; this.routeT = 0;
    this.markers = []; // {x,z,icon,label}
    this.hudT = 0;
    this.setupMenus();
    this.setupMap();
    this.setupChat();
    this.setupTouch();
    bus.on('pointerUnlocked', () => {
      // Pointer lock released by the browser (ESC): open pause unless a menu is up
      const recent = game.photo?.suppressPause && performance.now() - game.photo.suppressPause < 400;
      if (game.started && !this.panelOpen && !this.mapOpen && !game.paused && !this.chatOpen && !game.photoMode && !recent) this.pause();
    });
  }

  // ------------------------------------------------------------ small messages
  toast(msg, type = 'info') {
    const t = document.createElement('div');
    t.className = 'toast ' + (type === 'money' || type === 'good' || type === 'xp' ? 'good' : type === 'warn' || type === 'bad' ? 'bad' : 'info');
    t.textContent = msg;
    const box = $('toasts');
    box.appendChild(t);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => t.remove(), 3600);
  }
  subtitle(msg, secs = 3) { const s = $('subtitle'); s.textContent = msg; s.hidden = false; this.subT = secs; }
  big(title, sub = '', secs = 3) { $('bigTitle').textContent = title; $('bigSub').textContent = sub; $('bigMsg').hidden = false; this.bigT = secs; }
  flash() { const f = $('flash'); f.style.transition = 'none'; f.style.opacity = '0.9'; requestAnimationFrame(() => { f.style.transition = 'opacity .5s'; f.style.opacity = '0'; }); }
  // Systems call this every frame; highest priority wins.
  prompt(action, text, prio = 0) {
    // one entry per key; the two highest-priority keys are shown
    this.promptReqs = this.promptReqs || new Map();
    const cur = this.promptReqs.get(action);
    if (!cur || prio > cur.prio) this.promptReqs.set(action, { action, text, prio });
  }
  setMission(m) {
    const box = $('mission');
    if (!m) { box.hidden = true; return; }
    box.hidden = false;
    $('mTitle').textContent = m.title || '';
    $('mObj').textContent = m.obj || '';
    const tm = $('mTimer');
    if (m.timer != null) { tm.hidden = false; tm.textContent = fmtT(m.timer); tm.classList.toggle('warn', m.timer < 10); } else tm.hidden = true;
    const bw = $('mBarWrap');
    if (m.progress != null) { bw.hidden = false; $('mBar').style.width = Math.round(clamp(m.progress, 0, 1) * 100) + '%'; } else bw.hidden = true;
  }

  // ------------------------------------------------------------ menus
  setupMenus() {
    const g = this.game;
    $('titleMenu').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      g.audio?.unlock(); g.audio?.sfx('click');
      const act = b.dataset.act;
      if (act === 'continue') { if (g.saves.loadLatest()) this.startPlaying(); }
      else if (act === 'new') { g.saves.newGame(); this.startPlaying(true); }
      else if (act === 'multi') this.openMultiplayer(true);
      else if (act === 'settings') this.openSettings();
      else if (act === 'controls') this.openControls();
      else if (act === 'credits') this.openCredits();
    });
    $('panelClose').addEventListener('click', () => this.closePanel());
    $('panel').addEventListener('mousedown', (e) => { if (e.target === $('panel')) this.closePanel(); });
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape') return;
      // Esc that closes something must not also open the pause menu this frame
      const eat = () => { g.input.pressedSet.delete('Escape'); e.preventDefault(); };
      if (this.chatOpen) { this.closeChat(); eat(); return; }
      if (this.mapOpen) { this.closeMap(); eat(); return; }
      if (this.panelOpen) { this.closePanel(); eat(); return; }
    });
  }

  showTitle() {
    const g = this.game;
    $('title').classList.remove('hidden');
    $('hud').classList.add('hidden');
    $('btnContinue').disabled = !g.saves.hasSave();
    g.paused = true;
    g.titleMode = true;
    // slow aerial camera over the city while on the title screen
    g.debugCam = { x: 300, y: 120, z: 900, yaw: Math.PI * 0.93, pitch: 0.12, orbit: true };
  }

  startPlaying(isNew) {
    const g = this.game;
    $('title').classList.add('hidden');
    $('hud').classList.remove('hidden');
    g.debugCam = null; g.titleMode = false;
    g.paused = false;
    g.input.requestLock();
    this.closePanel();
    if (isNew) {
      this.big('NOVA CITY', '오늘부터 이 도시가 당신의 무대예요', 4);
      setTimeout(() => { if (g.missions?.cur || g.titleMode) return; if (g.story && !(g.state.story?.done || []).length) g.missions.start('story', { ch: 0 }); else g.missions?.startTutorial(); }, 2500);
    } else this.toast('저장된 게임을 불러왔어요', 'good');
    $('touchUI').hidden = !g.input.isTouch;
    bus.emit('playing');
  }

  pause() {
    const g = this.game;
    if (g.titleMode) return;
    g.paused = true;
    g.input.exitLock();
    const w = WEATHERS;
    this.openPanel('일시정지', `
      <div class="list">
        <div class="row claude-row"><claude-share></claude-share><claude-people></claude-people><claude-comment></claude-comment></div>
        <button class="btn" data-a="resume">계속하기</button>
        <div class="row"><button class="btn alt" data-a="save">저장하기</button><button class="btn alt" data-a="load">불러오기</button><button class="btn alt" data-a="map">지도</button><button class="btn alt" data-a="phone">휴대폰</button></div>
        <div class="row"><button class="btn alt" data-a="multi">친구와 함께</button><button class="btn alt" data-a="settings">설정</button><button class="btn alt" data-a="controls">조작법</button><button class="btn alt" data-a="credits">출처</button></div>
        <div class="mrow"><span>날씨</span><div class="row">${Object.keys(w).map((k) => `<button class="btn alt" data-w="${k}">${w[k].name}</button>`).join('')}</div></div>
        <div class="mrow"><span>시간</span><div class="row">${[[7, '아침'], [13, '낮'], [18.6, '저녁'], [22, '밤']].map(([h, n]) => `<button class="btn alt" data-h="${h}">${n}</button>`).join('')}</div></div>
        <button class="btn alt" data-a="title">타이틀 화면으로</button>
      </div>`, () => { if (!g.titleMode) { g.paused = false; g.input.requestLock(); } });
    $('panelBody').onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      g.audio?.sfx('click');
      if (b.dataset.w) { if (g.mp?.isGuest) { this.toast('날씨는 방장이 정해요', 'warn'); return; } g.env.setWeather(b.dataset.w); g.env.autoWeather = false; this.toast('날씨: ' + WEATHERS[b.dataset.w].name); return; }
      if (b.dataset.h) { if (g.mp?.isGuest) { this.toast('시간은 방장이 정해요', 'warn'); return; } g.env.setHour(+b.dataset.h); g.mp?.syncWorld?.(); return; }
      const a = b.dataset.a;
      if (a === 'resume') this.closePanel();
      else if (a === 'save') this.openSaveLoad('save');
      else if (a === 'load') this.openSaveLoad('load');
      else if (a === 'map') { this.closePanel(); this.openMap(); }
      else if (a === 'phone') g.places?.openPhone();
      else if (a === 'multi') this.openMultiplayer(false);
      else if (a === 'settings') this.openSettings(() => this.pause());
      else if (a === 'controls') this.openControls(() => this.pause());
      else if (a === 'credits') this.openCredits(() => this.pause());
      else if (a === 'title') { g.saves.autosave('title'); this.panelOnClose = null; this.closePanel(); this.showTitle(); }
    };
  }

  openPanel(title, html, onClose) {
    $('panelTitle').textContent = title;
    $('panelBody').innerHTML = html;
    $('panelBody').onclick = null;
    $('panel').classList.remove('hidden');
    this.panelOpen = true;
    this.blockDriving = true;
    this.panelOnClose = onClose || null;
    this.game.input.enabled = false;
    this.game.input.exitLock();
  }
  closePanel() {
    if (!this.panelOpen) return;
    $('panel').classList.add('hidden');
    this.panelOpen = false;
    this.blockDriving = false;
    this.game.input.enabled = !this.game.story?.dialog?.open_;
    const cb = this.panelOnClose; this.panelOnClose = null;
    if (cb) cb();
    else if (!this.game.titleMode && !this.game.paused) this.game.input.requestLock();
  }

  openControls(back) {
    this.openPanel('조작법', `<div class="keys">${CONTROLS.map(([k, v]) => `<div><kbd>${esc(k)}</kbd><span>${esc(v)}</span></div>`).join('')}</div>
      <p class="meta" style="margin-top:14px;color:var(--dim)">터치 기기에서는 왼쪽 조이스틱으로 이동하고, 오른쪽 화면을 드래그해서 시점을 돌려요.</p>`, back);
  }

  // who made the music and the sounds; CC BY asks for the credit where people hear it
  async openCredits(back) {
    const body = (stations) => {
      const list = stations.length ? stations.map((st) => `<div class="cr-st"><b>${esc(st.name)}</b>${st.genre ? ` <small>${esc(st.genre)}</small>` : ''}
        <ul>${st.tracks.map((t) => `<li>"${esc(t.title)}" ${esc(t.artist || '')}${t.artist === 'Kevin MacLeod' ? ' (incompetech.com)' : ''}</li>`).join('')}</ul></div>`).join('')
        : '<p class="meta">라디오 음악 파일을 아직 못 불러왔어요.</p>';
      return `<p>라디오 곡은 모두 사람이 직접 작곡하고 연주한 곡이에요. AI로 만든 음악은 없어요.</p>
        <div class="cr-grid">${list}</div>
        <p class="meta">음악: Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0 License, creativecommons.org/licenses/by/4.0</p>
        <p class="meta">효과음: Freesound 녹음을 모은 ESC-50 데이터셋(Karol J. Piczak)의 CC0, CC BY 녹음, 위키미디어 공용, Kenney(kenney.nl) CC0 효과음. 잘라 쓰고 음량을 맞췄어요.</p>
        <p class="meta">파일마다 작가, 원본 주소, 라이선스는 게임 폴더의 CREDITS.md에 모두 적어 뒀어요.</p>`;
    };
    const B = this.game.audio?.bank;
    let stations = B?.stations || [];
    if (!stations.length) {
      try { const r = await fetch('assets/audio/manifest.json'); if (r.ok) stations = ((await r.json()).stations || []).filter((x) => x.tracks?.length); } catch { /* offline */ }
    }
    this.openPanel('음악·소리 출처', body(stations), back);
  }

  openSettings(back) {
    const g = this.game, s = g.settings;
    const row = (label, input, val = '') => `<div class="set-row"><span>${label}</span>${input}<span class="meta">${val}</span></div>`;
    this.openPanel('설정', `
      ${row('그래픽 품질', `<select id="sQuality">${QUALITY.map((q, i) => `<option value="${i}" ${i === s.quality ? 'selected' : ''}>${q.name}</option>`).join('')}</select>`, '학교 노트북은 낮음 또는 보통 추천')}
      ${row('자동 해상도', `<input type="checkbox" id="sAdaptive" ${s.adaptive !== false ? 'checked' : ''}>`, '느려지면 해상도를 낮춰요')}
      ${row('마우스 감도', `<input type="range" id="sSens" min="0.3" max="2.5" step="0.1" value="${s.sensitivity}">`, '')}
      ${row('상하 반전', `<input type="checkbox" id="sInvert" ${s.invertY ? 'checked' : ''}>`, '')}
      ${row('전체 볼륨', `<input type="range" id="sVol" min="0" max="1" step="0.05" value="${s.volume}">`, '')}
      ${row('라디오 볼륨', `<input type="range" id="sMusic" min="0" max="1" step="0.05" value="${s.music}">`, '')}
      ${row('시간 흐름', `<select id="sTime">${[[0, '멈춤'], [30, '느리게'], [60, '보통'], [120, '빠르게']].map(([v, n]) => `<option value="${v}" ${+s.timeScale === v ? 'selected' : ''}>${n}</option>`).join('')}</select>`, '게임 1일 = 24분 (보통)')}
      ${row('자동 날씨 변화', `<input type="checkbox" id="sWeather" ${s.autoWeather !== false ? 'checked' : ''}>`, '')}
      ${row('FPS 표시', `<input type="checkbox" id="sFps" ${s.showFps ? 'checked' : ''}>`, '')}
      ${row('내 이름', `<input type="text" id="sName" maxlength="14" value="${esc(s.playerName || '')}">`, '멀티플레이에 표시')}
      <div class="row" style="margin-top:14px"><button class="btn" id="sDone">완료</button></div>`, back);
    const apply = () => {
      const q = +$('sQuality').value;
      const qChanged = q !== s.quality;
      s.quality = q; s.adaptive = $('sAdaptive').checked; s.sensitivity = +$('sSens').value; s.invertY = $('sInvert').checked;
      s.volume = +$('sVol').value; s.music = +$('sMusic').value; s.timeScale = +$('sTime').value; s.autoWeather = $('sWeather').checked;
      s.showFps = $('sFps').checked; s.playerName = ($('sName').value || '').trim().slice(0, 14);
      g.input.sensitivity = s.sensitivity; g.input.invertY = s.invertY;
      g.env.timeScale = s.timeScale; g.env.autoWeather = s.autoWeather;
      g.audio?.setVolumes(s.volume, s.music);
      if (qChanged) { g.renderScale = 1; g.applyQuality(); }
      saveSettings(s);
    };
    $('panelBody').addEventListener('change', apply);
    $('panelBody').addEventListener('input', (e) => { if (e.target.type === 'range') apply(); });
    $('sDone').onclick = () => { apply(); this.closePanel(); };
  }

  openSaveLoad(mode) {
    const g = this.game;
    const slots = g.saves.listSlots();
    this.openPanel(mode === 'save' ? '저장하기' : '불러오기', `<div class="list">${slots.map((s) => `
      <div class="mrow"><div><b>${esc(s.label)}</b><div class="meta">${s.info ? esc(s.info) : '비어 있음'}</div></div>
      <button class="btn ${mode === 'save' ? '' : 'alt'}" data-slot="${s.id}" ${mode === 'load' && !s.info ? 'disabled' : ''} ${mode === 'save' && s.id === 'auto' ? 'disabled' : ''}>${mode === 'save' ? '여기에 저장' : '불러오기'}</button></div>`).join('')}</div>
      <p class="meta" style="color:var(--dim)">게임은 5분마다, 그리고 임무를 마칠 때 자동 저장돼요. 저장은 이 브라우저에만 보관돼요.</p>`, () => this.pause());
    $('panelBody').onclick = (e) => {
      const b = e.target.closest('button[data-slot]'); if (!b) return;
      if (mode === 'save') { const ok = g.saves.save(b.dataset.slot); this.toast(ok ? '저장했어요' : '저장에 실패했어요 (저장 공간을 확인하세요)', ok ? 'good' : 'warn'); this.openSaveLoad('save'); }
      else { if (g.saves.load(b.dataset.slot)) { this.panelOnClose = null; this.closePanel(); g.paused = false; g.input.requestLock(); this.toast('불러왔어요', 'good'); } }
    };
  }

  openMultiplayer(fromTitle) {
    const g = this.game;
    if (!g.mp) { this.toast('멀티플레이를 사용할 수 없어요', 'warn'); return; }
    g.mp.openPanel(this, fromTitle);
  }

  // ------------------------------------------------------------ chat
  setupChat() {
    const inp = $('chatInput');
    inp.addEventListener('keydown', (e) => {
      if (e.code === 'Enter') {
        const msg = inp.value.trim().slice(0, 120);
        if (msg) this.game.mp?.chat(msg);
        if (msg && !this.game.mp?.connected) this.chatLine(this.game.settings.playerName || '나', msg);
        this.closeChat();
        e.preventDefault();
      }
      e.stopPropagation();
    });
  }
  openChat() {
    const inp = $('chatInput');
    inp.hidden = false; inp.value = ''; this.chatOpen = true;
    this.game.input.enabled = false; this.game.input.exitLock();
    setTimeout(() => inp.focus(), 0);
  }
  closeChat() {
    const inp = $('chatInput');
    inp.hidden = true; inp.blur(); this.chatOpen = false;
    this.game.input.enabled = true;
    if (!this.game.paused) this.game.input.requestLock();
  }
  chatLine(name, msg, color = '#3fe0d0') {
    const d = document.createElement('div');
    d.innerHTML = `<b style="color:${color}">${esc(name)}</b> ${esc(msg)}`;
    const log2 = $('chatLog'); log2.appendChild(d);
    while (log2.children.length > 7) log2.firstChild.remove();
    setTimeout(() => { d.style.transition = 'opacity 1s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 1000); }, 12000);
  }

  // ------------------------------------------------------------ touch
  setupTouch() {
    const g = this.game, T = g.input.touch;
    const joy = $('joy'), knob = $('joyKnob');
    let jid = null, cx = 0, cy = 0;
    joy.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; jid = t.identifier; const r = joy.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; T.active = true; e.preventDefault(); }, { passive: false });
    window.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === jid) {
          const dx = clamp((t.clientX - cx) / 55, -1, 1), dy = clamp((t.clientY - cy) / 55, -1, 1);
          T.mx = dx; T.my = -dy;
          knob.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
        } else if (t.identifier === this._lookId) {
          T.lookDX += (t.clientX - this._lx) * 2.2; T.lookDY += (t.clientY - this._ly) * 2.2; this._lx = t.clientX; this._ly = t.clientY;
        }
      }
    }, { passive: true });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === jid) { jid = null; T.mx = 0; T.my = 0; knob.style.transform = ''; }
        if (t.identifier === this._lookId) this._lookId = null;
      }
    };
    window.addEventListener('touchend', end); window.addEventListener('touchcancel', end);
    g.canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; if (t.clientX > innerWidth * 0.35) { this._lookId = t.identifier; this._lx = t.clientX; this._ly = t.clientY; T.active = true; } }, { passive: true });
    for (const b of document.querySelectorAll('#touchBtns button')) {
      const a = b.dataset.a;
      b.addEventListener('touchstart', (e) => { T.buttons.add(a); T.pressed.add(a); e.preventDefault(); }, { passive: false });
      b.addEventListener('touchend', () => T.buttons.delete(a));
    }
  }

  // ------------------------------------------------------------ full map
  setupMap() {
    const c = $('bigmap');
    let drag = null;
    c.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY, vx: this.mapView.x, vz: this.mapView.z, moved: false }; });
    window.addEventListener('mousemove', (e) => {
      if (!drag || !this.mapOpen) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      this.mapView.x = drag.vx - dx / this.mapView.scale; this.mapView.z = drag.vz - dy / this.mapView.scale;
    });
    window.addEventListener('mouseup', (e) => {
      if (!drag || !this.mapOpen) { drag = null; return; }
      if (!drag.moved && e.button === 0) {
        const r = c.getBoundingClientRect();
        const x = this.mapView.x + (e.clientX - r.left - r.width / 2) / this.mapView.scale;
        const z = this.mapView.z + (e.clientY - r.top - r.height / 2) / this.mapView.scale;
        this.setWaypoint(x, z);
      }
      drag = null;
    });
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); this.clearWaypoint(); });
    c.addEventListener('wheel', (e) => { this.mapView.scale = clamp(this.mapView.scale * (e.deltaY > 0 ? 0.85 : 1.18), 0.12, 3); e.preventDefault(); }, { passive: false });
    // touch: tap to set waypoint, drag to pan
    let tp = null;
    c.addEventListener('touchstart', (e) => { const t = e.touches[0]; tp = { x: t.clientX, y: t.clientY, vx: this.mapView.x, vz: this.mapView.z, moved: false }; }, { passive: true });
    c.addEventListener('touchmove', (e) => { if (!tp) return; const t = e.touches[0]; const dx = t.clientX - tp.x, dy = t.clientY - tp.y; if (Math.abs(dx) + Math.abs(dy) > 6) tp.moved = true; this.mapView.x = tp.vx - dx / this.mapView.scale; this.mapView.z = tp.vz - dy / this.mapView.scale; }, { passive: true });
    c.addEventListener('touchend', () => { if (tp && !tp.moved) { const r = c.getBoundingClientRect(); this.setWaypoint(this.mapView.x + (tp.x - r.left - r.width / 2) / this.mapView.scale, this.mapView.z + (tp.y - r.top - r.height / 2) / this.mapView.scale); } tp = null; });
    const leg = Object.entries(POI_ICONS).map(([k, v]) => `<span><i style="background:${v.c}"></i>${{ home: '집', garage: '차고', dealer: '자동차 매장', mod: '튜닝샵', cafe: '카페', tour: '관광', photo: '사진', race: '레이스', clothes: '옷가게', taxi: '택시', gallery: '갤러리', police: '경찰서', hospital: '병원', gun: '총포상', store: '편의점', heli: '헬기장', gang_vipers: '바이퍼스 구역', gang_crowns: '레드 크라운 구역', jewel: '보석상', bank: '은행', dice: '뒷골목 도박장' }[k]}</span>`).join('');
    $('mapLegend').innerHTML = leg + '<span><i style="background:#ff4d6d"></i>목표</span><span><i style="background:#3fe0d0"></i>친구</span>';
  }
  openMap() {
    const g = this.game;
    this.mapOpen = true;
    $('mapScreen').classList.remove('hidden');
    const p = g.player;
    this.mapView.x = p.x; this.mapView.z = p.z;
    g.input.enabled = false; g.input.exitLock();
    this.blockDriving = true;
  }
  closeMap() {
    this.mapOpen = false;
    $('mapScreen').classList.add('hidden');
    this.game.input.enabled = true; this.blockDriving = false;
    if (!this.game.paused) this.game.input.requestLock();
  }
  setWaypoint(x, z, label = '목적지') {
    this.waypoint = { x, z, label };
    this.route = this.game.net.route(this.focus().x, this.focus().z, x, z);
    this.routeT = 2;
    this.game.audio?.sfx('click');
  }
  clearWaypoint() { this.waypoint = null; this.route = null; }
  focus() { const p = this.game.player; return p.vehicle || p.aircraft || p; }

  drawBigMap() {
    const c = $('bigmap'), g = this.game;
    if (c.width !== c.clientWidth || c.height !== c.clientHeight) { c.width = c.clientWidth; c.height = c.clientHeight; }
    const ctx = c.getContext('2d'), w = c.width, h = c.height, v = this.mapView;
    ctx.fillStyle = '#1b6f95'; ctx.fillRect(0, 0, w, h);
    this.map.drawRegion(ctx, w, h, v.x, v.z, v.scale, 0);
    const P = (x, z) => [w / 2 + (x - v.x) * v.scale, h / 2 + (z - v.z) * v.scale];
    this.drawOverlay(ctx, P, v.scale, w, h, true);
  }

  // Shared overlay (route, POIs, markers, players) for both maps.
  drawOverlay(ctx, P, scale, w, h, big) {
    const g = this.game;
    if (this.route) {
      ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = big ? 5 : 4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); this.route.forEach((p, i) => { const [x, y] = P(p[0], p[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke();
    }
    // POIs
    const pois = g.city.pois;
    for (const k in pois) {
      const p = pois[k]; if (!p.icon || !POI_ICONS[p.icon]) continue;
      const [x, y] = P(p.x, p.z);
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
      drawIcon(ctx, x, y, POI_ICONS[p.icon], big ? 10 : 7);
      if (big && scale > 0.5) { ctx.fillStyle = '#fff'; ctx.font = '600 12px "Noto Sans KR", sans-serif'; ctx.textAlign = 'left'; ctx.fillText(p.label, x + 13, y + 4); }
    }
    if (big) {
      for (const l of LANDMARKS) {
        const [x, y] = P(l.x, l.z);
        const found = g.progress?.discovered.has(l.id);
        ctx.fillStyle = found ? '#ffd166' : 'rgba(255,255,255,0.45)';
        ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
        if (scale > 0.2) { ctx.font = '700 12px "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(found ? l.name : '???', x, y - 9); }
      }
    }
    // mission markers
    for (const m of this.markers) {
      let [x, y] = P(m.x, m.z);
      if (!big) {
        [x, y] = this.clampMM(x, y, w, h);
      }
      ctx.beginPath(); ctx.arc(x, y, big ? 9 : 7, 0, Math.PI * 2); ctx.fillStyle = m.color || '#ff4d6d'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    }
    if (this.waypoint) {
      let [x, y] = P(this.waypoint.x, this.waypoint.z);
      if (!big) [x, y] = this.clampMM(x, y, w, h);
      ctx.fillStyle = '#ff4d6d'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 7, y - 16); ctx.lineTo(x + 7, y - 16); ctx.closePath(); ctx.fill();
    }
    g.underworld?.drawMap(ctx, P, big);
    g.heists?.drawMap(ctx, P, big);
    g.crime?.drawMap(ctx, P, big);
    g.story?.drawMap(ctx, P, big);
    // friends
    g.remotes?.forEach((r) => {
      const [x, y] = P(r.x, r.z);
      drawArrow(ctx, x, y, r.mapAngle(), '#3fe0d0', big ? 10 : 7);
      if (big) { ctx.fillStyle = '#3fe0d0'; ctx.font = '700 13px "Noto Sans KR", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(r.name, x, y - 14); }
    });
  }

  // Keep a marker inside the (rotated) rectangular radar: clamp in screen space.
  clampMM(x, y, w, h) {
    const r = this._mmRot || 0, c = Math.cos(r), s = Math.sin(r);
    let dx = x - w / 2, dy = y - h / 2;
    let sx = dx * c - dy * s, sy = dx * s + dy * c;
    const mx = w / 2 - 10, my = h / 2 - 10;
    const k = Math.min(1, mx / Math.max(1e-6, Math.abs(sx)), my / Math.max(1e-6, Math.abs(sy)));
    if (k < 1) { sx *= k; sy *= k; }
    dx = sx * c + sy * s; dy = -sx * s + sy * c;
    return [w / 2 + dx, h / 2 + dy];
  }

  drawMinimap() {
    const g = this.game, ctx = this.mmCtx, w = this.mm.width, h = this.mm.height;
    const f = this.focus();
    const speed = f.speed || 0;
    const scale = clamp(1.25 - speed * 0.012, 0.6, 1.25); // px per meter
    const yaw = g.camRig.yaw;
    const phi = Math.atan2(Math.cos(yaw), Math.sin(yaw));
    const rot = -Math.PI / 2 - phi;
    this._mmRot = rot;
    ctx.fillStyle = '#1b6f95'; ctx.fillRect(0, 0, w, h);
    this.map.drawRegion(ctx, w, h, f.x, f.z, scale, rot);
    ctx.save();
    ctx.translate(w / 2, h / 2); ctx.rotate(rot); ctx.translate(-w / 2, -h / 2);
    const P = (x, z) => [w / 2 + (x - f.x) * scale, h / 2 + (z - f.z) * scale];
    // overlay drawn rotated; markers clamp to circle in rotated space too
    this.drawOverlay(ctx, P, scale, w, h, false);
    ctx.restore();
    // player arrow (heading relative to camera)
    const heading = (f === g.player ? g.player.yaw : f.yaw);
    const rel = (yaw - heading);
    drawArrow(ctx, w / 2, h / 2, rel, '#ffffff', 9);
    // north marker
    const nAng = rot - Math.PI / 2;
    let nx = w / 2 + Math.cos(nAng) * 400, ny = h / 2 + Math.sin(nAng) * 400;
    { const k = Math.min((w / 2 - 12) / Math.max(1e-6, Math.abs(nx - w / 2)), (h / 2 - 12) / Math.max(1e-6, Math.abs(ny - h / 2))); nx = w / 2 + (nx - w / 2) * k; ny = h / 2 + (ny - h / 2) * k; }
    ctx.fillStyle = '#ff4d6d'; ctx.font = '800 13px Outfit'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny);
  }

  drawSpeedo(v) {
    const ctx = this.spCtx, w = this.sp.width, h = this.sp.height;
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, r = 92;
    const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a1); ctx.strokeStyle = 'rgba(10,16,30,0.75)'; ctx.lineWidth = 16; ctx.stroke();
    const rpm = clamp(v.rpm, 0, 1.05);
    const grad = ctx.createLinearGradient(0, h, w, 0); grad.addColorStop(0, '#3fe0d0'); grad.addColorStop(0.7, '#ffd166'); grad.addColorStop(1, '#ff4d6d');
    ctx.beginPath(); ctx.arc(cx, cy, r, a0, a0 + (a1 - a0) * rpm); ctx.strokeStyle = grad; ctx.lineWidth = 10; ctx.stroke();
    // ticks
    for (let i = 0; i <= 10; i++) {
      const a = a0 + (a1 - a0) * i / 10;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14)); ctx.lineTo(cx + Math.cos(a) * (r - 22), cy + Math.sin(a) * (r - 22));
      ctx.strokeStyle = i >= 8 ? '#ff4d6d' : 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    }
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    const g = this.game;
    if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) $('subtitle').hidden = true; }
    if (this.bigT > 0) { this.bigT -= dt; if (this.bigT <= 0) $('bigMsg').hidden = true; }
    if (this.mapOpen) this.drawBigMap();
    if (g.titleMode) return;
    // prompt
    const reqs = this.promptReqs ? [...this.promptReqs.values()].sort((a, b) => b.prio - a.prio).slice(0, 2) : [];
    const box = $('prompt');
    if (reqs.length && !this.panelOpen && !this.mapOpen) {
      box.hidden = false;
      const key = (a) => g.input.isTouch ? ({ interact: 'E', enter: '탑승' }[a] || 'E') : g.input.keyLabel(a);
      $('promptKey').textContent = key(reqs[0].action);
      $('promptText').textContent = reqs[0].text;
      const second = reqs[1];
      $('promptKey2').hidden = $('promptText2').hidden = !second;
      if (second) { $('promptKey2').textContent = key(second.action); $('promptText2').textContent = second.text; }
    } else box.hidden = true;
    this.promptReqs?.clear();
    // keys
    const inp = g.input;
    if (!this.panelOpen && !this.chatOpen) {
      if (inp.pressed('map')) { if (this.mapOpen) this.closeMap(); else this.openMap(); }
      if (!this.mapOpen) {
        if (inp.pressed('pause')) this.pause();
        if (inp.pressed('chat')) this.openChat();
      }
    } else if (this.mapOpen && inp.pressed('map')) this.closeMap();
    // GPS route refresh while moving
    if (this.waypoint) {
      this.routeT -= dt;
      const f = this.focus();
      if (Math.hypot(f.x - this.waypoint.x, f.z - this.waypoint.z) < 25) { this.toast('목적지에 도착했어요', 'good'); this.clearWaypoint(); }
      else if (this.routeT <= 0) { this.routeT = 2.5; this.route = g.net.route(f.x, f.z, this.waypoint.x, this.waypoint.z); }
    }
    // HUD at ~15 Hz
    this.hudT -= dt;
    if (this.hudT > 0) return;
    this.hudT = 0.066;
    const st = g.state;
    $('hudMoney').textContent = formatMoney(st.money);
    $('hudTime').textContent = g.env.timeString;
    $('hudWeather').textContent = WEATHERS[g.env.weather].name + ' · ' + g.env.periodName;
    const pg = g.progress;
    if (pg) { $('hudLevel').textContent = 'Lv ' + st.level; $('hudXp').style.width = Math.round(pg.levelFrac() * 100) + '%'; }
    const v = g.player.vehicle || g.player.passengerOf;
    const sp = $('speedo');
    if (v) {
      sp.hidden = false;
      $('spdVal').textContent = Math.round(Math.abs(v.speedSigned || v.speed || 0) * 3.6);
      $('spdGear').textContent = v.reversing ? 'R' : (v.speed || 0) < 0.5 ? 'N' : String(v.gear || 1);
      $('spdCar').textContent = (v.model.ko || v.model.name) + (g.player.passengerOf ? ' (동승)' : '');
      $('spdDmg').style.width = Math.round((1 - (v.damage || 0)) * 100) + '%';
      $('spdDmg').style.background = v.damage > 0.6 ? '#ff4d6d' : v.damage > 0.3 ? '#ffd166' : '#5fe08a';
      $('indL').classList.toggle('on', !!(v.indL || v.hazard) && (g.time * 2.6) % 1 < 0.55);
      $('indR').classList.toggle('on', !!(v.indR || v.hazard) && (g.time * 2.6) % 1 < 0.55);
      $('indHead').classList.toggle('on', !!v.lights);
      this.drawSpeedo(v);
    } else sp.hidden = true;
    $('stamina').style.opacity = !v && g.player.stamina < 0.99 ? '1' : '0';
    $('staminaBar').style.width = Math.round(g.player.stamina * 100) + '%';
    this.drawMinimap();
    const f = this.focus();
    const d = districtAt(f.x, f.z);
    $('mmDistrict').textContent = DISTRICTS[d]?.name || '';
    const now = performance.now();
    if (!this._streetT || now - this._streetT > 700) {
      this._streetT = now;
      const e = g.net.nearestEdge(f.x, f.z, 30);
      $('mmStreet').textContent = e ? e.edge.name : '';
    }
    const fm = $('fpsMeter');
    fm.hidden = !g.settings.showFps;
    if (g.settings.showFps) fm.textContent = `${Math.round(g.fps)} FPS · ${g.renderer.info.render.calls} draws · ${Math.round(g.renderer.info.render.triangles / 1000)}k tris · 해상도 ${Math.round(g.renderScale * 100)}%`;
  }
}

function fmtT(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
export { esc, fmtT };
void WORLD; void log;
