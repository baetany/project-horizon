// Story mode: "NOVA CITY: HORIZON". Seven chapters told with portrait
// dialogue and cinematic framing, built on the mission system (HUD,
// beacons, fail/retry) and the street-action systems (wanted level,
// police, weapons). Each chapter is a list of steps run in order.
import { Human, advanceGait } from '../player/human.js';
import { clamp, damp, dampAngle, wrapAngle } from '../utils/math.js';
import { bus } from '../core/log.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const CAST = {
  maya: { name: '마야', av: 'f_casual6', role: '네온 개러지 정비사' },
  theo: { name: '테오 삼촌', av: 'm_elder', role: '네온 개러지 사장' },
  victor: { name: '빅터 케인', av: 'm_business1', role: '케인 홀딩스 회장' },
  jet: { name: '제트', av: 'm_casual8', role: '스트리트 레이서' },
  hana: { name: '서하나', av: 'f_business2', role: 'NCPD 강력계 형사' },
  lena: { name: '레나', av: 'f_party1', role: '케인의 비서' },
  guard: { name: '경비원', av: 'm_business2', role: '' },
};

// ------------------------------------------------------------------ chapters
// Locations are resolved at run time: 'poi:<id>', [x, z], or {road: [x, z]}
// (the nearest curb spot of a normal road near that point).
export const CHAPTERS = [
  {
    id: 'c1', title: '1장. 귀향', sub: '네온 개러지', start: 'poi:home', startOff: [6, 4], money: 800, xp: 120,
    steps: [
      ['card'],
      ['say', [['maya', '야, 진짜 노바 시티 왔구나! 공항에서 바로 온 거야?'], ['me', '응. 짐 풀자마자 전화했네.'], ['maya', '테오 삼촌 개러지로 와 줄래? 일이 좀 꼬였어. 와서 얘기할게.']], { phone: true }],
      ['actor', 'maya', 'garage', [-2.5, 2], 0.6, 'idle'],
      ['actor', 'theo', 'garage', [2.5, 2.2], -0.6, 'wait'],
      ['goto', 'garage', 9, '테오 삼촌의 네온 개러지로 가기', { stop: true, hint: '집 앞에 세워 둔 내 차에 F로 타세요. 노란 경로를 따라가면 돼요. 지도는 M' }],
      ['say', [['theo', '왔구나. 많이 컸네. 미안하다, 오자마자 이런 꼴을 보여서.'], ['maya', '빅터 케인 알지? 오션 드라이브 재개발한다는 부동산 재벌.'], ['theo', '그 사람이 이 개러지 땅을 원해. 거절했더니 은행 대출이 갑자기 전부 회수됐어.'], ['maya', '그리고 어젯밤엔 삼촌 말린 63을 담보라면서 끌고 갔어.'], ['me', '그냥 가져갔다고? 경찰은 뭐 하고?'], ['theo', '케인 돈 받는 경찰이 한둘이 아니란다. 일단 급한 불부터 끄자. 손님 차 배달이 하나 있어.'], ['maya', '반타 GT야. 흠집 하나라도 나면 수리비가 배달비보다 비싸. 알지?']], { focus: 'theo' }],
      ['car', 'cust', 'vanta', 'garage', [8, 10], { color: '#121316' }],
      ['enter', 'cust', '손님 차 (반타 GT)에 타기 (F)'],
      ['deliver', 'cust', { road: [925, -110] }, 9, '오션 드라이브 호텔까지 흠집 없이 배달', { time: 210, maxDamage: 0.35 }],
      ['actor', 'lena', { road: [925, -110] }, [0, 3], Math.PI, 'phone'],
      ['exit'],
      ['say', [['lena', '케인 회장님 차 맞죠? 수고했어요.'], ['lena', '아, 네온 개러지 분이시구나. 회장님이 그 땅 얘기만 나오면 표정이 안 좋던데.'], ['lena', '이건 팁. 그리고 조심해요. 회장님은 원하는 건 꼭 가져가는 사람이거든요.']], { focus: 'lena' }],
      ['remove', 'cust'], ['unactor', 'lena'],
    ],
  },
  {
    id: 'c2', title: '2장. 담보', sub: '말린 63을 되찾아라', start: 'garage', startOff: [-6, 5], money: 1500, xp: 180,
    steps: [
      ['card'],
      ['say', [['maya', '말린 위치 찾았어. 케인 홀딩스 항만 야적장.'], ['theo', '무리하지 마라. 차만 가지고 나오면 돼.'], ['maya', '경비가 경찰에 바로 신고할 거야. 차 타자마자 경찰 따돌릴 준비 해.'], ['maya', '총포상에서 방탄복이라도 하나 사 두는 게 좋을걸. 지도에 W 표시야.']], { focus: 'maya' }],
      ['car', 'marlin', 'marlin', { road: [1000, 760] }, [0, 0], { color: '#8a1f2b' }],
      ['goto', { road: [1000, 760] }, 30, '항만 야적장으로 가기'],
      ['enter', 'marlin', '말린 63 되찾기'],
      ['wanted', 'carjack', 2, '경비원: 야! 그 차 세워! 경찰 불러!'],
      ['lose', '경찰 따돌리기'],
      ['deliver', 'marlin', 'garage', 9, '말린을 네온 개러지로 가져가기', { maxDamage: 0.8 }],
      ['exit'],
      ['say', [['theo', '...이 차, 네 아빠랑 같이 고친 차야. 고맙다.'], ['maya', '키는 네가 가져. 삼촌이 그러래.'], ['theo', '케인이 가만있진 않을 거다. 몸조심해라.']], { focus: 'theo' }],
      ['gift', 'marlin'],
    ],
  },
  {
    id: 'c3', title: '3장. 제트', sub: '스트리트 밋', start: 'poi:race', startOff: [-8, -6], money: 900, xp: 200,
    steps: [
      ['card'],
      ['actor', 'jet', 'poi:race', [-8, -9], 0, 'idle'],
      ['say', [['jet', '네가 케인 야적장을 털었다는 그 친구?'], ['me', '털었다기보다... 우리 차를 찾아온 거지.'], ['jet', '제트. 케인 밑에서 차 옮기는 일을 했었어. 이제 그만두고 싶어.'], ['jet', '내 말 믿고 싶으면 따라와. 놓치면 거기서 끝이야.']], { focus: 'jet' }],
      ['unactor', 'jet'],
      ['car', 'jetcar', 'vanta', 'poi:race', [-6, -14], { color: '#2fd06a' }],
      ['car', 'ride', 'pico', 'poi:race', [-12, -16], { color: '#f2c230', skipIfCar: true }],
      ['enterAny', '차에 타기'],
      ['follow', 'jetcar', { road: [935, 930] }, { speed: 34, maxD: 320, obj: '제트 따라가기', via: [{ road: [520, 262] }, { road: [938, 262] }] }],
      ['say', [['jet', '봤지? 저 아래 부두 창고들. 케인이 훔친 차를 번호판만 바꿔서 해외로 보내.'], ['jet', '경찰 안에도 케인 사람이 있어. 근데 전부는 아니야.'], ['jet', '서하나 형사. 선라이즈 커피에서 자주 봐. 그 사람한테 가 봐.']], { focus: 'jetcar' }],
      ['remove', 'jetcar'], ['remove', 'ride', true],
    ],
  },
  {
    id: 'c4', title: '4장. 증거', sub: '서하나 형사', start: 'poi:cafe', startOff: [-6, 6], money: 2200, xp: 260,
    steps: [
      ['card'],
      ['actor', 'hana', 'poi:cafe', [-6, 9], Math.PI, 'drink'],
      ['say', [['hana', '제트한테 얘기 들었어요. 서하나, NCPD 강력계.'], ['hana', '케인을 잡으려면 확실한 증거가 필요해요. 항구 부두 창고에 도난 차량 서류가 있어요.'], ['hana', '번호판, 위조 서류, 선적 명세서. 세 군데를 찍고 바로 빠져나와요.'], ['me', '들키면?'], ['hana', '그럼 난 당신을 모르는 사람인 거죠.']], { focus: 'hana' }],
      ['hold', [1006, 734], 4, 2.5, '증거 촬영 1/3 (E 길게 누르기)'],
      ['hold', [1062, 734], 4, 2.5, '증거 촬영 2/3 (E 길게 누르기)'],
      ['hold', [1038, 854], 4, 2.5, '증거 촬영 3/3 (E 길게 누르기)'],
      ['wanted', 'robbery', 3, '경보가 울린다! 케인의 사설 경비가 경찰을 불렀다'],
      ['lose', '경찰 따돌리기'],
      ['goto', 'poi:cafe', 10, '서하나 형사에게 돌아가기', { stop: true }],
      ['say', [['hana', '좋아요. 이걸로 수사를 정식으로 열 수 있어요.'], ['hana', '케인이 눈치채기 전에 움직여야 해요. 연락할게요.']], { focus: 'hana' }],
      ['unactor', 'hana'],
    ],
  },
  {
    id: 'c5', title: '5장. 미행', sub: '검은 리젠트', start: 'poi:novaTower', startOff: [10, -14], money: 1800, xp: 280,
    steps: [
      ['card'],
      ['say', [['hana', '케인이 지금 노바 타워에서 나와요. 검은 리젠트.'], ['hana', '너무 가까이 붙으면 들켜요. 너무 멀어지면 놓치고요.'], ['me', '알았어. 어디로 가는지만 보면 되지?']], { phone: true }],
      ['car', 'limo', 'regent', 'poi:novaTower', [4, -16], { color: '#121316' }],
      ['car', 'ride', 'orion', 'poi:novaTower', [16, -16], { color: '#3c3f45', skipIfCar: true }],
      ['enterAny', '차에 타기'],
      ['follow', 'limo', { road: [330, -720] }, { speed: 17, tail: true, minD: 14, maxD: 170, obj: '케인의 리젠트 미행' }],
      ['say', [['victor', '그 개러지 놈들 때문에 선적이 두 번이나 밀렸어.'], ['victor', '금요일에 타워 금고에서 장부를 옮긴다. 그 전에 전부 정리해.'], ['hana', '다 들었어요. 장부... 장부가 타워 금고에 있어요.']], { focus: 'limo', phone: true }],
      ['remove', 'limo'], ['remove', 'ride', true],
    ],
  },
  {
    id: 'c6', title: '6장. 준비', sub: '도주 차량', start: 'garage', startOff: [6, -5], money: 1200, xp: 260,
    steps: [
      ['card'],
      ['actor', 'jet', 'garage', [0, 3.5], Math.PI, 'idle'],
      ['say', [['maya', '타워 금고를 털자고? 미쳤어?'], ['jet', '장부만 꺼내면 돼. 대신 도주 차가 필요해. 케스트렐 R9.'], ['jet', '럭셔리 힐스 쇼룸 앞에 한 대 서 있어. 경보는 울릴 거야.'], ['theo', '총은 최후의 수단이다. 알겠지?'], ['jet', '그래도 맨손은 곤란하지. 이거 받아.']], { focus: 'jet' }],
      ['give', 'pistol', 60, 0.6],
      ['car', 'getaway', 'kestrel', { road: [455, -650] }, [0, 0], { color: '#121316' }],
      ['goto', { road: [455, -650] }, 25, '럭셔리 힐스 쇼룸으로 가기'],
      ['enter', 'getaway', '케스트렐 R9 훔치기'],
      ['wanted', 'carjack', 1, '쇼룸 경보가 울린다'],
      ['lose', '경찰 따돌리기'],
      ['deliver', 'getaway', 'garage', 9, '케스트렐을 개러지로 가져가기', { maxDamage: 0.5 }],
      ['exit'],
      ['say', [['maya', '좋아, 상태 괜찮네. 오늘 밤에 들어가자.'], ['jet', '내가 뒷문에서 기다릴게.']], { focus: 'maya' }],
      ['unactor', 'jet'], ['keep', 'getaway'],
    ],
  },
  {
    id: 'c7', title: '7장. 호라이즌', sub: '노바 타워 습격', start: 'garage', startOff: [-6, -5], money: 25000, xp: 600,
    steps: [
      ['card'],
      ['hour', 22],
      ['say', [['maya', '준비됐어. 타워 보안 카메라는 내가 1분 동안 끌게.'], ['jet', '난 타워 뒤편에서 대기할게.'], ['theo', '...꼭 살아서 돌아와라.']], { focus: 'maya' }],
      ['goto', 'poi:novaTower', 8, '노바 타워로 가기 (걸어서 들어가야 해요)', { foot: true }],
      ['wanted', 'robbery', 0, '마야: 카메라 끊었어. 지금이야!'],
      ['hold', 'poi:novaTower', 5, 12, '금고 열기 (E 길게 누르기)', { alarmAt: 0.35, alarm: 4 }],
      ['say', [['maya', '경보 울렸어! 장부 챙겼으면 빨리 나와!'], ['jet', '경찰 헬기까지 떴어. 일단 따돌려!']], { phone: true }],
      ['lose', '경찰과 헬기 따돌리기'],
      ['goto', 'garage', 10, '네온 개러지로 돌아가기', { stop: true }],
      ['actor', 'hana', 'garage', [0, 4], Math.PI, 'idle'],
      ['say', [['hana', '장부 확인했어요. 케인 체포 영장이 나왔어요. 이번엔 아무도 못 덮어요.'], ['theo', '개러지를... 지켰구나.'], ['jet', '이제 진짜 레이스나 하자고.'], ['maya', '노바 시티에 온 걸 환영해. 진짜로.']], { focus: 'hana' }],
      ['unactor', 'hana'],
      ['credits'],
    ],
  },
];

