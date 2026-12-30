"""Horizontal casts in local metres. Compare outermost contacts, independent of filled floors.
No terrain or below-grade edit is inferred from a change of footprint.
"""
from pathlib import Path
from review import save,j
from rays import Mesh
import numpy as np,re,sys
from scipy.spatial import cKDTree
Z=(-.125,.025,.35,1.25,2.05)
def scan(meshes,spacing=.065,angles=16):
    # Plane spanned by the horizontal tangent and the vertical direction.
    v=[];x=[];starts=[0];heads=[]
    p=np.vstack([m.p for m in meshes]);c=(p.min(0)+p.max(0))*.5;c[2]=0.
    for d in range(angles):
        theta=2.*np.pi*d/angles
        view=np.array([np.cos(theta),np.sin(theta),0.])
        normal=np.array([-view[1],view[0],0.])
        s=(p-c)@normal;off=np.max((p-c)@view)+1.27
        t=np.arange(np.min(s)-.278,np.max(s)+.278,spacing)
        u=c+view*off+t[:,None]*normal
        x.append(u);v.append(np.broadcast_to(-view,u.shape));heads.extend([d*(360./angles)]*len(u))
        starts.append(starts[-1]+len(u))
    P=np.concatenate(x);V=np.concatenate(v);heads=np.array(heads)
    count=len(P)
    history=[]
    for z in Z:
        P[:,2]=z;rows=[]
        for m in meshes:
            i,d,_=m.cast(P,V)
            hit=i>=0
            q=P+V*np.where(hit,d,0)[:,None]
            back=hit&(np.einsum('ij,ij->i',m.n[i],V)>0)
            rows.append((i,d,q,hit,back))
        changes=[]
        for src,dst in zip(rows,rows[1:]):
            i,a,u,A,B=src;g,b,w,C,D=dst;both=A&C
            if A.any()and C.any():
                d1=cKDTree(w[C]).query(u[A])[0];d2=cKDTree(u[A]).query(w[C])[0]
                kd=np.r_[d1,d2]
                closest=list(map(float,np.percentile(kd,[95,99,100]).round(5)))
                beyond=int((kd>.5).sum())
            else:closest=None;beyond=None
            delta=np.where(A,a,0.)-np.where(C,b,0.)
            def spans(test):
                data=[]
                for start,end in zip(starts,starts[1:]):
                    flag=test[start:end]
                    for j,k in np.where(np.diff(np.r_[False,flag,False]))[0].reshape(-1,2):
                        mid=(j+k-1)//2+start
                        data.append((int(k-j),mid))
                def record(t):
                    n,idx=t
                    return dict(width_m=round(n*spacing,4),az_from_deg=float(heads[idx]),
                         a=u[idx,:2].round(4).tolist()if A[idx]else None,b=w[idx,:2].round(4).tolist()if C[idx]else None,
                         triangles=[int(i[idx]),int(g[idx])])
                return dict(rays=int(test.sum()),maxima=[record(t)for t in sorted(data,reverse=True)[:3]])
            changes.append(dict(missed=spans(A&~C),new=spans(C&~A),retreat=spans(both&(delta<-.5)),
                    advance=spans(both&(delta>.5)),new_rear=spans(C&D&~B),shared=int(both.sum()),
                    nearest_xy_p95_p99_max=closest,nearest_over_half_m=beyond))
        history.append(dict(z_m=z,hits=[int(r[3].sum()) for r in rows],back_first=[int(r[4].sum()) for r in rows],
                            changes=changes))
    return dict(scope='Local metric body casts. Coarse angular sampling and visible hits only. Depth changes over 0.5 m. Closest XY uses the full ring of both sets of hits. No alpha, shader, terrain, survey datum or CS2.',
        stations=count,step_m=spacing,angles=angles,sections=history)
def main(root,out,pattern='.'):
    for k,rec in sorted(j(root/'index.json').items()):
        if not re.search(pattern,k):continue
        f=out/(k+'.json')
        signatures={n:h for n,h in rec['final'].items() if n in [rec['base']+s+'.fbx'for s in ['','_LOD1','_LOD2']]}
        if not f.exists() or j(f)['hashes']!=signatures:
            ms=[Mesh.read(root/'cache'/k/(rec['base']+s+'.fbx.npz')) for s in ('','_LOD1','_LOD2')]
            save(f,dict(asset=k,hashes=signatures,**scan(ms)))
        q=j(f);a=q['sections'][1];v=[]
        for t in a['changes']:
            v.extend([t['missed']['rays'],t['new']['rays'],t['nearest_over_half_m'],t['new_rear']['rays']])
        print(k,q['stations'],*a['hits'],*v,flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),*sys.argv[3:])
