"""Retain the exact original UVs for reducible LOD2 meshes with no new triangles."""
from bake_far import *
def run(root,output,*folders):
    ix=j(root/'index.json')
    for arg in folders:
        directory,unit=arg.split(':')
        k=next(k for k in ix if k.endswith('/'+unit))
        nm=ix[k]['base']+'_LOD2.fbx.npz'
        sub=Mesh.read(Path(directory)/'cache'/k/nm)
        rep=bake(root,k,ix[k],sub.p,sub.t,output/'edits',uv_mode='native')
        save(output/'records'/(k+'.json'),rep)
        print(k,len(sub.t),rep['model']['after_topology'])
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),*sys.argv[3:])
