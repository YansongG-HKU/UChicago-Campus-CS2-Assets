from pathlib import Path as P
import sys
if not __debug__:raise SystemExit('enable assertions')
root,tools=[P(x).resolve()for x in sys.argv[1:3]]
pkg=P(__file__).resolve().parent
sys.path[:0]=list(map(str,[root/'analysis-native',pkg/'recipe',pkg,tools,tools/'tools']))
from geo import *
from uv_match import canonical
from edge_class import classify
from visibility_street import exposure
from soc_lip import lip
from window_match import support
from social_panes import K
from rays import blend3
def probe(b,u,v,start,target,up=False):
    x,y=np.meshgrid(np.array(u),np.array(v))
    q=np.c_[x.ravel(),y.ravel(),np.full(x.size,start)]
    d=np.broadcast_to([0.,0.,1 if up else -1.],q.shape)
    i,h,_=b.cast(q,d)
    delta=abs(h-abs(start-target))
    return dict(n=len(h),missing=int((i<0).sum()),wrong=int((delta>.0005).sum()),
        max_error_on_hits_m=round(float(delta[i>=0].max(initial=0.)),7))
def pane(d,l,y0):
    win=readmesh(d,K,l,'_Win')
    x,z=np.meshgrid(3.775+(np.arange(425)+.51)*.01,11.60+(np.arange(305)+.41)*.01)
    # Test the notch and the whole retained pane. Offset the raster samples from cuts.
    cut=(x.ravel()<4.04)&(z.ravel()<12.50)
    q=np.c_[x.ravel(),np.full(x.size,y0+.004),z.ravel()]
    n=np.broadcast_to([0.,-1.,0.],q.shape)
    i,h,b=win.cast(q,n);hit=(h<.006)&(i>=0)
    uv=blend3(win.uv[i],b)
    wp=readmesh(d,K,0,'_Win')
    a=readmesh(d,K,l)
    origin=q[cut]+.004*n[cut]
    seen=[]
    for v in np.r_[np.eye(3),-np.eye(3)]:
        g,t,r=a.cast(origin,np.broadcast_to(v,origin.shape))
        seen.append([int((g<0).sum()),int((a.n[g]@v<=0).sum())])
    data=dict(n=len(h),inside_wall=int(cut.sum()),inside_wall_with_pane=int((cut&hit).sum()),missing_visible_area=int((~cut&~hit).sum()),
        outward_probes=seen,uv_equal=canonical(win.uv)==canonical(wp.uv),edge=classify(a,win),backing=support(win,a))
    return data,uv[~cut]
def inspect(d):
    out=[];U=[]
    for l,y in enumerate((7.17,7.17,7.095)):
        b=readmesh(d,K,l);u,v=pane(d,l,y)
        U.append(v)
        ceiling=probe(b,np.linspace(4.041,9.759,288),np.linspace(7.276,11.672,210),12.502,12.5)
        jamb=probe(b,np.r_[np.linspace(4.041,4.099,39),np.linspace(9.701,9.759,39)],np.linspace(7.276,11.674,214),4.147,4.15,True)
        crown=probe(b,np.linspace(20.202,21.798,99),np.linspace(3.227,4.923,103),32.,31.)
        doors=probe(b,np.linspace(4.051,9.749,249),np.linspace(7.078,12.473,233),.181,.18)
        row=dict(aperture=u,entry_top=ceiling,pier_return=jamb,stack=crown,landing=doors)
        print(d.name,l,u['inside_wall_with_pane'],u['missing_visible_area'],u['outward_probes'],u['uv_equal'],[t['wrong']for t in (ceiling,jamb,crown,doors)],flush=True)
        out.append(row)
    return out,U
def check(d0,d1):
    before,u=inspect(d0);after,v=inspect(d1)
    for l,(left,right) in enumerate(zip(u,v)):
        row=after[l]
        row['aperture']['max_uv_delta']=round(float(abs(left-right).max()),9)
        assert abs(left-right).max()<2.e-6
        for name in ('entry_top','pier_return','stack'):assert not row[name]['wrong'],(l,name)
        r=row['aperture']
        assert not r['inside_wall_with_pane'] and not r['missing_visible_area'] and r['uv_equal']
        assert not r['edge']['interior'] and not r['backing']['no_match_m2']
        for item in r['outward_probes']:assert not item[0]
        if l<=1:
            b=readmesh(d0,K,l);ix=lip(asset(d0,K,l))
            f,x=exposure(b,ix,n=28,num=96,drop=set(ix.tolist()))
            assert not np.any(f+x)
            row['cornice_inside']=dict(old_faces=ix.tolist(),front=f.tolist(),back=x.tolist())
    return dict(before=before,after=after)
if __name__=='__main__':
    a=check(root/'before',root/'after')
    if (pkg/'portal.json').is_file():assert j(pkg/'portal.json')==a
    else:savej(root/'portal.json',a)
