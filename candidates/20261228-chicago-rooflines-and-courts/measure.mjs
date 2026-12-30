// Local FBX measurements in metres. Inputs must match the recorded complete file hashes.
// Read-only. Run on the reference tree and the extracted trial tree.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {inflateSync,deflateSync} from 'node:zlib'
const shaFile=d=>createHash('sha256').update(d).digest('hex')
const zblock=(d,n)=>new Uint8Array(inflateSync(d,{maxOutputLength:n}))
const loadData=file=>new Uint8Array(readFileSync(file))
const assert=(x,t="invalid FBX")=>{if(!x)throw Error(String(t))}
const root=process.argv.slice(2)
if(root.length!==3||!/^[a-zA-Z0-9_]+$/.test(root[2]))throw Error('node measure.mjs ORIGINAL_ROOT TRIAL_ROOT ASSET')
let report=JSON.parse(readFileSync(new URL('./evidence/'+root[2]+'.json',import.meta.url),'utf8'))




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

function camera34({az=0,el=0,origin,w,h,W=460,H=310}){
 let a=az*Math.PI/180,e=el*Math.PI/180,view=[Math.sin(a)*Math.cos(e),-Math.cos(a)*Math.cos(e),Math.sin(e)],x=[Math.cos(a),Math.sin(a),0],y=cross(view,x)
 return {az,el,origin,w,h:h||w*H/W,W,H,x,y,view}
}
function raster34(m,camera,opt={}){
 let {W,H,origin,x,y,view,w,h}=camera,off=opt.off||[.421,.637],count=W*H,depth=opt.depth||new Float64Array(count).fill(-Infinity),ids=opt.ids||new Int32Array(count).fill(-1)
 let U=opt.uv&&new Float32Array(count),V=opt.uv&&new Float32Array(count),dir=opt.front?1:-1
 for(let f of planes(m)){
    if(opt.keep&&!opt.keep(f)||dir>0&&dot(f.n,view)<=1.e-9)continue
    let [p,q,r]=f.xyz,loc=sub(p,origin),e1=sub(q,p),e2=sub(r,p)
    let ox=(dot(loc,x)/w+.5)*W-off[0],oy=(dot(loc,y)/h+.5)*H-off[1],ax=dot(e1,x)*W/w,ay=dot(e1,y)*H/h,bx=dot(e2,x)*W/w,by=dot(e2,y)*H/h,det=ax*by-ay*bx
    if(Math.abs(det)<1.e-10)continue
    let z0=dot(loc,view),az=dot(e1,view),bz=dot(e2,view)
    let i0=Math.max(0,Math.ceil(ox+Math.min(0,ax,bx)-1.e-7)),i1=Math.min(W-1,Math.floor(ox+Math.max(0,ax,bx)+1.e-7)),j0=Math.max(0,Math.ceil(oy+Math.min(0,ay,by)-1.e-7)),j1=Math.min(H-1,Math.floor(oy+Math.max(0,ay,by)+1.e-7))
    let id=f.f,u0=f.uv[0][0],v0=f.uv[0][1],du=f.uv[1][0]-u0,dv=f.uv[1][1]-v0,eu=f.uv[2][0]-u0,ev=f.uv[2][1]-v0
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      let u=((i-ox)*by-(j-oy)*bx)/det,v=(ax*(j-oy)-ay*(i-ox))/det
      if(u< -1.e-8||v< -1.e-8||u+v>1.00000001)continue
      let z=z0+u*az+v*bz,k=i+W*j
      if(z<=depth[k])continue
      depth[k]=z;ids[k]=id
      if(U){U[k]=u0+u*du+v*eu;V[k]=v0+u*dv+v*ev}
    }
 }
 return {depth,ids,U,V,W,H}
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
function overlapReport34(m,start=0){
 let report={}
 for(let [k,fn]of [['f32',Math.fround],['f16',Math.f16round]]){
  let faces=planes(m).map(g=>{let q=g.uv.map(p=>p.map(fn)),[a,b]=limits(q.flat(),2);return {id:g.f,q,a,b}}).sort((a,b)=>a.a[0]-b.a[0])
  let count=0,max=0,pairs=[]
  for(let i=0;i<faces.length;i++){
    let a=faces[i]
    for(let j=i+1;j<faces.length&&faces[j].a[0]<a.b[0];j++){
       let b=faces[j];if(b.a[1]>=a.b[1]||a.a[1]>=b.b[1]||Math.max(a.id,b.id)<start)continue
       let v=overlap34(a.q,b.q)
       if(v>1e-9){count++;if(v>max)max=v;if(pairs.length<6)pairs.push([a.id,b.id,+v.toFixed(10)])}
    }
  }
  report[k]={count,largest:max,pairs}
 }
 return report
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
function compute35(m,w,cam){
 let r=raster34(m,cam,{front:true}),b=raster34(w,cam,{front:true})
 return {body:r,windows:b}
}
function screen35(a,b,window){
 let ca=0,cb=0,both=0,depth=0,n=0,area=0
 let p=a.body.depth,q=b.body.depth,r=a.windows.depth,s=b.windows.depth
 for(let j=0;j<p.length;j++){
    let x=window?r[j]>p[j]+.00075:p[j]>-Infinity
    let y=window?s[j]>q[j]+.00075:q[j]>-Infinity
    if(x)ca++
    if(y)cb++
    if(x&&y){
       both++;let d=Math.abs(window?r[j]-s[j]:p[j]-q[j])
       depth+=d;if(d>.05)n++;if(d>1)area++
    }
 }
 return {ref:ca,other:cb,common:both,iou:ca+cb?+(both/(ca+cb-both)).toFixed(7):null,
     mean_abs_m:both?+(depth/both).toFixed(6):null,gt_5cm:n,gt_1m:area}
}
function compareViews35(mid,prior,trial,mw,pw,tw,cams){
 let rows=[]
 for(let c of cams){
   let cam=camera34(c),x=compute35(mid,mw,cam),y=compute35(prior,pw,cam),z=compute35(trial,tw,cam)
   let diffs=layer=>[screen35(x,y,layer),screen35(x,z,layer)]
   rows.push({cam:c,body:diffs(false),window:diffs(true),window_repeat:screen35(y,z,true)})
 }
 return rows
}
function p35(s){return {lo:s.length?Math.min(...s):null,median:quant(s,[.5])[0]??null,mean:s.length?+(s.reduce((x,y)=>x+y,0)/s.length).toFixed(6):null}}
function summarizeViews35(rows){
 return Object.fromEntries(['body','window'].map(k=>[k,[0,1].map(j=>p35(rows.map(v=>v[k][j].iou).filter(x=>x!=null)))]))
}
function views35(config,mid,prior,trial,mw,pw,tw){
 let {origin,w,W,H,rings,locals}=config
 let standard=rings.flatMap(el=>Array.from({length:8},(_,j)=>({az:j*45,el,origin,w,W,H})))
 let data=compareViews35(mid,prior,trial,mw,pw,tw,[...standard,...locals])
 return {standard:summarizeViews35(data.slice(0,standard.length)),locals:summarizeViews35(data.slice(standard.length)),rows:data}
}
function link32(xs){let out=new Uint8Array(xs.reduce((s,x)=>s+x.length,0)),n=0;for(let x of xs){out.set(x,n);n+=x.length}return out}

function crc32(d){let q=0xffffffff,b=new Uint32Array(256);for(let i=0;i<256;i++){let x=i;for(let k=0;k<8;k++)x=x&1?(x>>>1)^0xedb88320:x>>>1;b[i]=x}for(let i=0;i<d.length;i++)q=(q>>>8)^b[(q^d[i])&255];return (q^0xffffffff)>>>0}

function chunks34(d){
 let view=new DataView(d.buffer,d.byteOffset,d.byteLength),v=[],beg=d.length,end=0
 for(let i=8;i<d.length;){
   let n=view.getUint32(i),k=str(d,i+4,4);assert(n+i+12<=d.length&&view.getUint32(i+8+n)===crc32(d.subarray(i+4,i+8+n)))
   if(k==='IDAT'){if(!v.length)beg=i;end=i+12+n;v.push(d.slice(i+8,i+8+n))}
   i+=12+n
 }
 return {a:d.subarray(0,beg),b:d.subarray(end),z:link32(v),W:view.getUint32(16),H:view.getUint32(20),c:({2:3,6:4})[d[25]]}
}

function png34(d){
 let {W,H,c,z}=chunks34(d)
 assert(c&&d[24]===8&&!d[26]&&!d[27]&&!d[28]&&W*H<3.4e7)
 let w=W*c,v=zblock(z,(w+1)*H),colors=new Uint8Array(H*w),j=0
 for(let i=0;i<H;i++){
   let t=v[j++];assert(t<5)
   for(let k=0;k<w;k++){
    let o=i*w+k,a=k>=c?colors[o-c]:0,b=i?colors[o-w]:0,f=i&&k>=c?colors[o-w-c]:0,p=v[j++]
    if(t===1)p+=a;if(t===2)p+=b;if(t===3)p+=(a+b)>>>1
    if(t===4){let r=a+b-f,x=Math.abs(r-a),y=Math.abs(r-b),z=Math.abs(r-f);p+=x<=y&&x<=z?a:y<=z?b:f}
    colors[o]=p
   }
 }
 const pixel=(x,y)=>Array.from(colors.subarray((y*W+x)*c,(y*W+x+1)*c))
 const sample=(u,v)=>{let a=W*u-.5,b=(1-v)*H-.5,i=Math.floor(a),j=Math.floor(b),p=a-i,q=b-j
   function wrap(x,y){return pixel((x+W)%W,(y+H)%H)}
   let low=add(mul(wrap(i,j),1-p),mul(wrap(i+1,j),p)),high=add(mul(wrap(i,j+1),1-p),mul(wrap(i+1,j+1),p));return add(mul(low,1-q),mul(high,q))
 }
 return {W,H,c,colors,pixel,sample}
}


function commonPlanes39(m,eps=.00002,start=0){
 let fs=planes(m),r={same_count:0,same_m2:0,opposite_count:0,opposite_m2:0,added_same:0,added_opposite:0,examples:[]}
 for(let [i,f] of fs.entries()){
  let [a,b,c]=f.xyz,u=f.n.map(Math.abs),k=u.indexOf(Math.max(...u)),p=t=>t.map(v=>[v[(k+1)%3],v[(k+2)%3]]),set=p(f.xyz)
  for(let j=0;j<i;j++){
    let g=fs[j],h=dot(g.n,f.n)
    if(Math.abs(h)<.99999995||!g.xyz.every(x=>Math.abs(dot(x,f.n)-f.w)<eps)||!f.xyz.every(x=>Math.abs(dot(x,g.n)-g.w)<eps))continue
    let area=overlap34(set,p(g.xyz))/u[k]
    if(area<=.0000001)continue
    let tag=h>0?'same':'opposite'
    r[tag+'_count']++;r[tag+'_m2']+=area
    if(i>=start){r['added_'+tag]++;if(r.examples.length<8)r.examples.push([j,i,tag,area])}
  }
 }
 return r
}
function newTopology39(m,first){
 let fs=planes(m).slice(first),d=new Map,parts=[],vis=new Set,queue=[]
 for(let f of fs)for(let i=0;i<3;i++){
   let a=f.v[i],b=f.v[(i+1)%3],k=a<b?a+'/'+b:b+'/'+a
   if(!d.has(k))d.set(k,[])
   d.get(k).push([f,a<b?1:-1])
 }
 let tally=[0,0,0,0]
 let neighbors=new Map()
 for(let [k,v]of d){
   tally[0]++
   if(v.length===1)tally[1]++;else if(v.length>2)tally[2]++;else if(v[0][1]===v[1][1])tally[3]++
   for(let [f]of v){
     if(!neighbors.has(f.f))neighbors.set(f.f,[])
     neighbors.get(f.f).push(...v.map(([q])=>q))
   }
 }
 for(let g of fs){
   if(vis.has(g.f))continue
   queue=[g];let group=[]
   while(queue.length){
     let q=queue.pop();if(vis.has(q.f))continue;vis.add(q.f)
     group.push(q);queue.push(...neighbors.get(q.f))
   }
   let [a,b]=limits(group.flatMap(f=>f.xyz.flat())),v=0
   for(let f of group){let t=f.xyz.map(p=>sub(p,a));v+=dot(t[0],cross(t[1],t[2]))/6}
   parts.push({first:g.f,triangles:group.length,box:[a,b],relative_signed_sum_m3:+v.toFixed(6)})
 }
 return {edges:tally,components:parts}
}
function space38(m,W,margin=0){
 let used=new Uint8Array(W*W),arr=planes(m)
 for(let f of arr){
   let [a,b,c]=f.uv.map(p=>p.map(z=>z*W)),d=Math.sign(ar([a,b,c]))
   let points=[a,b,c],l=points.map((p,i)=>{
      let r=points[(i+1)%3],x=(p[1]-r[1])*d,y=(r[0]-p[0])*d
      return [x,y,x*p[0]+y*p[1]-(Math.abs(x)+Math.abs(y))*(.509+margin)]
   })
   let left=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])-1-margin)),right=Math.min(W-1,Math.ceil(Math.max(a[0],b[0],c[0])+margin)),
     down=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])-1-margin)),up=Math.min(W-1,Math.ceil(Math.max(a[1],b[1],c[1])+margin))
   for(let j=down;j<=up;j++){
     let lo=left,hi=right
     for(let k=0;k<3;k++){
        let [x,y,t]=l[k],q=t-y*(j+.5)
        if(x>0)lo=Math.max(lo,Math.ceil(q/x-.5))
        else if(x<0)hi=Math.min(hi,Math.floor(q/x-.5))
        else if(q>0)hi=-1
     }
     if(lo<=hi)used.fill(1,j*W+lo,j*W+hi+1)
   }
 }
 return {used}
}


function sample52(tex,u,v,c=3){
 const {W,H,colors,c:C}=tex
 if(c>=C)return c===3?255:0
 let a=u*W-.5,b=(1-v)*H-.5,i=Math.floor(a),j=Math.floor(b),x=a-i,y=b-j
 let x0=(i+W)%W,x1=(i+1+W)%W,y0=(j+H)%H*W,y1=(j+H+1)%H*W
 return (1-y)*((1-x)*colors[(x0+y0)*C+c]+x*colors[(x1+y0)*C+c])+y*((1-x)*colors[(x0+y1)*C+c]+x*colors[(x1+y1)*C+c])
}

function collisions53(m,first,eps=.00002){
 let all=planes(m),boxes=all.map(q=>limits(q.xyz.flat())),pairs=[]
 let IDs=boxes.map((v,i)=>i).sort((a,b)=>boxes[a][0][0]-boxes[b][0][0])
 for(let i=first;i<all.length;i++){
    let [a,b]=boxes[i],p=all[i],r=p.n.map(Math.abs),k=r.indexOf(Math.max(...r))
    let project=x=>x.xyz.map(v=>[v[(k+1)%3],v[(k+2)%3]])
    for(let j of IDs){
       let [c,d]=boxes[j]
       if(c[0]>b[0]+eps)break
       if(i<=j||d[0]<a[0]-eps||c[1]>b[1]+eps||c[2]>b[2]+eps||d[1]<a[1]-eps||d[2]<a[2]-eps)continue
       let q=all[j],h=dot(p.n,q.n)
       if(Math.abs(h)<.99999995||!p.xyz.every(x=>Math.abs(dot(x,q.n)-q.w)<eps)||!q.xyz.every(x=>Math.abs(dot(x,p.n)-p.w)<eps))continue
       let area=overlap34(project(p),project(q))/r[k]
       if(area>1e-7)pairs.push({i,j,area,dot:h})
    }
 }
 return pairs
}
function screen52(m,camera,opt={}){
 let {W,H,origin,x,y,view,w,h}=camera,off=opt.off||[.421,.637],count=W*H,depth=opt.depth||new Float64Array(count).fill(-Infinity),ids=opt.ids||new Int32Array(count).fill(-1)
 let U=opt.uv&&new Float32Array(count),V=opt.uv&&new Float32Array(count),dir=opt.front?1:-1
 for(let f of planes(m)){
    if(opt.keep&&!opt.keep(f)||dir>0&&(f.n[0]*view[0]+f.n[1]*view[1]+f.n[2]*view[2])<=1.e-9)continue
    let p=f.xyz[0],q=f.xyz[1],r=f.xyz[2]
    let loc0=p[0]-origin[0],loc1=p[1]-origin[1],loc2=p[2]-origin[2]
    let e10=q[0]-p[0],e11=q[1]-p[1],e12=q[2]-p[2],e20=r[0]-p[0],e21=r[1]-p[1],e22=r[2]-p[2]
    let ox=((loc0*x[0]+loc1*x[1]+loc2*x[2])/w+.5)*W-off[0],oy=((loc0*y[0]+loc1*y[1]+loc2*y[2])/h+.5)*H-off[1],ax=(e10*x[0]+e11*x[1]+e12*x[2])*W/w,ay=(e10*y[0]+e11*y[1]+e12*y[2])*H/h,bx=(e20*x[0]+e21*x[1]+e22*x[2])*W/w,by=(e20*y[0]+e21*y[1]+e22*y[2])*H/h,det=ax*by-ay*bx
    if(Math.abs(det)<1.e-10)continue
    let z0=(loc0*view[0]+loc1*view[1]+loc2*view[2]),az=(e10*view[0]+e11*view[1]+e12*view[2]),bz=(e20*view[0]+e21*view[1]+e22*view[2])
    let i0=Math.max(0,Math.ceil(ox+Math.min(0,ax,bx)-1.e-7)),i1=Math.min(W-1,Math.floor(ox+Math.max(0,ax,bx)+1.e-7)),j0=Math.max(0,Math.ceil(oy+Math.min(0,ay,by)-1.e-7)),j1=Math.min(H-1,Math.floor(oy+Math.max(0,ay,by)+1.e-7))
    let id=f.f,u0=f.uv[0][0],v0=f.uv[0][1],du=f.uv[1][0]-u0,dv=f.uv[1][1]-v0,eu=f.uv[2][0]-u0,ev=f.uv[2][1]-v0
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      let u=((i-ox)*by-(j-oy)*bx)/det,v=(ax*(j-oy)-ay*(i-ox))/det
      if(u< -1.e-8||v< -1.e-8||u+v>1.00000001)continue
      let z=z0+u*az+v*bz,k=i+W*j
      if(z<=depth[k])continue
      if(opt.cut&&opt.cut(u0+u*du+v*eu,v0+u*dv+v*ev))continue
      depth[k]=z;ids[k]=id
      if(U){U[k]=u0+u*du+v*eu;V[k]=v0+u*dv+v*ev}
    }
 }
 return {depth,ids,U,V,W,H}
}

function lit52(m,w,shot,tex,nmap,options={}){
 let ratio=options.scale??2,W=shot.W,H=shot.H,cam=camera34({...shot,W:W*ratio,H:H*ratio}),count=cam.W*cam.H
 let cut=(u,v)=>sample52(tex,u,v)<127.5
 let body=screen52(m,cam,{front:true,uv:true,cut}),windows=w&&!shot.bare?screen52(w,cam,{front:true}):null
 let list=planes(m),sky=unit(options.sun||[.31,-.53,.77]),views=[],pixels=new Uint8Array(3*W*H),z=body.depth
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    let rgb=[0,0,0]
    for(let k=0;k<ratio;k++)for(let l=0;l<ratio;l++){
       let ix=i*ratio+l,iy=j*ratio+k,g=ix+cam.W*iy,id=body.ids[g],a=body.U[g],b=body.V[g]
       if(windows&&windows.depth[g]>body.depth[g]+.0007){rgb[0]+=50;rgb[1]+=91;rgb[2]+=114;continue}
       if(id<0){rgb[0]+=231;rgb[1]+=236;rgb[2]+=239;continue}
       let t=list[id],n=t.n
       let intensity=.52+.54*Math.max(0,dot(n,sky))+.096*Math.max(0,n[2])+.06*Math.max(0,dot(cam.view,n))
       let d0=7*shot.w/cam.W
       if(ix>0&&z[g-1]-z[g]>d0)intensity*=.93
       if(iy+1<cam.H&&z[g+cam.W]-z[g]>d0)intensity*=.93
       for(let c=0;c<3;c++)rgb[c]+=sample52(tex,a,b,c)*intensity
    }
    let k=3*(i+W*(H-1-j));for(let c=0;c<3;c++)pixels[k+c]=Math.min(255,Math.max(0,Math.round(rgb[c]/ratio**2)))
 }
 return {pixels,W,H}
}

function verifyViews55(info,get,texture,sheet){
 let views=info.view_files.map(sheet),count=0,max=0,bad=0,total=0
 for(let l of [0,1,2])for(let trial of [0,1]){
    let m=get(l,'',trial),win=glass127(get,info.base,l,trial,info.config),base=texture('BaseColor',trial,l!==2)
    for(let [i,list]of info.combinations.entries())for(let [j,[layer,changed]]of list.entries()){
       if(l!==layer||trial!==changed)continue
       let pic=views[i]
       for(let [y,cam]of info.cameras[i].entries()){
          let image=lit52(m,win,cam,base,null,{scale:2,sun:[-.54,-.52,.71]})
          assert(pic.c===3&&pic.W===3*(image.W+6)-6&&pic.H===3*(image.H+6)-6)
          for(let r=0;r<image.H;r++){
             let o=3*((y*(image.H+6)+r)*pic.W+j*(image.W+6)),p=3*image.W*r
             for(let t=0;t<3*image.W;t++){
                let v=Math.abs(image.pixels[p+t]-pic.colors[o+t]);total++;if(v){bad++;max=Math.max(max,v)}
             }
          }
          count++
       }
    }
 }
 assert(count===info.view_files.length*9&&bad<=total*.00001,'view drift')
 return {count,total,bad,max}
}


function iq72(flat,u=1){
 let totals={faces:flat.length,zeros:0,small:0,inv:0,intersections:0,max_area:0},bad=new Set,pairs=[]
 let list=[]
 for(let i=0;i<flat.length;i++){
   let f=flat[i],q=f.q||f.uv,area=ar(q)
   if(Math.abs(area)<=2.0e-9*u*u){bad.add(i);totals.small++}
   if(area===0)totals.zeros++
   if(area*f.sign<0){totals.inv++;bad.add(i)}
   let [a,b]=limits(q.flat(),2);list.push({i,q,a,b,l:f.l})
 }
 list.sort((a,b)=>a.a[0]-b.a[0])
 for(let i=0;i<list.length;i++){
   let a=list[i]
   for(let j=i+1;j<list.length&&list[j].a[0]<a.b[0];j++){
       let b=list[j];if(a.l!==b.l||b.a[1]>=a.b[1]||a.a[1]>=b.b[1])continue
       if(!ar(a.q)||!ar(b.q))continue
       let v=overlap34(a.q,b.q)/(u*u)
       if(v>1.e-9){totals.intersections++;totals.max_area=Math.max(totals.max_area,v);bad.add(a.i);bad.add(b.i);pairs.push([a.i,b.i])}
   }
 }
 return {totals,bad,pairs}
}
function aq72(m){
 let faces=planes(m).map(g=>({sign:Math.sign(ar(g.uv)),l:0,uv:g.uv.map(p=>p.map(Math.fround))}))
 return {raw:iq72(faces).totals,half:iq72(faces.map(g=>({...g,q:g.uv.map(v=>v.map(Math.f16round))}))).totals}
}
function contact11(m,eps=.00002,start=0){
 let fs=planes(m),r={same_count:0,same_m2:0,opposite_count:0,opposite_m2:0,added_same:0,added_opposite:0,examples:[]}
 let L=fs.map(f=>({f,b:limits(f.xyz.flat())})).sort((a,b)=>a.b[0][0]-b.b[0][0])
 for(let i=0;i<L.length;i++){
   let {f,b}=L[i],A=f.f,u=f.n.map(Math.abs),k=u.indexOf(Math.max(...u)),p=t=>t.map(v=>[v[(k+1)%3],v[(k+2)%3]]),set=null
   for(let j=i+1;j<L.length;j++){
      let {f:g,b:c}=L[j]
      if(c[0][0]>b[1][0]+eps)break
      if(c[0][1]>b[1][1]+eps||b[0][1]>c[1][1]+eps||c[0][2]>b[1][2]+eps||b[0][2]>c[1][2]+eps)continue
      let h=dot(g.n,f.n)
      if(Math.abs(h)<.99999995||!g.xyz.every(x=>Math.abs(dot(x,f.n)-f.w)<eps)||!f.xyz.every(x=>Math.abs(dot(x,g.n)-g.w)<eps))continue
      let first=A>g.f?p(g.xyz):(set??=p(f.xyz)),second=A>g.f?(set??=p(f.xyz)):p(g.xyz)
      let area=overlap34(first,second)/u[k]
      if(area<=.0000001)continue
      let tag=h>0?'same':'opposite'
      r[tag+'_count']++;r[tag+'_m2']+=area
      if(A>=start||g.f>=start){r['added_'+tag]++;r.examples.push([Math.min(A,g.f),Math.max(A,g.f),tag,area])}
   }
 }
 return r
}
// Preserve the perimeter, every corner pair and the mapping on planar, affine charts.
function chart8(group,strip=false){
 let nodes=[],ids=new Map(),edges=new Map()
 for(let f of group){
    const face=f.xyz.map((p,j)=>{
      let v=f.v?.[j],uv=f.uv[j],k=p.join(',')+'/'+uv.join(',')
      if(!ids.has(k)){ids.set(k,nodes.length);nodes.push({v,p,uv})}
      return ids.get(k)
    })
    for(let j=0;j<3;j++){
      let a=face[j],b=face[(j+1)%3]
      if(!edges.delete(b+'/'+a)){assert(!edges.has(a+'/'+b));edges.set(a+'/'+b,[a,b])}
    }
 }
 let e=new Map(edges.values()),P=[]
 if(e.size!==edges.size||nodes.length!==e.size||e.size<3)return null
 let v=edges.values().next().value[0],initial=v
 while(e.has(v)){P.push(nodes[v]);let t=e.get(v);e.delete(v);v=t}
 if(e.size||v!==initial)return null
 return P
}
function tri8(P,normal,sign,section='tri',force=null){
 const N=P.length,d=normal.map(Math.abs),k=d.indexOf(Math.max(...d))
 const spaces=[P.map(o=>[o.p[(k+1)%3],o.p[(k+2)%3]]),P.map(o=>o.uv.map(Math.fround)),P.map(o=>o.uv.map(Math.f16round))]
 const signs=[Math.sign(normal[k]),sign,sign]
 const score=(a,b,c)=>{
   let q=1
   for(let i=0;i<3;i++){
     let s=spaces[i],x=s[a],y=s[b],z=s[c],A=ar([x,y,z])*signs[i]
     if(A<=(i===0?2e-10:2.01e-9))return -1
     let E=0;for(let j of [0,1])E+=(x[j]-y[j])**2+(x[j]-z[j])**2+(y[j]-z[j])**2
     q=Math.min(q,A/E)
   }
   return q
 }
 let R=Array.from({length:N},()=>new Float64Array(N)),E=Array.from({length:N},()=>new Int32Array(N))
 for(let i=0;i<N-1;i++)R[i][i+1]=1
 for(let step=2;step<N;step++)for(let a=0;a+step<N;a++){
   let c=a+step,best=0
   for(let b=a+1;b<c;b++){
     let val=Math.min(R[a][b],R[b][c]);if(val<=best)continue
     let q=Math.min(val,score(a,b,c))
     if(q>best){E[a][c]=b;best=q}
   }
   R[a][c]=best
 }
 if(!R[0][N-1])return null
 let out=[],topology=[]
 function add(a,b,c){
   let r=[P[a],P[b],P[c]]
   assert(score(a,b,c)>0,'retile triangle')
   out.push({xyz:r.map(x=>x.p),uv:r.map(x=>x.uv),section});topology.push([a,b,c])
 }
 function fill(a,c){
   if(a+1===c)return
   let b=E[a][c];add(a,b,c);fill(a,b);fill(b,c)
 }
 if(force){for(let f of force)add(...f)}else fill(0,N-1)
 return {out,topology,score:R[0][N-1]}
}
function surfaces15(out){
 return {faces:out.map((r,f)=>{
  let [a,b,c]=r.xyz,h=cross(sub(b,a),sub(c,a)),n=unit(h),area=Math.hypot(...h)*.5
  return {...r,f,n,area,w:dot(n,a)}
 })}
}

