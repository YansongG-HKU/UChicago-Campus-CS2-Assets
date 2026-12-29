"""Restore Kent's missing post, hip-edge stone and underside wall returns without enlarging the atlas."""
from baseband import *
from visibility_street import exposure
from roof_atlas import samples
from guard8 import unsafe
from surface import topology
from planar_screen import check
def asmesh(t):return Mesh(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3))
def covered(c):
    return np.array([sh.get_coordinates(q)[:3]for q in sh.get_parts(sh.constrained_delaunay_triangles(c))])
def flat_foot(d,ix=None):
    g=ground(d)[0]
    if ix is not None:g=np.intersect1d(ix,g)
    return sh.set_precision(sh.union_all(sh.polygons(d.tri[g,:,:2]),grid_size=.0001),.0001).simplify(.00012)
def flat_faces(shell,top,sign=-1):
    a=covered(shell)
    t=np.dstack((a,np.full((len(a),3),top)))
    rev=normal(t)[:,2]*sign<0;t[rev]=t[rev,::-1]
    return t
def roof(a,id0):
    # Interpolate the three measured cross sections of the edge coping.
    # The inner low corner meets the far roof. The high peak and lateral extents are measured.
    t=a.tri[a.group(id0)];lo,hi=bounds(t);centre=(lo+hi)/2
    inside=lo[0] if centre[0]>0 else hi[0]
    outside=hi[0]if centre[0]>0 else lo[0]
    outer=t[t[:,:,0]==outside];outer=np.unique(outer,axis=0)
    assert len(outer)==3
    left,ridge,right=outer[np.argsort(outer[:,1])]
    assert abs(hi[2]-23.6794)<.001
    ring=[]
    for i,x in enumerate([left,ridge,right]):
        toe=x[1]+[.08,0,-.08][i];bottom=[15.7,23.5,15.7][i]-.002
        z=hi[2] if i==1 else outer[:,2].min()+.0994
        ring.append(np.array([[inside,toe,bottom],x,[centre[0],x[1],z]]))
    cells=[]
    def add(v,center):
        v=np.asarray(v)
        if (normal(v[None])[0]@(v.mean(0)-center))<0:v=v[::-1]
        cells.append(v)
    for i in (0,1):
        l,h=ring[i:i+2];c=(l+h).mean(0)*.5
        if not i:add(l,c)
        for j in range(3):
            k=(j+1)%3
            add([l[j],l[k],h[k]],c);add([h[k],h[j],l[j]],c)
        if i:add(h,c)
    t=np.array(cells)
    tp=topology(t.reshape(-1,3),np.arange(3*len(t)).reshape(-1,3))
    assert not any(tp.values()),tp
    # Primary stone swatch. Preserve the measured width of the end stone in the strip.
    stamp=np.array([[[.012,.516],[.23,.516],[.23,.735]],[[.23,.735],[.012,.735],[.012,.516]]])
    q=np.tile(stamp,(len(t)//2,1,1))
    return t,q,flat(t)
def run(root,out):
    k='Chicago/KentChemicalLaboratory'
    a,b=[asset(root,k,t)for t in (1,2)]
    hidden_ids=[20,21,22,23,24,25,33,34,36,37,46,47,48,49,50,51,61,62,63,64,65,66,67,68,69,107,108,109,110,111,112,113,114,115,142,143,144,209,210,211]
    dead=b.group(*hidden_ids)
    assert len(dead)==80
    # These specific panels are strictly inside the lower volume of another closed wing.
    blocks={}
    for id0 in [0,56,88,135,183,251]:
        t=b.tri[b.group(id0)]
        points=t[abs(t[:,:,2])<.0001][:,:2]
        blocks[id0]=sh.convex_hull(sh.multipoints(points))
    occluder={}
    for i in hidden_ids:
        u=b.tri[b.group(i)]
        possible=[n for n,h in zip([0,56,88,135,183,251],[15.70,15.70,15.70,21.20,11.80,10.40])if u[:,:,2].max()<h-.01 and sh.contains(blocks[n].buffer(-.01),sh.multipoints(u.reshape(-1,3)[:,:2]))]
        assert possible,i
        occluder[i]=possible
    buried=b.group(223)
    buried=buried[normal(b.tri[buried])[:,2]>.99]
    assert len(buried)==6
    z=b.tri[b.group(233)];inter=z[normal(z)[:,2]<-.99]
    assert abs(inter[:,:,2].mean()-20.05)<.001 and sh.contains(sh.union_all(sh.polygons(inter[:,:,:2])),sh.multipoints(b.tri[buried,:,:2].reshape(-1,2)))
    wall=np.array([19,45,276,302])
    assert np.max(abs(abs(b.tri[wall,:,0])-16.432))<1e-4
    retire=np.sort(np.r_[dead,buried,wall,[252,472]])
    keep=np.setdiff1d(np.arange(len(b.tri)),retire)
    # For ground-level views, close only at the local grade, never over a window or court.
    grade=flat_faces(sh.union_all(list(blocks.values())),0.)
    vis=asmesh(np.r_[b.tri,grade])
    front,back=exposure(vis,retire,n=8,num=48,drop=set(retire))
    assert not (front>0).any() and not (back>0).any(),[(i,x)for i,x in zip(retire,front)if x>0][:12]
    solid=a.group(0,3514,5594,8059,10649)
    floor=clip(flat_foot(a,solid),flat_foot(b))
    part=flat_faces(floor,0.)
    assert len(part)==70
    # Give the horizontal strip a continuous down-facing projection into the primary stone chart.
    uv=(part[:,:,:2]*[1,-1]-[-27.5,-20])*(.487/55)+[.004,.041]
    assert not unsafe(uv).any() and uv.min()>0 and uv.max()<.5
    post=a.group(10643)
    assert len(post)==12
    parts=[(part,uv,flat(part)),(a.tri[post],a.q[post],a.n[post]),roof(a,3382),roof(a,3449)]
    t,q,n=[np.concatenate(z)for z in zip(*parts)]
    labels=np.repeat(np.arange(len(parts)),[len(c[0]) for c in parts])
    trial=np.r_[b.tri[keep],t]
    assert len(trial)<=500
    connections=tags(trial,(.0005,))[0]
    for x in np.unique(connections[len(keep):]):assert trial[x==connections,:,2].min()<=.005
    test=check(asmesh(trial));assert test['same']['count']==0,test
    metrics=dict(parts=['undersides','post','west','east'],new_faces=list(map(lambda z:len(z[0]),parts)),retired=retire.tolist(),enclosed_by=occluder,
         buried_contacts=buried.tolist(),wing_wall=wall.tolist(),hidden_connector_side=[252,472],covered_upward_face_count=int((front==0).sum()),front=front.tolist(),back=back.tolist(),
         underside_add_m2=floor.area,contact_m2=flat_foot(a).area,overlap=test,stone_sample=samples(a,b,a.q[post],a.q[post]))
    metrics['export']=b.write(out/'edits',retire,t,q,n,labels)
    savej(out/'records'/(k+'.json'),metrics)
    print(k,metrics['export'],test,flush=True)
if __name__=='__main__':run(*map(P,sys.argv[1:]))
