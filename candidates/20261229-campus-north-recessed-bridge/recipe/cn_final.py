"""Verify the C17 junction, conserved elevations, both faces of the bridge and all parallax charts."""
from distance_proof import *
from cn_cameras import interval
from cn_shell import K,sides,raw,parts
from cn_seam import check_seam
from cn_visibility import a_trim
from cross_ledger import scan
from actual_foot import alpha_grade
from exact_grade import shape
from rock_survey import xy,shoot,vertical
from reg_pixel import face_check
from reg_witness import windows
from visibility import Wgrid
import shapely as sh
def roof(m,g):
    w=Wgrid(18);t=g.tri
    p=(w@t).reshape(-1,3);z=p[:,2].round(3)
    f,h,_=m.cast(p,np.broadcast_to([0.,0.,-1.],p.shape))
    result=[]
    for a in sorted(np.unique(z)):
        s=z==a;u=h[s]
        result.append(dict(level=float(a),n=int(s.sum()),miss=int((f[s]<0).sum()),wrong=int((m.n[f[s],2]<.001).sum()),
          p0_p50_p100_mm=np.round(1000*np.percentile(u,[0,50,100]),5).tolist()))
    return result
def bridge(m,w,ot):
    o,R=ot
    def cap(a,b,clear=False):
        p=xy(-8.69,8.71,-2.082,2.082,z=a,n=377,m=97)
        if clear:p=p[p[:,0]>-8.34]  # beyond the projecting fin
        p=p@R.T+o
        return shoot(m,p,[0.,0.,b],cut=([4.3999,4.4001]if b>0 else[7.7999,7.8001]))
    bands=[]
    for side in [1.,-1.]:
        # Stay within the unobstructed portion common to the three submitted meshes.
        p=xy(-8.71,8.69,4.615,7.544,z=side*2.1415,n=417,m=107)[:,[0,2,1]]@R.T+o
        n=R[:,1]*side
        f,h,_=m.cast(p,np.broadcast_to(-n,p.shape))
        i,d,_=w.cast(p,np.broadcast_to(-n,p.shape))
        v=(m.n[f]@n)<.95;b=(w.n[i]@n)<.95
        delta=h-d
        bands.append(dict(side=int(side),n=len(p),miss=int(((f<0)|(i<0)).sum()),back=int(v.sum()),reverse=int(b.sum()),
            mm=np.round(np.percentile(delta,[0.,5.,50.,95.,100.])*1000.,6).tolist(),under9=int((delta<.009).sum())))
    return dict(below=cap(2.,1.),top=cap(9.,-1.),inner_top=cap(9.,-1.,True),inner_base=cap(2.,1.,True),sides=bands)
def validate(d,e,solo,paired,placement):
    result={}
    n=readmesh(d,K,0);A=shape(n);ot=sides(raw(d,2))
    mid=readmesh(d,K,1);F=readmesh(d,K,2);B=readmesh(e,K,2)
    assert (A^shape(mid)).area<.001 and (shape(F)^shape(B)).area<.001
    q=sh.intersection_all([A,shape(mid),shape(F),shape(B)])
    p=xy(-54.21,54.21,-56.60,56.6,z=-.22,n=1231,m=1301)
    p=p[sh.contains_xy(q.buffer(-.001),p[:,0],p[:,1])]
    for i,folder in enumerate([d,e]):
        state=result[['before','after'][i]]=status(folder,K)
        compact(i,K,state)
        state.update(c17=check_seam(folder,solo,paired,placement),ground=alpha_grade(folder,K))
        state['views240']=face_check(readmesh(folder,K,2),1009,24,(.1,1.,3.1,9.,16.,25.,35.,54.,76.,88.))
        state['details']=[]
        for l in range(3):
            m,w,g=[readmesh(folder,K,l,s)for s in ('','_Win','_Gra')]
            t=shape(m)
            base=shoot(m,p,[0.,0.,1.],limit=.00005)
            assert not base['miss']and not base['off_target']and not base['wrong_orientation']
            if l:assert np.array_equal(w.uv,readmesh(folder,K,0,'_Win').uv)
            for tag in (['_Gra','']if l!=2 else ['_Gra']):
                for a in ['p','t','uv']:assert np.array_equal(getattr(readmesh(d,K,l,tag),a),getattr(readmesh(e,K,l,tag),a))
            b=bridge(m,w,ot)
            cuts=scan(folder,K,l);zones=roof(m,g)
            r=windows(m,w,19)
            item=dict(zero=base,missing_m2=round((A-t).area,6),extra_m2=round((t-A).area,6),bridge=b,
                green=zones,planes=cuts,support=r)
            assert not any(el['miss']for el in zones)
            if i:
                item['trims']=a_trim(d,e,l)
                assert not any(x['check']['escaped']for x in item['trims'])
            state['details'].append(item)
            print(l,'casts',base['n'],len(cuts['hits']),r['no_support'],b['below']['off_target'],b['top']['off_target'],b['sides'][0]['mm'],flush=True)
        if i:
            assert not state['views240']['verified_back_hits']
            assert not state['clusters'] and not any(s[0]for s in state['pairs'].values())
            assert not any(q['above_1mm']for q in state['views'].values())
            assert state['interfaces']['body']<=500 and state['interfaces']['sections']<=5
            assert np.max(abs(np.vstack(list(parts(d).values()))-B.tri))<.00005
    result['roof']=[vertical([mid,F,mid,B],i)for i in (900,1200,1820,2400)]
    result['transition']=interval(d,e,K)
    return json.loads(json.dumps(result))
if __name__=='__main__':
    savej(P(sys.argv[6]),validate(*map(P,sys.argv[1:6])))
