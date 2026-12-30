"""Cycles diagnostic for both FBX deliveries under the verified assembly matrices."""
import sys,json,hashlib
from pathlib import Path as P
from mathutils import Matrix
import bpy
here=P(__file__).resolve().parent
tools,before,after,residence,placement,index,cameras,out,*blend=[P(x).resolve()for x in sys.argv[sys.argv.index('--')+1:]]
sys.path.insert(0,str(tools))
import baker_view as proof
expected=json.loads(placement.read_text())
assert hashlib.sha256(placement.read_bytes()).hexdigest()=='ed389deeafe1a9b5ca2e1c1d81ee476ae3adb58103f72feeb6f7f59418d2cea3'
if blend:
    f,=blend
    # This is the output of the 20261120 assembly recipe, not its material-patched input.
    assert hashlib.sha256(f.read_bytes()).hexdigest()=='9ee8604ed54bf7d3229625754e734d1f74a76f9be251974ea3ff8ec5413c86a6'
    bpy.ops.wm.open_mainfile(filepath=str(f),load_ui=False)
    for stem,mat in expected.items():
        for lod in ('','_LOD1','_LOD2'):
            obj=bpy.data.objects[stem+lod]
            assert obj.type=='MESH' and [list(r) for r in obj.matrix_world]==mat,stem+lod
    print('Replayed assembly matches the six placement matrices',flush=True)
original=proof.load
def combined(folder,base,tier,normal,exclude):
    assert base=='BakerDining'
    group=[]
    for name,loc in ((base,folder),('CampusNorthResidential',residence/'Chicago'/'CampusNorthResidential')):
        meshes=original(loc,name,tier,normal,exclude)
        for m in meshes:m.matrix_world=Matrix(expected[name])@m.matrix_world
        group.extend(meshes)
    return group
proof.load=combined
proof.main(before,after,index,cameras,out)
