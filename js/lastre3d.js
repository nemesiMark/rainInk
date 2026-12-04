/* Rain Ink Tattoo — le foto della ruota «Lavori recenti» come lastre laccate in 3D vero (dalla 6.31),
   come le icone degli strumenti di Nemesi Web.
   Il modello è fatto in Blender (scripts/blender/lastra.py → modelli/lastra.bin): corpo nero laccato con
   spigoli smussati e spessore, davanti il riquadro della foto. Three.js r147 (js/vendor/three.min.js) si carica
   solo quando la ruota sta per entrare nello schermo.
   Il movimento resta quello di js/home.js: per ogni foto scrive la posa in window.__ruota.pose (le stesse misure in
   px della ruota in CSS) e qui la lastra si mette nello stesso punto, con la stessa prospettiva (1400px, origine 50% 40%).
   Le foto in HTML restano sotto, invisibili: servono a tocchi, tastiera, lettori di schermo e area riservata.
   Senza WebGL (o se qualcosa non si carica) resta la ruota in CSS. */
(function () {
'use strict';
var PROSP = 1400, ORIG_Y = .4, M = 240;       // prospettiva e origine come .wheel in css/style.css; M = margine sopra e sotto la ruota
var LW = .8;                                   // larghezza della lastra nel modello (alta 1)
var FOTO_A = (.8 - 2 * .024) / (1 - 2 * .024); // proporzioni del riquadro della foto (B in lastra.py)

function carica(src) {
  return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
}
var treJs = null;                              // Three.js si carica una volta sola, anche se lo chiedono ruota e giostra dei video
function tre() { return treJs || (treJs = window.THREE ? Promise.resolve() : carica('js/vendor/three.min.js?v=147')); }
function leggi(buf) {
  var dv = new DataView(buf), o = 12, parti = [];
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'LAST') throw new Error('lastra: formato');
  for (var k = 0, n = dv.getUint32(8, true); k < n; k++) {
    var nv = dv.getUint32(o, true), ni = dv.getUint32(o + 4, true); o += 8;
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf.slice(o, o + nv * 12)), 3)); o += nv * 12;
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(buf.slice(o, o + nv * 12)), 3)); o += nv * 12;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf.slice(o, o + nv * 8)), 2)); o += nv * 8;
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf.slice(o, o + ni * 2)), 1)); o += ni * 2; o = (o + 3) & ~3;
    if (k === 0) {                               // corpo: quanto ogni punto è sul bordo (fianchi e smussi) per il neon
      var nz = g.attributes.normal.array, bo = new Float32Array(nv);
      for (var i = 0; i < nv; i++) { var t = Math.min(1, Math.max(0, (1 - Math.abs(nz[i * 3 + 2])) / .6)); bo[i] = t * t * (3 - 2 * t); }
      g.setAttribute('bordo', new THREE.BufferAttribute(bo, 1));
    }
    parti.push(g);
  }
  return parti;
}

/* studio di luci per i riflessi della lacca: pannelli luminosi intorno, uno rosso come il marchio */
function studio(renderer) {
  var s = new THREE.Scene(); s.background = new THREE.Color(0x0b0b0d);
  function pannello(w, h, x, y, z, col, k) {
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  }
  pannello(6, 3, -3, 4, 5, 0xfff4ea, 3.2);     // grande luce morbida in alto a sinistra, davanti
  pannello(1.2, 8, 6, 0, 3, 0xffffff, 2.2);    // striscia a destra
  pannello(1.2, 8, -6, 0, 2, 0xffffff, 1.4);   // striscia a sinistra
  pannello(8, 1.5, 0, -5, 3, 0xff5a4a, 1.6);   // riflesso rosso dal basso
  pannello(10, 10, 0, 0, -8, 0x2a2a30, 1);     // fondo
  var pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(s, .035).texture; pm.dispose();
  return env;
}

/* corpo laccato; col mouse sopra i bordi si accendono di neon rosso (uNeon da 0 a 1) */
function materialeCorpo(env, uNeon) {
  var m = new THREE.MeshPhysicalMaterial({ color: 0x0d0d10, metalness: .15, roughness: .34, clearcoat: 1, clearcoatRoughness: .05,
    envMap: env, envMapIntensity: 1.25, transparent: true });
  m.onBeforeCompile = function (sh) {
    sh.uniforms.uNeon = uNeon;
    sh.vertexShader = 'attribute float bordo; varying float vBordo;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBordo = bordo;');
    sh.fragmentShader = 'uniform float uNeon; varying float vBordo;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3( 1.0, .09, .06 ) * ( 2.6 * uNeon * vBordo );');
  };
  return m;
}
/* alone rosso dietro una lastra larga lw (alta 1): un rettangolo tondo sfocato disegnato una volta, che si somma alla luce.
   La tela è molto più grande della lastra: la sfocatura si spegne del tutto prima dei bordi, senza stacchi netti.
   Restituisce il piano già pronto (da mettere appena dietro la lastra). */
