// Renders one Tower Clash Short: 1080x1920 (2160x3840 with rules.video.scale 2), 60 fps, H.264 + AAC sound.
// The battle is paced to end close to rules.video.fightSeconds; the video ends rules.video.outroSeconds after it.
// Output: out/tower-clash.mp4, out/thumb.jpg and out/meta.json (title, description and tags for the upload).
// SEED=<n> picks the battle; SECS=<n> makes a short test clip; SCALE=1 renders at 1080x1920; STILLS=1 writes a few
// still frames to out/ instead of a video.
'use strict';
// (2026-12-06) the long's big moments (broadcast.js lower thirds), for the crowd's roar under each (ambience.js)
const BC_MOMENTS = [];
// (2026-12-06) a heartbeat under the music while it's neck and neck late on (ambience.js heartbeat/tension; rules.tension)
const HBR = [];
const { createCanvas, registerFont } = require('canvas');
const GRADE_VF = (() => { try { const g = (require('./rules.json').video || {}).grade || {}; const sat = g.saturation ?? 1.4, con = g.contrast ?? 1.06, gam = g.gamma ?? 0.97;
  return sat === 1 && con === 1 && gam === 1 ? '' : `,eq=saturation=${sat}:contrast=${con}:gamma=${gam}`; } catch (e) { return ''; } })();
const { spawn } = require('child_process');
const POST = require('./post.js');
const { once } = require('events');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

registerFont(path.join(__dirname, 'fonts/BarlowCondensed-ExtraBoldItalic.ttf'), { family: 'Barlow Condensed', weight: '800', style: 'italic' });
registerFont(path.join(__dirname, 'fonts/BarlowCondensed-Bold.ttf'), { family: 'Barlow Condensed', weight: '700', style: 'normal' });

const RVB = require('./engine.js');
const Music = require('./music.js');
RVB.makeCanvas = (w, h) => createCanvas(w, h);
const D = require('./td-data.js');
const SEO = require('./seo.js');   // (2026-12-12: titles, descriptions, tags and hashtags to what gets videos found and clicked)
const rules = JSON.parse(fs.readFileSync(path.join(__dirname, 'rules.json'), 'utf8'));
// (2026-11-29) the channel's own colour round the battlefield, like its profile picture and banner (rules.brand; engine.js background)
RVB.BRAND = rules.brand && rules.brand.on !== false && process.env.BRAND !== '0' ? rules.brand : null;
const VID = rules.video || {};
const FPS = 60, W = 1080, H = 1920, SR = 48000, RS = Math.max(1, Math.min(2, Number(process.env.SCALE || VID.scale || 1)));
RVB.RS = RS;
const { TD } = require('./td-game.js');
const { TDCam } = require('./td-cam.js');
const FO = require('./faceoff.js');
const Fun = require('./fun.js');   // (2026-11-28) the fun layer: captions, reaction faces, prompts (looks and sound only)
const Ambience = require('./ambience.js');   // (2026-12-02) the quiet sound of the place under the music: sea, wind, forest, fire...
const Master = require('./master.js');   // (2026-12-02) the finishing pass for the sound: -14 LUFS, true peak, AAC 384k
const Eggs = require('./eggs.js');   // (2026-12-02) the Easter eggs hidden in the map: the golden duck and more (looks only)
// (2026-12-02) the places on this map where an Easter egg can hide (eggs.js): off the paths (where troops walk), the tower pads,
// the base, the lava and the ground patches, and clear of the scenery (td-draw.js propSpots), tucked beside a tree or a rock when
// one is near; inside the part of the battlefield every phone shows (clear of the like/comment column and of the prompt lane).
// The egg's own dice (R) only.
function towerEggPlaces(game) {
  const AR = E.AR, dy = E.UI_DY || 0, long = process.env.LONG === '1' && process.env.LONG_ONE === '1', TDm = require('./td.js');
  const box = { x0: AR.x + 80, x1: AR.x + AR.w - 80, y0: AR.y + 44, y1: long ? AR.y + AR.h - 44 : Math.min(AR.y + AR.h - 44, 1130 - dy) };
  const props = (game.propSpots ? game.propSpots() : []).map(p => ({ x: AR.x + p.x, y: AR.y + p.y, r: p.r }));
  const free = (hab, x, y) => {
    if (hab !== 'land' || x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1 || (!long && x > 845 && y + dy > 880)) return false;
    for (const L of game.lanes || []) if (TDm.distToLane(L, x, y).d < TDm.PATH_W / 2 + 22) return false;
    if ((game.spots || []).some(o => Math.hypot(o.x - x, o.y - y) < 54)) return false;
    if (game.base && Math.hypot(game.base.x - x, game.base.y - y) < 120) return false;
    const lb = game.lavaBand; if (lb && y > lb.y - 30 && y < lb.y + lb.h + 30) return false;
    if ((game.zones || []).some(z => Math.hypot(z.x - x, z.y - y) < z.r + 18)) return false;
    if (props.some(p => Math.hypot(p.x - x, p.y - y) < p.r + 16)) return false;
    return true;
  };
  return {
    free,
    spot(hab, R) {
      if (hab !== 'land') return null;
      let best = null, bs = -1;
      for (let i = 0; i < 80; i++) {
        const x = box.x0 + R() * (box.x1 - box.x0), y = box.y0 + R() * (box.y1 - box.y0);
        if (!free('land', x, y)) continue;
        const near = props.some(p => Math.hypot(p.x - x, p.y - y) < p.r + 40);
        const sc = (near ? 2 : 0) + R();
        if (sc > bs) { bs = sc; best = { x, y }; }
      }
      return best;
    },
  };
}
const CO = require('./coldopen.js');
const { Cliff } = require('./cliffhanger.js');
const E = RVB._, { DEF, ATK } = require('./td.js');
// (2026-12-01, Rellz: "dont make it 7 battles 1 vid long make it 1 long battle with visible and understandable progression")
// LONG=1 LONG_ONE=1: one long siege for the long-form video (rules.long.one: seconds, waves, acts), drawn as a 1920x1080 broadcast
// (broadcast.js: the battlefield in the middle, the sides' live cards, the progress timeline, the story graph, the event log)
const LONG1 = process.env.LONG === '1' && process.env.LONG_ONE === '1', LG = ((rules.long || {}).one) || {};
// (2026-12-17, Rellz: "it shouldn't be a compilation ... 1 very long landscape video with a storyline and cinematic throughout")
// the long as one film (cinema.js, rules.long.one.style 'cinema'; 'broadcast' = the old broadcast layout)
const CINE1 = LONG1 && (process.env.LONG_STYLE || LG.style || 'cinema') === 'cinema';
const OUTRO = LONG1 ? (LG.outroSeconds || 9) : (VID.outroSeconds || 3), FIGHT = LONG1 ? Number(process.env.LONG_SECS || LG.seconds || 480) : (VID.fightSeconds || 60);
const LWAVES = Number(process.env.LONG_WAVES || LG.waves || 28), LACTS = Number(process.env.LONG_ACTS || LG.acts || 4);   // (LONG_WAVES, LONG_ACTS: tests)
const SECS = process.env.SECS ? Number(process.env.SECS) : FIGHT + OUTRO;
// rules.video.pace: the battle plays at this fraction of real speed (0.85: a little slower, so every blow and every fall can be
// seen; Rellz 2026-11-15 "it goes too fast"), so the video is about SECS / PACE long
const PACE = Math.max(0.5, Math.min(1, VID.pace || 1));
const MAXFRAMES = Math.ceil(FPS * (SECS / PACE + 60));   // room for overtime (no time limit: the battle ends when the boss or the base falls)
const OUT = path.join(__dirname, 'out');
const seed = process.env.SEED ? Number(process.env.SEED) >>> 0 : crypto.randomBytes(4).readUInt32LE(0);
// (rules.atmos, 2026-12-01) the light over the battlefield: clouds' shadows, the sun, dust (atmos.js, the same in all three games)
RVB.ATMOS = rules.atmos && rules.atmos.on !== false && process.env.ATMOS !== '0' ? require('./atmos.js').create(seed, rules.atmos) : null;
// (rules.life, 2026-12-06) the living world over the battlefield: birds and their shadows, butterflies, leaves, embers, sand, bats,
// fireflies, seeds, motes, mist, rain rings... (life.js, the same in all three games; looks only, its own dice), made for each
// battle from its map the first time it is drawn (the picks' own snow isn't doubled; rain brings rings on the ground)
// (2026-12-08) lava that looks real (lava.js, the same file as Army Clash's): td-draw.js drawLava / drawLavaTop; rules.video.lava false = the old flat look
RVB.LAVA = (rules.video || {}).lava !== false ? require('./lava.js') : null;
RVB.LIFE = rules.life && rules.life.on !== false && process.env.LIFE !== '0' ? (L => game => L.create((seed ^ (game.seed >>> 0)) >>> 0, Object.assign({}, rules.life, { map: game.opts.map, wind: RVB.ATMOS && RVB.ATMOS.wind, drop: game.pkWx === 'snow' ? ['snow'] : [], add: game.pkWx === 'rain' || game.weather === 'rain' ? ['ripples'] : [] })))(require('./life.js')) : null;
const pick = RVB.rng(seed ^ 0x7D3C1A);

