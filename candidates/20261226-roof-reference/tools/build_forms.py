"""Targeted geometry work. All component selectors are for the signed portable FBX readbacks."""
import json,sys,re
from pathlib import Path
import numpy as np
from surface import Asset,normal,topology
from transfer import transfer

def unit_condition(a):
    pts=a.reshape(-1,3)
    checked=topology(pts,np.arange(len(pts)).reshape(-1,3),1e-5)
    assert not any(checked.values()),checked
    return checked

def college(near,mid,far,out):
    # Six-triangle spire above the triangular gable identified in the previous facade study.
    result={}
    reference=[]
    for obj,ids,peak in ((near,[66,1431,2657,4070,5296],50654),(mid,[36,85,137,186,238],35724)):
        spike=obj.group(peak)
        start=obj.tri[spike].min((0,1));end=obj.tri[spike].max((0,1))
        assert len(spike)==6 and np.allclose(start,[-1,-19.05,29.8],atol=.001) and np.allclose(end,[1,-17.05,36.30],atol=.001)
        cut=[spike]
        forms=[]
        for id in ids:
            g=obj.group(id)
            assert len(g)==22
            xyz=obj.tri[g]
            levels=np.unique(xyz[:,:,2].round(3))
            assert len(levels)==3 and abs(levels[2]-levels[1]-.15)<.001
            # Two buried horizontal triangles at the base of each roof's cap.
            inner=np.all(abs(xyz[:,:,2]-levels[1])<.001,axis=1)
            assert inner.sum()==2 and (abs(normal(xyz[inner])[:,2])>.99).all()
            unit_condition(xyz[~inner])
            cut.append(g[inner])
            forms.append(xyz)
        result[obj.name]=obj.write(out,np.concatenate(cut),[],[],np.zeros((0,3,3)))
        if not reference:reference=forms
        else:
            for x,y in zip(reference,forms):
                assert np.allclose(np.unique(x.reshape(-1,3).round(3),axis=0),np.unique(y.reshape(-1,3).round(3),axis=0))
    # Retain the six individual face charts from each box. Slope the four side faces
    # to the smaller upper rectangle and retain the same perimeter junction to the walls.
    displaced=[];maps=[];sections=[]
    remove=[far.group(164)]
    assert len(remove[0])==6 and abs(far.tri[remove[0],:,2].max()-36.30)<.001
    for j,(id,t) in enumerate(zip([12,24,36,48,60],reference)):
        g=far.group(id)
        assert len(g)==12
        raw=far.tri[g]
        u=raw.copy()
        upper=raw[:,:,2]>raw[:,:,2].mean()
        for top in (False,True):
            z=t[:,:,2].max() if top else t[:,:,2].min()
            ref=t[abs(t[:,:,2]-z)<.001]
            lo=ref.min(0);hi=ref.max(0)
            assert np.ptp(ref,axis=0)[:2].min()>10
            cen=raw.mean((0,1))[:2]
            u[:,:,:2][upper==top]=np.where(raw[:,:,:2][upper==top]<cen,lo[:2],hi[:2])
            # Tuck the underside 15 mm into the wall to preclude a coincident deck.
            u[:,:,2][upper==top]=z if top else raw[:,:,2].min()-.015
        unit_condition(u)
        remove.append(g);displaced.extend(u);maps.extend(far.q[g]);sections.extend([j]*len(g))
    result[far.name]=far.write(out,np.concatenate(remove),displaced,maps,sections=sections)
    assert not any(result[far.name]['after_topology'].values())
    return result

def irvine(near,mid,far,out):
    groups=[];parts=[];sections=[]
    for j,id in enumerate([23,28,33,38]):
        g=mid.group(id)
        t=mid.tri[g].copy()
        assert len(g)==6 and np.allclose(np.ptp(t.reshape(-1,3),axis=0),[12.8,12.8,5.],atol=.001)
        assert np.allclose([t[:,:,2].min(),t[:,:,2].max()],[12.,17.],atol=.001)
        for v in t.reshape(-1,3):
            assert np.min(np.linalg.norm(near.p-v,axis=1))<1e-4
        # The main deck owns z=12. Drop the hidden pyramid bottoms 15 mm below it.
        t[:,:,2][t[:,:,2]<12.01]=11.985
        unit_condition(t)
        upper=normal(t)[:,2]>0
        assert upper.sum()==4
        groups.extend([mid.q[g[upper]],mid.q[g[~upper]]])
        parts.extend([t[upper],t[~upper]])
        sections.extend([j]*6)
    remap,tex=transfer(mid,far,groups,out,128)
    res=far.write(out,[],np.concatenate(parts),np.concatenate(remap),sections=sections)
    assert res['after_topology']==res['before_topology']
    return {far.name:res,'atlas':tex}

from loft import low
BUILDERS={"Columbia/LowMemorialLibrary":low,'Penn/CollegeHall':college,'Penn/IrvineAuditorium':irvine}
def execute(src,cache,index,out,evidence,pattern):
    rows=json.loads(index.read_text())
    for k,func in BUILDERS.items():
        if not re.search(pattern,k):continue
        print('START',k,flush=True)
        a,b,c=[Asset(src,cache,k,rows[k]['base'],i) for i in range(3)]
        result=func(a,b,c,out)
        p=evidence/(k+'.json')
        p.parent.mkdir(parents=True,exist_ok=True)
        p.write_text(json.dumps(result,indent=1)+'\n')
        print('DONE',k,[(n,r['before'],r['after']) for n,r in result.items() if n.endswith('.fbx')],flush=True)
if __name__=='__main__':execute(*map(Path,sys.argv[1:6]),sys.argv[6])
