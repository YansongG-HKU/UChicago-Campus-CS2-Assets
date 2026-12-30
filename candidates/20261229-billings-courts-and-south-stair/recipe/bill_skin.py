"""Pair every horizontal fascia by footprint and datum. Move only the rear ridge of the near extrusion."""
from geo import *
from guard8 import unsafe
from bill_windows import K
def pieces(a):
    for i,g in sorted(a.groups.items()):
        t=a.tri[g];lo,hi=bounds(t)
        if abs(hi[2]-lo[2]-.18)>.0001 or (hi-lo).max()<5.5:continue
        ax=int((hi-lo)[:2].argmin())
        s=(lo[ax]+hi[ax])*.5;wall=round(s)
        assert abs(abs(s-wall)-.15)<.00005
        x=1-ax
        key=ax,round(s,3),round(lo[x],3),round(hi[x],3),round(lo[2],3)
        yield key,i
def fascias(n,a):
    donor=dict(pieces(n));use=dict(pieces(a))
    assert set(donor)==set(use)and len(use)==68,(len(use),len(donor),set(use)^set(donor))
    out=[]
    for key,i in use.items():
        ax,s,x,X,h=key;r=donor[key];wall=round(s);sign=np.sign(s-wall)
        g=n.group(r)
        t=n.tri[g].copy()
        along=t[:,:,ax]
        distance=(along-wall)*sign
        assert abs(distance.min()-.06)<.00006 and abs(distance.max()-.24)<.00006
        sel=distance<.061
        along[sel]=wall
        assert np.all((normal(t)*normal(n.tri[g])).sum(1)>.89)
        assert not unsafe(n.q[g]).any()
        out.append((a.group(i),t,n.q[g],dict(tag=key,near=r,target=i,peak_changes=int(sel.sum()))))
    return out
def fixed(root,out,extend=None):
    n,m=[asset(root,K,l)for l in (0,1)]
    for l,a in ((1,m),(0,n)):
        parts=fascias(n,a)
        extras=[] if extend is None else extend(root,n,a)
        parts+=extras+base_details(n,a)
        guard=195963 if l==0 else 41841
        g=a.group(guard)
        # The previous 0.25 mm patch lies in front of the new glass. A complete chart
        # is already present at Y=-16.762 immediately behind it.
        keep=a.group(190797 if l==0 else 36675)
        assert len(g)==len(keep)==2
        assert np.max(abs(a.tri[g,:,1]+16.78275))<.00003
        assert np.max(abs(a.tri[keep,:,1]+16.762))<.00003
        assert abs(np.delete(np.asarray(bounds(a.tri[g])),1,axis=1)-np.delete(np.asarray(bounds(a.tri[keep])),1,axis=1)).max()<.00003
        drop=np.concatenate([v[0]for v in parts]+[g])
        assert len(drop)==len(np.unique(drop))
        t,q=(np.vstack([v[i]for v in parts])for i in (1,2))
        # Split incident points by direction at the new sharp ledges.
        group=np.concatenate([np.full(len(v[1]),idx)for idx,v in enumerate(parts)])
        dirs=normal(t)
        _,group=np.unique(np.c_[group,dirs.round(4)],axis=0,return_inverse=True)
        group=group.ravel()
        assert not unsafe(q).any()
        info=a.write(out/'edits',drop,t,q,flat(t),sections=group,eps=1.e-7)
        print('updated',l,len(parts),info['before'],info['after'],flush=True)
        savej(out/'records'/K/('supports%d.json'%l),dict(bands=[x[3]for x in parts],output=info))
from bill_mount import fix
from bill_carving import base_details
if __name__=='__main__':fixed(*map(P,sys.argv[1:3]),fix)
