"""Four east stair treads, 27 upper windows, four doors, two pyramid lights and five flat skylights."""
from jc_main import *
from grade_witness import *
from precision import overlap
def return_z(m,p,expected):
    ids,h,_=m.cast(p,np.broadcast_to([0,0,-1.],p.shape))
    z=p[:,2]-h
    assert (ids>=0).all()
    return dict(n=len(h),back=int(sum(m.n[ids,2]<0.)),max_mm=round(1000*float(np.max(abs(z-expected))),5),extent=np.round([min(z),max(z)],6).tolist())
def walk(m):
    out=[]
    for i in range(4):
        left=20.5448 if not i else 20.7548+(i-1)*.42
        right=20.7548+i*.42
        p=xy(left+.004,right-.004,-35.36,-23.44,z=2,n=39,m=251)
        out.append(return_z(m,p,.60-.15*i))
    return out
def top(m):
    result=[]
    for y in (-12.,-4.,4.,25.,33.):
        p=xy(.834,3.813,y-1.99,y+1.99,z=21,n=72,m=77)
        result.append(return_z(m,p,15.995))
    for x,y,r,h in [(3.3236,-27.,4.8,3.4),(-6.6764,15.,3.7,2.7)]:
        p=xy(x-r+.009,x+r-.009,y-r+.009,y+r-.009,z=21,n=199,m=205)
        expect=15.5+h*(1.-np.max(abs(p[:,:2]-[x,y]),axis=1)/r)
        result.append(return_z(m,p,expect))
    return result
def upper(g):
    group(g);dims=[]
    for ix in g.groups.values():
        t=g.tri[ix];lo,hi=bounds(t)
        if 10.5<lo[2]<10.7:
            dims.append([(hi-lo)[:2].max(),hi[2]-lo[2]])
    assert len(dims)==27
    return dict(count=len(dims),bounds=np.array([np.min(dims,0),np.max(dims,0)]).round(6).tolist(),
        peak_difference_from_25_by_11_ft_mm=round(1000*float(abs(np.array(dims)-np.array([25.,11.])*.3048).max()),5))
def seating(d,m,g):
    a=asset(d,C,0);rows=place(a,d)
    new=[];strips=[]
    for item in rows:
        lo=np.array(item['before']);width=np.array(item['size'])
        direction=np.sign(lo[0]);x=item['rear_x_m']
        y,z=lo[1:];Y,Z=lo[1:]+width[1:]
        yz=xy(y+.0002,Y-.0002,z+.001,Z-.001,n=13,m=111)[:,:2]
        begin=np.column_stack([np.full(len(yz),x+.0001*direction),yz])
        direct=np.array([direction,0.,0.])
        index,dist,_=m.cast(begin,np.broadcast_to(direct,begin.shape))
        assert (index>=0).all()
        if item['target']=='glass':
            # The pull is diamond-shaped in plan. Test both sloped front facets
            # and the line of contact with the outer pane, not its bounding box.
            points=begin.copy()
            points[:,0]=x+.11
            index,dist,_=m.cast(points,np.broadcast_to(-direct,begin.shape))
            assert (index>=0).all()
            expected=x+width[0]-np.abs(points[:,1]-(y+width[1]*.5))
            center=begin[6::13]
            assert np.max(abs(center[:,1]-y-width[1]*.5))<.000001
            back_idx,back_h,_=g.cast(center,np.broadcast_to(-direct,center.shape))
            assert (back_idx>=0).all()
            new.extend(abs(points[:,0]-dist-expected))
            new.extend(abs(back_h-.0001))
        else:strips.extend(abs(dist+.0001-width[0]-.002))
    return dict(door_n=len(new),door_peak_mm=round(float(max(new)*1000),5),strip_n=len(strips),strip_peak_mm=round(float(max(strips)*1000),5))
def all_parts(d,l):
    a=readmesh(d,C,l);g=readmesh(d,C,l,'_Gls')
    return soup(np.vstack([a.tri,g.tri])) if g else a
