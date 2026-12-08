/* Rain Ink — sfondo a gocce d'inchiostro della home, da «Lavori recenti» in giù (dalla 6.39).
   Una tela fissa dietro le sezioni (come l'onda del portfolio): migliaia di gocce nere laccate, con la forma della goccia
   del logo (modello Blender: scripts/blender/goccia.py → modelli/goccia.bin), che a ogni sezione volano e formano una figura:
     0  Lavori recenti  pioggia lenta, con qualche goccia rossa;
     1  Video           anelli che girano in versi opposti, come quelli di un obiettivo (si assestano quando la giostra cambia video);
     2  Lo studio       una linea che si disegna da sola: il segno dell'infinito («tutto il tempo che serve»), una corda di tre fili
                        di gocce intrecciati; la punta rossa come un ago lo traccia e poi continua a girarci sopra;
     3  Dove siamo      le curve di livello delle colline vere intorno allo studio (scripts/blender/colline.py → modelli/colline.bin),
                        con un segnalino rosso sullo studio e un'onda rossa che parte da lì;
     4  Contattaci      il simbolo del logo: i due rombi e la goccia in 3D, ad anelli, con la goccia rossa dentro.
   Il movimento lo calcola la scheda video (vertex shader): una sola geometria a istanze, un solo disegno per fotogramma.
   Il puntatore scosta le gocce come un ombrello e porta una luce rossa. Si disegna solo quando la prima schermata non copre
   tutto e si ferma con foto o video a tutto schermo; con «riduci movimento» va piano e cambia figura senza volo.
   Non parte nell'anteprima dell'area riservata né senza WebGL: resta il fondo grigio della pagina.
   Three.js, lettura dei modelli e studio di luci vengono da js/lastre3d.js (window.__lastre). */
