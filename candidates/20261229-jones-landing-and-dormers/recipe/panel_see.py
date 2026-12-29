from geo import *
from visibility_street import directions,Wgrid
def rays(b,w,inds,grid=6,num=16,front=True,angles=(-35,-8,-1,1,8,18,36,63,86)):
    loc=Wgrid(grid);q=(loc@w.tri[inds]).reshape(-1,3)
    norm=np.repeat(w.n[inds],len(loc),0)
    rr=np.zeros(len(inds),int)
    for d in directions(num,angles):
        keep=(norm@d>.003)if front else abs(norm@d)>.003
        if not keep.any():continue
        p=q[keep]+d*.0002
        i,t,uv=b.cast(p,np.broadcast_to(d,p.shape))
        rr+=np.bincount(np.nonzero(keep)[0][i<0]//len(loc),minlength=len(inds))
    return rr
def window_check(d,k,l,grid=6,num=16):
    b=readmesh(d,k,l);w=readmesh(d,k,l,'_Win');g=group(w)
    ix=np.arange(len(w.t))
    rr=rays(b,w,ix,grid,num)
    f,h,q=b.cast(w.tri.mean(1)+w.n*.0001,-w.n)
    hit,dz,q=b.cast(w.tri.mean(1)+w.n*.0001,w.n)
    for id,s in w.groups.items():
        if rr[s].sum()==0 or (h[s]>.11).any() or (dz[s]<.05).any()or (h[s]<.0008).any():print(id,len(s),rr[s].sum(),desc(w.tri[s]),round(float(h[s].min()),4),round(float(dz[s].min()),4))
    return rr
if __name__=='__main__':window_check(P(sys.argv[1]),key(sys.argv[2]),*map(int,sys.argv[3:]))
