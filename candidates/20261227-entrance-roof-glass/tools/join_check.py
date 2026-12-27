"""Reopen the two deliveries in the archived placement, without altering any Blender file."""
from pathlib import Path
import json,sys,hashlib,numpy as np,bpy
from mathutils import Vector
def digest(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def main(assembly,baker,house,out):
    required='9ee8604ed54bf7d3229625754e734d1f74a76f9be251974ea3ff8ec5413c86a6'
    assert digest(assembly)==required
    bpy.ops.wm.open_mainfile(filepath=str(assembly.resolve()),load_ui=False)
    names=['BakerDining','CampusNorthResidential']
    placement={name:bpy.data.objects[name].matrix_world.copy() for name in names}
    meta=dict(archive_sha256=required,placement={n:[list(v) for v in M] for n,M in placement.items()},fbx={})
    out.mkdir(parents=True,exist_ok=False)
    for suffix in ['','_LOD1','_LOD2']:
        for name in names:
            o=bpy.data.objects[name+suffix]
            assert np.allclose(np.asarray(o.matrix_world),np.asarray(placement[name]))
            o.data.calc_loop_triangles()
            p=np.array([o.matrix_world@v.co for v in o.data.vertices])
            t=np.array([v.vertices for v in o.data.loop_triangles])
            np.savez(out/(name+suffix+'-archive.npz'),p=p,t=t)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for folder,name in zip([baker,house],names):
        for f in sorted(folder.glob('*.fbx')):
            bpy.ops.object.select_all(action='DESELECT')
            assert 'FINISHED' in bpy.ops.import_scene.fbx(filepath=str(f.resolve()),use_image_search=False)
            o,=[a for a in bpy.context.selected_objects if a.type=='MESH']
            o.matrix_world=placement[name]@o.matrix_world
            bpy.context.view_layer.update()
            o.data.calc_loop_triangles()
            p=np.array([o.matrix_world@v.co for v in o.data.vertices])
            t=np.array([v.vertices for v in o.data.loop_triangles])
            np.savez(out/(f.stem+'.npz'),p=p,t=t)
            meta['fbx'][f.name]=dict(sha256=digest(f),triangles=len(t))
            print(f.name,len(t),flush=True)
    (out/'matrices.json').write_text(json.dumps(meta,indent=1)+'\n')
if __name__=='__main__':main(*map(Path,sys.argv[sys.argv.index('--')+1:]))
