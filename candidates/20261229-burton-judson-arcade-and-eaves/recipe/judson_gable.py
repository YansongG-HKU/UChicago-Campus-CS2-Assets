"""Seat each original three-sided dormer at the actual main roof plane."""
from judson_tower import crown,heel
from judson_ends import *
from edge_class import impacts,edge_score
from surface import Asset
def join(d):
    m=readmesh(d,K,2);G=group(m)
    a=asset(d,K,2);w=readmesh(d,K,2,'_Win');u=group(w)
    groups={};moves={}
    for i,ix in w.groups.items():
        t=w.tri[ix];lo,hi=bounds(t)
        if lo[2]<13.51 or hi[2]>18. or len(ix)!=2:continue
        n=w.n[i]
        f,h,_=m.cast(((lo+hi)*.5)[None],-n[None])
        id0=int(G[f[0]])
        assert len(a.groups[id0])==3 and abs(h[0]-.018)<.00005
        q=a.tri[a.groups[id0]]
        axis=int(abs(n).argmax());z=1-axis
        x=q[0,0,axis]
        roof={-48.38:89,48.38:92,-37.02:89,37.02:92,24.62:68,36.38:68,-14.33:105,-18.33:114}[round(float(x),2)]
        main=a.tri[a.groups[roof]];L,H=bounds(main)
        y0=H[axis]if n[axis]>0 else L[axis]
        bottom=round(float(L[2]+.22),2);ridge=(L[axis]+H[axis])*.5
        assert abs(y0-x)<.081 and q[0,:,2].min()>=bottom and q[0,:,2].min()<=bottom+.136
        # A symmetric ridge to the true intersection, as on both high-detail ranges.
        tips=q[0].copy();assert np.argmax(tips[:,2])==1
        tips[:,axis]=y0;tips[[0,2],2]=bottom
        peak=tips[1].copy()
        peak[axis]=y0+(ridge-y0)*(peak[2]-bottom)/(H[2]-bottom)
        dtri=np.stack([tips,[peak,tips[1],tips[0]],[tips[2],tips[1],peak]])
        n0=normal(dtri)
        assert n0[0]@n>.99999 and (n0[1:,2]>.1).all(),(i,axis,q,dtri,n0)
        delta=np.zeros(3);delta[axis]=y0-x
        moves[int(i)]=delta
        groups[id0]=dtri
    assert len(groups)==len(moves)==32
    return groups,moves
def replacement(d):
    t,items=draft(d)
    groups,moves=join(d)
    a=asset(d,K,2)
    for g,new in groups.items():
        for src,replace in zip(a.tri[a.groups[g]],new):
            f=np.where((t==src).all((1,2)))[0];assert len(f)==1
            t[f]=replace
    t=heel(d,crown(d,t))
    # A side gable and the roof slope inherited slightly different axis rotations.
    # Restore their shared millimetre stations, respecting the measured arch offsets.
    r=t.round(3)
    return np.where(abs(r-t)<.00002,r,t),moves
if __name__=='__main__':
 d=P(sys.argv[1]);t,moves=replacement(d)
 from seat_report import check_sides
 b=soup(t)
 print(check_sides(b,584,18,(.21,1.,8.,28.,55.,84.)))
 diagnose(d,t)
class JudsonStone(Masonry):
    density=dict(Masonry.density,tower=2.82,roof=1.09,walls=1.34,under=.40,foot=.32)
    reach=dict(Masonry.reach,tower=(.34,.9,.23))
def build(d,out,grid=4):
    t,moves=replacement(d)
    assert len(t)<=500 and not test(soup(t))['same']['count']
    assert not loose(soup(t))[1]
    parts=divide(t)
    wall=parts['walls']
    turret=(wall[:,:,2].max(1)>28.)&(wall[:,:,0].max(1)<-29.)&(wall[:,:,1].min(1)>24.)
    assert turret.any()
    parts['walls']=wall[~turret];parts['tower']=wall[turret]
    store(out,K,parts);sharp(out,K)
    size=1024
    assert Image.open(texture(d,K,2)).width==512
    savej(out/'records'/K/'roof.json',dict(shifts_m={int(i):v.round(8).tolist()for i,v in moves.items()},
        after=len(t),dormers=len(moves),target_side=size))
    JudsonStone(d,out/'geo',out,K,size,6).apply(grid)
