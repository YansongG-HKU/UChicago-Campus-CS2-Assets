"""Audit the four Women's Quadrangle FBX deliveries in the common frame. No transformations or terrain fit."""
from review import j,save
from window_match import data,measures,support
from pathlib import Path
from rays import Mesh,points
from scipy.spatial import cKDTree
from planar_screen import check
import numpy as np,sys,shapely
walls={'FosterHall':(-1.75,14.25,19.5),'KellyHall':(-1.,11.5,16.55),'GreenHall':(-2.,11.5,18.5),'BeecherHall':(-2.55,10.45,16.55)}
def levels(src,name):
    k='Chicago/'+name
    stem=j(src/'index.json')[k]['base']
    return [data(src/'cache',k,stem,l) for l in [0,1,2]]
def total(mask):return int(np.count_nonzero(mask))
def grid(x,X,z,Z,nx=132,nz=171):
    return np.meshgrid(np.linspace(x+.001,X-.001,nx),np.linspace(z+.002,Z-.002,nz))
def seam(m,y,sg,x,z):
    # Start inside the nearest 7 cm of air. The outside wall of an
    # independent unit must have an outward face within 3 cm of the seam.
    P=np.c_[x.ravel(),np.full(x.size,y+.07*sg),z.ravel()]
    i,d,_=m.cast(P,np.tile([0.,-sg,0.],(len(P),1)))
    good=(i>=0)&(d<.1001)&(m.n[i,1]*sg>.05)
    return good
def seams(items):
    names=list(walls)
    report=[]
    for a,b,y in zip(names,names[1:],[-32.9,-7.3,32.9]):
        lo,hi,za=walls[a];l,r,zb=walls[b]
        x,z=grid(max(lo,l),min(hi,r),0.,min(za,zb))
        A=[seam(m,y,1.,x,z) for m,w in items[a]]
        B=[seam(m,y,-1.,x,z) for m,w in items[b]]
        independent=[]
        for n,sg in [(a,1.),(b,-1.)]:
            l,r,h=walls[n];X,Z=grid(l,r,0.,h)
            independent.append([total(seam(m,y,sg,X,Z))for m,w in items[n]])
        report.append(dict(order=[a,b],y=y,samples_per_grid=int(x.size),own_width_first_outward=independent,
            overlap_xz_m=[max(lo,l),min(hi,r),0.,min(za,zb)],through_misses=[[total(~u&~v)for v in B]for u in A],
            both_outward=[[total(u&v)for v in B]for u in A]))
    return report
def bracket(levels,x,side,y,w,z):
    u,v=grid(0.,1.,y-w/2,y+w/2,79,241)
    d=np.abs(v-y)/(w*.5);keep=d<1.-.32*u
    P=np.c_[x+side*u[keep],v[keep],np.full(keep.sum(),z-.85)]
    out=[]
    # Also probe the interiors of the two missing faces, avoiding all edges.
    Q=[]
    for sy in (-1.,1.):
        p=np.array([[x+side,y+sy*.34*w,z],[x,y+sy*.25*w,z-.7],[x,y,z-.7]])
        Q.extend([np.array([i,j,50-i-j])/50@p for i in range(1,49)for j in range(1,50-i)])
    Q=np.array(Q)
    for m,_ in levels:
        i,d,_=m.cast(P,np.tile([0.,0.,1.],(len(P),1)))
        ii,D,_=m.cast(Q-[0.,0.,.0015],np.tile([0.,0.,1.],(len(Q),1)))
        out.append(dict(footprint_rays=len(P),penetrations_above_bracket=total(d>.8502),
            forward_rear_only=total((d<=.8502)&(m.n[i,2]>.001)),infill_probes=len(Q),
            underside_matched=total((abs(D-.0015)<.0001)&(m.n[ii,2]<-.001))))
    return out
def upper(items,name):
    if name=='FosterHall':
        lamps=[(0,14.25,1.,-41.4),(0,-1.75,-1.,-41.4),(1,-49.9,-1.,6.25)]
        positions=[-2.15,0.,2.15];z,Z=19.26,21.95;dy=.57;gap=.425
    else:
        G=name=='GreenHall';y0={'BeecherHall':41.75,'KellyHall':-20.1,'GreenHall':12.8}[name]
        lamps=[(0,x,s,y0)for s,x in zip((-1.,1.),walls[name][:2])]
        positions=[x-y0 for x in (-1.25,1.85,10.15,12.8,15.45,23.75,26.85)]if G else [-1.45,0.,1.45]
        z,Z=(18.31,21.05)if G else (13.46,15.95);dy=.40;gap=.425 if G else .575
    out=[]
    for m,w in items:
        ok=n=0
        for ax,x,sg,y in lamps:
            for cy in positions:
                for h,sz in ((z,1.),(Z,-1.)):
                    D,U=grid(.58-gap,.58-.025,cy-dy,cy+dy,6,19)
                    pts=np.c_[x+sg*D.ravel(),y+U.ravel(),np.full(U.size,h-.001*sz)]
                    if ax:pts=pts[:,[1,0,2]]
                    i,d,_=m.cast(pts,np.tile([0.,0.,sz],(len(pts),1)))
                    ok+=total((abs(d-.001)<.0002)&(m.n[i,2]*sz<-.99));n+=len(pts)
        out.append(dict(underside_and_head_probes=n,matched=ok))
    return out
