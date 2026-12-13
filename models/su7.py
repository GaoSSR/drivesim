"""Scale and rig the CC BY 4.0 SU7 model by s1657270997 for the simulator."""
import bpy
from save_blend import save_blend
import bmesh
import numpy as np
from mathutils import Matrix
from pathlib import Path
from hashlib import sha256

root=Path(__file__).resolve().parent
path=root/'source/su7.glb'
assert sha256(path.read_bytes()).hexdigest()=='086634cf44101edc3e605f4288ac1eaee1d4fdbd0878dc40f79c10f9f54a73ee'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(path))
scene=bpy.context.scene
meshes=[o for o in scene.objects if o.type=='MESH']
wheels=next(o for o in meshes if o.active_material.name.startswith('M_Wheel_ALL'))
for o in meshes:
    mat=o.matrix_world.copy()
    o.parent=None
    o.data.transform(mat)
    o.matrix_world=Matrix.Identity(4)
for obj in list(scene.objects):
    if obj.type!='MESH':
        bpy.data.objects.remove(obj,do_unlink=True)

def vertices(o):
    a=np.empty(len(o.data.vertices)*3,dtype='f')
    o.data.vertices.foreach_get('co',a)
    return a.reshape(-1,3)

def set_positions(o,a):
    o.data.vertices.foreach_set('co',np.ascontiguousarray(a,dtype='f').ravel())
    o.data.update()

body=[o for o in meshes if o is not wheels]
p=np.vstack([vertices(o) for o in body])
tyres=vertices(wheels)
base=tyres[:,2].min()
vertical=1.440/(p[:,2].max()-base)
shell=vertices(bpy.data.objects['Object_18'])
width=1.963/np.ptp(shell[:,1])
# The mesh is asymmetric around X=0. Anchor both axles and both bumper extremities.
axle_points=[p[:,0].min(),-1.473,1.57,p[:,0].max()]
desired=[-2.4985,-1.45,1.55,2.4985]
for o in body:
    raw=vertices(o)
    x,y,z=raw.T
    set_positions(o,np.column_stack((-y*width,np.interp(x,axle_points,desired),(z-base)*vertical)))
    o.data.validate()
    o.name=o.active_material.name+'_'+o.name

def separate_caliper(wheel,side,front):
    # Connect split UV seams virtually. Keep the original mesh's shading and UVs.
    bm=bmesh.new()
    bm.from_mesh(wheel.data)
    weld=bmesh.ops.find_doubles(bm,verts=list(bm.verts),dist=.00003)['targetmap']
    neighbors={v:set() for v in bm.verts}
    for a,b in list(weld.items())+[tuple(e.verts) for e in bm.edges]:
        neighbors[a].add(b)
        neighbors[b].add(a)
    fixed=set()
    for v in bm.verts:
        if v.tag: continue
        group=set()
        todo=[v]
        while todo:
            p=todo.pop()
            if p.tag: continue
            p.tag=True
            group.add(p)
            todo.extend(neighbors[p])
        # Only the caliper and its insert sit entirely off-axis behind the spokes.
        if all(abs(p.co.x)<.04 and side*p.co.y>.09 for p in group):
            fixed.update(p.index for p in group)
    assert fixed and len(fixed)<len(bm.verts)/8
    caliper=wheel.copy()
    caliper.data=wheel.data.copy()
    scene.collection.objects.link(caliper)
    caliper.name='Caliper'+wheel.name[-2:]
    bmesh.ops.delete(bm,geom=[p for p in bm.verts if p.index in fixed],context='VERTS')
    bm.to_mesh(wheel.data)
    bm.clear()
    bm.from_mesh(caliper.data)
    bmesh.ops.delete(bm,geom=[p for p in bm.verts if p.index not in fixed],context='VERTS')
    bm.to_mesh(caliper.data)
    bm.free()
    # Both sides of each axle need to face the same way.
    if (side>0)==front:
        caliper.data.transform(Matrix.Diagonal((1,-1,1,1)))
        caliper.data.flip_normals()

