/* Rain Ink — sfondo «pioggia sul vetro» del portfolio (dalla 6.61, al posto della «galleria buia» di js/galleria.js).
   Basta una <canvas id="galleria" aria-hidden="true"> nella pagina e, prima di questo file, js/vendor/three.min.js.
   Si guarda fuori da una finestra di notte: dietro il vetro appannato ci sono luci di strada sfocate (calde, qualcuna
   rosso neon, ogni tanto una fredda) che salgono piano mentre si scorre la pagina. Sul vetro ci sono gocce: le piccole
   restano ferme, le grandi ogni tanto scivolano giù a scatti, lasciano una scia di goccioline e si mangiano quelle che
   incontrano; ogni tanto ne arriva una nuova. Ogni goccia è una lentina: dentro si vede la strada capovolta e nitida.
   Passando col mouse (o col dito) si asciuga il vetro, che poi si bagna di nuovo.
   Come è fatto (Three.js r147):
   - la strada sfocata è uno shader a tutto schermo disegnato a metà risoluzione in una tela nascosta;
   - il vetro è un rettangolo a tutto schermo che stende la strada un po' più sfocata e scura;
   - le gocce sono un solo InstancedMesh del modello di Blender (scripts/blender/goccia-vetro.py →
     modelli/goccia-vetro.bin), in pixel dello schermo, con uno shader che fa da lente; se il modello non arriva si usa
     una mezza sfera schiacciata.
   Si ferma con foto o video a tutto schermo; con «riduci movimento» va piano. Non parte nell'anteprima dell'area
   riservata; senza WebGL resta il fondo della pagina. */
(function () {
'use strict';
var tela = document.getElementById('galleria');
if (!tela || !window.THREE || window.self !== window.top) return;
var T = THREE, renderer;
try { renderer = new T.WebGLRenderer({ canvas: tela, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { return; }

var calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
var piccolo = Math.min(screen.width || innerWidth, innerWidth) < 700;
var GRANDI = piccolo ? 34 : 70, PICCOLE = piccolo ? 260 : 520, SCIE = piccolo ? 160 : 320;
var TOT = GRANDI + PICCOLE + SCIE, SCORRE = .00035;   // SCORRE: quanto sale la strada per pixel di pagina
renderer.setClearColor(0x050406, 1);
renderer.autoClear = false;

/* ---------- la strada di notte, sfocata (tela nascosta a metà risoluzione) ---------- */
var strada = new T.WebGLRenderTarget(2, 2, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false });
var uStrada = { uRes: { value: new T.Vector2(2, 2) }, uT: { value: 0 }, uSu: { value: 0 } };
var scenaStrada = new T.Scene(), camPiatta = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
scenaStrada.add(new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
  uniforms: uStrada, depthTest: false, depthWrite: false,
  vertexShader: 'void main() { gl_Position = vec4( position.xy, 0., 1. ); }',
  fragmentShader: [
    'uniform vec2 uRes; uniform float uT; uniform float uSu;',
    'float h( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }',
    /* uno strato di luci: una per cella di griglia (non tutte accese), disco morbido col bordo più chiaro come il bokeh */
    'vec3 strato( vec2 p, float scala, float vel, float forza, float semi ) {',
    '  p *= scala; vec3 c = vec3( 0. );',
    '  vec2 b = floor( p );',
    '  for ( int i = -1; i <= 1; i++ ) for ( int j = -1; j <= 1; j++ ) {',
    '    vec2 q = b + vec2( float( i ), float( j ) ) + semi;',
    '    float r1 = h( q ), r2 = h( q + 3.1 ), r3 = h( q + 7.7 ), r4 = h( q + 11.3 );',
    '    if ( r4 < .38 ) continue;',
    '    vec2 o = q - semi + .5 + ( vec2( r1, r2 ) - .5 ) * .8 + vec2( sin( uT * .11 * vel + r3 * 6.28 ), cos( uT * .09 * vel + r1 * 6.28 ) ) * .12;',
    '    float rag = .16 + .26 * r3, d = length( p - o );',
    '    float disco = ( 1. - smoothstep( rag * .82, rag, d ) ) * ( .55 + .45 * smoothstep( rag * .3, rag * .95, d ) );',
    '    vec3 col = r1 < .2 ? vec3( 1., .16, .09 ) : ( r2 < .72 ? vec3( 1., .6, .28 ) : vec3( 1., .86, .66 ) );',
    '    if ( r3 > .9 ) col = vec3( .45, .6, 1. ) * .8;',
    '    float vivo = .75 + .25 * sin( uT * ( .4 + r2 ) + r4 * 20. );',
    '    c += col * disco * vivo;',
    '  }',
    '  return c * forza;',
    '}',
    'void main() {',
    '  vec2 uv = gl_FragCoord.xy / uRes, p = vec2( uv.x * uRes.x / uRes.y, uv.y );',
    '  vec3 c = mix( vec3( .035, .022, .02 ), vec3( .012, .011, .016 ), smoothstep( 0., .9, uv.y ) );',
    '  c += vec3( .16, .06, .03 ) * pow( 1. - uv.y, 3. ) * .5;',                                   // bagliore della strada in basso
    '  c += strato( p + vec2( uT * .004, uSu * .35 ), 2.6, 1., .32, 0. );',
    '  c += strato( p + vec2( -uT * .006, uSu * .6 ), 5., 1.3, .22, 17. );',
    '  c += strato( p + vec2( uT * .01, uSu ), 9., 1.7, .13, 41. );',
    '  gl_FragColor = vec4( c, 1. );',
    '}'
  ].join('\n')
})));

/* ---------- il vetro: la strada stesa a tutto schermo, appannata ---------- */
var uVetro = { uStrada: { value: strada.texture }, uPasso: { value: new T.Vector2(1, 1) } };
var scena = new T.Scene();
var vetro = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
  uniforms: uVetro, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4( position.xy, 0., 1. ); }',
  fragmentShader: [
    'uniform sampler2D uStrada; uniform vec2 uPasso; varying vec2 vUv;',
    'void main() {',
    '  vec3 c = vec3( 0. );',
    '  for ( int i = -2; i <= 2; i++ ) for ( int j = -2; j <= 2; j++ ) c += texture2D( uStrada, vUv + vec2( float( i ), float( j ) ) * uPasso * 2.2 ).rgb;',
    '  c /= 25.;',
    '  gl_FragColor = vec4( c * .78 + vec3( .012, .011, .013 ), 1. );',       // appannato: più spento e con un velo
    '}'
  ].join('\n')
}));
vetro.frustumCulled = false; vetro.renderOrder = -1; scena.add(vetro);

