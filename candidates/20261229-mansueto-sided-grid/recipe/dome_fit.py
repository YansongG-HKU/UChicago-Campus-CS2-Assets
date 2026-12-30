"""Read back the independent glass shell and all 59 rib sweeps."""
from seat_report import *
from layer_sweep import sweep
from assembly_scope import study
from dome_thin import stations,K
from precision import overlap
from surface import topology
from scipy.spatial import cKDTree
def profile(d,e):
    m=readmesh(e,K,1)
    ix=group(m);old=readmesh(d,K,1)
    start=len(old.t)-2568
    assert len(m.t)==start+7892
    live=np.where(m.uv[:,:,0].min(1)>.822,True,False)&(m.uv[:,:,1].max(1)<.20)
    assert live.sum()==9520 and live[start:].all()
    cells=[]
    for dtype in ('f4','f2'):
        q=m.uv.astype(dtype).astype('f8')
        cells.append(overlap(q[live]))
        assert not cells[-1]['pairs_gt_1e_minus_9']
        assert not ((q[~live,:,0].max(1)>.822)&(q[~live,:,1].min(1)<.20)).any()
    matches=[]
    full=np.arange(len(m.t));gone=[]
    for id0,near,ax,idx,center,rings in stations(d):
        ids=m.groups[ix[start]]
        assert ids.min()==start and np.array_equal(np.sort(ids),full[start:start+len(ids)])
        gone.extend(idx)
        start+=len(ids)
        t=m.tri[ids]
        prop=topology(m.p,m.t[ids],1.e-5)
        assert not any(prop.values()),prop
        pts=np.unique(t.reshape(-1,3),axis=0)
        assert (len(pts)//4-1)*8+4==len(t)
        # Compare four independent chains of returned corners to the profile
        # stations of the primary rail. Verify every retained ring and the spans
        # which replaced a small change in slope.
        dist,jj=cKDTree(rings.reshape(-1,3)).query(pts)
        assert dist.max()<.000016 and len(set(jj))==len(pts)
        s=np.sort(jj//4)[::4]
        assert s[0]==0 and s[-1]==len(center)-1 and max(np.diff(s))<=2
        assert np.array_equal(np.sort(jj),np.ravel(4*s[:,None]+np.arange(4)))
        tips=pts[np.argsort(jj)].reshape(-1,4,3)
        delta=[]
        for i,j in enumerate(s[1:]):
            h=s[i]
            if j-h==1:continue
            step=center[j]-center[h]
            u=np.dot(center[h+1]-center[h],step)/np.dot(step,step)
            delta.extend(np.linalg.norm(tips[i]*(1.-u)+tips[i+1]*u-rings[h+1],axis=1))
        mx=float(max(delta,default=0.))
        assert mx<.026
        matches.append(dict(segment=int(id0),near=int(near),read_faces=len(ids),rings=len(s),reduced=len(center)-len(s),
                max_corner_um=round(float(dist.max()*1.e6),6),max_chord_mm=round(mx*1.e3,6)))
    assert len(matches)==59 and start==len(m.t)
    assert np.array_equal(np.delete(old.tri,gone,axis=0),m.tri[:-7892])
    return dict(ribs=matches,cells=cells)
def verify(d,e):
    r=profile(d,e)
    rec=r['levels']={}
    for l in range(3):
        a,b=[readmesh(root,K,l)for root in (d,e)]
        if l<2:
            u,v=[readmesh(root,K,l,'_Gls')for root in (d,e)]
            assert np.array_equal(u.tri,v.tri) and np.array_equal(u.uv,v.uv)
        if l!=1:assert np.array_equal(a.tri,b.tri) and np.array_equal(a.uv,b.uv)
        assert np.array_equal(np.array(bounds(a.tri)),np.array(bounds(b.tri)))
        rec[str(l)]={'extents_m':np.round(bounds(b.tri),7).tolist(),'old_body':len(a.t),'new_body':len(b.t)}
    for tag,root in [('before',d),('after',e)]:
        m=readmesh(root,K,1)
        p=test(m)['same']
        summary=sweep(root,K,1,N=603,m=19,angles=(.4,1.5,5.,15.,35.,65.,86.))['summary']
        reg=sweep(root,K,1)['summary']
        r[tag]=dict(support=study(root,K,1),planes=[p['count'],round(p['pairwise_m2'],9)],
            views133=summary,views60=reg,geometry=topology(m.p,m.t),
            full=row(evidence(root,K,N=512,top_N=1536,street=(1.,7.,23.),naz=12)))
        print(tag,summary,reg,r[tag]['planes'],r[tag]['full']['nm_full_iou'],r[tag]['full']['mf_full_iou'],flush=True)
    assert not r['after']['support']['above'] and r['before']['planes']==r['after']['planes']
    assert not any(r['after'][z]['visible'] for z in ['views60','views133'])
    return json.loads(json.dumps(r))
