"""Apply only the documented Baker roof field to the signed portable FBX hierarchy.
This profile replays the controlled working surfaces. It does not solve the courtyard survey.
"""
from pathlib import Path
import json,sys
from collections import defaultdict
import numpy as np, shapely as sh
from shapely.ops import split
from surface import Asset,flat,normal,topology
from scipy.spatial import cKDTree
from chart import area2
from PIL import Image
from palette import sample
EDGE,DOOR,CAP=5.8,3.7,8.92
P=np.array([[0,0,EDGE],[0,0,CAP],[.0478957,.00125751,7.77331],
            [.03*1.8,-1.8,EDGE+1.13*1.8],[1.026*1.8,-1.8,EDGE+8.35*1.8]])
def plan(xy):return xy[...,:2]@P[:,:2].T+P[:,2]
def branch(xy):
    field=plan(xy)
    ridge=np.where(field[...,3]>field[...,4],3,4)
    roof=np.minimum(field[...,2],CAP)
    lid=np.where(field[...,2]<CAP,2,1)
    return np.where(field[...,3:].max(-1)<=EDGE,0,np.where(field[...,3:].max(-1)<roof,ridge,lid))
def height(xy):
    h=plan(xy)
    return np.maximum(EDGE,np.minimum(np.minimum(CAP,h[...,2]),h[...,3:].max(-1)))
def warp(t):
    out=t.copy()
    z=t[...,2]
    alpha=np.clip((z-DOOR)/(EDGE-DOOR),0,1)
    alpha=np.where(z<=DOOR+.00002,0.,alpha)
    out[...,2]=z+(height(t)-EDGE)*alpha
    return out
def surface_mesh(triangles,which=None):
    # Nodes are common to adjacent cells. Densification is performed only at break lines.
    region=sh.union_all(sh.polygons(triangles[:,:,:2]),grid_size=.000001)
    assert region.geom_type=='Polygon' and region.is_valid
    cuts=[(1,2),(3,4),(3,0),(4,0),(3,2),(4,2),(3,1),(4,1)]
    parts=[region]
    for i,j in cuts:
        a,b,c=P[i]-P[j]
        n=np.array([a,b])
        x=-c*n/n.dot(n)
        d=np.array([-b,a])*250/np.linalg.norm(n)
        line=sh.LineString([x-d,x+d])
        parts=[u for v in parts for u in split(v,line).geoms if u.area>1e-11]
    groups=defaultdict(list)
    for piece in parts:
        xy=np.asarray(piece.representative_point().coords[0])
        groups[int(branch(xy))].append(piece)
    mesh=[];statistics={}
    for code,cells in sorted(groups.items()):
        merged=sh.simplify(sh.union_all(cells,grid_size=1.e-6),.000005,preserve_topology=True)
        if which and code not in which:continue
        statistics[code]=dict(plan_area_m2=round(float(merged.area),5))
        for tri in sh.get_parts(sh.constrained_delaunay_triangles(merged)):
            a=np.asarray(tri.exterior.coords)[:3]
            if not sh.is_ccw(tri.exterior):a=a[::-1]
            xyz=np.c_[a,height(a)]
            assert abs(height(a.mean(0))-xyz[:,2].mean())<1.e-5
            mesh.append(xyz)
    t=np.array(mesh)
    assert (normal(t)[:,2]>.1).all()
    if not which:
        assert abs(sum(x['plan_area_m2'] for x in statistics.values())-region.area)<1.e-4
    return t,statistics