# One UV-mapped mesh in the source holds all four wheels. Preserve its loops and textures.
for longitudinal in [-1,1]:
    for side in [-1,1]:
        obj=wheels.copy()
        obj.data=wheels.data.copy()
        scene.collection.objects.link(obj)
        obj.name='Wheel'+('F' if longitudinal>0 else 'R')+('R' if side>0 else 'L')
        bm=bmesh.new()
        bm.from_mesh(obj.data)
        remove=[v for v in bm.verts if v.co.x*longitudinal<=0 or v.co.y*side>=0]
        bmesh.ops.delete(bm,geom=remove,context='VERTS')
        bm.to_mesh(obj.data)
        bm.free()
        a=vertices(obj)
        x,y,z=(a-(a.max(0)+a.min(0))*.5).T
        radius=np.ptp(z)*vertical*.5
        set_positions(obj,np.column_stack((-y*width,x*vertical,z*vertical)))
        obj.location=(side*.817,1.55 if longitudinal>0 else -1.45,radius)
        separate_caliper(obj,side,longitudinal>0)
        print(obj.name,'hub',list(obj.location),'radius',radius)
bpy.data.objects.remove(wheels,do_unlink=True)

# Separate complete islands of the rim, spokes, hub and switches. The column
# and dashboard share their material but must stay fixed as the wheel turns.
dash=next(o for o in body if o.active_material.name=='interior1.001')
bm=bmesh.new()
bm.from_mesh(dash.data)
links={v:set() for v in bm.verts}
for a,b in list(bmesh.ops.find_doubles(bm,verts=list(bm.verts),dist=.00003)['targetmap'].items())+[tuple(e.verts) for e in bm.edges]:
    links[a].add(b)
    links[b].add(a)
rotating=set()
while links:
    todo={next(iter(links))}
    island=set()
    while todo:
        v=todo.pop()
        if v not in island:
            island.add(v)
            todo.update(links.pop(v)-island)
    if all(-.60<v.co.x<-.19 and .30<v.co.y<.525 and v.co.z>.60 for v in island):
        rotating.update(v.index for v in island)
assert rotating
rim=dash.copy()
rim.data=dash.data.copy()
scene.collection.objects.link(rim)
rim.name='Steering'
bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index in rotating],context='VERTS')
bm.to_mesh(dash.data)
bm.clear()
bm.from_mesh(rim.data)
bmesh.ops.delete(bm,geom=[v for v in bm.verts if v.index not in rotating],context='VERTS')
bm.to_mesh(rim.data)
bm.free()
rim.location=(-.398,.409,.896)
set_positions(rim,vertices(rim)-np.array(rim.location))
print('Steering geometry',len(rotating),vertices(rim).min(0),vertices(rim).max(0))

def srgb(rgb):
    return tuple((v/255/12.92 if v<=10 else ((v/255+.055)/1.055)**2.4) for v in rgb)+(1,)

silver=srgb((190,199,210))
for mat in bpy.data.materials:
    if mat.name=='Car_body':
        mat.diffuse_color=silver
        bsdf=mat.node_tree.nodes.get('Principled BSDF')
        for key,val in [('Base Color',silver),('Metallic',.65),('Roughness',.2),
                        ('Coat Weight',1.),('Coat Roughness',.11)]:
            socket=bsdf.inputs[key]
            for link in list(socket.links):
                mat.node_tree.links.remove(link)
            socket.default_value=val
    elif mat.name=='Car_window':
        bsdf=mat.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Transmission Weight'].default_value=0
        bsdf.inputs['Base Color'].default_value=srgb((16,27,40))
        bsdf.inputs['Roughness'].default_value=.12
        bsdf.inputs['Metallic'].default_value=.45
        bsdf.inputs['Alpha'].default_value=.75

scene['credit']='SU7 by s1657270997, CC BY 4.0, https://sketchfab.com/3d-models/su7-7296a91633d74c6eb113010e2ed75eda'
scene['changes']='Axis conversion, dimensional calibration, steering wheel, road wheels and caliper separation, paint and glass adjustments'
scene['license']='https://creativecommons.org/licenses/by/4.0/'
bpy.ops.object.select_all(action='DESELECT')
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_distance=7
        area.spaces.active.shading.color_type='MATERIAL'
bpy.ops.file.pack_all()
save_blend(root/'su7.blend')
bpy.ops.export_scene.gltf(filepath=str(root.parent/'public/models/su7.glb'),export_format='GLB',
    export_extras=True,export_yup=True,export_image_format='AUTO',export_keep_originals=False)
