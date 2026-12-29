"""Clip occupied areas of individual window triangles. Every new point inherits the original UV."""
from st_arch import *
from plane_clip import sign_ok
from guard8 import unsafe
TOWERS=((11.405,-23.065),(-10.295,-23.065),(11.405,29.375),(-10.295,29.375))
def clip(T,Q,dist):
    # One affine half-space + interpolated UVs at a time.
    A=[];B=[];D=[];E=[]
    corners=np.eye(3)
    for xyz,q in zip(T,Q):
        h=dist(xyz)
        if h.min()>=0:A.append(xyz);B.append(q);continue
        if h.max()<=0:D.append(xyz);E.append(q);continue
        for sign,dst,dstq in ((1.,A,B),(-1.,D,E)):
            r=[]
            for i,a in enumerate(h):
                j=(i+1)%3;b=h[j]
                if sign*a>=0:r.append(corners[i])
                if a*b<0:r.append((b*corners[i]-a*corners[j])/(b-a))
            pts=np.array(r);assert len(pts) in [3,4]
            for v in range(1,len(pts)-1):
                S=pts[[0,v,v+1]]
                dst.append(S@xyz);dstq.append(S@q)
    def stack(a,n):return np.asarray(a,dtype='f8').reshape(-1,3,n)
    return stack(A,3),stack(B,2),stack(D,3),stack(E,2)
def area(T):return np.linalg.norm(np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]),axis=1).sum()/2
def spans(w,far=False):
    # All four towers have a lower apothem derived from the 1.14 m vertex radius.
    for i,g in sorted(w.groups.items()):
        t=w.tri[g]
        if abs(normal(t)[0,0])<.99:continue
        x,y,z=t.mean((0,1));xx,yy=min(TOWERS,key=lambda v:(v[0]-x)**2+(v[1]-y)**2)
        if abs(y-yy)>4. or abs(x-xx)>.5:continue
        sign=1. if yy<0 else -1.
        if far:
            def dist(p,xx=xx,yy=yy,sign=sign):return (p[:,1]-yy)*sign-1.14-.20*p[:,2]/27.30-.004+abs(p[:,0]-xx)*(np.sqrt(2.)-1.)
        else:
            def dist(p,xx=xx,yy=yy,sign=sign):return (p[:,1]-yy)*sign-1.14+abs(p[:,0]-xx)*(np.sqrt(2.)-1.)
        yield i,dist
def crown(m):
    z=m.tri[:,:,2]
    return sorted(i for i,v in m.groups.items()if len(v)==2 and z[v].min()>25.999 and z[v].max()<27.041 and np.ptp(z[v])>1.)
def band(m,i):
    t=m.tri[m.groups[i]]
    n=normal(t)[0];n[2]=0.;n/=np.linalg.norm(n)
    u=np.cross([0.,0.,1.],n)
    p=np.unique(t.reshape(-1,3),axis=0)
    assert len(p)==4
    mid=p.mean(0)
    order=np.argsort(np.arctan2(p[:,2]-mid[2],(p-mid)@u))
    v=p[order]
    # Across the octagon apothem the outer corners overhang more than the middle.
    # Return the perimeter only. End 2 mm behind the wall at each corner.
    r=1.35-1.34+.32*(np.sqrt(2.)-1.)+.002
    back=v-r*n
    back[back[:,2]<26.5,2]+=.004
    new=[]
    for j in range(4):
        k=(j+1)%4
        new.extend([[v[j],back[j],back[k]],[back[k],v[k],v[j]]])
    T=np.array(new)
    assert np.min(np.sum(normal(T)*(T.mean(1)-mid),1))>0.
    return T
def robust(A,B,edge):
    # Preserve every old window corner. Resolve a rare FP16 rounding tie by moving
    # only a newly interpolated coordinate just past the adjacent rounding midpoint.
    assert np.linalg.det(B[:,1:]-B[:,:1]).min()>2.e-9
    def count(q):
        z=np.ones(len(q),bool)
        for x in [q,q.astype('f4'),q.astype('f2'),q.astype('f4').astype('f2')]:
            x=x.astype('f8')
            z&=np.linalg.det(x[:,1:]-x[:,:1])>2.05e-9
        return (~z).sum(),np.where(~z)[0]
    old=B.copy();n,ids=count(B)
    while n:
        opt=[]
        for j in ids:
            for i in range(3):
                if not edge(A[j,i]):continue
                mark=(abs(B-B[j,i]).max(2)<1.e-9)&(abs(A-A[j,i]).max(2)<1.e-6)
                for ax in (1,0):
                    x=B[j,i,ax]
                    for s in (-1,1):
                        half=np.float16(x);adj=np.nextafter(half,np.float16(s))
                        nextx=(float(half)+float(adj))*.5+s*1.4e-7
                        Y=B.copy();Y[:,:,ax][mark]=nextx
                        steps,rows=count(Y)
                        if steps<n:opt.append(((steps,abs(nextx-x),-ax,j,i,s),Y,rows))
        assert opt,(n,ids)
        (n,diff,*other),B,ids=min(opt,key=lambda t:t[0])
    delta=np.max(abs(B-old))
    assert delta<.00050 and sign_ok(B) and not unsafe(B).any()
    return B,float(delta)
