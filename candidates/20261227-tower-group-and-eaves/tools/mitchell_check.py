"""Run on Blender caches of four actual export components in metres.
References: assembly_coordinates.json in TowerGroup, completion and closeout.
"""
from anchor_faces import fbx
from review import save,j
from pathlib import Path
import numpy as np,shapely as sh,sys
from collections import Counter
from fbx_helpers import digest
names=['MitchellTower','HutchinsonCommons','ReynoldsClubhouse','MandelHall']
C=17.707499504089355
joints=[(0,1,(C-5,35,0),(-1,0,0),4,13),(0,2,(C,30,0),(0,-1,0),4,9),(2,3,(C,-4,0),(0,-1,0),5,9)]
def exterior(meshes,delta=0.):
    samples=[]
    for a in np.arange(-3,4)/10:
        for b in np.arange(-3,4)/10:
            samples.extend([([C-4+a,75,2+b],[0,-1,0]),([C-4+a,-75,2+b],[0,1,0]),
                           ([-80,-4+a,2+b],[1,0,0]),([80,-4+a,2+b],[-1,0,0])])
    x,r=map(lambda a:np.array(a,float),zip(*samples));t=[];f=[]
    x+=np.c_[-r[:,1],r[:,0],np.zeros(len(r))]*delta
    for m in meshes:
        i,d,_=m.cast(x,r)
        t.append(d);f.append((m.n[i]*r).sum(1))
    s=np.min(t,axis=0);w=np.argmin(t,axis=0);a=np.array(f)[w,np.arange(len(s))]
    return dict(rays=len(s),misses=int((s>160).sum()),rear=int((a>=0).sum()),first=sorted(Counter(map(int,w)).items())),s
def samePlane(m,x,v,sign):
    axis=int(abs(v).argmax())
    sel=(abs((m.tri-x)@v)<.000035).all(1)&((m.n@v)*sign>.99995)
    polygons=sh.polygons(np.delete(m.tri[sel],axis,axis=2).round(5))
    return sh.union_all(sh.make_valid(polygons))
def planar(m,x,v):
    axis=int(abs(v).argmax())
    sel=(abs((m.tri-x)@v)<.000035).all(1)
    polygons=sh.polygons(np.delete(m.tri[sel],axis,axis=2).round(5))
    return sh.union_all(sh.make_valid(polygons))
def seams(meshes):
    rows={};total=Counter()
    for i,k,x,v,w,h in joints:
        v=np.array(v);x=np.array(x)
        tangent=np.array([-v[1],v[0],0])
        P=np.array([x+tangent*u*w+[0,0,z]for u in (-.8,-.4,0,.4,.8)for z in (.1,2,5,h)])
        R=np.broadcast_to(v,P.shape)
        hit=[]
        for m in (meshes[i],meshes[k]):
            a,b,_=m.cast(P-.0003*R,R)
            c,d,_=m.cast(P+.0003*R,-R)
            hit.append((abs(b-.0003)<.00009)|(abs(d-.0003)<.00009))
        n=np.sum(hit,axis=0)
        patches=[{s:samePlane(m,x,v,s) for s in (-1,1)} for m in (meshes[i],meshes[k])]
        areas={p:round(sum(patches[0][s].intersection(patches[1][s*t]).area for s in (-1,1)),7)
            for t,p in [(1,'same'),(-1,'opposed')]}
        diff=planar(meshes[i],x,v).intersection(planar(meshes[k],x,v)).area
        rows[names[i]+'-'+names[k]]=dict(orientation_m2=areas,single=int((n==1).sum()),missed=P[n==0].round(5).tolist(),
                 doubled=P[n>1].round(5).tolist(),plane_common_m2=round(float(diff),7))
        total.update(n.tolist())
    return dict(hit_counts=[total[q]for q in range(3)],seams=rows)
def details(m):
    rec=[]
    for s in (0,1):
        normal=np.eye(3)[s]
        def pts(t,z):
            p=np.empty((len(t),3))
            p[:,1-s]=[C,35][1-s]+t;p[:,s]=[C,35][s]+8.;p[:,2]=z
            i,d,b=m.cast(p,np.broadcast_to(-normal,p.shape))
            return i,d
        T,Z=np.meshgrid(np.linspace(-.34,.34,79),np.linspace(.31,4.97,143))
        i,d=pts(T.ravel(),Z.ravel());assert (i>=0).all()
        rec.append(dict(positive_axis=s,door_samples=len(d),blocked_10cm_or_more=int((d<2.90).sum()),min_depth=float(d.min())))
        T,Z=np.meshgrid(np.linspace(-.31,.31,61),np.linspace(13.23,16.8,101))
        i,d=pts(T.ravel(),Z.ravel());assert (i>=0).all()
        rec[-1].update(window_samples=len(d),blocked_window_10cm_or_more=int((d<2.90).sum()))
    return rec
