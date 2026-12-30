"""Read each building independently. The paired shell must only be assessed at its original transform."""
from bk_joint_test import *
from masked_views import axes,cast,texture_a
from plane_clip import to_mesh
from grade_exposure import rows
from collections import Counter
A='Chicago/CampusNorthResidential'
def orientation(m,l,offset):
    q=(m.tri+offset-START)@R
    X,Z=np.meshgrid(np.linspace(.003,L-.003,300),np.linspace(.025,5.774,161))
    points=np.column_stack((X.ravel(),np.full(X.size,.157),Z.ravel()))
    geom=to_mesh(q)
    ret={}
    for sign in (1.,-1.):
        axis=np.array([0.,sign,0.])
        i,h,_=geom.cast(points,np.broadcast_to(axis,points.shape))
        ret[str(int(sign))]=dict(samples=len(i),miss=int((i<0).sum()),inward=int((geom.n[i,1]*sign<-.00001).sum()),
                 distance_m=np.percentile(h,[0,5,50,95,100]).round(7).tolist())
    return ret
def assembly(paired,residence,l,coords,size=697,count=17,levels=(.09,1.4,5.,10.,19.,34.,54.,71.,83.)):
    p=j(coords)
    offset=np.array(p['CampusNorthResidential'])[:3,3]-np.array(p['BakerDining'])[:3,3]
    b=readmesh(paired,K,l);r=readmesh(residence,A,l)
    ba,ra=texture_a(paired,K,l),texture_a(residence,A,l)
    context=[(b.p,b.t),(r.p+offset,r.t)]
    counts=Counter();index=Counter()
    for angle in levels:
        for az in np.arange(count)*360./count+2.37:
            (x,y),_,_=project(context,az,angle,size)
            v=axes(az,angle)[:,2]
            z,i=cast(x,b,size,ba)
            inside=(i>=0)&((b.n@v)[i]<-.00001)
            counts['angles']+=1
            counts['dining_samples']+=int((i>=0).sum())
            counts['open_before_assembly']+=int(inside.sum())
            if not inside.any():continue
            back,_=cast(x,b,size,ba,cull=1)
            front,_=cast(y,r,size,ra,cull=1)
            visible=inside&(back<z-.00002)&(front<z-.00002)
            counts['uncovered_back']+=int(visible.sum())
            counts['through']+=int((visible&~np.isfinite(np.maximum(back,front))).sum())
            index.update(i[visible].tolist())
    out=dict(orientation=orientation(r,l,offset),samples=dict(counts),faces=index.most_common(18))
    for display,obj in [('double',raw(paired,K,l)),('blender',b)]:
        cross=inside_extent(obj.tri)
        out[display]=cross
    print(paired,l,out['double'],out['blender'],counts,out['faces'][:8],flush=True)
    return out
def inside_extent(t):
    hits=inside(t)
    return dict(crossing=len(hits),area_m2=round(float(sum(i[2]for i in hits)),9))
if __name__=='__main__':
    d,old,paired,c=map(P,sys.argv[1:5])
    for p in (paired,old):
        for l in range(3):
            r=assembly(p,d,l,c)
            print(r['orientation'])
