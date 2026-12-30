"""Remove only the parts of the bay lights and dormer sheets occluded by the built frame or roof volume."""
from club_lintel import K
from plane_clip import *
from section_views import angular
from layer_sweep import texture_a
def crop(d,l,out=None,expensive=True):
    m=limits(readmesh(d,K,l));w=readmesh(d,K,l,'_Win')
    a=windows(d,K,l)
    alpha=texture_a(d,K,l)
    pending,other=crossings(m,w)
    assert not other
    print(l,len(pending),flush=True)
    log=[];drop=[];append=[];uv=[];parts=[]
    for i in sorted(pending):
        idx=w.groups[i];n=w.n[i]
        t=a.tri[idx];q=a.q[idx]
        face,c,remove,info=project(m,t,q,n,limit=40.,grid=.00001)
        assert len(face)>0 and len(remove)>0
        assert (normal(face)@n).min()>.99999
        check=validate(m,t,remove,n,limit=40.)
        visible=angular(m,remove,n,alpha,density=10,num=28)if expensive else {}
        after=section(near_faces(m,t),face,n,.00010)
        passed=check['valid'] and not visible.get('escaped') and sign_ok(c) and after.length<.0001
        print(i,check['miss'],visible.get('escaped'),sign_ok(c),round(after.length,6),round(info['trim'],5),passed,flush=True)
        if visible.get('escaped'):print(visible,flush=True)
        if not passed:continue
        drop.extend(idx.tolist());append.extend(face);uv.extend(c);parts.extend([i]*len(face))
        log.append(dict(first=i,prior_section_m=pending[i],surface=info,angular=visible,normal=check,
            maximum_length_m=round(after.length,8),new_triangles=len(face)))
    new=np.vstack([np.delete(a.q,drop,axis=0),np.array(uv)])
    r=measure(new);s=measure(new.astype('f2').astype('f8'))
    print(l,len(new),r,s,sign_ok(new),flush=True)
    assert sign_ok(new) and not r['intersections'] and not s['intersections']
    if out:
        assert expensive and len(log)==len(pending)
        rec=a.write(out/'edits',drop,np.array(append),np.array(uv),flat(np.array(append)),sections=parts,eps=1.e-8)
        savej(out/'records'/K/('glass'+str(l)+'.json'),dict(level=l,fbx=rec,panels=log,single=r,half=s))
def panes(d,out=None):
 for l in [2,1,0]:crop(d,l,out)
if __name__=='__main__':panes(*map(P,sys.argv[1:]))
