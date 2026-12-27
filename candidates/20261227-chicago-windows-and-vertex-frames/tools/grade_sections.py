"""Measure local contact bands on actual FBX bodies. Units metres. No assumed sea-level datum."""
from pathlib import Path
import numpy as np,shapely,sys,re
from review import j,save
from mesh_choice import mesh
from ortho import raster,project
from scipy.spatial import cKDTree
HEIGHTS=(-.125,.025,.35,1.25)
def section(m,z):
    p,t=m
    v=p[t]
    h=v[:,:,2]
    v=v[(h.min(1)<z)&(h.max(1)>=z)]
    a,b=v,np.roll(v,-1,axis=1)
    keep=(a[:,:,2]<z)!=(b[:,:,2]<z)
    x=a[keep];y=b[keep]
    u=(z-x[:,2])/(y[:,2]-x[:,2])
    pairs=(x[:,:2]+u[:,None]*(y-x)[:,:2]).reshape(-1,2,2)
    length=np.linalg.norm(pairs[:,0]-pairs[:,1],axis=1)
    return pairs[length>1.e-5]
def probe(segments,step=.18):
    q,r=segments.transpose(1,0,2)
    s=np.linalg.norm(q-r,axis=1)
    c=np.ceil(s/step).astype(int)
    ix=np.repeat(np.arange(len(q)),c)
    u=(np.arange(len(ix))+.5-(c.cumsum()-c)[ix])/c[ix]
    return q[ix]+(r-q)[ix]*u[:,None],(s/c)[ix]
def change(left,right):
    p,mass=probe(left)
    info=dict(probes=len(p),profile_length_m=round(float(mass.sum()),4))
    if not len(right) or not len(left):
        return dict(**info,beyond_25cm_m=info['profile_length_m'],beyond_1m_m=info['profile_length_m'],max_m=None,xy=None)
    lines=shapely.linestrings(right)
    at=shapely.points(p)
    near=shapely.STRtree(lines).nearest(at)
    d=shapely.distance(at,lines[near])
    return dict(**info,beyond_25cm_m=round(float(mass[d>.25].sum()),4),beyond_1m_m=round(float(mass[d>1.].sum()),4),
                max_m=round(float(d.max()),5),xy=p[d.argmax()].round(4).tolist())
def check(frames,N=768):
    proj,s,o=project(frames,0,90,N)
    lows=[-raster(q*[1.,1.,-1.],f,N)[0]for q,(_,f) in zip(proj,frames)]
    highs=[raster(q,f,N)[0]for q,(_,f) in zip(proj,frames)]
    def area(mask):return round(float(mask.sum()*s*s),3)
    def stats(a,b,c,d):
        common=np.isfinite(a)&np.isfinite(b)
        both=(c>2)&(d>2)
        same=common&(abs(np.where(common,a,0.)-np.where(common,b,0.))>.05)
        local=(np.minimum(a,b)<=.35)
        return dict(all_bottom_gt5cm_m2=area(same),lower_of_two_at_or_below_35cm_m2=area(same&local),
             both_above_35cm_m2=area(same&~local),body_rises_past_2m_contact_lost_m2=area(both&(a<=.05)&(b>.05)),
             body_rises_past_2m_contact_gained_m2=area(both&(a>.05)&(b<=.05)),
             shift_over_1m_bottom_below_35cm_m2=area(common&local&(abs(np.where(common,a,0.)-np.where(common,b,0.))>1)),
             high_over_1m_m2=area(both&(abs(np.where(both,c,0.)-np.where(both,d,0.))>1)))
    def bands(i):
        out=[]
        for z in HEIGHTS:
            l,r=[section(m,z) for m in frames[i:i+2]]
            out.append(dict(z_m=z,source_to_target=change(l,r),target_to_source=change(r,l)))
        return dict(**stats(lows[i],lows[i+1],highs[i],highs[i+1]),sections=out)
    return dict(grid_step_m=round(float(s),6),body_bounds_m=[[p.min(0).round(5).tolist(),p.max(0).round(5).tolist()]for p,t in frames],
            near_mid=bands(0),mid_far=bands(1))
def main(src,dest,rx='.'):
    for k,row in sorted(j(src/'index.json').items()):
        if not re.search(rx,k):continue
        f=dest/(k+'.json')
        if not f.exists():
            frames=[mesh(src/'cache'/k/(row['base']+s+'.fbx.npz'))for s in ('','_LOD1','_LOD2')]
            save(f,dict(asset=k,scope='opaque FBX body only. Four local sections, including internal edges and repetitions. No cutouts, special layers or in-game terrain.',**check(frames)))
        r=j(f)['mid_far'];z=r['sections'][1]
        print(k,r['all_bottom_gt5cm_m2'],r['lower_of_two_at_or_below_35cm_m2'],r['body_rises_past_2m_contact_lost_m2'],r['shift_over_1m_bottom_below_35cm_m2'],z['source_to_target']['beyond_1m_m'],z['target_to_source']['beyond_1m_m'],flush=True)
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),*sys.argv[3:])
