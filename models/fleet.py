"""Rebuild the fleet in metres. Blender +Y is vehicle forward, +Z up."""
from pathlib import Path
from math import sin, cos, pi, sqrt
import bpy
from save_blend import save_blend
import bmesh

root = Path(__file__).resolve().parent

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

def paint(name, rgb, metal=0, rough=.4):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.roughness = rough
    mat.metallic = metal
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    return mat

body = paint('Enamel', (.62,.67,.74), .5, .22)
glass = paint('Panorama', (.013,.028,.05), .48, .14)
rubber = paint('Rubber', (.009,.011,.016), 0, .68)
black = paint('Trim', (.023,.032,.047), .36, .23)
alloy = paint('Alloy', (.54,.61,.64), .72, .24)
red = paint('Tail', (1,.006,.009), .16, .2)
led = paint('Led', (.86,.97,1), .22, .17)
plate = paint('Plate', (.03,.15,.29), .16, .4)

def mesh(name, verts, faces, mat, smooth=False, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()
    data.update()
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    obj.parent = parent
    data.materials.append(mat)
    for f in data.polygons:
        f.use_smooth = smooth
    if bevel:
        mod = obj.modifiers.new('Radius', 'BEVEL')
        mod.width, mod.segments = bevel, 3
        mod.harden_normals = True
        obj.modifiers.new("Normals", 'WEIGHTED_NORMAL')
    return obj

def skin(name, rings, mat, smooth=True, bevel=0):
    n = len(rings[0])
    faces = [[k, k+n, k+n+1 if k%n<n-1 else k+1, k+1 if k%n<n-1 else k-n+1]
             for k in range(n*(len(rings)-1))]
    faces.extend([list(range(n)), list(range(n*(len(rings)-1),n*len(rings)))])
    mesh(name, sum(rings, []), faces, mat, smooth, bevel)

def block(name, x, y, z, w, d, h, mat, bevel=0):
    skin(name, [[(x+i*w/2, y+j*d/2, z+k*h/2)
                 for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]] for k in (-1,1)],mat,False,bevel)

def cylinder(name, x, y, z, radius, width, mat):
    skin(name, [[(x+i*width/2, y+radius*cos(a*pi/12), z+radius*sin(a*pi/12))
                 for a in range(24)] for i in [-1,1]],mat,False)

def wheel(x,y,r):
    side = 1 if x>0 else -1
    cylinder('Tire',x,y,r,r,.235,rubber)
    x += side*.119
    cylinder('Rim',x,y,r,r*.74,.012,alloy)
    cylinder('Rotor',x+side*.009,y,r,r*.65,.012,black)
    cylinder('Hub',x+side*.02,y,r,r*.23,.022,alloy)
    for i in range(6):
        a = i*pi/3
        skin('Spoke', [[(x+side*t,y+r*d*cos(a+u),r+r*d*sin(a+u))
                        for d,u in [(.18,-.28),(.71,.01),(.71,.21),(.18,.32)]]
                        for t in (.019,.038)],alloy,False)

def car(suv):
    # Body station profiles include the wheel arch clearance and shoulder crease.
    rear = .99 if suv else .92
    sections = [(-2.39,.68,rear-.09),(-2.34,.84,rear),(-2.18,.96,rear+.025),
                (-1.9,.99,rear+.05),(-1.43,1,rear+.055),(-.94,.98,1.02),
                (.4,.98,1.01),(1.02,.99,.99),(1.43,1,.96),(1.92,.96,.91),
                (2.2,.90,.85),(2.35,.78,.79),(2.4,.52,.74)]
    rings = []
    for y,w,h in sections:
        delta = abs(abs(y)-1.43)
        b = .21 if delta>.43 else .36+sqrt(.43**2-delta**2)
        line = [(0,h+.04),(.68*w,h+.03),(.91*w,h),(.98*w,h-.075),
                (w,h-.14),(.975*w,b+.04),(.92*w,b),(.74*w,.20),(0,.19)]
        rings.append([(x,y,z) for x,z in line]+[(-x,y,z) for x,z in line[-2:0:-1]])
    skin('Body',rings,body)
    roof = 1.64 if suv else 1.47
    cabin = [(-2.16 if suv else -1.94,.84,rear+.04,rear+.11),
             (-1.82 if suv else -1.6,.89,1,roof-.19),
             (-1.46 if suv else -1.08,.90,1,roof-.05),(-.84,.91,1,roof),
             (.14,.91,.99,roof),(.42,.91,.97,roof-.06),(1.1,.90,.94,1.16),
             (1.34,.85,.932,1)]
    rings=[]
    for y,w,b,h in cabin:
        line=[(0,h),(.55,h-.013),(.704,h-.05),(.75,h-.087),(w,b),(0,b-.02)]
        rings.append([(x,y,z) for x,z in line]+[(-x,y,z) for x,z in line[-2:0:-1]])
    skin('Glass',rings,glass)
    for s in [-1,1]:
        for y in [-1.43,1.43]:
            wheel(s*.87,y,.36)
        block('Sill',s*.943,0,.22,.072,1.99,.10,black,.02)
        block('Door handle',s*.99,.02,.84,.022,.23,.035,alloy,.01)
        block('Door handle',s*.99,-1.08,.84,.022,.20,.035,alloy,.01)
        block('Mirror',s*1.029,.8,1.07,.295,.20,.135,black,.063)
        block('Mirror cap',s*1.041,.83,1.095,.279,.16,.092,body,.043)
        for y,m,n in [(-.26,black,.105),(-1.2 if suv else -1,body,.075)]:
            skin('Pillar',[[(s*(x+u*.022),y+v*n/2,z) for u,v in [(-1,-1),(1,-1),(1,1),(-1,1)]]
                          for x,z in [(.912,.995),(.733,roof-.058)]],m,False)
        rail = cabin[1:6]
        skin('Roof edge',[[(s*(.711+u*.049),y,h-.057+v*.036)
                           for u,v in [(-1,1),(1,1),(1,-1),(-1,-1)]] for y,w,b,h in rail],body)
        skin('A pillar',[[(s*(x+u*.037),y,z+v*.032) for u,v in [(-1,1),(1,1),(1,-1),(-1,-1)]]
                          for x,y,z in [(.71,.36,roof-.105),(.835,1.22,.97)]],body)
        block('Headlamp',s*.586,2.343,.688,.506,.082,.077,led,.035)
        block('Tail wing',s*.847,-2.285,rear-.122,.136,.151,.137,red,.03)
        block('Reflector',s*.71,-2.356,.397,.24,.025,.045,red,.01)
    block('Tail visor',0,-2.373,rear-.13,1.615,.07,.163,black,.035)
    block('Light bar',0,-2.414,rear-.093,1.596,.03,.055,red,.014)
    block('Diffuser',0,-2.309,.284,1.622,.173,.149,black,.063)
    block('Number plate',0,-2.409,.547,.47,.023,.144,plate,.01)
    block('Intake',0,2.367,.391,1.294,.09,.169,black,.033)
    block('Deck lip',0,-2.235,rear+.055,1.577,.134,.05,body,.02)
    if suv:
        block('Spoiler',0,-1.565,roof-.037,1.474,.264,.066,body,.03)