function paneCheck9(m,w,bands=8,old=false){
 let body=scene32(m),total=0,area=0,gap=[],fails=0,worst=[],misses=[],proud=0,buried=0,far=0,wall=0,near=0,points=0,fp=0
 for(let f of planes(w)){
   let v=0,m=0,c=0
   for(let i=0;i<bands;i++)for(let j=0;i+j<bands;j++){
     let r=(i+.291)/bands,s=(j+.373)/bands,p=rayBlend32(f.xyz,r,s),d=mul(f.n,-1),h=body.intersect(plus(p,f.n,.00001),d,.4,(g)=>dot(g.n,f.n)>.82)
     total++;c++
     if(h.i<0){m++;if(misses.length<6)misses.push([f.f,nd(p,6)]);continue}
     let delta=h.d-.00001
     gap.push(delta)
     if(delta<.001){near++;if(worst.length<6)worst.push([f.f,h.i,delta])}
     if(delta>.05)far++
     if(delta>.20)v++
     if(!old&&delta>.05)fp++
     let front=body.intersect(plus(p,f.n,.0004),f.n,.40,(g)=>dot(g.n,f.n)>.35)
     if(front.i>=0){proud++;if(front.d<.001)buried++}
   }
   fails+=m;wall+=f.area*m/c;points+=v;area+=f.area
 }
 return {triangles:planes(w).length,area,total,fails,wall,misses,worst,near,far,points,proud,buried,gap:quant(gap,[0,.05,.5,.95,1],8)}
}

function segments52(body,win,tolerance=.0001){
 let M=planes(body),W=planes(win),keys=new Map()
 let each=(f,cb)=>{
   let [a,b]=limits(f.xyz.flat()),lo=a.map(x=>Math.floor((x-.001)*.5)),hi=b.map(x=>Math.floor((x+.001)*.5))
   for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++)cb((x*2048+y)*2048+z)
 }
 for(let f of M)each(f,k=>{if(!keys.has(k))keys.set(k,[]);keys.get(k).push(f.f)})
 let reports=[]
 for(let g of W){
   let [a,b]=limits(g.xyz.flat()),h=g.w,n=g.n
   let walls=new Set()
   each(g,k=>{for(let i of keys.get(k)||[])walls.add(i)})
   let cuts=g.xyz.map((p,j)=>{let v=unit(cross(n,sub(g.xyz[(j+1)%3],p)));return [v,dot(v,p)]})
   for(let i of walls){
     let f=M[i],Q=f.xyz
     if(!f||Math.abs(dot(f.n,n))>.99999999)continue
     if(a.some((l,j)=>Q.every(p=>p[j]<l-tolerance)||Q.every(p=>p[j]>b[j]+tolerance)))continue
     let zd=Q.map(p=>dot(n,p)-h)
     if(Math.max(...zd)<=tolerance||Math.min(...zd)>=-tolerance)continue
     let xd=g.xyz.map(p=>dot(f.n,p)-f.w)
     if(Math.max(...xd)<=tolerance||Math.min(...xd)>=-tolerance)continue
     let P=[]
     for(let j=0;j<3;j++){
        let k=(j+1)%3,z=zd[j]
        if(z===0)P.push(Q[j])
        if(z*zd[k]<0)P.push(plus(Q[j],sub(Q[k],Q[j]),z/(z-zd[k])))
     }
     if(P.length!==2)continue
     let [p,q]=P,ok=true
     for(let [u,d]of cuts){
        let x=dot(p,u)-d,y=dot(q,u)-d
        if(x<tolerance&&y<tolerance){ok=false;break}
        if(x*y<0){
            let t=plus(p,sub(q,p),x/(x-y))
            if(x<0)p=t;else q=t
        }
     }
     if(ok&&Math.hypot(...sub(p,q))>tolerance){
       let type=Math.abs(f.n[2])<.001?'side':Math.abs(f.n[2])>.99999?'flat':'slope'
       reports.push({body:f.f,win:g.f,p,q,type,length:Math.hypot(...sub(p,q))})
     }
   }
 }
 return reports
}
function cross37(m,w){
 let mx=planes(m).length
 let F=[...planes(m),...planes(w).map(f=>({...f,f:f.f+mx}))].map(f=>{
    let vn=f.n,q=[-vn[1],vn[0]],t=f.xyz.map(x=>x[0]*q[0]+x[1]*q[1])
    return {f,a:Math.min(...t),b:Math.max(...t),q,t,box:limits(f.xyz.flat())}
 }).sort((a,b)=>a.box[0][0]-b.box[0][0])
 let signs=[],eps=.0001
 for(let i=0;i<F.length;i++){
    let A=F[i],s=A.f.n,bb=A.box
    for(let j=i+1;j<F.length;j++){
       let B=F[j],r=B.f.n,c=B.box
       if(c[0][0]>=bb[1][0]+eps)break
       if((A.f.f>=mx)===(B.f.f>=mx))continue
       if(c[0][1]>bb[1][1]+eps||c[1][1]<bb[0][1]-eps||c[0][2]>bb[1][2]-eps||c[1][2]<bb[0][2]+eps)continue
       if(Math.abs(s[2])+Math.abs(r[2])>.001)continue
       let det=s[0]*r[1]-s[1]*r[0]
       if(Math.abs(det)<.001)continue
       let x=(A.f.w*r[1]-B.f.w*s[1])/det,y=(B.f.w*s[0]-A.f.w*r[0])/det
       function zext(C){
          let t=x*C.q[0]+y*C.q[1]
          if(t<=C.a+eps||t>=C.b-eps)return null
          let Z=[]
          for(let a=0;a<3;a++){
             let b=(a+1)%3,h=C.t[a]-t,k=C.t[b]-t
             if(h*k<=0&&h!==k)Z.push(C.f.xyz[a][2]+(C.f.xyz[b][2]-C.f.xyz[a][2])*h/(h-k))
          }
          return [Math.min(...Z),Math.max(...Z)]
       }
       let z=zext(A),w=zext(B)
       if(z&&w&&Math.max(w[0],z[0])<Math.min(w[1],z[1])-eps)
        signs.push([A.f.f,B.f.f,x,y,Math.max(w[0],z[0]),Math.min(w[1],z[1])])
    }
 }
 return signs.map(([a,b,...s])=>a>=mx?[b,a-mx,...s]:[a,b-mx,...s])
}
function paneMeets14(m){
 let F=planes(m).map(f=>{
    let vn=f.n,q=[-vn[1],vn[0]],t=f.xyz.map(x=>x[0]*q[0]+x[1]*q[1])
    return {f,a:Math.min(...t),b:Math.max(...t),q,t,box:limits(f.xyz.flat())}
 }).sort((a,b)=>a.box[0][0]-b.box[0][0])
 let signs=[],eps=.0001
 for(let i=0;i<F.length;i++){
    let A=F[i],s=A.f.n,bb=A.box
    for(let j=i+1;j<F.length;j++){
       let B=F[j],r=B.f.n,c=B.box
       if(c[0][0]>=bb[1][0]+eps)break
       if(c[0][1]>bb[1][1]+eps||c[1][1]<bb[0][1]-eps||c[0][2]>bb[1][2]-eps||c[1][2]<bb[0][2]+eps)continue
       if(Math.abs(s[2])+Math.abs(r[2])>.001)continue
       let det=s[0]*r[1]-s[1]*r[0]
       if(Math.abs(det)<.001)continue
       let x=(A.f.w*r[1]-B.f.w*s[1])/det,y=(B.f.w*s[0]-A.f.w*r[0])/det
       function zext(C){
          let t=x*C.q[0]+y*C.q[1]
          if(t<=C.a+eps||t>=C.b-eps)return null
          let Z=[]
          for(let a=0;a<3;a++){
             let b=(a+1)%3,h=C.t[a]-t,k=C.t[b]-t
             if(h*k<=0&&h!==k)Z.push(C.f.xyz[a][2]+(C.f.xyz[b][2]-C.f.xyz[a][2])*h/(h-k))
          }
          return [Math.min(...Z),Math.max(...Z)]
       }
       let z=zext(A),w=zext(B)
       if(z&&w&&Math.max(w[0],z[0])<Math.min(w[1],z[1])-eps)
        signs.push([A.f.f,B.f.f,x,y,Math.max(w[0],z[0]),Math.min(w[1],z[1])])
    }
 }
 return signs
}
function profile(m,g,z){
 let {step,W,H,origin,off}=g
 let P=[W,H].map(n=>[new Float64Array(n).fill(Infinity),new Float64Array(n).fill(-Infinity)])
 let length=0,edges=0
 for(let f of planes(m)){
   let s=[],paint=m.mask?.marked.has(f.f)
   for(let j=0;j<3;j++){
     let p=f.xyz[j],q=f.xyz[(j+1)%3]
     if((p[2]<z)===(q[2]<z))continue
     let t=(z-p[2])/(q[2]-p[2]),D=plus(p,sub(q,p),t)
     if(paint){let u=f.uv[j],v=f.uv[(j+1)%3];D.push(...plus(u,sub(v,u),t))}
     s.push(D)
   }
   if(s.length!==2)continue
   edges++;length+=Math.hypot(s[0][0]-s[1][0],s[0][1]-s[1][1])
   for(let i=0;i<2;i++){
     let n=i?H:W,x0=origin[i]+(off[i]-n/2)*step,a=s[0],b=s[1]
     if(a[i]>b[i]){a=s[1];b=s[0]}
     if(b[i]-a[i]<1e-10)continue
     let left=Math.max(0,Math.ceil((a[i]-x0)/step)),right=Math.min(n-1,Math.floor((b[i]-x0)/step))
     for(let k=left;k<=right;k++){
        let t=(x0+k*step-a[i])/(b[i]-a[i]),y=a[1-i]+(b[1-i]-a[1-i])*t
        if(paint&&m.mask.masked(a[3]+(b[3]-a[3])*t,a[4]+(b[4]-a[4])*t))continue
        if(y<P[i][0][k])P[i][0][k]=y
        if(y>P[i][1][k])P[i][1][k]=y
     }
   }
 }
 return {P,edges,length:+length.toFixed(4)}
}
function contourStats(ms,grid,pairs=[[0,1],[1,2]],levels=[.0157,.0751,.2503,1.2001]){
 return levels.map(z=>{
    let data=ms.map(m=>profile(m,grid,z))
    let stats=pairs.map(([i,j])=>{
      let p=data[i].P,q=data[j].P,matched=0,absent=0,extra=0,diff=[],gt02=0,gt05=0,peak=-1,at=null,sum=0
      for(let axis of [0,1])for(let side of [0,1])for(let [k,a]of p[axis][side].entries()){
        let b=q[axis][side][k]
        if(!isFinite(a)&&!isFinite(b))continue
        if(!isFinite(a)){extra++;continue}
        if(!isFinite(b)){absent++;continue}
        matched++
        let d=Math.abs(a-b)
        diff.push(d);sum+=d
        if(d>.02)gt02++
        if(d>.05)gt05++
        if(d>peak){
          let n=p[axis][side].length
          peak=d;at={axis,side,along:+(grid.origin[axis]+grid.step*(k+grid.off[axis]-n/2)).toFixed(5),extreme:nd([a,b],5)}
        }
      }
      return {pair:''+i+j,matched,absent,extra,gt02,gt05,mean:matched?+(sum/matched).toFixed(6):null,abs_m:quant(diff,[.5,.95,.99,1],6),at}
    })
    return {z,edges:data.map(v=>v.edges),length:data.map(v=>v.length),stats}
 })
}
function gridSpec(ms,off=[.321752,.64196]){
 let [p,q]=limits(ms.flatMap(m=>limits(m.p).flat()))
 let w=q[0]-p[0],h=q[1]-p[1],step=Math.max(.036,Math.ceil(1000*Math.max(Math.sqrt(w*h/520000),Math.max(w,h)/1340))/1000)
 let W=Math.ceil(w/step)+4,H=Math.ceil(h/step)+4,origin=[(q[0]+p[0])/2,(q[1]+p[1])/2,0]
 return {W,H,origin,w:W*step,h:H*step,step,off}
}
function topAndBottom(m,grid){
 let {W,H,w,h,origin,step,off}=grid
 let u=new Float64Array(W*H).fill(-Infinity),d=new Float64Array(W*H).fill(Infinity)
 let uf=new Int32Array(W*H).fill(-1),df=new Int32Array(W*H).fill(-1)
 let x0=origin[0]+step*(off[0]-W/2),y0=origin[1]+step*(off[1]-H/2)
 for(let f of planes(m)){
    let paint=m.mask?.marked.has(f.f)
    let [a,b,c]=f.xyz,X=(a[0]-x0)/step,Y=(a[1]-y0)/step
    let x=(b[0]-a[0])/step,y=(b[1]-a[1])/step,p=(c[0]-a[0])/step,q=(c[1]-a[1])/step
    let det=x*q-y*p,dx=b[2]-a[2],dy=c[2]-a[2]
    if(Math.abs(det)<1.e-10)continue
    let x1=Math.max(0,Math.ceil(X+Math.min(0,x,p)-1e-7)),x2=Math.min(W-1,Math.floor(X+Math.max(0,x,p)+1e-7))
    let y1=Math.max(0,Math.ceil(Y+Math.min(0,y,q)-1e-7)),y2=Math.min(H-1,Math.floor(Y+Math.max(0,y,q)+1e-7))
    for(let j=y1;j<=y2;j++)for(let i=x1;i<=x2;i++){
       let A=((i-X)*q-(j-Y)*p)/det,B=(x*(j-Y)-y*(i-X))/det
       if(A< -1.e-8||B< -1.e-8||A+B>1.00000001)continue
       if(paint){
         let [L,T,R]=f.uv
         if(m.mask.masked(L[0]+A*(T[0]-L[0])+B*(R[0]-L[0]),L[1]+A*(T[1]-L[1])+B*(R[1]-L[1])))continue
       }
       let z=a[2]+A*dx+B*dy,k=i+W*j
       if(z>u[k]){u[k]=z;uf[k]=f.f}
       if(z<d[k]){d[k]=z;df[k]=f.f}
    }
 }
 return {u,d,df,uf}
}
function summarizePatches(mask,kinds,g,A,B,L,R){
 let {W,H,origin,off,step}=g,results=[],seen={},queue=new Int32Array(mask.length)
 let pos=(x,y)=>[origin[0]+(x+off[0]-W/2)*step,origin[1]+(y+off[1]-H/2)*step]
 for(let p=0;p<mask.length;p++){
    let mark=mask[p];if(!mark)continue
    let first=0,last=1,left=W,right=-1,low=H,top=-1,gap=-1,at=p
    queue[0]=p;mask[p]=0
    while(first<last){
       let k=queue[first++],x=k%W,y=(k/W)|0
       if(x<left)left=x;if(x>right)right=x;if(y<low)low=y;if(y>top)top=y
       let delta=isFinite(A[k])&&isFinite(B[k])?Math.abs(A[k]-B[k]):0
       if(delta>gap+1e-9){gap=delta;at=k}
       if(x>0&&mask[k-1]===mark){queue[last++]=k-1;mask[k-1]=0}
       if(x+1<W&&mask[k+1]===mark){queue[last++]=k+1;mask[k+1]=0}
       if(y>0&&mask[k-W]===mark){queue[last++]=k-W;mask[k-W]=0}
       if(y+1<H&&mask[k+W]===mark){queue[last++]=k+W;mask[k+W]=0}
    }
    let key=kinds[mark],group=seen[key]??={parts:0,big:[]}
    group.parts++
    if(group.big.length===3&&group.big[2].cells>=last)continue
    let w={cells:last,m2:+(last*step*step).toFixed(5),extent:[nd(pos(left,low),4),nd(pos(right,top),4)],probe:nd(pos(at%W,Math.floor(at/W)),7),z:[A[at],B[at]].map(q=>isFinite(q)?+q.toFixed(6):null),faces:[L[at],R[at]]}
    group.big.push(w);group.big.sort((a,b)=>b.cells-a.cells);group.big.length=Math.min(group.big.length,3)
 }
 return seen
}
function gridSurvey(ms,grid,full=true){
 const types=['quiet','threshold','elevated','base','lostFoot','newFoot','lostAbove','newAbove']
 let sections=ms.map(m=>topAndBottom(m,grid)),rows=[]
 for(let [i,j]of [[0,1],[1,2]]){
   let a=sections[i],b=sections[j],N=grid.W*grid.H
   let codes=new Uint8Array(N),roof=new Uint8Array(N)
   let counts=Object.fromEntries(types.map(k=>[k,0]))
   let common=0,contactA=0,contactB=0,lowChanges=0,top_gt_1m=0,roof_gt_1m=0,roofRise=0,lowerPeak=0,topPeak=0
   for(let k=0;k<N;k++){
      let x=a.d[k],y=b.d[k],A=a.u[k],B=b.u[k],m=x<=.05,n=y<=.05
      if(m)contactA++
      if(n)contactB++
      if(!isFinite(A)&&!isFinite(B))continue
      if(!isFinite(A))codes[k]=n?5:7
      else if(!isFinite(B))codes[k]=m?4:6
      else{
         common++
         let d=Math.abs(x-y),t=Math.abs(A-B)
         lowerPeak=Math.max(lowerPeak,d);topPeak=Math.max(topPeak,t)
         if(m!==n)lowChanges++
         if(d>.05)codes[k]=m!==n?1:m?3:2
         if(t>1){
            top_gt_1m++
            if(Math.min(A,B)>2){roof_gt_1m++;if(B>A)roofRise++;roof[k]=B>A?2:1}
         }
      }
      counts[types[codes[k]]]++
   }
   assert(common===counts.quiet+counts.threshold+counts.elevated+counts.base)
   let cases=contactB-contactA-counts.newFoot+counts.lostFoot
   assert(Math.abs(cases)<=lowChanges&&(lowChanges+cases)%2===0)
   let cells={...counts,common,contactA,contactB,lowChanges,contactGain:(lowChanges+cases)/2,contactLoss:(lowChanges-cases)/2,lower_gt_5cm:counts.threshold+counts.elevated+counts.base,top_gt_1m,roof_gt_1m,roofRise}
   let m2=Object.fromEntries(Object.entries(cells).map(([k,v])=>[k,+(v*grid.step**2).toFixed(5)]))
   let q={pair:''+i+j,m2}
   if(full)Object.assign(q,{cells,lowerPeak:+lowerPeak.toFixed(6),topPeak:+topPeak.toFixed(6),ground:summarizePatches(codes,types,grid,a.d,b.d,a.df,b.df),roof:summarizePatches(roof,[null,'roofLoss','roofGain'],grid,a.u,b.u,a.uf,b.uf)})
   rows.push(q)
 }
 return rows
}


function recheck67(F,m){
 let V=planes(m),r={faces:V.length,errors:0,geometry:0,uv:0}
 assert(V.length===F.length,'number of triangles '+m.f+' '+V.length+' '+F.length)
 for(let [i,f]of V.entries())for(let j=0;j<3;j++){
    let a=Math.hypot(...sub(f.xyz[j],F[i].xyz[j])),b=Math.hypot(...sub(f.uv[j],F[i].uv[j]))
    r.geometry=Math.max(r.geometry,a);r.uv=Math.max(r.uv,b)
    if(a>1e-6||b>1e-7)r.errors++
 }
 assert(r.errors===0,'surface drift '+m.f)
 return r
}
function compactContact67(m){
 let {examples,...stats}=contact11(m)
 return {...stats,examples:examples.slice(0,4)}
}
function windows67(m,w,trial,t){
 let C=segments52(m,w),p=paneCheck9(m,w,9,!trial)
 return {t,trial,uv:aq72(w),coincident:compactContact67(w),glass_intersections:paneMeets14(w).length,opaque_vertical_pairs:cross37(m,w).length,
   any_orientation:C.length,pair_type:Object.fromEntries(['side','slope','flat'].map(k=>[k,C.filter(p=>p.type===k).length])),p}
}

