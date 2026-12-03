// Faction Atlas map chrome — Ben overlay (2026-11-25).
// Theme-following toolbar, search, buttons, panel, legend and table styles
// live in atlas-map-ben.css. This script adds pinch zoom, double-tap zoom
// on empty canvas, and on-map +/- buttons, and makes post-1900 defunct
// factions visibly distinct from live ones.
//
// Why this lives here: Mac's atlas-map.js turns off Cytoscape panning so a
// drag on a faction box still pans, then treats a second finger as "cancel
// the drag". Combined with touch-action:none on the canvas, a pinch never
// zooms the map and the page cannot zoom either. Future Mac change: handle
// two-finger pinch in wireCy() instead of clearing the drag, and keep the
// node double-tap as "open or close this branch".

const STEP = 1.4;
const TAP_MS = 320;
const TAP_PX = 28;
let attached = false;

function clampZoom(cy, z) {
  return Math.max(cy.minZoom(), Math.min(cy.maxZoom(), z));
}

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function zoomTo(cy, level, renderedPosition) {
  const z = clampZoom(cy, level);
  if (reducedMotion()) cy.zoom({ level: z, renderedPosition });
  else cy.animate({ zoom: { level: z, renderedPosition }, duration: 180 });
}


function token(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function parseColor(c) {
  if (!c) return null;
  c = String(c).trim();
  if (c[0] === "#") {
    let h = c.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return null;
    const n = parseInt(h, 16);
    if (Number.isNaN(n)) return null;
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  const m = c.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)/i);
  if (!m) return null;
  return { r: +m[1], g: +m[2], b: +m[3] };
}

