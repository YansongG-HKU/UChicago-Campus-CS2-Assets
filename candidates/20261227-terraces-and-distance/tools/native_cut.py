"""Generate material-preserving LOD2s when sampled duplicate trims alone reach the target."""
import sys,json,traceback
from pathlib import Path
import numpy as np
from surface import Asset
from review import j,save
from replace_mesh import rewrite
from mesh_choice import subset
from rays import Mesh
def cut(root,k,base,remove,out):
    name=base+'_LOD2.fbx'
    src=root/'staged'/k/name
    cache=root/'cache'/k/(name+'.npz')
    try:
        obj=Asset(root/'staged',root/'cache',k,base,2)
    except (AssertionError,ValueError):
        # Blender's FBX loop triangulation is authoritative for polygon exports.
        with np.load(cache) as a:
            ok=np.ones(len(a['t']),bool);ok[remove]=False
            v,t=subset(a['p'],a['t'],ok)
            q=a['uv'][ok].astype('f8')
            normals=a['n'][ok].astype('f8')
        return rewrite(src,cache,out/k/name,v,t,q,normals)
    return obj.write(out,remove,[],[],n=[])
def main(root,plan,out):
    index=j(root/'index.json')
    views={}
    for f in sorted(plan.glob('*/*.json')):
        r=j(f)
        if r['remaining']>500:continue
        k=f.relative_to(plan).with_suffix('').as_posix()
        base=index[k]['base']
        try:
            rec=cut(root,k,base,r['discarded'],out/'edits')
            assert rec['before']==r['original'] and rec['after']==r['remaining']
            record=dict(edit=rec,filter=r)
            save(out/'records'/(k+'.json'),record)
            views[k]=dict(distant=dict(frames=['old2','new2'],eye=[.52,-1,.46],size=640))
            print(k,rec['before'],rec['after'],flush=True)
        except Exception as ex:
            print('ERROR',k,repr(ex),flush=True)
            traceback.print_exc()
    save(out/'views.json',views)
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
