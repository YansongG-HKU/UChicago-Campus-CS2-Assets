"""Reconcile the chapel's existing wall base, west oculus and apse panes across the two detailed exports."""
from pathlib import Path
from surface import Asset,flat,normal,topology
from loft import footprint_ring,panel,fill_ring,mapped,map_face
from anchor_faces import fbx,shift
from review import j,save
from scipy.optimize import linear_sum_assignment
from components import components
import numpy as np
import shapely as sh
import sys
K='Columbia/StPaulsChapel'
def foot(a):
    cell=[];ids=[]
    for i,g in sorted(a.groups.items()):
        t=a.tri[g]
        if abs(t[:,:,2].min()-1)<.00005 and abs(t[:,:,2].max()-2.40)<.00005:
            ids.append(i)
            cell.append(sh.convex_hull(sh.multipoints(t[:,:,:2].reshape(-1,2).round(5))))
    assert len(ids)==7 and ids[:5]==[6,24,42,60,106]
    P=sh.orient_polygons(sh.union_all(cell,grid_size=.001).simplify(.002))
    xy=np.array(P.exterior.coords)[:-1]
    assert len(xy)==45
    # The threshold faces the open portico. The old front course ran through both sill openings.
    xy[xy[:,1]<-16.3,1]=-16.265
    return ids,xy
def plinth(a):
    ids,xy=foot(a);group=a.group(*ids)
    bottom=footprint_ring(xy,0.)
    top=footprint_ring(xy,2.4)
    old=a.tri[group]
    norms=normal(old)
    # Reuse a distinct full-height chart from the old stone courses for each edge.
    side=np.where(abs(norms[:,2])<.001)[0]
    pairs={}
    for f in side:
        v=old[f,:,:2].round(4)
        z=tuple(sorted(set(map(tuple,v))))
        assert len(z)==2
        pairs.setdefault(z,[]).append(f)
    src=[];O=[];W=[];N=[]
    for key,ff in pairs.items():
        assert len(ff)==2
        y=old[ff]
        n=norms[ff].mean(0);e=np.array([-n[1],n[0],0])
        c=y@e;u=(c-c.min())/np.ptp(c)
        u2=(y[:,:,2]-1)/1.4
        A=np.stack([u,u2,np.ones_like(u)],2).reshape(-1,3)
        b=a.q[group[ff]].reshape(-1,2)
        J=np.linalg.lstsq(A,b,rcond=None)[0]
        assert np.max(abs(A@J-b))<.00008,(key,np.max(abs(A@J-b)))
        src.append(J);O.append(y.mean((0,1))[:2]);W.append(np.ptp(c));N.append(n)
    sides=[panel([bottom[i-1],bottom[i],top[i],top[i-1]]) for i in range(len(xy))]
    lo=np.roll(xy,1,0);w=np.linalg.norm(xy-lo,axis=1)
    c=np.linalg.norm(((xy+lo)*.5)[:,None]-O,axis=2)
    cos=normal(np.array(sides)[:,0])@np.array(N).T
    score=c*.6+4*(1-cos)+np.abs(np.log(w[:,None]/W))
    x,u=linear_sum_assignment(score)
    assert (x==np.arange(len(xy))).all()
    unit=panel([[0.,0.,1.],[1.,0.,1.],[1.,1.,1.],[0.,1.,1.]])
    uv=[unit@src[v] for v in u]
    for ring,up in [(bottom,False),(top,True)]:
        t=fill_ring(ring,up);sides.append(t)
        uv.append(mapped(t,map_face(a,a.group(24),2,1 if up else -1)))
    t=np.concatenate(sides);q=np.concatenate(uv)
    topo=topology(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3),1e-5)
    assert not any(topo.values()),topo
    return group,t,q,dict(loops=len(xy),area_m2=round(sh.Polygon(xy).area,5),old_triangles=len(group),new_triangles=len(t),topology=topo)
