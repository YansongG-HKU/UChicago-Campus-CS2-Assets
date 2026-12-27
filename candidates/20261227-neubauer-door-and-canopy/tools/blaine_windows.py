from blaine_plan import *
from pane_fan import tryfan
from glass_metrics import measure
def nudge(q):
    # Only a pair of narrow, independent 60 mm side charts is at risk.
    # Move one edge by the smallest float32 increment across the nearest
    # half-precision rounding boundary. Keep all room indices unchanged.
    Q=q.copy()
    for g in np.where(unsafe(q))[0]:
        if not unsafe(Q[g:g+1]).any():continue
        u=Q[g,:,0];a,b=u.min(),u.max()
        assert 0.<(b-a)<.00049 and np.float16(a)==np.float16(b)
        c=np.float16(a);lo=(np.nextafter(c,np.float16(0.)).astype(float)+float(c))/2.
        hi=(np.nextafter(c,np.float16(1.)).astype(float)+float(c))/2.
        i=np.where( (abs(Q[:,:,0]-a)<1.e-9).any(1) | (abs(Q[:,:,0]-b)<1.e-9).any(1))[0]
        gsel=i[abs(Q[i,:,1].mean(1)-Q[g,:,1].mean())<.024]
        v=Q[gsel].copy()
        if a-lo<hi-b:v[:,:,0][abs(v[:,:,0]-a)<1.e-9]=lo-1.e-6
        else:v[:,:,0][abs(v[:,:,0]-b)<1.e-9]=hi+1.e-6
        Q[gsel]=v
    assert np.array_equal(np.floor(Q*5),np.floor(q*5)) and not unsafe(Q).any()
    return Q
def rebuild(root):
    W=asset(root,0,'_Win')
    assert len(W.t)==1470
    p=W.tri.copy();q=W.q.copy();n=W.n.copy()
    cut=np.zeros(len(p),bool);fans=[];fr=[];hidden=[]
    for i,g in sorted(W.groups.items()):
        t=p[g]
        if interior(t):
            cut[g]=True;hidden.append(i);continue
        if tower(t):
            if abs(t[:,:,0]).max()<6.1:
                # These six full inserts are inside the central stone
                # bay. No aperture in this interval on either body.
                assert abs(t[:,:,0]).min()>5.78 and t[:,:,1].min()>-18.617
                cut[g]=True;hidden.append(i);continue
            C,N,H,d=vertical(t)
            cut[g[d<-1.49]]=True
            # End within 1.5 mm of the shaft instead of passing the
            # entire return into the masonry and doubling back inside.
            depth=(t-C)@N
            p[g]=t+np.maximum(1.52590-depth,0.)[:,:,None]*N
            # Bevel the buried ends by 31 mm behind the frame.
            # A normal through each return now lands on shaft masonry
            # rather than pointing tangentially past the shaft.
            mask=(depth<1.52590)&(np.abs(d)[:,None]<.6)
            p[g]+=(mask*np.sign((t-C)@H))[:,:,None]*(.031*H)
            sel=g[np.abs(d)<.6]
            assert len(sel)==4
            n[sel]=flat(p[sel])
            fr.append(i)
        elif unsafe(q[g]).any():
            ok,R=tryfan(W.t[g],W.p,q[g],n[g])
            assert ok,(i,R)
            ids,q[g],n[g],err=R
            p[g]=W.p[ids]
            fans.append((int(i),float(err)))
    Q=nudge(q[~cut]);P=p[~cut];N=n[~cut]
    for dt in ['f4','f2']:
        S=measure(Q.astype(dt).astype('f8'))
        assert not S['zero'] and not S['intersections'],S
    return P,Q,N,dict(recessed_lights=len(fr),removed_internal=list(map(int,hidden)),fans=fans,
        adjusted_corner_count=int((abs(Q-q[~cut])>0).sum()),max_edge_change=float(abs(Q-q[~cut]).max()))
def windows(root,out,levels=(0,1,2)):
    p,q,n,record=rebuild(root)
    edits=[]
    for l in levels:
        w=asset(root,l,'_Win')
        edits.append(w.write(out/'edits',np.arange(len(w.t)),p,q,n,eps=1.e-7))
    return dict(layers=edits,methods=record)
