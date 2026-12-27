"""Reconstruct six + five openings, three threshold bands and seven steps from common FBX dimensions."""
from ida_shell import *
from scipy.spatial import cKDTree
from open_probe import probe
def tri4(a,b,c,d,n):
    q=np.array([[a,b,c],[a,c,d]],float)
    return q if normal(q)[0]@n>0 else q[:,::-1]
def entrance(near,mid,cap=1):
    T=mid.tri
    face=(mid.n[:,2]>.9999)&(np.ptp(T[:,:,0],1)>4.95)&(T[:,:,1].min(1)<-27.75)&(T[:,:,2].max(1)<1.)
    r=[]
    for z in np.unique(T[face,:,2].round(3)):
        f=face&(abs(T[:,:,2].max(1)-z)<.0002)
        v=T[f].reshape(-1,3)
        x,y,_=v.min(0);X,Y,_=v.max(0)
        assert cKDTree(near.p).query(v)[0].max()<.001
        r.append([x,y,z,X,Y])
    r=np.round(r,4);assert len(r)==7,r
    pieces=[]
    for i,(x,y,z,X,Y) in enumerate(r):
        low=r[i-1,2]if i else 0.
        end=r[i+1,1]if i+1<len(r) else Y
        l,h=(r[i+1,[0,3]] if i+1<len(r) else [x,X])
        pieces.extend(tri4([x,y,z],[X,y,z],[h,end,z],[l,end,z],[0,0,1]))
        pieces.extend(tri4([x,y,z],[X,y,z],[X,y,low],[x,y,low],[0,-1,0]))
    if cap:
        for i in [0,3]:
            side=-1 if i==0 else 1
            x,y,z=r[0,i],r[0,1],r[0,2]
            X,Y,Z=r[-1,i],r[-1,1],r[-1,2]
            pieces.extend(tri4([x,y,0],[x,y,z],[X,Y,Z],[X,Y,0],[side,0,0]))
            pieces.extend(tri4([X,Y,0],[X,Y,Z],[X,r[-1,4],Z],[X,r[-1,4],0],[side,0,0]))
        x,y,z,X,Y=r[-1]
        pieces.extend(tri4([x,Y,z],[X,Y,z],[X,Y,0],[x,Y,0],[0,1,0]))
    return np.array(pieces),r.tolist()
