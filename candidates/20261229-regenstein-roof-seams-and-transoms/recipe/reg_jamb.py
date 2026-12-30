"""Cap the two actual left-hand cuts at the south landing and trace the profile at each door head."""
from reg_fit import *
from reg_plan import uv
def reveals(t):
    X,Y,Z=t.transpose(2,0,1)
    H=-20.4125
    parts=[]
    for l,r in DOORS:
        mask=(X.min(1)>l-.0001)&(X.max(1)<r+.0001)&(Y.min(1)<H)&(Y.max(1)>-20.608)&(Z.max(1)>3.22)&(np.median(abs(Z-3.2),1)<.0001)
        at=t[mask];p=at[abs(at[:,:,2]-3.2)<.0001,:2].reshape(-1,2,2)
        # The last seven bars only project 13.5 mm past the outer lintel.
        edge=p[np.min(p[:,:,1],axis=1)<-20.44].reshape(-1,2)
        xy=np.unique(edge.round(5),axis=0)
        xy=xy[np.argsort(xy[:,0])]
        assert np.ptp(xy[:,0])>.7 and xy[-1,1]>H
        # Clip the projection where it meets the frame face.
        curve=sh.LineString(xy).simplify(.00003)
        v=np.asarray(curve.coords)
        apron=sh.Polygon(np.vstack([v,[v[-1,0],-20.3],[v[0,0],-20.3]]))
        base=sh.intersection(apron,sh.box(l-.00002,-20.62,r,H))
        assert base.geom_type=='Polygon'
        parts.append(tri(base,3.2,False))
        if l in (9.346,24.739):
            assert abs(v[0,0]-l)<.0001 and v[0,1]<H
            parts.append(quad([l,v[0,1]],[l,H],.84,3.2))
        short=p[(p[:,:,1].min(1)>-20.44)&(p[:,:,1].max(1)<H)]
        for a,b in short:
            x=min(a[0],b[0]);u=max(a[0],b[0])
            if u-x<.0001: continue
            parts.append(tri(sh.box(x,min(a[1],b[1]),u,H),3.2,False))
    return np.vstack(parts)
