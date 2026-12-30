"""Audit point normals against authored hard split normals on the imported FBXs."""
import sys, json, re, hashlib
from pathlib import Path as P
import bpy,numpy as np
if not __debug__:raise SystemExit('enable assertions')
def field(prop,key,n,dtype):
    out=np.empty(len(prop)*n,dtype)
    prop.foreach_get(key,out)
    return out.reshape(-1,n)
def scan(f):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    assert 'FINISHED' in bpy.ops.import_scene.fbx(filepath=str(f),use_image_search=False)
    objs=sorted([o for o in bpy.context.scene.objects if o.type=='MESH'],key=lambda x:x.name)
    assert objs
    dots=[];faces=[];weights=[];auth=[];parts=[]
    for o in objs:
        m=o.data;m.calc_loop_triangles()
        assert len(m.loop_triangles)
        X=np.array(o.matrix_world,dtype='f8')
        p=field(m.vertices,'co',3,'f4') @ X[:3,:3].T + X[:3,3]
        ids=field(m.loop_triangles,'loops',3,'i4')
        t=field(m.loop_triangles,'vertices',3,'i4')
        def unit(n):return n/np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1.e-15)
        n=unit(field(m.corner_normals,'vector',3,'f4')[ids] @np.linalg.inv(X[:3,:3]))
        point=unit(field(m.vertices,'normal',3,'f4')[t] @np.linalg.inv(X[:3,:3]))
        tri=p[t]
        N=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
        weights.append(np.linalg.norm(N,axis=-1)*.5)
        dots.append((point*unit(N)[:,None]).sum(2))
        auth.append((n*unit(N)[:,None]).sum(2))
        faces.append((point*n).sum(2))
        parts.append([o.name,m.normals_domain,bool(m.has_custom_normals)])
    weights,points,normal,cn=[np.concatenate(t)for t in (weights,dots,auth,faces)]
    def stats(bit):
        I=np.flatnonzero(bit)
        return dict(count=len(I),area_m2=round(float(weights[I].sum()),6),largest=I[np.argsort(-weights[I])[:12]].tolist())
    bad=np.flatnonzero((points.min(1)<-.01)|(abs(points).max(1)<.01)|(cn.min(1)<-.98))
    risk=dict(faces=bad.tolist(),point_cosines=points[bad].round(5).tolist(),min_authored=normal[bad].min(1).round(5).tolist())
    return dict(risk=risk,parts=parts,triangles=len(weights),authored=stats(normal.min(1)<-.01),corner=stats(points.min(1)<-.01),
        center=stats(points.mean(1)<-.01),full=stats(points.max(1)<-.01),antipodal=stats(cn.min(1)<-.98),
        near_zero=stats(abs(points).max(1)<.01))
def main(index,src,out,pattern='.'):
    rows=json.loads(P(index).read_text())
    for k,r in rows.items():
        for n,h in sorted(r['final'].items()):
            if not n.endswith('.fbx') or not re.search(pattern,k+'/'+n):continue
            dst=P(out)/k/(n+'.json')
            if dst.exists():
                assert json.loads(dst.read_text())['sha256']==h
                continue
            f=P(src).resolve()/k/n
            assert hashlib.sha256(f.read_bytes()).hexdigest()==h
            a=scan(f)
            dst.parent.mkdir(parents=True,exist_ok=True)
            with dst.open('x')as log:json.dump(dict(sha256=h,**a),log)
            if a['center']['count']:print('BACK',k,n,a['center']['count'],a['center']['area_m2'],flush=True)
if __name__=='__main__':main(*sys.argv[sys.argv.index('--')+1:])
