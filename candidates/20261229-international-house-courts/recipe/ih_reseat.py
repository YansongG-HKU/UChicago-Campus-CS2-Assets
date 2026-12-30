"""Join wall, reveals and screen edges without redrawing the window or changing its exposure."""
from ih_form2 import *
from scipy.spatial import cKDTree
from guard8 import unsafe
from ih_detail import place
from roof_atlas import texture,Image
from plane_clip import triangulate
def reveal(n,w):
    ix=n.group(0);t=n.tri[ix].copy();q=n.q[ix].copy()
    p=w.tri[:1436]
    back=n.tri[192121:192121+1436]
    assert np.max(abs(p-.018*normal(p)[:,None]-back))<.00005
    T=t.reshape(-1,3);A=p.reshape(-1,3)
    D,J=cKDTree(A).query(T)
    assert cKDTree(T).query(A)[0].max()<.00005
    assert sum(D<.00005)==8208
    T[D<.00005]=back.reshape(-1,3)[J[D<.00005]]
    assert (normal(t)*normal(n.tri[ix])).sum(1).min()>.999
    return t,q
def patch(a,g,T):
    q=a.q[g];u=q.min((0,1));v=q.max((0,1))
    assert (v-u).min()>.003,(g[0],u,v)
    return np.tile(u+(v-u)*np.array([[[0,0],[1,0],[1,1]],[[0,0],[1,1],[0,1]]]),((len(T)+1)//2,1,1))[:len(T)]
def groups(a):
    J=[];stats=Counter();A=a.tri.copy()
    for i,g in sorted(a.groups.items()):
        t=A[g];lo,hi=bounds(t);s=hi-lo
        if (len(g)==144 or (len(g)==120 and lo[2]>38.)) and not a.level:
            info=place(t)
            if info is not None:
                name,u,amount=info
                t[:,:,u]+=amount;stats[name]+=1
            else:
                assert 1.25<lo[2]<1.3 and abs(hi[1]+21.2025)<.00005
                t[:,:,1]+=.1845;stats['pulls']+=1
            J.extend(g);A[g]=t
            continue
        if len(g)==28 and eq(lo[2],42.315) and eq(lo[1],10.01) and eq(hi[1],20.99):
            t[:,:,1][abs(t[:,:,1]-10.01)<.00006]=10.
            t[:,:,1][abs(t[:,:,1]-20.99)<.00006]=21.
            J.extend(g);A[g]=t;stats['copings']+=1
            continue
        if len(g)not in (8,12,22,32,36,216):continue
        u=int(np.argmin(s[:2]))
        def eq(x,y):return abs(x-y)<.00006
        band=len(g)in(12,22,32)and s[1-u]>=8.99 and eq(s[u],.16)and eq(s[2],.16)
        frame=len(g)in(36,216)and eq(s[u],.16+.02*a.level)
        if not a.level and len(g)==12 and eq(hi[2],39.3645) and eq(lo[2],34.2):
            t[:,:,2][t[:,:,2]>39.3]+=.021
            stats['posts']+=1
        elif band or frame:
            off=.01 if band else (.02 if a.level==0 else .01)
            c=(lo[u]+hi[u])/2
            wall=round(2*c)/2;sgn=np.sign(c-wall)
            ds=(t[:,:,u]-wall)*sgn
            if not eq(ds.min(),off):continue
            t[:,:,u][ds<off+.00006]=wall-.002*sgn
            stats['bands' if band else 'frames']+=1
        elif not a.level and len(g)==12 and hi[1]<-13.3 and (eq(min(abs(lo[0]),abs(hi[0])),31.9)or eq(min(abs(lo[0]),abs(hi[0])),31.9025)):
            sign=np.sign(lo[0])
            t[:,:,0][np.abs(t[:,:,0])<31.91]=31.925*sign
            stats['muntins']+=1
        elif len(g)==8 and eq(lo[1],-22.)and eq(hi[1],-21.965):
            # Recess depth is taken from the projected masonry behind the screen.
            t[:,:,1][t[:,:,1]>-21.97]=-21.943
            stats['screens']+=1
        else:continue
        assert (normal(a.tri[g])*normal(t)).sum(1).min()>.965
        J.extend(g);A[g]=t
    print(a.level,stats,flush=True)
    assert stats['muntins']==(36 if not a.level else 0)
    assert stats['screens']==12
    return np.sort(J),A,stats
def bridge(a):
    # Return the last 12.5 mm of each existing bar immediately beyond both edges of the glazing.
    tri=[];uv=[]
    for i,g in sorted(a.groups.items()):
        if len(g)!=12:continue
        t=a.tri[g];lo,hi=bounds(t)
        if abs(lo[1]+22.0675)>.00005 or abs(hi[1]+22.0125)>.00005:continue
        assert abs(hi[0]-lo[0]-.96)<.00005
        for x in (lo[0],hi[0]-.01):
            foot=extract(block([x,-22.015,lo[2]+.0005],[x+.01,-21.996,hi[2]-.0005]))
            tri.append(foot);uv.append(patch(a,g,foot))
    print('returns',len(tri),flush=True)
    return tri,uv
def flooring(n,V):
    # Net contact footprint measured from the original lower ring minus the ten existing bases and sill.
    t=n.tri[n.group(0)]
    ring=sh.box(-32,-21.5,32,21.5)-sh.box(-20,-12.5,-10,9.5)-sh.box(0,-12.5,20,9.5)
    ground=abs(V[:,:,2]).max(1)<.00005
    D=np.where(ground&(normal(V)[:,2]<-.99))[0]
    filled=sh.union_all(sh.polygons(V[D,:,:2].round(4)))
    R=ring-filled
    A=triangulate(R)[:,::-1];T=np.dstack([A,np.zeros(A.shape[:2])])
    print('ground',ring.area,filled.area,R.area,len(T))
    # Cover the 10mm gap between the wall edge and the foot of the coping.
    avail=sh.box(-10.5,9.5,.5,21.5)-sh.box(-10.49,9.51,.49,21.49)
    strip=[sh.box(-10.5,y,.5,y+.01)for y in (9.50,21.49)]+[sh.box(x,9.51,x+.01,21.49) for x in (-10.5,.49)]
    assert (avail^sh.union_all(strip)).area<1.e-9
    A=np.vstack([triangulate(q)for q in strip])
    cap=np.dstack([A,np.full(A.shape[:2],41.6)])
    T=np.vstack([T,cap])
    return T,patch(n,n.group(NORTH[0] if n.level==0 else 27665),T)
def run(d,out):
    out.mkdir(exist_ok=True)
    n=asset(d,K,0);w=windows(d,K,0);t,q=reveal(n,w)
    for l in (0,1):
        a=n if not l else asset(d,K,l)
        assert Image.open(texture(a,'BaseColor')).getextrema()[-1]==(255,255)
        I,V,rec=groups(a);Y,U=bridge(a)
        # Only 350 mm of each return stands clear of the courtyard wall.
        # Remove the buried 450 mm before taking the union with that wall.
        for i,x,X in zip(([96854,96926]if l==0 else [26817,26889]),(-9.55,-.45),(-10.,0.)):
            j=a.group(i);B=V[j]
            B[:,:,0][abs(B[:,:,0]-x)<.00006]=X
            assert abs(np.ptp(B[:,:,0])-.35)<.00006
            V[j]=B;I=np.r_[I,j]
        sole,Q=flooring(a,V)
        drop=np.r_[a.group(0),I]
        xyz=np.vstack([t,V[I],sole,*Y]);uv=np.vstack([q,a.q[I],Q,*U])
        assert len(np.unique(drop))==len(drop)
        assert not unsafe(uv).any(),int(unsafe(uv).sum())
        from ih_masonry import walls
        stats={}
        sites=[(1,9.5),(1,21.5),(1,-12.5),(0,20.),(0,-20.),(1,-21.5),(2,4.),(0,.5),(0,-10.5),
                (2,28.542),(2,42.6),(2,7.236),(2,41.6),(0,-32.),(0,32.),(0,-10.),(0,0.),(1,10.),(1,21.)]
        drop,xyz,uv=walls(a,drop,xyz,uv,stats,sites)
        assert not unsafe(uv).any()
        sections=np.unique(normal(xyz).round(5),axis=0,return_inverse=True)[1].ravel()
        res=a.write(out/'edits',drop,xyz,uv,flat(xyz),sections=sections,eps=1.e-7)
        print(l,res['after'],res['after_topology'],flush=True)
        savej(out/'records'/K/('body%d.json'%l),dict(adjusted=rec,back_vertices=8208,joins=len(Y),sole=len(sole),written=res,overlap=stats))
if __name__=='__main__':run(*map(P,sys.argv[1:3]))
