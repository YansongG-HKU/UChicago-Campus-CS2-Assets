"""Test the actual opaque mesh from local and oblique directions. This is a visibility screen, not proof for transparent materials."""
from geo import *
def Wgrid(n):
    return np.array([[i+.17,j+.23,n-i-j-.4]for i in range(n)for j in range(n-i)])/n
def cover(a,N=512,num=18,el=(.25,10,24,45,70,89),cull=0):
    hits=np.zeros(len(a.t),int);back=np.zeros_like(hits);best=np.zeros_like(hits)
    for e in el:
        for az in np.arange(0,360,360/num):
            [p],m,o=project([(a.p,a.t)],az,e,N)
            z,i=raster(p,a.t,N,cull)
            live=(z>-np.inf)
            d=np.bincount(i[live],minlength=len(hits))
            hits+=d;best=np.maximum(best,d)
            n=np.cross(p[a.t[:,1]]-p[a.t[:,0]],p[a.t[:,2]]-p[a.t[:,0]])[:,2]
            back[n<0]+=d[n<0]
    return hits,back,best
def hidden(m,ix,n=5,az=16,el=(.1,3,8,20,37,57,79,89.5),margin=.0006,ground=True):
    ix=np.asarray(ix,int)
    if len(ix)==0:return np.array([],int)
    w=Wgrid(n)
    pts=(w@m.tri[ix]).reshape(-1,3);ids=np.repeat(ix,len(w))
    live=np.zeros(len(ix),int)
    for e in np.deg2rad(el):
        for a in np.arange(0.,2*np.pi,2*np.pi/az):
            d=np.array([np.sin(a)*np.cos(e),-np.cos(a)*np.cos(e),np.sin(e)])
            keep=(m.n[ids]@d)>.001
            if not keep.any():continue
            o=pts[keep]+margin*d
            i,dist,uvw=m.cast(o,np.broadcast_to(d,o.shape))
            active=(i<0)
            if ground:active&=pts[keep,2]>.0001
            live+=np.bincount(np.nonzero(keep)[0][active]//len(w),minlength=len(ix))
    return live
def scan(d,k,t=2):
    m=readmesh(d,k,t);g=group(m)
    hits,back,best=cover(m,N=640,num=24,el=(.3,2.5,9,24,45,70,89))
    inactive=np.where(hits==0)[0]
    z=hidden(m,inactive,n=9,az=32)
    dead=inactive[z==0]
    print(k,t,'back',int(back.sum()),'of',int(hits.sum()),'unseen',len(inactive),'unseen2',len(dead))
    print('backfaces',sorted([(int(back[g==q].sum()),int(q))for q in m.groups if back[g==q].sum()],reverse=True)[:12])
    print('interior',[(int(q),len(c),list(map(int,np.intersect1d(c,dead))))for q,c in m.groups.items()if len(np.intersect1d(c,dead))][:16])
    return dict(inactive=inactive.tolist(),retire=dead.tolist(),backpixels=back.tolist(),frontpixels=(hits-back).tolist())
if __name__=='__main__':
    d=P(sys.argv[1])
    for s in sys.argv[2:]:
        k=key(s)
        f=d/'visibility'/(k+'.json')
        if not f.exists():savej(f,scan(d,k))
