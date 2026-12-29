// Local FBX measurements in metres. Inputs must match the recorded complete file hashes.
// Read-only. Run on the reference tree and the extracted trial tree.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {inflateSync} from 'node:zlib'
const shaFile=d=>createHash('sha256').update(d).digest('hex')
const zblock=(d,n)=>new Uint8Array(inflateSync(d,{maxOutputLength:n}))
const loadData=file=>new Uint8Array(readFileSync(file))
const assert=(x,t="invalid FBX")=>{if(!x)throw Error(String(t))}
const root=process.argv.slice(2)
if(root.length!==4)throw Error('node seam.mjs STANDALONE_OUTPUT FIXED_BAKER_OUTPUT RESIDENCE_TRIAL ORIGINAL_ROOT')
const single=JSON.parse(readFileSync(new URL('../20261228-baker-entrance-and-folds/evidence/BakerDining.json',import.meta.url),'utf8'))
const paired=JSON.parse(readFileSync(new URL('../20261228-baker-entrance-and-folds/fixed/evidence/BakerDining.json',import.meta.url),'utf8'))
const residential=JSON.parse(readFileSync(new URL('../20261228-campus-north-bridge-and-green-roofs/evidence/CampusNorthResidential.json',import.meta.url),'utf8'))
check35(paired.residence,residential.original,'residence initial hashes')
paired.residence=residential.final
// Compare against the pre-repair test vectors. Only the two Baker identities and byte counts change.
const evidence=JSON.parse(readFileSync(new URL('../20261228-campus-north-bridge-and-green-roofs/evidence/paired-c17.json',import.meta.url),'utf8'))
for(let [index,record,prefix] of [[1,single,'./'],[2,paired,'./fixed/']]){
  const edits=JSON.parse(readFileSync(new URL(prefix+'edits.json',import.meta.url),'utf8'))
  for (let [tier,suffix] of ['','_LOD1','_LOD2'].entries()){
    const name='BakerDining'+suffix+'.fbx'
    const e=edits['Chicago/BakerDining/'+name]
    assert(record.final[name]===e.previous&&record.changed[name].sha256===e.previous&&evidence.tests[tier].files[index]===e.previous)
    assert(e.previous!==e.final&&e.original_bytes===record.changed[name].bytes&&e.retained_faces===record.changed[name].triangles)
    record.final[name]=e.final
    record.changed[name].sha256=e.final
    record.changed[name].bytes=e.bytes
    evidence.tests[tier].files[index]=e.final
  }
}
const u16=(d,i)=>d[i]|d[i+1]<<8
const u32=(d,i)=>(u16(d,i)|u16(d,i+2)<<16)>>>0
const str=(d,i,n)=>String.fromCharCode(...d.subarray(i,i+n))

