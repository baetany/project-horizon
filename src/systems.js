// Wires gameplay systems into the game (kept separate so systems can be
// added without touching the core loop). Order matters: simulation first,
// then interactions and missions, then UI (which reads prompts set this frame).
import { VehicleManager } from './vehicles/manager.js';
import { TrafficSystem } from './traffic/traffic.js';
import { PedestrianSystem } from './npc/pedestrians.js';
import { UI } from './ui/ui.js';
import { Audio } from './audio/audio.js';
import { Progress, freshState } from './gameplay/progress.js';
import { Places } from './gameplay/places.js';
import { Collectibles } from './gameplay/collectibles.js';
import { PhotoMode } from './gameplay/photo.js';
import { MissionSystem } from './missions/missions.js';
import { SaveSystem } from './save/save.js';
import { Net } from './net/net.js';
import { CrimeSystem } from './gameplay/crime.js';
import { StorySystem } from './story/story.js';
import { StuntSystem } from './gameplay/stunts.js';
import { AircraftSystem } from './gameplay/aircraft.js';
import { Underworld } from './gameplay/underworld.js';
import { Heists } from './gameplay/heists.js';
import { Explosives } from './gameplay/explosives.js';
import { log } from './core/log.js';

export function installSystems(game) {
  game.onInitSystems = async (progress) => {
    const step = async (p, msg) => { progress(p, msg); await new Promise((r) => setTimeout(r, 0)); };
    game.state = freshState();
    game.progress = new Progress(game);
    await step(0.87, '자동차 공장 가동 중');
    game.vehicles = new VehicleManager(game);
    game.traffic = new TrafficSystem(game);
    game.npc = new PedestrianSystem(game);
    await step(0.9, '지도 그리는 중');
    game.ui = new UI(game);
    game.audio = new Audio(game);
    game.places = new Places(game);
    game.crime = new CrimeSystem(game);
    game.missions = new MissionSystem(game);
    game.story = new StorySystem(game);
    game.stunts = new StuntSystem(game);
    game.aircraft = new AircraftSystem(game);
    game.underworld = new Underworld(game);
    game.heists = new Heists(game);
    game.explosives = new Explosives(game);
    await step(0.93, '숨겨진 별 배치 중');
    game.collectibles = new Collectibles(game);
    game.photo = new PhotoMode(game);
    game.saves = new SaveSystem(game);
    game.mp = new Net(game);
    game.env.timeScale = game.settings.timeScale ?? 60;
    game.env.autoWeather = game.settings.autoWeather !== false;

    // Small glue: radio, horn, discoveries, progress timers.
    const glue = {
      discT: 0,
      update(dt) {
        const g = game, p = g.player, v = p.vehicle;
        if (g.titleMode) return;
        g.progress.tick(dt);
        if (!g.ui.panelOpen && !g.ui.mapOpen) {
          if (v && g.input.pressed('radio')) { g.audio.cycleRadio(); this.stripT = 2.4; }
          if (v && g.input.pressed('horn')) g.audio.sfx('horn');
        }
        this.discT -= dt;
        if (this.discT <= 0) { this.discT = 0.5; const f = v || p; g.progress.checkDiscovery(f.x, f.z); }
        const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
        // every station in a row while switching, the current one lit, like a car stereo's preset strip
        this.stripT = Math.max(0, (this.stripT || 0) - dt);
        const strip = document.getElementById('radioStrip');
        strip.hidden = !(v && this.stripT > 0);
        if (!strip.hidden) {
          const A = g.audio, key = A.station + '/' + A.stations.length;
          if (strip.dataset.k !== key) {
            strip.dataset.k = key;
            strip.innerHTML = A.stations.map((s, i) => `<div${i === A.station ? ' class="on"' : ''}><b>${esc(s.name)}</b>${s.genre ? `<small>${esc(s.genre)}</small>` : ''}</div>`).join('');
          }
        }
        const radio = document.getElementById('radio');
        radio.hidden = !v || g.audio.station === 0;
        if (!radio.hidden) {
          // station name, plus artist and song for a few seconds after a change
          const [st, song] = g.audio.radioText.split(' · ');
          const key = st + '|' + (song || '');
          if (radio.dataset.k !== key) {
            radio.dataset.k = key;
            radio.innerHTML = `<b>♪ ${esc(st)}</b>${song ? `<span>${esc(song)}</span>` : ''}`;
            radio.classList.toggle('fresh', !!song);
          }
        }
      },
    };
    // unlock audio on the first user gesture
    const unlock = () => game.audio.unlock();
    addEventListener('pointerdown', unlock, { capture: true });
    addEventListener('keydown', unlock, { capture: true });

    game.systems.push(game.traffic, game.npc, game.vehicles, game.stunts, game.crime, game.places, game.underworld, game.heists, game.explosives, game.aircraft, game.missions, game.story, game.collectibles, game.photo, game.mp, glue, game.saves, game.ui, game.audio);
    game.saves.newGame();
    log.info('systems ready');
  };
}
