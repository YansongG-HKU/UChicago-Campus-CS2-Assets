"""Examine independent readbacks. Relate through cuts, opposed planes,
the shared grade frame and the submitted texture bytes to the same assembly."""
from tower_thresholds import report
from tower_bars216 import *
from shared_origin import inspect,GROUPS
from edge_class import classify
from scipy.ndimage import map_coordinates
from hashlib import sha256
def host_coverage(d,k):
    if not k.endswith('MitchellTower'):return []
    a=raw(d,k,2)
    g=a.groups[0]
    assert len(g)==60 and not any(topology(a.p,a.t[g]).values())
    A=texture_a(d,k,2)[::-1]
    res=[]
    for m in (1,2,4,8):
        B=scale(A,m)
        pix=a.q[g]*len(B)
        # A bilinear footprint never samples further than one texel per axis.
        # Count every texel at or below the clip value whose support touches any host triangle.
        y,x=np.where(B<128)
        tree=sh.STRtree(sh.polygons(pix))
        hits=tree.query(sh.box(x-.5,y-.5,x+1.5,y+1.5),predicate='intersects')
        res.append(dict(box=m,texel_support_near_host=int(len(hits[0])),faces=sorted(set(np.asarray(g)[hits[1]].tolist()))))
    return res
def profiles(d,k):
    a=readmesh(d,k,2)
    mask=texture_a(d,k,2)
    offset=len(a.t)-2*(len(SHELL[k])+len(BARS[k]))
    rows=[]
    base=raw(d,k,2)
    for n,i in enumerate(SHELL[k]):
        # All removed faces precede the new work; all screen sources precede the
        # grille edits. The spire cuts shift three later parapets back four faces.
        j0=i-(4 if k.endswith('MitchellTower')and i>359 else 0)
        u=slice(j0,j0+2);v=slice(offset+n*2,offset+n*2+2)
        pairs=[]
        for r in (base,a):
            A=r.tri[u];B=r.tri[v][:,::-1]
            z=normal(A)
            assert np.max(np.linalg.norm(normal(r.tri[v])+z,axis=1))<.00001
            dist=(z[:,None,:]*(A-B)).sum(2)
            assert np.min(dist)>.00003 and np.max(dist)<.00005,(k,j0,dist)
            assert np.max(abs((A-B)-z[:,None,:]*dist[:,:,None]))<.000004
            pairs.append(np.round([dist.min(),dist.max()],9).tolist())
        # Probe both UV layouts on the actual geometry, including near the edges.
        x=(np.arange(603)+.283)/603.;y=(np.arange(47)+.377)/47.
        p,z=np.meshgrid(x,y)
        p=p.ravel();z=z.ravel()
        a0=1.-np.sqrt(p)
        W=np.stack([a0,(1.-a0)*(1.-z),(1.-a0)*z],axis=1)
        def coord(q):return (W@q).reshape(-1,2)
        st,rev=coord(a.uv[u]),coord(a.uv[v][:,::-1])
        results=[]
        for f in (1,2,4,8):
            A=scale(mask,f)
            def sample(q):
                return map_coordinates(A.astype(float),[(1.-q[:,1])*len(A)-.5,q[:,0]*len(A)-.5],order=1,mode='grid-wrap')
            vals=sample(st);other=sample(rev)
            z=(vals>=127.5)!=(other>=127.5)
            err=np.abs(vals-other)
            if f<=4:assert not z.any()and err.max()<.01,(k,i,f,int(z.sum()),err.max())
            results.append(dict(box=f,samples=len(z),different=int(z.sum()),peak_value_delta=round(float(err.max()),5)))
        rows.append(dict(source=i,source_after=j0,return_after=v.start,clearance_m=pairs,alpha=results))
    return rows
