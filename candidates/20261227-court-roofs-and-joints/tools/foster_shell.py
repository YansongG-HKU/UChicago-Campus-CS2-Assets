"""Derive octagonal tower shafts from the original light recesses. All units in metres."""
from oriel import *
from oriel_joints import bridge,collars
def tower(model,j0,x,y,r,z,H,base=True,taper=False):
    src=model.take([j0]).reshape(-1,3)
    U=np.arange(8)*np.pi/4
    Q=np.c_[np.cos(U),np.sin(U)]*r+[x,y]
    assert np.max(cKDTree(src[:,:2]).query(Q)[0])<.0001
    assert np.max(abs(np.array([src[:,2].min(),src[:,2].max()])-[z,H]))<.0001
    out=[]
    # Only the continuous piers between window columns and their backing
    # sections survive at distance. Keep all 8 corners, original light depths,
    # the two lower shoulders and all actual caps and finials.
    topZ=21.95 if r>1.5 else 19.45
    for A,B in zip(Q,np.roll(Q,-1,axis=0)):
        tangent=(B-A)/np.linalg.norm(B-A);n=np.array([tangent[1],-tangent[0]])
        def col(a,b,z0,z1):
            a,b=np.asarray(a),np.asarray(b)
            v=b-a
            faces=patch(np.r_[a,z0],np.r_[b,z0],np.r_[b,z1],np.r_[a,z1],[v[1],-v[0],0.])
            out.extend(faces)
        h0=z+(.80 if base else 0.)
        if base:col(A,B,z,h0)
        if r>=1:
            jamb=.216
            L=A+jamb*tangent-.48*n;R=B-jamb*tangent-.48*n
            poly=np.array([A,B,R,L])
            out.extend(fill_ring(footprint_ring(poly,h0),True))
            H1=topZ if taper else H
            for u,v in [(A,L),(L,R),(R,B)]:col(u,v,h0,H1)
            if taper:
                out.extend(fill_ring(footprint_ring(poly,topZ),False))
                col(A,B,topZ,H)
        else:col(A,B,h0,H)
    return np.concatenate([np.array(out),fill_ring(footprint_ring(Q,z),False)])
def bank(A,B,n,z,Z,s=.71):
    ends=np.asarray([A,B]);n=np.array(n)
    line=ends[1]-ends[0]
    a=ends[0];b=ends[1];l=a-n*s;r=b-n*s
    out=[]
    for i,j in [(a,b),(l,a),(b,r)]:
        out.extend(patch(np.r_[i,z],np.r_[j,z],np.r_[j,Z],np.r_[i,Z],np.r_[n if i is a else (-line if i is l else line),0]))
    for zz,d in ((z,-1),(Z,1)):
        out.extend(patch(*(np.r_[x,zz]for x in (l,r,b,a)),[0,0,d]))
    return np.array(out)
def foster(root,dest,mode=0,taper=0):
    b=Form(root,'FosterHall');a=b.blocks
    b.base([0,45],[94,99],[104,112,120,273,284,295,306])
    # The main block already closes the abutting east wall of the west wing.
    a['masonry']=np.concatenate([b.take([0]),b.take([45],b.ns[:,0]<.999)])
    v=a['masonry']
    for target in (19.6,18.4):v[abs(v[:,:,2]-target)<.00012,2]=target-.1
    # Wing roof end is flush against the stone of the main wall.
    v=a['roof'];a['roof']=v[~((np.max(abs(v[:,:,0]+1.75),1)<.00023)&(normal(v)[:,0]>.99))]
    a['stacks']=b.take([128,134,140])
    # Replace the two 0.24 m fins above the secondary towers by the
    # a four-sided section inscribed in their footprint. Both end heights remain unchanged.
    forms=[b.take([1345,1354,2086,2155])]
    for key in (2095,2164):
        xyz=b.take([key]).reshape(-1,3)
        x,y,z=xyz.min(0);X,Y,Z=xyz.max(0);cx=(x+X)*.5;cy=(y+Y)*.5
        u=np.array([[cx+.087,cy-.080],[cx+.087,cy+.080],[cx-.087,cy+.080],[cx-.087,cy-.080]])
        verts,faces=solid([footprint_ring(u,z),footprint_ring(u,Z)]);forms.append(verts[faces])
    a['cones']=np.concatenate(forms)
    for i,id0,x,y,r,lo,hi in [(1,317,13.95,-48.8,1.8,0.,24.3),
                            (2,1362,13.85,-33.5,1.03,5.1,22.4),
                            (3,2103,-2.45,-49.2,.8,17.8,22.2)]:
        a['shaft'+str(i)]=tower(b,id0,x,y,r,lo,hi,i!=3,i<3 and bool(taper))
    a['bay']=oriel(b,2397)
    selected=a['bay'][:,:,2].min(1)<1.41
    a['bracket']=a['bay'][selected];a['bay']=a['bay'][~selected]
    a['headers']=np.concatenate([
        bank([3.04,-50.685],[9.46,-50.685],[0,-1],19.26,21.95,.785),
        bank([15.035,-44.61],[15.035,-38.19],[1,0],19.26,21.95,.785),
        bank([-2.535,-44.61],[-2.535,-38.19],[-1,0],19.26,21.95,.785)])
    from roof_joint import wing,crest
    a['butt']=wing(b)
    crest(b)
    a['backing']=b.take([22,27,32,37])
    a['ties']=np.concatenate([braces(b,[2397]),bridge()])
    b.attached=np.concatenate([a['ties'],collars()])
    # Keep just the part of the lower cap not already covered by the floor.
    v=a['shaft1'];sel=(normal(v)[:,2]<-.99)&(abs(v[:,:,2]).max(1)<.0001)
    foot=shapely.union_all(shapely.polygons(v[sel,:,:2]))
    foot=foot.difference(shapely.box(-1.75,-49.90,14.25,-32.9))
    a['shaft1']=np.concatenate([v[~sel],fill_ring(footprint_ring(shapely.get_coordinates(foot)[:-1],0),False)])
    b.finish(dest,mode)
    return b
if __name__=='__main__':
    root,dest=map(Path,sys.argv[1:3])
    b=foster(root,dest,*map(int,sys.argv[3:5]))
    if len(sys.argv)>5:b.bake(dest,Path(sys.argv[5]))
