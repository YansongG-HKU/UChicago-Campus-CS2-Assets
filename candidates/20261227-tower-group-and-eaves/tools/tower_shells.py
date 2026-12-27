"""Companion distant shells derived from the current Tower Group. Keep _Win origins and settings."""
from morningside_shell import *
from collections import defaultdict
from surface import normal
from mitchell_check import names
from mitchell_detail import C
def radial(q,axis,s,offset):
    # x along the facade, y towards its rear, z up. Negative y points out.
    m=np.eye(3);m[1,:2]=0.;m[1,axis]=-s
    m[0,:]=np.cross(m[1,:],m[2,:])
    return np.asarray(q)@m+np.eye(3)[axis]*offset
def facade_pt(q,axis,s,d):
    m=np.eye(3);m[1,:2]=0.;m[1,axis]=-s
    m[0,:]=np.cross(m[1,:],m[2,:])
    return np.asarray(q)@m.T
def vertical(x,X,y,z,Z):return panel([[x,y,z],[X,y,z],[X,y,Z],[x,y,Z]])
def rail(x,X,z,lo=-.069,hi=-.044,h=.065):
    return panel([[x,lo,z-h],[X,lo,z-h],[X,hi,z+h],[x,hi,z+h]])
def grille(m,w,parts,name):
    # Source mullion coordinates, collapsed to narrow front strips crossing
    # two inclined transoms. The sill runs into the opaque body at its foot.
    R=name.startswith('R')
    bars=[]
    for i,g in groups(m).items():
        if len(g)!=12:continue
        p=m.tri[g];d=np.ptp(p,axis=(0,1))
        if (max(abs(d[:2]-.115))<.0001 or abs(d[2]-.12)<.0001 and abs(min(d[:2])-.12)<.0001):
            bars.append(p)
    guide=defaultdict(list)
    for i,g in sorted(groups(w).items()):
        a=int(abs(w.n[g[0]]).argmax());s=int(np.sign(w.n[g[0],a]))
        n=w.tri[g].mean((0,1))[a]-.018*s
        W=facade_pt(w.tri[g],a,s,n)
        x,_,z=W.min((0,1));X,_,Z=W.max((0,1))
        guide[(a,s,round(float(n),3),round(float(z),3))].append((x,X))
        v,h=[],[]
        for t in bars:
            if abs(t[:,:,a].mean()-n)>.32:continue
            r=facade_pt(t,a,s,n)
            u,b,f=r.min((0,1));U,B,F=r.max((0,1))
            if (u<x-.01 or U>X+.01 or f<z-.02 or F>Z+.01):continue
            if U-u<.119:
                v.append(vertical(u,U,-.056,z-.138,F+.044))
            elif not (z<2 and not R and (name.startswith('H') or f>z+1.40)):
                h.append(rail(u,U,(f+F)*.5))
        if not v:
            for bar in h:
                a0,b0=bar[0,0],bar[1,2]
                v.append(panel([a0,[a0[0],.009,a0[2]],[b0[0],.009,b0[2]],b0])[:,::-1])
        for piece in v+h:parts['grille'].append(radial(piece,a,s,n))
    for (a,s,n,z),pairs in guide.items():
        # Split between bays only where a projecting portal interrupts the sill.
        spans=[(min(u for u,v in pairs)-.12,max(v for u,v in pairs)+.12)]
        if R and s==-1 and z<2:
            spans=[(x,-16.5)for x,y in spans]+[(-9.5,y)for _,y in spans]
        for x,X in spans:parts['sill'].append(radial(rail(x,X,z-.036,-.078,.006,.116),a,s,n))
def column(x,upper):
    bottom=np.array([[x-.447,0,0],[x-.447,-1.056,0],[x+.447,-1.056,0],[x+.447,0,0]])
    top=np.array([[x-.299,.033,upper],[x-.299,-.55,upper],[x+.299,-.55,upper],[x+.299,.033,upper]])
    if upper>16.5:
        bottom[[0,3],1]=.002
        bottom[[0,3],2]=.002
    return np.concatenate([link(bottom,top,upper>16.5),panel(bottom)[...,::-1,:],panel(top)])
