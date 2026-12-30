import { readFileSync } from 'node:fs';

function analyse(data) {
  const c = data.controls;
  function check(ok, label) { if (!ok) throw Error(label); }
  const m = 1200/3937;
  const xyz = c.paving_xy_then_roof.map(([x,y,d,t]) => [x,y,(d-t)*m,d*m,t*m]);
  const h = xyz.slice(0,3);
  const [A,B,C] = h;
  const diff = (a,b) => [a[0]-b[0],a[1]-b[1]];
  const cross = ([x,y],[a,b]) => x*b-y*a;
  const determinant = cross(diff(B,A),diff(C,A));
  check(Math.abs(determinant) > 1e-6, 'Non-collinear paving controls required');
  check(xyz.length === 4 && xyz.every((row,i) => Math.abs(row[2]-c.relative_m[i])<1e-6), 'Height conversion');
  check(c.trace_xy.length === 10 && c.seam_inset_xy.length === 15, 'Location count');
  check(Object.keys(data.levels).sort().join(',')==='0,1,2', 'Expected three levels');
  const n = v => Number(v.toFixed(7));
  function bary(p) {
    const u = cross(diff(p,A),diff(C,A))/determinant;
    const v = cross(diff(B,A),diff(p,A))/determinant;
    return [1-u-v,u,v];
  }
  function plane(p,field=2) {
    return bary(p).reduce((sum,weight,i)=>sum + weight*h[i][field],0);
  }
  function edgeDistance(p,a,b) {
    const [x,y] = diff(b,a), [u,v] = diff(p,a);
    const f = Math.max(0,Math.min(1,(u*x+v*y)/(x*x+y*y)));
    return Math.hypot(u-f*x,v-f*y);
  }
  for (const [i,p] of h.entries()) {
    check(Math.abs(plane(p)-p[2])<1e-10 && Math.abs(bary(p)[i]-1)<1e-10,'Incorrect anchor');
  }
  for (const L of Object.values(data.levels)) {
    check(L.seam_insets_m.length===15 && L.seam_insets_m.every(z=>Math.abs(z-5.8)<1e-4),'Revisit the seam after a geometry change');
    check(L.trace_m.length===10 && L.trace_m.every(a=>a.length===5 && Math.abs(a[0]-5.8)<1e-4),'Check the court side');
    check(xyz.every((a,i)=>Math.abs(L.after_at_controls_m[i]-a[2]-L.model_minus_observation_m[i])<2e-5),'Recorded residuals');
  }
  const gradient = [2,3,4].map(k=>{
    const intercept = plane([0,0],k);
    return [plane([1,0],k)-intercept,plane([0,1],k)-intercept].map(n);
  });
  const probes = [];
  for (const [role,list] of [['trace',c.trace_xy],['seam',c.seam_inset_xy]]) {
    for (const [i,p] of list.entries()) {
      const w = bary(p);
      const outside = Math.min(...w)<-1e-9;
      const dist = outside ? Math.min(...h.map((a,j)=>edgeDistance(p,a,h[(j+1)%3]))) : 0;
      const shift = plane(p);
      const gain = w.reduce((v,x)=>v+Math.abs(x),0);
      check(Math.abs(w.reduce((a,b)=>a+b)-1)<1e-9, 'Invalid interpolation');
      check(Math.max(...[0,1].map(k=>Math.abs(p[k]-plane(p,k))))<1e-8,'Position reconstruction');
      const id = role==='trace'?'T'+(i+1):'S'+(Math.floor(i/3)+1)+'-'+(i%3+1);
      probes.push({role,id,x_m:n(p[0]),y_m:n(p[1]),east_m:n(p[0]+450224.5011),north_m:n(p[1]+4627134.5186),
        outside,distance_m:n(dist),w1:n(w[0]),w2:n(w[1]),w3:n(w[2]),factor:n(gain),
        extrapolation_m:n(shift),model_seam_minus_plane_m:role==='seam'?n(5.80-shift):''});
    }
  }
  const range = ns => [Math.min(...ns),Math.max(...ns)];
  const summary = {};
  for (const role of ['trace','seam']) {
    const q = probes.filter(item=>item.role===role);
    summary[role] = {count:q.length,outside:q.filter(x=>x.outside).length,
      distance_m:range(q.map(x=>x.distance_m)),sensitivity:range(q.map(x=>x.factor)),
      extrapolation_m:range(q.map(x=>x.extrapolation_m))};
    if (role==='seam') summary.seam.model_minus_plane_m=range(q.map(x=>x.model_seam_minus_plane_m));
  }
  return {area_m2:n(Math.abs(determinant)/2),residual_degrees_of_freedom:0,
    controls_local_xy_relative_dsm_dtm_m:xyz.map(q=>q.map(n)),gradient_relative_surface_ground:gradient,
    summary,probes};
}
function table(result) {
  const rows=result.probes;
  return [Object.keys(rows[0]),...rows.map(r=>Object.values(r))].map(a=>a.join(',')).join('\n')+'\n';
}
function plot(report) {
  const h=report.controls_local_xy_relative_dsm_dtm_m;
  const xy=([x,y])=>[Number((616+x*15).toFixed(3)),Number((640-y*15).toFixed(3))];
  const anchors=h.map(xy);
  const sites=role=>report.probes.filter(z=>z.role===role).map(z=>xy([z.x_m,z.y_m]));
  const trace=sites("trace"),seam=sites("seam");
  const v=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1100 830" width="1100" height="830" role="img" aria-labelledby="title desc">',
    '<title id="title">Baker Dining · 控制点与边缘定位</title>',
    '<desc id="desc">三处铺装点围成的三角形约 62 平方米。十个屋面边缘点均在其外，十五个接边探针也都在其外。图上方为北。P4 为主屋顶测点，不参与庭院拟合。</desc>',
    '<rect width="1100" height="830" fill="#fafaf8"/>',
    '<g font-family="DejaVu Sans, sans-serif" fill="#1c3045">'];
  function textAt(x,y,s,size=17,fill='#1c3045',anchor='start',bold=0) {
    v.push('<text x="'+x+'" y="'+y+'" fill="'+fill+'" text-anchor="'+anchor+'" font-size="'+size+'"'+(bold?' font-weight="bold"':'')+'>'+s+'</text>');
  }
  function path(points,color,width,dashed=false) {
    v.push('<polyline points="'+points.join(' ')+'" fill="none" stroke="'+color+'" stroke-width="'+width+'" stroke-linecap="round" stroke-linejoin="round"'+(dashed?' stroke-dasharray="7 6"':'')+'/>');
  }
  function dot(x,y,r,col,w=2) { v.push('<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+col+'" stroke="#fafaf8" stroke-width="'+w+'"/>'); }
  function square(x,y) { v.push('<rect x="'+(x-2.55)+'" y="'+(y-2.55)+'" width="5.1" height="5.1" fill="#7440ac"/>'); }
  textAt(65,47,'Baker Dining  /  Courtyard control points',30,'#10283d','start',1);
  textAt(66,81,'Local plane  ·  metres  ·  north up  ·  no absolute survey datum assigned to the model',18,'#526273');
  const green='#05644e',blue='#174181',red='#aa4914',purple='#703598';
  dot(75,118,8,green);textAt(91,124,'Paving',17,green,'start',1);
  path([[231,110],[239,118],[231,126],[223,118],[231,110]],blue,3);
  textAt(250,124,'Roof check',17,blue,'start',1);
  path([[423,118],[453,118]],red,2,true);dot(438,118,6,red);
  textAt(464,124,'Visible edge',17,red,'start',1);
  square(634,118);square(644,118);square(654,118);textAt(671,124,'Seam probes',17,purple,'start',1);
  textAt(1042,124,'EPSG 26916',15,'#516472','end',1);
  v.push('<rect x="76" y="145" width="960" height="555" fill="#fff" stroke="#a6b7c1"/>');
  for(let x=-30;x<=25;x+=5){
    const px=xy([x,0])[0];
    path([[px,145],[px,700]],x===0?'#8a9eac':'#e2e9ec',x===0?1.5:1);
    textAt(px,726,String(x),15,'#526273','middle');
  }
  for(let y=0;y<=30;y+=5){
    const py=xy([0,y])[1];
    path([[76,py],[1036,py]],y===0?'#8a9eac':'#e2e9ec',y===0?1.5:1);
    textAt(59,py+5,String(y),15,'#526273','end');
  }
  v.push('<polygon points="'+anchors.slice(0,3).join(' ')+'" fill="#ccecdf" fill-opacity=".83" stroke="'+green+'" stroke-width="2.5"/>');
  path(trace,red,2.5,true);
  trace.forEach(([x,y])=>dot(x,y,6,red,1.4));
  seam.forEach(([x,y])=>square(x,y));
  anchors.slice(0,3).forEach(([x,y])=>dot(x,y,8,green));
  const [X,Y]=anchors[3];
  path([[X,Y-9],[X+9,Y],[X,Y+9],[X-9,Y],[X,Y-9]],blue,3);
  textAt(422,550,'P1   4.876',18,green,'end',1);
  path([[651,275],[585,291],[531,291]],green,1.4);
  textAt(520,297,'P2   4.668',18,green,'end',1);
  path([[599,474],[546,502],[493,502]],green,1.4);
  textAt(477,526,'P3   5.006',18,green,'start',1);
  textAt(1005,258,'P4   8.984',17,blue,'end',1);
  textAt(560,221,'S1',15,purple,'end',1);
  textAt(854,210,'S5',15,purple,'start',1);
  textAt(121,668,'T1',15,red,'middle',1);
  textAt(554,619,'T5',15,red,'middle',1);
  textAt(872,285,'T10',15,red,'start',1);
  textAt(109,219,'62.08 m²',27,green,'start',1);
  textAt(109,247,'P1–P3 control triangle',17,'#284563');
  textAt(109,290,'All 25 locations lie outside it.',18,'#10283d','start',1);
  textAt(109,322,'Edge     3.99–22.10 m away',17,red);
  textAt(109,350,'Seam    1.61–12.76 m away',17,purple);
  path([[852,661],[852,651],[1002,651],[1002,661]],'#324e64',3);
  textAt(927,679,'10 m',16,'#324e64','middle',1);
  textAt(60,158,'Y',15,'#526273','end',1);
  textAt(1037,726,'X',15,'#526273','end',1);
  textAt(76,770,'P1–P4 show local DSM minus DTM. The shaded region does not mark the building footprint.',17,'#253f53');
  textAt(76,801,'ISGS 2022  ·  Cook County orthophoto trace 2025  ·  XY registration RMS ≈ 0.53 m',16,'#516472');
  v.push('</g></svg>');
  return v.join('\n')+'\n';
}
function verify(read) {
  const json = file => JSON.parse(read(file));
  const prior = '../20261227-entrance-roof-glass/';
  const data = json(prior+'controls.json');
  const lock = json(prior+'paired/lock.json');
  const full = json('../20261227-chicago-windows-and-vertex-frames/full.json');
  function check(ok,message) { if (!ok) throw Error(message); }
  for (const [name,from] of Object.entries(lock.placement)) {
    check(JSON.stringify(from)===JSON.stringify(data.source.placement[name]), name+' placement');
  }
  const residence = full['Chicago/CampusNorthResidential'].final;
  check(Object.keys(residence).length===20 && Object.keys(lock.residence).length===20,'Residence size');
  for (const [name,digest] of Object.entries(lock.residence)) {
    check(digest===residence[name],'Residence '+name);
  }
  let files=0;
  for (const k of ['Chicago/BakerDining','Chicago/CampusNorthResidential']) {
    const hashes=full[k].final;
    for (const name of Object.keys(hashes).filter(f=>f.endsWith('.fbx'))) {
      check(data.source.fbx[name].sha256===hashes[name],'FBX '+name);
      files++;
    }
  }
  check(files===18 && Object.keys(data.source.fbx).length===18,'FBX count');
  const result=analyse(data);
  check(JSON.stringify(result,null,1)+'\n'===read('measurements.json'),'Measurements changed');
  check(table(result)===read('stations.csv'),'Locations changed');
  check(plot(result)===read('plan.svg'),'Plot changed');
  return {fbx:files,locked_residence_files:20,area_m2:result.area_m2,...result.summary};
}

console.log(JSON.stringify(verify(path => readFileSync(new URL(path,import.meta.url),'utf8').replace(/\r\n/g,'\n')),null,2));
