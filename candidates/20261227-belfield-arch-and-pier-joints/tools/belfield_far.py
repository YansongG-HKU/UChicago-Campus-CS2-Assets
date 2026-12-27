"""Distant Belfield. Preserve the shipped pane mesh and all ten PNG files byte for byte."""
from belfield_parts import *
from morningside_shell import finish
from loft import panel
def feet():
    out=[]
    for x in [-35.,35.]:
        for sign in [-1,1]:
            for y in [-10.,-5.,0.,5.,10.]:
                if x*sign<0 and y==-5.:continue
                a,b=sorted([x+sign*5.30,x+sign*5.54])
                q=box(a,b,y-.2,y+.2,0.,13.4,(False,True))
                out.append(q[normal(q)[:,0]*sign>-.99])
    return np.concatenate(out)
def finial(x,y):
    a=np.arange(3)*np.pi*2./3.
    v=np.array([x+.218*np.cos(a),y-np.sign(y)*.251+.18*np.sin(a),0.*a+22.274]).T
    return finish(v,[x,y,23.95])
def crosses(x,s):
    # Retain the original 130 mm-wide centre and transom. The
    # concealed lip under the clear opening physically seats the post.
    # Closed triangular sections, both with their flat face out.
    V=prism([(x-.065,10.924),(x+.065,10.924),(x,10.767)],2,14.32,19.65,(False,True))
    h=np.array([[x-.065,10.924,14.32],[x+.065,10.924,14.32],[x,10.767,14.32]])
    # Clockwise base as seen from above. Seat just under the clear light.
    seat=finish(h,[x,10.58,14.238])
    H=prism([(10.909,15.739),(10.909,15.869),(10.74,15.804)],0,x-1.9,x+1.9)
    t=np.concatenate([V,seat,H])
    return t if s>0 else t[:,::-1]*[1.,-1.,1.]
def discard(M):
    t=M.tri;p=t.mean(1);x,y,z=p.T
    n=normal(t);cut=np.zeros(len(t),bool)
    # The four 3 mm auxiliary backing cards now use the original
    # gable surfaces. Keep the exterior masonry and side dormer fronts.
    cards=(abs(abs(y)-10.68)<.0001)&(abs(n[:,1])>.999)&(z>14.39)
    assert cards.sum()==84
    cap=z<.001
    assert cap.sum()==8
    # Roof soffits stay intact. Remove only top faces of boxes underneath.
    tops=((abs(z-13.6)<.0001)&(n[:,2]>.99)&(np.ptp(t[:,:,1],1)>20.))|((abs(z-14.69)<.0001)&(n[:,2]>.99))
    assert tops.sum()==20
    rear=(abs(abs(x)-30.)<.0001)&(abs(n[:,0])>.99999)&(z<13.59)
    assert rear.sum()==4
    side=(np.minimum(abs(abs(x)-38.975),abs(abs(x)-31.025))<.0001)&(abs(n[:,0])>.999)
    assert side.sum()==16
    return np.where(cards|cap|tops|rear|side)[0]
def solid_uv(q):
    # Sample only the existing distant stone strip. The original
    # blended masonry, tile and room charts are never repainted.
    u=uv(q);u[:,:,0]+=.36
    return u
def far(root,out):
    M=asset(root,2)
    trim=feet();foot=bases()
    caps=np.concatenate([finial(x,s*10.64)for x in [-35.,35.] for s in [-1,1]])
    frames=np.concatenate([crosses(x,s)for x in [-35.,35.] for s in [-1,1]])
    q=np.concatenate([trim,foot,caps,frames])
    U=solid_uv(q)
    cut=discard(M)
    assert len(q)+len(M.t)-len(cut)==500
    assert not unsafe(U).any()
    r=M.write(out/'edits',cut,q,U,flat(q))
    save(out/'belfield-far.json',dict(body=r,pier_triangles=len(trim),bottom=len(foot),spire_faces=len(caps),bar_faces=len(frames)))
if __name__=='__main__':
    import shutil
    root,out,ed=map(Path,sys.argv[1:4])
    shutil.copytree(ed/'edits',out/'edits')
    far(root,out)
