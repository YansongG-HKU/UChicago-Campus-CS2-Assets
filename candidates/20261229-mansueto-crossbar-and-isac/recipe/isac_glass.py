"""Remove only parts embedded in the actual return, cornice, sill or west window surround."""
from isac_close import *
from proper_cuts import section
from glass_metrics import measure
def cuts(m,q,n,axis):
    d=q[0,0,axis];xa=[1-axis,2]
    p=m.tri
    v=p[:,:,axis]-d
    q0=p[(v.min(1)<-.00004)&(v.max(1)>.00004)]
    a=q0[:,:,axis]-d;b=np.roll(a,-1,axis=1)
    i,k=np.where((a<0)!=(b<0));u=a[i,k]/(a[i,k]-b[i,k])
    pts=q0[i,k]*(1.-u[:,None])+q0[i,(k+1)%3]*u[:,None]
    region=sh.union_all(sh.polygons(q[:,:,xa]))
    lines=sh.intersection(sh.linestrings(pts[:,xa].reshape(-1,2,2)),region)
    return sh.union_all(lines,grid_size=.000001).bounds
def removed(m,n,axis,d,rects):
    result=[]
    for x,y,X,Y in rects:
        assert X-x>.01 and Y-y>.01
        u,v=np.meshgrid(x+(np.arange(123)+.5)*(X-x)/123,y+(np.arange(91)+.5)*(Y-y)/91)
        p=np.full((u.size,3),d)
        p[:,[1-axis,2]]=np.c_[u.ravel(),v.ravel()]
        f,h,_=m.cast(p,np.broadcast_to(n,p.shape))
        cos=m.n[f]@n
        # A pane may lie in several intersecting trim shells. An entry
        # surface is insufficient evidence. Follow through to an exit.
        entries=int(sum(cos<=.01))
        for _ in range(10):
            q=np.where((f>=0)&(cos<=.01))[0]
            if not len(q):break
            base=h[q]+.000002
            j,g,_=m.cast(p[q]+base[:,None]*n,np.broadcast_to(n,(len(q),3)))
            f[q]=j;h[q]=base+g;cos[q]=m.n[j]@n
        assert (f>=0).all()and h.max()<3.101 and cos.min()>.01,(x,y,X,Y,int(sum(f<0)),h.max(),cos.min())
        result.append(dict(rectangle_m=list(map(float,[x,y,X,Y])),samples=len(p),additional_hits=entries,min_outward=round(float(min(cos)),6),max_depth_m=round(float(h.max()),6)))
    return result
def crossing(m,w):
    group(w);r={}
    for i,ix in w.groups.items():
        c=section(m.tri,w.tri[ix],w.n[i],.0001)
        assert c is not None
        if c.length>.0001:r[int(i)]=round(c.length,6)
    return r
def build(d,out):
    for l in range(3):
        m=readmesh(d,I,l);w=readmesh(d,I,l,'_Win')
        a=Asset(d/'staged',d/'cache',I,j(d/'index.json')[I]['base'],l,'_Win')
        s=crossing(m,w);records=[]
        assert set(s)==({0,2}if l==2 else {0,2,20,24,28,32,36,40,44,52,54,56,58,60}),s
        T=[];Q=[];G=[];drop=[]
        for i in sorted(s):
            ids=w.groups[i];assert len(ids)==2
            q=w.tri[ids];n=w.n[i]
            ax=int(abs(n).argmax());d0=float(q[0,0,ax]);axes=[1-ax,2]
            assert np.ptp(q[:,:,ax])<.00001
            t=q[:,:,axes]
            x,y=t.min((0,1));X,Y=t.max((0,1))
            u,z,U,Z=cuts(m,q,n,ax)
            if i in (0,2):
                assert y+.01<z<Z<Y-.01
                keep=[[x,y,X,z],[x,Z,X,Y]];mask=[[x,z,X,Z]]
            elif i in (52,54):
                assert abs(u+6.4)<.00003 and U-u<.00002
                keep=[[x,y,u,Y]];mask=[[u,y,X,Y]]
            elif i in (56,58,60):
                assert min(u-x,z-y,X-U,Y-Z)>.029
                keep=[[u,z,U,Z]];mask=[[x,y,u,Y],[U,y,X,Y],[u,y,U,z],[u,Z,U,Y]]
            else:
                assert abs(z-1.09)<.00005 and Z-z<.00002
                keep=[[x,Z,X,Y]];mask=[[x,y,X,Z]]
            r=removed(m,n,ax,d0,mask)
            before=a.q[ids].reshape(-1,2)
            A=np.c_[t.reshape(-1,2),np.ones(6)]
            M=np.linalg.lstsq(A,before,rcond=None)[0]
            assert np.max(abs(A@M-before))<.0000003
            for a0,b0,a1,b1 in keep:
                pts=np.array([[a0,b0],[a1,b0],[a1,b1],[a0,b1]])[[[0,1,2],[0,2,3]]]
                p=np.full((2,3,3),d0);p[:,:,axes]=pts
                if normal(p)[0]@n<0:p=p[:,::-1].copy()
                assert (normal(p)@n>.99999).all()
                uv=np.concatenate([p[:,:,axes],np.ones((2,3,1))],axis=2)@M
                assert not unsafe(uv).any()
                T.extend(p);Q.extend(uv);G.extend([i,i])
            drop.extend(map(int,ids))
            records.append(dict(group=i,cuts=r,removed_m2=round(float(sum((x2-x1)*(y2-y1)for x1,y1,x2,y2 in mask)),7)))
        t=np.vstack([np.delete(a.tri,drop,axis=0),T]);q=np.vstack([np.delete(a.q,drop,axis=0),Q])
        v=Mesh(t.reshape(-1,3),np.arange(len(t)*3).reshape(-1,3))
        stats=classify(m,v);assert not stats['interior_over_1mm'],stats
        assert not crossing(m,v)
        for dtype in ('f4','f2'):
            uv=measure(q.astype(dtype).astype('f8'))
            assert not any(uv[k] for k in ('zero','small','intersections')),uv
        export=a.write(out/'edits',drop,T,Q,flat(np.array(T)),sections=G,eps=1.e-8)
        savej(out/'records'/I/('glass-'+str(l)+'.json'),dict(original=s,remaining=stats,groups=records,export=export))
        print(l,len(s),len(t),sum(v['removed_m2']for v in records),sum(p['samples']for v in records for p in v['cuts']),flush=True)
if __name__=='__main__':build(*map(P,sys.argv[1:3]))
