"""One closed distant envelope in local metres. Positions and datum checks are taken from the current FBXs."""
from geo import *
from house_hull import block,prism,extract,unite,soup,topology,test
K='Chicago/BillingsHospital'
def rect(X,Y,Z,x,y,z):return block([X,Y,Z],[x,y,z])
def outline(d):
    a,b,m=[asset(d,K,l)for l in (2,0,1)]
    for x in (a,b,m):
        assert abs(x.tri[:,:,2].max()-42.)<.00005 and abs(x.tri[:,:,2].min())<.00005
    for i,j in [(17451,95410),(17470,95491),(15714,77522),(15767,77637),(17490,95818),
                (17496,95824),(17502,95830)]+[(15820+36*g,77752+84*g)for g in range(8)]:
        assert abs(np.array(bounds(b.tri[b.group(j)]))-bounds(m.tri[m.group(i)])).max()<.00004,(i,j)
    for i in (35,40,56,61,77,82,98,103):
        p=a.tri[a.group(i)]
        assert np.max(abs(np.sort(np.ptp(p.reshape(-1,3),axis=0))-[.23,2. if i in (35,40,98,103)else 1.9,14.]))<.00005
    for i,r in [(83152,[[30.06,-48.,25.23],[30.24,-23.,25.41]]),(83650,[[30.06,-9.,25.23],[30.24,48.,25.41]])]:
        assert np.max(abs(np.array(bounds(b.tri[b.group(i)]))-r))<.00005
    pieces=[]
    for x in (-23.,23.):
        sign=np.sign(x)
        # Section through the long wards. Keep the full eave projection and the ridge station of the roof.
        face=[[0.,x-sign*7],[25.5,x-sign*7],[27.4,x],[25.41,x+sign*7.24],[25.23,x+sign*7],[0.,x+sign*7]]
        # The lower end of each tower is internal to the solid union.
        pieces.extend([prism(face,-48.,48.,1),rect(x-7.,-23.,24.9,x+7.,-9.,42.)])
    for y in (-10.,41.):
        pieces.extend([rect(-16.,y-7.,0.,16.,y+7.,27.2),prism([[y-7.,27.2],[y,29.2],[y+7.,27.2]],-16.,16.,0)])
    def measured(i):
        return np.round(np.array(bounds(m.tri[m.group(i)])),4)
    for i in (17490,17496,17502,15714,15767,*[15820+36*g for g in range(8)]):
        pieces.append(block(*measured(i)))
    for i in (17451,17470):
        lo,hi=measured(i)
        X,Y=lo[:2];x,y=hi[:2]
        assert abs(hi[2]-6.)<.0001
        # Leave 30 mm to the adjoining glazing at the outside corners. The feet keep the original plan.
        pieces.extend([block(lo,[x,-17.05,6.]),block(lo,[x,y,.92])])
        side=np.sign(X)
        p=np.array([[6.,2.225*side],[7.2,2.6*side],[6.,2.975*side]])
        pieces.append(prism(p,-17.22,-17.05,1))
    pieces.append(block(*np.array(bounds(b.tri[b.group(95572)])).round(4)))
    u=unite(pieces)
    # A shallow reveal; the central pane keeps the same depth in all three tiers.
    w=rect(-1.4,-17.05,5.088,1.4,-16.762,7.90)
    # Upper and lower profiles are traced from the loaded middle recessed wooden panel.
    t=m.tri
    g=np.flatnonzero((t[:,:,1].max(1)<-16.7795)&(t[:,:,1].min(1)>-16.7805)&(np.max(abs(t[:,:,0]),axis=1)<1.86)&
                     (t[:,:,2].max(1)<5.451)&(t[:,:,2].max(1)>4.25))
    pts=np.unique(t[g][:,:,[0,2]].round(4).reshape(-1,2),axis=0)
    roof=[]
    for x in sorted(set(pts[:,0])):
        z=pts[pts[:,0]==x,1].max()
        if z>=4.25:roof.append([x,z])
    assert len(roof)==11
    roof=[roof[i]for i in (0,3,5,7,10)]
    assert abs(roof[len(roof)//2][1]-5.45)<.0002
    p=[[roof[0][0],.68],*roof,[roof[-1][0],.68]]
    opening=prism(np.array(p)[:,::-1],-17.001,-16.78,1)
    # Leave the wooden apex in front of the pane.
    u=(u-w-opening).as_original().simplify(.000012)
    c=prism(np.array(p)[:,::-1],-16.78,-16.762,1)
    u=unite([u,c])-rect(-1.4,-16.778,5.088,1.4,-16.762,7.90)
    u=u.as_original().simplify(.00001)
    t=extract(u)
    model=soup(t)
    assert len(t)==498 and len(u.decompose())==1 and u.genus()==2
    assert not any(topology(model.p,model.t,1.e-5).values())
    assert not any(x['count']for x in test(model).values())
    print('shell',len(t),u.genus(),len(u.decompose()),model.area.min(),flush=True)
    return t
