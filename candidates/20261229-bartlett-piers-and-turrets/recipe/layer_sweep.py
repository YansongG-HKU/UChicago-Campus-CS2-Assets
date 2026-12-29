"""Orthographic front and back intersection. The transparent shell is accounted for separately."""
from geo import *
from full_layers import TAGS,cast,texture_a
from ortho import axes
def sweep(d,k,l=2,N=448,m=12,angles=(1.,8.,28.,55.,84.)):
    a=readmesh(d,k,l)
    comps=[(t,b)for t in TAGS[1:] if (b:=readmesh(d,k,l,t))is not None]
    alpha=texture_a(d,k,l)
    geoms=[(b.p,b.t)for t,b in [('',a)]+comps]
    rows=[];faces=Counter();reverse=Counter()
    for el in angles:
      for az in np.arange(m)*(360./m):
        ps,step,o=project(geoms,az,el,N)
        q=axes(az,el)[:,2]
        z,i=cast(ps[0],a,N,alpha)
        hit=i>=0
        back=hit&((a.n@q)[i]<-1.e-5)
        stats=dict(az_deg=float(az),el_deg=float(el),rays=int(hit.sum()),raw=int(back.sum()),step_m=float(step))
        rows.append(stats)
        if not back.any():continue
        h,jj=cast(ps[0],a,N,alpha,cull=1)
        diff=z[back]-h[back];front=h[back]
        bins=np.zeros(len(diff),'i4')
        for u,((tag,b),p)in enumerate(zip(comps,ps[1:]),1):
            x,j=cast(p,b,N,None,cull=1)
            x=x[back]
            bins[x>front]=u;front=np.maximum(front,x)
        uncovered=front<z[back]-.00002
        void=~np.isfinite(front);deep=front<z[back]-1.
        gaps=front<z[back]-.1
        stats.update(body_ties=int((diff<=.00002).sum()),visible=int(uncovered.sum()),through=int(void.sum()),over_100mm=int(gaps.sum()),over_1m=int(deep.sum()),
                     masked={t:int(((bins==n)&~uncovered&(diff>.00002)).sum())for n,(t,b)in enumerate(comps,1)})
        for f,c in zip(*np.unique(i[back][uncovered],return_counts=True)):faces[int(f)]+=int(c)
        for f,c in zip(*np.unique(i[back][void],return_counts=True)):reverse[int(f)]+=int(c)
    cols=('rays','raw','body_ties','visible','over_100mm','over_1m','through')
    summary={x:sum(r.get(x,0)for r in rows)for x in cols}
    layers={t:sum(r.get('masked',{}).get(t,0) for r in rows)for t,_ in comps}
    assert summary['raw']==summary['visible']+summary['body_ties']+sum(layers.values()),k
    return dict(summary=summary,layer_fronts=layers,resolution=N,geometry=k,level=l,base_alpha=alpha is not None,visible_faces=faces.most_common(),through_faces=reverse.most_common(),views=rows)
if __name__=='__main__':
 d,out,pattern,levels=sys.argv[1:5];d=P(d);out=P(out);idx=j(d/'index.json')
 for k in sorted(idx):
    if not re.search(pattern,k):continue
    for l in map(int,levels):
        p=out/k/(str(l)+'.json')
        if not p.is_file():
            x=sweep(d,k,l)
            x['files']=idx[k]['final'];savej(p,x)
        else:
            x=j(p)
            assert x['files']==idx[k]['final']
        print(k,l,*x['summary'].values(),*x['layer_fronts'].values(),flush=True)
