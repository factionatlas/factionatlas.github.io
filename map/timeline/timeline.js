/* Timeline map (/map/timeline/): draws the precomputed era-row layouts as-is (no relayout). */
(async function () {
  const P = window.MapCommon, D = window.TL;
  await document.fonts.ready;
  const fam = Object.fromEntries(D.branches.map(b => [b.id, b]));
  const N = D.nodes;
  const VIEW_LABEL = { default: "Movements", orgs_open: "Organizations open", all_open: "All open" };
  const famOff = new Set();
  let view = "default", cy = null;
  const status = document.getElementById("status");
  const say = (msg, warn) => { status.textContent = msg || ""; status.classList.toggle("warn", !!warn); };

  function years(n) {
    if (n.start_year == null) return "date not recorded";
    let s = (n.circa ? "c. " : "") + n.start_year + (n.provisional_start ? "?" : "");
    if (n.end_year != null) s += "–" + n.end_year + (n.provisional_end ? "?" : "");
    else if (!n.ended && !n.defunct) s += "–";
    return s;
  }
  const dashed = (n) => !!(n.provisional || n.dates_estimated || n.circa);
  // A row's label shows the years the row actually holds (row 5 starts at 1949, though its data label says 1955).
  const eraYears = (e) => {
    if (e.start_year == null || !e.years_label || e.years_label.startsWith(String(e.start_year))) return e.years_label;
    return String(e.start_year) + e.years_label.slice(e.years_label.indexOf(" to "));
  };

  const fitCache = new Map();
  function fit(id) {
    if (!fitCache.has(id)) fitCache.set(id, P.fitLabel(N[id].label, 138, 37, [12, 11.5, 11, 10.5, 10, 9.5, 9], 3, 500));
    return fitCache.get(id);
  }

  function elements(vname) {
    const V = D.views[vname], els = [];
    const W = V.width, G = V.left_gutter;
    V.eras.forEach((e, i) => {
      els.push({ group: "nodes", data: { id: "band~" + e.id, w: W, h: e.y1 - e.y0, fill: i % 2 ? "#F1EBDE" : "#FBF8F2" }, position: { x: W / 2, y: (e.y0 + e.y1) / 2 }, classes: "band" });
      const num = e.id === "undated" ? "" : e.id.replace("era", "") + ". ";
      els.push({ group: "nodes", data: { id: "glab~" + e.id, w: G - 30, h: e.y1 - e.y0, label: num + e.label + (e.years_label ? "\n" + eraYears(e) : "") }, position: { x: G / 2, y: (e.y0 + e.y1) / 2 }, classes: "glab" });
    });
    els.push({ group: "nodes", data: { id: "grule", w: 2, h: V.height }, position: { x: G - 1, y: V.height / 2 }, classes: "grule" });
    const vis = new Set(V.nodes.map(n => n[0]));
    for (const [id, x, y, w, h, lf] of V.nodes) {
      const n = N[id], col = fam[n.family].color;
      if (lf && lf.y1 > lf.y0) {
        P.polyline(els, "life~" + id, [[lf.x, lf.y0], [lf.x, lf.y1]], "life", { col, fam: n.family, owner: id });
        if (lf.end_bar) els.push({ group: "nodes", data: { id: "bar~" + id, col, fam: n.family, owner: id }, position: { x: lf.x, y: lf.y1 }, classes: "endbar" });
      }
    }
    for (const e of V.edges) {
      if (!vis.has(e.s) || !vis.has(e.t)) continue;
      P.polyline(els, `rel~${e.s}~${e.t}~${e.type}`, e.pts, "rel rel-" + e.type, { s: e.s, t: e.t, type: e.type });
    }
    for (const [id, x, y, w, h] of V.nodes) {
      const n = N[id], col = fam[n.family].color, f = fit(id);
      els.push({ group: "nodes", data: { id, label: f.text, fs: f.px, fill: col, ink: P.ink(col), w, h, fam: n.family },
        position: { x: x + w / 2, y: y + h / 2 }, classes: "box" + (dashed(n) ? " prov" : "") + (n.tier === 2 ? " t2" : "") + (n.defunct || n.ended ? " ended" : "") });
      els.push({ group: "nodes", data: { id: "yr~" + id, label: years(n), ink: P.ink(col), fam: n.family, owner: id }, position: { x: x + w / 2, y: y + h - 8.5 }, classes: "yr" });
      if (n.collapse_default && n.hidden_count) {
        const open = (V.expanded_stacks || []).includes(id);
        els.push({ group: "nodes", data: { id: "badge~" + id, label: (open ? "−" : "+") + n.hidden_count, owner: id, open: open ? 1 : 0 },
          position: { x: x + w - 4, y: y + 3 }, classes: "badge" + (open ? " open" : "") });
      }
    }
    return els;
  }

  const style = () => {
    const font = P.font();
    return [
      { selector: "node", style: { "font-family": font, events: "yes", "z-index-compare": "manual" } },
      { selector: "edge", style: { "z-index-compare": "manual" } },
      { selector: "node.band", style: { shape: "rectangle", width: "data(w)", height: "data(h)", "background-color": "data(fill)", "border-width": 0, events: "no", "z-index": 0, label: "" } },
      { selector: "node.glab", style: { shape: "rectangle", width: "data(w)", height: "data(h)", "background-opacity": 0, "border-width": 0, label: "data(label)",
        "text-wrap": "wrap", "text-max-width": "data(w)", "text-justification": "left", "text-halign": "center", "text-valign": "center", "font-size": 17, "font-weight": 700,
        color: "#1E2A2F", "line-height": 1.35, events: "yes", "z-index": 1, "min-zoomed-font-size": 3 } },
      { selector: "node.grule", style: { shape: "rectangle", width: 2, height: "data(h)", "background-color": "#857C6B", "border-width": 0, events: "no", label: "", "z-index": 1 } },
      { selector: "node.pt", style: { width: 0.5, height: 0.5, "background-opacity": 0, "border-width": 0, events: "no", label: "" } },
      { selector: "edge", style: { "curve-style": "straight", "source-endpoint": "0px 0px", "target-endpoint": "0px 0px", "line-cap": "square", "target-arrow-shape": "none" } },
      { selector: "edge.life", style: { "line-color": "data(col)", width: 2, opacity: 0.75, "z-index": 3 } },
      { selector: "node.endbar", style: { shape: "rectangle", width: 14, height: 3, "background-color": "data(col)", "border-width": 0, events: "no", label: "", "z-index": 3 } },
      { selector: "edge.rel", style: { "line-color": "#3b3a35", width: 2.2, opacity: 0.9, "z-index": 6 } },
      { selector: "edge.rel-idea_lineage", style: { "line-style": "dashed", "line-dash-pattern": [7, 5], "line-color": "#5b5a55" } },
      { selector: "node.box", style: { shape: "round-rectangle", "corner-radius": 4, width: "data(w)", height: "data(h)", "background-color": "data(fill)",
        "border-width": 0.7, "border-color": "#333", label: "data(label)", color: "data(ink)", "font-size": "data(fs)", "font-weight": 500, "line-height": 1.12,
        "text-wrap": "wrap", "text-max-width": 150, "text-valign": "center", "text-halign": "center", "text-margin-y": -6.5, "z-index": 10, "min-zoomed-font-size": 4 } },
      { selector: "node.box.prov", style: { "border-style": "dashed", "border-width": 1.8, "border-color": "#111" } },
      { selector: "node.box.ended", style: { "font-style": "italic" } },
      { selector: "node.yr", style: { width: 1, height: 1, "background-opacity": 0, "border-width": 0, label: "data(label)", color: "data(ink)", "font-size": 10, "font-weight": 600,
        "text-valign": "center", "text-halign": "center", events: "no", "z-index": 11, "min-zoomed-font-size": 4, "text-opacity": 0.92 } },
      { selector: "node.badge", style: { shape: "round-rectangle", "corner-radius": 3, width: 30, height: 17, "background-color": "#1E2A2F", "border-width": 1, "border-color": "#fff",
        label: "data(label)", color: "#fff", "font-size": 11, "font-weight": 700, "text-valign": "center", "text-halign": "center", "z-index": 12 } },
      { selector: "node.badge.open", style: { "background-color": "#857C6B" } },
      { selector: ".faded", style: { opacity: 0.13 } },
      { selector: "node.hl", style: { "underlay-color": "#ffbf00", "underlay-opacity": 0.75, "underlay-padding": 9, "underlay-shape": "round-rectangle" } },
      { selector: "node.pick", style: { "border-width": 3.5, "border-color": "#000", "border-style": "solid", "underlay-color": "#ff8f00", "underlay-opacity": 0.6, "underlay-padding": 6 } },
      { selector: "edge.pick", style: { "line-color": "#ff8f00", width: 4, opacity: 1, "z-index": 20 } },
    ];
  };

  function buildCy(vname) {
    const V = D.views[vname];
    if (cy) cy.destroy();
    cy = cytoscape({ container: document.getElementById("cy"), elements: elements(vname), style: style(), layout: { name: "preset" },
      minZoom: 0.02, maxZoom: 3, wheelSensitivity: 0.3, boxSelectionEnabled: false, autoungrabify: true, autounselectify: true, pixelRatio: "auto" });
    cy.on("tap", "node.box", (e) => showBox(e.target.id()));
    cy.on("tap", "node.badge", (e) => stackToggle(e.target.data("owner"), e.target.data("open")));
    cy.on("tap", "edge.rel", (e) => showEdge(e.target));
    cy.on("tap", "node.glab", (e) => jumpTo(e.target.id().split("~")[1]));
    cy.on("tap", (e) => { if (e.target === cy) closePanel(); });
    cy.on("viewport", updateGutter);
    applyFam();
    view = vname;
    document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === vname)));
    drawGutter(V);
  }

  function fitStart() {
    const V = D.views[view], h = cy.height();
    const z = Math.max(cy.minZoom(), (h - 20) / V.height);
    cy.viewport({ zoom: z, pan: { x: 8, y: 10 - 0 * z } });
  }
  function fitAll() { cy.fit(cy.$("node.band"), 10); }

  function setView(vname, keepId) {
    buildCy(vname);
    if (keepId && cy.getElementById(keepId).nonempty()) P.centerOn(cy, cy.getElementById(keepId), 0.9);
    else fitStart();
    say(`${VIEW_LABEL[vname]}: ${D.views[vname].nodes.length} boxes.`);
  }

  // ----- gutter overlay + jump list
  const gutter = document.getElementById("gutter");
  function drawGutter(V) {
    gutter.innerHTML = V.eras.map(e => `<button type="button" data-era="${e.id}">${P.esc((e.id === "undated" ? "" : e.id.replace("era", "") + ". ") + e.label)}<span>${P.esc(e.years_label ? eraYears(e) : "")}</span></button>`).join("");
    const jump = document.getElementById("jump");
    jump.innerHTML = '<span class="b-none">Jump to era:</span>' + V.eras.map(e => `<button type="button" data-era="${e.id}">${P.esc((e.id === "undated" ? "" : e.id.replace("era", "") + ". ") + e.label)} <span class="b-none">${P.esc(e.years_label ? eraYears(e) : "")}</span></button>`).join("");
    updateGutter();
  }
  function updateGutter() {
    if (!cy) return;
    const V = D.views[view], z = cy.zoom(), p = cy.pan();
    const off = p.x + V.left_gutter * z < 40;
    gutter.hidden = !off;
    if (!off) return;
    [...gutter.children].forEach((b, i) => { const e = V.eras[i]; b.style.top = (p.y + e.y0 * z) + "px"; b.style.height = Math.max(0, (e.y1 - e.y0) * z) + "px"; b.style.fontSize = (z < 0.3 ? 0.68 : 0.78) + "rem"; });
  }
  function jumpTo(eraId) {
    const V = D.views[view], e = V.eras.find(x => x.id === eraId); if (!e) return;
    const z = Math.max(cy.zoom(), 0.55);
    cy.animate({ zoom: z, pan: { x: cy.pan().x * (z / cy.zoom()), y: 12 - e.y0 * z } }, { duration: 300 });
    say(`Era row ${e.label}${e.years_label ? ", " + eraYears(e) : ""}.`);
  }
  document.addEventListener("click", (ev) => { const b = ev.target.closest("[data-era]"); if (b && cy) jumpTo(b.dataset.era); });

  // ----- views and stacks
  document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => { closePanel(); setView(b.dataset.view); }));
  function stackToggle(id, open) {
    const n = N[id];
    if (open) { setView("orgs_open", id); say(`Stacks folded again (Organizations open view). ${n.label} shows +${n.hidden_count}.`); }
    else { setView("all_open", id); say(`${n.label} folds ${n.hidden_count} boxes. Stacks open all together in the All open view, so that view is shown.`, true); }
  }

  // ----- families
  const famList = document.getElementById("fam-list");
  famList.innerHTML = D.branches.slice().sort((a, b) => a.order - b.order).map(b => `<label><input type="checkbox" data-fam="${b.id}" checked> <span class="sw" style="background:${b.color}"></span> ${P.esc(b.label)}</label>`).join("") +
    `<p class="b-none" style="margin:.4rem 0 0">Unticked families fade in place. Foreign boxes are left off this map (${D.foreign_left_off.length}).</p>`;
  famList.addEventListener("change", (e) => { const c = e.target.closest("[data-fam]"); if (!c) return; c.checked ? famOff.delete(c.dataset.fam) : famOff.add(c.dataset.fam); applyFam(); });
  function applyFam() {
    if (!cy) return;
    cy.batch(() => {
      cy.elements().removeClass("faded");
      if (!famOff.size) return;
      cy.nodes("[fam]").forEach(n => { if (famOff.has(n.data("fam"))) n.addClass("faded"); });
      cy.edges("[fam]").forEach(e => { if (famOff.has(e.data("fam"))) e.addClass("faded"); });
      cy.edges(".rel").forEach(e => { const s = N[e.data("s")], t = N[e.data("t")]; if (famOff.has(s.family) && famOff.has(t.family)) e.addClass("faded"); });
      cy.nodes(".badge").forEach(b => { if (famOff.has(N[b.data("owner")].family)) b.addClass("faded"); });
    });
  }

  // ----- panel
  const panel = document.getElementById("panel"), body = document.getElementById("panel-body");
  panel.querySelector(".map-close").addEventListener("click", closePanel);
  function closePanel() { panel.hidden = true; if (cy) cy.$(".pick").removeClass("pick"); }
  const nm = (id) => N[id] ? N[id].label : id;
  function showBox(id) {
    const n = N[id], f = fam[n.family], V = D.views[view];
    const era = D.eras.find(e => e.id === n.era);
    cy.$(".pick").removeClass("pick"); cy.getElementById(id).addClass("pick");
    const rows = [
      ["Years", P.esc(years(n)) + (dashed(n) ? " <span class=\"b-none\">(dashed: " + [n.provisional && "guessed", n.dates_estimated && "estimated", n.circa && "circa"].filter(Boolean).join(", ") + ")</span>" : "")],
      ["Era row", era ? P.esc(era.label) : "Start date not recorded"],
      ["Family", `<span class="sw" style="display:inline-block;width:1rem;height:.7rem;background:${f.color};border:.7px solid #333;border-radius:2px"></span> ${P.esc(f.label)}`],
      ["Tier", n.tier === 1 ? "Movement (shown by default)" : "Organization"],
    ];
    if (n.date_basis) {
      const db = n.date_basis.replace(/\b[\w.-]+\/[\w./-]+\.(?:csv|json|md|py)\s*/g, "").trim();
      if (db) rows.push(["Date basis", P.esc(db)]);
    }
    if (n.descent_parents && n.descent_parents.length) rows.push(["Descends from", n.descent_parents.map(p => P.esc(nm(p))).join("; ")]);
    if (n.member_of && n.member_of.length) rows.push(["Member of", n.member_of.map(p => P.esc(nm(p))).join("; ") + ' <span class="b-none">(not drawn as lines)</span>']);
    if (n.collapse_default) rows.push(["Stack", `${P.esc(n.collapse_reason || "")}: +${n.hidden_count} folded${(V.expanded_stacks || []).includes(id) ? " (open in this view)" : ""}`]);
    if (n.in_stack) rows.push(["Folded into", P.esc(nm(n.in_stack))]);
    body.innerHTML = `<h2>${P.esc(n.label)}</h2><dl>${rows.map(r => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join("")}</dl>` +
      `<p class="map-panel-acts"><a href="../../${P.esc(n.url)}">Open the faction page</a></p>`;
    panel.hidden = false;
  }
  function showEdge(edge) {
    const { s, t, type } = edge.data();
    cy.$(".pick").removeClass("pick"); cy.edges(`[line = "${edge.data("line")}"]`).addClass("pick");
    const kind = { descent: "Descent", split: "Split from", merge: "Merger into", idea_lineage: "Idea lineage (dashed)" }[type] || type;
    body.innerHTML = `<h2>${P.esc(kind)}</h2><dl><dt>From</dt><dd><button type="button" class="map-link" data-pick="${P.esc(s)}">${P.esc(nm(s))}</button></dd><dt>To</dt><dd><button type="button" class="map-link" data-pick="${P.esc(t)}">${P.esc(nm(t))}</button></dd></dl>`;
    panel.hidden = false;
  }
  body.addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) goTo(b.dataset.pick); });

  // ----- search
  const items = Object.entries(N).map(([id, n]) => ({ id, label: n.label, sub: (n.start_year != null ? years(n) + " · " : "") + (n.tier === 1 ? "movement" : n.in_stack ? "in a stack" : "organization") }));
  P.search(document.getElementById("map-q"), document.getElementById("q-res"), items, goTo);
  function goTo(id) {
    const inView = (v) => D.views[v].nodes.some(n => n[0] === id);
    let target = view;
    if (!inView(view)) target = ["default", "orgs_open", "all_open"].find(inView);
    if (!target) { say(`${nm(id)} is not drawn on this map.`, true); return; }
    if (target !== view) {
      buildCy(target);
      const n = N[id];
      say(n.in_stack ? `${n.label} is folded in the ${nm(n.in_stack)} stack. Stacks open all together in the All open view, so that view is shown.` : `Opened the ${VIEW_LABEL[target]} view to show ${n.label}.`, !!n.in_stack);
    } else say(`Found ${nm(id)}.`);
    const ele = cy.getElementById(id);
    P.centerOn(cy, ele, 0.9); P.flash(cy, ele); showBox(id);
  }

  buildCy("default"); fitStart();
  say(`Movements view: ${D.views.default.nodes.length} boxes in eight era rows. Drag to pan, wheel or pinch to zoom, tap a box for details.`);
  window.__tl = { get cy() { return cy; }, setView, goTo, jumpTo, fitAll };
})();