function rgbToHex({ r, g, b }) {
  const h = n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`;
}

function mix(a, b, t) {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
}

// Wash a branch colour toward the canvas and desaturate it so a defunct
// box stays in its column but no longer looks like a living faction.
function wash(hex) {
  const paper = parseColor(token("--map-canvas", "#FBF8F2")) || { r: 251, g: 248, b: 242 };
  const src = parseColor(hex) || parseColor(token("--map-defunct-fill", "#B9B3A8")) || { r: 185, g: 179, b: 168 };
  const faded = mix(src, paper, 0.58);
  const gray = (faded.r + faded.g + faded.b) / 3;
  return rgbToHex(mix(faded, { r: gray, g: gray, b: gray }, 0.42));
}

function inkFor(hex) {
  const c = parseColor(hex) || { r: 180, g: 180, b: 180 };
  const lum = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
  return lum < 0.45 ? token("--map-hist-ink", "#E9E4D8") : token("--text", "#1E2A2F");
}

function hatchUri(stroke) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><path d="M-2,2 l4,-4 M0,8 l8,-8 M6,10 l4,-4" stroke="${stroke}" stroke-width="1.3" opacity="0.45"/></svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

function borderW(cy, minModel, minPx, maxModel) {
  return () => {
    const z = Math.max(cy.zoom(), 0.05);
    return Math.min(maxModel, Math.max(minModel, minPx / z));
  };
}

function applyDefunctStyle(cy) {
  const sheet = cy.style();
  const border = token("--map-defunct-border", token("--retired-fg", "#3B3A35"));
  const hatch = hatchUri(border);
  const fillOf = ele => wash(ele.data("fill") || ele.data("col") || token("--map-defunct-fill", "#B9B3A8"));
  sheet
    .selector("node.fac.defunct")
    .style({
      "background-color": fillOf,
      "background-image": hatch,
      "background-repeat": "repeat",
      "background-clip": "node",
      "background-width": 8,
      "background-height": 8,
      "background-image-opacity": 0.55,
      "background-opacity": 1,
      color: ele => inkFor(fillOf(ele)),
      "font-style": "italic",
      "text-opacity": 0.95,
      "border-style": "dotted",
      "border-width": borderW(cy, 2.2, 2.4, 7),
      "border-color": border,
      "border-opacity": 1,
    })
    .selector("node.box.defunct")
    .style({
      "background-color": ele => wash(ele.data("col") || token("--map-defunct-fill", "#B9B3A8")),
      "background-opacity": 0.28,
      "background-image": hatch,
      "background-repeat": "repeat",
      "background-clip": "node",
      "background-width": 8,
      "background-height": 8,
      "background-image-opacity": 0.4,
      "font-style": "italic",
      color: token("--muted", "#4F5B5F"),
      "border-style": "dotted",
      "border-width": borderW(cy, 2.6, 2.8, 8),
      "border-color": border,
      "border-opacity": 1,
    })
    .update();
}

function hookDefunctStyle(cy) {
  if (cy.scratch("_benDefunctHook")) return;
  cy.scratch("_benDefunctHook", true);
  const raw = cy.style.bind(cy);
  cy.style = function (...args) {
    const s = raw(...args);
    if (s && typeof s.fromJson === "function" && !s._benDefunct) {
      const orig = s.fromJson.bind(s);
      s.fromJson = function (json) {
        const ret = orig(json);
        applyDefunctStyle(cy);
        if (benNodeById) { try { benStyle(cy); } catch (_) {} }
        return ret;
      };
      s._benDefunct = true;
    }
    return s;
  };
}

function enhanceLegend() {
  const list = document.querySelector(".map-legend .map-legend-list");
  if (!list || list.querySelector(".map-box-defunct")) return;
  const li = document.createElement("li");
  li.innerHTML = '<span class="map-box map-box-defunct" aria-hidden="true"></span> Defunct: a movement that has ended, drawn in a muted, hatched colour with an italic name and a dotted outline';
  const first = list.querySelector("li");
  if (first && first.nextSibling) list.insertBefore(li, first.nextSibling);
  else list.appendChild(li);
}

function attach(api) {
  if (attached || !api || !api.cy) return;
  const cy = api.cy;
  const host = cy.container();
  if (!host) return;
  attached = true;

  const pts = new Map();
  let pinch = null;

  function modelAt(clientX, clientY) {
    const r = host.getBoundingClientRect();
    const pan = cy.pan(), z = cy.zoom();
    return { x: (clientX - r.left - pan.x) / z, y: (clientY - r.top - pan.y) / z };
  }
  function applyPinch(clientX, clientY, z) {
    if (!pinch) return;
    const r = host.getBoundingClientRect();
    const level = clampZoom(cy, z);
    cy.viewport({
      zoom: level,
      pan: {
        x: clientX - r.left - level * pinch.model.x,
        y: clientY - r.top - level * pinch.model.y,
      },
    });
  }
  function begin(from, dist, midX, midY) {
    if (pinch) return;
    pinch = { from, dist: dist || 1, zoom: cy.zoom(), model: modelAt(midX, midY) };
    for (const id of pts.keys()) {
      try { if (host.hasPointerCapture?.(id)) host.releasePointerCapture(id); } catch (_) {}
    }
  }
  function update(from, dist, midX, midY) {
    if (!pinch || pinch.from !== from) return;
    applyPinch(midX, midY, pinch.zoom * (dist / pinch.dist));
  }
  function end(from) {
    if (pinch && pinch.from === from) pinch = null;
  }

  host.addEventListener("pointerdown", ev => {
    if (ev.pointerType === "mouse") return;
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pts.size >= 2) {
      const [a, b] = [...pts.values()];
      begin("pointer", Math.hypot(a.x - b.x, a.y - b.y), (a.x + b.x) / 2, (a.y + b.y) / 2);
      ev.preventDefault();
    }
  }, { capture: true });
  host.addEventListener("pointermove", ev => {
    if (!pts.has(ev.pointerId)) return;
    pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pts.size >= 2 && pinch && pinch.from === "pointer") {
      const [a, b] = [...pts.values()];
      update("pointer", Math.hypot(a.x - b.x, a.y - b.y), (a.x + b.x) / 2, (a.y + b.y) / 2);
      ev.preventDefault();
      ev.stopPropagation();
    }
  }, { capture: true });
  function endPtr(ev) {
    pts.delete(ev.pointerId);
    if (pts.size < 2) end("pointer");
  }
  host.addEventListener("pointerup", endPtr, { capture: true });
  host.addEventListener("pointercancel", endPtr, { capture: true });

  host.addEventListener("touchstart", ev => {
    if (ev.touches.length < 2) return;
    ev.preventDefault();
    const a = ev.touches[0], b = ev.touches[1];
    begin("touch", Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
  }, { capture: true, passive: false });
  host.addEventListener("touchmove", ev => {
    if (ev.touches.length < 2 || !pinch || pinch.from !== "touch") return;
    const a = ev.touches[0], b = ev.touches[1];
    update("touch", Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    ev.preventDefault();
    ev.stopPropagation();
  }, { capture: true, passive: false });
  const endTouch = ev => { if (ev.touches.length < 2) end("touch"); };
  host.addEventListener("touchend", endTouch, { capture: true });
  host.addEventListener("touchcancel", endTouch, { capture: true });

  // Safari gesture events: stop the page scaling, and zoom the map if
  // pointer/touch pinch did not already start.
  host.addEventListener("gesturestart", ev => {
    ev.preventDefault();
    begin("gesture", 1, ev.clientX, ev.clientY);
  });
  host.addEventListener("gesturechange", ev => {
    ev.preventDefault();
    update("gesture", ev.scale, ev.clientX, ev.clientY);
  });
  host.addEventListener("gestureend", ev => {
    ev.preventDefault();
    end("gesture");
  });

  let lastTap = null;
  cy.on("tap", ev => {
    if (ev.target !== cy) { lastTap = null; return; }
    const rp = ev.renderedPosition || { x: cy.width() / 2, y: cy.height() / 2 };
    const now = performance.now();
    if (lastTap && now - lastTap.t <= TAP_MS && Math.hypot(rp.x - lastTap.x, rp.y - lastTap.y) <= TAP_PX) {
      lastTap = null;
      zoomTo(cy, cy.zoom() * STEP, rp);
    } else {
      lastTap = { t: now, x: rp.x, y: rp.y };
    }
  });

  const stage = host.closest(".map-stage") || host.parentElement;
  if (stage && !stage.querySelector(".map-zoom")) {
    const box = document.createElement("div");
    box.className = "map-zoom";
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "Zoom the map");
    box.innerHTML = '<button type="button" data-map-zoom="in" aria-label="Zoom in">+</button>' +
      '<button type="button" data-map-zoom="out" aria-label="Zoom out">−</button>';
    box.addEventListener("click", ev => {
      const btn = ev.target.closest("[data-map-zoom]");
      if (!btn) return;
      const factor = btn.getAttribute("data-map-zoom") === "out" ? 1 / STEP : STEP;
      zoomTo(cy, cy.zoom() * factor, { x: cy.width() / 2, y: cy.height() / 2 });
    });
    stage.appendChild(box);
  }

  hookDefunctStyle(cy);
  applyDefunctStyle(cy);
  enhanceLegend();
}

if (window.atlasMap) attach(window.atlasMap);
document.addEventListener("atlasmap:init", ev => attach(ev.detail));
document.addEventListener("atlasmap:ready", ev => attach(ev.detail));

/* =====================================================================
   2026-12-02 readability layer (Zach: "improve the visuals of the map
   until I can actually tell what is going on").
   Everything here sits on top of Mac's generated page and atlas-map.js:
   it reads window.atlasMap (cy, graph, expand, selectNode) and never
   edits graph data or layout. If it fails, Mac's map still works.
   ===================================================================== */

function mk(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}
function lsGet(k) { try { return localStorage.getItem(k); } catch (_) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (_) {} }



/* ---- 1. page: short intro + "how to read", long text folded, map first ---- */
function restructurePage() {
  const root = document.getElementById("atlas-map");
  if (!root || root.dataset.benLayout) return;
  root.dataset.benLayout = "1";
  document.body.classList.add("ben-map-page");

  const lede = document.querySelector("main p.lede");
  const intro = mk("p", "map-intro",
    "Every faction in the atlas on one chart. <strong>Time runs from top to bottom</strong>, and the left, center and right sit side by side. " +
    "Start with a group below or search for a faction, then hover or tap a box to see where it came from.");
  const about = mk("details", "map-about");
  about.innerHTML = "<summary>Full explanation of how the chart is drawn</summary>";
  if (lede) { about.appendChild(lede.cloneNode(true)); lede.replaceWith(intro); }
  else root.before(intro);
  intro.after(about);
  const stage0 = root.querySelector(".map-stage");
  if (stage0 && !stage0.querySelector(".map-howto")) {
    const card = mk("section", "map-howto");
    card.setAttribute("aria-label", "How to read this map");
    card.innerHTML =
      '<button type="button" class="howto-x" aria-label="Hide these tips">×</button>' +
      '<h2>How to read this map</h2>' +
      '<ol class="map-howto-list">' +
      '<li><b>Down is later.</b> A box sits at the year its faction began: decades in the shaded top band (before 1950), single years after that.</li>' +
      '<li><b>Left, Center and Right</b> are separate columns. A big tinted rectangle is a coalition; boxes inside it belong to it, and boxes inside a box are its wings.</li>' +
      '<li><b>Hover or tap a box</b> and its line of descent lights up while the rest fades. Tap for details. On a phone, use the − N button on an open box, or Collapse / Expand at the top of the details sheet, to close or open its branch (“+ 12” hides 12 more).</li>' +
      '<li><b>Thin vertical lines</b> show how long a faction lasted. A red line marks a data problem.</li>' +
      '</ol>' +
      '<p class="howto-go">Pick a group above to zoom in. <button type="button" class="howto-ok">Got it</button></p>';
    stage0.appendChild(card);
  }

  // trace + relation lines are second-level tools: fold them under the toolbar
  const form = root.querySelector(".map-controls");
  if (form) {
    const trace = form.querySelector(".map-trace");
    const rels = form.querySelector(".map-rels");
    if (trace || rels) {
      const more = mk("details", "map-more");
      more.innerHTML = "<summary>More tools: trace a line between two factions, show relation lines</summary>";
      const wrap = mk("div", "map-more-body");
      if (trace) wrap.appendChild(trace);
      if (rels) wrap.appendChild(rels);
      more.appendChild(wrap);
      form.appendChild(more);
    }
  }

  // the long legend text folds; a compact key sits right under the map
  const legend = root.querySelector(".map-legend");
  if (legend && !legend.querySelector(".map-legend-more")) {
    const h2 = legend.querySelector("h2");
    const det = mk("details", "map-legend-more");
    det.innerHTML = "<summary>Full legend: every box and line style</summary>";
    const body = mk("div", "map-legend-body");
    [...legend.childNodes].forEach(n => { if (n !== h2) body.appendChild(n); });
    det.appendChild(body);
    legend.appendChild(det);
  }
  const stage = root.querySelector(".map-stage");
  if (stage && !stage.querySelector(".map-key")) {
    const key = mk("div", "map-key");
    key.setAttribute("aria-label", "Quick key");
    key.innerHTML =
      '<span class="k"><span class="map-box" aria-hidden="true"></span>Active faction</span>' +
      '<span class="k"><span class="map-box map-box-defunct" aria-hidden="true"></span>Ended / defunct</span>' +
      '<span class="k"><span class="map-box map-box-wings" aria-hidden="true"></span>Holds its wings</span>' +
      '<span class="k"><span class="map-swatch tie-primary" aria-hidden="true"></span>Descent</span>' +
      '<span class="k"><span class="map-swatch tie-second" aria-hidden="true"></span>Second parent</span>' +
      '<span class="k"><span class="key-life" aria-hidden="true"></span>Lifespan</span>' +
      '<span class="k"><span class="map-swatch tie-inverted" aria-hidden="true"></span>Data problem</span>';
    const status = stage.querySelector(".map-status");
    if (status) status.after(key); else stage.appendChild(key);
  }
}

/* ---- 2. clutter control and readable labels (style only) -------------- */

/* ---- label fitting for the small boxes (110 x 34 model px) ---- */
const _fitMemo = new Map();
function wrapCount(text, cpl) {
  let lines = 1, cur = 0;
  for (const w of text.split(/\s+/)) {
    const L = w.length;
    if (cur === 0) { cur = L; while (cur > cpl) { lines++; cur -= cpl; } }
    else if (cur + 1 + L <= cpl) cur += 1 + L;
    else { lines++; cur = L; while (cur > cpl) { lines++; cur -= cpl; } }
  }
  return lines;
}
function fitLeafLabel(id, label, w, h, badge, maxFs) {
  const key = id + "|" + w + "|" + h + "|" + (badge || 0) + "|" + (maxFs || 0);
  if (_fitMemo.has(key)) return _fitMemo.get(key);
  if (badge) {                               // a closed group: the name, then a "+N" line that says what is inside
    const f = fitLeafLabel(id, label, w, Math.max(30, h - 20), 0, maxFs);
    const lines = (f.text.match(/\n/g) || []).length + 2;   // name lines plus the badge line
    const cap = Math.max(8, Math.floor((h - 6) / (lines * 1.12)));
    const r = { text: f.text + "\n+ " + badge, fs: Math.min(f.fs, cap) };
    _fitMemo.set(key, r);
    return r;
  }
  const usable = Math.max(40, w - 12), cands = [label, label.replace(/\s*\([^)]*\)/g, "").trim() || label];
  let best = null;
  for (const t of cands) {
    for (let fs = Math.min(maxFs || 22, Math.max(13, Math.floor((h - 6) / (maxFs ? 1.15 : 4)))); fs >= 8; fs--) {
      const cpl = Math.floor(usable / (fs * 0.56)), maxL = Math.floor((h - 6) / (fs * 1.12));
      if (maxFs && t.split(/\s+/).some(wd => wd.length > cpl)) continue;      // big labels never break inside a word
      if (maxL >= 1 && wrapCount(t, cpl) <= maxL) { if (!best || fs > best.fs) best = { text: t, fs }; break; }
    }
  }
  if (!best) {                      // too long even at 8 px: cut it at a word and add an ellipsis
    const fs = 8, cpl = Math.floor(usable / (fs * 0.56)), maxL = Math.max(1, Math.floor((h - 6) / (fs * 1.12)));
    let t = cands[1];
    while (t.length > 4 && wrapCount(t + "…", cpl) > maxL) t = t.replace(/\s*\S+$/, "");
    best = { text: t + "…", fs };
  }
  _fitMemo.set(key, best);
  return best;
}

let benNodeById = null;
let benKids = new Map(), benForeign = null, benGraph = null;
// the label for the foreign block (Mac draws the tinted rects; the words come from layout.foreign.strip.label)
function ensureStrip(cy) {
  const F = (benGraph && benGraph.layout && benGraph.layout.foreign) || benForeign;
  const st = F && F.strip;
  const text = st && (st.label || F.label);        // the field doc puts it on strip.label; the build has it on foreign.label
  if (!st || !text || cy.getElementById("ben-strip").nonempty()) return;
  if (!/[?&]static=1/.test(location.search)) return;   // the runtime year layout has no foreign strip (static positions only)
  cy.add({ group: "nodes", data: { id: "ben-strip", label: text, w: st.w, h: st.h }, position: { x: st.x + st.w / 2, y: st.y + st.h / 2 }, classes: "ben-strip" });
}
function benStyle(cy) {
  const Zf = () => Math.max(cy.zoom(), 0.02);
  const canvas = parseColor(token("--map-canvas", "#FBF8F2")) || { r: 251, g: 248, b: 242 };
  const dark = (0.2126 * canvas.r + 0.7152 * canvas.g + 0.0722 * canvas.b) / 255 < 0.45;
  const halo = rgbToHex(canvas);
  const inkOf = hex => {                      // readable text colour from a branch colour
    const c = parseColor(hex) || { r: 90, g: 90, b: 90 };
    return rgbToHex(dark ? mix(c, { r: 255, g: 255, b: 255 }, 0.55) : mix(c, { r: 0, g: 0, b: 0 }, 0.62));
  };
  const overview = () => cy.zoom() < 0.3;
  const hidden = ele => ele.hasClass("hl") || ele.hasClass("hover");
  // a card's own lifeline, and a line that a child's connector meets, stay drawn in the overview
  const lifeDisplay = ele => (overview() && !hidden(ele) && !benLifeShow.has(ele.id().slice(5)) ? "none" : "element");
  const lineDisplay = ele => {
    if (hidden(ele)) return "element";
    if (!overview()) return "element";
    if (ele.hasClass("ln-primary")) return "element";
    if (ele.hasClass("ln-second") && !ele.hasClass("ln-wing")) return "element";  // a second descent parent, e.g. Reagan → Mainstream Right
    return "none";
  };
  const boxFont = ele => {
    const label = String(ele.data("label") || "");
    const w = (ele.children(".frame").data("w") || ele.width() || 200) - 16;
    const fit = w / Math.max(4, label.length * 0.56);
    const hh = 28;                                         // Mac's runtime layout: every open box has a 28 px header
    const cap = ele.ancestors(".box").length > 0 ? Math.max(15, hh - 8) : 170;   // nested labels stay inside the 28 px strip
    return Math.max(14, Math.min(13 / Zf(), fit, cap));
  };
  const depthOf = ele => { const d = benNodeById && benNodeById.get(ele.id()); return d && d.depth != null ? d.depth : ele.ancestors(".box").length; };
  // a label shows only when its box is wide enough on screen to hold it, and nested groups wait until you zoom in
  const boxLabelOn = ele => {
    const label = String(ele.data("label") || "");
    const w = (ele.children(".frame").data("w") || ele.width() || 200);
    const depth = ele.ancestors(".box").length;
    const z = Zf();
    if (depth > 0 && z < 0.22 && w * z < 80) return 0;
    return w * z >= Math.min(label.length, 28) * 5.2 ? 1 : 0;
  };
  // graph.json label_priority (7 to 89, higher = more important). Without it every label shows.
  const prio = id => { const d = benNodeById && benNodeById.get(id); return d && Number.isFinite(d.label_priority) ? d.label_priority : null; };
  const facLabelOn = ele => {
    const z = Zf();
    const w = ele.data("benW") || ele.width() || 0, h = ele.data("benH") || ele.height() || 0;
    if (Math.max(w, h) * z >= 70) return 1;   // already large on screen: always name it
    const p = prio(ele.id());
    if (p == null) return 1;
    const minP = z < 0.2 ? 55 : z < 0.3 ? 40 : z < 0.45 ? 25 : 0;   // Mac's label_priority: higher = more important
    return p >= minP ? 1 : 0;
  };
  // small cards keep a fixed fit; a big closed box (a whole coalition) scales its label with the zoom so it is
  // always readable at fit zoom, as large as the box allows
  const tallNarrow = ele => {
    const d = benNodeById && benNodeById.get(ele.id());
    const w = ele.data("benW") || 140, h = ele.data("benH") || 44;
    return h > 2.5 * w && w < 420 && h >= 300;          // a tall thin box reads better with its name turned on its side
  };
  const leafFit = ele => {
    const d = benNodeById && benNodeById.get(ele.id());
    const label = (d && d.label) || String(ele.data("label") || "");
    let w = ele.data("benW") || 140, h = ele.data("benH") || 44;
    const n = ele.data("benN") || 0;
    if (tallNarrow(ele)) { const t = w; w = h; h = t; }     // fit along the long side
    const base = fitLeafLabel(ele.id(), label, w, h, n);
    if (w < 300 && h < 150) return base;
    const big = fitLeafLabel(ele.id(), label, w, h, n, 420);
    const want = Math.min(big.fs, Math.max(base.fs, 13 / Zf()));
    if (want <= base.fs) return base;
    return { text: big.text, fs: Math.round(want) };
  };
  const leafW = ele => (tallNarrow(ele) ? (ele.data("benH") || 300) : (ele.data("benW") || 110)) - 10;
  const zoneFont = base => () => Math.min(420, Math.max(base, 15 / Zf()));
  cy.style()
    // labels: a halo in the canvas colour, darker text on tinted coalition boxes
    // Nov 25 look: an open group is a light tint of its colour with a solid coloured edge and its bold name in the
    // header strip; when zoomed far out the name grows and sits just above the box
    .selector("node.box").style({
      "background-opacity": ele => Math.min(0.24, 0.13 + 0.03 * depthOf(ele)), "border-width": () => Math.min(6, Math.max(2.2, 1.6 / Zf())),   // capped: boxes sit 16 px apart
      "border-color": "data(col)", "border-style": "solid",
      "text-margin-y": ele => { const f = boxFont(ele); return f <= 22 ? 14 + f * 0.6 : 4; },
      "font-size": boxFont, "font-weight": 700, "text-opacity": boxLabelOn, color: ele => (dark ? inkOf(ele.data("col")) : (ele.data("edge") || inkOf(ele.data("col")))),
      "text-outline-color": halo, "text-outline-width": ele => (boxFont(ele) <= 22 ? 0 : 3), "text-outline-opacity": 0.9,
    })
    .selector("node.zone").style({
      "font-size": zoneFont(15), "text-outline-color": halo, "text-outline-width": 3, "text-outline-opacity": 0.85,
    })
    .selector("node.zone.zone-hist").style({ "font-size": () => Math.min(260, Math.max(20, 14 / Zf())), "text-margin-y": () => -0.62 * Math.min(260, Math.max(20, 14 / Zf())) })
    // year and decade labels down the left edge: big enough to read once zoomed out a little
    .selector("node.rowlabel").style({ "font-size": () => Math.min(44, Math.max(12, 11 / Zf())), "text-outline-color": halo, "text-outline-width": 2, "text-outline-opacity": 0.9 })
    .selector("node.rowlabel.rowlabel-hist").style({ "font-size": () => Math.min(40, Math.max(12, 11 / Zf())) })
    .selector("node.fac").style({ "min-zoomed-font-size": 7, "text-opacity": facLabelOn })
    // small boxes with nothing inside are solid, readable cards (Mac draws every faction as a translucent
    // container; only boxes that actually hold other boxes should be see-through)
    // a container's name sits above its top edge; draw containers over the plain cards so a card above it
    // (an earlier-starting member ends just above its parent) does not cover the name
    .selector("node.box.ben-cont").style({ "z-index": 14 })
    .selector("node.box.ben-leaf").style({
      "background-color": ele => ele.data("fill") || ele.data("col"), "background-opacity": 0.96,
      color: ele => ele.data("ink"), label: ele => leafFit(ele).text, "font-size": ele => leafFit(ele).fs,
      "text-valign": "center", "text-halign": "center", "text-wrap": "wrap",
      "text-max-width": ele => Math.max(40, leafW(ele)), "text-rotation": ele => (tallNarrow(ele) ? -1.5708 : 0), "text-margin-y": 0, "line-height": 1.1,
      "text-outline-width": 0, "border-width": () => Math.min(4, Math.max(0.7, 0.6 / Zf())), "border-color": dark ? "#0d0f12" : "#333", "border-opacity": 1,
      "border-style": "solid", "outline-width": 0, "font-weight": ele => (ele.hasClass("root") ? 700 : 400),
      "min-zoomed-font-size": 7,
    })
    // ended factions as on Nov 25: a washed fill, hatched, italic, dotted edge (historical ones italic only)
    .selector("node.box.ben-leaf.hist").style({ "font-style": "italic" })
    .selector("node.box.ben-leaf.defunct").style({
      "background-color": ele => wash(ele.data("fill") || ele.data("col") || "#B9B3A8"), "background-opacity": 1,
      "background-image-opacity": 0.55, color: ele => inkFor(wash(ele.data("fill") || ele.data("col") || "#B9B3A8")), "font-style": "italic",
      "border-style": "dotted", "border-width": () => Math.min(5, Math.max(2.2, 2.4 / Zf())), "border-color": token("--map-defunct-border", token("--retired-fg", "#3B3A35")),
    })
    .selector("node.box.ben-leaf.prov").style({ "border-style": "dashed", "border-width": () => Math.min(5, Math.max(1.6, 1.2 / Zf())) })
    // a wing drawn a little below its start year to fit beside its siblings: a faint dotted stem up to the real year
    .selector("edge.ben-late").style({ "curve-style": "straight", width: () => Math.max(1.2, 1 / Zf()), "line-style": "dotted", "line-color": "data(col)",
      opacity: 0.75, "target-arrow-shape": "none", "z-index": 47, "z-compound-depth": "top", events: "no", visibility: () => (overview() ? "hidden" : "visible") })
    .selector("node.ben-late-a").style({ shape: "rectangle", width: 9, height: () => Math.max(2, 1.5 / Zf()), "background-color": "data(col)", "background-opacity": 0.8,
      "border-width": 0, label: "", events: "no", "z-index": 47, "z-compound-depth": "top", visibility: () => (overview() ? "hidden" : "visible") })
    .selector("node.ben-late-b").style({ width: 1, height: 1, "background-opacity": 0, "border-width": 0, label: "", events: "no" })
    .selector("node.ben-strip").style({
      shape: "rectangle", width: "data(w)", height: "data(h)", "background-opacity": 0, "border-width": 0, label: "data(label)",
      "text-valign": "center", "text-halign": "center", "text-wrap": "wrap", "text-max-width": "data(w)", "font-weight": 700,
      "font-size": () => Math.min(280, Math.max(22, 15 / Zf())), color: token("--map-zone-ink", "#4A5560"),
      "text-outline-color": halo, "text-outline-width": 3, "text-outline-opacity": 0.85, events: "no", "z-index": 3,
    })
    // clutter: lifespan lines and tick marks are softer; when zoomed far out only the main descent lines are drawn
    .selector("edge.ln-life").style({ opacity: 0.45, visibility: ele => (lifeDisplay(ele) === "none" ? "hidden" : "visible") })
    .selector("edge.ben-attach").style({ "curve-style": "straight", "source-endpoint": "inside-to-node", "target-endpoint": "inside-to-node" })
    .selector("node.ben-att").style({ width: 1, height: 1, "background-opacity": 0, "border-width": 0, label: "", events: "no", "z-index": 41 })
    .selector("node.ben-att-a").style({ visibility: ele => { const e = cy.getElementById(ele.id().slice(10)); return e.nonempty() && lineDisplay(e) === "none" ? "hidden" : "visible"; }, width: ele => 7 / Math.max(Zf(), 0.25), height: ele => 7 / Math.max(Zf(), 0.25), shape: "ellipse", "background-color": "data(col)",
      "background-opacity": ele => (cy.getElementById(ele.id().slice(10)).hasClass("faded") ? 0.15 : 0.9) })
    .selector("node.life-cross").style({ "background-opacity": 0.35, display: ele => (overview() ? "none" : "element") })
    // coalition / grouping regions: one soft tint per grouping, no outlines (the parts overlap, Venn-style);
    // the thin bands that tie an outside member to its grouping are fainter still
    .selector("node.coal-region").style({ "border-width": 0, "background-opacity": ele => ((ele.data("h") || 99) <= 12 ? 0.07 : (dark ? 0.12 : 0.09)) })
    // lifeline ticks: entering a grouping = a solid bar in its colour, leaving it = an open bar, leaving its own parent box = a small grey tick
    .selector("node.life-cross.ben-x-enter").style({ width: () => Math.max(12, 9 / Zf()), height: () => Math.max(3, 2.5 / Zf()), "background-color": "data(col)", "background-opacity": 0.95 })
    .selector("node.life-cross.ben-x-exit").style({ width: () => Math.max(12, 9 / Zf()), height: () => Math.max(3, 2.5 / Zf()), "background-opacity": 0, "border-width": () => Math.max(1, 1 / Zf()), "border-color": "data(col)", "border-opacity": 0.95 })
    // blocked grouping bands (no clear height): two short straight dashed stubs, one out of the grouping's shading and one
    // out of the member's, each ending in a dot. Horizontal or vertical only.
    .selector("node.ben-stub-n").style({ width: 1, height: 1, "background-opacity": 0, "border-width": 0, label: "", events: "no" })
    .selector("node.ben-stub-end").style({ shape: "ellipse", width: () => Math.max(6, 5 / Zf()), height: () => Math.max(6, 5 / Zf()), "background-color": "data(col)",
      "background-opacity": dark ? 0.85 : 0.8, "border-width": 0, label: "", events: "no", "z-index": 30, "z-compound-depth": "top",
      visibility: () => (Zf() < 0.4 ? "hidden" : "visible") })
    .selector("edge.ben-stub").style({ "curve-style": "straight", width: () => Math.max(1.2, Math.min(2.4, 1.1 / Zf())), "line-style": "dashed", "line-dash-pattern": [6, 4],
      "line-color": "data(col)", opacity: dark ? 0.85 : 0.8, "target-arrow-shape": "none", events: "no", "z-index": 30, "z-compound-depth": "top",
      visibility: () => (Zf() < 0.4 ? "hidden" : "visible") })
    // a relation line the router could not place falls back to a right-angle line, never Mac's curve
    .selector("edge.rel.unrouted").style({ "curve-style": "taxi", "taxi-direction": "vertical", "taxi-turn": "50%", "taxi-turn-min-distance": 12 })
    // region shading: square corners; a region that carries an outline polygon is drawn from it (rect nodes hidden)
    .selector("node.coal-region").style({ shape: "rectangle" })
    .selector("node.coal-region.ben-rect-off").style({ display: "none" })
    .selector("node.ben-poly").style({ shape: "polygon", "shape-polygon-points": "data(pp)", width: "data(w)", height: "data(h)", "background-color": "data(col)",
      "background-opacity": dark ? 0.12 : 0.09, "border-width": 0,
      label: "", events: "no", "z-compound-depth": "bottom", "z-index": 2 })
    .selector("node.life-cross.ben-x-near").style({ display: "none" })
    .selector("node.life-cross.ben-x-box").style({ width: 8, height: 2, "background-color": dark ? "#aab" : "#555", "background-opacity": 0.6 })
    .selector("edge.ln-wing, edge.ln-second, edge.ln-ancestor, edge.ln-coeq, edge.ln-inverted, edge.ln-primary").style({ visibility: ele => (lineDisplay(ele) === "none" ? "hidden" : "visible") })
    // states last, so picking or hovering wins over the faint defaults
    .selector("edge.hl").style({ opacity: 1 })
    .selector("edge.hover").style({ opacity: 1 })
    .selector("node.life-cross.faded").style({ "background-opacity": 0.1 })
    // fading: the rest of the map dims but stays readable, and boxes that merely hold the picked one stay put
    .selector("node.box.faded").style({ "background-opacity": 0.07, "border-opacity": 0.4, "text-opacity": 0.6 })
    .selector("node.box.ben-leaf.faded").style({ opacity: 0.45, "background-opacity": 0.6, "border-opacity": 0.6, "text-opacity": 0.8 })
    .selector("edge.faded").style({ opacity: 0.12 })
    .update();
}


/* ---- 5. which boxes are plain cards, and which orgs start closed ---------- */
function tagLeaves(cy) {
  let raf = 0;
  const run = () => {
    raf = 0;
    cy.batch(() => {
      cy.nodes(".fac").forEach(n => {
        const d = benNodeById && benNodeById.get(n.id());
        if (n.data("benW") == null) { const b = boxOf(n); n.data("benW", b.w); n.data("benH", b.h); }
        const leaf = n.children(".fac").empty();
        n.toggleClass("ben-leaf", leaf);
        n.toggleClass("ben-cont", !leaf);
        const hasKids = (benKids.get(n.id()) || []).length > 0;
        const closed = leaf && hasKids && (benKids.get(n.id()) || []).every(k => cy.getElementById(k).empty());
        const mN = /\n\+ (\d+)\s*$/.exec(String(n.data("label") || ""));      // Mac's "+ N" on a closed box
        n.data("benN", closed ? (mN ? +mN[1] : ((d && d.member_count) || benKids.get(n.id()).length)) : 0);
        n.toggleClass("ben-closed", closed);
        n.toggleClass("ben-tr", !!(d && d.translucent && d.translucent_reason !== "container" && leaf));
      });
    });
    ensureStrip(cy);
    cy.style().update();
  };
  const sched = () => { if (!raf) raf = requestAnimationFrame(run); };
  cy.on("add", "node.fac", sched);
  sched();
  // keep the box that holds a picked one from fading
  let fixing = false;
  cy.on("class", "node", () => {
    if (fixing) return;
    fixing = true;
    requestAnimationFrame(() => {
      const keep = cy.nodes(".hl, .pick").ancestors(".faded");
      if (keep.nonempty()) cy.batch(() => keep.removeClass("faded"));
      fixing = false;
    });
  });
}

// Orgs whose children are state affiliates, chapters or similar repeated units start closed (Zach, t795u).
const AFFIL_WORDS = /\b(chapter|affiliate|state party|state association|branch|krewe|fraternit|county|local)\b|\((?:[A-Z]{2,6} )?(?:state party|chapter)\)/i;
const US_STATES = /\b(Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)\b/;
function affiliateParents(graph) {
  const kids = new Map();
  for (const n of graph.nodes) if (n.tp) (kids.get(n.tp) || kids.set(n.tp, []).get(n.tp)).push(n);
  const out = new Set();
  for (const n of graph.nodes) {
    if (n.collapse_default === true) { out.add(n.id); continue; }          // Mac's own flag, when it arrives
    if (n.collapse_default === false) continue;
    const ks = kids.get(n.id) || [];
    if (ks.length < 3 || n.layer === "coalition") continue;
    const hit = ks.filter(k => AFFIL_WORDS.test(k.label) || US_STATES.test(k.label)).length;
    if (hit / ks.length >= 0.6) out.add(n.id);
  }
  return out;
}
/* ---- 4b. after each layout pass (Mac's runtime year layout re-packs the map on every open/close) ----
   - a true child's connector meets the parent's lifeline at the child's start year (Zach, t814u)
   - a wing that had to sit a little below its start year to fit beside its siblings (Mac's `late`) gets a
     faint dotted stem up to the year it really began */
let benLifeShow = new Set(), benLinkOf = null, benLateIds = new Set();
function yearToY(L) {                        // the year axis, from the ticks Mac's layout returns ({year, y})
  const pts = (L.ticks || []).map(t => [t.year, t.y]).sort((a, b) => a[0] - b[0]);
  if (pts.length < 2) return null;
  return yr => {
    let i = 0; while (i < pts.length - 2 && pts[i + 1][0] < yr) i++;
    const [y0, p0] = pts[i], [y1, p1] = pts[i + 1];
    return p0 + (yr - y0) * (p1 - p0) / (y1 - y0);
  };
}
const boxOf = n => { const f = n.children(".frame"); const w = f.nonempty() ? f.data("w") : n.width(), h = f.nonempty() ? f.data("h") : n.height();
  const p = f.nonempty() ? f.position() : n.position(); return { x: p.x - w / 2, y: p.y - h / 2, w, h }; };
function afterLayout(api) {
  const cy = api.cy, g = api.graph, byId = benNodeById;
  const L = api.layoutResult && api.layoutResult();       // Mac's layout result: boxes, lifelines (with crossings), regions, late wings
  if (!L || !L.BOX) { console.warn("atlasMap.layoutResult() missing: map overlay layers skipped"); return; }
  const lives = new Map();
  for (const l of L.lifelines || []) lives.set(l.id, { x: l.x, y0: l.y0, y1: l.y1 });
  const show = new Set();
  cy.nodes(".fac").forEach(n => { if ((benKids.get(n.id()) || []).length && n.children(".fac").empty()) show.add(n.id()); });
  if (!benLinkOf) { benLinkOf = new Map(); for (const x of g.edges || []) if (x.type !== "relation" && x.type !== "lifeline" && x.type !== "joined") benLinkOf.set("l|" + x.s + "|" + x.t, x.link); }
  const geo = new Map(); for (const [id, b] of L.BOX) geo.set(id, { x: b.x0, y: b.yt, w: b.w, h: b.h });
  const boxes = [...geo.entries()];
  let inline = 0, blocked = 0;
  const add = [], drop = [];
  cy.edges(".ln").forEach(e => {
    if (e.hasClass("ben-attach") || e.hasClass("ln-life")) return;
    const p = e.source().id(), c = e.target().id();
    const lf = lives.get(p), cn = geo.get(c), pn = geo.get(p), cd = byId.get(c);
    if (!lf || !cn || !pn || !cd) return;
    // a true parent (Mac's rule): a descent link, or the tree parent when the child is drawn outside it
    if (!(benLinkOf.get(e.id()) === "descent" || cd.tp === p)) return;
    if (cn.y < lf.y0 - 0.5 || cn.y > lf.y1 + 0.5) return;
    if (lf.x >= cn.x - 2 && lf.x <= cn.x + cn.w + 2) { inline++; return; }   // the lifeline already runs into the child's top
    const ya = Math.min(cn.y + Math.min(cn.h / 2, 22), lf.y1);
    const xb = lf.x < cn.x ? cn.x : cn.x + cn.w;
    // only when the short level run is clear: a line across other boxes reads worse than the routed one
    const xa = Math.min(lf.x, xb), xz = Math.max(lf.x, xb);
    const skip = new Set([c, p]);
    e.target().ancestors().forEach(a => skip.add(a.id())); e.source().ancestors().forEach(a => skip.add(a.id()));
    if (boxes.some(([id, b]) => !skip.has(id) && ya > b.y - 2 && ya < b.y + b.h + 2 && xa < b.x + b.w && xz > b.x)) { blocked++; return; }
    const k = e.id();
    drop.push(e);
    add.push({ group: "nodes", data: { id: "ben-att-a|" + k, w: 1, h: 1, col: e.data("col") }, position: { x: lf.x, y: ya }, classes: "ben-att ben-att-a" });
    add.push({ group: "nodes", data: { id: "ben-att-b|" + k, w: 1, h: 1 }, position: { x: xb, y: ya }, classes: "ben-att ben-att-b" });
    const cls = e.classes().filter(x => x !== "routed" && x !== "hl" && x !== "hover");
    add.push({ group: "edges", data: { id: k, source: "ben-att-a|" + k, target: "ben-att-b|" + k, col: e.data("col"), benP: p, benC: c },
      classes: cls.concat("ben-attach").join(" ") + (e.hasClass("hl") ? " hl" : "") + (e.hasClass("faded") ? " faded" : "") });
    show.add(p);
  });
  // late wings (L.late): a dotted stem from the real start year down to the box, in the padding left of it
  const Y = yearToY(L), extra = [];
  benLateIds = new Set();
  if (Y) for (const id of L.late || []) {
    const d = byId.get(id), b = geo.get(id), n = cy.getElementById(id);
    if (!d || !b || d.start_year == null || n.empty()) continue;
    const y0 = Y(d.start_year);
    if (!(b.y > y0 + 4)) continue;
    benLateIds.add(id);
    const x = b.x - 6, k = "ben-late|" + id, col = d.col || n.data("col") || "#888";
    extra.push({ group: "nodes", data: { id: k + "|a", w: 1, h: 1, col }, position: { x, y: y0 }, classes: "ben-late-a" });
    extra.push({ group: "nodes", data: { id: k + "|b", w: 1, h: 1 }, position: { x, y: b.y + Math.min(b.h, 44) / 2 }, classes: "ben-late-b" });
    extra.push({ group: "edges", data: { id: k, source: k + "|a", target: k + "|b", col, benOf: id }, classes: "ben-late" });
  }
  // blocked bands (regions[].connectors_blocked): straight dashed stubs, one out of the grouping's own shading and one
  // out of the member's, pointing at each other along the longer gap (horizontal or vertical, never diagonal)
  const regCol = new Map();
  let arcs = 0;
  const gap = (a, b) => ({ gx: Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), 0), gy: Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h), 0) });
  const stub = (k, r, horiz, sign, len, col) => {
    const x0 = horiz ? (sign > 0 ? r.x + r.w : r.x) : Math.min(Math.max(r.x + r.w / 2, r.x + 6), r.x + r.w - 6);
    const y0 = horiz ? Math.min(Math.max(r.y + r.h / 2, r.y + 6), r.y + r.h - 6) : (sign > 0 ? r.y + r.h : r.y);
    const x1 = horiz ? x0 + sign * len : x0, y1 = horiz ? y0 : y0 + sign * len;
    extra.push({ group: "nodes", data: { id: k + "|a", w: 1, h: 1 }, position: { x: x0, y: y0 }, classes: "ben-stub-n" });
    extra.push({ group: "nodes", data: { id: k + "|b", w: 1, h: 1, col }, position: { x: x1, y: y1 }, classes: "ben-stub-end" });
    extra.push({ group: "edges", data: { id: k, source: k + "|a", target: k + "|b", col }, classes: "ben-stub" });
  };
  for (const rg of L.regions || []) {
    regCol.set(rg.id, rg.col);
    for (const cb of rg.connectors_blocked || []) {
      const m = typeof cb === "string" ? cb : cb && cb.member;
      const pl = cb && Array.isArray(cb.polyline) ? cb.polyline.map(q => (Array.isArray(q) ? { x: q[0], y: q[1] } : q)).filter(q => q && isFinite(q.x) && isFinite(q.y)) : null;
      const k = "ben-stub|" + rg.id + "|" + m;
      if (pl && pl.length >= 2) {
        // Mac's route for this band (orthogonal): drawn as a dashed polyline of straight runs, dots at both ends
        const ids = pl.map((q, n) => k + "|p" + n);
        pl.forEach((q, n) => extra.push({ group: "nodes", data: { id: ids[n], w: 1, h: 1, col: rg.col }, position: { x: q.x, y: q.y },
          classes: n === 0 || n === pl.length - 1 ? "ben-stub-end" : "ben-stub-n" }));
        for (let n = 1; n < pl.length; n++) extra.push({ group: "edges", data: { id: k + "|e" + n, source: ids[n - 1], target: ids[n], col: rg.col }, classes: "ben-stub" });
        arcs++; continue;
      }
      // older data (member id only): two short straight stubs pointing at each other
      const mr = (rg.rects || []).find(r => r.kind === "member" && r.member === m);
      const cores = (rg.rects || []).filter(r => r.kind === "core");
      if (!mr || !cores.length) continue;
      const mc = { x: mr.x + mr.w / 2, y: mr.y + mr.h / 2 };
      const core = cores.reduce((a, b) => Math.hypot(a.x + a.w / 2 - mc.x, a.y + a.h / 2 - mc.y) <= Math.hypot(b.x + b.w / 2 - mc.x, b.y + b.h / 2 - mc.y) ? a : b);
      const { gx, gy } = gap(core, mr), horiz = gx >= gy, g = horiz ? gx : gy;
      const sign = horiz ? (mc.x >= core.x + core.w / 2 ? 1 : -1) : (mc.y >= core.y + core.h / 2 ? 1 : -1);
      const len = Math.max(14, Math.min(80, g * 0.3));
      stub(k + "|c", core, horiz, sign, len, rg.col);
      stub(k + "|m", mr, horiz, -sign, len, rg.col);
      arcs++;
    }
  }
  // non-rectangular coalitions: when a region carries an outline (orthogonal vertices; one ring, or a list of rings),
  // draw it as one polygon and hide that region's rectangle nodes. No outline: the rectangles stay.
  const polyOff = new Set(), polys = [];
  for (const rg of L.regions || []) {
    let rings = (Array.isArray(rg.outlines) && rg.outlines.length ? rg.outlines : null) || rg.outline || rg.polygon || rg.polygons;   // outline_holes are already filled in: ignore
    if (!Array.isArray(rings) || !rings.length) continue;
    const pt = v => (Array.isArray(v) ? { x: v[0], y: v[1] } : v);
    if (!Array.isArray(rings[0]) || (rings[0].length && !Array.isArray(rings[0][0]) && typeof rings[0][0] !== "object")) rings = [rings];   // one ring given flat
    let made = 0;
    rings.forEach((ring, ri) => {
      const v = (Array.isArray(ring) ? ring : []).map(pt).filter(q => q && isFinite(q.x) && isFinite(q.y));
      if (v.length < 3) return;
      const x1 = Math.min(...v.map(q => q.x)), x2 = Math.max(...v.map(q => q.x)), y1 = Math.min(...v.map(q => q.y)), y2 = Math.max(...v.map(q => q.y));
      const w = Math.max(1, x2 - x1), h = Math.max(1, y2 - y1);
      polys.push({ group: "nodes", data: { id: `ben-poly|${rg.id}|${ri}`, w, h, col: rg.col, pp: v.map(q => `${(2 * (q.x - x1) / w - 1).toFixed(5)} ${(2 * (q.y - y1) / h - 1).toFixed(5)}`).join(" ") },
        position: { x: x1 + w / 2, y: y1 + h / 2 }, classes: "ben-poly" });
      made++;
    });
    if (made) polyOff.add(rg.id);
  }
  api.benOutlines = polys.length;
  // lifeline crossings: Mac's life-cross nodes carry kind (enter | exit | leave_box), region and y
  cy.batch(() => {
    cy.nodes(".life-cross").forEach(x => {
      const kind = x.data("kind"), lf = lives.get(x.data("faction"));
      let cls = kind === "enter" ? "enter" : kind === "exit" ? "exit" : "box";
      // an exit right under the box (the shading pad around the box ends there) says nothing: drop it
      if (kind !== "leave_box" && lf && x.data("y") - lf.y0 <= 10.5) cls = "near";
      x.removeClass("ben-x-enter ben-x-exit ben-x-box ben-x-near").addClass("ben-x-" + cls);
      const col = regCol.get(x.data("region")); if (col) x.data("col", col);
    });
    cy.remove(cy.elements('[id ^= "ben-late|"], [id ^= "ben-stub|"], [id ^= "ben-poly|"]'));
    cy.nodes(".coal-region").forEach(r => { const m = /^coal-rg-(.+)-\d+$/.exec(r.id()); r.toggleClass("ben-rect-off", !!(m && polyOff.has(m[1]))); });
    if (drop.length) cy.remove(cy.collection(drop));
    cy.add(add.concat(extra, polys));
    cy.nodes(".fac").forEach(n => n.toggleClass("ben-late-box", benLateIds.has(n.id())));
  });
  benLifeShow = show;
  api.benAttachCount = cy.edges(".ben-attach").length;
  api.benAttachInline = inline; api.benAttachBlocked = blocked; api.benLate = [...benLateIds]; api.benArcs = arcs; api.benStubs = arcs;
}
function wireRuntime(api) {
  const cy = api.cy;
  let pending = false;
  const soon = () => {
    if (pending) return;
    pending = true;
    queueMicrotask(() => { pending = false; try { afterLayout(api); } catch (e) { console.warn("map attach layer failed", e); } });
  };
  cy.on("add", "node.fac", soon);
  api.benAfterLayout = soon;
  soon();
}
function wireCollapse(api) {
  const cy = api.cy, closeIds = affiliateParents(api.graph);
  api.benAffiliates = closeIds;
  const kidsOf = new Map();
  for (const n of api.graph.nodes) if (n.tp) (kidsOf.get(n.tp) || kidsOf.set(n.tp, []).get(n.tp)).push(n.id);
  const enforce = () => {
    const vis = new Set(api.visible());
    for (const id of closeIds) if ((kidsOf.get(id) || []).some(k => vis.has(k))) api.collapse(id);
  };
  enforce();
  // one click on a card opens it, zoomed to it; another click on a box you opened closes it again
  let t = 0;
  const mine = new Set();
  const subtree = id => { const out = [id], st = [id]; while (st.length) for (const k of benKids.get(st.pop()) || []) { out.push(k); st.push(k); } return out; };
  api.benFocusGroup = id => {
    const ids = new Set(subtree(id));
    const eles = cy.nodes(".fac").filter(n => ids.has(n.id()));
    if (eles.nonempty()) { cy.stop(true); viewTo(cy, eles, 0.12); }
  };
  document.getElementById("atlas-map").addEventListener("click", ev => {
    if (ev.target.closest('[data-act="reset"], [data-act="expandall"]')) mine.clear();
  }, true);
  cy.on("tap", "node.fac", ev => {
    const id = ev.target.id();
    const vis = new Set(api.visible());
    const kids = kidsOf.get(id) || [];
    if (!kids.length) return;
    const open = kids.some(k => vis.has(k));
    // every coalition now starts open (Zach t833u): a tap on an open box's header (its name band) closes it;
    // a tap elsewhere inside a big open box only selects, so panning around a group does not fold it by accident
    if (open && !mine.has(id) && !closeIds.has(id)) { const b = boxOf(ev.target); if (!(ev.position && ev.position.y <= b.y + 30)) return; }
    clearTimeout(t);
    t = setTimeout(() => {
      const nowOpen = (kidsOf.get(id) || []).some(k => new Set(api.visible()).has(k));
      if (nowOpen) { mine.delete(id); api.collapse(id); }
      else { mine.add(id); api.expand(id); setTimeout(() => api.benFocusGroup(id), 60); }
    }, 260);
  });
  cy.on("dbltap", "node.fac", () => clearTimeout(t));
}

/* ---- 3. hover: light up a box's line of descent, name tooltip --------- */
function wireHover(api) {
  const cy = api.cy, stage = cy.container().closest(".map-stage");
  if (!stage) return;
  const canHover = window.matchMedia("(hover: hover)").matches;
  const byId = new Map(api.graph.nodes.map(n => [n.id, n]));
  const kids = new Map();
  for (const n of api.graph.nodes) if (n.tp) (kids.get(n.tp) || kids.set(n.tp, []).get(n.tp)).push(n.id);
  const below = id => { let c = 0; for (const k of kids.get(id) || []) c += 1 + below(k); return c; };
  const tip = mk("div", "ben-tip"); tip.hidden = true; stage.appendChild(tip);
  let timer = 0, on = null;
  const picked = () => cy.elements(".pick").nonempty() || cy.elements(".hl").filter(e => !e.hasClass("ben-h")).nonempty();
  const LINE = "edge.ln-primary, edge.ln-second, edge.ln-coeq, edge.ln-ancestor, edge.ln-wing, edge.ln-inverted";
  function clear() {
    if (!on) return;
    cy.batch(() => { cy.elements(".ben-h").removeClass("ben-h hl faded"); cy.elements(".ben-hf").removeClass("ben-hf faded"); });
    on = null;
  }
  function lineage(n) {
    const seen = new Set([n.id()]); const edges = new Set();
    const walk = dirUp => {
      const q = [n];
      while (q.length) {
        const x = q.pop();
        const att = cy.edges(".ben-attach").filter(e => e.data(dirUp ? "benP" : "benC") === x.id());
        const es = (dirUp ? x.outgoers(LINE).edges() : x.incomers(LINE).edges()).union(att);
        es.forEach(e => {
          edges.add(e.id());
          const o = e.hasClass("ben-attach") ? cy.getElementById(e.data(dirUp ? "benC" : "benP")) : (dirUp ? e.target() : e.source());
          if (o.empty()) return;
          if (!seen.has(o.id())) { seen.add(o.id()); q.push(o); }
        });
      }
    };
    walk(true); walk(false);
    return { seen, edges };
  }
  function show(n) {
    if (picked()) return;
    clear();
    const { seen, edges } = lineage(n);
    cy.batch(() => {
      const keep = cy.collection();
      seen.forEach(id => keep.merge(cy.getElementById(id)));
      const ln = cy.collection(); edges.forEach(id => ln.merge(cy.getElementById(id)));
      const lit = keep.union(ln).union(keep.ancestors());
      cy.elements(".fac, .box, edge").difference(lit).forEach(e => { if (!e.hasClass("faded")) e.addClass("faded ben-hf"); });
      keep.union(ln).addClass("hl ben-h");
    });
    on = n.id();
  }
  function say(n, ev) {
    const d = byId.get(n.id()); if (!d) { tip.hidden = true; return; }
    const state = d.hist ? "Historical" : d.defunct ? "Defunct" : d.prov ? "Active (provisional)" : "Active";
    const when = d.era || (d.start_year ? `from ${d.start_year}${d.end_year ? " to " + d.end_year : ""}` : "");
    const below_n = below(d.id);
    tip.innerHTML = `<strong></strong><span></span>` + (below_n ? `<span class="t2"></span>` : "");
    tip.querySelector("strong").textContent = d.label;
    tip.querySelector("span").textContent = [state, when].filter(Boolean).join(" · ");
    if (below_n) tip.querySelector(".t2").textContent = `${below_n} factions beneath · double-tap to open or close`;
    const r = stage.getBoundingClientRect();
    tip.hidden = false;
    const x = Math.min(ev.originalEvent.clientX - r.left + 14, r.width - tip.offsetWidth - 8);
    const y = Math.min(ev.originalEvent.clientY - r.top + 16, r.height - tip.offsetHeight - 8);
    tip.style.left = Math.max(6, x) + "px"; tip.style.top = Math.max(6, y) + "px";
  }
  if (canHover) {
  cy.on("mouseover", "node.fac, node.box", ev => {
    const n = ev.target;
    clearTimeout(timer);
    timer = setTimeout(() => { show(n); }, 70);
    say(n, ev);
  });
  cy.on("mousemove", "node.fac, node.box", ev => { if (!tip.hidden) say(ev.target, ev); });
  cy.on("mouseout", "node.fac, node.box", () => { clearTimeout(timer); tip.hidden = true; clear(); });
  }
  cy.on("tap pan zoom", () => { tip.hidden = true; });
  cy.on("tap", ev => {
    if (ev.target !== cy) { clearTimeout(timer); clear(); }
  });
}

/* ---- 4. start-here chips, overview button, hint ----------------------- */
function viewTo(cy, eles, minZ) {
  const bb = eles.boundingBox({ includeLabels: false, includeOverlays: false });
  const w = cy.width(), h = cy.height();
  const fit = Math.min((w - 60) / Math.max(bb.w, 1), (h - 60) / Math.max(bb.h, 1));
  const z = Math.max(minZ, Math.min(1.1, fit));
  const cx = bb.x1 + bb.w / 2;
  const cyy = bb.h * z > h - 60 ? bb.y1 + (h / 2 - 60) / z : bb.y1 + bb.h / 2;   // leave room for the Back bar
  const v = { zoom: z, pan: { x: w / 2 - z * cx, y: h / 2 - z * cyy } };
  if (reducedMotion()) cy.viewport(v); else cy.animate({ zoom: v.zoom, pan: v.pan, duration: 450 });
}
function overviewView(cy) {
  const eles = cy.nodes(".zone, .fac, .box");
  if (eles.empty()) return;
  const bb = eles.boundingBox({ includeLabels: false, includeOverlays: false });
  const w = cy.width(), h = cy.height();
  const z = Math.max(cy.minZoom(), Math.min((w - 30) / bb.w, (h - 30) / bb.h));
  cy.viewport({ zoom: z, pan: { x: w / 2 - z * (bb.x1 + bb.w / 2), y: 18 - z * bb.y1 } });
  cy.style().update();
}
function wireStart(api) {
  const cy = api.cy, root = document.getElementById("atlas-map");
  const form = root.querySelector(".map-controls");
  const stage = cy.container().closest(".map-stage");

  if (form && !form.querySelector(".map-chips")) {
    const groups = api.graph.nodes
      .filter(n => n.layer === "coalition" && !n.hist && !n.retired && n.members > 4 && !/^Foreign:/.test(n.label))
      .sort((a, b) => b.members - a.members).slice(0, 12);
    const chips = mk("div", "map-chips"); chips.setAttribute("role", "group"); chips.setAttribute("aria-label", "Jump to a group");
    chips.innerHTML = '<span class="b-none">Start with:</span> ';
    for (const g of groups) {
      const b = mk("button", null); b.type = "button"; b.dataset.group = g.id;
      b.textContent = g.label.replace(/\s*\/.*$/, "").replace(/ coalition$/i, "");
      b.title = `${g.label}: ${g.members} entries`;
      chips.appendChild(b); chips.appendChild(document.createTextNode(" "));
    }
    const all = mk("button", "chip-all"); all.type = "button"; all.dataset.group = "*"; all.textContent = "↺ Whole map";
    chips.appendChild(all);
    const bands = form.querySelector(".map-bands");
    (bands || form.querySelector(".map-buttons") || form).after(chips);
    chips.addEventListener("click", ev => {
      const b = ev.target.closest("button[data-group]"); if (!b) return;
      chips.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b && b.dataset.group !== "*"));
      if (b.dataset.group === "*") {
        document.querySelector('.map-buttons [data-act="reset"]')?.click();
        setTimeout(() => { overviewView(cy); }, 120);
        return;
      }
      const id = b.dataset.group;
      api.expand(id);
      setTimeout(() => {
        const n = cy.getElementById(id);
        if (n.nonempty()) viewTo(cy, n.union(n.descendants()), 0.7);
        else api.selectNode(id);
        stage.scrollIntoView({ block: "nearest" });
      }, 90);
    });
  }

  if (stage && !stage.querySelector(".map-fit")) {
    const zoom = stage.querySelector(".map-zoom");
    if (zoom) {
      const b = mk("button", "map-fit", "⤢"); b.type = "button"; b.title = "Whole map"; b.setAttribute("aria-label", "Whole map");
      b.addEventListener("click", () => overviewView(cy));
      zoom.appendChild(b);
    }
    const card = stage.querySelector(".map-howto");
    if (card) {
      const hide = (remember) => { card.hidden = true; if (remember) lsSet("atlasMapHowto", "closed"); };
      card.hidden = lsGet("atlasMapHowto") === "closed" || window.matchMedia("(max-width: 760px)").matches;
      card.querySelector(".howto-x").addEventListener("click", () => hide(true));
      card.querySelector(".howto-ok").addEventListener("click", () => hide(true));
      const q = mk("button", "map-help", "?"); q.type = "button"; q.title = "How to read this map"; q.setAttribute("aria-label", "How to read this map");
      q.addEventListener("click", () => { card.hidden = !card.hidden; });
      zoom.appendChild(q);
      setTimeout(() => cy.one("zoom", () => hide(false)), 900);
      document.querySelector(".map-chips")?.addEventListener("click", () => hide(false));
    }
  }
  // first view: the whole map with its big labels, unless the address asks for something specific
  const qs = new URLSearchParams(location.search);
  if (!["f", "open", "from", "e", "expand", "rel"].some(k => qs.get(k))) overviewView(cy);
  setTimeout(() => cy.resize(), 50);
}


/* ---- collapse / expand on phones: a − N button on every open box that
   is large enough on screen, and a Collapse / Expand button at the top
   of the details sheet. Desktop header-tap and double-tap stay as they are. */
function wireBranchControls(api) {
  const cy = api.cy;
  const stage = cy.container().closest(".map-stage") || cy.container().parentElement;
  if (!stage) return;
  const kidsOf = benKids;
  const treeSize = (id, memo = new Map()) => {
    if (memo.has(id)) return memo.get(id);
    let n = 0;
    for (const k of kidsOf.get(id) || []) n += 1 + treeSize(k, memo);
    memo.set(id, n);
    return n;
  };
  const labelOf = id => {
    const d = benNodeById && benNodeById.get(id);
    return (d && d.label) || id;
  };
  const isOpen = id => {
    const kids = kidsOf.get(id) || [];
    if (!kids.length) return false;
    const vis = new Set(api.visible());
    return kids.some(k => vis.has(k)) || (api.expandedIds() || []).includes(id);
  };

  // ---- details sheet: a clear button at the top, always on screen ----
  const panel = document.getElementById("map-panel");
  let panelObs = null;
  const paintPanel = () => {
    if (!panel || panel.hidden) return;
    const old = panel.querySelector(".ben-branch-act");
    const src = panel.querySelector("[data-act=toggle][data-id], [data-act=alldesc][data-id], [data-act=tracefrom][data-id]");
    if (!src || !src.dataset.id) return;
    const id = src.dataset.id;
    const kids = kidsOf.get(id) || [];
    if (!kids.length) return;
    const open = isOpen(id);
    const n = treeSize(id);
    const text = open ? `Collapse  − ${n}` : `Expand  + ${n}`;
    const ob = old && old.querySelector("button");
    if (ob && ob.dataset.id === id && ob.textContent === text) return;     // already painted: touching the sheet again would re-trigger the observer
    if (old) old.remove();
    const row = mk("p", "ben-branch-act");
    const btn = mk("button", "ben-branch-btn");
    btn.type = "button";
    btn.dataset.act = "toggle";
    btn.dataset.id = id;
    btn.textContent = text;
    btn.setAttribute("aria-label", (open ? "Collapse " : "Expand ") + labelOf(id) + `, ${n} factions in its branch`);
    row.appendChild(btn);
    const h2 = panel.querySelector("#map-panel-h") || panel.querySelector("h2");
    if (h2) h2.after(row); else panel.insertBefore(row, panel.firstChild.nextSibling);
    if (panelObs) panelObs.takeRecords();                                   // our own insert is not a reason to paint again (it froze the page on a coalition card)
  };
  if (panel) {
    panelObs = new MutationObserver(paintPanel);
    panelObs.observe(panel, { childList: true, subtree: true });
    paintPanel();
  }

  // ---- on-map − N buttons, kept at least 44 px so a finger can hit them ----
  let layer = stage.querySelector(".ben-collapse-layer");
  if (!layer) {
    layer = mk("div", "ben-collapse-layer");
    layer.setAttribute("aria-hidden", "false");
    stage.appendChild(layer);
  }
  const MIN = 44;
  let raf = 0;
  function place() {
    raf = 0;
    const z = cy.zoom(), pan = cy.pan();
    const cw = cy.width(), ch = cy.height();
    const canvas = cy.container();
    const cr = canvas.getBoundingClientRect(), sr = stage.getBoundingClientRect();
    const ox = cr.left - sr.left, oy = cr.top - sr.top;
    const vis = new Set(api.visible());
    const openIds = [];
    for (const [id, kids] of kidsOf) {
      if (!kids.length || !vis.has(id)) continue;
      if (!(kids.some(k => vis.has(k)) || (api.expandedIds() || []).includes(id))) continue;
      const el = cy.getElementById(id);
      if (el.empty() || !el.visible()) continue;
      const bb = el.boundingBox({ includeLabels: false, includeOverlays: false });
      const x1 = pan.x + z * bb.x1, y1 = pan.y + z * bb.y1;
      const x2 = pan.x + z * bb.x2, y2 = pan.y + z * bb.y2;
      const vx1 = Math.max(0, x1), vy1 = Math.max(0, y1);
      const vx2 = Math.min(cw, x2), vy2 = Math.min(ch, y2);
      const vw = vx2 - vx1, vh = vy2 - vy1;
      if (vw < MIN - 2 || vh < MIN - 2) continue;
      const size = Math.max(MIN, Math.min(52, Math.round(22 + 16 * Math.min(z, 1.5))));
      const pad = 3;
      let left = vx2 - size - pad;
      let top = vy1 + pad;
      left = Math.max(vx1 + pad, Math.min(left, vx2 - size - pad, cw - size - pad));
      top = Math.max(vy1 + pad, Math.min(top, vy2 - size - pad, ch - size - pad));
      // stay clear of the +/− zoom cluster at the top-left of the canvas
      if (left < 56 && top < 130) left = Math.min(vx2 - size - pad, Math.max(58, left));
      openIds.push({ id, n: treeSize(id), left: ox + left, top: oy + top, size });
    }
    const used = new Set();
    for (const item of openIds) {
      used.add(item.id);
      let btn = layer.querySelector(`[data-id="${CSS.escape(item.id)}"]`);
      if (!btn) {
        btn = mk("button", "ben-collapse-btn");
        btn.type = "button";
        btn.dataset.act = "toggle";
        btn.dataset.id = item.id;
        layer.appendChild(btn);
      }
      btn.textContent = "− " + item.n;
      btn.setAttribute("aria-label", "Collapse " + labelOf(item.id) + `, ${item.n} factions in its branch`);
      btn.style.left = Math.round(item.left) + "px";
      btn.style.top = Math.round(item.top) + "px";
      btn.style.width = item.size + "px";
      btn.style.height = item.size + "px";
      btn.hidden = false;
    }
    layer.querySelectorAll(".ben-collapse-btn").forEach(b => { if (!used.has(b.dataset.id)) b.remove(); });
  }
  layer.addEventListener("click", ev => {
    const b = ev.target.closest(".ben-collapse-btn");
    if (!b || !b.dataset.id) return;
    // Mac's toggle already ran (the click bubbles to #atlas-map). Open the details sheet so Expand / Collapse is on screen.
    setTimeout(() => { try { api.selectNode(b.dataset.id, { center: false, focusPanel: false }); } catch (e) {} place(); }, 80);
  });
  const soon = () => { if (!raf) raf = requestAnimationFrame(place); };
  cy.on("zoom pan", soon);
  // not on "render": place() writes DOM, and a render hook would run every frame of a layout and can freeze the page
  const root = document.getElementById("atlas-map");
  if (root) root.addEventListener("click", ev => { if (ev.target.closest("[data-act]")) setTimeout(soon, 50); }, true);
  window.addEventListener("resize", soon);
  setTimeout(place, 0);
  setInterval(place, 800);
}

let benDone = false;
function enhance(api) {
  if (benDone || !api || !api.cy || !api.graph) return;
  benDone = true;
  benNodeById = new Map(api.graph.nodes.map(n => [n.id, n]));
  benKids = new Map();
  for (const n of api.graph.nodes) if (n.tp) (benKids.get(n.tp) || benKids.set(n.tp, []).get(n.tp)).push(n.id);
  benForeign = api.graph.layout && api.graph.layout.foreign;
  benGraph = api.graph;
  try { benStyle(api.cy); } catch (e) { console.warn("map style layer failed", e); }
    try { tagLeaves(api.cy); } catch (e) { console.warn("map leaf layer failed", e); }
  try { wireRuntime(api); } catch (e) { console.warn("map runtime layer failed", e); }
  try { wireCollapse(api); } catch (e) { console.warn("map collapse layer failed", e); }
  try { wireBranchControls(api); } catch (e) { console.warn("map branch controls failed", e); }
  try { wireHover(api); } catch (e) { console.warn("map hover failed", e); }
  try { wireStart(api); } catch (e) { console.warn("map start failed", e); }
}
try { restructurePage(); } catch (e) { console.warn("map page layer failed", e); }
document.addEventListener("atlasmap:ready", ev => enhance(ev.detail));
if (window.atlasMap && window.atlasMap.cy && window.atlasMap.cy.nodes().length) enhance(window.atlasMap);
else {                                       // in case the ready event fired before this file ran
  let tries = 0;
  const poll = setInterval(() => {
    if (benDone || ++tries > 120) { clearInterval(poll); return; }
    if (window.atlasMap && window.atlasMap.cy && window.atlasMap.cy.nodes().length) { clearInterval(poll); enhance(window.atlasMap); }
  }, 250);
}
