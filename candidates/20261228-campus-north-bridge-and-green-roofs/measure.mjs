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


function rim13(F,e=.00004){
 let input=F.map(f=>f.xyz.map(p=>p.slice(0,2)))
 let T=input.map(p=>({p,b:limits(p.flat(),2),E:p.map((a,i)=>{let b=p[(i+1)%3],d=unit(sub(b,a));return [a,b,d]})}))
 let segments=[]
 for(let [i,r]of T.entries()){
    assert(ar(r.p)>0,'front')
    for(let [a,b,d]of r.E){
      let V=sub(b,a),s=Math.hypot(...V),inters=[]
      let m=[-d[1],d[0]]
      let nb=limits([...a,...b],2)
      for(let [j,{p,b:B,E}]of T.entries()){
         if(i===j||nb[0][0]>B[1][0]+e||nb[0][1]>B[1][1]+e||nb[1][0]<B[0][0]-e||nb[1][1]<B[0][1]-e)continue
         let lo=0,hi=s
         for(let [x,y,k]of E){
            let A=ar([x,y,a])/Math.hypot(...sub(x,y)),R=ar([x,y,b])/Math.hypot(...sub(x,y)),D=(R-A)/s
            if(Math.abs(A)<e&&Math.abs(R)<e){if(dot(d,k)>0&&j>i){hi=-1;break}continue}
            if(D>1e-10)lo=Math.max(lo,-A/D)
            else if(D< -1e-10)hi=Math.min(hi,-A/D)
            else if(A<0){hi=-1;break}
            if(hi<=lo)break
         }
         if(hi>lo)inters.push([lo,hi])
      }
      let pos=0;inters.push([s,s])
      for(let [l,h]of inters.sort((a,b)=>a[0]-b[0])){
         if(l>pos+e)segments.push([plus(a,d,pos),plus(a,d,l)])
         if(h>pos)pos=h
      }
    }
 }
 return segments
}
function chain13(segs,tol=.002){
 let needed=new Set(segs),loops=[],maxjoin=0,opened=[]
 while(needed.size){
   let [first]=needed,current=first,Q=[],closed=false
   while(current){
      Q.push(current[0])
      needed.delete(current)
      let p=current[1],m=tol,next=null
      for(let f of [first,...needed]){
         let d=Math.hypot(...sub(f[0],p))
         if(d<m){m=d;next=f}
      }
      if(next)maxjoin=Math.max(m,maxjoin)
      if(next===first){closed=true;break}
      if(!next)Q.push(current[1])
      current=next
   }
   if(closed)loops.push(Q);else opened.push(Q)
 }
 return {loops,opened,maxjoin}
}
function simplify13(p,eps=.0005){
 let pts=p.slice(),L=pts.length
 while(L>3){
    let at=-1,best=eps
    for(let j=0;j<L;j++){
       let a=pts[(j+L-1)%L],b=pts[j],c=pts[(j+1)%L],l=sub(c,a),t=Math.min(1,Math.max(0,dot(sub(b,a),l)/dot(l,l))),gap=Math.hypot(...sub(b,plus(a,l,t)))
       if(gap<best){best=gap;at=j}
    }
    if(at===-1)break
    pts.splice(at,1);L--
 }
 return pts
}
function outline14(s,tol=.00015){
 let rem=s.slice(),active=[],nodes=[],degree=[],edges=[]
 let node=q=>{
   let i=nodes.findIndex(p=>Math.hypot(...sub(q,p))<tol)
   if(i>=0)return i
   degree.push([[],[]]);return nodes.push(q)-1
 }
 let lines=s.map(([a,b])=>[node(a),node(b)])
 for(let [A,B]of lines){
   let start=nodes[A],end=nodes[B],V=sub(end,start),length=Math.hypot(...V)
   if(length<tol)continue
   let f=[[A,0],[B,1]]
   for(let i=0;i<nodes.length;i++){
     if(i===A||i===B)continue
     let v=nodes[i],r=dot(sub(v,start),V)/(length*length)
     if(r<=0||r>=1||Math.hypot(...sub(v,plus(start,V,r)))>tol)continue
     f.push([i,r])
   }
   f.sort((a,b)=>a[1]-b[1])
   for(let j=0;j<f.length-1;j++){
     let a=f[j][0],b=f[j+1][0]
     if(!degree[a][1].includes(b)){degree[a][1].push(b);degree[b][0].push(a)}
   }
 }
 for(let i=0;i<nodes.length;i++){
   let [orig,dest]=degree[i]
   for(let j of dest.slice())if(degree[j][1].includes(i)){
      for(let [a,b]of [[i,j],[j,i]]){
        degree[a][1]=degree[a][1].filter(x=>x!==b);degree[b][0]=degree[b][0].filter(x=>x!==a)
      }
   }
 }
 let orphan=[]
 for(;;){
   let i=degree.findIndex(([l,r])=>l.length+r.length>0&&l.length*r.length===0)
   if(i<0)break
   orphan.push(nodes[i])
   for(let j of degree[i][0])degree[j][1]=degree[j][1].filter(x=>x!==i)
   for(let j of degree[i][1])degree[j][0]=degree[j][0].filter(x=>x!==i)
   degree[i]=[[],[]]
 }
 let complex=degree.filter(([l,r])=>l.length>1||r.length>1).length
 let pairs=degree.flatMap(([l,r],i)=>r.map(j=>[nodes[i],nodes[j]]))
 return {...chain13(pairs,tol),orphan,complex}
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
function reduce12(m,remove){
 let C=contact11(m).examples.filter(([i,j,s])=>s==='same'&&!remove.has(i)&&!remove.has(j))
 let wanted=new Set(C.flatMap(q=>q.slice(0,2))),G=patchGroups12(m,wanted)
 let parts=[...new Set(G.values())],root=new Map(groupFaces(m).flatMap(g=>g.arr.map(f=>[f.f,g.first])))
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
      let left=[],right=[],D=P.map(q=>d(q.p)).map(r=>Math.abs(r)<4.e-6?0:r)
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
     let T=tri8(P,w.f.n,w.sign,'trim'+root.get(w.ix))
     if(!T){
        let base=P.reduce((s,q)=>add(s,q.uv),[0,0]).map(v=>v/P.length)
        let offset=[0,0]
        outer:for(let k of [1,2,3,4,6,8,15])for(let d of [0,-1,1,-2,2])for(let e of [0,-1,1,-2,2]){
          let f=[d/8192,e/8192],v=P.map(q=>({p:q.p,uv:add(plus(base,sub(q.uv,base),k),f)}))
          if(v.some(q=>q.uv.some(x=>x<0||x>1)))continue
          T=tri8(v,w.f.n,w.sign,'trim'+root.get(w.ix))
          if(T){tally.maxU=Math.max(tally.maxU,...v.map((q,j)=>Math.hypot(...sub(q.uv,P[j].uv))));break outer}
        }
        tally.rescue++;tally.rescueArea+=L
        if(!T)throw Error('trim '+w.ix+' '+JSON.stringify([L,P]))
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
function cap15(out,far,mid,config={}){
 let marks=[],p=planes(far)
 const uv=()=>[[.56,.091],[.613,.091],[.613,.135],[.56,.135]]
 function quad(P,id,back=false,pattern=0){
    let R=uv()
    for(let a of (pattern?[[0,1,3],[1,2,3]]:[[0,1,2],[0,2,3]])){
       if(back)a.reverse()
       out.push({xyz:a.map(i=>P[i]),uv:a.map(i=>R[i]),section:id})
    }
 }
 let spans=[]
 for(let z of config.roofs||[34.9,16.6]){
    let Q=p.filter(f=>f.n[2]>.99999&&Math.abs(f.w-z)<.0001),G=outline14(rim13(Q),.00025)
    assert(!G.orphan.length&&!G.opened.length&&G.loops.length===1)
    let L=simplify13(G.loops[0],.0004),n=L.length
    let dirs=L.map((a,i)=>{let v=unit(sub(L[(i+1)%n],a));return [v[1],-v[0]]})
    function ring(w,t){
       return L.map((x,i)=>{
          let a=dirs[(i-1+n)%n],b=dirs[i],v=plus(x,add(a,b),w/(1+dot(a,b)))
          return [...v,z+t]
       })
    }
    let section=[[-.012,-.62],[.06,-.62],[.22,0],[.09,0],[0,.12],[-.012,0]]
    let path=z>30?[11,12,13,0,1,2,3]:[0,1,2]
    let profile=section.map(([w,h])=>ring(w,h)),id='band'+z
    let start=path[0],end=path.at(-1)
    // Keep the eaves above the courtyard and bridge, ending at an existing roof boundary.
    for(let [k,[w,h]] of section.entries()){
       let l=profile[k]
       if(z>30){
          l[start]=[L[start][0]+w,-42.5053,z+h]
          l[end]=[L[end][0]+w,L[end][1],z+h]
       }else{
          let slope=(L[2][0]-L[1][0])/(L[2][1]-L[1][1])
          l[end]=[l[1][0]+slope*(-42.5053-l[1][1]),-42.5053,z+h]
          l[start]=[L[0][0]+dirs[0][0]*w,L[0][1]+dirs[0][1]*w,z+h]
       }
    }
    let first=out.length
    for(let k=0;k<section.length;k++)for(let i=0;i<path.length-1;i++){
       let j=path[i],h=path[i+1],a=profile[k],b=profile[(k+1)%profile.length]
       quad([a[j],a[h],b[h],b[j]],id)
    }
    for(let x of [start,end]){
      let P=profile.map(r=>r[x]),U=section.map(([r,h])=>[.56+(r+.012)*.2,.091+(h+.62)*.05])
      let order=[[0,1,3],[1,2,3],[0,3,5],[3,4,5]]
      for(let ids of order){
         if(x===end)ids.reverse()
         out.push({xyz:ids.map(i=>P[i]),uv:ids.map(i=>U[i]),section:id})
      }
    }
    marks.push({z,first,end:out.length,L})
 }
 let all=groupFaces(mid)
 for(let j of config.members||[1320,1330,4504,7187,7197]){
    let group=all.find(g=>g.first===j),s=new Map()
    for(let f of group.arr)for(let p of f.xyz){
       let z=+p[2].toFixed(3)||0
       if(!s.has(z))s.set(z,new Map())
       s.get(z).set(nd(p,4).join(),[p[0],p[1],z])
    }
    let levels=[...s].sort((a,b)=>a[0]-b[0])
    let bands=[]
    for(let [i,[z,V]] of levels.entries()){
      if(i!==0&&i!==levels.length-1&&i!==1&&!(i===2&&config.extra?.includes(j)))continue
      if(i===1&&config.short?.includes(j))continue
      let C=[...V.values()]
      assert(C.length===4,'support ring '+j+' '+C.length)
      let center=mul(C.reduce((a,b)=>add(a,b)),.25)
      let angle=a=>Math.atan2(a[1]-center[1],a[0]-center[0]);C.sort((a,b)=>angle(a)-angle(b))
      if(bands.length){
         let previous=bands.at(-1),choices=C.map((_,i)=>[...C.slice(i),...C.slice(0,i)])
         const rating=Y=>Y.reduce((t,p,k)=>t+Math.hypot(p[0]-previous[k][0],p[1]-previous[k][1]),0)
         C=choices.sort((a,b)=>rating(a)-rating(b))[0]
      }
      if(j===5780||j===5526||j===6859){
         let sign=j===6859?1:-1,ls=j===6859?53.101875:-.8334375
         let probe=p.flatMap(f=>f.xyz).find(v=>Math.abs(v[0]-ls)<.00001)[0]
         for(let q of C)if(Math.abs((q[0]-ls)-sign*.02)<.00001)q[0]=probe
      }
      bands.push(C)
    }
    let first=out.length,id='pier'+j
    quad(bands[0],id,true)
    for(let k=1;k<bands.length;k++)for(let i=0;i<4;i++){
       let r=(i+1)%4,a=bands[k-1],b=bands[k]
       quad([a[i],a[r],b[r],b[i]],id)
    }
    quad(bands.at(-1),id)
    spans.push({first,end:out.length,source:j,bands})
 }
 return {marks,spans}
}
function home15(far,mid,opts={}){
 let p=planes(far),out=[]
 let replace={7:14.64468765258789,113:14.64468765258789}
 for(let f of p.slice(0,246)){
    let r=face33(far,f),i=f.f
    if([61,78,200,217].includes(i)){
        out.push({xyz:f.xyz.map(p=>plus(p,planes(far)[[61,200].includes(i)?61:78].n,-.020)),uv:f.uv,section:'recess'})
    }else{
        if(r.xyz.some(p=>Math.abs(p[0]-14.644687)<.00001&&Math.abs(p[1]-43.21969)<.00004)){
           r.xyz=r.xyz.map(p=>Math.abs(p[0]-14.644687)<.00001&&Math.abs(p[1]-43.21969)<.00004?[14.64468765258789,p[1],p[2]]:p)
        }
        out.push(r)
    }
 }
 let parts=cap15(out,far,mid,opts)
 return {out,parts}
}
function surfaces15(out){
 return {faces:out.map((r,f)=>{
  let [a,b,c]=r.xyz,h=cross(sub(b,a),sub(c,a)),n=unit(h),area=Math.hypot(...h)*.5
  return {...r,f,n,area,w:dot(n,a)}
 })}
}
function clean15(m,mid,opts){
 let {out,parts}=home15(m,mid,opts),work=surfaces15(out),r=reduce12(work,new Set)
 let result=out.flatMap((q,i)=>r.rep.get(i)||[q])
 return {out:result,parts,changed:[...r.rep.keys()],tally:r.tally}
}
function cnGlass15(w,t){
 let fs=planes(w),out=[],f=fs[520],h=fs[590]
 let snap=(g,x)=>dot(g.n,x)-g.w
 let original=fs[520].xyz[0]
 let extra=[]
 function quad(ids,mate,notch=false){
    let a=fs[ids],b=fs[ids+1]
    let u=idx=>({p:a.xyz[idx],uv:a.uv[idx]})
    let A=u(0),B=u(2),C=u(1),D={p:b.xyz[1],uv:b.uv[1]}
    // The two X/Y extremes and the two Z levels form the native window rectangle.
    function mix(x,y,t){return {p:plus(x.p,sub(y.p,x.p),t),uv:plus(x.uv,sub(y.uv,x.uv),t)}}
    let L=snap(mate,A.p),R=snap(mate,B.p),cut=(original,other)=>mix(original,other,snap(mate,original.p)/(snap(mate,original.p)-snap(mate,other.p)))
    let low=cut(A,B),high=cut(D,C),Q=L>0?[A,low,high,D]:[low,B,C,high]
    if(notch){
       let stop=7.8,fract=(lo,hi)=>(stop-lo.p[2])/(hi.p[2]-lo.p[2])
       assert(L>0)
       Q=[A,low,mix(low,high,fract(low,high)),mix(B,C,fract(B,C)),C,D]
    }
    let T=tri8(Q.reverse(),a.n,Math.sign(ar(a.uv)),'end'+ids)
    assert(T,'cut '+ids)
    extra.push({ids,front:L,back:R,X:low.p,length:Math.hypot(...sub(low.p,A.p)),faces:T.out.length})
    out.push(...T.out)
 }
 // The tower and bridge panes previously penetrated one another along a vertical line.
 for(let q of fs){
    if(q.f===520){quad(520,h);continue}
    if(q.f===522){quad(522,h,true);continue}
    if(q.f===590){quad(590,{n:f.n,w:f.w-.055});continue}
    if([521,523,591].includes(q.f))continue
    let delta=t!==2||q.f===2450||q.f===2451?0:([1084,1085].includes(q.f)?-.0715:-.035)
    if(t!==2)out.push(face33(w,q))
    else out.push({xyz:q.xyz.map(p=>plus(p,q.n,delta)),uv:q.uv,section:'win'+delta})
 }
 return {out,extra}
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
function clover14(m,z){
 let all=planes(m).filter(f=>Math.abs(f.xyz[0][2]-z)<.001)
 let rim=rim13(all,.00025),c=outline14(rim,.00025)
 assert(c.opened.length===0&&c.orphan.length===0&&c.complex===0)
 let poly=c.loops.map(p=>simplify13(p,.0003))
 let [a,b]=limits(poly.flat(2),2),k=.45/Math.max(b[0]-a[0],b[1]-a[1])
 let dx=[16.615,47.115].includes(z)?.525:.025,dy=z>30?.525:.025
 let mapp=r=>r.map(([x,y])=>({p:[x,y,z],uv:[dx+(x-a[0])*k,dy+(y-a[1])*k]}))
 return poly.map(mapp)
}
function crossings14(P){
 let h=P.map(q=>q.uv.map(Math.f16round)),bad=[],n=P.length
 function half(a,b,c){return ar([a,b,c])}
 for(let i=0;i<n;i++){
    let u=h[i],v=h[(i+1)%n]
    if(u[0]===v[0]&&u[1]===v[1]){bad.push([i,i]);continue}
    for(let j=i+2;j<n;j++){
      if(i===0&&j===n-1)continue
      let x=h[j],y=h[(j+1)%n]
      if(Math.max(u[0],v[0])<Math.min(x[0],y[0])||Math.min(u[0],v[0])>Math.max(x[0],y[0])||Math.max(u[1],v[1])<Math.min(x[1],y[1])||Math.min(u[1],v[1])>Math.max(x[1],y[1]))continue
      if(half(u,v,x)*half(u,v,y)<=0&&half(x,y,u)*half(x,y,v)<=0)bad.push([i,j])
    }
 }
 return bad
}
function grass14(m){
 let out=[],report=[]
 for(let z of [4.315,16.615,34.915,47.115]){
    let polys=clover14(m,z),[P,H]=polys,X=null,unit=1,offsets=[]
    if(z===4.315){
       assert(P.length===253)
       X={60:[2036,2748],61:[2040,2820],72:[2064,3860],73:[2027,3834],74:[2064,3862],75:[2027,3836],76:[2104,3892],77:[2027,3840]}
       unit=8192
    }
    if(z===47.115){
       assert(P.length===23&&H.length===4)
       X=Object.fromEntries([[1483,1182],[1489,1187],[1489,1186],[1484,1181],[1489,1185],[1489,1184],[1484,1180],[1489,1183],[1489,1182],[1487,1179]].map((v,i)=>[i+9,v]))
       unit=2048
    }
    if(X)for(let [j,v]of Object.entries(X)){
        let prev=P[j].uv,next=v.map(x=>x/unit)
        offsets.push([+j,...nd(sub(next,prev),8)])
        P[j].uv=next
    }
    assert(!crossings14(P).length,'coincident UV')
    if(H)P=[...P.slice(0,4),H[1],H[2],H[3],H[0],H[1],...P.slice(3)]
    let T=tri8(P,[0,0,1],1,'roof'+z)
    assert(T,'roof retile '+z)
    let reference=planes(m).filter(f=>Math.abs(f.xyz[0][2]-z)<.001),area=reference.reduce((a,f)=>a+f.area,0)
    let sum=T.out.reduce((s,f)=>s+ar(f.xyz.map(p=>p.slice(0,2)))/2,0)
    report.push({z,old:reference.length,new:T.out.length,area,sum,score:T.score,offsets})
    out.push(...T.out)
 }
 return {out,report}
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
function compare9(m,expected){
 let f=planes(m),xyz=0,uv=0
 assert(f.length===expected.length,'replay length')
 for(let q of f)for(let j=0;j<3;j++){
   let t=expected[q.f]
   xyz=Math.max(xyz,Math.hypot(...sub(q.xyz[j],t.xyz[j])))
   uv=Math.max(uv,Math.hypot(...sub(q.uv[j],t.uv[j])))
 }
 assert(xyz<.00001&&uv<1e-7,'replay coordinates')
 return {faces:f.length,xyz,uv}
}
function view9(info,A,B,U,V){
 let {origin,w,W,H,rings,locals}=info
 let standard=rings.flatMap(el=>Array.from({length:8},(_,j)=>({az:j*45,el,origin,w,W,H})))
 let rows=[]
 for(let c of [...standard,...locals]){
   let cam=camera34(c)
   let p=compute35(A[1],U[1],cam),q=compute35(B[1],V[1],cam),x=compute35(A[2],U[2],cam),y=compute35(B[2],V[2],cam)
   let comp=v=>[screen35(p,x,v),screen35(q,y,v)]
   rows.push({cam:c,body:comp(false),window:comp(true),baseline:screen35(p,q,true),far_repeat:screen35(x,y,true)})
 }
 return {standard:summarizeViews35(rows.slice(0,standard.length)),locals:summarizeViews35(rows.slice(standard.length)),rows}
}
function checkPiers9(m,prior,trial,r){
 const scenes=[m,prior,trial].map(x=>scene32(x)),result=[]
 for(let [idx,section]of newTopology39(trial,r.piers).components.slice(0,10).entries()){
    let [[x,y,z],[a,b,d]]=section.box,sign=x<0?-1:1,position=sign===1?a:x
    let total=0,height=[],max=0,low=[],reach=[],fail=[],wall=[]
    for(let i=0;i<11;i++)for(let j=0;j<7;j++){
      let p=[x+(a-x)*(i+.278)/11,y+(b-y)*(j+.719)/7,-1]
      let q=scenes.map(s=>s.intersect(p,[0,0,1],1.2))
      low.push(q.map(h=>h.i<0?null:h.d-1))
      let v=scenes.map(s=>s.intersect([p[0],p[1],13.49],[0,0,-1],1.0))
      height.push(v.map(h=>h.i<0?null:13.49-h.d))
    }
    for(let k=0;k<27;k++)for(let l=0;l<101;l++){
      let y0=y+(b-y)*(k+.337)/27,z0=d*(l+.613)/101,p=[position+sign,y0,z0],dir=[-sign,0,0]
      let q=scenes.map(s=>s.intersect(p,dir,2.1))
      total++
      let s=signed=>Math.abs(signed.d-q[0].d)
      reach.push(q.map(h=>h.i<0?null:s(h)))
      let obj=scenes[2].intersect(p,dir,2.1,f=>f.f<r.first&&dot(f.n,dir)<-.99)
      if(obj.i<0)fail.push(p);else wall.push(obj.d-1)
    }
    let reduce=a=>[0,1,2].map(k=>{let R=a.map(q=>q[k]).filter(x=>x!==null);return {count:a.length,miss:a.length-R.length,q:R.length?quant(R,[0,.5,.95,1],7):[],large:R.filter(x=>x>.05).length}})
    result.push({index:idx,limits:section.box,reach:reduce(reach),ground:reduce(low),cap:reduce(height),behind:quant(wall,[0,.5,1]),missing:fail.length})
 }
 return result
}
function supportBars9(m,w,first){
 let r=scene32(m),u=scene32(w),wall=[],pane=[],misses=[],noGlass=[],idx=planes(m).slice(first)
 for(let f of idx)for(let i=0;i<11;i++)for(let j=0;i+j<11;j++){
    let p=rayBlend32(f.xyz,(i+.183)/11,(j+.332)/11),dir=mul(f.n,-1)
    let t=r.intersect(p,dir,.42,g=>g.f<first&&dot(g.n,f.n)>.95)
    if(t.i<0)misses.push([f.f,nd(p,4)]);else wall.push(t.d)
    let h=u.intersect(p,dir,.42,g=>dot(g.n,f.n)>.95)
    if(h.i<0)noGlass.push([f.f,nd(p,4)]);else pane.push(h.d)
 }
 return {count:wall.length+misses.length,misses:misses.length,wall:quant(wall,[0,.5,1]),pane:quant(pane,[0,.5,1]),noGlass:noGlass.length,examples:misses.slice(0,4),onEdge:noGlass.slice(0,4)}
}
function textureDiff9(m,b,a,T){
 let near=T("BaseColor",false,true),old=T("BaseColor"),trial=T("BaseColor",true),stats=[]
 for(let g of facade8(b)){
    let {a:x}=sampleSurface8(m,g,2),{a:y}=sampleSurface8(b,g,2),{a:z}=sampleSurface8(a,g,2)
    let rows=[y,z].map((r,j)=>{
       let count=0,err=0,falseDark=0,missDark=0,dark=0
       let tests=[x,r],maps=[near,j?trial:old]
       for(let l=0;l<r.ids.length;l++){
          if(r.ids[l]<0||x.ids[l]<0)continue
          let tone=[0,0]
          for(let c of [0,1,2]){
             let p=sample52(maps[0],x.U[l],x.V[l],c),q=sample52(maps[1],r.U[l],r.V[l],c)
             tone[0]+=p;tone[1]+=q;err+=Math.abs(p-q)
          }
          if(tone[0]<240)dark++
          if(tone[0]>390&&tone[1]<240)falseDark++
          if(tone[0]<240&&tone[1]>390)missDark++
          count++
       }
       return {count,mean:+(err/3/count).toFixed(6),dark,falseDark,missDark}
    })
    stats.push({wall:g.pair[0],rows})
 }
 return stats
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
function links9(w,x,N=7){
 let res=[],S=scene32(x)
 let v={points:0,missed:0,mismatch:0,max_delta:0,max_m:0,area:0,wrong_uv_m2:0,lost_m2:0,lost_faces:[],uv_examples:[]}
 for(let f of planes(w)){
    let missing=0,bad=0,count=0
    for(let i=0;i<N;i++)for(let j=0;i+j<N;j++){
        let a=(i+.416)/N,b=(j+.253)/N,p=rayBlend32(f.xyz,a,b),h=S.closest(p,f.n,.6,.99)
        v.points++;count++
        if(h.i<0){v.missed++;missing++;continue}
        let u=rayBlend32(f.uv,a,b),q=rayBlend32(h.f.uv,h.u,h.v)
        let shift=Math.max(Math.abs(u[0]-q[0]),Math.abs(u[1]-q[1]))
        v.max_delta=Math.max(v.max_delta,shift);v.max_m=Math.max(v.max_m,Math.abs(h.d))
        if(shift>.0001){v.mismatch++;bad++;if(v.uv_examples.length<6)v.uv_examples.push([f.f,h.i,nd(u,7),nd(q,7)])}
    }
    v.area+=f.area;v.lost_m2+=missing*f.area/count;v.wrong_uv_m2+=bad*f.area/count
    if(missing)v.lost_faces.push([f.f,missing])
 }
 return v
}
function bake17(far,candidate,windows,atlas){
 let {W,H,c,colors}=atlas;assert(W===512&&H===512&&c===4)
 let raster=colors.slice(),V=planes(far),L=V.slice(246),F=V.slice(0,246),other=scene32({faces:L}),base=scene32({faces:F}),G=scene32(windows),GUARD=space38(far,W,5).used
 let keys=new Set,oblique=0,samples=0,noWall=0,noPane=0
 for(let f of L)for(let i=0;i<11;i++)for(let j=0;i+j<11;j++){
    let p=rayBlend32(f.xyz,(i+.34)/11,(j+.39)/11),wall=base.intersect(p,mul(f.n,-1),.08,g=>dot(g.n,f.n)>.970),cover=G.closest(p,f.n,.15,.994)
    samples++
    if(wall.i<0)noWall++;else {keys.add(wall.i);if(dot(wall.f.n,f.n)<.994)oblique++}
    if(cover.i<0)noPane++
 }
 let guard=space38({faces:F.filter(f=>!keys.has(f.f))},W,0).used
 let record=new Map,hit=0,multiple=0,clash=0
 for(let k of keys){
   let f=F[k],P=f.uv.map(q=>mul(q,W)),[a,b]=limits(P.flat(),2),den=ar(P)
   for(let y=Math.floor(a[1]);y<Math.ceil(b[1]);y++)for(let x=Math.floor(a[0]);x<Math.ceil(b[0]);x++){
     let code=x+W*y;if(guard[code])continue
     for(let j=0;j<3;j++)for(let i=0;i<3;i++){
        let X=[x+(i+.5)/3,y+(j+.5)/3],u=ar([P[0],X,P[2]])/den,v=ar([P[0],P[1],X])/den
        if(u< -1e-9||v< -1e-9||u+v>1+1e-9)continue
        let p=rayBlend32(f.xyz,u,v),h=other.intersect(p,f.n,.03,g=>dot(f.n,g.n)>.970)
        if(h.i<0)continue
        let w=G.intersect(p,f.n,.08,g=>dot(f.n,g.n)>.970)
        if(w.i<0)continue
        let row=record.get(code)
        if(!row){row={a:[0,0,0],bits:0,n:0};record.set(code,row)}
        let mask=1<<(j*3+i)
        if(row.bits&mask){multiple++;continue}
        row.n++;row.bits|=mask
        let q=atlas.sample(...rayBlend32(h.f.uv,h.u,h.v))
        for(let l=0;l<3;l++)row.a[l]+=q[l]
        hit++
     }
   }
 }
 for(let [code,row]of record){
    let x=code%W,y=Math.floor(code/W),i=((H-1-y)*W+x)*4
    for(let j=0;j<3;j++)raster[i+j]=Math.round((colors[i+j]*(9-row.n)+row.a[j])/9)
 }
 for(let x=280;x<=320;x++)for(let y=40;y<=76;y++){
    let i=((H-1-y)*W+x)*4
    assert(!GUARD[y*W+x]&&colors[i+3]===255)
    raster.set([212,215,208],i)
 }
 let before=[],after=[],paint=pngSim17(atlas,raster)
 for(let f of L)for(let i=0;i<11;i++)for(let j=0;i+j<11;j++){
   let u=(i+.34)/11,v=(j+.39)/11,p=rayBlend32(f.xyz,u,v),wall=base.intersect(p,mul(f.n,-1),.08,g=>dot(g.n,f.n)>.970)
   if(wall.i<0)continue
   let ref=atlas.sample(...rayBlend32(f.uv,u,v)),uv=rayBlend32(wall.f.uv,wall.u,wall.v)
   before.push(Math.hypot(...sub(ref,atlas.sample(...uv))))
   after.push(Math.hypot(...sub(ref,paint(...uv))))
 }
 const stats=a=>[+((a.reduce((s,p)=>s+p,0))/a.length).toFixed(5),...quant(a)]
 return {raster,proof:{support_surfaces:L.length,samples,noWall,oblique,noPane,wall_charts:keys.size,hit,multiple,painted:record.size,distanceBefore:stats(before),distanceAfter:stats(after)}}
}
function pngSim17(a,colors){
 let b={...a,colors}
 return (u,v)=>[0,1,2,3].map(i=>sample52(b,u,v,i))
}
function greenCheck17(old,newM,body,after){
 let A=planes(old),B=planes(newM),S=scene32(body),T=scene32(after)
 let stats=[]
 for(let z of [4.315,16.615,34.915,47.115]){
    function pick(P){return P.filter(f=>Math.abs(f.xyz[0][2]-z)<.001).map(f=>f.xyz.map(q=>q.slice(0,2)))}
    let U=pick(A),V=pick(B),area=F=>F.reduce((n,q)=>n+Math.abs(ar(q))/2,0)
    let missing=0,extra=0,maxLost=0,count=0,d=new Float64Array(V.length)
    for(let f of U){
      let sum=0
      for(let [i,q] of V.entries()){
         let a=overlap34(f,q)
         if(a>0){sum+=a;d[i]+=a}
      }
      let loss=Math.max(0,Math.abs(ar(f))/2-sum)
      missing+=loss;maxLost=Math.max(maxLost,loss)
    }
    for(let [i,q] of V.entries())extra+=Math.max(0,Math.abs(ar(q))/2-d[i])
    let samples=0,bad=0,gap=[],low=0,obstacles=[0,0],stations=0,hidden=[0,0]
    let XY=limits(V.flat(2),2)
    for(let f of B)if(Math.abs(f.xyz[0][2]-z)<.001){
      for(let i=0;i<13;i++)for(let j=0;i+j<13;j++){
         let p=rayBlend32(f.xyz,(i+.325)/13,(j+.421)/13)
         let a=T.intersect(p,[0,0,-1],.09,g=>g.n[2]>.999)
         let n=(13*14)/2;samples++
         if(a.i<0)bad++
         else{gap.push(a.d);if(Math.abs(a.d-.015)>.00008)low++}
         for(let [k,w]of [S,T].entries()){
            let upper=w.intersect(p,[0,0,1],.5,g=>g.n[2]>.2)
            if(upper.i>=0){obstacles[k]++;hidden[k]+=f.area/n}
         }
      }
    }
    stats.push({z,old:U.length,new:V.length,old_m2:area(U),new_m2:area(V),old_uncovered_m2:missing,maxLost,new_uncovered_m2:extra,XY,samples,bad,gap:quant(gap),low,obstacles,hidden_m2_estimate:hidden})
 }
 return stats
}
function exterior17(baseline,m,candidate){
 let p=planes(candidate),report=[],S=scene32(m),F=scene32(candidate)
 let map=groupFaces(m),vert=[0,0,1],xy=0
 for(let v of baseline.parts.spans){
    let base=v.bands[0],miss=0,stops=0,total=0,D=[],B=[],penetrate=0
    for(let i=0;i<29;i++)for(let j=0;j<53;j++){
       let point=plus(plus(base[0],sub(base[1],base[0]),(i+.246)/29),sub(base[3],base[0]),(j+.346)/53)
       point[2]=-.2
       let a=S.intersect(point,vert,.25),b=F.intersect(point,vert,.25)
       if(a.i<0||b.i<0)miss++
       else D.push(Math.abs(a.d-b.d))
       let u=S.intersect(point,vert,60),h=F.intersect(point,vert,60)
       if(h.i>=0&&h.d>.21)stops++
       total++
    }
    report.push({group:v.source,stations:total,miss,stops,delta:quant(D)})
 }
 let r=baseline.parts.marks[0],Z=r.z
 let main=0,same=0,rim=[],sides=[],west=0
 for(let f of p.slice(r.first,r.end))for(let i=0;i<33;i++)for(let j=0;i+j<33;j++){
    let a=rayBlend32(f.xyz,(i+.324)/33,(j+.427)/33)
    let h=S.intersect([a[0],a[1],36],[0,0,-1],3)
    let b=F.intersect([a[0],a[1],36],[0,0,-1],3)
    if(h.i>=0){main++;if(b.i>=0){same++;rim.push(Math.abs(h.d-b.d))}}else west++
 }
 let overlap=contact11(candidate),geom=surfaces15(baseline.out)
 return {piers:report,eaves:{source:main,target:same,unmatched_reference:west,delta:quant(rim,[0,.5,.95,.99,1])}}
}
function seating17(parts,mid,after){
 let M=scene32(mid),B=scene32(after),near=groupFaces(mid)
 let contacts=contact11(after),F=planes(after),edge=[]
 for(let v of parts.spans.slice(-3)){
    let count=[0,0,0,0],X=[],side=[],A=near.find(g=>g.first===v.source),box=limits(A.arr.flatMap(f=>f.xyz.flat()))
    let base=v.bands[0],idx=v.source===6859?0:1,ls=box[idx][0],w=base[idx][0],direction=idx===1?1:-1
    for(let i=0;i<29;i++)for(let j=0;j<53;j++){
      let point=plus(plus(base[0],sub(base[1],base[0]),(i+.246)/29),sub(base[3],base[0]),(j+.346)/53);point[2]=-.2
      let a=M.intersect(point,[0,0,1],.25),b=B.intersect(point,[0,0,1],.25)
      count[+(a.i<0)+2*(b.i<0)]++
      if(a.i<0||b.i<0)X.push(point)
    }
    let set=new Set(A.arr.map(f=>f.f)),d=[],none=0,other=0,supported=0,roof=v.bands.at(-1)[0][2]
    for(let i=0;i<53;i++)for(let j=0;j<137;j++){
      let p=[ls,base[0][1]+(base[3][1]-base[0][1])*(i+.38)/53,roof*(j+.32)/137],dir=[direction,0,0]
      let a=M.intersect(p,dir,1,f=>!set.has(f.f)&&dot(f.n,dir)<-.5),b=B.intersect(p,dir,1,f=>dot(f.n,dir)<-.5)
      if(a.i<0)none++;else d.push(a.d)
      if(b.i<0)other++;else supported++
    }
    let opp=[]
    for(let [a,b,t,q]of contacts.examples)if(t==='opposite'&&b>=v.first&&Math.abs(F[b].xyz[0][0]-w)<.00001&&Math.abs(F[b].xyz[0][1]-base[0][1])<Math.abs(base[3][1]-base[0][1])+2&&dot([direction,0,0],F[b].n)>.99)opp.push([b,q,F[b].area])
    edge.push({g:v.source,ls,w,count,miss:limits(X.flat()),side:{none,other,supported,d:quant(d)},opp})
 }
 return edge
}
function measure35(info,get,texture){
 let A=[0,1,2].map(t=>get(t)),B=[A[0],A[1],get(2,'',true)], U=A.map((_,t)=>get(t,'_Win')),V=A.map((_,t)=>get(t,'_Win',true)),G=A.map((_,t)=>get(t,'_Gra')),H=A.map((_,t)=>get(t,'_Gra',true))
 let R=clean15(A[2],A[1],info.shape), same=compare9(B[2],R.out)
 let {raster,proof}=bake17(A[2],B[2],V[2],texture('BaseColor'))
 assert(texture('BaseColor',true).colors.every((p,i)=>p===raster[i]),'opaque raster')
 let exterior=exterior17(R,A[1],B[2])
 let contact=m=>{let {examples,...c}=contact11(m);return c}
 let layers=A.map((a,t)=>{
    let gw=grass14(G[t]),win=cnGlass15(U[t===2?1:t],t), replay=[compare9(H[t],gw.out),compare9(V[t],win.out)]
    return {t,replay,grass:gw.report,cut:win.extra,oldGrass:aq72(G[t]),newGrass:aq72(H[t]),oldWindow:aq72(U[t]),newWindow:aq72(V[t]),cross:[paneMeets14(U[t]),paneMeets14(V[t])],green:greenCheck17(G[t],H[t],A[t],B[t]),grassContact:[contact(G[t]),contact(H[t])],paneContact:[contact(U[t]),contact(V[t])],pane:[paneCheck9(a,U[t],t===2?11:5),paneCheck9(B[t],V[t],t===2?11:5)]}
 })
 let windows=[[U[1],U[2]],[U[2],U[1]],[V[1],V[2]],[V[2],V[1]],[V[0],V[1]]].map(([a,b])=>links9(a,b,9))
 let grids=[[.321752,.64196],[.75661,.2145]].map(off=>{let g=gridSpec([...A,...B],off);return {g,before:gridSurvey(A,g),trial:gridSurvey(B,g)}})
 let views=view9({origin:[0,0,22],w:155,W:326,H:250,rings:[4,17,35,68],locals:info.cameras.flat()},A,B,U,V)
 return {same,exterior,proof,layers,windows,grids,views,body:[contact11(A[2]),contact11(B[2])],initial:geoaudit33(A[2]),additional:newTopology39(B[2],246),construction:R.parts,clipped:R.tally,seating:seating17(R.parts,A[1],B[2])}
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
function greenSVG17(old,trial){
 const z=[4.315,16.615,34.915,47.115],v=x=>x.toFixed(3),p=[old,trial].map(m=>planes(m)),flags=p.map(P=>iq72(P.map(q=>({l:0,sign:Math.sign(ar(q.uv)),q:q.uv.map(x=>x.map(Math.f16round))}))).bad)
 let svg=['<svg xmlns="http://www.w3.org/2000/svg" width="1270" height="1460" viewBox="0 0 1270 1460">','<rect width="1270" height="1460" fill="#f0f4f4"/>','<g font-family="system-ui,sans-serif" fill="#162d34">']
 const txt=(x,y,sz,t,b=false)=>svg.push('<text x="'+x+'" y="'+y+'" font-size="'+sz+'" font-weight="'+(b?650:400)+'">'+t+'</text>')
 txt(32,45,26,'Campus North  /  绿屋面与设备开口',true)
 txt(32,80,17,'逐层俯视 · 左右按同一尺度显示。橙色标出半精度下的极小、翻转或相交 UV，对应三角形按实体位置绘制。')
 txt(32,121,19,'对照  /  近档',true)
 txt(649,121,19,'试件  /  近档',true)
 for(let j=0;j<4;j++){
    let at=z[j],rows=p.map(P=>P.filter(f=>Math.abs(f.xyz[0][2]-at)<.001))
    let [a,b]=limits(rows.flat(1).flatMap(f=>f.xyz.flat())),s=Math.min(545/(b[0]-a[0]),245/(b[1]-a[1])),base=135+j*313
    for(let k=0;k<2;k++){
       let cx=32+k*617,py=base+173
       svg.push('<rect x="'+cx+'" y="'+base+'" width="590" height="300" fill="white" rx="5"/>')
       let n=rows[k].filter(f=>flags[k].has(f.f)).length
       txt(cx+17,base+29,16,at.toFixed(3)+' m     ·     '+rows[k].length+' 个三角面     ·     标记 '+n+' 面')
       for(let hot of [false,true]){
          let path=rows[k].filter(f=>flags[k].has(f.f)===hot).map(f=>'M'+f.xyz.map(([x,y])=>v(cx+295+(x-(a[0]+b[0])*.5)*s)+','+v(py-(y-(a[1]+b[1])*.5)*s)).join('L')+'Z').join('')
          if(path)svg.push('<path d="'+path+'" fill="'+(hot?'#f8b567':'#cce4d4')+'" stroke="'+(hot?'#c24a1a':'#226361')+'" stroke-width="'+(hot?1.1:.55)+'" stroke-linejoin="round"/>')
       }
    }
 }
 txt(32,1420,17,'三档分别复算。屋顶局部高度取自原 FBX，未换算为实测海拔。网格边线仅用于检查。')
 svg.push('</g></svg>')
 return svg.join('\n')+'\n'
}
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
 assert(greenSVG17(source35(0,"_Gra"),source35(0,"_Gra",true))===readFileSync(new URL('./roof-plan.svg',import.meta.url),'utf8'),'green diagram')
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
