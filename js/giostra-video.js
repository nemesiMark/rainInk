/* Rain Ink Tattoo — sezione «Video» della home come giostra 3D (dalla 6.32), come la giostra dei Tool
   del vecchio sito di Nemesi Web: lastre laccate verticali (9:16) su un cerchio intero, rivolte verso l'esterno,
   viste un poco dall'alto, con un'orbita rossa accesa sotto. Gira da sola una lastra alla volta; quella davanti
   mostra il suo video muto in loop, le altre la copertina. Toccando quella davanti si apre il tutto schermo
   con l'audio (lo stesso di js/home.js), toccando un'altra lastra quella viene davanti.
   Modello: scripts/blender/lastra.py -- video → modelli/lastra-video.bin. Materiali, studio di luci e alone
   del neon sono quelli della ruota dei lavori (window.__lastre, in js/lastre3d.js).
   Senza WebGL, dentro l'anteprima dell'area riservata o se qualcosa non si carica resta il nastro dei video. */
(function () {
'use strict';
var V = window.__video, L = window.__lastre;
if (!V || !L || V.dati.length < 2 || !window.fetch || !window.Promise || !window.IntersectionObserver || window.self !== window.top) return;
try { var prova = document.createElement('canvas'); if (!(prova.getContext('webgl2') || prova.getContext('webgl'))) return; } catch (e) { return; }

var N = V.dati.length, PASSO = 2 * Math.PI / N;
var LW = .5625, B = .024, FOTO_A = (LW - 2 * B) / (1 - 2 * B);   // lastra larga LW e alta 1; riquadro del video (B in lastra.py)
var RG = .95;                                                    // raggio della giostra
var DC = 2.7, CY = .55, LY = -.15;                               // camera: distanza dalla lastra davanti, altezza, punto guardato
var GIRO = 3.2, ATTESA = 6;                                      // ogni quanti secondi gira da sola; pausa dopo un tocco
var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
function pad(n) { return (n < 10 ? '0' : '') + n; }

/* impaginazione: subito, così la pagina non salta quando arriva il 3D */
var box = V.box, gv = document.createElement('div');
gv.className = 'giostra-v';
gv.innerHTML = '<div class="gv-scena" tabindex="0" role="region" aria-roledescription="giostra" aria-label="Video: usa le frecce per girare, Invio per guardare a tutto schermo"></div>' +
  '<div class="wbar"><button class="arrow" type="button" aria-label="Video precedente">&#8592;</button>' +
  '<div class="wname" aria-live="polite"><small>&nbsp;</small><b>&nbsp;</b></div>' +
  '<button class="arrow" type="button" aria-label="Video successivo">&#8594;</button></div><div class="dots"></div>';
var scena = gv.querySelector('.gv-scena'), nome = gv.querySelector('.wname'), dots = gv.querySelector('.dots');
var frecce = gv.querySelectorAll('.arrow');
V.dati.forEach(function (d, k) {
  var b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', 'Video ' + (k + 1) + ': ' + d.titolo);
  b.addEventListener('click', function () { vai(k); tocco(); }); dots.appendChild(b);
});
box.parentNode.insertBefore(gv, box.nextSibling);
box.classList.add('gv-via');
function riserva() { gv.remove(); box.classList.remove('gv-via'); }

/* stato della giostra: fa = posizione mostrata, to = posizione voluta (in lastre; davanti c'è la lastra round(to) mod N) */
var fa = 0, to = 0, davanti = -1, fermoFino = 0, sopra = false, aperta = false;
function idx(x) { return ((Math.round(x) % N) + N) % N; }
function vai(k) { var d = ((k - idx(to)) % N + N) % N; if (d > N / 2) d -= N; to = Math.round(to) + d; }
function tocco() { fermoFino = performance.now() / 1000 + ATTESA; }
frecce[0].addEventListener('click', function () { to = Math.round(to) - 1; tocco(); });
frecce[1].addEventListener('click', function () { to = Math.round(to) + 1; tocco(); });
scena.addEventListener('keydown', function (e) {
  if (e.key === 'ArrowLeft') { e.preventDefault(); to = Math.round(to) - 1; tocco(); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); to = Math.round(to) + 1; tocco(); }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apri(); }
});
function apri() { tocco(); V.apri(idx(to), scena); }
function didascalia(k) {
  nome.classList.add('swap');
  setTimeout(function () {
    nome.querySelector('small').textContent = pad(k + 1) + ' / ' + pad(N);
    nome.querySelector('b').textContent = V.dati[k].titolo;
    nome.classList.remove('swap');
  }, davanti < 0 ? 0 : 180);
  [].forEach.call(dots.children, function (b, j) { b.setAttribute('aria-current', j === k ? 'true' : 'false'); });
  try { document.dispatchEvent(new CustomEvent('giostra:cambio', { detail: k })); } catch (e) {}   // gli anelli dello sfondo (js/gocce.js) si assestano
}
didascalia(0); davanti = 0;