def core(a,idx):
    old=a.tri[idx];uv=a.q[idx]
    up=normal(old)[:,2]>.01
    top,stats=surface_mesh(old[up])
    p=old[up].reshape(-1,3)
    x=np.c_[p[:,:2],np.ones(len(p))]
    tex=uv[up].reshape(-1,2)
    mat=np.linalg.lstsq(x,tex,rcond=None)[0]
    assert np.max(abs(x@mat-tex))<2e-6
    tex_up=top[:,:,:2]@mat[:2]+mat[2]
    # Find one sub-texel translation of the entire constant-colour roof chart.
    # Never displace the roof vertices or adjust individual corners independently.
    shifts=np.stack(np.meshgrid(np.arange(-32,33),np.arange(-32,33)),axis=-1).reshape(-1,2)/131072
    reference_area=area2(tex_up)
    for shift in shifts[np.argsort(np.linalg.norm(shifts,axis=1),kind='stable')]:
        moved=tex_up+shift
        simulated=area2(moved.astype('f4').astype('f2').astype('f8'))
        if (simulated*reference_area>0).all():break
    else:raise RuntimeError('No stable common shift')
    reference=a.base if a.level<2 else a.stem
    weights=np.array([[i,j,8-i-j] for i in range(9) for j in range(9-i)])/8.
    W=np.einsum('ij,kjl->kil',weights,tex_up).reshape(-1,2)
    errors={}
    for role in ('BaseColor','MaskMap','ControlMask','Emissive','Normal'):
        img=np.asarray(Image.open(a.f.parent/(reference+'_'+role+'.png')))
        err=float(abs(sample(img,W,role)-sample(img,W+shift,role)).max())
        assert err<.01,(role,err)
        errors[role]=round(err,6)
    tex_up=moved
    pts=np.unique(top.reshape(-1,3),axis=0)
    tris=list(top);maps=list(tex_up)
    for tri,q in zip(old[~up],uv[~up]):
        is_top=tri[:,2]>EDGE-.00001
        if is_top.sum()!=2:
            tris.append(warp(tri));maps.append(q)
            continue
        pivot=(np.flatnonzero(~is_top)[0]+1)%3
        src=np.roll(tri,-pivot,axis=0);atlas=np.roll(q,-pivot,axis=0)
        a0,d=src[0,:2],src[1,:2]-src[0,:2]
        u=(pts[:,:2]-a0)@d/d.dot(d)
        pick=(u>1e-5)&(u<1-1e-5)&(np.linalg.norm(pts[:,:2]-(a0+d*u[:,None]),axis=1)<2e-6)
        steps=np.r_[0.,np.sort(u[pick]),1.]
        steps=steps[np.r_[True,np.diff(steps)*np.linalg.norm(d)>1.e-5]]
        for s,e in zip(steps,steps[1:]):
            bary=np.array([[1-s,s,0.],[1-e,e,0.],[0.,0.,1.]])
            tris.append(warp(bary@src))
            maps.append(bary@atlas)
    hull=np.array(tris)
    # The planar splitter rounds XY at one micrometre. Restore original perimeter vertices.
    v=old.reshape(-1,3)
    d,i=cKDTree(v[:,:2]).query(hull[:,:,:2].reshape(-1,2))
    close=(d<2e-6).reshape(-1,3)
    hull[:,:,:2][close]=v[i[d<2e-6],:2]
    hull[:,:,2][hull[:,:,2]>5.7]=height(hull)[hull[:,:,2]>5.7]
    for idx in range(len(top),len(hull)):
        for j in range(3):
            if hull[idx,j,2]<5.:continue
            d=np.linalg.norm(hull[idx,j]-hull[:len(top)],axis=2)
            assert d.min()<.00001
            hull[idx,j]=hull[:len(top)][np.unravel_index(np.argmin(d),d.shape)]
    diag=topology(hull.reshape(-1,3),np.arange(hull.size//3).reshape(-1,3),1e-6)
    assert not any(diag.values()),diag
    return hull,np.array(maps),dict(cells=stats,chart_shift=shift.tolist(),checks=len(W),max_channel_difference=errors,top_faces=len(top),core_faces=len(hull),topology=diag)
def body(a,out):
    group=a.group(0)
    assert len(group)==68
    xyz,q,check=core(a,group)
    removed=[group]
    parts=[xyz];maps=[q];sec=[np.zeros(len(xyz),int)]
    equipment=[]
    for num,g in enumerate(a.groups.values(),start=1):
        if g[0]==0:continue
        tri=a.tri[g]
        if tri[:,:,2].max()<=DOOR+.00002:continue
        if tri[:,:,2].max()>6.:
            assert len(g) in (10,12)
            lo=tri.min((0,1));hi=tri.max((0,1))
            assert np.allclose((hi-lo),[3,4,1],atol=.0001)
            center=(lo+hi)*.5
            assert min(np.linalg.norm(center[:2]-s) for s in ([-23,-5],[-16,4]))<1.e-4
            z=height(tri)
            t=tri.copy()
            t[:,:,2]=np.where(t[:,:,2]>6.,z.max()+1.,z-.025)
            equipment.append(dict(center=center[:2].tolist(),top_m=round(float(z.max()+1),6),seating_m=.025))
        else:t=warp(tri)
        assert np.array_equal(t[tri[:,:,2]<=DOOR+.00002],tri[tri[:,:,2]<=DOOR+.00002])
        parts.append(t);removed.append(g);maps.append(a.q[g]);sec.append(np.full(len(t),num))
    assert len(equipment)==2
    detail=a.write(out,np.concatenate(removed),np.concatenate(parts),np.concatenate(maps),sections=np.concatenate(sec),eps=1e-7)
    return dict(**detail,**check,equipment=equipment,core_start=int(detail['before']-detail['removed']))
def grass(a,out):
    t,stats=surface_mesh(a.tri,{1,2})
    t[:,:,2]+=.015
    # Grass has a world-space terrain shader. Reuse the planar source UV orientation and scale.
    src=np.c_[a.tri[:,:,:2].reshape(-1,2),np.ones(a.tri.shape[0]*3)]
    tex=a.q.reshape(-1,2);uv=np.linalg.lstsq(src,tex,rcond=None)[0]
    drift=float(abs(src@uv-tex).max());assert drift<.00015
    q=t[:,:,:2]@uv[:2]+uv[2]
    detail=a.write(out,np.arange(len(a.t)),t,q,eps=1e-7)
    return dict(**detail,cells=stats,source_uv_fit_max=drift)
def window(a,out,reference):
    tri=warp(a.tri)
    # The same pane in the old far file has a front offset. Preserve its XY setback and
    # inherit the main pane's exact height by using the matching UV corner.
    q=reference.q.reshape(-1,2)
    d,ix=cKDTree(q).query(a.q.reshape(-1,2))
    assert d.max()<1.e-5 and len(np.unique(q,axis=0))==56
    z=warp(reference.tri).reshape(-1,3)[ix,2].reshape(-1,3)
    assert np.max(abs(z-tri[:,:,2]))<.006
    m=a.tri[:,:,2]>DOOR+.00002
    tri[:,:,2][m]=z[m]
    seq=np.zeros(len(tri),int)
    for j,grp in enumerate(a.groups.values()):seq[grp]=j
    return a.write(out,np.arange(len(tri)),tri,a.q,sections=seq)
def main(src,cache,out,record):
    k='Chicago/BakerDining'
    results={}
    near=Asset(src,cache,k,'BakerDining',0,'_Win',np.eye(3))
    for level in range(3):
        for layer in ('','_Gra','_Win'):
            a=Asset(src,cache,k,'BakerDining',level,layer,np.eye(3))
            if not layer:r=body(a,out)
            elif layer=='_Gra':r=grass(a,out)
            else:r=window(a,out,near)
            results[a.name]=r
            print(a.name,r['before'],r['after'],r['delta_bytes'],flush=True)
    record.write_text(json.dumps(results,indent=1)+'\n')
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
