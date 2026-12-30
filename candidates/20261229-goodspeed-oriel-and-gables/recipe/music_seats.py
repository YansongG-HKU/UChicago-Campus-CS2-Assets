"""Fit Goodspeed's jambs to the inner window backplates, support the light trim, and seat the chimney cap."""
from collections import defaultdict
from music_hall import *
from geo import group
from visibility_street import exposure
def change(d,out,l):
    a=asset(d,K,l);p=a.p.copy();f=a.tri;rec=defaultdict(list)
    ids=tags(f,(.001,))[0];core=ids==6
    body=soup(f[core]);assert core.sum()>10000
    # Only depth of the jamb changes. The window layer stays at the edge of the original reveal.
    for x,count in [(-6.4125,240),(6.3875,232),(-6.4675,22),(6.4425,22)]:
        take=np.flatnonzero(abs(p[:,0]-x)<.0001)
        assert len(take)==count
        xx=x-np.sign(x)*.018
        source=np.flatnonzero(abs(p[:,0]-xx)<.0001)
        assert len(source)
        p[take,0]=np.median(a.p[source,0])
        dist=np.min(np.abs(a.p[source,0]-xx))
        assert dist<1e-6
        rec['reveals'].append([x,float(p[take[0],0]),len(take)])
    retired=[]
    for g in np.unique(ids):
        if g==6:continue
        idx=np.flatnonzero(ids==g)
        t=f[idx];lo,hi=bounds(t);c=(lo+hi)*.5
        ix=np.unique(a.t[idx]);s=np.sign(c[0]);n=np.array([s,0,0])
        size=len(idx)
        if size==2:continue
        if size==12 and hi[2]<.29:
            # The false sill sits entirely inside opaque core material; test as one omission set below.
            assert abs(lo[2]-.14)<.00002
            retired.extend(map(int,idx));continue
        if size==12 and lo[2]<.1:continue
        q=a.p[ix];z=q@n
        rear=ix[abs(z-z.min())<1e-5]
        first,mm,_=body.cast(a.p[rear],np.broadcast_to(-n,(len(rear),3)))
        if size==144:
            assert np.max(abs(mm-.0675))<.00003 and len(rear)==12 and np.min(body.n[first]@n)>.9999
            p[ix]-=.06775*n
            rec['escutcheon'].append([int(g),len(ix),float(mm.min()),float(mm.max())])
            continue
        if size==60:gap=.045;role='arch'
        elif size==48:gap=.005;role='gable'
        elif size==12:gap=.020;role='course'
        else:raise ValueError([g,size])
        # For an arris sitting on the exact boundary of a window, one ray may see the inner return.
        # The masonry ring at that edge is verified separately at ± 1 mm.
        if not (np.abs(mm-gap)<.00003).all():
            points=np.vstack([a.p[rear]+np.eye(3)[axis]*eps for axis in (1,2)for eps in [-.001,.001]])
            fi,dist,_=body.cast(points,np.broadcast_to(-n,(len(points),3)))
            ok=((fi>=0)&(abs(dist-gap)<.00003)&(body.n[fi]@n>.9999)).reshape(4,-1)
            assert np.all(ok.any(0)),(g,role,mm,dist)
        p[rear]-=(gap+.00012)*n
        rec[role].append([int(g),len(rear),gap])
    assert len(retired)==19*12 and len(rec['gable'])==10
    cap=a.group(12587 if not l else 5539)
    lid=cap[f[cap,:,2].min(1)>23.72]
    v=np.unique(a.t[lid]);assert len(lid)==2 and len(v)==4
    p[v,2]=23.735
    extras=[];qextras=[]
    if not l:
        # Replace the two top triangles around the soot inset with an annulus, interpolating
        # the stone from its existing affine tile. Keep the soot polygon itself.
        plate=a.group(12593)
        p[np.unique(a.t[plate]),2]=23.735
        xy=p[a.t[lid],:2].reshape(-1,2);tex=a.q[lid].reshape(-1,2)
        poly=sh.union_all(sh.polygons(p[a.t[lid],:2]));inset=sh.union_all(sh.polygons(p[a.t[plate],:2]))
        mat=np.linalg.lstsq(np.c_[xy,np.ones(len(xy))],tex,rcond=None)[0]
        assert abs(np.c_[xy,np.ones(len(xy))]@mat-tex).max()<1e-7
        r=planar(triang(sh.difference(poly,inset)),23.735)
        assert len(r)==8
        extras.append(r);qextras.append(r[:,:,:2]@mat[:2]+mat[2])
        rec['inset']=dict(inside_m2=inset.area,cap_m2=poly.area,children=len(r))
    t=p[a.t];shifted=np.flatnonzero((t!=f).any((1,2)))
    keep=np.setdiff1d(shifted,lid if not l else [])
    write_t=np.vstack([t[keep],*extras]);uv=np.vstack([a.q[keep],*qextras]);norm=flat(write_t)
    # Preserve normals on parallel surfaces.
    same=(normal(t[keep])*normal(f[keep])).sum(1)>.999999999
    norm[np.flatnonzero(same)]=a.n[keep[same]]
    assert np.min((normal(t[keep])*normal(f[keep])).sum(1))>.935
    # Every ray from the omitted group must encounter opaque masonry in the surviving shell.
    alltri=np.vstack([t,*extras]);drop=set(retired)|set(map(int,lid if not l else []))
    front,back=exposure(soup(alltri),np.array(retired),8,24,drop=drop)
    assert not (front+back).any(),np.unique(ids[np.array(retired)[front+back>0]])
    rec['enclosed']=dict(front=int(front.sum()),back=int(back.sum()),removed=retired,grid=8,azimuths=24)
    remove=np.union1d(shifted,list(drop)).astype(int)
    info=a.write(out/'edits',remove,write_t,uv,norm,eps=1e-9)
    savej(out/'records'/(K+f'-{l}.json'),dict(operations=rec,export=info))
    print(l,info,flush=True)
if __name__=='__main__':
 for l in [1,0]:change(Path(sys.argv[1]),Path(sys.argv[2]),l)
