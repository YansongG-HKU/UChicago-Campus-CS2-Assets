"""Derive nine visible chimney seats from the actual exported roofs and both adjacent cap profiles."""
from replace_mesh import axes_for
from fbx_helpers import *
from components import components
from rays import Mesh
from review import j,save
from surface import normal
from pathlib import Path
import sys
HALLS={'FosterHall':(3,28.14),'GreenHall':(2,28.84),'KellyHall':(2,24.84),'BeecherHall':(2,24.84)}
def stacks(m,name,cap=False,legacy=False):
    count,H=HALLS[name]
    out=[]
    for g in components(m.p,m.t,.0001):
        if len(g) not in (10,12):continue
        q=m.tri[g]
        a=q.min((0,1));b=q.max((0,1))
        if not (H-.15<b[2]<H+.001):continue
        if cap:
            if abs((b-a)[2]-.24)>.0001 or abs(b[2]-H)>.0001:continue
            if not np.allclose((b-a)[:2],[1.26,1.02],atol=.0001):continue
        elif (b-a)[2]<2.7 or max((b-a)[:2])>1.4 or min((b-a)[:2])<.7:continue
        assert (np.max(abs(m.n[g]),axis=1)>.999999).all()
        out.append((g,a,b))
    assert len(out)==count or (legacy and name=='KellyHall' and len(out)==4),(name,len(out))
    return sorted(out,key=lambda x:float(x[1][1]))
def seat(m,g,a,b,high,probes=53):
    # Ignore the shaft and all ornament above this component. Start above
    # the highest adjacent roof plane and below the chimney cap.
    mask=np.ones(len(m.t),bool);mask[g]=False
    mask &= (m.n[:,2]>.20)&(m.tri[:,:,2].min(1)<high)
    s=Mesh(m.p,m.t[mask])
    x,y=np.meshgrid(*[np.linspace(a[i]+.00004,b[i]-.00004,probes)for i in range(2)])
    p=np.c_[x.ravel(),y.ravel(),np.full(x.size,high)]
    ids,d,_=s.cast(p,np.tile([0.,0.,-1.],(len(p),1)))
    assert np.all(ids>=0)
    z=high-d
    assert np.ptp(z)<1.90 and z.min()>high-6.,(z.min(),z.max(),high)
    return z
def path(root,k,l):
    name=j(root/'index.json')[k]['base']+['','_LOD1','_LOD2'][l]+'.fbx'
    file=root/'staged'/k/name
    f=root/'cache'/k/(name+'.npz')
    return file,Mesh.read(f)
def profile(root,k):
    f= k.split('/')[-1]
    cap=[stacks(path(root,k,l)[1],f,True)for l in (0,1)]
    for (g,a,b),(h,A,B) in zip(*cap):
        assert np.max(abs(np.r_[a,b]-np.r_[A,B]))<.0001
    return cap[1]
def edit(root,dest,k):
    name=k.split('/')[-1]
    caps=profile(root,k)
    logs=[]
    for l in range(3):
        src,m=path(root,k,l)
        tree,version=parse_fbx.parse(str(src));geo=node(tree,'Objects/Geometry')
        raw=field(geo,'Vertices',3);R=axes_for(raw,m.p)
        P=raw@R;old=P.copy()
        touched=np.zeros(len(P),bool);log=[]
        for (g,a,b),(_,ca,cb) in zip(stacks(m,name),caps):
            assert np.max(abs((a+b-ca-cb)[:2]))<.0002
            ids=np.unique(m.t[g])
            assert not np.any(touched[ids]);touched[ids]=True
            assert np.isin(m.t,ids).any(1).sum()==len(g)
            h=cb[2]-.85
            inside=seat(m,g,a,b,h)
            A=a.copy();B=b.copy()
            if l==2:
                A[:2]=ca[:2];B[:2]=cb[:2]
                B[2]=cb[2]
            roof=seat(m,g,A,B,h)
            # The flat lower closing face lies entirely within solid roof,
            # with an extra 25 mm under the lower uphill/downhill contact.
            if A[2]>roof.min()-.01:A[2]=np.floor(roof.min()*1000)/1000-.025
            for ax in range(3):
                if abs(A[ax]-a[ax])>.0001:
                    P[ids[abs(P[ids,ax]-a[ax])<.0001],ax]=A[ax]
                if abs(B[ax]-b[ax])>.0001:
                    P[ids[abs(P[ids,ax]-b[ax])<.0001],ax]=B[ax]
            log.append(dict(shaft=[a.round(5).tolist(),b.round(5).tolist()],revised=[A.round(5).tolist(),B.round(5).tolist()],
                            roof_range=[round(min(roof),5),round(max(roof),5)],tested=len(inside),old_clear=int((a[2]-inside>.0002).sum())))
        assert np.max(abs(normal(P[m.t[touched[m.t].any(1)]])-normal(old[m.t[touched[m.t].any(1)]])))<.0001
        buf=P@R.T;assert np.array_equal(buf[~touched],raw[~touched])
        replace(geo,'Vertices',buf)
        file=dest/'edits'/k/src.name;file.parent.mkdir(exist_ok=True,parents=True)
        write(tree,version,file)
        logs.append(dict(filename=src.name,before=digest(src),after=digest(file),edits=log))
    save(dest/'records'/(k+'.json'),logs)
def verify(before,after,name):
    k='Chicago/'+name
    caps=profile(after,k);rows=[]
    for l in range(3):
        pairs=[]
        for root in [before,after]:
            src,m=path(root,k,l)
            row=[]
            for g,a,b in stacks(m,name,legacy=(root==before and l==2)):
                _,ca,cb=min(caps,key=lambda c:np.linalg.norm((a+b-c[1]-c[2])[:2]))
                assert np.max(abs((a+b-ca-cb)[:2]))<.0002
                z=seat(m,g,a,b,cb[2]-.85,83)
                d=a[2]-z
                if root==after:
                    assert d.max()<-.009 and np.all(b[2]-z>.3)
                    if l==2:assert max(np.max(abs(a[:2]-ca[:2])),np.max(abs(b-cb)))<.0001
                row.append(dict(shaft=[a.round(5).tolist(),b.round(5).tolist()],mesh_triangles=len(g),
                    samples=len(d),positive_gap=int((d>.0002).sum()),max_gap_m=round(float(max(0.,max(d))),6),
                    supported_margin_m=round(float(-max(d)),6),delta_from_cap_m=round(float(cb[2]-b[2]),6)))
            pairs.append(row)
        rows.append(dict(level=l,previous=pairs[0],current=pairs[1]))
    return rows
if __name__=='__main__':
    if sys.argv[1]=='verify':
        a,b,out=map(Path,sys.argv[2:])
        save(out,{n:verify(a,b,n)for n in HALLS})
    elif sys.argv[1]=='build':
        a,out=map(Path,sys.argv[2:])
        for n in HALLS:edit(a,out,'Chicago/'+n)
    else:raise ValueError('build or verify')
