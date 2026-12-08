# Rain Ink — le cellule di pelle dello sfondo di cura-del-tatuaggio.html (dalla 6.40, js/pelle.js).
# Una «tessera» quadrata di cellule irregolari (diagramma di Voronoi rilassato, come la grana della pelle vista
# da vicino) che si ripete senza giunte: le cellule che escono da un lato rientrano da quello opposto.
# Ogni cellula è un cuscinetto: pareti dritte, bordo di sopra smussato con il Bevel di Blender e sommità appena bombata.
# Sopra ogni cellula c'è la sua «pellicina» (una lamina sottile con la stessa forma): nel browser resta nascosta e
# compare solo nella fase in cui la pelle si sfoglia.
# Uso:  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/blender/cellule.py
# Scrive modelli/cellule.bin, stesso formato delle lastre (vedi lastra.py), due parti: 0 = cellule, 1 = pellicine.
# Al posto delle coordinate uv c'è il centro della cellula (x, z) dentro la tessera: il browser lo usa per aprire
# e chiudere i solchi, gonfiare, premere e sfogliare ogni cellula per conto suo.
# Misure: tessera di LATO × LATO, cellule larghe circa 0,75, alte ALTO; base a quota 0. Asse Y in alto come in Three.js.
import bmesh, math, os, random, struct
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

LATO = 10.0      # lato della tessera
N = 190          # cellule nella tessera
GIRI = 4         # passate di rilassamento (Lloyd): poche, perché le cellule restino un po' irregolari
ALTO = 0.30      # altezza della cellula
SOLCO = 0.03    # metà della fessura fra due cellule vicine
SMUSSO = 0.17    # smusso del bordo di sopra
BOMBA = 0.07     # quanto si alza il centro della sommità
LAMINA = 0.09    # di quanto la pellicina è più stretta della cellula
SPESSORE = 0.022 # spessore della pellicina

def circocentro(a, b, c):
    d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y))
    ux = ((a.x * a.x + a.y * a.y) * (b.y - c.y) + (b.x * b.x + b.y * b.y) * (c.y - a.y) + (c.x * c.x + c.y * c.y) * (a.y - b.y)) / d
    uy = ((a.x * a.x + a.y * a.y) * (c.x - b.x) + (b.x * b.x + b.y * b.y) * (a.x - c.x) + (c.x * c.x + c.y * c.y) * (b.x - a.x)) / d
    return Vector((ux, uy))

def voronoi(pts):
    """celle dei punti della tessera centrale, calcolate con le 8 copie intorno (la tessera si ripete)"""
    tutti = [Vector((x + dx * LATO, y + dy * LATO)) for dx in (-1, 0, 1) for dy in (-1, 0, 1) for x, y in pts]
    centro = 4 * len(pts)                                       # la copia dx = 0, dy = 0
    vc, _, fa, ov, _, _ = delaunay_2d_cdt(tutti, [], [], 0, 1e-7)
    attorno = {}
    for f in fa:
        cc = circocentro(vc[f[0]], vc[f[1]], vc[f[2]])
        for j in f:
            for o in ov[j]:
                if centro <= o < centro + len(pts): attorno.setdefault(o - centro, []).append(cc)
    celle = []
    for i, (x, y) in enumerate(pts):
        c = Vector((x, y))
        poli = sorted(attorno[i], key=lambda p: math.atan2(p.y - c.y, p.x - c.x))
        pul = []                                                # via i vertici quasi doppi (lati cortissimi)
        for p in poli:
            if not pul or (p - pul[-1]).length > 0.05: pul.append(p)
        if len(pul) > 3 and (pul[0] - pul[-1]).length <= 0.05: pul.pop()
        celle.append((c, pul))
    return celle

def baricentro(poli):
    a = cx = cy = 0.0
    for i in range(len(poli)):
        p, q = poli[i], poli[(i + 1) % len(poli)]
        k = p.x * q.y - q.x * p.y
        a += k; cx += (p.x + q.x) * k; cy += (p.y + q.y) * k
    return Vector((cx / (3 * a), cy / (3 * a)))

def rientro(poli, d):
    """il poligono (convesso, in senso antiorario) con i lati spostati verso l'interno di d"""
    righe = []
    for i in range(len(poli)):
        p, q = poli[i], poli[(i + 1) % len(poli)]
        t = (q - p).normalized(); n = Vector((-t.y, t.x))         # normale verso l'interno
        righe.append((p + n * d, t))
    out = []
    for i in range(len(righe)):
        (p1, t1), (p2, t2) = righe[i - 1], righe[i]
        den = t1.x * t2.y - t1.y * t2.x
        if abs(den) < 1e-6: out.append(p2); continue
        s = ((p2.x - p1.x) * t2.y - (p2.y - p1.y) * t2.x) / den
        out.append(p1 + t1 * s)
    return out

