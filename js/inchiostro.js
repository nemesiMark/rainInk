/* Rain Ink — sfondo «inchiostro nell'acqua» di studio.html (dalla 6.40).
   Una tela fissa dietro la pagina, come una vasca d'acqua vista di lato: ogni tanto cade una goccia d'inchiostro
   (la goccia laccata del logo, modello Blender scripts/blender/goccia.py → modelli/goccia.bin, la stessa della home),
   entra nell'acqua, rallenta e si scioglie in nuvole che scendono piano arricciandosi; color avorio (dalla 6.65; prima nere con fili rossi e
   ogni tanto una goccia tutta rossa), con ogni tanto una goccia più chiara e piena. Il puntatore mescola l'acqua e fa da luce sui bordi delle nuvole; scorrendo la pagina
   l'acqua si muove appena. Sulle sezioni «L'artista» e «Lo spazio» le gocce cadono dalla parte del testo, non dietro
   la foto; arrivando a «Igiene e sicurezza» smettono di cadere e l'acqua torna limpida, con i riflessi della luce.
   Il movimento è una vera simulazione di fluido (Navier-Stokes semplificata, come nei vecchi effetti di fumo dei
   videogiochi) calcolata dalla scheda video con Three.js in texture a mezza precisione. Si ferma con foto a tutto
   schermo; con «riduci movimento» va piano. Non parte nell'anteprima dell'area riservata, né senza WebGL 2:
   resta il fondo grigio della pagina. Three.js, lettura del modello e studio di luci vengono da js/lastre3d.js. */
