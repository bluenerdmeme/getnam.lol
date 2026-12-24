const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const root = document.documentElement;

if (!window.gsap) root.classList.remove('motion'); // a blocked CDN must not hide the page
const motion = root.classList.contains('motion');
const mix = (a, b, t) => a + (b - a) * t, clamp = (a, b, v) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp(0, 1, (v - a) / (b - a)); return t * t * (3 - 2 * t); };
let glass = null;

const bar = $('.bar'), lens = $('.lens'), stage = $('.stage'), sky = $('.hero .picture'), title = $('h1'), lines = $$('.say p');
const look = {
  bright: motion ? .4 : .58, zoom: 1.12, panX: 0, panY: 0, pointer: [0, 0, 0], light: [-.67, -.75],
  dark: matchMedia('(prefers-contrast: more)').matches ? .6 : 0 // the glass is clear for everyone else
};

// Versions.txt already changes with each release, so the page never goes stale.
fetch('https://raw.githubusercontent.com/bluenerdmeme/Namz/main/Versions.txt')
  .then(r => r.ok ? r.text() : '')
  .then(t => {
    const text = 'Version ' + t.trim();
    if (!/^Version \d+(\.\d+)+$/.test(text) || $('[data-version]').textContent === text) return;
    $$('[data-version]').forEach(el => { el.textContent = text; });
    glass?.layout();
    if (!motion) still();
  })
  .catch(() => {});

const wallpaper = new Image();
wallpaper.crossOrigin = 'anonymous';
wallpaper.src = 'https://raw.githubusercontent.com/bluenerdmeme/not-image/main/azure-glass-orbs-qq-1908x1074.png';
const font = $('#font'), shapes = $$('.glass');
shapes.forEach(el => { el.glass = motion ? 0 : 1; });
const loaded = Promise.all([
  wallpaper.decode(),
  ...$$('img[data-ink]').map(el => el.decode()),
  (font.media === 'all' ? Promise.resolve() : new Promise(r => { font.addEventListener('load', r); font.addEventListener('error', r); }))
    .then(() => document.fonts.load('600 100px Inter', 'Nam Xin chào')).then(() => document.fonts.ready)
]);
// "hello" plays on its own. Everything heavy happens while it is on screen, and the page follows when both are done.
const hello = motion ? Promise.allSettled($$('.hello path').flatMap(el => el.getAnimations().map(a => a.finished))) : Promise.resolve();
const skip = new Promise(r => ['wheel', 'touchstart', 'keydown'].forEach(e => addEventListener(e, r, { once: true, passive: true })));

Promise.race([
  createGlass($('#glass'), { wallpaper, ready: loaded, cards: $$('[data-card]'), inks: $$('[data-ink]'), shapes, sample: lens }).catch(error => console.error(error)),
  new Promise(r => setTimeout(r, 6000)) // a very slow picture must not hold the page back
]).then(made => {
  performance.mark('glass-ready');
  root.classList.add('ready');
  if (made) {
    glass = made;
    window.glassStats = glass.stats;
    root.classList.add('gl');
    glass.layout();
    addEventListener('resize', () => { glass.layout(); if (!motion) still(); });
    $('#glass').addEventListener('webglcontextlost', () => root.classList.remove('gl'));
  }
  if (motion) animate();
  else { addEventListener('scroll', still, { passive: true }); still(); }
});

// The bar's words are white over the picture and dark over the page, the way Apple's glass flips.
const dark = $$('.picture,.chat');
function tone() {
  const b = bar.getBoundingClientRect(), x = b.left + b.width * .35, y = b.top + b.height / 2;
  bar.classList.toggle('over-light', !dark.some(el => { const r = el.getBoundingClientRect(); return r.left < x && r.right > x && r.top < y && r.bottom > y; }));
}

