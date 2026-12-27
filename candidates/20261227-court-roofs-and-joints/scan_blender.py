"""Reopen exact standalone deliveries, write geometry caches in metres and verify FBX dependencies."""
import sys, json, hashlib, re
from pathlib import Path
import bpy
from io_scene_fbx import parse_fbx
import numpy as np

def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

def each(node):
    yield node
    for n in node.elems:
        yield from each(n)

def field(prop,key,n,dtype):
    out=np.empty(len(prop)*n,dtype)
    prop.foreach_get(key,out)
    return out.reshape(-1,n)

def scan(f,cache):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    tree,ver=parse_fbx.parse(str(f))
    units=None
    refs=set()
    for el in each(tree):
        if el.id==b'P' and el.props and el.props[0]==b'UnitScaleFactor':
            units=el.props[-1]
        for x in el.props:
            if not isinstance(x,bytes) or not x.lower().endswith(b'.png'):continue
            s=x.decode()
            if '/' in s or '\\' in s or not (f.parent/s).is_file():raise ValueError((f,s))
            refs.add(s)
    del tree
    assert units and ver in (7400,7500)
    assert 'FINISHED' in bpy.ops.import_scene.fbx(filepath=str(f),use_image_search=False)
    actual=set()
    for im in bpy.data.images:
        if im.source=='FILE':
            p=Path(bpy.path.abspath(im.filepath)).resolve()
            assert p.parent==f.parent and p.exists() and min(im.size)>0,(f,p)
            actual.add(p.name)
    assert refs==actual,(f,refs,actual)
    objs=sorted([o for o in bpy.context.scene.objects if o.type=='MESH'],key=lambda x:x.name)
    ps=[];ts=[];uvs=[];ns=[];info=[];count=0
    for o in objs:
        m=o.data
        m.calc_loop_triangles()
        assert m.uv_layers.active and len(m.loop_triangles)
        X=np.array(o.matrix_world,dtype='f8')
        p=field(m.vertices,'co',3,'f4') @ X[:3,:3].T + X[:3,3]
        ids=field(m.loop_triangles,'loops',3,'i4')
        t=field(m.loop_triangles,'vertices',3,'i4')
        uv=field(m.uv_layers.active.uv,'vector',2,'f4')[ids]
        n=field(m.corner_normals,'vector',3,'f4') @ np.linalg.inv(X[:3,:3])
        n=n/np.maximum(1e-20,np.linalg.norm(n,axis=1,keepdims=True))
        assert np.isfinite(p).all() and np.isfinite(uv).all() and np.isfinite(n).all(),f
        ps.append(p.astype('f4'));ts.append(t+count);count+=len(p);uvs.append(uv);ns.append(n[ids].astype('f4'))
        info.append([o.name,len(t),[round(float(v),6) for v in o.scale],len(m.uv_layers)])
    assert count>0
    p,t,uv,n=[np.concatenate(a) for a in [ps,ts,uvs,ns]]
    tri=p[t].astype('f8')
    a,b=tri[:,1]-tri[:,0],tri[:,2]-tri[:,0];area=np.linalg.norm(np.cross(a,b),axis=1)*.5
    def uvarea(x):
        a,b=x[:,1]-x[:,0],x[:,2]-x[:,0]
        return np.abs(a[:,0]*b[:,1]-a[:,1]*b[:,0])
    u=uvarea(uv.astype('f8'))
    h=uvarea(uv.astype('f2').astype('f8'))
    result=dict(sha=digest(f),bytes=f.stat().st_size,version=ver,units_cm=units,images=sorted(refs),objects=info,
            triangles=len(t),zero=int((area<=1e-10).sum()),bad_uv=int((u<=1e-14).sum()),uv_1e12=int((u<1e-12).sum()),
            uv_half_zero=int((h==0).sum()),point=int(np.all(uv==uv[:,0:1],axis=(1,2)).sum()),
            bounds=[p.min(0).astype(float).round(6).tolist(),p.max(0).astype(float).round(6).tolist()],
            pos_sha=hashlib.sha256(p.tobytes()+t.tobytes()).hexdigest(),normal_sha=hashlib.sha256(n.tobytes()).hexdigest(),uv_sha=hashlib.sha256(uv.tobytes()).hexdigest())
    cache.parent.mkdir(parents=True,exist_ok=True)
    np.savez(cache,p=p,t=t,uv=uv,n=n)
    return result

def main(src,cache,index,pattern):
    index=json.loads(Path(index).read_text())
    for k,row in sorted(index.items(),key=lambda a:(not any(word in a[0] for word in ['PupinHall','HamiltonHall','VanPeltLibrary','DodgeHall','MathematicsHall','LowMemorialLibrary']),a[0])):
        if not re.search(pattern,k):continue
        root=src/k
        record=cache/k/'reopen.json'
        if record.exists():continue
        files={p.name:digest(p) for p in root.iterdir() if p.is_file()}
        assert files==row['final'],k
        res={}
        for name in sorted(files):
            if name.endswith('.fbx'):
                res[name]=scan(root/name,cache/k/(name+'.npz'))
        record.write_text(json.dumps(res,indent=1)+'\n')
        print('READ',k,len(res),sum(v['bad_uv'] for v in res.values()),flush=True)
if __name__=='__main__':
    s,c,i,pat=sys.argv[sys.argv.index('--')+1:]
    main(Path(s).resolve(),Path(c).resolve(),i,pat)
