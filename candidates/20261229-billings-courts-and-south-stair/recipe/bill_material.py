"""Validate the cast depth and colour at the actual tower apertures on the imported, filtered sheets."""
from geo import *
from opaque_base import texture
from PIL import Image
from palette import sample
from bill_windows import K
def panels(d,l):
    m=readmesh(d,K,l)
    with Image.open(texture(d,K,l)) as image:arr=np.asarray(image)
    cases=[]
    def trace(x,y,ax,sign,xs,z):
        org=np.repeat([[x,y,0.]],len(xs)*len(z),axis=0)
        org[:,1-ax]+=np.repeat(xs,len(z))
        org[:,2]+=np.tile(z,len(xs))
        axis=np.eye(3)[ax]*sign
        f,h,b=m.cast(org[...]+axis*1.3,np.broadcast_to(-axis,org.shape))
        assert np.min(f)>=0
        val=sample(arr,m.sample(f,b),'BaseColor')
        return dict(n=len(f),dark=int((val[:,:3].mean(1)<92.).sum()),
            median_rgb=np.median(val[:,:3],0).round(3).tolist(),hit_depth_m=np.percentile(h-1.3,[0.,50.,100.]).round(5).tolist())
    for x in (-23.,23.):
        for ax in (1,0):
            for sign in (-1,1):
                for offset in (-3.5,3.5):
                    p=np.array([x,-16.])
                    p[ax]+=sign*7.
                    u=trace(*p,ax,sign,offset+np.linspace(-.81,.81,13),np.linspace(30.3,35.7,27))
                    cases.append(dict(center=p.tolist(),axis=ax,side=sign,shift=offset,**u))
    light=trace(0.,-16.78,1,-1,np.linspace(-1.32,1.32,53),np.linspace(4.07,4.13,7))
    return dict(openings=cases,band=light)
if __name__=='__main__':
    for r in sys.argv[1:]:
        for l in range(3):
            q=panels(P(r),l)
            print(r,l,[(a['dark'],a['hit_depth_m'][1],a['median_rgb'][0])for a in q['openings']],q['band'])