def record(d,l,p):
    a=readmesh(d,C,l);g=readmesh(d,C,l,'_Gls')
    m=all_parts(d,l)
    stats=dict(foot=shoot(a,p,np.array([0.,0.,1.]),cut=(-.00004,.00004)),stairs=walk(a),lights=top(m))
    for tag,q in [('native',a),('binary',soup(asset(d,C,l).tri))]:
        H=test(q)
        stats[tag]=dict(same=H['same']['count'],opposed=H['opposed']['count'],topology=topology(q.p,q.t,.00001),loose_body=clusters(q.tri,(.001,))[0]['above'])
    stats['loose_all']=clusters(m.tri,(.001,))[0]['above']
    if g:stats['glass']=upper(g)
    if l==2:stats['uv']={t:overlap(a.uv.astype(t).astype('f8'))for t in ('f2','f4')}
    return stats
def profile(old,new,width=664,count=16):
    shared=sh.intersection_all([contact(readmesh(d,C,l))for d in [old,new]for l in range(3)]).buffer(-.005)
    x,y,X,Y=shared.bounds
    p=xy(x,X,y,Y,z=-.54,n=517,m=1001)
    p=p[sh.contains_xy(shared,p[:,0],p[:,1])]
    r=dict(common_m2=round(shared.area,6))
    for name,d in [('before',old),('after',new)]:
        rows=[]
        for l in (0,1,2):
            rows.append(row:=record(d,l,p))
            print(name,l,len(p),row['native'],row['loose_all'],[e['max_mm']for e in row['stairs']+row['lights']],flush=True)
            if name=='after':
                a=readmesh(d,C,l)
                row['screen']=face_check(a,width,count,(.1,.65,3.,8.,15.,23.,38.,56.,73.,89.))
                print('screen',str(row['screen'])[:210],flush=True)
        r[name]=rows
    r['seating']=seating(old,readmesh(new,C,0),readmesh(new,C,0,'_Gls'))
    print(r['seating'],flush=True)
    return r
def roofs(s):
    # Use the complete set of authored surfaces at each level, including detached glass.
    m=[all_parts(s,l)for l in (0,1,2)]
    r=[]
    for size in [924,1248,2048,2816]:
        coords,step,origin=project([(a.p,a.t) for a in m],0,90,size)
        heights=[raster(c,a.t,size)[0]for c,a in zip(coords,m)]
        obj=dict(N=size,step_m=step)
        for l in (0,1):
            u,v=heights[l:l+2]
            a=np.isfinite(u);b=np.isfinite(v)
            good=a&b
            w=abs(v[good]-u[good])
            y,x=np.where(good)
            # Locate the original top rails directly above the east landing.
            big=w>1;h=np.c_[x[big]+.5,y[big]+.5]*step+origin
            obj[['near_mid','mid_far'][l]]=dict(common_m2=round(good.sum()*step*step,6),
                over_metre_m2=round(big.sum()*step*step,6),
                area_difference_m2=round((a^b).sum()*step*step,6),
                height_integral_m3=round(w.sum(dtype='f8')*step*step,6),
                affected_bounds_xy=np.r_[h.min(0),h.max(0)].round(4).tolist() if len(h) else [])
        r.append(obj)
    return r
def verify(old,new):
    result=profile(old,new)
    result['projection']={k:roofs(d)for k,d in [('before',old),('after',new)]}
    assert result['seating']['strip_peak_mm']<.002 and result['seating']['door_peak_mm']<.003
    for l,row in enumerate(result['after']):
        for version in ['native','binary']:
            m=row[version]
            assert not m['same']
            assert not any(m['topology'][t]for t in ['wrong_pair','repeated_triangles','collapsed_edges'])
        assert not row['loose_all']
        f=row['foot']
        assert f['n']>450000 and not(f['off_target']or f['miss']or f['wrong_orientation'])
        assert not row['screen']['verified_back_hits']
        for t in row['stairs']+row['lights'][:5]:assert t['max_mm']<.01 and not t['back']
        for t in row['lights'][5:]:assert t['max_mm']<70. and not t['back']
        if l<2:assert row['glass']['peak_difference_from_25_by_11_ft_mm']<.02
        else:assert not any(r['pairs_gt_1e_minus_9']for r in row['uv'].values())
    return result