function patchGroups12(m,target){
 let fs=planes(m),used=new Map,mp=new Map
 let key=f=>{
   let l=f.xyz.map((p,i)=>Math.hypot(...sub(p,f.xyz[(i+1)%3]))),j=l.indexOf(Math.max(...l))
   let x=f.xyz[j].join(','),y=f.xyz[(j+1)%3].join(',')
   return [j,x+'_'+y,y+'_'+x]
 }
 for(let f of fs) {
   let [i,k]=key(f)
   if(!mp.has(k))mp.set(k,[])
   mp.get(k).push([i,f])
 }
 const orient=f=>{let u=f.n.map(Math.abs),i=u.indexOf(Math.max(...u)),a=(i+1)%3,b=(i+2)%3;return {i,a,b,sg:Math.sign(f.n[i])}}
 for(let ix of target){
   if(used.has(ix))continue
   let f=fs[ix],{i,a,b,sg}=orient(f),[j,k,q]=key(f)
   let pair=null,ray=0
   function corner(g,l){return {p:g.xyz[l%3],uv:g.uv[l%3]}}
   for(let [r,g]of mp.get(q)||[]){
     if(used.has(g.f)||dot(g.n,f.n)<.999999999||Math.abs(dot(f.n,g.xyz[(r+2)%3])-f.w)>.00001)continue
     let A=corner(f,j),B=corner(f,j+1),C=corner(f,j+2),D=corner(g,r+2)
     if(Math.hypot(...sub(add(C.p,D.p),add(A.p,B.p)))>.00002||
      Math.hypot(...sub(A.uv,corner(g,r+1).uv))>1.e-6||Math.hypot(...sub(B.uv,corner(g,r).uv))>1.e-6||
      Math.hypot(...sub(add(C.uv,D.uv),add(A.uv,B.uv)))>.00001)continue
     pair={f,other:g,points:[A,D,B,C],a,b,i,sg,area:f.area+g.area,hit:new Set,sign:Math.sign(ar(f.uv)),ix}
     break
   }
   let o=pair||{f,points:[0,1,2].map(j=>corner(f,j)),a,b,i,sg,area:f.area,hit:new Set,sign:Math.sign(ar(f.uv)),ix}
   used.set(f.f,o)
   if(pair)used.set(pair.other.f,o)
 }
 return used
}
function reduce12(m,remove,prec=.000004){
 let C=contact11(m).examples.filter(([i,j,s])=>s==='same'&&!remove.has(i)&&!remove.has(j))
 let wanted=new Set(C.flatMap(q=>q.slice(0,2))),G=patchGroups12(m,wanted)
 let parts=[...new Set(G.values())]
 for(let [i,j] of C){
    let a=G.get(i),b=G.get(j)
    if(a===b)continue
    if(a.area>b.area||a.area===b.area&&a.ix<b.ix)b.hit.add(a);else a.hit.add(b)
 }
 let rep=new Map(),tally={pairs:C.length,polygons:parts.length,duos:parts.filter(a=>a.other).length,originals:0,after:0,removed_m2:0,rescue:0,rescueArea:0,maxU:0,tiny:0}
 for(let w of parts){
   if(!w.hit.size)continue
   let {a,b,i,sg,points}=w
   let area=P=>P.slice(2).reduce((v,p,j)=>v+Math.hypot(...cross(sub(P[j+1].p,P[0].p),sub(p.p,P[0].p)))/2,0)
   function cut(P,u,v){
      let x=u.p,y=v.p,da=y[a]-x[a],db=y[b]-x[b],s=sg/Math.hypot(da,db)
      const d=p=>((p[b]-x[b])*da-(p[a]-x[a])*db)*s
      let left=[],right=[],D=P.map(q=>d(q.p)).map(r=>Math.abs(r)<prec?0:r)
      if(D.every(x=>x>=0))return [P,[]]
      if(D.every(x=>x<=0))return [[],P]
      for(let j=0;j<P.length;j++){
        let r=(j+1)%P.length,A=P[j],B=P[r]
        if(D[j]<=0)right.push(A)
        if(D[j]>=0)left.push(A)
        if(D[j]*D[r]>=0)continue
        let t=D[j]/(D[j]-D[r])
        let q={p:plus(A.p,sub(B.p,A.p),t),uv:plus(A.uv,sub(B.uv,A.uv),t)}
        left.push(q);right.push(q)
      }
      return [left,right]
   }
   function minus(P,Q){
      let R=P,off=[]
      for(let j=0;j<Q.length;j++){
         let [inside,outside]=cut(R,Q[j],Q[(j+1)%Q.length])
         if(inside.length<3)return [P]
         R=inside
         if(outside.length>2)off.push(outside)
      }
      if(area(R)<1.e-11)return [P]
      return off
   }
   let work=[points]
   for(let q of w.hit)work=work.flatMap(P=>minus(P,q.points))
   let next=[]
   for(let P of work){
     let L=area(P)
     if(L<1.0e-9){tally.tiny+=L;continue}
     let T=tri8(P,w.f.n,w.sign,'trim')
     if(!T){T=adjust93(P,w.f.n,w.sign,'trim');if(T){tally.rescue++;tally.rescueArea+=L;tally.maxU=Math.max(tally.maxU,T.delta)}}
     if(!T){
        let base=P.reduce((s,q)=>add(s,q.uv),[0,0]).map(v=>v/P.length)
        let offset=[0,0]
        outer:for(let k of [1,2,3,4,6,8,15])for(let d of [0,-1,1,-2,2])for(let e of [0,-1,1,-2,2]){
          let f=[d/8192,e/8192],v=P.map(q=>({p:q.p,uv:add(plus(base,sub(q.uv,base),k),f)}))
          if(v.some(q=>q.uv.some(x=>x<0||x>1)))continue
          T=tri8(v,w.f.n,w.sign,'trim')
          if(T){tally.maxU=Math.max(tally.maxU,...v.map((q,j)=>Math.hypot(...sub(q.uv,P[j].uv))));break outer}
        }
        tally.rescue++;tally.rescueArea+=L
        if(!T&&L<=.0000001){tally.tiny+=L;continue}if(!T)throw Error('trim '+w.ix+' '+JSON.stringify([L,P]))
     }
     next.push(...T.out)
   }
   tally.originals+=w.other?2:1;tally.after+=next.length
   tally.removed_m2+=w.area-work.reduce((a,P)=>a+area(P),0)
   rep.set(w.f.f,next)
   if(w.other)rep.set(w.other.f,[])
 }
 return {rep,tally}
}
function adjust93(P,n,sign,tag='cut'){
 const N=P.length
 const variants=P.map(({uv,p})=>{
   let var1=u=>{
     let h=Math.f16round(u),t=Math.max(2**-24,2**(Math.floor(Math.log2(Math.max(1e-10,Math.abs(h))))-10))
     let a=Math.f16round(h-t*.6),b=Math.f16round(h+t*.6)
     let choices=[u,(a+h)/2-t*.035,(b+h)/2+t*.035]
     return choices.map(Math.fround).filter(v=>v>0&&v<1)
   }
   let pset=var1(uv[0]).flatMap(x=>var1(uv[1]).map(y=>({p,uv:[x,y],cost:(x-uv[0])**2+(y-uv[1])**2,h:[Math.f16round(x),Math.f16round(y)]})))
   return pset.sort((a,b)=>a.cost-b.cost)
 })
 let best=Infinity,result=null
 const good=(a,b,c)=>ar([a.uv,b.uv,c.uv])*sign>2.1e-9&&ar([a.h,b.h,c.h])*sign>2.1e-9
 for(let offset=0;offset<N;offset++){
   let A=variants.slice(offset).concat(variants.slice(0,offset))
   for(let v of A[0]){
      if(v.cost>=best)continue
      let prev=A[1].map(o=>({q:[v,o],cost:v.cost+o.cost}))
      for(let i=2;i<N;i++){
         let next=[]
         for(let q of A[i]){
            let win=null,price=best
            for(let p of prev)if(p.cost+q.cost<price&&good(v,p.q.at(-1),q)){price=p.cost+q.cost;win=p.q}
            if(win)next.push({q:[...win,q],cost:price})
         }
         prev=next
      }
      for(let {q,cost}of prev)if(cost<best){
         let m=tri8(q,n,sign,tag)
         if(m){result=m;best=cost}
      }
   }
 }
 return result&&{...result,delta:Math.sqrt(best)}
}
function scrub94(src){
 let out=src,passes=[]
 for(let tol of [.000004,.000000001]){
   let q=surfaces15(out),clip=reduce12(q,new Set,tol)
   if(!clip.tally.pairs)break
   let orig=out
   out=orig.flatMap((f,i)=>clip.rep.get(i)?.map(v=>({...v,origin_index:f.origin_index}))||[f])
   passes.push(clip.tally)
 }
 return {out,passes}
}
function float94(m){
 let bad=[],nr=0,uv=0,zero=0,thin=0,dp=1,amin=Infinity
 for(let f of planes(m)){
    let [a,b,c]=f.xyz.map(p=>p.map(Math.fround)),q=cross(sub(b,a),sub(c,a)),t=Math.hypot(...q)*.5
    let k=t?dot(f.n,unit(q)):-1,h=ar(f.uv.map(t=>t.map(Math.fround)))
    if(t<1e-10)zero++
    if(k<.999)nr++
    if(t<1.e-7)thin++
    if(Math.abs(h)<1e-12)uv++
    amin=Math.min(amin,t);dp=Math.min(dp,k)
    if((k<.999||t<1.e-8||Math.abs(h)<1e-12)&&bad.length<6)bad.push([f.f,t,k,nd(f.xyz.flat(),8)])
 }
 return {nr,uv,zero,thin,dp,amin,bad}
}
function orient98(a,b,c){
 return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
}
function hull98(P){
 let K=[...new Map(P.map(x=>[nd(x,5).join(','),x])).values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 function side(k){
   let q=[]
   for(let p of k){while(q.length>1&&orient98(q.at(-2),q.at(-1),p)<=1e-7)q.pop();q.push(p)}
   return q.slice(0,-1)
 }
 return side(K).concat(side(K.reverse()))
}
function region98(P,evalBound){
 let R=[]
 for(let i=0;i<P.length;i++){
   let p=P[i],q=P[(i+1)%P.length],a=evalBound(p),b=evalBound(q)
   if(Math.abs(a)<1e-6)a=0
   if(Math.abs(b)<1e-6)b=0
   if(a>=0)R.push(p)
   if(a*b<0)R.push(plus(p,sub(q,p),a/(a-b)))
 }
 return R
}
function planeTri98(P,Q,H){
 const count=P.length,K=Q.map(p=>p.map(Math.f16round))
 const cost=(i,j,k)=>{
    let u=orient98(P[i],P[j],P[k]),v=orient98(Q[i],Q[j],Q[k]),w=orient98(K[i],K[j],K[k])
    if(Math.min(u,v,w)<=1e-11)return 0
    return Math.min(u,1e-2)*Math.min(w/v,v/w,1)
 }
 let scores=Array.from({length:count},()=>[]),tri=[]
 for(let i=0;i<count-1;i++)scores[i][i+1]={q:1,at:-1}
 for(let span=2;span<count;span++)for(let i=0;i+span<count;i++){
    let j=i+span,Z=scores[i][j]={q:0,at:-1}
    for(let k=i+1;k<j;k++){
       let r=Math.min(scores[i][k].q,scores[k][j].q,cost(i,k,j))
       if(r>Z.q){Z.q=r;Z.at=k}
    }
 }
 function partition(i,j){
   if(j-i<2)return
   let k=scores[i][j].at;assert(k>=0,'UV tessellation '+H+' '+i+' '+j)
   tri.push([i,k,j]);partition(i,k);partition(k,j)
 }
 partition(0,count-1)
 return tri
}

function adjust98(list){
 let changes=[]
 for(let [i,f]of list.entries()){
    let a=ar(f.uv),h=ar(f.uv.map(x=>x.map(Math.f16round)))
    if(a*h>0&&Math.abs(h)>2.1e-9&&Math.abs(a)>2.1e-9)continue
    let n=unit(cross(sub(f.xyz[1],f.xyz[0]),sub(f.xyz[2],f.xyz[0])))
    let T=adjust93(f.xyz.map((p,j)=>({p,uv:f.uv[j]})),n,Math.sign(a),'patch')
    assert(T,'cannot adjust '+i+' '+JSON.stringify({a,h,uv:f.uv}))
    let u=T.out[0],uv=f.xyz.map(p=>u.uv[u.xyz.indexOf(p)])
    let delta=Math.max(...f.uv.map((p,j)=>Math.hypot(...sub(p,uv[j]))))
    list[i]={...f,uv,orig:undefined};changes.push({index:i,was:f.origin_index,delta})
 }
 return changes
}

function mip109(tex,k){
 if(k===1)return tex
 let {W,H,c,colors}=tex,d=new Uint8ClampedArray(colors.length/(k*k))
 for(let y=0;y<H;y+=k)for(let x=0;x<W;x+=k){
   let i=c*(x/k+y/k*(W/k))
   for(let j=0;j<c;j++){
     let q=0
     for(let dx=0;dx<k;dx++)for(let dy=0;dy<k;dy++)q+=colors[(x+dx+(y+dy)*W)*c+j]
     d[i+j]=q/(k*k)
   }
 }
 return {colors:d,W:W/k,H:H/k,c}
}
function filter109(tex){
 return (f,a,b)=>{let x=f.uv[0],y=f.uv[1],z=f.uv[2];return sample52(tex,x[0]*(1-a-b)+y[0]*a+z[0]*b,x[1]*(1-a-b)+y[1]*a+z[1]*b,3)>127.5}
}
function win109(m,w,t){
 let B=scene32(m),test=t?filter109(t):null,n=0,visible=0,over=0,back=0,clear=0,fractions=[],D=[]
 for(let g of groupFaces(w)){
    let count=0,k=0
    for(let f of g.arr)for(let i=0;i<18;i++)for(let j=0;j<18-i;j++){
       let a=(i+.231)/18,b=(j+.416)/18
       let p=rayBlend32(f.xyz,b,1-a-b)
       let d=B.intersect(p,mul(f.n,-1),.202,test).d,h=B.intersect(p,f.n,.395,test).i<0
       if(d>.0009&&d<=.201){back++;if(d<.051)clear++}
       else if(h)over++
       n++;count++;D.push(d)
       if(h){visible++;k++}
    }
    fractions.push(k/count)
 }
 return {panes:fractions.length,n,visible,over,back,clear,min:Math.min(...fractions),hidden:fractions.filter(x=>!x).length,depth_m:quant(D,[0,.5,.95,1],7)}
}

function equad111(out,P,n,uv,section){
 let good=dot(cross(sub(P[1],P[0]),sub(P[2],P[0])),n)>0
 for(let i=1;i<P.length-1;i++){
    let S=good?[0,i,i+1]:[0,i+1,i]
    out.push({xyz:S.map(j=>P[j]),uv:S.map(j=>uv[j]),section})
 }
}
function ebridge111(out){
 for(let sign of [-1,1]){
    let front=sign<0?-9.55:-4.95,rear=front-sign*.428
    const n=[0,sign,0],a=[[-24.85,4.2],[-20.85,4.2],[-20.85,6],[-24.85,6]],b=[[-24,4.55],[-21.7,4.55],[-21.7,5.55],[-24,5.55]]
    const ndx=[0,1,2,3],offset=[.001,.001],UV=([x,z])=>[.001+.06225*(sign<0?(x+24.85):(-20.85-x)),.001+.06225*(z-4.2)]
    for(let j of ndx){
       let k=(j+1)%4,P=[a[j],a[k],b[k],b[j]]
       equad111(out,P.map(([x,z])=>[x,front,z]),n,P.map(UV),'west')
       let [x,z]=b[j],[X,Z]=b[k],M=[z-Z,0,X-x],d=Math.hypot(...M)*.06225,h=.428*.06225
       let Q=[[x,front,z],[X,front,Z],[X,rear,Z],[x,rear,z]]
       equad111(out,Q,M,[[0,0],[d,0],[d,h],[0,h]].map(p=>plus(p,offset,1)),'west')
    }
 }
}
function eCovered111(G,skip){
 let M=new Map,boxes=[],d=2
 for(let g of G){
   if(g.arr.length!==12||g.first===skip||g.arr.some(f=>Math.max(...f.n.map(Math.abs))<.9999999))continue
   let [a,b]=bbox(g)
   if(!g.arr.every(f=>f.xyz.every(p=>p.every((x,i)=>Math.min(Math.abs(a[i]-x),Math.abs(b[i]-x))<.00004))))continue
   let vol=g.arr.reduce((s,f)=>s+dot(sub(f.xyz[0],a),f.n)*f.area/3,0)
   if(Math.abs(vol/(b[0]-a[0])/(b[1]-a[1])/(b[2]-a[2])-1)>.0009)continue
   for(let i=Math.floor(a[0]/d);i<=Math.floor(b[0]/d);i++)for(let j=Math.floor(a[1]/d);j<=Math.floor(b[1]/d);j++){
     let k=i*1000+j
     if(!M.has(k))M.set(k,[])
     M.get(k).push([a,b,g.first])
   }
   boxes.push(g.first)
 }
 return (f,g)=>{
    let [x,y]=f.xyz[0],L=M.get(Math.floor(x/d)*1000+Math.floor(y/d))
    if(!L)return false
    for(let [a,b,i]of L){
      if(i===g)continue
      if(f.xyz.every(p=>p.every((q,j)=>q>=a[j]+.00005&&q<=b[j]-.00005)))return true
      if(f.xyz.every(p=>p.every((q,j)=>q>=a[j]-.000014&&q<=b[j]+.000014))&&f.xyz.every(p=>p.every((q,j)=>q+f.n[j]*.0002>=a[j]-.000012&&q+f.n[j]*.0002<=b[j]+.000012))&&
      f.xyz.some(p=>p.every((q,j)=>q+f.n[j]*.0002>a[j]+.00002&&q+f.n[j]*.0002<b[j]-.00002)))return true
    }
    return false
 }
}
function outside111(m,w,angles){
 let F=planes(m),W=planes(w),G=groupFaces(w),of=W.map((v,i)=>G.find(g=>g.arr.includes(v))?.first)
 let R={};for(let g of G)R[g.first]={hits:0,seen:0,angles:0,best:[0],xu:Infinity,xv:-Infinity,zu:Infinity,zv:-Infinity}
 for(let a of angles){
    let cam=camera34(a),r=screen52(m,cam,{front:true}),z=screen52(w,cam,{front:true}),count={}
    for(let i=0;i<r.depth.length;i++){
      if(z.ids[i]<0)continue
      let id=of[z.ids[i]],q=R[id];q.hits++
      if(z.depth[i]<r.depth[i]+.0001)continue
      let p=plus(plus(plus(cam.origin,cam.x,((i%cam.W+.421)/cam.W-.5)*cam.w),cam.y,((Math.floor(i/cam.W)+.637)/cam.H-.5)*cam.h),cam.view,z.depth[i])
      let x=Math.abs(W[z.ids[i]].n[0])>.95?p[1]:p[0]
      q.xu=Math.min(q.xu,x);q.xv=Math.max(q.xv,x);q.zu=Math.min(q.zu,p[2]);q.zv=Math.max(q.zv,p[2])
      q.seen++;count[id]=(count[id]||0)+1
    }
    for(let [id,t]of Object.entries(count)){
       let q=R[id];q.angles++
       if(t>q.best[0])q.best=[t,cam.az,cam.el]
    }
 }
 for(let v of Object.values(R))if(!v.seen){v.xu=v.xv=v.zu=v.zv=null}
 return R
}
function round111(){
 return [0,12,25,40,58,74].flatMap(el=>Array.from({length:16},(_,j)=>({az:j*22.5,el,w:75,origin:[0,0,12],W:446,H:337})))
}
function exterior111(M,R,L,config){
 let {origin,w,W,H,rings}=config,lists=[],sum=[],changed={}
 const cams=rings.flatMap(el=>Array.from({length:8},(_,j)=>({az:j*45,el,w,W,H,origin})))
 const nearIndex=0
 function report(m,s,cam,j){
    let test=m.mask?(u,v)=>m.mask.masked(u,v):null
    let body=screen52(m,cam,{front:true,cut:test}),windows=screen52(s,cam,{front:true})
    let k=sum[j]??={probes:0,culledDepthLoss:0,culledMissing:0,occluded:0,peak:0,first:[]}
    let two=screen52(m,cam,{cut:test})
    for(let i=0;i<body.depth.length;i++){
       let d=two.depth[i]-body.depth[i]
       if(two.ids[i]>=0)k.probes++
       if(!(d>.002))continue
       if(body.ids[i]<0)k.culledMissing++
       else{k.culledDepthLoss++;k.peak=Math.max(k.peak,d)}
       if(k.first.length<4)k.first.push([two.ids[i],body.ids[i],cam.az,cam.el,Number.isFinite(d)?+d.toFixed(5):'miss'])
    }
    return {body,windows}
 }
 for(let [idx,c] of cams.entries()){
    let cam=camera34(c),A=[]
    for(let j=0;j<M.length;j++){
       if(idx%2&&L[j]==='near')continue
       A[j]=report(M[j],R[j],cam,j)
    }
    let row={cam:c}
    for(let [j,k]of [[0,1],[2,3],[4,5],[0,2],[1,3],[2,4],[3,5],[3,4]]){
       if(!A[j]||!A[k])continue
       const id=''+j+k,v=A[j].body,g=A[k].body
       row[id]={body:screen35(A[j],A[k],false),window:screen35(A[j],A[k],true)}
       if(j%2||k!==j+1)continue
       let info=changed[id]??={disappeared:0,retreated:0,advanced:0,opened:0,peak:0,first:[]}
       for(let i=0;i<v.depth.length;i++){
          let delta=v.depth[i]-g.depth[i]
          if(v.ids[i]<0&&g.ids[i]>=0)info.opened++
          else if(delta>.002){
             if(g.ids[i]<0)info.disappeared++
             else{info.retreated++;info.peak=Math.max(info.peak,delta)}
             if(info.first.length<9)info.first.push([v.ids[i],g.ids[i],cam.az,cam.el,Number.isFinite(delta)?+delta.toFixed(5):'miss'])
          }else if(delta<-.002)info.advanced++
       }
    }
    lists.push(row)
 }
 let stats={}
 for(let id of Object.keys(lists[0]))if(id!=='cam'){
    let records=lists.filter(v=>v[id])
    stats[id]={n:records.length}
    for(let tag of ['body','window']){
       let row=records.map(v=>v[id][tag])
       stats[id][tag]={iou:p35(row.map(r=>r.iou).filter(x=>x!=null)),gt_1m:row.reduce((s,r)=>s+r.gt_1m,0),meanError:p35(row.map(r=>r.mean_abs_m).filter(x=>x!=null))}
    }
 }
 return {stats,sum,changed,lists}
}
function fastViews111(m,config,want){
 const N=planes(m).length,X=new Float64Array(9*N)
 for(let f of planes(m))for(let j=0;j<3;j++){
   let p=f.xyz[j],o=f.f*9+3*j
   X[o]=p[0];X[o+1]=p[1];X[o+2]=p[2]
 }
 let back=0,missing=0,probes=0,ang=[],issues={},B=0
 for(let c of config){
   let cam=camera34(c),{origin,view,W,H,w,h,x,y}=cam
   let HN=H*W,F=new Float64Array(HN).fill(-1e6),R=new Float64Array(HN).fill(-1e6),front=new Int32Array(HN).fill(-1),rev=new Int32Array(HN).fill(-1)
   let C0=x[0]*W/w,C1=x[1]*W/w,C2=x[2]*W/w,C3=W/2-.421-dot(x,origin)*W/w
   let Q0=y[0]*H/h,Q1=y[1]*H/h,Q2=y[2]*H/h,Q3=H/2-.637-dot(y,origin)*H/h
   let J0=view[0],J1=view[1],J2=view[2],J3=dot(view,origin)
   for(let t=0,i=0;t<N;t++,i+=9){
     let a=X[i],b=X[i+1],d=X[i+2],x0=a*C0+b*C1+d*C2+C3,y0=a*Q0+b*Q1+d*Q2+Q3
     let u=X[i+3]-a,v=X[i+4]-b,e=X[i+5]-d,l=X[i+6]-a,k=X[i+7]-b,r=X[i+8]-d
     let ax=u*C0+v*C1+e*C2,ay=u*Q0+v*Q1+e*Q2,bx=l*C0+k*C1+r*C2,by=l*Q0+k*Q1+r*Q2,D=ax*by-bx*ay
     if(Math.abs(D)<1.e-10)continue
     let xs=Math.max(0,Math.ceil(x0+Math.min(0,ax,bx)-1.e-7)),xe=Math.min(W-1,Math.floor(x0+Math.max(0,ax,bx)+1.e-7))
     if(xs>xe)continue
     let ys=Math.max(0,Math.ceil(y0+Math.min(0,ay,by)-1.e-7)),ye=Math.min(H-1,Math.floor(y0+Math.max(0,ay,by)+1.e-7))
     if(ys>ye)continue
     let z0=a*J0+b*J1+d*J2-J3,az=u*J0+v*J1+e*J2,bz=l*J0+k*J1+r*J2
     let ids=D>0?front:rev,A=D>0?F:R
     for(let row=ys;row<=ye;row++)for(let col=xs;col<=xe;col++){
        let g=((col-x0)*by-(row-y0)*bx)/D,j=(ax*(row-y0)-ay*(col-x0))/D
        if(g< -1.e-8||j< -1.e-8||g+j>1.00000001)continue
        let z=z0+g*az+j*bz,at=row*W+col
        if(z>A[at]){A[at]=z;ids[at]=t}
     }
   }
   let k=0,miss=0
   for(let i=0;i<HN;i++){
     if(F[i]<-1.e5&&R[i]<-1.e5)continue
     probes++
     if(R[i]<F[i]+.0003)continue
     k++;let id=rev[i],drop=front[i]===-1
     if(drop)miss++
     let q=issues[id]??={n:0,lost:0,max:0,example:[]}
     q.n++
     if(drop)q.lost++
     else q.max=Math.max(q.max,R[i]-F[i])
     if(!q.example.length){
       let p=plus(plus(plus(cam.origin,cam.x,((i%W+.421)/W-.5)*w),cam.y,((Math.floor(i/W)+.637)/H-.5)*h),cam.view,R[i])
       q.example=[cam.az,cam.el,nd(p,5),front[i]]
     }
   }
   back+=k;missing+=miss
   ang.push([c.az,c.el,k,miss])
 }
 let sorted=Object.entries(issues).sort((a,b)=>b[1].n-a[1].n)
 return {views:config.length,back,missing,probes,ang,cases:sorted.length,top:sorted.slice(0,want||10)}
}
function sweep111(n=24,zs=[0,10,23,36,50,67,84],width=72,origin=[0,0,12],W=558,H=468){
 return zs.flatMap(el=>Array.from({length:n},(_,i)=>({az:i*360/n,el,w:width,origin,W,H})))
}
function eLocal111(n=12){
 let A=[]
 for(let x of [-14.85,-1.85,16.15])for(let az of [39,75,100,114,135,168,201,232,252,272,304,328])for(let el of [4,18,36,54,72]){
    A.push({az,el,w:14,W:390,H:390,origin:[x,-14,19]})
 }
 return A
}
function clEffect118(m,test,w,proposed,p,sweep){
 let out={},hidden=0,retained=0,visible=0,blocked=0,moved=0,newly=0,f0=[],f1=[]
 for(let g of groupFaces(w)){
    out[g.first]={visible:0,lost:0,newly:0,max:0,where:null}
    for(let f of g.arr)f0[f.f]=g.first
 }
 for(let row of p.info)for(let i=row.start;i<row.start+row.faces;i++)f1[i]=row.id
 for(let c of sweep){
    let cam=camera34(c),s=screen52(m,cam,{front:true}),t=screen52(test,cam,{front:true}),a=screen52(w,cam,{front:true}),b=screen52(proposed,cam,{front:true}),V={}
    for(let i=0;i<a.ids.length;i++){
       let ia=a.ids[i],ib=b.ids[i],A=ia>=0&&a.depth[i]>=s.depth[i]+.0001,B=ib>=0&&b.depth[i]>=t.depth[i]+.0001
       if(A){
          let k=f0[ia],v=out[k]
          visible++;v.visible++
          if(!B||f1[ib]!==k){
             v.lost++;V[k]=(V[k]||0)+1
             if(B)moved++
             else blocked++
          }else retained++
       }
       if(B&&(!A||f0[ia]!==f1[ib])){out[f1[ib]].newly++;newly++}
    }
    for(let [k,n]of Object.entries(V))if(n>out[k].max){out[k].max=n;out[k].where=[c.az,c.el]}
 }
 return {visible,retained,blocked,moved,newly,results:out}
}
function edge111(m){
 let E=new Map()
 for(let f of planes(m))for(let i=0;i<3;i++){
   let a=f.v[i],b=f.v[(i+1)%3],id=Math.min(a,b)*1e6+Math.max(a,b);if(!E.has(id))E.set(id,[])
   E.get(id).push([a<b?1:-1,f.f])
 }
 return [...E.values()].filter(h=>h.length===2&&h[0][0]===h[1][0]).map(q=>q.map(([z,i])=>[i,nd(planes(m)[i].xyz.flat(),4),nd(planes(m)[i].n,3)]))
}
function eCheck111(m,w){
 const p=win109(m,w,null),c=segments52(m,w),r=paneMeets14(w)
 return {p,contacts:compactContact67(m),windowUV:aq72(w),contactsWin:compactContact67(w),crossings:c.length,glass:r.length}
}

function standardTail(d,doc){
 let end=doc.nodes.at(-1).end,at=end+(doc.version>=7500?25:13),base=at+20,pad=16-base%16
 assert(d.length===base+pad+140&&u32(d,d.length-140)===doc.version,'FBX padding')
 assert(d.subarray(end,at).every(x=>x===0)&&d[at]===250&&d[at+1]===188&&d[at+15]===126)
 assert(d.subarray(at+16,d.length-140).every(x=>x===0),'footer fill')
 return pad
}

const ascii=s=>Uint8Array.from(s,c=>c.charCodeAt(0))
const w32=(a,i,x)=>{a[i]=x;a[i+1]=x>>>8;a[i+2]=x>>>16;a[i+3]=x>>>24},w16=(a,i,x)=>{a[i]=x;a[i+1]=x>>>8}
const be32=(a,i,x)=>{a[i]=x>>>24;a[i+1]=x>>>16;a[i+2]=x>>>8;a[i+3]=x}

const zwrite=(d,level=9)=>new Uint8Array(deflateSync(d,{level}))
function rebuild5(d,doc,update,level=9){
 const wide=doc.version===7500,nt=wide?25:13,sz=wide?8:4,A=[d.subarray(0,27)];let off=27
 function add(b){A.push(b);off+=b.length}
 function walk(g){
    const i=g.begin,a=d.slice(i,i+nt+d[i+nt-1]),p0=i+a.length,p1=p0+u32(d,i+sz*2)
    add(a)
    let edit=update(g)
    if(edit==null)add(d.subarray(p0,p1))
    else if(edit instanceof Uint8Array){add(edit);w32(a,sz*2,edit.length)}
    else{
       assert(g.props.length===1&&edit.BYTES_PER_ELEMENT&&(edit instanceof Float64Array&&d[p0]===100||edit instanceof Int32Array&&d[p0]===105||edit instanceof Float32Array&&d[p0]===102),'type '+g.name)
       let raw=new Uint8Array(edit.buffer,edit.byteOffset,edit.byteLength),B=d.slice(p0,p0+13),encode=raw.length>128
       let u=encode?zwrite(raw,level):raw;w32(B,1,edit.length);w32(B,5,+encode);w32(B,9,u.length)
       add(B);add(u);w32(a,sz*2,13+u.length)
    }
    for(let h of g.nodes)walk(h)
    let end=g.nodes.length?g.nodes.at(-1).end:p1
    assert(g.end===end||g.end===end+nt,'node tail '+g.name)
    add(d.subarray(end,g.end));w32(a,0,off)
 }
 for(let g of doc.nodes)walk(g)
 let E=doc.nodes.at(-1).end
 add(d.subarray(E,E+nt+20))
 let pad=16-off%16
 add(new Uint8Array(pad));add(d.subarray(d.length-140))
 return link32(A)
}

// Preserve the original FBX object, connections, axes and images. Replace only mesh arrays.
function writeMesh(src,list){
 const g=src.g,doc=src.doc,tangent=val(g,"LayerElementTangent/Tangents"),binormal=val(g,"LayerElementBinormal/Binormals")
 const m=list.length*3
 const T=new Int32Array(m),N=new Int32Array(m),U=new Int32Array(m)
 const tangents=tangent?new Float64Array(m*3):null,bitangents=tangent?new Float64Array(m*3):null
 const positions=[],normals=[],uv=[],pids=new Map,nids=new Map,uids=new Map,edges=new Map
 const idx=(map,A,key,v)=>{let id=map.get(key);if(id===undefined){id=map.size;map.set(key,id);for(let a of v){assert(Number.isFinite(a));A.push(a)}}return id}
 function local(p){let a=src.axis,u=[0,0,0];for(let i=0;i<3;i++)u[a.p[i]]=p[i]*a.sign[i];return u}
 function key(v){return v.join(',')}
 function tangentPair(n,e1,e2,delta1,delta2){
   const det=delta1[0]*delta2[1]-delta1[1]*delta2[0]
   assert(Math.abs(det)>1.e-13,'zero UV area')
   let tangent=mul(sub(mul(e1,delta2[1]),mul(e2,delta1[1])),1/det)
   let tx=unit(plus(tangent,n,-dot(tangent,n)))
   return [local(tx),local(mul(cross(n,tx),Math.sign(det)))]
 }
 for(let i=0;i<list.length;i++){
    let f=list[i],A=f.xyz,B=f.uv,P=3*i
    let e1=sub(A[1],A[0]),e2=sub(A[2],A[0]),normal=unit(cross(e1,e2))
    let d1=sub(B[1],B[0]),d2=sub(B[2],B[0])
    for(let j=0;j<3;j++){
       let k=P+j,p=A[j],n=f.nrm?f.nrm[j]:normal
       let v=f.v&&Number.isSafeInteger(f.v[j])?'s'+f.v[j]:'c'+(f.section??'all')
       let u=B[j],ns=local(n)
       T[k]=idx(pids,positions,v+'/'+key(p),local(p))
       N[k]=idx(nids,normals,key(ns),ns)
       U[k]=idx(uids,uv,key(u),u)
       if(tangent){
          if(f.orig!=null&&f.nrm){
             tangents.set(idx3(tangent,3*f.orig+j),k*3)
             bitangents.set(idx3(binormal,3*f.orig+j),k*3)
          }else{
             let [tx,ty]=tangentPair(n,e1,e2,d1,d2)
             tangents.set(tx,k*3);bitangents.set(ty,k*3)
          }
       }
    }
    for(let j=0;j<3;j++){
       let a=T[P+j],b=T[P+(j+1)%3],v=Math.min(a,b)*m+Math.max(a,b)
       assert(a!==b,'zero edge')
       if(!edges.has(v))edges.set(v,P+j)
    }
    T[P+2]=~T[P+2]
 }
 let vars=new Map
 const set=(path,q)=>{let h=node(g,path);assert(h&&h.props.length===1,'missing array '+path);vars.set(h,q)}
 set("Vertices",Float64Array.from(positions));set("PolygonVertexIndex",T);set("Edges",Int32Array.from(edges.values()))
 set("LayerElementNormal/Normals",Float64Array.from(normals));set("LayerElementNormal/NormalsIndex",N)
 set("LayerElementUV/UV",Float64Array.from(uv));set("LayerElementUV/UVIndex",U)
 if(tangent){set("LayerElementTangent/Tangents",tangents);set("LayerElementBinormal/Binormals",bitangents)}
 let material=val(g,"LayerElementMaterial/Materials")
 if(material&&material.length>1){
    assert(material.every(v=>v===material[0]),'multiple materials')
    set("LayerElementMaterial/Materials",new Int32Array(list.length).fill(material[0]))
 }
 const bytes=rebuild5(src.bytes,doc,n=>vars.get(n)),sha=shaFile(bytes)
 let arrays=readMesh(bytes)
 assert(arrays.length===1&&arrays[0].doc.version===doc.version)
 let ref={...src.ref,bounds:limits(positions).map((p,i)=>p),bytes:bytes.length,sha,triangles:list.length}
 const L=ref.bounds
 ref.bounds=[0,1].map(i=>src.axis.p.map((j,k)=>L[src.axis.sign[k]>0?i:1-i][j]*src.axis.sign[k]))
 let r=oriented33({...arrays[0],f:src.f,ref,bytes,sha})
 standardTail(bytes,r.doc)
 check35(r.axis.tr,src.axis.tr,'axis')
 check35(images34(r),src.ref.images,'images')
 recheck67(list,r)
 return r
}

function pngChunk(name,b){
 let a=new Uint8Array(12+b.length);a.set(ascii(name),4);a.set(b,8);be32(a,0,b.length);be32(a,b.length+8,crc32(a.subarray(4,b.length+8)));return a
}
function pngBytes5(W,H,colors,c){
 const pitch=W*c,raw=new Uint8Array(H*(pitch+1)),rows=Array.from({length:5},()=>new Uint8Array(pitch))
 const score=n=>n>127?256-n:n
 for(let i=0;i<H;i++){
    let scores=[0,0,0,0,0]
    for(let k=0;k<pitch;k++){
       const g=i*pitch+k,a=k<c?0:colors[g-c],b=i?colors[g-pitch]:0,d=k>=c&&i?colors[g-pitch-c]:0,v=colors[g],px=Math.abs(b-d),py=Math.abs(a-d),pz=Math.abs(a+b-2*d)
       scores[0]+=score(rows[0][k]=v)
       scores[1]+=score(rows[1][k]=(v-a)&255)
       scores[2]+=score(rows[2][k]=(v-b)&255)
       scores[3]+=score(rows[3][k]=(v-((a+b)>>>1))&255)
       scores[4]+=score(rows[4][k]=(v-(px<=py&&px<=pz?a:py<=pz?b:d))&255)
    }
    let best=0
    for(let t of [2,1,3,4])if(scores[t]<scores[best])best=t
    raw[i*(pitch+1)]=best;raw.set(rows[best],i*(pitch+1)+1)
 }
 return raw
}
function png4(W,H,colors,c=3){
 assert(colors.length===W*H*c&&(c===3||c===4))
 const header=new Uint8Array(13);be32(header,0,W);be32(header,4,H);header[8]=8;header[9]=c===3?2:6
 const raw=pngBytes5(W,H,colors,c),z=zwrite(raw,8)
 return link32([Uint8Array.of(137,80,78,71,13,10,26,10),pngChunk("IHDR",header),pngChunk("IDAT",z),pngChunk("IEND",new Uint8Array)])
}
// Write to memory and verify the actual exported arrays. Different DEFLATE
// versions can give different streams for the same array or filtered row.
function verifyWriter(source,plan,trial){
 const m=writeMesh(source,plan)
 let paths=['Vertices','PolygonVertexIndex','Edges','LayerElementNormal/Normals','LayerElementNormal/NormalsIndex','LayerElementUV/UV','LayerElementUV/UVIndex','LayerElementTangent/Tangents','LayerElementBinormal/Binormals','LayerElementMaterial/Materials']
 for(let k of paths){
    const a=val(m.g,k),b=val(trial.g,k)
    if(a==null&&b==null)continue
    assert(a.constructor===b.constructor&&a.length===b.length&&a.every((x,i)=>x===b[i]),m.f+' regenerated '+k)
 }
}
function verifyMaps(info,b,texture,ss){
 let files={}
 for(let [tag,out]of Object.entries(b.result)){
    const name=info.base+'_LOD2_'+tag+'.png',loaded=texture(tag,true)
    let id=shaFile(out),png=png4(loaded.W,loaded.H,out,loaded.c)
    assert(id===shaFile(loaded.colors)&&id===shaFile(png34(png).colors),'re-bake '+name)
    files[tag]={sha:info.final[name],bytes:info.changed[name].bytes,pixels:id}
 }
 return {info:files,stats:b.stats,ss}
}
function countEdges120(m){
 let E=new Map(),step=m.p.length/3
 for(let i=0;i<m.t.length;i+=3)for(let j=0;j<3;j++){
    let a=m.t[i+j],b=m.t[i+(j+1)%3],k=Math.min(a,b)*step+Math.max(a,b)
    E.set(k,(E.get(k)||0)+(a>b?1000:1))
 }
 let out=[E.size,0,0,0]
 for(let v of E.values()){
    let q=v%1000+Math.floor(v/1000)
    if(q===1)out[1]++;else if(q>2)out[2]++;else if(v!==1001)out[3]++
 }
 return out
}
// An undirected edge requires an actual triangle contact in object space.
// AABB alone never joins components. Fully enclosed shells may remain separate.
function physical122(m,eps=.00001,keep=32){
 let G=groupFaces(m,.000002),A=G.map(g=>bbox(g)),root=G.map((g,i)=>i),edges=[]
 let tri=[],init=f=>{
   let [a,b,c]=f.xyz
   return tri[f.f]??={lo:a.map((q,j)=>Math.min(q,b[j],c[j])),hi:a.map((q,j)=>Math.max(q,b[j],c[j])),e:[sub(b,a),sub(c,b),sub(a,c)]}
 }
 function contact(a,b){
    let x=init(a),y=init(b)
    for(let i=0;i<3;i++)if(x.hi[i]+eps<y.lo[i]||y.hi[i]+eps<x.lo[i])return false
    let l=a.xyz,r=b.xyz
    function separated(n){
       let u=dot(l[0],n),v=dot(l[1],n),w=dot(l[2],n),g=dot(r[0],n),h=dot(r[1],n),i=dot(r[2],n)
       let e=eps*Math.sqrt(dot(n,n))
       return Math.min(u,v,w)>Math.max(g,h,i)+e||Math.min(g,h,i)>Math.max(u,v,w)+e
    }
    if(separated(a.n)||separated(b.n))return false
    for(let e of x.e)for(let f of y.e)if(separated(cross(e,f)))return false
    if(Math.abs(dot(a.n,b.n))>.999999){
       for(let e of x.e)if(separated(cross(e,a.n)))return false
       for(let e of y.e)if(separated(cross(e,b.n)))return false
    }
    return true
 }
 function index(i){while(i!==root[i]){root[i]=root[root[i]];i=root[i]}return i}
 let order=G.map((g,i)=>i).sort((i,j)=>A[i][0][0]-A[j][0][0])
 for(let [p,i] of order.entries()){
    let [l,h]=A[i]
    next:for(let q=p+1;q<order.length;q++){
       let j=order[q],[a,b]=A[j]
       if(a[0]>h[0]+eps)break
       if(a[1]>h[1]+eps||a[2]>h[2]+eps||l[1]>b[1]+eps||l[2]>b[2]+eps||index(i)===index(j))continue
       for(let f of G[i].arr)for(let g of G[j].arr)if(contact(f,g)){
          root[index(i)]=index(j);edges.push([f.f,g.f]);continue next
       }
    }
 }
 let components=new Map
 for(let [i,g] of G.entries()){
    let k=index(i)
    if(!components.has(k))components.set(k,[])
    components.get(k).push(i)
 }
 let pieces=[...components.values()].map(L=>{
    let B=L.map(i=>A[i])
    let min=[0,1,2].map(j=>Math.min(...B.map(q=>q[0][j]))),max=[0,1,2].map(j=>Math.max(...B.map(q=>q[1][j])))
    return {triangles:L.reduce((a,i)=>a+G[i].arr.length,0),ground:min[2]<=eps,groups:L.length,firsts:L.slice(0,9).map(i=>G[i].first),lower:nd(min,6),upper:nd(max,6)}
 }).sort((a,b)=>b.triangles-a.triangles)
 return {eps,groups:G.length,joined:edges.length,components:pieces.length,offGround:pieces.filter(g=>!g.ground).length,first:pieces.slice(0,keep)}
}

function input126(m){return m}

function lightTop6(m,grid){
 let {W,H,w,h,origin,step,off}=grid
 let u=new Float64Array(W*H).fill(-Infinity),d=new Float64Array(W*H).fill(Infinity)
 let uf=new Int32Array(W*H).fill(-1),df=new Int32Array(W*H).fill(-1)
 let x0=origin[0]+step*(off[0]-W/2),y0=origin[1]+step*(off[1]-H/2)
 for(let j6=0;j6<m.t.length;j6+=3){
    let f={f:j6/3}
    let paint=m.mask?.marked.has(f.f)
    let a=idx3(m.p,m.t[j6]),b=idx3(m.p,m.t[j6+1]),c=idx3(m.p,m.t[j6+2]),X=(a[0]-x0)/step,Y=(a[1]-y0)/step
    let x=(b[0]-a[0])/step,y=(b[1]-a[1])/step,p=(c[0]-a[0])/step,q=(c[1]-a[1])/step
    let det=x*q-y*p,dx=b[2]-a[2],dy=c[2]-a[2]
    if(Math.abs(det)<1.e-10)continue
    let x1=Math.max(0,Math.ceil(X+Math.min(0,x,p)-1e-7)),x2=Math.min(W-1,Math.floor(X+Math.max(0,x,p)+1e-7))
    let y1=Math.max(0,Math.ceil(Y+Math.min(0,y,q)-1e-7)),y2=Math.min(H-1,Math.floor(Y+Math.max(0,y,q)+1e-7))
    for(let j=y1;j<=y2;j++)for(let i=x1;i<=x2;i++){
       let A=((i-X)*q-(j-Y)*p)/det,B=(x*(j-Y)-y*(i-X))/det
       if(A< -1.e-8||B< -1.e-8||A+B>1.00000001)continue
       if(paint){
         let [L,T,R]=tableF(m.q.subarray(j6*2,j6*2+6),2)
         if(m.mask.masked(L[0]+A*(T[0]-L[0])+B*(R[0]-L[0]),L[1]+A*(T[1]-L[1])+B*(R[1]-L[1])))continue
       }
       let z=a[2]+A*dx+B*dy,k=i+W*j
       if(z>u[k]){u[k]=z;uf[k]=f.f}
       if(z<d[k]){d[k]=z;df[k]=f.f}
    }
 }
 return {u,d,df,uf}
}
function lightSurvey6(ms,grid,full=true){
 const types=['quiet','threshold','elevated','base','lostFoot','newFoot','lostAbove','newAbove']
 let sections=ms.map(m=>lightTop6(m,grid)),rows=[]
 for(let [i,j]of [[0,1],[1,2]]){
   let a=sections[i],b=sections[j],N=grid.W*grid.H
   let codes=new Uint8Array(N),roof=new Uint8Array(N)
   let counts=Object.fromEntries(types.map(k=>[k,0]))
   let common=0,contactA=0,contactB=0,lowChanges=0,top_gt_1m=0,roof_gt_1m=0,roofRise=0,lowerPeak=0,topPeak=0
   for(let k=0;k<N;k++){
      let x=a.d[k],y=b.d[k],A=a.u[k],B=b.u[k],m=x<=.05,n=y<=.05
      if(m)contactA++
      if(n)contactB++
      if(!isFinite(A)&&!isFinite(B))continue
      if(!isFinite(A))codes[k]=n?5:7
      else if(!isFinite(B))codes[k]=m?4:6
      else{
         common++
         let d=Math.abs(x-y),t=Math.abs(A-B)
         lowerPeak=Math.max(lowerPeak,d);topPeak=Math.max(topPeak,t)
         if(m!==n)lowChanges++
         if(d>.05)codes[k]=m!==n?1:m?3:2
         if(t>1){
            top_gt_1m++
            if(Math.min(A,B)>2){roof_gt_1m++;if(B>A)roofRise++;roof[k]=B>A?2:1}
         }
      }
      counts[types[codes[k]]]++
   }
   assert(common===counts.quiet+counts.threshold+counts.elevated+counts.base)
   let cases=contactB-contactA-counts.newFoot+counts.lostFoot
   assert(Math.abs(cases)<=lowChanges&&(lowChanges+cases)%2===0)
   let cells={...counts,common,contactA,contactB,lowChanges,contactGain:(lowChanges+cases)/2,contactLoss:(lowChanges-cases)/2,lower_gt_5cm:counts.threshold+counts.elevated+counts.base,top_gt_1m,roof_gt_1m,roofRise}
   let m2=Object.fromEntries(Object.entries(cells).map(([k,v])=>[k,+(v*grid.step**2).toFixed(5)]))
   let q={pair:''+i+j,m2}
   if(full)Object.assign(q,{cells,lowerPeak:+lowerPeak.toFixed(6),topPeak:+topPeak.toFixed(6),ground:summarizePatches(codes,types,grid,a.d,b.d,a.df,b.df),roof:summarizePatches(roof,[null,'roofLoss','roofGain'],grid,a.u,b.u,a.uf,b.uf)})
   rows.push(q)
 }
 return rows
}



function grade6(get,trial){
 let A=[0,1,2].map(t=>lean123(get(t,'',trial)))
 let bounds=A.map(m=>limits(m.p))
 let scans=[[.321752,.64196],[.821752,.14196],[.1761,.2754],[.6761,.7754]].map((off,i)=>{
   let G=gridSpec(A,off)
   let rows=lightSurvey6(A,G,i===0)
   return {G,rows}
 })
 return {bounds,scans}
}
function feature6(m,lower,upper){
 const L=[],T=m.t,P=m.p
 for(let i=0;i<T.length;i+=3){
   let ok=true
   for(let a=0;a<3;a++){
       let p=P[T[i]*3+a],q=P[T[i+1]*3+a],r=P[T[i+2]*3+a]
       if(Math.max(p,q,r)<lower[a]||Math.min(p,q,r)>upper[a]){ok=false;break}
   }
   if(ok)L.push(T[i],T[i+1],T[i+2])
 }
 return scene32({p:P,t:Int32Array.from(L),q:new Float64Array(L.length*2)})
}

function depth123(m,c){
 const {W,H,origin,x,y,view,w,h}=c
 const {p,t}=m,d=new Float64Array(W*H).fill(-Infinity),a=new Float64Array(p.length)
 for(let i=0;i<p.length;i+=3){
   let X=p[i]-origin[0],Y=p[i+1]-origin[1],Z=p[i+2]-origin[2]
   a[i]=((X*x[0]+Y*x[1]+Z*x[2])/w+.5)*W-.421
   a[i+1]=((X*y[0]+Y*y[1]+Z*y[2])/h+.5)*H-.637
   a[i+2]=X*view[0]+Y*view[1]+Z*view[2]
 }
 for(let k=0;k<t.length;k+=3){
   let A=t[k]*3,B=t[k+1]*3,C=t[k+2]*3
   let ox=a[A],oy=a[A+1],ax=a[B]-ox,bx=a[C]-ox,ay=a[B+1]-oy,by=a[C+1]-oy,det=ax*by-ay*bx
   if(det<1.e-10)continue
   let z0=a[A+2],az=a[B+2]-z0,bz=a[C+2]-z0
   let i0=Math.max(0,Math.ceil(ox+Math.min(0,ax,bx)-1e-7)),i1=Math.min(W-1,Math.floor(ox+Math.max(0,ax,bx)+1e-7)),j0=Math.max(0,Math.ceil(oy+Math.min(0,ay,by)-1e-7)),j1=Math.min(H-1,Math.floor(oy+Math.max(0,ay,by)+1e-7))
   for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      let u=((i-ox)*by-(j-oy)*bx)/det,v=(ax*(j-oy)-ay*(i-ox))/det
      if(u< -1.e-8||v< -1.e-8||u+v>1.00000001)continue
      let z=z0+u*az+v*bz,o=i+W*j
      if(z>d[o])d[o]=z
   }
 }
 return {depth:d}
}
function lean123(m){return {p:m.p,t:m.t,q:m.q}}
function switch123(get,cameras=sweep111(16,[4,21,48],64,[1,2,12.7],525,456)){
 let level=[0,0,1,1,2,2],M=level.map((t,i)=>[lean123(get(t,'',i%2)),lean123(get(t,'_Win',i%2))])
 let keys=['01','23','45','02','13','24','35'],data=Object.fromEntries(keys.map(k=>[k,[]]))
 for(let [i,r]of cameras.entries()){
    let c=camera34(r),P=M.map(([m,w])=>({body:depth123(m,c),windows:depth123(w,c)}))
    if(!i){
       let z=screen52(M[5][0],c,{front:true}).depth
       assert(z.every((v,j)=>P[5].body.depth[j]===v||Math.abs(P[5].body.depth[j]-v)<.000001),'depth axis')
    }
    for(let code of keys){
       let A=P[+code[0]],B=P[+code[1]]
       data[code].push({body:screen35(A,B,false),win:screen35(A,B,true)})
    }
 }
 let stats={}
 function pack(S){
    let sum=f=>S.reduce((s,q)=>s+q[f],0)
    return {iou:p35(S.map(z=>z.iou).filter(x=>x!=null)),gt_1m:sum('gt_1m'),gt_5cm:sum('gt_5cm'),ref:sum('ref'),common:sum('common'),other:sum('other'),error:p35(S.map(z=>z.mean_abs_m).filter(x=>x!=null))}
 }
 for(let [k,V]of Object.entries(data))stats[k]={body:pack(V.map(q=>q.body)),win:pack(V.map(q=>q.win))}
 return {cameras,data,stats}
}

