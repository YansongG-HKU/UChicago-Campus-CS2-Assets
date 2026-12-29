from reg_panes import *
def rails(d,t,q,g,eps=.00038):
    A=fronts(d,0);new=[];out=[];G=[];info={}
    w=panes(d,0)
    # One grille was authored as a single front. Two adjacent short returns fall inside the reveal.
    ref=asset(d,R,0)
    for i,k in [(622,7108),(864,9900),(1148,10344)]:
        xyz=ref.tri[ref.groups[k]]
        s=w.groups[i];ax=1-abs(normal(w.tri[s])[0]).argmax()
        low,high=xyz.min((0,1)),xyz.max((0,1))
        a=low[ax] if i==1148 else high[ax]
        b=high[ax] if i==1148 else w.tri[s,:,ax].max()
        if i!=1148:
            assert a>=b-.03
            a=b-.0171
        assert abs(high[2]-low[2]-.06)<.00003
        assert i not in A
        A[i]=np.array([[k,0.,a,b,low[2],high[2]]])
    for i in dict.fromkeys(g):
        selected=np.flatnonzero(g==i)
        if i not in A:
            new.append(t[selected]);out.append(q[selected]);G.extend(g[selected]);continue
        H=A[i];h=H[H[:,5]-H[:,4]<.061]
        if not len(h):
            new.append(t[selected]);out.append(q[selected]);G.extend(g[selected]);continue
        assert len(h)==1
        _,_,x0,x1,z0,z1=h[0]
        for ind in (np.split(selected,2)if i in (1592,1964)else [selected]):
            xyz=t[ind];u=q[ind];n=normal(xyz)[0].round(4);ax=1-abs(n).argmax()
            src=coords(xyz,ax)
            base=sh.union_all(sh.polygons(src),grid_size=.000001).simplify(.00001)
            hole=sh.box(x0-eps,z0-eps,x1+eps,z1+eps)
            shape=(base-hole).simplify(.00001)
            if (base^shape).area<.0000001:
                new.append(xyz);out.append(u);G.extend(g[ind]);continue
            S=totri(shape)
            assert len(S)
            if np.mean(orient(src))<0:S=S[:,::-1]
            B=np.concatenate([S,np.ones_like(S[:,:,:1])],2)
            m0,e=planar(src,xyz);m2,z=planar(src,u)
            assert e<.00008 and z<.00006,(i,e,z)
            uv=B@m2
            if i in [622,864]:
                # Give the two notch corners their own half-precision U. Keep the original cell and exterior boundaries.
                u0,u1,*_=np.unique(np.round(uv[:,:,0],7))
                a0=np.float16(u0);a1=np.nextafter(a0,np.float16(1.))
                gate=.5*(float(a0)+float(a1))+4.e-7
                notch=np.abs(uv[:,:,0]-u1)<.00000009
                assert u1<gate and gate-u1<.000022 and np.sum(notch)>=2
                uv[:,:,0][notch]=gate
            new.append(B@m0);out.append(uv);G.extend([i]*len(S))
            info[int(i)]=info.get(int(i),0.)+base.area-shape.area
    return np.vstack(new),np.vstack(out),np.array(G),info
