"""Check the actual supporting octagonal shaft and wall, excluding any intervening trim."""
from harper_panels import *
from orient_stones import orient_pieces
from components import weld
def structure(a,flag,debug=False):
    allparts=singles(a)
    parts={}
    # Enclosing wall and projecting shaft faces are selected by measured size.
    for j,ids in sorted(a.groups.items()):
        x,y=bounds(a.tri[ids]);s=y-x
        if min(s[:2])>.45 and s[2]>3.5 and j not in allparts:
            t=a.tri[ids].copy();f=flag[ids];t[f]=t[f,::-1]
            parts[j]=soup(t)
    returns={};hist=Counter()
    for j,ids in allparts.items():
        t=a.tri[ids]
        ax=np.argmin(np.ptp(t,(0,1)));n=np.eye(3)[ax]*np.sign(normal(t)[0,ax])
        assert np.min(normal(t)@n)>.9999
        sample=np.vstack([t.reshape(-1,3),(Wgrid(7)@t).reshape(-1,3)])
        pick=[]
        for g,m in parts.items():
            x,y=bounds(m.tri);q,Q=bounds(t)
            if (q>y+.65).any()or(x>Q+.65).any():continue
            for k in (1,-1):
                dx=-k*n
                i,h,_=m.cast(sample,np.broadcast_to(dx,sample.shape))
                good=(i>=0)&(h>.002)&(h<.65)&(m.n[i]@dx<-.65)
                if not good.any():continue
                pick.append((int(good.sum()),-float(h[good].mean()),k,int(g),float(h[good].min()),float(h[good].max())))
        pick=sorted(pick,reverse=True)
        if j in (65208,65503):
            assert pick[0][0]==400 and len(sample)==403 and pick[0][4]>.2349 and pick[0][5]<.2351
            _,_,k,g,b,c=pick[0]
            missing=(sample[:,2]<.2646)
            assert missing.sum()==3
            returns[j]=dict(owner=g,direction=k*n,reverse=k<0,minimum=b,maximum=c,samples=len(sample)-int(missing.sum()))
            continue
        if not pick or pick[0][0]!=len(sample):
            if debug:print('partial',j,desc(t),len(sample),pick[:2])
            continue
        _,_,k,g,b,c=pick[0]
        hist[g,k]+=1
        returns[j]=dict(owner=g,direction=k*n,reverse=k<0,minimum=b,maximum=c,samples=len(sample))
    if debug:
      print('summary',len(returns),hist)
      for j in [0,32863,65907,65798,65913,36964,132560,41400,41430,65208]:
        s=a.groups[j]
        print(j,len(s),desc(a.tri[s]),normal(a.tri[s]).mean(0).round(3),int(flag[s].sum()))
    return returns
