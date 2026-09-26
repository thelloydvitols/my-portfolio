/* The evidence board: turns the pictures in the evidence log into pinned prints
   on a cork board, joined by string, each one opening a close-up when clicked.

   Each page can lay out its own board (on big screens). In the page:
     <div class="figs" data-board="free" data-h="98">   board is 100 wide, 98 tall
     <figure id="final" data-at="34 32 32">             left, top, width (board units)
             data-tilt="-1"                              lean in degrees (optional)
             data-to="grid expo"                         string to these ids (optional)
             data-string="black"                         string colour: red (default) or black
             data-pins="edges"                           strings meet it on the nearest side, not one top pin
     <div class="note" data-at="62 76 14">...</div>     an index card pinned to the board
   Pages without data-board get a simple layout, strung in order. */
(function () {
  const figs = document.querySelector('.log .figs');
  if (!figs) return;
  const pieces = [...figs.children].filter(el => el.matches('.note') || el.querySelector('img,video'));
  const items = pieces.filter(el => el.matches('figure'));
  if (!items.length) return;

  const free = figs.dataset.board === 'free';
  const boardH = parseFloat(figs.dataset.h) || 100;

  const frame = document.createElement('div');
  frame.className = 'board-frame';
  const board = document.createElement('div');
  board.className = 'board';
  frame.appendChild(board);
  figs.replaceWith(frame);

  // each print: a slight lean, a pin, and a click to open the close-up
  const tilts = [-2.5, 1.8, -1.2, 2.6, -2, 1.1, -2.8, 2.2];
  pieces.forEach((f, i) => {
    f.style.setProperty('--tilt', (f.dataset.tilt ?? tilts[i % tilts.length]) + 'deg');
    if (!f.matches('figure')) return;
    f.classList.add('print');
    f.tabIndex = 0;
    f.setAttribute('role', 'button');
    f.setAttribute('aria-label', 'Take a closer look: ' + (f.querySelector('figcaption')?.textContent || 'evidence photo'));
    const v = f.querySelector('video');
    if (v) { v.removeAttribute('controls'); v.preload = 'metadata'; f.classList.add('is-video'); }
    f.addEventListener('click', () => open(items.indexOf(f)));
    f.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(items.indexOf(f)); } });
  });

  // which pins the string joins: the page's own links, or everything in order
  const byId = id => pieces.find(p => p.id === id);
  let links = [];
  pieces.forEach(p => (p.dataset.to || '').split(/\s+/).filter(Boolean).forEach(id => {
    if (byId(id)) links.push({ a: p, b: byId(id), colour: p.dataset.string || 'red' });
  }));
  if (!links.length) links = items.slice(1).map((b, i) => ({ a: items[i], b, colour: 'red' }));

  const svgNS = 'http://www.w3.org/2000/svg';
  const PIN_DEFS = '<defs><radialGradient id="pin-head" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#B8413A"/><stop offset=".45" stop-color="#8E1616"/><stop offset="1" stop-color="#4A0A0C"/></radialGradient>'
    + '<filter id="pin-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.6"/></filter></defs>';
  const string = document.createElementNS(svgNS, 'svg');
  string.setAttribute('class', 'string');
  string.setAttribute('aria-hidden', 'true');

  // big screens: the page's own layout. Smaller screens: columns, reading across.
  let mode = '';
  function layout() {
    const cols = innerWidth > 1000 ? 3 : innerWidth > 620 ? 2 : 1;
    const want = free && cols === 3 ? 'free' : 'cols' + cols;
    if (want !== mode) {
      mode = want;
      board.innerHTML = '';
      board.classList.toggle('free', mode === 'free');
      if (mode === 'free') {
        board.style.aspectRatio = `100 / ${boardH}`;
        pieces.forEach(p => {
          const [x, y, w] = (p.dataset.at || '0 0 25').split(/\s+/).map(Number);
          Object.assign(p.style, { left: x + '%', top: (y / boardH * 100) + '%', width: w + '%' });
          board.appendChild(p);
        });
      } else {
        board.style.aspectRatio = '';
        pieces.forEach(p => { p.style.left = p.style.top = p.style.width = ''; });
        const columns = Array.from({ length: cols }, () => board.appendChild(Object.assign(document.createElement('div'), { className: 'col' })));
        pieces.forEach((p, i) => columns[i % cols].appendChild(p));
      }
      board.appendChild(string);
    }
    drawString();
  }

  // string from pin to pin, sagging a little between them
  const pinOf = p => ({ x: p.offsetLeft + p.offsetWidth / 2, y: p.offsetTop + 12 });
  // a piece with data-pins="edges" (like the final model) takes each string on the
  // corner or side nearest to where it comes from, with its own pin there
  const edgePins = p => {
    const x = p.offsetLeft, y = p.offsetTop, w = p.offsetWidth, h = p.offsetHeight * .82;
    return [[.5, 0], [0, 0], [1, 0], [0, .5], [1, .5], [0, 1], [.5, 1], [1, 1]]
      .map(([u, v]) => ({ x: x + 14 + (w - 28) * u, y: y + 12 + (h - 24) * v }));
  };
  const nearest = (p, from) => p.dataset.pins === 'edges'
    ? edgePins(p).reduce((best, e) => Math.hypot(e.x - from.x, e.y - from.y) < Math.hypot(best.x - from.x, best.y - from.y) ? e : best)
    : pinOf(p);
  function drawString() {
    string.setAttribute('viewBox', `0 0 ${board.clientWidth} ${board.clientHeight}`);
    let out = '';
    const extra = [];
    // one column (phones): pins only, or the string would run straight through every picture
    if (mode !== 'cols1') links.forEach(({ a, b, colour }) => {
      const p = nearest(a, pinOf(b)), q = nearest(b, p);
      if (b.dataset.pins === 'edges') extra.push(q);
      if (a.dataset.pins === 'edges') extra.push(p);
      const sag = Math.min(Math.hypot(q.x - p.x, q.y - p.y) * .1, 60);
      const d = `M${p.x} ${p.y} Q${(p.x + q.x) / 2} ${(p.y + q.y) / 2 + sag} ${q.x} ${q.y}`;
      out += `<path class="shadow" d="${d}" transform="translate(2 5)"/><path class="${colour}" d="${d}"/>`;
    });
    // push pins: a soft shadow on the board, a domed head lit from the top left
    out += pieces.filter(p => mode === 'cols1' || p.dataset.pins !== 'edges').map(pinOf).concat(extra).map(p =>
      `<ellipse class="pin-shadow" cx="${p.x + 3}" cy="${p.y + 5}" rx="7" ry="5.5"/>`
      + `<circle class="pin" cx="${p.x}" cy="${p.y}" r="6.5"/>`
      + `<ellipse class="shine" cx="${p.x - 2}" cy="${p.y - 2.3}" rx="2.4" ry="1.6" transform="rotate(-35 ${p.x - 2} ${p.y - 2.3})"/>`).join('');
    string.innerHTML = PIN_DEFS + out;
  }

  addEventListener('resize', layout);
  new ResizeObserver(drawString).observe(board);
  items.forEach(f => f.querySelector('img')?.addEventListener('load', drawString));
  layout();

  // the close-up
  const box = document.createElement('dialog');
  box.className = 'closeup';
  box.setAttribute('aria-label', 'Evidence close-up');
  box.innerHTML = `<button class="cu-close" aria-label="Close">×</button>
    <div class="cu-media"></div>
    <p class="cu-cap"></p>
    <button class="cu-arrow prev" aria-label="Previous">‹</button><button class="cu-arrow next" aria-label="Next">›</button>`;
  document.body.appendChild(box);
  let at = 0;
  function show(i) {
    at = (i + items.length) % items.length;
    const f = items[at], img = f.querySelector('img'), v = f.querySelector('video');
    box.querySelector('.cu-media').innerHTML = v
      ? `<video src="${v.getAttribute('src')}"${v.getAttribute('poster') ? ` poster="${v.getAttribute('poster')}"` : ''} controls autoplay playsinline></video>`
      : `<img src="${img.getAttribute('src')}" alt="${img.alt}">`;
    box.querySelector('.cu-cap').innerHTML = f.querySelector('figcaption')?.innerHTML || '';
  }
  function open(i) { show(i); box.showModal(); }
  box.querySelector('.cu-close').addEventListener('click', () => box.close());
  box.querySelector('.prev').addEventListener('click', () => show(at - 1));
  box.querySelector('.next').addEventListener('click', () => show(at + 1));
  box.addEventListener('click', e => { if (e.target === box) box.close(); });
  box.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(at - 1); if (e.key === 'ArrowRight') show(at + 1); });
  box.addEventListener('close', () => { box.querySelector('.cu-media').innerHTML = ''; });
  if (items.length < 2) box.querySelectorAll('.cu-arrow').forEach(b => b.hidden = true);
})();
