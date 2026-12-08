/* Rain Ink — sfondo «galleria buia» del portfolio (dalla 6.42, al posto dell'onda di cubetti).
   Basta una <canvas id="galleria" aria-hidden="true"> nella pagina e, prima di questo file, js/vendor/three.min.js.
   Si è dentro una sala scura e si guarda la parete di fondo: dal soffitto scendono fasci di luce (quasi tutti caldi,
   qualcuno rosso neon, ogni tanto uno che sfarfalla) che attraversano una foschia leggera e fanno pozze di luce
   sul muro; nel fascio brilla il pulviscolo. I fasci ondeggiano piano da soli e quelli vicini al puntatore si
   girano verso di lui. Scorrendo la pagina si cammina lungo la parete e i fasci passano di lato.
   Come è fatto (Three.js r147):
   - la sala (foschia illuminata e parete) è calcolata da uno shader a tutto schermo che percorre ogni raggio di vista
     a piccoli passi; si disegna a metà risoluzione in una tela nascosta e poi si stende sullo schermo (la luce nella
     nebbia è morbida, non serve di più);
   - il pulviscolo sono punti 3D disegnati sopra a piena risoluzione, accesi solo dove passa un fascio.
   Si ferma con foto o video a tutto schermo; con «riduci movimento» va piano. Non parte nell'anteprima dell'area
   riservata; senza WebGL resta il fondo grigio della pagina. */
