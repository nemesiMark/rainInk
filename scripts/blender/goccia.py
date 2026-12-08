# Rain Ink — la goccia d'inchiostro dello sfondo della home (dalla 6.39, js/gocce.js).
# Ha la forma della goccia del logo (images/comune/favicon.svg): punta in alto fatta con la stessa curva di Bézier,
# pancia rotonda in basso. Il profilo viene fatto girare attorno all'asse con il modificatore Screw di Blender.
# Uso:  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/blender/goccia.py
# Scrive modelli/goccia.bin: stesso formato delle lastre (vedi lastra.py), due parti:
#   0 = goccia per il computer (più spicchi), 1 = goccia leggera per il telefono.
# Misure: la pancia è larga 1 (raggio 0,5) e ha il centro nell'origine; la punta arriva a y = 1,045.
# Asse Y in alto come in Three.js.
import bpy, math, os, struct

# goccia del logo, in unità dell'SVG (y verso il basso): punta (0,-34), curva (8,-20) (22,-4) fino a (22,12),
# poi mezzo cerchio di raggio 22 con centro (0,12)
P0, P1, P2, P3 = (0, -34), (8, -20), (22, -4), (22, 12)
CY, RR = 12, 22

def profilo(n_curva, n_pancia):
    pts = []
    for i in range(n_curva + 1):                       # dalla punta alla pancia
        t = i / n_curva; u = 1 - t
        x = u**3 * P0[0] + 3 * u * u * t * P1[0] + 3 * u * t * t * P2[0] + t**3 * P3[0]
        y = u**3 * P0[1] + 3 * u * u * t * P1[1] + 3 * u * t * t * P2[1] + t**3 * P3[1]
        pts.append((x, y))
    for i in range(1, n_pancia + 1):                   # mezzo cerchio fino al fondo
        a = math.radians(90 * i / n_pancia)
        pts.append((RR * math.cos(a), CY + RR * math.sin(a)))
    # da SVG a Blender: r = x, z in alto = -(y - centro della pancia); misura: pancia larga 1
    return [(x / (2 * RR), -(y - CY) / (2 * RR)) for x, y in pts]

def goccia(nome, n_curva, n_pancia, spicchi):
    pts = profilo(n_curva, n_pancia)
    pts[0] = (0.0, pts[0][1]); pts[-1] = (0.0, pts[-1][1])   # punta e fondo esattamente sull'asse
    me = bpy.data.meshes.new(nome)
    me.from_pydata([(r, 0.0, z) for r, z in pts], [(i, i + 1) for i in range(len(pts) - 1)], [])
    ob = bpy.data.objects.new(nome, me); bpy.context.scene.collection.objects.link(ob)
    sc = ob.modifiers.new('giro', 'SCREW')
    sc.axis = 'Z'; sc.angle = 2 * math.pi; sc.steps = spicchi; sc.render_steps = spicchi
    sc.use_merge_vertices = True; sc.merge_threshold = 1e-5
    sc.use_normal_calculate = True; sc.use_smooth_shade = True
    ob.modifiers.new('triangoli', 'TRIANGULATE')
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.scene.objects: o.select_set(o == ob)
    bpy.ops.object.modifier_apply(modifier='giro'); bpy.ops.object.modifier_apply(modifier='triangoli')
    if hasattr(ob.data, 'shade_smooth'): ob.data.shade_smooth()
    else:
        for p in ob.data.polygons: p.use_smooth = True
    return ob

def dati(ob):
    me = ob.data; nor = me.corner_normals
    chiave, pos, nn, idx = {}, [], [], []
    for tri in me.polygons:
        assert len(tri.loop_indices) == 3
        for li in tri.loop_indices:
            p = me.vertices[me.loops[li].vertex_index].co; n = nor[li].vector
            p3, n3 = (p.x, p.z, -p.y), (n.x, n.z, -n.y)          # da Z in alto (Blender) a Y in alto (Three.js)
            k = tuple(round(c, 6) for c in p3) + tuple(round(c, 4) for c in n3)
            if k not in chiave: chiave[k] = len(pos); pos.append(p3); nn.append(n3)
            idx.append(chiave[k])
    # le normali devono guardare fuori: si controlla sulla pancia (punto più largo)
    i = max(range(len(pos)), key=lambda j: pos[j][0] ** 2 + pos[j][2] ** 2)
    if pos[i][0] * nn[i][0] + pos[i][2] * nn[i][2] < 0:
        nn = [(-a, -b, -c) for a, b, c in nn]
        idx = [v for t in range(0, len(idx), 3) for v in (idx[t], idx[t + 2], idx[t + 1])]
    return pos, nn, idx

def main():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    parti = [dati(goccia('goccia', 6, 5, 12)), dati(goccia('goccia-leggera', 4, 4, 10))]
    out = bytearray(b'LAST' + struct.pack('<II', 1, len(parti)))
    for pos, nn, idx in parti:
        assert len(pos) < 65536
        out += struct.pack('<II', len(pos), len(idx))
        for a in pos: out += struct.pack('<3f', *a)
        for a in nn: out += struct.pack('<3f', *a)
        for a in pos: out += struct.pack('<2f', 0.0, 0.0)
        out += struct.pack('<%dH' % len(idx), *idx)
        while len(out) % 4: out += b'\0'
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'modelli', 'goccia.bin')
    open(p, 'wb').write(out)
    for nome, (pos, nn, idx) in zip(('goccia', 'leggera'), parti):
        ys = [a[1] for a in pos]
        print('%s: %d vertici, %d triangoli, y da %.3f a %.3f' % (nome, len(pos), len(idx) // 3, min(ys), max(ys)))
    print('goccia.bin: %d byte' % len(out))

main()