function windowSupport123(m,w,n=7){
 let B=scene32(m),G=groupFaces(w),rows=[],total=0,over=0,clear=0,hidden=0
 for(let g of G){
   let k=0,e=0,h=0,c=0,dmax=0,dmin=1
   for(let f of g.arr)for(let i=0;i<n;i++)for(let j=0;j<n-i;j++){
      let a=(i+.23)/n,b=(j+.38)/n,p=rayBlend32(f.xyz,b,1-a-b)
      let front=B.intersect(p,f.n,.38),back=B.intersect(p,mul(f.n,-1),.202),ok=back.i>=0&&back.d>=.0009
      k++
      if(front.i>=0)h++
      if(!ok)e++
      if(back.i>=0&&back.d<=.05&&ok)c++
      dmin=Math.min(dmin,back.d);dmax=Math.max(dmax,back.d)
   }
   rows.push([g.first,k,e,c,h,+dmin.toFixed(6),+dmax.toFixed(6)])
   total+=k;over+=e;clear+=c;hidden+=h
 }
 return {total,over,clear,hidden,concealed:rows.filter(g=>g[1]===g[4]).length,rows}
}

function factors126(tri,s) {
 const [a,b,c]=tri,v=sub(b,a),u=sub(c,a),t=sub(s,a)
 let vv=dot(v,v),uu=dot(u,u),vu=dot(v,u),ut=dot(u,t),vt=dot(v,t),det=vv*uu-vu*vu
 let i=(vt*uu-ut*vu)/det,j=(ut*vv-vt*vu)/det
 if(i<-.000001||j<-.000001||i+j>1.000001)return null
 return [1-i-j,i,j]
}
function mix126(tri,r){
 return tri[0].map((x,j)=>x*r[0]+r[1]*tri[1][j]+r[2]*tri[2][j])
}

