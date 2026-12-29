"""Join the four overlapping winter garden walls to the *underside* of the actual vaults."""
from geo import *
from surface import Asset
from building_parts import soup,planar,oriented
from components import topology
from planeaudit import test
from precision import orient,overlap
import shapely as sh
K=key('BoothHarperCenter')
def side(pts,low,axis,sign):
    # The upper edge is already subdivided. Retain every roof edge exactly.
    j=1-axis
    a=pts[np.argsort(pts[:,j])]
    assert np.ptp(pts[:,axis])<.00001 and np.min(np.diff(a[:,j]))>.05
    p=sh.Polygon([[a[0,j],low],[a[-1,j],low]]+a[::-1][:,[j,2]].tolist())
    assert sh.is_valid(p)
    xy=[sh.get_coordinates(t)[:3][:,::(1 if axis==0 else -1)]for t in sh.get_parts(sh.constrained_delaunay_triangles(p))]
    s=planar(xy,a[0,axis],axis,sign)
    assert len(s)==len(pts),(len(s),len(pts))
    return s
def shape(a):
    t=a.tri;nn=normal(t)
    u=t[:,:,2].min(1)>12.
    v=t[:,:,2].min(1)>25.255
    caps=v&(abs(nn[:,2])<1.e-5)
    wall=(~u)|(v&(nn[:,2]>.9999))
    assert wall.sum()==48 and caps.sum()==[128,64,16][a.level]
    retained=~(wall|caps)
    q=t[retained].copy()
    underside=nn[retained,2]<-.00001
    p=q[underside].copy()
    lo=t.min((0,1));hi=t.max((0,1))
    rim=((p[:,:,2]>25.25)&((abs(p[:,:,:2]-lo[:2]).min(2)<.00001)|(abs(p[:,:,:2]-hi[:2]).min(2)<.00001)))
    # Each outermost strip is planar. Its slope is measured from the
    # adjoining ring of the source at this LOD, independently of the others.
    lo=lo.round(4);hi=hi.round(4)
    base=lo[2]
    for i in range(3):
        for lim in (lo[i],hi[i]):
            q[abs(q[:,:,i]-lim)<.000009,i]=lim
    p=q[underside].copy()
    internal=np.unique(t[wall].reshape(-1,3).round(4),axis=0)
    throat=np.array([np.unique(internal[:,h])[[1,-2]]for h in (0,1)]).T
    assert abs(throat[0,0]-lo[0]-.06)<.00001 and abs(throat[1,1]-hi[1]+.06)<.00001
    normals=normal(p)
    blade=normals[rim.any(1)]
    slope=np.median(np.linalg.norm(blade[:,:2],axis=1)/abs(blade[:,2]))
    assert .24<slope<.49
    width=np.maximum(throat[0]-p[:,:,:2],p[:,:,:2]-throat[1]).max(2)
    assert np.allclose(rim,width>0)
    # Where two adjacent vaults meet there is a ridge at the midpoint.
    # One common perimeter node becomes three inner nodes. Split the two
    # oblique faces along that ridge. No cut is taken through the roof skin.
    p[rim,2]=25.2584-slope*.06
    p[:,:,:2]=np.clip(p[:,:,:2],*throat)
    crest=(lo[:2]+hi[:2])*.5
    extra=[]
    for i,k in zip(*np.where(rim)):
        middle=np.where(abs(p[i,k,:2]-crest)<.00001)[0]
        if not len(middle):continue
        ax=int(middle[0]);h=crest[ax];sg=np.sign(p[i,:,ax].mean()-h)
        assert abs(sg)>0
        p[i,k,ax]=h+.06*sg
        if abs(normals[i,ax])<.1:continue
        end=p[i,k].copy();end[ax]=h;end[2]=25.2584
        which=np.where((abs(q[underside][i,:,ax]-h)<.00001)&(q[underside][i,:,2]>25.25))[0]
        which=which[which!=k]
        if not len(which):continue
        assert len(which)==1,(i,k,p[i])
        e=np.stack([end,p[i,k],p[i,which[0]]])
        if normal(e[None])[0]@normals[i]<0:e=e[::-1]
        extra.append(e)
    assert len(extra)==8
    drift=float(abs(((p-q[underside])*normals[:,None]).sum(2)).max())
    assert drift<.000008,drift
    q[underside]=p
    added=[np.array(extra)]
    old_outer=0.;new_outer=0.
    for ix in (0,1):
        for j,sign in enumerate([-1,1]):
            for inner in (False,True):
                rr=(q[:,:,2]>(25.2 if inner else 25.29))&(underside[:,None]==inner)
                lim=throat[j,ix] if inner else [lo,hi][j][ix]
                v=rr&(abs(q[:,:,ix]-lim)<.00001)
                pts=np.unique(q[v],axis=0)
                if inner:
                    p0=added[0].reshape(-1,3)
                    pts=np.unique(np.vstack([pts,p0[abs(p0[:,ix]-lim)<.00001]]),axis=0)
                tri=side(pts,base,ix,-sign if inner else sign)
                if not inner:
                    old=t[wall|caps];hit=(abs(old[:,:,ix]-lim)<.00001).all(1)
                    def area(t):return sh.union_all(sh.polygons(np.delete(t,ix,axis=2)))
                    aa,bb=area(old[hit]),area(tri)
                    old_outer+=aa.area;new_outer+=bb.area
                    assert sh.symmetric_difference(aa,bb).area<.00039
                added.append(tri)
    outside=np.array([[lo[0],lo[1]],[hi[0],lo[1]],[hi[0],hi[1]],[lo[0],hi[1]]])
    inside=np.array([[x,y]for x,y in [[throat[0,0],throat[0,1]],[throat[1,0],throat[0,1]],[throat[1,0],throat[1,1]],[throat[0,0],throat[1,1]]]])
    plate=sh.Polygon(outside,[inside])
    added.append(planar([sh.get_coordinates(s)[:3]for s in sh.get_parts(sh.constrained_delaunay_triangles(plate))],base,2,-1))
    block=np.vstack(added)
    # Replace glass-only cells that belonged to the retired wall and its overlapping edges.
    # The other original UVs remain exact. No main material texture is used on _Gls.
    assert len(block)==np.sum(~retained)-16
    g=[68,36,19][a.level]
    cells=np.array([[x,y]for y in range(g)for x in range(g)])
    xy=cells.copy()
    for dt in ('f2','f4'):
        # Some legacy slivers were repacked off the original pitch.
        old=sh.polygons(a.q[retained].astype(dt).astype('f8'))
        boxes=sh.box(*np.c_[(xy+.06)/g,(xy+.94)/g].T)
        i,_=sh.STRtree(old).query(boxes,predicate='intersects')
        xy=np.delete(xy,np.unique(i),axis=0)
    assert len(xy)>=len(block),(len(xy),len(block))
    s=block
    e=np.roll(s,1,axis=1)-s
    i=np.linalg.norm(e,axis=2).argmax(1);i0=np.arange(len(i))
    unit=e[i0,i];unit/=np.linalg.norm(unit,axis=1,keepdims=True)
    axes=np.stack([unit,np.cross(normal(s),unit)],axis=2)
    uv=s@axes;uv-=uv.min(1,keepdims=True)
    uv/=(uv.max(1,keepdims=True))
    uv=(xy[:len(uv),None]+.085+.83*uv)/g
    z=np.vstack([q,block]);uv=np.vstack([a.q[retained],uv])
    assert np.all(orient(uv)[len(q):]>0)
    for dtype in ('f4','f2'):
        half=uv.astype(dtype).astype('f8')
        assert np.min(orient(half)*orient(uv))>0 and np.min(abs(orient(half)))>2.e-9
        assert overlap(half)['pairs_gt_1e_minus_9']==0
    obj=soup(z)
    assert not any(topology(obj.p,obj.t,1.e-5).values()),topology(obj.p,obj.t,1.e-5)
    metrics=dict(outer_before=old_outer,outer_after=new_outer,slope=slope,rim_nodes=int(np.unique(p[rim],axis=0).shape[0]),
       removed_endcaps=int(caps.sum()),removed_sides=int(wall.sum()),new_sides_and_base=len(block)-len(extra),ridge_splits=len(extra),plane_error_m=drift)
    for name,s in [('source',soup(t)),('target',obj)]:
        ee=test(s)
        metrics[name]={k:[v['count'],v['pairwise_m2']]for k,v in ee.items()}
    print(a.level,metrics,flush=True)
    assert metrics['target']['same'][0]==metrics['target']['opposed'][0]==0
    return z,uv,np.vstack([a.n[retained],flat(block)]),metrics
def run(d,out):
    for l in (0,1,2):
        a=Asset(d/'staged',d/'cache',K,'BoothHarperCenter',l,'_Gls')
        t,q,n,m=shape(a)
        info=a.write(out/'edits',np.arange(len(a.t)),t,q,n,eps=1.e-8)
        assert not any(info['after_topology'].values())
        savej(out/'records'/('vault'+str(l)+'.json'),dict(edit=info,audit=m))
if __name__=='__main__':run(P(sys.argv[1]),P(sys.argv[2]))
