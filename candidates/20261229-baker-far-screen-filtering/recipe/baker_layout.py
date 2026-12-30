"""Transport the four existing finishes. Allocate a private chart to every opaque triangle.
Alpha rails use independent linear charts. No changes to parallax-window UVs or vegetation."""
from bk_screen import *
from baker_phase8 import phase
from bk_slats import charts,prepare,stroke
from plane_clip import sign_ok
from guard8 import unsafe
from palette import sample,encode
from texture_finish import encode_png
from png_lossless import compact
from fbx_helpers import digest
from precision import overlap
from PIL import Image
from collections import defaultdict
ROLES=['BaseColor','MaskMap','Normal','Emissive','ControlMask']
def tiles(q,src,ids,dim,S,margin,output):
    n=S//dim
    slots=np.arange(len(ids))
    bases=np.c_[slots%n,slots//n]*dim
    corners=np.array([[margin,margin],[dim-margin,margin],[margin,dim-margin]])
    uv=np.broadcast_to(corners,(len(ids),3,2)).copy()
    old=src[ids]
    neg=np.linalg.det(old[:,1:]-old[:,:1])<0
    uv[neg]=uv[neg][:,[0,2,1]]
    q[ids]=(uv+bases[:,None])/S
    output.extend([(int(i),int(x),int(y),dim,margin)for i,(x,y) in zip(ids,bases)])
    return int(bases[-1,1]+dim)
def layout(b,far,mid=False):
    S=512 if far else 2048
    q=np.zeros((len(b.t),3,2))
    wrap=np.isin(b.ref,refs(b.m)['wall'])
    base=np.flatnonzero(np.isin(b.desc,['envelope','skylight','step'])&~wrap)
    assert np.all(b.ref[base]>=0)
    src=b.m.q[b.ref]
    output=[]
    h=tiles(q,src,base,20 if far else 96,S,5 if far else 9,output)
    ids=np.flatnonzero(~np.isin(b.desc,['envelope','skylight','step','vertical','vertical2','horizontal']))
    distance=11 if far else 18
    nodes=np.arange(len(ids))
    width=S//distance
    origin=np.c_[nodes%width,nodes//width]*distance+[0,h]
    gap=3 if far else 5
    q[ids]=(origin[:,None]+np.array([[gap,gap],[distance-gap,gap],[gap,distance-gap]]))/S
    h=int(origin[-1,1]+distance)
    assert h<=(162 if far else 1160),h
    alpha=np.full((S,S),255,'u1')
    masks=[]
    if far:
        count=defaultdict(int)
        for (tag,j0),config in b.masks.items():
            v=config['axis'];i=count[v];count[v]+=1
            ix=np.flatnonzero((b.desc==tag)&(b.spans==j0))
            assert len(ix)==2
            x0=0
            y0=256+i*8 if v==0 else 352 if i==0 else 384+(i-1)*12
            W=512
            H=8 if v==0 else 32 if i==0 else 12
            x1=x0+W
            y1=y0+H
            assert y1<=S-3
            u0,u1=phase(config,W);u0+=x0;u1+=x0
            o,p=config['bounds']
            # Integrate the physical width within each texel so thin edges have
            # meaningful fractional coverage in the filtered map.
            X=np.arange(W)+x0
            values=np.zeros(W)
            intervals=[]
            for lo,hi in config['ranges']:
                a=u0+(lo-o)/(p-o)*(u1-u0)
                c=u0+(hi-o)/(p-o)*(u1-u0)
                if c<=u0 or a>=u1:continue
                intervals.append([round(float(max(u0,a)),4),round(float(min(u1,c)),4)])
                if a<u0+.001:a=x0
                if c>u1-.001:c=x1
                values=np.maximum(values,np.maximum(0.,np.minimum(c,X+1)-np.maximum(a,X)))
            a=y0+(3.25 if not v else 3.);c=y1-(3.25 if not v else 3.)
            fill=encode(values*255)[None]
            if v==1:
                # The upper rail follows the roof slope. Measure its two ends in
                # the same frame. Other bars retain their level station.
                span=(c-np.arange(y0,y1)-.5)/(c-a)
                edge=np.array(config['upper'])
                bounds=edge[0]+span[:,None]*(edge[1]-edge[0])
                bounds=(bounds-o)/(p-o)*(u1-u0)+u0
                begin,end=bounds.T
                end[end>=u1-.001]=x1
                raisebar=np.maximum(0.,np.minimum(end[:,None],X+1)-np.maximum(begin[:,None],X))
                fill=np.maximum(fill,encode(raisebar*255))
            alpha[y0:y1,x0:x1]=fill
            corners=([[u0,a],[u1,a],[u1,c],[u0,c]]if v==0 else [[u0,c],[u0,a],[u1,a],[u1,c]])
            q[ix]=np.array(corners)[[[0,1,2],[0,2,3]]]/S
            masks.append(dict(span=int(j0),faces=ix.tolist(),axis=v,tile=[x0,y0,x1,y1],ranges_px=intervals,**{'profile':config['ranges']}))
    charts(b,mid,far,q)
    assert sign_ok(q) and not unsafe(q).any()
    for dt in ('f4','f2'):
        z=overlap(q.astype(dt).astype('f8'))
        assert not z['pairs_gt_1e_minus_9'],z
    return q,alpha,output,masks