function walls127(m){
 let F=planes(m),mp=new Map,images=[],diag=new Map
 for(let f of F){
    let abs=f.n.map(Math.abs),k=abs.indexOf(Math.max(...abs))
    if(abs[k]<.9999999)continue
    let axes=[(k+1)%3,(k+2)%3],s=Math.sign(f.n[k]),pts=f.xyz.map(p=>axes.map(i=>p[i]))
    let [lo,hi]=limits(pts.flat(),2)
    let width=hi[0]-lo[0],height=hi[1]-lo[1],area=width*height
    if(width<.0001||height<.0001||Math.abs(2*f.area-area)>.00008*Math.max(1,width+height))continue
    let K=pts.map(p=>p.map((v,i)=>Math.abs(v-lo[i])<.000035?0:Math.abs(v-hi[i])<.000035?1:null))
    if(K.some(p=>p.some(v=>v==null)))continue
    let corner=K.map(([a,b])=>b?3-a:a)
    if(new Set(corner).size!==3)continue
    let i=corner.findIndex((a,i)=>Math.abs(a-corner[(i+1)%3])===2)
    if(i<0)continue
    let ids=[f.v[i],f.v[(i+1)%3]].sort((a,b)=>a-b),key=k+'/'+s+'/'+ids.join(',')
    if(!diag.has(key)){diag.set(key,{f,corner,lo,hi});continue}
    let H=diag.get(key)
    if(Math.max(...sub(H.lo,lo).map(Math.abs),...sub(H.hi,hi).map(Math.abs))>.000035)continue
    let P=[],T=[],I=[],pass=true
    for(let q of [H,{f,corner}])for(let j=0;j<3;j++){
       let a=q.corner[j],u=q.f.uv[j]
       if(T[a]&&Math.hypot(...sub(T[a],u))>1.e-6)pass=false
       P[a]=q.f.xyz[j];T[a]=u;I[a]=q.f.v[j]
    }
    if(!pass||Object.keys(T).length!==4||Math.hypot(...sub(add(T[0],T[2]),add(T[1],T[3])))>1.e-5)continue
    let ids2=[H.f.f,f.f],w={ids:ids2,k,s,axes,lo,hi,area,P,T,I}
    for(let i of ids2)mp.set(i,w)
    images.push(w)
 }
 return {mp,images}
}
function region127(m,method='ordered',exception=[]){
 const {mp}=walls127(m),F=planes(m),E=new Set(exception),affected=new Map,mark=(a,b)=>{
   if(!affected.has(a))affected.set(a,new Set)
   affected.get(a).add(b)
 }
 for(let [i,j,dir,area] of contact11(m).examples){
    let a=mp.get(i),b=mp.get(j)
    if(method==='sides'&&(F[i].n[2]<-.9||F[i].n[2]>.9&&F[i].xyz[0][2]<1))continue
    if(!a||!b||a===b||dir!=='same'||a.k!==b.k||E.has(i)||E.has(j))continue
    if(a.area>b.area+1e-5||Math.abs(a.area-b.area)<1e-5&&a.ids[0]>b.ids[0])mark(a,b)
    else mark(b,a)
 }
 let changes=new Map(),info=[],registry=new Map
 let key=p=>p.map(x=>Math.round(1e4*x)).join()
 for(let i=0;i<m.p.length/3;i++){
    let p=idx3(m.p,i)
    if(!registry.has(key(p)))registry.set(key(p),{p,i})
 }
 let stop=1e6,ids127=new Map(),aRef127=A=>A.ids[0],aId127=(id,k)=>{let v=id+'#'+k;if(!ids127.has(v))ids127.set(v,ids127.size);return ids127.get(v)}
 function at(A,p){
   let [x,y]=p.map((q,i)=>Math.max(0,Math.min(1,(q-A.lo[i])/(A.hi[i]-A.lo[i]))))
   function sample(T){return T[0].map((v,i)=>v*(1-x)*(1-y)+T[1][i]*x*(1-y)+T[3][i]*y*(1-x)+T[2][i]*x*y)}
   let uv=sample(A.T),z=sample(A.P),i=A.P.findIndex(q=>Math.hypot(...sub(z,q))<.000035)
   if(i>=0)return {xyz:A.P[i],uv:A.T[i],v:A.I[i]}
   let k=key(z)
   if(!registry.has(k))registry.set(k,{p:z,i:stop++})
   let u=registry.get(k)
   assert(Math.hypot(...sub(z,u.p))<.000045,'coincident edge')
   return {xyz:u.p,uv,v:2e6+aId127(aRef127(A),k)}
 }
 for(let [a,others]of affected){
   let unique=x=>x.sort((a,b)=>a-b).filter((q,i,A)=>!i||q>A[i-1]+.000029)
   let [X,Y]=[0,1].map(d=>unique([a.lo[d],a.hi[d],...[...others].flatMap(r=>[r.lo[d],r.hi[d]]).filter(v=>v>a.lo[d]+.000029&&v<a.hi[d]-.000029)]))
   let cells=Y.slice(1).map((q,j)=>X.slice(1).map((p,i)=>{
      let x=(p+X[i])/2,y=(q+Y[j])/2
      return ![...others].some(r=>x>r.lo[0]&&x<r.hi[0]&&y>r.lo[1]&&y<r.hi[1])
   }))
   let rect=[],out=[],area=0
   for(let j=0;j<Y.length-1;j++)for(let i=0;i<X.length-1;i++)if(cells[j][i]){
     let l=i+1,h=j+1
     while(l<X.length-1&&cells[j][l])l++
     while(h<Y.length-1&&cells[h].slice(i,l).every(Boolean))h++
     for(let k=j;k<h;k++)for(let t=i;t<l;t++)cells[k][t]=false
     let pts=[[X[i],Y[j]],[X[l],Y[j]],[X[l],Y[h]],[X[i],Y[h]]]
     area+=(X[l]-X[i])*(Y[h]-Y[j])
     let corners=pts.map(p=>at(a,p))
     if(a.s<0)corners.reverse()
     for(let seq of [[0,1,2],[0,2,3]]){
        let face=Object.fromEntries(['xyz','uv','v'].map(k=>[k,seq.map(i=>corners[i][k])]))
        let [s,r,t]=face.xyz
        assert(dot(unit(cross(sub(r,s),sub(t,s))),F[a.ids[0]].n)>.9999,'orientation')
        out.push(face)
     }
     rect.push([pts[0],pts[2]])
   }
   info.push({a:a.ids,by:[...others].map(q=>q.ids),rect,from:a.area,to:area})
   changes.set(a.ids[0],out);changes.set(a.ids[1],[])
 }
 return {changes,info}
}
function apply127(m,C,drop=[]){
 let out=[],D=new Set(drop)
 for(let f of planes(m)){
   if(D.has(f.f))continue
   out.push(...(C.get(f.f)||[face33(m,f)]))
 }
 return out
}
const tags127=['BaseColor','MaskMap','Normal','Emissive','ControlMask']
function groups127(m,which){
 let Q=m.cachedGroups130??=groupFaces(m),A=which.map(i=>Q.find(g=>g.first===i))
 assert(A.every(Boolean),'anchor group '+which)
 return A
}
function transferMesh127(m,idx,shift=0,copyUV=false,base=1e7){
 return groups127(m,idx).flatMap(g=>g.arr.map(f=>({
   xyz:f.xyz.map(p=>shift?[p[0],p[1]+(p[1]<-12?shift:-shift),p[2]]:p),
   v:f.v.map(q=>q+base),uv:copyUV?f.uv:null
 })))
}
function tileSlots127(added,W,slots){
 let n=0
 for(let g of added){
    if(g.uv)continue
    let [x,y,d]=slots[Math.floor(n/2)],a=(x+3)/W,b=(y+3)/W,c=(x+d-3)/W,e=(y+d-3)/W
    assert(c>a&&e>b,'chart')
    g.uv=n++%2?[[a,b],[c,e],[a,e]]:[[a,b],[c,b],[c,e]]
 }
 assert(Math.ceil(n/2)===slots.length)
}
function room127(m,W,need,pitch,n){
 if(!need)return []
 let occ=space38(m,W,2.02).used,S=[]
 for(let i=4;i<W-pitch-2;i+=pitch+2)for(let j=4;j<W-pitch-2;j+=pitch+2){
    if(n==='JohnCrerarLibrary'&&j+pitch>252)continue
    let ok=true
    for(let y=j;y<j+pitch&&ok;y++)for(let x=i;x<i+pitch;x++)if(occ[y*W+x]){ok=false;break}
    if(ok){S.push([i,j,pitch]);if(S.length===need)return S}
 }
 throw Error('free charts '+S.length+' of '+need)
}
function panels127(m,range=.052){
 const V=groupFaces(m),F=planes(m),S=scene32(m)
 let data=[]
 for(let g of V.filter(g=>g.count===2)){
   let [a,b]=limits(g.arr.flatMap(f=>f.xyz.flat())),hit=[],indices=new Set(),norm=g.arr[0].n
   for(let f of g.arr)for(let i=0;i<15;i++)for(let j=0;j+i<15;j++){
      let j1=(i+.23)/15,j2=(j+.44)/15,p=mix126(f.xyz,[1-j1-j2,j1,j2])
      let h=S.intersect(p,mul(f.n,-1),range,null,.00005)
      if(h.i<0||dot(h.f.n,norm)<.99999)continue
      indices.add(h.i);hit.push(h.d)
   }
   data.push({i:g.first,ids:g.arr.map(f=>f.f),a,b,n:norm,hit:hit.length,d:hit.length?[Math.min(...hit),Math.max(...hit)]:null,carriers:[...indices]})
 }
 return data
}
function panelColor127(m,A,tex){
 const F=planes(m),S=scene32(m),result=[]
 for(let g of A){
   let n=0,ok=0,mask=0,delta=0,mx=0,hits=0
   for(let i of g.ids){
     let f=F[i]
     for(let u=0;u<10;u++)for(let v=0;u+v<10;v++){
       let a=(u+.23)/10,b=(v+.43)/10,r=[1-a-b,a,b],p=mix126(f.xyz,r),uv=mix126(f.uv,r),hit=S.intersect(p,mul(g.n,-1),.06,null,.00001)
       n++
       if(hit.i<0||dot(g.n,hit.f.n)<.9999)continue
       let target=mix126(hit.f.uv,[1-hit.u-hit.v,hit.u,hit.v])
       let e=Math.max(...[0,1,2,3].map(k=>Math.abs(sample52(tex,...uv,k)-sample52(tex,...target,k))))
       if(sample52(tex,...target,3)<127.5)mask++
       if(e<5)ok++
       delta+=e;mx=Math.max(mx,e);hits++
     }
   }
   result.push({id:g.i,n,hits,ok,mask,delta:delta/n,mx})
 }
 return result
}
function wilder127(m,tex){
 let G=panels127(m),F=planes(m),S=scene32(m),corners=0
 assert(G.length===32)
 for(let q of G){
   assert(q.hit===240&&q.d[0]>.01698&&q.d[1]<.01702)
   for(let i of q.ids)for(let p of F[i].xyz){
       let h=S.intersect(p,mul(q.n,-1),.018,null,.0001)
       assert(h.i>=0&&Math.abs(h.d-.017)<.00002&&dot(q.n,h.f.n)>.99999)
       corners++
   }
 }
 let arch=groupFaces(m).filter(g=>[5,6,18].includes(g.count))
 assert(arch.length===11&&arch[0].first===216&&arch[10].first===440)
 let A=arch.map(g=>({i:g.first,ids:g.arr.map(f=>f.f),n:g.arr[0].n}))
 let samples=panelColor127(m,[...G,...A],tex)
 assert(samples.every(a=>a.n===a.hits&&!a.mask),'no opaque backing')
 for(let g of arch)for(let f of g.arr)for(let p of f.xyz){
    let h=S.intersect(p,mul(f.n,-1),.018,null,.00001)
    assert(h.i>=0&&Math.abs(h.d-.017)<.00002&&dot(f.n,h.f.n)>.99999)
    corners++
 }
 let drop=[...G,...A].flatMap(p=>p.ids)
 return {panels:G.length,archGroups:A.length,corners,samples,drop}
}
function fixShared127(n,list){
 let pairs=n==='MidwayStudios'?[[1,-10],[2,3.78]]:[[1,2],[2,1.3],[2,3.9],[2,5]]
 let moved=0,max=0
 for(let [i,f]of list.entries()){
   let T=f.xyz.map(p=>{
      let P=p.slice()
      for(let [a,v]of pairs)if(Math.abs(P[a]-v)<.000008)P[a]=v
      let d=Math.hypot(...sub(P,p));max=Math.max(d,max)
      if(d)moved++
      return P
   })
   if(T.some((p,k)=>p.some((v,j)=>v!==f.xyz[k][j])))list[i]={xyz:T,uv:f.uv,v:f.v}
 }
 return {pairs,moved,max}
}
function frame127(m,f,extra=.0012){
 let G=groups127(m,[f])[0],S=scene32(m),D=new Map,P=[],O=[]
 for(let f of G.arr)for(let j=0;j<3;j++){
   let a=f.v[j],b=f.v[(j+1)%3]
   if(D.has(b+'/'+a)){D.delete(b+'/'+a);continue}
   D.set(a+'/'+b,{a,b,u:f.xyz[j],v:f.xyz[(j+1)%3]})
 }
 assert(D.size===4)
 let s=G.arr[0].n
 function foot(p){
    let h=S.intersect(p,mul(s,-1),.1,null,.00002)
    assert(h.i>=0&&h.d>.048&&h.d<.049&&dot(h.f.n,s)>.99999)
    P.push(h.d)
    return plus(p,s,-h.d-extra)
 }
 for(let {a,b,u,v}of D.values()){
    let r=foot(u),t=foot(v)
    O.push({xyz:[v,u,r],v:[b,a,2e7+a]},{xyz:[v,r,t],v:[b,2e7+a,2e7+b]})
 }
 return {plan:O,depth:P}
}
function midway127(m){
 let G=panels127(m),H=walls127(m),F=planes(m),rows=[],stats=[],all=new Set
 assert(G.length===28&&G[0].i===38)
 for(let w of G.slice(1)){
    let h=H.mp.get(w.carriers[0]),n=0
    assert(w.hit===240&&w.d[0]>.01398&&w.d[1]<.01402&&w.carriers.every(k=>h.ids.includes(k)))
    for(let i of h.ids){
       let f=F[i]
       assert(!F.some(t=>t.f!==f.f&&overlap34(f.uv,t.uv)>1e-8),'not private')
       let tri=f.uv.map(([u,v])=>[u*1024,(1-v)*1024,0]),[a,b]=limits(tri.flat())
       for(let y=Math.floor(a[1]);y<b[1];y++)for(let x=Math.floor(a[0]);x<b[0];x++){
          let index=y*1024+x
          if(all.has(index))continue
          let r=factors126(tri,[x+.5,y+.5,0])
          if(!r)continue
          let p=plus(mix126(f.xyz,r),w.n,.014)
          for(let q of w.ids){
             let k=factors126(F[q].xyz,p)
             if(k){rows.push([index,...mix126(F[q].uv,k),w.i]);n++;all.add(index);break}
          }
       }
    }
    assert(n>4)
    stats.push({id:w.i,n,d:w.d,hits:w.hit,carrier:h.ids})
 }
 return {stats,rows,drop:G.slice(1).flatMap(q=>q.ids)}
}
function crerar127(m,C){
 let F=planes(m),H=walls127(m),L=panels127(m)
 assert(L.length===81&&L[0].i===24)
 let top=groups127(m,[6])[0]
 let slab=F[24],G=F[169]
 let dz=slab.xyz[0][2]-F[11].xyz[0][2]
 assert(Math.abs(dz-.004)<.00001)
 let picked=new Set([11,17,23,156,162,168])
 for(let f of top.arr){
   let xyz=f.xyz.map(p=>Math.abs(p[2]-15.35)<.00001?[p[0],p[1],slab.xyz[0][2]]:p)
   let uv=picked.has(f.f)?xyz.map(p=>{
      for(let h of [slab,G]){
        let r=factors126(h.xyz,p)
        if(r)return mix126(h.uv,r)
      }
      throw Error('roof'+p)
   }):f.uv
   C.set(f.f,[{xyz,uv,v:f.v}])
 }
 let row=263,layouts=[],distance=[],overhang=[]
 for(let group of [[2],[4],[8],[22,16],[9,7],[1,3]]){
    let x=134,height=0
    for(let id of group){
      let w=H.mp.get(id)
      assert(w.k===0||w.k===1)
      let width=Math.round((w.hi[w.k]-w.lo[w.k])*4),h=Math.round((w.hi[1-w.k]-w.lo[1-w.k])*4)
      let span=[x,row,width,h],b=w.s*(w.k?-1:1)
      let rect={id,k:w.k,b,span,faces:w.ids,windows:[],lo:w.lo,hi:w.hi}
      for(let v of L.slice(1))if(w.ids.includes(v.carriers[0])){
         let upper=v.b[w.axes[w.k]]-w.hi[w.k],lower=w.lo[w.k]-v.a[w.axes[w.k]],epsilon=Math.max(upper,lower,0)
         assert(v.hit===240&&v.carriers.every(i=>w.ids.includes(i))&&v.d[0]>.00998&&v.d[1]<.01002,'pane support')
         if(epsilon>.00001)overhang.push([v.i,epsilon])
         assert(epsilon<.02222)
         distance.push(v.d)
         rect.windows.push(v.ids)
      }
      for(let i of w.ids){
         let f=F[i]
         let uv=f.xyz.map(p=>{
            let a=w.axes.map((k,j)=>Math.max(0,Math.min(1,(p[k]-w.lo[j])/(w.hi[j]-w.lo[j]))))
            let u=a[w.k],v=a[1-w.k]
            return [(x+(b>0?u:1-u)*width)/512,(row+v*h)/512]
         })
         let orig=C.get(i)?.[0]||face33(m,f)
         C.set(i,[{xyz:orig.xyz,v:orig.v,uv}])
      }
      assert(x+width+3<511&&row+h+3<511,'tile extent')
      layouts.push(rect)
      x+=width+9;height=Math.max(height,h)
    }
    row+=height+9
 }
 assert(distance.length===80&&overhang.length===8)
 return {layouts,overhang,distance,drop:L.flatMap(v=>v.ids),dz}
}
function atlasCrerar127(m,data){
 let F=planes(m),rows=[],used=new Set,occ=space38(m,512,1.25).used
 for(let r of data.layouts){
    let [x,y,w,h]=r.span
    for(let j=-3;j<h+3;j++)for(let i=-3;i<w+3;i++){
      let u=Math.max(.00001,Math.min(.99999,(i+.5)/w)),v=Math.max(.00001,Math.min(.99999,(j+.5)/h))
      let p=F[r.id].xyz[0].slice(),a=r.b>0?u:1-u
      p[1-r.k]=r.lo[r.k]+(r.hi[r.k]-r.lo[r.k])*a
      p[2]=r.lo[1-r.k]+(r.hi[1-r.k]-r.lo[1-r.k])*v
      let idx=(y+j)*512+x+i
      assert(!used.has(idx)&&!occ[idx],'collision '+x+' '+y+' '+idx);used.add(idx)
      let uv=null,owner=-1
      for(let ids of r.windows){
        let g=F[ids[0]],other=F[ids[1]],S=g.xyz[0]
        let a=p[1-r.k],z=p[2],low=g.xyz,high=other.xyz
        if([...low,...high].every(b=>b[1-r.k]>a)||[...low,...high].every(b=>b[1-r.k]<a))continue
        let q=p.slice();q[r.k]=S[r.k]
        for(let f of [g,other]){
           let k=factors126(f.xyz,q)
           if(k){uv=mix126(f.uv,k);owner=ids[0];break}
        }
        if(uv)break
      }
      if(!uv)for(let k of r.faces){
         let f=F[k],t=factors126(f.xyz,p)
         if(t){uv=mix126(f.uv,t);break}
      }
      assert(uv,'wall pixel')
      rows.push([(511-y-j)*512+x+i,...uv,owner])
    }
 }
 return rows
}
function swatch127(tex,F){
 let C=Array.from({length:tex.c},()=>[])
 for(let f of F)for(let k of [[.4,.32,.28],[.16,.17,.67],[.21,.62,.17],[.72,.16,.12]]){
   let uv=mix126(f.uv,k)
   for(let i=0;i<tex.c;i++)C[i].push(Math.round(sample52(tex,...uv,i)))
 }
 return {channels:C.map(q=>quant(q,[0,.5,1],1)),count:C[0].length}
}
function high127(m){
 let h=limits(m.p)[1][2]
 return planes(m).filter(f=>f.xyz.some(p=>p[2]>h-.0005)).slice(0,180)
}
function samples127(n,src,a,b){
 if(!a)return null
 let top=swatch127(src,high127(a))
 if(n==='SearleChemistry'){
    for(let [k,L]of [['awning',[3774]],['railS',[6319,6337]],['eaveS',[6153]],['poleS',[1771,1777,1783]]])
       top[k]=swatch127(src,groups127(b,L).flatMap(g=>g.arr))
 }
 if(n==='WilliamEckhardtResearchCenter'){
   top.inside=swatch127(src,[planes(b)[39],planes(b)[4239]])
   top.floor=swatch127(src,[planes(b)[65],planes(b)[3499]])
   top.pier=swatch127(src,groups127(b,[5297,5303,5363,5369]).flatMap(g=>g.arr))
 }
 if(n==='JohnCrerarLibrary')top.handrail=swatch127(src,groups127(b,[3936,3954]).flatMap(g=>g.arr))
 if(n==='MidwayStudios'){
   for(let k of [2632,2830])top['edge'+k]=swatch127(src,groups127(a,[k])[0].arr)
   for(let k of [1388,1393,1399,1405])top['edge'+k]=swatch127(src,groups127(b,[k])[0].arr)
   top.rail=swatch127(src,groups127(b,[1095,1101,1107,1113,1119,1125,1131]).flatMap(g=>g.arr))
   top.louver=swatch127(src,groups127(b,[926,968,1010,1052]).flatMap(g=>g.arr))
 }
 if(n==='MidwayStudios')top.gable=swatch127(src,groups127(b,[1293,1310]).flatMap(g=>g.arr))
 if(n==='WilderHouse')for(let k of [1726,1773,1832,1987,1715,1821,1976,2035,2040,2054,2060,2074,2080,2086])top['edge'+k]=swatch127(src,groups127(b,[k])[0].arr)
 return top
}
function paint127(tag,orig,q,top){
 let {W,H,c,colors}=orig
 assert(W===q.proof.W&&H===W)
 let dst=colors.slice(),used=new Uint8Array(W*W),sources={},from=new Set
 let changed=0,delta=[0,0,0,0],palette={},walls=0
 function put(k,y){
    assert(k>=0&&k<W*W&&!used[k]&&y.length===c,'duplicate stamp '+k)
    used[k]=1
    let n=false
    for(let i=0;i<c;i++){
       let v=Math.round(y[i]),d=Math.abs(dst[c*k+i]-v)
       assert(Number.isInteger(v)&&v>=0&&v<=255)
       dst[c*k+i]=v;delta[i]=Math.max(delta[i],d)
       if(d>0)n=true
    }
    if(n)changed++
 }
 for(let [k,u,v,id,footprint]of q.transfer){
    if(q.proof.n==='TaftHouse'&&tag==='Normal')continue
    let p=Array.from({length:c},(_,i)=>sample52(id==='near'?top.source:orig,u,v,i))
    if(footprint&&tag==='BaseColor'){
       let [sx,sy,lo,hi]=footprint,dst=[0,0,0]
       for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++){
          let X=Math.max(lo[0],Math.min(hi[0],u+x*sx/5)),Y=Math.max(lo[1],Math.min(hi[1],v+y*sy/5))
          for(let i=0;i<3;i++)dst[i]+=sample52(top.source,X,Y,i)
       }
       for(let i=0;i<3;i++)p[i]=dst[i]/25
    }
    if(q.proof.n==='TaftHouse'&&tag==='BaseColor'&&p.length===4)assert(p[3]===255||Math.abs(p[3]-255)<.001,'opacity '+p[3])
    if(tag==='Normal'&&q.proof.n==='JohnCrerarLibrary')assert(p.slice(0,3).every((v,i)=>Math.abs([128,128,255][i]-v)<1.01),'non-flat normals')
    if(id==='louver'||id==='rail')p=top[id].channels.map(x=>Math.round(x[1]))
    put(k,p)
    if(id===-1)walls++
    else if(typeof id==='number')from.add(id)
 }
 let F=planes(q.m)
 for(let [x,y,d,material]of q.proof.plates){
   if(!palette[material]){
     let f=material==='tread'?116:material==='skylightPlinth'?128:material==='skylightPane'?135:material==='stair'?80:material==='shaft'?99:material==='rim'?38:-1
     let s=(material.startsWith('edge')||material==='rail'||['handrail','pier','inside','floor','awning','railS','eaveS','poleS'].includes(material))?top[material]:material==='gable'?top.gable:f>=0?swatch127(orig,[F[f]]):top
     sources[material]=s
     palette[material]=s.channels.map(a=>Math.round(a[1]))
     assert(palette[material].length===c,'channels '+tag)
   }
   for(let j=y;j<y+d;j++)for(let i=x;i<x+d;i++)put((W-1-j)*W+i,palette[material])
 }
 let proof={W,H,c,changed,delta,sources,palette,walls,from:[...from].sort((a,b)=>a-b),transfer:q.transfer.length,old_hash:shaFile(colors),new_hash:shaFile(dst)}
 return {dst,proof}
}
function design127(n,get,texture,cfg,t=2){
 const m=get(t),F=planes(m),nFar=t===2
 let b=nFar?region127(m,'sides'):{changes:new Map,info:[]},C=b.changes
 let context={},transfer=[],Q=[],A=[]
 if(t===1||n==='SearleChemistry')A=transferMesh127(get(0),cfg.near,0,t===1)
 else if(cfg.source)A=transferMesh127(get(1),cfg.source,n==='MidwayStudios'?.002:0)
 if(nFar){
   if(n==='JohnCrerarLibrary'){
     let q=crerar127(m,C);transfer=atlasCrerar127(m,q);context=q;Q.push(...q.drop)
     A.push(...transferMesh127(get(1),[4008,4014]))
     context.flats=flatLights128(m,get,A)
     context.entry=crerarEntry128(m,get(1),C,A)
   }else if(n==='MidwayStudios'){
     let {stats,rows,drop}=midway127(m);transfer=rows;context={stats,entry:midwayEntry130(get,2,A,Q)};Q.push(...drop)
     midwayGlass128(m,get(1),C,Q,A,context,transfer)
     A.push(...transferMesh127(get(1),[1293,1310]).map(q=>({...q,material:'gable'})))
     
   }else if(n==='WilderHouse'){
      let q=wilder127(m,texture("BaseColor"));context=q;Q.push(...q.drop)
      context.entry=wilderPorch130(get,2,C,A,Q)
      let Z=get(1)
      A.push(...transferMesh127(Z,[2116]))
      for(let k of [1726,1773,1832,1987,1715,1821,1976]){
         let B=transferMesh127(Z,[k]),axis=k===1715?0:1
         if([1715,1821,1976].includes(k)){
           let [a,b]=limits(B.flatMap(f=>f.xyz.flat())),center=(a[axis]+b[axis])/2
           for(let f of B)f.xyz=f.xyz.map(p=>p.map((v,j)=>j===axis?v+(v<center?.002:-.002):v))
         }
         A.push(...B.map(f=>({...f,material:'edge'+k})))
      }
   }else if(n==='WilliamEckhardtResearchCenter'){
      let drop=eckhardt127(m,b),r=radial127(m,[97,105,113,121,129,137],1.18,6)
      A=r.added;Q.push(...r.drops,...drop);context={interior:drop,centers:r.moves,returns:corners128(m,get(1),A,Q)}
   }else if(n==='SearleChemistry'){
      context=searle128(m,get,A,Q,C)
   }else if(n==='TaftHouse'){
      let f=porch127(m,C,get(1));Q.push(...f.Q);A.push(...f.A);context=f.porch;taftFacade128(get,m,context,transfer)
   }
 }
 let removed=new Set(Q),plan=apply127(m,C,Q),start=plan.length
 let W=cfg.W,patches=A.filter(g=>!g.uv),p=room127(m,W,Math.ceil(patches.length/2),cfg.slot,n)
 tileSlots127(A,W,p)
 plan.push(...A)
 if(nFar&&['MidwayStudios','TaftHouse'].includes(n))context.align=fixShared127(n,plan)
 let lift=patches.map(g=>g.material||'top')
 for(let i=0;i<lift.length-1;i+=2)assert(lift[i]===lift[i+1],'colour pair')
 let plates=p.map((v,i)=>[...v,lift[i*2]])
 if(nFar)assert(plan.length<=500,'budget '+plan.length)
 let proof={n,t,baseline:F.length,retained:start,added:A.length,triangles:plan.length,drop:[...removed],trims:b.info.filter(a=>C.has(a.a[0])),context,plates,W}
 return {m,plan,proof,transfer}
}
function eckhardt127(m,R){
 let F=planes(m),C=R.changes
 const faces=[323,324,325,326,331]
 C.delete(26);C.delete(189);C.delete(19);C.delete(182)
 for(let i of faces){
    let f=F[i],P=f.xyz.map(p=>p[2]>26.81?[p[0],p[1],F[26].xyz[0][2]]:p)
    C.set(i,[{xyz:P,uv:f.uv,v:f.v}])
 }
 let f=F[322]
 let [r,a,b]=f.xyz,[l,h,d]=F[335].xyz,t=F[353].xyz[1]
 let X=[a,b,t,l,d,h,r],V=[f.v[1],f.v[2],F[353].v[1],F[335].v[0],F[335].v[2],F[335].v[1],f.v[0]]
 let P=[[0,1,2],[0,2,3],[0,3,4],[0,4,6],[6,4,5]]
 let U=X.map(p=>{let q=factors126(f.xyz,p);assert(q,'return cut');return mix126(f.uv,q)})
 C.set(322,P.map(k=>({xyz:k.map(i=>X[i]),v:k.map(i=>V[i]),uv:k.map(i=>U[i])})))
 let caps=[19,182,85,220,372,378,384,390]
 for(let i of caps)for(let p of F[i].xyz)assert(p[2]>=26.81&&p[2]<=26.916&&Math.abs(p[0])<=17.00001&&Math.abs(p[1])<=47.00001,'inside roof '+i)
 let buried=[3,14,90,154,159,166,177,225,313,318,373,377,385,389],contacts=contact11(m)
 for(let i of buried){
    let A=contacts.examples.filter(([u,v,s])=>s==='opposite'&&(i===u||i===v)).reduce((v,q)=>v+q[3],0)
    assert(Math.abs(A-F[i].area)<.00001,'coverage '+i)
 }
 for(let g of groups127(m,[145,344]))for(let f of g.arr){
   assert(!C.has(f.f),'return already edited')
   let P=f.xyz.map(p=>g.first===145?(p[0]<13.761?[13.749,p[1],p[2]]:p):(p[1]<47.008?[p[0],F[26].xyz[0][1],p[2]]:p))
   C.set(f.f,[{xyz:P,uv:f.uv,v:f.v}])
 }
 return [...buried,...caps]
}
function radial127(m,indices,topR,sides){
 let groups=groups127(m,indices),added=[],drops=[],moves=[]
 for(let [ix,g]of groups.entries()){
    let [a,b]=limits(g.arr.flatMap(f=>f.xyz.flat()))
    let cx=(a[0]+b[0])/2,cy=(a[1]+b[1])/2
    assert(g.count===20&&Math.abs(b[2]-38.9)<1.e-5&&sides===6)
    let start=2e7+ix*100
    let xyz=[],v=[]
    for(let [z,r,n]of [[35.7,1.05,6],[38.95,topR,12]])for(let k=0;k<n;k++){
       let t=2*Math.PI*k/n
       xyz.push([cx+r*Math.cos(t),cy+r*Math.sin(t),z].map(Math.fround));v.push(start+v.length)
    }
    for(let f of g.arr)drops.push(f.f)
    function tri(a,b,c,material='lip'){
       added.push({xyz:[xyz[a],xyz[b],xyz[c]],v:[v[a],v[b],v[c]],material})
    }
    let u=0,w=0
    while(u<6||w<12){
       let a=u%6,b=6+w%12
       if((u+1)*12<=(w+1)*6){tri(a,(u+1)%6,b,'shaft');u++}
       else {tri(a,6+(w+1)%12,b,'shaft');w++}
    }
    for(let i=1;i<11;i++)tri(6,6+i,6+i+1,'lip')
    moves.push([cx,cy])
 }
 return {added,drops,moves}
}
function corners128(m,middle,A,Q){
 let F=planes(m),G=planes(middle),drops=[1,7,13,164,170,176],pillars=[5297,5303,5363,5369]
 let J=scene32(m)
 for(let k of drops){
    let f=F[k]
    assert(f.n[2]>.999&&f.xyz.every(p=>Math.abs(p[2]-6.1)<.00002&&Math.abs(p[0])<=16.101&&Math.abs(p[1])<=46.101))
    assert(f.xyz.every(p=>J.intersect(p,[0,0,1],30,null,.00003).i>=0))
    Q.push(k)
 }
 let n=0
 for(let t of transferMesh127(middle,pillars)){
    if(t.xyz.every(p=>p[2]>5.899))continue
    for(let i=0;i<3;i++){
       let p=t.xyz[i]
       if(p[2]>5.899){
          let u=J.intersect([p[0],p[1],1],[0,0,1],10)
          assert(u.i>=0&&Math.abs(u.d-4.9)<.00002,'seat '+u.d)
          t.xyz[i]=[p[0],p[1],5.901]
       }
    }
    A.push({...t,material:'pier'});n++
 }
 assert(n===40,'corner piers')
 let refs=[39,4239,65,3499]
 for(let i of refs){
    let f=G[i]
    A.push({xyz:f.xyz.map(p=>i===39||i===4239?p:[p[0],Math.max(p[1],45.41),p[2]]),v:f.v.map(j=>j+3500000),material:i===39||i===4239?'inside':'floor'})
 }
 return {drops,pillars,refs}
}

