"""Local repairs of the Mansueto connector. Model-space m, no claim of surveyed junction details."""
from geo import *
from building_parts import box,solid,soup,oriented
from surface import Asset,topology
from precision import overlap
from support_scan import clusters
from uv_study import footprint
from vertex_move import pierce
from visibility import cover
from planeaudit import test
from fbx_helpers import node
K=key('MansuetoLibrary')
C=-8.71975
Y=8.18025
X=1.8288
Z=3.4425
# Coordinates at either side of the interrupted glass band. Take the intersection of
# the existing two fragments with the measured connector roof, not an ideal ellipse.
def edge(y):
    return 4.21220+(2.50399-4.21220)*(y-5.9143)/(7.7358-5.9143)
J=5.9143+(Z-4.2122)*(7.7358-5.9143)/(2.50399-4.2122)
def project_uv(t):
    n=normal(t);axis=np.argmax(abs(n),1)
    xy=np.stack((t[np.arange(len(t))[:,None],np.arange(3)[None,:],(axis[:,None]+1)%3],
                 t[np.arange(len(t))[:,None],np.arange(3)[None,:],(axis[:,None]+2)%3]),2)
    lower=xy.min(1);delta=np.ptp(xy,axis=1)
    assert delta.min()>1.e-7
    q=(xy-lower[:,None])/delta[:,None]
    rev=n[np.arange(len(t)),axis]<0
    q[rev,:,0]=1.-q[rev,:,0]
    assert (np.linalg.det(q[:,1:]-q[:,:1])>1.e-7).all()
    return q
def tile(t,v=.12):
    return [.824,v-.041]+project_uv(t)*[.152,.082]
def glass_uv(a,t):
    # The model has no material, video or texture object on this separate CS2 glass layer.
    assert all(v.id not in (b'Material',b'Video',b'Texture')for v in node(a.root,'Objects').elems)
    for dim in [64,32,16,8]:
        mask=footprint(np.vstack((a.q,a.q.astype('f4').astype('f2').astype('f8'))),4096,dim,4)
        slots=np.argwhere(~mask)[:,::-1]
        if len(slots)>=len(t):break
    assert len(slots)>=len(t)
    # Use the longest edge as u. This also resolves the thin glass returns after half precision.
    e=np.roll(t,-1,axis=1)-t
    lengths=np.linalg.norm(e,axis=2)
    ii=np.arange(len(t));u=e[ii,np.argmax(lengths,axis=1)]/lengths.max(1)[:,None]
    v=np.cross(normal(t),u)
    xy=np.stack(((t*u[:,None]).sum(2),(t*v[:,None]).sum(2)),axis=2)
    xy=(xy-xy.min(1)[:,None])/np.ptp(xy,axis=1)[:,None]
    uv=(slots[:len(t),None,:]+.18+.64*xy)*dim/4096.
    z=np.vstack((a.q,uv))
    for dt in ['f4','f2']:
        v=uv.astype('f4').astype(dt).astype('f8')
        assert np.min(np.linalg.det(v[:,1:]-v[:,:1]))>2.e-9
        r=overlap(z.astype('f4').astype(dt).astype('f8'))
        assert r['pairs_gt_1e_minus_9']==0,r
    return uv,dim
