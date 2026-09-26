/* The evidence board: turns the pictures in the evidence log into pinned prints
   on a board, joined by red string, each one opening a close-up when clicked.
   Nothing here needs editing: add or change pictures in the page itself. */
(function () {
  const figs = document.querySelector('.log .figs');
  if (!figs) return;
  const items = [...figs.querySelectorAll('figure')].filter(f => f.querySelector('img,video'));
  if (!items.length) return;

  const board = document.createElement('div');
  board.className = 'board';
  figs.replaceWith(board);

  // each print: a slight tilt, a pin, and a click to open the close-up
  const tilts = [-2.5, 1.8, -1.2, 2.6, -2, 1.1, -2.8, 2.2];
  items.forEach((f, i) => {
    f.classList.add('print');
    f.style.setProperty('--tilt', tilts[i % tilts.length] + 'deg');
    f.tabIndex = 0;
    f.setAttribute('role', 'button');
    f.setAttribute('aria-label', 'Take a closer look: ' + (f.querySelector('figcaption')?.textContent || 'evidence photo'));
    const v = f.querySelector('video');
    if (v) { v.removeAttribute('controls'); v.preload = 'metadata'; f.classList.add('is-video'); }
    f.addEventListener('click', () => open(i));
    f.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i); } });
  });

  // lay the prints out in columns, reading across (so Fig. 1, 2, 3 run left to right)
  const svgNS = 'http://www.w3.org/2000/svg';
  const string = document.createElementNS(svgNS, 'svg');
  string.setAttribute('class', 'string');
  string.setAttribute('aria-hidden', 'true');
  let cols = 0;
  function layout() {
    const n = innerWidth > 1000 ? 3 : innerWidth > 620 ? 2 : 1;
    if (n !== cols) {
      cols = n;
      board.innerHTML = '';
      const columns = Array.from({ length: n }, () => board.appendChild(Object.assign(document.createElement('div'), { className: 'col' })));
      items.forEach((f, i) => columns[i % n].appendChild(f));
      board.appendChild(string);
    }
    drawString();
  }

  // red string from pin to pin, sagging a little between them
  function drawString() {
    const w = board.clientWidth, h = board.clientHeight;
    string.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const pins = items.map(f => ({ x: f.offsetLeft + f.offsetWidth / 2, y: f.offsetTop + 12 }));
    let out = '';
    // one column (phones): pins only, or the string would run straight through every picture
    for (let i = 0; cols > 1 && i < pins.length - 1; i++) {
      const a = pins[i], b = pins[i + 1];
      const sag = Math.min(Math.hypot(b.x - a.x, b.y - a.y) * .12, 70);
      const d = `M${a.x} ${a.y} Q${(a.x + b.x) / 2} ${(a.y + b.y) / 2 + sag} ${b.x} ${b.y}`;
      out += `<path class="shadow" d="${d}" transform="translate(2 4)"/><path d="${d}"/>`;
    }
    out += pins.map(p => `<circle class="pin-shadow" cx="${p.x + 2}" cy="${p.y + 4}" r="7"/><circle class="pin" cx="${p.x}" cy="${p.y}" r="7"/><circle class="shine" cx="${p.x - 2.2}" cy="${p.y - 2.4}" r="2.2"/>`).join('');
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