function porch127(m,C,middle){
 const F=planes(m),S=scene32(m),lift=[],A=[],Q=[]
 let poles=[]
 let Qpush=(f,kind)=>{
    if(kind!=='replaced'){
       for(let i=0;i<15;i++)for(let j=0;j+i<15;j++){
          let r=(i+.003)/14.01,t=(j+.003)/14.01,x=mix126(f.xyz,[r,t,1-r-t])
          let h=S.intersect(x,f.n,.6001,null,.00001)
          assert(h.i>=0&&dot(h.f.n,f.n)>.99,'cap coverage '+f.f)
       }
       lift.push(f.f)
    }
    assert(!C.has(f.f))
    Q.push(f.f)
 }
 for(let [top,base]of [[160,311],[172,299],[335,405],[347,441],[429,453]]){
    let g=groups127(m,[top])[0],B=[],ground=groups127(m,[base])[0]
    for(let f of ground.arr)Qpush(f,'replaced')
    B=ground.arr.flatMap(f=>f.xyz).filter(p=>p[2]<.00001)
    let max=0
    for(let f of g.arr){
       if(f.n[2]>.999){Qpush(f,'canopy');continue}
       let xyz=f.xyz.map(p=>{
          if(p[2]>4.5)return p
          assert(p[2]>1.09&&p[2]<1.11)
          let u=B.find(q=>Math.abs(q[0]-p[0])<.025002&&Math.abs(q[1]-p[1])<.025002)
          assert(u,'pillar footprint')
          max=Math.max(max,Math.max(Math.abs(p[0]-u[0]),Math.abs(p[1]-u[1])))
          return u
       })
       C.set(f.f,[{xyz,v:f.v,uv:f.uv}])
    }
    poles.push([top,base,max])
 }
 for(let f of groups127(m,[287])[0].arr)if(f.n[2]>.999)Qpush(f,'dormer cap')
 for(let f of groups127(m,[80])[0].arr)Qpush(f,'replaced')
 let G=groups127(middle,[2471,2477,2483,2489,2495,2501,2507])
 let bounds=G.map(g=>limits(g.arr.flatMap(f=>f.xyz.flat())))
 let [x0,x1]=bounds[0].map(p=>p[0])
 let points=[],last=0
 for(let [i,[a,b]]of bounds.entries()){
    assert(Math.abs(a[0]-x0)+Math.abs(b[0]-x1)<.00002&&Math.abs(b[2]-(1.22-.15*i))<.00002)
    points.push([i?last:a[1],b[2]],[b[1],b[2]])
    last=b[1]
 }
 let L=bounds.at(-1)[0]
 points.push([last,L[2]],[L[1],L[2]],[L[1],bounds.at(-2)[0][2]],[bounds[0][0][1],bounds[0][0][2]])
 let N=points.length,xyz=[x0,x1].flatMap(x=>points.map(p=>[x,...p])),offset=3e7
 function tri(a,b,c){
   A.push({xyz:[xyz[a],xyz[b],xyz[c]],v:[offset+a,offset+b,offset+c],material:'stair'})
 }
 for(let i=0;i<N;i++){
    let j=(i+1)%N
    tri(i,N+i,N+j);tri(i,N+j,j)
 }
 let rest=points.map((p,i)=>i)
 while(rest.length>2){
    let done=false
    for(let i=0;i<rest.length;i++){
       let a=rest[(i+rest.length-1)%rest.length],b=rest[i],c=rest[(i+1)%rest.length]
       if(ar([points[a],points[b],points[c]])>=-1.e-6)continue
       if(rest.some(j=>a!==j&&b!==j&&c!==j&&factors126([xyz[a],xyz[b],xyz[c]],xyz[j])))continue
       tri(a,b,c);tri(N+a,N+c,N+b)
       rest.splice(i,1);done=true;break
    }
    assert(done,'stair profile')
 }
 let edge=bay127(m,middle);A.push(...edge.a)
 return {A,Q,porch:{bounds,points,lift,poles,edge:edge.ctrl}}
}
function bay127(m,middle){
 let raw=groups127(middle,[1809,1928,1985]).map(g=>limits(g.arr.flatMap(f=>f.xyz.flat())))
 let front=raw[1],h=front[1][1],lo=front[0][2],hi=front[1][2],mid=(lo+hi)/2
 assert(Math.abs(lo-8.62)<1.e-5&&Math.abs(hi-8.78)<1.e-5&&Math.abs(h-19.61)<1.e-5)
 let A=groups127(m,[66])[0],corners=[A.arr[0].xyz[1],A.arr[1].xyz[1],A.arr[0].xyz[0],A.arr[0].xyz[2]]
 let norm=(p,q)=>unit([p[1]-q[1],q[0]-p[0],0]),right=[0,1,2].map(i=>norm(corners[i],corners[i+1]))
 let bis=corners.map((p,i)=>{
    if(i===0)return right[0]
    if(i===3)return right[2]
    let s=unit(add(right[i-1],right[i]));return mul(s,1/dot(s,right[i]))
 })
 let points=corners.flatMap((p,i)=>[[-.012,lo],[h-corners[1][1],mid],[-.012,hi]].map(([d,z])=>[p[0]+d*bis[i][0],p[1]+d*bis[i][1],z]))
 let a=[],tri=(x,y,z)=>a.push({xyz:[points[x],points[y],points[z]],v:[4e7+x,4e7+y,4e7+z],material:'stair'})
 for(let i=0;i<3;i++)for(let j=0;j<3;j++){
    let u=3*i+j,w=3*i+(j+1)%3
    tri(u,w,w+3);tri(u,w+3,u+3)
 }
 tri(2,1,0);tri(9,10,11)
 assert(a.length===20)
 return {a,ctrl:{raw,points}}
}
function crop127(get,t){
 const body=get(t,'',1),m=get(t,'_Win'),source=t===2?get(0,'_Win'):m,F=planes(source)
 let lift=F.map(f=>t===2?{
     v:f.v,uv:f.uv,xyz:f.xyz.map(x=>x.map((v,j)=>Math.fround(v+(f.f===216||f.f===217?0:.2*f.n[j]))))
 }:face33(source,f))
 const f=lift[216],g=lift[217],P=limits(f.xyz.flat())
 assert(F[216].n[1]>.999999&&F.length===226&&f.xyz[0][2]>11&&f.xyz[2][2]<9.56)
 let y=f.xyz[0][1],A=P[0][2],B=P[1][2],S=scene32(body),heights=[],cover=0,total=0,covered=[]
 let x=P[1][0]
 assert(Math.abs(P[1][0]-P[0][0]-1.12)<.00001)
 for(let i=0;i<101;i++){
    let u=x-(i+.5)/101*1.12
    let h=S.intersect([u,y,10.3],[0,0,-1],.55,v=>v.n[1]>.6&&v.n[2]>.45)
    if(h.i>=0&&Math.abs(10.3-h.d-9.98435)<.00005)heights.push(10.3-h.d)
 }
 assert(heights.length===101,'roof profile '+heights.length)
 let z=Math.fround(9.98437);assert(z>Math.max(...heights)&&z-Math.max(...heights)<.00004)
 for(let i=0;i<82;i++)for(let j=0;j<24;j++){
    let u=x-(i+.5)/82*1.12,v=A+(j+.5)/24*(z-A)
    let p=[u,y,v],h=S.intersect(p,[0,1,0],1.0,null,1e-7)
    total++
    if(h.i>=0)cover++
    if(h.i!==-1&&h.f.n[1]>.6)covered.push(h.d)
 }
 assert(cover===total)
 let seed=planes(get(0,'_Win'))[216],old=seed.uv[2][1],hi=seed.uv[0][1],low=seed.xyz[2][2],upper=seed.xyz[0][2],uv=old+(hi-old)*(z-low)/(upper-low)
 for(let w of [216,217]){
    let k=lift[w],V=k.uv.map((p,i)=>k.xyz[i][2]<9.56?[p[0],uv]:p)
    let xyz=k.xyz.map(p=>p[2]<9.56?[p[0],p[1],z]:p)
    lift[w]={v:k.v,xyz,uv:V}
 }
 return {m,lift,stats:{t,prior:A,to:z,uv:[old,uv],hits:heights.length,roof:quant(heights,[0,1],8),center_back:quant(covered),buried:cover,total}}
}
function taftGrades127(get){
 let rows=[]
 for(let [t,x]of [[0,0],[0,1],[1,0],[1,1],[2,0],[2,1]]){
   let m=get(t,'',x),S=scene32(m),up=[],foot=[],P=[],hits=0,loose=0
   for(let i=0;i<7;i++){
      let n=0,k=0,d=[],expect=1.22-.15*i
      for(let u=0;u<64;u++)for(let v=0;v<13;v++){
         let p=[7.80+3.4*(u+.31)/64,22.03+.27*i+.27*(v+.37)/13,1.6]
         let h=S.intersect(p,[0,0,-1],2)
         n++
         if(h.i>=0){
            let z=p[2]-h.d;d.push(z)
            if(Math.abs(z-expect)<.00002)k++
         }
      }
      up.push({step:i,n,atHeight:k,range:quant(d,[0,1],6)})
   }
   for(let i=0;i<80;i++)for(let j=0;j<16;j++){
      let h=S.intersect([7.8+3.4*(i+.28)/80,23.32+.6*(j+.57)/16,-.25],[0,0,1],1)
      if(h.i>=0)foot.push(h.d-.25)
   }
   for(let i=0;i<160;i++)for(let j=0;j<21;j++){
      let p=[7.8+(i+.5)*6.3/160,20,8.7+.02*(j+.5)/21]
      let h=S.intersect(p,[0,-1,0],2.4)
      if(h.i>=0&&h.f.n[1]>.01){
         hits++
         P.push(20-h.d)
         if(20-h.d<19.399)loose++
      }
   }
   rows.push({t,trial:x,up,last_below:{total:1280,hits:foot.length,at_2cm:foot.filter(x=>Math.abs(x-.02)<.00002).length,span:quant(foot,[0,1],6)},bay:{n:3360,front:hits,recess:loose,y:quant(P)}})
 }
 return rows
}
function clip127(f,g){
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
 return p
}
function exposed127(m){
 let c=contact11(m),F=planes(m),S=scene32(m),same=0,opposite=0,visible=0,found=[],total=0
 for(let [i,j,dir,area]of c.examples){
   let f=F[i],g=F[j],u=f.n.map(Math.abs),k=u.indexOf(Math.max(...u)),i1=(k+1)%3,i2=(k+2)%3
   let axes=v=>[v[i1],v[i2]]
   let P=clip127(f.xyz.map(axes),g.xyz.map(axes))
   if(!P.length)continue
   let a=[0,0,0];for(let p of P){a[i1]+=p[0]/P.length;a[i2]+=p[1]/P.length}
   a[k]=(f.w-dot(f.n,a))/f.n[k]
   let n=0,ex=null
   for(let el of [2,18,42,69])for(let az=0;az<360;az+=15){
      let v=camera34({origin:[0,0,0],az,el,w:20,W:8,H:8}).view
      if(dot(v,f.n)<.0001)continue
      total++
      if(S.intersect(a,v,200,h=>h.f!==i&&h.f!==j,.00004).i<0){n++;if(!ex)ex=[az,el]}
   }
   if(n){
      visible+=n;if(dir==='same')same++;else opposite++
      if(found.length<8)found.push([i,j,dir,area,n,ex,nd(a,5)])
   }
 }
 return {same,opposite,visible,total,found}
}
function aggregate127(...ms){
 let p=new Float64Array(ms.reduce((s,m)=>s+m.p.length,0)),t=new Int32Array(ms.reduce((s,m)=>s+m.t.length,0)),q=new Float64Array(t.length*2)
 let a=0,b=0
 for(let m of ms){
    p.set(m.p,a);q.set(m.q,b*2)
    for(let i=0;i<m.t.length;i++)t[b+i]=m.t[i]+a/3
    a+=m.p.length;b+=m.t.length
 }
 return {p,t,q}
}
function surface127(n,t,cfg){
 if(cfg.glass)return t<cfg.glass?'_Gls':null
 if(cfg.none)return null
 return '_Win'
}
function glass127(get,n,t,x,cfg){
 let l=surface127(n,t,cfg)
 return l?get(t,l,x):null
}
function check127(n,t,get,texture,cfg){
 let q=design127(n,get,texture,cfg,t),m=get(t,'',1);verifyWriter(q.m,q.plan,m)
 let R={plan:q.proof,regen:recheck67(q.plan,m)}
 if(t===2){
   R.exposure=[exposed127(q.m),exposed127(m)]
   let contact=contact11(m,.00002,q.proof.retained)
   R.contact={...contact,examples:contact.examples.slice(0,6)}
   R.chart=overlapReport34(m,q.proof.retained)
   R.chart_total=[overlapReport34(q.m),overlapReport34(m)]
   R.audit=[q.m,m].map(v=>geoaudit33(v))
   R.connected=[q.m,m].map(v=>physical122(v,.00001,5))
   R.side=[q.m,m].map(v=>fastViews111(v,sweep111(12,[2,18,39,75],cfg.w,cfg.origin,288,288),5))
 }else{
   let fs=planes(m),p=q.proof.retained
   let pair={same:0,opposite:0,examples:[]}
   for(let i=p;i<fs.length;i++){
     let f=fs[i],axis=f.n.map(Math.abs),k=axis.indexOf(Math.max(...axis)),xy=g=>g.xyz.map(v=>[v[(k+1)%3],v[(k+2)%3]])
     for(let j=0;j<i;j++){
       let g=fs[j]
       if(Math.abs(dot(f.n,g.n))<.99999995||!g.xyz.every(x=>Math.abs(dot(x,f.n)-f.w)<.00002))continue
       let a=overlap34(xy(f),xy(g))/axis[k]
       if(a>1e-7){
          let z=dot(f.n,g.n)>0?'same':'opposite';pair[z]++
          if(pair.examples.length<5)pair.examples.push([i,j,a])
       }
     }
   }
   R.contact=pair
 }
 return R
}
function range127(n,get,cfg){
 let {w,origin}=cfg
 let M=(t,s,trial)=>s?(glass127(get,n,t,trial,cfg)||{p:[],t:[],q:[]}):get(t,'',trial)
 let Q=switch123(M,sweep111(16,[4,21,48],w,origin,288,288))
 return {cameras:Q.cameras,stats:Q.stats}
}
function peak127(n,get,cfg){
 let near=get(0),groups=groups127(near,cfg.near),prior=scene32(near),rows=[]
 for(let [t,trial]of [[0,0],...(n==='TaftHouse'||cfg.porch?[[0,1]]:[]),[1,0],...(cfg.middle||cfg.porch||n==='TaftHouse'?[[1,1]]:[]),[2,0],[2,1]]){
   let m=get(t,'',trial),S=scene32(m),v=[]
   for(let g of groups){
     let U=[],C=[],miss=[],up=0,exterior=0
     for(let f of g.arr){
        if(f.n[2]<.001)continue
        for(let i=0;i<14;i++)for(let j=0;j+i<14;j++){
           let u=(i+.42)/14,b=(j+.23)/14,p=mix126(f.xyz,[1-u-b,u,b])
           let x=[p[0],p[1],p[2]+3],a=prior.intersect(x,[0,0,-1])
           up++
           if(a.i<0||Math.abs(a.d-3)>.00005)continue
           exterior++
           let h=S.intersect(x,[0,0,-1])
           if(h.i===-1){miss.push(p);continue}
           U.push(3-h.d)
           if(Math.abs(h.d-3)<.0001)C.push(h.i)
        }
     }
     let [a,b]=limits(g.arr.flatMap(f=>f.xyz.flat()))
     v.push({id:g.first,a,b,up,exterior,same_01mm:C.length,missing:miss.length,deviation:quant(U),over1cm:U.filter(x=>Math.abs(x)>.01).length,maxAbsolute:U.reduce((v,r)=>Math.max(v,Math.abs(r)),0)})
   }
   rows.push({t,trial,bounds:limits(m.p),rows:v})
 }
 return rows
}
function event127(n,t,get,cfg){
 let arr=[]
 for(let trial of t===2||t===1&&cfg.middle||cfg.porch||n==='TaftHouse'||n==='SearleChemistry'?[0,1]:[0]){
   let m=get(t,'',trial),w=glass127(get,n,t,trial,cfg),windows=null
   if(w){
      let R=segments52(m,w)
      windows={name:w.f,tris:w.t.length/3,sha:w.sha,n:R.length,span:R.reduce((v,g)=>v+g.length,0),examples:R.slice(0,3)}
      if(surface127(n,t,cfg)==='_Win'){
         let S=windowSupport123(m,w,5)
         windows.support={...S,rows:S.rows.filter(v=>v[2]>0).slice(0,6).map(r=>r.map(v=>Number.isFinite(v)?v:null))}
      }
   }
   arr.push({trial,triangles:m.t.length/3,bounds:limits(m.p),sha:m.sha,windows})
 }
 return arr
}
function grade127(get,n,cfg,x){
 let A=(t,s,b)=>{
    let m=get(t,'',b),w=cfg.glass&&glass127(get,n,t,b,cfg)
    return w?aggregate127(m,w):m
 }
 return grade6(A,x)
}
function tasks127(n,get,texture,cfg){
 let tasks={far:()=>check127(n,2,get,texture,cfg),range:()=>range127(n,get,cfg),peak:()=>peak127(n,get,cfg)}
 if(cfg.porch){
    for(let t of [0,1])tasks['join'+t]=()=>entryPlan130(n,get,t)
    tasks.bearing=()=>[0,1,2].map(t=>entryTests130(n,get,t))
 }
 if(cfg.middle)tasks.middle=()=>check127(n,1,get,texture,cfg)
 for(let b of [0,1])tasks['grade'+b]=()=>grade127(get,n,cfg,b)
 for(let t of [0,1,2])tasks['model'+t]=()=>event127(n,t,get,cfg)
 if(['JohnCrerarLibrary','WilliamEckhardtResearchCenter'].includes(n))tasks.focus=()=>focused128(n,get,design127(n,get,texture,cfg).proof.context)
 if(n==='SearleChemistry')tasks.panes=()=>[0,1,2].map(t=>{let {m,lift,stats}=paneTrim128(get,t),w=get(t,'_Win',true);verifyWriter(m,lift,w);return stats})
 if(n==='TaftHouse'){
    tasks.panes=()=>[0,1,2].map(t=>{let {m,lift,stats}=crop127(get,t),w=get(t,'_Win',true);verifyWriter(m,lift,w);return stats})
    tasks.steps=()=>taftGrades127(get)
    for(let t of [0,1])tasks['arches'+t]=()=>archCheck129(get,t)
 }
 return tasks
}
function measure35(info,get,texture){
 const n=info.base,cfg=info.config,run=tasks127(n,get,texture,cfg),stats={}
 for(let [key,f]of Object.entries(run))stats[key]=f()
 let q=design127(n,get,texture,cfg,2),near=n==='TaftHouse'?null:get(0),middle=near&&get(1)
 if(q.proof.plates.length||q.transfer.length)for(let tag of tags127){
    let a=texture(tag),w=texture(tag,true),C=n==='TaftHouse'?{source:texture(tag,false,true)}:samples127(n,texture(tag,false,true),near,middle)
    let {dst,proof}=paint127(tag,a,q,C)
    assert(w.W===a.W&&w.H===a.H&&w.c===a.c&&shaFile(w.colors)===proof.new_hash,'pixels '+tag)
    stats['chart'+tag]=proof
 }
 return stats
}
function seam127(getM,getT,l,r,trial){
 let a=getM(l,'',trial),b=getT(r,'',trial),m=aggregate127(a,b)
 let Z=scene32(m),R=[]
 for(let [p,q,w,h]of [[-.45,-2.55,15.9,1.1],[-.85,-1.95,.9,3.9]]){
   let nx=256,ny=32,B=[],U=[],empty=0,open=0,cover=0,lower=0
   for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
      let x=p+(i+.413)*w/nx,y=q+(j+.669)*h/ny
      let d=Z.intersect([x,y,20],[0,0,-1],22,f=>f.n[2]>.00001),u=Z.intersect([x,y,-1],[0,0,1],20,f=>f.n[2]<-.00001)
      if(d.i<0)empty++
      else {let t=20-d.d;B.push(t);if(t<3)open++;if(d.i<a.t.length/3)cover++}
      if(u.i>=0){U.push(u.d-1);if(u.d<1.05001)lower++}
   }
   R.push({rectangle:[p,q,w,h],nx,ny,empty,open,cover,lower,up:quant(B),down:quant(U)})
 }
 let frame=sweep111(12,[3,22,51],61,[0,0,6],288,288)
 let surf=fastViews111(m,frame,5)
 let exposure=(l===2&&r===2)?exposed127(m):null
 let assemblyWithWindows=seamWin129(getM,getT,l,r,trial)
 return {midway:l,taft:r,trial,range:R,surf,exposure,assemblyWithWindows}
}
function planPair127(){
  return [[0,0,1],[1,1,1],[2,2,0],[2,2,1],[0,1,1],[1,0,1],[1,2,1],[2,1,1],[2,0,1],[0,2,1]]
}
function seamWin129(getM,getT,l,r,trial){
 let a=getM(l,'',trial),b=getT(r,'',trial),aw=getM(l,'_Win',trial),bw=getT(r,'_Win',trial)
 let f=aggregate127(a,b,aw,bw)
 let frame=sweep111(12,[3,22,51],61,[0,0,6],288,288),R=fastViews111(f,frame,8)
 return {midway:l,taft:r,trial,triangles:[a,b,aw,bw].map(g=>g.t.length/3),report:R}
}

