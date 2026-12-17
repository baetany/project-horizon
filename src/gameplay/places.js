// Interactions with places: home (save/sleep), garage, car dealership,
// tuning garage, café, clothing store, Nova Tower observation deck, mission
// givers, and the in-game phone (missions, call a car, quick GPS, records).
import { LOOKS } from '../people/avatars.js';
import { contractsHtml } from '../missions/contracts.js';
import { MODELS, MODEL_BY_ID, PLAYER_MODELS, PAINT_SWATCHES, RIM_SWATCHES, GLOW_SWATCHES, drawCarIcon } from '../vehicles/models.js';
import { LANDMARKS, STUNTS } from '../world/layout.js';
import { PALETTES } from '../player/human.js';
import { esc } from '../ui/ui.js';
import { clamp } from '../utils/math.js';
import { bus } from '../core/log.js';

const UPG = { engine: ['엔진', [1500, 3000, 6000]], brakes: ['브레이크', [800, 1600, 3200]], grip: ['타이어', [1000, 2000, 4000]] };
const $ = (id) => document.getElementById(id);

function statBars(m) {
  const s = m.stats;
  const bar = (label, v) => `<div class="stat">${label}<i><b style="width:${Math.round(clamp(v, 0.05, 1) * 100)}%"></b></i></div>`;
  return bar('최고속도', s.top / 90) + bar('가속', s.accel / 12.5) + bar('핸들링', (s.grip - 0.8) / 0.65) + bar('오프로드', s.offroad);
}

export class Places {
  constructor(game) {
    this.game = game;
    this.pois = game.city.pois;
    this.deck = null; // Nova Tower observation deck state
    const nt = this.pois.novaTower;
    if (nt) this.pois.towerLift = { x: nt.x, z: nt.z, label: '노바 타워 전망대 엘리베이터' };
  }

  spawnOwned(car, x, z, yaw) {
    const g = this.game;
    const v = g.vehicles.spawn(car.model, { x, z, yaw, kind: 'parked', color: car.color, rim: car.rim, glow: car.glow, spoiler: car.spoiler, tint: car.tint, upgrades: car.upgrades });
    v.owned = true; v.ownedUid = car.uid; v.damage = car.damage || 0; v.health = 1 - v.damage * 0.6;
    return v;
  }

  activeVehicle() {
    const g = this.game;
    return g.vehicles.list.find((v) => v.ownedUid === g.state.activeCar) || null;
  }

  applyOutfit() {
    const o = this.game.state.outfit, h = this.game.player.human;
    h.shirt.set(o.shirt); h.pants.set(o.pants); h.hair.set(o.hair); h.shoes.set(o.shoes); h.hairStyle = o.hairStyle;
    if (o.avatar && LOOKS.some((l) => l.id === o.avatar)) { h.avatar = o.avatar; h.sex = o.avatar[0]; }
  }

  // ------------------------------------------------------------ per frame
  update(dt) {
    const g = this.game, p = g.player, ui = g.ui;
    if (g.titleMode || ui.panelOpen) return;
    if (p.aircraft || p.chute) { if (g.input.pressed('phone')) this.openPhone(); return; }
    const v = p.vehicle;
    const fx = v ? v.x : p.x, fz = v ? v.z : p.z;
    // POI prompts
    const near = this.nearPoi(fx, fz, v ? 9 : 4.5);
    if (near) {
      const [k, poi] = near;
      const text = this.poiText(k, poi, !!v);
      if (text) {
        ui.prompt('interact', text, 2);
        if (g.input.pressed('interact')) this.interact(k, poi);
      }
    }
    // vehicles / people on foot
    if (!v && !p.passengerOf) {
      const car = g.vehicles.enterCandidate();
      if (car) ui.prompt('enter', car.owned ? `${car.model.ko} 타기` : car.share ? `노바 셰어 ${car.model.ko} 대여 ($20)` : `${car.model.ko} 타기`, 1);
      const ped = !near && g.npc.nearestTalkable(p.x, p.z);
      if (ped) { ui.prompt('interact', '대화하기', 0); if (g.input.pressed('interact')) g.npc.talk(ped); }
    } else if (v) {
      if (v.speed < 2) ui.prompt('enter', '내리기', 0);
    }
    if (g.input.pressed('enter') && !(g.aircraft?.nearBoard && !v)) {
      if (p.passengerOf) g.mp?.leavePassenger();
      else if (!g.vehicles.tryEnterExit() && !v) g.mp?.tryBoardFriend();
    }
    if (g.input.pressed('phone')) this.openPhone();
    if (g.input.pressed('journal')) this.openPhone('records');
    // observation deck
    if (this.deck) {
      ui.prompt('interact', '엘리베이터로 내려가기', 3);
      if (g.input.pressed('interact')) this.leaveDeck();
    }
  }

