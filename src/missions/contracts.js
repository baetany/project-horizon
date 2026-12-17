// Criminal contracts offered on the phone: a hit, a raid on a rival stash,
// running smuggled cargo, an arms hand-off, collecting protection money,
// laundering dirty cash and a hack of an office server. They are installed
// onto MissionSystem as m_<id> methods.
import { GANGS } from '../gameplay/underworld.js';

export const CONTRACTS = [
  { id: 'c_hit', name: '청부: 표적 제거', from: '익명의 의뢰인', desc: '경호원을 데리고 다니는 사업가를 처리해요. 표적은 지도에 노란 원으로 표시돼요.', reward: 3200, xp: 90, minLevel: 1 },
  { id: 'c_raid', name: '아지트 습격', from: '바이퍼스', desc: '레드 크라운의 현금 보관소를 털어요. 지키는 놈들을 모두 쓰러뜨리고 현금을 챙겨요.', reward: 4200, xp: 110, minLevel: 2 },
  { id: 'c_smuggle', name: '밀수 화물 운송', from: '항구 브로커', desc: '항구에서 밴을 몰고 나가 시간 안에 창고까지 옮겨요. 경찰이 눈치챌 거예요.', reward: 3600, xp: 100, minLevel: 1 },
  { id: 'c_arms', name: '무기 거래', from: '레드 크라운', desc: '무기 상자를 구매자에게 전해요. 거래 장소에 매복이 있을 수도 있어요.', reward: 3000, xp: 90, minLevel: 2 },
  { id: 'c_extort', name: '보호비 수금', from: '바이퍼스', desc: '편의점 세 곳을 돌며 보호비를 받아 와요. 총을 보여 줘야 순순히 내요.', reward: 1500, xp: 70, minLevel: 1 },
  { id: 'c_launder', name: '돈세탁', from: '회계사 J', desc: '더러운 돈 가방을 가게 세 곳에 나눠 맡겨요. 수배 중에는 가게가 받아 주지 않아요.', reward: 2600, xp: 80, minLevel: 1 },
  { id: 'c_hack', name: '서버 해킹', from: '해커 "제로"', desc: '노바 타워 앞에서 보안 서버를 해킹해요. 숫자 암호를 기억했다가 입력하는 미니게임이에요.', reward: 4000, xp: 100, minLevel: 1 },
];
const BY_ID = Object.fromEntries(CONTRACTS.map((c) => [c.id, c]));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (id) => document.getElementById(id);

export function contractsHtml(g) {
  const s = g.state;
  const cur = g.missions.cur;
  return `<p class="meta">어두운 쪽 일거리예요. 대부분 경찰 수배가 붙어요.</p><div class="list">${CONTRACTS.map((c) => {
    const r = s.missions[c.id], lock = s.level < c.minLevel;
    return `<div class="mrow"><div><b>${esc(c.name)}</b> ${r?.done ? `<span class="pill done">완료 ${r.done}회</span>` : ''}<div class="meta">${esc(c.from)} · ${esc(c.desc)} · $${c.reward.toLocaleString()}</div></div>
      <button class="btn" data-contract="${c.id}" ${lock || cur ? 'disabled' : ''}>${lock ? `Lv ${c.minLevel}` : cur ? '진행 중' : '수락'}</button></div>`;
  }).join('')}</div>`;
}

