"""Flip internal diagonals of planar, affine window charts with unstable half precision.
Coordinates, boundary edges, UV at every vertex, normals and face count remain fixed except for sub-milliradian shading noise at previously split normals.
"""
from pathlib import Path
import sys,re
import numpy as np
from surface import *
from rays import vector
from anchor_faces import fbx
from review import j,save
from replace_mesh import axes_for
from collections import Counter
def bad(q):
    a=area2(q.astype('f4').astype('f8'));b=area2(q.astype('f2').astype('f8'))
    return (a*b<=0)|(abs(b)<1.e-10)
def cycle(t):
    edges=Counter((a,b) for f in t for a,b in zip(f,(f[1],f[2],f[0])))
    outer=[(a,b)for a,b in edges if not edges.get((b,a))]
    if len(outer)!=len(t)+2 or len(set(b for a,b in outer))!=len(outer)or any(c!=1 for c in edges.values()):return
    nxt=dict(outer)
    if len(nxt)!=len(outer):return
    order=[min(nxt)]
    for _ in range(len(nxt)-1):
        b=nxt.get(order[-1])
        if b is None or b==order[0]:return
        order.append(b)
    if nxt.get(order[-1])!=order[0]:return
    return np.array(order)
def tryfan(t,p,q,n):
    seq=cycle(t)
    if seq is None or len(seq)>128:return False,'topology'
    ids=np.unique(t)
    if len(ids)!=len(seq)or len(set(seq))!=len(ids):return False,'interior'
    oriented=np.sign(area2(q));N=normal(p[t])
    if not np.all(oriented==oriented[0])or np.min(N@N[0])<.999999:return False,'planes'
    if np.max(abs(n-n[0,0]))>.00042:return False,'split normals'
    nn=n[0,0]
    P=p[seq];a=P@N[0]
    if np.ptp(a)>.00003:return False,'plane error'
    # All corners must agree on both position and UV, and use one affine map.
    pos=np.searchsorted(ids,t)
    S=np.zeros((len(ids),2));S[pos]=q
    if np.max(abs(S[pos]-q))>1.e-9:return False,'chart seam'
    ax=int(abs(N[0]).argmax());xy=np.delete(p[ids],ax,axis=1)
    A=np.c_[xy,np.ones(len(xy))]
    E=np.max(abs(A@np.linalg.lstsq(A,S,rcond=None)[0]-S))
    if E>8.e-7:return False,'affine error'
    count=len(seq);fans=seq[(np.arange(count)[:,None,None]+np.c_[np.zeros(count-2,int),np.arange(1,count-1),np.arange(2,count)])%count]
    U=S[np.searchsorted(ids,fans)]
    exact=area2(U.reshape(-1,3,2)).reshape(count,-1)*oriented[0]
    fp=area2(U.reshape(-1,3,2).astype('f2').astype('f8')).reshape(count,-1)*oriented[0]
    x=p[fans].reshape(-1,3,3)
    orientation=(vector(x)@N[0]).reshape(count,-1)
    valid=np.all((exact>1.e-10)&(fp>1.e-10)&(orientation>2.e-9),axis=1)
    if not valid.any():return False,'no fan'
    rank=np.minimum(exact,fp).min(1)
    j=int(np.argmax(np.where(valid,rank,-1.)))
    new=fans[j];uv=U[j]
    if np.max(abs(np.linalg.norm(vector(p[new]),axis=1).sum()-np.linalg.norm(vector(p[t]),axis=1).sum()))>.00001:return False,'area'
    assert not bad(uv).any()
    assert np.allclose(abs(area2(uv)).sum(),abs(area2(q)).sum(),atol=1.e-10,rtol=0.)
    return True,(new,uv,np.tile(nn,(len(t),3,1)),float(E))
def replace_fans(src,dest,key,l,store=True):
    f,m=fbx(src,key,l,'_Win')
    if not bad(m.uv).any():return {}
    tree,ver=parse_fbx.parse(str(f));g=node(tree,'Objects/Geometry')
    q=map_uv(g);t=ids_array(g);p=field(g,'Vertices',3);n=normals(g)
    assert np.array_equal(t,m.t)and np.max(abs(m.uv-q))<.000001
    start=bad(q)
    stat=Counter();errors=[];noise=[];touch=np.zeros(len(t),bool);t0=t.copy();q0=q.copy()
    for group in components(m.p,t,.000001):
        if not start[group].any():continue
        ok,rec=tryfan(t[group],p,q[group],n[group])
        if ok:
            noise.append(float(np.max(abs(n[group]-rec[2]))))
            t[group],q[group],n[group],e=rec
            errors.append(e);stat['remapped']+=1;touch[group]=True
        else:stat[rec]+=1
    msg=dict(before=int(start.sum()),after=int(bad(q).sum()),panes=dict(stat),changed=int(touch.sum()),
        original=digest(f),max_affine_uv_error=max(errors,default=0.),max_abs_normal_change=max(noise,default=0.))
    if not touch.any():return msg
    assert np.array_equal(t0[~touch],t[~touch]) and np.array_equal(q[~touch],q0[~touch])
    assert np.array_equal(np.unique(t0),np.unique(t))
    if store:
        tang=tangent_data(g)
        if tang:
            for (name,v),data in zip(tang,tangent_basis(p[t[touch]],q[touch],n[touch])):
                v[touch]=data;replace(g,name,v)
        idx=t.copy();idx[:,2]=~idx[:,2]
        replace(g,'PolygonVertexIndex',idx);update_edges(g,t)
        indexed(g,'LayerElementUV/UV','LayerElementUV/UVIndex',q)
        indexed(g,'LayerElementNormal/Normals','LayerElementNormal/NormalsIndex',n)
        assert np.array_equal(t,ids_array(g))and np.array_equal(q,map_uv(g))
        file=dest/'edits'/key/f.name;file.parent.mkdir(exist_ok=True,parents=True)
        assert not file.exists()
        write(tree,ver,file);msg.update(candidate=digest(file),delta_bytes=file.stat().st_size-f.stat().st_size)
    return msg
def run(src,dest,rx='.',store=True):
    out={}
    for key,rec in j(src/'index.json').items():
        if not re.search(rx,key):continue
        for l in range(3):
            n=rec['base']+['','_LOD1','_LOD2'][l]+'_Win.fbx'
            if n not in rec['final']:continue
            a=replace_fans(src,dest,key,l,store)
            if a:out[key+'/'+n]=a;print(key,l,a['before'],a['after'],a['panes'],flush=True)
    save(dest/'pane-fans.json',out)
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),*sys.argv[3:4],store='--dry' not in sys.argv)