(function () {
'use strict';
var tela = document.getElementById('galleria');
if (!tela || !window.THREE || window.self !== window.top) return;
var T = THREE, renderer;
try { renderer = new T.WebGLRenderer({ canvas: tela, antialias: false, powerPreference: 'high-performance' }); }
catch (e) { return; }

var calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
var piccolo = Math.min(screen.width || innerWidth, innerWidth) < 700;
var FOV = 50, MURO = -14, PASSO = 6, SCORRE = .0042;   // SCORRE: metri di sala per pixel di pagina
renderer.setClearColor(0x000000, 1);
renderer.autoClear = false;

/* ---------- i fasci (stesso codice nello shader della sala e in quello del pulviscolo) ---------- */
var GLSL_FASCI = [
  'uniform float uT;',
  'uniform vec3 uMuroM;',          // punto della parete sotto il puntatore
  'uniform float uPres;',          // quanto il puntatore è presente (0-1)
  'const float PASSO = ' + PASSO.toFixed(2) + ';',
  'float h1( float n ) { return fract( sin( n * 127.1 + 3.7 ) * 43758.5453 ); }',
  /* il fascio numero k: sorgente S sul soffitto, direzione D, colore C, apertura (tangente del mezzo angolo) */
  'void fascio( float k, out vec3 S, out vec3 D, out vec3 C, out float tA ) {',
  '  float r1 = h1( k ), r2 = h1( k + 7.31 ), r3 = h1( k + 13.17 ), r4 = h1( k + 29.71 );',
  '  float x = k * PASSO + ( r1 - .5 ) * 2.;',
  '  S = vec3( x, 5.4 + r4 * .6, -8.6 - r2 * 2.6 );',
  '  vec3 B = vec3( x + ( r3 - .5 ) * 2.6 + sin( uT * .13 + r1 * 6.283 ) * .8,',
  '                 -2.2 + ( r4 - .5 ) * 2.6 + cos( uT * .1 + r2 * 6.283 ) * .45, ' + MURO.toFixed(1) + ' );',
  '  float vicino = uPres * .6 * exp( -pow( uMuroM.x - x, 2. ) / 14. );',   // i fasci vicini guardano il puntatore
  '  B = mix( B, uMuroM, vicino );',
  '  D = normalize( B - S );',
  '  tA = .13 + .08 * r2;',
  '  C = r3 < .14 ? vec3( 1., .16, .1 ) * 1.2 : mix( vec3( 1., .83, .64 ), vec3( 1., .93, .84 ), r1 );',
  '  if ( r4 > .9 ) C *= .0;',                                           // spento
  '  else if ( r4 > .8 ) C *= .55 + .45 * step( .12, h1( floor( uT * 7. ) + k * 3.1 ) );',   // sfarfalla
  '}',
  /* quanta luce del fascio arriva nel punto P: bordo morbido, centro più caldo, cala con la distanza */
  'float cono( vec3 P, vec3 S, vec3 D, float tA ) {',
  '  vec3 v = P - S; float a = dot( v, D );',
  '  if ( a <= 0. ) return 0.;',
  '  float rad = a * tA, perp = length( v - D * a ) / rad;',
  '  return ( 1. - smoothstep( .78, 1., perp ) ) * ( .7 + 1.1 * ( 1. - perp ) * ( 1. - perp ) ) / ( 1. + .02 * a * a );',
  '}',
  'vec3 luci( vec3 P ) {',
  '  float k0 = floor( P.x / PASSO + .5 ); vec3 L = vec3( 0. ), S, D, C; float tA;',
  '  for ( int j = -1; j <= 1; j++ ) { fascio( k0 + float( j ), S, D, C, tA ); L += C * cono( P, S, D, tA ); }',
  '  return L;',
  '}'
].join('\n');

/* ---------- la sala: foschia illuminata + parete, a metà risoluzione ---------- */
var uSala = {
  uT: { value: 0 }, uCam: { value: new T.Vector3() }, uTan: { value: new T.Vector2(1, 1) },
  uMuroM: { value: new T.Vector3(0, 0, MURO) }, uPres: { value: 0 }, uPassi: { value: piccolo ? 16 : 26 }
};
var sala = new T.ShaderMaterial({
  uniforms: uSala, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }',
  fragmentShader: [
    'varying vec2 vUv;',
    'uniform vec3 uCam; uniform vec2 uTan; uniform float uPassi;',
    GLSL_FASCI,
    'float hh( vec3 p ) { return fract( sin( dot( p, vec3( 17.13, 113.7, 41.9 ) ) ) * 43758.5453 ); }',
    'float rumore( vec3 p ) {',
    '  vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );',
    '  return mix( mix( mix( hh( i ), hh( i + vec3( 1, 0, 0 ) ), f.x ), mix( hh( i + vec3( 0, 1, 0 ) ), hh( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),',
    '              mix( mix( hh( i + vec3( 0, 0, 1 ) ), hh( i + vec3( 1, 0, 1 ) ), f.x ), mix( hh( i + vec3( 0, 1, 1 ) ), hh( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );',
    '}',
    /* foschia: due ottave di rumore che salgono e scivolano piano */
    'float nebbia( vec3 p ) {',
    '  vec3 q = p * .7 + vec3( uT * .05, uT * .03, uT * .02 );',
    '  float n = .6 * rumore( q ) + .4 * rumore( q * 2.7 + 4.1 );',
    '  return .12 + 1.5 * n * n;',
    '}',
    'void main() {',
    '  vec3 rd = normalize( vec3( ( vUv.x * 2. - 1. ) * uTan.x, ( vUv.y * 2. - 1. ) * uTan.y, -1. ) ), ro = uCam;',
    '  float tM = ( ' + MURO.toFixed(1) + ' - ro.z ) / rd.z, t0 = 2.5, dt = ( tM - t0 ) / uPassi;',
    '  float j = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) + uT * .7 ) * 43758.5453 );',   // passi sfalsati: niente righe
    '  vec3 acc = vec3( 0. );',
    '  for ( int i = 0; i < 26; i++ ) {',
    '    if ( float( i ) >= uPassi ) break;',
    '    vec3 P = ro + rd * ( t0 + ( float( i ) + j ) * dt );',
    '    acc += luci( P ) * nebbia( P );',
    '  }',
    '  acc *= dt * .045;',
    /* la parete: intonaco scuro, pozze di luce dei fasci, appena un po\' di luce che sale dal basso */
    '  vec3 W = ro + rd * tM;',
    '  float into = .82 + .18 * rumore( vec3( W.xy * 2.1, 0. ) ) + .1 * ( rumore( vec3( W.xy * 13., 1. ) ) - .5 );',
    '  vec3 muro = vec3( .1, .094, .1 ) * into * ( luci( W + vec3( 0., 0., .02 ) ) * 1.1 + .04 + .03 * smoothstep( -4., 1., -W.y ) );',
    '  vec3 c = muro + acc;',
    '  c = 1. - exp( -c * 1.6 );',                                            // niente bianchi bruciati
    '  c = pow( c, vec3( 1. / 2.2 ) );',
    '  c += ( j - .5 ) / 255.;',                                             // grana: niente gradini nelle sfumature
    '  gl_FragColor = vec4( c, 1. );',
    '}'
  ].join('\n')
});
var quad = new T.Mesh(new T.PlaneGeometry(2, 2), sala);
var scenaSala = new T.Scene(); scenaSala.add(quad);
var fisso = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
var bersaglio = new T.WebGLRenderTarget(4, 4, { depthBuffer: false, stencilBuffer: false });

/* stendere la sala sullo schermo (con un velo che scurisce i bordi) */
var stendi = new T.ShaderMaterial({
  uniforms: { uSala: { value: bersaglio.texture } }, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }',
  fragmentShader: [
    'varying vec2 vUv; uniform sampler2D uSala;',
    'void main() {',
    '  vec3 c = texture2D( uSala, vUv ).rgb;',
    '  vec2 d = vUv - .5; c *= 1. - .55 * smoothstep( .25, .85, dot( d, d ) * 2.2 );',
    '  gl_FragColor = vec4( c, 1. );',
    '}'
  ].join('\n')
});
var scenaStendi = new T.Scene(); scenaStendi.add(new T.Mesh(new T.PlaneGeometry(2, 2), stendi));

