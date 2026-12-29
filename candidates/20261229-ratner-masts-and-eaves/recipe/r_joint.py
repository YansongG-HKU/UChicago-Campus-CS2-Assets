"""Wall datum, feet and frame contacts for the measured Ratner parts."""
from r_elevate import *
from r_anchors import shoes,replace_stays
from r_folds import parapet,cheeks,soffit
import shapely as sh
from surface import area2
from geo import readmesh,flat
from building_parts import planar
from window_match import support
def contact(a,t,p,info,l):
    # Affine restriction to the outside of the sloped glass. Keep the
    # outermost face and both nominal profile widths at each cross-section.
    frames=[];sets=[[],[],[]]
    for g,ix in a.groups.items():
        part=t[ix].copy()
        lo,hi=bounds(part)
        if lo[0]<28.6:continue
        leg=lo[0]<28.9 and 12.7<hi[2]<12.9 and hi[1]-lo[1]<.28
        bar=29.<lo[0]<30.1 and hi[1]-lo[1]>40 and .125<hi[2]-lo[2]<.14
        if not leg and not bar:continue
        u=part[:,:,0]-incline(part[:,:,2])
        for e in ([part[:,:,2]<1.,part[:,:,2]>11.]if leg else [np.ones_like(u,bool)]):
            s=u[e];b,c=s.min(),s.max()
            assert -.112<b<-.004 and .12<c<.18,(g,b,c)
            part[e,0]+=(.00016-b)*(c-s)/(c-b)
        t[ix]=part
        frames.append([g,'post'if leg else 'transom',len(ix)])
    assert len(frames)==22
    # Sheets have a distinct open return and a trim wrapped 35 mm past
    # the pane. Move only the hidden 35 mm rear edge, retain the section outside.
    for i,(id0,ctr,x,z)in enumerate([(472,30.,29.27,.22149),(474,-37.,29.27,.22149),(500,-5.,30.50,.40149)]):
        z1=z+2.85
        ix=win_idx(p,id0,ctr,x,z)
        y0,y1=sorted([float(v)for v in (ix[:,1].min(),ix[:,1].max())])
        near=((t[:,:,0]>x-.131)&(t[:,:,0]<x+.106)&(t[:,:,1]>y0-.046)&(t[:,:,1]<y1+.046)&(t[:,:,2]>z-.046)&(t[:,:,2]<z1+.046)).all(1)
        offset=t[:,:,0]-x
        rear=near&(np.abs(offset+.13)<.00005).any(1)
        metal=near&~rear&((np.abs(offset+.035)<.00005)|(np.abs(offset)<.00005)|(np.abs(offset-.105)<.00005)).all(1)
        assert rear.sum()==10,(i,rear.sum())
        m=metal[:,None]&(np.abs(offset+.035)<.00005)
        t[m,0]=x+.00016
        t[metal[:,None]&(abs(offset)<.00005),0]=x+.02637
        shield=rear[:,None]&(np.abs(offset+.13)<.00005)
        if i<2:
            t[shield,0]=incline(t[shield,2])+.00017
        else:
            t[shield,0]=30.33017
        sets[i]=dict(centre=ctr,width=y1-y0,outer=x,pane=id0,rear=np.flatnonzero(rear).tolist(),metal=np.flatnonzero(metal).tolist())
    # The door sill and the simplified centre posts must sit outboard of
    # the central screen at x=30.33. The screen itself is unchanged.
    at=((t[:,:,0]>30.30)&(t[:,:,0]<30.76)&(t[:,:,2]<3.28)&(t[:,:,1]>-8.06)&(t[:,:,1]<-1.94)).all(1)
    m=(abs(t[:,:,0]-30.325)<.00004)|(abs(t[:,:,0]-30.3125)<.00004)
    mask=at[:,None]&m
    t[mask,0]=30.33019
    # Reuse the existing 4.10 m sills rather than installing separate bases.
    built=[]
    for g,s in a.groups.items():
        if len(s)!=12:continue
        u=t[s];lo,hi=bounds(u)
        if abs(lo[0]-29.095)>.0001 or abs(lo[2]-.14149)>.0001:continue
        assert abs(hi[1]-lo[1]-4.1)<.0001 and abs(hi[2]-.22149)<.0001
        toe=u[:,:,2]<.17
        u[toe,2]=0.
        rear=u[:,:,0]<29.11
        u[rear,0]=incline(u[rear,2])+.00017
        t[s]=u
        built.append(int(g))
    assert len(built)==2
    info['sills']=built
    info['frames']=frames;info['doors']=sets
    info['sill_and_posts']=np.where(mask.any(1))[0].tolist()
def win_idx(p,i,y,x,z):
    ix=p[i:i+2].reshape(-1,3)
    assert abs((ix[:,1].min()+ix[:,1].max())*.5-y)<.0001 and abs(ix[:,0]-x).max()<.0001 and abs(ix[:,2].min()-z)<.0001
    return ix
def quv(t,lo=.018,sz=.20,off=.50):
    # Use the same steel tile and dark/brick bands as the adjacent surfaces.
    n=normal(t)
    d=np.eye(3)[np.argmin(abs(n),axis=1)]
    x=np.cross(n,d);x/=np.linalg.norm(x,axis=-1,keepdims=True)
    q=t@np.stack([x,np.cross(n,x)],2)
    q-=q.min(1,keepdims=True);q/=q.max(1,keepdims=True)
    q*=sz;q+=[lo,lo+off]
    return q
