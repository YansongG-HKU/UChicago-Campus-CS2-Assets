"""Compare the alternatives with a frozen reference. Do not conflate a more complete middle tier with a worse distant model."""
from full_layers import delta,project,cast,readmesh,np,texture_a
from bill_windows import K
def interval(old,new):
    objects=[];maps=[]
    for d,l in [(new,0),(new,1),(old,2),(new,2)]:
        for tag in ('','_Win'):
            objects.append(readmesh(d,K,l,tag))
            maps.append(None if tag else texture_a(d,K,l))
    layout=[(u.p,u.t)for u in objects]
    views=[]
    for elev in [1.,7.,23.,48.,90.]:
        N=649 if elev!=90. else 1376
        for az in (range(0,360,20) if elev!=90 else [0]):
            R,step,o=project(layout,az,elev,N)
            Z=[cast(p,m,N,a, cull=1)[0]for p,m,a in zip(R,objects,maps)]
            height=[np.maximum(Z[i],Z[i+1])for i in range(0,len(Z),2)]
            row=dict(azimuth=az,angle=elev,spacing_m=float(step))
            for i,name in [(0,'near'),(1,'mid')]:
                row[name]=[delta(height[i],v,step)for v in height[2:]]
            views.append(row)
    conclusion={}
    for name in ('near','mid'):
        conclusion[name]=[dict(mean_iou=round(float(np.mean([v[name][i]['iou']for v in views[:-1]])),7),
            worst_iou=min(v[name][i]['iou']for v in views[:-1]),
            average_over_1m_m2=round(float(np.mean([v[name][i]['over_1m_m2']for v in views[:-1]])),6),
            average_integral=round(float(np.mean([v[name][i]['jump_integral']for v in views[:-1]])),5),
            roof=views[-1][name][i])for i in (0,1)]
    return dict(stats=conclusion,profiles=views)
