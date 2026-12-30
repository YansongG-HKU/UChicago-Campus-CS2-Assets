"""Independent cull-on isolated silhouettes of the original paired bars."""
from tower_reveal import *
from masked_views import texture_a,scale,cast
from ortho import axes
def bars_test(d,e,k):
    results=[]
    for num,start in enumerate(BARS[k]):
        pos=len(readmesh(e,k,2).t)-2*(len(BARS[k])-num)
        samples=[]
        old=readmesh(d,k,2)
        orig=old.tri[start:start+4];n=old.n[start]
        az0=np.rad2deg(np.arctan2(n[0],-n[1]))
        lo,hi=bounds(orig)
        inputs=[]
        for root,offset,count in [(d,start,4),(e,pos,2)]:
            mesh=readmesh(root,k,2)
            sel=slice(offset,offset+count)
            inputs.append((Mesh(mesh.p,mesh.t[sel],mesh.uv[sel]),texture_a(root,k,2)))
        assert np.max(abs(np.asarray(bounds(inputs[1][0].tri))-[lo,hi]))<.00003
        for da,el in [(0.,0.),(29.,3.),(-41.,13.),(53.,4.),(17.,-8.),(7.,1.1)]:
            az=az0+da;N=671;f=axes(az,el)
            states=[]
            for m,img in inputs:
                p=(m.p-(lo+hi)*.5)@f
                p[:,:2]=p[:,:2]*[420.,580./(hi[2]-lo[2])]+N*.5
                for level in [1,2,4,8]:
                    mask=cast(p,m,N,scale(img,level),cull=1)[1]
                    states.append(mask>=0)
            q=dict(az_deg=float(az),elevation_deg=el,scales=[])
            for r in range(4):
                a,b=states[r],states[r+4]
                assert a.any()
                q['scales'].append(dict(pixel_box=2**r,input=int(a.sum()),output=int(b.sum()),lost=int((a&~b).sum()),extra=int((b&~a).sum()),iou=round(float((a&b).sum()/(a|b).sum()),7)))
            samples.append(q)
        results.append(dict(source=start,after=pos,samples=samples))
    return results
if __name__=='__main__':
 for k in SHELL:
    for z in bars_test(P(sys.argv[1]),P(sys.argv[2]),k):
        print(k,z['source'],np.min([[l['iou']for l in row['scales']]for row in z['samples']],axis=0),flush=True)
