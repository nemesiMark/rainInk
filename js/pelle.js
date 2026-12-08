/* Rain Ink — sfondo «pelle che guarisce» di cura-del-tatuaggio.html (dalla 6.40).
   Una tela fissa dietro la pagina: la pelle vista da vicinissimo, fatta di cellule a cuscinetto (modello Blender:
   scripts/blender/cellule.py → modelli/cellule.bin, una tessera che si ripete senza giunte), con sopra un tatuaggio
   fine line e dotwork. Scorrendo la timeline la pelle guarisce, tappa per tappa:
     0  La pellicola           solchi aperti e arrossati intorno al tatuaggio, cellule gonfie, una pellicola lucida sopra;
     1  Lavare e asciugare     la pellicola va via, la pelle è bagnata e lucida, il rosso cala;
     2  Pelle che si sfoglia   le pellicine si alzano da un lato, si staccano e volano via piano;
     3  Quasi guarito         i solchi si chiudono, le cellule si calmano, il rosso sparisce;
     4  Protezione solare     un sole basso gira intorno e accende i rilievi; il nero resta nero.
   Il puntatore preme la pelle e porta una luce calda. Si ferma con foto a tutto schermo; con «riduci movimento»
   va piano. Non parte nell'anteprima dell'area riservata né senza WebGL: resta il fondo grigio della pagina.
   Three.js, lettura del modello e studio di luci vengono da js/lastre3d.js (window.__lastre). */
