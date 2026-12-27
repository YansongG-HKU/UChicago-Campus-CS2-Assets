"""Isolate the measured Green Hall entrance and seat the existing lintel, lamps and door. Applied after the quadrangle patch."""
from pathlib import Path
import sys
import numpy as np
from components import components
from mesh_choice import subset
from rays import Mesh
from surface import flat,normal
from replace_mesh import rewrite
from review import j,save
from roof_joint import plane_bank
from reveal_fix import reverse
from ida_join import tri4
from window_match import data,measures
from scipy.spatial import cKDTree
K='Chicago/GreenHall'
def material(faces,base=(.004,.504)):
    out=[]
    for f in faces:
        xy=np.delete(f,np.argmax(abs(normal(f[None])[0])),axis=1)
        v=xy-xy.min(0)
        out.append(np.array(base)+.002+v*np.minimum(.042,.233/np.maximum(np.ptp(xy,0),.0001)))
    return np.array(out)
def door(near):
    # The original arched door at the near tier is hidden by several
    # window frame rails. Recover its true boundary from its wood surfaces.
    g=near.tri
    sel=(np.max(abs(g[:,:,0]+3.14),1)<.0001)&(g[:,:,1].min(1)>11.62)&(g[:,:,1].max(1)<13.98)&(g[:,:,2].max(1)<4.02)
    assert sel.sum()==19
    v=np.unique(g[sel].reshape(-1,3).round(4),axis=0)
    assert len(v)==21
    arc=v[v[:,2]>3.]
    assert len(arc)==19
    return arc[np.argsort(arc[:,1])]
def supports(lev):
    far=lev==2
    # Stay inside the existing landing width and transfer the two side
    # reveals to the old wall just behind the central window glass.
    parts=[]
    for y,Y in [(11.25,11.577 if lev==0 else 11.625),(14.023 if lev==0 else 13.975,14.35)]:
        a=plane_bank(-3.617,-2.496,y,Y,.0,4.13)
        if far:
            n=normal(a)
            a=a[(n[:,0]<.99)&(n[:,2]<.99)]
        cap=normal(a)[:,2]<-.99
        a[cap[:,None]&(a[:,:,0]>-3.),0]=-3.
        parts.append(a)
    v=plane_bank(-3.295,-2.494,11.625,13.975,0.,4.13)
    if far:v=v[(normal(v)[:,0]<-.99)|(normal(v)[:,2]<-.99)]
    cap=normal(v)[:,2]<-.99
    v[cap[:,None]&(v[:,:,0]>-3.),0]=-3.
    parts.append(v)
    return np.concatenate(parts)
def simple(arc,lev):
    points=arc[[0,4,9,14,18]if lev==2 else [0,2,4,6,9,12,14,16,18]].copy()
    points[:,0]=-3.32
    pts=np.vstack([[-3.32,11.625,.35],points,[-3.32,13.975,.35]])
    fs=[pts[[0,i,i+1]]for i in range(1,len(pts)-1)]
    wood=np.array(fs);assert np.all(normal(wood)[:,0]<-.99)
    uv=np.array([.754,.504])+(wood[:,:,1:]-[11.625,.35])/[2.35,3.65]*.242
    # The flat lintel is cut back to reveal all five stations of the real pointed head.
    edge=pts[1:-1]
    g=[]
    for a,b in zip(edge,edge[1:]):
        A=a.copy();B=b.copy()
        A[0]=B[0]=-3.617
        g.extend(tri4(a,b,B,A,[0.,0.,-1.]))
        c=A.copy();d=B.copy();c[2]=d[2]=4.13
        g.extend(tri4(A,B,d,c,[-1.,0.,0.]))
    return wood,uv,np.array(g)