/* ---------- il pulviscolo ---------- */
var N = piccolo ? 700 : 1800, LARGO = 26;
var base = new Float32Array(N * 3), caso = new Float32Array(N);
for (var i = 0; i < N; i++) {
  base[i * 3] = Math.random() * LARGO; base[i * 3 + 1] = -4.6 + Math.random() * 10; base[i * 3 + 2] = -13.5 + Math.random() * 9;
  caso[i] = Math.random();
}
var geoP = new T.BufferGeometry();
geoP.setAttribute('position', new T.BufferAttribute(base, 3));
geoP.setAttribute('aCaso', new T.BufferAttribute(caso, 1));
var uPolvere = { uT: uSala.uT, uMuroM: uSala.uMuroM, uPres: uSala.uPres, uCamX: { value: 0 }, uScala: { value: 1 } };
var polvere = new T.Points(geoP, new T.ShaderMaterial({
  uniforms: uPolvere, transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending,
  vertexShader: [
    'attribute float aCaso; uniform float uCamX; uniform float uScala;',
    'varying vec3 vCol;',
    GLSL_FASCI,
    'void main() {',
    '  vec3 p = position;',
    '  p.x = uCamX + mod( p.x - uCamX + ' + (LARGO / 2) + '., ' + LARGO + '. ) - ' + (LARGO / 2) + '.;',   // il pulviscolo segue chi cammina
    '  float f = aCaso * 40.;',
    '  p += vec3( sin( uT * .11 + f ) * .5 + sin( uT * .37 + f * 1.7 ) * .12,',
    '             sin( uT * .09 + f * 2.3 ) * .45 - .08 * sin( uT * .05 + f ),',
    '             cos( uT * .1 + f * 1.3 ) * .4 );',
    '  vec3 dm = p - uMuroM; dm.z *= .25;',                                    // il puntatore smuove la polvere
    '  p.xy += normalize( dm.xy + .001 ) * uPres * .5 * exp( -dot( dm, dm ) / 2.5 );',
    '  float luccica = .55 + .45 * sin( uT * ( 1. + 2.5 * aCaso ) + f );',
    '  vCol = luci( p ) * luccica * ( .35 + .65 * aCaso );',
    '  vec4 mv = modelViewMatrix * vec4( p, 1. );',
    '  gl_Position = projectionMatrix * mv;',
    '  gl_PointSize = uScala * ( .5 + 1.1 * aCaso ) / -mv.z;',
    '}'
  ].join('\n'),
  fragmentShader: [
    'varying vec3 vCol;',
    'void main() {',
    '  float d = length( gl_PointCoord - .5 ), a = 1. - smoothstep( .1, .5, d );',
    '  gl_FragColor = vec4( vCol * a * 1.3, 1. );',
    '}'
  ].join('\n')
}));
polvere.frustumCulled = false;
var scenaPolvere = new T.Scene(); scenaPolvere.add(polvere);
var cam = new T.PerspectiveCamera(FOV, 1, .1, 50);

