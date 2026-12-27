"""Optional Baker side of a fixed two-building placement. Never deploy as a standalone."""
from pathlib import Path
import sys,json,numpy as np
from surface import Asset,digest,normal
from court import START,END,T,N
from review import j,save

def make(src,cache,house,placement,dest,out):
    k='Chicago/BakerDining'
    record=j(placement)
    verified=record['source']['fbx']
    for name,data in verified.items():
        p=(src/k if name.startswith('BakerDining') else house)/name
        if digest(p)!=data['sha256']:raise ValueError(('pair file changed',name))
    changes={}
    for i in range(3):
        item=record['levels'][str(i)]['placed']
        assert item['same_m2']==0 and abs(item['opposed_m2']-125.3118)<.0002
        wall=item['Baker'][0]
        a=Asset(src,cache,k,'BakerDining',i,axis=np.eye(3))
        strip=np.array(wall['face_ids'])
        p=a.tri[strip]-START
        assert len(strip)==2 and (normal(p)@N>.99999).all()
        assert abs(p@N).max()<1e-5 and (p@T).min()>-.00001 and (p@T).max()<np.linalg.norm(END-START)+.00001
        assert p[:,:,2].min()>-.00001 and p[:,:,2].max()<5.80001
        area=np.linalg.norm(np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]),axis=1).sum()/2
        assert abs(area-item['opposed_m2'])<.0002
        d=a.write(dest,strip,[],[],np.zeros((0,3,3)))
        changes[a.name]=dict(**d,removed_faces=strip.tolist(),area_m2=float(area))
    save(out,changes)
if __name__=='__main__':make(*map(Path,sys.argv[1:]))
