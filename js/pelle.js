/* Rain Ink — sfondo «pelle che guarisce» di cura-del-tatuaggio.html (rifatto nella 6.42; prima, dalla 6.40,
   erano cellule 3D da Blender).
   Una tela fissa dietro la pagina: la pelle come in una macrofoto, con la sua grana vera (le piccole pieghe che
   formano rombi, i pori agli incroci, qualche pelo lontano dal tatuaggio, che lì è rasato) e una luce radente che
   la fa leggere in rilievo. Sopra c'è un tatuaggio fine line: una goccia (come quella del logo) con doppia linea,
   ombreggiatura a puntini, un cerchio di punti e tre punti sotto; l'inchiostro sta sotto la pelle, appena sfumato
   e granuloso. Come in una foto macro, in alto e in basso la pelle va fuori fuoco.
   Scorrendo la timeline la pelle guarisce, tappa per tappa:
     0  La pellicola           pelle arrossata e gonfia lungo le linee, coperta da una pellicola lucida con le grinze;
     1  Lavare e asciugare     via la pellicola: pelle lucida di crema, il rosso cala;
     2  Pelle che si sfoglia   pelle secca, le pellicine sul tatuaggio si alzano da un lato e poi se ne vanno;
     3  Quasi guarito         il rosso è sparito, sul tatuaggio resta un velo lattiginoso;
     4  Protezione solare     una luce calda di sole gira intorno; il nero è nitido e nero.
   La luce segue il puntatore (sul telefono il tocco); senza puntatore gira piano intorno al tatuaggio.
   Come è fatto (Three.js r147, js/vendor/three.min.js): all'avvio la grana della pelle si calcola una volta sola in
   tre tessere che si ripetono senza giunte (rilievo → normali, pori; pellicine e peli); a ogni fotogramma uno shader
   a tutto schermo legge le tessere, disegna il tatuaggio e fa luce, crema, pellicola e pellicine.
   Si ferma con foto a tutto schermo; con «riduci movimento» va piano. Non parte nell'anteprima dell'area riservata
   né senza WebGL: resta il fondo grigio della pagina. */
