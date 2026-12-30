"""All eleven sill runs, including both sides of the door, from the same local datum."""
from bk_level import *
def low_line(old,new,ref):
    data=[]
    F=frames(raw(ref,K,0))
    parts=[(old,0),(old,1),(old,2),(new,2)]
    scans=[(readmesh(d,K,l),texture_a(d,K,l))for d,l in parts]
    for i in range(2,13):
        a,_,_,w,o,R=F[i]
        n=int(np.ceil(w/.0067))
        x,y=np.meshgrid((np.arange(n)+.371)*w/n,(np.arange(51)+.611)*.185/51.)
        p=o+np.c_[x.ravel(),np.full(x.size,-.51),y.ravel()]@R.T
        direction=np.array([0.,0.,1.])
        stats=[]
        for j,(m,tex) in enumerate(scans):
            f,depth=opaque(m,tex,p,direction,15.)
            if j==0:
                base=f
                Z=depth
                continue
            mask=(base>=0)&(f>=0)
            delta=abs(depth[mask]-Z[mask])
            both=(depth<.88)&(Z<.88)
            contact=abs(depth[both]-Z[both])
            stats.append(dict(hits=int(mask.sum()),lost=int(((base>=0)&(f<0)).sum()),gained=int(((base<0)&(f>=0)).sum()),
                both_under_370mm=int(both.sum()),mean_low_mm=round(float(np.mean(contact))*1000.,5),
                max_low_mm=round(float(np.max(contact))*1000.,5),
                off_over_400mm=int((delta>.4).sum()),over_1m=int((delta>1.).sum()),
                first_change_m=round(float(delta.sum()),6),max_m=round(float(delta.max()),7)))
        data.append(dict(bay=i,count=len(p),middle=stats[0],previous=stats[1],trial=stats[2]))
    total={t:{s:sum(row[t][s]for row in data)for s in ['hits','lost','gained','both_under_370mm','off_over_400mm','over_1m','first_change_m']}for t in ('middle','previous','trial')}
    print('across',old.name,sum(row['count']for row in data),total,flush=True)
    for metric in ('off_over_400mm','over_1m','first_change_m'):
        assert total['trial'][metric]<total['previous'][metric]
    return dict(runs=data,totals=total)
