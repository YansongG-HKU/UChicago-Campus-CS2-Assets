"""Repair measured gaps below existing vertical rooftop parts without changing their top vertices, textures or pivots."""
from anchor_faces import *
import sys
from scipy.spatial import ConvexHull
from shapely import contains_xy,Polygon
from components import components
# Lower boundary, number of bases, selected tiers, clear probe start height.
specs={
 'Chicago/ChapinOldBuilding':(17.6,1,[0,1,2],18.4),
 'Chicago/HutchinsonCommons':(16.25,2,[0,1,2],17.6),
 'Chicago/SearleChemistry':(23.4,4,[0,1,2],23.395),
 'Chicago/KovlerGymnasium':(15.35,2,[0,1,2],15.345),
 'Chicago/GordonParksArtsHall':(12.825,3,[0,2],12.82),
 'Chicago/WoodlawnResidential':(22.60,4,[0],22.58),
 'Chicago/FosterHall':(28.15,6,[0],28.147),
 'Chicago/GreenHall':(28.85,4,[0],28.847),
 'Chicago/KellyHall':(24.85,4,[0],24.847),
 'Chicago/BeecherHall':(24.85,4,[0],24.847),
}
def boxes(k,m,l):
    h,count,lev,H=specs[k];result=[]
    for g in components(m.p,m.t,.0001):
        q=m.tri[g].reshape(-1,3)
        if abs(q[:,2].min()-h)>.00012:continue
        if k.endswith('WoodlawnResidential') and q[:,0].min()<20:continue
        if k.endswith('ChapinOldBuilding') and q[:,1].max()>23.451:continue
        result.append(g)
    assert len(result)==count,(k,l,len(result),count)
    return sorted(result,key=min)
def take(m,g):
    ix=np.unique(m.t[g])
    low=m.p[ix,2].min()
    ids=ix[np.abs(m.p[ix,2]-low)<.00015]
    assert np.isin(m.t,ids).any(1).sum()<=len(g)
    return ids
def foundation(m,foot,H,N):
    poly=Polygon(foot[ConvexHull(foot).vertices])
    x,y=np.meshgrid(*[np.linspace(q.min()+.00003,q.max()-.00003,N)for q in foot.T])
    ok=contains_xy(poly,x,y)
    p=np.vstack([np.c_[x[ok],y[ok]],foot*.9998+foot.mean(0)*.0002])
    p=np.c_[p,np.full(len(p),H)]
    # The direct roof bearing only. Ignore the leg's own bottom and other downward-facing surfaces.
    idx,d,_=m.cast(p,np.tile([0.,0.,-1.],(len(p),1)))
    assert np.all(idx>=0) and m.n[idx,2].min()>.35 and max(d)<3.,(p[0],m.n[idx,2].min(),d.min(),d.max())
    return H-d
def roof(m,H):
    return Mesh(m.p,m.t[(m.n[:,2]>.35)&(m.tri[:,:,2].min(1)<H)])
def repair(root,out,rx='.'):
    import re
    for k,(h,n,levels,H) in specs.items():
        if not re.search(rx,k):continue
        for l in levels:
            f,m=fbx(root,k,l)
            planes=roof(m,H);P=m.p.copy();receipts=[]
            for g in boxes(k,m,l):
                ids=take(m,g)
                z=foundation(planes,m.p[ids,:2],H,41)
                stop=np.floor(min(z)*1000.)/1000.-.009
                assert stop<h-.004 and h-stop<1.55,(k,l,h,stop)
                P[ids,2]+=stop-h
                receipts.append(dict(first=int(min(g)),lower_before=h,lower_after=stop))
            edit=shift(f,m,out/'edits'/k/f.name,P)
            print(k,l,n,receipts[0]['lower_after'],edit['byte_change'],flush=True)
            save(out/'records'/k/(f.name+'.json'),dict(edit=edit,points=receipts))
def verify(a,b,out):
    logs={}
    for k,(h,n,levels,H) in specs.items():
        if k not in j(b/'index.json'):continue
        rows=[]
        for l in levels:
            _,m=fbx(a,k,l);_,q=fbx(b,k,l)
            assert np.array_equal(m.t,q.t) and np.array_equal(m.uv,q.uv)
            affected=np.zeros(len(m.p),bool)
            planes=roof(q,H);items=[]
            for g in boxes(k,m,l):
                ids=take(m,g);affected[ids]=True
                foot=q.p[ids,:2]
                z=foundation(planes,foot,H,73)
                start=m.p[ids,2];end=q.p[ids,2]
                assert min(z)-max(end)>.008 and min(z)-max(end)<.011 and max(z)<q.tri[g][:,:,2].max()
                items.append(dict(first=int(min(g)),samples=len(z),xy_m=foot.mean(0).round(5).tolist(),
                    initial_gap_range_m=np.round([min(start)-max(z),max(start)-min(z)],6).tolist(),
                    lower_to_roof_m=np.round([min(end),min(z),max(z)],6).tolist(),
                    clearance_count_before=int(np.sum(min(start)-z>.0001)),clearance_count_after=int(np.sum(max(end)-z>.0001))))
            assert np.max(abs(m.p[:,:2]-q.p[:,:2]))<.000025
            assert np.max(abs(m.p[~affected]-q.p[~affected]))<.000025
            rows.append(dict(level=l,identical_uv=True,unchanged_upper_vertices=True,items=items))
        logs[k]=rows
    save(out,logs)
if __name__=='__main__':
    if sys.argv[1]=='build':repair(*map(Path,sys.argv[2:4]),*sys.argv[4:])
    elif sys.argv[1]=='verify':verify(*map(Path,sys.argv[2:]))
    else:raise ValueError('build or verify')
