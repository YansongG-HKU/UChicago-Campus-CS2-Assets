"""Use common eave breakpoints for the long roof and the separate jamb bays."""
from geo import *
from guard8 import unsafe
def common(t,q):
    p=t.reshape(-1,3);eaves=(abs(abs(p[:,0])-16.)<.0001)&(abs(p[:,2]-25.50)<.0001)&(p[:,1]>=-3.0001)&(p[:,1]<=34.0001)
    nodes={};n=0
    # Retain the existing local stations exactly whenever multiple panels meet.
    for sign in (-1,1):
        s=p[eaves&(p[:,0]*sign>0)]
        groups={}
        for x,y,z in s:groups.setdefault(round(float(y),4),[]).append([x,y,z])
        coords=np.array([np.mean(groups[w],0) for w in sorted(groups)])
        assert np.diff(coords[:,1]).min()>.0002
        nodes[sign]=coords
    eaves=eaves.reshape(-1,3)
    sel=np.flatnonzero(eaves.any(1))
    keep=~eaves.any(1)
    new=[];uv=[];eps=0.
    for i in sel:
        v=t[i].copy();r=q[i];mask=eaves[i]
        for j in np.flatnonzero(mask):
            w=nodes[np.sign(v[j,0])]
            v[j]=w[np.argmin(abs(w[:,1]-v[j,1]))]
        eps=max(eps,float(abs(v-t[i]).max()))
        if sum(mask)<2:
            new.append(v);uv.append(r);continue
        assert sum(mask)==2
        k=np.where(~mask)[0][0]
        j,h=(k+1)%3,(k+2)%3
        if abs(v[j,0]-v[h,0])>.0001:
            new.append(v);uv.append(r);continue
        stations=nodes[np.sign(v[j,0])]
        a,b=v[j,1],v[h,1]
        w=(stations[:,1]-a)/(b-a)
        indices=np.flatnonzero((w>=0)&(w<=1))
        if a>b:indices=indices[::-1]
        assert len(indices)>=2
        Q=r[j]+w[:,None]*(r[h]-r[j])
        for a,b in zip(indices,indices[1:]):
            f=np.array([v[k],stations[a],stations[b]])
            u=np.array([r[k],Q[a],Q[b]])
            assert np.dot(normal(f[None])[0],normal(t[i:i+1])[0])>.9999
            assert not unsafe(u[None])[0],(i,f,u)
            new.append(f);uv.append(u)
    assert eps<.00005
    return np.vstack([t[keep],new]),np.vstack([q[keep],uv]),dict(sides=list(map(len,nodes.values())),splits=len(new)-len(sel),max_alignment_mm=eps*1000.)