(function () {
'use strict';
var tela = document.getElementById('pelle');
if (!tela || !window.THREE || window.self !== window.top) return;
var T = THREE, renderer;
try { renderer = new T.WebGLRenderer({ canvas: tela, antialias: false, powerPreference: 'high-performance' }); }
catch (e) { return; }

var tl = document.querySelector('.timeline');
var TAPPE = tl ? [].slice.call(tl.children) : [];
var calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
var piccolo = Math.min(screen.width || innerWidth, innerWidth) < 700;
var R = piccolo ? 1024 : 2048;              // lato delle tessere in pixel
var TESSERA = R / 51.2;                     // lato della tessera in millimetri di pelle (51 pixel per millimetro)
var S_TAT = 7;                              // misura del tatuaggio (mm): la goccia è alta circa 10 mm

/* come cambia la pelle da una tappa all'altra (0 pellicola … 4 sole) */
var FASI = {
  rosso:  [1, .55, .22, .05, 0],
  gonfio: [1, .5, .18, .04, 0],
  film:   [1, 0, 0, 0, 0],
  crema:  [.15, 1, .3, .12, 0],
  sfoglia:[0, 0, 1, .15, 0],
  secco:  [0, .05, .9, .35, 0],
  latte:  [0, 0, .3, 1, .08],
  sole:   [0, 0, 0, .12, 1]
};
function valore(k, s) { var a = FASI[k], i = Math.min(3, Math.floor(s)), f = s - i; return a[i] + (a[i + 1] - a[i]) * f; }

/* ---------- le tessere della grana (calcolate una volta) ---------- */
var VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
var GLSL_CASO = [
  'vec2 h22( vec2 p ) { p = vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) ); return fract( sin( p ) * 43758.5453 ); }',
  'float h12( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }',
  /* Voronoi che si ripete ogni «per» celle: distanze dal primo, secondo e terzo punto, incrocio, cella e vettore */
  'void voro( vec2 x, vec2 per, out vec3 F, out float inc, out vec2 id, out vec2 r1 ) {',
  '  vec2 n = floor( x ), f = fract( x ); F = vec3( 8. ); vec2 i1 = vec2( 0. ), i2 = i1, i3 = i1; r1 = vec2( 0. );',
  '  for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) {',
  '    vec2 g = vec2( float( i ), float( j ) ), c = mod( n + g, per );',
  '    vec2 r = g + .1 + .8 * h22( c ) - f; float d = dot( r, r );',
  '    if ( d < F.x ) { F.z = F.y; i3 = i2; F.y = F.x; i2 = i1; F.x = d; i1 = c; r1 = r; }',
  '    else if ( d < F.y ) { F.z = F.y; i3 = i2; F.y = d; i2 = c; }',
  '    else if ( d < F.z ) { F.z = d; i3 = c; }',
  '  }',
  '  F = sqrt( F ); id = i1; inc = h12( i1 + i2 + i3 + .37 );',
  '}',
  'float vn( vec2 x, vec2 per ) {',
  '  vec2 i = floor( x ), f = fract( x ); f = f * f * ( 3. - 2. * f );',
  '  return mix( mix( h12( mod( i, per ) ), h12( mod( i + vec2( 1, 0 ), per ) ), f.x ),',
  '              mix( h12( mod( i + vec2( 0, 1 ), per ) ), h12( mod( i + vec2( 1, 1 ), per ) ), f.x ), f.y );',
  '}'
].join('\n');
var T_MM = TESSERA.toFixed(3);

/* A: il rilievo (16 bit in due canali) e i pori */
var shA = [
  'varying vec2 vUv;', GLSL_CASO,
  'void main() {',
  '  vec2 p = vUv * ' + T_MM + ';',
  '  vec3 F; float inc; vec2 id, r;',
  /* tre famiglie di pieghe sottili che si incrociano a rombi (come sull\'avambraccio), ondulate e a tratti più
     leggere; il numero di pieghe per tessera è intero, così la tessera si ripete senza giunte */
  '  vec2 ond = vec2( vn( vUv * 7., vec2( 7. ) ), vn( vUv * 7. + 11., vec2( 7. ) ) ) - .5;',
  '  vec2 ond2 = vec2( vn( vUv * 19. + 3., vec2( 19. ) ), vn( vUv * 19. + 7., vec2( 19. ) ) ) - .5;',
  '  float f1 = dot( vUv, vec2( 31., 17. ) ) + ond.x * 1.6 + ond2.x * .25;',
  '  float f2 = dot( vUv, vec2( -19., 30. ) ) + ond.y * 1.6 + ond2.y * .25;',
  '  float f3 = dot( vUv, vec2( 6., -35. ) ) + ( ond.x + ond.y ) * 1.2;',
  '  float d1 = abs( fract( f1 ) - .5 ) * 2., d2 = abs( fract( f2 ) - .5 ) * 2., d3 = abs( fract( f3 ) - .5 ) * 2.;',
  '  float c1 = exp( -pow( ( 1. - d1 ) / .2, 2. ) ), c2 = exp( -pow( ( 1. - d2 ) / .19, 2. ) ), c3 = exp( -pow( ( 1. - d3 ) / .13, 2. ) );',
  '  float a1 = smoothstep( .25, .8, vn( vUv * 23. + 1.3, vec2( 23. ) ) ), a2 = smoothstep( .25, .8, vn( vUv * 23. + 8.1, vec2( 23. ) ) ), a3 = smoothstep( .45, .85, vn( vUv * 11. + 4.4, vec2( 11. ) ) );',
  '  float pieghe = .42 * c1 * ( .25 + .75 * a1 ) + .38 * c2 * ( .25 + .75 * a2 ) + .26 * c3 * a3;',
  '  float cupola = sqrt( d1 * d2 );',
  '  float poro = smoothstep( .72, .96, c1 * c2 ) * step( h12( vec2( floor( f1 + .5 ), floor( f2 + .5 ) ) ), .13 );',
  '  vec2 per2 = floor( vec2( ' + T_MM + ' * 2.2 ) );',
  '  voro( vUv * per2, per2, F, inc, id, r );',
  '  float g2 = 1. - smoothstep( 0., .16, F.y - F.x );',
  '  float fine = vn( vUv * floor( ' + T_MM + ' * 9. ), vec2( floor( ' + T_MM + ' * 9. ) ) ) + .5 * vn( vUv * floor( ' + T_MM + ' * 23. ), vec2( floor( ' + T_MM + ' * 23. ) ) );',
  '  float h = .22 * cupola - pieghe - .1 * g2 + .05 * ( fine - .75 ) - .6 * poro;',
  '  float v = clamp( ( h + 1.4 ) / 1.7, 0., .9999 ) * 255.;',
  '  gl_FragColor = vec4( floor( v ) / 255., fract( v ), poro, 1. );',
  '}'
].join('\n');

/* N: normali (xy), altezza e pori, con le mipmap per lo sfocato */
var shN = [
  'varying vec2 vUv; uniform sampler2D uA; uniform float uPx; uniform float uK;',
  'float alt( vec2 o ) { vec4 c = texture2D( uA, fract( vUv + o * uPx ) ); return c.r + c.g / 255.; }',
  'void main() {',
  '  vec4 c = texture2D( uA, vUv );',
  '  float dx = alt( vec2( 1., 0. ) ) - alt( vec2( -1., 0. ) ), dy = alt( vec2( 0., 1. ) ) - alt( vec2( 0., -1. ) );',
  '  vec3 n = normalize( vec3( -dx * uK, -dy * uK, 1. ) );',
  '  gl_FragColor = vec4( n.xy * .5 + .5, c.r + c.g / 255., c.b );',
  '}'
].join('\n');

/* S: pellicine (cella, distanza dal bordo, lato che si alza) e peli */
var shS = [
  'varying vec2 vUv;', GLSL_CASO,
  'float seg( vec2 p, vec2 a, vec2 b, out float t ) { vec2 pa = p - a, ba = b - a; t = clamp( dot( pa, ba ) / dot( ba, ba ), 0., 1. ); return length( pa - ba * t ); }',
  'void main() {',
  '  vec3 F; float inc; vec2 id, r;',
  '  vec2 perF = floor( vec2( ' + T_MM + ' / 1.15 ) );',
  '  voro( vUv * perF + .3 * vec2( vn( vUv * 14., vec2( 14. ) ), vn( vUv * 14. + 3., vec2( 14. ) ) ) + .12 * vec2( vn( vUv * 61., vec2( 61. ) ), vn( vUv * 61. + 3., vec2( 61. ) ) ), perF, F, inc, id, r );',
  '  float caso = h12( id + .5 ), ang = caso * 6.283;',
  '  float lato = clamp( dot( -r, vec2( cos( ang ), sin( ang ) ) ) / .7 * .5 + .5, 0., 1. );',
  '  float bordo = clamp( ( F.y - F.x ) / .5, 0., 1. );',
  /* peli: radice a caso in una cella su due, direzione quasi uguale per tutti, appena curvi e più sottili in punta */
  '  vec2 perP = floor( vec2( ' + T_MM + ' / 2.6 ) ), x = vUv * perP, n = floor( x ), f = fract( x );',
  '  float pelo = 0.;',
  '  for ( int j = -1; j <= 1; j++ ) for ( int i = -1; i <= 1; i++ ) {',
  '    vec2 g = vec2( float( i ), float( j ) ), c = mod( n + g, perP ), a = h22( c + 31.7 );',
  '    if ( a.x > .5 ) continue;',
  '    vec2 r0 = g + h22( c + 5.3 ) - f;',
  '    float an = 2.35 + ( a.y - .5 ) * .8, L = .5 + .45 * h12( c + 9.1 ), b = ( h12( c + 2.2 ) - .5 ) * .25;',
  '    vec2 d = vec2( cos( an ), sin( an ) ), q = vec2( -d.y, d.x );',
  '    vec2 p1 = r0 + d * L * .5 + q * b * L, p2 = r0 + d * L + q * b * L * 2.6;',
  '    float t1, t2, s1 = seg( vec2( 0. ), r0, p1, t1 ), s2 = seg( vec2( 0. ), p1, p2, t2 );',
  '    float t = s1 < s2 ? t1 * .5 : .5 + t2 * .5, s = min( s1, s2 );',
  '    float w = ( .024 - .014 * t ) * ( 2.6 / ' + T_MM + ' * perP.x );',
  '    pelo = max( pelo, ( 1. - smoothstep( w * .35, w, s ) ) * ( .55 + .45 * h12( c + 7.7 ) ) );',
  '  }',
  '  gl_FragColor = vec4( caso, bordo, pelo, lato );',
  '}'
].join('\n');

function bersaglio(mip) {
  return new T.WebGLRenderTarget(R, R, {
    depthBuffer: false, stencilBuffer: false, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping,
    magFilter: T.LinearFilter, minFilter: mip ? T.LinearMipmapLinearFilter : T.LinearFilter, generateMipmaps: !!mip
  });
}
var fisso = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
var piano = new T.PlaneGeometry(2, 2);
function passo(fs, uniforms, rt) {
  var sc = new T.Scene(), m = new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: fs, uniforms: uniforms || {}, depthTest: false, depthWrite: false });
  sc.add(new T.Mesh(piano, m));
  renderer.setRenderTarget(rt); renderer.render(sc, fisso); renderer.setRenderTarget(null);
  m.dispose();
}
var tA = bersaglio(false), tN = bersaglio(true), tS = bersaglio(true);
tA.texture.magFilter = T.NearestFilter; tA.texture.minFilter = T.NearestFilter;
try {
  passo(shA, null, tA);
  passo(shN, { uA: { value: tA.texture }, uPx: { value: 1 / R }, uK: { value: 5.5 * R / 2048 } }, tN);
  passo(shS, null, tS);
} catch (e) { try { console.warn('Sfondo a pelle non disponibile: ' + (e && e.message)); } catch (er) {} return; }
tA.dispose();
var aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
tN.texture.anisotropy = tS.texture.anisotropy = aniso;

