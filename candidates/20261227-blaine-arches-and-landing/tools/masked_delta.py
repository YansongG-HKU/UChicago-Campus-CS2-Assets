"""Compare visible skin with and without back-face culling.
Same ray grid for both tiers. Bilinear BaseColor, no lighting or camera bias.
"""
from masked_lod import group,sample,axes,project
from review import save
import numpy as np
from pathlib import Path
import sys
def hits(m,P,u,albedo):
    a=P.copy()
    direction=np.broadcast_to(u,P.shape)
    first=np.full(len(P),np.inf)
    owner=np.full(len(P),-1,int)
    front=first.copy()
    live=np.arange(len(P))
    for _ in range(64):
        if not len(live):break
        h,d,w=m.cast(a,direction[live])
        ok=h>=0
        sel=np.where(ok)[0]
        solid=ok.copy()
        if albedo is not None:
            uv=m.sample(h[sel],w[sel])
            solid[sel]=sample(albedo,uv,'BaseColor')[:,3]>127.5
        mask=solid&(owner[live]==-1)
        z=np.einsum('ij,j->i',a-P[live],u)+d
        first[live[mask]]=z[mask];owner[live[mask]]=h[mask]
        face=solid&((m.n[h]*u).sum(1)<0)
        front[live[face]]=z[face]
        remaining=ok&~face
        live=live[remaining]
        a=a[remaining]+u*(d[remaining]+.00015)[:,None]
    if len(live):raise ValueError("Unresolved ray depth")
    return first,front,owner
def assess(root,k,size=360,detail=False):
    models=[group(root,k,i)for i in range(3)]
    render=[(m.p,m.t)for m,t in models]
    rows=[];faces=np.zeros((3,len(models[-1][0].t)))
    high=np.zeros((3,50))
    for el in [8,26,54]:
        for az in range(0,360,45):
            screen,step,o=project(render,az,el,size)
            M=axes(az,el);y,x=np.mgrid[:size,:size]
            start=max(q[:,2].max() for q in screen)+5
            p=np.c_[o[0]+(x.ravel()+.5)*step,o[1]+(y.ravel()+.5)*step,np.full(x.size,start)]@M.T
            a,b,c=[hits(m,p,-M[:,2],t)for m,t in models]
            def area(x):return round(float(x.sum()*step**2),6)
            def diff(a,b):
                same=np.isfinite(a)&np.isfinite(b)
                mask=np.zeros(len(a),bool)
                mask[same]=abs(a[same]-b[same])>1.
                return mask
            u=diff(b[0],c[0])
            row=dict(el=el,az=az,reverse_over_2mm_m2=[area(x+.002<y)for x,y,z in (a,b,c)],
                two_sided_jump_m2=area(u),front_only_jump_m2=area(diff(b[1],c[1])))
            rows.append(row)
            for j,f in enumerate([u&(b[0]<c[0]),u&(b[0]>c[0]),c[0]+.002<c[1]]):
                np.add.at(faces[j],c[2][f],step**2)
                h=p[f,2]-M[2,2]*np.minimum(c[0][f],b[0][f])
                np.add.at(high[j],np.clip(h.astype(int),0,49),step**2)
    if detail:return faces/24.,high/24.
    return dict(scope="Body only, real alpha above 0.5. Model space. Compare two-sided first hits with front-only hits. Jumps over 1 m on shared projection.",size=size,
       mean={key:np.mean([r[key]for r in rows],axis=0).round(6).tolist()for key in list(rows[0])[2:]},views=rows)
if __name__=='__main__':
    spec=assess(Path(sys.argv[1]),sys.argv[2])
    print(spec['mean']);save(Path(sys.argv[3]),spec)
