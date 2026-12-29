"""Use actual reimported layers for combined and body-only checking."""
from solid_audit import *
from grade_exposure import rows
def status(d,k,dense=True):
    m=readmesh(d,k,2)
    lost=loose(m)[1]
    residual=[{'face':int(id[0]),'triangles':len(id),'metres':np.round(bounds(m.tri[id]),5).tolist()}for id in lost]
    planes=test(m)
    full=row(evidence(d,k,N=472,top_N=1296,street=(1.,7.,23.),naz=12)) if dense else {}
    v={}
    for n,az,angles in [(448,12,(1.,8.,28.,55.,84.)),(634,19,(.35,2.,9.,18.,37.,67.,84.))]:
        if not dense and az>12:break
        record=rows(d,k,2,n,az,angles)[1]
        v[str(az*len(angles))]=record
    uv=[overlap(m.uv.astype(t).astype('f8'))for t in ('f4','f2')]
    report=dict(measurements=full,views=v,interfaces=read_windows(d,k,2) if readmesh(d,k,2,'_Win') else None,
        clusters=residual,uv=uv,topology=topology(m.p,m.t,1.e-5),
        pairs={a:[q['count'],round(float(q['pairwise_m2']),7)] for a,q in planes.items()})
    return report
def compact(d,k,z):
    print(k,str(d), 'loose',len(z['clusters']),'pairs',z['pairs'],'shell',z['topology'],flush=True)
    print(' views',[(n,v['visible'],v['above_1mm'],v['through_above_1mm'],v['leading_faces'][:3]) for n,v in z['views'].items()],flush=True)
    print(' projection',[z['measurements'].get('mf_full_'+n)for n in ['iou','max1','roof','lost','integral']],flush=True)
if __name__=='__main__':
 d=P(sys.argv[1]);k=key(sys.argv[2])
 z=status(d,k,len(sys.argv)<5)
 if len(sys.argv)>3:savej(P(sys.argv[3]),z)
 compact(d,k,z)