(function () {
'use strict';
var tela = document.getElementById('pelle'), L = window.__lastre;
if (!tela || !L || !window.fetch || !window.Promise || window.self !== window.top) return;
try { var prova = document.createElement('canvas'); if (!(prova.getContext('webgl2') || prova.getContext('webgl'))) return; } catch (e) { return; }

var tl = document.querySelector('.timeline');
var TAPPE = tl ? [].slice.call(tl.children) : [];
var calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
var piccolo = Math.min(screen.width || innerWidth, innerWidth) < 700;
var FONDO = 0x333136, LATO = 10, FOV = 38;

/* come cambia la pelle da una tappa all'altra (0 pellicola … 4 sole) */
var FASI = {
  apre:  [.2, .13, .075, .03, .015],   // quanto sono aperti i solchi
  rosso: [1, .62, .3, .06, 0],         // infiammazione
  gonfio:[1, .6, .42, .14, .06],       // cellule gonfie e disuguali
  film:  [1, 0, 0, 0, 0],              // pellicola lucida
  bagno: [.25, 1, 0, 0, 0],          // pelle bagnata
  sfoglia:[0, 0, 1, 0, 0],             // pellicine che si staccano
  sole:  [0, 0, 0, .12, 1]
};
function valore(k, s) {
  var a = FASI[k], i = Math.min(3, Math.floor(s)), f = s - i;
  return a[i] + (a[i + 1] - a[i]) * f;
}

var GLSL_COMUNE = [
  'uniform float uT, uApre, uRosso, uGonfio, uSfoglia, uPres, uOff;',
  'uniform vec2 uMouse;',
  'float caso( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }',
  /* distanza (con segno) dalla linea centrale del tatuaggio: una curva che attraversa la pelle in diagonale */
  'float banda( vec2 q ) {',
  '  float cx = uOff + 1.5 * sin( q.y * .24 + 1. ) + .1 * q.y, dd = .36 * cos( q.y * .24 + 1. ) + .1;',
  '  return ( q.x - cx ) * inversesqrt( 1. + dd * dd );',
  '}'
].join('\n');

/* il tatuaggio: tre linee sottili e due file di puntini che si rimpiccioliscono (dotwork); sf = quanto è sfocato */
var GLSL_TATUAGGIO = [
  'float tratto( float d, float w, float sf ) { return 1. - smoothstep( w - .012 - sf, w + .012 + sf, abs( d ) ); }',
  'float tatuaggio( vec2 q, float sf ) {',
  '  float d = banda( q );',
  '  float m = tratto( d, .17, sf );',
  '  m = max( m, tratto( d + 1.25, .07, sf ) );',
  '  m = max( m, tratto( d - 1.25, .07, sf ) );',
  '  float s = q.y * 1.12, j = s / .62, f = fract( j ) - .5;',
  '  float r = .06 + .14 * ( .5 + .5 * sin( floor( j ) * .41 ) );',
  '  m = max( m, 1. - smoothstep( r - .012 - sf, r + .012 + sf, length( vec2( d - 2.25, f * .62 ) ) ) );',
  '  float j2 = s / .42 + .5, f2 = fract( j2 ) - .5;',
  '  float r2 = .03 + .06 * ( .5 + .5 * sin( floor( j2 ) * .41 + 1.7 ) );',
  '  m = max( m, 1. - smoothstep( r2 - .01 - sf, r2 + .01 + sf, length( vec2( d - 2.95, f2 * .42 ) ) ) );',
  '  return m;',
  '}'
].join('\n');

/* vertici: ogni cellula si stringe (solchi aperti), si gonfia, si abbassa sotto il puntatore.
   Per le pellicine (SCAGLIA) in più: si alzano da un lato come una pagina, si staccano e volano via */
function vertici(scaglia) {
  return [
    'attribute vec2 aTile;', 'attribute vec2 aCentro;',
    'varying vec2 vXZ; varying float vY; varying float vVicino; varying float vCaso; varying float vScaglia;',
    GLSL_COMUNE,
    'vec3 gPos; vec3 gNor;',
    'void pelle() {',
    '  vec2 cc = aCentro + aTile, loc = position.xz - aCentro;',
    '  float r1 = caso( cc ), r2 = caso( cc + 17.1 ), r3 = caso( cc + 41.3 ), r4 = caso( cc + 63.7 );',
    '  float d = banda( cc ), vicino = exp( -d * d / 6. );',
    '  vec2 dm = cc - uMouse; float pr = uPres * exp( -dot( dm, dm ) / 1.4 );',
    '  float s = 1. - uApre * ( .3 + .9 * r1 ) * ( .2 + .8 * vicino ) - .05 * pr;',
    '  float h = .62 + uGonfio * ( .12 * r2 + .75 * vicino ) * ( 1. + .06 * sin( uT * 1.1 + r1 * 6.283 ) ) - .3 * pr;',
    '  gPos = vec3( loc.x * s, position.y * h, loc.y * s );',
    '  gNor = normalize( vec3( normal.x / s, normal.y / h, normal.z / s ) );',
    '  vVicino = vicino; vCaso = r1; vScaglia = 0.;',
    scaglia ? [
      '  float scelta = step( r3, uSfoglia * .5 );',
      '  float fase = fract( uT / 11. + r2 );',
      '  float stacco = smoothstep( .42, 1., fase );',
      '  float ang = smoothstep( .03, .42, fase ) * 1.15 + stacco * stacco * 5.;',
      '  vec3 dir = vec3( cos( r4 * 6.283 ), 0., sin( r4 * 6.283 ) );',
      '  vec3 ax = vec3( -dir.z, 0., dir.x );',
      '  vec3 perno = vec3( -dir.x * .28 * s, .35 * h, -dir.z * .28 * s );',
      '  vec3 v = gPos - perno; float c = cos( ang ), sn = sin( ang );',
      '  gPos = perno + v * c + cross( ax, v ) * sn + ax * dot( ax, v ) * ( 1. - c );',
      '  gNor = gNor * c + cross( ax, gNor ) * sn + ax * dot( ax, gNor ) * ( 1. - c );',
      '  gPos += vec3( dir.x * 1.4 + .8, 0., dir.z * 1.4 - .5 ) * stacco * stacco * 2.2 + vec3( 0., stacco * 2.6 + stacco * stacco * 3., 0. );',
      '  float g = scelta * smoothstep( 0., .05, fase ) * ( 1. - smoothstep( .7, 1., fase ) ) * smoothstep( 0., .25, uSfoglia );',
      '  gPos.y += .025;',
      '  gPos = mix( vec3( 0., .3 * h, 0. ), gPos, g );',
      '  vScaglia = stacco;'
    ].join('\n') : '',
    '  gPos.xz += cc;',
    '  vXZ = ' + (scaglia ? 'cc + loc' : 'gPos.xz') + ';',
    '  vY = position.y / .36;',
    '}'
  ].join('\n');
}

/* frammenti: inchiostro sopra la pelle, rosso nei solchi e intorno al tatuaggio */
function frammenti(scaglia) {
  return [
    'varying vec2 vXZ; varying float vY; varying float vVicino; varying float vCaso; varying float vScaglia;',
    'uniform float uRosso; uniform float uT; uniform float uOff;',
    'float banda( vec2 q ) { float cx = uOff + 1.5 * sin( q.y * .24 + 1. ) + .1 * q.y, dd = .36 * cos( q.y * .24 + 1. ) + .1; return ( q.x - cx ) * inversesqrt( 1. + dd * dd ); }',
    GLSL_TATUAGGIO
  ].join('\n');
}

function avvia() {
  Promise.all([L.tre(), fetch('modelli/cellule.bin?v=1').then(function (r) { if (!r.ok) throw new Error('cellule ' + r.status); return r.arrayBuffer(); })])
    .then(function (ris) { monta(L.leggi(ris[1])); })
    .catch(function (e) { try { console.warn('Sfondo a pelle non disponibile: ' + (e && e.message)); } catch (er) {} });
}

function monta(parti) {
  var T = THREE, renderer;
  try { renderer = new T.WebGLRenderer({ canvas: tela, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));    // sfondo nella nebbia: 1,5 basta anche sui Retina
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.setClearColor(FONDO, 1);

  var scena = new T.Scene();
  scena.fog = new T.Fog(FONDO, 15, 40);
  var cam = new T.PerspectiveCamera(FOV, 1, .5, 80);
  scena.add(new T.HemisphereLight(0xf3ece4, 0x161416, .12));
  var chiave = new T.DirectionalLight(0xfff4ea, .75); chiave.position.set(-7, 5.5, 1.5); scena.add(chiave);
  var sole = new T.DirectionalLight(0xffc58a, 0); scena.add(sole); scena.add(sole.target);
  var dito = new T.PointLight(0xffe6d2, 0, 5, 1.5); scena.add(dito);   // luce calda sul punto toccato

  var U = {
    uT: { value: 0 }, uApre: { value: 0 }, uRosso: { value: 0 }, uGonfio: { value: 0 }, uSfoglia: { value: 0 },
    uPres: { value: 0 }, uMouse: { value: new T.Vector2(0, 0) }, uBagno: { value: 0 }, uOff: { value: 3.6 }
  };
  var env = L.studio(renderer);

  function materiale(scaglia) {
    var m = new T.MeshPhysicalMaterial({ color: scaglia ? 0x3a322c : 0x1a1513, roughness: scaglia ? .85 : .62, metalness: 0,
      clearcoat: .05, clearcoatRoughness: .25, envMap: env, envMapIntensity: .12 });
    m.customProgramCacheKey = function () { return scaglia ? 'pelle-scaglia' : 'pelle-cellula'; };   // due shader diversi con lo stesso codice JS
    m.onBeforeCompile = function (sh) {
      for (var k in U) sh.uniforms[k] = U[k];
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + vertici(scaglia))
        .replace('#include <beginnormal_vertex>', 'pelle();\nvec3 objectNormal = gNor;')
        .replace('#include <begin_vertex>', 'vec3 transformed = gPos;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uBagno;\n' + frammenti(scaglia))
        .replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'float ink = tatuaggio( vXZ, .05 * uRosso );',
          'diffuseColor.rgb *= .85 + .3 * vCaso;',
          'diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .32, .05, .045 ), uRosso * vVicino * .45 * ' + (scaglia ? '0.' : '1.') + ' );',
          'diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .012, .011, .014 ), ink * ' + (scaglia ? '.75' : '.97') + ' );'
        ].join('\n'))
        .replace('#include <roughnessmap_fragment>', [
          '#include <roughnessmap_fragment>',
          'roughnessFactor = mix( roughnessFactor, .22, ink * ( 1. - ' + (scaglia ? '1.' : '0.') + ' ) );',
          'roughnessFactor = mix( roughnessFactor, .14, uBagno * ' + (scaglia ? '0.' : '1.') + ' );'
        ].join('\n'))
        .replace('#include <emissivemap_fragment>', [
          '#include <emissivemap_fragment>',
          scaglia ? '' : 'totalEmissiveRadiance += vec3( .6, .025, .018 ) * uRosso * ( ( 1. - smoothstep( 0., .6, vY ) ) * ( .04 + .96 * vVicino ) * .9 + vVicino * .06 * ( 1. - ink ) );'
        ].join('\n'));
    };
    return m;
  }

  /* fondo sotto le cellule: si vede solo nei solchi; rosso dove la pelle è infiammata, con l'inchiostro dentro */
  var fondoMat = new T.MeshStandardMaterial({ color: 0x0d0b0c, roughness: .9, metalness: 0 });
  fondoMat.onBeforeCompile = function (sh) {
    for (var k in U) sh.uniforms[k] = U[k];
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vXZ;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvXZ = ( modelMatrix * vec4( transformed, 1. ) ).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vXZ;\nuniform float uRosso; uniform float uT; uniform float uOff;\n' +
        'float banda( vec2 q ) { float cx = uOff + 1.5 * sin( q.y * .24 + 1. ) + .1 * q.y, dd = .36 * cos( q.y * .24 + 1. ) + .1; return ( q.x - cx ) * inversesqrt( 1. + dd * dd ); }\n' + GLSL_TATUAGGIO)
      .replace('#include <emissivemap_fragment>', [
        '#include <emissivemap_fragment>',
        'float dB = banda( vXZ ), vic = exp( -dB * dB / 6. ), ink2 = tatuaggio( vXZ, .08 );',
        'float pulsa = .88 + .12 * sin( uT * 1.3 + vXZ.x * .7 + vXZ.y * .4 );',
        'totalEmissiveRadiance += vec3( .6, .025, .018 ) * uRosso * ( .04 + .96 * vic ) * pulsa * ( 1. - .85 * ink2 ) * 1.05;'
      ].join('\n'));
  };
  var fondo = new T.Mesh(new T.PlaneGeometry(400, 400), fondoMat);
  fondo.rotation.x = -Math.PI / 2; fondo.position.y = .005; scena.add(fondo);

  /* le cellule: la tessera di Blender ripetuta (una istanza per tessera) */
  function istanze(base, tiles) {
    var g = new T.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('normal', base.attributes.normal);
    g.setAttribute('aCentro', base.attributes.uv);
    g.setAttribute('aTile', new T.InstancedBufferAttribute(tiles, 2));
    g.instanceCount = tiles.length / 2;
    return g;
  }
  var cellule = null, scaglie = null, matC = materiale(false), matS = materiale(true);

  /* pellicola del giorno 0: un foglio trasparente sopra il tatuaggio, con grinze larghe che riflettono la luce */
  var filmMat = new T.ShaderMaterial({
    uniforms: { uFilm: { value: 0 }, uT: U.uT, uCam: { value: cam.position }, uOff: null },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4( position, 1. ); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: [
      'uniform float uFilm; uniform float uT; uniform vec3 uCam; uniform float uOff; varying vec3 vW;',
      'float banda( vec2 q ) { float cx = uOff + 1.5 * sin( q.y * .24 + 1. ) + .1 * q.y, dd = .36 * cos( q.y * .24 + 1. ) + .1; return ( q.x - cx ) * inversesqrt( 1. + dd * dd ); }',
      'vec2 onda( vec2 q, vec2 k, float f, float a, float fase ) { return k * cos( dot( q, k ) * f + fase ) * a; }',
      'void main() {',
      '  float d = abs( banda( vW.xz ) );',
      '  float dentro = 1. - smoothstep( 3.9, 4.1, d ), orlo = exp( -pow( ( d - 4. ) / .035, 2. ) );',
      '  vec2 q = vW.xz, g = onda( q, vec2( .8, .3 ), 1.6, .5, 1.3 + uT * .05 ) + onda( q, vec2( -.4, .9 ), 2.3, .35, 4.1 )',
      '    + onda( q, vec2( .2, -.7 ), 3.7, .22, .2 ) + onda( q, vec2( .9, .6 ), 6.3, .1, 2. ) + onda( q, vec2( -.7, -.5 ), 9.1, .05, 5. );',
      '  vec3 n = normalize( vec3( -g.x * .22, 1., -g.y * .22 ) ), v = normalize( vW - uCam ), r = reflect( v, n );',
      '  float sp = pow( max( dot( r, normalize( vec3( -.35, .55, -.75 ) ) ), 0. ), 70. ) * .6',
      '    + pow( max( dot( r, normalize( vec3( .55, .65, -.5 ) ) ), 0. ), 24. ) * .22;',
      '  float fr = pow( 1. - max( dot( -v, n ), 0. ), 5. ) * .3;',
      '  vec3 c = vec3( 1., .97, .93 ) * ( ( sp + fr ) * dentro + orlo * .3 );',
      '  gl_FragColor = vec4( c * uFilm, 1. );',
      '}'
    ].join('\n'),
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false
  });
  filmMat.uniforms.uOff = U.uOff;
  var film = new T.Mesh(new T.PlaneGeometry(400, 400), filmMat);
  film.rotation.x = -Math.PI / 2; film.position.y = .75; film.renderOrder = 2; scena.add(film);

  /* quante tessere servono per coprire la vista: dove i quattro angoli dello schermo toccano la pelle */
  var bersaglio = new T.Vector3();
  function inquadra(s, tempo) {
    var w = tela.clientWidth || innerWidth, h = tela.clientHeight || innerHeight, a = w / h;
    var alto = a < .9 ? 12.5 : 10;
    cam.position.set(.6 * Math.sin(tempo * .05), alto, 9.5 - s * .9 + .4 * Math.sin(tempo * .037));
    bersaglio.set(cam.position.x * .5, 0, cam.position.z - 11.5 - (a < .9 ? 1.5 : 0));
    cam.lookAt(bersaglio);
  }
  function costruisci() {
    var w = tela.clientWidth || innerWidth, h = tela.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    U.uOff.value = cam.aspect < .9 ? .6 : Math.min(5.2, 2.4 * cam.aspect);   // il tatuaggio sta nel margine libero a destra
    var minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, rc = new T.Raycaster(), piano = new T.Plane(new T.Vector3(0, 1, 0), 0), p = new T.Vector3();
    [0, 2, 4].forEach(function (s) {                          // tutte le inquadrature della pagina, con la deriva
      [[0, 0], [1, 1]].forEach(function (dr) {
        inquadra(s, dr[0] ? Math.PI * 20 : 0); cam.updateMatrixWorld();
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) {
          rc.setFromCamera({ x: c[0] * 1.05, y: c[1] * 1.05 }, cam);
          if (!rc.ray.intersectPlane(piano, p)) p.set(c[0] * 40, 0, cam.position.z - 45);
          minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
        });
      });
    });
    minZ = Math.max(minZ, cam.position.z - 42);                // oltre la nebbia non serve
    var tiles = [];
    for (var tx = Math.floor(minX / LATO) - 1; tx <= Math.floor(maxX / LATO); tx++)
      for (var tz = Math.ceil(minZ / LATO); tz <= Math.ceil(maxZ / LATO) + 1; tz++) tiles.push(tx * LATO, tz * LATO);
    var t = new Float32Array(tiles);
    if (cellule) { scena.remove(cellule); scena.remove(scaglie); cellule.geometry.dispose(); scaglie.geometry.dispose(); }
    cellule = new T.Mesh(istanze(parti[0], t), matC); cellule.frustumCulled = false; scena.add(cellule);
    scaglie = new T.Mesh(istanze(parti[1], t), matS); scaglie.frustumCulled = false; scena.add(scaglie);
  }
  costruisci();
  var attesa;
  addEventListener('resize', function () { clearTimeout(attesa); attesa = setTimeout(function () { costruisci(); posizioni(); }, 150); });

  /* puntatore: preme la pelle; sul telefono solo per un attimo dopo un tocco */
  var ndc = new T.Vector2(), ndcM = new T.Vector2(), voglia = 0, pres = 0, tocco = 0, rc2 = new T.Raycaster(),
      piano2 = new T.Plane(new T.Vector3(0, 1, 0), -.35), punto = new T.Vector3();
  function dove(e) { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); if (pres < .05) ndcM.copy(ndc); }
  addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { dove(e); voglia = 1; } }, { passive: true });
  addEventListener('pointerdown', function (e) { dove(e); voglia = 1; if (e.pointerType !== 'mouse') tocco = 1; }, { passive: true });
  document.documentElement.addEventListener('pointerleave', function () { voglia = 0; });
  addEventListener('blur', function () { voglia = 0; });

  /* tappa della timeline che sta al 60% dello schermo (come la linea rossa della pagina) */
  var cime = [], misurate = 0;
  function posizioni() {
    var y = scrollY || pageYOffset || 0;
    cime = TAPPE.map(function (el) { return el.getBoundingClientRect().top + y; });
    misurate = performance.now();
  }
  function tappa() {
    var m = (scrollY || pageYOffset || 0) + innerHeight * .6, k = 0;
    for (var i = 0; i < cime.length; i++) if (cime[i] < m) k = i;
    return Math.min(4, k);
  }
  posizioni();
  addEventListener('load', posizioni);

  var tempo = 0, prima = 0, vel = calmo ? .2 : 1, s = tappa(), giroSole = 0;
  function aggiorna(dt) {
    var S = s;
    U.uT.value = tempo;
    U.uApre.value = valore('apre', S); U.uRosso.value = valore('rosso', S); U.uGonfio.value = valore('gonfio', S);
    U.uSfoglia.value = valore('sfoglia', S); U.uBagno.value = valore('bagno', S);
    filmMat.uniforms.uFilm.value = valore('film', S); film.visible = filmMat.uniforms.uFilm.value > .002;
    if (scaglie) scaglie.visible = U.uSfoglia.value > .002;            // pellicine solo quando la pelle si sfoglia
    var so = valore('sole', S);
    giroSole += dt * .22;
    sole.position.set(Math.cos(giroSole) * 10 + cam.position.x, 2.6, Math.sin(giroSole) * 10 + cam.position.z - 11);
    sole.target.position.set(cam.position.x, 0, cam.position.z - 11);
    sole.intensity = 1.9 * so; chiave.intensity = .75 - .35 * so;
    matC.envMapIntensity = .12 + .6 * U.uBagno.value;
    matC.clearcoat = .05 + .9 * U.uBagno.value;
    inquadra(S, tempo);
    if (tocco > 0) { tocco -= dt; if (tocco <= 0) voglia = 0; }
    pres += (voglia - pres) * (1 - Math.exp(-dt * 4));
    ndcM.lerp(ndc, 1 - Math.exp(-dt * 8));
    cam.rotateX(ndcM.y * .012 * pres); cam.rotateY(-ndcM.x * .02 * pres);
    cam.updateMatrixWorld();
    rc2.setFromCamera(ndcM, cam);
    if (rc2.ray.intersectPlane(piano2, punto)) { U.uMouse.value.set(punto.x, punto.z); dito.position.set(punto.x, 1.3, punto.z); }
    U.uPres.value = pres; dito.intensity = 1.6 * pres;
  }
  function giro(ora) {
    requestAnimationFrame(giro);
    var dt = Math.min(.05, prima ? (ora - prima) / 1000 : .016); prima = ora;
    if (document.documentElement.classList.contains('zoom')) return;
    if (ora - misurate > 1500) posizioni();
    tempo += dt * vel;
    s += (tappa() - s) * (1 - Math.exp(-dt * (calmo ? .8 : 1.4)));
    aggiorna(dt * vel);
    renderer.render(scena, cam);
  }
  aggiorna(0); renderer.render(scena, cam);                // primo disegno subito
  requestAnimationFrame(function (t) { prima = t; tela.classList.add('pronta'); giro(t); });
}

avvia();
})();
