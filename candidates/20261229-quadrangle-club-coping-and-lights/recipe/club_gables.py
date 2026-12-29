"""One physical outer gable at each of the eight actual face stations.
The integrated edge carries the full outer roof depth and the colour of the finish face."""
from strip_patch import *
from surface import topology
def merge(a):
    trim=a.group(8,13,22,34,46,51)
    assert len(trim)==66
    ids=np.r_[4:8,18:22,30:34,42:46,86:89,95:97,102:104,109:111,438:448]
    assert not set(ids)&set(trim)
    p=a.tri[ids].copy();q=a.q[ids].copy()
    P=[];Q=[];notes=[]
    def hit(idx,axis,before,after):
        t=p[np.isin(ids,idx)]
        live=abs(t[:,:,axis]-before)<.0001
        assert live.any()
        t[:,:,axis][live]=after
        p[np.isin(ids,idx)]=t
    spine=np.r_[4:8,86:89,438:446]
    wings=np.r_[18:22,30:34,95:97,102:104,438:446]
    short=np.r_[42:46,109:111,446:448]
    for sign in (-1,1):
        hit(spine,0,sign*21.,sign*21.05)
        hit(short,0,sign*10.,sign*10.05)
    hit(wings,1,-14.1,-14.15)
    hit(wings,1,-.1,-.05)
    # Outside right face mirrored in X. Do not preserve the old tiny notch within the west wing.
    t=p[ids==4,::-1]*[-1.,1.,1.]
    p=np.vstack([p,t]);q=np.vstack([q,a.q[[8]]])
    for end,c in [(4,13),(18,22),(19,27),(30,34),(31,39),(42,46),(43,51),(-1,8)]:
        i=np.where(ids==end)[0][0]if end!=-1 else -1
        u=p[i]
        donor=a.tri[c]
        dist,j=cKDTree(donor).query(u)
        assert len(set(j.tolist()))==3 and dist.max()<.17
        n=normal(donor[None])[0]
        assert normal(u[None])[0]@n>.99999 and np.max(abs((u-donor[j])@n))<.00001
        # Preserve all three texture corners of the finish, including the ridge station.
        q[i]=a.q[c,j]
        notes.append(dict(source=c,normal=n.round(5).tolist(),old=a.tri[c].round(6).tolist(),new=u.round(6).tolist()))
    assert (normal(p[:-1])*normal(a.tri[ids])).sum(1).min()>.999999
    assert not any(unsafe(q))
    return np.r_[trim,ids,493:496].tolist(),p,q,notes
def seats(a):
    # The former lamp screens were up to 76 mm proud of the dormer.
    # Bring each front to the original backlight rather than using another floating surface.
    facings=a.group(159,177,195,213,231,249,267,285)
    q=a.q[facings];t=a.tri[facings].copy()
    back=a.tri[354:366]
    for axis,old,side in [(1,-.5,-1),(1,13.3,1)]:
        b=back[normal(back)[:,axis]*side>.9999]
        val=b[:,:,axis].mean()
        assert abs(val-old-.076*side)<.00001
        mask=abs(t[:,:,axis]-old)<.0001
        assert mask.sum()==4*15
        t[:,:,axis][mask]=val
    assert (normal(t)*normal(a.tri[facings])).sum(1).min()>.999999
    return np.r_[facings,354:366].tolist(),t,q