(function () {
'use strict';
var tela = document.getElementById('gocce'), L = window.__lastre;
if (!tela || !L || !window.fetch || !window.Promise || !window.IntersectionObserver || window.self !== window.top) return;
try { var prova = document.createElement('canvas'); if (!(prova.getContext('webgl2') || prova.getContext('webgl'))) return; } catch (e) { return; }

var SEZ = ['lavori', 'video', 'studio', 'dove', 'contatti'].map(function (id) { return document.getElementById(id); });
if (SEZ.some(function (s) { return !s; })) return;
var hero = document.querySelector('.hero');
var calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
var piccolo = Math.min(screen.width || innerWidth, innerWidth) < 700;     // telefono: meno gocce, goccia leggera
var N = piccolo ? 2600 : 5000;
var FONDO = 0x070709, FOV = 38, TY = Math.tan(FOV / 2 * Math.PI / 180);
var DURATA = 2.4;                        // secondi per passare da una figura all'altra (ogni goccia vola per metà del tempo)
var SPINTA = [1, .55, .45, .5, .8];      // quanto il puntatore scosta le gocce in ogni figura

function caso(seme) {                    // numeri a caso ripetibili (mulberry32)
  return function () { seme = seme + 0x6D2B79F5 | 0; var t = Math.imul(seme ^ seme >>> 15, 1 | seme); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
/* le gocce di ogni figura si ordinano da sinistra a destra: passando da una figura all'altra ognuna vola verso un posto
   più o meno sopra o sotto il suo, e il cambio sembra un riordino invece di un'esplosione */
function ordina(pts, chiave) {
  pts.sort(function (a, b) { return chiave(a) - chiave(b); });
  var f = new Float32Array(N * 4);
  for (var i = 0; i < N; i++) { var p = pts[i]; f[i * 4] = p[0]; f[i * 4 + 1] = p[1]; f[i * 4 + 2] = p[2]; f[i * 4 + 3] = p[3]; }
  return f;
}

/* 0 pioggia: x da -1 a 1 (in proporzione alla vista), fase della caduta, profondità, accento rosso.
   Le gocce in più stanno lontane, nella nebbia: nei cambi di figura arrivano da lì */
function pioggia(r) {
  var vis = piccolo ? 700 : 1300, pts = [];
  for (var i = 0; i < N; i++) {
    var vicina = i < vis;
    pts.push([r() * 2 - 1, r(), vicina ? -(8 + 28 * Math.pow(r(), .7)) : -(48 + 30 * r()), vicina && r() < .03 ? .9 : 0]);
  }
  return ordina(pts, function (p) { return p[0]; });
}

/* 1 anelli: raggio (1 = il più grande), angolo, numero dell'anello, accento.
   [raggio, quante gocce in proporzione, trattini, parte piena dei trattini, tacche, accento] */
var ANELLI = [
  [.17, 1, 0, 1, 0, .9], [.25, .8, 0, 1, 0, 0], [.34, .9, 72, .5, 0, 0], [.44, .55, 0, 1, 48, 0], [.55, 1, 6, .82, 0, 0],
  [.66, .7, 0, 1, 0, 0], [.78, .8, 36, .6, 0, 0], [.89, .5, 0, 1, 96, 0], [1, .7, 3, .9, 0, 0]
];
function anelli() {
  var pts = [], tacche = 0, peso = 0;
  ANELLI.forEach(function (a) { tacche += a[4] * 3; peso += a[0] * a[1] * a[3]; });
  var resto = N - tacche, fatti = 0;
  ANELLI.forEach(function (a, k) {
    for (var t = 0; t < a[4]; t++) {                         // tacche: tre gocce in fila verso l'esterno, ogni dodicesima rossa
      var at = t / a[4] * 2 * Math.PI;
      for (var j = 0; j < 3; j++) pts.push([a[0] + .016 + j * .017, at, k, t % 12 === 0 ? .8 : 0]);
    }
    var n = k === ANELLI.length - 1 ? resto - fatti : Math.round(resto * a[0] * a[1] * a[3] / peso);
    fatti += n;
    for (var i = 0; i < n; i++) {
      var ang;
      if (a[2]) {                                            // trattini: le gocce stanno solo sulla parte piena
        var per = 2 * Math.PI / a[2], l = (i + .5) / n * a[2] * per * a[3], d = Math.floor(l / (per * a[3]));
        ang = d * per + (l - d * per * a[3]);
      } else ang = (i + .5) / n * 2 * Math.PI;
      pts.push([a[0], ang, k, a[5]]);
    }
  });
  return ordina(pts, function (p) { return Math.cos(p[1]) * p[0]; });
}

/* 2 linea: posto lungo il segno dell'infinito (da 0 a 1) e quale dei tre fili della corda; il disegno lo fa lo shader */
function linea() {
  var f = new Float32Array(N * 4), m = Math.ceil(N / 3);
  for (var i = 0; i < N; i++) { f[i * 4] = Math.floor(i / 3) / m; f[i * 4 + 1] = i % 3; }
  return f;
}

/* 3 colline: una curva di livello ogni 30 m (dal file di Blender, presa a passo costante) e il segnalino sullo studio:
   una goccia rossa grande che galleggia sopra e un anellino di perle rosse sul terreno (accento 1 e 0,75) */
function colline(c) {
  var PIN = 13, pts = [], m = N - PIN;
  for (var i = 0; i < m; i++) { var j = Math.floor(i * c.n / m) * 4; pts.push([c.p[j], c.p[j + 1], c.p[j + 2], 0]); }
  pts.push([0, c.hc + .16, 0, 1]);
  for (var k = 1; k < PIN; k++) { var an = k / (PIN - 1) * 2 * Math.PI; pts.push([Math.cos(an) * .03, c.hc, Math.sin(an) * .03, .75]); }
  return ordina(pts, function (p) { return p[0]; });
}

/* 4 simbolo del logo (images/comune/favicon.svg, in unità dell'SVG, poi diviso per 60: il rombo grande va da -1 a 1) */
var P0 = [0, -34], P1 = [8, -20], P2 = [22, -4], P3 = [22, 12];
function profilo(t) {                                      // goccia del logo: punta (Bézier) poi mezzo cerchio; [raggio, y]
  if (t < .5) {
    var s = t * 2, u = 1 - s;
    return [u * u * u * P0[0] + 3 * u * u * s * P1[0] + 3 * u * s * s * P2[0] + s * s * s * P3[0],
            u * u * u * P0[1] + 3 * u * u * s * P1[1] + 3 * u * s * s * P2[1] + s * s * s * P3[1]];
  }
  var a = (t - .5) * Math.PI;
  return [22 * Math.cos(a), 12 + 22 * Math.sin(a)];
}
/* gocce messe ad anelli paralleli lungo il profilo della goccia del logo: sembra una goccia di fili di perle.
   sc = scala rispetto alla goccia grande, y0 = dove sta il centro della pancia, rado = quanto gli anelli stanno staccati */
function anelliGoccia(pts, quante, sc, y0, acc, rado) {
  var tab = [[0, profilo(0)]], lun = 0, area = 0;
  for (var i = 1; i <= 400; i++) { var p = profilo(i / 400), q = tab[i - 1][1], ds = Math.hypot(p[0] - q[0], p[1] - q[1]); lun += ds; area += 2 * Math.PI * p[0] * ds; tab.push([lun, p]); }
  var h = Math.sqrt(area / quante), K = Math.max(2, Math.round(lun / (h * rado))), giri = [], somma = 0;
  for (var j = 0, k = 0; j < K; j++) {
    var l = (j + .5) / K * lun;
    while (tab[k][0] < l) k++;
    giri.push(tab[k][1]); somma += 2 * Math.PI * tab[k][1][0] / h;
  }
  var resto = 0;
  giri.forEach(function (g, j) {
    var n = 2 * Math.PI * g[0] / h * quante / somma + resto, m = Math.max(1, Math.round(n));
    resto = n - m;
    for (var i = 0; i < m; i++) {
      var fi = (i + (j % 2) * .5) / m * 2 * Math.PI;
      pts.push([g[0] * sc * Math.cos(fi), -(y0 + (g[1] - 12) * sc), g[0] * sc * Math.sin(fi), acc]);
    }
  });
}
function firma(r) {
  var pts = [];
  function tratto(x0, y0, x1, y1, n, acc) {
    for (var j = 0; j < n; j++) { var t = (j + .5) / n; pts.push([x0 + (x1 - x0) * t, -(y0 + (y1 - y0) * t), (r() - .5) * 1.2, acc]); }
  }
  function rombo(h, n) {
    var c = [[0, -h], [h, 0], [0, h], [-h, 0]];
    for (var k = 0; k < 4; k++) tratto(c[k][0], c[k][1], c[(k + 1) % 4][0], c[(k + 1) % 4][1], Math.round(n / 4), 0);
  }
  rombo(60, Math.round(N * .2)); rombo(48, Math.round(N * .16));
  anelliGoccia(pts, Math.round(N * .025), 4 / 22, 17, .8, 1);  // goccia rossa dentro: pancia di raggio 4 in (0,17)
  anelliGoccia(pts, Math.round(N * .3), 1, 12, 0, 2.6);        // goccia grande: pancia di raggio 22 in (0,12), pochi anelli ben staccati
  pts.forEach(function (p) { p[0] /= 60; p[1] /= 60; p[2] /= 60; });
  while (pts.length < N) pts.push([r() * 2 - 1, r() * 2 - 1, r(), -1]);   // le altre aspettano lontano, nella nebbia (accento -1)
  pts.length = N;
  return ordina(pts, function (p) { return p[0]; });
}

var VERT = [
  'attribute vec4 aF0; attribute vec4 aF1; attribute vec4 aF2; attribute vec4 aF3; attribute vec4 aF4; attribute vec4 aSeme;',
  'uniform float uT; uniform float uDa; uniform float uA; uniform float uP; uniform float uGira; uniform float uTanY; uniform float uAsp;',
  'uniform vec3 uRo; uniform vec3 uRd; uniform float uPres; uniform float uSpinta;',
  'uniform vec4 uLinea;',
  'uniform vec4 uAnelli; uniform vec4 uColline; uniform vec4 uFirma;',
  'varying float vAcc;',
  'vec3 gPos; vec3 gSca; mat3 gRot; float gAcc;',
  'mat3 rotX( float a ) { float c = cos( a ), s = sin( a ); return mat3( 1., 0., 0., 0., c, s, 0., -s, c ); }',
  'mat3 rotY( float a ) { float c = cos( a ), s = sin( a ); return mat3( c, 0., -s, 0., 1., 0., s, 0., c ); }',
  // 0 pioggia: cade e ricomincia da sopra appena esce dalla vista (a ogni profondità la vista è più o meno larga)
  'void pioggia( out vec3 p, out vec3 s, out float a ) {',
  '  float z = aF0.z, h = -z * uTanY * 1.18, w = -z * uTanY * uAsp * 1.12, v = .45 + .75 * aSeme.z;',
  '  float y = h - mod( aF0.y * 2. * h + uT * v, 2. * h );',
  '  p = vec3( aF0.x * w + y * .05 + .12 * sin( uT * .4 + aSeme.w * 6.283 ), y, z );',
  '  s = vec3( 1., 1.3, 1. ) * ( .06 + .075 * aSeme.x ); a = aF0.w; }',
  // 1 anelli: piano inclinato visto dall'alto; anelli pari e dispari girano in versi opposti, quelli interni più svelti
  'void anelli( out vec3 p, out vec3 s, out float a ) {',
  '  float k = aF1.z, dir = mod( k, 2. ) < .5 ? 1. : -1.;',
  '  float th = aF1.y + dir * ( uT * ( .03 + .05 * ( 1. - aF1.x ) ) + uAnelli.z * ( 1.25 - aF1.x ) );',
  '  float r = aF1.x * uAnelli.x * ( 1. + uAnelli.w * .05 * sin( k * 2.1 + 1.3 ) );',
  '  p = rotY( .12 * sin( uT * .11 ) ) * rotX( -uAnelli.y + .04 * sin( uT * .17 ) ) * vec3( cos( th ) * r, sin( th ) * r, 0. ) + vec3( 0., -uTanY * 20. * .12, -20. );',
  '  a = aF1.w; s = vec3( .055 + .035 * aF1.x + .02 * aSeme.x ) * ( 1. + .25 * a ); }',
  // 2 linea: lemniscata di Gerono larga quanto la vista (in piedi, come un 8, se la vista è stretta); tre fili che girano
  // intorno al segno; le gocce non ancora disegnate aspettano, piccolissime, sulla punta; la scia rossa segue l'ago
  'vec3 infinito( float s ) {',
  '  float t = s * 6.28318, cx = cos( t ), cy = sin( t ) * cos( t );',
  '  return uAsp >= .9 ? vec3( cx * uTanY * uAsp * 18. * .9, cy * uTanY * 18. * 1.7, sin( t ) * 1.2 )',
  '                    : vec3( cy * uTanY * uAsp * 18. * 1.6, cx * uTanY * 18. * .86, sin( t ) * 1.2 ); }',
  'void linea( out vec3 p, out vec3 s, out float a ) {',
  '  float sv = aF2.x, q = uLinea.x, sd = min( sv, q );',
  '  vec3 c = infinito( sd ), tg = normalize( infinito( sd + .002 ) - infinito( sd - .002 ) );',
  '  vec3 n1 = normalize( cross( tg, vec3( 0., 0., 1. ) ) ), n2 = cross( tg, n1 );',
  '  float fi = sd * 6.28318 * 34. + aF2.y * 2.0944 + uT * .5;',
  '  c += ( n1 * cos( fi ) + n2 * sin( fi ) ) * .1;',
  '  p = rotY( uLinea.w ) * rotX( uLinea.z ) * c + vec3( 0., 0., -18. );',
  '  float vis = 1. - smoothstep( q - .002, q, sv ), d = fract( uLinea.y - sv );',
  '  a = exp( -pow( d / .016, 2. ) ) * vis;',
  '  s = vec3( .048 + .016 * aSeme.x ) * vis + .05 * a; }',
  // 3 colline: terreno visto da nord, girato piano avanti e indietro e inclinato verso chi guarda; onda rossa che parte dallo studio
  'void colline( out vec3 p, out vec3 s, out float a ) {',
  '  float r = uColline.z + 3.14159, c = cos( r ), sn = sin( r );',
  '  vec2 xz = vec2( c * aF3.x - sn * aF3.z, sn * aF3.x + c * aF3.z );',
  '  p = rotX( 1.1 ) * vec3( xz.x * uColline.x, ( aF3.y - .5 ) * uColline.y, xz.y * uColline.x ) + vec3( 0., .6, -24. );',
  '  float d = length( aF3.xz ), R = uColline.w, pin = step( .9, aF3.w );',
  '  p += rotX( 1.1 ) * vec3( 0., pin * .08 * sin( uT * 1.3 ), 0. );',
  '  a = max( aF3.w, exp( -pow( ( d - R ) / .03, 2. ) ) * ( 1. - smoothstep( .3, 1.1, R ) ) * .6 );',
  '  s = vec3( .05 + .022 * aSeme.x ) * ( 1. + .25 * step( .5, aF3.w ) ) + pin * .16; }',
  // 4 simbolo del logo: dondola piano
  'void firma( out vec3 p, out vec3 s, out float a ) {',
  '  if ( aF4.w < -.5 ) { p = vec3( aF4.x * 30., aF4.y * 18., -62. - aF4.z * 12. ); s = vec3( .06 ); a = 0.; return; }',
  '  p = rotY( uFirma.y ) * aF4.xyz * uFirma.x + vec3( 0., 0., -22. );',
  '  a = aF4.w; s = vec3( .052 + .03 * aSeme.x ) * ( 1. + .2 * a ); }',
  'void forma( float k, out vec3 p, out vec3 s, out float a ) {',
  '  if ( k < .5 ) pioggia( p, s, a ); else if ( k < 1.5 ) anelli( p, s, a ); else if ( k < 2.5 ) linea( p, s, a );',
  '  else if ( k < 3.5 ) colline( p, s, a ); else firma( p, s, a ); }',
  // passaggio fra due figure: ogni goccia parte con il suo ritardo e vola ad arco; poi l'ombrello del puntatore
  'void gocce() {',
  '  vec3 p, s, p0, s0; float a, a0, vol = 0.;',
  '  forma( uA, p, s, a );',
  '  float st = uGira > .5 ? 1. - aSeme.y : aSeme.y, m = clamp( ( uP - st * .5 ) * 2., 0., 1. );',
  '  m = m * m * ( 3. - 2. * m );',
  '  if ( m < 1. ) {',
  '    forma( uDa, p0, s0, a0 );',
  '    p = mix( p0, p, m ); s = mix( s0, s, m ); a = a0 * ( 1. - smoothstep( 0., .35, m ) ) + a * smoothstep( .65, 1., m );',
  '    vol = sin( 3.14159 * m );',
  '    p += vol * vec3( ( aSeme.w - .5 ) * 5., ( aSeme.x - .5 ) * 3. + 1.2, ( aSeme.z - .5 ) * 4. );',
  '  }',
  '  vec3 v = p - uRo; float t = max( dot( v, uRd ), .5 );',
  '  vec3 o = v - uRd * t; float d = length( o ), rr = .085 * t;',
  '  float f = uPres * uSpinta * exp( -d * d / ( rr * rr ) );',
  '  p += o / max( d, 1e-4 ) * f * rr * 1.5;',
  '  a = max( a, f * .35 );',
  '  float ang = ( aSeme.w - .5 ) * .35 + .12 * sin( uT * ( .5 + aSeme.x ) + aSeme.z * 6.283 ) + vol * 2.5 * ( aSeme.y - .5 );',
  '  float c = cos( ang ), sn = sin( ang );',
  '  gRot = mat3( c, sn, 0., -sn, c, 0., 0., 0., 1. ); gPos = p; gSca = max( s, vec3( 1e-5 ) ); gAcc = a; }'
].join('\n');

function avvia() {
  function bin(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + ' ' + r.status); return r.arrayBuffer(); }); }
  Promise.all([L.tre(), bin('modelli/goccia.bin?v=1'), bin('modelli/colline.bin?v=1')])
    .then(function (ris) {
      var dv = new DataView(ris[2]);
      if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'PUNT') throw new Error('colline: formato');
      var n = dv.getUint32(8, true);
      monta(L.leggi(ris[1]), { n: n, hc: dv.getFloat32(12, true), p: new Float32Array(ris[2], 16, n * 4) });
    })
    .catch(function (e) { try { console.warn('Sfondo a gocce non disponibile: ' + (e && e.message)); } catch (er) {} });
}