// ------------------------------------------------------------------ dialogue UI
class Dialog {
  constructor(game) {
    this.game = game;
    const d = document.createElement('div');
    d.id = 'dialog'; d.hidden = true;
    d.innerHTML = '<div class="lb top"></div><div class="lb bot"></div><div class="dl-box"><div class="dl-face"><img alt=""></div><div class="dl-body"><div class="dl-name"><b></b><span></span></div><div class="dl-text"></div></div><div class="dl-hint">클릭 또는 Space</div></div>';
    $('hud').parentElement.appendChild(d);
    this.el = d;
    this.queue = null;
    const adv = (e) => {
      if (!this.queue) return;
      if (e.type === 'keydown' && !['Space', 'Enter', 'KeyE', 'KeyF', 'NumpadEnter'].includes(e.code)) return;
      e.preventDefault?.(); e.stopPropagation?.();
      this.advance();
    };
    addEventListener('keydown', adv, true);
    // Clicks advance too. While the mouse is locked they arrive on the canvas,
    // so listen on the window instead of the dialog itself.
    addEventListener('mousedown', (e) => { if (this.queue && (document.pointerLockElement || this.el.contains(e.target))) adv(e); }, true);
  }
  open(lines, opts, done) {
    const g = this.game;
    this.queue = lines.slice(); this.opts = opts || {}; this.done = done;
    this.el.hidden = false; this.el.classList.toggle('phone', !!this.opts.phone);
    document.body.classList.add(this.opts.phone ? 'talk-phone' : 'talk-cine');
    requestAnimationFrame(() => this.el.classList.add('on'));
    g.input.enabled = false;
    this.next();
  }
  next() {
    const line = this.queue.shift();
    if (!line) return this.close();
    const [who, text] = line;
    const g = this.game;
    const c = who === 'me' ? { name: (g.settings.playerName || '').trim() || '나', av: g.state.outfit?.avatar || 'm_casual4', role: '' } : CAST[who] || { name: who, av: null, role: '' };
    const box = this.el.querySelector('.dl-box');
    box.classList.toggle('me', who === 'me');
    const img = this.el.querySelector('.dl-face img');
    if (c.av) { img.src = 'assets/people/faces/' + c.av + '.webp'; img.parentElement.hidden = false; } else img.parentElement.hidden = true;
    this.el.querySelector('.dl-name b').textContent = c.name;
    this.el.querySelector('.dl-name span').textContent = c.role || '';
    this.full = text; this.shown = 0; this.t = 0;
    this.textEl = this.el.querySelector('.dl-text');
    this.textEl.textContent = '';
    this.speaker = who;
    g.audio?.sfx('tick');
  }
  advance() {
    if (this.shown < this.full.length) { this.shown = this.full.length; this.textEl.textContent = this.full; return; }
    this.next();
  }
  update(dt) {
    if (!this.queue) return;
    if (this.shown < this.full.length) {
      this.t += dt;
      const n = Math.min(this.full.length, Math.floor(this.t * 38));
      if (n !== this.shown) { this.shown = n; this.textEl.textContent = this.full.slice(0, n); }
    }
  }
  close() {
    const g = this.game;
    this.queue = null;
    this.el.classList.remove('on');
    document.body.classList.remove('talk-phone', 'talk-cine');
    setTimeout(() => { if (!this.queue) this.el.hidden = true; }, 350);
    g.input.enabled = true;
    const d = this.done; this.done = null;
    d?.();
  }
  get open_() { return !!this.queue; }
}

