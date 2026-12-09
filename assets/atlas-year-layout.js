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
  HEAD: 28, PAD: 16, GAP_X: 16, GAP_Y: 12, ROOT_GAP: 24, BAND_GAP: 40, LINE_W: 10, LINE_X: 8, STEP: 14, MAX_STEPS: 6, UNDATED_GAP: 60, REGION_PAD: 8, REGION_BAND: 10, LATE_ROOM: 6, STRIP: 6, ROUTE_M: 8, ROUTE_BEND: 40, ROUTE_REACH: 700, ROUTE_MAX: 400000 };
const LANES = ["left", "center", "right"];
const ROUTE_MEMO = new Map();   // grouping connector routes found earlier (member|grouping -> end boxes + polyline)

// ---- default opening view (Zach 2026-12-03: no coalition or grouping starts collapsed) ----
// Open = every coalition / ideological grouping (layer coalition or alignment) that has children, plus every tree ancestor of
// one. graph.json carries the list as layout.default_expanded (made by mac/atlas_layout.py compact_expanded); without it the
// same rule is computed here. Repeated-unit boxes (state affiliates, caucuses) stay closed unless they are, or hold, a grouping.
export function defaultExpanded(G, kidsT) {
  if (G.layout && Array.isArray(G.layout.default_expanded) && G.layout.default_expanded.length) return new Set(G.layout.default_expanded);
  const by = new Map(G.nodes.map(n => [n.id, n]));
  const out = new Set(), g = new Set((G.groupings || []).map(x => x.id));
  for (const n of G.nodes) if (n.layer === "coalition" || n.layer === "alignment") g.add(n.id);
  for (const id of g) {
    if ((kidsT.get(id) || []).length) out.add(id);
    for (let q = by.get(id) && by.get(id).tp, seen = 0; q && seen < 50; q = by.get(q) && by.get(q).tp, seen++) out.add(q);
  }
  return out;
}

// ---- orthogonal union of rectangles -> polygons ----
// rects: [{x, y, w, h}]. Returns [{outer: [[x,y],...], holes: [[[x,y],...], ...]}]: axis-aligned vertex lists, closed implicitly,
// outer rings clockwise on screen (y down), holes counter-clockwise, collinear vertices removed.
export function orthUnion(rects) {
  const R = rects.filter(r => r.w > 0 && r.h > 0).map(r => [r.x, r.y, r.x + r.w, r.y + r.h]);
  if (!R.length) return [];
  const xs = [...new Set(R.flatMap(r => [r[0], r[2]]))].sort((a, b) => a - b), ys = [...new Set(R.flatMap(r => [r[1], r[3]]))].sort((a, b) => a - b);
  const xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i])), NX = xs.length - 1, NY = ys.length - 1;
  const fill = new Uint8Array(NX * NY);
  for (const r of R) { const a = xi.get(r[0]), b = xi.get(r[2]), c = yi.get(r[1]), d = yi.get(r[3]); for (let j = c; j < d; j++) fill.fill(1, j * NX + a, j * NX + b); }
  const on = (i, j) => i >= 0 && j >= 0 && i < NX && j < NY && fill[j * NX + i] === 1;
  // directed boundary edges, interior on the right of travel (top: east, right: south, bottom: west, left: north)
  const out = new Map(), V = (i, j) => j * (NX + 1) + i, add = (a, b) => { if (!out.has(a)) out.set(a, []); out.get(a).push(b); };
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { if (!on(i, j)) continue;
    if (!on(i, j - 1)) add(V(i, j), V(i + 1, j)); if (!on(i + 1, j)) add(V(i + 1, j), V(i + 1, j + 1));
    if (!on(i, j + 1)) add(V(i + 1, j + 1), V(i, j + 1)); if (!on(i - 1, j)) add(V(i, j + 1), V(i, j)); }
  const xy = v => [xs[v % (NX + 1)], ys[Math.floor(v / (NX + 1))]], rings = [];
  const turn = (a, b, c) => { const [ax, ay] = xy(a), [bx, by_] = xy(b), [cx, cy] = xy(c); return (bx - ax) * (cy - by_) - (by_ - ay) * (cx - bx); };   // >0: right turn on screen
  for (const [start] of out) {
    while (out.get(start) && out.get(start).length) {
      const ring = [start]; let prev = start, cur = out.get(start).pop();
      while (cur !== start) {
        ring.push(cur); const nx = out.get(cur);
        let k = 0; if (nx.length > 1) { let best = -Infinity; nx.forEach((c, q) => { const t = turn(prev, cur, c); if (t > best) { best = t; k = q; } }); }
        const nxt = nx.splice(k, 1)[0]; prev = cur; cur = nxt;
      }
      rings.push(ring.map(xy));
    }
  }
  const simp = ring => { const o = []; const n = ring.length;
    for (let i = 0; i < n; i++) { const a = ring[(i + n - 1) % n], b = ring[i], c = ring[(i + 1) % n];
      if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) continue; o.push(b); } return o; };
  const area = ring => { let t = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; t += a[0] * b[1] - b[0] * a[1]; } return t / 2; };
  const inside = (pt, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j];
    if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const polys = [], holes = [];
  for (const r of rings.map(simp)) { if (r.length < 4) continue; (area(r) > 0 ? polys.push({ outer: r, holes: [] }) : holes.push(r)); }
  for (const h of holes) { let tl = h[0]; for (const p of h) if (p[0] < tl[0] || (p[0] === tl[0] && p[1] < tl[1])) tl = p;
    const pt = [tl[0] - 0.01, tl[1] - 0.01]; const host = polys.filter(p => inside(pt, p.outer)).sort((a, b) => Math.abs(area(a.outer)) - Math.abs(area(b.outer)))[0];
    if (host) host.holes.push(h); }
  return polys;
}