def join_corners(a,drop,parts,maps,shading):
    # Five flat-sided shells share the same painted brick corners. The four light stone quoins
    # must project past the brick. Both stop inside the coping, not in its exposed top.
    ix=a.group(311)
    t=a.tri[ix].copy()
    f=(np.ptp(t[:,:,0],1)<.61)&(np.ptp(t[:,:,1],1)<.61)
    assert sum(f)==48
    t[:,:,2][t[:,:,2]>19.29]=18.71
    for ax,c,h in [(0,0,9.25),(1,-.95,8.90)]:
        at=t[:,:,ax]
        mask=f[:,None]&(abs(abs(at-c)-h)<.0001)
        at[mask]+=.024*np.sign(at[mask]-c)
    assert (normal(t)*normal(a.tri[ix])).sum(1).min()>.9999
    drop.append(ix);parts.append(t);maps.append(a.q[ix]);shading.append(a.n[ix])
def mitres(a,drop,parts,maps,shading):
    outputs={}
    for key,g in a.groups.items():
        if len(g)!=12:continue
        t=a.tri[g].copy()
        low=t.min((0,1));high=t.max((0,1));D=high-low
        axis=np.argmax(D[:2]);across=1-axis
        if not(3.<D[2]<4.6 and 6.<D[axis]<9.7 and abs(D[across]-.6)<.002 and low[2]>=12.):continue
        center=[0.,-.95][axis]
        tip=abs(t[:,:,axis]-center)<.4
        if not tip.any():continue
        # Trim both ends to the true intersection of the two sloping fascia courses.
        cap=tip.all(1);assert cap.sum()==2
        ends=t[tip];far=t[~tip]
        v=(t[:,:,axis]-center)
        z=t[:,:,2]
        xa=np.sign(np.median(v[~tip]))
        edges=np.unique(t[:,:,[axis,2]].reshape(-1,2).round(4),axis=0)
        # Pair the high and low edges by their local elevations.
        seq=np.argsort(edges[:,1])
        P=edges[seq]
        assert len(P)==4,P
        for p,q in [(P[0],P[2]),(P[1],P[3])]:
            sel=tip&(abs(z-q[1])<.0002)
            y=round(float(q[1]+(center-q[0])*(p[1]-q[1])/(p[0]-q[0])),4)
            z[sel]=y;t[:,:,axis][sel]=center
        label=(axis,int(np.sign(low[across])))
        outputs.setdefault(label,[]).append((g,t[~cap],a.q[g[~cap]]))
    assert len(outputs)==4
    for (ax,side),vv in sorted(outputs.items()):
        assert len(vv)==2
        t=np.vstack([v[1]for v in vv]);q=np.vstack([v[2]for v in vv])
        # Snap the two 4-vertex cross sections to the same submillimetre section.
        tip=abs(t[:,:,ax]-[0.,-.95][ax])<.001
        for v in [1-ax,2]:
            c=t[:,:,v];low=tip&(c<c[tip].mean());high=tip&~low
            for cells in [low,high]:c[cells]=c[cells].mean()
        geom=topology(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3),1e-5)
        assert not any(geom.values()),geom
        drop.extend(v[0]for v in vv);parts.append(t);maps.append(q);shading.append(flat(t))
def stair_tiles(a,drop,parts,maps,shading):
    from stpaul_shell import prism
    gi=next(g for g in a.groups.values() if len(g)==48 and a.tri[g,:,1].min()<-23.4)
    s=a.tri[gi];n=normal(s)
    path=[(-21.65,0.),(-23.45,0.)]
    for i in range(4):
        z=(i+1)*.25
        path.extend([(-23.45+.45*i,z),(-23.+.45*i,z)])
    t=prism(path,0,-7.55,7.55);d=normal(t)
    q=np.full((len(t),3,2),np.nan)
    for axis,sign in [(0,-1),(0,1),(1,1),(2,-1),(1,-1),(2,1)]:
        in0=sign*n[:,axis]>.999
        mask=sign*d[:,axis]>.999
        for i,z0 in enumerate(np.unique(t[mask,:,axis].round(4))):
            z=abs(t[:,:,axis].mean(1)-z0)<.0002;choose=mask&z
            orig=in0&(abs(s[:,:,axis].mean(1)-z0)<.00025)
            # Retain the largest original chart of each direction. Crop the return to the new profile.
            where=np.where(orig)[0]
            if len(where)>2:
                Y=np.ptp(s[where,:,1],axis=1);H=np.ptp(s[where,:,2],axis=1)
                where=where[np.argsort((-Y if axis==2 else -H))[:2]]
            assert len(where)==2
            face=map_face(a,gi[where],axis,sign)
            if axis==0:
                p=t[choose,:,1:];q[choose]=face((p-p.min((0,1)))/np.ptp(p,axis=(0,1)),True)
            else:q[choose]=face(t[choose])
    assert np.isfinite(q).all()
    drop.append(gi);parts.append(t);maps.append(q);shading.append(flat(t))
