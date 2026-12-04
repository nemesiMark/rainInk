# Rain Ink — il cubetto «pixel» dello sfondo a onda di prova-onda.html (pagina di prova, dalla 6.35).
# Una colonnina a base quadrata con gli spigoli smussati: la faccia di sopra è a quota 0, il corpo scende fino a -A,
# così nel browser basta spostarla in alto o in basso per farla «alzare» senza deformare gli smussi.
# Uso:  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/blender/cubetto.py
# Scrive modelli/cubetto.bin, letto da prova-onda.html; stesso formato delle lastre (vedi lastra.py), una parte sola,
# già con l'asse Y in alto come in Three.js.
import bpy, bmesh, math, os, struct

L = 0.86     # lato (la griglia ha passo 1: resta una fessura tra un cubetto e l'altro)
A = 2.4      # altezza della colonnina, quasi tutta nascosta sotto le altre
BV = 0.07    # smusso degli spigoli

def main():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co.x *= L; v.co.y *= L; v.co.z = 0.0 if v.co.z > 0 else -A
    me = bpy.data.meshes.new('cubetto'); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new('cubetto', me); bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new('smusso', 'BEVEL'); m.width = BV; m.segments = 4; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(50)
    ob.modifiers.new('triangoli', 'TRIANGULATE')
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier='smusso'); bpy.ops.object.modifier_apply(modifier='triangoli')
    ob.data.set_sharp_from_angle(angle=math.radians(40))

    me = ob.data; nor = me.corner_normals
    chiave, pos, nn, idx = {}, [], [], []
    for tri in me.polygons:
        for li in tri.loop_indices:
            p = me.vertices[me.loops[li].vertex_index].co; n = nor[li].vector
            p3, n3 = (p.x, p.z, -p.y), (n.x, n.z, -n.y)          # da Z in alto (Blender) a Y in alto (Three.js)
            k = tuple(round(c, 6) for c in p3) + tuple(round(c, 4) for c in n3)
            if k not in chiave: chiave[k] = len(pos); pos.append(p3); nn.append(n3)
            idx.append(chiave[k])
    out = bytearray(b'LAST' + struct.pack('<II', 1, 1) + struct.pack('<II', len(pos), len(idx)))
    for a in pos: out += struct.pack('<3f', *a)
    for a in nn: out += struct.pack('<3f', *a)
    for a in pos: out += struct.pack('<2f', 0.0, 0.0)
    out += struct.pack('<%dH' % len(idx), *idx)
    while len(out) % 4: out += b'\0'
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'modelli', 'cubetto.bin')
    open(p, 'wb').write(out); print('cubetto: %d vertici, %d triangoli, %d byte' % (len(pos), len(idx) // 3, len(out)))

main()