def pickup():
    # A light dropside with the rear gate down. Load surface is 0.90 m up.
    block('Frame',0,0,.5,1.64,4.64,.32,black,.055)
    block('Cab',0,1.27,.865,1.87,2.2,.91,body,.145)
    block('Grille',0,2.35,.687,1.04,.105,.24,black,.049)
    block('Windshield',0,.998,1.473,1.845,1.64,.764,glass,.156)
    block('Cab roof',0,.988,1.83,1.846,1.64,.138,body,.063)
    block('Rear bumper',0,-2.34,.428,1.89,.16,.164,black,.025)
    block('Plate',0,-2.386,.689,.45,.024,.139,plate,.01)
    block('Deck',0,-1.137,.815,1.94,2.488,.17,alloy,.029)
    for s in [-1,1]:
        for y in [-1.534,1.445]:
            wheel(.838*s,y,.362)
        block('Pillar',.892*s,.447,1.487,.079,.102,.629,body,.012)
        block('Mirror',.977*s,1.586,1.422,.189,.197,.146,black,.05)
        block('Headlight',s*.676,2.36,.971,.311,.1,.145,led,.028)
        block('Tail lamp',s*.749,-2.35,.661,.396,.119,.156,red,.022)
        block('Side panel',s*.919,-1.13,1.067,.074,2.47,.418,body,.028)
        block('Top rail',s*.919,-1.13,1.271,.082,2.46,.05,alloy,.016)
        for y in [-2.312,-1.21,.027]:
            block('Rail post',s*.949,y,1.066,.048,.091,.439,black,.011)

def van():
    block('Chassis',0,0,.51,1.85,6.95,.33,black,.09)
    block('Box',0,-1,1.99,2.34,5.12,2.47,body,.081)
    block('Cab',0,2.542,1.496,2.23,1.92,1.83,body,.19)
    block('Cab glass',0,2.778,1.945,2.252,1.52,.75,glass,.14)
    block('Roof',0,2.48,2.469,2.21,1.962,.248,body,.092)
    block('Grille',0,3.497,1.183,1.432,.045,.416,black,.02)
    for s in [-1,1]:
        for y in [2.48,-2.194]:
            wheel(s*1.028,y,.451)
        block('Hinge',s*.664,-3.587,1.943,.035,.05,2.25,alloy)
        block('Lamp',s*.894,-3.58,.831,.343,.064,.167,red,.029)
        block('Lamp',s*.865,3.487,.864,.34,.06,.141,led,.022)
        block('Mirror',s*1.246,3.057,1.854,.20,.2,.381,black,.06)

for i,name in enumerate(['Cross','Sedan','Cargo','Pier','Pickup']):
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    parent = bpy.data.objects.new(name,None)
    collection.objects.link(parent)
    parent.location.x = [-4,0,4,11,-8][i]
    if i<2:
        car(i==0)
    elif i==2:
        van()
    elif name=='Pickup':
        pickup()
    else:
        bpy.ops.import_scene.gltf(filepath=str(root/'pier.glb'))
        for obj in bpy.context.selected_objects:
            if obj.parent is None:
                obj.parent = parent
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_distance=17
            area.spaces.active.shading.color_type = 'MATERIAL'

bpy.ops.object.select_all(action='DESELECT')
save_blend(root/'fleet.blend')
bpy.ops.export_scene.gltf(filepath=str(root.parent/'public/models/fleet.glb'),
    export_format='GLB', export_apply=True, export_yup=True, export_cameras=False)
