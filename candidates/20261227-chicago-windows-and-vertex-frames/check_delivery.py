"""Compare fresh Blender outputs to the committed measurements without accepting partial files."""
import json,sys
from pathlib import Path
from delta import members,require,safe
from shading_audit import inspect
import numpy as np

def j(f):return json.loads(f.read_text())
def run(tree,cache):
    home=Path(__file__).resolve().parent
    rows=j(home/'index.json');total=0
    for k,r in rows.items():
        c,n=k.split('/');safe(c);safe(n)
        require(members(tree/k)==r['final'],k)
        rec=j(home/'records'/(n+'.json'));post=j(cache/k/'reopen.json')
        require(post==rec['readback'],k+' mismatch with Blender 4.3.2 reference')
        require(set(post)=={f for f in r['final'] if f.endswith('.fbx')},k+' incomplete FBX set')
        for f,z in post.items():
            require(z['sha']==r['final'][f] and not any(z[s] for s in ('zero','bad_uv','uv_1e12')),f)
            require(all(safe(p) in r['final'] for p in z['images']),f)
            require(z['units_cm']==rec['old_readback'][f]['units_cm'],f)
            with np.load(cache/k/(f+'.npz')) as mesh:
                report=inspect(mesh['p'],mesh['t'],mesh['n'])
                require(report==rec['shading'][f] and not report['reversed_faces'],f+' normal check')
            if f.endswith('_LOD2.fbx'):require(z['triangles']<=500,f+' distant building shell')
            total+=1
    print(len(rows),'changed units and',total,'FBXs checked. CS2 Editor not tested.')
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
