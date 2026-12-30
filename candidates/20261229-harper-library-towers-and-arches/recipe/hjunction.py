"""Split the two shared end-wall edges at the foot of the clerestory.
The interpolated point already exists on the source edge in the FBX. Encoding it explicitly
keeps the T-junction straight on both sides after Blender converts to single precision.
"""
from hanchors import *
from surface import flat,normal
from planeaudit import test
def seats(d,l,out):
    a=asset(d,A,l);m=readmesh(d,A,l)
    pairs=test(m)['same']['pairs']
    assert len(pairs)==2
    drop=[];new=[];tex=[];details=[]
    for area,i,j in pairs:
        assert area<2.e-6
        t=a.tri[i];q=a.q[i]
        assert np.max(np.ptp(t[:,0]))<1.e-8
        point=a.tri[j][np.argmin(abs(a.tri[j,:,1]-8.9)+abs(a.tri[j,:,2]-22.33948))]
        a0=t;v=np.roll(t,-1,axis=0)-t
        w=((point-a0)*v).sum(1)/(v*v).sum(1)
        err=np.linalg.norm((1.-w[:,None])*a0+w[:,None]*np.roll(t,-1,axis=0)-point,axis=1)
        k=err.argmin()
        assert .02<w[k]<.98 and err[k]<1.e-11 and abs(abs(point[0])-22.5)<1.e-6
        u=(1.-w[k])*q[k]+w[k]*q[(k+1)%3]
        ta=t.copy();tb=t.copy();qa=q.copy();qb=q.copy()
        ta[(k+1)%3]=tb[k]=point
        qa[(k+1)%3]=qb[k]=u
        drop.append(i);new.extend([ta,tb]);tex.extend([qa,qb])
        details.append(dict(face=i,other=j,blender_area_m2=area,ratio=w[k],deviation_m=err[k]))
    tex=np.asarray(tex);new=np.asarray(new)
    a0=orient(tex.astype('f4').astype('f8'))
    a1=orient(tex.astype('f2').astype('f8'))
    assert (a0*a1>0.).all()and np.min(abs(np.r_[a0,a1]))>2e-9
    op=a.write(out/'edits',drop,new,tex,flat(new),eps=1.e-8)
    savej(out/'records'/('joint'+str(l)+'.json'),dict(operations=details,write=op))
    print(l,len(drop),len(new),op['after_topology'],flush=True)