def prisma(bm, poli, z0, z1):
    """pareti e coperchio (senza fondo) di un prisma sul poligono; restituisce coperchio e spigoli di sopra"""
    giu = [bm.verts.new((p.x, p.y, z0)) for p in poli]
    su = [bm.verts.new((p.x, p.y, z1)) for p in poli]
    m = len(poli)
    for k in range(m):
        bm.faces.new((giu[k], giu[(k + 1) % m], su[(k + 1) % m], su[k]))
    tetto = bm.faces.new(su)
    return tetto, [e for e in tetto.edges]

def cellula(c, poli, tessera):
    """vertici, normali e triangoli di una cellula (parte 0) e della sua pellicina (parte 1)"""
    pezzi = []
    for parte in (0, 1):
        bm = bmesh.new()
        if parte == 0:
            tetto, bordi = prisma(bm, rientro(poli, SOLCO), 0.0, ALTO)
            smusso, bomba = SMUSSO, BOMBA
        else:
            tetto, bordi = prisma(bm, rientro(poli, SOLCO + LAMINA), ALTO + BOMBA * .35, ALTO + BOMBA * .35 + SPESSORE)
            smusso, bomba = SPESSORE * .45, BOMBA * .5
        bmesh.ops.bevel(bm, geom=bordi, offset=smusso, offset_type='OFFSET', segments=4 if parte == 0 else 1,
                        profile=0.5, affect='EDGES', clamp_overlap=True)
        tetto = max((f for f in bm.faces), key=lambda f: (f.normal.z > .99, f.calc_center_median().z))
        r = bmesh.ops.poke(bm, faces=[tetto])
        for v in r['verts']: v.co.z += bomba
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.normal_update(); bm.verts.index_update()
        pos, nn, idx, chiave = [], [], [], {}
        for f in bm.faces:
            for v in f.verts:
                k = v.index
                if k not in chiave:
                    chiave[k] = len(pos)
                    pos.append((v.co.x, v.co.z, -v.co.y))          # da Z in alto (Blender) a Y in alto (Three.js)
                    nn.append((v.normal.x, v.normal.z, -v.normal.y))
                idx.append(chiave[k])
        bm.free()
        pezzi.append((pos, nn, idx, (c.x, -c.y)))
    return pezzi

def main():
    random.seed(11)
    pts = [(random.uniform(0, LATO), random.uniform(0, LATO)) for _ in range(N)]
    for _ in range(GIRI):                                       # rilassamento: ogni punto va nel baricentro della sua cella
        pts = [((b.x) % LATO, (b.y) % LATO) for b in (baricentro(p) for _, p in voronoi(pts))]
    celle = voronoi(pts)
    parti = [([], [], [], []), ([], [], [], [])]
    for c, poli in celle:
        for k, (pos, nn, idx, cc) in enumerate(cellula(c, poli, LATO)):
            P, NN, I, UV = parti[k]
            base = len(P)
            P += pos; NN += nn; UV += [cc] * len(pos); I += [base + i for i in idx]
    out = bytearray(b'LAST' + struct.pack('<II', 1, len(parti)))
    for P, NN, I, UV in parti:
        assert len(P) < 65536, len(P)
        out += struct.pack('<II', len(P), len(I))
        for a in P: out += struct.pack('<3f', *a)
        for a in NN: out += struct.pack('<3f', *a)
        for a in UV: out += struct.pack('<2f', *a)
        out += struct.pack('<%dH' % len(I), *I)
        while len(out) % 4: out += b'\0'
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'modelli', 'cellule.bin')
    open(p, 'wb').write(out)
    lati = [len(p) for _, p in celle]
    print('cellule: %d, lati da %d a %d (media %.1f)' % (len(celle), min(lati), max(lati), sum(lati) / len(lati)))
    for nome, (P, NN, I, UV) in zip(('cellule', 'pellicine'), parti):
        ys = [a[1] for a in P]
        print('%s: %d vertici, %d triangoli, y da %.3f a %.3f' % (nome, len(P), len(I) // 3, min(ys), max(ys)))
    print('cellule.bin: %d byte' % len(out))

main()
