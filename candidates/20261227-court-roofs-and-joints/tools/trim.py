"""Retain a structural backing at every sampled window. Filter triangle-only duplicate panels."""
import sys
from pathlib import Path
from backing import backings
from rays import Mesh,points,samples4
from components import components,topology
from window_match import support,views
from review import j,save
import numpy as np
def check_points():
    return np.vstack((samples4(),[[.96,.02,.02],[.02,.96,.02],[.02,.02,.96],[.02,.49,.49],[.49,.02,.49],[.49,.49,.02]]))
def check_support(raw,win,mask,margin=.07):
    if not mask.any():return mask
    wall=Mesh(raw.p,raw.t[~mask])
    p,n,w=points(Mesh(raw.p,raw.t[mask]),check_points())
    idx,d,_=wall.closest(p,n,cutoff=margin,angle=.955)
    # Along this normal a positive displacement is behind the window only
    # if it is smaller than the original panel separation. Require inward hits here.
    seen=(idx>=0)&(d<=.00003)&(d>=-margin)
    good=seen.reshape(-1,len(check_points())).all(1)
    kept=mask.copy()
    kept[mask]=good
    return kept
def compact(m,w):
    if w is None:return np.zeros(len(m.t),bool),{}
    mask=backings(m,w)
    proposed=mask.sum()
    if not proposed:return mask,dict(paired=0)
    allowed=check_support(m,w,mask)
    for g in components(m.p,m.t[mask]):
        # Paired panel triangles must remain consistent. Window stacks behind
        # an uninterrupted skin sometimes share corners with another panel.
        if len(g)<=6:
            ids=np.flatnonzero(mask)[g]
            if not allowed[ids].all():allowed[ids]=False
    for _ in range(3):
        if not allowed.any():break
        p,n,area=points(w,check_points())
        base,d,_=m.closest(p,n,cutoff=2,angle=.7)
        problem=(base>=0)&allowed[base]
        if not problem.any():break
        candidate=Mesh(m.p,m.t[~allowed])
        idx,dd,_=candidate.closest(p[problem],n[problem],cutoff=2,angle=.7)
        fail=(idx<0)|(dd<-.1)|(dd>-.0005)
        if not fail.any():break
        allowed[base[problem][fail]]=False
    return allowed,dict(paired=int(proposed),retained_for_support=int(proposed-allowed.sum()))
def main(input,out):
    index=j(input/'index.json')
    for k,r in sorted(index.items()):
        body=r['base']+'_LOD2'
        base=input/'cache'/k
        m=Mesh.read(base/(body+'.fbx.npz'))
        if len(m.t)<=500:continue
        w=base/(body+'_Win.fbx.npz')
        win=Mesh.read(w) if w.exists() else None
        sel,info=compact(m,win)
        after=Mesh(m.p,m.t[~sel])
        if sel.any():
            info.update(before=support(win,m),after=support(win,after),win_screen=views([(m,win),(after,win)],512)[0])
        info.update(original=len(m.t),remaining=len(after.t),discarded=np.where(sel)[0].tolist(),before_diag=topology(m.p,m.t),after_diag=topology(m.p,after.t))
        save(out/(k+'.json'),info)
        print(k,len(m.t),len(after.t),info.get('win_screen',{}).get('gained',0),info['after_diag']['open_edges']-info['before_diag']['open_edges'],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