function avvia() {
  Promise.all([
    L.tre(),
    fetch('modelli/lastra-video.bin?v=1').then(function (r) { if (!r.ok) throw new Error('lastra-video ' + r.status); return r.arrayBuffer(); })
  ]).then(function (ris) { monta(L.leggi(ris[1])); })
    .catch(function (e) { riserva(); try { console.warn('giostra video: ' + (e && e.message)); } catch (er) {} });
}

function monta(geo) {
  var T = THREE;
  var renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.setClearColor(0x000000, 0);
  var cv = renderer.domElement; cv.setAttribute('aria-hidden', 'true');
  scena.appendChild(cv);
  var env = L.studio(renderer), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  var sc = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .1, 50), giostra = new T.Group();
  sc.add(giostra);

  function copri(tex, w, h) {                                    // come object-fit: cover
    var a = w / h;
    if (a > FOTO_A) { tex.repeat.set(FOTO_A / a, 1); tex.offset.set((1 - FOTO_A / a) / 2, 0); }
    else { tex.repeat.set(1, a / FOTO_A); tex.offset.set(0, (1 - a / FOTO_A) / 2); }
  }

  var lastre = V.dati.map(function (d, i) {
    var im = new Image(); im.decoding = 'async'; im.src = d.poster;
    var tex = new T.Texture(im);
    tex.encoding = T.sRGBEncoding; tex.anisotropy = aniso; tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter;
    function pronta() { copri(tex, im.naturalWidth, im.naturalHeight); tex.needsUpdate = true; }
    if (im.complete && im.naturalWidth) pronta(); else im.addEventListener('load', pronta);
    // copertina (o video) che brilla di luce propria sotto la lacca; ai lati più scura, meno colorata e sfocata
    var u = { uSfoca: { value: 0 }, uGrigio: { value: 0 } };
    var mat = new T.MeshPhysicalMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex, roughness: 1, metalness: 0,
      clearcoat: 1, clearcoatRoughness: .04, envMap: env, envMapIntensity: .55 });
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.uSfoca = u.uSfoca; sh.uniforms.uGrigio = u.uGrigio;
      sh.fragmentShader = 'uniform float uSfoca; uniform float uGrigio;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>',
        'vec4 emissiveColor = texture2D( emissiveMap, vUv, uSfoca ); float gg = dot( emissiveColor.rgb, vec3( .2126, .7152, .0722 ) );\n' +
        'totalEmissiveRadiance *= mix( emissiveColor.rgb, vec3( gg ), uGrigio );');
    };
    var uNeon = { value: 0 };
    var corpo = new T.Mesh(geo[0], L.materialeCorpo(env, uNeon)), foto = new T.Mesh(geo[1], mat), al = L.alone(LW);
    corpo.userData.k = foto.userData.k = i;
    var g = new T.Group(); g.add(al); g.add(corpo); g.add(foto); giostra.add(g);
    return { g: g, corpo: corpo, foto: foto, mat: mat, tex: tex, u: u, neon: uNeon, alone: al, n: 0, nt: 0, ph: i * 1.7 };
  });

  /* orbita rossa accesa sotto le lastre: un filo sottile con il suo bagliore che sfuma */
  var orbita = new T.Mesh(new T.RingGeometry(RG - .2, RG + .2, 256, 1), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { uR: { value: RG } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: 'uniform float uR; varying vec2 vP; void main(){ float d = abs( length( vP ) - uR );' +
      'float a = .9 * smoothstep( .007, .0, d ) + .32 * exp( -d * d / .0018 ) + .1 * exp( -d * d / .012 );' +
      'gl_FragColor = vec4( vec3( 1.0, .23, .18 ) * a, a ); }'
  }));
  orbita.rotation.x = -Math.PI / 2; orbita.position.y = -.62;
  giostra.add(orbita);

  /* il video della lastra davanti: muto, in loop, come texture */
  var vid = document.createElement('video');
  vid.muted = true; vid.loop = true; vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.setAttribute('muted', '');
  vid.preload = 'auto'; vid.className = 'gv-vid'; vid.setAttribute('aria-hidden', 'true'); vid.tabIndex = -1;
  gv.appendChild(vid);
  var vtex = new T.VideoTexture(vid); vtex.encoding = T.sRGBEncoding;
  var suVideo = -1, chiesto = -1;
  function videoSu(k) {                                          // k = lastra che mostra il video (-1: nessuna)
    if (chiesto === k) return;
    chiesto = k;
    if (suVideo >= 0) { lastre[suVideo].mat.emissiveMap = lastre[suVideo].tex; suVideo = -1; }
    if (k < 0) { vid.pause(); return; }
    var src = V.dati[k].src;
    if (vid.getAttribute('src') !== src) { vid.src = src; }
    var p = vid.play(); if (p && p.catch) p.catch(function () {});
  }
  function videoPronto() {                                       // il primo fotogramma c'è: la lastra passa dalla copertina al video
    if (chiesto < 0 || suVideo === chiesto || vid.readyState < 2 || !vid.videoWidth) return;
    copri(vtex, vid.videoWidth, vid.videoHeight);
    suVideo = chiesto; lastre[suVideo].mat.emissiveMap = vtex;
  }

  /* misure: la lastra davanti alta circa il 60% della scena (meno sul telefono, così si vedono quelle ai lati) */
  var W = 1, H = 1;
  function misura() {
    W = scena.clientWidth; H = scena.clientHeight;
    renderer.setSize(W, H, false);
    var u = Math.min(.66 * H, W / 1.55);                         // pixel per unità alla distanza della lastra davanti
    cam.fov = 2 * Math.atan(H / (2 * u * DC)) * 180 / Math.PI; cam.aspect = W / H;
    cam.position.set(0, CY, RG + DC); cam.lookAt(0, LY, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // la cima delle lastre (davanti e dietro) sta a qualche decina di pixel dal bordo della scena: si alza la scena
    // di quel tanto, così le lastre partono subito sotto l'intestazione, come le foto di «Lavori recenti» (6.67)
    var su = Math.max(new T.Vector3(0, .53, RG).project(cam).y, new T.Vector3(0, .53, -RG).project(cam).y);
    var cima = Math.max(0, (1 - su) / 2 * H);
    scena.style.marginTop = -Math.round(cima) + 'px';
  }
  misura();
  if (window.ResizeObserver) new ResizeObserver(misura).observe(scena); else addEventListener('resize', misura);

  /* mouse e tocchi: si trova la lastra sotto il puntatore */
  var ray = new T.Raycaster(), pv = new T.Vector2(), bersagli = [];
  lastre.forEach(function (l) { bersagli.push(l.corpo, l.foto); });
  function lastraIn(e) {
    var r = cv.getBoundingClientRect();
    pv.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(pv, cam);
    var h = ray.intersectObjects(bersagli, false);
    return h.length ? h[0].object.userData.k : -1;
  }
  var giu = null, trascina = false;
  scena.addEventListener('pointerdown', function (e) {
    if (e.button) return;
    giu = { x: e.clientX, fa: fa, id: e.pointerId }; trascina = false;
  });
  scena.addEventListener('pointermove', function (e) {
    if (giu && e.pointerId === giu.id) {
      var dx = e.clientX - giu.x;
      if (!trascina && Math.abs(dx) > 8) { trascina = true; try { scena.setPointerCapture(e.pointerId); } catch (er) {} scena.classList.add('trascina'); }
      if (trascina) { fa = to = giu.fa - dx / Math.max(120, Math.min(W, H) * .42); tocco(); }
    }
    if (fine && e.pointerType === 'mouse') {
      var k = trascina ? -1 : lastraIn(e);
      lastre.forEach(function (l, j) { l.nt = j === k ? 1 : 0; });
      scena.style.cursor = k < 0 ? '' : (k === idx(to) ? 'zoom-in' : 'pointer');
    }
  });
  function lascia(e) {
    if (!giu || e.pointerId !== giu.id) return;
    if (trascina) { to = Math.round(fa); }
    else if (e.type === 'pointerup') {
      var k = lastraIn(e);
      if (k >= 0) { if (k === idx(to) && Math.abs(fa - to) < .3) apri(); else { vai(k); tocco(); } }
    }
    giu = null; trascina = false; scena.classList.remove('trascina');
  }
  scena.addEventListener('pointerup', lascia);
  scena.addEventListener('pointercancel', lascia);
  scena.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') sopra = true; });
  scena.addEventListener('pointerleave', function () { sopra = false; lastre.forEach(function (l) { l.nt = 0; }); });

  /* si disegna solo quando la giostra è nello schermo */
  var vista = false, gira = false, tPrima = 0, tGiro = 0;
  new IntersectionObserver(function (es) { vista = es[0].isIntersecting; if (vista) parti(); else videoSu(-1); }, { rootMargin: '100px 0px' }).observe(scena);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) parti(); });
  function parti() { if (!gira && vista && !document.hidden) { gira = true; tPrima = 0; requestAnimationFrame(disegna); } }

  function disegna(ms) {
    if (!vista || document.hidden) { gira = false; videoSu(-1); return; }
    requestAnimationFrame(disegna);
    var t = ms / 1000, dt = tPrima ? Math.min(.1, t - tPrima) : .016; tPrima = t;
    aperta = document.documentElement.classList.contains('zoom');
    // gira da sola: ogni GIRO secondi la successiva, se nessuno la tocca e il mouse non è sopra
    if (!still && !sopra && !giu && !aperta && t > fermoFino) { tGiro += dt; if (tGiro > GIRO) { tGiro = 0; to = Math.round(to) + 1; } }
    else tGiro = 0;
    if (!trascina) fa += (to - fa) * (1 - Math.exp(-dt * (still ? 12 : 4.2)));
    if (Math.abs(to - fa) < 1e-4) fa = to;
    var k = idx(to);
    if (k !== davanti) { davanti = k; didascalia(k); }
    // il video parte quando la lastra è arrivata davanti, e si ferma appena riparte il giro o si apre il tutto schermo
    videoSu(!aperta && Math.abs(to - fa) < .04 && !trascina ? k : -1);
    videoPronto();
    lastre.forEach(function (l, i) {
      if (l.n !== l.nt) l.n = l.nt > l.n ? Math.min(l.nt, l.n + dt * 5) : Math.max(l.nt, l.n - dt * 4);
      var v = l.n * l.n * (3 - 2 * l.n);
      l.neon.value = v; l.alone.material.opacity = v * .85; l.alone.visible = v > .001;
      var a = (i - fa) * PASSO, f = Math.cos(a);
      l.g.position.set(Math.sin(a) * RG, still ? 0 : .02 * Math.sin(t * 1.1 + l.ph), Math.cos(a) * RG);
      l.g.rotation.set(0, a, still ? 0 : .01 * Math.sin(t * .7 + l.ph));
      var dav = Math.max(0, f), luce = .3 + .7 * Math.pow(dav, 1.6);
      l.mat.emissive.setScalar(luce * luce);
      l.u.uSfoca.value = (1 - dav) * 2.2; l.u.uGrigio.value = (1 - dav) * .5;
    });
    renderer.render(sc, cam);
  }
  gv.classList.add('pronta');
  parti();
}

var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); avvia(); } }, { rootMargin: '900px 0px' });
io.observe(scena);
})();
