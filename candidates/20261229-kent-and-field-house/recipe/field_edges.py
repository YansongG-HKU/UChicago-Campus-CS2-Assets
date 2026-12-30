"""Conform a T-junction and a one-float edge mismatch. Extend the ridge into the existing end stone."""
from geo import *
from precision import orient
from surface import topology
from visibility_street import exposure
from planeaudit import test
from building_parts import soup
from rays import unit
K=key('HenryCrownFieldHouse')
def process(d,out,l):
    a=asset(d,K,l);p=a.p.copy();t=a.tri
    mesh=readmesh(d,K,l)
    pairs=test(mesh)['same']['pairs']
    shifts=[];cuts={};ends=[]
    for area,x,y in pairs:
        if area<1e-6:continue
        f=mesh.tri[[x,y]]
        if np.ptp(f[:,:,1])<.00001 and abs(abs(f[0,0,1])-25.145)<.0001:
            order=np.argsort(np.ptp(f[:,:,2],axis=1))
            short,long=f[order];assert np.ptp(short[:,2])<.65 and np.ptp(long[:,2])>3.
            def repeated(pt):
                q,n=np.unique(pt[:,0],return_counts=True)
                assert n.max()==2
                return q[n.argmax()]
            x0,x1=repeated(short),repeated(long)
            assert .000001<abs(x0-x1)<.000005
            v=(abs(a.p[:,0]-x0)<.000001)&(abs(a.p[:,1]-short[0,1])<.00001)&(a.p[:,2]>10.)
            assert v.sum()>=2
            p[v,0]=x1
            shifts.append([x,y,float(x0),float(x1),int(v.sum())])
        elif np.ptp(f[:,:,2])<.00003 and abs(f[0,0,2]-13.8)<.00002:
            q=t[x]
            for b in range(3):
                u=q[(b+1)%3]-q[b];length=np.linalg.norm(u)
                if length<10:continue
                for v in t[y]:
                    w=float((v-q[b])@u/(length**2))
                    if .4<w<.6 and np.linalg.norm(q[b]+w*u-v)<.000006:
                        cuts[x]=(b,v.copy(),w)
        else:raise ValueError((area,x,y))
    assert len(shifts)==10 and len(cuts)==2,(len(shifts),cuts)
    # The two short connections are on the middle roof line. The 3 mm bearing
    # ends inside the end walls, which are solid through the full cap section.
    r=[g for g,ix in a.groups.items()if len(ix)==12 and (lambda lo,hi:abs(lo[0]+55.635)<.0001 and abs(hi[2]-21.76)<.0001)(*bounds(t[ix]))]
    assert len(r)==1
    ridge=a.group(*r);iv=np.unique(a.t[ridge]);p[iv,0]=np.sign(p[iv,0])*55.668
    ri=normal(t[ridge]);drop=ridge[abs(ri[:,0])>.99];assert len(drop)==4
    tt=p[a.t]
    front,back=exposure(soup(tt),drop,n=10,num=48,drop=set(drop))
    assert not (front+back).any()
    affected=np.flatnonzero(np.any(tt!=t,(1,2)))
    keep=np.setdiff1d(affected,drop)
    assert not np.intersect1d(keep,list(cuts)).size
    xyz=[tt[keep]];u=[a.q[keep]];n=[flat(tt[keep])];snap=[]
    for x,(i,v,w)in cuts.items():
        ii=np.roll(np.arange(3),-i)
        uv=a.q[x,ii];tri=t[x,ii]
        quv=(1-w)*uv[0]+w*uv[1]
        new=np.array([[tri[0],v,tri[2]],[v,tri[1],tri[2]]])
        uv2=np.array([[uv[0],quv,uv[2]],[quv,uv[1],uv[2]]])
        xyz.append(new);u.append(uv2);n.append(flat(new))
        snap.append(dict(face=x,vertex=v.tolist(),t=w,error_m=float(np.linalg.norm((1.-w)*tri[0]+w*tri[1]-v))))
    q=np.vstack(u)
    assert np.min(abs(orient(q.astype('f2').astype('f8'))))>2e-9
    info=a.write(out/'edits',np.r_[affected,list(cuts)],np.vstack(xyz),q,np.vstack(n),eps=1e-9)
    savej(out/'records'/(K+f'-{l}.json'),dict(snap=shifts,cuts=snap,crest=ridge.tolist(),discarded=drop.tolist(),rays_each=55*48*14,front=front.tolist(),back=back.tolist(),export=info))
    print(l,len(affected),info,flush=True)
if __name__=='__main__':
    for l in (1,0):process(P(sys.argv[1]),P(sys.argv[2]),l)