/* ---------- le gocce: lentine in pixel dello schermo (y verso l'alto) ---------- */
var cam = new T.OrthographicCamera(0, 1, 1, 0, -100, 100);
var matGocce = new T.ShaderMaterial({
  uniforms: { uStrada: { value: strada.texture }, uSchermo: { value: new T.Vector2(1, 1) } },
  depthTest: false, depthWrite: false,
  vertexShader: [
    'uniform vec2 uSchermo;',
    'varying vec3 vN; varying vec2 vCentro; varying vec2 vUv;',
    'void main() {',
    '  vec4 m = modelMatrix * instanceMatrix * vec4( position, 1. );',
    '  vec4 c0 = modelMatrix * instanceMatrix * vec4( 0., 0., 0., 1. );',
    '  vN = normalize( normal );',
    '  vCentro = c0.xy / uSchermo; vUv = m.xy / uSchermo;',
    '  gl_Position = projectionMatrix * viewMatrix * m;',
    '}'
  ].join('\n'),
  fragmentShader: [
    'uniform sampler2D uStrada;',
    'varying vec3 vN; varying vec2 vCentro; varying vec2 vUv;',
    'void main() {',
    '  vec3 n = normalize( vN );',
    '  vec2 dentro = vCentro - ( vUv - vCentro ) * 2.4 - n.xy * .012;',        // la lente capovolge la strada e la rimpicciolisce
    '  vec3 c = texture2D( uStrada, dentro ).rgb * 1.35;',
    '  float bordo = pow( 1. - n.z, 1.4 );',
    '  c *= 1. - .82 * bordo;',                                                  // bordo scuro, come nelle gocce vere
    '  c += vec3( .95, .9, .85 ) * pow( max( dot( n, normalize( vec3( -.45, .55, 1. ) ) ), 0. ), 70. ) * .75;',   // riflesso in alto
    '  c += vec3( 1., .5, .3 ) * pow( max( dot( n, normalize( vec3( .25, -.7, .7 ) ) ), 0. ), 9. ) * .07;',       // luce raccolta in basso
    '  gl_FragColor = vec4( c, 1. );',
    '}'
  ].join('\n')
});

