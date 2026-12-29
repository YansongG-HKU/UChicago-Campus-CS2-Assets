"""Seat limestone hoods, courses and interior tracery against measured returns of the two wings."""
from rek_belts import *
from edge_class import classify
from support_scan import clusters
from planeaudit import test
def nearest(t,wall,q0,q1):
    # Project vertices and edges in a 0.60 m box around a single detail.
    a,b=bounds(t);env=wall[(q0<b+.6).all(1)&(q1>a-.6).all(1)]
    assert len(env)
    from rk_closest import nearest_vertex_delta
    return min((nearest_vertex_delta(t,env),-nearest_vertex_delta(env,t)),key=np.linalg.norm)
def close(a,k,l,verbose=False):
    wall,seq=bodies(a);q0=wall.tri.min(1);q1=wall.tri.max(1)
    p=a.p.copy()
    data=defaultdict(list)
    for g,ii in seq.items():
        t=a.tri[ii];x,y=bounds(t);h=y-x;num=len(ii)
        if k==R and num in (2,16,40):continue
        count,ds,n,u,v,*_=candidates(a.tri,ii,wall)
        m=round(float(np.median(ds)),5) if len(ds)else 0.
        ids=np.unique(a.t[ii])
        target=p[ids].copy()
        if num==12 and abs(h[2]-.61)<.005:
            z=nearest(t,wall.tri,q0,q1)
            n=np.sign(z)*np.isclose(abs(z),.0125,atol=.00004)
            assert np.linalg.norm(n)==1,(g,h,z)
            u=np.min(target@n);m=.0125
            label='parapet'
        elif num in (12,36,48,120) and m in (.02,.08,.1275,.1375) and count>=62:
            if m in (.02,.08):label='course'
            else:label='hood'
        elif num in (10,12,34,120):
            if num==120:assert abs(m-.3305)<.0001
            if k==R and num==12 and 20.50<x[2]<20.60 and abs(x[0])<2.05:
                # Above the centre lights there are three aligned 35 mm
                # diamond bars with six open end gaps. One continuous
                # extrusion is substituted in the returns pass.
                data['upper-bars'].append([g,num])
                continue
            label='tracery'
            z=nearest(t,wall.tri,q0,q1)
            # Move only the concealed arris of the horizontal bars. For a
            # clipped arch move the complete curved segment rigidly.
            if num in (10,12):
                ax=int(np.argmax(h[:2]))
                centers=np.tile((x+y)/2,(2,1));centers[:,ax]=[x[ax],y[ax]]
                normals=np.array([[-1.],[1.]])*np.eye(3)[ax]
                f,H,_=wall.cast(centers,normals)
                good=(f>=0)&(H<.133)&(H>.0001)&((wall.n[f]*normals).sum(1)<-.63)
                if good.any():
                    item=int(np.argmin(np.where(good,H,np.inf)))
                    n=-normals[item];u=np.min(target@n)
                    m=round(float(H[item]),6)
                    label='bar-end'
                else:raise ValueError((g,h,z,m))
            else:
                size=np.linalg.norm(z);assert .002<size<.051
                p[ids]=target-z*(1.-.00008/size)
                data[label].append([g,num,z.round(7).tolist(),round(float(size-.00008),7)])
                continue
        else:raise ValueError((g,num,h,m))
        rear=ids[np.abs(target@n-u)<.00001]
        assert len(rear)>0 and .001<m<.16,(g,m)
        p[rear]-=n*(m+.00008)
        data[label].append([g,num,n.tolist(),m,len(rear)])
    return p,dict(data)
def check(d,out,k,l):
    a=asset(d,k,l);p,data=close(a,k,l);w=readmesh(d,k,l,'_Win')
    print(k,l,[(x,len(y))for x,y in data.items()],flush=True)
    tri=p[a.t];b=soup(tri)
    rest=clusters(tri,(.001,))[0]
    print('rest',rest['above'], [(x['first'],x['faces'])for x in rest['largest'] if x['faces']not in(2,16,40)][:15],flush=True)
    print('Win',classify(b,w),'cosine',np.min((normal(tri)*normal(a.tri)).sum(1)),flush=True)
    z=test(b)['same'];print('conflict',z['count'],z['pairwise_m2'],z['pairs'][:3],flush=True)
    rec=relocate(a,p,out/'edits')
    savej(out/'records'/(k+str(l)+'.json'),dict(actions=data,measure=rec))
if __name__=='__main__':
 for k in both:
    for l in (1,0):check(P(sys.argv[1]),P(sys.argv[2]),k,l)
