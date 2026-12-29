from building_parts import *
from visibility_street import exposure
def hood(x,e):
    y0,y1=(-8.66,-8.827) if e==-1 else (6.81,6.977)
    tri=solid([(y0,24.566),(y1,24.577),(y0,24.706)],x-.997,x+.997,0)
    omit=(abs(tri[:,:,1]-y0)<.00005).all(1)
    assert omit.sum()==2
    return tri[~omit]
def add_lips(parts,verify=False):
    # Omit only seams internal to the body. Check all of them from both
    # sides in the *joint* trimmed assembly. No reliance on mutual hiding.
    trim=dict(ceiling=list(range(6)),dormers=[j*16+i for j in range(10)for i in (14,15)],
        arms=[1,7,13,19])
    retired=[]
    for k,ix in trim.items():
        retired.append(parts[k][ix]);parts[k]=np.delete(parts[k],ix,axis=0)
        if not len(parts[k]):del parts[k]
    parts['hood']=np.vstack([hood(x,e)for x in (-21.7,-14.8,-7.9,-1.,5.9)for e in (-1,1)])
    if not verify:return
    old=np.vstack(retired);t=np.vstack([old,*parts.values()])
    ix=np.arange(len(old))
    f,b=exposure(soup(t),ix,n=26,num=96,drop=set(ix.tolist()))
    print('trim',f+b,flush=True)
    assert not np.any(f+b)
    return dict(retired=trim,front=f.tolist(),back=b.tolist())
