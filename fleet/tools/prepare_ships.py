"""Turn the downloaded CC BY longships into web-ready files.

blender -b -P prepare_ships.py -- <folder with NN.glb> <output folder>
Every ship ends up in metres, bow toward +Z (three.js space), waterline at y=0,
as two meshes: "body" and "sail". Also writes hulls.json: half-widths at the waterline.
"""
import bpy, sys, json, math
from mathutils import Vector, Matrix
src, out = sys.argv[sys.argv.index('--') + 1:][:2]
# file, hull length in metres, bow direction, draft in metres, sail material, hull material, texture size
SHIPS = {
    'drakkar': ('04', 27.0, (-1, 0), 0.95, 'sail', 'ldhull', 1024),
    'longship': ('05', 21.0, (0, 1), 0.85, 'Sail', 'Longship', 2048),
    'karve': ('02', 17.0, (0, -1), 0.75, None, 'map_ShipV_001', 1024),
    'faering': ('01', 11.5, (0, -1), 0.50, 'Sail_Full', 'Ship_Oak_Aged', 1024),
}
hulls = {}
for name, (f, length, bow, draft, sailm, hullm, tex) in SHIPS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f'{src}/{f}.glb')
    sc = bpy.context.scene
    ms = [o for o in sc.objects if o.type == 'MESH']
    for o in ms:
        mw = o.matrix_world.copy(); o.parent = None
        o.data = o.data.copy(); o.data.transform(mw); o.matrix_world = Matrix()
        if mw.determinant() < 0: o.data.flip_normals()
    for o in list(sc.objects):
        if o.type != 'MESH': bpy.data.objects.remove(o)
    rot = Matrix.Rotation(math.atan2(-1, 0) - math.atan2(bow[1], bow[0]), 4, 'Z')  # bow to -Y = three +Z
    for o in ms: o.data.transform(rot)
    isship = lambda o: any(m and m.name.startswith(hullm) for m in o.data.materials)
    hv = [v.co for o in ms if isship(o) for v in o.data.vertices]
    y0, y1 = min(v.y for v in hv), max(v.y for v in hv)
    s = length / (y1 - y0)
    cx = (min(v.x for v in hv) + max(v.x for v in hv)) / 2
    mid = [v.z for v in hv if abs(v.y - (y0 + y1) / 2) < (y1 - y0) * .12 and abs(v.x - cx) < (y1 - y0) * .05]
    keel = min(mid)
    T = Matrix.Scale(s, 4) @ Matrix.Translation((-cx, -(y0 + y1) / 2, -keel - draft / s))
    for o in ms: o.data.transform(T)
    # half-width of the hull near the waterline, 24 slices stern to bow
    tri = [o for o in ms if isship(o)]
    N = 24; prof = [0.0] * N
    for o in tri:
        for e in o.data.edges:
            a, b = (o.data.vertices[i].co for i in e.vertices)
            lvl = 0.15
            if (a.z - lvl) * (b.z - lvl) < 0:
                p = a.lerp(b, (lvl - a.z) / (b.z - a.z))
                if abs(p.x) > length * .13: continue
                i = int((-p.y / length + .5) * N)
                if 0 <= i < N: prof[i] = max(prof[i], abs(p.x))
    hulls[name] = {'length': length, 'half': [round(p, 3) for p in prof]}
    sail = [o for o in ms if sailm and any(m and m.name.startswith(sailm) for m in o.data.materials)]
    body = [o for o in ms if o not in sail]
    for lab, grp in (('body', body), ('sail', sail)):
        if not grp: continue
        bpy.ops.object.select_all(action='DESELECT')
        for o in grp: o.select_set(True)
        bpy.context.view_layer.objects.active = grp[0]
        if len(grp) > 1: bpy.ops.object.join()
        grp[0].name = grp[0].data.name = lab
    for im in bpy.data.images:
        if im.size[0] > tex: im.scale(tex, max(1, int(im.size[1] * tex / im.size[0])))
    bpy.ops.export_scene.gltf(filepath=f'{out}/{name}.glb', export_format='GLB', export_image_format='WEBP',
                              export_image_quality=82, export_animations=False)
    sc.render.engine = 'BLENDER_EEVEE'; sc.eevee.taa_render_samples = 8
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (.6, .7, .8, 1)
    bpy.ops.mesh.primitive_plane_add(size=length * 1.6); wp = bpy.context.object
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = length * 1.25; cam.location = (60, 0, length * .3); cam.rotation_euler = (math.pi / 2, 0, math.pi / 2)
    sc.render.resolution_x, sc.render.resolution_y = 700, 560
    sc.render.filepath = f'{src}/../side_{name}.png'; bpy.ops.render.render(write_still=True)
    print('OK', name, hulls[name], [m.name for m in bpy.data.materials])
json.dump(hulls, open(f'{out}/hulls.json', 'w'))
