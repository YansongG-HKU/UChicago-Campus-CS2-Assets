"""Differentiate isolated layered detail, unseated closed components and areas connected to glass."""
from geo import *
from surface import topology
from support_scan import tags
def study(d,k,l):
 a=readmesh(d,k,l);w=readmesh(d,k,l,'_Win');g=readmesh(d,k,l,'_Gls')
 low=(a.tri[:,:,2].min(1)<max(.009,min(.015,a.p[:,2].min()+.01)))
 T=a.tri;labels=tags(T,(.001,))[0]
 if g:
    groups=tags(np.vstack([T,g.tri]),(.001,))[0][:len(T)]
    contact=set(groups[low])
 s=np.argsort(labels,kind='stable');cuts=np.r_[0,np.flatnonzero(np.diff(labels[s]))+1,len(s)]
 record=Counter();area=Counter();sizes=Counter();examples={}
 norm_area=defaultdict(set)
 for x,y in zip(cuts,cuts[1:]):
    idx=s[x:y];t=T[idx]
    if low[idx].any():continue
    n=a.n[idx]
    typ='other'
    if g and groups[idx[0]] in contact:typ='glass'
    elif (n@n[0]>.99998).all() and np.ptp(t@n[0])<.00003:typ='plane'
    elif y-x>=4:typ='assembly'
    record[typ]+=1
    area[typ]+=float(a.area[idx].sum())
    if typ=='assembly':
        sizes[str(len(t))]+=1
    if typ not in examples:examples[typ]=dict(i=int(idx[0]),n=len(idx),bounds=np.r_[*bounds(t)].round(4).tolist())
 return dict(above=sum(record.values()),kind=record,area=area,shapes=sizes,examples=examples)
def main(d,folder,pattern='.'):
 for k,info in sorted(j(d/'index.json').items()):
    if not re.search(pattern,k):continue
    f=folder/(k+'.json')
    if not f.exists():savej(f,dict(source=info['final'],rows=[study(d,k,l)for l in range(3)]))
    r=j(f)
    assert r['source']==info['final']
    print(k,*[v['kind'].get('assembly',0)for v in r['rows']],*[v['kind'].get('plane',0)for v in r['rows']],*[round(v['area'].get('assembly',0),2)for v in r['rows']],flush=True)
if __name__=='__main__':main(*map(P,sys.argv[1:3]),*sys.argv[3:])