function readFBX(d,fields=null){let outfields=[];
  assert(str(d,0,18)==="Kaydara FBX Binary","not an FBX")
  const version=u32(d,23),wide=version>=7500,nt=wide?25:13
  let view=new DataView(d.buffer,d.byteOffset,d.byteLength),pos=27
  function word(){let q=u32(d,pos);pos+=4;return q}
  function big(){let l=word();return wide?l+word()*4294967296:l}
  function advance(n){let h=pos;pos+=n;assert(pos<=d.length);return h}
  function prop(){
    const k=String.fromCharCode(d[pos++]);
    switch(k){
     case 'Y':return view.getInt16(advance(2),true)
     case 'I':return view.getInt32(advance(4),true)
     case 'F':return view.getFloat32(advance(4),true)
     case 'D':return view.getFloat64(advance(8),true)
     case 'C':return d[pos++]
     case 'L':return view.getBigInt64(advance(8),true).toString()
     case 'R':case 'S':{
      let n=word(),at=advance(n);return k==='S'&&n<64000?str(d,at,n):d.subarray(at,at+n)
     }
     default:{
       let width={f:4,i:4,d:8,l:8,b:1,c:1}[k];assert(width,'unsupported FBX type '+k)
       let n=word(),method=word(),size=word(),at=advance(size),data=d.subarray(at,at+size)
       assert(method===0||method===1)
       let r=method?(fields?fields.get(at):zblock(data,n*width)):data.slice()
       if(method)outfields.push({begin:at,end:at+size,bytes:r})
       assert(r.length===n*width)
       return new ({f:Float32Array,d:Float64Array,i:Int32Array,l:BigInt64Array,b:Uint8Array,c:Uint8Array}[k])(r.buffer)
     }
    }
  }
  function parse(depth){
    assert(depth<45)
    let begin=pos,end=big(),count=big(),bytes=big(),ln=d[pos++]
    if(!end)return
    assert(end<=d.length&&end>=begin+nt&&count<1500000)
    let name=str(d,advance(ln),ln),p=pos,props=[],nodes=[]
    for(let i=0;i<count;i++)props.push(prop())
    assert(pos===p+bytes,'property bytes')
    while(pos<end){let node=parse(depth+1);if(!node)break;nodes.push(node)}
    assert(pos===end,'node size')
    return {name,nodes,props,begin,end}
  }
  let nodes=[];while(pos+nt<=d.length){let x=parse(0);if(!x)break;nodes.push(x)}
  if(fields)assert(outfields.length===fields.size);return {version,nodes,outfields}
}
const node=(root,path)=>path.split('/').reduce((z,n)=>z?.nodes.find(t=>t.name===n),root)
const val=(root,path)=>node(root,path)?.props[0]
function readMesh(data,fields=null){
 const doc=readFBX(data,fields),ob=node(doc,'Objects'),G=ob.nodes.filter(q=>q.name==='Geometry'&&q.props[2]==='Mesh')
 assert(G.length>0,'no mesh')
 return G.map(g=>{
  let p=val(g,'Vertices'),t=val(g,'PolygonVertexIndex').slice()
  const spacing=3
  assert((t.length%3)===0&&p.length%3===0,'not a triangle mesh')
  for(let i=0;i<t.length;i++){
   assert((t[i]<0)===(i%3===2),'nontriangle')
   t[i]=t[i]<0?~t[i]:t[i];assert(t[i]*3<p.length)
  }
  let uv=node(g,'LayerElementUV'),coord=val(uv,'UV'),idx=val(uv,'UVIndex')
  assert(val(uv,'MappingInformationType')==='ByPolygonVertex'&&idx?.length===t.length,'UV domain')
  let q=new Float64Array(t.length*2);for(let i=0;i<idx.length;i++){q[2*i]=coord[2*idx[i]];q[2*i+1]=coord[2*idx[i]+1]}
  let m=ob.nodes.find(v=>v.name==='Model'&&v.props[2]==='Mesh')
  const props=x=>Object.fromEntries((node(x,'Properties70')?.nodes||[]).filter(n=>n.name==='P').map(v=>[v.props[0],v.props.slice(4)]))
  let tr=props(m),settings=props(node(doc,'GlobalSettings'))
  return {doc,g,p,t,q,tr,settings,idx}
 })
}

function limits(p,stride=3){
 let lo=new Array(stride).fill(Infinity),hi=new Array(stride).fill(-Infinity)
 for(let i=0;i<p.length;i++) {
   const j=i%stride,v=p[i];if(v<lo[j])lo[j]=v;if(v>hi[j])hi[j]=v
 }return [lo,hi]
}
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),plus=(a,b,s)=>a.map((v,i)=>v+b[i]*s)
const mul=(a,u)=>a.map(v=>v*u),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u]
const unit=a=>mul(a,1/Math.max(1e-30,Math.hypot(...a))),nd=(a,n=5)=>a.map(v=>+v.toFixed(n))
const idx3=(p,i)=>[p[3*i],p[3*i+1],p[3*i+2]]
const tableF=(input,step)=>Array.from({length:input.length/step},(_,i)=>Array.from(input.slice(i*step,i*step+step)))
function planes(m){
 if(m.faces)return m.faces
 let {p,t,q}=m
 let faces=[]
 for(let i=0;i<t.length;i+=3){
  let v=idx3(t,i/3),xyz=v.map(x=>idx3(p,x)),[a,b,c]=xyz,d=cross(sub(b,a),sub(c,a)),N=unit(d)
  faces.push({f:i/3,v,xyz,n:N,area:Math.hypot(...d)*.5,w:dot(N,a),uv:tableF(q.subarray(i*2,i*2+6),2)})
 }
 m.faces=faces;return faces
}
function aggregates(input,f,dec=4){
 let bins={}
 for(let el of input){let k=f(el),key=k instanceof Array?nd(k,dec).join(','):k;(bins[key]??=[]).push(el)}
 return Object.entries(bins).map(([k,arr])=>({k,arr,area:arr.reduce((s,w)=>s+w.area,0),count:arr.length,first:arr[0].f}))
}
function groupFaces(m,eps=.00005,byPosition=true){
 const mp=new Map,connections=[],parent=[]
 function root(i){let x=i;while(parent[x]!==x)x=parent[x];while(i!==x){let a=parent[i];parent[i]=x;i=a}return x}
 const data=planes(m)
 for(let {f,v,xyz}of data){
   parent[f]=f
   for(let i=0;i<3;i++){
    let k=byPosition?xyz[i].map(v=>Math.round(v/eps)).join(','):v[i]
    if(!mp.has(k))mp.set(k,f)
    else {let a=root(f),b=root(mp.get(k));if(a!==b)parent[Math.max(a,b)]=Math.min(a,b)}
   }
 }
 return aggregates(data,a=>root(a.f)).sort((a,b)=>a.first-b.first)
}
function bbox(group){return limits(group.arr.flatMap(f=>f.xyz.flat())).map(v=>nd(v,4))}

