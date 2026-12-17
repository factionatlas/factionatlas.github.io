/* Faction Atlas shared page chrome (BP-106).
   Each page carries a short no-JS header menu and footer. This one cached file fills in the
   full menu and the full footer, so the repeated markup lives here instead of on ~70,000 pages.
   Edit the menu or footer here (source: /workspace/ben/factionatlas-tools/shared-chrome/). */
(function () {
  var brand = document.querySelector('.site-head .brand');
  if (!brand) return;
  var R = brand.getAttribute('href') || './';
  if (R === './') R = '';
  var NAV = [['', 'Home'], ['tree/', 'Tree'], ['map/', 'Map'], ['issues/', 'Issues'],
    ['resonance/', 'Resonance'], ['relations/', 'Relations'], ['polls/', 'Polls'],
    ['history/', 'History'], ['freshness/', 'Freshness'], ['about/', 'About & method'],
    ['https://factionatlas.github.io/donate/', 'Donate']];
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function path(u) { try { return new URL(u, location.href).pathname.replace(/index\.html$/, ''); } catch (e) { return u; } }
  var here = path(location.href);
  var ul = document.querySelector('[data-chrome-nav]');
  if (ul) {
    var frag = document.createDocumentFragment();
    NAV.forEach(function (n) {
      var href = /^https?:/.test(n[0]) ? n[0] : (R + n[0] || './');
      var a = el('a', { href: href }, n[1]);
      // Keep the current-page marker the page itself had (stored by apply_shared_chrome.py), so e.g.
      // /map/faction/ still marks Map and /map/ does not, exactly as before the switch.
      var cur = ul.getAttribute('data-chrome-cur');
      if (cur !== null) { if (cur !== '-' && n[0] === cur) a.setAttribute('aria-current', 'page'); }
      else if (path(href) === here) a.setAttribute('aria-current', 'page');
      var li = el('li', {}); li.appendChild(a); frag.appendChild(li);
    });
    ul.textContent = '';
    ul.appendChild(frag);
  }
  var foot = document.querySelector('[data-chrome-foot]');
  if (foot) {
    var stamp = foot.querySelector('.stamp');
    var dev = foot.querySelector('.dev-ai a');
    var stampText = stamp ? stamp.textContent : '';
    var devHref = dev ? dev.getAttribute('href') : R + 'llms.txt';
    function ext(href, text, rel) { return el('a', { 'class': 'ext', href: href, rel: rel || 'external noopener' }, text); }
    var p1 = el('p', {});
    p1.append('A read-only reference generated from the project database. Public sources only; no private personal details. Placements can be wrong and are reviewed \u2014 see ',
      el('a', { href: R + 'about/' }, 'About & method'), '. Not a campaign, an endorsement, or a rating of anyone.');
    var p2 = el('p', { 'class': 'corrections' });
    p2.append('Spot an error? ', ext('https://github.com/factionatlas/factionatlas.github.io/issues/new/choose', 'Report a correction on GitHub'),
      ' or ', ext('https://njump.me/npub1fl5au7wjhkgdhl4tc4nucda2dc56gr2rz6nn4wvx5g7a3uw0tassw6u2gj', 'message us on Nostr'), '.');
    var p3 = el('p', {});
    if (stampText) { p3.append(el('span', { 'class': 'stamp' }, stampText), ' \u00b7 '); }
    p3.append('Text available under ', el('a', { href: 'https://creativecommons.org/licenses/by/4.0/', rel: 'license external noopener' }, 'CC BY 4.0'));
    var p4 = el('p', { 'class': 'dev-ai' }); p4.appendChild(el('a', { href: devHref }, 'For developers and AI'));
    foot.textContent = '';
    foot.append(p1, p2, p3, p4);
  }
})();