/* ---------- misure ---------- */
var scalaSala = piccolo ? .42 : .5;
function misura() {
  var w = innerWidth, h = innerHeight, pr = Math.min(devicePixelRatio || 1, piccolo ? 2 : 1.5);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  bersaglio.setSize(Math.max(2, Math.round(w * pr * scalaSala)), Math.max(2, Math.round(h * pr * scalaSala)));
  cam.aspect = w / h;
  if (cam.aspect < .8) cam.fov = 2 * Math.atan(Math.tan(FOV * Math.PI / 360) * 1.25) * 180 / Math.PI;   // telefono: un po' più di sala in alto
  else cam.fov = FOV;
  cam.updateProjectionMatrix();
  var ty = Math.tan(cam.fov * Math.PI / 360);
  uSala.uTan.value.set(ty * cam.aspect, ty);
  uPolvere.uScala.value = h * pr / (2 * ty) * .02;
}
misura();
var attesa, largo = innerWidth;
addEventListener('resize', function () {
  clearTimeout(attesa);
  attesa = setTimeout(function () {
    // sul telefono la barra dell'indirizzo cambia l'altezza mentre si scorre: allora basta poco
    if (innerWidth === largo && Math.abs(innerHeight - tela.clientHeight) < 140) { misura(); return; }
    largo = innerWidth; misura();
  }, 150);
});

/* ---------- puntatore: il punto della parete sotto di lui; sul telefono resta per un po' dopo un tocco ---------- */
var mx = 0, my = 0, voglia = 0, tocco = 0, muroVoluto = new T.Vector3(0, 0, MURO);
function dove(e) {
  mx = e.clientX / innerWidth * 2 - 1; my = -(e.clientY / innerHeight) * 2 + 1;
  if (uSala.uPres.value < .05) { verso(); uSala.uMuroM.value.copy(muroVoluto); }
}
function verso() {                                // anche scorrendo il puntatore resta sullo stesso punto dello schermo
  var ty = Math.tan(cam.fov * Math.PI / 360), d = -MURO;
  muroVoluto.set(cam.position.x + mx * ty * cam.aspect * d, cam.position.y + my * ty * d, MURO);
}
addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { dove(e); voglia = 1; } }, { passive: true });
addEventListener('pointerdown', function (e) { dove(e); voglia = 1; if (e.pointerType !== 'mouse') tocco = 3; }, { passive: true });
document.documentElement.addEventListener('pointerleave', function () { voglia = 0; });
addEventListener('blur', function () { voglia = 0; });

/* ---------- giro ---------- */
var tempo = 7, prima = 0, vel = calmo ? .25 : 1, camX = (scrollY || 0) * SCORRE, mxS = 0, myS = 0;
function disegna() {
  renderer.setRenderTarget(bersaglio); renderer.clear(); renderer.render(scenaSala, fisso);
  renderer.setRenderTarget(null); renderer.clear(); renderer.render(scenaStendi, fisso);
  renderer.render(scenaPolvere, cam);
}
function aggiorna(dt) {
  uSala.uT.value = tempo;
  camX += ((scrollY || pageYOffset || 0) * SCORRE - camX) * (1 - Math.exp(-dt * (calmo ? 2 : 4)));
  var pres = uSala.uPres.value;
  if (tocco > 0) { tocco -= dt; if (tocco <= 0) voglia = 0; }
  pres += (voglia - pres) * (1 - Math.exp(-dt * 2.5)); uSala.uPres.value = pres;
  mxS += (mx * pres - mxS) * (1 - Math.exp(-dt * 3)); myS += (my * pres - myS) * (1 - Math.exp(-dt * 3));
  cam.position.set(camX + mxS * .35, myS * .2, 0);                       // col mouse la sala si sposta appena
  cam.updateMatrixWorld();
  uSala.uCam.value.copy(cam.position); uPolvere.uCamX.value = camX;
  verso();
  uSala.uMuroM.value.lerp(muroVoluto, 1 - Math.exp(-dt * 2.2));
}
function giro(ora) {
  requestAnimationFrame(giro);
  var dt = Math.min(.05, prima ? (ora - prima) / 1000 : .016); prima = ora;
  if (document.body.style.overflow === 'hidden' || document.documentElement.classList.contains('zoom')) return;   // foto o video a tutto schermo
  tempo += dt * vel;
  aggiorna(dt);
  disegna();
}
try { aggiorna(0); disegna(); }
catch (e) { try { console.warn('Sfondo a galleria non disponibile: ' + (e && e.message)); } catch (er) {} return; }
requestAnimationFrame(function (t) { prima = t; tela.classList.add('pronta'); giro(t); });
})();