def spans(near,mid,mode=2):
    # Each panel gets the repeatable profile and mullions of a real opening,
    # with actual returns on both jambs and the upper faces of all nine sills.
    faces=[];panels=[];stamps=[];records=[]
    ref=cKDTree(near.p)
    p=pieces((mid.p,mid.t))
    for ax,keys,d0,through in [(0,[3534,3711,3888,4065,4224,4401],-5.42,3),(1,[4614,4791,4968,5127,5304],-15.95,2)]:
        def pt(x,y,z):return [x,y,z]if ax==0 else[y,x,z]
        midline=d0
        for number,idx in enumerate(keys):
            v,t=p[idx]
            assert len(t)==48 and ref.query(v)[0].max()<.0004,(idx,len(t))
            o=1-ax;A,B=v[:,ax].min().round(4),v[:,ax].max().round(4)
            assert abs(B-A-(3.05+.2*ax))<.0002,(idx,A,B)
            C,D=np.round([v[:,o].min(),v[:,o].max()],4);assert abs((C+D)/2-d0)<.0003
            width=B-A
            sill=0 if number==through else 1.14
            if sill:
                C0,D0=midline-.25,midline+.25
                tops=np.array([pt(x,y,sill)for y in (C0,D0)for x in(A,B)])
                assert max(ref.query(tops)[0])<.0003
                faces.extend(tri4(pt(A,C,sill),pt(B,C,sill),pt(B,D,sill),pt(A,D,sill),[0,0,1]))
            h=4.65
            for sign,z in [(-1,C),(1,D)]:
                left=A-.275-(.275 if number==0 else 0.)
                right=B+.275+(.275 if number==len(keys)-1 else 0.)
                # Extend end posts into the stone bleed beside the repeated chart.
                if number==0:
                    faces.extend(tri4(pt(left,C,0),pt(left,D,0),pt(left,D,h),pt(left,C,h),pt(-1,0,0))) if sign==1 else None
                if number==len(keys)-1:
                    faces.extend(tri4(pt(right,C,0),pt(right,D,0),pt(right,D,h),pt(right,C,h),pt(1,0,0))) if sign==1 else None
                U=A-.275;V=B+.275
                panels.extend(tri4(pt(left,z,0),pt(right,z,0),pt(right,z,h),pt(left,z,h),pt(0,sign,0)))
                stamps.append([ax,int(bool(sill)),U,V,h])

            xy=v[abs(v[:,o]-C)<.0002][:,[ax,2]]
            arc=np.unique(xy[xy[:,1]<4.4].round(4),axis=0)
            assert len(arc)==11,(idx,len(arc))
            # A low-poly return terminates behind the masked face.
            # All profile samples come from the actual spring and apex.
            take=[0,2,5,8,10] if mode>=4 or not sill else ([0,3,7,10]if mode==3 else [0,5,10])
            # Fit an enclosing polygon to the glass/stone cutout. A chord
            # through the opening would show a dark diagonal along each arch.
            approx=arc[take].copy()
            if mode==5:
                approx=arc[[0,5,10] if sill else [0,2,5,8,10]].copy()
                if sill:
                    left=arc[:6]
                    slope=(left[4,1]-left[3,1])/(left[4,0]-left[3,0])
                    top=np.max(left[:,1]+slope*(left[-1,0]-left[:,0]))+.017
                    approx[:,1]=top-slope*abs(approx[:,0]-left[-1,0])
                else:
                    rise=(arc[:,1]-np.interp(arc[:,0],approx[:,0],approx[:,1])).max()
                    approx[:,1]+=rise+.014
                assert np.max(approx[:,1])<4.6
                assert min(np.interp(arc[:,0],approx[:,0],approx[:,1])-arc[:,1])>=-.0001
            for x,sgn,e0 in [(A,1,approx[0,1]),(B,-1,approx[-1,1])]:
                faces.extend(tri4(pt(x,C,sill),pt(x,D,sill),pt(x,D,e0),pt(x,C,e0),pt(sgn,0,0)))
            for (x,z),(u,g) in zip(approx,approx[1:]):
                faces.extend(tri4(pt(x,C,z),pt(x,D,z),pt(u,D,g),pt(u,C,g),[0,0,-1]))
            records.append(dict(axis=ax,a=float(A),b=float(B),C=float(C),D=float(D),sill_m=float(sill),arc=arc.tolist(),h=h,source=idx))
    return np.array(faces),np.array(panels),stamps,records
def make(root,out,mode=2,size=800):
    blocks,base,u,v,win=skeleton(root);near,mid=Mesh(*u),Mesh(*v)
    blocks['steps'],stair=entrance(near,mid)
    print('before',dict((k,len(a))for k,a in blocks.items()))
    faces,panel,stamps,rows=spans(near,mid,mode)
    blocks['soffit']=faces;blocks['panels']=panel
    split=np.cumsum([0]+[len(q)for q in blocks.values()])
    p,t=tris(list(blocks.values()));assert len(t)==split[-1]
    body=Mesh(p,t);ids=np.arange(len(t))
    a,b,c,e=exterior((p,t),size);h=impacts((p,t),win)
    # Keep the whole arcade even if a connecting wall occludes a view.
    keep=(ids<split[1])|((a+c+h)>.0001)|(ids>=split[-4])|(body.n[:,2]<-.6)
    keep&=~((ids>=split[1])&(body.tri[:,:,2].max(1)<.0001))
    p,t=subset(p,t,keep)
    kept=dict(zip(blocks,map(int,np.bincount(np.searchsorted(split,ids[keep],side='right')-1,minlength=len(blocks)))))
    print(kept,len(t),topology(p,t),support(win,Mesh(p,t)),flush=True)
    save(out/(K+'.json'),dict(kept=kept,base=base,stair=stair,panels=stamps,profiles=rows));write_geo((p,t),out/(K+'.npz'))
if __name__=='__main__':make(*map(Path,sys.argv[1:3]),*map(int,sys.argv[3:]))
