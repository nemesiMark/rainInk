/* Rain Ink — sfondo a onda di pixel (dalla 6.35; prova-onda.html, dalla 6.36 alla 6.41 portfolio.html, dalla 6.45 cura-del-tatuaggio.html).
   Basta una <canvas id="onda" aria-hidden="true"> nella pagina e, prima di questo file, js/vendor/three.min.js.
   Facoltativo: data-scala sulla canvas = misura dei cubetti (1 = quelli della prima prova; predefinito 0,3).
   Facoltativo: data-colore = colore dei cubetti (predefinito #121114; dalla 6.46); data-fondo = fondo (predefinito #333136; dalla 6.49).
   L'onda e il puntatore lavorano in «unità d'onda» (U = 0,6): cambiando la misura dei cubetti l'onda resta grande uguale.
   Il cubetto è fatto in Blender (scripts/blender/cubetto.py → modelli/cubetto.bin); qui Three.js ne disegna
   una griglia (InstancedMesh) e a ogni fotogramma sposta in alto o in basso ogni cubetto secondo:
   - un'onda che si muove da sola (somma di tre onde lente);
   - una collinetta che segue il puntatore e le increspature ad anello che partono dove passa o dove si tocca.
   Le creste si accendono di rosso neon, più sui fianchi che sopra. Con la foto a schermo intero aperta
   (body con overflow hidden) l'onda si ferma; nell'anteprima dell'area riservata non parte. Senza WebGL resta lo sfondo grigio in CSS. */
