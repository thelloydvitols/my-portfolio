/* The evidence board: turns the pictures in the evidence log into pinned prints
   on a cork board, joined by string, each one opening a close-up when clicked.

   Each page can lay out its own board (on big screens). In the page:
     <div class="figs" data-board="free" data-h="98">   board is 100 wide, 98 tall
     <figure id="final" data-at="34 32 32">             left, top, width (board units)
             data-tilt="-1"                              lean in degrees (optional)
             data-to="grid expo"                         string to these ids (optional)
             data-string="black"                         string colour: red (default) or black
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
  function drawString() {
    string.setAttribute('viewBox', `0 0 ${board.clientWidth} ${board.clientHeight}`);
    let out = '';
    // one column (phones): pins only, or the string would run straight through every picture
    if (mode !== 'cols1') links.forEach(({ a, b, colour }) => {
      const p = pinOf(a), q = pinOf(b);
      const sag = Math.min(Math.hypot(q.x - p.x, q.y - p.y) * .1, 60);
      const d = `M${p.x} ${p.y} Q${(p.x + q.x) / 2} ${(p.y + q.y) / 2 + sag} ${q.x} ${q.y}`;
      out += `<path class="shadow" d="${d}" transform="translate(2 5)"/><path class="${colour}" d="${d}"/>`;
    });
    out += pieces.map(pinOf).map(p => `<circle class="pin-shadow" cx="${p.x + 2}" cy="${p.y + 5}" r="7"/><circle class="pin" cx="${p.x}" cy="${p.y}" r="7"/><circle class="shine" cx="${p.x - 2.2}" cy="${p.y - 2.4}" r="2.2"/>`).join('');
    string.innerHTML = out;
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
