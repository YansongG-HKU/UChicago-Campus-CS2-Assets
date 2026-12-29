from m_wall_q import *
def show(tag,c):
 for l,v in enumerate(c):
    ro=v['roof'];z=v['contact']
    print(tag,l,'base/roof/side/door/angles/mast/unattached',v['sole']['not_ground'],ro['total']['low_10cm'],[r['past_inside'] for r in ro['side']], [r['down']for r in v['sides']],v['doors']['down'],[r['beyond_40cm']for r in v['diagonal']],z['cap_height_misses'],z['all_layers'][0]['above'],[r['mean_gap_m']for r in z['door']],flush=True)
if __name__=='__main__':
 for d in sys.argv[1:]:
    z=targets(P(d))
    show(d,z)
    savej(P('gauge')/(d+'.json'),z)
