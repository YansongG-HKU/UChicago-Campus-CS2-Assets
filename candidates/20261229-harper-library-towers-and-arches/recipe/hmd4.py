from hmiddle_support import *
def middle(d,x,q,g,y):
    t,Q,G,ops=build(d,x,q,g,y,.082,3)
    ops['stair']=tie(t,G,y)
    assert len(ops['stair'])==8 and dividing(t)[1].all() and cut_check(t,y)==(0,0)
    return t,Q,G,ops