function monta(parti, dem) {
  var T = THREE, base = parti[piccolo ? 1 : 0];
  var renderer;
  try { renderer = new T.WebGLRenderer({ canvas: tela, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, piccolo ? 1.5 : 2));
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.setClearColor(FONDO, 1);

  var scena = new T.Scene();
  scena.fog = new T.Fog(FONDO, 16, 50);
  var cam = new T.PerspectiveCamera(FOV, 1, .3, 90);
  scena.add(cam);
  scena.add(new T.HemisphereLight(0xf3ece4, 0x141316, .38));
  var chiave = new T.DirectionalLight(0xfff6ee, .65); chiave.position.set(-6, 10, 8); scena.add(chiave);
  var rossa = new T.PointLight(0xb3261c, 0, 16, 1.6); scena.add(rossa);
  var ago = new T.PointLight(0xc42a1f, 0, 4.5, 1.4); scena.add(ago);   // punta della linea (studio) e goccia rossa del logo

  /* geometria a istanze: la goccia di Blender, per ogni goccia il suo posto nelle cinque figure e quattro numeri a caso */
  var g = new T.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal);
  var r = caso(7);
  [pioggia(r), anelli(), linea(), colline(dem), firma(r)].forEach(function (f, k) { g.setAttribute('aF' + k, new T.InstancedBufferAttribute(f, 4)); });
  var seme = new Float32Array(N * 4); for (var i = 0; i < N * 4; i++) seme[i] = r();
  g.setAttribute('aSeme', new T.InstancedBufferAttribute(seme, 4));
  g.instanceCount = N;

  var U = {
    uT: { value: 0 }, uDa: { value: 0 }, uA: { value: 0 }, uP: { value: 1 }, uGira: { value: 0 },
    uTanY: { value: TY }, uAsp: { value: 1 },
    uRo: { value: new T.Vector3() }, uRd: { value: new T.Vector3(0, 0, -1) }, uPres: { value: 0 }, uSpinta: { value: 1 },
    uLinea: { value: new T.Vector4(1, 0, 0, 0) },
    uAnelli: { value: new T.Vector4(10, .95, 0, 0) }, uColline: { value: new T.Vector4(16, 3, 0, 0) }, uFirma: { value: new T.Vector4(5, 0, 0, 0) }
  };
  /* lacca nera come le lastre, con il rosso dell'accento che brilla di luce propria */
  var mat = new T.MeshPhysicalMaterial({ color: 0x0b0b0e, metalness: .1, roughness: .3, clearcoat: 1, clearcoatRoughness: .07,
    envMap: L.studio(renderer), envMapIntensity: .95 });
  mat.onBeforeCompile = function (sh) {
    for (var k in U) sh.uniforms[k] = U[k];
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT)
      .replace('#include <beginnormal_vertex>', 'gocce();\nvec3 objectNormal = normalize( gRot * ( normal / gSca ) );')
      .replace('#include <begin_vertex>', 'vec3 transformed = gRot * ( position * gSca ) + gPos;\nvAcc = gAcc;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAcc;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix( diffuseColor.rgb, vec3( .3, .015, .01 ), clamp( vAcc, 0., 1. ) );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3( .6, .025, .018 ) * vAcc * 1.7;');
  };
  var mesh = new T.Mesh(g, mat); mesh.frustumCulled = false; scena.add(mesh);

  function misura() {
    var w = tela.clientWidth || innerWidth, h = tela.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    U.uAsp.value = cam.aspect;
    U.uAnelli.value.x = Math.max(20 * TY * cam.aspect * 1.2, 7.5);         // raggio dell'anello più grande
    U.uColline.value.x = Math.max(24 * TY * cam.aspect * .95, 7);          // metà lato del terreno
    U.uFirma.value.x = Math.min(22 * TY * 1.12, 22 * TY * cam.aspect * 1.02);  // metà del rombo grande (un po' oltre la vista)
  }
  misura();
  var attesa;
  addEventListener('resize', function () { clearTimeout(attesa); attesa = setTimeout(function () { misura(); posizioni(); }, 120); });

  /* puntatore: punto in coordinate dello schermo, seguito morbido; sul telefono vale solo per un attimo dopo un tocco */
  var ndc = new T.Vector2(), ndcM = new T.Vector2(), voglia = 0, pres = 0, tocco = 0, rc = new T.Raycaster();
  function dove(e) { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); if (pres < .05) ndcM.copy(ndc); }
  addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { dove(e); voglia = 1; } }, { passive: true });
  addEventListener('pointerdown', function (e) { dove(e); voglia = 1; if (e.pointerType !== 'mouse') tocco = 1; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', function () { voglia = 0; });
  addEventListener('blur', function () { voglia = 0; });

  /* passaggi fra figure: da, a, avanzamento; se si torna indietro a metà, il volo si inverte senza salti */
  var da = 0, a = 0, P = 1, gira = false, coda = -1;
  function vaiA(k) {
    if (calmo) { if (k !== a && !tela.classList.contains('cambio')) { tela.classList.add('cambio'); setTimeout(function () { da = a = k; P = 1; tela.classList.remove('cambio'); }, 320); } return; }
    if (P >= 1) { if (k !== a) { da = a; a = k; P = 0; gira = false; entra(k); } coda = -1; return; }
    if (k === a) { coda = -1; return; }
    if (k === da) { da = a; a = k; P = 1 - P; gira = !gira; coda = -1; return; }
    coda = k;
  }
  function entra(k) { if (k === 2) { lin.q = .04; lin.testa = lin.q; } }

  /* linea dello studio: arrivando nella sezione l'ago la ridisegna in 9 s, poi continua a girarci sopra (un giro ogni 30 s) */
  var lin = { q: 1, testa: 0 };
  function lineaPasso(dt) {
    if (lin.q < 1) { lin.q = Math.min(1, lin.q + dt / 9); lin.testa = lin.q; }
    else lin.testa = (lin.testa + dt / 30) % 1;
    U.uLinea.value.set(lin.q, lin.testa, .1 * Math.sin(tempo * .06), .3 * Math.sin(tempo * .08));
  }
  function infinito(sv, v) {                                                // come nello shader: dove sta l'ago
    var t = sv * 2 * Math.PI, cx = Math.cos(t), cy = Math.sin(t) * Math.cos(t), as = cam.aspect;
    if (as >= .9) v.set(cx * TY * as * 18 * .9, cy * TY * 18 * 1.7, Math.sin(t) * 1.2);
    else v.set(cy * TY * as * 18 * 1.6, cx * TY * 18 * .86, Math.sin(t) * 1.2);
    return v.applyEuler(eul.set(U.uLinea.value.z, U.uLinea.value.w, 0, 'YXZ'));
  }
  var eul = new T.Euler(), vv = new T.Vector3();

  /* anelli: quando la giostra dei video cambia video fanno un giro in più e si assestano come una messa a fuoco */
  var spin = 0, spinV = 0, colpo = 9;
  document.addEventListener('giostra:cambio', function () { spinV += 1; colpo = 0; });

  var tempo = 0, prima = 0, vel = calmo ? .2 : 1, dentro = false;
  /* dove stanno le sezioni nella pagina: si misurano ogni tanto (foto e mappa possono allungare la pagina), non a ogni fotogramma */
  var cime = [], fondoHero = 0, misurate = 0;
  function posizioni() {
    var y = scrollY || pageYOffset || 0;
    cime = SEZ.map(function (el) { return el.getBoundingClientRect().top + y; });
    fondoHero = hero ? hero.getBoundingClientRect().bottom + y : 0;
    misurate = performance.now();
  }
  function sezione() {                                                       // quella che occupa il centro dello schermo
    var m = (scrollY || pageYOffset || 0) + innerHeight * .55, k = 0;
    for (var i = 0; i < cime.length; i++) if (cime[i] < m) k = i;
    return k;
  }
  posizioni();
  addEventListener('load', posizioni);
  function giro(ora) {
    requestAnimationFrame(giro);
    var dt = Math.min(.05, prima ? (ora - prima) / 1000 : .016); prima = ora;
    if (document.documentElement.classList.contains('zoom')) return;        // foto o video a tutto schermo
    if (ora - misurate > 1500) posizioni();
    if (hero && fondoHero - (scrollY || pageYOffset || 0) >= innerHeight - 1) { dentro = false; return; }   // la prima schermata copre tutto
    if (!dentro) { dentro = true; posizioni(); }
    tempo += dt * vel;
    vaiA(sezione());
    if (P < 1) {
      P = Math.min(1, P + dt / (coda >= 0 ? DURATA * .5 : DURATA));
      if (P >= 1 && coda >= 0) { var c = coda; coda = -1; if (c !== a) { da = a; a = c; P = 0; gira = false; entra(c); } }
    }
    U.uT.value = tempo; U.uDa.value = da; U.uA.value = a; U.uP.value = P; U.uGira.value = gira ? 1 : 0;
    U.uSpinta.value = SPINTA[da] + (SPINTA[a] - SPINTA[da]) * P;

    if (tocco > 0) { tocco -= dt; if (tocco <= 0) voglia = 0; }
    pres += (voglia - pres) * (1 - Math.exp(-dt * 4));
    ndcM.lerp(ndc, 1 - Math.exp(-dt * 8));
    cam.rotation.set(ndcM.y * .015 * pres, -ndcM.x * .025 * pres, 0);
    cam.updateMatrixWorld();
    rc.setFromCamera(ndcM, cam);
    U.uRo.value.copy(rc.ray.origin); U.uRd.value.copy(rc.ray.direction); U.uPres.value = pres;
    rossa.position.copy(rc.ray.origin).addScaledVector(rc.ray.direction, 12); rossa.intensity = 2.4 * pres;

    lineaPasso(dt * vel);
    spin += (spinV - spin) * (1 - Math.exp(-dt * 1.6)); colpo += dt;
    U.uAnelli.value.z = spin; U.uAnelli.value.w = Math.exp(-colpo * 1.4) * Math.sin(colpo * 7);
    U.uColline.value.z = .25 * Math.sin(tempo * .035); U.uColline.value.w = (tempo * .14) % 1.7;
    U.uFirma.value.y = .42 * Math.sin(tempo * .2);
    var w3 = (a === 3 ? P : 0) + (da === 3 ? 1 - P : 0);
    scena.fog.far = 50 + 22 * w3;
    var w2 = (a === 2 ? P : 0) + (da === 2 ? 1 - P : 0), w4 = (a === 4 ? P : 0) + (da === 4 ? 1 - P : 0);
    if (w2 > w4) {                                                          // sull'ago della linea
      infinito(lin.testa, vv); ago.position.set(vv.x, vv.y, vv.z - 18 + .5);
      ago.intensity = 3 * w2 * w2 * w2; ago.distance = 2.6;
    } else {                                                                // dentro la goccia grande del logo, all'altezza di quella rossa
      ago.position.set(0, -17 / 60 * U.uFirma.value.x, -22);
      ago.intensity = 2.6 * w4 * w4 * w4; ago.distance = 4.5;
    }
    renderer.render(scena, cam);
  }
  da = a = sezione(); P = 1;
  U.uDa.value = U.uA.value = a; lineaPasso(0); renderer.render(scena, cam);   // primo disegno subito: la tela non resta mai vuota
  requestAnimationFrame(function (t) { prima = t; tela.classList.add('pronta'); giro(t); });
}

var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); avvia(); } }, { rootMargin: '700px 0px' });
io.observe(SEZ[0]);
})();
