"""Rebuild the underside, preserve five plus four cloister arches, and reduce repeated dormer shells."""
from court_roof import *
from window_match import data
from native_palette import transfer
K='Chicago/IdaNoyesHall'
def skeleton(root):
    row=j(root/'index.json')[K];cur,m=clean(root,K,row)
    win=Mesh(*cur['_Win']);p,t=m;wall=Mesh(p,t)
    a,b,c,e=exterior(m,976);h=impacts(m,win)
    main={min(g):g for g in components(p,t,1.e-4)}
    near,mid=[load_meshes(root/'cache',K,row,l)[''] for l in (0,1)]
    floor,diag=restore((near,mid,m),.22)
    blocks={};shown=(a+c+h)>.0001;ns=wall.n
    def take(keys,where=None):
        ids=np.concatenate([main[k] for k in keys])
        if where is not None:ids=ids[where[ids]]
        return wall.tri[ids]
    base=floor[0][floor[1]]
    blocks['base']=base
    # Keep the old facade rectangles separate: their authored windows
    # use different charts on either side of each roof break.
    fa=take([0],(abs(ns[:,2])<.01))
    blocks['facades']=fa
    blocks['roofs']=take([20,25,30,35,110,115],shown)
    # Close the mid, west and east wing eaves down to the measured wall
    # height. Stop at the bearing, never move the window polygons.
    roof=blocks['roofs']
    for z,bottom in [(11.3,11.2),(6.35,6.3)]:
        mask=abs(roof[:,:,2]-z)<.00005
        roof[mask,2]=bottom
    blocks['bay']=take([40,66,74,79,87],shown)
    blocks['stacks']=take([95,100,105],shown)
    z=blocks['stacks'];z[abs(z[:,:,2]-24.3)<.0002,2]=24.43
    blocks['entry']=np.concatenate([take([45],ns[:,1]<-.99),take([54],ns[:,2]>.1)])
    entry=blocks['entry']
    entry[abs(entry[:,:,1]+26.83)<.0002,1]=-27.01
    entry[(abs(entry[:,:,1]+27.01)<.0002)&(entry[:,:,2]>17.),1]=-27.01
    # Extend the existing sloping cheeks up to the corresponding infill.
    spec=[]
    for j0 in range(500,620,20):
        assert len(main[j0])==16
        spec.append(take([j0],ns[:,1]<-.99))
        spec.append(take([j0+8],ns[:,2]>.1))
    for j0 in range(620,674,18):
        spec.append(take([j0+12],ns[:,1]>.99))
        spec.append(take([j0],ns[:,2]>.1))
    blocks['dormer']=np.concatenate(spec)
    blocks['window_returns']=wall.tri[np.flatnonzero((np.arange(len(t))>=670)&(h>.0001))]
    return blocks,diag,near,mid,win