function quant(a,prob=[0,.05,.5,.95,1],dec=5){
 let p=Array.from(a).filter(x=>Number.isFinite(x)).sort((a,b)=>a-b)
 return p.length?nd(prob.map(x=>p[Math.min(p.length-1,Math.round((p.length-1)*x))]),dec):[]
}
function scene32(m,leaf=8){
 if(m.scene32)return m.scene32
 const all=planes(m),N=all.length
 if(!N)throw Error("empty mesh")
 const C=new Float64Array(N*3),T=new Float64Array(N*12)
 for(let [i,f]of all.entries()){
    let [a,b,c]=f.xyz
    for(let k=0;k<3;k++){
      C[3*i+k]=(a[k]+b[k]+c[k])/3
      T[12*i+k]=a[k];T[12*i+k+3]=b[k]-a[k];T[12*i+k+6]=c[k]-a[k];T[12*i+k+9]=f.n[k]
    }
 }
 let lo=new Float64Array(N*6),hi=new Float64Array(N*6)
 let perm=Int32Array.from({length:N},(_,i)=>i),bounds=new Int32Array(N*4),kids=new Int32Array(N*4)
 let serial=0
 function construct(a,b){
    let root=serial++,base=3*root
    let axis=0,max=-1
    for(let k=0;k<3;k++){
      let u=Infinity,v=-Infinity,m=Infinity,p=-Infinity
      for(let i=a;i<b;i++){
        let j=perm[i]*12+k,d=T[j],x=C[3*perm[i]+k]
        u=Math.min(d,d+T[j+3],d+T[j+6],u)
        v=Math.max(d,d+T[j+3],d+T[j+6],v)
        if(x<m)m=x;if(x>p)p=x
      }
      lo[base+k]=u-1e-8;hi[base+k]=v+1e-8
      if(p-m>max){axis=k;max=p-m}
    }
    bounds[root*2]=a;bounds[root*2+1]=b
    if(b-a>leaf&&max>1e-8){
       perm.subarray(a,b).sort((i,j)=>C[3*i+axis]-C[3*j+axis])
       const mid=(a+b)>>1
       kids[root*2]=construct(a,mid)
       kids[root*2+1]=construct(mid,b)
    }
    return root
 }
 construct(0,N)
 const stack=new Int32Array(64)
 function intersect(p,n,cap=Infinity,test=null,lb=0){
   const [x,y,z]=p,[dx,dy,dz]=n
   const X=dx?1/dx:1e30,Y=dy?1/dy:1e30,Z=dz?1/dz:1e30
   let end=1;stack[0]=0
   let d=cap,sel=-1,u=0,v=0
   while(end){
     let root=stack[--end],b=3*root
     let a=(lo[b]-x)*X,s=(hi[b]-x)*X,r=(lo[b+1]-y)*Y,h=(hi[b+1]-y)*Y,c=(lo[b+2]-z)*Z,j=(hi[b+2]-z)*Z
     let enter=Math.max(lb,Math.min(a,s),Math.min(r,h),Math.min(c,j))
     if(enter>Math.min(d,Math.max(a,s),Math.max(r,h),Math.max(c,j)))continue
     if(kids[root*2]){
        stack[end++]=kids[root*2];stack[end++]=kids[root*2+1];continue
     }
     const lim=bounds[2*root+1]
     for(let ii=bounds[2*root];ii<lim;ii++){
        let i=perm[ii],t=12*i
        let A=T[t+3],B=T[t+4],C=T[t+5],U=T[t+6],V=T[t+7],W=T[t+8]
        let e=dy*W-dz*V,f=dz*U-dx*W,g=dx*V-dy*U
        let det=A*e+B*f+C*g
        if(Math.abs(det)<1e-14)continue
        let px=x-T[t],py=y-T[t+1],pz=z-T[t+2]
        let aa=(px*e+py*f+pz*g)/det
        if(aa< -1e-9||aa>1+1e-9)continue
        let qx=py*C-pz*B,qy=pz*A-px*C,qz=px*B-py*A
        let bb=(dx*qx+dy*qy+dz*qz)/det
        if(bb< -1e-9||aa+bb>1+1e-9)continue
        let dd=(U*qx+V*qy+W*qz)/det
        if(dd>=lb&&dd<d&&(!test||test(all[i],aa,bb,dd))){
          d=dd;u=aa;v=bb;sel=i
        }
     }
   }
   return sel===-1?{i:-1,d:Infinity}:{i:sel,d,u,v,f:all[sel]}
 }
 function closest(p,n,cap=2.,angle=.85,eps=.00015){
   let best={i:-1,d:Infinity}
   for(let sign of [1,-1]){
      let h=intersect(plus(p,n,-eps*sign),mul(n,sign),cap+eps)
      if(h.i<0||dot(h.f.n,n)<=angle)continue
      let d=(h.d-eps)*sign;if(Math.abs(d)<Math.min(Math.abs(best.d),cap))best={...h,d}
   }
   return best
 }
 return m.scene32={intersect,closest}
}