/* ---------- la pelle a tutto schermo ---------- */
var U = {
  uN: { value: tN.texture }, uS: { value: tS.texture },
  uRes: { value: new T.Vector2(1, 1) }, uMm: { value: 30 }, uPan: { value: new T.Vector2() }, uTess: { value: TESSERA },
  uTat: { value: new T.Vector3(0, 0, S_TAT) }, uFy: { value: .5 }, uFuoco: { value: 2.2 },
  uLuce: { value: new T.Vector3(0, 0, 9) }, uLuceC: { value: new T.Vector3(1, 1, 1) },
  uT: { value: 0 }, uRosso: { value: 0 }, uGonfio: { value: 0 }, uFilm: { value: 0 }, uCrema: { value: 0 },
  uSfoglia: { value: 0 }, uSecco: { value: 0 }, uLatte: { value: 0 }, uSole: { value: 0 }
};
var fsPelle = [
  'varying vec2 vUv;',
  'uniform sampler2D uN, uS; uniform vec2 uRes, uPan; uniform float uMm, uTess, uFy, uFuoco, uT;',
  'uniform vec3 uTat, uLuce, uLuceC;',
  'uniform float uRosso, uGonfio, uFilm, uCrema, uSfoglia, uSecco, uLatte, uSole;',
  'float h12( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }',
  'float vn( vec2 x ) { vec2 i = floor( x ), f = fract( x ); f = f * f * ( 3. - 2. * f );',
  '  return mix( mix( h12( i ), h12( i + vec2( 1, 0 ) ), f.x ), mix( h12( i + vec2( 0, 1 ) ), h12( i + vec2( 1, 1 ) ), f.x ), f.y ); }',
  /* la goccia (cerchio in basso che finisce in punta), distanza con segno */
  'float goccia( vec2 p, float r1, float r2, float h ) {',
  '  p.x = abs( p.x ); float b = ( r1 - r2 ) / h, a = sqrt( 1. - b * b ), k = dot( p, vec2( -b, a ) );',
  '  if ( k < 0. ) return length( p ) - r1;',
  '  if ( k > a * h ) return length( p - vec2( 0., h ) ) - r2;',
  '  return dot( p, vec2( a, b ) ) - r1;',
  '}',
  'float tratto( float d, float w, float sf ) { return 1. - smoothstep( w - sf, w + sf, d ); }',
  /* il tatuaggio in unità del disegno; dR = distanza dalle linee (per il rosso e il gonfiore) */
  'float tatuaggio( vec2 q, float sf, out float dR ) {',
  '  vec2 qd = q - vec2( 0., -.3 );',
  '  float d = goccia( qd, .42, .012, 1. );',
  '  float ink = tratto( abs( d ), .02, sf );',
  '  ink = max( ink, tratto( abs( d + .08 ), .008, sf ) * smoothstep( -.12, .12, qd.x + .1 * qd.y ) );',   // seconda linea, solo a destra
  /* puntini: più grandi in basso a sinistra (dotwork) */
  '  float g = .034; vec2 cel = floor( q / g ), j = vec2( h12( cel + .3 ), h12( cel + 7.9 ) );',
  '  vec2 c = ( cel + .5 + ( j - .5 ) * .4 ) * g;',
  '  float om = clamp( .95 - ( c.y + .3 ) * 1.35 - c.x * .9, 0., 1. ) * smoothstep( -.07, -.13, goccia( c - vec2( 0., -.3 ), .42, .012, 1. ) );',
  '  if ( h12( cel + 3.1 ) < om ) ink = max( ink, tratto( length( q - c ), g * ( .22 + .08 * h12( cel + 5.5 ) ), sf ) );',
  /* cerchio di punti e arco sottile sotto */
  '  vec2 qc = q - vec2( 0., -.02 ); float an = atan( qc.y, qc.x ), pa = 6.2832 / 84., k = floor( an / pa + .5 );',
  '  vec2 pc = .96 * vec2( cos( k * pa ), sin( k * pa ) );',
  '  ink = max( ink, tratto( length( qc - pc ), mod( k, 3. ) < .5 ? .016 : .01, sf ) );',
  '  float dc = abs( length( qc ) - 1.07 );',
  '  ink = max( ink, tratto( dc, .0065, sf ) * smoothstep( .15, -.25, qc.y ) );',
  '  ink = max( ink, tratto( length( q - vec2( 0., -1.2 ) ), .024, sf ) );',
  '  ink = max( ink, tratto( length( q - vec2( 0., -1.3 ) ), .016, sf ) );',
  '  ink = max( ink, tratto( length( q - vec2( 0., -1.375 ) ), .01, sf ) );',
  '  dR = min( abs( d ), min( abs( length( qc ) - .96 ), dc + .02 ) );',
  '  float omq = clamp( .95 - ( q.y + .3 ) * 1.35 - q.x * .9, 0., 1. ) * smoothstep( -.07, -.13, d );',
  '  dR = min( dR, .04 + .4 * ( 1. - omq ) );',
  '  return ink;',
  '}',
  'float pellicina( float id, float m ) { return step( id, uSfoglia * .55 * m ); }',
  'void main() {',
  '  vec2 fc = gl_FragCoord.xy;',
  '  vec2 p = ( fc - .5 * uRes ) / uMm + uPan;',                               // millimetri di pelle
  '  vec2 uv = p / uTess;',
  '  float fuori = smoothstep( .2, .52, abs( fc.y / uRes.y - uFy ) );',        // fuori fuoco in alto e in basso
  '  float bias = uFuoco * fuori;',
  '  vec4 N = texture2D( uN, uv, bias ), S = texture2D( uS, uv, bias );',
  '  vec2 q = ( p - uTat.xy ) / uTat.z; float lq = length( q );',
  '  float px = 1. / ( uMm * uTat.z );',
  '  float sf = px * ( 1.2 + 6. * fuori * uFuoco ) + .003 + .004 * uRosso;',
  '  float dR, ink = tatuaggio( q, sf, dR );',
  '  ink *= .8 + .2 * vn( p * 22. ) * ( 1. - .5 * fuori );',                     // il pigmento è granuloso
  '  float alone = .14 * exp( -dR / .035 ) * ( 1. - ink );',                     // appena sfumato intorno alle linee
  /* rilievo: grana della pelle + gonfiore lungo le linee */
  '  vec3 n = vec3( N.xy * 2. - 1., 0. );',
  '  float rilievo = 1. + .5 * uSecco - .35 * uFilm;',
  '  n.xy *= rilievo;',
  '  float gonfio = exp( -pow( dR / .09, 2. ) ) * uGonfio;',
  '  n.xy -= vec2( dFdx( gonfio ), dFdy( gonfio ) ) * 2.2 * uMm * uTat.z / 30.;',
  '  n.z = sqrt( max( .05, 1. - dot( n.xy, n.xy ) ) ); n = normalize( n );',
  '  float h = N.z, poro = N.w;',
  '  float cav = mix( .62, 1., smoothstep( .4, .8, h ) );',                      // le pieghe prendono meno luce
  /* colore: pelle chiara, pori scuri, rosso intorno alle linee, inchiostro sotto */
  '  vec3 alb = vec3( .56, .34, .25 ) * ( .9 + .2 * vn( p * .7 ) );',
  '  alb = mix( alb, vec3( .52, .22, .16 ), .35 * vn( p * 3.1 + 7. ) * ( 1. - h ) );',
  '  alb *= 1. - .3 * poro;',
  '  float zona = smoothstep( 1.75, .9, lq );',
  '  float rosso = uRosso * ( .65 * exp( -dR / .1 ) + .35 * zona );',
  '  alb = mix( alb, vec3( .6, .07, .055 ), clamp( rosso, 0., 1. ) * .62 );',
  '  vec3 inkC = vec3( .012, .014, .018 );',
  '  alb = mix( alb, inkC, clamp( ink * .97 + alone, 0., 1. ) );',
  '  alb = mix( alb, vec3( .4, .36, .34 ), uLatte * zona * ( .3 * ink + .1 ) );',  // velo lattiginoso dei giorni 15-30
  '  alb = mix( alb, vec3( .62, .55, .5 ), uSecco * ( 1. - smoothstep( .35, .7, h ) ) * .55 * ( .5 + .5 * zona ) );',   // pelle secca: pieghe biancastre
  /* pellicine: celle sul tatuaggio che si alzano da un lato, poi volano via */
  '  float mP = smoothstep( 1.3, .85, lq ) * ( .25 + .75 * exp( -dR / .08 ) ), fase = fract( uT / 13. + S.r * 7.31 );',
  '  float alza = smoothstep( .05, .6, fase ), via = smoothstep( .82, 1., fase );',
  '  float pel = uSfoglia > .001 ? pellicina( S.r, mP ) * ( 1. - via ) * smoothstep( .02, .09, S.g ) : 0.;',
  '  float su = alza * smoothstep( .35, 1., S.a );',
  '  if ( pel > 0. ) {',
  '    alb = mix( alb, mix( alb * 1.2 + .06, vec3( .64, .58, .52 ), .5 ), pel * ( .35 + .5 * su ) );',
  '    float ang = S.r * 6.2832; n = normalize( n + vec3( -cos( ang ), -sin( ang ), 0. ) * su * .9 * pel );',
  '  }',
  /* luce: una principale (segue il puntatore) e un riempimento debole dall\'alto a sinistra */
  '  vec3 v = vec3( 0., 0., 1. );',
  '  vec3 Lp = vec3( uLuce.xy - p, uLuce.z ); float d2 = dot( Lp, Lp ); vec3 l = Lp * inversesqrt( d2 );',
  '  float att = 1. / ( 1. + d2 / 150. );',
  '  vec2 ombraUv = uv - l.xy / max( l.z, .2 ) * ( .05 / uTess );',             // i peli e le pellicine fanno ombra
  '  vec4 So = texture2D( uS, ombraUv, bias );',
  '  float pelo = S.b * smoothstep( 1.25, 1.7, lq ), ombraPelo = So.b * smoothstep( 1.25, 1.7, lq );',
  '  float ombraPel = 0.;',
  '  if ( uSfoglia > .001 ) { vec4 Sp = texture2D( uS, uv - l.xy / max( l.z, .2 ) * ( .09 / uTess ) * alza, bias );',
  '    float fp = fract( uT / 13. + Sp.r * 7.31 );',
  '    ombraPel = pellicina( Sp.r, mP ) * smoothstep( .05, .6, fp ) * ( 1. - smoothstep( .82, 1., fp ) ) * smoothstep( .35, 1., Sp.a ) * ( 1. - pel ) * .6; }',
  '  float ombra = 1. - .5 * ombraPelo * ( 1. - pelo ) - ombraPel;',
  '  float NoL = dot( n, l ), dif = max( 0., ( NoL + .3 ) / 1.3 );',
  '  vec3 sss = vec3( .55, .16, .1 ) * max( 0., .5 - NoL ) * .35;',             // la luce passa un po\' sotto la pelle: ombre calde
  '  vec3 col = alb * uLuceC * ( dif * ombra + sss ) * att * cav;',
  '  vec3 lf = normalize( vec3( -.5, .6, .62 ) );',
  '  col += alb * vec3( .55, .58, .66 ) * .055 * max( 0., dot( n, lf ) ) * cav;',
  '  col += alb * .012;',
  /* lucido: pelle asciutta poco, crema molto (solo dove è stata messa), pellicine opache */
  '  vec3 hv = normalize( l + v ); float NoH = max( 0., dot( n, hv ) );',
  '  float fr = .028 + .972 * pow( 1. - max( 0., dot( hv, v ) ), 5. );',
  '  float crema = uCrema * smoothstep( 2.3, 1.4, lq + .15 * vn( p * .9 ) );',
  '  float lu = mix( .05 * pow( NoH, 14. ), 1.6 * pow( NoH, 150. ) + .2 * pow( NoH, 30. ), crema ) * ( 1. - pel ) * smoothstep( .15, .6, h );',
  '  col += uLuceC * lu * fr * 8. * att * ombra;',
  '  col += vec3( 1., .9, .8 ) * 1.1 * su * pel * smoothstep( .25, .0, S.g ) * att * max( 0., NoL );',   // bordo che si alza: prende luce
  /* peli: scuri, con un filo di luce */
  '  col = mix( col, vec3( .03, .02, .016 ) + uLuceC * .1 * att * pow( NoH, 8. ), pelo * .9 );',
  /* pellicola del giorno 0: foglio trasparente sopra il tatuaggio, con grinze che riflettono la luce */
  '  if ( uFilm > .002 ) {',
  '    vec2 b = abs( q - vec2( 0., -.12 ) ) - vec2( 1.3, 1.5 ) + .35;',
  '    float db = length( max( b, 0. ) ) + min( max( b.x, b.y ), 0. ) - .35 + .04 * ( vn( p * .8 ) - .5 );',
  '    float dentro = 1. - smoothstep( -.01, .01, db ), orlo = exp( -pow( db / .012, 2. ) );',
  '    vec2 w = p * .42;',
  '    vec2 gr = vec2( .8, .3 ) * cos( dot( w, vec2( .8, .3 ) ) * 3.1 + 1.3 ) * .5 + vec2( -.4, .9 ) * cos( dot( w, vec2( -.4, .9 ) ) * 4.7 + 4.1 ) * .35',
  '      + vec2( .2, -.7 ) * cos( dot( w, vec2( .2, -.7 ) ) * 7.3 + .2 ) * .22 + vec2( .9, .6 ) * cos( dot( w, vec2( .9, .6 ) ) * 11.9 + 2. ) * .12;',
  '    vec3 nf = normalize( vec3( -gr * .32, 1. ) ); float hf = max( 0., dot( nf, hv ) );',
  '    vec3 film = uLuceC * att * ( 2.2 * pow( hf, 260. ) + .35 * pow( hf, 40. ) ) + vec3( .05, .05, .055 ) * pow( 1. - nf.z, .5 ) + .02;',
  '    col = mix( col, col * .9, dentro * uFilm ) + ( film * dentro + vec3( .5, .48, .45 ) * orlo * att * .25 ) * uFilm;',
  '  }',
  '  col *= 1. - .35 * fuori * uFuoco / 2.2;',
  '  vec2 dv = fc / uRes - .5; col *= 1. - .7 * smoothstep( .15, .8, dot( dv, dv ) * 2. );',
  '  col = 1. - exp( -col * 1.55 );',
  '  col = pow( col, vec3( 1. / 2.2 ) );',
  '  col += ( h12( fc + fract( uT ) * 61. ) - .5 ) * .02;',                    // grana da foto
  '  gl_FragColor = vec4( col, 1. );',
  '}'
].join('\n');
var mat = new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: fsPelle, uniforms: U, depthTest: false, depthWrite: false,
  extensions: { derivatives: true } });
