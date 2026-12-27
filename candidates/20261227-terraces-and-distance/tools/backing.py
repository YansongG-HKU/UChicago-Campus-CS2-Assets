"""Identify exact window-backing triangles by corner correspondence, never by centroid alone."""
import numpy as np,json,sys
from scipy.spatial import cKDTree
from pathlib import Path
from rays import Mesh,points,samples4
from window_match import support,views
from review import j,save
from components import topology
def backings(body,win,limit=.025,conservative=True):
    tri=body.tri
    if win is None:return np.zeros(len(tri),bool)
    n=min(8,len(win.tri))
    d,j=cKDTree(win.tri.mean(1)).query(tri.mean(1),k=n)
    fi,ind=np.where(d<limit)
    near=j[fi,ind]
    dots=np.sum(win.n[near]*body.n[fi],axis=1)
    tang=tri[fi].mean(1)-win.tri[near].mean(1)
    off=np.einsum('ij,ij->i',tang,win.n[near])
    if conservative:
        good=(dots>.99999)&(off<-.0005)&(np.linalg.norm(tang-win.n[near]*off[:,None],axis=1)<.0002)
    else:good=(dots>.99)&(off<.0001)
    fi,near=fi[good],near[good]
    hit=np.zeros(len(tri),bool)
    for perm in [[0,1,2],[1,2,0],[2,0,1]]:
        b=win.tri[near][:,perm]
        dist=b-tri[fi]
        if conservative:dist-=(np.einsum('ijl,il->ij',dist,win.n[near])[:,:,None]*win.n[near,None,:])
        hit[fi[np.all(np.linalg.norm(dist,axis=-1)<(.0002 if conservative else limit),axis=1)]]=True
    return hit
def test(inp,out):
    idx=j(inp/'index.json')
    for k,r in idx.items():
        d=inp/'cache'/k
        base=r['base']+'_LOD2'
        m=Mesh.read(d/(base+'.fbx.npz'))
        w=d/(base+'_Win.fbx.npz')
        if not w.exists() or len(m.t)<=500:continue
        win=Mesh.read(w);record={}
        for mode in [True,False]:
            sel=backings(m,win,conservative=mode)
            if not sel.sum():continue
            q=Mesh(m.p,m.t[~sel])
            after=support(win,q)
            before=support(win,m)
            diff={n:round(after[n]-before[n],3) for n in list(after)[2:-1]}
            v=views([(m,win),(q,win)],288)[0]
            mode_name=['relaxed','exact'][mode]
            record[mode_name]=dict(removed=int(sel.sum()),kept=len(q.t),support_delta=diff,visible=v,
                topology_before=topology(m.p,m.t),topology_after=topology(q.p,q.t))
            if mode or 'exact' not in record:
                print(k.split('/')[1],mode_name[0],len(q.t),*[round(i,2) for i in diff.values()],v['lost'],v['gained'],flush=True)
        if record:save(out/(k+'.json'),record)
if __name__=='__main__':test(*map(Path,sys.argv[1:]))