def cap_union(a,t,drop,more,info):
    # One downward face over the actual footprint union. The pole tips do
    # protrude beyond the octagon at the low corners. Do not remove them.
    toes={}
    for i in [-48.,-26.,10.,30.,50.]:
        prior=[]
        for g,x in a.groups.items():
            s=t[x]
            lo,hi=bounds(s)
            if len(x)not in(20,28)or lo[2]>.000001 or lo[0]<-17.31 or hi[0]>-10.29 or lo[1]<i-1.51 or hi[1]>i+1.51:continue
            sole=x[s[:,:,2].max(1)<.00001]
            if len(sole):prior+=list(map(int,sole))
        assert len(prior)==18,(i,prior)
        prev=sh.union_all(sh.polygons(t[prior,:,:2]))
        xyz=planar([sh.get_coordinates(g)[:3]for g in sh.get_parts(sh.constrained_delaunay_triangles(sh.set_precision(prev,1e-10)))],0.,sign=-1)
        assert np.max(abs(normal(xyz)[:,2]+1.))<1e-7
        lost=sh.area(sh.symmetric_difference(prev,sh.union_all(sh.polygons(xyz[:,:,:2]))))
        assert lost<1e-8
        drop.update(prior)
        more.append((xyz,quv(xyz,.016,.438,0.)))
        toes[str(i)]=dict(removed=prior,new=len(xyz),actual_m2=prev.area,symmetric_difference_m2=float(lost))
    info['plinth']=toes
def skirts(p):
    # Restore the 50 mm continuous fascia above each strip. Rise
    # measured from the clerestory top to the lower edge of the fascia.
    skin=[]
    for start,sign in [(0,1),(48,-1),(186,1),(234,-1)]:
        faces=p[start:start+48]
        x=np.linspace(-23.695,30.305,25)
        rows=[]
        for u in x:
            pts=faces[abs(faces[:,:,0]-u)<.00005]
            assert np.ptp(pts[:,2])>.9999
            rows.append(pts[pts[:,2].argmax()])
        q=np.array(rows);b=q.copy();b[:,2]+=.05
        for i in range(24):
            j=i+1
            skin.extend([[q[i],q[j],b[j]],[b[j],b[i],q[i]]]if sign==1 else [[q[j],q[i],b[i]],[b[i],b[j],q[j]]])
    return np.array(skin)
def write_edit(a,t,drop,more,dest):
    keep=np.ones(len(t),bool);keep[list(drop)]=False
    move=keep&(a.tri!=t).any((1,2))
    retire=np.where(~keep|move)[0]
    raw=t[move]
    v=np.sum(flat(raw)*a.n[move],axis=2)
    assert v.min()>.02,(v.min(),np.where(move)[0][np.argmin(v.min(1))])
    n=a.n[move].copy()
    upd=np.any(np.abs(normal(a.tri[move])-normal(raw))>2e-7,1)
    n[upd]=flat(raw[upd])
    z=np.vstack([raw]+[e[0]for e in more]);q=np.vstack([a.q[move]]+[e[1]for e in more])
    labels=np.concatenate([np.zeros(len(raw),'i4')]+[np.full(len(x[0]),i+1)for i,x in enumerate(more)])
    frames=np.vstack([n,flat(z[len(n):])])if more else n
    m=a.write(dest/'edits',retire,z,q,frames,labels,eps=1.e-9)
    print('rewrite',a.name,m['before'],m['after'],m['after_topology'],flush=True)
    return m
def run(d,out,l,write=True):
    a,w,t,p,r=original(d,l)
    # Restore the exact end lines for the roof return and both fasciae.
    # Their coordinates differ by a few micrometres after FBX conversion.
    eave=(abs(t[:,:,0]+23.695)<.00005)|(abs(t[:,:,0]-30.305)<.00005)
    for y in [-58.,-16.,2.,58.]:
        snap=eave&(abs(t[:,:,1]-y)<.00005)
        t[snap,1]=y
    side=(abs(t[:,:,0]+23.695)<.00005)&(abs(t[:,:,2]-8.13424)<.00003)
    t[side,2]=8.13424
    contact(a,t,p,r,l)
    drop=set();more=[]
    for plate in shoes(d,l,a,w,t,r):more.append((plate,quv(plate)))
    if l==0:cap_union(a,t,drop,more,r)
    else:
        # Recover the three treads and trimmed threshold from the near tier.
        near=asset(d,K,0);g=near.group(14129,14134,14139,14144)
        replace_stays(near,a,more,drop,r)
        q=near.tri[g].copy()
        assert len(g)==48 and q[:,:,2].min()<.042 and abs(q[:,:,2].max()-.40149)<.00005
        mask=abs(q[:,:,0]-30.325)<.00005
        q[mask,0]=30.33019
        q[q[:,:,2]<.095,2]=0.
        drop.update(a.group(2157).tolist())
        more.append((q,near.q[g]))
        r['entry_walk']=g.tolist()
    for fn in [skirts(p)]:
        more.append((fn,quv(fn)))
    for patch,fit in [(cheeks(p),(.022,.444,0.)),(soffit(a),(.526,.445,-.50)),(parapet(a,t,l),(.023,.196,.50))]:
        more.append((patch,quv(patch,*fit)))
    r['extras']=[len(x)for x,y in more]
    if write:
        r['body']=write_edit(a,t,drop,more,out)
        r['win']=write_edit(w,p,set(),[],out)
        savej(out/('fit%d.json'%l),r)
    parts=np.vstack([np.delete(t,list(drop),axis=0)]+[x for x,y in more])
    reports(parts,p)
    return a,w,t,p,parts
if __name__=='__main__':
    for l in [1,0]:run(P(sys.argv[1]),P(sys.argv[2]),l,sys.argv[2]!='test')