function oriented33(m) {
 let [a,b]=limits(m.p),[A,B]=m.ref.bounds,pa=[0,1,2]
 let angles=m.tr['Lcl Rotation']||[0,0,0],units=m.settings.UnitScaleFactor[0]
 let S=m.tr['Lcl Scaling']||[1,1,1]
 assert(Math.abs(angles[1])+Math.abs(angles[2])<.00005&&Math.abs(angles[0]/90-Math.round(angles[0]/90))<.000005,'rotation')
 assert(S.every(r=>Math.abs(r*units/100-1)<1e-5)&&(!m.tr['Lcl Translation']||m.tr['Lcl Translation'].every(x=>Math.abs(x)<1e-5)),'scale or offset')
 assert([m.settings.UpAxis,m.settings.FrontAxis,m.settings.CoordAxis,m.settings.UpAxisSign,m.settings.FrontAxisSign,m.settings.CoordAxisSign].join(',')==='1,2,0,1,1,1','axis')
 let goal=([[0,1,2,1,1,1],[0,2,1,1,-1,1],[0,1,2,1,-1,-1],[0,2,1,1,1,-1]])[(Math.round(angles[0]/90)+5)%4]
 let best,score=Infinity,N=0;for(let p of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
   let o=p.indexOf(0),parity=p[(o+1)%3]===1?1:-1
   for(let x of [1,-1])for(let y of [1,-1]){
     let sign=[x,y,x*y*parity],err=Math.max(...pa.flatMap(i=>[Math.abs((sign[i]<0?-b[p[i]]:a[p[i]])-A[i]),Math.abs((sign[i]<0?-a[p[i]]:b[p[i]])-B[i])]))
     if(err<.00008)N++
     if(String([...p,...sign])===String(goal)){best={p,sign,err};score=err}
   }
 }
 assert(score<.00008,'axes '+m.f+' '+[a,b,A,B,score]);
 let {p,sign}=best
 let trans=a=>[sign[0]*a[p[0]],sign[1]*a[p[1]],sign[2]*a[p[2]]]
 best.N=N;best.tr=[m.tr['Lcl Rotation'],m.tr['Lcl Scaling'],m.settings.UnitScaleFactor]
 m.axis=best
 if(String(p)!=='0,1,2'||String(sign)!=='1,1,1'){
   let pos=new Float64Array(m.p.length)
   for(let j=0;j<pos.length;j+=3)pos.set(trans([m.p[j],m.p[j+1],m.p[j+2]]),j)
   m.raw=m.p;m.p=pos;delete m.faces
 }
 return m
}

function forward33(m,p){let a=m.axis;return [0,1,2].map(j=>p[a.p[j]]*a.sign[j])}

