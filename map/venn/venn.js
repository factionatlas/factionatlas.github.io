/* Coalitions and subfactions map (/map/venn/): draws the precomputed set outlines as-is (no relayout). */
(async function () {
  const P = window.MapCommon, D = window.VN;
  await document.fonts.ready;
  const VIEW_LABEL = { six: "Six sets", default: "All living sets", all_open: "All open" };
  const REL = { alliance: ["#2e7d32", 5, "solid"], friendly: ["#43a047", 3, "solid"], neutral: ["#8a8a8a", 3, "dotted"], feuding: ["#e67e22", 3, "dashed"], hostile: ["#c62828", 5, "dashed"] };
  let view = "six", cy = null, V = null, setById = {}, boxById = {};
  const setOff = new Set();
  const status = document.getElementById("status");
  const say = (msg, warn) => { status.textContent = msg || ""; status.classList.toggle("warn", !!warn); };
  const labelFix = { set: 0, lens: 0 };

  function polyPoints(s) {
    const loop = s.outline[0];
    return loop.flatMap(([x, y]) => [(2 * (x - s.x) / s.w - 1), (2 * (y - s.y) / s.h - 1)]).map(v => +v.toFixed(5));
  }
  function boxColor(b) {
    let best = null;
    for (const id of b.set_ids) { const s = setById[id]; if (s && (!best || s.level > best.level)) best = s; }
    return best ? best.color : "#9e9e9e";
  }
  function elements() {
    const els = [];
    labelFix.set = 0; labelFix.lens = 0;
    const sets = V.sets.slice().sort((a, b) => a.level - b.level);
    // label collisions in the data (two sets with the same label_at): nudge the later label right along its own label line
    const placed = [];
    labelFix.nudged = [];
    const labelPos = {};
    for (const s of V.sets.slice().sort((a, b) => a.level - b.level || a.label_at[0] - b.label_at[0])) {
      const px = s.top_level ? 13 : 12; let x = s.label_at[0]; const y = s.label_at[1], w = P.measure(s.label, px, 700);
      for (const q of placed) if (Math.abs(q.y - y) < 14 && x < q.x + q.w + 6 && q.x < x + w) { x = q.x + q.w + 14; }
      if (x !== s.label_at[0]) labelFix.nudged.push(`${s.label} (+${Math.round(x - s.label_at[0])}px, collided with another set's label)`);
      placed.push({ x, y, w }); labelPos[s.id] = x;
    }
    for (const s of sets) {
      const d = { id: "set~" + s.id, sid: s.id, w: s.w, h: s.h, col: s.color, z: 2 + s.level, bw: s.top_level ? 3 : 2 };
      const cls = ["set", s.top_level ? "top" : "sub"];
      if (s.outline) { d.pts = polyPoints(s); cls.push("poly"); }
      els.push({ group: "nodes", data: d, position: { x: s.x + s.w / 2, y: s.y + s.h / 2 }, classes: cls.join(" ") });
      // set label at label_at (top-left anchor of the label line); shrink only if it would overrun the set's width
      const lx = labelPos[s.id], px0 = s.top_level ? 13 : 12, room = s.x + s.w - lx - 8;
      let px = px0; while (px > 8 && P.measure(s.label, px, 700) > room) px -= 0.5;
      if (px < px0) labelFix.set++;
      els.push({ group: "nodes", data: { id: "slab~" + s.id, sid: s.id, label: s.label, fs: px, ink: P.shade(s.color, 0.62), z: 30 + s.level },
        position: { x: lx, y: s.label_at[1] - 2 }, classes: "slab" + (s.top_level ? " top" : "") });
    }
    V.lenses.filter(l => l.top_level).forEach((l, i) => {
      els.push({ group: "nodes", data: { id: "lens~" + i, label: l.label, sids: l.set_ids }, position: { x: l.label_at[0], y: l.label_at[1] - 2 }, classes: "lens" });
    });
    if (V.outside) {
      const o = V.outside;
      els.push({ group: "nodes", data: { id: "tray", w: o.w, h: o.h }, position: { x: o.x + o.w / 2, y: o.y + o.h / 2 }, classes: "tray" });
      els.push({ group: "nodes", data: { id: "tray-lab", label: o.label }, position: { x: o.x + 6, y: o.y + 3 }, classes: "slab traylab" });
    }
    for (const r of V.relations) {
      const st = REL[r.level] || ["#555", 2, "solid"];
      P.polyline(els, `rel~${r.s}~${r.t}`, r.pts, "rel", { col: st[0], rw: st[1], ls: st[2], s: r.s, t: r.t, level: r.level });
    }
    for (const b of V.boxes) {
      const col = boxColor(b), f = P.fitLabel(b.label, b.w - 8, b.h - 4, [12, 11.5, 11, 10.5, 10, 9.5, 9], 3, 500);
      els.push({ group: "nodes", data: { id: b.id, label: f.text, fs: f.px, fill: col, ink: P.ink(col), w: b.w, h: b.h },
        position: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, classes: "box" + (b.set_ids.length ? "" : " traybox") });
      if (b.hidden_count) {
        const open = !b.collapsed;
        els.push({ group: "nodes", data: { id: "badge~" + b.id, owner: b.id, open: open ? 1 : 0, label: (open ? "−" : "+") + b.hidden_count }, position: { x: b.x + b.w - 4, y: b.y + 3 }, classes: "badge" + (open ? " open" : "") });
      }
    }
    return els;
  }
  const style = () => [
    { selector: "node", style: { "font-family": P.font(), "z-index-compare": "manual" } },
    { selector: "edge", style: { "z-index-compare": "manual", "curve-style": "straight", "source-endpoint": "0px 0px", "target-endpoint": "0px 0px", "line-cap": "square" } },
    { selector: "node.set", style: { shape: "rectangle", width: "data(w)", height: "data(h)", "background-color": "data(col)", "background-opacity": 0.075,
      "border-width": "data(bw)", "border-color": "data(col)", "border-opacity": 0.95, label: "", "z-index": "data(z)" } },
    { selector: "node.set.poly", style: { shape: "polygon", "shape-polygon-points": "data(pts)" } },
    { selector: "node.set.sub", style: { "background-opacity": 0.06 } },
    { selector: "node.slab", style: { width: 1, height: 1, "background-opacity": 0, "border-width": 0, label: "data(label)", "font-size": "data(fs)", "font-weight": 700,
      color: "data(ink)", "text-halign": "right", "text-valign": "bottom", events: "no", "z-index": "data(z)", "min-zoomed-font-size": 4 } },
    { selector: "node.slab.top", style: { "font-size": "data(fs)", "font-weight": 800 } },
    { selector: "node.lens", style: { width: 1, height: 1, "background-opacity": 0, "border-width": 0, label: "data(label)", "font-size": 11, "font-style": "italic", "font-weight": 600,
      color: "#1E2A2F", "text-halign": "center", "text-valign": "top", "text-background-color": "#FBF8F2", "text-background-opacity": 0.9, "text-background-padding": 2,
      "text-background-shape": "roundrectangle", "text-border-width": 1, "text-border-color": "#857C6B", "text-border-opacity": 1, events: "no", "z-index": 60, "min-zoomed-font-size": 4 } },
    { selector: "node.tray", style: { shape: "rectangle", width: "data(w)", height: "data(h)", "background-color": "#ECE5D6", "background-opacity": 0.5, "border-width": 1.5,
      "border-style": "dashed", "border-color": "#857C6B", label: "", "z-index": 1, events: "no" } },
    { selector: "node.traylab", style: { color: "#4F5B5F", "font-size": 12, "z-index": 31 } },
    { selector: "node.pt", style: { width: 0.5, height: 0.5, "background-opacity": 0, "border-width": 0, events: "no", label: "" } },
    { selector: "edge.rel", style: { "line-color": "data(col)", width: "data(rw)", "line-style": "data(ls)", opacity: 0.85, "z-index": 70, display: "none" } },
    { selector: "edge.rel.on", style: { display: "element" } },
    { selector: "node.box", style: { shape: "round-rectangle", "corner-radius": 4, width: "data(w)", height: "data(h)", "background-color": "data(fill)", "border-width": 0.7, "border-color": "#333",
      label: "data(label)", color: "data(ink)", "font-size": "data(fs)", "font-weight": 500, "line-height": 1.12, "text-wrap": "wrap", "text-max-width": 400,
      "text-valign": "center", "text-halign": "center", "z-index": 50, "min-zoomed-font-size": 4 } },
    { selector: "node.badge", style: { shape: "round-rectangle", "corner-radius": 3, width: 30, height: 17, "background-color": "#1E2A2F", "border-width": 1, "border-color": "#fff",
      label: "data(label)", color: "#fff", "font-size": 11, "font-weight": 700, "text-valign": "center", "text-halign": "center", "z-index": 55 } },
    { selector: "node.badge.open", style: { "background-color": "#857C6B" } },
    { selector: "node.set.faded", style: { "background-opacity": 0.015, "border-opacity": 0.18 } },
    { selector: "node.slab.faded, node.box.faded, node.badge.faded, node.lens.faded", style: { opacity: 0.16 } },
    { selector: "node.box.hl", style: { "underlay-color": "#ffbf00", "underlay-opacity": 0.75, "underlay-padding": 9, "underlay-shape": "round-rectangle" } },
    { selector: "node.set.hl", style: { "border-width": 6, "border-color": "#ff8f00" } },
    { selector: "node.box.pick", style: { "border-width": 3.5, "border-color": "#000", "underlay-color": "#ff8f00", "underlay-opacity": 0.6, "underlay-padding": 6 } },
    { selector: "node.set.pick", style: { "border-width": 5, "border-color": "#ff8f00", "border-opacity": 1, "background-opacity": 0.16 } },
  ];

  function build(vname) {
    view = vname; V = D.views[vname];
    setById = Object.fromEntries(V.sets.map(s => [s.id, s])); boxById = Object.fromEntries(V.boxes.map(b => [b.id, b]));
    if (cy) cy.destroy();
    cy = cytoscape({ container: document.getElementById("cy"), elements: elements(), style: style(), layout: { name: "preset" },
      minZoom: 0.03, maxZoom: 3, wheelSensitivity: 0.3, boxSelectionEnabled: false, autoungrabify: true, autounselectify: true });
    cy.on("tap", "node.box", (e) => showBox(e.target.id()));
    cy.on("tap", "node.badge", (e) => stackToggle(e.target.data("owner"), e.target.data("open")));
    cy.on("tap", "node.set", (e) => showSet(e.target.data("sid")));
    cy.on("tap", (e) => { if (e.target === cy) closePanel(); });
    document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === vname)));
    applyRel(); drawSetList(); applySets();
  }
  function fitAll() { cy.fit(undefined, 12); }
  function setView(vname, focusId) {
    closePanel(); build(vname);
    if (focusId && cy.getElementById(focusId).nonempty()) P.centerOn(cy, cy.getElementById(focusId), 0.9); else fitAll();
    say(`${VIEW_LABEL[vname]}: ${V.sets.length} sets, ${V.boxes.length} boxes drawn${V.hidden.length ? `, ${V.hidden.length} folded in stacks` : ""}.`);
  }
  document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => setView(b.dataset.view)));

  function stackToggle(id, open) {
    const label = (D.names[id] || {}).label || id;
    if (open) { setView("default", id); say(`Stacks folded again (All living sets view).`); }
    else { setView("all_open", id); say(`Stacks open all together in the All open view, so that view is shown for the ${label} stack.`, true); }
  }

  // relations overlay
  const relT = document.getElementById("rel-toggle");
  relT.addEventListener("change", applyRel);
  function applyRel() { if (cy) cy.edges(".rel").toggleClass("on", relT.checked); }

  // set filter: dim in place
  const setList = document.getElementById("set-list");
  function drawSetList() {
    const kids = {}; V.sets.forEach(s => (kids[s.parent_set || ""] ||= []).push(s));
    const rows = [];
    const walk = (pid, depth) => (kids[pid] || []).sort((a, b) => a.label.localeCompare(b.label)).forEach(s => {
      rows.push(`<label style="padding-left:${depth * 1.1}rem"><input type="checkbox" data-set="${s.id}" ${setOff.has(s.id) ? "" : "checked"}> <span class="sw" style="background:${s.color}"></span> ${P.esc(s.label)}</label>`);
      walk(s.id, depth + 1);
    });
    walk("", 0);
    setList.innerHTML = `<p style="margin:0 0 .3rem"><button type="button" data-all="1">All</button> <button type="button" data-all="0">None</button></p>` + rows.join("") +
      `<p class="b-none" style="margin:.4rem 0 0">Unticked sets dim in place and keep their space. A box dims when none of its sets are ticked.</p>`;
  }
  setList.addEventListener("change", (e) => { const c = e.target.closest("[data-set]"); if (!c) return; c.checked ? setOff.delete(c.dataset.set) : setOff.add(c.dataset.set); applySets(); });
  setList.addEventListener("click", (e) => { const b = e.target.closest("[data-all]"); if (!b) return; setOff.clear(); if (b.dataset.all === "0") V.sets.forEach(s => setOff.add(s.id)); drawSetList(); applySets(); });
  function applySets() {
    if (!cy) return;
    cy.batch(() => {
      cy.nodes().removeClass("faded");
      if (!setOff.size) return;
      cy.nodes(".set, .slab").forEach(n => { if (n.data("sid") && setOff.has(n.data("sid"))) n.addClass("faded"); });
      for (const b of V.boxes) if (b.set_ids.length && b.set_ids.every(s => setOff.has(s))) { cy.getElementById(b.id).addClass("faded"); cy.getElementById("badge~" + b.id).addClass("faded"); }
      cy.nodes(".lens").forEach(n => { if (n.data("sids").some(s => setOff.has(s))) n.addClass("faded"); });
    });
  }

  // panel
  const panel = document.getElementById("panel"), body = document.getElementById("panel-body");
  panel.querySelector(".map-close").addEventListener("click", closePanel);
  function closePanel() { panel.hidden = true; if (cy) cy.$(".pick").removeClass("pick"); }
  const setName = (id) => (setById[id] || D.views.default.sets.find(s => s.id === id) || { label: id }).label;
  const nm = (id) => (D.names[id] || {}).label || setName(id);
  function showBox(id) {
    const b = boxById[id];
    cy.$(".pick").removeClass("pick"); cy.getElementById(id).addClass("pick");
    const kind = { wing: "member of", membership: "member of (sourced)", through: "through" };
    const basis = (b.basis || []).map(x => `<li><button type="button" class="map-link" data-set-go="${P.esc(x.set)}">${P.esc(setName(x.set))}</button> <span class="b-none">${P.esc(kind[x.kind] || x.kind)}</span>` +
      (x.sources && x.sources.length ? `<br><span class="b-none">${x.sources.map(s => typeof s === "string" ? P.esc(s) : P.esc(s.title || s.url || "")).join("; ")}</span>` : "") + `</li>`).join("");
    const rows = [["Layer", P.esc(b.layer)], ["Side", P.esc(b.band || "")]];
    if (b.hidden_count) rows.push(["Stack", `+${b.hidden_count} folded${b.collapsed ? "" : " (open in this view)"}`]);
    if (b.in_stack) rows.push(["Folded into", P.esc(nm(b.in_stack))]);
    body.innerHTML = `<h2>${P.esc(b.label)}</h2><dl>${rows.map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join("")}</dl>` +
      `<h3>In ${b.set_ids.length} set${b.set_ids.length === 1 ? "" : "s"}</h3>` + (basis ? `<ul>${basis}</ul>` : `<p class="b-none">In no living set (outside tray).</p>`) +
      `<p class="map-panel-acts"><a href="../../${P.esc(b.url)}">Open the faction page</a></p>`;
    panel.hidden = false;
  }
  function showSet(sid) {
    const s = setById[sid];
    cy.$(".pick").removeClass("pick"); cy.getElementById("set~" + sid).addClass("pick");
    const lens = V.lenses.filter(l => l.set_ids.includes(sid));
    const rows = [["Members", `${s.member_count} (direct ${s.direct_count})`], ["Layer", P.esc(s.layer)],
      ["Shape", s.outline ? "L-shape or other right-angled outline" : "rectangle"]];
    if (s.parent_set) rows.push(["Inside", `<button type="button" class="map-link" data-set-go="${P.esc(s.parent_set)}">${P.esc(setName(s.parent_set))}</button>`]);
    if (s.island) rows.push(["Island", s.top_level ? "a top-level set drawn on its own, below the main diagram" : "drawn inside its island set, below the main diagram"]);
    if (s.placeholder_no_member_factions) rows.push(["Note", "no member factions yet; drawn with one empty tile"]);
    body.innerHTML = `<h2>${P.esc(s.label)}</h2><dl>${rows.map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join("")}</dl>` +
      (lens.length ? `<h3>Overlaps</h3><ul>${lens.map(l => `<li>${l.set_ids.filter(x => x !== sid).map(x => P.esc(setName(x))).join(" + ")} <span class="b-none">${l.count} shared</span></li>`).join("")}</ul>` : "") +
      `<p class="map-panel-acts"><a href="../../${P.esc(s.url)}">Open the faction page</a></p>`;
    panel.hidden = false;
  }
  body.addEventListener("click", (e) => { const b = e.target.closest("[data-set-go]"); if (b) goTo("set~" + b.dataset.setGo); });

  // search over boxes (all views) and sets
  const items = [];
  for (const [id, n] of Object.entries(D.names)) items.push({ id, label: n.label, sub: "faction" });
  for (const s of D.views.default.sets) items.push({ id: "set~" + s.id, label: s.label, sub: s.top_level ? "top-level set" : "set" });
  P.search(document.getElementById("map-q"), document.getElementById("q-res"), items, goTo);
  function has(vname, id) { const W = D.views[vname]; return id.startsWith("set~") ? W.sets.some(s => "set~" + s.id === id) : W.boxes.some(b => b.id === id); }
  function goTo(id) {
    if (!id.startsWith("set~") && !D.names[id] && D.views.default.sets.some(s => s.id === id)) id = "set~" + id;
    let target = view;
    if (!has(view, id)) target = ["six", "default", "all_open"].filter(v => v !== view).find(v => has(v, id) && (v !== "all_open" || !has("default", id))) || ["default", "all_open"].find(v => has(v, id));
    if (!target) { say(`${nm(id.replace("set~", ""))} is not drawn in any view.`, true); return; }
    if (target !== view) {
      build(target);
      const folded = target === "all_open";
      say(folded ? `${nm(id)} is folded in a stack. Stacks open all together in the All open view, so that view is shown.` : `${nm(id.replace("set~", ""))} is not in the six-set view; switched to ${VIEW_LABEL[target]}.`, folded);
    } else say(`Found ${nm(id.replace("set~", ""))}.`);
    const ele = cy.getElementById(id);
    if (id.startsWith("set~")) { cy.animate({ fit: { eles: ele, padding: 30 } }, { duration: 350 }); showSet(id.slice(4)); }
    else { P.centerOn(cy, ele, 0.9); showBox(id); }
    P.flash(cy, ele);
  }

  build("six"); fitAll();
  say(`${VIEW_LABEL.six}: ${V.sets.length} sets, ${V.boxes.length} boxes. Drag to pan, wheel or pinch to zoom, tap a box or a set for details.`);
  window.__vn = { get cy() { return cy; }, setView, goTo, fitAll, labelFix, get view() { return view; } };
})();
