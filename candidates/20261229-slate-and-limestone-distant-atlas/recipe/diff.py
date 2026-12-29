from geo import *
import grade_sections,outer,transition,planar_screen,support_scan
from visibility import cover
def summarize(a):
 z=a['section']['mid_far'];v=a['all']['views'];i=a['planar'];s=a['joins'][0];t=a['body']['ground'][2]
 return dict(body_faces=a['far'],zip_bytes=a['zip_bytes'],top=a['all']['bounds_m'][2][1][2],bottom=a['all']['bounds_m'][2][0][2],outer_min_iou=round(min(r['iou'][1]for r in v),6),outer_mean_iou=round(float(np.mean([r['iou'][1] for r in v])),6),largest_p90_m=max(r['depth_p90_m'][1]for r in v),body_lost_gt1m=z['shift_over_1m_bottom_below_35cm_m2'],body_roof_gt1m=z['high_over_1m_m2'],all_roof_gt1m=a['all']['roof'][1]['delta_gt_1m_m2'],same=i['same']['count'],opposed=i['opposed']['count'],unsupported_groups=s['above'],isolated_gt1m2_with_55mm=a['joins'][1]['high_big'],back_pixels=a['back_pixels'])
def audit(d,k,vis=True):
 v=j(d/'index.json')[k];src=d/'cache'
 m=[readmesh(d,k,i) for i in range(3)];b=m[2]
 meshes=[(t.p,t.t)for t in m];all_mesh=outer.meshes(src,k,v)
 E=transition.analyze(all_mesh);V=transition.analyze(meshes)
 section=grade_sections.check(meshes)
 c=planar_screen.check(b)
 sums=support_scan.clusters(b.tri)
 sizes=j(d/('inventory.json' if (d/'inventory.json').is_file()else 'sizes.json'))
 back=None
 if vis:
    H,B,T=cover(b,N=480,num=18,el=(.5,6,18,36,60,84))
    back=int(B.sum())
 return dict(asset=k,section=section,body=V,all=E,joins=sums,planar=c,far=len(b.t),zip_bytes=sizes[k]['zip_bytes'],back_pixels=back)
def run(before,after,k):
 f=after/'diff'/(k+'.json')
 if not f.exists():
    a=audit(before,k);b=audit(after,k)
    ab=[summarize(r)for r in [a,b]]
    stats={k0:[s[k0]for s in ab]for k0 in ab[0]}
    savej(f,dict(summary=stats,before=a,after=b))
 else:stats=j(f)['summary']
 print(k,{k:z for k,z in stats.items()if z[0]!=z[1]},flush=True)
if __name__=='__main__':
 before,after=map(P,sys.argv[1:3])
 for k in j(after/'subset.json'):run(before,after,k)
