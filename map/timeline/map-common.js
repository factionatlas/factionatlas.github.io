/* Shared helpers for the Faction Atlas timeline and coalitions maps. */
(function () {
  const P = {};
  const cvs = document.createElement("canvas").getContext("2d");
  P.font = () => getComputedStyle(document.documentElement).getPropertyValue("--f-ui").trim() || "system-ui, sans-serif";
  P.measure = (s, px, weight) => { cvs.font = `${weight || 500} ${px}px ${P.font()}`; return cvs.measureText(s).width; };
  /* Wrap a label into lines that fit maxW, trying sizes until it fits maxLines and maxH. */
  P.fitLabel = function (text, maxW, maxH, sizes, maxLines, weight) {
    for (const px of sizes) {
      const lines = P.wrap(text, maxW, px, weight);
      if (lines && lines.length <= maxLines && lines.length * px * 1.12 <= maxH) return { text: lines.join("\n"), px, lines: lines.length, ok: true };
    }
    const px = sizes[sizes.length - 1];
    let lines = P.wrap(text, maxW, px, weight, true).slice(0, maxLines);
    let last = lines[lines.length - 1];
    while (last.length > 1 && P.measure(last + "…", px, weight) > maxW) last = last.slice(0, -1);
    lines[lines.length - 1] = last + "…";
    return { text: lines.join("\n"), px, lines: lines.length, ok: false };
  };
  P.wrap = function (text, maxW, px, weight, force) {
    const words = String(text).split(/\s+/), lines = [];
    let cur = "";
    for (let w of words) {
      const t = cur ? cur + " " + w : w;
      if (P.measure(t, px, weight) <= maxW) { cur = t; continue; }
      if (cur) lines.push(cur);
      if (P.measure(w, px, weight) > maxW) {           // long word: break after a hyphen, else hard break
        const parts = w.split(/(?<=-)/);
        if (parts.length > 1) { cur = ""; for (const p of parts) { const t2 = cur + p; if (P.measure(t2, px, weight) <= maxW) cur = t2; else { if (cur) lines.push(cur); cur = p; } } if (P.measure(cur, px, weight) <= maxW) continue; }
        if (!force) return null;
        cur = w;
      } else cur = w;
    }
    if (cur) lines.push(cur);
    return lines;
  };
  P.lum = (hex) => { const h = hex.replace("#", ""); const c = [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  P.ink = (hex) => (P.lum(hex) < 0.36 ? "#ffffff" : "#1E2A2F");
  P.shade = (hex, f) => { const h = hex.replace("#", ""); return "#" + [0, 2, 4].map(i => Math.round(parseInt(h.substr(i, 2), 16) * f).toString(16).padStart(2, "0")).join(""); };
  P.esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  /* Polyline as invisible point nodes joined by straight edges: every drawn segment is exactly one H or V run. */
  P.polyline = function (els, id, pts, cls, data) {
    const pid = (k) => `${id}~p${k}`;
    pts.forEach((p, k) => els.push({ group: "nodes", data: { id: pid(k) }, position: { x: p[0], y: p[1] }, classes: "pt" }));
    for (let k = 0; k + 1 < pts.length; k++) {
      els.push({ group: "edges", data: Object.assign({ id: `${id}~s${k}`, source: pid(k), target: pid(k + 1), line: id }, data || {}), classes: cls });
    }
  };
  /* +/- and fit buttons, styled by the copied live .map-zoom rules. */
  P.zoomButtons = function (stage, cy, fit) {
    const box = document.createElement("div");
    box.className = "map-zoom"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Zoom");
    box.innerHTML = '<button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" class="map-fit" data-z="fit" title="Whole map" aria-label="Whole map">⤢</button>';
    box.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-z]"); if (!b) return;
      const k = b.dataset.z;
      if (k === "fit") return fit();
      const z = Math.max(cy.minZoom(), Math.min(cy.maxZoom(), cy.zoom() * (k === "in" ? 1.35 : 1 / 1.35)));
      cy.zoom({ level: z, renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
    });
    stage.appendChild(box);
  };
  /* Search box with a results list (live .map-q-results look). items: [{id,label,sub}] ; onPick(id) */
  P.search = function (input, list, items, onPick) {
    let sel = -1, hits = [];
    const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
    const draw = () => {
      list.innerHTML = hits.map((h, i) => `<li role="option" data-go="${P.esc(h.id)}" aria-selected="${i === sel}">${P.esc(h.label)}${h.sub ? ` <span class="b-none">${P.esc(h.sub)}</span>` : ""}</li>`).join("");
      list.hidden = !hits.length;
    };
    input.addEventListener("input", () => {
      const q = norm(input.value.trim());
      if (!q) { hits = []; draw(); return; }
      const starts = [], has = [];
      for (const it of items) { const l = norm(it.label); if (l.startsWith(q)) starts.push(it); else if (l.includes(q)) has.push(it); }
      hits = starts.concat(has).slice(0, 12); sel = hits.length ? 0 : -1; draw();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { sel = Math.min(hits.length - 1, sel + 1); draw(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { sel = Math.max(0, sel - 1); draw(); e.preventDefault(); }
      else if (e.key === "Enter" && hits[sel]) { pick(hits[sel].id); }
      else if (e.key === "Escape") { hits = []; draw(); }
    });
    list.addEventListener("click", (e) => { const li = e.target.closest("[data-go]"); if (li) pick(li.dataset.go); });
    function pick(id) { const it = items.find(i => i.id === id); input.value = it ? it.label : ""; hits = []; draw(); onPick(id); }
  };
  P.flash = function (cy, ele) {
    cy.$(".hl").removeClass("hl");
    ele.addClass("hl");
    setTimeout(() => ele.removeClass("hl"), 2600);
  };
  P.centerOn = function (cy, ele, minZoom) {
    const z = Math.max(cy.zoom(), minZoom || 0.9);
    const pos = ele.position();
    cy.animate({ zoom: z, pan: { x: cy.width() / 2 - pos.x * z, y: cy.height() / 2 - pos.y * z } }, { duration: 350 });
  };
  window.MapCommon = P;
})();
