"""Close two unsupported east windows at the measured return of the ISAC wing."""
from return_map import *
from reveal_study import loose
from edge_class import classify
from precision import overlap
from planeaudit import test
from scipy.spatial import cKDTree
I='Chicago/ISAC'
def sealed(t):
    v=t.reshape(-1,3);r=cKDTree(v).query_ball_point(v,.00001)
    idx=np.asarray([min(i)for i in r]).reshape(-1,3)
    pairs=Counter(zip(idx.ravel(),np.roll(idx,-1,axis=1).ravel()))
    assert len(pairs)==len(t)*3 and all(c==1 and pairs[b,a]==1 for (a,b),c in pairs.items())
    vol=np.sum(t[:,0]*np.cross(t[:,1],t[:,2]))/6.
    assert abs(vol)>1.e-8
    return t.copy() if vol>0 else t[:,::-1].copy()
def strip(u,v):
    q=np.stack([u,np.roll(u,-1,0),np.roll(v,-1,0),v],axis=1)
    return q[:,[0,1,2,0,2,3]].reshape(-1,3,3)
def prism(u,v):
    s=strip(u,v)
    cap=np.array([[0,i,i+1]for i in range(1,len(u)-1)])
    return sealed(np.vstack([s,u[cap[:,::-1]],v[cap]]))
def rect(x,y0,y1,z0,z1):
    return np.array([[x,y0,z0],[x,y1,z0],[x,y1,z1],[x,y0,z1]])
def mtube(y0,y1,z0,z1,depth,x,front,width):
    # Preserve the four profile stations of the original stone and miter the corners.
    q=[rect(u,y0-w,y1+w,z0-w,z1+w)for u,w in [(depth,0.),(x,width),(front,0.),(x,-width)]]
    return sealed(np.vstack([strip(a,b)for a,b in zip(q,q[1:]+q[:1])]))
def cells(tiles,t,source,tag):
    # These two groups are solid-colour cuts from the old atlas. Each triangle
    # receives a private 3x6 px region, guarded from all other materials.
    a=tiles.source
    c={}
    for role in ROLES:
        vals=encode(sample(np.asarray(Image.open(texture(a,role))),a.q[source].mean(1),role))
        if role!='Normal':assert np.ptp(vals,axis=0).max()<=1,(role,source)
        mid=np.rint(np.median(vals,0)).astype('u1')
        if role=='Normal':mid[:3]=[128,128,255]
        c[role]=mid
    def sample_cell(u,v,M,w,h):
        return {r:np.tile(q,(len(u),1))for r,q in c.items()}
    UV=[]
    for b in range(0,len(t),16):
        T=t[b:b+16];s=np.arange(len(T))
        start=np.c_[s%4,s//4]*[5,8]
        dims=[20,int(8*np.ceil(len(T)/4))]
        poly=(start[:,None,:]+np.array([[1,1],[4,1],[1,7]]))/dims
        uv=tiles.add(tag+'-'+str(b),T,poly,[dims],sample_cell)
        UV.extend(uv)
    return np.array(UV),{k:v.tolist()for k,v in c.items()}
def build(d,out):
    a=asset(d,I,2);w=readmesh(d,I,2,'_Win')
    chips=np.r_[388:398,466:476];stone=np.r_[320:388,398:466]
    T=[];G=[];panes=[];seats=[]
    assert len(a.tri)==500
    for j,base in enumerate([320,398]):
        low=2.+j*6.
        hi=low+3.8
        y0,y1=-8.55,-6.05
        assert np.max(abs(np.r_[bounds(a.tri[base:base+48])]-[27.835,-8.635,low-.085,28.005,-5.965,hi+.085]))<.00004
        t=mtube(y0,y1,low,hi,27.7497,27.92,28.005,.085)
        T.extend(t);G.extend([10*j]*len(t))
        for b,y in enumerate([y0+2.5/3.,y0+5./3.]):
            s=np.array([[27.88,y,low],[27.94,y-.06,low],[28.,y,low],[27.94,y+.06,low]])
            t=prism(s,s+[0.,0.,3.8])
            T.extend(t);G.extend([10*j+1+b]*len(t))
        z=low+2.356
        p=np.array([[27.875,y0,z],[27.94,y0,z-.065],[28.005,y0,z],[27.94,y0,z+.065]])
        # Existing limits match the cross member of the near and middle tier.
        t=prism(p,p+[0.,y1-y0,0.])
        T.extend(t);G.extend([10*j+3]*len(t))
        # Keep a single continuous backing behind the outer column of five
        # panes. Return to the supported facade without extending the wing.
        src=a.tri[chips[j*10:(j+1)*10]]
        assert np.max(abs(src[:,:,0]-27.797))<.00004
        left=y0+5./3.+.06
        assert abs(src[:,:,1].min()-left)<.00004
        rear=rect(27.7497,left,y1,low,hi)
        end=prism(rear,rect(27.797,left,y1,low,hi))
        panes.extend(end)
        seats.append(dict(course=j,bounds=rounded(bounds(end)),wall_back_x=27.75,inside_mm=.3))
    # Merge each vertical's bottom cap into the hidden lower rail. Only delete
    # the two triangles per member when fully inside the diamond section.
    T=np.array(T);G=np.array(G);remove=[]
    for i in (1,2,11,12):
        ids=np.flatnonzero((G==i)&(normal(T)[:,2]<-.99999))
        assert len(ids)==2 and T[ids,:,0].min()>27.75 and T[ids,:,0].max()<28.005
        remove+=list(ids)
    T=np.delete(T,remove,axis=0);G=np.delete(G,remove)
    assert len(T)+len(panes)==152
    b=np.vstack([a.tri[:320],a.tri[476:],T,panes])
    m=Mesh(b.reshape(-1,3),np.arange(len(b)*3).reshape(-1,3))
    contact=loose(m)[1]
    crossing=classify(m,w)
    assert not contact and not crossing['interior_over_1mm'],(len(contact),crossing)
    tiles=Spare(a,np.vstack([a.q[:320],a.q[476:]]),1024,5)
    q,material=cells(tiles,T,stone,'east-stone')
    q2,dark=cells(tiles,np.array(panes),chips,'east-tint')
    T=np.vstack([T,panes]);Q=np.vstack([q,q2]);G=np.r_[G,np.repeat([4,14],12)]
    for dtype in ('f4','f2'):
        r=overlap(np.vstack([a.q[:320],a.q[476:],Q]).astype(dtype).astype('f8'))
        assert not r['pairs_gt_1e_minus_9'],r
    meta=a.write(out/'edits',list(range(320,476)),T,Q,flat(T),sections=list(map(int,G)),eps=1.e-8)
    data=tiles.save(out/'edits')
    savej(out/'records'/I/'east.json',dict(seats=seats,frames=material,tint=dark,export=meta,atlas=data,window=crossing))
    print(I,meta['after'],len(contact),flush=True)
if __name__=='__main__':build(*map(P,sys.argv[1:3]))
