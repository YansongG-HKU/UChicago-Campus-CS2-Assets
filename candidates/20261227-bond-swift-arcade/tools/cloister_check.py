"""Assembly coordinates from the original BondSwiftEnsemble local metre frame.
Survey accuracy, terrain, and game collision cannot be inferred from these casts.
"""
from section_targets import *
from masked_lod import visible,group
from window_match import views,support
from plate_rays import inspect
from rays import Mesh
from cloister_detail import X,Y,CLO,SW,BC
from collections import Counter
import itertools
def rows(m,k):
    # Check the open central bay and all eight traceried bays by opacity.
    body,mask=m
    void=grid([X+5.2],np.linspace(Y-.98,Y+.98,83),np.linspace(.254,3.095,97))
    empty=visible(body,void,np.array([-1.,0.,0.]),mask)
    sides=[]
    for s in (-1,1):
        p=grid([X+s*5.2],np.linspace(-1.122,1.122,132),np.linspace(.904,4.413,207))
        P=np.concatenate([p+[0,Y+3.048*j,0] for j in (-2,-1,1,2)])
        D=visible(body,P,np.array([-s,0.,0.]),mask)
        sides.append(D<2.05)
    v=np.concatenate(sides)
    return dict(crossing_rays=len(empty),clear_to_opposite_side=int((empty>10.24).sum()),
        tracery_rays=len(v),solid=int(v.sum())),v
def compare(v,w):
    return dict(mismatch=int(np.sum(v!=w)),solid_iou=round(float(np.sum(v&w)/np.sum(v|w)),6))
