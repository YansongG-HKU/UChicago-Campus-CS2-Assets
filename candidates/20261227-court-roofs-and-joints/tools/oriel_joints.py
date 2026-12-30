"""Infill the two bracket triangles missing between each set of three sloping underside faces."""
from ida_join import tri4
from surface import normal
from scipy.spatial import cKDTree
import numpy as np
def braces(model,refs):
    ret=[]
    for j0 in refs:
        f=model.take([j0]);bottom=f[:,:,2].min()
        take=f[(f[:,:,2].min(1)<bottom+.01)&(f[:,:,2].max(1)>bottom+.50)]
        assert len(take)==3 and (normal(take)[:,2]<-.3).all()
        peaks=np.unique(take[take[:,:,2]>bottom+.5].round(4),axis=0)
        lows=np.unique(take[take[:,:,2]<bottom+.01].round(4),axis=0)
        assert len(peaks)==4 and len(lows)==3
        peaks=peaks[peaks[:,1].argsort()];lows=lows[lows[:,1].argsort()]
        for i in (0,1):
            tri=np.array([peaks[i+1],lows[i],lows[i+1]])
            if normal(tri[None])[0,2]>0:tri=tri[::-1]
            ret.append(tri)
    return np.asarray(ret)
def collars():
    # Three projecting triplets stand clear of their supporting gables.
    # Return each existing frame to just inside the stone face, retaining
    # the narrow spaces between frames and the original front lights.
    out=[]
    for axis,x,y,s in [(0,-1.75,-41.4,-1.),(0,14.25,-41.4,1.),(1,-49.90,6.25,-1.)]:
        def p(u,v,z):return np.array([u,v,z])if axis==0 else np.array([v,u,z])
        def pos(d,r,h):return p(x+s*d,y+r,h)
        A,B=.10,.58
        lo,hi=19.26,21.95
        for t in (-2.15,0.,2.15):
            L,H=t-1.05,t+1.05
            for r,sy in ((L,-1),(H,1)):
                out.extend(tri4(pos(A,r,lo),pos(A,r,hi),pos(B,r,hi),pos(B,r,lo),p(0.,sy,0.)))
            for h,sz in ((lo,-1),(hi,1)):
                out.extend(tri4(pos(A,L,h),pos(A,H,h),pos(B,H,h),pos(B,L,h),p(0.,0.,sz)))
            out.extend(tri4(pos(A,L,lo),pos(A,L,hi),pos(A,H,hi),pos(A,H,lo),p(-s,0.,0.)))
    return np.array(out)
def bridge():
    # East edge of the west bay stops 8 cm short of the main mass.
    # The second wing already occupies the part south of -36.20.
    A,B=-1.83,-1.75
    Y,H=-33.25,17.9
    L=-36.20
    out=[]
    out.extend(tri4([A,Y,2.1],[A,Y,H],[B,Y,H],[B,Y,2.1],[0,1,0]))
    out.extend(tri4([A,Y,H],[A,L,H],[B,L,H],[B,Y,H],[0,0,1]))
    for l,h,z,Z in [(L,-34.525,1.4,1.4),(-34.525,Y,1.4,2.1)]:
        out.extend(tri4([A,l,z],[A,h,Z],[B,h,Z],[B,l,z],[0,0,-1]))
    return np.array(out)