def traceries(root,name,items):
    from PIL import Image
    from palette import sample
    folder=root/'staged'/'Chicago'/name
    # Coordinates measured on the LOD1 exports, not on the painted LOD2.
    if name=='FosterHall':
        targets=[(1,-1.,-50.05,6.25,27.2),(0,-1.,-1.9,-41.4,27.2),(0,1.,14.4,-41.4,27.2)]
        targets+=[(1,s,x,y,23.3)for s,x,Y in [(-1.,-48.65,[-12.75,-5.75]),(1.,-36.05,[-4.75,-11.75])]for y in Y]
    elif name=='GreenHall':
        targets=[(0,s,x,y,h)for x,s in [(-2.15,-1),(11.65,1)]for y,h in [(12.8,27),(.3,25),(25.3,25)]]
    else:
        c,d=(-20.1,7.936)if name=='KellyHall'else (41.75,5.487)
        targets=[(0,s,x+.15*s,y,h)for x,s in zip(walls[name][:2],[-1,1])for y,h in [(c,23.25),(c-d,19.9),(c+d,19.9)]]
    results=[]
    for l,(m,w) in enumerate(items):
        img=np.asarray(Image.open(folder/(name+('_LOD2'if l==2 else '')+'_BaseColor.png')))
        centers=[];sides=[]
        for ax,s,x,y,z in targets:
            for spans,out in [([-.09,0,.09],centers),([-.535,.535],sides)]:
                c,h=np.meshgrid(np.array(spans)+y,np.linspace(z-2.54,z-1.75,17))
                p=np.c_[h.ravel()*0+x+s*.38,c.ravel(),h.ravel()]
                if ax:p=p[:,[1,0,2]]
                idx,d,b=m.cast(p,np.tile(-s*np.eye(3)[ax],(len(p),1)))
                fill=sample(img,m.sample(idx,b),'BaseColor')[:,:3].mean(1)
                out.append(total((idx>=0)&(d<.45)&(fill<110.)))
        results.append(dict(dark_of_51=centers,dark_at_sides_of_34=sides))
    return results
def run(root):
    g={name:levels(root,name)for name in walls}
    report=dict(seams=seams(g),units={})
    for name,items in g.items():
        z=dict(support=[support(w,m)for m,w in items],far_vs_near=measures(items[-1][1],items[0][1]),
               end_height_m=[round(float(m.p[:,2].max()),4)for m,w in items],upper=upper(items,name),plane=check(items[-1][0]))
        if name=='FosterHall':
            z['west_bay']=bracket(items,-1.83,-1.,-35.8,5.1,2.1)
            z['pinnacles_m']=[]
            for x,y in [(13.95,-48.8),(13.85,-33.5),(-2.45,-49.2)]:
                ox,oy=grid(x-.063,x+.063,y-.063,y+.063,12,12)
                p=np.c_[ox.ravel(),oy.ravel(),np.full(ox.size,32.)]
                z['pinnacles_m'].append([[round(float(a),5)for a in np.percentile(32.-m.cast(p,np.tile([0.,0.,-1.],(len(p),1)))[1],[0,50,100])]for m,w in items])
        if name in ('KellyHall','BeecherHall'):
            for key,side,x in [('west_bay',-1.,walls[name][0]),('east_bay',1.,walls[name][1])]:
                z[key]=bracket(items,x,side,-20.1 if name=='KellyHall'else 41.75,3.8,5.5)
        z['lancets']=traceries(root,name,items)
        report['units'][name]=z
    return report
if __name__=='__main__':
    before,after,dest=map(Path,sys.argv[1:])
    from course_seat import verify
    ties={n:[verify(a[0],b[0],n)for a,b in zip(levels(before,n)[:2],levels(after,n)[:2])] for n in walls}
    save(dest,dict(courses=ties,scope='Blender FBX reopen only, no translation, exact common grid, local XYZ in metres. Rows south unit, columns north. Opaque geometry only.',before=run(before),after=run(after)))