export function installContracts(MS) {
  Object.assign(MS.prototype, {
    // fighters spawned by a contract leave quietly when it ends
    contractCleanup(group) {
      const u = this.game.underworld;
      for (const f of u.fighters) if (f.group === group && !f.down) { f.tag = 'leaving'; f.label = null; f.home = { x: f.x + 400, z: f.z }; f.leash = 1e9; }
    },
    contractDone(id, extra = '') {
      const c = BY_ID[id];
      this.complete(c.reward, c.xp, extra);
    },
    farPoint(minD, maxD) {
      const f = this.focus();
      for (let i = 0; i < 6; i++) { const p = this.roadPointNear(f.x, f.z, minD, maxD); if (p) return p; }
      return null;
    },

    // ------------------------------------------------------------ hit
    m_c_hit(m) {
      const g = this.game, ui = g.ui, u = g.underworld, R = this.R;
      m.title = BY_ID.c_hit.name; m.recId = 'c_hit';
      const pt = this.farPoint(350, 800);
      if (!pt) { this.fail('표적 위치를 못 찾았어요'); return; }
      const grp = 'hit' + Math.round(g.time);
      const target = u.spawn({ team: 'target', x: pt.x, z: pt.z, avatar: R.pick(['m_business1', 'm_business2']), weapon: 'pistol', acc: 0.15, hp: 1.2, loot: 400, group: grp, tag: 'contract', label: '표적', leash: 80, keep: 14 });
      target.idle = 'phone';
      for (const s of [1, -1]) u.spawn({ team: 'target', x: pt.x + s * 1.6, z: pt.z + 1.2, avatar: 'm_casual5', weapon: s > 0 ? 'smg' : 'pistol', acc: 0.22, hp: 1.3, loot: 60, group: grp, tag: 'contract', leash: 60, keep: 10 });
      m.timer = 360;
      ui.setWaypoint(pt.x, pt.z, '표적');
      ui.subtitle('의뢰인: 회색 정장, 경호원 둘. 깔끔하게 끝내 줘.', 3.5);
      m.step = () => {
        m.targets = target.down ? [] : [{ x: target.x, z: target.z, color: 0xffd43b, short: true }];
        const f = this.focus(), d = Math.hypot(f.x - target.x, f.z - target.z);
        if (!target.alerted && d < 12) u.provoke(target);
        if (target.alerted && !target.down && !m.ran) { m.ran = true; ui.subtitle('경호원: 저격이다! 사장님 피하세요!', 2.2); }
        m.obj = target.down ? '' : target.alerted ? '표적이 눈치챘어요. 놓치지 마세요!' : `표적에게 접근하세요 (${Math.round(d)}m)`;
        if (target.down) { g.crime.raise('contract', 2); this.contractDone('c_hit', '경찰을 따돌리세요'); }
        else if (d > 600 && m.t > 30) this.fail('표적을 놓쳤어요');
      };
      m.cleanup = () => { ui.clearWaypoint(); this.contractCleanup(grp); };
    },

    // ------------------------------------------------------------ raid
    m_c_raid(m) {
      const g = this.game, ui = g.ui, u = g.underworld, R = this.R, G = GANGS.crowns;
      m.title = BY_ID.c_raid.name; m.recId = 'c_raid';
      const pt = this.roadPointNear(G.x, G.z, 30, 90);
      if (!pt) { this.fail('아지트를 못 찾았어요'); return; }
      const grp = 'raid' + Math.round(g.time), crew = [];
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2, r = i < 3 ? 2.5 : 7;
        crew.push(u.spawn({ team: 'crowns', x: pt.x + Math.cos(a) * r, z: pt.z + Math.sin(a) * r, avatar: R.pick(G.avatars), weapon: i % 3 === 0 ? 'smg' : i === 4 ? 'shotgun' : 'pistol', acc: 0.22, hp: 1.1, loot: 80, group: grp, tag: 'contract', leash: 40, keep: 9 }));
      }
      m.timer = 420;
      ui.setWaypoint(pt.x, pt.z, '크라운 현금 보관소');
      ui.subtitle('바이퍼스: 크라운 놈들 돈줄이 저기 있어. 싹 쓸어 와.', 3.5);
      let stash = null;
      m.step = () => {
        const left = crew.filter((f) => !f.down).length;
        const f = this.focus(), d = Math.hypot(f.x - pt.x, f.z - pt.z);
        if (d < 30 && left && !crew.some((o) => o.alerted)) u.provoke(crew[0]);
        if (left) { m.obj = d > 40 ? `아지트로 가세요 (${Math.round(d)}m)` : `크라운 조직원 처리 ${crew.length - left} / ${crew.length}`; m.progress = 1 - left / crew.length; m.targets = [{ x: pt.x, z: pt.z, color: 0xe03131 }]; return; }
        if (!stash) { stash = { x: pt.x, z: pt.z }; ui.toast('현금 가방을 챙기세요', 'info'); }
        m.obj = '현금 가방 챙기기'; m.progress = null;
        m.targets = [{ x: stash.x, z: stash.z, color: 0x2fbf71, short: true }];
        if (!g.player.vehicle && Math.hypot(g.player.x - stash.x, g.player.z - stash.z) < 2) this.contractDone('c_raid');
      };
      m.cleanup = () => { ui.clearWaypoint(); this.contractCleanup(grp); };
    },

    // ------------------------------------------------------------ smuggling
    m_c_smuggle(m) {
      const g = this.game, ui = g.ui;
      m.title = BY_ID.c_smuggle.name; m.recId = 'c_smuggle';
      const pick = this.roadPointNear(980, 760, 0, 60);
      const drop = this.roadPointNear(-700, 620, 0, 120);
      if (!pick || !drop) { this.fail('화물 위치를 못 찾았어요'); return; }
      const van = g.vehicles.spawn('van', { x: pick.x, z: pick.z, yaw: Math.random() * 6.28, kind: 'parked', color: '#3b3f45' });
      van.contract = true;
      let stage = 0;
      ui.setWaypoint(pick.x, pick.z, '밀수 밴');
      ui.subtitle('브로커: 회색 밴이야. 뭐가 들었는지는 묻지 마.', 3);
      m.timer = 420;
      m.step = () => {
        const v = g.player.vehicle;
        if (van.removed || van.burnt || (van.health ?? 1) <= 0.05) { this.fail('화물이 망가졌어요'); return; }
        if (stage === 0) {
          m.obj = '항구에서 밴을 타세요'; m.targets = [{ x: van.x, z: van.z, color: 0xffb347, short: true }];
          if (v === van) { stage = 1; m.timer = 260; ui.setWaypoint(drop.x, drop.z, '창고'); ui.toast('경찰이 밀수를 눈치챘어요!', 'warn'); g.crime.raise('smuggle', 2); }
          return;
        }
        m.targets = [{ x: drop.x, z: drop.z, color: 0x2fbf71 }];
        m.progress = van.health ?? 1;
        if (v !== van) { m.obj = '밴으로 돌아가세요'; m.targets.push({ x: van.x, z: van.z, color: 0xffb347, short: true }); return; }
        const d = Math.hypot(van.x - drop.x, van.z - drop.z);
        m.obj = g.crime.level > 0 ? `경찰을 달고 창고에 들어가면 안 돼요. 따돌리세요 · ${Math.round(d)}m` : `창고로 화물 운반 · ${Math.round(d)}m`;
        if (d < 12 && van.speed < 2 && g.crime.level === 0) {
          this.contractDone('c_smuggle', `화물 상태 ${Math.round((van.health ?? 1) * 100)}%`);
        }
      };
      m.cleanup = () => { ui.clearWaypoint(); van.contract = false; };
    },

    // ------------------------------------------------------------ arms deal
    m_c_arms(m) {
      const g = this.game, ui = g.ui, u = g.underworld, R = this.R;
      m.title = BY_ID.c_arms.name; m.recId = 'c_arms';
      const crate = this.farPoint(120, 300), buyer = this.farPoint(500, 900);
      if (!crate || !buyer) { this.fail('거래 장소를 못 찾았어요'); return; }
      const grp = 'arms' + Math.round(g.time);
      let stage = 0, ambush = [], buyerF = null;
      ui.setWaypoint(crate.x, crate.z, '무기 상자');
      m.timer = 480;
      m.step = () => {
        const f = this.focus();
        if (stage === 0) {
          m.obj = '무기 상자를 가지러 가세요'; m.targets = [{ x: crate.x, z: crate.z, color: 0xffb347, short: true }];
          if (Math.hypot(f.x - crate.x, f.z - crate.z) < (g.player.vehicle ? 6 : 2.5)) {
            stage = 1; g.audio?.sfx('door'); ui.toast('무기 상자를 실었어요', 'good');
            ui.setWaypoint(buyer.x, buyer.z, '구매자');
            buyerF = u.spawn({ team: 'target', x: buyer.x, z: buyer.z, avatar: 'm_casual6', weapon: 'pistol', hp: 2, loot: 0, group: grp + 'b', tag: 'contract', label: '구매자', leash: 20 });
          }
          return;
        }
        const d = Math.hypot(f.x - buyer.x, f.z - buyer.z);
        if (stage === 1) {
          m.obj = `구매자에게 가세요 (${Math.round(d)}m)`; m.targets = [{ x: buyer.x, z: buyer.z, color: 0x2fbf71 }];
          if (d < 60) {
            stage = 2;
            ui.subtitle('구매자: 잠깐... 뒤에 바이퍼스 놈들이 따라왔어!', 3);
            for (let i = 0; i < 4; i++) { const a = R() * 6.28; ambush.push(u.spawn({ team: 'vipers', x: buyer.x + Math.cos(a) * 22, z: buyer.z + Math.sin(a) * 22, avatar: R.pick(GANGS.vipers.avatars), weapon: i ? 'pistol' : 'smg', acc: 0.2, loot: 60, alerted: true, group: grp, tag: 'contract', leash: 80 })); }
          }
          return;
        }
        if (stage === 2) {
          const left = ambush.filter((o) => !o.down).length;
          m.obj = left ? `매복한 바이퍼스 처리 ${ambush.length - left} / ${ambush.length}` : '구매자에게 상자를 넘기세요';
          m.progress = left ? 1 - left / ambush.length : null;
          m.targets = left ? ambush.filter((o) => !o.down).map((o) => ({ x: o.x, z: o.z, color: 0xff2b3a, short: true })) : [{ x: buyerF.x, z: buyerF.z, color: 0x2fbf71, short: true }];
          if (buyerF.down) { this.fail('구매자가 쓰러졌어요'); return; }
          if (!left && Math.hypot(f.x - buyerF.x, f.z - buyerF.z) < (g.player.vehicle ? 7 : 3)) { ui.subtitle('구매자: 확실하네. 돈은 약속대로.', 2.5); this.contractDone('c_arms'); }
        }
      };
      m.cleanup = () => { ui.clearWaypoint(); this.contractCleanup(grp); this.contractCleanup(grp + 'b'); };
    },

    // ------------------------------------------------------------ protection money
    m_c_extort(m) {
      const g = this.game, ui = g.ui, cr = g.crime;
      m.title = BY_ID.c_extort.name; m.recId = 'c_extort';
      const f0 = this.focus();
      const shops = cr.sites.filter((s) => s.kind === 'store').sort((a, b) => Math.hypot(a.x - f0.x, a.z - f0.z) - Math.hypot(b.x - f0.x, b.z - f0.z)).slice(0, 3);
      let k = 0, hold = 0, total = 0;
      m.timer = 480;
      ui.setWaypoint(shops[0].x, shops[0].z, shops[0].label);
      m.step = (dt) => {
        const s = shops[k], p = g.player;
        m.targets = [{ x: s.x, z: s.z, color: 0x9c36b5 }];
        const d = Math.hypot(p.x - s.x, p.z - s.z);
        m.obj = `보호비 수금 ${k} / 3 · ${s.label}${d > 8 ? ` (${Math.round(d)}m)` : ''}`;
        m.progress = k / 3;
        if (d < 6 && !p.vehicle) {
          const armed = cr.aiming && ['pistol', 'smg', 'shotgun', 'rifle'].includes(cr.weapon);
          if (!armed) { ui.prompt('interact', '총을 겨눠서 (C) 겁을 주세요', 3); hold = 0; return; }
          hold += dt;
          m.obj = `점주 설득 중... ${Math.min(100, Math.round(hold / 3 * 100))}%`;
          if (hold >= 3) {
            const cash = 350 + Math.round(this.R() * 300); total += cash;
            g.progress.addMoney(cash, '보호비');
            ui.subtitle(this.R() < 0.5 ? '점주: 알았어요, 가져가요! 다신 오지 마요.' : '점주: 이번 달 것까지만이에요...', 2.4);
            if (this.R() < 0.5) cr.report('threat', s.x, s.z, 5);
            k++; hold = 0;
            if (k >= 3) { this.contractDone('c_extort', `수금 $${total.toLocaleString()}`); return; }
            ui.setWaypoint(shops[k].x, shops[k].z, shops[k].label);
          }
        } else hold = 0;
      };
      m.cleanup = () => ui.clearWaypoint();
    },

    // ------------------------------------------------------------ laundering
    m_c_launder(m) {
      const g = this.game, ui = g.ui, pois = g.city.pois;
      m.title = BY_ID.c_launder.name; m.recId = 'c_launder';
      const f0 = this.focus();
      const ids = ['cafe', 'gallery', 'modShop', 'taxi', 'clothes', 'tour'].filter((k) => pois[k]);
      const stops = ids.map((k) => pois[k]).sort(() => this.R() - 0.5).slice(0, 3);
      let k = 0;
      m.timer = 420;
      ui.setWaypoint(stops[0].x, stops[0].z, stops[0].label);
      ui.subtitle('회계사 J: 가방 하나에 세 집. 경찰 달고 오면 아무도 안 받아.', 3);
      void f0;
      m.step = () => {
        const s = stops[k], f = this.focus(), v = g.player.vehicle;
        m.targets = [{ x: s.x, z: s.z, color: 0x2fbf71 }];
        m.progress = k / 3;
        const d = Math.hypot(f.x - s.x, f.z - s.z);
        m.obj = g.crime.level > 0 ? '수배 중이에요. 경찰부터 따돌리세요' : `돈 가방 맡기기 ${k} / 3 · ${s.label} (${Math.round(d)}m)`;
        if (d < (v ? 10 : 5) && (!v || v.speed < 2) && g.crime.level === 0) {
          k++; g.audio?.sfx('cash');
          ui.toast(`${s.label}: 세탁 완료 (${k}/3)`, 'good');
          if (k >= 3) { this.contractDone('c_launder'); return; }
          ui.setWaypoint(stops[k].x, stops[k].z, stops[k].label);
        }
      };
      m.cleanup = () => ui.clearWaypoint();
    },

    // ------------------------------------------------------------ hacking
    m_c_hack(m) {
      const g = this.game, ui = g.ui;
      m.title = BY_ID.c_hack.name; m.recId = 'c_hack';
      const tower = g.city.pois.novaTower || { x: 65, z: -65, label: '노바 타워' };
      ui.setWaypoint(tower.x, tower.z, tower.label);
      m.timer = 360;
      let stage = 0, tries = 0;
      const game = () => {
        stage = 2; m.timerPaused = true;
        let round = 0, code = '', input = '', showT = null;
        const draw = (msg) => {
          ui.openPanel('보안 서버 접속', `<div class="hack"><div class="hscr" id="hackScr">${msg}</div><div class="hkeys">${'1234567890'.split('').map((d) => `<button class="btn alt" data-k="${d}">${d}</button>`).join('')}<button class="btn alt" data-k="del">지우기</button></div><p class="meta">화면에 잠깐 나온 숫자를 기억했다가 그대로 누르세요. 3단계를 통과하면 해킹 성공이에요. 숫자 키보드도 돼요.</p></div>`);
          $('panelBody').onclick = (e) => { const b = e.target.closest('button'); if (b?.dataset.k) key(b.dataset.k); };
        };
        const next = () => {
          const len = 4 + round * 1;
          code = ''; for (let i = 0; i < len; i++) code += Math.floor(this.R() * 10);
          m.hackCode = code; // read by the automated test
          input = '';
          draw(`<div class="hlvl">단계 ${round + 1} / 3</div><div class="hcode">${code.split('').join(' ')}</div>`);
          clearTimeout(showT);
          showT = setTimeout(() => { const el = $('hackScr'); if (el) el.innerHTML = `<div class="hlvl">단계 ${round + 1} / 3</div><div class="hcode">${'_ '.repeat(code.length)}</div>`; }, 1400 + code.length * 250);
        };
        const key = (k) => {
          if (k === 'del') input = input.slice(0, -1); else input += k;
          const el = $('hackScr');
          if (el) el.innerHTML = `<div class="hlvl">단계 ${round + 1} / 3</div><div class="hcode">${input.split('').join(' ')}${' _'.repeat(Math.max(0, code.length - input.length))}</div>`;
          g.audio?.sfx('tick');
          if (input.length < code.length) return;
          if (input === code) {
            round++; g.audio?.sfx('checkpoint');
            if (round >= 3) { cleanupKeys(); ui.closePanel(); m.timerPaused = false; ui.toast('서버 해킹 성공! 데이터 전송 완료', 'good'); this.contractDone('c_hack'); return; }
            setTimeout(next, 500);
          } else {
            tries++; g.audio?.sfx('missionFail');
            cleanupKeys(); ui.closePanel(); m.timerPaused = false; stage = 1;
            g.crime.raise('threat', 2);
            ui.toast(tries >= 3 ? '보안 시스템이 잠겼어요' : '암호가 틀렸어요. 경보가 울려요! 경찰을 피한 뒤 다시 시도하세요', 'warn');
            if (tries >= 3) this.fail('해킹 실패');
          }
        };
        const onKey = (e) => { if (/^Digit\d$|^Numpad\d$/.test(e.code)) { e.preventDefault(); e.stopPropagation(); key(e.code.slice(-1)); } else if (e.code === 'Backspace') key('del'); };
        const cleanupKeys = () => { removeEventListener('keydown', onKey, true); clearTimeout(showT); };
        addEventListener('keydown', onKey, true);
        m.hackCleanup = cleanupKeys;
        next();
      };
      m.step = () => {
        const f = this.focus(), d = Math.hypot(f.x - tower.x, f.z - tower.z);
        if (stage === 2) { if (!ui.panelOpen) { m.hackCleanup?.(); stage = 1; m.timerPaused = false; } return; }
        m.targets = [{ x: tower.x, z: tower.z, color: 0x4cc9f0 }];
        m.obj = stage === 0 ? `노바 타워로 가세요 (${Math.round(d)}m)` : g.crime.level > 0 ? '경찰을 따돌린 뒤 다시 접속하세요' : '타워 앞에서 E로 서버에 접속';
        if (d < 25) stage = Math.max(stage, 1);
        if (stage === 1 && d < 25 && !g.player.vehicle && g.crime.level === 0) {
          ui.prompt('interact', '보안 서버 해킹', 4);
          if (g.input.pressed('interact')) game();
        }
      };
      m.cleanup = () => { ui.clearWaypoint(); m.hackCleanup?.(); };
    },
  });
}
