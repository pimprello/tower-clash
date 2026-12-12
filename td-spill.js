// td-spill.js: spills onto the map (Rellz, 2026-12-12: "make the lava look more realistic and sometimes it spills onto the map, do
// that type of effect for every map, not lava for every map, make the effect unique for each map").
//
// A couple of times in each battle something of the map's own spills out onto the ground beside the paths, creeps outwards, sits
// there a while and then cools, drains or melts away, leaving a mark that fades. Every map has its own (SPILL below): lava
// breaking its banks on the lava bridge and in the World Furnace, the tide washing in on the beach, an avalanche of powder snow,
// frost creeping over the Frozen End, a burning oil slick in the bombed city, coolant leaking in Neon City, ectoplasm in the
// graveyard, chocolate in the Candy Kingdom, quicksand in the pyramid, a spore bloom in the mushroom grove, crystals growing in
// the caverns, a carpet of petals in Blossom Valley, and more.
//
// Looks only: its own dice (from the seed, never the battle's), and the battle never reads any of it. It lies on the ground
// under the troops (drawSpills, called before the lava) and anything airborne it gives off (smoke, steam, sparks, spores, petals,
// flames) goes over them (drawSpillsTop). It never covers a path, a tower pad, the base or the lava river: it is placed where
// there is room for it to spread. rules.video.spill: { on, n (per Short), long (per long battle) }.
'use strict';
const RVB = require('./engine.js');
const { TD, PATH_W, laneAt, distToLane } = require('./td.js');
const E = RVB._;
const { TAU, clamp } = E;
const AR = E.AR;
const h01 = (a, b = 0) => { let h = Math.imul((a | 0) ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(((b | 0) + 0x632BE5AB) | 0, 0xC2B2AE35); h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
const sm = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const eo = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
const lerp = (a, b, k) => a + (b - a) * k;

// each map's spill: kind, its name (for the log), and how long it takes to spread, sits, and goes
const SPILL = {
  furnace: 'lava', forest: 'flood', bombed: 'oil', enchanted: 'ooze', beach: 'tide', snow: 'powder', dunes: 'sandslide', swamp: 'bog',
  neon: 'coolant', temple: 'spring', graveyard: 'ecto', moon: 'dust', frozen: 'frost', castle: 'moat', rainbow: 'paint', sweets: 'choco',
  shroom: 'spores', pyramid: 'quicksand', clouds: 'fog', crystal: 'crystals', blossom: 'petals',
};
const TIMES = { grow: 3.6, hold: 7, end: 5.5, mark: 4 };

const SPILLS = {
  // where and when (worked out once, the first time it is drawn)
  planSpills() {
    if (this._spillPlan) return this._spillPlan;
    const SO = this.opts.spill || {}, plan = [];
    this._spillPlan = plan;
    if (SO.on === false || !this.lanes) return plan;
    const seed = ((this.opts.seed ?? this.seed ?? 7) >>> 0) ^ 0x5B111, R = i => h01(seed, i);
    const long = !!this.opts.waves, n = long ? (SO.long ?? 8) : (SO.n ?? 2), cap = this.cap || 60;
    const mapKind = SPILL[this.opts.map] || 'flood';
    const clearOf = (x, y, rr, lavaOk, pads = true) => {
      let d = 1e9;
      for (const L of this.lanes) d = Math.min(d, distToLane(L, x, y).d - PATH_W / 2);
      if (pads) for (const s of this.spots || []) d = Math.min(d, Math.hypot(s.x - x, s.y - y) - 42);
      if (this.base) d = Math.min(d, Math.hypot(this.base.x - x, this.base.y - y) - 110);
      for (const z of this.zones || []) d = Math.min(d, Math.hypot(z.x - x, z.y - y) - z.r - 10);
      for (const p of plan) d = Math.min(d, Math.hypot(p.x - x, p.y - y) - p.R - 30);
      const B = this.lavaBand; if (B && !lavaOk) { if (y > B.y - rr && y < B.y + B.h + rr) d = Math.min(d, y < B.y ? B.y - y : y - B.y - B.h); }
      d = Math.min(d, x - AR.x - 8, AR.x + AR.w - 8 - x, y - AR.y - 30, AR.y + AR.h - 8 - y);
      return d;
    };
    for (let i = 0; i < n; i++) {
      // spread out over the battle: not in the first 8 s, never on top of the last seconds of a Short (its cliffhanger)
      const span = long ? cap - 20 : cap * 0.62 - 8, t0 = 8 + span * ((i + 0.2 + 0.6 * R(10 + i)) / n);
      // the lava river breaks its banks on the lava bridge, whatever the map; otherwise the map's own
      const kind = this.lavaBand && (i % 2 === 0) ? 'lava' : mapKind;
      let best = null;
      if (kind === 'lava' && this.lavaBand) {
        const B = this.lavaBand, L0 = this.lanes[0];
        for (let k = 0; k < 40; k++) {
          const x = AR.x + 60 + R(100 + i * 50 + k) * (AR.w - 120), up = R(300 + i * 50 + k) < 0.5, dir = up ? -1 : 1, bank = up ? B.y : B.y + B.h;
          let far = 1e9; for (let s = 0; s < L0.len; s += 10) { const p = laneAt(L0, s); if (p.y > B.y - 20 && p.y < B.y + B.h + 20) far = Math.min(far, Math.abs(p.x - x)); }
          if (far < 170) continue;
          for (const RR of [130, 110, 90, 72]) {
            const cx = x, cy = bank + dir * RR * 0.72, c = clearOf(cx, cy, RR, true);
            if (c >= RR * 0.85) { if (!best || RR > best.R) best = { x: cx, y: cy, R: RR, dir, bank }; break; }
          }
        }
      }
      // (where the paths leave no room, as in the spiral, it may lie round a tower pad: a tower built there stands in it)
      for (const pads of [true, false]) {
        if (best) break;
        for (let k = 0; k < 160; k++) {
          const x = AR.x + 50 + R(1000 + i * 97 + k) * (AR.w - 100), y = AR.y + 70 + R(2000 + i * 97 + k) * (Math.min(AR.h, 1130 - (E.UI_DY || 0) - AR.y) - 110);
          const c = clearOf(x, y, 0, false, pads), RR = Math.min(150, c - 6);
          if (RR >= 44 && (!best || RR > best.R)) best = { x, y, R: RR };
        }
      }
      if (!best) continue;
      plan.push(Object.assign(best, { i, kind: best.dir ? 'lava' : (kind === 'lava' && !this.opts.map.match(/furnace/) ? mapKind : kind), t0, ph: R(5000 + i) * 100, id: i * 7 + 3 }));
    }
    this.spillKinds = [...new Set(plan.map(p => p.kind))];
    return plan;
  },

  // the outline at this moment: n points round (cx, cy), radius r with slow lobes that creep (a, b: stretch across and along dir)
  spillShape(s, r, T, sx = 1, sy = 1, dirY = 0, wob = 1) {
    const P = [], n = 64, ph = s.ph;
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU;
      const rr = r * (1 + wob * (0.16 * Math.sin(3 * a + ph) + 0.09 * Math.sin(5 * a + ph * 1.7 + T * 0.25) + 0.05 * Math.sin(11 * a + ph * 2.3 - T * 0.4)));
      let x = Math.cos(a) * rr * sx, y = Math.sin(a) * rr * sy;
      // a tongue from a bank: the side towards the bank is pulled flat onto it
      if (dirY && y * dirY < 0) y *= 0.55;
      P.push([s.cx + x, s.cy + y]);
    }
    return P;
  },
  spillPath(ctx, P) { ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); },
  spillState(s, T) {
    const age = T - s.t0, tot = TIMES.grow + TIMES.hold + TIMES.end;
    if (age < 0 || age > tot + TIMES.mark) return null;
    const g = eo(age / TIMES.grow), e = clamp((age - TIMES.grow - TIMES.hold) / TIMES.end, 0, 1), m = clamp((age - tot) / TIMES.mark, 0, 1);
    return { age, g, e, m, gone: age > tot };
  },

  // ---------- on the ground, under the troops ----------
  drawSpills(ctx) {
    const plan = this.planSpills(); if (!plan.length) return;
    const T = this.fightT;
    for (const s of plan) {
      const st = this.spillState(s, T); if (!st) continue;
      s.cx = s.x; s.cy = s.y;
      if (s.dir) { s.cy = s.bank + s.dir * s.R * 0.72 * st.g; }
      ctx.save();
      try { (this['spill_' + s.kind] || this.spill_flood).call(this, ctx, s, st, T); } catch (e) { /* looks only */ }
      ctx.restore();
    }
  },
  // ---------- over the troops ----------
  drawSpillsTop(ctx) {
    const plan = this._spillPlan; if (!plan || !plan.length) return;
    const T = this.fightT;
    for (const s of plan) {
      const st = this.spillState(s, T); if (!st || st.gone) continue;
      const f = this['spillTop_' + s.kind]; if (!f) continue;
      ctx.save(); try { f.call(this, ctx, s, st, T); } catch (e) { /* looks only */ } ctx.restore();
    }
  },

  // a mark left on the ground after it has gone: scorch, damp, dust...
  spillMark(ctx, s, st, col, a0) {
    const r = s.R * 1.02, P = this.spillShape(s, r, s.t0 + 20, 1, 1, s.dir ? -s.dir : 0, 1);
    this.spillPath(ctx, P); ctx.fillStyle = col.replace('A', (a0 * (1 - st.m)).toFixed(3)); ctx.fill();
  },
  // a simple liquid: a body with a radial gradient, a rim, and a glossy highlight from the upper left (the one sun)
  spillLiquid(ctx, s, st, T, o) {
    const k = st.g * (1 - st.e), r = s.R * (o.shrink === false ? st.g : st.g * (1 - 0.25 * st.e)), a = o.alpha ?? (1 - st.e);
    if (r < 4) return null;
    const P = this.spillShape(s, r, T, 1, o.flat ?? 0.86, s.dir ? -s.dir : 0, o.wob ?? 1);
    ctx.globalAlpha = a;
    // its shadow edge (the ground darkened just round it, down and to the right)
    ctx.save(); ctx.translate(3, 4); this.spillPath(ctx, P); ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fill(); ctx.restore();
    this.spillPath(ctx, P);
    const g = ctx.createRadialGradient(s.cx - r * 0.25, s.cy - r * 0.3, r * 0.1, s.cx, s.cy, r * 1.05);
    for (const [q, c] of o.stops) g.addColorStop(q, c);
    ctx.fillStyle = g; ctx.fill();
    if (o.rim) { ctx.lineWidth = o.rimW || 3; ctx.strokeStyle = o.rim; ctx.stroke(); }
    if (o.gloss !== false) {
      const hg = ctx.createRadialGradient(s.cx - r * 0.38, s.cy - r * 0.42, 0, s.cx - r * 0.38, s.cy - r * 0.42, r * 0.55);
      hg.addColorStop(0, `rgba(255,255,255,${(0.32 * k).toFixed(3)})`); hg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.save(); ctx.clip(); ctx.fillStyle = hg; ctx.fillRect(s.cx - r * 1.2, s.cy - r * 1.2, r * 2.4, r * 2.4); ctx.restore();
    }
    ctx.globalAlpha = 1;
    return { P, r, k };
  },
  // ripples spreading on a liquid
  spillRipples(ctx, s, r, T, col, n = 3) {
    for (let i = 0; i < n; i++) {
      const ph = ((T * 0.4 + i / n + s.ph) % 1), x = s.cx + (h01(s.id, i) - 0.5) * r * 0.8, y = s.cy + (h01(s.id, i + 9) - 0.5) * r * 0.6, rr = 6 + ph * r * 0.35;
      ctx.beginPath(); ctx.ellipse(x, y, rr, rr * 0.6, 0, 0, TAU); ctx.lineWidth = 1.6; ctx.strokeStyle = col.replace('A', (0.5 * (1 - ph)).toFixed(3)); ctx.stroke();
    }
  },
  // specks scattered in it (sprinkles, leaves, bubbles of scum...): fn(x, y, i) draws one
  spillSpecks(ctx, s, r, n, fn) {
    for (let i = 0; i < n; i++) {
      const a = h01(s.id, 40 + i) * TAU, d = Math.sqrt(h01(s.id, 80 + i)) * r * 0.82;
      fn(s.cx + Math.cos(a) * d, s.cy + Math.sin(a) * d * 0.86, i);
    }
  },

  // ===== the kinds =====
  spill_lava(ctx, s, st, T) {
    const LV = this.lavaFx && this.lavaFx(), LA = RVB.LAVA;
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(26,18,14,A)', 0.75); return; }
    const r = s.R * st.g, cool = st.e;
    if (r < 4) return;
    const P = this.spillShape(s, r, T, 1, 0.86, s.dir ? -s.dir : 0, 0.9);
    // the ground ahead scorched by its heat
    const hg = ctx.createRadialGradient(s.cx, s.cy, r * 0.8, s.cx, s.cy, r * 1.45); hg.addColorStop(0, `rgba(255,110,30,${(0.32 * (1 - cool)).toFixed(3)})`); hg.addColorStop(1, 'rgba(255,110,30,0)');
    ctx.fillStyle = hg; ctx.fillRect(s.cx - r * 1.5, s.cy - r * 1.5, r * 3, r * 3);
    if (LV) {
      LV.body(ctx, c => { P.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); },
        { radial: true, x0: s.cx, y0: s.cy, r0: 0, r1: r * 1.05, t: T, fx: 4 * (s.dir ? 0 : 1), fy: 6 * (s.dir || 1), px: s.ph * 31, py: s.ph * 17, crust: 0.55 + 0.45 * cool,
          stops: [[0, '#FFC25A'], [0.45, '#F26A16'], [0.85, '#B8380C'], [1, '#6E1A06']], box: [s.cx - r, s.cy - r, 2 * r, 2 * r], cscale: 0.5, convect: 4 });
      LV.edge(ctx, P.concat([P[0]]), { closed: true, t: T, k: 0.55 * (1 - cool), heat: false, id: s.id });
      LV.bubbles(ctx, [s.cx - r, s.cy - r, 2 * r, 2 * r], (x, y) => Math.hypot(x - s.cx, y - s.cy) < r * 0.75, { t: T, n: Math.round(5 * (1 - cool)), size: 0.7, id: s.id });
    } else {
      this.spillPath(ctx, P); ctx.fillStyle = '#F26A16'; ctx.fill();
    }
    // cooling: it skins over and goes black, glowing only at its cracks, then the glow dies
    if (cool > 0) {
      this.spillPath(ctx, P);
      ctx.fillStyle = `rgba(28,16,12,${(0.85 * sm(cool)).toFixed(3)})`; ctx.fill();
      ctx.save(); ctx.clip(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 14; i++) {
        let x = s.cx + (h01(s.id, i) - 0.5) * r * 1.4, y = s.cy + (h01(s.id, i + 30) - 0.5) * r * 1.2, a = h01(s.id, i + 60) * TAU;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let q = 0; q < 4; q++) { a += (h01(s.id * 3 + i, q) - 0.5) * 1.4; x += Math.cos(a) * 14; y += Math.sin(a) * 14; ctx.lineTo(x, y); }
        ctx.lineWidth = 2.2; ctx.strokeStyle = `rgba(255,120,40,${(0.85 * (1 - sm(cool)) * sm(cool * 3)).toFixed(3)})`; ctx.stroke();
      }
      ctx.restore();
    }
    void LA;
  },
  spillTop_lava(ctx, s, st, T) {
    const LV = this.lavaFx && this.lavaFx(); if (!LV) return;
    const r = s.R * st.g, k = 1 - st.e;
    LV.smoke(ctx, [[s.cx - r * 0.3, s.cy], [s.cx + r * 0.3, s.cy - r * 0.2]], { t: T + s.ph, n: 2, size: 0.8, k: 0.4 + 0.5 * (st.e > 0 ? 1 : k), id: s.id });
    LV.embers(ctx, [s.cx - r, s.cy - r, 2 * r, 2 * r], (x, y) => Math.hypot(x - s.cx, y - s.cy) < r, { t: T, n: Math.round(10 * k), id: s.id });
  },

  // forest: a stream breaks out after the rain: muddy water with leaves floating on it
  spill_flood(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(40,30,18,A)', 0.3); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(150,190,205,0.96)'], [0.55, 'rgba(96,132,140,0.96)'], [0.85, 'rgba(92,84,58,0.94)'], [1, 'rgba(70,56,34,0.9)']], rim: 'rgba(235,240,230,0.55)', rimW: 2.5 });
    if (!L) return;
    this.spillRipples(ctx, s, L.r, T, 'rgba(230,240,235,A)');
    this.spillSpecks(ctx, s, L.r, 7, (x, y, i) => { const dx = Math.sin(T * 0.5 + i) * 4; ctx.save(); ctx.translate(x + dx, y); ctx.rotate(T * 0.3 + i); ctx.beginPath(); ctx.ellipse(0, 0, 5, 2.4, 0, 0, TAU); ctx.fillStyle = i % 2 ? '#C9A227' : '#8DB04A'; ctx.globalAlpha = L.k; ctx.fill(); ctx.restore(); });
  },
  // castle: the moat overflows: dark green water with lily pads
  spill_moat(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(20,30,30,A)', 0.3); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(70,120,120,0.92)'], [0.7, 'rgba(36,74,70,0.94)'], [1, 'rgba(24,46,40,0.9)']], rim: 'rgba(200,230,220,0.3)' });
    if (!L) return;
    this.spillRipples(ctx, s, L.r, T, 'rgba(210,240,230,A)');
    this.spillSpecks(ctx, s, L.r, 4, (x, y, i) => { ctx.globalAlpha = L.k; ctx.beginPath(); ctx.arc(x, y, 7, 0.3, TAU - 0.2); ctx.lineTo(x, y); ctx.fillStyle = '#4C9A44'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#1F4D20'; ctx.stroke(); if (i === 1) { ctx.beginPath(); ctx.arc(x + 2, y - 2, 2.6, 0, TAU); ctx.fillStyle = '#F2A7C3'; ctx.fill(); } });
  },
  // the temple: a holy spring wells up, clear turquoise with light in it
  spill_spring(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(40,60,60,A)', 0.25); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(190,255,250,0.92)'], [0.5, 'rgba(70,200,210,0.9)'], [1, 'rgba(30,120,150,0.85)']], rim: 'rgba(255,240,180,0.6)', rimW: 2.5 });
    if (!L) return;
    this.spillRipples(ctx, s, L.r, T, 'rgba(255,255,230,A)', 4);
  },
  spillTop_spring(ctx, s, st, T) {
    const r = s.R * st.g, k = st.g * (1 - st.e); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 10; i++) { const ph = (T * 0.5 + h01(s.id, i)) % 1, x = s.cx + (h01(s.id, i + 20) - 0.5) * r * 1.4, y = s.cy + (h01(s.id, i + 40) - 0.5) * r - ph * 40; ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fillStyle = `rgba(255,230,140,${(0.8 * k * Math.sin(Math.PI * ph)).toFixed(3)})`; ctx.fill(); }
  },
  // the beach: the tide washes in over the sand, a lace of foam at its edge, and drains away leaving the sand wet (and a shell)
  spill_tide(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(90,70,40,A)', 0.35); return; }
    const wash = Math.sin(T * 0.9 + s.ph) * 0.06;
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(120,210,220,0.85)'], [0.75, 'rgba(70,170,200,0.8)'], [1, 'rgba(200,240,240,0.7)']], gloss: true });
    if (!L) return;
    // the foam lace at its edge, washing in and out
    const P = this.spillShape(s, L.r * (1 + wash), T, 1, 0.86, 0, 1);
    this.spillPath(ctx, P); ctx.setLineDash([7, 5, 3, 6]); ctx.lineDashOffset = -T * 12; ctx.lineWidth = 5; ctx.strokeStyle = `rgba(255,255,255,${(0.85 * L.k).toFixed(3)})`; ctx.stroke(); ctx.setLineDash([]);
    this.spillSpecks(ctx, s, L.r, 2, (x, y) => { ctx.globalAlpha = L.k; ctx.beginPath(); ctx.moveTo(x, y + 5); ctx.arc(x, y, 5, Math.PI * 0.8, Math.PI * 2.2); ctx.closePath(); ctx.fillStyle = '#F7D9C4'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#B98A6E'; ctx.stroke(); });
  },
  // the snowy pass: an avalanche of powder snow slumps onto the ground
  spill_powder(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(255,255,255,A)', 0.25); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(255,255,255,0.97)'], [0.7, 'rgba(232,242,252,0.95)'], [1, 'rgba(190,210,235,0.9)']], gloss: false, wob: 1.3, shrink: false, alpha: 1 - 0.8 * st.e });
    if (!L) return;
    // soft lumps on it, shaded blue on their lower right
    this.spillSpecks(ctx, s, L.r, 9, (x, y, i) => { const rr = 7 + 6 * h01(s.id, i); ctx.globalAlpha = 1 - 0.8 * st.e; ctx.beginPath(); ctx.arc(x + 2, y + 2, rr, 0, TAU); ctx.fillStyle = 'rgba(150,180,215,0.5)'; ctx.fill(); ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fillStyle = '#FFFFFF'; ctx.fill(); });
  },
  spillTop_powder(ctx, s, st, T) {
    const r = s.R * st.g, k = clamp(1.4 - st.age / 3, 0, 1);   // the powder cloud of its fall, settling
    if (k <= 0) return;
    for (let i = 0; i < 7; i++) { const a = h01(s.id, i) * TAU, d = r * (0.6 + 0.4 * h01(s.id, i + 7)), x = s.cx + Math.cos(a) * d, y = s.cy + Math.sin(a) * d * 0.8 - 10, rr = 20 + 22 * h01(s.id, i + 14);
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, `rgba(255,255,255,${(0.55 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  },
  // the Frozen End: frost creeps over the ground, glassy, with ice crystals reaching out from its edge
  spill_frost(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(200,230,255,A)', 0.2); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(230,250,255,0.75)'], [0.7, 'rgba(160,215,245,0.6)'], [1, 'rgba(120,190,235,0.45)']], rim: 'rgba(255,255,255,0.7)', rimW: 1.5, shrink: false, alpha: 1 - st.e });
    if (!L) return;
    ctx.globalAlpha = 1 - st.e; ctx.lineCap = 'round';
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * TAU + s.ph, x0 = s.cx + Math.cos(a) * L.r * 0.82, y0 = s.cy + Math.sin(a) * L.r * 0.7, len = (14 + 16 * h01(s.id, i)) * st.g;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len * 0.86);
      for (const sd of [-1, 1]) { const mx = x0 + Math.cos(a) * len * 0.55, my = y0 + Math.sin(a) * len * 0.47; ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(a + sd * 0.7) * len * 0.35, my + Math.sin(a + sd * 0.7) * len * 0.3); }
      ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(240,252,255,0.9)'; ctx.stroke();
    }
    this.spillSpecks(ctx, s, L.r, 6, (x, y, i) => { const tw = 0.5 + 0.5 * Math.sin(T * 5 + i * 2); ctx.globalAlpha = tw * (1 - st.e); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x - 0.8, y - 4, 1.6, 8); ctx.fillRect(x - 4, y - 0.8, 8, 1.6); });
  },
  // the Dune Sea: a slide of loose sand spreads out in ripples
  spill_sandslide(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(200,160,90,A)', 0.3); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(240,210,150,0.97)'], [0.8, 'rgba(222,184,120,0.95)'], [1, 'rgba(190,150,90,0.9)']], gloss: false, shrink: false, alpha: 1 - 0.85 * st.e });
    if (!L) return;
    ctx.save(); this.spillPath(ctx, L.P); ctx.clip(); ctx.globalAlpha = 1 - 0.85 * st.e;
    for (let i = -5; i <= 5; i++) { ctx.beginPath(); for (let x = -L.r; x <= L.r; x += 8) { const y = i * 14 + Math.sin(x * 0.05 + i + s.ph) * 5; x === -L.r ? ctx.moveTo(s.cx + x, s.cy + y) : ctx.lineTo(s.cx + x, s.cy + y); } ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(150,110,60,0.35)'; ctx.stroke(); }
    ctx.restore();
  },
  spillTop_sandslide(ctx, s, st, T) { this.spillDust(ctx, s, st, T, '230,200,140'); },
  spillDust(ctx, s, st, T, rgb) {
    const r = s.R * st.g, k = clamp(1.3 - st.age / 3.5, 0, 1); if (k <= 0) return;
    for (let i = 0; i < 6; i++) { const a = h01(s.id, i) * TAU, x = s.cx + Math.cos(a) * r * 0.9 + st.age * 6, y = s.cy + Math.sin(a) * r * 0.7 - st.age * 5, rr = 22 + 20 * h01(s.id, i + 3);
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, `rgba(${rgb},${(0.4 * k).toFixed(3)})`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  },
  // the pyramid: a pit of quicksand opens, swirling down into its middle, then fills in
  spill_quicksand(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(160,120,60,A)', 0.3); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(120,84,40,0.95)'], [0.5, 'rgba(190,148,84,0.95)'], [1, 'rgba(225,190,120,0.9)']], gloss: false });
    if (!L) return;
    ctx.save(); this.spillPath(ctx, L.P); ctx.clip(); ctx.globalAlpha = L.k;
    for (let arm = 0; arm < 3; arm++) { ctx.beginPath(); for (let q = 0; q <= 40; q++) { const f = q / 40, a = arm * TAU / 3 + f * 5 - T * 1.2, d = (1 - f) * L.r; const x = s.cx + Math.cos(a) * d, y = s.cy + Math.sin(a) * d * 0.86; q ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(90,60,25,0.45)'; ctx.stroke(); }
    ctx.restore();
  },
  // the swamp: the bog overflows: black-green water with scum on it, bubbles of marsh gas popping
  spill_bog(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(30,40,20,A)', 0.35); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(70,90,40,0.95)'], [0.7, 'rgba(40,56,26,0.95)'], [1, 'rgba(30,40,18,0.9)']], rim: 'rgba(150,180,80,0.35)' });
    if (!L) return;
    this.spillSpecks(ctx, s, L.r, 8, (x, y, i) => { ctx.globalAlpha = L.k * 0.8; ctx.beginPath(); ctx.ellipse(x, y, 9 + 6 * h01(s.id, i), 5, h01(s.id, i + 2) * 3, 0, TAU); ctx.fillStyle = 'rgba(140,170,60,0.6)'; ctx.fill(); });
    this.spillBubbles(ctx, s, L.r, T, 'rgba(160,190,90,A)', L.k);
  },
  spillBubbles(ctx, s, r, T, col, k) {
    for (let i = 0; i < 5; i++) { const P = 1.6 + h01(s.id, i), c = Math.floor((T + h01(s.id, i + 5) * P) / P), ph = ((T + h01(s.id, i + 5) * P) / P) % 1;
      const a = h01(c, i + s.id) * TAU, d = Math.sqrt(h01(c, i + 70)) * r * 0.7, x = s.cx + Math.cos(a) * d, y = s.cy + Math.sin(a) * d * 0.86, rr = 3 + 5 * ph;
      ctx.globalAlpha = k * (ph < 0.85 ? 1 : (1 - ph) / 0.15); ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.lineWidth = 1.5; ctx.strokeStyle = col.replace('A', '0.8'); ctx.stroke(); ctx.beginPath(); ctx.arc(x - rr * 0.3, y - rr * 0.35, rr * 0.25, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fill(); }
  },
  // the graveyard: ectoplasm seeps up out of the graves, glowing, with a mist on it
  spill_ecto(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(60,120,80,A)', 0.2); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(200,255,200,0.85)'], [0.5, 'rgba(110,230,140,0.75)'], [1, 'rgba(40,150,90,0.6)']], rim: 'rgba(200,255,210,0.7)', rimW: 2 });
    if (!L) return;
    this.spillBubbles(ctx, s, L.r, T, 'rgba(220,255,220,A)', L.k);
  },
  spillTop_ecto(ctx, s, st, T) {
    const r = s.R * st.g, k = st.g * (1 - st.e);
    for (let i = 0; i < 5; i++) { const x = s.cx + Math.sin(T * 0.4 + i * 1.7) * r * 0.6, y = s.cy + Math.cos(T * 0.3 + i) * r * 0.3 - 12, rr = 30 + 14 * h01(s.id, i);
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr); g.addColorStop(0, `rgba(190,255,210,${(0.22 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(190,255,210,0)'); ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  },
  // the bombed city: a burst fuel tank: a black oil slick with a rainbow sheen, burning
  spill_oil(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(10,10,12,A)', 0.55); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(40,36,44,0.97)'], [0.7, 'rgba(18,16,22,0.97)'], [1, 'rgba(10,10,12,0.95)']], shrink: false, alpha: 1 });
    if (!L) return;
    ctx.save(); this.spillPath(ctx, L.P); ctx.clip(); ctx.globalCompositeOperation = 'lighter';
    const sh = ctx.createLinearGradient(s.cx - L.r, s.cy - L.r, s.cx + L.r, s.cy + L.r);
    const o = (T * 0.05 + s.ph) % 1; for (const [q, c] of [[0, 'rgba(255,0,140,0)'], [0.2 + o * 0.2, 'rgba(255,60,160,0.16)'], [0.4 + o * 0.2, 'rgba(60,200,255,0.16)'], [0.6 + o * 0.2, 'rgba(120,255,120,0.14)'], [1, 'rgba(255,200,0,0)']]) sh.addColorStop(Math.min(1, q), c);
    ctx.fillStyle = sh; ctx.fillRect(s.cx - L.r, s.cy - L.r, L.r * 2, L.r * 2);
    ctx.restore();
  },
  spillTop_oil(ctx, s, st, T) {
    // flames dancing over it while it burns (dying down at the end)
    const r = s.R * st.g, k = st.g * (1 - st.e); if (k < 0.05) return;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) {
      const a = h01(s.id, i) * TAU, d = Math.sqrt(h01(s.id, i + 9)) * r * 0.7, x = s.cx + Math.cos(a) * d, y = s.cy + Math.sin(a) * d * 0.8;
      const fl = 0.7 + 0.3 * Math.sin(T * 13 + i * 2.3), hh = (22 + 18 * h01(s.id, i + 18)) * fl * k, w = 8 + 5 * h01(s.id, i + 27);
      const g = ctx.createLinearGradient(x, y, x, y - hh); g.addColorStop(0, 'rgba(255,200,80,0.85)'); g.addColorStop(0.5, 'rgba(255,110,30,0.6)'); g.addColorStop(1, 'rgba(200,40,10,0)');
      ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * 0.6, y - hh * 0.6, x + Math.sin(T * 7 + i) * 4, y - hh); ctx.quadraticCurveTo(x + w * 0.6, y - hh * 0.6, x + w, y); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    const LV = this.lavaFx && this.lavaFx(); if (LV) LV.smoke(ctx, [[s.cx, s.cy - 10]], { t: T + s.ph, n: 1, size: 0.9, k: 0.7 * k, id: s.id });
  },
  // Neon City: a coolant tank leaks: glowing liquid, sparking where it meets the wiring
  spill_coolant(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(0,200,255,A)', 0.12); return; }
    const hue = (h01(s.id, 1) < 0.5) ? ['rgba(180,255,255,0.9)', 'rgba(0,220,255,0.85)', 'rgba(0,120,200,0.7)', 'rgba(140,255,255,0.9)'] : ['rgba(255,190,255,0.9)', 'rgba(255,60,220,0.85)', 'rgba(150,0,180,0.7)', 'rgba(255,170,255,0.9)'];
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, hue[0]], [0.6, hue[1]], [1, hue[2]]], rim: hue[3], rimW: 3 });
    if (!L) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; this.spillPath(ctx, L.P); ctx.lineWidth = 12; ctx.strokeStyle = hue[1].replace(/[\d.]+\)$/, `${(0.25 * L.k).toFixed(3)})`); ctx.stroke(); ctx.restore();
    this.spillRipples(ctx, s, L.r, T, 'rgba(255,255,255,A)', 2);
  },
  spillTop_coolant(ctx, s, st, T) {
    const r = s.R * st.g, k = st.g * (1 - st.e); if (k < 0.05) return;
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { const c = Math.floor(T * 6 + i * 3.3); if (h01(c, s.id + i) < 0.45) continue;
      const a = h01(c, i) * TAU, x0 = s.cx + Math.cos(a) * r * 0.9, y0 = s.cy + Math.sin(a) * r * 0.75; let x = x0, y = y0;
      ctx.beginPath(); ctx.moveTo(x, y); for (let q = 0; q < 5; q++) { x += (h01(c, q + 10) - 0.5) * 22; y += (h01(c, q + 20) - 0.5) * 22 - 4; ctx.lineTo(x, y); }
      ctx.lineWidth = 2; ctx.strokeStyle = `rgba(220,255,255,${(0.9 * k).toFixed(3)})`; ctx.stroke(); }
  },
  // Fantasy Land: a magic ooze bubbles over, violet and full of stars
  spill_ooze(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(120,60,180,A)', 0.2); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(240,180,255,0.92)'], [0.6, 'rgba(160,80,230,0.9)'], [1, 'rgba(80,30,150,0.85)']], rim: 'rgba(255,220,255,0.6)', rimW: 2 });
    if (!L) return;
    this.spillSpecks(ctx, s, L.r, 8, (x, y, i) => { const tw = 0.5 + 0.5 * Math.sin(T * 4 + i * 1.9); ctx.globalAlpha = tw * L.k; ctx.save(); ctx.translate(x, y); ctx.rotate(T + i); ctx.beginPath(); for (let q = 0; q < 8; q++) { const rr = q % 2 ? 1.5 : 5; ctx.lineTo(Math.cos(q / 8 * TAU) * rr, Math.sin(q / 8 * TAU) * rr); } ctx.closePath(); ctx.fillStyle = '#FFF6C8'; ctx.fill(); ctx.restore(); });
  },
  // Moon Base: a slump of grey regolith slides in, with little craters, raising a dust cloud
  spill_dust(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(160,160,170,A)', 0.25); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(200,200,208,0.96)'], [0.8, 'rgba(160,160,170,0.95)'], [1, 'rgba(120,120,130,0.9)']], gloss: false, shrink: false, alpha: 1 - 0.85 * st.e });
    if (!L) return;
    this.spillSpecks(ctx, s, L.r, 6, (x, y, i) => { const rr = 4 + 5 * h01(s.id, i); ctx.globalAlpha = 1 - 0.85 * st.e; ctx.beginPath(); ctx.ellipse(x, y, rr, rr * 0.8, 0, 0, TAU); ctx.fillStyle = 'rgba(90,90,100,0.6)'; ctx.fill(); ctx.beginPath(); ctx.ellipse(x - rr * 0.2, y - rr * 0.2, rr * 0.75, rr * 0.55, 0, 0, TAU); ctx.fillStyle = 'rgba(220,220,228,0.6)'; ctx.fill(); });
  },
  spillTop_dust(ctx, s, st, T) { this.spillDust(ctx, s, st, T, '200,200,210'); },
  // Rainbow Road: a pot of rainbow paint tips over: rings of every colour spreading out
  spill_paint(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(255,255,255,A)', 0.12); return; }
    const r = s.R * st.g * (1 - 0.15 * st.e); if (r < 4) return;
    const C = ['#FF4D6D', '#FF9F1C', '#FFD23F', '#3BD16F', '#3FA7FF', '#9B5DE5'];
    ctx.globalAlpha = 0.92 * (1 - st.e);
    for (let i = 0; i < C.length; i++) { const rr = r * (1 - i / C.length * 0.85); const P = this.spillShape(s, rr, T + i, 1, 0.86, 0, 1 - i * 0.1); this.spillPath(ctx, P); ctx.fillStyle = C[i]; ctx.fill(); }
    const hg = ctx.createRadialGradient(s.cx - r * 0.35, s.cy - r * 0.4, 0, s.cx - r * 0.35, s.cy - r * 0.4, r * 0.6); hg.addColorStop(0, 'rgba(255,255,255,0.35)'); hg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = hg; ctx.fillRect(s.cx - r, s.cy - r, 2 * r, 2 * r);
  },
  // the Candy Kingdom: a river of melted chocolate, glossy, with sprinkles in it
  spill_choco(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(90,50,30,A)', 0.3); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(150,90,60,0.97)'], [0.6, 'rgba(110,60,36,0.97)'], [1, 'rgba(80,40,24,0.95)']], rim: 'rgba(60,30,16,0.8)', rimW: 3 });
    if (!L) return;
    const SC = ['#FF6FA8', '#FFD23F', '#7BDFF2', '#B9F18C', '#FFFFFF'];
    this.spillSpecks(ctx, s, L.r, 14, (x, y, i) => { ctx.globalAlpha = L.k; ctx.save(); ctx.translate(x, y); ctx.rotate(h01(s.id, i + 3) * TAU); ctx.fillStyle = SC[i % SC.length]; ctx.fillRect(-4, -1.3, 8, 2.6); ctx.restore(); });
  },
  // the Mushroom Grove: a bloom of glowing spores spreads over the ground, little mushrooms popping up at its edge
  spill_spores(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(120,80,160,A)', 0.2); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(190,140,255,0.6)'], [0.7, 'rgba(130,80,220,0.45)'], [1, 'rgba(90,40,160,0.25)']], gloss: false, shrink: false, alpha: 1 - st.e });
    if (!L) return;
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + s.ph, x = s.cx + Math.cos(a) * L.r * 0.85, y = s.cy + Math.sin(a) * L.r * 0.73, up = sm(st.g * 1.4 - 0.4 - h01(s.id, i) * 0.3) * (1 - st.e), rr = (4 + 3 * h01(s.id, i + 12)) * up;
      if (rr < 0.5) continue; ctx.globalAlpha = 1; ctx.fillStyle = '#F4EBDA'; ctx.fillRect(x - rr * 0.25, y - rr * 0.2, rr * 0.5, rr * 0.9); ctx.beginPath(); ctx.arc(x, y - rr * 0.2, rr, Math.PI, 0); ctx.closePath(); ctx.fillStyle = i % 3 ? '#C455E8' : '#FF5FA2'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#3B1450'; ctx.stroke(); }
  },
  spillTop_spores(ctx, s, st, T) {
    const r = s.R * st.g, k = st.g * (1 - st.e); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 16; i++) { const ph = (T * 0.25 + h01(s.id, i)) % 1, x = s.cx + (h01(s.id, i + 20) - 0.5) * r * 1.6 + Math.sin(T + i) * 6, y = s.cy + (h01(s.id, i + 40) - 0.5) * r - ph * 60;
      ctx.beginPath(); ctx.arc(x, y, 1.8, 0, TAU); ctx.fillStyle = `rgba(220,170,255,${(0.8 * k * Math.sin(Math.PI * ph)).toFixed(3)})`; ctx.fill(); }
  },
  // the Sky Kingdom: a bank of cloud rolls in low over the ground and drifts off
  spill_fog(ctx, s, st, T) {
    if (st.gone) return;
    const r = s.R * st.g, k = st.g * (1 - st.e);
    ctx.save(); ctx.translate(4, 6);
    for (let i = 0; i < 8; i++) { const a = h01(s.id, i) * TAU, d = r * 0.6 * Math.sqrt(h01(s.id, i + 8)), x = s.cx + Math.cos(a) * d, y = s.cy + Math.sin(a) * d * 0.7, rr = r * (0.35 + 0.2 * h01(s.id, i + 16));
      ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fillStyle = `rgba(60,90,140,${(0.12 * k).toFixed(3)})`; ctx.fill(); }
    ctx.restore();
  },
  spillTop_fog(ctx, s, st, T) {
    // the cloud itself, half see-through so the troops still show through it
    const r = s.R * st.g, k = st.g * (1 - st.e), dx = st.age * 4;
    for (let i = 0; i < 8; i++) { const a = h01(s.id, i) * TAU, d = r * 0.6 * Math.sqrt(h01(s.id, i + 8)), x = s.cx + Math.cos(a) * d + dx, y = s.cy + Math.sin(a) * d * 0.7 - 6, rr = r * (0.35 + 0.2 * h01(s.id, i + 16));
      const g = ctx.createRadialGradient(x - rr * 0.3, y - rr * 0.35, rr * 0.1, x, y, rr); g.addColorStop(0, `rgba(255,255,255,${(0.6 * k).toFixed(3)})`); g.addColorStop(0.7, `rgba(240,246,255,${(0.42 * k).toFixed(3)})`); g.addColorStop(1, 'rgba(220,232,250,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2); }
  },
  // the Crystal Caverns: crystals grow up out of the ground, glowing, then crumble
  spill_crystals(ctx, s, st, T) {
    if (st.gone) { this.spillMark(ctx, s, st, 'rgba(120,90,200,A)', 0.2); return; }
    const L = this.spillLiquid(ctx, s, st, T, { stops: [[0, 'rgba(160,140,255,0.35)'], [1, 'rgba(90,60,200,0.1)']], gloss: false, shrink: false, alpha: 1 - st.e });
    if (!L) return;
    const n = 11;
    for (let i = 0; i < n; i++) {
      const a = h01(s.id, i) * TAU, d = Math.sqrt(h01(s.id, i + n)) * L.r * 0.8, x = s.cx + Math.cos(a) * d, y = s.cy + Math.sin(a) * d * 0.86;
      const up = sm(st.g * 1.6 - 0.6 * (d / (s.R || 1))) * (1 - sm(st.e * 1.3)), hh = (16 + 22 * h01(s.id, i + 2 * n)) * up, w = 5 + 4 * h01(s.id, i + 3 * n), tilt = (h01(s.id, i + 4 * n) - 0.5) * 0.5;
      if (hh < 1) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(tilt);
      ctx.beginPath(); ctx.moveTo(-w, 0); ctx.lineTo(-w * 0.7, -hh * 0.8); ctx.lineTo(0, -hh); ctx.lineTo(w * 0.7, -hh * 0.8); ctx.lineTo(w, 0); ctx.closePath();
      const g = ctx.createLinearGradient(-w, 0, w, 0); g.addColorStop(0, '#E8DDFF'); g.addColorStop(0.5, '#A58BFF'); g.addColorStop(1, '#5B3FC4'); ctx.fillStyle = g; ctx.fill();
      ctx.lineWidth = 1.4; ctx.strokeStyle = '#2A1A5E'; ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -hh); ctx.lineTo(0, 0); ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }
  },
  spillTop_crystals(ctx, s, st, T) {
    const r = s.R * st.g, k = st.g * (1 - st.e); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(s.cx, s.cy, 0, s.cx, s.cy, r); g.addColorStop(0, `rgba(170,140,255,${(0.18 * k * (0.8 + 0.2 * Math.sin(T * 3))).toFixed(3)})`); g.addColorStop(1, 'rgba(170,140,255,0)'); ctx.fillStyle = g; ctx.fillRect(s.cx - r, s.cy - r, 2 * r, 2 * r);
  },
  // Blossom Valley: a gust brings down a carpet of petals, then blows them away
  spill_petals(ctx, s, st, T) {
    if (st.gone) return;
    const r = s.R * st.g, k = 1 - st.e;
    this.spillSpecks(ctx, s, r, 40, (x, y, i) => { const blow = st.e * 60 * h01(s.id, i + 100); ctx.globalAlpha = k * (0.6 + 0.4 * h01(s.id, i + 7)); ctx.save(); ctx.translate(x + blow, y - blow * 0.3); ctx.rotate(h01(s.id, i) * TAU + st.e * 4); ctx.beginPath(); ctx.ellipse(0, 0, 5, 3, 0, 0, TAU); ctx.fillStyle = i % 3 ? '#FFC1D9' : '#FF8FB8'; ctx.fill(); ctx.restore(); });
  },
  spillTop_petals(ctx, s, st, T) {
    const r = s.R, k = clamp(1.4 - st.age / 3, 0, 1) + st.e * (1 - st.e) * 2; if (k <= 0) return;
    for (let i = 0; i < 14; i++) { const ph = (T * 0.35 + h01(s.id, i)) % 1, x = s.cx + (h01(s.id, i + 30) - 0.5) * r * 1.6 + ph * 50, y = s.cy - 60 + ph * 70 + Math.sin(T * 2 + i) * 8;
      ctx.globalAlpha = Math.min(1, k) * Math.sin(Math.PI * ph); ctx.save(); ctx.translate(x, y); ctx.rotate(T * 2 + i); ctx.beginPath(); ctx.ellipse(0, 0, 5, 2.6, 0, 0, TAU); ctx.fillStyle = '#FFB3CF'; ctx.fill(); ctx.restore(); }
  },
};
Object.assign(TD.prototype, SPILLS);
module.exports = { SPILL };