def connection(d,l):
    g=Asset(d/'staged',d/'cache',K,'MansuetoLibrary',l,'_Gls')
    a=asset(d,K,l)
    assert np.min(np.linalg.norm(g.p-[1.8325,5.9143,4.2122],axis=1))<.0002
    assert np.min(np.linalg.norm(g.p-[1.99,Y+.0225,Z],axis=1))<.0002
    assert np.min(np.linalg.norm(a.p-[-2.05,Y,3.48],axis=1))<.0002
    assert np.min(np.linalg.norm(g.p-[1.8325,7.7358,2.50399],axis=1))<.0003
    # Two dome infills follow the adjacent measured slope. Bridge panels and cap rails do
    # not move the old glass. The side infills stop under the roof rail.
    glass=[];steel=[]
    A=5.973 if l else 5.997;B=J-.006
    def rim(x0,x1,outline,inner):
        import shapely as sh
        poly=sh.orient_polygons(sh.Polygon(outline,[inner]))
        assert poly.is_valid
        pts=sh.get_coordinates(sh.get_parts(sh.constrained_delaunay_triangles(poly))).reshape(-1,4,2)[:,:3]
        from building_parts import planar
        result=[planar(pts,x0,0,-1),planar(pts,x1,0,1)]
        sides=[]
        for boundary in [poly.exterior,*poly.interiors]:
            q=sh.get_coordinates(boundary)[:-1]
            a=np.c_[np.full(len(q),x0),q]
            b=np.c_[np.full(len(q),x1),q]
            for i in range(len(q)):
                j=(i+1)%len(q);sides.extend([[a[i],a[j],b[j]],[b[j],b[i],a[i]]])
        result.append(np.array(sides))
        # A thin lip, outside the glass thickness, closes the 0.3 mm lateral clearance.
        # The lip is part of the same frame, with no duplicate side caps.
        xout= x1 if x0>0 else x0
        xlip= xout-np.sign(xout)*.009
        hole=sh.get_coordinates(poly.interiors[0])[:-1]
        lip=hole+(hole.mean(0)-hole)*.012
        t=np.vstack(result)
        dst=np.c_[np.full(3,xout),hole]
        newend=np.c_[np.full(3,xout),lip]
        for old,new in zip(dst,newend):
            ends=(abs(t-old)<1.e-8).all(2)
            t[:len(pts)*2][ends[:len(pts)*2]]=new
        nt=t[len(pts)*2+len(outline)*2:]
        nt[abs(nt[:,:,0]-xout)<1.e-7,0]=xlip
        extra=[]
        a=np.c_[np.full(3,xlip),hole]
        b=newend
        if xout<0:a,b=b,a
        for i in range(3):
            j=(i+1)%3;extra.extend([[a[i],a[j],b[j]],[b[j],b[i],a[i]]])
        t=np.vstack((t,extra))
        assert not any(topology(t.reshape(-1,3),np.arange(len(t)*3).reshape(-1,3)).values())
        return t
    # A top-following band at the actual two tube ends. The short bridge glazing
    # stops before the existing bars, which carry the next steel/glass modules.
    for sign in (-1,1):
        left,right=sorted([sign*.004,sign*(X-.006)])
        p=np.array([[left,A,edge(A)+.025*(abs(left)<.01)],[right,A,edge(A)+.025*(abs(right)<.01)],
                    [right,B,Z+.006],[left,B,Z+.006]])
        r=np.vstack([p,p-[0,0,.035]])
        tri=r[[[0,1,2],[0,2,3],[4,6,5],[4,7,6],[0,4,5],[0,5,1],[1,5,6],[1,6,2],[2,6,7],[2,7,3],[3,7,4],[3,4,0]]]
        glass.append(tri)
        xt=X-.030
        xa,xb=sorted([sign*(xt-.033),sign*(xt+.033)])
        low=Y-.049
        u=J+.178;v=low-.078
        inside=[(u,3.323),(v,edge(v)+.056),(v,3.323)]
        outside=[(J+.014,3.4072),(low,3.4072),(low,edge(low)-.055)]
        steel.append(rim(xa,xb,outside,inside))
        x=sign*xt
        glass.append(solid([(u+.0012,3.3227),(v-.0003,edge(v)+.0569),(v-.0003,3.3227)],x-.016,x+.016,0))
        # Two narrow returns align with the existing transverse frame and jamb.
        xm,xp=sorted([sign*1.8321,sign*2.0022])
        glass.append(box([xm,Y-.079,edge(Y-.079)+.003],[xp,Y-.050,3.255]))
    glass.append(box([-X+.007,J+.007,Z-.035],[X-.007,Y+.016,Z]))
    # Follow the existing diamond-profile beam at the upper support and seat a
    # flat transom above its highest corner. Frame ends reach both old rafters.
    steel.append(box([-1.99,Y-.049,3.3448],[1.99,Y+.020,3.4072]))
    steel.append(box([-1.83,J-.04,3.315],[1.83,J+.023,3.405]))
    for h in [-1.795,0.,1.795]:
        y0=5.91065
        p=[(y0,edge(y0)-.110),(J,edge(J)-.110),(J,edge(J)-.036),(y0,edge(y0)-.036)]
        steel.append(solid(p,h-.031,h+.031,0))
    # Crosspiece just below the first slope where the old tubular and diamond bars end.
    # Stay clear of the intact pane on the far side of that bar.
    stop=A-.0003
    y0=5.923
    ledge=[(y0,edge(y0)-.102),(stop,edge(stop)-.102),(stop,edge(stop)+.008),(y0,edge(y0)+.023)]
    for u in (-1,1):
        x0,x1=sorted((u*.030,u*1.765))
        steel.append(solid(ledge,x0,x1,0))
    # The 110 mm frame, 90 mm door stile and 95 mm corner post are taken from the
    # existing beam ends. Re-use the front glazing thickness and jamb positions.
    f=27.98025
    for sign in (-1,1):
        upper=[(2.76515,.05515),(3.25485,.05515),(3.25485,1.79485),(3.16015,1.79485),(3.16015,1.75485),(2.76515,1.75485)]
        glass.append(solid([(z,x*sign)for z,x in upper],f-.016,f+.016,1))
        u,v=sorted([1.90515*sign,2.00235*sign])
        glass.append(box([u,f-.016,.40515],[v,f+.016,3.25485]))
        steel.append(box([u-.0003,f-.024,.3198],[v+.0003,f+.024,.405]))
    # Match the underside of the top glazing to the existing transverse beam.
    steel.append(box([-2.002,f-.032,3.3448],[2.002,f+.006,3.4072]))
    return a,g,np.vstack(steel),np.vstack(glass)
