# Rain Ink — la lastra laccata delle foto della ruota «Lavori recenti» (dalla 6.31).
# Come le icone degli strumenti di Nemesi Web: lastra con angoli tondi, spessore e spigoli smussati;
# davanti, appena sopra, il riquadro della foto (con le sue coordinate UV da 0 a 1).
# Uso:  /Applications/Blender.app/Contents/MacOS/Blender -b -P scripts/blender/lastra.py
#       (aggiungendo  -- video  fa la lastra verticale 9:16 dei video: modelli/lastra-video.bin, letta da js/giostra-video.js)
# Scrive modelli/lastra.bin, letto da js/lastre3d.js.
# Misure in unità della lastra: larga 0,8 e alta 1 (4:5 come le foto), faccia davanti a z = 0, retro a z = -T.
# Formato (little endian): 'LAST', uint32 versione, uint32 parti (2: corpo, foto); per ogni parte:
#   uint32 vertici, uint32 indici, float32 posizioni[v*3], float32 normali[v*3], float32 uv[v*2], uint16 indici (allineati a 4 byte).
import bpy, bmesh, math, os, struct, sys

VIDEO = 'video' in sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else False
W, H = (0.5625, 1.0) if VIDEO else (0.8, 1.0)      # faccia (9:16 per i video, 4:5 per le foto)
R = 0.05             # raggio degli angoli
T = 0.075            # spessore
BV = 0.016           # smusso degli spigoli
B = 0.024            # cornice intorno alla foto
SEG = 18             # segmenti di ogni angolo

def contorno(w, h, r, seg):
    pts = []
    for cx, cy, a0 in ((w/2-r, h/2-r, 0), (-w/2+r, h/2-r, 90), (-w/2+r, -h/2+r, 180), (w/2-r, -h/2+r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts

def oggetto(nome, bm):
    me = bpy.data.meshes.new(nome); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(nome, me); bpy.context.scene.collection.objects.link(ob)
    return ob

def corpo():
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, 0)) for x, y in contorno(W, H, R, SEG)]
    f = bm.faces.new(vs)
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    for v in ex['geom']:
        if isinstance(v, bmesh.types.BMVert): v.co.z = -T
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = oggetto('corpo', bm)
    m = ob.modifiers.new('smusso', 'BEVEL'); m.width = BV; m.segments = 6; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(50); m.harden_normals = False
    t = ob.modifiers.new('triangoli', 'TRIANGULATE')
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier='smusso'); bpy.ops.object.modifier_apply(modifier='triangoli')
    ob.data.set_sharp_from_angle(angle=math.radians(40))
    return ob

def foto():
    bm = bmesh.new()
    pts = contorno(W - 2*B, H - 2*B, max(R - B*.7, .012), SEG)
    c = bm.verts.new((0, 0, 0.0008))
    vs = [bm.verts.new((x, y, 0.0008)) for x, y in pts]
    for i in range(len(vs)): bm.faces.new((c, vs[i], vs[(i+1) % len(vs)]))
    # niente recalc: su una superficie aperta potrebbe girarla verso il retro; il giro antiorario la fa guardare verso +Z
    return oggetto('foto', bm)

def dati(ob, uvfoto):
    me = ob.data; nor = me.corner_normals
    chiave, pos, nn, uv, idx = {}, [], [], [], []
    for tri in me.polygons:
        assert len(tri.loop_indices) == 3
        for li in tri.loop_indices:
            p = me.vertices[me.loops[li].vertex_index].co; n = nor[li].vector
            k = (round(p.x, 6), round(p.y, 6), round(p.z, 6), round(n.x, 4), round(n.y, 4), round(n.z, 4))
            if k not in chiave:
                chiave[k] = len(pos); pos.append(tuple(p)); nn.append(tuple(n))
                uv.append(((p.x + (W-2*B)/2) / (W-2*B), (p.y + (H-2*B)/2) / (H-2*B)) if uvfoto else (0.0, 0.0))
            idx.append(chiave[k])
    return pos, nn, uv, idx

def main():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    parti = [dati(corpo(), False), dati(foto(), True)]
    out = bytearray(b'LAST' + struct.pack('<II', 1, len(parti)))
    for pos, nn, uv, idx in parti:
        assert len(pos) < 65536
        out += struct.pack('<II', len(pos), len(idx))
        for a in pos: out += struct.pack('<3f', *a)
        for a in nn: out += struct.pack('<3f', *a)
        for a in uv: out += struct.pack('<2f', *a)
        out += struct.pack('<%dH' % len(idx), *idx)
        while len(out) % 4: out += b'\0'
        print('parte: %d vertici, %d triangoli' % (len(pos), len(idx) // 3))
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'modelli', 'lastra-video.bin' if VIDEO else 'lastra.bin')
    open(p, 'wb').write(out); print('scritto', os.path.normpath(p), len(out), 'byte')

main()