def selection(w):
    rm=[];add=[];uv=[];groups=[];info={}
    for i,fn in spans(w):
        g=w.groups[i];T=w.tri[g];Q=w.q[g]
        if fn(T.reshape(-1,3)).min()>0:continue
        A,B,C,D=clip(T,Q,fn)
        assert abs(area(A)+area(C)-area(T))<1.e-8
        q,err=robust(A,B,lambda p:abs(fn(p[None])[0])<1.e-7)
        rm.extend(g);add.extend(A);uv.extend(q);groups.extend([i]*len(A))
        info[str(i)]=dict(old=len(T),new=len(A),trimmed_m2=float(area(C)),uv_delta=err,cut_mm=np.round(1000*(bounds(C)[1]-bounds(C)[0]),5).tolist())
    assert sorted(set(groups))==[4,161,425,550]
    return rm,np.array(add),np.array(uv),groups,info
def refine_body(m,out,amend=None):
    parts=crown(m)
    assert len(parts)==32
    returns=np.vstack([band(m,i) for i in parts])
    # Reuse the existing stone finish immediately adjacent to the dark infill.
    chart=np.array([[[.249,.501],[.001,.501],[.001,.749]],[[.001,.749],[.249,.749],[.249,.501]]])
    uv=np.tile(chart,(len(returns)//2,1,1))
    # Front faces are retained in the FBX. Back edges terminate within the octagon.
    ns=flat(returns);sect=np.repeat(np.arange(len(returns)//2)+1000,2)
    rm=[];item={}
    if amend:
        a,w=amend
        keys=sorted(i for i,v in w.groups.items() if len(v)==25)
        assert len(keys)==20
        ids=[[rings(model,w,i) for i in keys] for model in (a,m)]
        added,rm=map(np.concatenate,ids)
        assert len(added)==len(set(added))==1936
        assert len(rm)==len(set(rm))==816
        returns=np.vstack([returns,a.tri[added]]);uv=np.vstack([uv,a.q[added]])
        ns=np.vstack([ns,a.n[added]]);sect=np.r_[sect,np.repeat(keys,list(map(len,ids[0])))]
        item.update(openings=[dict(index=k,span=np.round(bounds(w.tri[w.groups[k]]),6).tolist(),near=len(i),old_mid=len(q))for k,i,q in zip(keys,*ids)])
    from opaque_trim import same
    from st_buried import back
    covered,rear,_=back(m)
    item.update(backs=rear)
    rm=np.r_[np.asarray(rm,int),covered]
    cut,A,B,N,idgroup,pieces=same(m,rm,permitted=lambda i,j,h:len(m.groups[i])in (12,60,72,76),threshold=.00002)
    item.update(coplanar=pieces)
    assert len(cut)
    rm=np.r_[np.asarray(rm,int),cut]
    returns=np.vstack([returns,A]);uv=np.vstack([uv,B]);ns=np.vstack([ns,N])
    sect=np.r_[sect,5000+np.asarray(idgroup,int)]
    stats=m.write(out/'edits',rm,returns,uv,ns,sect,1.e-7)
    stats.update(item,crown=parts)
    return stats
def edit(d,out):
    near,w0=raw(d,0),raw(d,0,'_Win')
    for i in (0,1):
        m=raw(d,i);w=raw(d,i,'_Win')
        rm,A,B,sections,info=selection(w)
        body=refine_body(m,out,(near,w0) if i else None)
        win=w.write(out/'edits',rm,A,B,None,sections,1.e-7)
        savej(out/'records'/K/('arches'+str(i)+'.json'),dict(body=body,windows=win,detail=info))
        print(i,'body',body['before'],body['after'],'win',win['after'],info,flush=True)
if __name__=='__main__':edit(*map(P,sys.argv[1:3]))