function alone(lw) {
  var AH = 250, AW = Math.round(AH * lw), CW = AW + 320, CH = AH + 334, r = 14;
  var c = document.createElement('canvas'); c.width = CW; c.height = CH;
  var x = c.getContext('2d');
  function giro() { x.beginPath(); if (x.roundRect) x.roundRect(0, 0, AW, AH, r); else x.rect(0, 0, AW, AH); x.stroke(); }
  x.strokeStyle = '#ff3b2e'; x.shadowColor = '#ff3b2e';
  x.translate((CW - AW) / 2, (CH - AH) / 2);
  [[10, 5], [5, 3], [2, 2]].forEach(function (a) { x.shadowBlur = a[0]; x.lineWidth = a[1]; giro(); });
  var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
  var m = new THREE.Mesh(new THREE.PlaneGeometry(lw * CW / AW, CH / AH),
    new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.position.z = -.04; m.visible = false;
  return m;
}
window.__lastre = { tre: tre, leggi: leggi, studio: studio, materialeCorpo: materialeCorpo, alone: alone };

var R = window.__ruota;
if (!R || !R.faces.length || !window.fetch || window.self !== window.top) return;
try { var prova = document.createElement('canvas'); if (!(prova.getContext('webgl2') || prova.getContext('webgl'))) return; } catch (e) { return; }

function avvia() {
  Promise.all([
    tre(),
    fetch('modelli/lastra.bin?v=1').then(function (r) { if (!r.ok) throw new Error('lastra ' + r.status); return r.arrayBuffer(); })
  ]).then(function (ris) { monta(leggi(ris[1])); })
    .catch(function (e) { try { console.warn('lastre 3D: ' + (e && e.message)); } catch (er) {} });
}

function monta(geo) {
  var T = THREE, wheel = R.wheel, ring = R.ring;
  var renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.setClearColor(0x000000, 0);
  var cv = renderer.domElement; cv.className = 'ruota-gl'; cv.setAttribute('aria-hidden', 'true');
  wheel.appendChild(cv);

  var env = studio(renderer), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  var scena = new T.Scene(), cam = new T.PerspectiveCamera(40, 1, 10, 6000);
  cam.position.set(0, 0, PROSP);
  var lastre = R.faces.map(function (f) {
    // copia dell'immagine fuori dalla pagina: per un <img> impaginato Three.js prenderebbe la misura a schermo e non quella vera
    var im = new Image(); im.decoding = 'async'; im.src = f.querySelector('img').currentSrc || f.querySelector('img').src;
    var tex = new T.Texture(im);
    tex.encoding = T.sRGBEncoding; tex.anisotropy = aniso; tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter;
    function pronta() {
      var a = im.naturalWidth / im.naturalHeight;                           // come object-fit: cover
      if (a > FOTO_A) { tex.repeat.set(FOTO_A / a, 1); tex.offset.set((1 - FOTO_A / a) / 2, 0); }
      else { tex.repeat.set(1, a / FOTO_A); tex.offset.set(0, (1 - a / FOTO_A) / 2); }
      tex.needsUpdate = true; chiedi();
    }
    if (im.complete && im.naturalWidth) pronta(); else im.addEventListener('load', pronta);
    // la foto brilla di luce propria (colori veri) sotto una lacca lucida; ai lati più scura, meno colorata e sfocata (mipmap)
    var u = { uSfoca: { value: 0 }, uGrigio: { value: 0 } };
    var mat = new T.MeshPhysicalMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex, roughness: 1, metalness: 0,
      clearcoat: 1, clearcoatRoughness: .04, envMap: env, envMapIntensity: .55, transparent: true });
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uSfoca = u.uSfoca; sh.uniforms.uGrigio = u.uGrigio;
      sh.fragmentShader = 'uniform float uSfoca; uniform float uGrigio;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
        'vec4 emissiveColor = texture2D( emissiveMap, vUv, uSfoca ); float gg = dot( emissiveColor.rgb, vec3( .2126, .7152, .0722 ) );\n' +
        'totalEmissiveRadiance *= mix( emissiveColor.rgb, vec3( gg ), uGrigio );');
    };
    var uNeon = { value: 0 };
    var corpo = new T.Mesh(geo[0], materialeCorpo(env, uNeon)), foto = new T.Mesh(geo[1], mat);
    var al = alone(LW);
    var g = new T.Group(); g.add(al); g.add(corpo); g.add(foto); scena.add(g);
    return { g: g, corpo: corpo, foto: foto, u: u, neon: uNeon, alone: al, n: 0, nt: 0 };
  });

  var ex = 0, ey = 0, yF = 0, scala = 1, cw = 0, ch = 0;
  function misura() {
    var rw = wheel.getBoundingClientRect(), ringH = ring.offsetHeight, wh = wheel.offsetHeight;
    cw = document.documentElement.clientWidth; ch = wh + 2 * M;
    renderer.setSize(cw, ch, false); cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    cv.style.left = -rw.left + 'px';
    ex = rw.left + rw.width / 2; ey = M + wh * ORIG_Y;                     // occhio (origine della prospettiva) sulla tela
    yF = wh * ORIG_Y - ringH / 2;                                         // centro delle foto rispetto all'occhio (in su)
    scala = ring.offsetWidth / LW;
    var fw = 2 * Math.max(ex, cw - ex), fh = 2 * Math.max(ey, ch - ey);
    cam.fov = 2 * Math.atan(fh / 2 / PROSP) * 180 / Math.PI; cam.aspect = fw / fh;
    cam.setViewOffset(fw, fh, fw / 2 - ex, fh / 2 - ey, cw, ch);
    cam.updateProjectionMatrix();
    chiedi();
  }

  /* neon col mouse: la lastra sotto il puntatore (si trova con le foto in HTML, che stanno nello stesso punto) */
  var sotto = -1, tPrima = 0;
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    var punta = function (e) {
      var el = document.elementFromPoint(e.clientX, e.clientY), f = el && el.closest && el.closest('.face'), k = f ? R.faces.indexOf(f) : -1;
      if (k !== sotto) { sotto = k; lastre.forEach(function (l, j) { l.nt = j === k ? 1 : 0; }); chiedi(); }
    };
    wheel.addEventListener('pointermove', punta);
    wheel.addEventListener('pointerleave', function () { sotto = -1; lastre.forEach(function (l) { l.nt = 0; }); chiedi(); });
  }

  var serve = false;
  function chiedi() { if (!serve) { serve = true; requestAnimationFrame(disegna); } }
  function disegna(now) {
    serve = false;
    var dt = Math.min(.1, tPrima ? (now - tPrima) / 1000 : .016), muove = false; tPrima = now;
    lastre.forEach(function (l) {                                         // il neon si accende e si spegne in circa un quinto di secondo
      if (l.n !== l.nt) { l.n = l.nt > l.n ? Math.min(l.nt, l.n + dt * 5) : Math.max(l.nt, l.n - dt * 4); muove = true; }
      var v = l.n * l.n * (3 - 2 * l.n);
      l.neon.value = v; l.alone.material.opacity = v * .85; l.alone.visible = v > .001;
    });
    if (muove) chiedi(); else tPrima = 0;
    lastre.forEach(function (l, k) {
      var p = R.pose[k]; if (!p) { l.g.visible = false; return; }
      l.g.visible = p.op > .001;
      l.g.position.set(p.x, yF, p.z);
      l.g.rotation.y = p.ry * Math.PI / 180;
      l.g.scale.setScalar(scala * p.s);
      var luce = 1 - Math.min(1, p.c * .62 + Math.max(p.a - 1, 0) * .1);
      l.foto.material.emissive.setScalar(luce * luce);                    // il colore è lineare: al quadrato scurisce come il velo in CSS
      l.foto.material.opacity = l.corpo.material.opacity = p.op;
      l.u.uSfoca.value = p.c * 2.2; l.u.uGrigio.value = p.c * .5;
    });
    renderer.render(scena, cam);
  }
  R.disegna = chiedi; R.misura = misura;
  misura();
  wheel.classList.add('gl3d');
}

if ('IntersectionObserver' in window) {
  var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); avvia(); } }, { rootMargin: '900px 0px' });
  io.observe(R.wheel);
} else avvia();
})();