// ------------------------------------------------------------------ system
export class StorySystem {
  constructor(game) {
    this.game = game;
    this.chapters = CHAPTERS;
    this.dialog = new Dialog(game);
    this.actors = new Map();   // name -> {h, x, z}
    this.cine = null;          // cinematic camera
    game.missions.m_story = (m, opts) => this.run(m, opts);
    bus.on('respawn', () => this.cine = null);
    // a failed chapter can be retried from its start, like a checkpoint
    bus.on('missionFail', (kind) => { if (kind === 'story' && this.ctx) this.retry = { ch: this.ctx.ch, t: 0 }; });
  }

  updateRetry(dt) {
    const g = this.game, r = this.retry;
    if (!r) return;
    if (g.missions.cur) { this.retry = null; return; }
    if (g.crime?.endKind || g.ui.panelOpen) return;
    r.t += dt;
    if (r.t > 20) { this.retry = null; return; }
    g.ui.prompt('interact', `${CHAPTERS[r.ch].title} 다시 시도 (${Math.ceil(20 - r.t)})`, 5);
    if (!g.input.pressed('interact')) return;
    this.retry = null;
    const st = this.startOf(r.ch), v = g.player.vehicle;
    g.crime?.clearWanted?.(true);
    if (v) { v.x = st.x; v.z = st.z + 4; v.y = g.ground.at(v.x, v.z, 999); v.vx = v.vz = 0; v.speed = 0; }
    else g.player.place(st.x, st.z + 2, 0);
    g.missions.start('story', { ch: r.ch });
  }

