// Faction Atlas: year-based runtime layout (2026-12-02). Runs in the browser on every expand/collapse,
// so ANY combination of open and closed boxes is re-packed live (as the Nov 25 map's layout(V) did), but on a
// continuous year axis instead of generation rows:
//  - y is time: decades before 1950 (DECADE_H per decade), years after (YEAR_H per year); a box's top is its start year
//  - a visible box with tree children that is not open is a 140 x 56 card at its start year
//  - wings (nest === parent, open parent) sit inside the parent box at their own start year; a member that starts
//    BEFORE its parent (early-start rule) is not put inside: it is drawn outside, next to the parent
//  - every dated box has a lifeline from its bottom (8 px in from its left edge) to its end year (or today); exits
//    from a parent box are ticked
//  - boxes and lifelines are packed first-fit left to right inside each parent and inside each lane, so nothing
//    overlaps and closing a box leaves no hole
// Undated boxes take their tree parent's year (or, for a box with wings, its earliest wing); with neither they go
// in a "Start date not recorded" row at the bottom.
export const YL = { TOP: 52, AXIS: 64, YEAR_H: 40, DECADE_H: 96, CUTOFF: 1950, BOX_W: 140, BOX_H: 44, CARD_W: 140, CARD_H: 56,
  HEAD: 28, PAD: 16, GAP_X: 16, GAP_Y: 12, ROOT_GAP: 24, BAND_GAP: 40, LINE_W: 10, LINE_X: 8, STEP: 14, MAX_STEPS: 6, UNDATED_GAP: 60, REGION_PAD: 8, REGION_BAND: 10, LATE_ROOM: 6 };
const LANES = ["left", "center", "right"];

