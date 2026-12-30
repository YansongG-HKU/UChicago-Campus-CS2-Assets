"""Compare predecessor and reduced middle tiers in metres, preserving all non-body documents."""
from mid_shield import confirm
from geo import *
from frames_rebate import raw
from chart import tangent_data
from masked_views import texture_a
from reveal_study import loose
from plane_clip import to_mesh
from surface import topology
from visibility import Wgrid
from hashlib import sha256
def first(m,n,keep):
    # Common bounds, including underside, grazing rays and a separately measured zenith.
    retained=np.flatnonzero(keep)
    samples=0;new_hits=0;missing=0;keys=0;changed=0;worst=0.;views=[]
    for el in [-67.,-1.54,.087,3.5,15.6,32.3,71.8,89.93,90.,-90.]:
      count=9 if abs(el)!=90. else 1
      for az in np.arange(count)*360./count + (el*.3363)%31.:
        N=706 if abs(el)!=90. else 1377
        (p,q),s,o=project([(m.p,m.t),(n.p,n.t)],az,el,N)
        for flag in (0,1):
            x,i=raster(p,m.t,N,flag)
            y,j=raster(q,n.t,N,flag)
            a=i>=0;b=j>=0;u=a&b
            miss=int((a&~b).sum());extra=int((b&~a).sum());lost=int((~keep[i[a]]).sum())
            foot=int(np.sum(retained[j[u]]!=i[u]))
            v=float(np.max(abs(x[u]-y[u]),initial=0.))
            keys+=foot;changed+=lost;new_hits+=extra;missing+=miss;worst=max(worst,v)
            samples+=int(a.sum())
            if miss or extra or lost or foot or v:
                views.append(dict(az=float(az),el=el,front_only=flag,omitted=lost,changed=foot,lost=miss,added=extra,depth_m=v,ids=np.unique(i[a&~keep[i]]).tolist()[:64]))
    return dict(directions=74,screen=706,vertical=1377,hits=samples,exposed=changed,lost=missing,added=new_hits,changed_ids=keys,max_depth_m=worst,diagnostic=views)
def panes(m,n,w):
    if not w:return {}
    W=Wgrid(7)
    p=(W@w.tri).reshape(-1,3);r=np.repeat(w.n,len(W),axis=0)
    report={}
    for sign in (1.,-1.):
        a,t,_=m.cast(p,sign*r);b,h,_=n.cast(p,sign*r)
        first=(a>=0)&(t<1.)
        delta=abs(t[first]-h[first])
        report['out'if sign>0 else 'in']=dict(tests=len(p),near=int(first.sum()),
            newly_lost=int(np.sum(first&(b<0))),shift_over_1mm=int(np.sum(delta>.001)),max_delta_m=round(float(delta.max(initial=0.)),8))
    return report
def test(d,e,k,removed,proof=True):
    a=raw(d,k,1);b=raw(e,k,1)
    keep=np.ones(len(a.t),bool);keep[removed]=False
    for p,q in [(a.tri,b.tri),(a.q,b.q),(a.n,b.n)]:
        assert np.array_equal(p[keep],q),(k,'position, UV or authored normals')
    x,y=tangent_data(a.g),tangent_data(b.g)
    assert len(x)==len(y)
    for (s,r),(t,u)in zip(x,y):
        assert s==t and np.array_equal(r[keep],u)
    assert np.min(a.tri[~keep,:,2])>.014 and texture_a(d,k,1)is None
    m=readmesh(d,k,1);n=readmesh(e,k,1)
    assert np.array_equal(m.tri[keep],n.tri)and np.array_equal(m.uv[keep],n.uv),k
    source=j(d/'index.json')[k]['final'];target=j(e/'index.json')[k]['final']
    assert set(source)==set(target)
    assert [f for f in target if target[f]!=source[f]]==[a.name]
    for f,h in target.items():assert sha256((e/'staged'/k/f).read_bytes()).hexdigest()==h
    lo=loose(m);li=loose(n)
    assert not np.any(lo[0][keep]&~li[0])
    assert len(li[1])<=len(lo[1])
    asis=topology(m.p,m.t,1.e-5);now=topology(n.p,n.t,1.e-5)
    for f in asis:
        if f!='open_edges':assert now[f]<=asis[f]
    w=readmesh(d,k,1,'_Win')
    check=panes(m,n,w)
    print(k,'panes',[(t['near'],t['newly_lost'],t['shift_over_1mm'])for t in check.values()],flush=True)
    r=dict(fbx=a.name,prior=source[a.name],current=target[b.name],faces=[len(m.t),len(n.t)],removed=len(removed),
        min_z_removed_m=round(float(a.tri[~keep,:,2].min()),6),retained_positions_loop_uv_and_authored_normals_identical=True,
        tangent_arrays=len(x),loose=[len(lo[1]),len(li[1])],edge_counts=[asis,now],panes=check)
    areas=first(m,n,keep);r['unoccluded']=areas
    print(k,'first',list(areas.values())[:9],flush=True)
    if proof:
        live,shield=confirm(n,m.tri[~keep],m.n[~keep])
        r.update(shield=shield,escapes=np.array(removed)[live].tolist())
        print(k,'escapes',int(live.sum()),flush=True)
    return r
if __name__=='__main__':
    d,e,t,p=map(P,sys.argv[1:5])
    for k in sys.argv[5:]or sorted(j(e/'subset.json')):
        f=p/(k+'.json')
        if not f.exists():savej(f,test(d,e,k,j(t/(k+'.json'))['faces']))
