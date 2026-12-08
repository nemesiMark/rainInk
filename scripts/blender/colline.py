# Rain Ink — le curve di livello delle colline intorno allo studio, per la figura «Dove siamo» dello sfondo
# a gocce della home (dalla 6.39, js/gocce.js).
# Il rilievo è quello vero: tessere altimetriche pubbliche «Terrain Tiles» (formato Terrarium, open data su AWS,
# zoom 12, circa 28 m per pixel), scaricate una volta sola nella cartella temporanea. Blender costruisce il terreno
# (5 × 5 km con lo studio al centro), lo taglia a fette orizzontali ogni EQUI metri (bisect) e lungo ogni
# curva di livello mette punti a distanza costante: lì andranno le gocce.
# Uso:  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/blender/colline.py
# Scrive modelli/colline.bin (little endian): 'PUNT', uint32 versione, uint32 punti, float32 quota dello studio,
#   poi per ogni punto float32 x, y, z, livello: x e z da -1 a 1 (z verso sud), y = quota da 0 a 1, livello da 0 a 1.
# I punti seguono le curve una dopo l'altra: prendendone uno ogni k restano distribuiti in modo uniforme.
import bpy, bmesh, math, os, struct, tempfile, urllib.request
import numpy as np

LAT, LON = 43.34421, 13.58306      # lo studio (C.da San Martino 16, Montelupone), come in js/mappa.js
Z = 12                             # zoom delle tessere
LATO_M = 5000                      # lato del riquadro in metri
EQUI = 30                          # distanza fra le curve di livello, in metri
PASSO_GRIGLIA = 2                  # un vertice ogni 2 pixel (circa 56 m), dopo una sfocatura leggera
PUNTI = 10000                      # quanti punti in tutto, circa
URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'

def tessera(x, y):
    cart = os.path.join(tempfile.gettempdir(), 'rainink-colline'); os.makedirs(cart, exist_ok=True)
    f = os.path.join(cart, '%d-%d-%d.png' % (Z, x, y))
    if not os.path.exists(f):
        req = urllib.request.Request(URL.format(z=Z, x=x, y=y), headers={'User-Agent': 'rainink-colline/1.0'})
        with urllib.request.urlopen(req, timeout=30) as r: open(f, 'wb').write(r.read())
    img = bpy.data.images.load(f)
    try: img.colorspace_settings.name = 'Non-Color'
    except TypeError: img.colorspace_settings.is_data = True
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(px)
    px = np.round(px.reshape(h, w, 4)[::-1] * 255.0)          # Blender parte dalla riga in basso
    bpy.data.images.remove(img)
    return px[:, :, 0] * 256 + px[:, :, 1] + px[:, :, 2] / 256 - 32768

def main():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    n = 2 ** Z
    gx = (LON + 180) / 360 * n * 256                                   # lo studio in pixel globali
    gy = (1 - math.asinh(math.tan(math.radians(LAT))) / math.pi) / 2 * n * 256
    tx, ty = int(gx // 256), int(gy // 256)
    mosaico = np.vstack([np.hstack([tessera(x, y) for x in range(tx - 1, tx + 2)]) for y in range(ty - 1, ty + 2)])
    m_px = 40075016.686 * math.cos(math.radians(LAT)) / (256 * n)      # metri per pixel
    R = int(round(LATO_M / 2 / m_px))
    cx, cy = int(round(gx - (tx - 1) * 256)), int(round(gy - (ty - 1) * 256))
    q = mosaico[cy - R - 4:cy + R + 5, cx - R - 4:cx + R + 5]
    for _ in range(2):                                                  # sfocatura 3×3 due volte: curve meno frastagliate
        p = np.pad(q, 1, mode='edge')
        q = sum(p[1 + a:p.shape[0] - 1 + a, 1 + b:p.shape[1] - 1 + b] for a in (-1, 0, 1) for b in (-1, 0, 1)) / 9
    q = q[4:-4:PASSO_GRIGLIA, 4:-4:PASSO_GRIGLIA]
    H, W = q.shape
    hmin, hmax = float(q.min()), float(q.max())
    print('rilievo: %d x %d vertici, quote da %.0f a %.0f m, %.1f m per pixel' % (W, H, hmin, hmax, m_px))
    assert -50 < hmin < hmax < 3000, 'quote strane: colori delle tessere letti male?'

    # terreno in Blender: x da -1 a 1 verso est, y da -1 a 1 verso nord, z = quota in metri
    bm = bmesh.new()
    vv = [[bm.verts.new((j / (W - 1) * 2 - 1, 1 - i / (H - 1) * 2, float(q[i, j]))) for j in range(W)] for i in range(H)]
    for i in range(H - 1):
        for j in range(W - 1): bm.faces.new((vv[i][j], vv[i + 1][j], vv[i + 1][j + 1], vv[i][j + 1]))
    livelli = list(range(int(math.ceil(hmin / EQUI)) * EQUI, int(hmax) + 1, EQUI))
    curve = []
    for k, L in enumerate(livelli):
        r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, L + 0.01), plane_no=(0, 0, 1))
        lati = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        vicini = {}
        for e in lati:
            a, b = e.verts
            vicini.setdefault(a, []).append(b); vicini.setdefault(b, []).append(a)
        fatti = set()
        partenze = [v for v in vicini if len(vicini[v]) == 1] + list(vicini)   # prima le curve aperte (toccano il bordo)
        for v0 in partenze:
            if v0 in fatti: continue
            linea, v, prima = [v0], v0, None
            fatti.add(v0)
            while True:
                dopo = [u for u in vicini[v] if u is not prima and u not in fatti]
                if not dopo: break
                prima, v = v, dopo[0]; fatti.add(v); linea.append(v)
            if len(linea) > 2 and v0 in vicini[linea[-1]]: linea.append(v0)       # curva chiusa
            pts = [(u.co.x, u.co.y) for u in linea]
            lun = sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
            if lun > 0.06: curve.append((k, L, pts, lun))
    tot = sum(c[3] for c in curve)
    passo = tot / PUNTI
    print('%d livelli ogni %d m, %d curve, lunghezza totale %.1f, un punto ogni %.4f' % (len(livelli), EQUI, len(curve), tot, passo))

    punti = []
    for k, L, pts, lun in curve:                                        # punti a distanza costante lungo ogni curva
        resto = (lun % passo) / 2
        d0, s = resto, 0.0
        for i in range(len(pts) - 1):
            a, b = pts[i], pts[i + 1]; seg = math.dist(a, b)
            while d0 <= s + seg:
                t = (d0 - s) / seg if seg else 0
                x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
                punti.append((x, (L - hmin) / (hmax - hmin), -y, k / max(1, len(livelli) - 1)))
                d0 += passo
            s += seg
    hc = float(q[H // 2, W // 2])
    out = bytearray(b'PUNT' + struct.pack('<IIf', 1, len(punti), (hc - hmin) / (hmax - hmin)))
    for p in punti: out += struct.pack('<4f', *p)
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'modelli', 'colline.bin')
    open(f, 'wb').write(out)
    print('colline.bin: %d punti, studio a %.0f m, %d byte' % (len(punti), hc, len(out)))

main()