(function () {
'use strict';
var tela = document.getElementById('inchiostro'), L = window.__lastre;
if (!tela || !L || !window.fetch || !window.Promise || window.self !== window.top) return;
try { var prova = document.createElement('canvas'); if (!prova.getContext('webgl2')) return; } catch (e) { return; }

var calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
var piccolo = Math.min(screen.width || innerWidth, innerWidth) < 700;
var SIM = piccolo ? 112 : 176;          // griglia della simulazione (lato corto)
var TINTA = piccolo ? 400 : 720;       // griglia dell'inchiostro (lato corto)
var GIRI = piccolo ? 14 : 22;          // passate per la pressione
var GOCCIA = piccolo ? 22 : 34;        // larghezza della goccia in px
var SEZ = ['artista', 'studio', 'igiene'].map(function (id) { return document.getElementById(id); });

function caso(seme) {
  return function () { seme = seme + 0x6D2B79F5 | 0; var t = Math.imul(seme ^ seme >>> 15, 1 | seme); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

var VERT = [
  'varying vec2 vUv, vL, vR, vT, vB;', 'uniform vec2 uTexel;',
  'void main() {',
  '  vUv = uv; vL = vUv - vec2( uTexel.x, 0. ); vR = vUv + vec2( uTexel.x, 0. ); vT = vUv + vec2( 0., uTexel.y ); vB = vUv - vec2( 0., uTexel.y );',
  '  gl_Position = vec4( position.xy, 0., 1. );',
  '}'
].join('\n');
var TESTA = 'varying vec2 vUv, vL, vR, vT, vB;\n';

var FRAG = {
  /* una macchia morbida (o un anello, se uAnello = 1) aggiunta a quello che c'è */
  macchia: TESTA + [
    'uniform sampler2D uBase; uniform float uAsp, uRaggio, uAnello; uniform vec2 uPunto; uniform vec3 uColore;',
    'void main() {',
    '  vec2 p = vUv - uPunto; p.x *= uAsp; float d = dot( p, p );',
    '  float g = mix( exp( -d / uRaggio ), max( exp( -d / ( uRaggio * 2.6 ) ) - exp( -d / uRaggio ), 0. ) * 2.2, uAnello );',
    '  gl_FragColor = vec4( texture2D( uBase, vUv ).xyz + uColore * g, 1. );',
    '}'
  ].join('\n'),
  /* trasporto: ogni punto prende il valore da dove arriva la corrente; per la velocità anche il peso dell'inchiostro */
  trasporta: TESTA + [
    'uniform sampler2D uVel, uSrc, uTinta; uniform vec2 uTexVel, uSpinta; uniform float uDt, uPerdita, uPeso;',
    'void main() {',
    '  vec2 c = vUv - uDt * texture2D( uVel, vUv ).xy * uTexVel;',
    '  vec4 r = texture2D( uSrc, c ) / ( 1. + uPerdita * uDt );',
    '  r *= step( 0., c.y ) * step( c.y, 1. );                         // da sopra e da sotto entra acqua pulita e ferma',
    '  if ( uPeso > 0. ) { vec4 d = texture2D( uTinta, vUv ); r.y -= uDt * uPeso * min( d.x + d.y, 1.2 ); r.xy += uSpinta; }',
    '  gl_FragColor = r;',
    '}'
  ].join('\n'),
  vortice: TESTA + [
    'uniform sampler2D uVel;',
    'void main() {',
    '  float L = texture2D( uVel, vL ).y, R = texture2D( uVel, vR ).y, T = texture2D( uVel, vT ).x, B = texture2D( uVel, vB ).x;',
    '  gl_FragColor = vec4( .5 * ( R - L - T + B ), 0., 0., 1. );',
    '}'
  ].join('\n'),
  /* rinforza i vortici piccoli: è quello che fa arricciare le nuvole */
  ricciolo: TESTA + [
    'uniform sampler2D uVel, uRot; uniform float uForza, uDt, uMax;',
    'void main() {',
    '  float L = texture2D( uRot, vL ).x, R = texture2D( uRot, vR ).x, T = texture2D( uRot, vT ).x, B = texture2D( uRot, vB ).x, C = texture2D( uRot, vUv ).x;',
    '  vec2 f = .5 * vec2( abs( T ) - abs( B ), abs( R ) - abs( L ) );',
    '  f /= length( f ) + .0001; f *= uForza * C; f.y *= -1.;',
    '  vec2 v = texture2D( uVel, vUv ).xy + f * uDt;',
    '  gl_FragColor = vec4( clamp( v, -uMax, uMax ), 0., 1. );',
    '}'
  ].join('\n'),
  /* quanto la corrente si apre o si stringe; i lati della vasca sono pareti, sopra e sotto l'acqua continua */
  divergenza: TESTA + [
    'uniform sampler2D uVel;',
    'void main() {',
    '  vec2 C = texture2D( uVel, vUv ).xy;',
    '  float L = texture2D( uVel, vL ).x, R = texture2D( uVel, vR ).x, T = texture2D( uVel, vT ).y, B = texture2D( uVel, vB ).y;',
    '  if ( vL.x < 0. ) L = -C.x; if ( vR.x > 1. ) R = -C.x;',
    '  gl_FragColor = vec4( .5 * ( R - L + T - B ), 0., 0., 1. );',
    '}'
  ].join('\n'),
  moltiplica: TESTA + 'uniform sampler2D uSrc; uniform float uK;\nvoid main() { gl_FragColor = texture2D( uSrc, vUv ) * uK; }',
  pressione: TESTA + [
    'uniform sampler2D uPres, uDiv;',
    'void main() {',
    '  float L = texture2D( uPres, vL ).x, R = texture2D( uPres, vR ).x, T = texture2D( uPres, vT ).x, B = texture2D( uPres, vB ).x;',
    '  if ( vT.y > 1. ) T = 0.; if ( vB.y < 0. ) B = 0.;',
    '  gl_FragColor = vec4( ( L + R + B + T - texture2D( uDiv, vUv ).x ) * .25, 0., 0., 1. );',
    '}'
  ].join('\n'),
  gradiente: TESTA + [
    'uniform sampler2D uPres, uVel;',
    'void main() {',
    '  float L = texture2D( uPres, vL ).x, R = texture2D( uPres, vR ).x, T = texture2D( uPres, vT ).x, B = texture2D( uPres, vB ).x;',
    '  if ( vT.y > 1. ) T = 0.; if ( vB.y < 0. ) B = 0.;                // sopra e sotto l\'acqua entra ed esce liberamente',
    '  vec2 v = texture2D( uVel, vUv ).xy - .5 * vec2( R - L, T - B );',
    '  gl_FragColor = vec4( v, 0., 1. );',
    '}'
  ].join('\n'),
  /* l'immagine: acqua quasi nera come la pagina (dalla 6.49; prima grigia), inchiostro avorio (dalla 6.65) con un po' di rilievo, riflessi se è limpida */
  mostra: TESTA + [
    'uniform sampler2D uTinta; uniform vec2 uLuce; uniform float uLimpida, uT, uAsp;',
    'float caustica( vec2 p, float t ) {',
    '  p *= 4.2; p.x *= uAsp;',
    '  vec2 w = p + vec2( sin( p.y * .7 + t * .5 ), cos( p.x * .6 - t * .4 ) ) * 1.3;',
    '  float a = abs( sin( w.x ) + sin( w.y ) );',
    '  w = p * 1.31 + vec2( cos( p.y * .5 - t * .3 ), sin( p.x * .8 + t * .45 ) ) * 1.1 + 1.7;',
    '  float b = abs( sin( w.x ) + sin( w.y ) );',
    '  return pow( 1. - min( a, 1. ), 7. ) + pow( 1. - min( b, 1. ), 7. ) * .6;',
    '}',
    'void main() {',
    '  vec4 d = max( texture2D( uTinta, vUv ), 0. );',
    '  float sL = dot( texture2D( uTinta, vL ).xy, vec2( 1. ) ), sR = dot( texture2D( uTinta, vR ).xy, vec2( 1. ) );',
    '  float sT = dot( texture2D( uTinta, vT ).xy, vec2( 1. ) ), sB = dot( texture2D( uTinta, vB ).xy, vec2( 1. ) );',
    '  vec3 n = normalize( vec3( ( sL - sR ) * 2.5, ( sB - sT ) * 2.5, 1. ) );',
    '  vec3 l = normalize( vec3( uLuce - vUv, .55 ) );',
    '  float luce = max( dot( n, l ), 0. );',
    '  vec3 c = vec3( .027, .027, .035 ) * ( .93 + .09 * vUv.y );',                // acqua quasi nera come la pagina (dalla 6.49)
    '  c += vec3( .95, .92, .88 ) * caustica( vUv, uT ) * .045 * uLimpida * ( .4 + .6 * vUv.y );',
    '  float aB = 1. - exp( -d.x * 1.5 ), aR = 1. - exp( -d.y * 1.7 );',
    '  c = mix( c, vec3( .44, .41, .36 ), aB * .9 );',                               // fumo avorio velato (dalla 6.65; prima grigio)
    '  c = mix( c, mix( vec3( .74, .7, .62 ), vec3( .4, .37, .32 ), aR ), aR * .92 * ( 1. - aB * .55 ) );',
    '  float a = max( aB, aR );',
    '  c += vec3( .95, .9, .86 ) * pow( luce, 5. ) * .09 * a * ( 1. - a * .5 );',
    '  c += vec3( .4, .37, .31 ) * aR * ( 1. - aR ) * .5;',
    '  gl_FragColor = vec4( c, 1. );',
    '}'
  ].join('\n')
};

function avvia() {
  Promise.all([L.tre(), fetch('modelli/goccia.bin?v=1').then(function (r) { if (!r.ok) throw new Error('goccia ' + r.status); return r.arrayBuffer(); })])
    .then(function (ris) { monta(L.leggi(ris[1])); })
    .catch(function (e) { try { console.warn('Sfondo a inchiostro non disponibile: ' + (e && e.message)); } catch (er) {} });
}

function monta(parti) {
  var T = THREE, renderer;
  try { renderer = new T.WebGLRenderer({ canvas: tela, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return; }
  if (!renderer.capabilities.isWebGL2 || !(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))) { renderer.dispose(); return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, piccolo ? 1.5 : 2));
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.autoClear = false;

  /* passate a tutto schermo: un quadrato e un materiale per ogni calcolo */
  var quad = new T.Mesh(new T.PlaneGeometry(2, 2)), scenaQ = new T.Scene(), camQ = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; scenaQ.add(quad);
  var M = {};
  Object.keys(FRAG).forEach(function (k) {
    M[k] = new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG[k], uniforms: { uTexel: { value: new T.Vector2() } }, depthTest: false, depthWrite: false });
  });
  function uni(m, o) { for (var k in o) { if (!m.uniforms[k]) m.uniforms[k] = { value: o[k] }; else m.uniforms[k].value = o[k]; } }
  function passa(m, dest, texel) {
    m.uniforms.uTexel.value.copy(texel); quad.material = m;
    m.uniformsNeedUpdate = true;                 // lo stesso materiale due volte di fila: Three.js altrimenti non ricarica i valori
    renderer.setRenderTarget(dest); renderer.render(scenaQ, camQ);
  }

  var W = 0, H = 0, sim, tin, vel, tinta, pres, div, rot, txS = new T.Vector2(), txT = new T.Vector2();
  function rt(w, h) {
    return new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter,
      wrapS: T.ClampToEdgeWrapping, wrapT: T.ClampToEdgeWrapping, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
  }
  function doppio(w, h) { return { l: rt(w, h), s: rt(w, h), scambia: function () { var t = this.l; this.l = this.s; this.s = t; }, dispose: function () { this.l.dispose(); this.s.dispose(); } }; }
  function griglia(n) { return W > H ? [Math.round(n * W / H), n] : [n, Math.round(n * H / W)]; }
  function costruisci() {
    var w = tela.clientWidth || innerWidth, h = tela.clientHeight || innerHeight;
    if (Math.abs(w - W) < 2 && Math.abs(h - H) < 2) return;
    W = w; H = h;
    renderer.setSize(W, H, false);
    sim = griglia(SIM); tin = griglia(TINTA);
    txS.set(1 / sim[0], 1 / sim[1]); txT.set(1 / tin[0], 1 / tin[1]);
    /* le griglie nuove prendono quello che c'era (cambiando misura alla finestra l'inchiostro non sparisce) */
    function rifai(vecchio, w, h, tx) {
      var d = doppio(w, h);
      [d.l, d.s].forEach(function (r) { renderer.setRenderTarget(r); renderer.setClearColor(0x000000, 0); renderer.clear(); });
      if (vecchio) { uni(M.moltiplica, { uSrc: vecchio.l.texture, uK: 1 }); passa(M.moltiplica, d.l, tx); vecchio.dispose(); }
      return d;
    }
    vel = rifai(vel, sim[0], sim[1], txS); pres = rifai(pres, sim[0], sim[1], txS); tinta = rifai(tinta, tin[0], tin[1], txT);
    [div, rot].forEach(function (r) { if (r) r.dispose(); });
    div = rt(sim[0], sim[1]); rot = rt(sim[0], sim[1]);
    camG.left = -W / 2; camG.right = W / 2; camG.top = H / 2; camG.bottom = -H / 2; camG.updateProjectionMatrix();
  }

  function macchia(d, texel, x, y, col, raggio, anello) {
    uni(M.macchia, { uBase: d.l.texture, uAsp: W / H, uPunto: new T.Vector2(x, y), uColore: col, uRaggio: raggio, uAnello: anello || 0 });
    passa(M.macchia, d.s, texel); d.scambia();
  }

  /* la goccia di Blender, laccata come quelle della home; avorio (dalla 6.65), l'una ogni quattro più chiara */
  var scenaG = new T.Scene(), camG = new T.OrthographicCamera(-1, 1, 1, -1, -2000, 2000);
  camG.position.z = 1000;
  var env = L.studio(renderer);
  scenaG.add(new T.HemisphereLight(0xf3ece4, 0x141316, .35));
  var lg = new T.DirectionalLight(0xfff6ee, .9); lg.position.set(-1, 1.4, 1.2); scenaG.add(lg);
  var geoG = parti[piccolo ? 1 : 0];
  var matNera = new T.MeshPhysicalMaterial({ color: 0xd9cfbc, metalness: .1, roughness: .3, clearcoat: 1, clearcoatRoughness: .06, envMap: env, envMapIntensity: 1 });
  var matRossa = new T.MeshPhysicalMaterial({ color: 0xf1e8d6, emissive: 0x2a261e, metalness: .1, roughness: .3, clearcoat: 1, clearcoatRoughness: .06, envMap: env, envMapIntensity: 1 });

  costruisci();
  var attesa;
  addEventListener('resize', function () { clearTimeout(attesa); attesa = setTimeout(costruisci, 150); });

  /* gocce che cadono: entrano dall'alto veloci, rallentano nell'acqua e si sciolgono lasciando l'inchiostro */
  var r = caso(Date.now() % 100000), gocce = [], prossima = 1.2, conta = 0;   // la prima goccia quando la tela è già visibile
  function nuova() {
    var largo = innerWidth > 900, k = sezione(), x;
    if (largo && k === 1) x = .56 + r() * .32;            // L'artista: foto a sinistra, testo a destra
    else if (largo && k === 2) x = .1 + r() * .32;        // Lo spazio: testo a sinistra, foto a destra
    else x = .1 + r() * .8;
    conta++;
    var rossa = conta % 4 === 3;
    var m = new T.Mesh(geoG, rossa ? matRossa : matNera); m.frustumCulled = false; scenaG.add(m);
    gocce.push({ x: x * W, y: -GOCCIA * 1.2, v0: H * (.78 + r() * .2), t: 0, sc: 1, rossa: rossa, m: m, giro: r() * 6.28 });
  }
  var NERO = new T.Vector3(), ROSSO = new T.Vector3(), SPINTA = new T.Vector3();
  function passoGocce(dt) {
    for (var i = gocce.length - 1; i >= 0; i--) {
      var g = gocce[i];
      g.t += dt;
      var v = g.v0 * Math.exp(-g.t * 2.4);                        // px al secondo, verso il basso
      g.y += v * dt;
      var u = Math.min(1, Math.max(0, (g.t - .25) / 1.)), sc = 1 - u * u * (3 - 2 * u), sciolto = g.sc - sc;
      g.sc = sc;
      g.m.position.set(g.x - W / 2, H / 2 - g.y, 0);
      g.m.scale.setScalar(GOCCIA * Math.max(sc, .001));
      g.m.rotation.set(0, g.giro + g.t * 1.2, .1 * Math.sin(g.t * 9) * Math.exp(-g.t * 2.5));
      var ux = g.x / W, uy = 1 - g.y / H, rag = Math.pow(GOCCIA * .5 * (1 + .9 * (1 - sc)) / H, 2);
      if (g.y > -GOCCIA * .4) {
        var q = sciolto * 20 + dt * 4 * (v / g.v0);              // inchiostro lasciato in questo fotogramma
        if (g.rossa) { NERO.set(q * .1, q * .8, 0); macchia(tinta, txT, ux, uy, NERO, rag, 0); }
        else {
          NERO.set(q, 0, 0); macchia(tinta, txT, ux, uy, NERO, rag, 0);
          ROSSO.set(0, sciolto * 20 * .025, 0); macchia(tinta, txT, ux, uy, ROSSO, rag * 1.4, 1);
        }
        SPINTA.set(0, -v * sim[1] / H * 2.2 * dt, 0);             // la goccia trascina l'acqua (spinta a ogni fotogramma)
        macchia(vel, txS, ux, uy, SPINTA, rag * 2.2, 0);
      }
      if (g.t > 1.5) { scenaG.remove(g.m); gocce.splice(i, 1); }
    }
  }

  /* puntatore: mescola l'acqua dove passa e fa da luce */
  var px = -1, py = -1, dx = 0, dy = 0, luce = new T.Vector2(.25, 1.1), luceM = new T.Vector2(.25, 1.1), voglia = 0;
  addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    if (px >= 0) { dx += e.clientX - px; dy += e.clientY - py; }
    px = e.clientX; py = e.clientY; voglia = 1;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', function () { voglia = 0; px = -1; });
  addEventListener('blur', function () { voglia = 0; px = -1; });

  /* sezione: 0 prima schermata, 1 L'artista, 2 Lo spazio, 3 Igiene (acqua limpida) */
  var cime = [], misurate = 0;
  function posizioni() {
    var y = scrollY || pageYOffset || 0;
    cime = SEZ.map(function (el) { return el ? el.getBoundingClientRect().top + y : 1e9; });
    misurate = performance.now();
  }
  function sezione() {
    var m = (scrollY || pageYOffset || 0) + innerHeight * .55, k = 0;
    for (var i = 0; i < cime.length; i++) if (cime[i] < m) k = i + 1;
    return k;
  }
  posizioni();
  addEventListener('load', posizioni);

  var tempo = 0, prima = 0, vVel = calmo ? .2 : 1, limpida = 0, ultimoY = scrollY || pageYOffset || 0, spinta = new T.Vector2();
  function passo(dt) {
    var dentro = sezione();
    limpida += ((dentro === 3 ? 1 : 0) - limpida) * (1 - Math.exp(-dt * 1.2));
    if (limpida < .4) { prossima -= dt; if (prossima <= 0) { nuova(); prossima = 1.6 + r() * 1.4; } }
    else prossima = Math.min(prossima, 1.2);                        // tornando su, la prossima goccia arriva presto

    /* scorrendo, l'acqua si sposta appena (un decimo della pagina) */
    var y = scrollY || pageYOffset || 0, dS = y - ultimoY; ultimoY = y;
    spinta.set(0, calmo ? 0 : Math.max(-6, Math.min(6, dS * sim[1] / H * .1)));

    passoGocce(dt);
    if (voglia && (dx || dy)) {
      var k = sim[1] / H * .3 / Math.max(dt, .008);
      SPINTA.set(dx * k, -dy * k, 0);
      macchia(vel, txS, px / W, 1 - py / H, SPINTA, Math.pow(46 / H, 2), 0);
    }
    dx = dy = 0;

    uni(M.vortice, { uVel: vel.l.texture }); passa(M.vortice, rot, txS);
    uni(M.ricciolo, { uVel: vel.l.texture, uRot: rot.texture, uForza: 14, uDt: dt, uMax: 90 }); passa(M.ricciolo, vel.s, txS); vel.scambia();
    uni(M.divergenza, { uVel: vel.l.texture }); passa(M.divergenza, div, txS);
    uni(M.moltiplica, { uSrc: pres.l.texture, uK: .8 }); passa(M.moltiplica, pres.s, txS); pres.scambia();
    uni(M.pressione, { uDiv: div.texture, uPres: pres.l.texture });
    for (var i = 0; i < GIRI; i++) { M.pressione.uniforms.uPres.value = pres.l.texture; passa(M.pressione, pres.s, txS); pres.scambia(); }
    uni(M.gradiente, { uPres: pres.l.texture, uVel: vel.l.texture }); passa(M.gradiente, vel.s, txS); vel.scambia();
    uni(M.trasporta, { uVel: vel.l.texture, uSrc: vel.l.texture, uTinta: tinta.l.texture, uTexVel: txS, uDt: dt, uPerdita: 1.1, uPeso: 4.5, uSpinta: spinta });
    passa(M.trasporta, vel.s, txS); vel.scambia();
    uni(M.trasporta, { uVel: vel.l.texture, uSrc: tinta.l.texture, uPerdita: .1 + 1.6 * limpida, uPeso: 0 });
    passa(M.trasporta, tinta.s, txT); tinta.scambia();
  }
  function disegna(dt) {
    if (px >= 0) luce.set(px / W, 1 - py / H); else luce.set(.25, 1.1);
    luceM.lerp(luce, 1 - Math.exp(-dt * 5));
    uni(M.mostra, { uTinta: tinta.l.texture, uLuce: luceM, uLimpida: limpida, uT: tempo, uAsp: W / H });
    passa(M.mostra, null, txT);
    renderer.clearDepth();
    renderer.setRenderTarget(null);
    if (gocce.length) renderer.render(scenaG, camG);
  }
  function giro(ora) {
    requestAnimationFrame(giro);
    var dt = Math.min(.033, prima ? (ora - prima) / 1000 : .016); prima = ora;
    if (document.documentElement.classList.contains('zoom')) return;
    if (ora - misurate > 1500) posizioni();
    dt *= vVel; tempo += dt;
    passo(dt);
    disegna(dt);
  }
  disegna(0);                                                        // primo disegno subito: acqua limpida
  requestAnimationFrame(function (t) { prima = t; tela.classList.add('pronta'); giro(t); });
}

avvia();
})();
