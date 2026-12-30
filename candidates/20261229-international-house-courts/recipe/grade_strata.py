"""Extract local submerged components, common low support and the three LOD sections. Never translate a model."""
from geo import *
from grade_witness import xy
import shapely as sh
def shelf(m):
    nodes=[]
    f=m.tri
    ix=np.where((m.n[:,2]<-.99998)&(np.ptp(f[:,:,2],1)<.00018)&(f[:,:,2].min(1)<.45))[0]
    height=f[ix,:,2].mean(1).round(3)
    for z in np.unique(height):
        t=f[ix[height==z]]
        poly=sh.union_all(sh.polygons(t[:,:,:2]),grid_size=.00001)
        nodes.append(dict(z_local_m=float(z),underside_m2=round(poly.area,5),n_faces=len(t),
                 bounds_xy_m=np.round(poly.bounds,5).tolist(),parts=int(sh.get_num_geometries(poly))))
    return sorted(nodes,key=lambda n:-n['underside_m2'])
def compare(d,k,W=913,H=681):
    rays=[]
    objects=[readmesh(d,k,l)for l in range(3)]
    lo,hi=bounds(np.vstack([m.p for m in objects]));pitch=(hi-lo)[:2]/[W,H]
    p=xy(lo[0],hi[0],lo[1],hi[1],z=float(lo[2]-1.),n=W,m=H)
    v=np.broadcast_to(np.array([0.,0.,1.]),p.shape)
    def size(g):return round(float(np.sum(g)*np.prod(pitch)),5)
    levels=[]
    for l,m in enumerate(objects):
        i,h,_=m.cast(p,v)
        hit=i>=0
        bottom=h+lo[2]-1.
        z=np.where(hit,bottom,np.inf)
        z0=float(m.p[:,2].min())
        pids=hit&(z<=z0+.002)
        slab=hit&(z<=.002)
        below=hit&(z<-.061)
        low=m.tri[m.tri[:,:,2].min(1)<-.06]
        levels.append(dict(tier=l,n=len(m.t),min_z=round(z0,6),max_z=round(float(m.p[:,2].max()),6),
                downward_shelves=shelf(m),below_60mm_facets=len(low),
                below_extent=np.round(bounds(low),6).tolist() if len(low)else [],
                contact_at_min_m2=size(pids),contact_up_to_zero_m2=size(slab),below_61mm_m2=size(below),
                raised_60mm_m2=size(hit&(z>.06)),unsupported_bottom_m2=size(hit&(m.n[i,2]>.001)),
                xy_hit_m2=size(hit)))
        rays.append((hit,slab,z))
    changes={}
    for l,h in [(0,1),(1,2),(0,2)]:
        a,s,z=rays[l];b,t,w=rays[h]
        common=a&b
        mask=np.where(common,w,0.)-np.where(common,z,0.)
        above=mask>.06001;lower=mask<-.06001;high=abs(mask)>1.00001
        changes[str(l)+str(h)]=dict(lost_support_m2=size(s&~t),new_support_m2=size(t&~s),above60_m2=size(above),
           lower60_m2=size(lower),above1m_abs_m2=size(high),max_jump_m=round(float(abs(mask).max()),6),
           new_xy_m2=size(~a&b),lost_xy_m2=size(a&~b))
    return dict(files=j(d/'index.json')[k]['final'],grid=[W,H],pitch_xy_m=pitch.round(8).tolist(),origin_m=lo.round(7).tolist(),
                local_ceiling_m=hi.round(7).tolist(),layers=levels,changes=changes)
def main(d,out,r):
    for k in sorted(j(d/'index.json')):
        if not re.search(r,k):continue
        dst=out/(k+'.json')
        if not dst.is_file():savej(dst,compare(d,k))
        x=j(dst);assert x['files']==j(d/'index.json')[k]['final']
        c=x['changes']['02']
        print(k,*[[r['min_z'],r['max_z'],r['contact_at_min_m2'],r['contact_up_to_zero_m2'],r['unsupported_bottom_m2']] for r in x['layers']],
              *[c[f]for f in ('lost_support_m2','new_support_m2','above60_m2','lower60_m2','above1m_abs_m2')],flush=True)
if __name__=='__main__':main(P(sys.argv[1]),P(sys.argv[2]),sys.argv[3] if len(sys.argv)>3 else '.')