(function () {
  var tela = document.getElementById('onda');
  if (!tela || !window.THREE || !window.Promise || window.self !== window.top) return;   // non dentro l'anteprima dell'area riservata
  var renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: tela, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return; }

  var S = parseFloat(tela.getAttribute('data-scala')) || 0.3;   // misura dei cubetti: la griglia lavora in «celle», il gruppo la rimpicciolisce
  var U = 0.6, K = S / U;                                      // unità d'onda (la misura della 6.36) e celle → unità d'onda
  var calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var FONDO = new THREE.Color(tela.getAttribute('data-fondo') || '#333136');   // colore del fondo e della nebbia (dalla 6.49)
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.setClearColor(FONDO, 1);

  var scena = new THREE.Scene();
  scena.fog = new THREE.Fog(FONDO.clone().convertSRGBToLinear(), 26, 58);   // nebbia e cubetti in lineare, così escono del colore scritto (dalla 6.55)
  var cam = new THREE.PerspectiveCamera(38, 1, 0.5, 120);
  var gruppo = new THREE.Group(); gruppo.scale.setScalar(S); scena.add(gruppo);

  /* luci: cielo e terra morbidi, una luce chiave da sinistra e una rossa che segue il puntatore */
  scena.add(new THREE.HemisphereLight(0xf3ece4, 0x1a191c, 0.5));
  var chiave = new THREE.DirectionalLight(0xffffff, 0.9); chiave.position.set(-8, 14, 6); scena.add(chiave);
  var rossa = new THREE.PointLight(0xb3261c, 2.2, 12, 1.6); rossa.position.set(0, 3, 0); scena.add(rossa);

  /* il modello di Blender: stesso formato delle lastre ('LAST', una parte sola) */
  function leggi(buf) {
    var dv = new DataView(buf), o = 12;
    if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'LAST') throw new Error('cubetto: formato');
    var nv = dv.getUint32(o, true), ni = dv.getUint32(o + 4, true); o += 8;
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf.slice(o, o + nv * 12)), 3)); o += nv * 12;
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(buf.slice(o, o + nv * 12)), 3)); o += nv * 12;
    o += nv * 8;                                            // uv: non servono
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf.slice(o, o + ni * 2)), 1));
    return g;
  }

  /* materiale grigio satinato con il neon rosso aggiunto nello shader (attributo aLuce per ogni cubetto) */
  var mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(tela.getAttribute('data-colore') || '#121114').convertSRGBToLinear(), roughness: 0.4, metalness: 0.12 });
  mat.onBeforeCompile = function (s) {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLuce;\nvarying float vLuce;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLuce = aLuce * (0.25 + 0.75 * (1.0 - abs(normal.y)));');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLuce;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.6, 0.025, 0.018) * vLuce * 1.6;');
  };

  var geo = null, griglia = null, luce = null, celle = [], N = 0;

  /* quanta griglia serve per coprire lo schermo: si guarda dove i quattro angoli della vista toccano il piano */
  function costruisci() {
    var w = window.innerWidth, h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, w < 700 ? 1.5 : 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    var lontano = w < h ? 30 : 24;                          // in verticale la camera sale un po' per coprire i lati
    cam.position.set(0, lontano * 0.82, lontano * 0.62);
    cam.lookAt(0, 0, -3);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    var minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9, rc = new THREE.Raycaster(), piano = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p = new THREE.Vector3();
    [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1]].forEach(function (c) {
      rc.setFromCamera({ x: c[0], y: c[1] }, cam);
      if (!rc.ray.intersectPlane(piano, p)) { p.set(c[0] * 40, 0, -45); }
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    });
    minZ = Math.max(minZ, -50);                             // oltre la nebbia non serve
    var x0 = Math.floor(minX / S) - 6, x1 = Math.ceil(maxX / S) + 6, z0 = Math.floor(minZ / S) - 4, z1 = Math.ceil(maxZ / S) + 10;
    // in lontananza la vista si allarga: si tengono solo le celle dentro il trapezio visto, più un margine
    var nuove = [];
    for (var z = z0; z <= z1; z++) for (var x = x0; x <= x1; x++) {
      p.set(x * S, 0, z * S).project(cam);
      if (Math.abs(p.x) < 1.12 && p.y > -1.25 && p.y < 1.2) nuove.push([x, z]);
    }
    if (nuove.length > 24000) nuove.length = 24000;

    if (griglia) { gruppo.remove(griglia); griglia.dispose(); }
    celle = nuove; N = celle.length;
    griglia = new THREE.InstancedMesh(geo, mat, N);
    griglia.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    var m = new THREE.Matrix4();
    for (var i = 0; i < N; i++) { m.makeTranslation(celle[i][0], 0, celle[i][1]); griglia.setMatrixAt(i, m); }
    luce = new THREE.InstancedBufferAttribute(new Float32Array(N), 1); luce.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aLuce', luce);
    griglia.frustumCulled = false;
    gruppo.add(griglia);
  }

  /* puntatore (in unità d'onda): punto sul piano, collinetta che lo segue morbida e increspature ad anello */
  var punta = new THREE.Vector3(0, 0, -100), segue = new THREE.Vector3(0, 0, -100), presenza = 0, voglia = 0;
  var anelli = [], ultimo = null, rcP = new THREE.Raycaster(), pianoP = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function sulPiano(e) {
    rcP.setFromCamera({ x: e.clientX / window.innerWidth * 2 - 1, y: -(e.clientY / window.innerHeight) * 2 + 1 }, cam);
    var q = rcP.ray.intersectPlane(pianoP, new THREE.Vector3());
    return q && q.divideScalar(U);
  }
  function anello(q, forza) { anelli.push({ x: q.x, z: q.z, t: tempo, f: forza }); if (anelli.length > 14) anelli.shift(); }
  window.addEventListener('pointermove', function (e) {
    var q = sulPiano(e); if (!q) return;
    punta.copy(q); voglia = 1;
    if (presenza < 0.05) segue.copy(q);
    if (!ultimo || ultimo.distanceTo(q) > 2.2) { anello(q, 0.55); ultimo = q; }
  }, { passive: true });
  window.addEventListener('pointerdown', function (e) { var q = sulPiano(e); if (q) { punta.copy(q); voglia = 1; anello(q, 1.4); ultimo = q; } }, { passive: true });
  document.documentElement.addEventListener('pointerleave', function () { voglia = 0; });
  window.addEventListener('blur', function () { voglia = 0; });

  /* l'altezza dell'onda in un punto (in unità d'onda) */
  var tempo = 0, prima = performance.now(), vel = calmo ? 0.25 : 1;
  function altezza(x, z, t) {
    var y = 0.55 * Math.sin(x * 0.32 + t * 0.9)
          + 0.42 * Math.sin(z * 0.27 - t * 0.7 + x * 0.12)
          + 0.30 * Math.sin((x + z) * 0.19 + t * 1.25);
    if (presenza > 0.001) {                                  // collinetta sotto il puntatore
      var dx = x - segue.x, dz = z - segue.z;
      y += 1.6 * presenza * Math.exp(-(dx * dx + dz * dz) / 7);
    }
    for (var k = 0; k < anelli.length; k++) {               // anelli che si allargano e si spengono
      var a = anelli[k], et = t - a.t, ax = x - a.x, az = z - a.z, d = Math.sqrt(ax * ax + az * az), fr = d - et * 7;
      if (fr > -6 && fr < 2) y += a.f * Math.exp(-fr * fr / 2.2) * Math.exp(-et * 1.1) * Math.cos(fr * 1.3);
    }
    return y;
  }

  function giro(ora) {
    requestAnimationFrame(giro);
    var dt = Math.min(0.05, (ora - prima) / 1000); prima = ora;
    if (document.body.style.overflow === 'hidden') return;   // foto o video a schermo intero: l'onda aspetta
    tempo += dt * vel;
    presenza += (voglia - presenza) * Math.min(1, dt * 4);
    segue.lerp(punta, Math.min(1, dt * 7));
    while (anelli.length && tempo - anelli[0].t > 4.5) anelli.shift();

    var arr = griglia.instanceMatrix.array, l = luce.array;
    for (var i = 0; i < N; i++) {
      var y = altezza(celle[i][0] * K, celle[i][1] * K, tempo);
      arr[i * 16 + 13] = y / K;                              // da unità d'onda a celle
      var c = (y - 0.55) / 1.1; c = c < 0 ? 0 : c > 1 ? 1 : c;   // si accendono solo le creste
      l[i] = c * c * (3 - 2 * c);
    }
    griglia.instanceMatrix.needsUpdate = true; luce.needsUpdate = true;
    rossa.position.set(segue.x * U, 3.2 * U + 1, segue.z * U); rossa.intensity = 0.6 + 2.2 * presenza;
    renderer.render(scena, cam);
  }

  /* copia del cubetto dentro il file, per quando il .bin non si può scaricare (pagina aperta col doppio clic,
     file://, dove il browser blocca fetch). Se si rifà il modello in Blender va aggiornata anche questa:
     python3 -c "import base64;print(base64.b64encode(open('modelli/cubetto.bin','rb').read()).decode())" */
  var CUBETTO = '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iQCKAIYAiQCLAIwAjQCOAI8AkACRAI0AkQCIAI4AkQCLAJIAkwCUAJUAigCWAJMAlgCQAJQAlgCLAJcAAgAmACgAAQApACYABQAvACkADgAwAC8AFQAIAAoAFAALAAgAGAAPAAsAIQAQAA8AOwAbAB0AOgAeABsAPgAiAB4ARwAjACIANgBBAEMANQBEAEEAMQBIAEQALgBJAEgAKAByAHQAJwB1AHIAKwB7AHUANAB8AHsAhwA5ADsAhgA8ADkAigBCADwAkwBDAEIAggCNAI8AgQCQAI0AfQCUAJAAegCVAJQAdABMAE4AcwBPAEwAdwBVAE8AgABWAFUAYQCFAIcAYACIAIUAZACOAIgAbQCPAI4AXABnAGkAWwBqAGcAVwBuAGoAVABvAG4ATgAAAAIATQADAAAAUQAJAAMAWgAKAAkAHQBfAGEAHABiAF8AFgBoAGIAEwBpAGgAdAACACgAIwAwABAAaQAKAFwAOwBhAIcAQwB8ADYAjwBWAIIAAAAEAAEAAwANAAQABAAHAAUABAANAAYACAAMAAkACwASAAwADAANAAMADAASAAYADgARAA8ABQAHABEAEQASAAsAEQAHAAYAEwAXABQAFgAgABcAFwAaABgAFwAgABkAGwAfABwAHgAlAB8AHwAgABYAHwAlABkAIQAkACIAGAAaACQAJAAlAB4AJAAaABkAJgAqACcAKQAzACoAKgAtACsAKgAzACwALgAyAC8AMQA4ADIAMgAzACkAMgA4ACwANAA3ADUAKwAtADcANwA4ADEANwAtACwAOQA9ADoAPABGAD0APQBAAD4APQBGAD8AQQBFAEIARABLAEUARQBGADwARQBLAD8ARwBKAEgAPgBAAEoASgBLAEQASgBAAD8ATABQAE0ATwBZAFAAUABTAFEAUABZAFIAVABYAFUAVwBeAFgAWABZAE8AWABeAFIAWgBdAFsAUQBTAF0AXQBeAFcAXQBTAFIAXwBjAGAAYgBsAGMAYwBmAGQAYwBsAGUAZwBrAGgAagBxAGsAawBsAGIAawBxAGUAbQBwAG4AZABmAHAAcABxAGoAcABmAGUAcgB2AHMAdQB/AHYAdgB5AHcAdgB/AHgAegB+AHsAfQCEAH4AfgB/AHUAfgCEAHgAgACDAIEAdwB5AIMAgwCEAH0AgwB5AHgAhQCJAIYAiACSAIkAiQCMAIoAiQCSAIsAjQCRAI4AkACXAJEAkQCSAIgAkQCXAIsAkwCWAJQAigCMAJYAlgCXAJAAlgCMAIsAAgABACYAAQAFACkABQAOAC8ADgAQADAAFQAUAAgAFAAYAAsAGAAhAA8AIQAjABAAOwA6ABsAOgA+AB4APgBHACIARwBJACMANgA1AEEANQAxAEQAMQAuAEgALgAwAEkAKAAnAHIAJwArAHUAKwA0AHsANAA2AHwAhwCGADkAhgCKADwAigCTAEIAkwCVAEMAggCBAI0AgQB9AJAAfQB6AJQAegB8AJUAdABzAEwAcwB3AE8AdwCAAFUAgACCAFYAYQBgAIUAYABkAIgAZABtAI4AbQBvAI8AXABbAGcAWwBXAGoAVwBUAG4AVABWAG8ATgBNAAAATQBRAAMAUQBaAAkAWgBcAAoAHQAcAF8AHAAWAGIAFgATAGgAEwAVAGkAdABOAAIAIwBJADAAaQAVAAoAOwAdAGEAQwCVAHwAjwBvAFYA';
  function copiaInterna() { var t = atob(CUBETTO), u = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer; }

  (location.protocol === 'file:' ? Promise.resolve(copiaInterna())
    : fetch('modelli/cubetto.bin?v=1').then(function (r) { if (!r.ok) throw new Error('cubetto ' + r.status); return r.arrayBuffer(); })
        .catch(function () { return copiaInterna(); }))
    .then(function (buf) {
      geo = leggi(buf);
      costruisci();
      var attesa, largo = window.innerWidth;
      window.addEventListener('resize', function () {
        clearTimeout(attesa);
        attesa = setTimeout(function () {
          // sul telefono la barra dell'indirizzo cambia l'altezza mentre si scorre: si rifà la griglia solo se cambia la larghezza
          if (window.innerWidth === largo && Math.abs(window.innerHeight - renderer.domElement.clientHeight) < 140 && N) { renderer.setSize(window.innerWidth, window.innerHeight, false); cam.aspect = window.innerWidth / window.innerHeight; cam.updateProjectionMatrix(); return; }
          largo = window.innerWidth; costruisci();
        }, 150);
      });
      requestAnimationFrame(function (t) { prima = t; tela.classList.add('pronta'); giro(t); });
    })
    .catch(function (e) { console.warn('Sfondo a onda non disponibile:', e); });
})();