def spike(x,y,r,z,Z,tip):
    A=band(5,z,r*.94,0);B=band(5,Z,r*1.12,0)
    return np.concatenate([link(A,B),finish(B,[0,0,tip])])+[x,y,0]
def volume(H):
    q={}
    axis=1 if H else 0
    if H:x,X,y,Y,h,Z=(-24.2925,12.7075,23.,39.,14.592,20)
    else:x,X,y,Y,h,Z=(3.7075,23.7075,-40.,-4.,14.69,22.)
    t=box(x,X,y,Y,0,h,(True,False));wall=[t];roof=[]
    for s in [-1,1]:
        d=(x if s==-1 else X)if H else (y if s==-1 else Y)
        U,V=sorted([i*(s if H else -s)for i in ((y,Y)if H else (x,X))])
        if H:U+=.668;V-=.668
        tri=np.array([[[U,0,h],[V,0,h],[(U+V)*.5,0.,Z]]])
        wall.append(radial(tri,1-axis,s,d))
        if H:
            if s<0:wall.append(panel([[x,y,h],[X,y,h],[X,y+.668,h],[x,y+.668,h]]))
            else:wall.append(panel([[x,Y-.668,h],[X,Y-.668,h],[X,Y,h],[x,Y,h]]))
            p=[[x,y+.668,h],[X,y+.668,h],[X,31,Z],[x,31,Z]] if s<0 else [[X,Y-.668,h],[x,Y-.668,h],[x,31,Z],[X,31,Z]]
        else:p=[[x,Y,h],[x,y,h],[13.7075,y,Z],[13.7075,Y,Z]] if s<0 else [[X,y,h],[X,Y,h],[13.7075,Y,Z],[13.7075,y,Z]]
        roof.append(panel(p))
    return np.concatenate(wall),np.concatenate(roof)
def hall(root,name):
    k='Chicago/'+name;H=name.startswith('H')
    f,m=fbx(root,k,1);w=fbx(root,k,2,'_Win')[1]
    parts=defaultdict(list)
    walls,slope=volume(H)
    parts['wall'].append(walls);parts['roof'].append(slope)
    for i,g in sorted(groups(m).items()):
        t=m.tri[g];a=t.min((0,1));b=t.max((0,1));d=b-a;c=(a+b)*.5
        if H and len(g)==12 and b[2]>21:parts['stack'].append(t[abs(m.n[g,2])<.2] if a[2]<16. else t)
        if len(g)==28 and a[2]>14.5 and b[2]>17:
            parts['spike'].append(spike(*c[:2],d[0]/2,a[2]-.08,b[2]-.025,18.4 if H else 19.2))
        if len(g)in(10,12) and abs(a[2])<.01 and abs(b[2]-4.)<.001 and min(d[:2])>.78:
            ax=int(d[:2].argmax());s=1 if c[ax]>([0,31.]if H else [13.7075,-22])[ax]else -1
            n=c[ax]-s*.5;u=facade_pt(c,ax,s,n)[0]
            parts['pier'].append(radial(column(u,15.11 if H else 15.316 if ax==0 else 16.57),ax,s,n))
        if len(g)==44:
            ax=int(d[:2].argmin());s=1 if c[ax]>([0,31.]if H else [13.7075,-22])[ax]else -1
            n=c[ax]+s*.06
            bounds=facade_pt(t,ax,s,n)[:,:,0]
            p=box(bounds.min()+.008,bounds.max()-.008,-.283,.29,a[2]-.038,b[2]+.61)
            if H:p=p[abs(normal(p)[:,0])<.9]
            parts['battlement'+str(s)].append(radial(p,ax,s,n))
    if H:
        for x,s in ((-24.2925,-1),(12.7075,1)):
            parts['coping'].append(prism([(23.,14.574),(39.,14.574),(31.,20.397)],0,*sorted([x-s*.048,x+s*.321])))
    if not H:
        for y in [-40.,-4.]:
            s=-1 if y<0 else 1
            profile=[(14.5,3.65),(22.083,13.7075),(14.5,23.765),(14.701,23.925),
                     (22.4486,13.7075),(14.701,3.49)]
            parts['coping'].append(prism(profile,1,*sorted([y+s*.317,y-s*.028])))
    grille(m,w,parts,name)
    return k,{key:np.concatenate(value)for key,value in parts.items()}
