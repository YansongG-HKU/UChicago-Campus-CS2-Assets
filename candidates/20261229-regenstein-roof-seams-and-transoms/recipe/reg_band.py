"""Give the existing 12 mm projecting dark courses a real upper and lower reveal."""
from reg_fit import *
def edges(a):
    t=a.tri;z=t[:,:,2];n=normal(t)
    faces=[];uvs=[];count=0;pool=defaultdict(list)
    for i,I in a.groups.items():
        if len(I) not in (6,10) or abs(np.ptp(z[I])-.05)>.0001:continue
        f=I[a.q[I,:,1].min(1)>.7]
        assert len(f)==6
        normal0=np.rint(n[f][np.argmax(abs(n[f]).max(1))])
        assert abs(normal0).sum()==1
        offset=.0145*normal0
        count+=1
        for j in f:
            line=t[j]
            k=np.argmin(abs(np.roll(line,-1,axis=0)[:,2]-line[:,2]))
            b,c=line[[k,(k+1)%3]]
            assert abs(b[2]-c[2])<.00002
            new=np.array([c,b,b-offset,c-offset])[[[0,1,2],[0,2,3]]]
            assert np.min(abs(normal(new)[:,2]))>.9999
            pool[round(float(b[2]),4),bool(normal(new)[0,2]>0)].append(sh.Polygon([c[:2],b[:2],(b-offset)[:2],(c-offset)[:2]]))
    assert count==770
    for (z,up),rows in sorted(pool.items()):
        total=sh.union_all(rows,grid_size=.00001)
        for shape in sh.get_parts(total.simplify(.000085)):
            if shape.area<.0000004:continue
            new=tri(shape,z,up)
            v=new[:,:,:2]*[1.,1. if up else -1.]
            q=[.008,.758]+.232*(v-v.min((0,1)))/np.ptp(v,(0,1))
            faces.append(new);uvs.append(q)
    return np.vstack(faces),np.vstack(uvs)
