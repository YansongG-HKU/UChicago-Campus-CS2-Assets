"""Rejoin the 89 planar lights of the Law Library south addition.
Use the original complete far UV cells only after fitting the cut near UVs.
Retain the folded glass and ground floor, including their room assignments."""
import numpy as np,sys
from pathlib import Path
from collections import Counter
from planting import asset
from review import j,save
from stpaul_shell import box
from surface import Asset,normal,flat
from guard8 import unsafe
K='Chicago/DAngeloLawLibrary'
def load(root,l):
    return Asset(root/'staged',root/'cache',K,j(root/'index.json')[K]['base'],l,'_Win')
def panels(w):
    p=w.tri
    n=normal(p)
    g=p.mean(1)[:,2]<4.45
    central=(np.abs(n).max(1)>.998)&~g
    d={}
    for i in np.flatnonzero(central):
        a=np.argmax(abs(n[i,:2]));r=p[i].mean(0)
        h=int((r[1-a]+(21 if a else 21.5))//2.8)
        z=int((r[2]-4.5)//3.06)
        d.setdefault((int(a),int(np.sign(n[i,a])),h,z),[]).append(i)
    return d,central
def windows(root,out,l):
    w=load(root,l);f=load(root,2)
    L,touch=panels(w);R,_=panels(f)
    assert set(L)==set(R) and len(L)==89 and touch.sum()==1744
    new=[];maps=[];norm=[];errors=[]
    for key in sorted(L):
        idx=L[key];src=R[key];assert len(src)==2
        a,sign,h,z=key
        t=1-a
        q=f.q[src]
        p=f.tri[src].copy()
        X=p[:,:,[t,2]].reshape(-1,2)
        B=np.linalg.lstsq(np.c_[X,np.ones(len(X))],q.reshape(-1,2),rcond=None)[0]
        vm=w.tri[idx][:,:,[t,2]].reshape(-1,2)
        error=np.max(abs(np.c_[vm,np.ones(len(vm))]@B-w.q[idx].reshape(-1,2)))
        assert error<.000001
        errors.append(float(error))
        # Leave a small return into each existing .22 x .25 mullion
        # and stringcourse. Preserve the actual 15 mm inset at the backing.
        x=vm.min(0)[0];X=vm.max(0)[0]
        assert abs(X-x-2.8)<.000045
        p[:,:,a]=sign*(21.516 if a else 21.016)
        p[:,:,t]=np.where(p[:,:,t]<(x+X)/2,x+.095,X-.095)
        p[:,:,2]=np.where(p[:,:,2]<4.5+(z+.5)*3.06,4.5+z*3.06+.108,4.5+(z+1)*3.06-.108)
        F=p[:,:,[t,2]].reshape(-1,2)
        UV=(np.c_[F,np.ones(len(F))]@B).reshape(-1,3,2)
        new.append(p);maps.append(UV);norm.append(f.n[src])
    P=np.concatenate(new);Q=np.concatenate(maps)
    assert not unsafe(Q).any() and not unsafe(w.q[~touch]).any()
    # Fit both endpoints inside the real mid-level stiles. A 45 mm
    # stile in the valley, an 80 mm fin at the ridge. Preserve the 350
    # existing room assignments by barycentric interpolation on each cell.
    from rays import bary
    T=[];U=[];N=[];S=[]
    for i,g in sorted(w.groups.items()):
        if touch[g].any():continue
        p=w.tri[g]
        if p[:,:,2].max()<4.4:continue
        n=normal(p)
        assert len(g)==10 and abs(n[0,:2]).max()<.997,(i,len(g))
        ax=int(abs(n[0,:2]).argmax())
        d=p[:,:,1-ax];span=np.ptp(d)
        lo=p.reshape(-1,3)[d.argmin(),:2];hi=p.reshape(-1,3)[d.argmax(),:2]
        high=abs(p[:,:,ax])>np.mean(abs(p[:,:,ax]))
        side=np.where(high,.034,.014)
        v=p.copy()
        v[:,:,:2]+=(hi-lo)[None,None,:]*(np.where(d<d.mean(),side,-side)/span)[:,:,None]
        a=p[:,:,[1-ax,2]];b=v[:,:,[1-ax,2]]
        uv=np.stack([np.einsum('ij,ijk->ik',bary(a,b[:,j]),w.q[g]) for j in range(3)],axis=1)
        assert not unsafe(uv).any()
        touch[g]=True;T.append(v);U.append(uv);N.append(w.n[g]);S.extend([100+i]*len(g))
    assert len(T)==70
    rec=w.write(out/'edits',np.flatnonzero(touch),np.concatenate([P]+T),np.concatenate([Q]+U),np.concatenate(norm+N),sections=np.r_[np.repeat(np.arange(89),2),S])
    rec.update(panels=len(L),folded=len(T),old_cut_tris=1744,max_affine_delta=max(errors))
    return rec
def close(x,y):return abs(x-y)<.00006
def fix(root,out,l):
    m=asset(root,K,l);p=m.tri.copy();add=[];u=[];stat=Counter();cut=np.zeros(len(p),bool)
    for i,g in sorted(m.groups.items()):
        v=p[g]
        lo=v.min((0,1));hi=v.max((0,1));x,y,z=lo;X,Y,Z=hi
        if len(g)==12 and close(z,4.5)and close(Z,21.3) and close(X-x,.22)and close(Y-y,.22):
            v[:,:,2][close(v[:,:,2],21.3)]=21.304
            stat['post_tops']+=1
        if len(g)==12 and close(z,4.5) and Z>21.28 and max(X-x,Y-y)<.301:
            v[:,:,2][close(v[:,:,2],4.5)]=4.496
            stat['stile_feet']+=1
        if len(g)==36 and close(X-x,42.25) and close(y,-21.625):
            # Return each internal end of the horizontal bands a few mm
            # into the corner post, clear of the abutting flat panel.
            v[:,:,0][close(abs(v[:,:,0]),21.)]*=20.996/21.
            v[:,:,1][close(v[:,:,1],-21.5)]=-21.496
            stat['bands']+=1
        if i in range(32,75,6):
            # The piers meet the soffit at 4.2. End them inside that
            # slab instead of sharing its top cap. Seat the four north
            # footings within the landing rather than on its lower face.
            assert close(Z,4.5) and close(z,0.)
            v[:,:,2][close(v[:,:,2],4.5)]=4.397
            if y>19.:v[:,:,2][close(v[:,:,2],0.)]=.489
            stat['piers']+=1
        if len(g)==2 and close(z,0) and close(Z,3.8) and min(abs(x),abs(X))>=18.499 and y>-10.01 and Y<.01:
            v[:,:,0][abs(v[:,:,0])>20.90]=np.sign(x)*21.006
            if close(y,Y):v[:,:,1]=-10. if y<-5. else 0.
            stat['backs']+=1
        if i in ([5159,5168] if l==0 else [959,968]):
            h=close(abs(v[:,:,0]),21.)
            assert close(y,-10.)and close(Y,0.)and h.any()
            v[:,:,0][h]*=21.006/21.
            v[:,:,2][close(v[:,:,2],4.5)]=4.41
            # The glass backing and the solid return now meet at the
            # same edge. Retire the interior top cap with opposite winding.
            cut[g[np.all(close(v[:,:,2],3.8),axis=1)]]=True
            stat['returns']+=1
        if l==0 and len(g)==20 and close(z,1.4) and close(Z,1.8):
            # Keep handles and stem lengths. Tie the two ends back into
            # each glass door and its solid backing.
            cx=(x+X)*.5
            for cz in (1.435,1.765):
                B=box(cx-.016,cx+.016,18.997,19.196,cz-.016,cz+.016)
                src=m.groups[5223]
                ids=src[(normal(B)@normal(m.tri[src]).T).argmax(1)]
                add.append(B);u.append(m.q[ids])
            stat['handles']+=1
        p[g]=v
    assert stat['post_tops']==24 and stat['returns']==2 and stat['handles']==(0 if l else 6)
    assert cut.sum()==4 and stat['backs']==6
    ids=np.flatnonzero((abs(p-m.tri).max((1,2))>.0000001)&~cut)
    P=np.concatenate([p[ids]]+add);Q=np.concatenate([m.q[ids]]+u)
    rec=m.write(out/'edits',np.r_[ids,np.flatnonzero(cut)],P,Q,flat(P),eps=.0000001)
    return dict(body=rec,items=dict(stat),window=windows(root,out,l))
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3]);r=[fix(root,out,l)for l in range(2)]
    save(out/'law.json',r)