// Where the drop rests on an element, in viewport pixels.
function spot(el, x, y) {
  const r = el.getBoundingClientRect(), base = lens.offsetWidth;
  return [clamp(base * .56, Math.max(base * .56, innerWidth - base * .56), r.left + r.width * x), r.top + r.height * y];
}
// Beside the name when there is room, on top of its last letter when there is not.
function onName(el) {
  const r = el.getBoundingClientRect(), free = r.left + r.width * .985 < innerWidth - lens.offsetWidth * .56;
  return spot(el, .985, free ? .74 : .26);
}
function place(x, y, sx = 1, sy = 1) { lens.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${sx},${sy})`; }

// Reduced motion: the same page and the same glass, but nothing moves on its own.
function still() {
  tone();
  place(...onName(title));
  glass?.frame(performance.now(), look);
}

function animate() {
  let lenis;
  if (window.Lenis) {
    lenis = new Lenis({ anchors: true });
    gsap.ticker.add(t => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  const intro = { wall: 0, bar: 0, lens: 0 }, drag = { x: 0, y: 0 };
  const opening = gsap.timeline({ paused: true })
    .to('.hello', { opacity: 0, scale: 1.06, transformOrigin: '50% 50%', duration: .5, ease: 'power2.out' }, 0)
    .to(intro, { wall: 1, duration: 1.6, ease: 'power3.out' }, 0)
    .from(title, { opacity: 0, duration: .8, ease: 'power2.out' }, .2)
    .from(title, { y: 60, duration: 1.3, ease: 'expo.out' }, .2)
    .from('.hero .lead', { opacity: 0, y: 22, duration: .8, ease: 'power3.out' }, .4)
    .from('.hero .actions > a', { opacity: 0, y: 22, duration: .8, ease: 'power3.out', stagger: .07 }, .5)
    .from('.hero .version', { opacity: 0, duration: .6, ease: 'none' }, .9)
    .to(intro, { lens: 1, duration: 1.6, ease: 'expo.out' }, .75)
    .to(intro, { bar: 1, duration: 1, ease: 'power2.out' }, .7)
    .from(bar, { y: -90, duration: 1, ease: 'expo.out' }, .7);
  skip.then(() => opening.timeScale(2));
  Promise.race([hello, skip]).then(() => opening.play()); // anyone who starts scrolling or typing gets the page right away

  // The drop can be taken. It keeps the exact point where it was grabbed, and goes home when released.
  let grab = null;
  lens.addEventListener('pointerdown', e => {
    if (e.button || grab) return;
    lens.setPointerCapture(e.pointerId);
    gsap.killTweensOf(drag);
    grab = { x: e.clientX - drag.x, y: e.clientY - drag.y };
  });
  lens.addEventListener('pointermove', e => { if (grab) { drag.x = e.clientX - grab.x; drag.y = e.clientY - grab.y; } });
  lens.addEventListener('lostpointercapture', () => { grab = null; gsap.to(drag, { x: 0, y: 0, duration: 1.1, ease: 'elastic.out(1,.8)' }); });

  const mouse = { x: 0, y: 0, sx: 0, sy: 0, glow: 0, goal: 0 };
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; mouse.goal = 1; } });
  root.addEventListener('pointerleave', () => { mouse.goal = 0; });

  // The drop's stops down the page, each with its size. It leaves one and reaches the next as the page scrolls between them.
  const end = $('.end h2'), number = $('.size .big'), stops = [
    [title, () => onName(title), 1],
    [lines[0], () => spot(lines[0], .8, .5), 1], [lines[1], () => spot(lines[1], .2, .5), 1], [lines[2], () => spot(lines[2], .78, .5), 1],
    [$('.tile.picture'), () => spot($('.tile.picture'), .74, .4), 1],
    [number, () => spot(number, .84, .5), .8],
    [end, () => spot(end, .97, .5), .7]
  ];
  const tiles = $$('.tile'), pos = { x: innerWidth * .8, y: innerHeight / 2, vx: 0, vy: 0 };
  let last = performance.now();

  gsap.ticker.add(() => {
    const now = performance.now(), dt = Math.min(.034, (now - last) / 1000), ease = k => 1 - Math.exp(-k * dt);
    last = now;
    const w = innerWidth, h = innerHeight, max = root.scrollHeight - h;

    // The full-screen opening shrinks into a card on the page.
    const shrink = smooth(0, h * .7, scrollY);
    stage.style.transform = `scale(${1 - .1 * shrink})`;
    sky.radius = 48 * shrink;
    for (const el of lines) {
      const r = el.getBoundingClientRect();
      el.style.opacity = mix(.16, 1, 1 - smooth(h * .12, h * .36, Math.abs(r.top + r.height / 2 - h / 2)));
    }
    for (const el of tiles) {
      const top = el.offsetTop + el.offsetParent.offsetTop - scrollY;
      el.style.transform = `translateY(${70 * (1 - smooth(h * 1.1, h * .62, top))}px)`;
    }

    const reached = stops.map(([el], i) => { const r = el.getBoundingClientRect(); return i ? Math.min(max, scrollY + r.top + r.height / 2 - h / 2) : 0; });
    let i = 0;
    while (i < stops.length - 2 && scrollY > reached[i + 1]) i++;
    const t = smooth(.18, .92, (scrollY - reached[i]) / Math.max(1, reached[i + 1] - reached[i])), from = stops[i][1](), to = stops[i + 1][1]();
    const tx = mix(from[0], to[0], t) + drag.x, size = mix(stops[i][2], stops[i + 1][2], t);
    const roof = i && h > 600 ? 92 + lens.offsetWidth * size / 2 : 0, ty = Math.max(roof, mix(from[1], to[1], t)) + drag.y; // it stays clear of the bar
    const ox = pos.x, oy = pos.y, follow = ease(grab ? 40 : 11);
    pos.x += (tx - pos.x) * follow; pos.y += (ty - pos.y) * follow;
    if (dt) { pos.vx += ((pos.x - ox) / dt - pos.vx) * ease(9); pos.vy += ((pos.y - oy) / dt - pos.vy) * ease(9); }
    const pull = clamp(-.09, .09, (Math.abs(pos.vx) - Math.abs(pos.vy)) / 16000), grow = size * (.55 + .45 * intro.lens); // a moving drop stretches
    place(pos.x, pos.y, grow * (1 + pull), grow * (1 - pull));

    mouse.sx += ((mouse.x / w * 2 - 1) * mouse.goal - mouse.sx) * ease(3.5);
    mouse.sy += ((mouse.y / h * 2 - 1) * mouse.goal - mouse.sy) * ease(3.5);
    mouse.glow += (mouse.goal - mouse.glow) * ease(6);
    look.bright = .4 + .18 * intro.wall;
    look.zoom = 1.24 - .12 * intro.wall;
    look.panX = -mouse.sx * w * .012;
    look.panY = -mouse.sy * h * .014;
    look.pointer = [mouse.x, mouse.y, mouse.glow];
    const turn = -2.3 + mouse.sx * .5; // highlights turn as you move, like tilting a phone
    look.light = [Math.cos(turn), Math.sin(turn)];
    bar.glass = intro.bar;
    lens.glass = intro.lens;
    tone();
    glass?.frame(now, look);
  });
}
