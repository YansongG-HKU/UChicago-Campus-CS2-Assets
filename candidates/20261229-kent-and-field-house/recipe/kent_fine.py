from kent_atlas import *
from antialias import Filtered
class Fine(Filtered,Kent):
    def passes(self):
        for name,src,limit in [('wall',.46,1.26),('tower',.37,.96),('gable',.41,1.28),('pediment',.42,1.35),('cap',.32,.74),('cone',.2,.38),('roof',.13,.27),('rake',.25,.48),('foot',.012,.033),('post',.04,.1)]:
            yield self.part==name,src,limit,.03
def main(root,out,size=1024,pad=6,grid=4):
    build(root,out)
    t=Fine(root,out/'geo',out,K,size,pad)
    t.grid=grid
    t.unwrap();t.project();t.export();t.report()
if __name__=='__main__':main(*map(Path,sys.argv[1:3]),*map(int,sys.argv[3:]))