  nearPoi(x, z, r) {
    let best = null, bd = r;
    for (const k in this.pois) {
      const p = this.pois[k];
      if (!this.poiText(k, p, !!this.game.player.vehicle)) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) { bd = d; best = [k, p]; }
    }
    return best;
  }

  poiText(k, p, inCar) {
    const T = {
      home: '집 들어가기 (저장, 잠자기)', garage: '내 차고 열기', dealership: '호라이즌 모터스 둘러보기', modShop: inCar ? '네온 개러지 정비, 튜닝' : null,
      cafe: '선라이즈 커피 주문, 배달 일', clothes: '노바 몰 옷가게', tour: '노바 투어 관광 가이드 일', photo: '포토 클럽 사진 임무', race: '스트리트 밋 레이스',
      taxi: '노바 택시 일 시작', towerLift: this.deck ? null : '전망대 엘리베이터 타기', gallery: '갤러리 9 관람', cityHall: '시청 안내소',
    };
    if (typeof p.text === 'function') return p.text(inCar);
    const t = T[k];
    if (!t) return null;
    if (inCar && !['modShop', 'race', 'taxi', 'garage', 'tour', 'cafe'].includes(k)) return null;
    return t;
  }

  interact(k, poi) {
    const g = this.game;
    g.audio?.sfx('click');
    if (poi?.onInteract) return poi.onInteract();
    switch (k) {
      case 'home': return this.openHome();
      case 'garage': return this.openGarage();
      case 'dealership': return this.openDealer();
      case 'modShop': return this.openModShop();
      case 'cafe': return this.openCafe();
      case 'clothes': return this.openClothes();
      case 'towerLift': return this.enterDeck();
      case 'tour': return g.missions.offer('tour');
      case 'photo': return g.missions.offer('photo');
      case 'race': return g.missions.offer('race');
      case 'taxi': return g.missions.offer('taxi');
      case 'gallery': g.ui.subtitle('갤러리 9: 이번 달 전시는 "바다 위의 도시" 사진전이에요.', 4); g.progress.addXp(5); return;
      case 'cityHall': g.ui.subtitle('시청 안내: 도시 곳곳의 노바 스타 30개를 모두 찾으면 큰 상금이 있어요.', 4); return;
    }
  }

  // ------------------------------------------------------------ home
  openHome() {
    const g = this.game;
    g.ui.openPanel('내 아파트', `<div class="list">
      <div class="mrow"><div><b>잠자기</b><div class="meta">다음 날 아침 8시까지 쉬고, 체력과 자동 저장을 해요</div></div><button class="btn" data-a="sleep">자기</button></div>
      <div class="mrow"><div><b>저장하기</b><div class="meta">게임 진행을 저장 슬롯에 기록해요</div></div><button class="btn alt" data-a="save">저장</button></div>
      <div class="mrow"><div><b>옷장</b><div class="meta">집에서는 옷을 무료로 갈아입을 수 있어요</div></div><button class="btn alt" data-a="wardrobe">열기</button></div>
    </div>`);
    $('panelBody').onclick = (e) => {
      const a = e.target.closest('button')?.dataset.a; if (!a) return;
      if (a === 'sleep') {
        if (g.mp?.isGuest) { g.ui.toast('멀티플레이에서는 방장만 시간을 바꿀 수 있어요', 'warn'); return; }
        g.ui.closePanel();
        g.env.setHour(8); g.state.day++; g.mp?.syncWorld?.();
        g.player.stamina = 1;
        g.ui.big('좋은 아침!', `${g.state.day}일째 아침이에요`, 3);
        g.saves.autosave('sleep');
      } else if (a === 'save') { g.ui.openSaveLoad('save'); g.ui.panelOnClose = null; }
      else if (a === 'wardrobe') this.openClothes(true);
    };
  }

  // ------------------------------------------------------------ garage
  openGarage() {
    const g = this.game, s = g.state;
    const cards = s.cars.map((c) => {
      const m = MODEL_BY_ID[c.model];
      return `<div class="card ${c.uid === s.activeCar ? 'sel' : ''}"><canvas width="200" height="80" data-icon="${c.model}" data-color="${c.color}"></canvas>
        <h3>${esc(m.ko)}</h3><div class="meta">${m.cls} · 엔진 ${c.upgrades.engine} · 손상 ${Math.round((c.damage || 0) * 100)}%</div>
        <button class="btn ${c.uid === s.activeCar ? 'alt' : ''}" data-uid="${c.uid}">${c.uid === s.activeCar ? '사용 중' : '꺼내기'}</button></div>`;
    }).join('');
    g.ui.openPanel('내 차고', `<div class="grid">${cards}</div><p class="meta" style="color:var(--dim)">꺼낸 차는 차고 앞에 주차돼요. 휴대폰(G)으로 어디서든 차를 부를 수도 있어요.</p>`);
    this.paintIcons();
    $('panelBody').onclick = (e) => {
      const uid = e.target.closest('button')?.dataset.uid; if (!uid || uid === s.activeCar) return;
      this.swapActive(uid, this.pois.garage.x, this.pois.garage.z, Math.PI);
      g.ui.closePanel(); g.ui.toast('차고에서 차를 꺼냈어요', 'good');
    };
  }

  swapActive(uid, x, z, yaw) {
    const g = this.game, s = g.state;
    const cur = this.activeVehicle();
    if (cur) {
      g.progress.syncCar(cur);
      if (g.player.vehicle === cur) g.vehicles.exit();
      g.vehicles.remove(cur);
    }
    s.activeCar = uid;
    const car = g.progress.ownedCar(uid);
    return this.spawnOwned(car, x, z, yaw);
  }

  // Bring the active car next to the player (valet).
  callCar() {
    const g = this.game, p = g.player;
    if (p.vehicle) { g.ui.toast('이미 차에 타고 있어요', 'warn'); return; }
    const e = g.net.nearestEdge(p.x, p.z, 120);
    if (!e) { g.ui.toast('근처에 도로가 없어서 차를 부를 수 없어요', 'warn'); return; }
    if (!g.progress.spend(100, '차량 호출')) return;
    const off = e.edge.spec.median / 2 + e.edge.spec.laneW * (e.edge.spec.lanes - 0.5) + 0.6;
    const x = e.x - e.dz * off, z = e.z + e.dx * off;
    const cur = this.activeVehicle();
    if (cur) { g.progress.syncCar(cur); g.vehicles.remove(cur); }
    const car = g.progress.ownedCar(g.state.activeCar);
    this.spawnOwned(car, x, z, Math.atan2(e.dx, e.dz));
    g.ui.toast('차가 도착했어요 (도로 쪽을 보세요)', 'good');
  }

  paintIcons() {
    for (const c of document.querySelectorAll('#panelBody canvas[data-icon]')) {
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      drawCarIcon(ctx, MODEL_BY_ID[c.dataset.icon], 4, 4, c.width - 8, c.height - 8, c.dataset.color);
    }
  }

  // ------------------------------------------------------------ dealership
  openDealer(selColor = {}) {
    const g = this.game, s = g.state;
    const owned = new Set(s.cars.map((c) => c.model));
    const cards = PLAYER_MODELS.map((id) => {
      const m = MODEL_BY_ID[id];
      const col = selColor[id] || m.paints[0];
      const lock = m.price > 100000 && s.level < 8 ? 8 : m.price > 60000 && s.level < 5 ? 5 : 0;
      return `<div class="card"><canvas width="200" height="80" data-icon="${id}" data-color="${col}"></canvas>
        <h3>${esc(m.ko)} <span class="meta">${esc(m.name)}</span></h3><div class="meta">${m.cls} · ${m.seats}인승 · 최고 ${Math.round(m.stats.top * 3.6)}km/h</div>
        ${statBars(m)}
        <div class="swatches">${m.paints.map((p) => `<span class="sw ${p === col ? 'sel' : ''}" style="background:${p}" data-pick="${id}" data-color="${p}"></span>`).join('')}</div>
        <button class="btn" data-buy="${id}" data-color="${col}" ${lock ? 'disabled' : ''}>${lock ? `레벨 ${lock} 필요` : `$${m.price.toLocaleString()} 구매`}${owned.has(id) ? ' (보유 중)' : ''}</button></div>`;
    }).join('');
    g.ui.openPanel('호라이즌 모터스', `<p class="meta" style="color:var(--dim);margin-top:0">보유 금액 $${Math.round(s.money).toLocaleString()} · 구매한 차는 매장 앞에 준비되고 내 차고에 등록돼요.</p><div class="grid">${cards}</div>`);
    this.paintIcons();
    $('panelBody').onclick = (e) => {
      const sw = e.target.closest('[data-pick]');
      if (sw) { selColor[sw.dataset.pick] = sw.dataset.color; const sc = $('panelBody').scrollTop; this.openDealer(selColor); $('panelBody').scrollTop = sc; return; }
      const b = e.target.closest('[data-buy]'); if (!b) return;
      const id = b.dataset.buy, m = MODEL_BY_ID[id];
      if (!g.progress.spend(m.price, m.ko + ' 구매')) return;
      const uid = g.progress.addCar(id, b.dataset.color);
      const d = this.pois.dealership;
      this.swapActive(uid, d.x, d.z - 8, Math.PI);
      g.progress.addXp(50);
      g.ui.closePanel();
      g.ui.big('새 차 구매!', `${m.ko} (${m.name}) 이(가) 매장 앞에 준비됐어요`, 3.5);
      g.saves.autosave('purchase');
      bus.emit('carBought', id);
    };
  }

  // ------------------------------------------------------------ tuning
  openModShop() {
    const g = this.game, v = g.player.vehicle;
    if (!v) return;
    if (!v.owned) { g.ui.toast('내 차만 튜닝할 수 있어요 (수리는 가능)', 'info'); }
    const repairCost = Math.round(v.damage * 1200);
    const sw = (list, kind, cur) => `<div class="swatches">${list.map((c) => `<span class="sw ${c === cur ? 'sel' : ''}" style="background:${c || 'repeating-linear-gradient(45deg,#333 0 4px,#555 4px 8px)'}" data-${kind}="${c}"></span>`).join('')}</div>`;
    const cur = v.customization();
    const upg = Object.entries(UPG).map(([k, [name, prices]]) => {
      const lv = v.up[k];
      return `<div class="mrow"><div><b>${name} 업그레이드</b><div class="meta">현재 ${lv}단계 / 3</div></div>${lv < 3 ? `<button class="btn" data-up="${k}" ${!v.owned ? 'disabled' : ''}>$${prices[lv].toLocaleString()}</button>` : '<span class="pill done">최대</span>'}</div>`;
    }).join('');
    g.ui.openPanel('네온 개러지', `<div class="list">
      <div class="mrow"><div><b>수리</b><div class="meta">손상 ${Math.round(v.damage * 100)}%</div></div><button class="btn" data-a="repair" ${repairCost <= 0 ? 'disabled' : ''}>${repairCost > 0 ? '$' + repairCost.toLocaleString() : '수리 필요 없음'}</button></div>
      ${v.owned ? `<div class="mrow" style="display:block"><b>차체 색상 ($300)</b>${sw(PAINT_SWATCHES, 'paint', cur.color)}</div>
      <div class="mrow" style="display:block"><b>휠 색상 ($400)</b>${sw(RIM_SWATCHES, 'rim', cur.rim)}</div>
      <div class="mrow" style="display:block"><b>언더글로우 네온 ($600)</b>${sw(GLOW_SWATCHES, 'glow', cur.glow)}</div>
      <div class="mrow"><div><b>리어 스포일러</b><div class="meta">${v.spoiler ? '장착됨' : '미장착'}</div></div><button class="btn alt" data-a="spoiler">${v.spoiler ? '떼기 (무료)' : '장착 $800'}</button></div>
      <div class="mrow"><div><b>창문 틴팅</b><div class="meta">${v.tint ? '진하게' : '기본'}</div></div><button class="btn alt" data-a="tint">${v.tint ? '기본으로 (무료)' : '틴팅 $250'}</button></div>
      ${upg}` : ''}
    </div>`);
    const refresh = () => { const sc = $('panelBody').scrollTop; this.openModShop(); $('panelBody').scrollTop = sc; };
    $('panelBody').onclick = (e) => {
      const t = e.target.closest('[data-paint],[data-rim],[data-glow],[data-up],[data-a]'); if (!t) return;
      const d = t.dataset;
      if (d.a === 'repair') { if (g.progress.spend(repairCost, '수리')) { v.repair(); g.audio?.sfx('repair'); } }
      else if (d.paint !== undefined) { if (g.progress.spend(300, '도색')) v.setPaint(d.paint); }
      else if (d.rim !== undefined) { if (g.progress.spend(400, '휠 교체')) v.rim.set(d.rim); }
      else if (d.glow !== undefined) { if (!d.glow) v.glow = null; else if (g.progress.spend(600, '언더글로우')) v.glow = v.glow ? v.glow.set(d.glow) : new (v.paint.constructor)(d.glow); }
      else if (d.a === 'spoiler') { if (v.spoiler) v.spoiler = false; else if (g.progress.spend(800, '스포일러')) v.spoiler = true; }
      else if (d.a === 'tint') { if (v.tint) v.tint = 0; else if (g.progress.spend(250, '틴팅')) v.tint = 1; }
      else if (d.up) { const lv = v.up[d.up]; if (lv < 3 && g.progress.spend(UPG[d.up][1][lv], UPG[d.up][0] + ' 업그레이드')) { v.up[d.up]++; g.progress.addXp(20); } }
      g.progress.syncCar(v);
      refresh();
    };
  }

  // ------------------------------------------------------------ café
  openCafe() {
    const g = this.game;
    g.ui.openPanel('선라이즈 커피', `<div class="list">
      <div class="mrow"><div><b>아이스 라떼</b><div class="meta">2분 동안 달리기 체력이 천천히 줄어요</div></div><button class="btn" data-a="coffee">$5</button></div>
      <div class="mrow"><div><b>배달 아르바이트</b><div class="meta">근처 손님에게 커피를 배달해요. 빠르고 안전할수록 팁이 커져요</div></div><button class="btn" data-a="delivery">시작</button></div>
    </div>`);
    $('panelBody').onclick = (e) => {
      const a = e.target.closest('button')?.dataset.a; if (!a) return;
      if (a === 'coffee') { if (g.progress.spend(5, '아이스 라떼')) { g.state.coffeeBoost = 120; g.player.stamina = 1; g.ui.closePanel(); g.ui.toast('시원한 라떼! 2분 동안 지치지 않아요', 'good'); } }
      else if (a === 'delivery') { g.ui.closePanel(); g.missions.start('delivery'); }
    };
  }

  // ------------------------------------------------------------ clothes
  openClothes(free = false) {
    const g = this.game, o = g.state.outfit;
    o.owned = Array.isArray(o.owned) ? o.owned : [];
    for (const l of LOOKS) if (l.price === 0 && !o.owned.includes(l.id)) o.owned.push(l.id);
    const list = free ? LOOKS.filter((l) => o.owned.includes(l.id)) : LOOKS;
    const card = (l) => {
      const own = o.owned.includes(l.id), on = o.avatar === l.id;
      const btn = on ? '<button class="btn" disabled>입는 중</button>' : own ? `<button class="btn" data-wear="${l.id}">입기</button>` : `<button class="btn alt" data-buy="${l.id}">$${l.price.toLocaleString()} 구매</button>`;
      return `<div class="look ${on ? 'sel' : ''}"><img src="assets/people/thumbs/${l.id}.webp" alt=""><div class="lname">${l.name}</div>${btn}</div>`;
    };
    g.ui.openPanel(free ? '옷장' : '노바 몰 스타일 샵', `<p class="meta" style="color:var(--dim);margin-top:0">${free ? '가지고 있는 스타일로 갈아입어요' : '마음에 드는 스타일을 사서 바로 입어 보세요. 산 스타일은 집 옷장에서도 바꿀 수 있어요.'}</p>
      <div class="looks">${list.map(card).join('')}</div>`);
    $('panelBody').onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const id = b.dataset.wear || b.dataset.buy; if (!id) return;
      const look = LOOKS.find((l) => l.id === id); if (!look) return;
      if (b.dataset.buy) {
        if (!g.progress.spend(look.price, '스타일 구매')) return;
        o.owned.push(id);
        g.ui.toast(`${look.name} 스타일을 샀어요`, 'good');
      }
      o.avatar = id;
      this.applyOutfit();
      g.mp?.sendLook?.();
      const sc = $('panelBody').scrollTop; this.openClothes(free); $('panelBody').scrollTop = sc;
    };
  }

  // ------------------------------------------------------------ observation deck
  enterDeck() {
    const g = this.game, p = g.player;
    const topY = g.col.topAt(this.pois.novaTower.x, this.pois.novaTower.z + 40, 1e9);
    let best = null;
    // find the highest roof near the tower center
    for (let r = 0; r < 30 && !best; r += 3) {
      for (let a = 0; a < 6.28; a += 0.5) {
        const x = this.pois.towerLift.x + Math.cos(a) * r, z = this.pois.towerLift.z + 24 + Math.sin(a) * r;
        const y = g.col.topAt(x, z, 1e9);
        if (y > 200) { best = { x, z, y }; break; }
      }
    }
    void topY;
    if (!best) { g.ui.toast('엘리베이터 점검 중이에요', 'warn'); return; }
    this.deck = { back: { x: p.x, z: p.z } };
    g.ui.flash();
    p.place(best.x, best.z, p.yaw); p.y = best.y + 0.1;
    g.ui.big('노바 타워 전망대', '해발 ' + Math.round(best.y) + 'm · 도시 전체가 보여요', 3);
    g.progress.addXp(10);
    bus.emit('deck');
  }
  leaveDeck() {
    const g = this.game, b = this.deck.back;
    this.deck = null;
    g.ui.flash();
    g.player.place(b.x, b.z, g.player.yaw);
  }

  cheat(k) {
    const g = this.game, c = g.crime, p = g.player;
    if (k === 'arms') { for (const [w, n] of [['bat', 0], ['pistol', 90], ['smg', 256], ['shotgun', 56], ['rifle', 240]]) c.give(w, n); g.explosives?.give(5); }
    if (k === 'heal') { c.S.health = 1; c.S.armor = 1; }
    if (k === 'clear') c.clearWanted(true);
    if (k === 'wanted') c.raise('copAssault', Math.min(5, c.level + 1));
    if (k === 'money') g.state.money += 10000;
    if (k === 'sun') { g.env.setWeather('clear', true); g.env.setHour(12); }
    if (k === 'rain') { g.env.setWeather('rain', true); g.env.setHour(22); }
    if (k === 'god') g.godMode = !g.godMode;
    if (k === 'car') {
      const yaw = p.vehicle ? p.vehicle.yaw : p.yaw, f = p.vehicle || p;
      const v = g.vehicles.spawn('kestrel', { x: f.x + Math.sin(yaw) * 6, z: f.z + Math.cos(yaw) * 6, yaw, kind: 'parked', color: '#d6352b' });
      v.cheat = true;
    }
  }

  // ------------------------------------------------------------ phone
  openPhone(tab = 'missions') {
    const g = this.game, s = g.state;
    const tabs = [['story', '스토리'], ['missions', '임무'], ['crime', '의뢰'], ['car', '차량 호출'], ['gps', '길찾기'], ['records', '기록'], ['cheats', '치트']];
    let body = '';
    if (tab === 'story') body = g.story.phoneHtml();
    else if (tab === 'cheats') body = `<p class="meta">친구들끼리 재미로 쓰는 치트예요. 사용하면 그 판에서 바로 적용돼요.</p><div class="list">${[
      ['arms', '무기 세트 (권총, 기관단총, 산탄총, 소총, 점착 폭탄 + 탄약)'], ['heal', '체력, 방탄복 가득'], ['clear', '수배 해제'], ['wanted', '수배 +1'],
      ['car', '슈퍼카 소환 (케스트렐 R9)'], ['money', '$10,000'], ['sun', '날씨 맑음, 낮 12시'], ['rain', '비 오는 밤'], ['god', g.godMode ? '무적 끄기' : '무적 켜기'],
    ].map(([k, n]) => `<div class="mrow"><span>${n}</span><button class="btn alt" data-cheat="${k}">사용</button></div>`).join('')}</div>`;
    else if (tab === 'missions') body = g.missions.listHtml();
    else if (tab === 'crime') body = contractsHtml(g);
    else if (tab === 'car') {
      body = `<div class="list">${s.cars.map((c) => { const m = MODEL_BY_ID[c.model]; return `<div class="mrow"><div><b>${esc(m.ko)}</b><div class="meta">${m.cls}${c.uid === s.activeCar ? ' · 현재 차량' : ''}</div></div><button class="btn" data-call="${c.uid}">불러오기 $100</button></div>`; }).join('')}</div>`;
    } else if (tab === 'gps') {
      const items = Object.entries(g.city.pois).filter(([, p]) => p.icon).map(([k, p]) => `<div class="mrow"><span>${esc(p.label)}</span><button class="btn alt" data-gps="${k}">경로</button></div>`).join('');
      const lm = LANDMARKS.filter((l) => s.discovered.includes(l.id)).map((l) => `<div class="mrow"><span>${esc(l.name)}</span><button class="btn alt" data-lm="${l.id}">경로</button></div>`).join('');
      body = `<div class="list">${items}${lm}</div>`;
    } else {
      const st = s.stats;
      body = `<div class="list">
        <div class="mrow"><span>노바 스타</span><b>${s.stars.length} / ${g.progress.stars.length}</b></div>
        <div class="mrow"><span>스턴트 점프</span><b>${(s.stunts || []).length} / ${STUNTS.length}</b></div>
        <div class="mrow"><span>발견한 장소</span><b>${s.discovered.length} / ${LANDMARKS.length}</b></div>
        <div class="mrow"><span>보유 차량</span><b>${s.cars.length}대</b></div>
        <div class="mrow"><span>주행 거리</span><b>${(st.distance / 1000).toFixed(1)} km</b></div>
        <div class="mrow"><span>택시 손님</span><b>${st.taxi}명</b></div>
        <div class="mrow"><span>배달 완료</span><b>${st.deliveries}건</b></div>
        <div class="mrow"><span>레이스 우승</span><b>${st.races}회</b></div>
        <div class="mrow"><span>찍은 사진</span><b>${st.photos}장</b></div>
        <div class="mrow"><span>플레이 시간</span><b>${Math.floor(st.playTime / 60)}분</b></div>
        <div class="mrow"><span>게임 날짜</span><b>${s.day}일째</b></div>
      </div>`;
    }
    g.ui.openPanel('휴대폰', `<div class="row" style="margin-bottom:12px">${tabs.map(([k, n]) => `<button class="btn ${k === tab ? '' : 'alt'}" data-tab="${k}">${n}</button>`).join('')}</div>${body}`);
    $('panelBody').onclick = (e) => {
      const t = e.target.closest('button'); if (!t) return;
      const d = t.dataset;
      if (d.tab) return this.openPhone(d.tab);
      if (d.call) { if (d.call !== s.activeCar) { const cur = this.activeVehicle(); if (cur) { g.progress.syncCar(cur); g.vehicles.remove(cur); } s.activeCar = d.call; } g.ui.closePanel(); this.callCar(); return; }
      if (d.gps) { const p = g.city.pois[d.gps]; g.ui.setWaypoint(p.x, p.z, p.label); g.ui.closePanel(); g.ui.toast('GPS: ' + p.label, 'info'); return; }
      if (d.lm) { const l = LANDMARKS.find((x) => x.id === d.lm); g.ui.setWaypoint(l.x, l.z, l.name); g.ui.closePanel(); return; }
      if (d.mission) { g.ui.closePanel(); g.missions.gotoGiver(d.mission); return; }
      if (d.contract) { g.ui.closePanel(); g.missions.start(d.contract); return; }
      if (d.story) { g.ui.closePanel(); g.story.gotoChapter(+d.story); return; }
      if (d.cheat) { this.cheat(d.cheat); g.audio?.sfx('star'); if (d.cheat === 'god') return this.openPhone('cheats'); g.ui.toast('치트 적용', 'good'); return; }
    };
  }
}
void MODELS;
