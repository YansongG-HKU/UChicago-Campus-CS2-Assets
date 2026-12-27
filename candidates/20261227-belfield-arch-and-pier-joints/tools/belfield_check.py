"""Regression for both Belfield towers. All elevations relative to the original FBX."""
from section_targets import *
from spandrel import voids
from guard8 import unsafe
from glass_metrics import measure
from alpha_sections import windows,low
import hashlib
K='Chicago/BelfieldHall'
def controls(m):
    footing=[];posts=[];tips=[];links=[]
    for s in [-1.,1.]:
        footing.append(exact(m,grid(s*np.linspace(29.704,40.296,125),np.linspace(-10.496,10.496,126),[-.016]),0.,2,1))
        footing.append(exact(m,grid(s*np.linspace(28.008,29.692,29),np.linspace(-9.145,-4.455,53),[-.016]),0.,2,1))
        links.append(exact(m,grid([s*27.94],np.linspace(-9.142,-4.458,55),np.linspace(.022,13.58,89)),s*28.,0,int(s)))
        for d in [-1.,1.]:
            for y in [-10.,-5.,0.,5.,10.]:
                if d<0. and y==-5.:continue
                u=35.+5.54*d
                p=grid([s*(u+d*.05)],y+np.linspace(-.189,.189,17),np.linspace(.028,13.261,73))
                # Copings and intersecting trim are allowed to project
                # beyond the pier. Check from two millimetres away.
                p[:,0]=s*(u+d*.002)
                posts.append(exact(m,p,s*u,0,-int(s*d)))
        for y in [-10.64,10.64]:
            x=s*35.
            p=m.p[np.linalg.norm(m.p[:,:2]-[x,y],axis=1)<.37]
            assert abs(p[:,2].max()-23.95)<.0001
            tips.append(float(p[:,2].max().round(5)))
    return dict(footing=footing,piers=posts,inner_projection=links,peaks_m=tips)
def spandrels(old,m,l):
    # A middle-tier coarse spandrel may also omit a chord next to a
    # complete intrados. Check it at the same positions as the near.
    if l==2:return {}
    r=voids(old.tri);assert len(r)==28
    count=0
    for q,ax,sign,i in r:
        p=np.array([[.2,.2,.6],[.34,.33,.33],[.2,.6,.2],[.6,.2,.2]])@q
        exact(m,p+np.eye(3)[ax]*.0004*sign,p[:,ax],ax,-sign)
        count+=len(p)
    assert len(voids(m.tri))==0
    return dict(common_openings=28,points=count,unfilled=0)
def report(old,new):
    a=old/'staged'/K;b=new/'staged'/K
    stable=[p for p in a.iterdir()if p.suffix=='.png' or p.name.endswith('_LOD2_Win.fbx')or p.name=='settings.json']
    assert len(stable)==12
    for f in stable:assert f.read_bytes()==(b/f.name).read_bytes()
    master=fbx(new,K,0,'_Win')[1]
    prior=fbx(old,K,0)[1]
    out=[]
    for l in range(3):
        m,r=audit(old,new,K,l)
        w=fbx(new,K,l,'_Win')[1]
        d=r['after']
        assert not d['exposed_plate_centers']and not d['disconnected_groups_above_grade']
        assert not any(d['topology'][k]for k in ['wrong_pair','repeated_triangles','collapsed_edges'])
        assert not any(d['fine_window'][k]for k in ['below_1mm','deep_20cm','missed_back'])
        assert len(w.t)==594 and np.array_equal(master.uv,w.uv)
        r['uv']={}
        for suffix,x in [('body',m),('_Win',w)]:
            u=fbx(old,K,l,suffix if suffix!='body'else '')[1]
            r['uv'][suffix]=dict(before_half_risk=int(unsafe(u.uv).sum()),after_half_risk=int(unsafe(x.uv).sum()),faces=len(x.t))
            assert not unsafe(x.uv).any()
            if suffix=='_Win':
                for key,t in [('full','f4'),('half','f2')]:
                    info=measure(x.uv.astype(t).astype('f8'))
                    assert not any(info[n]for n in ['zero','small','intersections'])
                    r['uv'][suffix][key]=info
        dist=w.tri-master.tri;norm=master.n[:,None,:]
        radial=np.sum(norm*dist,2,keepdims=True);tangent=np.linalg.norm(dist-radial*norm,axis=2)
        t=float(tangent.max())
        assert t<.0001 and abs(radial).max()<.2481
        r['pane_offsets_m']=dict(peak_in_plane=t,normal_range=[float(radial.min()),float(radial.max())])
        r['ground']=controls(m);r['patches']=spandrels(prior,m,l)
        if l==2:assert len(m.t)<=500
        print(l,len(m.t),d['fine_window'],flush=True)
        out.append(r)
    return dict(levels=out,unchanged={p.name:hashlib.sha256(p.read_bytes()).hexdigest()for p in sorted(stable)},
          old_low=low(old,K),new_low=low(new,K),old_visibility=windows(old,K,720),new_visibility=windows(new,K,720))
if __name__=='__main__':save(Path(sys.argv[3]),report(Path(sys.argv[1]),Path(sys.argv[2])))