// Outline fields of a region from its orthogonal union: `outline` = one list of [x,y] vertices (world coordinates, orthogonal, in order,
// closed implicitly, no holes) when the region is one piece, else a list of such lists; `outlines` is always the list of lists;
// `outline_holes` lists holes that were filled in (informational); `polygons` keeps the full {outer, holes} form.
export function outlineFields(polys) {
  const outlines = polys.map(p => p.outer);
  return { outline: outlines.length === 1 ? outlines[0] : outlines, outlines, outline_holes: polys.flatMap(p => p.holes), polygons: polys };
}

export function yearLayout(G, V, expanded, kidsT, _o = {}) {   // _o.noPref: tree-parent placement only (before/after measurements)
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
  // sh: how far below its start year this box's top is drawn (a wing that starts inside its parent's header is pushed under the header), so its own
  // wings are placed against where the box really is and each one's top is still its start year
  function unit(id, sh = 0) {
    const ck = sh ? id + "|" + sh : id;
    if (U.has(ck)) return U.get(ck);
    const yr = year(id), top = yr == null ? 0 : Y(yr) + sh;
    const inner = expanded.has(id) ? nestKids(id).filter(k => { const ky = year(k);
      return ky == null || yr == null || ky >= yr; }) : [];          // early-start members stay outside (drawn by the lane)
    let w, h, kids = [], rects = [];
    if (isCard(id)) { w = YL.CARD_W; h = YL.CARD_H; }
    else if (!inner.length) { w = YL.BOX_W; h = YL.BOX_H; }
    else {
      const items = inner.map(k => { const ky = year(k), ksh = ky == null ? 0 : Math.max(0, YL.HEAD - (Y(ky) - top)); return { id: k, u: unit(k, ksh), ky, ksh }; })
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
        kids.push({ id: it.id, x, y: yy, dl, sh: it.ksh });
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
    U.set(ck, u); return u;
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

  // wanted box-centre interval of a member: the x-range shared by the boxes of its groupings (same band); when they share none, the
  // point nearest to all of them (smallest summed distance). `via === "through"` entries count too: the outer grouping is one of its groupings.
  const gmem = new Map();
  for (const g of (G.groupings || [])) for (const [m, via] of (g.members || [])) { if (m === g.id) continue; if (!gmem.has(m)) gmem.set(m, []); gmem.get(m).push(g.id); }
  function wantedFor(m) {
    const bm = by.get(m), iv = (gmem.get(m) || []).filter(g => by.get(g) && by.get(g).band === bm.band && BOX.has(g)).map(g => { const b = BOX.get(g); return [b.x0, b.x0 + b.w]; });
    if (!iv.length) return null;
    const lo = Math.max(...iv.map(q => q[0])), hi = Math.min(...iv.map(q => q[1]));
    if (lo <= hi) return [lo, hi];
    const cost = x => iv.reduce((s, q) => s + (x < q[0] ? q[0] - x : x > q[1] ? x - q[1] : 0), 0);
    let best = null; for (const x of iv.flat()) if (best == null || cost(x) < cost(best)) best = x;
    return [best, best];
  }
  // like firstFit, but the free column whose box centre is nearest the wanted interval (member of several groupings: where they overlap)
  function fitNear(rects, x0, yy, placed, gap, want) {
    const w = rects[0].x2 - rects[0].x1, cs = new Set([x0, Math.max(x0, want[0] - w / 2), Math.max(x0, want[1] - w / 2)]);
    for (const p of placed) { cs.add(p.x2 + gap); cs.add(Math.max(x0, p.x1 - gap - w)); }
    const dist = x => { const c = x + w / 2; return c < want[0] ? want[0] - c : c > want[1] ? c - want[1] : 0; };
    const free = x => !rects.some(r => placed.some(p => ov({ x1: r.x1 + x, y1: r.y1 + yy, x2: r.x2 + x, y2: r.y2 + yy }, p, gap - 0.01)));
    for (const x of [...cs].sort((a, b) => dist(a) - dist(b) || a - b)) if (free(x)) return x;
    return firstFit(rects, x0, yy, placed, gap);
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
  function put(id, ax, ay, parentBox, dl = 0, sh = 0) {
    const u = unit(id, sh);
    BOX.set(id, { x0: ax, yt: ay, w: u.w, h: u.h }); P.set(id, { x: ax + u.w / 2, y: ay + u.h / 2 });
    const ey = year(id) == null ? null : endY(id);   // absolute end: a box drawn late keeps its real end year
    if (u.line && ey != null && ey > ay + u.h + 4) lifelines.push({ id, x: ax + u.line.x + dl, y0: ay + u.h, y1: ey, guessed: by.get(id).end_year == null && !!(by.get(id).hist || by.get(id).defunct), crossings: [], _p: parentBox });
    for (const k of u.kids) put(k.id, ax + k.x, ay + k.y, BOX.get(id), k.dl || 0, k.sh || 0);
  }
  for (const b of LANES) {
    const ids = roots.filter(id => (LANES.includes(by.get(id).band) ? by.get(id).band : "right") === b);
    if (!ids.length) continue;
    bandsUsed.push(b); X0[b] = x;
    const dated = ids.filter(id => year(id) != null).sort((p, q) => year(p) - year(q) || (by.get(p).ox || 0) - (by.get(q).ox || 0));
    undated.push(...ids.filter(id => year(id) == null).map(id => [b, id]));
    const placed = []; let right = x + YL.BOX_W;
    // Zach t1114s5711: a member of several groupings, or one that joins through a sub-group, is placed beside the boxes of its groupings
    // (where they overlap). So the groupings' boxes go first: members wait until the root holding each of their groupings' boxes is placed.
    const rootOf = g => { let q = g; for (let k = 0; k < 60 && q; k++) { if (roots.includes(q) || !by.get(q).nest) return q; q = by.get(q).nest; } return q; };
    const wantG = id => _o.noPref ? [] : (gmem.get(id) || []).filter(g => by.get(g) && by.get(g).band === by.get(id).band && V.has(g));
    const later = dated.filter(id => wantG(id).length), pending = new Set(later);
    const order = dated.filter(id => !pending.has(id));
    const placeRoot = id => {
      const u = unit(id), yy = Y(year(id));
      const w = wantG(id).length ? wantedFor(id) : null;
      const ax = w ? fitNear(u.rects, x + YL.PAD, yy, placed, YL.ROOT_GAP, w) : firstFit(u.rects, x + YL.PAD, yy, placed, YL.ROOT_GAP);
      for (const r of u.rects) placed.push({ x1: r.x1 + ax, y1: r.y1 + yy, x2: r.x2 + ax, y2: r.y2 + yy });
      put(id, ax, yy, null);
      right = Math.max(right, ax + u.w); maxY = Math.max(maxY, yy + u.h);
    };
    for (const id of order) placeRoot(id);
    while (pending.size) {
      let ready = later.filter(id => pending.has(id) && wantG(id).every(g => { const r = rootOf(g); return r === id || !pending.has(r); }));
      if (!ready.length) ready = [later.find(id => pending.has(id))];   // a cycle: place the oldest
      for (const id of ready) { placeRoot(id); pending.delete(id); }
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
  const RP = YL.REGION_PAD, BAND = YL.REGION_BAND, SH = YL.STRIP, RM = YL.ROUTE_M;
  const lifeOf = new Map(lifelines.map(l => [l.id, l]));
  const chainC = new Map();
  const chain = id => { if (chainC.has(id)) return chainC.get(id); const o = new Set([id]);
    for (let q = by.get(id) && by.get(id).nest; q && !o.has(q); q = by.get(q) && by.get(q).nest) o.add(q); chainC.set(id, o); return o; };
  const BOXES = [...BOX.entries()];
  const OVR = new Map();   // the stub that stands for a member's box inside a grouping it joined late (see the early-start rule below)
  // an orthogonal route (horizontal and vertical segments only) from the member's pad to the core's pad that stays clear of every
  // box that is not the member, the core or one of their containers; found on the grid of box edges (+ RM) near the two pads
  function routeOrth(m, gid, RM) {
    const bm = OVR.get(m) || BOX.get(m), bg = BOX.get(gid), ca = chain(m), cb = chain(gid);
    const padOf = b => ({ x1: b.x0 - RP, y1: b.yt - RP, x2: b.x0 + b.w + RP, y2: b.yt + b.h + RP });
    const pm = padOf(bm), pg = padOf(bg);
    const ports = (p, b) => { const my = b.yt + Math.min(b.h, YL.BOX_H) / 2, mx = (p.x1 + p.x2) / 2;
      return [{ x: p.x2, y: my, d: 0 }, { x: p.x1, y: my, d: 1 }, { x: mx, y: p.y2, d: 2 }, { x: mx, y: p.y1, d: 3 }]; };
    const SP = ports(pm, bm), TP = ports(pg, bg);
    const obst = []; for (const [j, q] of BOXES) { if (ca.has(j) || cb.has(j)) continue; const cj = chain(j); if (cj.has(m) || cj.has(gid)) continue;
      obst.push([q.x0 - RM, q.yt - RM, q.x0 + q.w + RM, q.yt + q.h + RM]); }
    for (const reach of [YL.ROUTE_REACH, 4 * YL.ROUTE_REACH]) {
      const cx1 = Math.min(pm.x1, pg.x1) - reach, cx2 = Math.max(pm.x2, pg.x2) + reach, cy1 = Math.min(pm.y1, pg.y1) - reach, cy2 = Math.max(pm.y2, pg.y2) + reach;
      const ob = obst.filter(r => r[0] < cx2 && r[2] > cx1 && r[1] < cy2 && r[3] > cy1);
      const xv = new Set([cx1, cx2, ...SP.map(p => p.x), ...TP.map(p => p.x)]), yv = new Set([cy1, cy2, ...SP.map(p => p.y), ...TP.map(p => p.y)]);
      for (const r of ob) { xv.add(r[0]); xv.add(r[2]); yv.add(r[1]); yv.add(r[3]); }
      const xs = [...xv].filter(v => v >= cx1 && v <= cx2).sort((a, b) => a - b), ys = [...yv].filter(v => v >= cy1 && v <= cy2).sort((a, b) => a - b);
      const nx = xs.length, ny = ys.length, xi = new Map(xs.map((v, i) => [v, i])), yi = new Map(ys.map((v, i) => [v, i]));
      const lb = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < v) lo = mid + 1; else hi = mid; } return lo; };
      const hb = new Uint8Array(nx * ny), vb = new Uint8Array(nx * ny), blockedPt = new Uint8Array(nx * ny);
      for (const r of ob) { const ia = r[0] < xs[0] ? -1 : lb(xs, r[0]), ib = lb(xs, r[2]), ja = r[1] < ys[0] ? -1 : lb(ys, r[1]), jb = lb(ys, r[3]);   // -1: starts before the corridor
        for (let j = ja + 1; j < jb && j < ny; j++) { for (let i = Math.max(ia, 0); i < ib && i < nx; i++) hb[j * nx + i] = 1; for (let i = ia + 1; i < ib && i < nx; i++) blockedPt[j * nx + i] = 1; }
        for (let i = ia + 1; i < ib && i < nx; i++) for (let j = Math.max(ja, 0); j < jb && j < ny; j++) vb[j * nx + i] = 1; }
      const DX = [1, -1, 0, 0], DY = [0, 0, 1, -1], N = nx * ny * 4, g = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
      const goal = new Map(); for (const p of TP) { const i = xi.get(p.x), j = yi.get(p.y); if (!blockedPt[j * nx + i]) goal.set(j * nx + i, p); }
      const hcost = (i, j) => { let m = Infinity; for (const p of TP) m = Math.min(m, Math.abs(xs[i] - p.x) + Math.abs(ys[j] - p.y)); return m; };   // A*: distance to the nearest goal port
      let hf = [], hs = [];
      const push = (f, st) => { let i = hf.length; hf.push(f); hs.push(st); while (i > 0) { const q = (i - 1) >> 1; if (hf[q] <= f) break; hf[i] = hf[q]; hs[i] = hs[q]; i = q; } hf[i] = f; hs[i] = st; };
      const pop = () => { const st = hs[0], lf = hf.pop(), ls = hs.pop(), n = hf.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hf[c + 1] < hf[c]) c++; if (hf[c] >= lf) break; hf[i] = hf[c]; hs[i] = hs[c]; i = c; } hf[i] = lf; hs[i] = ls; } return st; };
      for (const p of SP) { const i = xi.get(p.x), j = yi.get(p.y); if (blockedPt[j * nx + i]) continue; const st = (j * nx + i) * 4 + p.d; if (g[st] > 0) { g[st] = 0; push(hcost(i, j), st); } }
      let found = -1, steps = 0;
      while (hf.length && steps++ < YL.ROUTE_MAX) {
        const st = pop(); if (done[st]) continue; done[st] = 1;
        const k = st >> 2, d = st & 3, i = k % nx, j = (k - i) / nx;
        if (goal.has(k)) { found = st; break; }
        for (let nd = 0; nd < 4; nd++) {
          if (nd === (d ^ 1)) continue;
          const ni = i + DX[nd], nj = j + DY[nd]; if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
          const blocked = nd === 0 ? hb[j * nx + i] : nd === 1 ? hb[j * nx + ni] : nd === 2 ? vb[j * nx + i] : vb[nj * nx + i];
          if (blocked || blockedPt[nj * nx + ni]) continue;
          const len = Math.abs(xs[ni] - xs[i]) + Math.abs(ys[nj] - ys[j]), ng = g[st] + len + (nd === d ? 0 : YL.ROUTE_BEND), ns = (nj * nx + ni) * 4 + nd;
          if (ng < g[ns]) { g[ns] = ng; prev[ns] = st; push(ng + hcost(ni, nj), ns); }
        }
      }
      if (found < 0) continue;
      const pts = []; for (let st = found; st >= 0; st = prev[st]) { const k = st >> 2; pts.push({ x: xs[k % nx], y: ys[Math.floor(k / nx)] }); }
      pts.reverse(); const o = [pts[0]];
      for (let q = 1; q < pts.length - 1; q++) { const a = o[o.length - 1], b = pts[q], c = pts[q + 1]; if ((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)) continue; o.push(b); }
      if (pts.length > 1) o.push(pts[pts.length - 1]);
      return o;
    }
    return null;
  }
  const routeClear = (pts, m, gid) => { const ca = chain(m), cb = chain(gid);
    for (const [j, q] of BOXES) { if (ca.has(j) || cb.has(j)) continue; const cj = chain(j); if (cj.has(m) || cj.has(gid)) continue;
      for (let k = 0; k + 1 < pts.length; k++) { const a = pts[k], b = pts[k + 1];
        if (Math.max(a.x, b.x) > q.x0 + 1 && Math.min(a.x, b.x) < q.x0 + q.w - 1 && Math.max(a.y, b.y) > q.yt + 1 && Math.min(a.y, b.y) < q.yt + q.h - 1) return false; } }
    return true; };
  const segRects = (pts, member) => { const out = []; for (let q = 0; q + 1 < pts.length; q++) { const a = pts[q], b = pts[q + 1];
    out.push({ x: Math.min(a.x, b.x) - BAND / 2, y: Math.min(a.y, b.y) - BAND / 2, w: Math.abs(a.x - b.x) + BAND, h: Math.abs(a.y - b.y) + BAND, kind: "connector", member }); } return out; };
  const touch = (a, b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
  for (const g of (G.groupings || [])) {
    OVR.clear();
    const core = BOX.get(g.id), rects = [];
    const gn = by.get(g.id) || {}, gEnd = gn.end_year != null ? Y(Math.min(gn.end_year, now)) : null;   // a real end date closes the membership span
    if (core) rects.push({ x: core.x0 - RP, y: core.yt - RP, w: core.w + 2 * RP, h: core.h + 2 * RP, kind: "core" });
    const inCore = b => core && b.x0 >= core.x0 - 0.5 && b.yt >= core.yt - 0.5 && b.x0 + b.w <= core.x0 + core.w + 0.5 && b.yt + b.h <= core.yt + core.h + 0.5;
    const mem = [], blocked = [], unrouted = [], routes = [], memberRects = new Map(), spans = [], strips = [];
    // the grouping's own lifeline stays inside its region, and so does every member's for the whole membership span
    // Zach t1114s5711: a member that began before its grouping counts as inside only from the grouping's start (its strip, tick and span begin at the core's top)
    const strip = (id, via) => { const lf = lifeOf.get(id); if (!lf) return false; const y1 = id === g.id || gEnd == null ? lf.y1 : Math.min(lf.y1, gEnd);
      const top = id !== g.id && core ? Math.max(lf.y0, core.yt) : lf.y0;
      if (y1 <= top) return false;
      const r = { x: lf.x - SH, y: top - 1, w: 2 * SH, h: y1 - top + 1 + (y1 === lf.y1 ? 2 : 0), kind: "lifeline", member: id }; strips.push(r); (memberRects.get(id) || (memberRects.set(id, []), memberRects.get(id))).push(r);
      spans.push({ faction: id, region: g.id, via: via || "self", y0: Math.max(BOX.get(id).yt, top), y1 }); return true; };
    strip(g.id);
    const tgt = new Map();   // a transitive member ([id, "through", parent]) is joined to that parent's pad, not to the core
    const covered = b => rects.some(r => b.x0 >= r.x - 0.5 && b.yt >= r.y - 0.5 && b.x0 + b.w <= r.x + r.w + 0.5 && b.yt + b.h <= r.y + r.h + 0.5);
    for (const [m, via, thru] of (g.members || [])) {
      const b = BOX.get(m); if (!b) continue;
      let early = false;
      if (m !== g.id && gEnd != null && b.yt >= gEnd) continue;   // began after the grouping ended (a late wing of a member, e.g. Heritage Action in the New Right): never inside it
      if (m !== g.id) { early = !!core && b.yt < core.yt - 0.5; const lm = lifeOf.get(m); if (early && lm && lm.y1 <= core.yt) continue;   // ended before the grouping began: never inside
        strip(m, via === "through" ? "parent" : via); }
      if (inCore(b)) continue;
      if (via === "through") { if (covered(b)) continue; if (thru && thru !== g.id && BOX.get(thru)) tgt.set(m, thru); }
      mem.push(m);
      // an early member's box stays outside (above); a stub at the core's top, on its line, stands in for it so the line is joined to the grouping
      if (early) { const lf = lifeOf.get(m); OVR.set(m, { x0: lf.x - 4, w: 8, yt: core.yt, h: Math.max(8, Math.min(YL.BOX_H, lf.y1 - core.yt)) }); }
      const sb = OVR.get(m) || b;
      const pad = { x: sb.x0 - RP, y: sb.yt - RP, w: sb.w + 2 * RP, h: sb.h + 2 * RP, kind: "member", member: m, via };
      rects.push(pad); (memberRects.get(m) || (memberRects.set(m, []), memberRects.get(m))).push(pad);
    }
    // connect every member pad that is not already touching the core's piece: a straight band at a free height (side by side),
    // else an orthogonal route around the boxes in the way
    if (core) {
      const all = () => rects.concat(strips), comp = new Set([rects[0]]); let grew = true;
      while (grew) { grew = false; for (const r of all()) if (!comp.has(r) && [...comp].some(c => touch(r, c))) { comp.add(r); grew = true; } }
      for (const m of mem) {
        const b = OVR.get(m) || BOX.get(m), pads = memberRects.get(m) || [], tid = tgt.get(m) || g.id, tb = tgt.has(m) ? BOX.get(tid) : core;
        if (pads.some(r => comp.has(r))) continue;
        let added = null, pts = null, how = "band";
        if (!(b.x0 <= tb.x0 + tb.w && b.x0 + b.w >= tb.x0)) {
          const right = b.x0 > tb.x0 + tb.w;
          const bx1 = right ? tb.x0 + tb.w + RP : b.x0 + b.w + RP, bx2 = right ? b.x0 - RP : tb.x0 - RP;
          const ca = chain(m), cb = chain(tid);
          const clear = y => { for (const [j, q] of BOXES) { if (ca.has(j) || cb.has(j)) continue;
            if (q.x0 < bx2 && q.x0 + q.w > bx1 && q.yt < y + BAND && q.yt + q.h > y) { const cj = chain(j); if (cj.has(m) || cj.has(tid)) continue; return false; } } return true; };
          const mid = b.yt + Math.min(b.h, YL.BOX_H) / 2 - BAND / 2; let yy = null;
          for (let k = 0; k < 40 && yy == null; k++) for (const c of [mid + k * 6, mid - k * 6]) { if (c >= b.yt - 2 && c + BAND <= b.yt + b.h + 2 && c >= tb.yt - RP + 1 && c + BAND <= tb.yt + tb.h + RP - 1 && clear(c))   // and inside the target pad's height, or the band would not touch it
             { yy = c; break; } }
          if (yy != null && bx2 > bx1) { pts = right ? [{ x: bx2, y: yy + BAND / 2 }, { x: bx1, y: yy + BAND / 2 }] : [{ x: bx1, y: yy + BAND / 2 }, { x: bx2, y: yy + BAND / 2 }]; added = [{ x: bx1 - 2, y: yy, w: bx2 - bx1 + 4, h: BAND, kind: "connector", member: m }]; }   // 2 px into each pad so the union merges them
        }
        if (!added) {
          how = "routed"; blocked.push(m);
          const ck = m + "|" + tid, sg = id => { const q = OVR.get(id) || BOX.get(id); return q.x0 + "," + q.yt + "," + q.w + "," + q.h; }, hit = ROUTE_MEMO.get(ck);
          // a route found for an earlier layout is reused while both boxes are where they were and it still crosses no unrelated box
          if (hit && hit.a === sg(m) && hit.b === sg(tid) && routeClear(hit.pts, m, tid)) pts = hit.pts;
          else { pts = null; for (const mg of [RM, 4, 1.5]) { pts = routeOrth(m, tid, mg); if (pts) break; } if (pts) ROUTE_MEMO.set(ck, { a: sg(m), b: sg(tid), pts }); }
          if (pts) added = segRects(pts, m); else unrouted.push(m);
        }
        if (added) { for (const r of added) { rects.push(r); } for (const r of added) comp.add(r);
          let grew2 = true; while (grew2) { grew2 = false; for (const r of all()) if (!comp.has(r) && [...comp].some(c => touch(r, c))) { comp.add(r); grew2 = true; } }
          routes.push({ member: m, kind: how, pts }); }
      }
    }
    if (!rects.length && !strips.length) continue;
    const every = rects.concat(strips);
    const xs = every.flatMap(r => [r.x, r.x + r.w]), ys = every.flatMap(r => [r.y, r.y + r.h]);
    const x1 = Math.min(...xs), y1 = Math.min(...ys);
    // region.rects = the whole shape (core, pads, connectors AND lifeline strips): a renderer that draws rects only still covers every member lifeline
    regions.push({ id: g.id, label: gn.label || g.id, col: g.col, start_year: year(g.id),
      x: x1, y: y1, w: Math.max(...xs) - x1, h: Math.max(...ys) - y1, rects: every, lifeline_strips: strips, ...outlineFields(orthUnion(every)), members_drawn: mem,
      connectors_blocked: blocked.map(m => { const rt = routes.find(q => q.member === m); return { member: m, kind: rt ? "routed" : "unrouted", polyline: rt ? rt.pts.map(q => [q.x, q.y]) : null }; }),
      connectors_blocked_ids: blocked, connectors_unrouted: unrouted, connector_routes: routes, spans });
  }
  // membership ticks: a lifeline enters its region where a membership span starts below the line's top and leaves where it ends
  // above the line's end (a real end date of the grouping); no other enter / exit ticks exist any more
  for (const r of regions) for (const sp of r.spans) { const lf = lifeOf.get(sp.faction); if (!lf) continue;
    (lf.spans || (lf.spans = [])).push({ region: sp.region, via: sp.via, y0: sp.y0, y1: sp.y1 });
    if (sp.y0 > lf.y0 + 0.5) lf.crossings.push({ kind: "enter", region: sp.region, y: sp.y0 });
    if (sp.y1 < lf.y1 - 0.5) lf.crossings.push({ kind: "exit", region: sp.region, y: sp.y1 }); }
  for (const lf of lifelines) { lf.crossings.sort((a, b) => a.y - b.y); if (!lf.spans) lf.spans = []; }
  const ticks = [];
  for (let yr = ds; yr <= now; yr += yr < YL.CUTOFF ? 10 : 5) ticks.push({ year: yr, y: Y(yr), kind: yr < YL.CUTOFF ? "decade" : "year", label: yr < YL.CUTOFF ? yr + "s" : String(yr) });
  const width = x, bottom = maxY + 40, cutoffY = Y(YL.CUTOFF);
  return { P, BOX, X0, caps, CAP: caps.right || 0, bandsUsed, rowY: [], histRowY: [], hasHist: true, histBottom: cutoffY,
    histWidth: width, liveTop: 0, cutoffY, bottom, width, ticks, undated_y0, cutoff: YL.CUTOFF, leftAxis: YL.AXIS,
    regions, lifelines, cards: [...V].filter(isCard), late: [...LATE], lateSet: LATE, ms: performance.now() - T0 };
}