def readings(d,e):
    records={}
    parts=GROUPS['Tower']
    for name in parts:
        k=key(name)
        changed=[]
        before=j(d/'index.json')[k]['final']
        after=j(e/'index.json')[k]['final']
        for f,v in after.items():
            assert sha256((e/'staged'/k/f).read_bytes()).hexdigest()==v
            if v!=before[f]:
                assert '_LOD2'in f and not any(t in f for t in ('_Win','_Gls','_Gra')),f
                changed.append(f)
        assert bool(changed)==(k in SHELL)
        r=records[k]=dict(changed=changed,levels=[])
        for l in range(3):
            grade=report(e,k,l)
            assert grade['loose_groups']==0
            for axis,data in grade['samples'].items():
                assert data[0]['within_30cm_with_trim']==data[0]['count'],(k,l,axis,data[0])
            a,b=[readmesh(root,k,l)for root in (d,e)]
            w,v=[readmesh(root,k,l,'_Win')for root in (d,e)]
            assert np.array_equal(w.tri,v.tri) and np.array_equal(w.uv,v.uv)
            delta=np.max(abs(np.asarray(bounds(a.tri))-np.asarray(bounds(b.tri))))
            assert delta==0.
            item=dict(ground=grade,body=[len(a.t),len(b.t)],windows=len(v.t),box_m=rounded(bounds(b.tri)))
            if l==2:
                assert len(b.t)<=500
                low=[x.tri[x.tri[:,:,2].min(1)<.20]for x in (a,b)]
                assert np.array_equal(*low)
                item.update(near_ground_triangles=len(low[0]),planes=[test(obj)for obj in (a,b)],cut=[classify(obj,w)['interior_over_1mm']for obj in (a,b)])
                assert item['cut'][1]<=item['cut'][0]
                assert item['planes'][1]['same']['count']<=item['planes'][0]['same']['count']
                if k in SHELL:
                    item.update(returns=profiles(e,k),grille=bars_test(d,e,k))
                    for s in item['grille']:
                        for row in s['samples']:
                            assert all(t['iou']==1. for t in row['scales'][:3])and row['scales'][3]['iou']>.98
                if name=='MitchellTower':
                    counts=[host_coverage(root,k)for root in (d,e)]
                    assert not any(v['faces']for z in counts for v in z[:2])
                    keep=np.flatnonzero(~np.isin(np.arange(len(a.t)),[275,303,331,359]))
                    for t,u in zip(*counts):
                        u['predecessor_ids']=keep[u['faces']].tolist()
                        assert set(u['predecessor_ids'])<=set(t['faces'])
                        assert np.array_equal(a.tri[u['predecessor_ids']],b.tri[u['faces']])
                        assert np.array_equal(a.uv[u['predecessor_ids']],b.uv[u['faces']])
                    assert not any(v['faces']for z in counts for v in z[:3])
                    item['host']=counts
            else:assert np.array_equal(a.tri,b.tri)and np.array_equal(a.uv,b.uv)
            r['levels'].append(item)
        print(k,len(changed),item['body'],item['cut'],flush=True)
    for label,d0 in [('before',d),('after',e)]:
        r=records[label]=inspect(d0,parts)
        assert all(not v['back']for v in r['summary'][:2])
        print(label,[(t['back'],t['over1m'],t['through'])for t in r['summary']],flush=True)
    for t in ('back','over1m','through'):
        assert records['after']['summary'][2][t]<records['before']['summary'][2][t]*.02
    records['mip_tests']=indexed_masks(d,e)
    return records

from masked_views import scale,texture_a
def indexed_masks(d,e):
    results={}
    # Compare all retained triangles in their original order without snapping, including the host roof.
    x=(np.arange(41)+.381)/41.;y=(np.arange(37)+.473)/37.
    x,y=[t.ravel()for t in np.meshgrid(x,y)]
    t=np.sqrt(x)
    w=np.c_[1.-t,t*(1.-y),t*y]
    for k,l in SHELL.items():
        a=raw(d,k,2);b=raw(e,k,2)
        cut=[int(j)for i in BARS[k]for j in a.group(i,i+2)]
        if not cut:cut=[275,303,331,359]
        keep=np.flatnonzero(~np.isin(np.arange(len(a.t)),cut))
        assert np.array_equal(a.tri[keep],b.tri[:len(keep)]) and np.array_equal(a.q[keep],b.q[:len(keep)])
        A=texture_a(d,k,2)[::-1].copy()
        B=texture_a(e,k,2)[::-1].copy()
        pp=profiles(e,k)
        no=sum(z['alpha'][3]['different']for z in pp)
        assert no<=2,(k,no)
        probes=w@a.q[keep]
        def sample(img,probes):
            return map_coordinates(img.astype(float),np.moveaxis(probes,-1,0)[::-1]*len(img)-.5,order=1,mode='grid-wrap')>=127.5
        changes=[]
        for f in (1,2,4,8,16):
            before=sample(scale(A,f),probes)
            after=sample(scale(B,f),probes)
            delta=before!=after
            if f<=8:assert not delta.any(),(k,f,int(delta.sum()))
            changes.append(dict(box=f,probes=before.size,different=int(delta.sum()),affected_original_ids=keep[delta.any(1)].tolist()))
        results[k]=dict(retained=changes,reversed_edge_disagreements_at_eighth=no)
    return results
