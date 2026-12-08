# Rain Ink — la goccia d'acqua sul vetro dello sfondo del portfolio (dalla 6.61, js/pioggia-vetro.js).
# Una goccia appoggiata su una lastra: base quasi tonda, un po' più piena in basso (l'acqua scende), cupola
# bassa come una lente (calotta sferica). Raggio 1 alla base, la cupola guarda +Z.
# Qui gli assi restano quelli di Blender perché la goccia vive «sullo schermo»: X a destra, Y in alto, Z verso chi guarda.
# Uso:  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/blender/goccia-vetro.py
# Scrive modelli/goccia-vetro.bin; stesso formato delle lastre (vedi lastra.py), una parte sola.
import bpy, bmesh, math, os, struct

ANELLI, SPICCHI = 14, 40
H = 0.42                           # altezza della cupola (base = 1)
R = (1 + H * H) / (2 * H)          # raggio della sfera da cui si taglia la calotta
PANCIA = 0.16                      # quanto la goccia si allunga in basso

def forma(rho, a):
    x, y = rho * math.cos(a), rho * math.sin(a)
    if y < 0: y *= 1 + PANCIA * (-y) ** 0.8            # più piena sotto
    z = math.sqrt(max(0.0, R * R - rho * rho)) - (R - H)
    return (x, y, max(0.0, z))

def main():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    bm = bmesh.new()
    centro = bm.verts.new(forma(0, 0))
    anelli = []
    for i in range(1, ANELLI + 1):
        rho = math.sin(i / ANELLI * math.pi / 2)        # anelli più fitti sul bordo, dove la curva cambia di più
        anelli.append([bm.verts.new(forma(rho, j / SPICCHI * 2 * math.pi)) for j in range(SPICCHI)])
    for j in range(SPICCHI):
        bm.faces.new((centro, anelli[0][j], anelli[0][(j + 1) % SPICCHI]))
    for i in range(ANELLI - 1):
        a, b = anelli[i], anelli[i + 1]
        for j in range(SPICCHI):
            k = (j + 1) % SPICCHI
            bm.faces.new((a[j], b[j], b[k], a[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0: f.normal_flip()
    me = bpy.data.meshes.new('goccia-vetro'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('goccia-vetro', me); bpy.context.scene.collection.objects.link(ob)
    ob.modifiers.new('triangoli', 'TRIANGULATE')
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier='triangoli')
    for p in ob.data.polygons: p.use_smooth = True

    me = ob.data; nor = me.corner_normals
    chiave, pos, nn, idx = {}, [], [], []
    for tri in me.polygons:
        for li in tri.loop_indices:
            p = me.vertices[me.loops[li].vertex_index].co; n = nor[li].vector
            k = (round(p.x, 6), round(p.y, 6), round(p.z, 6))
            if k not in chiave: chiave[k] = len(pos); pos.append((p.x, p.y, p.z)); nn.append((n.x, n.y, n.z))
            idx.append(chiave[k])
    out = bytearray(b'LAST' + struct.pack('<II', 1, 1) + struct.pack('<II', len(pos), len(idx)))
    for a in pos: out += struct.pack('<3f', *a)
    for a in nn: out += struct.pack('<3f', *a)
    for a in pos: out += struct.pack('<2f', a[0] * .5 + .5, a[1] * .5 + .5)
    out += struct.pack('<%dH' % len(idx), *idx)
    while len(out) % 4: out += b'\0'
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'modelli', 'goccia-vetro.bin')
    open(p, 'wb').write(out); print('goccia-vetro: %d vertici, %d triangoli, %d byte' % (len(pos), len(idx) // 3, len(out)))

main()