// what's been posted so far: line-ups, maps and layouts rotate from the count, and titles avoid repeats
const pastVideos = (() => { try { return fs.readFileSync(path.join(__dirname, 'videos.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(Boolean); } catch (e) { return []; } })();
const posted = pastVideos.length;
// (SLOT=<n>: long-form videos (long.js) give each of their battles its own slot, so maps and line-ups differ)
const slot = process.env.SLOT ? Number(process.env.SLOT) : posted;

// ----- the battle's set-up -----
const weighted = obj => { const e = Object.entries(obj).filter(([, w]) => w > 0), tot = e.reduce((s, [, w]) => s + w, 0); let r = pick.next() * tot; for (const [k, w] of e) if ((r -= w) <= 0) return k; return e[e.length - 1][0]; };
const layout = process.env.LAYOUT || D.LAYOUT_KEYS[slot % D.LAYOUT_KEYS.length];
// holiday specials (holiday.js, the same file as Army Clash's; Rellz 2026-11-16): on a holiday the map that suits it is used
const Holiday = require('./holiday.js'), HOL = Holiday.of();
// (2026-11-16) the six new worlds (td-worlds.js) each get shown once first, in turn, before the usual rotation takes them in
const NEW_WORLDS = ['rainbow', 'sweets', 'pyramid', 'shroom', 'clouds', 'crystal'], seenMaps = new Set(pastVideos.map(v => v.map));
const map = process.env.MAP || Holiday.map(HOL, D.MAP_KEYS) || NEW_WORLDS.find(m => !seenMaps.has(m)) || D.MAP_KEYS[(slot * 5 + 3) % D.MAP_KEYS.length];
const era = D.TD_MAPS[map].era;
const defOk = D.DEF_LINEUPS.filter(l => !l.eras || l.eras.includes(era));
const defense = defOk[(slot * 3 + 1) % defOk.length];
const attack = D.ATK_LINEUPS[(slot * 3) % D.ATK_LINEUPS.length];
// Rellz's picks (rules.picks, 2026-11-17, all three games; td-picks.js): PICKS=0 turns them off for a test
// (2026-11-21: put back: the 1-upload-a-day rewrite had dropped them from this file, and with them the commentator, the crowd
// and the map music)
const MUSIC_MAP = { forest: ['epic', 'forest'], bombed: ['modern', 'war'], enchanted: ['epic', 'forest'], beach: ['ancient', 'desert'], snow: ['epic', 'snow'], dunes: ['ancient', 'desert'],
  swamp: ['ancient', 'forest'], neon: ['scifi', 'synth'], temple: ['epic', 'snow'], graveyard: ['ancient', 'war'], moon: ['scifi', 'synth'], furnace: ['epic', 'war'], frozen: ['epic', 'snow'],
  castle: ['ancient', 'war'], rainbow: ['scifi', 'synth'], sweets: ['modern', 'snow'], shroom: ['ancient', 'forest'], pyramid: ['ancient', 'desert'], clouds: ['epic', 'snow'],
  crystal: ['scifi', 'snow'], blossom: ['ancient', 'forest'] };
// (2026-12-08, Rellz: "improve music quality make it different range of different music that reflects the maps") with the shared
// music.js's newer themes (rules.music.human), each map gets the one that fits it best instead of the nearest of the first six:
// the graveyard an organ and a harpsichord, the castle and the temple brass and a choir, the beach a shanty, the moon and the
// crystal caves shimmering bells, the rainbow bright pop, the sweets a bouncy marimba, the clouds a flute and a harp
if ((rules.music || {}).human) Object.assign(MUSIC_MAP, { graveyard: ['ancient', 'spooky'], castle: ['epic', 'heroic'], temple: ['epic', 'heroic'], beach: ['ancient', 'shanty'],
  moon: ['scifi', 'cosmic'], crystal: ['scifi', 'cosmic'], rainbow: ['modern', 'rainbow'], sweets: ['modern', 'candy'], clouds: ['epic', 'sky'], swamp: ['ancient', 'jungle'] });
const PK = rules.picks && rules.picks.on && process.env.PICKS !== '0' ? rules.picks : null;
const Commentary = require('./commentary.js');
const Narrate = require('./narrate.js');
const Titans = require('./titans.js');
const mode = process.env.MODE || weighted(Object.assign({}, rules.modes || { classic: 1 }, PK && PK.modes ? PK.modes : {}));
const defOrder = D.ORDERS[Math.floor(pick.next() * D.ORDERS.length)];
const atkBand = D.WARBANDS[Math.floor(pick.next() * D.WARBANDS.length)];
const pairs = rules.teamPairs || [['GOLD', 'PURPLE']];
const pair = pairs[slot % pairs.length];
RVB.setTeams(pair[0], pair[1]);
const events = (rules.events || []).map(type => ({ type }));

const optsFor = (power, s) => ({ ...(process.env.LONG === '1' ? { landHud: true } : {}) /* (2026-11-29: the long's side-column treasury, td-draw.js) */, ...(LONG1 ? { waves: LWAVES, acts: LACTS } : {}), map, layout, target: FIGHT, fixedLength: FIGHT + OUTRO, outroSecs: OUTRO, ui: 2, art: 2, anim: true, groundLift: (rules.video || {}).groundLift, spill: (rules.video || {}).spill, humans: (rules.ui || {}).humans !== false, noRings: !!(rules.ui || {}).noRings, ...((rules.ui || {}).blood && rules.ui.blood.on ? { blood: rules.ui.blood } : {}), shine: { on: true, gloss: 1, rim: 1, damage: true, screen: 1, density: 1.6 }, remains: true, clean: true, smooth: true, tdPace: PACE,
  tdMode: mode, attack, towers: defense.towers, defOrder, atkBand, events, power, seed: s, pacing: rules.pacing, backdrop: (rules.video || {}).backdrop && rules.video.backdrop.on !== false ? rules.video.backdrop : undefined, tdLogic: process.env.LOGIC === '0' || !rules.tdLogic || rules.tdLogic.on === false ? null : rules.tdLogic, slay: process.env.SLAY === '0' ? null : rules.slay, ...(PK ? { picks: Object.assign({}, PK, { on: true, holiday: HOL ? HOL.key : null }) } : {}) });

// ----- balance on the spot: quick headless battles with this set-up and other dice, aiming at an even chance -----
function quick(power, s) {
  const g = new TD(s, optsFor(power, s));
  g.fixedTicks = true; g.tickAcc = 0;
  let k = 0; while (g.phase === 'fight' && k < FPS * (FIGHT + 50) / PACE) { g.frame(1 / FPS); g.sfx.length = 0; k++; }
  return { def: g.tdWinner === 0, T: g.fightT, hp: g.base.hp, fell: g.stat.fell.length, kills: Object.values(g.stat.towerKills).reduce((x, y) => x + y, 0), troops: g.start[1] };
}
// a close finish for this very battle: the dice pick which side should win (an even chance), then the attackers' strength
// is chosen so that side wins late and narrowly (the base scraped down, or broken in the last seconds). The battle itself
// is the same with or without the camera, so the headless run predicts the video.
function closeFinish() {
  const want = pick.next() < ((rules.balance || {}).target ?? 0.5) ? 'def' : 'atk';
  const t0 = Date.now(); let best = null;
  // (a long siege needs stronger attackers to have a chance: the defenders' gold and upgrades pile up over many waves)
  for (let p = 0.4; p <= (LONG1 ? (LG.maxPower || 16) : (rules.slay || {}).on ? (rules.slay.maxPower ?? 5.2) : 5.2); p *= ((rules.quality || {}).fine ? 1.07 : 1.12)) {
    const r = quick(p, seed), side = r.def ? 'def' : 'atk';
    // close: a defenders' win with the base scraped down (about 10-35%), or an attackers' win in the last seconds
    const F = FIGHT, u = 60 / F;   // (the battle's planned length: 60 s for a Short, the numbers are the same)
    const close = r.def ? 60 - Math.abs(r.hp - 20) * 1.2 + Math.min(r.T, F - 2) * 0.4 * u : Math.min(r.T, F - 0.6) * 1.1 * u;
    const sc = close + (side === want ? 40 : 0) - Math.max(0, r.T - (F + 2)) * 3 * u;   // a long overtime is a worse video
    if (!best || sc > best.sc) best = { p, sc, r };
  }
  console.log(`close finish: wanted the ${want === 'def' ? 'defenders' : 'attackers'}; x${best.p.toFixed(2)} gives ${best.r.def ? 'defenders' : 'attackers'} at ${best.r.T.toFixed(1)} s, base ${Math.round(best.r.hp)}% (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  // how dramatic this battle can be made (for choosing between candidate battles: pick-seed.js)
  closeFinish.r = best.r; closeFinish.drama = best.sc + (best.r.fell || 0) * 3 + (best.r.T >= FIGHT * 0.9 ? 10 : 0) - (best.r.T < FIGHT * 0.8 ? 15 : 0);
  return best.sc > 0 ? best.p : null;
}
function tune() {
  const B = rules.balance || {}, n = B.tests || 12, steps = B.steps || 4, target = B.target ?? 0.5;
  let lo = B.lo || 0.55, hi = B.hi || 1.9, best = 1, bestErr = 9;
  const t0 = Date.now();
  for (let st = 0; st < steps; st++) {
    const mid = (lo + hi) / 2;
    let w = 0; for (let i = 0; i < n; i++) if (quick(mid, (seed ^ ((i + 1) * 0x9E3779B1)) >>> 0).def) w++;
    const rate = w / n, err = Math.abs(rate - target);
    if (err < bestErr) { bestErr = err; best = mid; }
    console.log(`balance: attackers x${mid.toFixed(3)} -> defenders win ${Math.round(rate * 100)}%`);
    if (rate > target) lo = mid; else hi = mid;
  }
  console.log(`balance settled on x${best.toFixed(3)} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  return best;
}

function ffmpeg(args) {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((resolve, reject) => { p.on('error', reject); p.on('close', code => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`)))); });
  return { p, done };
}
function writeWav(file, L, R, frames) {
  const buf = Buffer.alloc(44 + frames * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + frames * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < frames; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(file, buf);
}
const tc = s => String(s).toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Of|The|And)\b/g, w => w.toLowerCase()).replace(/^./, c => c.toUpperCase());

async function main() {
  const t0 = Date.now();
  fs.mkdirSync(OUT, { recursive: true });
  const power = process.env.POWER ? Number(process.env.POWER) : (closeFinish() ?? tune());
  if (process.env.SCORE_ONLY) { fs.writeFileSync(path.join(OUT, `score-${seed}.json`), JSON.stringify({ seed, power, drama: closeFinish.drama ?? 0, r: closeFinish.r })); return; }
  const game = new TD(seed, optsFor(power, seed));
  // (the long battle, 2026-12-02, Rellz: "longs have nothing to do with shorts": none of the Shorts' screen UI over the battlefield
  // (scoreboard, banners, cards, strips, combo, MVP, poll); only the world's own words stay: health bars, names, floating numbers,
  // the base's damage, the merchant's badges, the boss's taunt. broadcast.js draws everything else. Looks only)
  if (LONG1) { game.noUi = true; game.worldUi = true; }
  // (2026-12-02, Rellz: "duck should be placed in the map like easter egg not on the screen more easter eggs") the Easter eggs
  // (eggs.js, the same in all three games): the golden duck and a few more secrets hidden IN the map, off the paths and the pads,
  // drawn in the world pass under the troops (engine.js eggsDraw); the description lists only the ones really on screen
  const EGR = rules.eggs || {}, EAR = E.AR, EDY = E.UI_DY || 0;
  const EGG = EGR.on === false ? null : Eggs.create(Object.assign({ seed, self: 'tower', n: LONG1 ? (EGR.long ?? 5) : (EGR.shorts ?? 3), holiday: HOL && HOL.key, map: game.opts.map, month: new Date().getUTCMonth(), night: game.mod === 'night' || !!game.pkDusk || ['graveyard', 'grave', 'haunted', 'swamp', 'shroom'].includes(game.opts.map),
    rainbow: EGR.rainbow, scale: EGR.scale ?? 1.15, T: SECS + 6, rs: RS, font: (sz, w = 800) => E.font(sz, w),
    area: LONG1 ? { x0: EAR.x + 8, y0: EAR.y + EDY + 8, x1: EAR.x + EAR.w - 8, y1: EAR.y + EDY + EAR.h - 8 } : undefined, column: !LONG1 }, towerEggPlaces(game)));
  if (EGG) game.eggsDraw = c => EGG.draw(c, game.eggT || 0, { hide: (x, y) => game.underLava(x, y) });
  const director = rules.cinematic !== false ? new TDCam(game, { seed }) : null;
  // (retention, 2026-11-16) a rare golden boss in about one battle in eight (looks only; rules.rare.golden is the chance)
  // (2026-12-12: it came up 4 times in 9 days, three of them titled the same way, so it wasn't rare any more) never twice
  // within rules.rare.gap videos; a long is never counted
  const goldenGap = (rules.rare || {}).gap ?? 8, goldenLately = pastVideos.slice(-goldenGap).some(v => v.golden || v.titleKind === 'rare');
  const golden = !goldenLately && (Math.imul(seed ^ 0x60D15, 2654435761) >>> 0) / 4294967296 < ((rules.rare || {}).golden ?? 0.125);
  game.golden = golden;
  const episode = posted + 1;
  if (!director) { game.fixedTicks = true; game.tickAcc = 0; }
  const synth = new RVB.Synth(SR, MAXFRAMES / FPS + 4);
  const canvas = createCanvas(W * RS, H * RS), ctx = canvas.getContext('2d');
  console.log(`seed ${seed} · ${D.LAYOUTS[layout].name} · ${D.TD_MAPS[map].name} · ${mode} · ${defense.name} vs ${attack.name} · ${pair.join(' v ')} · power x${power.toFixed(3)}`);

  const stills = process.env.STILLS === '1';
  const silent = path.join(OUT, 'video-only.mp4');
  const enc = stills ? null : ffmpeg([
    '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', LONG1 ? '1920x1080' : `${W * RS}x${H * RS}`, '-r', String(FPS), '-i', '-',
    // (2026-11-28, Rellz: "make it more saturated") a colour grade on the way out, the same in all three games: richer colour and
    // a touch more contrast (rules.video.grade; saturation 1 and contrast 1 = the old look). Looks only.
    // (2026-12-01, Rellz: "add post processing to make it look better") then the finishing pass (post.js, the same in all three
    // games): bloom, a filmic curve, the channel's grade, a vignette and a fine grain. rules.post.on false = the old chain exactly
    '-vf', LONG1 ? POST.vf(rules, 1920, 1080, GRADE_VF) : POST.vf(rules, W * RS, H * RS, GRADE_VF),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', RS > 1 ? '19' : '18', '-maxrate', RS > 1 ? '34M' : '12M', '-bufsize', RS > 1 ? '68M' : '24M',
    '-profile:v', 'high', '-level', RS > 1 ? '5.2' : '4.2', '-g', String(FPS * 2), '-fps_mode', 'cfr',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-r', String(FPS), silent,
  ]);
  // ----- the thumbnail, made before the video from a headless copy of the same battle (it plays out identically): the
  // busiest moment of the middle of the battle (many attackers on the board, the base still up) as its background. -----
  let fullGame = null, cliffed = false, thumbCv = null, nFrames = 0, introInfo = null, finale = null, coldT = 0;
  const timeline = [];
  if ((rules.thumbnail || {}).on !== false) {
    const tt0 = Date.now(), g2 = fullGame = new TD(seed, optsFor(power, seed)), cv2 = createCanvas(W * RS, H * RS), c2 = cv2.getContext('2d');
    g2.fixedTicks = true; g2.tickAcc = 0;
    let thumbBg = null, thumbScore = -1, thumbT = 0, k = 0;
    // (Rellz 2026-11-17) how much is happening, frame by frame, for the cold open: kills, the base being hit, a crowd at the walls,
    // the boss close in
    const heat = []; let hk = g2.killLog.length + (g2.killLogShifted || 0), hb = g2.base.hp, hf = 0;
    while (!g2.finished && k < FPS * ((FIGHT + OUTRO) / PACE + 60)) {
      if (g2.phase === 'fight') {
        const kc = g2.killLog.length + (g2.killLogShifted || 0), b = g2.base;
        let near = 0; for (const u of g2.units) if (u.team === 1 && !u.dead && !u.gone && Math.hypot(u.x - b.x, u.y - b.y) < 320) near++;
        const boss = g2.bossU && !g2.bossU.dead && Math.hypot(g2.bossU.x - b.x, g2.bossU.y - b.y) < 420;
        const fell = g2.towers.filter(t => t.dead).length, booms = (g2.booms || []).filter(o => o.t === 0).length;
        heat.push([g2.fightT, Math.max(0, kc - hk) * 2 + Math.max(0, hb - b.hp) / (b.max || 100) * 300 + near * 0.03 + (boss ? 0.4 : 0) + Math.max(0, fell - hf) * 10 + booms * 1.5]);
        hk = kc; hb = b.hp; hf = fell;
      }
      if (g2.phase === 'fight' && k % 30 === 0 && g2.fightT > FIGHT * 0.35 && g2.fightT < FIGHT * 0.85) {
        const atk = g2.units.filter(u => u.team === 1 && !u.dead && !u.gone).length, sc = atk * (1 + (g2.bossU && !g2.bossU.dead ? 1 : 0)) * (g2.base.hp > 0 ? 1 : 0);
        if (sc > thumbScore) { thumbScore = sc; thumbT = g2.fightT; c2.setTransform(RS, 0, 0, RS, 0, 0); g2.drawPicture(c2); thumbBg = thumbBg || createCanvas(W, H); const bc = thumbBg.getContext('2d'); bc.clearRect(0, 0, W, H); bc.drawImage(cv2, 0, 0, W, H); }
      }
      g2.frame(1 / FPS); g2.sfx.length = 0; k++;
    }
    // (retention, 2026-11-16) the finale: this copy has played the battle through, so the camera knows when and where the
    // final blow lands and goes there in slow motion (rules.video.finale: false turns it off)
    { const endT = g2.lastFightT ?? g2.fightT, ld = g2.lastDeath;
      if (VID.finale !== false && g2.phase !== 'fight') finale = { t: endT, how: ld && ld.t >= endT - 0.05 ? 'kill' : 'time', uid: ld ? ld.uid : 0, by: ld ? ld.by : 0, x: ld ? ld.x : g2.base.x, y: ld ? ld.y : g2.base.y };
    }
    // the cold open's moment (coldopen.js, the same in all three games): the busiest stretch of the battle, with a bonus for
    // action that builds into it; never the first 8 s or the last 4 s, so the result stays a secret
    { const endT = g2.lastFightT ?? g2.fightT; coldT = (LONG1 ? CO.pick(heat, { endT, minT: endT * 0.25, tail: endT * 0.25 }) : CO.pick(heat, { endT, minT: 8, tail: 4 })) ?? thumbT; }   // (the long's teaser: from the middle of the siege)
    if (!thumbBg) { c2.setTransform(RS, 0, 0, RS, 0, 0); g2.drawPicture(c2); thumbBg = createCanvas(W, H); thumbBg.getContext('2d').drawImage(cv2, 0, 0, W, H); }
    const tcv = createCanvas(W, H), tctx = tcv.getContext('2d');
    const keepRS = RVB.RS; RVB.RS = 1;
    g2.drawThumbTD(tctx, thumbBg);
    { const best = g2.towers.slice().sort((x, y) => (y.tier - x.tier) || (y.kills - x.kills))[0];
      introInfo = { g: g2, tower: best || null, towerType: best && best.u.type, towerName: best ? best.def.name : 'THE TOWERS', towers: Math.max(g2.towers.length, g2.stat.built, 1), bossType: g2.bossType, bossName: (D.BOSSES[g2.bossType] || {}).name || E.labelOf(g2.bossType), waves: g2.plan.filter(w => !w.mini).length }; }
    RVB.RS = keepRS;
    fs.writeFileSync(path.join(OUT, 'thumb.jpg'), tcv.toBuffer('image/jpeg', { quality: 0.92 }));
    POST.still(rules, path.join(OUT, 'thumb.jpg'));   // (2026-12-01) the same finishing look as the video (post.js)
    thumbCv = createCanvas(W * RS, H * RS); thumbCv.getContext('2d').drawImage(tcv, 0, 0, W * RS, H * RS);
    console.log(`thumbnail made in ${((Date.now() - tt0) / 1000).toFixed(0)} s`);
  }
  if (director && finale) { director.fin = finale; game.finalePlan = finale; game.noLate = true; }
  // ----- (long-form, LONG_ONE=1) the broadcast (broadcast.js): the acts come from the headless copy's waves (each act starts with
  // its first wave), the battle's length from its ending; every frame the live state is read from the game (looks only) -----
  let BC = null, bcState = null, BC_T = FIGHT, bcPhases = [], bcResultAt = null, bcPeakVt = null, bcThumbSc = -1, bcThumbVt = null, NRV = null;
  const TSQ = 1.25;   // (the film: the bosses' lines are captions in speech marks, so they get the sped-up voice too)
  const bcChapters = [], bcSeen = new Set();
  if (LONG1 && fullGame) {
    const g2 = fullGame, acts = LACTS;
    BC_T = Math.max(10, g2.lastFightT ?? g2.fightT);
    const normal = g2.plan.filter(w => !w.boss).sort((a, b) => a.i - b.i), nN = normal.length;
    const NAMES = LG.names || ['FIRST CONTACT', 'THE IRON TIDE', 'THE BREAKING POINT', 'THE FINAL ASSAULT', 'NO WAY BACK', 'LAST LIGHT'];
    for (let a = 0; a < acts; a++) {
      const w0 = normal[Math.floor(nN * a / acts)]; if (!w0) continue;
      const t0 = a === 0 ? 0 : (w0.startT ?? w0.at);
      if (t0 >= BC_T - 2) break;
      const lo = Math.floor(nN * a / acts) + 1, hi = Math.floor(nN * (a + 1) / acts);
      bcPhases.push({ name: NAMES[a % NAMES.length], sub: `WAVES ${lo} TO ${hi}${a === acts - 1 ? ' · THEN THE BOSS' : ' · THEN AN ACT BOSS'}`, t0 });
    }
    bcPhases.forEach((p, i) => { p.t1 = i < bcPhases.length - 1 ? bcPhases[i + 1].t0 : BC_T; });
    const AR0 = E.AR, dy = E.UI_DY || 0;
    const bcSides = [{ name: game.defOrder[0], short: 'DEFENDERS', col: E.TEAMS[DEF].c }, { name: game.atkBand[0], short: 'ATTACKERS', col: E.TEAMS[ATK].c }];
    if (CINE1) {
      // (cinema.js) the film's camera is the only camera: the vertical frame is drawn wide (the director keeps its own camera, put
      // back after each frame), and the film's camera follows where the director would look: the densest knot of attackers
      let fcAt = -1, fcV = null;
      const focus = () => { if (game.phase !== 'fight' || !director || !director.front) return fcV; if (fcAt === game.t) return fcV; fcAt = game.t; try { const p = director.front(); fcV = { x: p.x, y: p.y + dy }; } catch (e) { fcV = null; } return fcV; };
      // (narrate.js, 2026-12-17 evening) the captions spoken: sfx/speak.py makes each caption's own words as it comes up
      NRV = (LG.voice || {}).on === false ? null : await Narrate.start({ game: 'tower', out: OUT });
      BC = require('./cinema.js').create({ game: 'tower-clash', src: { W, H, RS }, arena: [AR0.x + 2, AR0.y + dy + 2, AR0.w - 4, AR0.h - 4], phases: bcPhases, T: BC_T, sides: bcSides, focus,
        noClip: () => !!game.wNow || !!game._camOut, voice: NRV ? q => NRV.say(q) : null,
        title: { kicker: `A SIEGE IN ${require('./cinema.js').chapters(bcPhases.length)}`, big: `THE ${game.waveN}-WAVE SIEGE`, sub: `${game.defOrder[0]} AGAINST ${game.atkBand[0]}` },
        story: { open: [`AT DAWN, ${game.atkBand[0]} MARCH ON THE BASE`, `IT MUST HOLD THROUGH ${game.waveN} WAVES AND EVERY BOSS`], dusk: 'THE SUN IS SETTING ON THE SIEGE', night: 'NIGHT FALLS. THE ATTACKERS KEEP COMING' } });
    } else BC = require('./broadcast.js').create({ game: 'tower-clash', src: { W, H, RS }, arena: [AR0.x + 2, AR0.y + dy + 2, AR0.w - 4, AR0.h - 4], phases: bcPhases, T: BC_T, sides: bcSides });
    const GOLDC = '#FFD23F';
    bcState = (mode, vt) => {
      const g = game, b = g.base, t = mode === 'window' ? 0 : Math.min(g.fightT, BC_T);
      const st = { mode, vt, t };
      if (mode === 'window') {
        st.windowLeft = [{ text: 'ONE BATTLE · NO CUTS', small: true }, { text: `${g.waveN} WAVES`, big: true }, { text: 'ONE BASE' }, { text: 'THE FULL SIEGE TO THE END', small: true, col: GOLDC }];
        st.windowRight = [{ text: 'PICK A SIDE NOW', small: true }, { text: 'WILL THE BASE' }, { text: 'SURVIVE?', big: true, col: GOLDC }, { text: 'COMMENT SURVIVE OR FALL', small: true }];
        return st;
      }
      const live = g.towers.filter(q => !q.dead).length, alive = g.units.filter(u => u.team === ATK && !u.dead && !u.gone && !u.tower).length, left = alive + g.reserve[ATK];
      const hp = Math.max(0, b.hp) / (b.max || 100), atkF = left / Math.max(1, g.start[ATK]), kills = g.killLog.length + (g.killLogShifted || 0);
      st.sides = [
        { num: Math.max(0, Math.round(b.hp)), unit: '%', label: 'BASE HEALTH', bar: hp, sub: 'DEFENDING THE BASE', stats: [['TOWERS STANDING', live], ['TOWERS BUILT', g.stat.built], ['UPGRADES', g.stat.upgrades], ['GOLD', Math.round(g.gold)]] },
        { num: left, label: 'ATTACKERS STILL TO COME OR ON THE FIELD', bar: atkF, sub: 'BREAKING THE BASE', stats: [['WAVE', `${Math.min(g.waveShown || 0, g.waveN)} / ${g.waveN}`], ['ON THE FIELD', alive], ['DEFEATED', kills], ['TOWERS DESTROYED', g.stat.fell.length]] },
      ];
      st.share = [hp / Math.max(0.001, hp + atkF)];
      st.events = [];
      for (const c of g.cards) if (!bcSeen.has(c) && c.t0 <= g.t && c.text && c.kind !== 'guess') { bcSeen.add(c); st.events.push({ t, text: c.text, col: c.col, big: !!c.big && c.kind !== 'chapter', icon: c.big && c.kind === 'wave' ? 'horns' : undefined }); }
      st.callouts = [];
      if (t > 7) st.callouts.push({ id: 'stakes', title: `${g.waveN} WAVES · ONE BASE`, lines: ['THE BASE MUST OUTLAST EVERY WAVE AND THE BOSS', 'COMMENT SURVIVE OR FALL BEFORE IT ENDS'], col: GOLDC, dur: 5.5 });
      if (t > BC_T * 0.5) st.callouts.push({ id: 'half', title: 'HALFWAY REPORT', lines: [`BASE AT ${Math.round(b.hp)}% · ${live} TOWER${live === 1 ? '' : 'S'} STANDING`, `${Math.min(g.waveShown || 0, g.waveN)} OF ${g.waveN} WAVES SENT · ${left} ATTACKERS LEFT`, `${kills} ATTACKERS DEFEATED SO FAR · ${g.stat.fell.length} TOWER${g.stat.fell.length === 1 ? '' : 'S'} LOST`], col: '#7DD3FC', dur: 6.5 });
      if (t > BC_T * 0.8) st.callouts.push({ id: 'pick', title: 'LOCK IN YOUR PREDICTION', lines: ['THE LAST WAVES ARE COMING', 'SURVIVE OR FALL? COMMENT NOW'], col: '#FDA4AF', dur: 5 });
      // (2026-12-07, UPGRADES T098) a recap card at each new act: what the base lost, how many attackers fell, towers lost (true numbers)
      { let pi = 0; bcPhases.forEach((p, i) => { if (t >= p.t0) pi = i; }); const SN = g._bcSnap || (g._bcSnap = []); if (SN[pi] === undefined) SN[pi] = [Math.max(0, b.hp), kills, g.stat.fell.length];
        const a = SN[pi - 1], c = SN[pi];
        if (pi >= 1 && a && g.phase === 'fight') { const dh = Math.round(a[0] - c[0]), dk = c[1] - a[1], dt = c[2] - a[2];
          st.callouts.push({ id: 'recap' + pi, title: `ACT ${pi} RECAP`, lines: [dh > 0 ? `THE BASE LOST ${dh}% · NOW AT ${Math.round(c[0])}%` : dh < 0 ? `THE BASE WAS PATCHED UP BY ${-dh}%` : 'THE BASE TOOK NO DAMAGE', `${dk} ATTACKERS DEFEATED · ${dt} TOWER${dt === 1 ? '' : 'S'} LOST`], col: '#C4B5FD', dur: 5 }); } }
      st.onPhase = (pi, at) => { bcChapters.push({ name: bcPhases[pi].name, at }); if (FUN) { FUN.sting(at, 'whoosh', 0.45); FUN.sting(at + 0.38, 'impact', 0.42); } };
      st.onMoment = at => { BC_MOMENTS.push(at); if (FUN) FUN.sting(at, 'whoosh', 0.3); };   // (2026-12-02: a big moment's lower third slides in)
      if (g.phase !== 'fight') {
        if (bcResultAt == null) { bcResultAt = vt; bcChapters.push({ name: 'The result', at: vt }); if (FUN) FUN.sting(vt + 0.1, 'tada', 0.4); }
        const win = g.tdWinner === DEF;
        st.result = { at: bcResultAt, kicker: `AFTER ${require('./broadcast.js').mmss(BC_T)} OF SIEGE`, text: win ? 'THE BASE SURVIVED!' : 'THE BASE HAS FALLEN!', sub: win ? `${g.defOrder[0]} HOLD THE LINE` : `${g.atkBand[0]} BREAK THROUGH`, col: win ? '#4ADE80' : '#F87171',
          // (2026-12-07, UPGRADES T106) the totals as FINAL STATS tiles under the card
          stats: [['WAVES', Math.min(g.waveShown || 0, g.waveN)], ['DEFEATED', kills], ['TOWERS BUILT', g.stat.built], ['DESTROYED', g.stat.fell.length], ['UPGRADES', g.stat.upgrades]],
          cast: [['THE DEFENDERS', String(g.defOrder[0] || '')], ['THE ATTACKERS', String(g.atkBand[0] || '')], ...(g.bossType ? [['THE BOSS', String((D.BOSSES[g.bossType] || {}).name || g.bossType).toUpperCase()]] : [])] };
      }
      return st;
    };
  }
  const OUTF = (mode, vt) => (LONG1 && BC ? BC.frame(canvas, bcState(mode, vt)) : canvas);
  const stillAt = process.env.STILL_AT ? process.env.STILL_AT.split(',').map(Number) : [2, 6, 15, 30, 45, 58];
  // ----- music (rules.music, music.js, shared with Army Clash): an original soundtrack written from the seed, following the
  // battle; the camera punches in on the beat in the last seconds, and the outro fades into the cover frame so the replay loops -----
  // (2026-11-29) a long-form battle never fades back into its first frame at the end: that's the Shorts' seamless loop
  const MU = Object.assign({}, rules.music || {}, process.env.LONG === '1' ? { loop: false } : {}), muOn = MU.on !== false;
  // (Rellz 2026-11-21: "make the music match the theme of the map ... less robotic") the map picks both the style and its
  // instruments: plucked strings and hand drums in the sands, flute in the forests and groves, glassy bells over the snow, the
  // clouds, the candy and the crystal caves, a synth arpeggio under neon and the rainbow, war drums in the furnace and the ruins
  const [mStyle, mTheme] = MUSIC_MAP[map] || [['epic', 'ancient', 'modern', 'scifi'][slot % 4], null];
  const mp = muOn ? Music.plan(seed, mStyle, Object.assign(PK && PK.mapMusic !== false ? { theme: mTheme || undefined, map, festive: !!(HOL && HOL.key === 'christmas') } : {}, MU.human ? { human: true } : {}))  /* (four songs in turn, one per video: Rellz 2026-11-15) */ : null, mtr = muOn ? Music.tracker() : null;
const clamp01 = x => Math.max(0, Math.min(1, x));
  let firstCv = null;
  // ----- the intro card (rules.intro, Rellz 2026-11-15): the thumbnail's layout (who vs who) for a couple of seconds before the
  // battle, drifting in slowly, then dissolving into the first frame of the fight. Sound and music start under it. -----
  // ----- the cold open (rules.coldOpen; Rellz 2026-11-17: "it should be the best 3 second of the vid played at the start and
  // there should be no ui just cool effect to increase view retention then it goes to face off with electricity"): 3 s of the
  // busiest moment of this very battle (picked from the thumbnail's copy, never the last 4 s, so the result stays a secret),
  // full screen with no scoreboard, cards or words: the camera close on the action and pushing in, real speed into slow motion at
  // the peak (zoom blur and impact lines), a film grade and vignette, then a zoom and an electric white flash into the face-off.
  // Played on a third copy of the battle (looks only). -----
  // ----- the cold open (rules.coldOpen, coldopen.js: the same file in Army Clash, Tower Clash and Territory Clash; Rellz
  // 2026-11-17: "make an improved intro system for all 3 games"): the best few seconds of this very battle, full screen with no
  // UI. It punches in on the action, slows into the peak, lands it with an impact frame, freezes, then rewinds back to the
  // start and flashes into the face-off (see coldopen.js). Played on a third copy of the battle (looks only). -----
  let TEASE = 0;
  const CO_R = rules.coldOpen || {}, AR = E.AR;
  if (CO_R.on !== false && coldT > 0 && !process.env.SECS && !LONG1) {
    const ct0 = Date.now(), g3 = new TD(seed, optsFor(power, seed)); g3.golden = golden; g3.fixedTicks = true; g3.tickAcc = 0;
    if (EGG) g3.eggsDraw = c => EGG.draw(c, (g3.fightT || 0) + 6, { track: false, hide: (x, y) => g3.underLava(x, y) });   // (the eggs are in the flash-forward too, but it doesn't count as seeing them)
    const CT = CO.make({ fps: FPS, seconds: CO_R.seconds || 3.4, rewind: CO_R.rewind !== false });
    const t0 = Math.max(4, coldT - CT.lead * PACE);
    // where the action is at the peak (a fourth copy run up to it), so the camera is already heading there
    let pk = null;
    { const g4 = new TD(seed, optsFor(power, seed)); g4.fixedTicks = true; g4.tickAcc = 0; let q = 0;
      while (g4.phase === 'fight' && g4.fightT < coldT && q < FPS * 400) { g4.frame(1 / FPS); g4.sfx.length = 0; q++; }
      if (g4.phase === 'fight') pk = TDCam.prototype.front.call({ g: g4, cx: AR.x + AR.w / 2, cy: AR.y + AR.h / 2 }, 0); }
    let k = 0; while (g3.phase === 'fight' && g3.fightT < t0 && k < FPS * 400) { g3.frame(1 / FPS); g3.sfx.length = 0; k++; }
    if (g3.phase === 'fight') {
      const KS = CO_R.sharp || 1.5, big = createCanvas(Math.round(W * RS * KS), Math.round(H * RS * KS)), bx = big.getContext('2d');
      const front = () => TDCam.prototype.front.call({ g: g3, cx: AR.x + AR.w / 2, cy: AR.y + AR.h / 2 }, 0);
      const aim = f => { const a = front(); if (!pk) return a; const w = clamp01(1 - Math.abs(f - CO.PEAK) / 0.5) * 0.6 + 0.4; return { x: a.x + (pk.x - a.x) * w, y: a.y + (pk.y - a.y) * w }; };
      const f0 = aim(0); g3.cam = { x: f0.x, y: f0.y, z: 1.35 }; g3.cine = null; g3.noUi = true;
      const ins = 8, crop = { sx: (AR.x + ins) * RS * KS, sy: (AR.y + (E.UI_DY || 0) + ins) * RS * KS, sw: (AR.w - ins * 2) * RS * KS, sh: (AR.h - ins * 2) * RS * KS };
      const cold = new CO.ColdOpen(ctx, { fps: FPS, seconds: CT.seconds, rewind: CT.rewind, seed, hook: CO_R.hook });
      for (let j = 0; j < CT.n; j++) {
        const f = j / CT.n;
        if (CT.live(j)) {
          const fc = aim(f);
          g3.cam.x += (fc.x - g3.cam.x) * 0.07; g3.cam.y += (fc.y - g3.cam.y) * 0.07; g3.cam.z = 1.35 + 0.4 * E.easeOutCubic(Math.min(1, f / 0.5));
          g3.cards.length = 0; g3.floats.length = 0; if (g3.banners) g3.banners.length = 0;
          // (drawn with the engine's scale set to the big canvas's, so the troops' shine layer covers all of it: Rellz 2026-11-22,
        // troops were cut off by a straight line in the cold open)
        bx.setTransform(RS * KS, 0, 0, RS * KS, 0, 0); { const keepRS = RVB.RS; RVB.RS = RS * KS; try { g3.draw(bx); } finally { RVB.RS = keepRS; } }
          cold.frame(j, big, crop);
        } else cold.frame(j, null, null);
        if (j === 0) { firstCv = createCanvas(W * RS, H * RS); firstCv.getContext('2d').drawImage(canvas, 0, 0); }
        if (stills) { if ([3, Math.round(CT.n * 0.25), CT.peakJ, CT.peakJ + 2, Math.round(CT.n * 0.5), Math.round(CT.n * 0.7), Math.round(CT.n * 0.9), CT.n - 3].includes(j)) fs.writeFileSync(path.join(OUT, `still-cold-${String(j).padStart(3, '0')}.png`), canvas.toBuffer('image/png')); }
        else { const frame = canvas.toBuffer('raw'); if (!enc.p.stdin.write(frame)) await once(enc.p.stdin, 'drain'); }
        if (CT.live(j)) { const sp = CT.speed(f); if (sp > 0) g3.frame(sp / FPS); for (const ev of g3.sfx) synth.play(ev, (j + 1) / FPS); g3.sfx.length = 0; }
      }
      CO.sounds(synth, 0, CT);
      TEASE = CT.n;
      console.log(`cold open: ${CT.seconds.toFixed(1)} s, peak ${coldT.toFixed(1)} s into the battle, made in ${((Date.now() - ct0) / 1000).toFixed(0)} s`);
      if (process.env.COLD_ONLY) process.exit(0);   // (testing: stop after the cold open's stills)
    }
  }
  let ffSecs = 0, ffShot = false;
  const pkCalls = [], pkCrowd = [];
  // (2026-12-08, Rellz: "create a sound profile for all titans ... so that when they send a speech bubble in tower clash we can hear
  // them") the boss speaks: its taunt as it walks in, a line when it's down to half health, its last words if it falls, each in a
  // speech bubble with its own voice (titans.js, sfx/titans/). One at a time, at most rules.titanVoices.max a video, only while the
  // boss is in the picture, never in the seconds before the Short's freeze (quietAt). Looks and sound only.
  const TVR = rules.titanVoices || {}, talkList = [], LONGv = process.env.LONG === '1';
  const TT = TVR.on === false ? null : Titans.talker({ font: (sz, w = 800) => E.font(sz, w), max: LONGv ? (TVR.longMax ?? 10) : (TVR.max ?? 3), gap: LONGv ? (TVR.longGap ?? 12) : (TVR.tdGap ?? 4), from: 0.5, top: (E.AR.y + 175 + (E.UI_DY || 0)), minDur: 1.6, pad: 0.4 });
  if (TT) game.talk = TT;
  const tDone = new Set();
  const titanTalkTD = (i) => {
    if (!TT || game.phase !== 'fight') return;
    const T = game.fightT, u = game.bossU; if (!u || !Titans.has(u.type)) return;
    const cam = game.cam || { x: E.AR.x + E.AR.w / 2, y: E.AR.y + E.AR.h / 2, z: 1 }, hv = E.AR.w / 2 / (cam.z || 1) * 0.95;
    const seen = o => Math.abs(o.x - cam.x) < hv && Math.abs(o.y - cam.y) < hv;
    const say = (who, m, at) => { if (tDone.has(who + m)) return; if (CINE1 && BC && BC.quiet && !BC.quiet()) return; const r = TT.say(at, who, m, T, (game.bossAt0 || 0) * 997 + (u.uid || 0), LONGv || game.quietAt == null ? null : game.quietAt + 2.6); /* (quietAt + 2.6: the freeze itself) */ if (r) { tDone.add(who + m); console.log(`Titan: ${who} ${m} at ${T.toFixed(1)} s: ${r.text}`); talkList.push({ t: (i + 1) / FPS + IOFF, file: r.file, len: r.len, pan: (at.x - (E.AR.x + E.AR.w / 2)) / 700 }); if (CINE1 && BC && BC.heard) BC.heard(who, r.plain || r.text, r.len / TSQ, (i + 1) / FPS + IOFF); } };
    if (u.dead) { if (!tDone.has(u.type + 'fall') && !u._fallT) u._fallT = T; if (u._fallT && T - u._fallT < 0.6) say(u.type, 'fall', { x: u.x, y: u.y, r: u.r, dead: true }); return; }
    if (!seen(u) || T < (game.bossAt0 ?? 1e9) + 0.6) return;
    say(u.type, 'taunt', u);
    if (u.hp < u.max * 0.5) say(u.type, 'hurt', u);
  };
  let pkEndAt = null;
  const TOFF = TEASE / FPS;
  // (the long battle: no Shorts face-off; long.js opens it with its own title card)
  const INTRO = !LONG1 && (rules.intro || {}).on !== false && thumbCv && introInfo ? Math.round(FPS * ((rules.intro || {}).seconds || 2.6)) : 0, IOFF = TOFF + INTRO / FPS;
  // (2026-11-28, Rellz: "make the videos funnier ... prompts with context ... viewer retention") the fun layer (fun.js, the same in
  // all three games): comic captions with cartoon stings on big moments, reaction faces, a hidden golden duck to spot, and two
  // context prompts (find the duck; still sure about your pick?), in a lane above the combo counter. Looks and sound only.
  // (2026-11-29) a Short can freeze at cliffhanger.at of the finale, and fast-forwarded stretches make the video shorter than the
  // fight, so everything the fun layer times (the duck, the prompts, a guest) is placed within 85% of that point
  const FU = rules.fun || {}, fEnd = finale ? Math.min(finale.t * (process.env.LONG === '1' ? 1 : ((rules.cliffhanger || {}).at || 1)), 70) * 0.85 : 45;
  if (EGG) EGG.duckWindow(IOFF + 8, IOFF + Math.max(12, fEnd));   // (the duck wakes up once the fight is on, never in its last seconds)
  // (the long battle: none of the Shorts' fun layer, no captions, faces, duck or prompts; it only carries the broadcast's stings)
  const FUN = FU.on === false ? null : Fun.create({ seed, extrasOnly: LONG1, cues: pkCalls, font: (s, w = 800) => E.font(s, w), maxCaps: FU.maxCaps ?? 4, capGap: FU.capGap ?? 7,
    box: { x0: 130, y0: 460, x1: 950, y1: 1320 }, duck: { from: IOFF + 8, to: IOFF + Math.max(12, fEnd * 0.8) }, laneY: 1180,
    guest: { self: 'tower', from: IOFF + 12, to: IOFF + fEnd * 0.75, chance: process.env.FUN_GUEST === '1' ? 1 : undefined },   // (FUN_GUEST=1: always, for testing)
    prompts: [...(EGG && EGG.list.length ? [{ at: IOFF + 1.2, dur: 3.2, text: 'SPOT THE HIDDEN EASTER EGGS', icon: 'egg' }] : []),
      // (2026-12-06, retention) a nudge to watch again: how many of the hidden eggs did you find? (no number: not every egg is always on screen)
      ...(EGG && EGG.list.length && !LONG1 ? [{ at: IOFF + fEnd * 0.8, dur: 2.6, text: 'HOW MANY EGGS DID YOU FIND?', icon: 'egg', col: '#FDE68A' }] : []),
      { at: IOFF + fEnd * 0.36, dur: 2.6, text: 'LIKE IF YOU\'RE ENJOYING THE BATTLE', icon: 'heart', col: '#FDA4AF' },
      { at: IOFF + fEnd * 0.6, dur: 2.8, text: 'STILL SURE ABOUT YOUR PICK?', col: '#7DD3FC' }],
    words: { last: ['IT\'S GETTING SWEATY', 'NO PRESSURE', 'HOLD IT!', 'NOT LIKE THIS', 'CLUTCH TIME', 'HE HAD ONE JOB'] } });
  let lastCall = false, ffWas = false, ffCrick = 0, landOutro = null;   // (the fun layer's last-chance prompt; crickets on fast-forward)
  for (let i = 0; i < MAXFRAMES; i++) {
    ctx.setTransform(RS, 0, 0, RS, 0, 0);
    const z0 = game.cam && game.cam.z, punch = muOn && MU.pulse !== false && game.cam && game.phase === 'fight' && game.fightT > FIGHT - 6 ? Music.pulse(mp, i / FPS + IOFF) : 0;
    if (punch) game.cam.z = z0 * (1 + punch);
    game.eggT = i / FPS + IOFF;
    const camKeep = game.cam;
    if (CINE1 && BC && BC.begin) { BC.begin(ctx, i / FPS + IOFF); game.cam = { x: E.AR.x + E.AR.w / 2, y: E.AR.y + E.AR.h / 2, z: 1 }; }
    game.draw(ctx);
    game.cam = camKeep;
    // defensive reset: clear any leaked canvas state from draw() so overlays are never invisible
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (punch) game.cam.z = z0;
    if (i === 0 && INTRO) {
      // the electric face-off (faceoff.js, shared with Army Clash): the best tower against the boss, then a flash into the fight
      const b0 = createCanvas(W * RS, H * RS); b0.getContext('2d').drawImage(canvas, 0, 0);
      const bg1 = createCanvas(W, H); bg1.getContext('2d').drawImage(canvas, 0, 0, W, H);
      const keepRS = RVB.RS; RVB.RS = 1;
      const pic = (g, type, team) => FO.portraitCanvas((c, r) => { const U = E.UNIT[type] || E.UNIT.soldier, hum = g.opts.humans && E.HUMAN && E.HUMAN[type], sc = (r * (hum ? 0.8 : 0.72)) / U.r;
        if (hum) c.translate(0, r * 0.12); c.scale(sc, sc); if (!hum) c.rotate(-Math.PI / 2); g.drawPortrait(c, type, team); }, 210 * RS, 1);
      const IS = introInfo, sides = [
        { col: E.TEAMS[DEF], name: IS.towerName, sub: game.defOrder[0], count: IS.towers > game.towers.length ? `UP TO ${IS.towers} TOWERS` : `${IS.towers} TOWERS` /* (2026-11-29: the battle starts with fewer, and the scoreboard counts them as they're built) */, portrait: IS.tower ? FO.portraitCanvas((c, r) => IS.g.drawTowerFig(c, IS.tower, r * 0.95), 210 * RS, 1) : IS.towerType ? pic(IS.g, IS.towerType, DEF) : null },
        { col: E.TEAMS[ATK], name: golden ? (/^THE /.test(IS.bossName) ? IS.bossName.replace(/^THE /, 'THE GOLDEN ') : 'GOLDEN ' + IS.bossName) : IS.bossName, sub: game.atkBand[0], count: `${IS.waves} WAVES`, portrait: pic(IS.g, IS.bossType, ATK) },
      ];
      RVB.RS = keepRS;
      const fo = { W, H, RS, seed, dur: INTRO / FPS, title: null /* (the logo sat in the phone's notch area: Rellz 2026-11-21) */, tag: golden ? 'RARE GOLDEN BOSS' : '' /* (no episodes: Rellz 2026-11-21) */, tagSide: 1 /* (beside the boss, not the towers) */, question: game.hook, sides, bg: bg1, battle0: b0, style: (process.env.INTRO_STYLE || (rules.intro || {}).style || 'lightning') };
      FO.faceoffSounds(synth, INTRO / FPS, TOFF, fo.style, sides.length);
      for (let j = 0; j < INTRO; j++) {
        FO.drawFaceoff(ctx, j / FPS, fo);
        if (j === 0 && muOn && MU.loop !== false && !firstCv) { firstCv = createCanvas(W * RS, H * RS); firstCv.getContext('2d').drawImage(canvas, 0, 0); }
        if (stills) { if ([12, 30, 60, 100, INTRO - 10].includes(j)) fs.writeFileSync(path.join(OUT, `still-intro-${String(j).padStart(3, '0')}.png`), OUTF('window', j / FPS + TOFF).toBuffer('image/png')); }
        else { const frame = OUTF('window', j / FPS + TOFF).toBuffer('raw'); if (!enc.p.stdin.write(frame)) await once(enc.p.stdin, 'drain'); }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(b0, 0, 0); ctx.setTransform(RS, 0, 0, RS, 0, 0);
    }
    if (muOn && MU.loop !== false) {
      if (i === 0 && !firstCv) { firstCv = createCanvas(W * RS, H * RS); firstCv.getContext('2d').drawImage(canvas, 0, 0); }
      const left = game.phase === 'outro' && game.outroLen ? game.outroLen - game.outroT : 9;
      if (firstCv && left < 0.45 && !game.holdOutro) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = Math.min(1, (0.45 - left) / 0.4); ctx.drawImage(firstCv, 0, 0); ctx.globalAlpha = 1; }
    }
    if (landOutro == null && game.phase !== 'fight') landOutro = i / FPS + IOFF;   // (the long's landscape layout hands back here)
    if (FUN && game.phase === 'fight') {
      ctx.setTransform(RS, 0, 0, RS, 0, 0);
      // (the Short may freeze before the finale: at CLR.at of it, while attackers are still on the field, so go by the earlier)
      const fEff = finale ? Math.min(finale.t - ((rules.cliffhanger || {}).lead ?? 0.5), (rules.cliffhanger || {}).at ? finale.t * rules.cliffhanger.at : Infinity) : Infinity;
      if (!lastCall && finale && game.fightT >= fEff - 7) { lastCall = true; FUN.trigger({ text: process.env.LONG === '1' ? 'LOCK IN YOUR PICK NOW!' : 'LAST CHANCE TO LOCK IN YOUR PICK', dur: 2.6, col: '#FCA5A5' }, i / FPS + IOFF); }
      FUN.draw(ctx, i / FPS + IOFF, { quiet: !!finale && game.fightT > fEff - 2.5 });
      if (finale && process.env.LONG !== '1') game.quietAt = fEff - 2.6;   // (the boss's taunt keeps out of the frozen frame: td-draw.js drawTaunt)
    }
    // (testing: STILL_BUILD=1 saves a still while builders are halfway through an upgrade, the first four times)
    if (stills && process.env.STILL_BUILD) { const tw = game.towers.find(t => t.upWork && !t.upWork.shot && (game.fightT - t.upWork.t0) / (t.upWork.end - t.upWork.t0) > 0.5); if (tw && (global.__nb = (global.__nb || 0) + 1) <= 4) { tw.upWork.shot = true; fs.writeFileSync(path.join(OUT, `still-build-${String(i).padStart(5, '0')}.png`), canvas.toBuffer('image/png')); } }
    // (testing: STILL_MARK=meteor also saves a still while one is coming down)
    if (stills && process.env.STILL_MARK) { const mk = game.marks.find(m => m.kind === process.env.STILL_MARK && !m.shot && (m.T1 ? (game.fightT - m.T0) / (m.T1 - m.T0) > 0.55 : m.t0 !== undefined && game.t - m.t0 > 0.6)); if (mk) { mk.shot = true; fs.writeFileSync(path.join(OUT, `still-mark-${String(i).padStart(5, '0')}.png`), canvas.toBuffer('image/png')); } }
    // (testing: STILL_AFTER=<battle second> also saves a still every 0.75 s of video from then on, through the finale and the end)
    if (stills && process.env.STILL_AFTER && (game.phase !== 'fight' || game.fightT >= Number(process.env.STILL_AFTER)) && i % 45 === 0) fs.writeFileSync(path.join(OUT, `still-after-${String(i).padStart(5, '0')}.png`), canvas.toBuffer('image/png'));
    // (2026-11-28) crickets as a quiet stretch fast-forwards (twice a video at most)
    // (the crickets are a Shorts gag: not in the long battle)
    if (FUN && !LONG1 && game.warpK > 1.2 && !ffWas && ffCrick < 2) { ffCrick++; FUN.sting(i / FPS + IOFF + 0.15, 'crickets', 0.8); }
    ffWas = game.warpK > 1.2;
    if (game.warpK > 1.2) { ffSecs += 1 / FPS; if (stills && game.warpK > 1.6 && !ffShot) { ffShot = true; fs.writeFileSync(path.join(OUT, `still-ff-${String(i).padStart(5, '0')}.png`), canvas.toBuffer('image/png')); } }
    if (LONG1 && bcPeakVt == null && game.fightT >= coldT) bcPeakVt = i / FPS + IOFF;   // (the long's teaser: the most dramatic moment)
    // (the long's thumbnail: a busy moment early in the siege, with the base still standing tall: never a hint at the ending)
    if (LONG1 && game.phase === 'fight' && game.fightT > Math.max(14, BC_T * 0.15) && game.fightT < BC_T * 0.45 && i % 15 === 0 && game.base.hp > (game.base.max || 100) * 0.6 && !bcPhases.some(ph => game.fightT > ph.t0 - 0.5 && game.fightT < ph.t0 + 3.6)) {
      const sc = game.units.filter(u => u.team === ATK && !u.dead && !u.gone && !u.tower).length; if (sc > bcThumbSc) { bcThumbSc = sc; bcThumbVt = i / FPS + IOFF; if (BC && BC.wantClean) BC.wantClean(); } }
    if (stills) { if (stillAt.some(s => Math.abs(i / FPS - s) < 0.5 / FPS)) fs.writeFileSync(path.join(OUT, `still-${String(Math.round(i / FPS)).padStart(2, '0')}.png`), OUTF('live', i / FPS + IOFF).toBuffer('image/png')); }
    else { const frame = OUTF('live', i / FPS + IOFF).toBuffer('raw'); if (!enc.p.stdin.write(frame)) await once(enc.p.stdin, 'drain'); }
    nFrames++;
    // ----- the cliffhanger ending (rules.cliffhanger, cliffhanger.js, the same in all three games; Rellz 2026-11-21: "instead of
    // fully ending and saying game over just end at the cliff hanger and say subscribe"): a moment before the final blow lands
    // (in the slow motion going into it), the picture freezes and the Short ends on WHO WINS?! and SUBSCRIBE TO SEE THE ENDING -----
    const CLR = rules.cliffhanger || {};
    // (Rellz 2026-11-23: "at 1 minute the match should be around 80% done so it looks like a cliffhanger; when the base is 1% we
    // already know what will happen") rules.cliffhanger.at: it freezes about that far through the battle, in the thick of it
    // (attackers on the board), so nobody can tell yet how it ends
    const cutAt = CLR.at ? finale && finale.t * CLR.at : null, inThick = () => game.units.some(u => u.team === 1 && !u.dead);
    // (2026-12-07, UPGRADES T040, looks only) the clock knows roughly when the Short will freeze, and pulses for the last seconds
    if (CLR.on !== false && process.env.LONG !== '1' && finale) game.cliffAt = Math.min(cutAt || 1e9, finale.t - (CLR.lead ?? 0.5));
    // (LONG=1: a battle for a long-form video, which plays to its real ending: no cliffhanger)
    if (CLR.on !== false && process.env.LONG !== '1' && finale && !cliffed && game.phase === 'fight' && (game.fightT >= finale.t - (CLR.lead ?? 0.5) || (cutAt && game.fightT >= cutAt && inThick()))) {
      cliffed = true;
      const still = createCanvas(W * RS, H * RS); still.getContext('2d').drawImage(canvas, 0, 0);
      const C = new Cliff({ W, H, RS, fps: FPS, seed, seconds: CLR.seconds || 3.4, question: 'WHO WINS?!', pick: 'THE TOWERS OR THE HORDE?', cta: ['SUBSCRIBE', 'TO SEE THE ENDING'], font: (s, w = 800) => E.font(s, w) });
      C.sounds(synth, (i + 1) / FPS + IOFF);
      for (let j = 0; j < C.n; j++) {
        C.frame(ctx, j, still);
        if (stills) { if ([4, 40, 110, Math.round(C.n * 0.7), C.n - 2].includes(j)) fs.writeFileSync(path.join(OUT, `still-cliff-${String(j).padStart(3, '0')}.png`), canvas.toBuffer('image/png')); }
        else { const frame = canvas.toBuffer('raw'); if (!enc.p.stdin.write(frame)) await once(enc.p.stdin, 'drain'); }
        nFrames++;
      }
      console.log(`cliffhanger: froze ${(finale.t - game.fightT).toFixed(2)} s before the final blow (${fullGame ? fullGame.headline : '?'})`);
      break;
    }
    timeline.push({ f: game.fightT, fight: game.phase === 'fight', hp: game.base.hp, boss: !!(game.bossU && !game.bossU.dead), wave: game.waveNow || 0 });
    if (game.finished || nFrames >= FPS * SECS / PACE + FPS * 55) break;
    if (process.env.SECS && nFrames >= FPS * SECS) break;
    if (director) director.advance(1 / FPS); else game.frame(1 / FPS);
    titanTalkTD(i);
    for (const ev of game.sfx) {
      // the commentator's cues and the crowd's swells go to commentary.js after the battle
      if (ev.type === 'pk_call') { pkCalls.push({ t: (i + 1) / FPS + IOFF, kind: ev.kind }); continue; }
      if (ev.type === 'pk_crowd') { pkCrowd.push({ t: (i + 1) / FPS + IOFF, k: ev.k || 1 }); continue; }
      if (ev.type === 'mk') { if (typeof FUN !== 'undefined' && FUN) FUN.sting((i + 1) / FPS + IOFF, ev.n >= 4 ? 'airhorn' : 'impact', ev.n >= 4 ? 0.2 : 0.26); continue; }   // (2026-12-06: a multi-kill's sting)
      synth.play(ev, (i + 1) / FPS + IOFF);
    }
    if (PK && game.phase !== 'fight' && pkEndAt == null && game.fightT > 1) { pkEndAt = (i + 1) / FPS + IOFF; pkCalls.push({ t: pkEndAt, kind: 'end' }); }
    // (the music's drop comes on the first kill: tower kills don't make a knock-out sound, so they're passed on as one)
    if (mtr) { const kills = game.killLog.length + (game.killLogShifted || 0), ko = kills > (mtr.kills || 0); mtr.kills = kills;
      mtr.frame((i + 1) / FPS + IOFF, ko ? { phase: game.phase, sfx: game.sfx.concat({ type: 'ko' }), holdOutro: game.holdOutro, outroLen: game.outroLen, outroT: game.outroT } : game); }
    if (i % 15 === 0 && game.phase === 'fight' && game.base) HBR.push([(i + 1) / FPS + IOFF, game.base.hp / (game.base.max || 1)]);
    game.sfx.length = 0;
    if ((i + 1) % (FPS * 6) === 0) console.log(`frame ${i + 1} (${((i + 1) / FPS).toFixed(0)} s of video) after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  const DUR = (nFrames + INTRO + TEASE) / FPS;
  if (ffSecs) console.log(`fast forward: ${ffSecs.toFixed(1)} s of video`);
  const final = path.join(OUT, 'tower-clash.mp4');
  if (!stills) {
    enc.p.stdin.end(); await enc.done;
    // (the battle's sounds a little under the music: Rellz 2026-11-15 "the sfx is louder than the music a bit too much")
    const frames = Math.round(SR * DUR), gain = (game.audioGain || 1) * ((rules.sound || {}).sfx ?? 0.7);
    // the commentator (Tower Clash's fortune-teller witch, sfx/oracle) and the crowd (rules.picks), into the effects before
    // they're limited
    // (rules.picks.blend, all three games, Rellz 2026-11-23: "the narrator speaks too much it should be rare and blended into the
    // music ... mix it into the game music a bit more and maybe add some reverb") the voice on a bus of its own: faded, rounded
    // off, sent into a hall, landed on the beat, with the music dipping a little under it and the bus set from the music's level
    // (music.js levels.voice). Off: the voice goes into the effects as before.
    const BL = PK && PK.blend && PK.blend.on !== false ? PK.blend : null, vBus = BL ? { L: new Float32Array(synth.L.length), R: new Float32Array(synth.R.length) } : null, vDips = BL ? [] : null;
    if (PK && (PK.commentator !== false || PK.crowd !== false)) {
      const ORACLE = path.join(__dirname, 'sfx', 'oracle'), oracle = fs.existsSync(path.join(ORACLE, 'call-first-blood.wav'));
      // (the film, 2026-12-17 evening: its narrator speaks every caption, so the old commentator's lines stay out; the bosses' lines
      // are mixed with the captions (narrate.js) and the stings and quacks that would land on a spoken line are dropped)
      const stingList = (FUN ? FUN.stings() : []).concat(EGG ? EGG.stings() : []), filmLines = CINE1 && BC && BC.spoken ? BC.spoken().concat(talkList.map(x => ({ t: x.t, len: x.len / TSQ, file: x.file }))) : null;
      const said = Commentary.mix(synth.L, synth.R, { sr: SR, cues: CINE1 ? [] : PK.commentator !== false ? pkCalls : [], crowd: pkCrowd, seed, startAt: IOFF + 1, endAt: Math.min(DUR, (pkEndAt ?? DUR) + 2.5), ...(oracle ? { dir: ORACLE } : {}),
        bed: PK.crowd !== false ? (PK.crowdBed ?? 0.075) / gain : 0, voice: (oracle ? (PK.oracleVoice ?? 0.62) : (PK.voice ?? 0.62)) / gain, max: LONG1 ? (LG.calls ?? 7) : (PK.maxCalls ?? 8), min: PK.minPrio ?? 0, hook: CINE1 ? null : PK.hookAt ?? null, talk: CINE1 ? [] : talkList, talkGain: TVR.gain ?? 1, stings: filmLines ? Narrate.clear(stingList, filmLines) : stingList, avoid: FUN && FUN.duck.rainbow ? ['hook-duck'] : [], guest: FUN && !CINE1 ? FUN.guest : null, gap: PK.callGap ?? 6 ,
        ...(BL ? { bus: vBus, fade: BL.fade || [0.06, 0.35], wet: BL.wet ?? 0.4, soft: BL.soft !== false, beat: mp && BL.onBeat !== false ? mp.beat : 0, dips: vDips } : {}) });
      if (FUN && FUN.guest && !said.some(x => / guest$/.test(x))) FUN.dropGuest();   // (2026-11-29: no line, no claim of a guest)
      console.log(`Commentator: ${said.length ? said.join(', ') : 'quiet'}; crowd ${PK.crowd !== false ? `on, ${pkCrowd.length} swells` : 'off'}`);
    }
    const L = new Float32Array(frames), R = new Float32Array(frames);
    for (let i = 0; i < frames; i++) { L[i] = Math.tanh(synth.L[i] * gain); R[i] = Math.tanh(synth.R[i] * gain); }
    if (vBus && !muOn) for (let i = 0; i < frames; i++) { L[i] = Math.tanh(L[i] + (vBus.L[i] || 0) * gain); R[i] = Math.tanh(R[i] + (vBus.R[i] || 0) * gain); }
    let mixed = { L, R };
    if (muOn) {
      const mus = Music.render(mp, { sr: SR, dur: DUR, cues: mtr.cues() });
      mixed = Music.mix(L, R, mus, { sr: SR, volume: MU.volume ?? 0.45, duck: MU.duck ?? 0.45, levels: MU.levels || null,
        ...(vBus ? { voice: { L: vBus.L.map(v => v * gain), R: vBus.R.map(v => v * gain) }, dips: vDips, dipDb: BL.dipDb ?? -3 } : {}) });
      // (the cliffhanger: the sound fades away over the last moments instead of being cut off)
      if (cliffed) { const fo = Math.round(SR * 0.9); for (let k = 0; k < fo; k++) { const f = frames - fo + k, g = 1 - k / fo; if (f >= 0) { mixed.L[f] *= g * g; mixed.R[f] *= g * g; } } }
      console.log(`Music: ${mp.style}, ${mp.bpm} bpm, the drop at ${mus.drop.toFixed(1)} s, the final hit at ${mus.fin.toFixed(1)} s`);
    }
    const wav = path.join(OUT, 'sound.wav');
    // (2026-12-02, Rellz: "more realistic and better audio quality") the sound of the place under everything (ambience.js, the
    // same in all three games: sea, wind, forest, fire, night, space), quiet: about 13 dB under the music
    // (2026-12-06) the heartbeat: neck and neck late on (Army: the top two sides within a few troops; Tower: the base under 25%; Territory: the top two kingdoms within a land or two)
    // (2026-12-06) the long's drum roll into the result card (ambience.js drumroll)
  if (LONG1 && typeof bcResultAt === 'number' && bcResultAt > 3) { try { Ambience.drumroll(mixed, SR, bcResultAt - 2.1, bcResultAt, -22); console.log(`Drum roll: ${(bcResultAt - 2.1).toFixed(1)} s`); } catch (e) { console.log('Drum roll skipped:', e.message); } }
  { const TN = rules.tension || {}; if (TN.heartbeat !== false && HBR.length > 8) { try {
      const t0 = HBR[0][0], t1 = HBR[HBR.length - 1][0], smp = HBR.map(([t, v]) => [t, (f => f > 0 && f <= 0.25)(v)]);
      const sp = Ambience.tension(smp, { after: t0, before: t1 - 0.3, maxLen: TN.maxLen ?? 9 });
      if (sp) { Ambience.heartbeat(mixed, SR, sp.from, sp.to, TN.db ?? -24); console.log(`Heartbeat: ${sp.from.toFixed(1)}-${sp.to.toFixed(1)} s`); }
    } catch (e) { console.log('Heartbeat skipped:', e.message); } } }
    { const AMB = rules.ambience || {}; if (AMB.on !== false) { try { const wet = game.pkWx === 'rain' || game.weather === 'rain', b = Ambience.bed({ map: AMB.map || game.opts.map, seconds: frames / SR, sr: SR, seed: seed, level: AMB.level ?? -35, rain: wet, storm: wet || game.weather === 'bloodmoon' || game.weather === 'eclipse', night: game.mod === 'night' || !!game.pkDusk, nightFrom: game.mod === 'night' ? 0 : frames / SR * 0.62, ...(BC_MOMENTS.length ? { extras: ['crowd', 'murmur'], crowd: BC_MOMENTS.map(x => Math.max(0, x - 0.2)) } : {}) }); Ambience.addTo(mixed, b); console.log(`Ambience: ${b.kind}${b.extras && b.extras.length ? ' + ' + b.extras.join(', ') : ''}`); } catch (e) { console.log('Ambience skipped:', e.message); } } }
    // (narrate.js) the film's spoken captions, last: everything under each line dips, then the line; the sound captions' sounds
    if (CINE1 && BC && BC.spoken) { try {
      const film = BC.spoken().concat(talkList.map(x => ({ t: x.t, file: path.join(__dirname, 'sfx', x.file), len: x.len / TSQ, role: 'char', pan: x.pan, speed: TSQ, gain: (TVR.gain ?? 1) * 0.62 })));
      const said = Narrate.mix(mixed, SR, film, { seed, duck: (LG.voice || {}).duck ?? -8 }); console.log(`Spoken captions: ${said.length} (${said.slice(0, 14).join(', ')}${said.length > 14 ? ' ...' : ''})`);
    } catch (e) { console.log('Spoken captions skipped:', e.message); } }
    if (NRV) NRV.stop();
    writeWav(wav, mixed.L, mixed.R, frames);
    // (2026-12-02, Rellz: "better audio quality and more professional") the finishing pass for the sound (master.js, the same in
    // all three games): a steady gain to -14 LUFS, peaks under -1.5 dBTP, AAC at 384 kb/s; the plain mix if it fails
    const MSR = rules.master || {}, mst = MSR.on === false ? { file: wav, ok: false } : Master.wav(wav, path.join(OUT, 'sound-master.wav'), { I: MSR.lufs, TP: MSR.truePeak });
    if (mst.ok) console.log(`Master: ${mst.before.I.toFixed(1)} LUFS, peak ${mst.before.TP.toFixed(1)} dBTP -> -14 LUFS (gain ${mst.gain.toFixed(1)} dB)`);
    await ffmpeg(['-i', silent, '-i', mst.file, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', ...Master.AAC, '-t', DUR.toFixed(3), '-movflags', '+faststart', final]).done;
    fs.rmSync(silent); fs.rmSync(wav); if (mst.ok) fs.rmSync(mst.file, { force: true });
  }

  // ----- title, description and tags (the title never gives the result away) -----
  const bossName = tc(((D.BOSSES[game.bossType] || {}).name || RVB.labelOf(game.bossType)).replace(/^THE /, 'The '));
  const nTow = Math.max(game.towers.length, game.stat.built, 1), waves = game.waveN, band = tc(atkBand[0]), order = tc(defOrder[0]);
  const baseName = tc(D.BASE_NAME[game.base.style] || 'The Base');
  const fell = game.stat.fell.length, low = Math.round(game.stat.lowBase);
  const M = D.MODES[mode];
  const recent = new Set(pastVideos.slice(-20).map(v => v.titleKind));
  const cands = [];
  if (mode === 'bossrush') cands.push(['mode', `Boss After Boss After Boss... 🔥`]);
  if (mode === 'swarm') cands.push(['mode', `They Just Kept Coming... 🐜`]);
  if (mode === 'laststand') cands.push(['mode', `No New Towers Allowed... Can They Still Hold? 🏰`]);
  if (mode === 'escort') cands.push(['mode', `Stop The Siege Engine Before It Reaches The Base! 🛡️`]);
  if (mode === 'lava') cands.push(['mode', `The Lava Is Rising... Can The Base Survive? 🌋`]);
  if (mode === 'night') cands.push(['mode', `Tower Defense In The Dark: Will The Base Survive? 🌙`]);
  cands.push(['siege', `${band} Attack ${baseName}... Who Wins? ⚔️`]);
  if (fell >= 3) cands.push(['fell', `${fell} Towers Fell... Did The Base Survive? 😱`]);
  if (low > 0 && low <= 30 && (cliffed ? fullGame : game).tdWinner === 0) cands.push(['close', `The Base Was Down To ${low}%... 😳`]);
  if (game.stat.big >= 2) cands.push(['tier', `Max Level Towers Weren't Enough?! 🔥`]);
  // (Rellz 2026-11-21: "make more clickbait titles") bigger hooks that still never give the result away
  const kinds = new Set(game.towers.map(t => t.kind)), mapName = D.TD_MAPS[map].name, bossShort = bossName.replace(/^The /, '');
  cands.push(['anything', `Can ANYTHING Stop ${bossName}? 😨`]);
  cands.push(['unstoppable', `${bossShort} Is UNSTOPPABLE?! 🔥`]);
  cands.push(['towerfight', `They Brought ${bossName} To A Tower Fight 💀`]);
  cands.push(['ending', `Can YOU Predict This Ending? 🤔`]);   // (2026-11-29: no made-up stats, it said "Only 1%")
  cands.push(['lastwave', `Wait For The Last Wave... 😳`]);
  cands.push(['last10', `The Last 10 Seconds Are INSANE 🤯`]);
  // (Rellz 2026-11-23: "11 Towers vs 8 Waves... I don't like titles like that") no "X Towers vs Y" counting titles: hooks instead
  cands.push(['mistake', `They Did NOT Expect ${bossName} 😬`]);
  cands.push(['wrong', `Everything Went Wrong At Once... 😰`]);
  cands.push(['watch', `Watch What Happens To The Base 👀`]);
  cands.push(['bones', `Nothing Survives These Towers... Right? 💀`]);
  cands.push(['blink', `Don't Blink At The End 😳`]);
  cands.push(['chaos', `${mapName} Is Pure CHAOS 😵`]);
  if (fell >= 3) cands.push(['destroyed', `${fell} Towers DESTROYED... Is The Base Next? 😱`]);
  if (low > 0 && low <= 45) cands.push(['toofar', `This Boss Was NOT Supposed To Get This Far... 😳`]);
  if (kinds.has('hex')) cands.push(['chickens', `This Tower Turns Troops Into CHICKENS 🐔`]);
  if (kinds.has('blackhole')) cands.push(['blackhole', `A Black Hole Opened On The Battlefield 🕳️`]);
  if (kinds.has('shrink')) cands.push(['shrink', `This Tower Shrinks Giants 😂`]);
  if (kinds.has('clock')) cands.push(['rewind', `This Tower Sends Them Back In Time ⏪`]);
  if (require('./td-worlds.js').WORLDS[map]) cands.push(['world', `${mapName} Is NOT What You Think... 👀`]);
  // (2026-11-28, Rellz: "make more clickbait videos ... as many funny creative clickbait ideas") more hooks, each still true
  // (2026-11-28, Rellz: "make the videos funnier ... clickbait ... viewer retention") funny hooks, each still true
  // (2026-12-02: only when the duck, hidden in the map now, was really on screen long enough to spot; a rainbow one says so)
  { const dk = EGG && EGG.list.find(e => e.kind === 'duck'); if (dk && EGG.seen('duck')) cands.push(['duck', dk.rainbow ? `There's A RARE Rainbow Duck Hiding In This Siege 🌈` : `There's A Golden Duck Hiding In This Siege 🦆`]); }
  if (FUN && FUN.guest) cands.push(['guest', `A Surprise Guest Crashed This Siege 😳`]);
  cands.push(['chill', `${bossShort} Has ZERO Chill 😂`]);
  if ((game.stat.spells || []).length >= 1) cands.push(['merchant', `The Merchant Sold Them WHAT?! 💀`]);
  if (kinds.has('hex')) cands.push(['chicken2', `Why Are They Turning Into CHICKENS? 🐔😂`]);
  cands.push(['impossible', `This Base Is IMPOSSIBLE To Break... Right? 🤨`]);
  cands.push(['weakspot', `${bossShort} Found The Weak Spot... 👀`]);
  cands.push(['strongest', `${bossShort} vs The Strongest Base Yet 🏰`]);
  cands.push(['predict', `Survive Or Fall? Comment Before The End 👇`]);
  if (fell >= 3) cands.push(['povlast', `POV: You're The Last Tower Standing 😰`]);
  if (golden || game.waveN >= 7) cands.push(['nonstop', `The Waves Don't Stop Coming... 😵`]);
  // (2026-12-12, Rellz: "make ... titles ... clickbait", seo.js) more hooks in the shape of this channel's best (a question to
  // the viewer, a POV, "everything went wrong": 94 to 153 views), each still true and never the result
  cands.push(['predict2', `Bet You Can't Predict This Ending 🤔`]);
  cands.push(['guess', `Can YOU Guess How This Ends? 🤔`]);
  cands.push(['survive', `Would YOUR Base Survive This? 😳`]);
  cands.push(['wouldwin', `${bossShort} vs The Base: Who Would Win? 🤔`]);
  cands.push(['wrong2', `Everything Was Fine... Until ${bossShort} Showed Up 😰`]);
  cands.push(['pov2', `POV: ${bossName} Is Coming For Your Base 😰`]);
  cands.push(['rate', `Rate This Base From 1 To 10 🏰`]);
  // (2026-12-12) a title posted in the last 60 videos is never used again while another is left: the second time out, the same
  // words did far worse ("Can YOU Predict This Ending?" 153 views, then 4; "Everything Went Wrong At Once..." 94, then 36)
  { const usedT = new Set(pastVideos.slice(-60).map(v => v.title)); const keep = cands.filter(c => !usedT.has(c[1]) && c[1].length <= 62); if (keep.length) cands.splice(0, cands.length, ...keep); }
  const fresh = cands.filter(c => !recent.has(c[0]));
  // (2026-12-12, retention) titles that pulled more views get picked more often (stats/views.json, kept by stats.js): each kind's
  // average, pulled towards the channel's average by two imaginary videos so one lucky video doesn't take over, as a weight
  // between 0.5 and 2.5; a kind never tried weighs 1. Still never a kind used in the last 20 videos while others are left.
  const pool = fresh.length ? fresh : cands, VS = (() => { try { return require('./stats/views.json'); } catch (e) { return []; } })();
  const vAll = VS.filter(v => typeof v.views === 'number'), vAvg = vAll.length ? vAll.reduce((a, v) => a + v.views, 0) / vAll.length : 0;
  const wOf = k => { if (!vAvg) return 1; const a = vAll.filter(v => v.titleKind === k); if (!a.length) return 1; return Math.max(0.5, Math.min(2.5, ((a.reduce((x, v) => x + v.views, 0) + 2 * vAvg) / (a.length + 2)) / vAvg)); };
  const ws = pool.map(c => wOf(c[0])), wSum = ws.reduce((a, b) => a + b, 0); let r0 = pick.next() * wSum, pi = 0; while (pi < pool.length - 1 && r0 >= ws[pi]) { r0 -= ws[pi]; pi++; }
  let [titleKind, title] = pool[pi];
  // (retention, 2026-11-16) a golden boss is always in the title (the episode number left the title on 2026-11-21: Rellz)
  if (golden) {
    // (2026-12-12) three ways to say it, the one not used for longest first
    const gb = bossName.replace(/^The /, ''), RARE = [['rare', `A Rare Golden ${gb} Appeared... 😱`], ['rare2', `Only 1 In 10 Battles Gets A GOLDEN ${gb} 😱`], ['rare3', `The Golden ${gb} Is Here... RUN 😨`]];
    const lastUse = k => { for (let i = pastVideos.length - 1; i >= 0; i--) if (pastVideos[i].titleKind === k) return i; return -1; };
    [titleKind, title] = RARE.slice().sort((a, b) => lastUse(a[0]) - lastUse(b[0]))[0];
  }

  const { WORLDS: WDS, NATIVES: NAT } = require('./td-worlds.js'), WLD = WDS[map];
  const towerNames = [...new Set(game.towers.map(t => t.kind))].map(k => tc(D.TOWERS[k].name));
  const related = pastVideos.slice(-24).filter(v => v.id && /^[\w-]{6,}$/.test(v.id)).pop();
  // (2026-12-12, seo.js) the hook line first, with the words people search for, then the question, the siege in a few lines,
  // why subscribe, and 5 hashtags at the end (research: 3-5)
  const description = SEO.short({
    hook: `${golden ? '⭐ RARE GOLDEN BOSS! ' : ''}${bossName.replace(/^The /, '')} vs ${baseName.replace(/^The /, 'the ')}: will the base survive? A ${Math.round(DUR)}-second tower defense battle 🏰`,
    ask: `💬 Will the base survive? Drop your prediction in the comments BEFORE the battle ends!`,
    lines: [`${band} send ${waves} waves — including ${golden ? `a rare golden ` : ''}${bossName.replace(/^The /, '')} — crashing into ${baseName.toLowerCase().startsWith('the') ? baseName.replace(/^The/, 'the') : baseName}, defended by ${order.replace(/^The/, 'the')}. Can the towers hold?`, '', `A ${Math.round(DUR)}-second tower defense simulation on ${D.TD_MAPS[map].name} (${tc(D.LAYOUTS[layout].name)} layout). Defenders earn gold per kill and spend it on new towers, tier-5 upgrades, spells, merchant summons and traps — plus a sky crystal that drops free gold. Attackers field a war shaman and a ${golden ? 'rare golden ' : ''}boss.${WLD ? ` ${D.TD_MAPS[map].name}'s native troops (${WLD.natives.map(k => tc(NAT[k].name) + 's').join(' and ')}) fight harder on home ground.` : ''}${M && M.line ? ' ' + M.line : ''} All outcomes from the game's rules and chance — no real footage, warbands are made up.`, '', `🗼 Towers: ${towerNames.join(' · ')}`],
    cta: SEO.CTA,
    tagsLine: SEO.hashtags(['shorts', 'towerdefense', 'towerclash', 'willthebasesurvive', golden ? 'goldenboss' : 'bossfight']),
  });
  const tags = SEO.tags([
    `${bossName.replace(/^The /, '').toLowerCase()} vs base`, SEO.SEARCH.tower,
    'tower clash', 'battle simulation', 'td game', 'castle defense', 'defend the base', 'tower battle', 'wave defense', 'epic tower defense', 'tower defense shorts',
    bossName.replace(/^The /, '').toLowerCase(), golden ? 'golden boss' : 'boss battle',
    ...towerNames.map(n => n.toLowerCase()), D.TD_MAPS[map].name.toLowerCase(),
    mode !== 'classic' ? M.name.toLowerCase() : 'classic tower defense',
    'tier 5 towers', 'tower upgrades', 'tower defense strategy', 'clash universe',
  ]);

  const meta = {
    // (2026-11-29) for the long-form video's landscape layout (long.js): when the siege itself starts and when the outro begins
    land: { intro: +IOFF.toFixed(3), outro: landOutro == null ? null : +landOutro.toFixed(3), hud: process.env.LONG === '1' },
    // (long-form videos, long.js) who fought and who won, in a few words
    matchup: `${golden ? bossName.replace(/^(The )?/, 'The Golden ') : bossName} vs ${order}`, /* (2026-11-29: the names the face-off shows; the base's name never appears on screen) */ colors: [E.TEAMS[ATK].l || E.TEAMS[ATK].c, E.TEAMS[DEF].l || E.TEAMS[DEF].c], result: (cliffed ? fullGame : game).tdWinner === 0 ? 'The base survives' : 'The base falls',
    seed, slot, seconds: +DUR.toFixed(2), title: Holiday.title(HOL, title), titleKind, holiday: HOL ? HOL.key : undefined,
    description: HOL ? `${HOL.emoji} ${HOL.line}\n\n${description}`.slice(0, 4900) : description, tags: HOL ? [...new Set([...tags, ...HOL.tags])] : tags,
    layout, map, mode, teams: pair, defense: defense.name, attack: attack.name, order: defOrder[0], warband: atkBand[0], boss: game.bossType,
    power: +power.toFixed(3), winner: (cliffed ? fullGame : game).headline, winTeam: (cliffed ? fullGame : game).tdWinner, detail: (cliffed ? fullGame : game).detail, cliffhanger: cliffed || undefined, fight: +game.fightT.toFixed(1),
    episode, golden: golden || undefined, finale: finale ? +finale.t.toFixed(1) : undefined,
    // (long-form, LONG_ONE=1) what long.js needs: the chapters (video seconds), the acts, the battle's length, the teaser's moment
    long1: LONG1 ? { T: +BC_T.toFixed(1), moments: BC_MOMENTS.map(x => +x.toFixed(2)), phases: bcPhases.map(p => ({ name: p.name, t0: +p.t0.toFixed(1) })), chapters: bcChapters.map(c => ({ name: c.name, at: +c.at.toFixed(2) })), peak: bcPeakVt != null ? +bcPeakVt.toFixed(2) : null, thumbAt: bcThumbVt != null ? +bcThumbVt.toFixed(2) : null, waves: game.waveN, survived: game.tdWinner === DEF, sides: [game.defOrder[0], game.atkBand[0]], boss: bossName, map: D.TD_MAPS[map].name, kills: game.killLog.length + (game.killLogShifted || 0), built: game.stat.built, fell, lowBase: low, arn: BC ? BC.ARN : null, cols: [E.TEAMS[DEF].c, E.TEAMS[ATK].c] } : undefined,
    built: game.stat.built, upgrades: game.stat.upgrades, fell, lowBase: low, spells: game.stat.spells, related: related ? related.id : undefined,
  };
  // (2026-12-02) the Easter eggs: the description lists the ones that were really on screen and asks for the times they were
  // spotted (rewatch bait); the long battle's line goes to long.js (meta.eggLine)
  const eggLine = EGG ? EGG.line(LONG1) : '';
  { const more = [LONG1 ? '' : eggLine, FUN && FUN.on && FUN.guest ? FUN.guestLine() : ''].filter(Boolean).join('\n'); if (more) meta.description = (meta.description.includes(SEO.CTA) ? meta.description.replace(SEO.CTA, `${more}\n\n${SEO.CTA}`) : `${meta.description}\n\n${more}`).slice(0, 4900); }
  if (FUN && FUN.on) meta.fun = FUN.meta();
  if (EGG) { meta.eggs = EGG.meta(); if (eggLine) meta.eggLine = eggLine; }
  // (cinema.js) the long's thumbnail picture: a clean frame of the film at the moment picked above (long.js thumbOne)
  if (LONG1 && BC && BC.clean && BC.clean()) { try { fs.writeFileSync(path.join(OUT, 'long-thumb.png'), BC.clean().toBuffer('image/png')); } catch (e) { /* the frame from the video instead */ } }
  fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 2));
  const mb = stills ? 0 : (fs.statSync(final).size / 1048576).toFixed(1);
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(0)} s: ${stills ? 'stills' : final} (${mb} MB, ${DUR.toFixed(1)} s long, battle ended at ${game.fightT.toFixed(1)} s) | ${title} | ${game.headline}, ${game.detail}`);
}

main().catch(err => { console.error(err); process.exit(1); });
