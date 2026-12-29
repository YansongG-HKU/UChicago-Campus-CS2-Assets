"""By-layer culling in authored metre frames. No recentering or coordinate fitting."""
from layer_sweep import *
from full_layers import delta
def common(*a):
    return {k:[0.,0.,0.]for k in a}
GROUPS=dict(
 Woodlawn={'WoodlawnDining':[24.75,2.25,0.],'WoodlawnResidential':[-5.76,-13.23,0.]},
 Midway=common('MidwayStudios','TaftHouse'),
 Tower=common('HutchinsonCommons','MitchellTower','MandelHall','ReynoldsClubhouse'),
 Bond=common('BondChapel','SwiftHall','BondSwiftCloister'),
 RGG={'RGGWest':[-26.25,0.,0.],'RGGEast':[21.75,0.,0.]},
 Women=common('BeecherHall','GreenHall','KellyHall','FosterHall'),
 Hull=common('AnatomyBuilding','ZoologyBuilding','CulverHall','ErmanBiologyCenter'),
 Law={'LawClassroomAdministration':[12.25,26.75,0.],'DAngeloLawLibrary':[0.,0.,0.]})
def source(d,placements):
    lev=[];idx=j(d/'index.json')
    for l in range(3):
        parts=[]
        for k,move in placements.items():
            for tag in TAGS:
                a=readmesh(d,k,l,tag)
                if a is not None:
                    a.p=a.p+np.array(move)
                    # Only moves are allowed. No change in direction.
                    parts.append((k,tag,a,texture_a(d,key(k),l)if tag==''else None))
        lev.append(parts)
    return lev
def inspect(d,placements,N=464,az_n=12,elev=(1.,8.,28.,55.,84.),top=1296):
    lev=source(d,placements)
    meshes=[(m.p,m.t)for parts in lev for k,t,m,alpha in parts]
    records=[];issues=[defaultdict(Counter)for _ in lev]
    for el in (*elev,90.,-90.):
      S=top if abs(el)==90 else N
      for az in np.arange(az_n)*(360./az_n) if abs(el)!=90 else [0.]:
        ps,step,origin=project(meshes,az,el,S)
        q=axes(az,el)[:,2]
        grid=iter(ps)
        res=dict(az=float(az),elevation=float(el),pitch_m=float(step),layers=[])
        levels=[];fronts=[]
        for l,parts in enumerate(lev):
            shape=(S,S);allZ=np.full(shape,-np.inf);front=allZ.copy();body=allZ.copy()
            block=np.full(shape,-1,'i4');face=block.copy();bt=np.zeros(shape,bool)
            stats={};res['layers'].append(stats)
            for u,(k,t,a,alpha)in enumerate(parts):
                p=next(grid)
                z,i=cast(p,a,S,alpha)
                np.maximum(allZ,z,out=allZ)
                if t=='':np.maximum(body,z,out=body)
                side=(a.n@q)[i]
                visible=(i>=0)&(side<-1.e-5)
                if visible.any():
                    if t=='':
                        clear=visible&(z>=body)
                        block[clear]=u;face[clear]=i[clear];bt[clear]=True
                    f=cast(p,a,S,alpha,cull=1)[0]
                else:f=z
                np.maximum(front,f,out=front)
            # Discard any hit at the same depth as a forward face, within 20 microns.
            active=np.isfinite(body)
            unseen=active&(front<body-.00002)&bt
            if abs(el)!=90:
                pixels={}
                for u in np.unique(block[unseen]):
                    k,t,a,alpha=parts[u];sel=unseen&(block==u)
                    ids=face[sel]
                    for f,c in zip(*np.unique(ids,return_counts=True)):issues[l][k][int(f)]+=int(c)
                    pixels[k]=int(len(ids))
                stats.update(body_hits=int(active.sum()),back=int(unseen.sum()),over1m=int((unseen&(front<body-1.)).sum()),
                         through=int((unseen&~np.isfinite(front)).sum()),by_unit=pixels)
            else:
                stats.update(all_area_m2=round(float((allZ>-np.inf).sum()*step**2),6),body_area_m2=round(float(active.sum()*step**2),6))
                if el<0:
                    h=-body[active];stats.update(z_percentiles_m=np.percentile(h,[0,5,50,95,100]).round(5).tolist(),
                            above_6cm_m2=round(float((h>.06).sum()*step**2),6))
            levels.append(allZ);fronts.append(front)
        for f,n in enumerate(('nm','mf')):
            res[n]=dict(layers=delta(levels[f],levels[f+1],step),visible=delta(fronts[f],fronts[f+1],step))
        records.append(res)
    summary=[]
    for l in range(3):
        r={tag:sum(v['layers'][l][tag]for v in records[:-2])for tag in ['body_hits','back','over1m','through']}
        r['reverse_by_component']={k:[list(v) for v in m.most_common()]for k,m in issues[l].items()};summary.append(r)
    return dict(positions=placements,files={key(k):j(d/'index.json')[key(k)]['final']for k in placements},resolution=[N,top],summary=summary,views=records)
def main(d,out,groups):
    for name in groups:
        f=out/(name+'.json')
        if not f.is_file():
            x=inspect(d,GROUPS[name]);savej(f,x)
        else:x=j(f);assert x['files']=={key(k):j(d/'index.json')[key(k)]['final']for k in GROUPS[name]}
        print(name,[[r['back'],r['over1m'],r['through']]for r in x['summary']],
             [x['views'][a]['mf']['visible']['over_1m_m2']for a in [-2,-1]],
             [min(v[n]['visible']['iou']for v in x['views'][:-2])for n in ('nm','mf')],flush=True)
if __name__=='__main__':main(P(sys.argv[1]),P(sys.argv[2]),sys.argv[3:]or GROUPS)
