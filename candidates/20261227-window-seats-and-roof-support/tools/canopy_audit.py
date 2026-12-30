"""Read both interfaces back from the FBXs. Probe actual intersections, not the intended edit deltas."""
from canopies import W,K,H,spec,fbx
from review import j,save
from rays import Mesh
from pathlib import Path
import numpy as np,sys
def plate(m,x,y,h,s):
    # Only surfaces within this stratum. Pick the highest plane of the lower
    # mass or the lowest horizontal plane of the upper mass.
    F=(m.n[:,2]*s>.995)&(abs(m.tri[:,:,2].mean(1)-h)<.001)
    t=Mesh(m.p,m.t[F]);n=len(x)
    o=np.c_[x,y,np.full(n,h+s*.35)]
    i,d,_=t.cast(o,np.tile([0.,0.,-s],(n,1)))
    assert min(i)>=0,(min(i),h,s,int((i<0).sum()))
    return h+s*(.35-d)
def check(root,k,l):
    _,m=fbx(root,k,l);rec={}
    def band(n,limits,A,B):
        x,y=np.meshgrid(np.linspace(*limits[:2],112),np.linspace(*limits[2:],182))
        z=plate(m,x.ravel(),y.ravel(),A,1.)
        top=plate(m,x.ravel(),y.ravel(),B,-1.)
        d=top-z
        rec[n]=dict(samples=len(z),rectangle_m=limits,lower_top=round(float(z.mean()),5),upper_bottom=round(float(top.mean()),5),
          open_points=int((d>.0001).sum()),gap_range=np.round([d.min(),d.max()],6).tolist())
    def elev(h):
        a=m.tri[:,0,2][abs(m.n[:,2])>.999]
        assert len(a)
        return float(h if np.min(abs(a-h))<.0002 else -999)
    if k==W:
        band('base',[-15.30,11.50,-45.25,45.25],6. if elev(6.1)<0 or l==2 and elev(6.)>0 else 6.10,5.90 if elev(5.90)>0 else 6.10)
        band('penthouse',[-13.7,13.7,-37.2,36.2],26.92 if l==2 else 26.94,26.95 if elev(26.95)>0 else (26.915 if l==2 else 26.935))
    if k==H:
        band('box',[-8.95,-.05,-5.45,13.45],22.61 if elev(22.61)>0 else 22.4,22.5)
    if k==K:
        # 3 banks, 11 inclined strips. Read both the glass and the low eave junction.
        row=fbx(root,k,l,'_Gls')[1]if l!=2 else m
        lows=m.tri[((m.n[:,2]>.6)&(m.n[:,2]<.99))&(abs(m.tri[:,:,2].max(1)-15.07)<.00015)]
        assert len(lows)==22,(len(lows),l)
        gaps=[];rows=[]
        for x,X,y,Y,count in [(-27.,-22.,-10.,6.,4),(-7.1,7.1,-8.5,1.5,3),(21.,27.,-10.,6.,4)]:
            for j0 in range(count):
                d=(Y-y)/count
                y1=y+d*j0;y2=y1+d
                F=lows[(abs(lows[:,:,1].min(1)-y1)<.00015)&(abs(lows[:,:,0].min(1)-x)<.00015)]
                assert len(F)==2
                eave=F[:,:,2].min()
                U,V=np.meshgrid(np.linspace(x+.004,X-.004,156),np.linspace(y2-.041,y2-.004,9))
                z=plate(m,U.ravel(),V.ravel(),13.67,1.)
                g=plate(row,U.ravel(),V.ravel(),float(eave),-1.)
                assert max(abs(g-eave))<.0001
                rows.append(dict(x_m=[x,X],y_m=np.round([y1,y2],5).tolist(),crest=round(float(F[:,:,2].max()),6),glass_and_rake_min=round(float(eave),6)))
                gaps.append(g-z)
        vals=np.concatenate(gaps);rec['banks']=dict(samples=len(vals),gap_range=np.round([vals.min(),vals.max()],6).tolist(),
                                      open_points=int((vals>.0001).sum()),rows=rows)
    return rec
def audit(a,b,out):
    final={}
    for k in [W,H,K]:
        rows=[]
        for l in range(3):
            for s in (['','_Gls']if k==K and l<2 else ['']):
                m,n=[fbx(r,k,l,s)[1]for r in [a,b]]
                assert np.array_equal(m.t,n.t) and np.array_equal(m.uv,n.uv)
                assert abs(m.p[:,2].max()-n.p[:,2].max())<.00008
                assert abs(m.p[:,:2]-n.p[:,:2]).max()<.00002
            pre,post=[check(r,k,l)for r in [a,b]]
            assert not any(v['open_points']for v in post.values())
            rows.append(dict(level=l,before=pre,current=post,loop_uv_and_faces_unchanged=True))
        final[k]=rows
    save(out,final)
if __name__=='__main__':audit(*map(Path,sys.argv[1:]))