const ar=([a,b,c])=>(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
const rayBlend32=(p,u,v)=>p[0].map((t,j)=>t+u*(p[1][j]-t)+v*(p[2][j]-t))
function geoaudit33(m){
 let fs=planes(m),a=val(m.g,'LayerElementNormal/Normals'),b=val(m.g,'LayerElementNormal/NormalsIndex'),t=val(m.g,'LayerElementTangent/Tangents'),w=val(m.g,'LayerElementBinormal/Binormals')
 let areas=[],dnormal=[],used=new Set(),duplicates=0,edge=new Map(),edges=new Map(),z=0,flat=0,prec=[{zero:0,tiny:0,flips:0},{zero:0,tiny:0,flips:0}]
 let err=0,ndiff=0
 for(let g of fs){
  let id=g.xyz.map(p=>nd(p,6).join(',')).sort().join('~');if(used.has(id))duplicates++;used.add(id)
  areas.push(g.area)
  for(let k=0;k<3;k++){
    let j=g.f*3+k,n=idx3(a,b[j]);dnormal.push(dot(g.n,forward33(m,n)))
    if(t){
      let h=idx3(t,j),y=idx3(w,j)
      let max=Math.max(...[n,h,y].map(p=>Math.abs(Math.hypot(...p)-1)),Math.abs(dot(h,n)),Math.abs(dot(y,n)),Math.abs(dot(h,y)))
      err=Math.max(max,err);if(max>.001)ndiff++
    }
    let x=g.v[k],v=g.v[(k+1)%3],key=x<v?x+'/'+v:v+'/'+x
    if(!edge.has(key))edge.set(key,[])
    edge.get(key).push(x<v?1:-1)
    let c=nd(g.xyz[k],5).join(','),d=nd(g.xyz[(k+1)%3],5).join(','),key2=c<d?c+'/'+d:d+'/'+c
    if(!edges.has(key2))edges.set(key2,[])
    edges.get(key2).push(c<d?1:-1)
  }
  let s=ar(g.uv)
  ;[Math.fround,Math.f16round].forEach((fn,i)=>{let p=prec[i],x=ar(g.uv.map(q=>q.map(fn)));if(x===0)p.zero++;if(Math.abs(x)<=2e-9)p.tiny++;if(x*s<0)p.flips++})
 }
 let topo=d=>{let v=[...d.values()];return [d.size,v.filter(r=>r.length===1).length,v.filter(r=>r.length>2).length,v.filter(r=>r.length===2&&r[0]===r[1]).length]}
 assert(edge.size===val(m.g,'Edges').length)
 return {name:m.f,sha256:m.sha,bytes:m.bytes.length,version:m.doc.version,units_cm:m.settings.UnitScaleFactor[0],triangles:fs.length,vertices:m.p.length/3,bounds_m:limits(m.p).map(r=>nd(r,6)),area_m2:quant(areas,[0,.5,1],9),normal_dot:quant(dnormal,[0,.05,.5,1],6),duplicates,edges:topo(edge),geometric_edges:topo(edges),uv:prec,uv_sha256:shaFile(new Uint8Array(new Float32Array(m.q).buffer)),basis_1e3:ndiff,basis_max:+err.toFixed(8)}
}

function face33(m,f){
 let r=typeof f==='number'?planes(m)[f]:f,a=val(m.g,'LayerElementNormal/Normals'),b=val(m.g,'LayerElementNormal/NormalsIndex')
 return {xyz:r.xyz,uv:r.uv,v:r.v,nrm:[0,1,2].map(i=>forward33(m,idx3(a,b[r.f*3+i]))),orig:r.f}
}


function clipSigned34(t){
 let s=0;for(let i=0,j=t.length-1;i<t.length;j=i++)s+=t[j][0]*t[i][1]-t[j][1]*t[i][0]
 return s*.5
}
function overlap34(f,g){
 let p=f,sign=Math.sign(ar(g))
 for(let i=0;i<3;i++){
   let a=g[i],b=g[(i+1)%3],out=[]
   for(let j=0;j<p.length;j++){
    let x=p[j],y=p[(j+1)%p.length],dx=ar([a,b,x])*sign,dy=ar([a,b,y])*sign
    if(dx>=0)out.push(x)
    if((dx<0)!==(dy<0))out.push(plus(x,sub(y,x),dx/(dx-dy)))
   }
   p=out
 }
 return Math.abs(clipSigned34(p))
}

function images34(m) {
 let refs=new Set()
 function walk(n){
   for(let s of n.props||[])if(typeof s==='string'&&s.toLowerCase().endsWith('.png')){assert(!s.includes('\\')&&!s.includes('/'),'absolute image');refs.add(s)}
   for(let v of n.nodes||[])walk(v)
 }
 walk(m.doc);return [...refs].sort()
}

function check35(x,y,where='comparison'){
 if(typeof x==='number'&&typeof y==='number'){
    assert(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=1e-7,where)
 }else if(x&&typeof x==='object'){
    assert(y&&Object.keys(x).length===Object.keys(y).length,where)
    for(let [k,v]of Object.entries(x))check35(v,y[k],where+'/'+k)
 }else assert(x===y,where)
}

function checkFaces(actual,expected){
 let maxV=0,maxT=0,maxN=0,src=planes(actual)
 assert(src.length===expected.length)
 for(let [i,f]of src.entries()){
   let q=expected[i],n=unit(cross(sub(q.xyz[1],q.xyz[0]),sub(q.xyz[2],q.xyz[0])))
   maxN=Math.max(maxN,1-dot(n,f.n))
   for(let j=0;j<3;j++){
      maxV=Math.max(maxV,Math.hypot(...sub(q.xyz[j],f.xyz[j])))
      maxT=Math.max(maxT,Math.hypot(...sub(q.uv[j],f.uv[j])))
   }
 }
 assert(maxV<3e-6&&maxT<1e-7&&maxN<1e-7)
 return {triangles:src.length,maxV,maxT,maxN}
}

function seamSystem(info) {
 const start=[-4.524375,26.67,0],end=[16.906875,29.4084375,0],axis=unit(sub(end,start)),normal=[-axis[1],axis[0],0],size=Math.hypot(...sub(end,start))
 let {BakerDining:a,CampusNorthResidential:b}=info.placement
 for(let x of [a,b])for(let j=0;j<4;j++)for(let k=0;k<3;k++)assert(x[j][k]===Number(j===k))
 let displacement=[0,1,2].map(i=>b[i][3]-a[i][3])
 const convert=(p,res=false)=>{
   let q=sub(res?plus(p,displacement,1):p,start)
   return [dot(q,axis),dot(q,normal),q[2]]
 }
 function select(m,res=false){
   let selected=[]
   for(let id=0;id<m.t.length/3;id++){
      let indices=idx3(m.t,id),p=indices.map(i=>convert(idx3(m.p,i),res))
      if(p.every(a=>a[0]<-1.1)||p.every(a=>a[0]>size+1.1)||p.every(a=>a[1]<-1.53)||p.every(a=>a[1]>1.53)||p.every(a=>a[2]>9.8))continue
      let [a,b,c]=p,V=cross(sub(b,a),sub(c,a)),n=unit(V)
      selected.push({f:id,xyz:p,n,area:Math.hypot(...V)/2,w:dot(n,a)})
   }
   return {faces:selected}
 }
 function region(m){
    let strips=m.faces.filter(f=>f.xyz.every(p=>Math.abs(p[1])<.00015)&&Math.abs(f.n[1])>.9999)
    let q=[[0,0],[size,0],[size,5.8],[0,5.8]]
    return [1,-1].map(sign=>{
       let group=strips.filter(g=>g.n[1]*sign>.9999),rows=[]
       for(let g of group){
          let t=g.xyz.map(p=>[p[0],p[2]]),area=overlap34(t,[q[0],q[1],q[2]])+overlap34(t,[q[0],q[2],q[3]])
          if(area>1e-7)rows.push({id:g.f,area})
       }
       return {sign,ids:rows.map(q=>q.id),m2:rows.reduce((s,a)=>s+a.area,0)}
    })
 }
 function lines(m,stations=5,levels=[.05,.5,1.8,3.5,4.75,5.7,5.81,6.1,7,8]){
    let scene=scene32(m),rows=[]
    for(let i=0;i<stations;i++)for(let z of levels){
       let x=(i+.5)*size/stations,d=-1.5,hits=[]
       for(let j=0;j<30;j++){
          let v=scene.intersect([x,d,z],[0,1,0],1.5001-d)
          if(v.i<0)break
          d+=v.d
          hits.push([v.f.f,+d.toFixed(6),+v.f.n[1].toFixed(6)])
          d+=.0001
       }
       rows.push([i,z,hits])
    }
    return rows
 }
 return {size,start,end,normal,axis,displacement,convert,select,region,lines}
}
function seamVerified(info,get,resident,combined){
 const {size,start,end,normal,axis,displacement,convert,select,region,lines}=seamSystem(info)
 let tests=[]
 for(let t of [0,1,2]){
    let r=resident(t),ro=select(r,true),ref=get(t),standalone=get(t,'',true),joint=combined(t),s0=select(ref),s=select(standalone),w=select(joint)
    let before=region(s0),solo=region(s),paired=region(w),receiving=region(ro)
    let cut=solo[0].ids,expected=planes(standalone).filter(v=>!cut.includes(v.f))
    let retained=checkFaces(joint,expected)
    assert(cut.length===2&&JSON.stringify(cut)===JSON.stringify(info.removed[t].deleted))
    assert(solo[1].m2===0&&paired.every(q=>q.m2===0)&&receiving[0].m2===0)
    assert(Math.abs(before[0].m2-solo[0].m2)<.00001&&Math.abs(receiving[1].m2-size*5.8)<.0001)
    let wall=lines(ro),baker=lines(w),contacts=0,returns=[]
    for(let [k,[i,z,hits]]of wall.entries()){
        if(z>5.8)continue
        let keep=hits.filter(v=>Math.abs(v[1])<.0001&&v[2]<-.9999)
        assert(keep.length===1,'contact grid')
        let found=baker[k][2].filter(v=>Math.abs(v[1])<.0001)
        assert(found.every(v=>Math.abs(v[2])<.9999),'second wall')
        contacts++;if(found.length)returns.push({i,z,found})
    }
    // Use a separate, dense, offset grid on the true submitted pair's triangles for the common wall.
    let R=scene32({faces:ro.faces.filter(q=>Math.abs(q.n[1])>.9999)}),B=scene32(w)
    let count=0,dMax=0,miss=0,twice=0,wrong=0
    for(let i=0;i<353;i++)for(let j=0;j<95;j++){
       let point=[size*(i+.327)/353,-.001,5.8*(j+.517)/95],d=[0,1,0]
       let h=R.intersect(point,d,.002),u=B.intersect(point,d,.002,q=>Math.abs(q.n[1])>.9999)
       if(h.i<0)miss++;else {
         dMax=Math.max(dMax,Math.abs(h.d-.001))
         if(h.f.n[1]>-.9999)wrong++
       }
       if(u.i>=0)twice++;count++
    }
    assert(!miss&&!twice&&!wrong&&dMax<.0001)
    tests.push({tier:t,files:[r.sha,standalone.sha,joint.sha],before,solo,paired,receiving,retained,contacts,returns,wall,baker,dense:{count,miss,twice,wrong,dMax}})
 }
 return {size,start,end,normal,axis,displacement,tests}
}
function standardTail(d,doc){
 let end=doc.nodes.at(-1).end,at=end+(doc.version>=7500?25:13),base=at+20,pad=16-base%16
 assert(d.length===base+pad+140&&u32(d,d.length-140)===doc.version,'FBX padding')
 assert(d.subarray(end,at).every(x=>x===0)&&d[at]===250&&d[at+1]===188&&d[at+15]===126)
 assert(d.subarray(at+16,d.length-140).every(x=>x===0),'footer fill')
 return pad
}

function pairInput(id,layer=-1,source=false){
 let rec=id===0?single:paired
 let name=id===2?'CampusNorthResidential':'BakerDining',key='Chicago/'+name
 let map=id===2?paired.residence:source?single.original:rec.final
 let folder=source?root[3]:root[id]

 assert(folder,'ORIGINAL_ROOT must name the original Baker tree')
 let data=file=>{
   assert(file.split(/[\\/]/).length===1)
   let d=loadData(join(folder,key,file));assert(shaFile(d)===map[file],file+' hash');return d
 }
 if(layer<0){for(let f of Object.keys(map))data(f);return}
 let f=name+['','_LOD1','_LOD2'][layer]+'.fbx',bytes=data(f),sha=shaFile(bytes),ref=(id===2?paired.residence_ref:rec.source_readback)[f]
 let diff=source?null:(id===2?residential:rec).changed[f]
 if(diff)ref={...ref,sha:diff.sha256,bounds:diff.bounds_m,triangles:diff.triangles,bytes:diff.bytes,uv_sha:diff.uv_sha256}
 assert(ref.sha===sha&&bytes.length===ref.bytes)
 let raw=readMesh(bytes)
 assert(raw.length===1&&raw[0].doc.version===ref.version)
 let m=oriented33({...raw[0],bytes,ref,f,sha})
 assert(m.t.length===3*ref.triangles&&shaFile(new Uint8Array(new Float32Array(m.q).buffer))===ref.uv_sha)
 check35(images34(m),ref.images,'images')
 if(diff){standardTail(bytes,m.doc);check35(geoaudit33(m),diff,'paired readback')}
 return m
}
for(let i of [0,1,2])pairInput(i)
const proof=seamVerified(paired,(t,layer,revised)=>pairInput(0,t,!revised),t=>pairInput(2,t),t=>pairInput(1,t))
check35(proof,evidence,'C17 pair')
console.log(JSON.stringify({fixedPlacementOnly:true,tests:proof.tests.map(v=>({hits:v.contacts,dense:v.dense,wall:v.receiving[1].m2})),game:'NOT_RUN'}))

function sectionsSVG(info,get){
 let {select,size}=seamSystem(info),x=size*.43271
 function cut(q){
   let rows=[]
   for(let {xyz} of q.faces){
      let hit=[]
      for(let k=0;k<3;k++){
         let a=xyz[k],b=xyz[(k+1)%3]
         if((a[0]>x)===(b[0]>x))continue
         let t=(x-a[0])/(b[0]-a[0])
         hit.push([1,2].map(i=>a[i]+(b[i]-a[i])*t))
      }
      if(hit.length!==2)continue
      if(hit.every(p=>p[0]<-1.35)||hit.every(p=>p[0]>1.35))continue
      rows.push(hit)
   }
   return rows
 }
 let out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1152 910" width="1152" height="910">','<title>Baker Dining · Campus North Residential | fixed placement, vertical section</title>','<rect width="1152" height="910" fill="#faf9f6"/>','<g font-family="Noto Sans CJK SC,Microsoft YaHei,sans-serif" fill="#24364a">']
 function txt(a,b,label,r=16,pos="middle"){out.push('<text x="'+a+'" y="'+b+'" text-anchor="'+pos+'" font-size="'+r+'">'+label+'</text>')}
 txt(37,47,'Baker Dining × Campus North  /  固定组合与住宅试件',26,'start')
 txt(37,82,'沿接缝 '+x.toFixed(3)+' m 处垂直剖切，局部坐标以米计。右侧为住宅。各图等比例，线宽仅作区分。',17,'start')
 txt(37,112,'共墙区以浅色标记，高度为 0 至 5.80 m。下图只画主体三角形与剖面的交线。',16,'start')
 for(let t=0;t<3;t++){
   let a=cut(select(get(2,t),true)),b=cut(select(get(0,t,true))),c=cut(select(get(1,t)))
   for(let i=0;i<2;i++){
     let mid=130+184*(2*t+i),y=782,s=67
     let id='c'+t+i,fmt=v=>Number(v).toFixed(3)
     txt(mid,159,['近档','中档','远档'][t]+' · '+['原餐厅叠放','固定试件'][i],17)
     out.push('<defs><clipPath id="'+id+'"><rect x="'+(mid-86)+'" y="177" width="172" height="620"/></clipPath></defs>')
     out.push('<rect x="'+(mid-86)+'" y="177" width="172" height="620" fill="#fff"/>')
     out.push('<rect x="'+(mid-11)+'" y="'+(y-5.8*s)+'" width="22" height="'+(5.8*s)+'" fill="#f6e5ca"/>')
     for(let z of [0,1,2,3,4,5,5.8,7,8,8.92]){
       out.push('<path d="M'+(mid-86)+','+fmt(y-z*s)+'h172" stroke="#e5e8e9"/>')
       if(i===0&&t===0)txt(39,y-z*s+5,z+'',13,'end')
     }
     function stroke(rows,w,color,dash){
       let p=rows.map(h=>'M'+h.map(([d,z])=>fmt(mid+d*s)+','+fmt(y-z*s)).join('L')).join('')
       out.push('<path d="'+p+'" fill="none" clip-path="url(#'+id+')" stroke-width="'+w+'" stroke="'+color+'" stroke-dasharray="'+dash+'"/>')
     }
     stroke(a,4.5,'#246780','none')
     stroke(i?c:b,2.4,'#c55628','6 2')
     for(let u of [-1,0,1])txt(mid+u*s,818,u+'',13)
   }
 }
 out.push('<path d="M45,859h32" stroke-width="5" stroke="#246780"/><path d="M332,859h32" stroke-width="3" stroke="#c55628" stroke-dasharray="6 2"/>')
 txt(90,865,'住宅主体  /  Campus North',16,'start')
 txt(376,865,'餐厅主体  /  Baker Dining',16,'start')
 txt(654,865,'仅限给定摆位。独栋用另一个版本，保留外墙。',16,'start')
 out.push('</g></svg>')
 return out.join('\n')+'\n'
}
check35(JSON.parse(readFileSync(new URL('../20261228-baker-entrance-and-folds/fixed/placement-metres.json',import.meta.url),'utf8')),paired.placement,'placement')
assert(sectionsSVG(paired,pairInput)===readFileSync(new URL('../20261228-campus-north-bridge-and-green-roofs/section-c17.svg',import.meta.url),'utf8'),'section')
