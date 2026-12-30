"""Blender Cycles same-camera diagnostics. These are not CS2 materials or gameplay captures."""
from pathlib import Path
import json,sys,math
import numpy as np
import bpy
from mathutils import Vector

def setup(size):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.samples=12
    scene.cycles.seed=192
    scene.cycles.max_bounces=0
    scene.cycles.use_denoising=False
    scene.cycles.use_adaptive_sampling=False
    scene.cycles.transparent_max_bounces=0
    scene.render.resolution_x=size
    scene.render.resolution_y=int(size*.8)
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGB'
    scene.world=bpy.data.worlds.new('Sky')
    scene.world.use_nodes=True
    bg=scene.world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value=(.83,.89,.98,1)
    bg.inputs['Strength'].default_value=.9
    return scene

def material(folder,role,base,level,normal=True):
    mat=bpy.data.materials.new('Inspection '+role)
    mat.use_nodes=True
    tree=mat.node_tree
    bs=tree.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value=.82
    if role=='':
        stem=base if level<2 else base+'_LOD2'
        for name in (('BaseColor','Normal') if normal else ('BaseColor',)):
            wanted=base+['','_LOD1','_LOD2'][level]+'_'+name+'.png'
            shared=json.loads((folder/'settings.json').read_text()).get('sharedAssets',{})
            path=folder/shared.get(wanted,wanted)
            if level==1 and not path.is_file() and wanted not in shared:path=folder/(stem+'_'+name+'.png')
            assert path.exists(),path
            node=tree.nodes.new('ShaderNodeTexImage')
            node.image=bpy.data.images.load(str(path),check_existing=False)
            if name=='Normal':
                node.image.colorspace_settings.name='Non-Color'
                nm=tree.nodes.new('ShaderNodeNormalMap')
                tree.links.new(node.outputs[0],nm.inputs[1])
                tree.links.new(nm.outputs[0],bs.inputs['Normal'])
            else:
                tree.links.new(node.outputs[0],bs.inputs['Base Color'])
                if base.startswith(('BakerDining','NA_AveryHall','NA_FranklinField','IdaNoyesHall','NA_StPaulsChapel','NA_QuadMemorialTowerTrial','MitchellTower','ReynoldsClubhouse','MandelHall','HutchinsonCommons','BondSwiftCloister','BartlettHall','BlaineHall','NeubauerCollegium','CobbLectureHall','NA_Quad')) and level==2:
                    bpy.context.scene.cycles.transparent_max_bounces=8
                    cutoff=tree.nodes.new('ShaderNodeMath')
                    cutoff.operation='GREATER_THAN'
                    cutoff.inputs[1].default_value=.5
                    tree.links.new(node.outputs['Alpha'],cutoff.inputs[0])
                    tree.links.new(cutoff.outputs[0],bs.inputs['Alpha'])
    else:
        # Opaque tints distinguish unbound special shader surfaces.
        bs.inputs['Base Color'].default_value={'_Gra':(.17,.26,.08,1),'_Gls':(.09,.21,.29,1),
            '_Win':(.065,.123,.18,1),'_Wat':(.08,.2,.25,1)}.get(role,(.2,.21,.24,1))
    return mat

def load(folder,base,level,normal,exclude):
    stem=base+('','_LOD1','_LOD2')[level]
    files=sorted(folder.glob(stem+'*.fbx'))
    objs=[]
    for p in files:
        role=p.stem[len(stem):]
        if 'LOD' in role or role in exclude:continue
        bpy.ops.object.select_all(action='DESELECT')
        assert 'FINISHED' in bpy.ops.import_scene.fbx(filepath=str(p),use_image_search=False)
        mat=material(folder,role,base,level,normal)
        for obj in bpy.context.selected_objects:
            if obj.type=='MESH':
                obj.data.materials.clear()
                obj.data.materials.append(mat)
                objs.append(obj)
    assert objs
    return objs

def render(folder,base,level,dest,cfg):
    scene=setup(cfg.get('size',640))
    objs=load(folder,base,level,cfg.get('normal',True),cfg.get('exclude',[]))
    for other,offset in cfg.get('neighbours',{}).items():
        other_level=(level+offset)%3
        objs+=load(folder.parent/other,other,other_level,cfg.get('normal',True),cfg.get('exclude',[]))
    eye=Vector(cfg.get('eye',(.52,-1,.55))).normalized()
    rot=(-eye).to_track_quat('-Z','Y')
    if 'center' in cfg:
        center=Vector(cfg['center'])
        scale=cfg['scale']
    else:
        bbox=np.array([[*(rot.inverted() @ (o.matrix_world @ Vector(v))),] for o in objs for v in o.bound_box])
        center=rot @ Vector((bbox.max(0)+bbox.min(0))*.5)
        scale=max(np.ptp(bbox,axis=0)[:2]*[1,1.25])*1.04
    bpy.ops.object.light_add(type='SUN')
    sun=bpy.context.object
    sun.rotation_euler=(-Vector(cfg.get('sun',(eye.x-.63*eye.y,eye.y+.63*eye.x,1.12)))).to_track_quat('-Z','Y').to_euler()
    sun.data.energy=4.15
    sun.data.angle=.045
    bpy.ops.object.camera_add(location=center+eye*(scale+220))
    camera=bpy.context.object
    camera.rotation_euler=rot.to_euler()
    camera.data.type='ORTHO'
    camera.data.ortho_scale=scale
    camera.data.clip_end=2000
    scene.camera=camera
    scene.render.filepath=str(dest)
    dest.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.render.render(write_still=True)
    return dict(center=list(center),scale=float(scale))

def main(before,after,index,views,out):
    rows=json.loads(index.read_text());jobs=json.loads(views.read_text())
    for k,config in jobs.items():
        if k not in rows:continue
        for tag,cfg in config.items():
            dest=out/k/tag
            for variant in cfg['frames']:
                level=int(variant[-1])
                folder=(before if variant.startswith('old') else after)/k
                p=dest/(variant+'.png')
                camera=dest/'camera.json'
                if camera.exists():cfg.update(json.loads(camera.read_text()))
                if p.exists() and camera.exists():continue
                stem=cfg.get('prior',rows[k]['base']) if variant.startswith('old') else rows[k]['base']
                framing=render(folder,stem,level,p,cfg)
                if not camera.exists():camera.write_text(json.dumps(framing,indent=1)+'\n')
                print('DONE',k,tag,variant,flush=True)
if __name__=='__main__':main(*[Path(a).resolve() for a in sys.argv[sys.argv.index('--')+1:]])