def eave(m):
    x,y=np.meshgrid(np.arange(-23.545,11.972,.010),np.r_[np.arange(23.707,23.95,.010),np.arange(38.063,38.3,.010)])
    r=np.c_[x.ravel(),y.ravel(),np.ones(x.size)*25]
    i,d,_=m.cast(r,np.broadcast_to([0.,0.,-1.],r.shape))
    q=(i>=0)&(m.n[i,2]>.25)&(25-d>14.5)
    return dict(rays=len(r),roof_hits=int(q.sum()),no_hit=int((i<0).sum()),rear=int(((i>=0)&(m.n[i,2]<0)).sum()))
def datum(m,c):
    x,X,y,Y=c
    spans=[]
    for ax in (0,1):
        a,b,A,B=c if ax==0 else [y,Y,x,X]
        for u,s in [(a,-1),(b,1)]:
            r=np.arange(A+.053,B-.049,.02)
            p=np.c_[r*0.+(u+s*1.5),r,np.zeros(len(r))]
            if ax:p=p[:,[1,0,2]]
            v=np.broadcast_to(np.eye(3)[ax]*-s,p.shape)
            row=dict(axis=ax,sign=s,rays=len(r))
            for z,field in [(.025,"base"),(-.025,"below"),(.65,"wall")]:
                p[:,2]=z;i,d,_=m.cast(p,v)
                q=(i>=0)&(d<2.35)
                row[field]=dict(contact=int(q.sum()),rear=int((q&((m.n@np.eye(3)[ax])[i]*s<0.)).sum()))
            spans.append(row)
    return spans
def run(src,wip):
    rects=[(C-5,C+5,30.,40.),(-24.2925,C-5,23.,39.),(C-6,C+6,-4.,30.),(C-14,C+6,-40.,-4.)]
    stack=[]
    output=[]
    for level in range(3):
        before=[];after=[];notes={}
        for name in names:
            key='Chicago/'+name
            a,b=fbx(src,key,level)
            c,d=fbx(wip if key in j(wip/'index.json')else src,key,level)
            before.append(b);after.append(d)
            notes[name]=dict(original=digest(a),candidate=digest(c))
        stack.append(after)
        x,t=exterior(before);y,u=exterior(after)
        output.append(dict(tier=level,assets=notes,before=seams(before),after=seams(after),prior_exterior=x,
            history_offsets=[exterior(before,r)[0] for r in (-.001,.001)],offsets=[exterior(after,r)[0] for r in (-.001,.001)],
            prior_ground=[datum(m,c) for m,c in zip(before,rects)],ground=[datum(m,c) for m,c in zip(after,rects)],
            prior_eave=eave(before[1]),current_eave=eave(after[1]),
            candidate_exterior=y,max_first_depth_shift_m=round(float(abs(t-u).max()),8),
            prior_blocking=details(before[0]),candidate_blocking=details(after[0])))
        print(level,[(r['hit_counts'],[v['plane_common_m2']for v in r['seams'].values()]) for r in [output[-1]['before'],output[-1]['after']]],y['misses'],y['rear'],output[-1]['max_first_depth_shift_m'])
    combinations=[]
    for l in range(3):
        for r in range(3):
            record=seams([stack[x][i]for i,x in enumerate([l,r,r,l])])
            combinations.append(dict(levels=[l,r,r,l],**record))
    return dict(levels=output,adjacent_levels=combinations)
if __name__=='__main__':
    src,wip,out=map(Path,sys.argv[1:4])
    save(out,dict(scope='Four opaque FBX bodies, group metres. Nominal joint plane counts at 60 stations per tier and the 196 exterior first hits per tier at the previous closeout location. Offsets are perpendicular to the exterior rays at -1 mm and +1 mm. Rectangular perimeter casts at +25 mm, -25 mm and +650 mm from 1.5 m outside the nominal wall. Tower, Commons, Clubhouse, Hall. No CS2.',**run(src,wip)))
