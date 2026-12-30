from geo import *
from vertex_move import relocate,pierce
from support_scan import clusters
from window_match import support
K=key('HenryCrownFieldHouse')
def seat(root,out,l,mode=0):
    a=asset(root,K,l)
    n=not l
    w=readmesh(root,K,l,'_Win')
    p=a.p.copy()
    edits=defaultdict(list)
    def adjust(face,axis,x,to,label):
        vid=np.unique(a.t[face]);i=vid[np.abs(a.p[vid,axis]-x)<.00005]
        assert len(i),(label,face[0],x)
        assert np.allclose(p[i,axis],a.p[i,axis])
        p[i,axis]=to
        edits[label].append([int(min(face)),axis,round(float(x),6),round(float(to),6),len(i)])
    # Inset the central, submerged point at each end of each cap. This avoids a coincident
    # slice through the two gable end faces and closes the cap without cutting a slit.
    for g in ([62323,62378,62470,62562,62654]if n else [29479,29534,29578,29622,29666]):
        tri=a.group(g)
        v=np.unique(a.t[tri]);q=a.p[v];z=q[:,2].min()
        for s in (-1,1):
            x=q[:,0].min()if s<0 else q[:,0].max()
            sel=v[(abs(q[:,0]-x)<1e-4)&(abs(q[:,2]-z)<1e-4)]
            assert len(sel) and len(sel)<=6
            p[sel,0]-=s*.002
            edits['crest'].append([g,0,float(x),float(x-s*.002),len(sel)])
    # The low strips have a diamond section and project from the same planar masonry.
    for g,ids in a.groups.items():
        t=a.tri[ids];lo,hi=bounds(t)
        center=(lo+hi)/2;size=hi-lo
        if len(t)==12 and abs(size[2]-.15)<.0001 and (hi[2]<1.61 or 13.51<hi[2]<13.54):
            axis=int(size[1]<size[0]);s=np.sign(center[axis])
            x=min(abs(lo[axis]),abs(hi[axis]));outer=[56.11,25.17][axis]
            if abs(x-outer)<.0001:
                adjust(ids,axis,s*outer,s*(outer-.026),'low-course')
                v=np.unique(a.t[ids]);b=1-axis
                end=v[(abs(a.p[v,axis]-s*outer)<.00005)&(abs(abs(a.p[v,b])-[56.085,25.145][b])<.00005)]
                p[end,b]-=.002*np.sign(p[end,b])
        if len(t)==12 and .074<size[2]<.076 and abs(size[0]-7.6)<.0001 and lo[2]>20:
            s=np.sign(center[1])
            adjust(ids,1,s*1.3525,s*1.3495,'vent')
        if len(t)==12 and abs(size[1]-.03)<.0001 and hi[2]>14.42 and lo[2]<13 and abs(center[1])>25.41:
            s=np.sign(center[1]);adjust(ids,1,s*25.42,s*25.359,'corner')
        if len(t)==12 and abs(size[2]-.215)<.0001 and hi[2]<.26 and abs(size[0]-2.26)<.0001 and abs(center[1])>25.24:
            s=np.sign(center[1]);adjust(ids,1,s*25.19,s*25.144,'threshold')
        if len(t)==36 and 11.4<hi[2]<12.4 and lo[2]<.02 and max(abs(lo[0]),abs(hi[0]))>56.5:
            adjust(ids,2,lo[2],.598,'column-foot')
        if len(t)==12 and lo[2]<.003 and hi[2]<.61 and abs(size[0]-.5)<.0001 and abs(size[1]-7.2)<.0001:
            s=np.sign(center[0]);back=min(abs(lo[0]),abs(hi[0]))
            end=min(abs(lo[0]),abs(hi[0]))
            near={.2:56.855,.4:56.635,.6:56.085}[round(float(hi[2]),1)]
            # Three separate masonry courses meet on a common vertical end face.
            xcap=max(abs(lo[0]),abs(hi[0]))
            pidx=np.unique(a.t[ids])
            if near>56.086:
                target=np.where(abs(a.p[:,0]-s*near)<.000015)[0]
                target=target[np.abs(a.p[target,1]-center[1])<3.7]
                target=target[np.abs(a.p[target,2])<.601]
                assert len(target)
                near=abs(a.p[target[0],0])
            else:near=abs(a.p[np.argmin(abs(a.p[:,0]-s*56.085)),0])
            adjust(ids,0,s*back,s*near,'steps')
        if len(t)==36 and 11.4<hi[2]<12.4 and lo[2]<.02 and max(abs(lo[0]),abs(hi[0]))>56.5 and abs(abs(center[1])-18)>3.:
            # Outer piers stop short of the two springers. Keep the carved profile in place.
            s=np.sign(center[0])
            assert abs(abs(abs(center[1])-18)-3.3)<.001
            adjust(ids,2,hi[2],12.412,'portal')
    if mode:
        # Each door ring has twelve rear extrema and an opaque backing with a consistent normal.
        src=Mesh(a.p,a.t)
        for g,ids in a.groups.items():
            if len(ids)!=144:continue
            t=a.tri[ids];lo,hi=bounds(t);c=(lo+hi)*.5
            if abs(c[2]-1.45)>.0001 or abs(hi[2]-lo[2]-.273808)>.0001:continue
            axis=np.argmin(hi-lo);s=np.sign(c[axis]);f=np.eye(3)[axis]*s
            v=np.unique(a.t[ids]);q=a.p[v];z=q[(q@f)<(q@f).min()+.0001]
            ii,d,_=src.cast(z-.0002*f,np.tile(-f,(len(z),1)))
            assert len(z)==12 and np.all(ii>=0)and np.all(src.n[ii]@f>.99999)
            assert np.all(abs(d-.0823)<.000015)
            p[v]-=.083*f
            edits['ring'].append([int(g),int(axis),round(float(s),4),len(z),sorted(set(map(int,ii)))])
    gl=tags(a.tri,(.001,))[0]
    if mode:
        for g in np.unique(gl):
            idx=np.flatnonzero(gl==g)
            if len(idx)!=(444 if n else 228):continue
            t=a.tri[idx];lo,hi=bounds(t);center=(lo+hi)/2
            if lo[2]<.93:continue
            axis=int(abs(center[0])<55.)
            x=min(abs(lo[axis]),abs(hi[axis]))
            target=[56.085,25.145][axis]
            s=np.sign(center[axis])
            assert abs(x-target-(.020 if n else .010))<.0001
            adjust(idx,axis,x*s,(target-.001)*s,'window-bearings')
    print('measured',l,{q:len(z)for q,z in edits.items()},flush=True)
    old=Mesh(a.p,a.t);new=Mesh(p,a.t)
    after=[];before=[]
    for m,arr in ((old,before),(new,after)):
        arr.append(pierce(m.tri,w));arr.append(support(w,m));arr.append(clusters(m.tri))
        print(l,arr[0],arr[1],[(r['groups'],r['above'],r['high_big'])for r in arr[-1]],flush=True)
    details=relocate(a,p,out/'edits')
    savej(out/'records'/(K+f'-{l}.json'),dict(operations=dict(edits),before=before,after=after,**details))
    print(l,details,flush=True)
if __name__=='__main__':
    for l in (1,0):seat(P(sys.argv[1]),P(sys.argv[2]),l,int(sys.argv[3]))
