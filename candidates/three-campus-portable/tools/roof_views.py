"""Three identical-camera geometry checks, using actual FBX and BaseColor."""
from pathlib import Path
import bpy, sys
from mathutils import Vector
def view(folder,lod,target):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.samples=24
    scene.cycles.max_bounces=2
    scene.cycles.use_denoising=False
    scene.render.resolution_x=700
    scene.render.resolution_y=560
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.world=bpy.data.worlds.new('Day')
    scene.world.use_nodes=True
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(0.75,0.83,1,1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=0.7
    for suffix in ('','_Gra','_Win'):
        stem='BakerDining'+lod
        bpy.ops.import_scene.fbx(filepath=str(folder/(stem+suffix+'.fbx')),use_image_search=False)
        mat=bpy.data.materials.new('Check')
        mat.use_nodes=True
        tree=mat.node_tree
        bs=tree.nodes.get('Principled BSDF')
        bs.inputs['Roughness'].default_value=0.82
        if not suffix:
            tx=tree.nodes.new('ShaderNodeTexImage')
            tx.image=bpy.data.images.load(str(folder/(stem.replace('_LOD1','')+'_BaseColor.png')))
            tree.links.new(tx.outputs['Color'],bs.inputs['Base Color'])
        else:
            bs.inputs['Base Color'].default_value=(0.17,0.255,0.08,1) if suffix=='_Gra' else (.08,.14,.18,1)
        for obj in bpy.context.selected_objects:
            if obj.type=='MESH':
                obj.data.materials.clear()
                obj.data.materials.append(mat)
    bpy.ops.object.light_add(type='SUN',location=(15,-4,12))
    sun=bpy.context.object
    sun.rotation_euler=Vector((-1.7,0.45,-1)).to_track_quat('-Z','Y').to_euler()
    sun.data.energy=4.5
    sun.data.angle=.055
    center=Vector((-19.5,-.5,5.9))
    bpy.ops.object.camera_add(location=center+Vector((6,-24,19)))
    camera=bpy.context.object
    camera.rotation_euler=(center-camera.location).to_track_quat('-Z','Y').to_euler()
    camera.data.type='ORTHO'
    camera.data.ortho_scale=18
    scene.camera=camera
    scene.render.filepath=str(target)
    bpy.ops.render.render(write_still=True)
if __name__=='__main__':
    old,new,output=[Path(s).resolve() for s in sys.argv[sys.argv.index('--')+1:]]
    for folder,lod,label in [(old,'_LOD1','mid'),(old,'_LOD2','old'),(new,'_LOD2','corrected')]:
        view(folder,lod,output/(label+'.png'))
