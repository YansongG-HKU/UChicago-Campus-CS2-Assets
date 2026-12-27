"""Separate model-local roof, survey residuals and coincident wall ownership at Campus North."""
from pathlib import Path
import sys,json
import numpy as np,shapely as sh
from rays import Mesh
from components import topology
from scipy.spatial import cKDTree
from baker_grade import height
from review import j,save

TRACE=np.array([[119,483],[171,483],[224,482],[262,478],[279,466],[301,444],[325,419],[351,392],[375,366],[389,350]],float)
OBS=np.array([[-11.751,6.571,607.44934,591.45313],[2.829,24.571,606.25708,590.94098],[-.771,11.611,607.68298,591.26001],[24.069,23.491,620.34076,590.86450]])
START=np.array([-4.524375,26.67,0])
END=np.array([16.906875,29.4084375,0])
T=(END-START)/np.linalg.norm(END-START)
N=np.array([-T[1],T[0],0.])
def down(m,xy):
    o=np.column_stack([xy,np.full(len(xy),90.)]);d=np.zeros_like(o);d[:,2]=-1
    i,dist,w=m.cast(o,d)
    return 90.-dist

def assembly(path,orig):
    data=np.load(path)
    return Mesh(data['p']-orig,data['t'])
def seam(m):
    p=m.tri-START
    plane=np.max(abs(p@N),axis=1)<.00015
    u=np.stack([p@T,p[:,:,2]],axis=2)
    region=sh.box(0,0,np.linalg.norm(END-START),5.8)
    result=[];geoms=[]
    for sign in (1,-1):
        sel=np.flatnonzero(plane&((m.n@N)*sign>.9999))
        area=sh.intersection(sh.union_all(sh.polygons(u[sel])),region)
        geoms.append(area)
        result.append(dict(face_ids=sel.tolist(),area_m2=round(float(area.area),5)))
    return result,geoms
def wall_hits(m):
    grid=np.array([START+(END-START)*frac+np.array([0.,0.,z]) for frac in (.1,.3,.5,.7,.9) for z in (.05,.5,1.8,3.5,4.75,5.7,5.81,6.1,7.,8.)])
    tab=np.full(len(grid),-1.5)
    collect=[[] for p in grid]
    for _ in range(16):
        ids,d,w=m.cast(grid+tab[:,None]*N,np.tile(N,(len(grid),1)))
        v=tab+d
        active=(ids>=0)&(v<1.5001)
        if not active.any():break
        for i in np.flatnonzero(active):collect[i].append(round(float(v[i]),5))
        tab[active]=v[active]+.0001
    return collect
def overlap(a,b):
    x,g=seam(a);y,h=seam(b)
    return dict(Baker=x,Residence=y,
       opposed_m2=round(sh.intersection(g[0],h[1]).area+sh.intersection(g[1],h[0]).area,5),
       same_m2=round(sh.intersection(g[0],h[0]).area+sh.intersection(g[1],h[1]).area,5),
       Baker_hits=wall_hits(a),Residence_hits=wall_hits(b))
def main(original,cache,joint,metadata,out):
    names=['BakerDining','CampusNorthResidential']
    k='Chicago/BakerDining'
    observed=(OBS[:,2]-OBS[:,3])*1200/3937
    path=TRACE*np.array([.18,-.18])+[450170.09-450224.5011,4627221.91-4627134.5186]
    span=np.gradient(path,axis=0)
    n=span[:,::-1]*[-1,1]
    n/=np.linalg.norm(n,axis=1,keepdims=True)
    xy=path[:,None]+n[:,None]*np.array([1.,.5,0,-.5,-1.])[None,:,None]
    seam_xy=np.array([(START+(END-START)*frac-N*depth)[:2] for frac in (.1,.3,.5,.7,.9) for depth in (.06,.5,1.5)])
    control=dict(paving_xy_then_roof=OBS.tolist(),relative_m=observed.round(6).tolist(),trace_xy=path.tolist(),
              cross_offsets_court_positive_m=[1.,.5,0,-.5,-1.],seam_inset_xy=seam_xy.tolist(),
              fractions=[.1,.3,.5,.7,.9],z_stations=[.05,.5,1.8,3.5,4.75,5.7,5.81,6.1,7.,8.])
    placement=j(joint/'matrices.json')
    orig=np.asarray(placement['placement']['BakerDining'])[:3,3]
    info=j(metadata);results={}
    for l,s in enumerate(['','_LOD1','_LOD2']):
        f='BakerDining'+s+'.fbx'
        m=Mesh.read(cache/k/(f+'.npz'))
        grass=Mesh.read(cache/k/(f[:-4]+'_Gra.fbx.npz'))
        before=Mesh.read(original/k/(f+'.npz'))
        changes=info[f]
        core_start=changes['core_start'];core_end=core_start+changes['core_faces']
        core=Mesh(m.p,m.t[core_start:core_end])
        diag=topology(core.p,core.t,1e-5)
        assert not any(diag.values()),diag
        samples=np.einsum('ij,kjl->kil',np.array([[1/3]*3,[.76,.12,.12],[.12,.76,.12],[.12,.12,.76]]),grass.tri).reshape(-1,3)
        grass_h=samples[:,2]-down(core,samples[:,:2])
        assert np.isfinite(grass_h).all() and abs(grass_h-.015).max()<.0001
        equipment=[]
        for cx,cy in ((-16,4),(-23,-5)):
            v=m.p
            selected=np.flatnonzero((abs(abs(v[:,0]-cx)-1.5)<.0001)&(abs(abs(v[:,1]-cy)-2.)<.0001)&(v[:,2]>5.69))
            p=np.unique(v[selected].round(5),axis=0)
            bottom=p[p[:,2]<p[:,2].max()-.1]
            assert len(bottom)==4
            d=bottom[:,2]-down(core,bottom[:,:2])
            assert np.max(abs(d+.025))<.0001
            equipment.append(dict(center=[cx,cy],corner_offset_m=d.round(6).tolist(),top_m=float(p[:,2].max())))
        lower=before.p[before.p[:,2]<3.7001]
        md=cKDTree(m.p).query(lower)[0].max()
        assert md<1e-4
        after=down(m,OBS[:,:2])
        cross=down(m,xy.reshape(-1,2));inset=down(m,seam_xy)
        assert np.isfinite(cross).all() and np.isfinite(inset).all()
        data=dict(core_topology=diag,low_vertex_count=len(lower),max_low_position_m=float(md),equipment=equipment,
            grass_samples=len(samples),grass_offset_m=np.round([grass_h.min(),grass_h.max()],6).tolist(),
            before_at_controls_m=down(before,OBS[:,:2]).round(5).tolist(),after_at_controls_m=after.round(5).tolist(),
            model_minus_observation_m=(after-observed).round(5).tolist(),trace_m=cross.reshape(-1,5).round(5).tolist(),
            seam_insets_m=inset.round(5).tolist())
        for mode,end in [('archive','-archive'),('placed','')]:
            a,b=[assembly(joint/(n+s+end+'.npz'),orig) for n in names]
            data[mode]=overlap(a,b)
            if mode=='placed':
                assert abs(down(a,OBS[:,:2])-after).max()<.0001
        print(l,after.round(5),data['placed']['opposed_m2'],data['placed']['same_m2'],data['archive']['opposed_m2'],data['archive']['same_m2'])
        results[str(l)]=data
    save(out,dict(controls=control,source=placement,levels=results))
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