var scena = new T.Scene(); scena.add(new T.Mesh(piano, mat));

/* ---------- misure: il tatuaggio a destra sul computer, al centro sul telefono ---------- */
var stretto = false;
function misura() {
  var w = tela.clientWidth || innerWidth, h = tela.clientHeight || innerHeight, pr = Math.min(devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  stretto = w < 900;
  var lato = Math.min(h * (stretto ? .27 : .31), w * (stretto ? .4 : .2));   // px per unità del disegno
  U.uRes.value.set(w * pr, h * pr);
  U.uMm.value = lato / S_TAT * pr;
  U.uTat.value.set(stretto ? 0 : w * .3 / (lato / S_TAT), stretto ? h * .02 / (lato / S_TAT) : 0, S_TAT);
  U.uFy.value = .5; U.uFuoco.value = stretto ? 1.4 : 2.2;
}
misura();
var attesa, largo = innerWidth;
addEventListener('resize', function () {
  clearTimeout(attesa);
  attesa = setTimeout(function () { if (innerWidth === largo && Math.abs(innerHeight - tela.clientHeight) < 140) return; largo = innerWidth; misura(); }, 150);
});

/* ---------- puntatore: porta la luce ---------- */
var mx = 0, my = 0, voglia = 0, tocco = 0, pres = 0, lx = 0, ly = 0;
function dove(e) { mx = e.clientX; my = e.clientY; }
addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { dove(e); voglia = 1; } }, { passive: true });
addEventListener('pointerdown', function (e) { dove(e); voglia = 1; if (e.pointerType !== 'mouse') tocco = 3; }, { passive: true });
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

