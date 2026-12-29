"""Restore the existing timber apex in front of the central upper light without altering parallax UV."""
from vertex_move import relocate
from geo import *
from plane_clip import windows
from guard8 import unsafe
K='Chicago/BillingsHospital'
def openings(d,out):
    records=[]
    for l in range(3):
        a=windows(d,K,l)
        ix=a.group(20)
        t=a.tri[ix].copy()
        y=float(t[:,:,1].mean())
        assert len(ix)==2 and abs(y-(-16.783 if l!=2 else -17.02))<.00003
        assert abs(np.delete(np.asarray(bounds(t)),1,axis=1)-[[-1.4,5.1],[1.4,7.9]]).max()<.00004
        t[:,:,1]=-16.776
        assert not unsafe(a.q[ix]).any()
        # Keep the face order and the UV for every opening, including the shifted panel.
        pts=a.p.copy()
        pts[np.unique(a.t[ix]),1]=-16.776
        assert np.array_equal(np.flatnonzero((pts[a.t]!=a.tri).any((1,2))),ix)
        rec=relocate(a,pts,out/'edits')
        records.append(dict(index=ix.tolist(),from_y=y,to_y=-16.776,output=rec))
    savej(out/'records'/K/'centre.json',records)
if __name__=='__main__':openings(*map(P,sys.argv[1:3]))