def east_quoins(a,drop,parts,maps,shading):
    if a.level:return
    move=[];remove=[]
    for i,g in a.groups.items():
        t=a.tri[g]
        if len(g)!=24 or abs(t[:,:,1].max()-13.4)>.001 or abs(abs(t[:,:,0]).max()-8.2)>.001:continue
        (move if t[:,:,2].max()<12.4 else remove).append(g)
    assert len(move)==36 and len(remove)==8
    # The west, aisle and crossing courses already sit 0.05 m out from their two adjacent walls.
    # At the apse, register to 15.35 instead of 13.35. Only retain courses below the 12.40 soffit.
    drop.extend(move);drop.extend(remove)
    for g in move:
        parts.append(a.tri[g]+[0.,2.,0.]);maps.append(a.q[g]);shading.append(a.n[g])
def transoms(a,drop,parts,maps,shading):
    if a.level:return
    from plate_rays import inspect
    from rays import Mesh
    mesh=Mesh(a.p,a.t)
    _,(_,i,k,area,hits)=inspect(mesh)
    owners={f:r for r,g in a.groups.items()for f in g}
    moves={}
    for f,h in zip(i[hits>0],k[hits>0]):
        b,c=(a.groups[owners[x]] for x in [f,h])
        if len(b)!=12 or len(c)!=12:continue
        dx,dy=(np.ptp(a.tri[z,:,2]) for z in (b,c))
        if dx>dy:b,c=c,b;dx,dy=dy,dx
        if abs(dx-.07)>.00008 or dy<1.:continue
        norm=mesh.n[f]
        if abs(norm[2])>.001:continue
        idx=int(b[0])
        if idx in moves:assert moves[idx]@norm>.999
        moves[idx]=norm
    for i,n in sorted(moves.items()):
        g=a.groups[i];drop.append(g);parts.append(a.tri[g]+.004*n)
        maps.append(a.q[g]);shading.append(a.n[g])
    print('transoms',len(moves),flush=True)
def rail_posts(root,a,drop,parts,maps,shading):
    from chart import area2
    from functools import lru_cache
    from itertools import product
    # Maintain the contour and every UV at the exposed ends. Retriangulate only
    # a flat octagonal end whose initial split would collapse at half precision.
    @lru_cache(None)
    def octagons(lo,hi):
        if hi-lo<2:return [[]]
        return [u+v+[[lo,k,hi]] for k in range(lo+1,hi) for u,v in product(octagons(lo,k),octagons(k,hi))]
    idx=np.array(octagons(0,7))
    source=Asset(root/'staged',root/'cache',K,a.base,0) if a.level else a
    def poles(m):
        pairs={}
        for i,g in m.groups.items():
            v=m.tri[g];lo=v.min((0,1));hi=v.max((0,1))
            if len(g)==28 and lo[2]>10.44 and hi[2]<11.201 and hi[1]<-16:
                pairs[tuple(np.round((lo+hi)*.5,3))]=g
        return pairs
    before,now=poles(source),poles(a)
    assert len(before)==56
    if a.level:assert set(before)-set(now)=={(-.9,-21.7,10.825)}
    better=0
    for key in sorted(before):
        found=key in now;src=a if found else source
        g=(now if found else before)[key]
        t=src.tri[g].copy();q=src.q[g].copy();sh=src.n[g].copy()
        changed=False
        for sign in (-1,1):
            sel=normal(t)[:,2]*sign>.999
            assert sel.sum()==6
            bad=np.sum(abs(area2(q[sel].astype('f2').astype('f8')))<1.e-12)
            if not bad:continue
            points=t[sel].reshape(-1,3);uv=q[sel].reshape(-1,2)
            _,k,inv=np.unique(points.round(5),axis=0,return_index=True,return_inverse=True)
            if len(k)!=8 or np.max(abs(uv[k][inv]-uv))>1.e-6:continue
            x,y=(points[k]-points[k].mean(0))[:,:2].T
            order=k[np.argsort(sign*np.arctan2(y,x))]
            p=points[order];u=uv[order]
            # Only affine isometries of the same chart. No extra atlas area or extra geometry.
            B=np.c_[p[:,:2]-p[:,:2].mean(0),np.ones(len(p))]
            if np.max(abs(B@np.linalg.lstsq(B,u,rcond=None)[0]-u))>2.e-6:continue
            orient=np.sign(area2(q[sel]).sum())
            tg=u[idx].reshape(-1,3,2)
            area=area2(tg.astype('f2').astype('f8')).reshape(-1,6)*orient
            quality=area.min(1)
            if quality.max()<1.e-12:continue
            win=idx[quality.argmax()]
            assert np.all(area2(u[win])*orient>1.e-12)
            assert abs(area2(u[win]).sum()-area2(q[sel]).sum())<1.e-12
            t[sel]=p[win];q[sel]=u[win];sh[sel]=flat(t[sel])
            changed=True;better+=int(bad)
        if not found or changed:
            if found:drop.append(g)
            parts.append(t);maps.append(q);shading.append(sh)
    print('railing',a.level,len(now),len(before),better,flush=True)
