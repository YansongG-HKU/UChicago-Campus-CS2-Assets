"""Independent camera-free checks on the reopened FBX triangles, not the construction arrays."""
from pathlib import Path
from review import j,save
from window_match import data
from palette import sample
from PIL import Image
import numpy as np,sys
from scipy.spatial import cKDTree
from planar_screen import check
from open_probe import probe
from beam_scan import inspect
def tiers(root,k):
    stem=j(root/'index.json')[k]['base']
    levels=[data(root/'cache',k,stem,l)[0]for l in range(3)]
    im=np.array(Image.open(root/'staged'/k/(stem+'_BaseColor.png')))
    im2=np.array(Image.open(root/'staged'/k/(stem+'_LOD2_BaseColor.png')))
    return levels,[im,im,im2]
def hits(m,p,d,img=None,clip=False):
    ray=np.broadcast_to(np.asarray(d,dtype=float),p.shape)
    distance=np.zeros(len(p));values=np.full((len(p),3),np.nan)
    visible=np.zeros(len(p),bool)
    todo=np.arange(len(p));origin=p.copy()
    for _ in range(8):
        f,h,b=m.cast(origin[todo],ray[todo])
        distance[todo]+=h
        seen=f>=0
        if not seen.any():break
        ids=todo[seen];visible[ids]=True
        if img is None:break
        px=sample(img,m.sample(f[seen],b[seen]),'BaseColor',False)
        values[ids]=px[:,:3]
        if not clip or px.shape[1]<4:break
        todo=ids[px[:,3]<=127.5]
        if not len(todo):break
        visible[todo]=False
        distance[todo]+=.0004
        origin[todo]=p[todo]+ray[todo]*distance[todo,None]
    else:raise ValueError('excessive alpha recursion')
    return distance,values,visible
def tower(levels,img):
    sets=[]
    for ax,side,sign,along,delta in [(0,-39.3,-1,30.55,1.5),(0,-30.1,1,30.55,1.5),(1,25.,-1,-34.7,1.2),(1,36.,1,-34.7,1.2)]:
        Y,Z=np.meshgrid(along+(np.arange(11)-5)*delta*.5,np.linspace(28.61,29.51,26))
        P=np.zeros((Y.size,3));P[:,ax]=side+sign*.095;P[:,1-ax]=Y.ravel();P[:,2]=Z.ravel()
        result=[]
        for m,tex in zip(levels,img):
            d,colors,visible=hits(m,P,-np.eye(3)[ax]*sign,tex)
            assert visible.all()
            dark=(colors.mean(1)<95).reshape(Y.shape)
            result.append(dict(narrow_hits=int(dark[:,::2].sum()),spacing_dark=int(dark[:,1::2].sum()),
                 dark_by_slot=dark[:,::2].sum(0).tolist(),median_luma=float(np.median(colors.mean(1).reshape(Y.shape)[:,::2]))))
        sets.append(dict(outward=[ax,sign],tests_slots=int(Y[:,::2].size),tests_spaces=int(Y[:,1::2].size),results=result))
    top=[]
    X,Y=np.mgrid[-38.4:-31.:37j,26.2:34.9:44j];P=np.c_[X.ravel(),Y.ravel(),np.full(X.size,31.5)]
    for m,tex in zip(levels,img):
        d,colors,hit=hits(m,P,[0,0,-1],tex)
        top.append(dict(tests=len(P),on_deck=int((abs((31.5-d)-28.375)<.001).sum()),median_RGB=np.median(colors,0).round(2).tolist()))
    return dict(slots=sets,deck=top)
def openings(levels,img,profile):
    rows=[]
    for u in profile:
        ax=u['axis'];a,b,C,D,sill=[u[q]for q in ('a','b','C','D','sill_m')]
        X,Z=np.meshgrid(np.linspace(a+.04,b-.04,75),np.linspace(.045,4.5,111))
        p=np.zeros((X.size,3));p[:,ax]=X.ravel();p[:,1-ax]=C-.12;p[:,2]=Z.ravel()
        hits_all=[]
        for m,tex in zip(levels,img):
            dist,_,visible=hits(m,p,np.eye(3)[1-ax],tex,True)
            hits_all.append((visible&(dist<(D-C+.25))).reshape(X.shape))
        clear=[~q for q in hits_all]
        lo=(Z<1.06)&(X>a+.25)&(X<b-.25)
        up=(Z>1.20)&(Z<4.2)
        def iou(i,j,region):return round(float((clear[i]&clear[j]&region).sum()/max((region&(clear[i]|clear[j])).sum(),1)),5)
        rows.append(dict(axis=ax,span=[a,b],low_expected_m=sill,points=X.size,lower_clear_fraction=[round(float(z[lo].mean()),4)for z in clear],
            max_clear_m=[round(float(Z[z].max()),4)if z.any()else None for z in clear],opening_iou=[iou(i,2,up)for i in (0,1)],
            upper_clear_fraction=[round(float(z[up].mean()),4)for z in clear]))
    return rows
def steps(levels,stair):
    res=[]
    for i,(x,y,z,X,Y) in enumerate(stair):
        # Sample only the exposed run. The rear part overlaps the higher step.
        end=stair[i+1][1]if i<6 else Y
        P,Q=np.meshgrid(np.linspace(x+.14,X-.14,39),np.linspace(y+.012,end-.012,5))
        origin=np.c_[P.ravel(),Q.ravel(),np.full(P.size,1.31)]
        data0=[]
        for m in levels:
            d,_,vis=hits(m,origin,[0,0,-1])
            err=abs((1.31-d)-z)
            data0.append(dict(on_step=int((err<.001).sum()),miss=int((~vis).sum()),max_error_if_hit_m=None if not vis.any()else float(err[vis].max())))
        res.append(dict(height_m=z,tests=len(origin),hits=data0))
    return res
def run(old,now,cfg,out):
    for k in ['Chicago/IdaNoyesHall','Chicago/BurtonJudsonCourts']:
        if k not in j(now/'index.json'):continue
        d=dict(asset=k,scope='Body-only ray tests, metres, after a fresh Blender import. BaseColor alpha is thresholded at 0.5 for openings. Not an Editor test.')
        for name,src in [('before',old),('after',now)]:
            ms,images=tiers(src,k);x={}
            if k.endswith('IdaNoyesHall'):
                spec=j(cfg/(k+'.json'))
                x.update(openings=openings(ms,images,spec['profiles']),steps=steps(ms,spec['stair']))
                x['narrow_beams']=[inspect(m)['marks']for m in ms]
                stacks=[]
                for cx,cy,z in [(-36.48,-17.95,24.43),(36.48,-17.95,24.43),(-12.,-16.2,23.73),(16.,-16.2,23.73)]:
                    X,Y=np.meshgrid(np.linspace(cx-.5,cx+.5,25),np.linspace(cy-.5,cy+.5,25))
                    p=np.c_[X.ravel(),Y.ravel(),np.full(X.size,26.)]
                    stacks.append(dict(center=[cx,cy],tests=len(p),tops_m=[round(float(26.-hits(m,p,[0,0,-1])[0].min()),5)for m in ms]))
                x['stacks']=stacks
            else:x.update(tower(ms,images))
            x.update(coplanar=check(ms[2]))
            d[name]=x
        save(out/(k+'.json'),d)
        print(k,flush=True)
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
