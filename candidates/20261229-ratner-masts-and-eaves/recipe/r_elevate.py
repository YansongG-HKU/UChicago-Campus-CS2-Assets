"""Trace Ratner details to the retained geometry in the independently reimported assembly."""
from geo import *
from surface import Asset
from building_parts import soup,box,planar,solid
from support_scan import clusters
from edge_class import impacts,edge_score,classify
from components import topology
from window_match import support
from planeaudit import test
K=key("RatnerAthletics")
GROUND=.04149
TOP=12.27875
SLOPE=1.5/(TOP-GROUND)
def incline(z):return 28.805+(z-GROUND)*SLOPE
def win(d,l):return Asset(d/'staged',d/'cache',K,'RatnerAthletics',l,'_Win')
def zero(t,info):
    lo=t[:,:,2]
    on=np.abs(lo-GROUND)<.0001
    foot=(lo<.095)&~on
    info['datum']=dict(wall_corners=int(on.sum()),mast_end_corners=int(foot.sum()),wall_vertices=len(np.unique(t[on],axis=0)),
        min_original=round(float(lo[on].min()),7),max_original=round(float(lo[on].max()),7))
    assert np.all(t[foot,0]<-14) and np.all(t[foot,0]>-17)
    t[on|foot,2]=0.
def hardware(a,t,info):
    ids=tags(t,(.001,))[0]
    main=soup(t[ids==ids[0]])
    legend=defaultdict(list)
    # Roll each standing seam down by half its original 55 mm air gap.
    # The 25 isolated runs and the 13 crossing other hardware must stay level.
    for i,s in a.groups.items():
        if len(s)!=288:continue
        p=t[s];lo,hi=bounds(p)
        if hi[0]-lo[0]<53.9 or hi[1]-lo[1]>.08:continue
        assert abs(hi[1]-lo[1]-.055)<.0001
        t[s,:,2]-=.02765
        legend['seam'].append([int(i),.02765])
    assert len(legend['seam'])==38
    for id0 in np.unique(ids):
        s=np.flatnonzero(ids==id0)
        p=t[s].copy();lo,hi=bounds(p);c=(lo+hi)*.5
        if lo[2]<.01:continue
        if len(s)in (20,12):
            if len(s)==20:
                kind='bolt';u=np.array([0.,0.,-1.])
            else:
                assert 6.60<lo[2]<7.57 and lo[0]>16,(int(id0),lo,hi)
                kind='radial';u=np.array([16.305,-5.,c[2]])-c;u=u/np.linalg.norm(u)
            # Extend the underside to the first visible support. Do not
            # change the externally facing surface of these fittings.
            project=p@u;back=abs(project-project.max())<.000025
            pts=p[back]
            f,z,_=main.cast(pts,np.broadcast_to(u,pts.shape))
            fit=float(z.min())
            assert .001<fit<.024,(int(id0),c,fit)
            dist=round(fit-.00012,6)
            p[back]+=u*dist
            t[s]=p
            legend[kind].append([int(id0),len(s),dist])
        elif len(s)==44:
            # Two mounts per door pull, seat against the existing _Win aperture.
            glass=29.27 if lo[0]<30. else 30.50
            assert abs(lo[0]-glass-.065)<.0001
            rear=np.abs(p[:,:,0]-lo[0])<.000015
            p[rear,0]=glass+.00014;t[s]=p
            legend['handle'].append([int(id0),len(s),glass])
        elif len(s)==60:
            # The original rail is outside the upper step by 200 mm.
            # Seat both uprights on the measured steps. Keep the handrail run.
            assert abs(abs(c[1]+5.)-3.8)<.0001 and abs(c[0]-30.955)<.0001
            p[:,:,1]+=.248*np.sign(-5.-c[1])
            upper=p[:,:,0]<31.
            p[:,:,0]+=.078
            for mask,z in [(upper,.40149),(~upper,.28149)]:
                toe=mask&(p[:,:,2]<.55)
                assert np.ptp(p[toe,2])<.0001
                p[toe,2]=z+.00014
            t[s]=p
            legend['rail'].append([int(id0),.248,.078])
        else:assert len(s)==288,(int(id0),len(s))
    print('seated', {k:len(v)for k,v in legend.items()},flush=True)
    info['hardware']=dict(legend)
def pane_ground(w):
    t=w.tri.copy();m=t[:,:,2]<.10
    assert np.max(abs(t[m,2]-GROUND))<.0001
    a=m&(t[:,:,0]>25)
    t[a,0]=incline(0.)
    t[m,2]=0.
    return t
def bounds_to(gear,idx):
    return np.r_[*bounds(gear[idx])]
def mast(a,t,l,info):
    poles=[]
    for g,s in a.groups.items():
        if len(s)not in [12,20]:continue
        p=t[s];lo,hi=bounds(p)
        if lo[2]>.01 or hi[2]<30.2:continue
        end=p[:,:,2]>30.
        height=30.56298 if hi[0]<-10.45 else 30.54663
        delta=height-hi[2]
        assert abs(delta)<.005,(int(g),hi,delta)
        p[end,2]+=delta
        poles.append([int(g),len(s),height,round(float(delta),7)])
        t[s]=p
    assert len(poles)==15
    info['masts']=poles
def reports(t,p,detail=True):
    b=soup(t);w=soup(p)
    q=clusters(t);both=clusters(np.vstack([t,p]))
    edge=classify(b,w);support0=support(w,b)
    print('touches',edge,'contacts',[k[0]['above']for k in [q,both]],flush=True)
    print('behind',support0,flush=True)
    print('detached',[(v['first'],v['faces'],v['lo'])for v in both[0]['largest'][:5]],flush=True)
    if detail:
        same=test(b)['same']
        print('same',same['count'],same['pairwise_m2'],same['pairs'][:2],flush=True)
        print(topology(b.p,b.t),flush=True)
    return dict(body=q,combined=both,edges=edge,backing=support0)
def original(d,l):
    a=asset(d,K,l);w=win(d,l);info={}
    t=a.tri.copy()
    zero(t,info);mast(a,t,l,info)
    if l==0:hardware(a,t,info)
    return a,w,t,pane_ground(w),info
if __name__=='__main__':
    d=P(sys.argv[1]);l=int(sys.argv[2])
    a,w,t,p,info=original(d,l)
    print(info['datum'])
    reports(t,p)