  get S() {
    const s = this.game.state;
    if (!s.story) s.story = { ch: 0, done: [] };
    return s.story;
  }

  // -------------------------------------------------- locations
  where(spec, off = [0, 0]) {
    const g = this.game;
    let p = null;
    if (spec === 'garage') spec = 'poi:modShop';
    if (typeof spec === 'string' && spec.startsWith('poi:')) {
      const q = g.city.pois[spec.slice(4)];
      p = q ? { x: q.x, z: q.z } : { x: 0, z: 0 };
    } else if (Array.isArray(spec)) p = { x: spec[0], z: spec[1] };
    else if (spec && spec.road) {
      const k = spec.road.join(',');
      this._road = this._road || {};
      if (!this._road[k]) {
        const r = g.missions.roadPointNear(spec.road[0], spec.road[1], 0, 45);
        this._road[k] = r ? { x: r.x, z: r.z, road: r.road } : { x: spec.road[0], z: spec.road[1] };
      }
      p = { ...this._road[k] };
    } else if (spec && spec.x !== undefined) p = { x: spec.x, z: spec.z };
    else p = { x: 0, z: 0 };
    return { x: p.x + off[0], z: p.z + off[1], road: p.road };
  }

  // A spot that is actually reachable: out of buildings and water. Cars go
  // to the nearest kerb lane, people to the nearest open pavement.
  free(p, car) {
    const g = this.game;
    const bad = (x, z) => g.col.insideBuilding(x, z, car ? 1.6 : 0.7) || g.ground.at(x, z, 999) < -0.4;
    if (!bad(p.x, p.z)) return p;
    if (car) {
      for (let i = 0; i < 4; i++) {
        const r = g.missions.roadPointNear(p.x, p.z, 0, 30 + i * 15);
        if (r && !bad(r.road.x, r.road.z)) return { x: r.road.x, z: r.road.z, road: r.road };
      }
    }
    for (let rad = 2; rad < 70; rad += 2) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, x = p.x + Math.sin(a) * rad, z = p.z + Math.cos(a) * rad;
        if (!bad(x, z)) return { x, z };
      }
    }
    return p;
  }

  startOf(ch) { const C = CHAPTERS[ch]; return this.where(C.start, C.startOff || [0, 0]); }

  // -------------------------------------------------- actors
  placeActor(name, at, off, yaw, state) {
    const g = this.game, c = CAST[name];
    const p = this.free(this.where(at, off), false);
    if (c?.av) g.avatars?.request?.(c.av, true); // the cast downloads ahead of passers-by
    let a = this.actors.get(name);
    if (!a) {
      const h = new Human(name.length * 977 + 13, { avatar: c?.av, sex: c?.av?.[0] || 'm' });
      h.priority = 1;
      a = { h };
      this.actors.set(name, a);
    }
    a.h.x = p.x; a.h.z = p.z; a.h.y = g.ground.at(p.x, p.z, 999);
    a.h.yaw = yaw || 0; a.h.state = state || 'idle'; a.h.idleClip = state === 'wait' ? 'wait' : null; a.h.speed = 0;
    a.base = state || 'idle';
  }

  // -------------------------------------------------- running a chapter
  run(m, opts) {
    const g = this.game, ch = opts.ch | 0, C = CHAPTERS[ch];
    m.title = C.title + ' · ' + C.sub;
    m.recId = 'story_' + C.id;
    const ctx = { ch, C, m, cars: {}, keep: new Set() };
    this.ctx = ctx;
    let i = -1, cur = null;
    const next = () => {
      cur?.end?.();
      i++;
      ctx.i = i; ctx.type = C.steps[i]?.[0] || 'end';
      if (i >= C.steps.length) { cur = null; this.finish(ctx); return; }
      cur = this.step(C.steps[i], ctx) || { update: () => true };
      cur.begin?.();
    };
    m.step = (dt) => {
      if (!cur) next();
      if (!cur) return;
      const r = cur.update?.(dt);
      if (r === true) next();
      else if (typeof r === 'string') g.missions.fail(r);
    };
    m.onExit = () => cur?.onExit?.();
    m.cleanup = () => {
      cur?.end?.();
      this.cine = null;
      if (this.dialog.open_) this.dialog.close();
      for (const [k, v] of Object.entries(ctx.cars)) if (!ctx.keep.has(k) && !v.owned && g.player.vehicle !== v) g.vehicles.remove(v);
      this.ctx = null;
    };
  }

  finish(ctx) {
    const g = this.game, S = this.S, C = ctx.C;
    if (!S.done.includes(C.id)) S.done.push(C.id);
    S.ch = Math.max(S.ch, ctx.ch + 1);
    g.missions.complete(C.money, C.xp, C.title);
    g.saves?.autosave?.('story');
  }

  // Build one step controller.
  step(def, ctx) {
    const g = this.game, m = ctx.m, [type, ...a] = def;
    const focus = () => g.player.vehicle || g.player;
    const near = (p, r) => Math.hypot(focus().x - p.x, focus().z - p.z) < r;
    switch (type) {
      case 'card': return { begin: () => { g.ui.big(ctx.C.title, ctx.C.sub, 3.2); g.audio?.sfx('missionStart'); }, update: () => true };
      case 'hour': return { update: () => { g.env.setHour(a[0]); return true; } };
      case 'say': {
        const [lines, o = {}] = a;
        let done = false;
        return {
          begin: () => {
            m.obj = '대화 중'; m.targets = [];
            if (o.focus) this.cine = { who: o.focus, t: 0 };
            // a conversation on foot is framed as a two-shot: the player steps up to the speaker
            const a = o.focus && this.actors.get(o.focus), P = g.player;
            if (a && !P.vehicle && !o.phone) {
              const dx = P.x - a.h.x, dz = P.z - a.h.z, dl = Math.hypot(dx, dz);
              if (dl > 2.6 || dl < 1.2) {
                const ux = dl > 0.1 ? dx / dl : Math.sin(a.h.yaw), uz = dl > 0.1 ? dz / dl : Math.cos(a.h.yaw);
                P.place(a.h.x + ux * 2.1, a.h.z + uz * 2.1, Math.atan2(-ux, -uz));
              } else P.yaw = P.human.yaw = Math.atan2(-dx, -dz);
              a.h.yaw = Math.atan2(P.x - a.h.x, P.z - a.h.z);
            }
            this.dialog.open(lines, o, () => { done = true; });
          },
          update: () => done,
          end: () => { this.cine = null; },
        };
      }
      case 'actor': return { update: () => { this.placeActor(a[0], a[1], a[2] || [0, 0], a[3], a[4]); return true; } };
      case 'unactor': return { update: () => { this.actors.delete(a[0]); return true; } };
      case 'car': {
        const [name, model, at, off, o = {}] = a;
        return {
          update: () => {
            if (o.skipIfCar && g.player.vehicle) return true;
            const w = this.where(at, off);
            const p = this.free(w.road && (off[0] || off[1]) === 0 ? w.road : w, true);
            const pt = g.net.nearestEdge(p.x, p.z, 40);
            const yaw = pt ? Math.atan2(pt.dx, pt.dz) : 0;
            const v = g.vehicles.spawn(model, { x: p.x, z: p.z, yaw, kind: 'parked', color: o.color });
            v.story = true;
            ctx.cars[name] = v;
            return true;
          },
        };
      }
      case 'remove': return { update: () => { const v = ctx.cars[a[0]]; if (v && g.player.vehicle !== v) g.vehicles.remove(v); else if (v && !a[1]) { /* keep the one we're in */ } return true; } };
      case 'keep': return { update: () => { ctx.keep.add(a[0]); return true; } };
      case 'enter': {
        const [name, obj] = a;
        return {
          update: () => {
            const v = ctx.cars[name];
            if (!v || v.removed || v.burnt) return '목표 차량이 망가졌어요';
            m.obj = obj; m.targets = [{ x: v.x, z: v.z, color: 0x3fe0d0, mapColor: '#3fe0d0' }];
            return g.player.vehicle === v;
          },
        };
      }
      case 'enterAny': return { update: () => { m.obj = a[0]; m.targets = []; return !!g.player.vehicle; } };
      case 'exit': return { update: () => { m.obj = '차에서 내리기 (F)'; m.targets = []; return !g.player.vehicle; } };
      case 'goto': {
        const [at, r, obj, o = {}] = a;
        let p;
        return {
          begin: () => { p = this.where(at); g.ui.setWaypoint(p.x, p.z, obj); if (o.hint) g.ui.toast(o.hint, 'info'); },
          update: () => {
            m.obj = obj; m.targets = [{ x: p.x, z: p.z, color: 0xffd166, mapColor: '#ffd166' }];
            if (!near(p, r)) return false;
            if (o.foot && g.player.vehicle) { m.obj = '차에서 내려 걸어서 들어가기'; return false; }
            if (o.stop && g.player.vehicle && g.player.vehicle.speed > 3) { m.obj = '멈추기'; return false; }
            return true;
          },
          end: () => g.ui.clearWaypoint(),
        };
      }
      case 'deliver': {
        const [name, at, r, obj, o = {}] = a;
        let p, t0 = 0;
        return {
          begin: () => { p = this.where(at); g.ui.setWaypoint(p.x, p.z, obj); if (o.time) m.timer = o.time; },
          update: () => {
            const v = ctx.cars[name];
            if (!v || v.removed || v.burnt) return '차가 망가졌어요';
            if (o.maxDamage && v.damage > o.maxDamage) return '차가 너무 많이 망가졌어요';
            if (g.player.vehicle !== v) {
              m.obj = '차로 돌아가기'; m.targets = [{ x: v.x, z: v.z, color: 0x3fe0d0, mapColor: '#3fe0d0' }];
              t0 += 0; return false;
            }
            m.obj = obj + (o.maxDamage ? ` · 손상 ${Math.round(v.damage * 100)}%` : '');
            m.progress = null;
            m.targets = [{ x: p.x, z: p.z, color: 0xffd166, mapColor: '#ffd166' }];
            return near(p, r) && v.speed < 3;
          },
          end: () => { m.timer = null; g.ui.clearWaypoint(); },
        };
      }
      case 'wanted': {
        const [kind, lvl, line] = a;
        return { update: () => { if (lvl > 0) g.crime.raise(kind, lvl); if (line) g.ui.subtitle(line, 3.5); return true; } };
      }
      case 'lose': return { update: () => { m.obj = a[0] + (g.crime.level ? ` (${g.crime.level}성)` : ''); m.targets = []; return g.crime.level === 0; } };
      case 'give': return { update: () => { const [w, ammo, armor] = a; g.crime.give(w, ammo); if (armor) g.crime.S.armor = Math.max(g.crime.S.armor, armor); g.ui.toast('권총 P9와 방탄복을 받았어요 (1~6 숫자키, 우클릭 조준)', 'good'); return true; } };
      case 'gift': return {
        update: () => {
          const v = ctx.cars[a[0]];
          if (v && !v.removed) {
            const s = g.state, uid = 'c' + Date.now().toString(36);
            s.cars.push({ uid, model: v.model.id, color: '#' + v.paint.getHexString(), rim: '#c8ccd2', glow: '', spoiler: false, tint: 0, upgrades: { engine: 0, brakes: 0, grip: 0 }, damage: 0 });
            v.owned = true; v.ownedUid = uid; v.repair?.();
            ctx.keep.add(a[0]);
            g.ui.toast(`${v.model.ko}이(가) 내 차고에 등록됐어요`, 'good');
          }
          return true;
        },
      };
      case 'hold': {
        const [at, r, dur, obj, o = {}] = a;
        let p, t = 0, alarmed = false;
        return {
          begin: () => { p = this.where(at); },
          update: (dt) => {
            m.targets = [{ x: p.x, z: p.z, color: 0xff4d6d, mapColor: '#ff4d6d' }];
            const ok = !g.player.vehicle && near(p, r);
            if (ok) g.ui.prompt('interact', obj.replace(/ \(.*\)$/, ''), 5);
            if (ok && g.input.isDown('interact')) t += dt; else t = Math.max(0, t - dt * 0.5);
            m.obj = obj; m.progress = t / dur;
            if (o.alarmAt && !alarmed && t / dur > o.alarmAt) { alarmed = true; g.crime.raise('robbery', o.alarm); g.ui.subtitle('경보가 울린다!', 2.5); }
            if (t >= dur) { m.progress = null; g.audio?.sfx('checkpoint'); return true; }
            return false;
          },
          end: () => { m.progress = null; },
        };
      }
      case 'follow': {
        const [name, dest, o] = a;
        let p, st = { route: null, ri: 0, routeT: 0 }, badT = 0, closeT = 0, via = [];
        return {
          begin: () => {
            via = (o.via || []).map((q) => this.where(q).road || this.where(q));
            p = this.where(dest);
            // the lead car must be able to reach the end point: snap it to a curb
            if (!p.road) { const r = g.missions.roadPointNear(p.x, p.z, 0, 60); if (r) p = { x: r.x, z: r.z, road: r.road }; }
            if (p.road) p = { x: p.road.x, z: p.road.z, road: p.road };
            const v = ctx.cars[name];
            if (v) { v.kind = 'ai'; v.ctrl.handbrake = 0; }
          },
          update: (dt) => {
            const v = ctx.cars[name], f = focus();
            if (!v || v.removed || v.burnt) return '목표 차량이 사라졌어요';
            const d = Math.hypot(v.x - f.x, v.z - f.z);
            // waypoints first, then the end point
            while (via.length && Math.hypot(v.x - via[0].x, v.z - via[0].z) < 22) { via.shift(); st.routeT = 0; }
            const aim = via[0] || p;
            const left = via.length ? 999 : Math.hypot(v.x - p.x, v.z - p.z);
            let speed = o.speed;
            if (!o.tail) { if (d > 110) speed *= 0.45; if (d > 180) speed = 0; }
            if (!g.player.vehicle) speed = Math.min(speed, d > 60 ? 0 : speed);
            this.drive(v, st, aim.x, aim.z, dt, left < 34 ? Math.min(speed, Math.max(0, left - 6) * 0.5) : speed);
            m.targets = [{ x: v.x, z: v.z, color: 0x3fe0d0, mapColor: '#3fe0d0' }];
            if (o.tail) {
              if (d < o.minD) { closeT += dt; m.obj = `너무 가까워요! 거리를 벌리세요 (${Math.round(d)}m)`; } else { closeT = Math.max(0, closeT - dt); m.obj = `${o.obj} · ${Math.round(d)}m`; }
              if (closeT > 3) return '케인에게 들켰어요';
            } else m.obj = `${o.obj} · ${Math.round(d)}m`;
            if (d > o.maxD) { badT += dt; m.obj = `놓치겠어요! 따라잡으세요 (${Math.round(d)}m)`; } else badT = 0;
            if (badT > (o.tail ? 6 : 10)) return '놓쳤어요';
            if (left < 14 && v.speed < 1.5 && d < 90) { v.kind = 'parked'; v.ctrl.throttle = 0; v.ctrl.handbrake = 1; return true; }
            return false;
          },
        };
      }
      case 'credits': return {
        begin: () => {
          g.ui.big('NOVA CITY: HORIZON', '스토리 완료 · 자유 모드에서 도시를 계속 즐기세요', 7);
          g.audio?.sfx('levelup');
        },
        update: () => true,
      };
      default: return null;
    }
  }

  // Simple road driver for story cars (route + pure pursuit).
  drive(v, st, tx, tz, dt, top) {
    const g = this.game, c = v.ctrl;
    st.routeT -= dt;
    if (!st.route || st.routeT <= 0) { st.routeT = 3; st.route = g.net.route(v.x, v.z, tx, tz); st.ri = 0; }
    let px = tx, pz = tz;
    const P = st.route;
    if (P && P.length > 1) {
      if (st.ri === 0 && P.length > 2 && Math.hypot(P[1][0] - v.x, P[1][1] - v.z) < 9) st.ri = 1;
      while (st.ri < P.length - 2) {
        const a = P[st.ri], b = P[st.ri + 1], dx = b[0] - a[0], dz = b[1] - a[1];
        if ((v.x - a[0]) * dx + (v.z - a[1]) * dz > dx * dx + dz * dz) st.ri++; else break;
      }
      const look = 10 + v.speed * 0.65;
      const a0 = P[st.ri], b0 = P[st.ri + 1], sx = b0[0] - a0[0], sz = b0[1] - a0[1], sl = Math.hypot(sx, sz) || 1;
      let acc = -clamp(((v.x - a0[0]) * sx + (v.z - a0[1]) * sz) / sl, 0, sl);
      px = P[P.length - 1][0]; pz = P[P.length - 1][1];
      for (let i = st.ri; i < P.length - 1; i++) {
        const seg = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
        if (acc + seg > look) { const t = (look - acc) / Math.max(seg, 0.01); px = P[i][0] + (P[i + 1][0] - P[i][0]) * t; pz = P[i][1] + (P[i + 1][1] - P[i][1]) * t; break; }
        acc += seg;
      }
      const hx = px - v.x, hz = pz - v.z, hl = Math.hypot(hx, hz) || 1;
      const lat = st.passT > 0 ? -2.4 : 1.8; // keep right, or swing left to pass
      px += (-hz / hl) * lat; pz += (hx / hl) * lat;
    }
    const err = wrapAngle(Math.atan2(px - v.x, pz - v.z) - v.yaw);
    // pure pursuit steering (smooth at any frame rate)
    const ld = Math.max(6, Math.hypot(px - v.x, pz - v.z));
    const smax = v.model.stats.steer / (1 + Math.max(0, Math.abs(v.speed) - 6) / 26);
    const sT = clamp(-Math.atan2(2 * (v.model.wb || 2.7) * Math.sin(err), ld) / smax, -1, 1);
    c.steer = Math.abs(err) > 1.4 ? Math.sign(-err) : damp(c.steer, sT, 10, dt);
    let target = top;
    if (Math.abs(err) > 0.45) target = Math.min(target, 11);
    if (Math.abs(err) > 1.1) target = Math.min(target, 6);
    let block = Infinity;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), range = 8 + v.speed * 0.6 + v.speed * v.speed / 14;
    g.vehicles.near(v.x, v.z, Math.max(30, range), (o) => {
      if (o === v || o.removed) return;
      const ax = o.x - v.x, az = o.z - v.z, ah = ax * fx + az * fz, lat = Math.abs(ax * fz - az * fx);
      if (ah > 2 && ah < range && lat < 2.3) block = Math.min(block, ah);
    });
    // a car that has stood in our lane for a while gets passed on the left
    // (held up: stopped behind something, or crawling behind a slower car when we want to go fast)
    const held = block < Infinity && (Math.abs(v.speed) < 2 || top > v.speed + 6);
    st.blockT = held ? (st.blockT || 0) + dt : Math.max(0, (st.blockT || 0) - dt * 0.5);
    if (st.blockT > 1.8) { st.passT = 3.5; st.blockT = 0; }
    if (st.passT > 0) { st.passT -= dt; if (block > 2.5 && v.speed < 8) block = Infinity; } // creep round it
    // brake in time: the speed from which we can still stop 5 m short of it
    if (block < Infinity) target = Math.min(target, Math.sqrt(Math.max(0, 12 * (block - 5))));
    const sp = v.speedSigned;
    c.throttle = sp < target ? clamp((target - sp) * 0.3 + 0.2, 0, 1) : 0;
    c.brake = sp > target + 2 ? clamp((sp - target) * 0.15, 0, 1) : 0;
    c.handbrake = target <= 0.1 && sp < 0.5 ? 1 : 0;
    st.stuck = c.throttle > 0.4 && Math.abs(sp) < 0.6 ? (st.stuck || 0) + dt : 0;
    if (st.stuck > 3) { st.stuck = 0; const q = P && P[Math.min(st.ri + 2, P.length - 1)]; if (q) { v.x = q[0]; v.z = q[1]; v.y = g.ground.at(q[0], q[1], 999); v.vx = v.vz = 0; } }
  }

  // -------------------------------------------------- per frame
  update(dt) {
    const g = this.game;
    if (g.titleMode) return;
    this.dialog.update(g.realDt || dt);
    // actors idle around and turn toward the player when close
    for (const a of this.actors.values()) {
      const h = a.h, p = g.player;
      const d = Math.hypot(p.x - h.x, p.z - h.z);
      if (d < 6 && !p.vehicle) h.yaw = dampAngle(h.yaw, Math.atan2(p.x - h.x, p.z - h.z), 3, dt);
      advanceGait(h, dt);
    }
    this.updateRetry(dt);
    // next chapter marker
    const S = this.S;
    if (!g.missions.cur && S.ch < CHAPTERS.length && !g.ui.panelOpen && !g.player.aircraft && !g.player.chute) {
      const st = this.startOf(S.ch);
      const f = g.player.vehicle || g.player;
      const d = Math.hypot(f.x - st.x, f.z - st.z);
      g.missions.beacons.set([{ x: st.x, z: st.z, color: 0xffd166 }], g.ground, g.time);
      this._beacon = true;
      if (d < (g.player.vehicle ? 10 : 5)) {
        if (g.player.vehicle && g.player.vehicle.speed > 3) g.ui.prompt('interact', '멈추면 스토리를 시작할 수 있어요', 4);
        else {
          g.ui.prompt('interact', `스토리 ${CHAPTERS[S.ch].title} 시작`, 4);
          if (g.input.pressed('interact')) g.missions.start('story', { ch: S.ch });
        }
      }
    } else if (this._beacon && !g.missions.cur) { g.missions.beacons.set([], g.ground, 0); this._beacon = false; }
  }

  // Cinematic framing of the speaker during dialogue.
  lateUpdate(dt) {
    const g = this.game, c = this.cine;
    if (!c) { if (this._cineOn) { g.debugCam = null; this._cineOn = false; } return; }
    let tx, ty, tz, yaw;
    const a = this.actors.get(c.who);
    const car = this.ctx?.cars?.[c.who];
    if (a) { tx = a.h.x; ty = a.h.y + 1.55; tz = a.h.z; yaw = a.h.yaw; }
    else if (car) { tx = car.x; ty = car.y + 1.2; tz = car.z; yaw = car.yaw; }
    else return;
    c.t += g.realDt || dt;
    const p = g.player.vehicle || g.player;
    // over-the-shoulder two-shot: camera behind the player, looking at the speaker
    const dx = tx - p.x, dz = tz - p.z, dl = Math.hypot(dx, dz) || 1;
    const ux = dx / dl, uz = dz / dl;
    const back = car ? 9 : 1.9, side = car ? 3.5 : 1.15;
    let cx = p.x - ux * back + -uz * side * -1, cz = p.z - uz * back + ux * side * -1;
    let cy = (p.y || 0) + (car ? 3.2 : 1.66);
    // keep the camera out of walls: pull it in towards the player
    const py = (p.y || 0) + 1.5;
    const tw = g.col?.raycast ? g.col.raycast(p.x, py, p.z, cx, cy, cz, 0.25) : 1;
    if (tw < 1) { const k2 = Math.max(0.15, tw * 0.85); cx = p.x + (cx - p.x) * k2; cy = py + (cy - py) * k2; cz = p.z + (cz - p.z) * k2; }
    const lyaw = Math.atan2(tx - cx, tz - cz);
    const lpitch = Math.atan2(cy - ty, Math.hypot(tx - cx, tz - cz));
    if (!this._cineOn) { this._cineOn = true; this._cam = { x: cx, y: cy, z: cz }; }
    const k = 1 - Math.exp(-dt * 3);
    this._cam.x += (cx - this._cam.x) * k; this._cam.y += (cy - this._cam.y) * k; this._cam.z += (cz - this._cam.z) * k;
    g.debugCam = { x: this._cam.x, y: this._cam.y, z: this._cam.z, yaw: lyaw, pitch: lpitch };
    void yaw;
  }

  drawPeople(people, t) {
    const cam = this.game.camera.position;
    for (const a of this.actors.values()) {
      const dx = a.h.x - cam.x, dz = a.h.z - cam.z;
      if (dx * dx + dz * dz > 150 * 150) continue;
      people.draw(a.h, t, 1);
    }
  }

  drawMap(ctx, P, big) {
    const g = this.game, S = this.S;
    if (g.missions.cur || S.ch >= CHAPTERS.length) return;
    const st = this.startOf(S.ch);
    let [x, y] = P(st.x, st.z);
    if (!big) [x, y] = g.ui.clampMM(x, y, ctx.canvas.width, ctx.canvas.height);
    ctx.fillStyle = '#ffd166'; ctx.strokeStyle = '#1a1206'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, big ? 10 : 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1a1206'; ctx.font = `900 ${big ? 12 : 10}px Outfit`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(S.ch + 1), x, y + 0.5);
    if (big) { ctx.fillStyle = '#ffd166'; ctx.font = '700 13px "Noto Sans KR"'; ctx.fillText(CHAPTERS[S.ch].title, x, y - 18); }
  }

  phoneHtml() {
    const S = this.S;
    return `<div class="list">${CHAPTERS.map((c, i) => {
      const done = S.done.includes(c.id), open = i <= S.ch;
      return `<div class="mrow"><div><b>${esc(c.title)}</b> ${done ? '<span class="pill done">완료</span>' : ''}<div class="meta">${esc(c.sub)}</div></div>
        ${open ? `<button class="btn ${i === S.ch ? '' : 'alt'}" data-story="${i}">${done ? '다시 하기' : '위치 안내'}</button>` : '<span class="meta">잠김</span>'}</div>`;
    }).join('')}</div>`;
  }
  gotoChapter(i) {
    const g = this.game, S = this.S;
    if (S.done.includes(CHAPTERS[i].id) && i !== S.ch) { if (!g.missions.cur) g.missions.start('story', { ch: i }); return; }
    const st = this.startOf(i);
    g.ui.setWaypoint(st.x, st.z, CHAPTERS[i].title);
    g.ui.toast('GPS: ' + CHAPTERS[i].title, 'info');
  }
}
void advanceGait;