def club(root,name):
    k='Chicago/'+name
    f,m=fbx(root,k,1);w=fbx(root,k,2,'_Win')[1]
    f,old=fbx(root,k,2)
    parts=defaultdict(list)
    for i,g in sorted(groups(old).items()):
        t=old.tri[g];a=t.min((0,1));b=t.max((0,1));d=b-a
        if i==0:
            wall=abs(old.n[g,2])<.01
            parts['wall'].append(t[wall])
            parts['roof'].append(t[~wall])
        elif len(g)==8 and a[2]>10:
            parts['gable'].append(t)
        elif len(g)==4 and a[2]>10:
            parts['roof'].append(t)
        elif len(g)==12 and a[2]>14.7:
            # Folded cover bears on the existing roof. Stop both ends
            # within the end wall, and close each return.
            x=.5*(a[0]+b[0])
            s=np.sign(x-17.7075)
            for sign in (-1,1):
                A=x-.08 if sign<0 else x
                B=x if sign<0 else x+.08
                z=14.699 if s*sign>0 else 14.788
                v=14.95 if sign==1 else z
                u=z if sign==1 else 14.95
                parts['ridge'].append(panel([[A,-3.988,v],[B,-3.988,u],[B,29.988,u],[A,29.988,v]]))
            for y,u in ((-3.988,-1),(29.988,1)):
                ends=np.array([[x-.08,y,14.699 if s<0 else 14.788],[x+.08,y,14.699 if s>0 else 14.788],[x,y,14.95]])
                parts['ridge'].append(ends[::(-u)][None])
        elif len(g)==12 and d[1]>30 and 9.9<a[2]<10.12:
            outward=1 if a[0]>18 else -1
            under=23.683 if outward>0 else 11.732
            tip=b[0] if outward>0 else a[0]
            parts['trim'].append(prism([(10.064,under),(10.2,tip),(10.305,under)],1,-3.988,29.988))
    for i,g in sorted(groups(m).items()):
        t=m.tri[g];a=t.min((0,1));b=t.max((0,1));d=b-a
        if len(g)==12 and b[2]>16:
            if a[2]<12:
                t=t[abs(m.n[g,2])<.5].copy()
                t[:,:,2][t[:,:,2]<11.8]=10.62
            parts['stack'].append(t)
        if len(g)==12 and abs(a[2]-5.61)<.0001 and abs(b[2]-6.25)<.0001:
            # Retain ten stone merlons, real top faces and both returns.
            parts['merlon'].append(t[m.n[g,2]>-.5])
    for s,y in ((-1,-4.),(1,30.)):
        profile=[(10.0857,11.7046),(15.183,17.7075),(10.0857,23.7104),(10.3143,23.9046),
                 (15.4943,17.7075),(10.3143,11.5104)]
        parts['coping'].append(prism(profile,1,*sorted([y+s*.29,y-s*.017])))
    entry=box(8.7075,11.7275,10.4,15.6,0.,4.814)
    # End the threshold at the foot of the original wall. The upper rear
    # stays seated in the body. No paired downward-facing floor strips.
    foot=(entry[:,:,2]<.001)&(entry[:,:,0]>11.)
    entry[:,:,0][foot]=np.min(parts['wall'][0][:,:,0])
    parts['entry'].append(entry)
    outer=np.array([[8.526,10.219],[11.888,10.219],[11.888,15.781],[8.526,15.781]])
    inner=np.array([[9.01,10.703],[11.404,10.703],[11.404,15.297],[9.01,15.297]])
    floor=4.80;cap=5.64
    for path,rev in [(outer,False),(inner,True)]:
        foot=path if rev else np.array([[8.711,10.405],[11.72,10.405],[11.72,15.595],[8.711,15.595]])
        a=link(footprint_ring(foot,floor),footprint_ring(path,cap))
        parts['parapet'].append(a[:,::-1] if rev else a)
    parts['parapet'].append(link(footprint_ring(outer,cap),footprint_ring(inner,cap)))
    grille(m,w,parts,name)
    return k,{key:np.concatenate(value)for key,value in parts.items()}
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    for name in names[1:]:
        k,model=(club if name.startswith('R')else hall)(root,name)
        record(root,k,out,model,win=2)
