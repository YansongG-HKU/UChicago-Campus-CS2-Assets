from mesh_choice import *
from review import j
from arch_fit import mass_by_windows
from rays import Mesh,vector
from collections import Counter
def clean(R,k,b,keep_back=False):
    cache=R/'cache'
    s=load_meshes(cache,k,b,2)
    raw=s['']
    rem=j(Path('narrow')/(k+'.json'))['discarded']
    mask=np.full(len(raw[1]),True)
    if not keep_back:mask[rem]=False
    return s,prepare(*subset(*raw,mask))
def test(r,k,b):
 s,m=clean(r,k,b)
 win=Mesh(*s['_Win']) if '_Win' in s else None
 z=mass_by_windows(m,win)
 p,t=m;groups=components(p,t,1e-4)
 sizes=Counter([len(g) for g in groups])
 power=contribution(m)
 nf=sum(len(f) for f in groups if np.sum(z[f])>.001)
 active=(z>.000001)
 seen=(power>.03)
 flag=topology(*m)
 print(k.split('/')[1],len(s[''][1]),len(t),len(groups),sorted(sizes.elements(),reverse=True)[:3],sizes.most_common(2),nf,int(active.sum()),seen.sum(),int((seen|active).sum()),list(flag.values())[:3],flush=True)
if __name__=='__main__':
 R=Path('locked')
 for k,b in j(R/'index.json').items():
    if re.search(sys.argv[1],k):test(R,k,b)
