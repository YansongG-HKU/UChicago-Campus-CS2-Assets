from r_silhouette import *
from PIL import Image
from palette import sample,encode
class RatAtlas(Bake):
    density={'screen':.54,'wave':.89,'ends':1.26,'west':1.13,'edges':1.12,'core':1.28,'cap':.71,'sole':.17,'red':1.21,'utility':1.17,'awning':1.1,'doors':1.25,'masts':.75,'stays':.65,'props':.83}
    reach={'screen':(.10,.24,.2),'wave':(.36,.73,.67),'ends':(.12,.32,.83),'west':(.1,.25,.6),'edges':(.29,.78,.038),
          'core':(.10,.26,.62),'cap':(.12,.52,.68),'sole':(.02,.08,.71),'red':(.31,.62,.32),'utility':(.32,.65,.68),'awning':(.71,1.18,.11),'doors':(.21,.52,.33),
          'masts':(.14,.37,.14),'stays':(.07,.14,.1),'props':(.23,.44,.14)}
    def touch(self,role,vals):
        # The old far mesh has two authored backing faces. The middle
        # glass uses an independent material. Keep the old screen palette.
        m=self.part=='screen'
        im=np.asarray(Image.open(self.src/(self.stem+'_LOD2_'+role+'.png')))
        a=asset(self.root,K,2)
        for g,s in [(30,self.pos[:,1]>0),(105,self.pos[:,1]<0)]:
            source=a.q[a.group(g)]
            az=np.array([[.32,.28,.40],[.1,.4,.5],[.17,.68,.15],[.37,.52,.11],[.48,.18,.34],[.15,.13,.72]])
            col=np.median(sample(im,(az@source).reshape(-1,2),role),axis=0)
            if role=='Normal':col[:3]=[128,128,255]
            vals[m&s]=encode(col)
        # Thin elements carry metallic paint. Avoid transferring the
        # opposite roof or sky onto a subpixel cable or a support base.
        im=np.asarray(Image.open(self.src/(self.stem+'_'+role+'.png')))
        for tag in ['masts','stays','props']:
            col=sample(im,np.array([[.875,.875] if tag=="stays" else [.125,.625]]),role)[0]
            if role=='Normal':col[:3]=[128,128,255]
            vals[self.part==tag]=encode(col)[:vals.shape[1]]
def run(d,out,grid):
    build(d,out,True)
    RatAtlas(d,out/'geo',out,K,1024,5).apply(grid)
if __name__=='__main__':run(P(sys.argv[1]),P(sys.argv[2]),int(sys.argv[3]))
