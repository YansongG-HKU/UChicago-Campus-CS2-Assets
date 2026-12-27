"""Check local roof and plinth cross sections on both sides of each patch."""
from anchor_faces import *
import sys
W='Chicago/WilliamEckhardtResearchCenter'
H='Chicago/HenryHindsLaboratory'
K='Chicago/KellerCenter'
def spec(k,l):
    if k==W:
        # All near/mid penthouse bases are 10 mm above the outer roof cover.
        a=[(26.95,26.935 if l<2 else 26.915,[35.662])]
        if l==2:a.extend([(6.1,5.9,[21.64,21.74,26.82]),(6.,6.1,[0.])])
        return a
    if k==H:return [(22.40,22.61,[0.])] if l==2 else []
    if k==K:return [(13.73,13.665,[15.07])]
def develop(root,out):
    for k in [H,W,K]:
        for l in range(3):
            if not spec(k,l):continue
            for s in (['','_Gls']if k==K and l!=2 else ['']):
                f,m=fbx(root,k,l,s);P=m.p.copy()
                for z,h,levels in spec(k,l):
                    sel=abs(m.p[:,2]-z)<.00015
                    assert sel.any()
                    selz=m.tri[sel[m.t].any(1),:,2]
                    assert np.max(np.min(abs(selz.ravel()[:,None]-np.array([z,*levels])),1))<.001,(z,np.unique(selz.round(4)))
                    P[sel,2]+=h-z
                op=shift(f,m,out/'edits'/k/f.name,P)
                print(f.name,op['moved_vertices'],op['byte_change'],flush=True)
                save(out/'records'/k/(f.name+'.json'),dict(operation=op,planes=spec(k,l)))
if __name__=='__main__':develop(*map(Path,sys.argv[1:]))