def bearings(a,l):
    # Other reading tables use a flat pedestal pair. Match their material,
    # 160 mm end plate thickness and stop against the underside of each of the three tops.
    ends=[]
    plate=None;top=[]
    for i,ix in a.groups.items():
        if len(ix)!=12:continue
        lo,hi=bounds(a.tri[ix])
        if abs(lo[2]-.86)<.00001 and abs(hi[2]-.98)<.00001 and abs(hi[0]-lo[0]-1.8)<.0001:top.append((lo,hi))
        if abs(lo[0]+27.98)<.0001 and abs(hi[0]+27.82)<.0001:plate=a.q[ix].mean((0,1))
    assert len(top)==3
    for lo,hi in top:
        for x in (lo[0]+.24,hi[0]-.24):
            ends.append(box([x-.08,lo[1]+.1,.2498],[x+.08,hi[1]-.1,.8602]))
    return np.vstack(ends),plate
def relief(a,ids,p,records):
    # Thin extruded pieces at the foot of the dome share a common relief plane
    # per piece. Extend only their rear vertices to the local supporting concrete.
    chosen=[]
    for i in np.unique(ids):
        if i==0:continue
        ix=np.flatnonzero(ids==i);lo,hi=bounds(a.tri[ix])
        if lo[2]>.2 and hi[2]<.60:chosen.append(int(i))
    assert len(chosen)==19
    m=Mesh(a.p,a.t[~np.isin(ids,chosen)])
    for i in chosen:
        ix=np.flatnonzero(ids==i);t=a.tri[ix]
        w=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]);u=normal(t)[w[:,2].argmax()]
        assert .84<u[2]<.98
        v=np.unique(a.t[ix])
        dot=a.p[v]@u
        assert abs(np.ptp(dot)-.022)<2.e-5
        back=v[dot<dot.mean()]
        assert len(v)==len(back)*2
        f,z,_=m.cast(a.p[back],np.broadcast_to(-u,(len(back),3)))
        assert np.all(f>=0)and z.min()>0. and z.max()<.25,(i,z)
        delta=float(np.quantile(z,.2)+.0006)
        p[back]-=delta*u
        records['relief'].append([i,len(back),round(float(z.min()),6),round(float(z.max()),6),round(delta,6),int(np.sum(z<delta))])
    for i in [32869,32875,32889,32895]:
        ix=a.group(i)
        v=np.unique(a.t[ix]);end=v[p[v,1]<28.03]
        assert len(end)==4 and np.max(abs(p[end,1]-28.01525))<.00001
        p[end,1]=27.99625
        records['pulls_to_glass'].append([int(i),len(end),28.01525,27.99625])
def furniture(a,l):
    ids=tags(a.tri,(.001,))[0]
    p=a.p.copy()
    records=defaultdict(list)
    for i in np.unique(ids):
        if i==0:continue
        ix=np.flatnonzero(ids==i)
        lo,hi=bounds(a.tri[ix]);kind=None
        if abs(lo[2]-.69)<.00001 and len(ix)==12:
            kind='seat_to_back';target=.685
        elif abs(lo[2]-.30)<.00001 and hi[2]>=1.3 and lo[1]<6:
            kind='room_to_slab';target=.2498
        elif abs(lo[2]-2.80)<.00001 and len(ix)==12:
            kind='top_to_partition';target=2.7498
        if kind:
            v=np.unique(a.t[ix]);lower=v[abs(a.p[v,2]-lo[2])<1.e-5]
            assert len(lower)>1
            p[lower,2]=target
            records[kind].append([int(i),len(lower),*np.round((lo+hi)[:2]/2,3).tolist(),float(lo[2]),target])
    assert len(records['room_to_slab'])==14 and len(records.get('seat_to_back',[]))==[96,0][l]
    # Meet the centre mullion at x=55 mm rather than leaving the trim 5-15 mm short.
    for i,ix in a.groups.items():
        lo,hi=bounds(a.tri[ix])
        if lo[1]<27.90 or len(ix)!=12 or not 1.699<hi[0]-lo[0]<1.73:continue
        v=np.unique(a.t[ix]);e=v[abs(p[v,0])<.071]
        if len(e)!=4:continue
        p[e,0]=np.sign(p[e,0])*(.056 if lo[2]<.28 else .055)
        records['door_end'].append([int(i),len(e)])
    assert len(records['door_end'])==6,records['door_end']
    if not l:relief(a,ids,p,records)
    ti=p[a.t]
    ii=np.flatnonzero((ti!=a.tri).any((1,2)))
    # Only axis-aligned bottom edges move. Do not change a smooth edge's normal.
    assert np.min((normal(ti[ii])*normal(a.tri[ii])).sum(1))>.9999995
    return records,ii,ti[ii]
