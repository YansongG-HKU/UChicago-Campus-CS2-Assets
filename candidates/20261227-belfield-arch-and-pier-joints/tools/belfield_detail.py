"""Match the 28 measured arches and masonry inside the separate Belfield towers.
Keep Gordon Parks Arts Hall and both campus coordinate systems untouched."""
from belfield_parts import *
from blaine_detail import frame
def faces(p,d,v,h,ax):
    # Cross section between the wall and the actual 230 mm reveal.
    alt=1-ax
    legal=(p[:,:,2].min(1)>4.3999)&(p[:,:,2].max(1)<5.4001)
    legal&=(p[:,:,alt].min(1)>v-.0001)&(p[:,:,alt].max(1)<h+.0001)
    W=abs(p[:,:,ax]-d)
    wall=legal&(W.max(1)<.0001)
    depth=legal&(abs(W.max(1)-.23)<.0001)&(W.min(1)<.0001)
    return wall,depth
def spans(V):
    out=[]
    for g in V.groups.values():
        if len(g)!=17:continue
        t=V.tri[g]
        N=normal(t)[0];ax=np.argmax(abs(N));q=t[:,:,1-ax]
        out.append((t[:,:,ax].mean()+.23*np.sign(N[ax]),q.min(),q.max(),ax))
    return out

def prepare(root,out,l):
    V=asset(root,l,'_Win');m=asset(root,l)
    base=asset(root,0)
    B=len(m.t)-len(V.t)
    t=m.tri[:B]
    # Recover the duplicated cards by centroid and vertex offsets.
    q=m.tri[B:]
    e,i=cKDTree(q.mean(1)).query(V.tri.mean(1))
    err=abs(q[i]-V.tri+e[:,None,None]*normal(V.tri)[:,None,:]).max()
    assert len(np.unique(i))==len(V.t)and err<.00001 and max(e)<.0061
    sel=np.zeros(len(m.t),bool);sel[B:]=True
    floor=abs(t[:,:,2]).max(1)<.0001
    assert floor.sum()==44
    sel[:B]|=floor
    h=voids(base.tri[:-632])
    assert len(h)==28
    patches=np.stack([z[0]for z in h])
    shapes=[patches];tex=[uv_arc(patches)]
    add=[upper(),dormers()]
    if not l:add.append(lights())
    frames=0
    if l:
        assert len(spans(V))==28
        for key in spans(V):
            w,r=faces(t,*key)
            w0,r0=faces(base.tri,*key)
            assert w.sum()==7 and w0.sum()==15 and r0.sum()==32 and r.sum()==(16 if key[-1]else 32)
            # The X-facing returns already have eight sectors on each
            # side while the thin external stone was cut to only four.
            sel[:B]|=w|r
            shapes.append(base.tri[w0|r0]);tex.append(base.q[w0|r0])
        for i,g in m.groups.items():
            if i>=B or len(g)not in (16,20):continue
            p=t[g];N=normal(p)
            if np.max(abs(N-N[0]))>.0001:continue
            assert min(abs(p[:,:,2].min()-.88),abs(p[:,:,2].min()-7.08))<.0001
            add.append(frame(p));sel[g]=True;frames+=1
        assert frames==56
    rest=np.concatenate(add);back=np.concatenate([skin(),bases()])
    shapes.extend([rest,back]);tex.extend([uv(rest),uv(back,False)])
    T=np.concatenate(shapes);U=np.concatenate(tex)
    assert not unsafe(U).any() and not unsafe(m.q[~sel]).any()
    rec=m.write(out/'edits',np.where(sel)[0],T,U,flat(T),eps=1.e-7)
    rec.update(trim_frames=frames,spandrels=len(patches),nearest_error=float(err),support_cards_replaced=len(e))
    return dict(body=rec,panes=force_sha(root,l,out))
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    save(out/'belfield.json',dict(levels=[prepare(root,out,l)for l in range(2)]))
