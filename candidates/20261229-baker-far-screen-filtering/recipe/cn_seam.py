"""Check both assembly placements using the authoring coordinates and Blender's reimport."""
from cn_shell import *
import hashlib
import shapely as sh
from surface import Asset
B='Chicago/BakerDining'
def reference(d,k,l):
    idx=j(d/'index.json')[k]
    a=Asset(d/'staged',d/'cache',k,idx['base'],l)
    digest=hashlib.sha256(a.f.read_bytes()).hexdigest()
    assert idx['final'][a.f.name]==digest
    return a.tri,readmesh(d,k,l).tri,digest
def check_seam(d,baker,paired,coords):
    placements=j(coords)
    for k in ('BakerDining','CampusNorthResidential'):
        p=np.asarray(placements[k])
        assert np.array_equal(p[:3,:3],np.eye(3)) and (p[3]==[0,0,0,1]).all()
    off=np.asarray(placements['CampusNorthResidential'])[:3,3]-np.asarray(placements['BakerDining'])[:3,3]
    x=np.array([-4.524375,26.67,0.])
    y=np.array([16.906875,29.4084375,0.])
    L=np.linalg.norm(y-x)
    axis=(y-x)/L;N=np.cross([0.,0.,1.],axis);T=np.array([axis,N,[0.,0.,1.]]).T
    rectangle=sh.box(0,0,L,5.8)
    def frame(t,delta):
        pts=(t+delta-x)@T
        m=normal(pts)[:,1]
        parallel=(np.abs(m)>.9999)&(np.abs(pts[:,:,1]).max(1)<.00015)
        region=sh.polygons(pts[parallel][:,:,[0,2]])
        exact=sh.area(sh.intersection(rectangle,region))
        ok=exact>1.e-7
        signed=m[parallel][ok]
        stats={'positive':int((signed>0).sum()),'negative':int((signed<0).sum()),'sum_m2':round(float(exact[ok].sum()),8)}
        if not ok.any():return stats,None
        return stats,soup(pts[parallel][ok])
    R=[]
    X,Z=np.meshgrid((np.arange(353)+.327)*L/353,(np.arange(95)+.517)*5.8/95)
    every=np.c_[X.ravel(),np.zeros(X.size)-.001,Z.ravel()]
    points=np.array([[(i+.5)*L/5,-.001,z]for i in range(5)for z in [.05,.5,1.8,3.5,4.75,5.7]])
    def cast(mesh,p,sign):
        if mesh is None:return dict(count=len(p),hits=0,within=0,wrong=0,max_mm=None)
        i,h,b=mesh.cast(p,np.tile([0.,1.,0.],(len(p),1)))
        good=(i>=0)&(h<.002)
        return dict(count=len(p),hits=int(good.sum()),within=int((good&(abs(h-.001)<.0001)).sum()),
            wrong=int(np.sum(mesh.n[i[good],1]*sign<.9999)),max_mm=round(float(np.max(abs(h[good]-.001),initial=0.)*1000),8))
    for l in range(3):
        v=[reference(*row,l)for row in [(d,K),(baker,B),(paired,B)]]
        row={'tier':l,'sha256':{k:el[2] for k,el in zip(('residence','solo','paired'),v)}}
        for mode,name in enumerate(['source','blender']):
            val=row[name]={}
            for k,el,offset,sign in zip(['residence','solo','paired'],v,[off,0.,0.],[-1,1,1]):
                a,r=frame(el[mode],offset)
                a.update(dense=cast(r,every,sign),controls=cast(r,points,sign));val[k]=a
                if k=='paired':
                    assert a['sum_m2']==0. and not a['dense']['hits'] and not a['controls']['hits']
                else:
                    assert not a['positive' if sign<0 else 'negative']
                    assert abs(a['sum_m2']-rectangle.area)<.001,(k,l,a,rectangle.area)
                    for f in (a['dense'],a['controls']):
                        assert f['within']==f['count']and f['wrong']==0,(k,l,name,a)
        R.append(row)
    return dict(placement=placements,length_m=round(float(L),8),height_m=5.8,area_m2=round(rectangle.area,8),tiers=R)
if __name__=='__main__':
 v=check_seam(*map(P,sys.argv[1:5]));savej(P(sys.argv[5]),v)
 for f in v['tiers']:print(f['tier'],[f[mode]['residence']['dense']['max_mm']for mode in ('source','blender')])