// Bake the louver blades and roof-light bars from measured intermediate geometry.
function chartRects128(m,W,sizes,initial=[],start=0){
 const used=space38(m,W,2.02).used,slots=[]
 function mark(x,y,w,h){for(let j=y-2;j<y+h+2;j++)used.fill(1,j*W+x-2,j*W+x+w+2)}
 for(let [x,y,d]of initial)mark(x,y,d,d)
 for(let [w,h]of sizes){
    let ok=false
    for(let y=4;y<W-h-3&&!ok;y+=2)for(let x=4+start;x<W-w-3;x+=2){
       let clear=true
       for(let j=y;j<y+h;j++)if(used.subarray(j*W+x,j*W+x+w).includes(1)){clear=false;break}
       if(clear){mark(x,y,w,h);slots.push([x,y,w,h]);ok=true;break}
    }
    assert(ok,'no space '+w+' '+h)
 }
 return slots
}
function midwayGlass128(m,Z,C,Q,A,context,transfer){
 let F=planes(m),G=groups127(m,[38])[0],B=groups127(Z,[1094,1137]),H=scene32(Z)
 let slots=chartRects128(m,1024,[[92,92],[92,92],...[0,1,2,3].map(()=>[56,52])],[],184)
 let ids=new Map,proof=[],stats=[]
 let list=groupFaces(Z)
 for(let k of [...Array.from({length:28},(_,i)=>926+i*6),...[1094,1137].flatMap(i=>Array.from({length:7},(_,j)=>i+1+j*6))]){
    let g=list.find(v=>v.first===k);assert(g&&g.arr.length===12,'detail '+k)
    for(let f of g.arr)ids.set(f.f,k)
 }
 function draw(slot,orig,dst,roof,label){
    let [x,y,w,h]=slot
    let [low,hi]=limits(orig.flatMap(f=>f.uv.flat()),2)
    let coords=p=>p.map(([u,v])=>[(u-low[0])/(hi[0]-low[0]),(v-low[1])/(hi[1]-low[1]),0])
    let mapper=f=>coords(f.uv).map(([a,b])=>[(x+4+(w-8)*a)/1024,(y+4+(h-8)*b)/1024])
    let side=orig[0].n,counts={}
    for(let v=0;v<h;v++)for(let u=0;u<w;u++){
      const at=[(u+.5-4)/(w-8),(v+.5-4)/(h-8),0].map(t=>Math.max(.0003,Math.min(.9997,t)))
      let drawn=false
      for(let i=0;i<orig.length;i++){
        let a=orig[i],r=factors126(coords(a.uv),at)
        if(!r)continue
        let P=mix126(dst[i].xyz,r),t=mix126(a.uv,r)
        let hit=H.intersect(plus(P,side,.16),mul(side,-1),.25)
        let g=ids.get(hit.i),o=roof?'pane':'housing'
        if(g!==undefined){o=roof?'rail':'louver';counts[g]=(counts[g]||0)+1}
        transfer.push([(1023-(v+y))*1024+u+x,...t,o])
        drawn=true;break
      }
      assert(drawn)
    }
    assert(Object.keys(counts).length===7,label+' projection')
    for(let i=0;i<orig.length;i++)dst[i].uv=mapper(orig[i])
    proof.push({label,slot,counts})
 }
 Q.push(...G.arr.map(f=>f.f))
 for(let i=0;i<2;i++){
    let T=B[i],to=[],off=3000000+i*100000
    for(let f of G.arr){
       let xyz=f.xyz.map((p,j)=>{
          let q=T.arr.flatMap(k=>k.xyz).find(x=>Math.abs(x[0]-p[0])<.00001&&Math.abs(x[1]-p[1]-(i?3.5:-5.5))<.00001)
          assert(q&&Math.abs(q[2]-p[2])<.00001)
          return q
       })
       to.push({v:f.v.map(v=>v+off),xyz})
    }
    draw(slots[i],G.arr,to,true,'skylight '+T.first)
    let a=skirt128(m,to,G.arr[0].n)
    stats.push(a.depth)
    A.push(...to,...a.plan.map(q=>({...q,material:'rail'})))
 }
 context.depth=stats
 for(let i=0;i<4;i++){
    let fs=[F[28+i],F[152+i]],to=fs.map(f=>({xyz:f.xyz,v:f.v}))
    draw(slots[2+i],fs,to,false,'side '+i)
    for(let j=0;j<2;j++){assert(!C.has(fs[j].f),'housing carrier');C.set(fs[j].f,[to[j]])}
 }
 context.projection=proof
}

function skirt128(m,arr,s,extra=.0012){
 let S=scene32(m),D=new Map,P=[],O=[]
 for(let f of arr)for(let j=0;j<3;j++){
   let a=f.v[j],b=f.v[(j+1)%3]
   if(D.has(b+'/'+a)){D.delete(b+'/'+a);continue}
   D.set(a+'/'+b,{a,b,u:f.xyz[j],v:f.xyz[(j+1)%3]})
 }
 assert(D.size===4)
 
 function foot(p){
    let h=S.intersect(p,mul(s,-1),.1,null,.00002)
    assert(h.i>=0&&h.d>.048&&h.d<.049&&dot(h.f.n,s)>.99999)
    P.push(h.d)
    return plus(p,s,-h.d-extra)
 }
 for(let {a,b,u,v}of D.values()){
    let r=foot(u),t=foot(v)
    O.push({xyz:[v,u,r],v:[b,a,2e7+a]},{xyz:[v,r,t],v:[b,2e7+a,2e7+b]})
 }
 return {plan:O,depth:P}
}


function flatLights128(m,get,added){
 let middle=get(1),glass=get(1,'_Gls'),statistics=[]
 let gs=groups127(middle,[4032,4038,4044,4050,4056]),ps=groups127(glass,[514,520,526,532,538])
 let R=scene32(m)
 for(let i=0;i<5;i++){
   let b=gs[i],p=ps[i],ring=(g,z)=>{let [l,h]=limits(g.arr.flatMap(f=>f.xyz.flat()))
     return [[l[0],l[1],z],[h[0],l[1],z],[h[0],h[1],z],[l[0],h[1],z]]}
   let corners=g=>limits(g.arr.flatMap(f=>f.xyz.flat())),[lo,hi]=corners(b),[l,h]=corners(p)
   assert([0,1].every(k=>Math.abs(l[k]-lo[k]-.1)<.00002&&Math.abs(hi[k]-h[k]-.1)<.00002),'plinth')
   assert(Math.abs(lo[2]-15.35)<.00002&&Math.abs(hi[2]-15.95)<.00002&&Math.abs(h[2]-15.995)<.00002&&l[2]<hi[2])
   let A=ring(b,lo[2]-.0015),B=ring(b,hi[2]),C=ring(p,hi[2]),D=ring(p,h[2])
   let vertices=[...A,...B,...C,...D],id=13000000+i*16,rests=[]
   function quad(a,b,c,d,material){
     for(let tri of [[a,b,c],[a,c,d]])added.push({xyz:tri.map(k=>vertices[k]),v:tri.map(k=>id+k),material})
   }
   for(let j=0;j<4;j++){
     let k=(j+1)%4
     let hit=R.intersect(plus(A[j],[0,0,1],.05),[0,0,-1],.1)
     assert(hit.i>=0&&Math.abs(.05-hit.d-.0055)<.00001)
     rests.push(hi[2]-lo[2]+.0015-(.05-hit.d))
     quad(j,k,k+4,j+4,'skylightPlinth')
     quad(j+4,k+4,k+8,j+8,'skylightPlinth')
     quad(j+8,k+8,k+12,j+12,'skylightPane')
   }
   quad(12,13,14,15,'skylightPane')
   statistics.push({id:b.first,glass:p.first,lo,hi,l,h,rests})
 }
 return statistics
}


function crerarEntry128(m,middle,changes,A){
 let f=walls127(m).mp.get(115),T=groups127(middle,[3912])[0].arr.filter(t=>t.n[2]>.999&&t.f<4000)
 let tiers=T.map(g=>limits(g.xyz.flat())).sort((r,s)=>r[0][0]-s[0][0])
 assert(f.ids.length===2&&f.s===1&&T.length===4&&!changes.has(115),'stair')
 let x=f.P[0][0],y=tiers[0][0][1],z=tiers[0][1][1],a=f.lo[0],b=f.hi[0]
 let q=14000000,registry=new Map
 const p=(u,v,w)=>[u,v,w],v=t=>{let k=t.join('/');if(!registry.has(k))registry.set(k,q++);return registry.get(k)}
 function add(a,b,c,d){for(let xyz of [[a,b,c],[a,c,d]])A.push({xyz,v:xyz.map(v),material:'tread'})}
 let P=[]
 for(let [lo,hi]of [[a,y],[z,b]]){
   let w=[[lo,0],[hi,0],[hi,f.hi[1]],[lo,f.hi[1]]]
   for(let J of [[0,1,2],[0,2,3]]){
     let xyz=J.map(i=>[x,...w[i]]),uv=J.map(i=>{
       let [u,t]=w[i],l=t?3:0,r=t?2:1,k=(u-a)/(b-a)
       return f.T[l].map((x,j)=>x*(1-k)+f.T[r][j]*k)
     })
     P.push({xyz,v:xyz.map(v),uv})
   }
 }
 changes.set(115,P);changes.set(260,[])
 for(let [i,[lo,hi]]of tiers.entries()){
    let a=i?lo[0]:x,b=hi[0],h=i?hi[2]:f.hi[1],t=tiers[i+1]?.[0][2]||0
    assert(Math.abs(h-t-.15)<.000008&&b>a&&Math.abs(lo[1]-y)<.00001&&Math.abs(hi[1]-z)<.00001)
    add(p(a,y,h),p(b,y,h),p(b,z,h),p(a,z,h))
    add(p(b,y,t),p(b,z,t),p(b,z,h),p(b,y,h))
    add(p(a,y,0),p(b,y,0),p(b,y,h),p(a,y,h))
    add(p(b,z,0),p(a,z,0),p(a,z,h),p(b,z,h))
    add(p(a,z,0),p(b,z,0),p(b,y,0),p(a,y,0))
 }
 for(let a of transferMesh127(middle,[3936,3954])){
   if(a.xyz.every(q=>Math.abs(q[2]-.6)<.00001))continue
   a.xyz=a.xyz.map(p=>Math.abs(p[2]-.6)<.00001?[p[0],p[1],f.hi[1]-.001]:p)
   A.push({...a,material:'handrail'})
 }
 return {start:x,tiers,y,z}
}



function rim128(m,caps,C){
 const O=[],J=groups127(m,[73,81,89,97])
 for(let [i,g]of J.entries()){
   let [low,high]=limits(g.arr.flatMap(t=>t.xyz.flat())),x=(low[0]+high[0])/2,y=(low[1]+high[1])/2
   let L=[],U=[],k=17900000+i*100
   function angle(p,n){
      return (n+Math.round(n*Math.atan2(p[1]-y,p[0]-x)/(Math.PI*2)))%n
   }
   let point=(p,a)=>({p,v:k+a})
   for(let f of g.arr){
     if(Math.abs(f.n[2])>.999)continue
     let pts=f.xyz.map((p,j)=>{
        if(p[2]<24)return {p,v:f.v[j]}
        let t=angle(p,6)
        return L[t]??=point([p[0],p[1],26.72],t)
     })
     C.set(f.f,[{xyz:pts.map(p=>p.p),v:pts.map(p=>p.v),uv:f.uv}])
   }
   for(let f of caps){
     let p=f.xyz[0]
     if(Math.hypot(p[0]-x,p[1]-y)>1||!f.xyz.every(a=>Math.abs(a[2]-26.82)<.00001))continue
     for(let t of f.xyz){let a=angle(t,12);U[a]??=point(t,a+6)}
   }
   assert(L.filter(Boolean).length===6&&U.filter(Boolean).length===12)
   function tri(...P){O.push({xyz:P.map(t=>t.p),v:P.map(t=>t.v),material:'top'})}
   for(let j=0;j<6;j++){
      let a=L[j],b=L[(j+1)%6],r=U[2*j],s=U[2*j+1],t=U[(2*j+2)%12]
      tri(a,s,r);tri(a,b,s);tri(b,t,s)
   }
   for(let j=1;j<11;j++)tri(U[0],U[j],U[j+1])
 }
 assert(O.length===112)
 return O
}
function ring128(middle){
 const bounds=groups127(middle,[6135,6141,6147,6153]).map(g=>limits(g.arr.flatMap(f=>f.xyz.flat())))
 let [[a,b],[c,d],[e,f],[g,h]]=bounds
 const O=[[a[0],a[1]],[b[0],a[1]],[h[0],g[1]],[h[0],h[1]],[d[0],d[1]],[c[0],d[1]],[e[0],f[1]],[e[0],e[1]]]
 const I=[[f[0],b[1]],[g[0],b[1]],[g[0],c[1]],[f[0],c[1]]]
 const points=[...O,...I],A=[]
 let at=k=>[...points[k%12],k<12?20.1985:20.44]
 function add(i,j,k){let v=[i,j,k];A.push({xyz:v.map(at),v:v.map(x=>x+18700000),material:'eaveS'})}
 function side(i,j){add(i,j,j+12);add(i,j+12,i+12)}
 function horizontal(i,j,k){add(k,j,i);add(i+12,j+12,k+12)}
 for(let i=0;i<4;i++){
   let x=2*i,y=x+1,z=(y+1)%8,p=8+i,q=8+(i+1)%4
   side(x,y);side(y,z);side(q,p)
   horizontal(x,y,q);horizontal(x,q,p);horizontal(y,z,q)
 }
 return A
}
function searle128(m,get,A,Q,C){
 const caps=rim128(m,A,C)
 A.length=0;A.push(...caps)

 let middle=get(1),awning=transferMesh127(middle,[3774,1819]).filter(t=>!t.xyz.every(p=>Math.abs(p[0]+18.9)<.00002||Math.abs(p[0]+.1)<.00002))
 let roof=transferMesh127(middle,[6319,6337]).filter(r=>!r.xyz.every(p=>p[2]<23.36)),wall=ring128(middle)
 let faces=[]
 for(let g of groups127(m,[73,81,89,97]))for(let f of g.arr){
    if(Math.abs(f.n[2])<.999)continue
    assert(f.xyz.every(p=>p[2]<23.36&&p[2]>23.34||p[2]>26.72&&p[2]<26.82))
    faces.push(f.f)
 }
 assert(faces.length===32&&roof.length===64)
 Q.push(...faces)
 let poles=[]
 for(let [x,s,ids]of [[0,1,[1771,1777,1783]],[-19,-1,[3726,3732,3738]]])
 for(let t of transferMesh127(middle,ids)){
    if(t.xyz.every(p=>(p[0]-x)*s<-.1))continue
    poles.push({...t,xyz:t.xyz.map(p=>[x+s*((p[0]-x)*s>.01?.02075:p[2]<.01?0:-.0008),p[1],p[2]]),material:'poleS'})
 }
 assert(poles.length===60);A.push(...poles)
 A.push(...awning.map(f=>({...f,material:'awning'})),...roof.map(f=>({...f,material:'railS'})),...wall.map(f=>({...f,material:'eaveS'})))
 return {removed:faces,pillars:[1771,1777,1783,3726,3732,3738],awning:[3774,1819],roof:[6319,6337],parapet:[6135,6141,6147,6153],crown:112}
}
function paneTrim128(get,t){
 let body=get(t,'',1),m=get(t,'_Win'),F=planes(m),B=planes(body),S=scene32(body),lift=[],stats=[]
 let reference=planes(get(0,'_Win'))
 let target=[16,60,62,64,66,82,202,220,422]
 let keep=new Set(target.flatMap(v=>[v,v+1]))
 let threshold=0
 for(let i=0;i<64;i++){
    let h=S.intersect([F[202].xyz[0][0],-3.05+(i+.5)/64*5.1,.081],[0,0,-1],.002)
    if(h.i>=0&&h.f.n[2]>.999)threshold++
 }
 if(t<2)assert(threshold===64,'threshold '+threshold)
 for(let f of F){
   if(!keep.has(f.f)){lift.push(face33(m,f));continue}
   let id=f.f&~1
   if(id!==f.f)continue
   let pair=[f,F[id+1]],[a,b]=limits(pair.flatMap(q=>q.xyz.flat())),d=f.n.map(Math.abs),k=d.indexOf(Math.max(...d)),j=1-k
   assert(k<2&&d[k]>.999999&&Math.abs(a[k]-b[k])<.000005,'glazing')
   let refpair=[reference[id],reference[id+1]],[r0,r1]=limits(refpair.flatMap(f=>f.xyz.flat()))
   let s=f.n[k]>0?1:-1,u=r0[j],v=r1[j],lo=r0[2],hi=r1[2],part=[]
   assert(Math.max(Math.abs(u-a[j]),Math.abs(v-b[j]),Math.abs(lo-a[2]),Math.abs(hi-b[2]))<.00003,'pane extent')
   const clip=(left,right,low,top)=>{
     assert(left>=u&&right<=v&&low>=lo&&top<=hi&&left<right&&low<top)
     part.push([left,right,low,top])
   }
   if(id===202||id===422){
     assert(k===0&&Math.abs(u+(id===202?3.05:2.05))<.00001)
     let halves=[[.08005,3.08995],[3.31005,hi]]
     for(let [d,e]of halves)for(let [l,r]of (id===202?[[u,-1.81505],[-1.73495,-.54005],[-.45995,.73495],[.81505,v]]:[[u,-.81505],[-.73495,.45995],[.54005,1.73495],[1.81505,v]]))clip(l,r,d,e)
   }else if(id===60){
     clip(-4.99995,v,lo,3.08995);clip(-4.99995,-4.65005,3.08995,3.31005);clip(-4.99995,v,3.31005,hi)
   }else if(id===82){
     clip(u,v,lo,3.08995);clip(u,v,3.31005,hi)
   }else if(id===16||id===220){
     assert(k===1&&Math.abs(lo-14.9)<.00001&&Math.abs(hi-18.53)<.00001)
     clip(u,v,17.20005,hi)
   }else{
     assert(k===0&&s===1&&Math.abs(u+5.16)<.00001&&Math.abs(v+3.92)<.00001)
     if(id===66){clip(-4.99995,v,lo,17.20005);clip(u,v,17.20005,hi)}
     else clip(-4.99995,v,lo,hi)
   }
   let probes=0,blocked=0,shown=0,sill=0,wide=0
   const point=(l,h)=>{let q=a.slice();q[j]=l;q[2]=h;return q}
   let nx=(id===202||id===422)?256:22
   for(let X=0;X<nx;X++)for(let Y=0;Y<144;Y++){
     let x=u+(v-u)*(X+.31)/nx,y=lo+(hi-lo)*(Y+.527)/144
     let h=S.intersect(point(x,y),f.n,25,null,.000005),z=part.some(([l,r,b,t])=>x>=l&&x<=r&&y>=b&&y<=t)
     if(z){shown++;if(h.i>=0)wide++;continue}
     probes++
     if(h.i>=0)blocked++
     else if(t===2&&y<.08005&&(id===202||id===422)){
        let seat=S.intersect(point(x,y),mul(f.n,-1),.021,p=>dot(p.n,f.n)>.999)
        assert(seat.i>=0&&Math.abs(seat.d-.02)<.00001,'far sill')
        sill++
     }
   }
   assert(probes&&blocked+sill===probes,'uncovered '+id+' '+[blocked,sill,probes])
   let kept=0,origin=pair.reduce((q,f)=>q+f.area,0)
   for(let [l,r,down,top]of part){
     let corners=[[l,down],[r,down],[r,top],[l,top]].map(q=>point(...q))
     if((k===1?1:-1)*s>0)corners.reverse()
     for(let seq of [[0,1,2],[0,2,3]]){
       let xyz=seq.map(i=>corners[i]),uv=xyz.map(p=>{
         let ref=p.slice();ref[k]=r0[k];for(let q of refpair){let T=factors126(q.xyz,ref);if(T)return mix126(q.uv,T)}
         throw Error('UV trim '+id)
       })
       let [a,b,c]=xyz,N=cross(sub(b,a),sub(c,a))
       assert(dot(f.n,unit(N))>.99999,'winding '+id)
       kept+=.5*Math.hypot(...N)
       lift.push({xyz,uv,section:'pane'+id})
     }
   }
   stats.push({id,threshold:id===202?threshold:null,part,origin,kept,probes,blocked,sill,shown,wide})
 }
 return {m,lift,stats}
}


function taftFacade128(get,m,context,transfer){
 const W=1024,F=planes(m),a=get(0),b=get(0,'_Win'),S=scene32(a),C=scene32(b),used=new Set
 const panes=groupFaces(b).map(g=>({id:g.first,n:g.arr[0].n,p:g.arr[0].xyz[0],bounds:limits(g.arr.flatMap(f=>f.xyz.flat()))}))
 let groups=[],tint=null,shadeUV
 const point=[15.5,0,2]
 for(let i of [14,29]){
    let w=factors126(F[i].xyz,point)
    if(w)shadeUV=mix126(F[i].uv,w)
 }
 assert(shadeUV)
 for(let f0 of [14,15,16,17,25]){
    let pair=[f0,f0+15],q=F[f0],d=q.n,axis=Math.abs(d[0])>.99?1:0,n=0,opening=0,kept=0,miss=0
    let P=panes.filter(v=>dot(v.n,d)>.999&&Math.abs(dot(v.p,d)-q.w+.18)<.0001)
    assert(P.length>0)
    let widths={}
    for(let k of pair){
       let f=F[k]
       assert(!F.some(g=>g.f!==k&&overlap34(f.uv,g.uv)>1e-9),'shared wall')
       assert(!F.some(g=>g.f!==k&&overlap34(f.uv.map(p=>p.map(Math.f16round)),g.uv.map(p=>p.map(Math.f16round)))>1e-9),'shared half texels')
       let uv=f.uv.map(([u,v])=>[u*W,(1-v)*W,0]),[low,high]=limits(uv.flat())
       for(let y=Math.floor(low[1]);y<high[1];y++)for(let x=Math.floor(low[0]);x<high[0];x++){
          let j=W*y+x;if(used.has(j))continue
          let r=factors126(uv,[x+.5,y+.5,0]);if(!r)continue
          let p=mix126(f.xyz,r),z=p[2]
          let R=P.find(({bounds:[l,h]})=>p[axis]>=l[axis]-.43&&p[axis]<=h[axis]+.43&&z>=l[2]-.42&&z<=h[2]+.51)
          let door=f0===25&&p[0]>=9.68&&p[0]<=12.22&&z>=1.13&&z<=4.56
          if(!R&&!door&&(z<.42||z>8.21))continue
          let from=plus(p,d,.302),dir=mul(d,-1)
          let h=S.intersect(from,dir,.572,g=>dot(g.n,d)>.05),w=C.intersect(from,dir,.54,g=>dot(g.n,d)>.999)
          let slot=R?R.id:door?'door':'wall';widths[slot]=(widths[slot]||0)+1
          if(w.i>=0&&w.d<h.d-.00002){
             transfer.push([j,...shadeUV,'dark'])
             opening++
          }else if(h.i>=0){
             let u=mix126(h.f.uv,[1-h.u-h.v,h.u,h.v])
             let footprint=null
             if(dot(h.f.n,d)>.99999){
                let [a,b]=limits(h.f.uv.flat(),2),[l,H]=limits(h.f.xyz.flat())
                let sx=Math.min(.010,(b[0]-a[0])/Math.max(.015,(H[axis]-l[axis])*13.5)),sy=Math.min(.014,(b[1]-a[1])/Math.max(.015,(H[2]-l[2])*13.5))
                if(sx>.002||sy>.003)footprint=[sx,sy,a,b]
             }
             transfer.push([j,...u,'near',footprint])
             kept++
          }else {miss++;continue}
          used.add(j);n++
       }
    }
    groups.push({pair,n,opening,kept,miss,widths,panes:P.map(q=>q.id)})
 }
 context.facades={groups,shadeUV}
}


function focused128(n,get,geometry){
 let audit={}
 if(n==='JohnCrerarLibrary'){
   let steps=[],lights=[]
   for(let [t,u]of [[0,0],[1,0],[2,0],[2,1]]){
      let m=get(t,'',u),z=scene32(m),g=t===2?null:scene32(get(t,'_Gls'))
      let sample=(x,y,top,h,glass=false)=>{
         let p=[x,y,top],d=[0,0,-1],r=z.intersect(p,d,20,f=>f.n[2]>.001)
         if(glass&&g){let e=g.intersect(p,d,20,f=>f.n[2]>.001);if(e.i>=0&&e.d<r.d)r=e}
         return r.i<0?999:Math.abs(top-r.d-h)
      }
      let runs=[],panels=[]
      for(let [i,[a,b]]of geometry.entry.tiers.entries()){
         let start=Math.max(geometry.entry.start,a[0]),errs=[]
         for(let j=0;j<16;j++)for(let k=0;k<64;k++){
            let x=start+(j+.293)*(b[0]-start)/16,y=a[1]+(k+.498)*(b[1]-a[1])/64
            errs.push(sample(x,y,1.98,b[2]))
         }
         runs.push({i,expected:b[2],pass:errs.filter(q=>q<.0001).length,probes:errs.length,noSurface:errs.filter(q=>q===999).length})
      }
      for(let panel of geometry.flats){
         let errs=[]
         for(let j=0;j<32;j++)for(let k=0;k<32;k++){
            let p=panel.l.map((v,i)=>v+([j,k,0][i]+.391)*(panel.h[i]-v)/32)
            errs.push(sample(p[0],p[1],19,panel.h[2],true))
         }
         panels.push({id:panel.id,expected:panel.h[2],pass:errs.filter(q=>q<.0001).length,probes:errs.length,maxError:Math.max(...errs)})
      }
      steps.push({t,u,runs});lights.push({t,u,panels})
   }
   audit={steps,lights}
 }
 if(n==='WilliamEckhardtResearchCenter'){
    let cases=[]
    for(let [t,u]of [[0,0],[1,0],[2,0],[2,1]]){
       let z=scene32(get(t,'',u)),doors=[]
       for(let [x,az]of [[-8.51,130],[-2.824,230]]){
          let d=camera34({az,el:18,w:1,origin:[0,0,0]}).view,hit=0,all=0,free=0
          for(let i=0;i<120;i++)for(let j=0;j<120;j++){
              let p=[x,45.55+1.45*(i+.5)/120,21.75+4.97*(j+.5)/120]
              let h=z.intersect(p,mul(d,-1),100,g=>dot(g.n,d)>.001)
              let b=z.intersect(p,d,100,g=>dot(g.n,d)>.001)
              if(b.i<0){free++;if(h.i>=0)hit++}
              all++
          }
          doors.push({x,az,all,free,hit,missing:free-hit})
       }
       let piers=[]
       for(let y of [-43,-35.84,35.76,42.92]){
          let support=0,full=0
          for(let i=0;i<24;i++)for(let j=0;j<24;j++){
             let p=[15.475+.65*(i+.41)/24,y-.375+.75*(j+.61)/24,-.9]
             let h=z.intersect(p,[0,0,1],1.1,g=>g.n[2]<-.9)
             if(h.i>=0&&Math.abs(h.d-.9)<.00004)support++
             full++
          }
          piers.push({y,support,full})
       }
       cases.push({t,u,doors,piers})
    }
    audit.cases=cases
 }
 return audit
}

