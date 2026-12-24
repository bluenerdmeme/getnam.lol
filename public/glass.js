// Liquid Glass. One canvas paints what lies behind the glass (cards, words, pictures) and bends it through the glass shapes.
// Everything is an ordinary HTML element: [data-card] is a filled box, [data-ink] is text, an image or a one-path svg.
// Their boxes are read each frame, so layout, links and motion stay in HTML, CSS and GSAP.
async function createGlass(canvas, { wallpaper, ready, cards, inks, shapes, sample }) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) return null;
  const N = shapes.length, CARDS = 8, INKS = 16; // shortcut: at most this many on screen at once, raise them for a denser page

  const fragment = `#version 300 es
    precision highp float;
    uniform vec2 view;             // CSS pixels
    uniform float ratio;           // device pixels per CSS pixel
    uniform sampler2D wall, ink;
    uniform vec3 paper;
    uniform ivec2 count;           // cards and inks on screen
    uniform vec4 card[${CARDS}];   // centre, half size
    uniform vec4 fill[${CARDS}];   // colour, opacity
    uniform vec4 more[${CARDS}];   // corner radius, is a picture, brightness, texels per CSS pixel
    uniform vec4 cover[${CARDS}];  // the picture: centre, size
    uniform vec4 word[${INKS}];    // left, top, width, height on screen
    uniform vec4 part[${INKS}];    // the same rectangle inside the ink texture
    uniform vec2 wordLook[${INKS}];// opacity, texels per CSS pixel
    uniform vec4 box[${N}];        // glass: centre, half size
    uniform vec2 mat[${N}];        // strength, corner radius
    uniform vec3 body;             // half the drop's width, dark tint, magnification
    uniform vec3 pointer;          // x, y, glow
    uniform vec2 light;
    out vec4 result;

    // soft: how many CSS pixels are squeezed into one, so the squeezed picture is averaged instead of breaking into dots.
    vec3 scene(vec2 p, float soft) {
      vec3 c = paper;
      for (int i = 0; i < count.x; i++) {
        vec2 k = abs(p - card[i].xy) - card[i].zw + more[i].x;
        float d = length(max(k, 0.)) + min(max(k.x, k.y), 0.) - more[i].x, a = clamp(.5 - d / max(1. / ratio, soft), 0., 1.) * fill[i].a;
        if (a < .002) continue;
        vec3 f = fill[i].rgb;
        if (more[i].y > .5) {
          f = textureLod(wall, (p - cover[i].xy) / cover[i].zw + .5, log2(max(1., (.35 + soft) * more[i].w))).rgb * more[i].z;
          f *= vec3(.80, .95, 1.06) * (1. - .30 * smoothstep(-.16, .84, (p.y - card[i].y) / card[i].w)); // cooler, and darker where small text sits
        }
        c = mix(c, f, a);
      }
      float edge = mix(.14, 1., smoothstep(50., 98., p.y));                // words dim before they pass under the bar
      for (int i = 0; i < count.y; i++) {
        vec2 q = (p - word[i].xy) / word[i].zw;
        if (q != clamp(q, 0., 1.)) continue;
        vec4 t = textureLod(ink, part[i].xy + q * part[i].zw, log2(max(1., (.25 + soft) * wordLook[i].y))) * wordLook[i].x * edge;
        c = c * (1. - t.a) + t.rgb;
      }
      return c;
    }

    // Distance and outward direction in one go. Neighbouring shapes flow together like drops.
    vec3 field(vec2 p, out float m, out vec4 b) {
      vec3 d = vec3(1e4, 0., 0.); m = 0.; b = vec4(0., 0., 1., 1.);
      for (int i = 0; i < ${N}; i++) {
        vec2 q = p - box[i].xy, side = vec2(q.x < 0. ? -1. : 1., q.y < 0. ? -1. : 1.), k = abs(q) - box[i].zw + mat[i].y, o = max(k, 0.);
        float far = length(o), e = far + min(max(k.x, k.y), 0.) - mat[i].y + (mat[i].x < .004 ? 1e4 : 0.);
        vec2 n = side * (far > 0. ? o / far : k.x > k.y ? vec2(1., 0.) : vec2(0., 1.));
        float h = clamp(.5 + .5 * (d.x - e) / 18., 0., 1.);
        d = mix(d, vec3(e, n), h); d.x -= 18. * h * (1. - h);
        m = mix(m, mat[i].x, h); b = mix(b, box[i], h);
      }
      return d;
    }

    // How far light is pushed sideways at distance d from the edge.
    float push(float d, float rim, float depth) {
      float u = 1. - clamp(-d / rim, 0., 1.);
      float height = pow(1. - u * u * u * u, .25);                         // squircle edge
      float a = atan(u * u * u / max(.02, height * height * height));
      return tan(a - asin(sin(a) / 1.5)) * (height * rim + depth);         // Snell, air to glass
    }

    // d: distance to the edge, negative inside. n: direction out of the glass. m: how far the glass has arrived.
    // The middle is flat and clear, only the curved rim bends light, and nothing is shaded.
    // Every shape is cut from the same slab: the thickness is the drop's, whatever the size of the shape.
    vec3 glass(vec2 p, float d, vec2 n, float m, vec4 b) {
      float half_ = min(b.z, b.w), rim = min(body.x * .42, half_), u = 1. - clamp(-d / rim, 0., 1.);
      float depth = body.x * .55, bend = push(d, rim, depth) * m;
      float soft = .8 * abs(bend - push(d - 1. / ratio, rim, depth) * m);
      vec2 spine = b.xy + clamp(p - b.xy, half_ - b.zw, b.zw - half_);     // the middle of a circle, the middle line of a pill
      vec2 q = spine + (p - spine) * mix(1., body.z, m);

      vec3 c = vec3(0.), total = vec3(0.);
      for (int i = 0; i < 8; i++) {
        float f = (float(i) + .5) / 8.;
        vec3 w = max(vec3(0.), 1. - abs(f - vec3(.18, .5, .82)) * 2.6);    // each sample is one colour of light
        c += scene(q - n * bend * mix(.95, 1.05, f), soft) * w;
        total += w;
      }
      c /= total;
      c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1. + .25 * m);
      c = mix(c, vec3(.012, .075, .12), body.y * m);

      // A hair of light where the edge faces the lamp and where it leaves again, gone everywhere else.
      float facing = dot(n, light), glint = pow(max(facing, 0.), 7.) + .7 * pow(max(-facing, 0.), 9.);
      return c + glint * (.80 * smoothstep(-1.7, -.5, d) + .16 * u * u * u) * m;
    }

    void main() {
      vec2 p = vec2(gl_FragCoord.x, view.y * ratio - gl_FragCoord.y) / ratio;
      float px = .75 / ratio, m, m2;
      vec4 b, b2;
      vec3 c = scene(p, 0.), d = field(p, m, b);
      if (d.x < 70.) {
        float under = field(p - vec2(0., 8.), m2, b2).x;
        c *= 1. - .18 * m2 * exp(-max(under, 0.) / 20.) * (1. - smoothstep(25., 70., d.x));
        if (d.x < 1.5) {
          vec3 l = glass(p, d.x, d.yz / max(length(d.yz), .001), m, b);
          l += .10 * pointer.z * m * exp(-dot(p - pointer.xy, p - pointer.xy) / 5200.);
          c = mix(c, l, 1. - smoothstep(-px, px, d.x));
        }
      }
      result = vec4(c + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255., 1.);
    }`;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID==1?3:-1,gl_VertexID==2?3:-1),0,1);}'], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  // Asking for the result too early freezes the page, so wait until the driver says it is done.
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  while (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await new Promise(r => setTimeout(r, 16));
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program), gl.getAttachedShaders(program).map(s => gl.getShaderInfoLog(s)).join(''));
    return null;
  }
  gl.useProgram(program);
  const known = new Map(), at = k => known.get(k) ?? known.set(k, gl.getUniformLocation(program, k)).get(k);

  function texture(unit, uniform, wrap, source) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(at(uniform), unit);
    return t;
  }
  await ready; // the pictures and the font
  texture(0, 'wall', gl.MIRRORED_REPEAT, wallpaper);

  const PAD = 8, root = document.documentElement, rgb = s => s.match(/[\d.]+/g).slice(0, 3).map(v => v / 255);
  let ratio = 1, quality = 1, inkTexture, parts = [], dense = 1, paper = [1, 1, 1], last = '', slow = 0, before = 0, rest = 0, sharp = false;

  function resize(q) {
    ratio = Math.min(devicePixelRatio || 1, 2) * q;
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  // Draws every text exactly where the browser laid it out, letter by letter, and every image, into one texture.
  function layout() {
    resize(quality);
    last = '';
    const painted = root.classList.contains('gl');
    root.classList.remove('gl'); // for a moment the page has its real colours again, so they can be read
    paper = rgb(getComputedStyle(document.body).backgroundColor);
    for (const el of cards) { const s = getComputedStyle(el); el.fill = rgb(s.backgroundColor); el.radius = parseFloat(s.borderTopLeftRadius) || 0; }

    const sizes = inks.map(el => { const b = el.getBoundingClientRect(); return [(el.offsetWidth || b.width) + PAD * 2, (el.offsetHeight || b.height) + PAD * 2]; });
    const wide = Math.max(...sizes.map(s => s[0])), spots = [];
    let x = 0, y = 0, row = 0;
    for (const [w, h] of sizes) { // left to right, then the next row
      if (x + w > wide) { x = 0; y += row; row = 0; }
      spots.push([x, y]); x += w; row = Math.max(row, h);
    }
    const tall = y + row, limit = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    dense = Math.min(devicePixelRatio || 1, 2, limit / wide, limit / tall);
    const c = document.createElement('canvas'), ctx = c.getContext('2d'), range = document.createRange();
    c.width = Math.ceil(wide * dense); c.height = Math.ceil(tall * dense);
    ctx.scale(dense, dense);
    parts = inks.map((el, i) => {
      const home = el.getBoundingClientRect(), [w, h] = sizes[i], left = spots[i][0] + PAD, top = spots[i][1] + PAD;
      if (home.width && el.matches('img')) ctx.drawImage(el, left, top, w - PAD * 2, h - PAD * 2);
      else if (home.width && el.matches('svg')) {
        ctx.save(); ctx.translate(left, top); ctx.scale((w - PAD * 2) / 24, (h - PAD * 2) / 24);
        ctx.fillStyle = getComputedStyle(el).color; ctx.fill(new Path2D(el.querySelector('path').getAttribute('d'))); ctx.restore();
      } else if (home.width) {
        const zoom = el.offsetWidth / home.width || 1, walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const node = walk.currentNode, style = getComputedStyle(node.parentElement);
          ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          ctx.fillStyle = style.color;
          const rise = ctx.measureText('x').fontBoundingBoxAscent;
          for (let k = 0; k < node.length; k++) {
            if (!node.data[k].trim()) continue;
            range.setStart(node, k); range.setEnd(node, k + 1);
            const r = range.getBoundingClientRect();
            ctx.fillText(node.data[k], (r.left - home.left) * zoom + left, (r.top - home.top) * zoom + top + rise);
          }
        }
      }
      return [spots[i][0] * dense / c.width, spots[i][1] * dense / c.height, w * dense / c.width, h * dense / c.height];
    });
    root.classList.toggle('gl', painted);
    gl.deleteTexture(inkTexture);
    inkTexture = texture(1, 'ink', gl.CLAMP_TO_EDGE, c);
  }

  const seen = el => +(el.style.opacity || 1) * +(el.parentElement.style.opacity || 1);

  // look: { bright, zoom, panX, panY, dark, pointer: [x, y, glow], light: [x, y] }. Each glass shape carries el.glass, its strength.
  function frame(now, look) {
    const w = canvas.clientWidth, h = canvas.clientHeight, u = { card: [], fill: [], more: [], cover: [], word: [], part: [], wordLook: [], box: [], mat: [] };
    const near = r => r.width && r.bottom > -60 && r.top < h + 60 && r.right > -60 && r.left < w + 60;
    let cardCount = 0, inkCount = 0;
    for (const el of cards) {
      const r = el.getBoundingClientRect(), o = seen(el);
      if (!near(r) || o < .004 || cardCount === CARDS) continue;
      cardCount++;
      const s = r.width / el.offsetWidth, x = r.left + r.width / 2, y = r.top + r.height / 2, picture = 'picture' in el.dataset;
      const fit = Math.max(r.width / wallpaper.naturalWidth, r.height / wallpaper.naturalHeight) * look.zoom;
      u.card.push(x, y, r.width / 2, r.height / 2);
      u.fill.push(...el.fill, o);
      u.more.push(Math.min(el.radius * s, r.width / 2, r.height / 2), +picture, look.bright, 1 / fit);
      u.cover.push(x + look.panX, y + look.panY, wallpaper.naturalWidth * fit, wallpaper.naturalHeight * fit);
    }
    inks.forEach((el, i) => {
      const r = el.getBoundingClientRect(), o = seen(el);
      if (!near(r) || o < .004 || inkCount === INKS) return;
      inkCount++;
      const s = r.width / (el.offsetWidth || r.width);
      u.word.push(r.left - PAD * s, r.top - PAD * s, r.width + PAD * 2 * s, r.height + PAD * 2 * s);
      u.part.push(...parts[i]);
      u.wordLook.push(o, dense / s);
    });
    for (const el of shapes) {
      const r = el.getBoundingClientRect();
      u.box.push(r.left + r.width / 2, r.top + r.height / 2, r.width / 2, r.height / 2);
      u.mat.push(r.width ? el.glass : 0, Math.min(r.width, r.height) / 2);
    }

    // Nothing moved: the picture is still right and the GPU rests, after one last frame at full sharpness.
    const state = [...Object.values(u), look.pointer, look.light].flat().map(v => v.toFixed(2)).join();
    const moved = state !== last;
    rest = moved ? 0 : rest + 1;
    if (moved || (rest === 10 && quality < 1)) {
      if (!moved) { resize(1); sharp = true; }
      else if (sharp) { resize(quality); sharp = false; }
      last = state;
      gl.uniform2f(at('view'), w, h);
      gl.uniform1f(at('ratio'), ratio);
      gl.uniform3fv(at('paper'), paper);
      gl.uniform2i(at('count'), cardCount, inkCount);
      for (const k of ['card', 'fill', 'more', 'cover', 'word', 'part', 'box']) if (u[k].length) gl.uniform4fv(at(k), u[k]);
      for (const k of ['wordLook', 'mat']) if (u[k].length) gl.uniform2fv(at(k), u[k]);
      gl.uniform3f(at('body'), sample.offsetWidth / 2 || 110, look.dark, .8);
      gl.uniform3fv(at('pointer'), look.pointer);
      gl.uniform2fv(at('light'), look.light);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (moved && now - before < 200) slow = slow * .94 + (now - before) * .06;
      if (slow > 26 && quality > .7) { quality = Math.max(.7, quality * .85); slow = 16; resize(quality); last = ''; } // sharpness gives way before smoothness does
    }
    before = now;
  }

  return { frame, layout, stats: () => ({ quality, slow: +slow.toFixed(1), ratio }) };
}
