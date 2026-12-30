"""Seat the existing window leadwork on its own stained-glass leaf.
Preserve front position of heavy trim, shed the duplicated door overlay.
"""
from cloister_detail import *
def bond(root,out,l):
    a=src(root,BC,l);t=a.tri.copy();cut=np.zeros(len(t),bool)
    stat=Counter()
    for i,g in sorted(a.groups.items()):
        p=a.tri[g];lo=p.min((0,1));hi=p.max((0,1));w=hi-lo
        x,y,z=lo;dx,dy,dz=w;axis=int(np.argmin(w[:2]))
        ax,sec=sorted(w[:2])
        def near(a,b):return abs(a-b)<.00012
        s=np.sign(lo[axis]-[-7.995,-14.105][axis])
        wall=([-7.995,-14.105][axis]+s*[14.5,5.75][axis])
        def back(limit,keep=1.):
            # Signed distance from the masonry. The opaque leaf starts at -240 mm.
            u=s*(p[:,:,axis]-wall)
            t[g,:,axis]=wall+s*(limit+(u-u.min())*((u.max()*keep-limit)/ax))
        if i==28:
            assert near(hi[0],6.465) and near(hi[2],1.775)
            t[g,:,0]-=(p[:,:,0]>6.46)*.32
            stat["sill_return"]+=1
        elif len(g)==12 and near(z,.36) and near(x,6.405) and near(dz,.24):
            # Match the rear of the upper tread to the now visible sill.
            t[g,:,0]+=(p[:,:,0]<6.41)*.1
            stat['upper_tread']+=1
        elif len(g)==72 and near(w[0],.67) and near(dz,13.42):
            g=np.sort(g)
            for k in (2,4):
                ids=np.r_[g[6*k:6*k+6],g[36+6*k:42+6*k]]
                q=t[ids];u=q[:,:,2]
                assert near(u.min(),[4.256,8.911][k//2-1])
                u[abs(u-u.min())<.00005]+=.12;t[ids]=q
            stat['buttresses']+=1
        elif len(g)==12 and near(dz,.38) and near(z,14.09) and near(dx,1.2):
            # Keep the shield panel's outer face. Shorten its hidden tail by 8 mm.
            face=s*(p[:,:,1]-wall)<-.28
            t[g,:,1]+=s*.008*face
            stat['shields']+=1
        elif len(g)==12 and near(ax,.028) and near(dz,.028) and sec>.98:
            t[g,:,axis]-=s*.043
            stat['leads']+=1
        elif len(g)==192 and near(ax,.035) and z>10:
            # Translate the fine metalwork intact to the coloured leaf.
            t[g,:,axis]-=s*.20
            stat['cusps']+=1
        elif len(g)==(120 if l else 192) and near(ax,.09) and .68<dz<.88:
            back(-.247)
            stat['roses']+=1
        elif len(g)==228 and near(ax,.13) and dz>9.:
            back(-.019)
            stat['hoods']+=1
        elif len(g)==(156 if l else 228) and near(ax,.07) and near(z,4.515):
            t[g,:,2]-=.108
            stat['overdoor']+=1
        elif i==(7779 if l else 24251):
            assert near(dx,0.) and near(x,6.525) and near(z,.6)
            cut[g]=True;stat['single_skin_removed']+=1
        elif len(g)==(156 if l else 228) and near(dx,.045) and sec>1.1 and z<2.1:
            t[g,:,0]-=.0665
            stat['door_panels']+=1
        elif len(g)==12 and near(x,6.28) and near(dx,.09) and near(z,.6):
            t[g,:,0]-=.022
            stat['door_centre']+=1
    assert stat==Counter(upper_tread=1,sill_return=1,shields=12,buttresses=12,leads=0 if l else 160,cusps=0 if l else 80,roses=28,hoods=0 if l else 12,overdoor=5,single_skin_removed=1,door_panels=4,door_centre=1),stat
    return finish(a,out,t,cut,stat)
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    save(out/'bond.json',[bond(root,out,l)for l in (0,1)])
