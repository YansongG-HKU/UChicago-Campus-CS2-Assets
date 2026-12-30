"""Project the middle model and transfer the packed timber door and belfry finishes."""
from st_shell import *
from tile_fill import Filled,Tiles,SimpleNamespace
from PIL import Image
from palette import sample,encode
from roof_atlas import texture
from glass_metrics import measure
from bake_far import texels
class Stone(Filled):
    density=dict(ground=.24,roof=1.31,stone=1.24,piers=.81,arcade=1.17,spire=1.,steps=.78,door=.6,eaves=.74,ridge=.83)
    reach=dict(ground=(.025,.12,.95),roof=(.25,.78,.69),stone=(.48,1.00,.52),piers=(.21,.55,.32),arcade=(.24,.41,.44),
        tower=(.21,.52,.45),spire=(.18,.43,.32),steps=(.095,.25,.69),door=(.045,.26,.48),eaves=(.08,.33,.4),
        ridge=(.13,.44,.29),wood=(.045,.609,.3))
    def customatlas(self):
        # Leave 24 tower sides out of the main pack so the two strips around the door
        # can double the vertical sampling of the louvres without a larger image.
        from panelatlas import project
        use=self.names!='wood'
        first=np.flatnonzero(self.names=='tower')[:48]
        assert len(first)==48 and np.all(np.diff(first)==1)
        use[first]=False
        body=SimpleNamespace(m={})
        for k in dict.fromkeys(self.names):
            if k=='wood':continue
            t=self.body.tri[(self.names==k)&use]
            if k=='tower':
                for i,pair in enumerate(t.reshape(-1,2,3,3)):
                    body.m['octagon'+str(i)]=(k,pair)
            else:body.m[k]=(k,t)
        S=self.s-118;assert self.s==1024
        def density(c):
            if c.mat=='tower':return np.array([4.27,2.23])
            return self.density.get(c.key,1.)
        tiles=Tiles([body],S,self.pad,4,density)
        self.boxes=[(x,y+118,w,h)for x,y,w,h in [c.tile[:4]for c in tiles.charts]]+[(10,8,172,108)]
        assert np.array_equal(self.names[-2:],['wood','wood'])
        q=np.empty((len(self.names),3,2))
        q[use]=(tiles.q*S+np.array([0.,118.]))/self.s
        q[-2:]=self.previous.q[308:310]
        extra=[]
        for i,pair in enumerate(self.body.tri[first].reshape(-1,2,3,3)):
            # Match by face pair, not by global plane (which can contain several towers).
            c=next(project('tower','tower',pair,0))
            c.sel=np.arange(i*2,i*2+2)
            xy=pair@c.axis.T
            c.coord=xy-xy.min((0,1))
            c.size=c.coord.max((0,1))
            extra.append(c)
        assert len(extra)==24
        for i,c in enumerate(extra):
            assert len(c.sel)==2
            if i<12:
                tile=(906+29*(i%4),118+302*(i//4),29,302,5,False)
            else:
                tile=(183+280*(i%3),29*((i-12)//3),280,29,5,True)
            c.tile=tile
            self.boxes.append(tile[:4])
            q[first[c.sel]]=c.q(self.s)
        spec=dict(side=self.s,core_side=S,px_m=tiles.stat['px_m'],charts=25+len(tiles.charts),
            gutter_px=self.pad,occupied_height=1024,extra_charts=24)
        for name,chart0 in [('actual',q),('half',q.astype('f2').astype('f8'))]:
            res=measure(chart0);assert not res['zero']and not res['small']and not res['intersections']
            counts=np.bincount((texels(chart0,self.s)+1).ravel(),minlength=len(q)+1)[1:]
            assert counts.min()>=2
            spec[name]=res;spec['texels_min'+('_half'if name=='half'else '')]=int(counts.min())
        return q,spec
    def touch(self,role,v):
        f=self.previous
        im=np.asarray(Image.open(texture(f,role)))
        iy,ix=np.where(self.hit);mask=self.part=='wood'
        v[mask]=im[iy[mask],ix[mask]]
        # Keep the archived upper louvre colours in each of the original octagonal directions.
        # The lower cylinder is faceted. Rotate the corner samples from the two end radii.
        h=self.pos[:,2]
        top=(self.part=='tower')&(h>=25.793)
        ids=np.flatnonzero(self.names=='tower')
        assert np.all(np.diff(ids)==1)
        for j in range(32):
            match=top&((self.f-ids[0])//2==j)
            assert match.any()
            i=322+46*(j//8)+2*(j%8);t=f.tri[i]
            a,b=t[:2];c=TOWERS[j//8]
            z=h[match];k=(1.14+.20*z/27.30)/1.34
            pts=(self.pos[match,:2]-c)/k[:,None]+c
            u=(pts-a[:2])@(b-a)[:2]/np.linalg.norm((b-a)[:2])**2
            uv=f.q[i];Q=uv[0]+u.clip(0.,1.)[:,None]*(uv[1]-uv[0])+((z-25.793)/1.507)[:,None]*(uv[2]-uv[1])
            if role=='Normal':v[match,:3]=[128,128,255]
            else:v[match]=encode(sample(im,Q,role))
def bake(d,out,S=1024,n=3):
    store(out,K,parts(d));sharp(out,K)
    b=Stone(d,out/'geo',out,K,S,5);b.previous=raw(d,2);b.apply(n)
if __name__=='__main__':bake(*map(P,sys.argv[1:3]),*map(int,sys.argv[3:]))