function opposed129(m,remove,prec=.000004){
 let C=contact11(m).examples.filter(([i,j,s])=>s==='opposite'&&!remove.has(i)&&!remove.has(j))
 let wanted=new Set(C.flatMap(q=>q.slice(0,2))),G=patchGroups12(m,wanted)
 let parts=[...new Set(G.values())]
 for(let [i,j] of C){
    let a=G.get(i),b=G.get(j)
    if(a===b)continue
    a.hit.add(b);b.hit.add(a)
 }
 let rep=new Map(),tally={pairs:C.length,polygons:parts.length,duos:parts.filter(a=>a.other).length,originals:0,after:0,removed_m2:0,rescue:0,rescueArea:0,maxU:0,tiny:0}
 for(let w of parts){
   if(!w.hit.size)continue
   let {a,b,i,sg,points}=w
   let area=P=>P.slice(2).reduce((v,p,j)=>v+Math.hypot(...cross(sub(P[j+1].p,P[0].p),sub(p.p,P[0].p)))/2,0)
   function cut(P,u,v){
      let x=u.p,y=v.p,da=y[a]-x[a],db=y[b]-x[b],s=sg/Math.hypot(da,db)
      const d=p=>((p[b]-x[b])*da-(p[a]-x[a])*db)*s
      let left=[],right=[],D=P.map(q=>d(q.p)).map(r=>Math.abs(r)<prec?0:r)
      if(D.every(x=>x>=0))return [P,[]]
      if(D.every(x=>x<=0))return [[],P]
      for(let j=0;j<P.length;j++){
        let r=(j+1)%P.length,A=P[j],B=P[r]
        if(D[j]<=0)right.push(A)
        if(D[j]>=0)left.push(A)
        if(D[j]*D[r]>=0)continue
        let t=D[j]/(D[j]-D[r])
        let q={p:plus(A.p,sub(B.p,A.p),t),uv:plus(A.uv,sub(B.uv,A.uv),t)}
        left.push(q);right.push(q)
      }
      return [left,right]
   }
   function minus(P,Q){
      let R=P,off=[]
      for(let j=0;j<Q.length;j++){
         let [inside,outside]=cut(R,Q[j],Q[(j+1)%Q.length])
         if(inside.length<3)return [P]
         R=inside
         if(outside.length>2)off.push(outside)
      }
      if(area(R)<1.e-11)return [P]
      return off
   }
   let work=[points]
   for(let q of w.hit)work=work.flatMap(P=>minus(P,[...q.points].reverse()))
   let next=[]
   for(let P of work){
     let L=area(P)
     if(L<1.0e-9){tally.tiny+=L;continue}
     let T=tri8(P,w.f.n,w.sign,'trim')
     if(!T){T=adjust93(P,w.f.n,w.sign,'trim');if(T){tally.rescue++;tally.rescueArea+=L;tally.maxU=Math.max(tally.maxU,T.delta)}}
     if(!T){
        let base=P.reduce((s,q)=>add(s,q.uv),[0,0]).map(v=>v/P.length)
        let offset=[0,0]
        outer:for(let k of [1,2,3,4,6,8,15])for(let d of [0,-1,1,-2,2])for(let e of [0,-1,1,-2,2]){
          let f=[d/8192,e/8192],v=P.map(q=>({p:q.p,uv:add(plus(base,sub(q.uv,base),k),f)}))
          if(v.some(q=>q.uv.some(x=>x<0||x>1)))continue
          T=tri8(v,w.f.n,w.sign,'trim')
          if(T){tally.maxU=Math.max(tally.maxU,...v.map((q,j)=>Math.hypot(...sub(q.uv,P[j].uv))));break outer}
        }
        tally.rescue++;tally.rescueArea+=L
        if(!T&&L<=.0000001){tally.tiny+=L;continue}if(!T)throw Error('trim '+w.ix+' '+JSON.stringify([L,P]))
     }
     next.push(...T.out)
   }
   tally.originals+=w.other?2:1;tally.after+=next.length
   tally.removed_m2+=w.area-work.reduce((a,P)=>a+area(P),0)
   rep.set(w.f.f,next)
   if(w.other)rep.set(w.other.f,[])
 }
 return {rep,tally}
}
function arch129(get,t,opposed=true){
 let m=get(t),S=get(0),g=get(t,'_Win',true),G=groupFaces(g),F=planes(m),N=planes(S)
 let cap=G.filter(q=>q.count===19),drop=new Set(),A=[],stats={}
 assert(cap.length===10)
 for(let w of cap){
    let [p,q]=limits(w.arr.flatMap(f=>f.xyz.flat())),y=(p[1]+q[1])/2,z=q[2],x=p[0]
    let inBand=f=>f.xyz.every(v=>v[0]>14.79998&&v[0]<15.50002&&Math.abs(v[1]-y)<.65002&&v[2]>z-.40302&&v[2]<z+.00002)
    let near=N.filter(inBand),current=F.filter(inBand)
    assert(near.length===212&&current.length===(t===1?116:212),'arch profile '+[near.length,current.length,w.first])
    for(let f of current)drop.add(f.f)
    for(let f of near){
      if(Math.abs(f.n[1])>.99999&&Math.abs(f.xyz[0][1]-y)<.64999)continue
      let xyz=f.xyz,uv=f.uv
      if(f.n[2]<-.001&&xyz.some(v=>v[0]<15)){
        let ratio=(x-xyz.find(v=>v[0]<15)[0])/(15.5-xyz.find(v=>v[0]<15)[0])
        xyz=xyz.map(v=>v[0]<15?v:[x,v[1],v[2]])
        let u0=Math.max(...uv.map(v=>v[0]))
        uv=uv.map(([u,v])=>[u0+(u-u0)*ratio,v])
      }
      A.push({xyz,uv,v:f.v.map(i=>i+1e7)})
    }
 }
 let tweaks=new Map,rail=[]
 if(t===0){
    let B=groupFaces(m),bodyMap=new Map()
    for(let b of B)for(let f of b.arr)bodyMap.set(f.f,b)
    for(let s of segments52(m,g)){
      let b=bodyMap.get(s.body),pane=planes(g)[s.win]
      if(rail.includes(b.first))continue
      assert(b.count===12||b.first===6950)
      rail.push(b.first)
      let r=pane.n,h=pane.w
      for(let f of b.arr){
        let xyz=f.xyz.map(v=>{
           let d=dot(v,r)-h
           if(d>=-.00001)return v
           assert(d>-.02001,'rail width')
           return plus(v,r,-d)
        })
        if(xyz.some((v,j)=>v!==f.xyz[j]))tweaks.set(f.f,{v:f.v,xyz,uv:f.uv})
      }
    }
 }
 let outside=F.filter(f=>!drop.has(f.f)).map(f=>tweaks.get(f.f)||face33(m,f))
 let list=[...outside,...A,...lid129(m,t)]
 stats={t,rail,bay_closure:10,remove:drop.size,added:A.length,initial:list.length,passes:[]}
 for(let i=0;i<3;i++){
    let q=surfaces15(list),a=reduce12(q,new Set,i===0?.000004:1.e-9)
    if(a.tally.pairs){list=list.flatMap((v,j)=>a.rep.get(j)||[v]);stats.passes.push({same:a.tally})}
    if(opposed){
       let r=opposed129(surfaces15(list),new Set,i===0?.000004:1.e-9)
       if(r.tally.pairs){list=list.flatMap((v,j)=>r.rep.get(j)||[v]);stats.passes.push({opposite:r.tally})}
       else if(!a.tally.pairs)break
    }else if(!a.tally.pairs)break
 }
 return {list,stats,m,g}
}
function screenArch129(get,t,trial){
 let m=get(t,'',trial),w=get(t,'_Win',trial),B=scene32(m),U=scene32(w)
 let checks=0,open=0,wood=0,glass=0,back=0,first=[],self=0
 const G=groupFaces(w).filter(g=>g.count===19)
 for(let g of G){
   let [l,h]=limits(g.arr.flatMap(f=>f.xyz.flat()))
   for(let j=0;j<145;j++)for(let i=0;i<92;i++){
      let y=l[1]+(j+.477)/145*(h[1]-l[1]),z=h[2]-(i+.33)*.413/92
      let p=[16,y,z],d=[-1,0,0]
      let a=B.intersect(p,d,1.199,null,.00001),b=U.intersect(p,d,.999)
      checks++
      if(a.i<0&&b.i<0){open++;if(first.length<4)first.push([y,z])}
      else if(b.d<a.d){glass++}
      else {wood++;if(a.f.n[0]<0)back++;if(b.d!==Infinity&&Math.abs(a.d-b.d)<.00001)self++}
   }
 }
 return {checks,open,wood,glass,back,self,first}
}
function archCheck129(get,t){
 let p=arch129(get,t),b=get(t,'',true)
 verifyWriter(p.m,p.list,b)
 let a=contact11(p.m),z=contact11(b)
 assert(!z.same_count&&!z.opposite_count)
 return {stats:p.stats,contacts:[a,z].map(({examples,...r})=>r),profile:[0,1].map(x=>screenArch129(get,t,x)),meshes:[p.m,b].map(m=>geoaudit33(m))}
}
function lid129(m,t){
 let F=planes(m),h=F[t?1991:7621],j=F[t?4330:15154]
 let xy=[h.xyz[2],h.xyz[0],j.xyz[1],h.xyz[1]],id=[h.v[2],h.v[0],j.v[1],h.v[1]],A=[]
 let z=F[t?1764:7010].xyz[1][2]
 assert(Math.abs(z-8.7)<.00001&&xy.every(p=>p[2]>z&&p[2]-z<.02001))
 const pair=[h.uv,j.uv]
 let q=xy.concat(xy.map(p=>[p[0],p[1],z])),v=id.concat(id.map(i=>i+2e7))
 function face(a,b,c,k){
    A.push({xyz:[q[a],q[b],q[c]],v:[v[a],v[b],v[c]],uv:pair[k]})
 }
 for(let i=0;i<4;i++){
    let l=(i+1)%4;face(i+4,l+4,l,0);face(i+4,l,i,1)
 }
 face(4,7,5,0);face(7,6,5,1)
 return A
}
function wilderPorch130(get,t,C,A,Q){
 const m=get(t),M=get(1),pieces=t===2?[81,89]:t===1?[2046,2066,2035]:[7520,7544,7509]
 let moved=0,posts=[],last
 for(let g of groups127(m,pieces)){
    let roof=g.count===8
    for(let f of g.arr){
       let xyz=f.xyz.map(p=>{
          if(Math.abs(p[2]-(roof?3.85:3.6))>.00002)return p
          moved++
          return [p[0],p[1],Math.fround(roof?3.839:3.661)]
       })
       if(xyz.some((v,j)=>v!==f.xyz[j])){
          assert(!C.has(f.f))
          C.set(f.f,[{v:f.v,xyz,uv:f.uv}])
       }
    }
    posts.push(g.first)
 }
 if(t<2)return {posts,moved}
 for(let f of groups127(m,[75])[0].arr)Q.push(f.f)
 let trims=[2035,2040,2054,2060,2074,2080]
 for(let k of trims)for(let g of transferMesh127(M,[k],0,false,12e6)){
    let xyz=g.xyz.map(v=>k===2040?[v[0]<-8?-9.396:-6.7735,v[1],v[2]]:k===2035?[v[0]<-8?-9.398:-6.7715,v[1],Math.abs(v[2]-3.85)<.00002?Math.fround(3.839):v[2]]:v)
    A.push({...g,xyz,material:'edge'+k})
 }
 let steps=groups127(M,[2086,2092,2098,2104]).map(g=>limits(g.arr.flatMap(f=>f.xyz.flat())))
 let P=[],y0=steps[0][0][1],y1=steps[0][1][1]
 for(let [a,b]of steps){
   assert(Math.abs(a[1]-y0)+Math.abs(b[1]-y1)<.000002)
   P.push([last??b[0],b[2]],[a[0],b[2]])
   last=a[0]
 }
 for(let [a,b]of [...steps].reverse()){
   P.push([last,a[2]],[b[0],a[2]])
   last=b[0]
 }
 let q=P.length,xyz=[y0,y1].flatMap(y=>P.map(([x,z])=>[x,y,z]))
 function tri(a,b,c){
   A.push({xyz:[xyz[a],xyz[b],xyz[c]],v:[a,b,c].map(v=>v+24e6),material:'edge2086'})
 }
 for(let i=0;i<q;i++){
   let j=(i+1)%q
   tri(i,i+q,j+q);tri(i,j+q,j)
 }
 let R=P.map((v,i)=>i)
 while(R.length>2){
   let found=false
   for(let i=0;i<R.length;i++){
     let a=R[(i+R.length-1)%R.length],b=R[i],c=R[(i+1)%R.length]
     if(ar([P[a],P[b],P[c]])<1e-6||R.some(j=>j!==a&&j!==b&&j!==c&&factors126([xyz[a],xyz[b],xyz[c]],xyz[j])))continue
     tri(a,b,c);tri(a+q,c+q,b+q)
     R.splice(i,1);found=true;break
   }
   assert(found,'treads')
 }
 return {posts,moved,steps,P,trims}
}
function midwayEntry130(get,t,A,Q){
 let S=get(0),M=get(1)
 if(t===1)for(let f of groups127(M,[832])[0].arr)Q.push(f.f)
 for(let k of [2632,2830]){
    for(let f of transferMesh127(S,[k],0,t===1,15e6))A.push({...f,material:'edge'+k})
 }
 if(t===2)for(let k of [1388,1393,1399,1405]){
    for(let f of transferMesh127(M,[k],0,false,16e6))A.push({...f,xyz:f.xyz.map(v=>k===1393?[v[0]+(v[0]<-13?.002:-.002),v[1],v[2]]:v),material:'edge'+k})
 }
 return {threshold:[2632,2830],hood:t===2?[1388,1393,1399,1405]:[]}
}
function bearing130(n,get,t){
 let m=get(t),C=new Map(),A=[],Q=[]
 let entry=n==='WilderHouse'?wilderPorch130(get,t,C,A,Q):midwayEntry130(get,t,A,Q)
 let list=apply127(m,C,Q);list.push(...A)
 return {list,m,entry}
}
function join130(n,get,t){
 const o=get(0),m=get(t),w=get(t,'_Win'),F=planes(m),C=new Map,A=[],Q=[],G=groupFaces(m)
 let stats={t,passes:[],arches:0,rail:0,arch_triangles:0}
 if(n==='WilderHouse'){
   stats.support=wilderPorch130(get,t,C,A,Q)
   let arr=groupFaces(get(0,'_Win')).filter(g=>g.count===19&&g.first!==231)
   assert(arr.length===9)
   for(let b of arr){
      let [l,h]=limits(b.arr.flatMap(f=>f.xyz.flat())),mid=b.arr[0],d=mid.n.map(Math.round),D=dot(mid.xyz[0],d),i=Math.abs(d[0])?1:0,j=1-i
      let lo=Math.min(...b.arr.flatMap(f=>f.xyz.map(v=>v[2])).filter(v=>v>l[2]+.001))
      let between=f=>f.xyz.every(v=>v[i]>=l[i]-.00002&&v[i]<=h[i]+.00002&&v[2]>=lo-.00002&&v[2]<=h[2]+.00002&&dot(v,d)>=D-.50002&&dot(v,d)<=D+.20002)&&f.xyz.some(v=>Math.abs(dot(v,d)-D)>.05)
      let a=planes(o).filter(between),p=F.filter(between)
      assert(a.length===212&&p.length===(t?116:212),'spring '+[b.first,a.length,p.length])
      for(let f of p)Q.push(f.f)
      stats.arches++
      for(let f of a){
         if(Math.abs(f.n[i])>.99999&&f.xyz[0][i]>l[i]+.00002&&f.xyz[0][i]<h[i]-.00002)continue
         let xyz=f.xyz,uv=f.uv
         if(f.n[2]<-.001&&xyz.some(v=>dot(v,d)<D-.49)){
            let low=Math.min(...xyz.map(v=>dot(v,d))),high=Math.max(...xyz.map(v=>dot(v,d))),ratio=(D-low)/(high-low)
            let left=uv[xyz.findIndex(v=>dot(v,d)<D-.49)][0]
            assert(Math.abs(ratio-5/7)<.00001)
            xyz=xyz.map(v=>dot(v,d)<D?v:plus(v,d,D-dot(v,d)))
            uv=uv.map(([u,y])=>[left+(u-left)*ratio,y])
         }
         A.push({xyz,uv,v:f.v.map(i=>i+51e6)})
         stats.arch_triangles++
      }
   }
 }else if(t===1)stats.entry=midwayEntry130(get,1,A,Q)
 if(t===0){
   let B=new Map,seen=new Set
   for(let b of G)for(let f of b.arr)B.set(f.f,b)
   for(let s of segments52(m,w)){
     let b=B.get(s.body),plane=planes(w)[s.win]
     if(seen.has(b.first))continue
     assert(b.count===12)
     seen.add(b.first)
     stats.rail++
     for(let f of b.arr){
        let xyz=f.xyz.map(p=>{
           let z=dot(p,plane.n)-plane.w
           if(z>=-.00001)return p
           assert(z>-.02002&&z<-.00998,'unexpected offset')
           return plus(p,plane.n,-z)
        })
        if(xyz.some((p,i)=>p!==f.xyz[i])){
           assert(!C.has(f.f))
           C.set(f.f,[{v:f.v,xyz,uv:f.uv}])
        }
     }
   }
 }
 let list=apply127(m,C,Q);list.push(...A)
 let opposed=true
 for(let i=0;i<3;i++){
    let q=surfaces15(list),a=reduce12(q,new Set,i===0?.000004:1.e-9)
    if(a.tally.pairs){list=list.flatMap((v,j)=>a.rep.get(j)||[v]);stats.passes.push({same:a.tally})}
    if(opposed){
       let r=opposed129(surfaces15(list),new Set,i===0?.000004:1.e-9)
       if(r.tally.pairs){list=list.flatMap((v,j)=>r.rep.get(j)||[v]);stats.passes.push({opposite:r.tally})}
       else if(!a.tally.pairs)break
    }else if(!a.tally.pairs)break
 }

 return {m,list,stats}
}
function entryTests130(n,get,t){
 let rows=[]
 for(let trial of [0,1]){
   let m=get(t,'',trial),w=get(t,'_Win',trial),B=scene32(m),U=scene32(w),data={t,trial}
   let stair=0,stepLoss=0,shut=0,lost=0,glass=0,slit=0,probes=0
   const cast=(p,d,cap)=>B.intersect(p,d,cap,null,.0000001)
   if(n==='WilderHouse'){
     for(let k=0;k<4;k++)for(let i=0;i<12;i++)for(let j=0;j<65;j++){
       let p=[-9.675-.27*k+.27*(i+.51)/12,-.8+2.8*(j+.34)/65,.90]
       let u=cast(p,[0,0,-1],1)
       stair++
       if(u.i<0||Math.abs(.90-u.d-(.77-.15*k))>.00002)stepLoss++
     }
     for(let y of [-1.3,2.5])for(let i=0;i<20;i++)for(let j=0;j<20;j++){
        let p=[-9.35,y-.08+.16*(i+.28)/20,3.60+.060*(j+.36)/20]
        if(cast(p,[1,0,0],.60).i<0)lost++
        shut++
     }
     for(let g of groupFaces(w).filter(g=>g.count===19&&g.first!==231)){
        let [l,h]=limits(g.arr.flatMap(f=>f.xyz.flat())),d=g.arr[0].n.map(Math.round),ix=Math.abs(d[0])?1:0
        for(let i=0;i<87;i++)for(let j=0;j<53;j++){
           let p=[...l]
           p[2]=h[2]-.38*(j+.433)/53
           p[ix]+=(h[ix]-l[ix])*(i+.4666)/87
           let o=plus(p,d,.6),q=mul(d,-1),b=cast(o,q,.8),u=U.intersect(o,q,.8)
           if(u.i<0&&b.i<0)slit++
           if(u.d<b.d)glass++
           probes++
        }
     }
     data.leg={probes:shut,miss:lost}
     data.stairs={probes:stair,miss:stepLoss}
     data.upper={probes,glass,miss:slit}
     let S=0,cover=0,above=0,below=0,missing=0
     for(let i=0;i<70;i++)for(let j=0;j<39;j++){
       let p=[-9.29+2.4*(i+.31)/70,-1.49+4.18*(j+.24)/39,5.5]
       let h=cast(p,[0,0,-1],2.1)
       let exp=4.85-Math.abs(p[1]-.6)/2.3
       S++
       if(h.i<0)missing++
       else if(Math.abs(5.5-h.d-exp)<.012)cover++
       else if(5.5-h.d>exp)above++;else below++
     }
     data.gable={probes:S,cover,above,below,missing}
   }else{
     let hood=0,total=0,sill=0,below=0
     for(let i=0;i<50;i++)for(let j=0;j<60;j++){
       let p=[-13.78+1.06*(i+.51)/50,-1.56+3.12*(j+.31)/60,4.5],h=cast(p,[0,0,-1],1.6)
       total++
       if(h.i>=0&&4.5-h.d>=3.09999)hood++
       let a=[-12.753+.234*(i+.51)/50,-1.03+2.06*(j+.33)/60,-.30],r=cast(a,[0,0,1],.52)
       if(r.i>=0){sill++;if(r.d<=.350001)below++}
     }
     data.hood={probes:total,hit:hood}
     data.sill={probes:total,hit:sill,below5cm:below}
   }
   rows.push(data)
 }
 return rows
}
function entryPlan130(n,get,t){
 let a=join130(n,get,t),m=get(t,'',1)
 verifyWriter(a.m,a.list,m)
 let c=contact11(m)
 assert(!c.same_count&&!c.opposite_count,'remaining common plane')
 return {stats:a.stats,triangles:a.list.length,contact:c}
}
function importSet131(report,read){
 const name=report.base,final=report.final
 let X=read('settings.json',true),cfg=JSON.parse(str(X,0,X.length)),a=cfg.sharedAssets||{},seen=new Set,refs=0,total=0,images={}
 check35(cfg,report.size.rebuilt.trial.settings,'shared settings')
 assert(report.original['settings.json']===final['settings.json'])
 for(let [f,h]of Object.entries(final)){
    assert(!/[/\\]/.test(f)&&!seen.has(f.toLowerCase()),'ambiguous filename')
    seen.add(f.toLowerCase())
    if(f.endsWith('.fbx')){
       let q=report.source_readback[f]
       for(let p of q.images){
         assert(final[a[p]||p]&&/^[^/\\]+\.png$/.test(p),'relative image '+p)
         refs++
       }
       total++
    }
    if(f.endsWith('.png')){
       let d=read(f,true),q=chunks34(d)
       assert(d[0]===137&&str(d,1,3)==="PNG"&&q.W===q.H&&q.W>0&&!(q.W&(q.W-1))&&q.c&&d[24]===8&&!d[26]&&!d[27]&&!d[28],f)
       let n=(q.W*q.c+1)*q.H,z=zblock(q.z,n)
       assert(z.length===n,'raster data '+f)
       for(let i=0;i<q.H;i++)assert(z[i*(q.W*q.c+1)]<5,'PNG filter '+f)
       images[f]=[q.W,q.c]
    }
 }
 for(let [n,p]of Object.entries(a))assert(!final[n]&&images[p],'alias '+n)
 let hashes=[]
 for(let stem of [name,name+'_LOD1',name+'_LOD2']){
    assert(final[stem+'.fbx'],'missing LOD')
    for(let role of tags127){
       let f=stem+'_'+role+'.png';assert(images[a[f]||f],'texture '+f)
    }
    let w=stem+'_Win.fbx';if(final[w])hashes.push(report.changed[w]?.uv_sha256||report.source_readback[w].uv_sha)
 }
 assert(hashes.length===0||hashes.length===3&&new Set(hashes).size===1,'pane UV')
 return {meshes:total,refs,images,uniqueWindowSHA:hashes[0]||null}
}
function file35(f,trial=false){
 const meta=trial?report.final:report.original
 assert(meta[f]&&f.split(/[\\/]/).length===1,'not listed')
 const bytes=loadData(join(root[trial?1:0],report.key,f))
 assert(shaFile(bytes)===meta[f],'wrong file '+f)
 return bytes
}
const validatedMeshes = new Map()
function source35(l,layer='',trial=false){
 const f=report.base+['','_LOD1','_LOD2'][l]+layer+'.fbx'
 const label=report.key+'/'+f+'/'+(trial?report.final:report.original)[f]
 if(validatedMeshes.has(label))return validatedMeshes.get(label)
 const bytes=file35(f,trial),sha=shaFile(bytes)
 let ref=report.source_readback[f],w=trial?report.changed[f]:null
 const expected=w?w.uv_sha256:ref.uv_sha
 if(w)ref={...ref,bounds:w.bounds_m,triangles:w.triangles,bytes:w.bytes,sha}
 assert(sha===ref.sha&&bytes.length===ref.bytes)
 const records=readMesh(bytes)
 assert(records.length===1&&records[0].doc.version===ref.version)
 let m=oriented33({...input126(records[0],sha,ref),bytes,ref,sha,f})
 assert(shaFile(new Uint8Array(new Float32Array(m.q).buffer))===expected&&m.t.length===3*ref.triangles,'array '+f)
 check35(images34(m),ref.images,'image names')
 if(w)standardTail(bytes,m.doc)
 if(w)check35(geoaudit33(m),w,'model '+f)
 validatedMeshes.set(label,m)
 return m
}
function texture35(tag,trial=false,near=false){return png34(file35(report.base+(near?'_':'_LOD2_')+tag+'.png',trial))}
function start35(){
 for(let f of Object.keys(report.final)){
  if(f.endsWith('.fbx')){
    let ext=f.slice(report.base.length,-4),l=ext.startsWith('_LOD2')?2:ext.startsWith('_LOD1')?1:0
    let layer=ext.replace(/^_LOD[12]/,'')
    source35(l,layer)
    if(report.changed[f])source35(l,layer,true)
    else file35(f,true)
  }else {file35(f);file35(f,true)}
 }
 check35(importSet131(report,file35),report.importSet,'project directory')
 let result=measure35(report,source35,texture35)
 if(report.seams){
    const own=report,b=JSON.parse(readFileSync(new URL('./evidence/TaftHouse.json',import.meta.url),'utf8'))
    function peer(...a){report=b;try{return source35(...a)}finally{report=own}}
    for(let z of planPair127())check35(seam127(source35,peer,...z),report.seams[z.join('')],'assembly '+z)
 }

 check35(result,report.test,'evidence')
 let proof=verifyViews55(report,source35,texture35,k=>{
   assert(/^[A-Za-z]+$/.test(k))
   let svg=readFileSync(new URL('./views/'+k+'.svg',import.meta.url),'utf8')
   let data=svg.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/)
   return png34(new Uint8Array(Buffer.from(data[1],'base64')))
 })
 console.log(JSON.stringify(proof))
 console.log(JSON.stringify({key:report.key,sha256:Object.values(report.changed).map(x=>x.sha256),offline:true,blender:'separate',game:'separate'}))
}
start35()