export function yearLayout(G, V, expanded, kidsT) {
  const T0 = performance.now();
  const by = new Map(G.nodes.map(n => [n.id, n]));
  const now = (G.layout && G.layout.now) || new Date().getFullYear();
  const sy = new Map();                                    // effective start year (null = undated row)
  const nestKids = id => (kidsT.get(id) || []).filter(k => V.has(k) && by.get(k).nest === id);
  function year(id, seen = new Set()) {
    if (sy.has(id)) return sy.get(id);
    if (seen.has(id)) return null; seen.add(id);
    const n = by.get(id); let y = n.start_year != null ? n.start_year : null;
    if (y == null) { const ys = (kidsT.get(id) || []).filter(k => by.get(k).nest === id).map(k => year(k, seen)).filter(v => v != null);
      if (ys.length) y = Math.min(...ys); }
    if (y == null && n.tp && by.has(n.tp)) y = year(n.tp, seen);
    sy.set(id, y); return y;
  }
  const years = G.nodes.map(n => n.start_year).filter(v => v != null);
  const ds = Math.floor(Math.min(...years, YL.CUTOFF) / 10) * 10;
  const Y = yr => YL.TOP + (yr < YL.CUTOFF ? (yr - ds) / 10 * YL.DECADE_H
    : (YL.CUTOFF - ds) / 10 * YL.DECADE_H + (yr - YL.CUTOFF) * YL.YEAR_H);
  const yNow = Y(now);
  const isCard = id => (kidsT.get(id) || []).length > 0 && !expanded.has(id);
  const endY = id => { const n = by.get(id); const e = n.end_year != null ? n.end_year : ((n.hist || n.defunct) ? null : now);
    return e == null ? null : Y(Math.min(e, now)); };
  const ov = (a, b, g) => a.x1 < b.x2 + g && b.x1 < a.x2 + g && a.y1 < b.y2 + g && b.y1 < a.y2 + g;

  // unit(id): size and footprint (box + lifelines, relative to the unit's top-left) of a box with its open wings
  const U = new Map(), LATE = new Set();
  function unit(id) {
    if (U.has(id)) return U.get(id);
    const yr = year(id), top = yr == null ? 0 : Y(yr);
    const inner = expanded.has(id) ? nestKids(id).filter(k => { const ky = year(k);
      return ky == null || yr == null || ky >= yr; }) : [];          // early-start members stay outside (drawn by the lane)
    let w, h, kids = [], rects = [];
    if (isCard(id)) { w = YL.CARD_W; h = YL.CARD_H; }
    else if (!inner.length) { w = YL.BOX_W; h = YL.BOX_H; }
    else {
      const items = inner.map(k => ({ id: k, u: unit(k), ky: year(k) }))
        .sort((a, b) => (a.ky ?? 1e9) - (b.ky ?? 1e9) || (by.get(a.id).ox || 0) - (by.get(b.id).ox || 0));
      const placed = []; let dy = YL.HEAD;
      // width cap (compact grid of about 1.8:1, as the Nov 25 map): a wing that does not fit beside its siblings at its
      // start year steps down until it does (its top is then below its start year: drawn as `late`)
      const area = items.reduce((a, it) => a + (it.u.w + YL.GAP_X) * (it.u.h + YL.GAP_Y), 0);
      const cap = YL.PAD + Math.max(...items.map(it => it.u.w), Math.sqrt(area * 1.8));
      for (const it of items) {
        const ry = it.ky == null ? null : Math.max(YL.HEAD, Y(it.ky) - top);
        let yy = ry == null ? dy : ry, x;
        const y0 = yy; let fit = false;
        // inside one family a lifeline may cross a sibling's box (same rule as the chart: related boxes), so siblings
        // only keep their boxes apart; lines still never cross another family's boxes (lane packing below)
        const bx = it.u.rects.filter(r => !r.own);   // box vs box and line vs line must not meet; a line may cross a sibling box
        for (let k = 0; k <= YL.MAX_STEPS; k++, yy += YL.STEP) { x = firstFit(bx, YL.PAD, yy, placed, YL.GAP_X, true); if (x + it.u.w <= cap + 0.5) { fit = true; break; } }
        if (!fit) { yy = y0; x = firstFit(bx, YL.PAD, yy, placed, YL.GAP_X, true); }   // never more than a few rows late: widen instead
        if (ry != null && yy > ry + 0.5) {
          LATE.add(it.id);
          x = firstFit(bx, YL.PAD, yy, placed, YL.GAP_X + YL.LATE_ROOM, true);   // room at the left edge: the stem does not run beside a sibling
        }
        // keep this wing's lifeline off any line already drawn in the family (slide it right inside its own box)
        let dl = 0;
        const own = it.u.rects.find(r => r.own);
        const lineFree = (xx, d) => !placed.some(p => !p.box && ov({ x1: own.x1 + xx + d, y1: own.y1 + yy, x2: own.x2 + xx + d, y2: own.y2 + yy }, p, 0));
        if (own) {
          while (!lineFree(x, dl) && own.x2 + dl + YL.LINE_W + 2 <= it.u.w - 4) dl += YL.LINE_W + 2;
          if (!lineFree(x, dl)) { dl = 0; x = firstFit(it.u.rects, YL.PAD, yy, placed, YL.GAP_X, true); }   // no free slot: move the box
        }
        for (const r of it.u.rects) placed.push({ x1: r.x1 + x + (r.own ? dl : 0), y1: r.y1 + yy, x2: r.x2 + x + (r.own ? dl : 0), y2: r.y2 + yy, box: !!r.box });
        kids.push({ id: it.id, x, y: yy, dl });
        dy = Math.max(dy, yy + it.u.h + YL.GAP_Y);
      }
      w = Math.max(YL.BOX_W, ...placed.filter(r => r.box).map(r => r.x2 + YL.PAD), ...placed.map(r => r.x2 + 4));
      h = Math.max(YL.BOX_H, ...placed.filter(r => r.box).map(r => r.y2 + YL.PAD));
      for (const r of placed) if (!r.box) rects.push({ x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2 });   // every wing line, inside the box and leaving it
    }
    rects.unshift({ x1: 0, y1: 0, x2: w, y2: h, box: true });
    let line = null;
    const ey = yr == null ? null : endY(id);
    if (ey != null && top + h < ey - 4) {
      // the line runs down the box's left side, so later boxes can step in just right of it (a compact staircase)
      let lx = YL.LINE_X;
      for (let k = 0; k < 40 && rects.some(r => !r.box && r.y2 > h && Math.abs((r.x1 + r.x2) / 2 - lx) < YL.LINE_W); k++) lx += YL.LINE_W + 2;
      line = { x: lx, y0: h, y1: ey - top };
      rects.push({ x1: lx - YL.LINE_W / 2, y1: h, x2: lx + YL.LINE_W / 2, y2: ey - top, own: true });
    }
    const u = { id, w, h, rects, kids, line, top };
    U.set(id, u); return u;
  }
  // family = true: only box/box and line/line pairs collide (inside one family a line may cross a sibling box)
  function firstFit(rects, x0, yy, placed, gap, family = false) {
    const cands = [x0, ...placed.map(p => p.x2 + gap)].filter(x => x >= x0).sort((a, b) => a - b);
    const hit = (r, p) => (!family || !!r.box === !!p.box) && ov(r, p, (r.box && p.box) || !family ? gap - 0.01 : 1);
    for (const x of cands) {
      if (!rects.some(r => placed.some(p => hit({ x1: r.x1 + x, y1: r.y1 + yy, x2: r.x2 + x, y2: r.y2 + yy, box: r.box }, p)))) return x;
    }
    return Math.max(x0, ...placed.map(p => p.x2 + gap));
  }

  // lanes: every visible box not drawn inside a parent is a lane unit
  const roots = [];
  for (const id of V) {
    const n = by.get(id), p = n.nest;
    const nested = p && V.has(p) && expanded.has(p) && by.get(p).nest !== id &&
      (year(id) == null || year(p) == null || year(id) >= year(p));
    if (!nested) roots.push(id);
  }
  const P = new Map(), BOX = new Map(), lifelines = [], X0 = {}, caps = {}, bandsUsed = [];
  let x = YL.AXIS, maxY = yNow, undated = [];
  function put(id, ax, ay, parentBox, dl = 0) {
    const u = unit(id);
    BOX.set(id, { x0: ax, yt: ay, w: u.w, h: u.h }); P.set(id, { x: ax + u.w / 2, y: ay + u.h / 2 });
    const ey = year(id) == null ? null : endY(id);   // absolute end: a box drawn late keeps its real end year
    if (u.line && ey != null && ey > ay + u.h + 4) lifelines.push({ id, x: ax + u.line.x + dl, y0: ay + u.h, y1: ey, guessed: by.get(id).end_year == null && !!(by.get(id).hist || by.get(id).defunct), crossings: [], _p: parentBox });
    for (const k of u.kids) put(k.id, ax + k.x, ay + k.y, BOX.get(id), k.dl || 0);
  }
  for (const b of LANES) {
    const ids = roots.filter(id => (LANES.includes(by.get(id).band) ? by.get(id).band : "right") === b);
    if (!ids.length) continue;
    bandsUsed.push(b); X0[b] = x;
    const dated = ids.filter(id => year(id) != null).sort((p, q) => year(p) - year(q) || (by.get(p).ox || 0) - (by.get(q).ox || 0));
    undated.push(...ids.filter(id => year(id) == null).map(id => [b, id]));
    const placed = []; let right = x + YL.BOX_W;
    for (const id of dated) {
      const u = unit(id), yy = Y(year(id));
      const ax = firstFit(u.rects, x + YL.PAD, yy, placed, YL.ROOT_GAP);
      for (const r of u.rects) placed.push({ x1: r.x1 + ax, y1: r.y1 + yy, x2: r.x2 + ax, y2: r.y2 + yy });
      put(id, ax, yy, null);
      right = Math.max(right, ax + u.w); maxY = Math.max(maxY, yy + u.h);
    }
    caps[b] = right - x; x = right + YL.PAD + YL.BAND_GAP;
  }
  // undated row: flowed per lane under today
  const undated_y0 = undated.length ? Math.max(maxY, yNow) + YL.UNDATED_GAP : null;
  if (undated.length) {
    for (const b of bandsUsed) {
      let ux = X0[b] + YL.PAD, uy = undated_y0, rowH = 0; const lim = X0[b] + Math.max(caps[b], 600);
      for (const [bb, id] of undated) { if (bb !== b) continue; const u = unit(id);
        if (ux + u.w > lim && ux > X0[b] + YL.PAD) { ux = X0[b] + YL.PAD; uy += rowH + YL.GAP_Y; rowH = 0; }
        put(id, ux, uy, null); ux += u.w + YL.GAP_X; rowH = Math.max(rowH, u.h); maxY = Math.max(maxY, uy + u.h);
        caps[b] = Math.max(caps[b], ux - X0[b]); }
    }
  }
  // exit ticks where a lifeline leaves the box it was drawn in
  for (const lf of lifelines) { const pb = lf._p; delete lf._p;
    if (pb && lf.y1 > pb.yt + pb.h && lf.y0 < pb.yt + pb.h) lf.crossings.push({ kind: "leave_box", region: "", y: pb.yt + pb.h }); }
  // coalitions and ideological groupings (G.groupings: id, col, members [[id, via]]): a light region made of the
  // grouping's own box (core), a pad around each visible member drawn outside it, and a thin connector from each member
  // to the core at the member's top. Regions may overlap (Venn-style). Each member's lifeline (and the grouping's own)
  // gets an enter / exit tick where it crosses its region's edge.
  const regions = [];
  const RP = YL.REGION_PAD, BAND = YL.REGION_BAND;
  for (const g of (G.groupings || [])) {
    const core = BOX.get(g.id), rects = [];
    if (core) rects.push({ x: core.x0 - RP, y: core.yt - RP, w: core.w + 2 * RP, h: core.h + 2 * RP, kind: "core" });
    const inCore = b => core && b.x0 >= core.x0 - 0.5 && b.yt >= core.yt - 0.5 && b.x0 + b.w <= core.x0 + core.w + 0.5 && b.yt + b.h <= core.yt + core.h + 0.5;
    const mem = [], blocked = [];
    for (const [m, via] of (g.members || [])) {
      const b = BOX.get(m); if (!b || inCore(b)) continue;
      mem.push(m);
      rects.push({ x: b.x0 - RP, y: b.yt - RP, w: b.w + 2 * RP, h: b.h + 2 * RP, kind: "member", member: m, via });
      if (core && !(b.x0 <= core.x0 + core.w && b.x0 + b.w >= core.x0)) {
        // connector band from the member to the core, at a height where it crosses no unrelated box (found by sliding
        // down the member's height); none is drawn when every height is blocked (the pads and the ticks still show it)
        const right = b.x0 > core.x0 + core.w;
        const bx1 = right ? core.x0 + core.w + RP : b.x0 + b.w + RP, bx2 = right ? b.x0 - RP : core.x0 - RP;
        const chain = id => { const o = new Set([id]); for (let q = by.get(id) && by.get(id).nest; q && !o.has(q); q = by.get(q) && by.get(q).nest) o.add(q); return o; };
        const ca = chain(m), cb = chain(g.id);
        const clear = y => { for (const [j, q] of BOX.entries()) { if (ca.has(j) || cb.has(j)) continue;
          if (q.x0 < bx2 && q.x0 + q.w > bx1 && q.yt < y + BAND && q.yt + q.h > y) { const cj = chain(j); if (cj.has(m) || cj.has(g.id)) continue; return false; } } return true; };
        const mid = b.yt + Math.min(b.h, YL.BOX_H) / 2 - BAND / 2;
        let yy = null;
        for (let k = 0; k < 40 && yy == null; k++) { for (const c of [mid + k * 6, mid - k * 6]) { if (c >= b.yt - 2 && c + BAND <= b.yt + b.h + 2 && clear(c)) { yy = c; break; } } }
        if (yy != null && bx2 > bx1) rects.push({ x: bx1, y: yy, w: bx2 - bx1, h: BAND, kind: "connector", member: m });
        else if (bx2 > bx1) blocked.push(m);
      }
    }
    if (!rects.length) continue;
    const xs = rects.flatMap(r => [r.x, r.x + r.w]), ys = rects.flatMap(r => [r.y, r.y + r.h]);
    const x1 = Math.min(...xs), y1 = Math.min(...ys);
    regions.push({ id: g.id, label: (by.get(g.id) || {}).label || g.id, col: g.col, start_year: year(g.id),
      x: x1, y: y1, w: Math.max(...xs) - x1, h: Math.max(...ys) - y1, rects, members_drawn: mem, connectors_blocked: blocked });
  }
  const regOf = new Map();   // faction -> regions it belongs to
  for (const g of (G.groupings || [])) for (const [m] of (g.members || [])) { if (!regOf.has(m)) regOf.set(m, []); regOf.get(m).push(g.id); }
  for (const r of regions) { if (!regOf.has(r.id)) regOf.set(r.id, []); regOf.get(r.id).push(r.id); }
  const rById = new Map(regions.map(r => [r.id, r]));
  for (const lf of lifelines) {
    for (const rid of (regOf.get(lf.id) || [])) {
      const r = rById.get(rid); if (!r) continue;
      // inside-intervals of the line's x in the region's rect union, clipped to the line
      const iv = r.rects.filter(q => lf.x > q.x && lf.x < q.x + q.w).map(q => [Math.max(q.y, lf.y0), Math.min(q.y + q.h, lf.y1)]).filter(a => a[1] > a[0]).sort((a, b) => a[0] - b[0]);
      const merged = []; for (const a of iv) { const l = merged[merged.length - 1]; if (l && a[0] <= l[1] + 0.5) l[1] = Math.max(l[1], a[1]); else merged.push([...a]); }
      for (const [a, b] of merged) {
        if (a > lf.y0 + 0.5) lf.crossings.push({ kind: "enter", region: rid, y: a });
        if (b < lf.y1 - 0.5) lf.crossings.push({ kind: "exit", region: rid, y: b });
      }
    }
    lf.crossings.sort((a, b) => a.y - b.y);
  }
  const ticks = [];
  for (let yr = ds; yr <= now; yr += yr < YL.CUTOFF ? 10 : 5) ticks.push({ year: yr, y: Y(yr), kind: yr < YL.CUTOFF ? "decade" : "year", label: yr < YL.CUTOFF ? yr + "s" : String(yr) });
  const width = x, bottom = maxY + 40, cutoffY = Y(YL.CUTOFF);
  return { P, BOX, X0, caps, CAP: caps.right || 0, bandsUsed, rowY: [], histRowY: [], hasHist: true, histBottom: cutoffY,
    histWidth: width, liveTop: 0, cutoffY, bottom, width, ticks, undated_y0, cutoff: YL.CUTOFF, leftAxis: YL.AXIS,
    regions, lifelines, cards: [...V].filter(isCard), late: [...LATE], lateSet: LATE, ms: performance.now() - T0 };
}
