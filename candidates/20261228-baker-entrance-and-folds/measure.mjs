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
if(root.length!==3||!/^[a-zA-Z0-9_]+$/.test(root[2]))throw Error('node measure.mjs ORIGINAL_ROOT TRIAL_ROOT ASSET')
const report=JSON.parse(readFileSync(new URL('./evidence/'+root[2]+'.json',import.meta.url),'utf8'))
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
 let body=screen52(m,cam,{front:true,uv:true,cut}),windows=w?screen52(w,cam,{front:true}):null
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
    let m=get(l,'',trial),win=get(l,'_Win',trial),base=texture('BaseColor',trial,l!==2)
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

function localDoor(m){
 let q=planes(m)[266].xyz
 let axis=unit(sub(q[1],q[0])),t=[-axis[1],axis[0],0],s=[t[1],-t[0],0]
 let origin=[(q[0][0]+q[1][0])/2,(q[0][1]+q[1][1])/2,0]
 return {origin,t,s,toLocal:p=>[dot(sub(p,origin),t),dot(sub(p,origin),s),p[2]],fromLocal:v=>plus(plus([origin[0],origin[1],v[2]],t,v[0]),s,v[1])}
}
function gradeValues(x,y){return [5.8,8.92,.0478957*x+.00125751*y+7.77331,.054*x-1.8*y+7.834,1.8468*x-1.8*y+20.83]}
function gradeOrd(v){
 const [e,c,p,u,w]=gradeValues(v[0],v[1])
 return Math.max(e,Math.min(c,p,Math.max(u,w)))
}
function undoHeight(v){
 let h=gradeOrd(v),z=v[2]
 return z<=3.70002?z:z>=h?z-h+5.8:3.7+2.1*(z-3.7)/(h-3.7)
}
function redoHeight(p,z){
 return z+Math.min(1,Math.max(0,(z-3.7)/2.1))*(gradeOrd(p)-5.8)
}
function railError(m){
 let stats=[]
 for(let q of groupFaces(m).filter(b=>b.arr.length===12&&Math.min(...b.arr.flatMap(f=>f.xyz.map(p=>p[2])))>3.69)){
   let mm=0,low=0,high=0,id=-1
   for(let f of q.arr){
      let Z=f.xyz.map(undoHeight)
      for(let j=0;j<3;j++)for(let k=1;k<80;k++){
         let a=f.xyz[j],b=f.xyz[(j+1)%3],t=k/80,v=plus(a,sub(b,a),t)
         let e=v[2]-redoHeight(v,(1-t)*Z[j]+t*Z[(j+1)%3])
         low=Math.min(e,low);high=Math.max(e,high)
         if(Math.abs(e)>mm){mm=Math.abs(e);id=f.f}
      }
   }
   stats.push([q.first,id,+low.toFixed(5),+high.toFixed(5)])
 }
 return stats
}
function turnsB(a,b){
 let A=gradeValues(...a),B=gradeValues(...b),s=new Set([0,1])
 for(let i=0;i<5;i++)for(let j=0;j<i;j++){
    let u=A[i]-A[j],v=B[i]-B[j]
    if(u*v<0){
      let t=u/(u-v)
      if(t>1e-6&&t<.999999)s.add(t)
    }
 }
 let x=[...s].sort((a,b)=>a-b),h=x.map(t=>gradeOrd(plus(a,sub(b,a),t)))
 let cuts=[0]
 for(let j=1;j<x.length-1;j++){
     let l=(h[j]-h[j-1])/(x[j]-x[j-1]),r=(h[j+1]-h[j])/(x[j+1]-x[j])
     if(Math.abs(l-r)>1e-4)cuts.push(x[j])
 }
 return [...cuts,1]
}
function railsB(g){
 let pts=new Map()
 for(let f of g.arr)for(let j=0;j<3;j++)pts.set(f.v[j],f.xyz[j])
 let [a,b]=limits([...pts.values()].flat()),axis=b[0]-a[0]>b[1]-a[1]?0:1
 let ids=[...pts.keys()].sort((i,j)=>pts.get(i)[axis]-pts.get(j)[axis]),A=ids.slice(0,4),B=ids.slice(4),caps=[],parts=[],edges=new Map()
 assert(ids.length===8)
 let delta=[0,1].map(k=>B.reduce((s,i,j)=>s+pts.get(i)[k]-pts.get(A[j])[k],0)/4)
 for(let f of g.arr){
   let left=f.v.filter(i=>A.includes(i)).length
   if(left===0||left===3){caps.push(f);continue}
   parts.push(f)
   for(let j=0;j<3;j++){
     let x=f.v[j],y=f.v[(j+1)%3]
     if(!A.includes(x)||!B.includes(y))continue
     let d=sub(pts.get(y),pts.get(x)),h=Math.hypot(d[0]-delta[0],d[1]-delta[1])+Math.abs(undoHeight(pts.get(y))-undoHeight(pts.get(x)))
     if(!edges.has(x)||edges.get(x).h>h)edges.set(x,{j:y,h})
   }
 }
 let belts=A.map(i=>{
   let p=pts.get(i),j=edges.get(i).j,q=pts.get(j)
   return {i,j,p,q,error:edges.get(i).h,ts:turnsB(p,q)}
 })
 return {caps,parts,belts,axis}
}
function wallFaces(g){
 let faces=g.arr.filter(f=>f.xyz.every(p=>Math.abs(p[1]-29.408437)<.0001&&p[0]>16))
 let corners=new Map()
 for(let f of faces)for(let i=0;i<3;i++){
   let id=f.v[i],p={id,xyz:f.xyz[i],uv:f.uv[i]}
   if(corners.has(id))assert(Math.hypot(...sub(corners.get(id).uv,p.uv))<1e-6)
   corners.set(id,p)
 }
 let order=[...corners.values()].sort((a,b)=>a.xyz[0]-b.xyz[0])
 let [l,r]=order.filter(p=>p.xyz[2]<.01),upper=order.filter(p=>p.xyz[2]>.01)
 assert(faces.length===5&&order.length===7&&upper.length===5&&faces.filter(f=>f.n[1]<-.99999).length===1)
 let old=[l,...upper]
 let rows=old.slice(1).map((q,i)=>{
    let pts=[old[i],q,r]
    return {v:pts.map(p=>p.id),xyz:pts.map(p=>p.xyz),uv:pts.map(p=>p.uv)}
 })
 return {rows,faces:faces.map(f=>f.f)}
}
function bandReform(m,g) {
 let {caps,parts,belts}=railsB(g),count=belts[0].ts.length,lookup=new Map()
 if([3214,490].includes(g.first)){
   for(let b of belts){
      let [a,l,r,s,e]=b.ts
      b.ts=[a,l,(2*l+r)/3,(l+2*r)/3,r,s,e]
   }
   count=7
 }
 assert(new Set(belts.map(b=>b.j)).size===4&&belts.every(b=>b.ts.length===count&&b.error<.00002))
 for(let b of belts){
    b.samples=b.ts.map((t,i)=>{
      if(i===0)return [b.i,b.p]
      if(i===count-1)return [b.j,b.q]
      let v=plus(b.p,sub(b.q,b.p),t),z=(1-t)*undoHeight(b.p)+t*undoHeight(b.q)
      v[2]=redoHeight(v,z)
      return ['band'+g.first+'_'+b.i+'_'+i,v]
    })
    lookup.set(b.i,b);lookup.set(b.j,b)
 }
 let rows=caps.map(f=>face33(m,f))
 for(let k=0;k<count-1;k++)for(let f of parts){
    let a=f.v.map(j=>lookup.get(j)),samples=f.v.map((j,i)=>a[i].samples[j===a[i].i?k:k+1])
    // Unsplit endpoints use their original loops. All material samples stay on the same metal swatch.
    rows.push({v:samples.map(w=>w[0]),xyz:samples.map(w=>w[1]),uv:f.uv})
 }
 return {belts,rows,caps:caps.length}
}
function roofRuns(ms){
 let m=ms[1],F=planes(m),g=groupFaces(m),dst=ms[2]
 const sets=[[136,136,186],[137,137,160],[138,138,172],[139,139,282],[140,140,320],[141,141,346],[142,142,386],[143,143,428],[144,144,460],[145,146,504],[147,147,536],[148,148,570],[149,149,604],[150,153,490],[154,154,370],[155,155,264],[156,156,222],[157,159,210]]
 let result=[]
 for(let [a,b,id]of sets){
   let n=F[a].n,t=[n[1],-n[0],0],vv=new Map(),src=g.find(v=>v.first===id)
   for(let i=a;i<=b;i++)for(let j=0;j<3;j++)if(F[i].xyz[j][2]>4){
      let match=planes(dst)[i-76]
      assert(Math.hypot(...sub(match.xyz[j],F[i].xyz[j]))<.00008)
      let p=match.xyz[j];vv.set(match.v[j],{id:match.v[j],p,s:dot(t,p),u:dot(n,p)})
   }
   let wall=[...vv.values()].sort((i,j)=>i.s-j.s)
   let outer=src.arr.flatMap(q=>q.xyz).map(p=>({p,s:dot(t,p),u:dot(n,p)})).sort((i,j)=>j.u-i.u)
   let nearA=outer.filter(w=>Math.abs(w.u-outer[0].u)<.0001).sort((i,j)=>i.s-j.s)
   let H=nearA[0],K=nearA.at(-1)
   let r=K.s-H.s,delta=H.u-wall[0].u,ts=turnsB(H.p,K.p)
   result.push({id,t,n,wall,H,K,r,delta,ts})
 }
 return result
}
function roofStrips(ms){
 const runs=roofRuns(ms),v=new Map(),trim=[],joins=[],pins=[],rows=[]
 for(let r of runs)for(let p of [r.wall[0],r.wall.at(-1)]){
   let id=p.p.map(x=>+x.toFixed(5)).join(',')
   if(!v.has(id))v.set(id,{point:p.p,list:[]})
   v.get(id).list.push(r)
 }
 for(let r of runs){
   let w=r.wall,lines=[]
   assert(r.ts.length===w.length&&Math.abs(r.delta-.23)<.00002)
   for(let j=0;j<w.length;j++){
     let a=w[j],P
     if(j===0||j===w.length-1){
       let key=a.p.map(x=>+x.toFixed(5)).join(','),rec=v.get(key)
       assert(rec?.list.length===2)
       if(!rec.corner){
          let [L,R]=rec.list,[n,q]=[L.n,R.n]
          P=plus(rec.point,plus(n,q,1),.23/(1+dot(n,q)))
          P[0]=Math.min(P[0],limits(ms[0].p)[1][0]);P[2]=redoHeight(P,5.65)
          rec.corner=P
          joins.push({ids:[L.id,R.id],wall:rec.point,p:P})
       }else P=rec.corner
     }else{
       P=plus(r.H.p,sub(r.K.p,r.H.p),r.ts[j])
       P[2]=redoHeight(P,5.65)
     }
     let d=dot(sub(P,a.p),r.n)
     assert(d>.14&&d<.23004)
     let inner=plus(a.p,sub(a.p,P),.009/.23)
     inner[2]=gradeOrd(inner)-.030
     lines.push([inner,P]);pins.push({rail:r.id,cross:j,wall:a.p,point:P,seat:inner,width:d})
   }
   for(let j=1;j<lines.length;j++){
     let [a,b]=lines[j-1],[c,d]=lines[j],l=.504,r=.746,h=.996
     let shapes=[{xyz:[a,c,d],uv:[[l,h],[r,h],[r,l]]},{xyz:[a,d,b],uv:[[l,h],[r,l],[l,l]]}]
     for(let row of shapes){
       let [p,q,u]=row.xyz,N=unit(cross(sub(q,p),sub(u,p)))
       assert(N[2]>.001,'eave fold')
       rows.push({...row,section:"folded-cap"})
     }
   }
 }
 return {rows,pins,joins}
}
function thresholdRows(g,frame){
 let bucket=[[],[]],left=[],right=[]
 let points=new Map()
 for(let f of g.arr)for(let j=0;j<3;j++)points.set(f.v[j],f.xyz[j])
 for(let p of points.values()){
    let [x,y,z]=frame.toLocal(p)
    if(z<.01&&y>-.06&&y<.06)continue
    bucket[x<1.5?0:1].push(p)
 }
 for(let row of bucket){row.sort((x,y)=>frame.toLocal(x)[1]-frame.toLocal(y)[1]);assert(row.length===3)}
 let [[a,b,c],[d,e,f]]=bucket,shapes=[]
 function emit(xyz,normal,t){
   let [p,q,u]=xyz,N=unit(cross(sub(q,p),sub(u,p)))
   if(dot(normal,N)<0)xyz=[p,u,q]
   shapes.push({xyz,section:'stone-step',uv:g.arr[t].uv})
 }
 emit([a,b,c],mul(frame.t,-1),0);emit([d,e,f],frame.t,1)
 emit([a,c,f],[0,0,-1],2);emit([a,d,f],[0,0,-1],3)
 emit([a,d,e],[0,0,1],4);emit([a,e,b],[0,0,1],5)
 emit([c,f,e],[0,0,1],6);emit([c,e,b],[0,0,1],7)
 return shapes
}
function newLayout(ms,tier,opt={}){
 const [n,m,f]=ms,frame=localDoor(n),src=ms[tier],g=ms.map(m=>groupFaces(m))
 const ids=tier===0?[1966,1978,1990,2002,2014,2026,2038,2050,3214,3226,3238,3250,3262,3274,3286,3298,3322]:tier===1?[210,490,504]:[]
 const remove=new Set(),out=[],log=[],kept=[]
 function g0(t,i){let c=g[t].find(q=>q.first===i);assert(c,"component "+i);return c}
 let plan=wallFaces(g[tier].find(q=>q.arr.length===84))
 for(let k of plan.faces)remove.add(k)
 for(let id of ids)for(let v of g0(tier,id).arr)remove.add(v.f)
 if(tier)for(let q of g[tier])if(q.arr.length===2&&(tier===1||q.arr[0].uv[0][0]>.3))for(let v of q.arr)remove.add(v.f)
 for(let v of planes(src))if(!remove.has(v.f)){kept.push(v.f);out.push(face33(src,v))}
 function add(kind,source,id,rows){
   let at=out.length
   out.push(...rows)
   log.push({kind,source,id,at,count:rows.length})
 }
 add('wall',tier,plan.faces[0],plan.rows)
 for(let id of ids){
    let w=bandReform(src,g0(tier,id))
    add('fold',tier,id,w.rows)
 }
 if(tier){
   let exact=tier===1?opt.midPosts??true:opt.farPosts??false
   for(let p of g[1]){
     if(p.arr.length!==2)continue
     let id=p.first,post=[14,15,17].includes(id)
     if(id===16||exact&&post||tier===2&&[412,420,414].includes(id))continue
     let [a,b]=limits(p.arr.flatMap(v=>v.xyz.flat())),z=a[2],height=b[2]-a[2]
     let span=height<.74
     let normal=p.arr[0].n,entry=dot(normal,frame.s)>.999999,adjoining=normal[0]>.65&&normal[0]<.653
     let lift=0
     if(span&&(Math.abs(z-.16)<.002||z>4.5||id===414))lift=.005
     if(id===412||id===420)lift=.009
     if(tier===1&&lift)lift=lift===.005?.0016:.0032
     if(tier===2&&(entry||adjoining)){
       if(post||id===410)lift=id===17?.015:.026
       else if(lift===.005)lift=.024
       else if(lift===.009)lift=.021
       else if(dot(normal,p.arr[0].xyz[0])-(entry?14.4001:14.6654)<.003)lift=.027
     }
     let rows=p.arr.map(r=>{
       let w=face33(m,r)
       let xyz=w.xyz.map(P=>{
         let Q=plus(P,normal,lift)
         if(tier===2&&(id===408||id===422)){
           let ax=frame.toLocal(P)[0],amount=id===408?(ax>-.04?.04:0):(ax<3.24?-.04:0)
           Q=plus(Q,frame.t,amount)
           if(P[2]>6){
             let u=p.arr.flatMap(a=>a.xyz).filter(v=>v[2]>6).map(frame.toLocal).sort((l,r)=>l[0]-r[0])
             Q[2]+=amount*(u.at(-1)[2]-u[0][2])/(u.at(-1)[0]-u[0][0])
           }
         }
         if(post&&Q[2]>3.6)Q[2]=3.65
         return Q
       })
       if(tier===1&&!lift&&!post)return w
       return {section:'strip'+id,xyz,uv:w.uv}
     })
     add('panel',1,id,rows)
   }
   for(let id of (exact?[248,254,260,266,278]:[266,278])){
      let rows=id===278&&tier===2?thresholdRows(g0(0,id),frame):g0(0,id).arr.map(r=>({section:'sill'+id,xyz:r.xyz,uv:r.uv}))
      add('entrance',0,id,rows)
   }
 }
 if(tier===2)add("outer-edge",1,-1,roofStrips(ms).rows)
 // Retain the plan-derived station. The micrometre-rounded duplicate used by the other two faces is the same point.
 let shell=g[tier].find(x=>x.arr.length===84),pts=new Map(),paired
 for(let f of shell.arr)for(let j=0;j<3;j++)pts.set(f.v[j],f.xyz[j])
 for(let [a,p]of pts)for(let [b,q]of pts)if(a<b&&Math.hypot(...sub(p,q))<.0000004){
   assert(!paired&&Math.abs(p[0]-23.837957)<.000002)
   paired={first:a,second:b,station:p,coincident:q}
 }
 assert(paired)
 for(let f of out)if(f.v?.includes(paired.second)){
    f.v=f.v.map(i=>i===paired.second?paired.first:i)
    f.xyz=f.xyz.map((p,i)=>f.v[i]===paired.first?paired.station:p)
 }
 return {paired,out,log,kept,dropped:[...remove].sort((a,b)=>a-b)}
}
function neighbours(a,b,eps=.00003){
 let rows=[]
 for(let f of planes(a)){
   let u=f.n.map(Math.abs),k=u.indexOf(Math.max(...u)),project=t=>t.xyz.map(v=>[v[(k+1)%3],v[(k+2)%3]])
   for(let g of planes(b)){
      let h=dot(f.n,g.n)
      if(Math.abs(h)<.99999995||!g.xyz.every(v=>Math.abs(dot(v,f.n)-f.w)<eps)||!f.xyz.every(v=>Math.abs(dot(v,g.n)-g.w)<eps))continue
      let area=overlap34(project(f),project(g))/u[k]
      if(area>.0000001)rows.push({i:f.f,j:g.f,area,dot:h})
   }
 }
 return rows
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

function railTests(frame,models){
 let X=300,Y=29,N=X*Y,scenes=models.map(m=>scene32(m)),steps=[.0157,.0751,.2503,1.2001]
 let samples=[],errors=models.map(()=>({miss:0,foot:0,max:0,delta0:0,gt01:0,gt05:0}))
 const up=[0,0,1],down=[0,0,-1]
 for(let i=0;i<X;i++)for(let j=0;j<Y;j++){
   let x=-.149+(i+.323)*3.498/X,y=-.079+(j+.532)*.198/Y
   let top=frame.fromLocal([x,y,.147]),base=frame.fromLocal([x,y,-.117])
   let ref=null
   for(let k=0;k<scenes.length;k++){
      let q=errors[k],lo=scenes[k].intersect(base,up,.221),hi=scenes[k].intersect(top,down,.149)
      if(lo.i<0||Math.abs(lo.d-.117)>.00008)q.foot++
      if(hi.i<0){q.miss++;continue}
      if(k===0){ref=.147-hi.d;samples.push(ref)}
      else if(ref!=null){
         let d=Math.abs(.147-hi.d-ref)
         q.max=Math.max(q.max,d);q.delta0+=d;if(d>.01)q.gt01++;if(d>.05)q.gt05++
      }
   }
 }
 return {N,tops:quant(samples),errors}
}
function entryRegions(ms,doors,frame){
 let rows=[]
 for(let i=0;i<ms.length;i++){
    let shell=scene32(ms[i]),windows=scene32(doors[i]),counts={sight:0,screened:0,miss:0,close_front:0,close_back:0},forward=[],behind=[]
    for(let a=0;a<151;a++)for(let b=0;b<97;b++){
       let x=-2.736+(a+.721)*8.673/151,z=.237+(b+.317)*5.795/97
       let p=frame.fromLocal([x,.204,z]),dir=mul(frame.s,-1)
       let hit=windows.intersect(p,dir,.39)
       if(hit.i<0){counts.miss++;continue}
       counts.sight++
       let on=plus(p,dir,hit.d)
       let stop=shell.intersect(on,frame.s,.342)
       if(stop.i>=0){
          counts.screened++;forward.push(stop.d);if(stop.d<.003)counts.close_front++
       }
       let back=shell.intersect(on,dir,.208)
       if(back.i<0||back.d<.003)counts.close_back++
       if(back.i>=0)behind.push(back.d)
    }
    rows.push({counts,forward:quant(forward),behind:quant(behind)})
 }
 return rows
}
function sectionErrorB(rows){
 let peak=0,worst=null,rays=0
 for(let [idx,q]of rows.entries()){
   let src=q.xyz.map(undoHeight)
   for(let i=0;i<=12;i++)for(let j=0;j<=12-i;j++){
      let p=rayBlend32(q.xyz,i/12,j/12),z=(i*src[1]+j*src[2]+(12-i-j)*src[0])/12
      let d=Math.abs(p[2]-redoHeight(p,z))
      if(d>peak){peak=d;worst={idx,p:nd(p,5)}}
      rays++
   }
 }
 return {peak:+peak.toFixed(7),worst,rays}
}
function relationsB(ms,trial,tier){
 const src=ms[tier],modified=trial[tier],plan=newLayout(ms,tier),original=planes(src),result=planes(modified),start=plan.kept.length
 let pick=new Set(plan.dropped)
 function pairs(m,s,affected){
   let found=neighbours({faces:s},m).filter(q=>q.i!==q.j&&(q.i>q.j||!affected.has(q.j)))
   return [-1,1].map(sign=>{
      let filter=found.filter(q=>q.dot*sign>0)
      return {sign,count:filter.length,area:filter.reduce((s,x)=>s+x.area,0),examples:filter.slice(0,4)}
   })
 }
 let old=pairs(src,original.filter(v=>pick.has(v.f)),pick),current=pairs(modified,result.slice(start),new Set(result.slice(start).map(f=>f.f)))
 let bands=[],shell=groupFaces(ms[tier]).find(c=>c.arr.length===84),ids=new Set(shell.arr.map(f=>f.f)),retained=plan.kept.flatMap((j,i)=>ids.has(j)?[result[i]]:[])
 let reco=checkFaces(modified,plan.out)
 let wall=plan.log.find(w=>w.kind==='wall')
 let shellNew=[...retained,...result.slice(wall.at,wall.at+wall.count)]
 function grade(fs){
    let E=new Map(),vol=0,wallN=[]
    for(let f of fs){
       vol+=dot(f.xyz[0],cross(f.xyz[1],f.xyz[2]))/6
       if(f.xyz.every(p=>Math.abs(p[1]-29.408437)<.0001&&p[0]>16))wallN.push(+f.n[1].toFixed(7))
       for(let j=0;j<3;j++){
          let x=f.v[j],y=f.v[(j+1)%3],id=Math.min(x,y)+'/'+Math.max(x,y)
          if(!E.has(id))E.set(id,[])
          E.get(id).push(x<y?1:-1)
       }
    }
    let open=[...E.values()].filter(r=>r.length!==2||r[0]+r[1]!==0).length
    return {triangles:fs.length,open,wallN,volume:+vol.toFixed(5)}
 }
 let checkBody=[grade(shell.arr),grade(shellNew)]
 for(let row of plan.log.filter(w=>w.kind==='fold')){
    let old=groupFaces(src).find(g=>g.first===row.id),next=result.slice(row.at,row.at+row.count)
    let a=sectionErrorB(old.arr),b=sectionErrorB(next)
    bands.push({id:row.id,prior:a,current:b,mesh:grade(next)})
 }
 return {reco,old,current,checkBody,bands,kept:start,changed:plan.log,removed:plan.dropped,merged:plan.paired}
}function sceneReviewB(ms,ws,trial,frame){
 let shots=[0,18,42,68,97].flatMap(az=>[4,16,34].map(el=>({az,el,origin:frame.fromLocal([1.6,0,2.88]),w:11,W:416,H:304})))
 let seen=(a,b,c,x,y)=>summarizeViews35(compareViews35(a,b,c,x,y,y,shots))
 let entry=[seen(trial[0],ms[1],trial[1],ws[0],ws[1]),seen(trial[0],ms[2],trial[2],ws[0],ws[2]),seen(trial[1],ms[2],trial[2],ws[1],ws[2])]
 let cameras=[...Array(12)].flatMap((_,i)=>[1,19,42,64].map(el=>({az:i*30,el,origin:[0,0,4.2],w:106,W:586,H:382})))
 let full=cameras.map(c=>{
   let cam=camera34(c),old=ms.map((m,i)=>compute35(m,ws[i],cam)),next=trial.map((m,i)=>compute35(m,ws[i],cam))
   let grade=(i,obj)=>({body:screen35(obj[i],obj[i+1],false).iou,win:screen35(obj[i],obj[i+1],true).iou})
   return {az:c.az,el:c.el,old:[0,1].map(i=>grade(i,old)),next:[0,1].map(i=>grade(i,next))}
 })
 let report=['old','next'].map(tag=>[0,1].map(i=>['body','win'].map(k=>p35(full.map(row=>row[tag][i][k]).filter(q=>q!=null)))))
 return {entry,full,report}
}function checkPanels(ms,windows,after,tier){
 let plan=newLayout(ms,tier),glass=planes(windows)
 // Flat framing is compared to the window polygons on their actual planes. Only matching sectors count.
 function test(list){
    let checked=0,behind=0,coplanar=0,crossing=0,gaps=[],bad=[],count=0
    for(let f of list){
       if(Math.abs(f.n[2])>.001)continue
       for(let g of glass){
          if(dot(f.n,g.n)<.9999999)continue
          let tangent=[-g.n[1],g.n[0],0]
          let project=p=>[dot(p,tangent),p[2]]
          let overlap=overlap34(f.xyz.map(project),g.xyz.map(project))
          if(overlap<1e-8)continue
          let ds=f.xyz.map(p=>dot(p,g.n)-g.w)
          count++
          if(Math.max(...ds)<-.0001)behind++
          else if(Math.max(...ds.map(Math.abs))<=.0001)coplanar++
          else if(Math.min(...ds)<=.0001){crossing++;bad.push([f.f,g.f])}
          else {checked++;gaps.push(Math.min(...ds))}
       }
    }
    return {count,checked,behind,coplanar,crossing,bad,gaps:quant(gaps)}
 }
 let original=planes(ms[tier]).filter(q=>plan.dropped.includes(q.f)&&q.uv.every(p=>p[0]>.5&&p[0]<.75&&p[1]>.5))
 let next=plan.log.filter(q=>q.kind==='panel').flatMap(q=>planes(after).slice(q.at,q.at+q.count))
 return {previous:test(original),newCards:test(next)}
}
function seatTest(ms,trial){
 let p=newLayout(ms,2),stage=p.log.find(k=>k.kind==='outer-edge'),list=planes(trial[2]),cap=list.slice(stage.at,stage.at+stage.count)
 // Cast to the actual roof shell at the 24 returned inner joints, then along the whole edge.
 let earlier=groupFaces(ms[2]).find(g=>g.arr.length===84).arr
 let shell=new Set(earlier.map(v=>v.f))
 let oldPart=p.kept.flatMap((i,j)=>shell.has(i)?[list[j]]:[])
 let row=p.log.find(r=>r.kind==='wall'),volume=[...oldPart,...list.slice(row.at,row.at+row.count)]
 let hull=scene32({faces:volume})
 let gaps=[],intersections=0,worst=0,buried=0,offsets=[],bad=[]
 for(let k=0;k<cap.length;k+=2){
    let [a,c,d]=cap[k].xyz,b=cap[k+1].xyz[2]
    for(let i=0;i<61;i++){
       let t=(i+.289)/61,q=plus(a,sub(c,a),t),end=plus(b,sub(d,b),t)
       let down=hull.intersect([q[0],q[1],12],[0,0,-1],20)
       if(down.i<0){bad.push([k,i]);continue}
       let z=12-down.d-q[2];offsets.push(z)
       if(z>0)buried++;else gaps.push([k,i,z])
       let ray=sub(end,q),dist=Math.hypot(...ray),r=hull.intersect(q,unit(ray),dist)
       if(r.i>=0)intersections++;else {bad.push([k,i]);worst=Math.max(worst,-z)}
    }
 }
 return {surfaces:cap.length,buried,gaps,intersections,worst,offsets:quant(offsets),bad}
}
function measure35(info,get,texture) {
 let ts=[0,1,2],ms=ts.map(t=>get(t)),trial=ts.map(t=>get(t,'',true)),win=ts.map(t=>get(t,'_Win')),frame=localDoor(ms[0])
 let grid=gridSpec(ms),other={...grid,off:[.812149,.17787]}
 let cases=[...ms,...trial],steps=railTests(frame,cases),zones=entryRegions(cases,[...win,...win],frame)
 let body=ts.map(t=>relationsB(ms,trial,t)),clearance=[1,2].map(t=>checkPanels(ms,win[t],trial[t],t))
 let seat=seatTest(ms,trial),roof=roofStrips(ms),edge={joins:roof.joins,pins:roof.pins}
 let ground=[ms,trial].map(group=>({main:gridSurvey(group,grid),offset:gridSurvey(group,other,false),sections:contourStats(group,grid)}))
 let renderCheck=sceneReviewB(ms,win,trial,frame)
 let palettes=[true,false].map(near=>{
   let T=texture("BaseColor",false,near)
   let proof=[0,4,6,7].map(q=>[q,...[0,1,2,3].map(c=>+sample52(T,(q%4+.5)/4,(Math.floor(q/4)+.5)/2,c).toFixed(4))])
   return {W:T.W,H:T.H,proof}
 })
 return {steps,zones,body,clearance,seat,edge,grid,ground,renderCheck,palettes}
}
function standardTail(d,doc){
 let end=doc.nodes.at(-1).end,at=end+(doc.version>=7500?25:13),base=at+20,pad=16-base%16
 assert(d.length===base+pad+140&&u32(d,d.length-140)===doc.version,'FBX padding')
 assert(d.subarray(end,at).every(x=>x===0)&&d[at]===250&&d[at+1]===188&&d[at+15]===126)
 assert(d.subarray(at+16,d.length-140).every(x=>x===0),'footer fill')
 return pad
}
function file35(f,trial=false){
 const meta=trial?report.final:report.original
 assert(meta[f]&&f.split(/[\\/]/).length===1,'not listed')
 const bytes=loadData(join(root[trial?1:0],report.key,f))
 assert(shaFile(bytes)===meta[f],'wrong file '+f)
 return bytes
}
function source35(l,layer='',trial=false){
 const f=report.base+['','_LOD1','_LOD2'][l]+layer+'.fbx'
 const bytes=file35(f,trial),sha=shaFile(bytes)
 let ref=report.source_readback[f],w=trial?report.changed[f]:null
 const expected=w?w.uv_sha256:ref.uv_sha
 if(w)ref={...ref,bounds:w.bounds_m,triangles:w.triangles,bytes:w.bytes,sha}
 assert(sha===ref.sha&&bytes.length===ref.bytes)
 const records=readMesh(bytes)
 assert(records.length===1&&records[0].doc.version===ref.version)
 let m=oriented33({...records[0],bytes,ref,sha,f})
 assert(shaFile(new Uint8Array(new Float32Array(m.q).buffer))===expected&&m.t.length===3*ref.triangles,'array '+f)
 check35(images34(m),ref.images,'image names')
 if(w)standardTail(bytes,m.doc)
 if(w)check35(geoaudit33(m),w,'model '+f)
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
 let result=measure35(report,source35,texture35)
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