def walls(a,g):
    # Existing glass-infill panels run into the two continuous diamond-section rails
    # and the posts. Stop .15 mm short of each extreme and close the 95 mm upper slit.
    panes=[];tags=[]
    for i,ix in sorted(g.groups.items()):
        lo,hi=bounds(g.tri[ix])
        if not (len(ix)==12 and lo[1]>8.18 and abs(lo[2]-.175)<.00001 and abs(hi[2]-3.225)<.00001):continue
        assert abs(hi[1]-lo[1]-1.966)<1.e-5
        assert abs(abs(lo[0]+hi[0])-4.10)<1.e-5
        t=g.tri[ix].copy();y=t[:,:,1];z=t[:,:,2]
        y[y<lo[1]+.2]+=.04065
        y[y>hi[1]-.2]-=.04065
        z[z<.5]=.40515
        z[z>3.]=3.31985
        panes.extend(t);tags.extend(ix)
    assert len(panes)==240
    # Glazing stops at the rail faces. Split the door lights at their own solid
    # crossbars. Keep the lower panels' existing UVs and handle axes.
    for i,ix in sorted(g.groups.items()):
        lo,hi=bounds(g.tri[ix])
        if len(ix)!=12 or not(lo[1]>27.9 and abs(hi[2]-3.145)<.00002):continue
        assert abs(hi[1]-27.99625)<.00002 and abs(hi[0]-lo[0]-1.710)<.00002
        sign=np.sign(hi[0])
        t=g.tri[ix].copy();x=t[:,:,0];z=t[:,:,2]
        x[abs(x)<.5]=sign*.05515
        x[abs(x)>1.5]=sign*1.75485
        z[z<1.]=.46515
        z[z>2.]=2.67485
        panes.extend(t);tags.extend(ix)
    assert len(panes)==264
    orig=sorted(tags)
    seq=np.argsort(tags)
    result=np.array(panes)[seq]
    assert np.min((normal(result)*normal(g.tri[orig])).sum(1))>.999999
    before=pierce(a.tri,soup(g.tri[orig]))
    after=pierce(a.tri,soup(result))
    return orig,result,[before,after]
def build(d,l,out):
    d=P(d);out=P(out)
    a,g,s,t=connection(d,l)
    q,c=glass_uv(g,t)
    assert not any(topology(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3)).values())
    orig,side,changes_w=walls(a,g)
    info=g.write(out/'edits',orig,np.vstack([side,t]),np.vstack([g.q[orig],q]),np.vstack([g.n[orig],flat(t)]),eps=1.e-9)
    changes,ix,old=furniture(a,l)
    supports,palette=bearings(a,l)
    if not l:assert abs(palette[1]-.90)<.001,palette
    extras=[s,supports];maps=[tile(s),tile(supports,.90)]
    if l==1:
        # Carry the existing top fastener and bearing to the mid grid. The broad base intersects both axes.
        h=asset(d,K,0);u=h.tri[h.group(27040)]
        assert abs(u[:,:,2].max()-10.7605)<.00001
        bearing=box([-.046,C-.046,10.672],[.046,C+.046,10.726])
        extras.extend([bearing,u]);maps.extend([tile(bearing),h.q[h.group(27040)]])
    opaque=np.vstack(extras)
    rec=a.write(out/'edits',ix,np.vstack([old,opaque]),np.vstack([a.q[ix],*maps]),np.vstack([a.n[ix],flat(opaque)]),eps=1.e-9)
    proof=dict(body=rec,glass=info,side_panels=changes_w,furniture=changes,splice=dict(join_y=J,roof=Z,aperture=X,glass_triangles=len(t),steel_triangles=len(s),cell=c),body_contacts=pierce(s,soup(t)))
    print(l,len(ix),len(t),len(s),c,proof['body_contacts'],flush=True)
    savej(out/'records'/(f'joint-{l}.json'),proof)
if __name__=='__main__':
 for l in [1,0]:build(sys.argv[1],l,sys.argv[2])
