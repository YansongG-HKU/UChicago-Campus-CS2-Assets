"""Cobb Lecture Hall • stairs, east door, turret and side walls."""
from cobb_windows import *
from cobb_sections import detail
from cobb_trim import finish,corners,rose,seats,surround,relief
def body(root,out,l):
    m=asset(root,l);w=asset(root,l,'_Win')
    B=remove_cards(m,w)
    sel=np.arange(len(m.t))>=B
    p=m.tri[:B].copy()
    counts=Counter()
    for i,g in m.groups.items():
        if i>=B:continue
        t=p[g];n=normal(t)
        a,b=t.min((0,1)),t.max((0,1))
        if len(g)==12 and a[0]>15.39 and b[2]<.61:
            sel[g]=True;counts['stairs']+=1
        if len(g)==20 and a[0]>14.9 and b[2]<1.31 and b[1]-a[1]>10.:
            sel[g]=True;counts['door_band']+=1
        if len(g)==60 and abs(a[2]-6.)<.0001 and abs(b[2]-24.3)<.0001:
            sel[g]=True;counts['turrets']+=1
    assert counts==Counter(stairs=4,door_band=1,turrets=8),counts
    sel[:B]|=(p[:,:,2].max(1)<.0001)
    add,cnt=relief(m,p,sel);counts.update(cnt)
    P,tex,mask=corners(m,p,sel)
    assert not unsafe(tex).any(),(unsafe(tex).sum(),mask)
    counts.update(finish(m,p,w,sel))
    print(l,mask,counts,flush=True)
    much,stats=rose(p,m,sel,l);counts.update(stats)
    cut,qp,inner,updated=detail(m,p,sel)
    counts.update(updated)
    print(updated,len(cut),unsafe(qp).sum(),flush=True)
    stone=[stairs(),threshold(),band(),*surround(),*much,*add]
    v=next(r for r in m.groups.values() if len(r)==86 and np.ptp(p[r,:,1])>60.)
    assert len(v)==86
    p[v]=p[v].round(4)
    wall=[plinth(),towerwalls(),inner,seats(w)]
    R=np.concatenate(stone);U=np.concatenate(wall)
    idx=np.where((abs(p-m.tri[:B]).max((1,2))>.0000001)&~sel[:B])[0]
    A=np.concatenate([p[idx],R,U,P,cut])
    Q=np.concatenate([m.q[idx],uv(R),uv(U,False),tex,qp])
    assert not unsafe(Q).any()
    rec=m.write(out/'edits',np.r_[idx,np.where(sel)[0]],A,Q,flat(A),eps=.0000001)
    return dict(body=rec,window=panes(root,out,l),counts=dict(counts),masonry_cut_m2=mask)
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    save(out/'cobb.json',dict(levels=[body(root,out,l)for l in [0,1]]))
