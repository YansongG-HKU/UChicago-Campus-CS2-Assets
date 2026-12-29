"""Determine the rear returns from measured wall profiles in the model, in the window's local basis."""
from ledge_seats import *
from surface import replace,ids_array,normals,norm
from chart import tangent_data
from surface import tangent_basis
def sill(a,mem):
    for i in mem:
        t=a.tri[a.groups[i]]
        if len(t)>26 or len(t)<6:continue
        height=np.ptp(t[:,:,2])
        if min(abs(height-.18),abs(height-.25))>.0001:continue
        u=tangent(t)
        if u is None:continue
        mat,size=u
        x,y,z=size
        if (abs(y-.28)<.0001 and x>.85 and abs(z-.18)<.0001) or (abs(y-.4)<.0001 and abs(x-2.7)<.0001 and abs(z-.25)<.0001):
            local=t@mat
            lo,hi=bounds(local)
            if np.max(np.minimum(abs(local-hi),abs(local-lo)))<.0001:
                yield int(i),mat,lo,hi
def job(a):
    link,free=loose(a);g=group(a)
    empty=[];seated=[];miss=[];queries=[]
    for j,ix in enumerate(free):
        members=np.unique(g[ix])
        found=False
        for i,mat,lo,hi in sill(a,members):
            found=True;queries.append((j,i,members,mat,lo,hi))
        if not found:empty.append(ix)
    if not queries:return link,free,empty,miss,[]
    body=Mesh(a.p,a.t[link])
    p,n=origins(queries)
    i,s,b=body.cast(p.reshape(-1,3),n.reshape(-1,3))
    sd=s.reshape(p.shape[:-1])
    a0=(body.n[i]*-n.reshape(-1,3)).sum(-1).reshape(sd.shape)
    ok=(sd.max(-1)<.305)&(sd.min(-1)>.0008)&(a0.min(-1)>.972)
    for ix,r in enumerate(queries):
        use=np.flatnonzero(ok[ix])
        if len(use)!=1:
            miss.append((r[1],sd[ix].min(1),sd[ix].max(1),a0[ix].min(1)))
            continue
        j,gid,members,mat,lo,hi=r
        w=use[0]
        M=mat.copy();M[:,1]=n[ix,w,0];S,T=bounds(a.tri[a.groups[gid]]@M)
        seated.append((j,gid,members,M,S,T))
    return link,free,empty,miss,seated
def pieces(a,seats):
    checks=[]
    for j,gid,members,M,S,T in seats:
        axis=(S[0]+T[0])*.5
        wid=T[0]-S[0]
        arch=abs(T[2]-S[2]-.25)<.0001
        stack=[]
        for i in members:
            t=a.tri[a.groups[i]]@M
            lo,hi=bounds(t)
            x,y,z=hi-lo;core=(lo[0]+hi[0])*.5
            h=lo[2]-S[2]
            if not arch:
                if abs(core-axis)>.0001:continue
                kind=None
                if i==gid:kind='sill'
                elif abs(x-(wid-.26))<.0001 and abs(y-.14)<.0001 and abs(h-.18)<.0001:kind='jambs'
                elif abs(x-(wid+.24))<.0001 and abs(y-.16)<.0001 and abs(z-.45)<.0001:kind='lintel'
                elif abs(x-.36)<.0001 and abs(y-.26)<.0001 and abs(z-.5)<.0001:kind='key'
                if kind is None:continue
                stack.append((kind,int(i),lo,hi))
            else:
                if i==gid:stack.append(('arch_sill',int(i),lo,hi))
                elif abs(x-.35)<.0001 and abs(h-.25)<.0001 and y>.12:stack.append(('arch_jamb',int(i),lo,hi))
                elif a.k=='Penn/FisherFineArts' and len(t)==82 and abs(x-2.50)<.0001 and abs(h-2.35)<.0001 and abs(y-.25)<.0001 and abs(z-1.25)<.0001:stack.append(('arch_ring',int(i),lo,hi))
        if not arch:
            stop=next((hi[2]for tag,i,lo,hi in stack if tag=='jambs'),None)
            stack=[(tag,i,lo,hi)for tag,i,lo,hi in stack if tag in ('sill','jambs') or (stop is not None and abs(lo[2]-stop-(.45 if tag=='key' else 0.))<.0001)]
        for tag,i,lo,hi in stack:
            checks.append((j,gid,tag,i,M,lo,hi))
    assert len(set(x[3]for x in checks))==len(checks)
    return checks
def backing(a,checks,link):
    body=Mesh(a.p,a.t[link])
    x,z=np.meshgrid(np.linspace(.0002,.9998,17),np.r_[.000259,(np.arange(13)+.433)/13,.999639])
    g=np.stack([x.ravel(),np.ones(x.size),z.ravel()],1)
    mat=np.stack([r[-3]for r in checks])
    lo=np.stack([r[-2]for r in checks]);hi=np.stack([r[-1]for r in checks])
    p=(lo[:,None]+(hi-lo)[:,None]*g)@mat.transpose(0,2,1)
    face=np.broadcast_to(mat[:,None,:,1],p.shape)
    i,s,b=body.cast(p.reshape(-1,3),face.reshape(-1,3))
    gaps=s.reshape(p.shape[:-1])
    align=(body.n[i]*-face.reshape(-1,3)).sum(-1).reshape(gaps.shape)
    # A second, reversed scan proves that a blind tail is inside the actual wall, not through a thin frame.
    width=np.minimum(np.max(gaps,axis=1),.31)
    d=.0003+width
    i2,s2,b2=body.cast((p+face*d[:,None,None]).reshape(-1,3),-face.reshape(-1,3))
    w=s2.reshape(gaps.shape)
    aa=(body.n[i2]*-face.reshape(-1,3)).sum(-1).reshape(gaps.shape)
    ok=(gaps.min(1)>.0008)&(gaps.max(1)<.305)&(align.min(1)>.965)&(aa.min(1)>.965)&(w.max(1)<.19)
    return gaps,align,w,aa,ok
def choose(a):
    link,free,empty,miss,seats=job(a)
    checks=pieces(a,seats)
    if not checks:return link,free,empty,miss,[],[]
    gaps,align,w,aa,ok=backing(a,checks,link)
    yes=[];no=[]
    for ix,entry in enumerate(checks):
        j,gid,tag,i,M,lo,hi=entry
        go=(gaps[ix].max(),gaps[ix].min(),align[ix].min(),w[ix].max(),aa[ix].min())
        if not ok[ix]:
            no.append((tag,i,*np.round(go,5)));continue
        pos=np.unique(a.t[a.groups[i]])
        q=a.p[pos]@M
        side=q[:,1]>hi[1]-.00005
        assert np.max(abs(q[:,1]-hi[1])[side])<.00005
        yes.append((entry,go,pos[side]))
    return link,free,empty,miss,yes,no
def inspect(a):
    link,free,empty,miss,yes,no=choose(a)
    print(a.k,a.level,len(free),len(empty),len(miss),Counter(e[2]for e,gap,idx in yes),len(no),Counter(r[0]for r in no), str(miss[:1])[:98],str(no[:1])[:139],flush=True)
if __name__=='__main__':
    for k in sys.argv[2:]or queries[:-1]:
        for l in (1,0):inspect(asset(P(sys.argv[1]),k,l))