var tempo = 0, prima = 0, vel = calmo ? .2 : 1, s = tappa();
var caldo = new T.Vector3(1.05, .8, .58), bianco = new T.Vector3(.8, .77, .74), luceC = new T.Vector3();
function aggiorna(dt) {
  var S = s, k;
  U.uT.value = tempo;
  for (k in FASI) U['u' + k.charAt(0).toUpperCase() + k.slice(1)].value = valore(k, S);
  var so = U.uSole.value, tat = U.uTat.value, mm = U.uMm.value / Math.min(devicePixelRatio || 1, 1.5);   // px css per mm
  /* senza puntatore la luce gira piano intorno al tatuaggio, bassa (radente); il sole gira più largo e più veloce */
  var gir = tempo * (.16 + .1 * so), rg = (stretto ? 7 : 8) + 5 * so;
  var ax = tat.x + Math.cos(gir) * rg, ay = tat.y + Math.sin(gir) * rg * .8 + 1.5;
  if (tocco > 0) { tocco -= dt; if (tocco <= 0) voglia = 0; }
  pres += (voglia - pres) * (1 - Math.exp(-dt * 3));
  var w = tela.clientWidth || innerWidth, h = tela.clientHeight || innerHeight;
  var px = (mx - w / 2) / mm + U.uPan.value.x, py = (h / 2 - my) / mm + U.uPan.value.y;
  var tx = ax + (px - ax) * pres, ty = ay + (py - ay) * pres;
  var f = 1 - Math.exp(-dt * 5);
  lx += (tx - lx) * f; ly += (ty - ly) * f;
  U.uLuce.value.set(lx, ly, 5.5 + 2 * (1 - pres) + 1.5 * so);
  luceC.copy(bianco).lerp(caldo, so).multiplyScalar(1 + .25 * so);
  U.uLuceC.value.copy(luceC);
  /* la pelle respira appena e scorre di poco con la timeline */
  U.uPan.value.set(Math.sin(tempo * .05) * .35, -S * .45 + Math.sin(tempo * .037) * .25);
}
lx = U.uTat.value.x + 8; ly = U.uTat.value.y + 1.5;
function giro(ora) {
  requestAnimationFrame(giro);
  var dt = Math.min(.05, prima ? (ora - prima) / 1000 : .016); prima = ora;
  if (document.documentElement.classList.contains('zoom') || document.body.style.overflow === 'hidden') return;
  if (ora - misurate > 1500) posizioni();
  tempo += dt * vel;
  s += (tappa() - s) * (1 - Math.exp(-dt * (calmo ? .8 : 1.4)));
  aggiorna(dt * vel);
  renderer.render(scena, fisso);
}
try { aggiorna(0); renderer.render(scena, fisso); }
catch (e) { try { console.warn('Sfondo a pelle non disponibile: ' + (e && e.message)); } catch (er) {} return; }
requestAnimationFrame(function (t) { prima = t; tela.classList.add('pronta'); giro(t); });
})();
