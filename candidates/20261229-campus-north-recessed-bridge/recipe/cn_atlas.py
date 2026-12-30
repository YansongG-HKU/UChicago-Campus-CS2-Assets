from cn_shell import *
from tile_fill import Filled
from PIL import Image
from roof_atlas import texture
class North(Filled):
    density={'ground':.25,'roof':.74,'facade':1.62,'coping':1.21,'fins':1.22,'deck':.80,'rim':.98,'spandrel':.89,'frame':1.}
    reach={'ground':(.025,.12,.95),'roof':(.14,.43,.55),'facade':(.77,1.02,.35),'coping':(.07,.22,.15),
        'fins':(.06,.20,.34),'deck':(.11,.45,.25),'rim':(.11,.48,.23),'spandrel':(.035,.18,.9),'frame':(.035,.17,.63)}
    def touch(self,role,v):
        old=self.previous
        im=np.asarray(Image.open(texture(old,role)))
        for k,i in [('spandrel',61),('frame',62)]:
            a,b=old.q[i].mean(0)
            val=im[int((1.-b)*im.shape[0]),int(a*im.shape[1])]
            v[self.part==k]=val
        # A return is seen from behind in the middle mesh at the sides of the bridge.
        if role=='Normal':
            v[np.isin(self.part,['rim','spandrel','frame']),:3]=[128,128,255]
def bake(d,out,S=512,n=3):
    m=raw(d,2)
    store(out,K,parts(d));sharp(out,K)
    b=North(d,out/'geo',out,K,S,5)
    b.previous=m
    b.apply(n)
if __name__=='__main__':bake(*map(P,sys.argv[1:3]),*map(int,sys.argv[3:]))
