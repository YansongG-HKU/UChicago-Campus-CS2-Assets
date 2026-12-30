"""Re-evaluate single-pixel reversals in 64-bit arithmetic on the imported Blender positions."""
from geo import *
from visibility_street import exposure
from ortho import axes
from visibility import cover
from base_footprint import B
def exact(p,t,x,y):
    q=p[t].astype('f8')
    a,b,c=q.transpose(1,0,2)
    u,v=(b-a)[:,:2].T;s,h=(c-a)[:,:2].T
    det=u*h-v*s
    nonzero=np.abs(det)>1.e-12
    div=np.where(nonzero,det,1.)
    X=x-a[:,0];Y=y-a[:,1]
    wb=(h*X-s*Y)/div;wc=(u*Y-v*X)/div
    w=np.column_stack([1.-wb-wc,wb,wc])
    z=np.sum(q[:,:,2]*w,1)
    good=(w.min(1)>=-1.e-12)&nonzero
    ids=np.flatnonzero(good)
    best=ids[np.argsort(-z[ids])[:3]]
    return [dict(face=int(i),depth=float(z[i]),side='back' if det[i]<0 else 'front',min_bary=float(w[i].min()))for i in best]
def check(a,N,num,el):
    count=0;wrong=[]
    for e in el:
        for az in np.arange(0,360,360/num):
            [p],step,o=project([(a.p,a.t)],az,e,N)
            z,i=raster(p,a.t,N)
            live=i>=0;count+=int(live.sum())
            d=(a.n@axes(az,e)[:,2])
            for y,x in np.argwhere(live&(d[i]<0)):
                face=int(i[y,x])
                j=exact(p,a.t,x+.5,y+.5)
                wrong.append(dict(x=int(x),y=int(y),azimuth_deg=float(az),elevation_deg=float(e),face=face,z=float(z[y,x]),dot=float(d[face]),exact=j))
    return dict(width=N,views=num*len(el),hits=count,reversed=len(wrong),
          exact_back_hits=sum(bool(v['exact'] and v['exact'][0]['side']=='back')for v in wrong),observations=wrong)
def inspect(d):
    a=readmesh(d,B,2)
    records=[]
    for N,num,e in [(480,18,(.5,6,18,36,60,84)),(664,24,(.3,2,5,10,25,48,71,88.5)),(983,24,(1.1,7.2,14.3,31.4,55.2,88.4))]:
        c=check(a,N,num,e);records.append(c)
        print('reverse',N,c['hits'],c['reversed'],c['exact_back_hits'],flush=True)
        if c['reversed']:print(c['observations'][0],flush=True)
    f,r=exposure(a,np.arange(len(a.t)),n=12,num=32)
    print('face-rays',sum(f),sum(r),flush=True)
    return dict(views=records,ray_front=int(sum(f)),ray_back=int(sum(r)),faces=len(f),directions_per_point=32*14,points_per_face=78)
if __name__=='__main__':inspect(P(sys.argv[1]))