def seam_plane(m,n):
    # Restrict same-facing comparisons to the actual ends. The source and
    # target meshes remain separate complete assets for all line-of-sight checks.
    v=m.tri;t=n.tri
    lo=v.min((0,1))-.015;hi=v.max((0,1))+.015
    M=t[(t.min(1)<=hi).all(1)&(t.max(1)>=lo).all(1)]
    T=np.concatenate([v,M]);q=Mesh(T.reshape(-1,3),np.arange(T.size//3).reshape(-1,3))
    _,(pos,i,j,area,h)=inspect(q)
    different=(i<len(v))^(j<len(v))
    sel=np.flatnonzero(different&(h>0))
    if len(sel):
        c=pos[sel];N=q.n[i[sel]]
        # Verify exposure on the full original pair too.
        from rays import unit
        x=unit(np.cross(N,np.eye(3)[np.argmin(abs(N),axis=1)]));y=np.cross(N,x)
        ok=np.zeros(len(c),bool)
        for u,w in [(0,0),(.78,0),(-.78,0),(0,.78),(0,-.78),(1.4,1.4),(-1.4,1.4),(-1.4,-1.4),(1.4,-1.4)]:
            a=unit(N+u*x+w*y)
            ok|=(m.cast(c+.00075*N,a)[0]<0)&(n.cast(c+.00075*N,a)[0]<0)&(a[:,2]>=-.0002)&(c[:,2]>=-.05)
        sel=sel[ok]
    return dict(projected_pairs=int(different.sum()),centres_open=int(len(sel)),exposed_m2=round(float(area[sel].sum()),6),
       sample=pos[sel[:2]].round(4).tolist())
def interface(clo,end,k):
    south=k==BC
    # The west 2.01 m of the north end runs outside the Swift facade.
    # Check the actual shared width. Neither the exposed strip, a porch nor
    # an internal circulation passage is inferred to have another wall.
    span=np.linspace(-21.81 if south else -20.13,-15.585,293)
    sign=-1 if south else 1
    samples={}
    for label,heights in [('base',[.022,.093,.18]),('roof',[4.781,4.852,4.94,5.019])]:
        p=grid(span,[0],heights)
        p[:,1]=(-9.6 if south else 8.6)
        i,a=cast(clo,p,1,-sign)
        p[:,1]=(-6.52 if south else 2.75)
        g,b=cast(end,p,1,sign)
        shared=(i>=0)&(g>=0)
        depth=(a-b)*sign
        fail=shared&(depth<-.00008)
        samples[label]=dict(samples=len(a),unpaired=int((~shared).sum()),separated=int(fail.sum()),
            overlap_p0_p50_p100_m=np.percentile(depth[shared],[0,50,100]).round(6).tolist(),
            worst_gap_m=round(max(0.,float(-np.min(depth[shared]))),6))
    return dict(**samples,interasset=seam_plane(clo,end))
def test_steps(m,k):
    if k==SW:
        p=grid(np.linspace(-1.414,3.414,97),np.arange(5),np.linspace(.027,.185,7))
        z=.20+p[:,1]*.10
        p[:,1]=21.005-p[:,1]*.225-p[:,2]
    else:
        p=grid(np.arange(4),np.linspace(-15.92,-12.29,91),np.linspace(.02,.277,8))
        z=.24+p[:,0]*.12
        p[:,0]=8.605-p[:,0]*.30-p[:,2]
    p[:,2]=z+.104
    return exact(m,p,z)
def shaft(m):
    caps=[]
    for x,y in [(-15.995,10.205),(18.005,10.205),(18.005,-9.795),(17.005,-.295)]:
        p=grid(x+np.linspace(-.56,.56,25),y+np.linspace(-.41,.41,19),[27.])
        caps.append(exact(m,p,23.46))
    return caps
def joined(keys):
    return {k:[dict(cloister=l,adjacent=h,**interface(keys[CLO][l],keys[k][h],k)) for l,h in itertools.product(range(3),repeat=2)]for k in (BC,SW)}
def check(prev,root):
    result={};v=[];initial={};now={}
    for k in [BC,CLO,SW]:
        mlist=[];old=[];auditrows=[];t=[]
        for l in (0,1,2):
            m,r=audit(prev,root,k,l,body=k==SW)
            q=r['after']
            assert q['disconnected_groups_above_grade']==0
            assert q['exposed_pairs_m2']<.0001
            assert l<2 or len(m.t)<=500
            if k!=CLO:r['entry_treads']=test_steps(m,k)
            if k==SW:
                w=fbx(root,k,l,'_Win')[1]
                t.append((m,w));r['chimney_caps']=shaft(m)
                assert not (q['fine_window']['missed_back'] or q['fine_window']['below_1mm'] or q['fine_window']['deep_20cm'])
                assert np.array_equal(w.uv,t[0][1].uv) and np.array_equal(w.tri,t[0][1].tri)
            if k==CLO:
                r['openings'],mask=rows(group(root,CLO,l),l)
                assert r['openings']['crossing_rays']==r['openings']['clear_to_opposite_side']
                v.append(mask)
                p=grid(np.linspace(X-3.05,X+3.05,79),np.linspace(Y-7.4,Y+7.4,145),[1.6])
                r['deck']=exact(m,p,.2)
                i,h=cast(m,p,2,1)
                r['first_overhead_m']=dict(below_slab=int(np.sum(h<4.7599)),p0_p50_p100=np.percentile(h,[0,50,100]).round(6).tolist())
                assert ((i>=0)&(h>3.14)&(h<4.761)).all()
                p[:,2]=5.12
                r['roof_surface']=exact(m,p,5.04)
            print(k,l,q['triangles'],q['disconnected_groups_above_grade'],q['exposed_pairs_m2'],r.get('openings',''),flush=True)
            mlist.append(m);old.append(fbx(prev,k,l)[1]);auditrows.append(r)
        initial[k]=old;now[k]=mlist
        result[k]=dict(levels=auditrows)
        if k==SW:
            result[k].update(visible_before=views([(b,fbx(prev,SW,l,'_Win')[1])for l,b in enumerate(old)],512),
                visible_after=views(t,512))
        if k==CLO:
            result[k]['screen_compare']=dict(mid_vs_old_far=compare(v[1],rows(group(prev,CLO,2),2)[1]),
              near_vs_mid=compare(v[0],v[1]),mid_vs_final_far=compare(v[1],v[2]))
    seams={}
    for label,asset in [('prior',initial),('candidate',now)]:
        seams[label]=joined(asset)
        for k,z in seams[label].items():
            print(label,k,*[sum(r[tag][name]for r in z)for tag in ['base','roof']for name in ['samples','unpaired','separated']],sum(r['interasset']['centres_open']for r in z),flush=True)
    return dict(scope='Local XYZ metres, positive Y to Swift. 293 shared lateral stations, 3 low + 4 roof cuts. Signed depth describes axial engagement only, not a watertight connection. Window shader and collision not emulated.',items=result,seams=seams)
if __name__=='__main__':save(Path(sys.argv[3]),check(*map(Path,sys.argv[1:3])))