/* ---------- simulazione delle gocce (pixel CSS, y verso l'alto) ---------- */
var W = innerWidth, H = innerHeight, gocce = [], r = Math.random;
function nuova(tipo, x, y, rr) { return { tipo: tipo, x: x, y: y, r: rr, mira: rr, corre: 0, vy: 0, sosta: 1 + r() * 6, fase: r() * 6.28, ultima: y, vita: 0 }; }
function grande(sparsa) {
  var rr = (piccolo ? 6 : 8) + r() * (piccolo ? 9 : 13);
  var g = nuova(0, r() * W, sparsa ? r() * H : H * (.25 + r() * .75), rr); g.r = sparsa ? rr : 0; return g;
}
function piccola() { var g = nuova(1, r() * W, r() * H, 1.2 + Math.pow(r(), 2.2) * 4.5); g.r = g.mira; return g; }
function riempi() {
  W = innerWidth; H = innerHeight; gocce = [];
  for (var i = 0; i < GRANDI; i++) gocce.push(grande(true));
  for (i = 0; i < PICCOLE; i++) gocce.push(piccola());
  for (i = 0; i < SCIE; i++) gocce.push(nuova(2, -99, -99, 0));
}
var prossimaScia = 0;
function scia(x, y, rr) {
  for (var k = 0; k < SCIE; k++) {
    var g = gocce[GRANDI + PICCOLE + ((prossimaScia + k) % SCIE)];
    if (g.r < .3) { g.x = x; g.y = y; g.r = g.mira = rr; g.vita = 8 + r() * 10; prossimaScia = (prossimaScia + k + 1) % SCIE; return; }
  }
}

var asciuga = null;   // ultimo punto del puntatore sul vetro
addEventListener('pointermove', function (e) { asciuga = { x: e.clientX, y: H - e.clientY }; }, { passive: true });
addEventListener('pointerdown', function (e) { asciuga = { x: e.clientX, y: H - e.clientY }; }, { passive: true });

function passo(dt) {
  var i, g, k, q;
  for (i = 0; i < GRANDI; i++) {
    g = gocce[i];
    if (g.r < g.mira) g.r = Math.min(g.mira, g.r + dt * 14);   // goccia appena arrivata: si allarga
    if (!g.corre) {
      g.sosta -= dt * (g.r > 11 ? 1.6 : 1);
      if (g.sosta <= 0 && g.r > 7) { g.corre = .6 + r() * 2.4; g.vy = 0; g.ultima = g.y; }
      else if (g.sosta <= 0) g.sosta = 2 + r() * 6;
      continue;
    }
    g.vy = Math.min(g.vy + dt * (240 + g.r * 14), 90 + g.r * 11);
    g.y -= g.vy * dt; g.x += Math.sin(g.y * .045 + g.fase) * dt * 14;
    g.corre -= dt;
    if (g.ultima - g.y > g.r * .9) {                           // lascia una gocciolina dietro
      scia(g.x + (r() - .5) * 2, g.y + g.r * .9, g.r * (.18 + r() * .14));
      g.r = Math.max(5, g.r - .1); g.mira = g.r; g.ultima = g.y;
    }
    for (k = GRANDI; k < TOT; k++) {                           // si mangia quelle che tocca
      q = gocce[k]; if (q.r < .3) continue;
      var dx = q.x - g.x, dy = q.y - g.y;
      if (dx * dx + dy * dy < (g.r + q.r) * (g.r + q.r) * .6) {
        g.r = g.mira = Math.min(30, Math.sqrt(g.r * g.r + q.r * q.r * .7)); q.r = 0;
        if (k < GRANDI + PICCOLE) q.sosta = 2 + r() * 10;    // la piccola ritorna più avanti
      }
    }
    if (g.corre <= 0) { g.corre = 0; g.sosta = 1.5 + r() * 7; }
    if (g.y < -g.r * 2) gocce[i] = grande(false);             // uscita in basso: ne arriva un'altra
  }
  for (i = GRANDI; i < GRANDI + PICCOLE; i++) {               // le piccole tornano (pioggia leggera)
    g = gocce[i];
    if (g.r < .3) { g.sosta -= dt; if (g.sosta <= 0) { var n = piccola(); g.x = n.x; g.y = n.y; g.mira = n.mira; g.r = .01; } }
    else if (g.r < g.mira) g.r = Math.min(g.mira, g.r + dt * 6);
  }
  for (i = GRANDI + PICCOLE; i < TOT; i++) {                  // le scie si asciugano piano
    g = gocce[i]; if (g.r < .3) continue;
    g.vita -= dt; if (g.vita < 3) g.r *= 1 - dt * .6;
    if (g.vita <= 0) g.r = 0;
  }
  if (asciuga) {                                              // il puntatore asciuga il vetro
    for (i = 0; i < TOT; i++) {
      g = gocce[i]; if (g.r < .3) continue;
      var ax = g.x - asciuga.x, ay = g.y - asciuga.y, rag = 34 + g.r;
      if (ax * ax + ay * ay < rag * rag) {
        if (i < GRANDI) gocce[i] = grande(false);
        else { g.r = 0; g.sosta = 3 + r() * 12; g.vita = 0; }
      }
    }
    asciuga = null;
  }
}