def build(src,dest):
    row=j(src/'index.json')[K];name=row['base']
    before=src/'staged'/K;out=dest/'edits'/K
    paths=src/'cache'/K
    src0=Mesh.read(paths/(name+'.fbx.npz'))
    arc=door(src0)
    record=[]
    for lev,tail in enumerate(['','_LOD1','_LOD2']):
        nm=name+tail+'.fbx'
        f=paths/(nm+'.npz');m=Mesh.read(f);shade=np.load(f)['n']
        groups={int(g.min()):g for g in components(m.p,m.t,.0001)}
        mask=np.ones(len(m.t),bool)
        P=m.p.copy();N=shade.copy();ex=[];q1=[];n1=[]
        def insert(v,q=None,n=None):
            ex.append(v);q1.append(q if q is not None else material(v));n1.append(n if n is not None else flat(v))
        def change(parts,fn,norm=True):
            g=np.concatenate([groups[i]for i in parts]);a=np.unique(m.t[g])
            p=P[a].copy()
            assert not np.intersect1d(a,m.t[~np.isin(np.arange(len(m.t)),g)]).size
            fn(p);P[a]=p
            if norm:
                raw=np.where(np.max(abs(m.tri[g]-P[m.t[g]]),axis=(1,2))>.0001)[0]
                N[g[raw]]=flat(P[m.t[g[raw]]])
        def lamp(p):
            assert np.max(abs(p[:,0]+4.12))<.126
            p[:,0]+=.395
            p[:,1]+=.15 if p[:,1].mean()<12.8 else -.15
        lh,step,lamps=[(14313,14307,[14642,14654]),(4302,4296,[4314,4326]),(156,146,[172,192])][lev]
        def head(p):
            p[abs(p[:,0]+3.875)<.0001,0]=-3.916
            p[abs(p[:,0]+3.525)<.0001,0]=-2.49
            p[abs(p[:,2]-4.23)<.0001,2]=4.125
        def threshold(p):
            p[abs(p[:,2]-.17)<.00012,2]=.18
            p[abs(p[:,2]-.33)<.00012,2]=.35
            p[abs(p[:,0]+3.62)<.00012,0]=-3.65 if lev==0 else -3.30
        change([lh],head)
        change([step],threshold)
        for i in lamps:change([i],lamp,False)
        mitre=supports(lev);insert(mitre)
        if lev==0:
            def letters(p):
                p[abs(p[:,0]+3.928)<.00011,0]=-3.912
            change([i for i in groups if 14319<=i<14636],letters)
            def seat(p):
                p[abs(p[:,0]+3.14)<.0001,0]=-3.32
                p[abs(p[:,0]+3.62)<.0001,0]=-3.65
            change([13795],seat)
            def hardware(p):p[:,0]-=.18
            change([14151,14157,14229],hardware,False)
        if lev==1:
            for i in (4281,4286):mask[groups[i]]=False
            close=components(src0.p,src0.t,.0001)
            complete={int(g.min()):g for g in close}
            master=np.load(paths/(name+'.fbx.npz'))['n']
            # Same UV sheet and dimensions at close and middle range.
            ids=complete[14151]
            v=src0.tri[ids].copy()
            v[:,:,0]-=.18
            insert(v,src0.uv[ids],master[ids])
        if lev==2:
            for key in [100,108,116,126,362,364,366,368]:mask[groups[key]]=False
            # Seat the four dormer lights on the backs of the measured panes.
            # The four detached auxiliary quads are redundant after this.
            for key,x,X in [(202,.25,.175),(242,.25,.175),(282,9.25,9.325),(322,9.25,9.325)]:
                def shift(p):
                    assert np.min(abs(p[:,0]-x))<.0001
                    p[abs(p[:,0]-x)<.00015,0]=X
                change([key],shift)
            # The extended lintel has new end returns.
            head_faces=plane_bank(-3.916,-2.49,11.,14.6,4.125,4.67)
            insert(head_faces[abs(normal(head_faces)[:,1])>.99])
        if lev>0:
            a,b,c=simple(arc,lev)
            insert(a,b);insert(c)
        p,t=subset(P,m.t,mask)
        extras=np.concatenate(ex)
        pos=np.vstack([p,extras.reshape(-1,3)])
        ind=np.vstack([t,len(p)+np.arange(len(extras)*3).reshape(-1,3)])
        q=np.concatenate([m.uv[mask],*q1]);n=np.concatenate([N[mask],*n1])
        if lev==1:
            corrected,n,check=reverse(src0,Mesh(pos,ind,q),n,1184)
            ind=corrected.t;q=corrected.uv
            save(dest/'records'/(K+'-reveal.json'),check)
        proof=rewrite(before/nm,f,out/nm,pos,ind,q,n)
        print(nm,len(ind),proof['after_topology'],flush=True)
        record.append(proof)
        wn=name+tail+'_Win.fbx';ff=paths/(wn+'.npz')
        w=Mesh.read(ff);S=w.tri.copy();uv=w.uv.copy()
        chosen=(S[:,:,0].max(1)<-2.1)&(S[:,:,1].min(1)>10.2)&(S[:,:,1].max(1)<15.42)&(S[:,:,2].max(1)<4.7)
        assert chosen.sum()==10
        discard=chosen&(abs(S[:,:,1].mean(1)-12.8)<.72)
        assert discard.sum()==2
        for i in np.where(chosen&~discard)[0]:
            a=S[i];z=uv[i].copy()
            # Clamp to the measured stone return and use the old affine chart.
            y=a[:,1];s=y.mean()<12.8
            boundary=11.25 if s else 14.35
            convert=np.linalg.solve(np.c_[a[:,1:],np.ones(3)],z)
            a[:,1]=np.minimum(y,boundary)if s else np.maximum(y,boundary)
            uv[i]=np.c_[a[:,1:],np.ones(3)]@convert
        V=w.p.copy();V[w.t.reshape(-1)]=S.reshape(-1,3);assert np.allclose(V[w.t],S)
        v,t=subset(V,w.t,~discard)
        nw=Mesh(v,t,uv[~discard]);assert np.allclose(nw.n,w.n[~discard],atol=.0001)
        stats=rewrite(before/wn,ff,out/wn,v,t,nw.uv,np.load(ff)['n'][~discard])
        record.append(stats)
        print(wn,len(t),round(float(w.area.sum()-nw.area.sum()),5),flush=True)
    save(dest/'records'/(K+'-entry.json'),dict(arch=arc.tolist(),changes=record))
    for f in before.glob(name+'_LOD2_*.png'):
        import os
        os.link(f,out/f.name)
if __name__=='__main__':build(*map(Path,sys.argv[1:]))
