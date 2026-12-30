"""Use only the measured faces of the turret and upper lights."""
from rk_slots import slots
from rk_ties import *
from visibility_street import directions,Wgrid
from visibility import cover
def exposed(a,ids):
    m=soup(a.tri)
    p=(Wgrid(8)@a.tri[ids]).reshape(-1,3)
    lo,hi=bounds(a.tri)
    good=0;views=0;under=0
    for d in directions(48,(-55,-30,-18,-12,-9,-7,-5,-3,-2,-1,-.3,.2,1,2,4,6,8,12,17,22,31,45,65,88)):
        out=np.where(d>0,hi,lo)
        end=np.min((out-p)/d,axis=1)
        f,h,_=m.cast(p+.00012*d,np.broadcast_to(d,p.shape))
        open_ray=f<0
        z=p[:,2]+d[2]*end
        good+=int(np.sum(open_ray&(z>.015)))
        under+=int(np.sum(open_ray&(z<=.015)))
        views+=1
    return dict(view_directions=views,points=len(p),above_grade_exit=good,floor_exit=under)
def build(d,out,l):
    a=asset(d,R,l)
    b,seq=bodies(a)
    report={}
    trim=[v for v in seq.values()if len(v)==(40,16)[l]]
    assert len(trim)==1
    ix=trim[0]
    assert np.max(abs(np.r_[*bounds(a.tri[ix])]-[-1.5,2.846,3.4,1.5,3.271,4.45]))<.0001
    proof=exposed(a,ix);print('rear',l,proof,flush=True)
    assert not proof['above_grade_exit']
    report['interior_arch']=proof
    drop=[ix];t=[];uv=[];parts=[]
    def add(f,q):
        t.extend(f);uv.extend(q)
        parts.extend([len(parts)]*len(f))
    if l==0:
        for y in [-20.423988,2.95601]:
            ids=[]
            for g,s in seq.items():
                lo,hi=bounds(a.tri[s])
                if len(s)==12 and abs((lo[1]+hi[1])/2-y)<.00002 and abs(lo[2]-20.5425)<.00003:
                    ids.append((lo[0],g))
            iii=[g for x,g in sorted(ids)];assert len(iii)==3
            u,v,w=[seq[g]for g in iii]
            left=a.tri[u].copy();centre=a.tri[v].copy();right=a.tri[w].copy()
            for other in (left,right):
                for pos in np.unique(other[:,:,1:].reshape(-1,2),axis=0):
                    assert np.linalg.norm(centre[:,:,1:]-pos,axis=-1).min()<.000001
            assert np.max(abs(np.abs(centre[:,:,0])-.644))<.00001
            origin=centre.mean((0,1));D=np.array([[-1.,0.,0.],[1.,0.,0.]])
            i,h,_=b.cast(np.broadcast_to(origin,D.shape),D)
            assert np.all(i>=0)and np.max(abs(h-2.1))<.00003
            centre[:,:,0]=np.sign(centre[:,:,0])*2.10008
            drop.extend([u,v,w]);add(centre,a.q[v])
            report.setdefault('bar_spans',[]).append(dict(old=iii,station=y,clear=h.tolist()))
    cards=slots(a);assert len(cards)==30
    for s in cards:
        n=normal(a.tri[s])[0]
        front=a.tri[s]
        # The six cards that intersect another wing retain their
        # outline. The other 24 have no physical arris into the turret.
        if min(s) not in seq:continue
        assert len(seq[min(s)])==2
        A=np.unique(front.reshape(-1,3),axis=0)
        assert len(A)==4
        c=A.mean(0)
        r=np.cross([0.,0.,1.],n)
        A=A[np.argsort(np.arctan2((A-c)[:,2],(A-c)@r))]
        x,z=np.meshgrid(np.linspace(-.169,.169,21),np.linspace(-.749,.749,21))
        p=c+x.ravel()[:,None]*r+z.ravel()[:,None]*[0,0,1.]
        I,h,_=b.cast(p,np.broadcast_to(-n,p.shape))
        good=(I>=0)&(b.n[I]@n>.9999)
        size=float(np.median(h[good]))
        assert abs(size-.04309)<.00004 and (I>=0).all()and h.max()<size+.00003 and good.sum()>300
        back=A-n*(size+.00008)
        # Retain the original dark material and the two original triangles
        # with exact UV. The masonry is the rear of the shallow reveal.
        T=[];Q=[]
        for i in range(4):
            j=(i+1)%4
            T.extend([[A[i],back[i],back[j]],[back[j],A[j],A[i]]])
            length=np.linalg.norm(A[j]-A[i])
            x0=.016+.041*i;x1=x0+.021;y0=.778;y1=y0+.116*length
            Q.extend([[[x0,y0],[x1,y0],[x1,y1]],[[x1,y1],[x0,y1],[x0,y0]]])
        T=np.array(T)
        assert ((T.mean(1)-c)*normal(T)).sum(1).min()>.14
        drop.append(s);add(np.vstack([front,T]),np.vstack([a.q[s],Q]))
        report.setdefault('reveals',[]).append(dict(face=int(min(s)),axis=n.round(9).tolist(),n=len(h),matching=int(good.sum()),backing_m=size))
    assert len(report['reveals'])==24
    z=a.write(out/'edits',np.concatenate(drop),t,uv,flat(np.array(t)),parts,eps=1.e-9)
    report['ops']=z
    savej(out/'records'/(R+str(l)+'.json'),report)
    print('rebuilt',l,len(t),flush=True)
if __name__=='__main__':
 for l in (1,0):build(P(sys.argv[1]),P(sys.argv[2]),l)