/* ---------- geometria della goccia ---------- */
var mesh = null;
function leggi(buf) {
  var dv = new DataView(buf), o = 12;
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'LAST') throw new Error('goccia: formato');
  var nv = dv.getUint32(o, true), ni = dv.getUint32(o + 4, true); o += 8;
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(buf.slice(o, o + nv * 12)), 3)); o += nv * 12;
  g.setAttribute('normal', new T.BufferAttribute(new Float32Array(buf.slice(o, o + nv * 12)), 3)); o += nv * 12;
  o += nv * 8;
  g.setIndex(new T.BufferAttribute(new Uint16Array(buf.slice(o, o + ni * 2)), 1));
  return g;
}
function riserva() {   // senza modello: mezza sfera schiacciata
  var g = new T.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  g.rotateX(Math.PI / 2); g.scale(1, 1, .42); return g;
}

/* ---------- misure ---------- */
function misura() {
  var pr = Math.min(devicePixelRatio || 1, piccolo ? 1.5 : 1.75);
  var vecchiaW = W, vecchiaH = H;
  W = innerWidth; H = innerHeight;
  renderer.setPixelRatio(pr); renderer.setSize(W, H, false);
  var sw = Math.max(2, Math.round(W * pr * .5)), sh = Math.max(2, Math.round(H * pr * .5));
  strada.setSize(sw, sh); uStrada.uRes.value.set(sw, sh);
  uVetro.uPasso.value.set(1 / sw, 1 / sh);
  matGocce.uniforms.uSchermo.value.set(W, H);
  cam.right = W; cam.top = H; cam.updateProjectionMatrix();
  if (gocce.length && (Math.abs(W - vecchiaW) > 80 || Math.abs(H - vecchiaH) > 200)) riempi();
}

/* ---------- il giro ---------- */
var tempo = 0, prima = 0, vel = calmo ? .25 : 1, su = (scrollY || 0) * SCORRE, M = new T.Matrix4();
function giro(ora) {
  requestAnimationFrame(giro);
  var dt = Math.min(.05, (ora - prima) / 1000); prima = ora;
  if (document.body.style.overflow === 'hidden' || document.documentElement.classList.contains('zoom')) return;   // foto o video a tutto schermo
  tempo += dt * vel;
  su += ((scrollY || pageYOffset || 0) * SCORRE - su) * (1 - Math.exp(-dt * 4));
  uStrada.uT.value = tempo; uStrada.uSu.value = su;
  passo(dt * vel);
  for (var i = 0; i < TOT; i++) {
    var g = gocce[i], s = g.r < .3 ? 0 : g.r;
    var allunga = g.tipo === 0 && g.corre ? 1 + Math.min(.35, g.vy / 600) : 1;   // mentre scivola si allunga un po'
    M.makeScale(s / Math.sqrt(allunga), s * allunga, s); M.setPosition(g.x, g.y, 0);
    mesh.setMatrixAt(i, M);
  }
  mesh.instanceMatrix.needsUpdate = true;
  renderer.setRenderTarget(strada); renderer.render(scenaStrada, camPiatta);
  renderer.setRenderTarget(null); renderer.clear(); renderer.render(scena, cam);
}

misura(); riempi();
var attesa; addEventListener('resize', function () { clearTimeout(attesa); attesa = setTimeout(misura, 120); });

(location.protocol === 'file:' ? Promise.reject(new Error('file'))
  : fetch('modelli/goccia-vetro.bin?v=1').then(function (x) { if (!x.ok) throw new Error('goccia ' + x.status); return x.arrayBuffer(); }).then(leggi))
  .catch(function () { return riserva(); })
  .then(function (geo) {
    mesh = new T.InstancedMesh(geo, matGocce, TOT);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.frustumCulled = false;
    scena.add(mesh);
    requestAnimationFrame(function (t) { prima = t; tela.classList.add('pronta'); giro(t); });
  })
  .catch(function (e) { console.warn('Sfondo a pioggia non disponibile:', e); });
})();