def body(root,out,k,l):
    a=Asset(root/'staged',root/'cache',k,j(root/'index.json')[k]['base'],l)
    ids,x,q,base=plinth(a)
    parts=[x];maps=[q];drop=[ids];shading=[flat(x)]
    def replace_raw(ix,axis,moves):
        t=a.tri[ix].copy()
        for old,new in moves:
            sel=abs(t[:,:,axis]-old)<.00002
            assert sel.any(),(ix[0],old)
            t[:,:,axis][sel]=new
        assert np.min((normal(t)*normal(a.tri[ix])).sum(1))>.99999
        drop.append(ix);parts.append(t);maps.append(a.q[ix]);shading.append(a.n[ix])
    replace_raw(a.group(12),1,[(-16.31,-16.265)])
    replace_raw(a.group(278),1,[(-16.75,-16.42)])
    replace_raw(a.group(289),0,[(-12.95,-12.62),(12.95,12.62)])
    replace_raw(a.group(300),1,[(15.85,15.52)])
    deck=next(g for i,g in a.groups.items() if len(g)==60 and a.tri[g,:,2].min()<.21)
    toe=deck[(a.tri[deck,:,2].max(1)<1.01)&((a.tri[deck,:,2].min(1)<.01)|(np.ptp(a.tri[deck,:,0],axis=1)>4.))]
    assert len(toe)==12,len(toe)
    replace_raw(toe,1,[(-16.25,-16.265)])
    t=parts[-1]
    t[:,:,1][abs(t[:,:,1]+21.65)<.0001]=-21.65
    t[:,:,2][abs(t[:,:,2]-1.)<.0001]=1.
    replace_raw(a.group(283),2,[(15.,15.014)])
    for fun in (join_corners,mitres,stair_tiles,east_quoins,transoms):fun(a,drop,parts,maps,shading)
    rail_posts(root,a,drop,parts,maps,shading)
    rep=a.write(out/'edits',np.concatenate(drop),np.vstack(parts),np.vstack(maps),np.vstack(shading),
             sections=np.repeat(np.arange(len(parts)),list(map(len,parts))))
    return dict(plinth=base,model=rep)
def glazing(root,out,k,l):
    f,w=fbx(root,k,l,'_Win')
    P=w.p.copy();d=[]
    for g in components(w.p,w.t,.0001):
        if w.tri[g,:,1].min()<17:continue
        ids=np.unique(w.t[g])
        N=w.n[g].mean(0)
        assert np.max(abs(w.n[g]-N))<.00001
        center=np.array([0.,15.35,0.])
        r=(w.p[ids]-center)@N
        assert np.ptp(r)<.0001 and abs(r.mean()-5.921)<.001
        P[ids]+=N*.051
        d.append(dict(first=int(g[0]),prior_radius=round(float(r.mean()),5),radius=round(float(r.mean()+.051),5)))
    assert len(d)==3
    rec=shift(f,w,out/'edits'/k/f.name,P,rigid=True)
    return dict(body=rec,panes=d)
def main(root,out):
    record=[]
    for l in [0,1]:
        rec=body(root,out,K,l);rec.update(glazing=glazing(root,out,K,l))
        record.append(rec);print(l,rec['plinth'],flush=True)
    save(out/'records'/(K+'.json'),record)
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
