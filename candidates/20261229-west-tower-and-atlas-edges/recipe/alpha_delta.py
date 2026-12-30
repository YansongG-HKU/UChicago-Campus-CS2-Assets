"""Diagnose cutout vs nearest front-facing stone at the same physical point in the two higher tiers."""
from panel_alpha import *
from opaque_base import texture
from rays import bary
from ortho import raster
from precision import overlap
def locate(d,k,l=2):
 a=readmesh(d,k,l);g=group(a);A=texture_a(d,k,l)
 if A is None:return
 S=A.shape[0];q=a.uv.reshape(-1,2)
 p=np.column_stack([q[:,0]*S,(1.-q[:,1])*S,np.zeros(len(q))])
 _,i=raster(p,np.arange(len(q)).reshape(-1,3),S)
 y,x=np.where((A<=127)&(i>=0))
 f=i[y,x];Q=np.c_[(x+.5)/S,1.-(y+.5)/S]
 w=bary(a.uv[f],Q)
 P0=np.einsum('ij,ijk->ik',w,a.tri[f])
 return a,A,i,y,x,f,P0
def depth(m,pos,n):
 f,h,b=m.cast(pos+.35*n,-n)
 front=(f>=0)&(np.einsum('ij,ij->i',m.n[f],n)>.22)
 return np.where(front,h-.35,np.inf)
def report(d,k,l=2):
 R=locate(d,k,l)
 if R is None:return
 a,A,i,y,x,f,p=R;g=group(a)
 if len(f)==0:return
 r=overlap(a.uv)['pairs_gt_1e_minus_9'];print(k,len(f),'of',np.sum(i>=0),'overlap',r)
 dist=[depth(readmesh(d,k,m),p,a.n[f]) for m in (0,1)]
 for j,count in Counter(g[f]).most_common(10):
    ix=np.where(g[f]==j)[0]
    print(j,count,'extent',desc(p[ix]),'on±30',*[int(np.sum(abs(t[ix])<.03))for t in dist],'±5cm',*[int(np.sum(abs(t[ix])<.05))for t in dist],'≤35cm',*[int(np.sum(abs(t[ix])<.35))for t in dist],'nonhit',*[int(np.sum(~np.isfinite(t[ix])))for t in dist])
    if k.endswith('WieboldtHall'):
        for z in np.unique(f[ix]):print(int(z),desc(p[f==z]),np.unique(A[y[f==z],x[f==z]])[:8])
if __name__=='__main__':
 for k in sys.argv[2:]:report(P(sys.argv[1]),key(k))
