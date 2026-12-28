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


function allContact(m,eps=.00002,start=0){
 let fs=planes(m),r={same_count:0,same_m2:0,opposite_count:0,opposite_m2:0,added_same:0,added_opposite:0,examples:[]}
 for(let [i,f] of fs.entries()){
  let u=f.n.map(Math.abs),k=u.indexOf(Math.max(...u)),p=t=>t.map(v=>[v[(k+1)%3],v[(k+2)%3]]),set=p(f.xyz)
  for(let j=0;j<i;j++){
    let g=fs[j],h=dot(g.n,f.n)
    if(Math.abs(h)<.99999995||!g.xyz.every(x=>Math.abs(dot(x,f.n)-f.w)<eps)||!f.xyz.every(x=>Math.abs(dot(x,g.n)-g.w)<eps))continue
    let area=overlap34(set,p(g.xyz))/u[k]
    if(area<=.0000001)continue
    let tag=h>0?'same':'opposite'
    r[tag+'_count']++;r[tag+'_m2']+=area
    if(i>=start){r['added_'+tag]++;if(r.examples.length<100000)r.examples.push([j,i,tag,area])}
  }
 }
 return r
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
function prepareMask(m,atlas){
 const {W,H,colors,c}=atlas
 assert(W*H<17000000)
 let marked=new Set(),pixels=0
 if(c===4){
   let sum=new Uint32Array((W+1)*(H+1))
   for(let j=0;j<H;j++){
      let cnt=0
      for(let i=0;i<W;i++){
         let k=i+j*W
         if(colors[4*k+3]<128){pixels++;cnt++}
         sum[(j+1)*(W+1)+i+1]=cnt+sum[j*(W+1)+i+1]
      }
   }
   for(let f of planes(m)){
      let [a,b]=limits(f.uv.flat(),2),x0=Math.floor(a[0]*W-.5),x1=Math.ceil(b[0]*W+.5),y0=Math.floor((1-b[1])*H-.5),y1=Math.ceil((1-a[1])*H+.5)
      if(x0<0||x1>W||y0<0||y1>H||sum[y1*(W+1)+x1]-sum[y1*(W+1)+x0]-sum[y0*(W+1)+x1]+sum[y0*(W+1)+x0]>0)marked.add(f.f)
   }
 }
 const masked=(u,v)=>sample52(atlas,u,v,3)<127.5
 return {marked,masked,pixels}
}
function computeG(m,w,cam){
 let r=screen52(m,cam,{front:true,cut:m.mask?.masked}),b=screen52(w,cam,{front:true})
 return {body:r,windows:b}
}
function compG(mid,prior,trial,mw,pw,tw,cams){
 let rows=[]
 for(let c of cams){
   let cam=camera34(c),x=computeG(mid,mw,cam),y=computeG(prior,pw,cam),z=computeG(trial,tw,cam)
   let diffs=layer=>[screen35(x,y,layer),screen35(x,z,layer)]
   rows.push({cam:c,body:diffs(false),window:diffs(true),window_repeat:screen35(y,z,true)})
 }
 return rows
}
function projectG(config,mid,prior,trial,mw,pw,tw){
 let {origin,w,W,H,rings,locals}=config
 let standard=rings.flatMap(el=>Array.from({length:8},(_,j)=>({az:j*45,el,origin,w,W,H})))
 let data=compG(mid,prior,trial,mw,pw,tw,[...standard,...locals])
 return {standard:summarizeViews35(data.slice(0,standard.length)),locals:summarizeViews35(data.slice(standard.length)),rows:data}
}

function clipGradesG(main,b){
  // The fascia and five ground contacts are resolved in local model space.
  const grade=b[14].xyz[1][1],north=b[208].xyz[0][1]
  let cut=new Map(),disk=new Map(),diskSlots=[]
  function ref(i){return main.find(q=>q.orig===i)}
  for(let i of [261,301,353,383,339,409,399]){
    let pair=[ref(i),ref(i+6)],isFascia=i===399,before=[339,399,409].includes(i)
    let v=new Map()
    for(let f of pair)for(let j=0;j<3;j++)v.set(f.v[j],{p:f.xyz[j],uv:f.uv[j],id:f.v[j]})
    const edge=Array.from(v.values()),adj=isFascia?2:0
    for(let q of edge){
      let target=isFascia?-2.975:before?grade:north
      if(before?q.p[1]<=target:q.p[1]>=target)continue
      let h=edge.find(z=>z!==q&&Math.abs(z.p[adj]-q.p[adj])<.00004)
      assert(h&&Math.abs(h.p[1]-q.p[1])>1)
      if(isFascia){
         let corners=b[16].xyz.concat(b[34].xyz).filter(x=>x[1]<0).sort((a,b)=>a[2]-b[2])
         let [u,w]=[corners[0],corners.at(-1)]
         let t=(q.p[2]-u[2])/(w[2]-u[2])
         target=u[1]+t*(w[1]-u[1])
      }
      let t=(target-q.p[1])/(h.p[1]-q.p[1]);assert(t>0&&t<1)
      cut.set(q.id,{p:plus(q.p,sub(h.p,q.p),t),uv:plus(q.uv,sub(h.uv,q.uv),t),id:'joint'+q.id})
    }
    for(let f of pair){
       f.xyz=f.xyz.map((p,j)=>cut.get(f.v[j])?.p??p)
       f.uv=f.uv.map((p,j)=>cut.get(f.v[j])?.uv??p)
       f.v=f.v.map(i=>cut.get(i)?.id??i)
    }
  }
  // Recover the convex underside's boundary, interpolate two new vertices and
  // re-triangulate only the exposed segment. Preserve the old per-vertex UVs.
  for(let [k,f]of main.entries()){
     if(f.orig!==112&&(f.orig<138||f.orig>158))continue
     diskSlots.push(k)
     for(let j=0;j<3;j++){
       let id=f.v[j],p=f.xyz[j],uv=f.uv[j],q=disk.get(id)
       assert(!q||Math.hypot(...sub(q.uv,uv))<1e-6)
       disk.set(id,{p,uv,id})
     }
  }
  // Include the boundary vertices of the three previously removed triangles.
  for(let i of [150,151,155])b[i].v.forEach((id,j)=>disk.set(id,{p:b[i].xyz[j],uv:b[i].uv[j],id}))
  let angle=q=>Math.atan2(q.p[1]+12.375,q.p[0]+17)
  let old=[...disk.values()].sort((a,b)=>angle(b)-angle(a)),ring=[]
  for(let [k,q]of old.entries()){
    let u=old[(k+1)%old.length]
    if(q.p[1]<grade)ring.push(q)
    if((q.p[1]<grade)===(u.p[1]<grade))continue
    const t=(grade-q.p[1])/(u.p[1]-q.p[1])
    ring.push({p:plus(q.p,sub(u.p,q.p),t),uv:plus(q.uv,sub(u.uv,q.uv),t),id:'disk'+k})
  }
  assert(old.length===24&&ring.length===diskSlots.length+2)
  for(let [j,k]of diskSlots.entries()){
    const v=[ring[0],ring[j+1],ring[j+2]]
    main[k]={xyz:v.map(q=>q.p),uv:v.map(q=>q.uv),v:v.map(q=>q.id)}
  }
}
function selectG(base,midWindows,originalWindows,midBody){
 const b=planes(base),w=planes(originalWindows),main=[],windows=[]
 let weld=new Map([[20,21],[471,472],[27,28],[480,481]]),points=new Map()
 for(let f of b)f.v.forEach((v,i)=>points.set(v,f.xyz[i]))
 const removed={
    buriedWings:[22,40,30,48,25,43,31,49],buriedWingBacking:[52,493],
    grade:[150,151,155],mechanical:[289,295,315,321,367,373],
    sharedGable:[206,207,219,222,223,227,230,231],otherJoints:[344,350,412,418,414,420],
    trim:[19,37,55,61]
 }
 const drop=new Set(Object.values(removed).flat())
 for(let f of b){
   let i=f.f
   if(drop.has(i)||(i>=77&&i<=91)||(i>=441&&i<=455))continue
   if(i>=67&&i<=72||i>=248&&i<=260||i>=456&&i<=461||i>=474&&i<=490||Math.abs(f.w+2.411)<.00002&&f.n[1]<-.99999||Math.abs(f.w-2.439)<.00002&&f.n[1]>.99999){
      assert(JSON.stringify(f.uv)===JSON.stringify(b[248].uv),'backing lock '+i)
      continue
   }
   let q=face33(base,f)
   if(i>=56&&i<=65){
      q.v=q.v.map(v=>weld.get(v)??v);q.xyz=q.v.map(v=>points.get(v))
   }
   if(i===53||i===54)q.xyz=q.xyz.map(p=>[p[0],-2.981,p[2]])
   main.push(q)
 }
 for(let f of w){
    let i=f.f;if(i>=66&&i<=184)continue
    let q=face33(originalWindows,f)
    if([42,43,44,45,52,53].includes(i))q.xyz=q.xyz.map(p=>[p[0],i<=43?-2.985:-2.785,p[2]])
    windows.push(q)
 }
 clipGradesG(main,b)
 const aligned=[]
 for(let i=0;i<6;i++){
    let A=main.find(t=>t.orig===[204,205,244,245,242,243][i]),W=windows.find(t=>t.orig===185+i)
    let q=planes(midBody)[3866+i],r=planes(midWindows)[78+i]
    const before=[...A.xyz.map((p,j)=>Math.hypot(...sub(p,q.xyz[j]))),...W.xyz.map((p,j)=>Math.hypot(...sub(p,r.xyz[j])))]
    assert(before.every(d=>d>.00695&&d<.00705)&&Math.abs(r.w-q.w-.004)<.00002)
    A.xyz=q.xyz;W.xyz=r.xyz
    aligned.push([A.orig,W.orig,3866+i,78+i])
 }
 let first=[main.length,windows.length],wb=planes(midWindows)
 function flat(xyz,face,axis,section){
   let u=wb[face],i=(axis+1)%3,j=(axis+2)%3
   const [a,b,c]=u.xyz.map(p=>[p[i],p[j]])
   let uv=xyz.map(p=>{
     let v=[p[i],p[j]],A=ar([a,b,c])
     let t=[ar([v,b,c])/A,ar([a,v,c])/A,ar([a,b,v])/A],r=[0,0]
     for(let k=0;k<3;k++)r=plus(r,u.uv[k],t[k])
     if(face===48&&(Math.abs(p[2]-7.8)<1e-4||Math.abs(p[2]-7.96)<1e-4)){
        if(p[0]===-33)r[0]=.6911625
        if(p[0]===32.9)r[0]=.6091311
        if(p[2]===7.8)r[1]=.5539548
     }
     return r.map(Math.fround)
   })
   if(dot(cross(sub(xyz[1],xyz[0]),sub(xyz[2],xyz[0])),u.n)<0){xyz=xyz.slice().reverse();uv.reverse()}
   windows.push({xyz,uv,section})
 }
 function sheet(f,axis,height,arr,tris){
    let pts=arr.map(([s,z])=>axis===0?[height,s,z]:[s,height,z])
    for(let t of tris)flat(t.map(i=>pts[i]),f,axis,'sheet'+f+'/'+height)
 }
 function rect(f,axis,h,a,b,z,d){
    sheet(f,axis,h,[[a,z],[b,z],[b,d],[a,d]],[[0,1,2],[0,2,3]])
 }
 rect(2,1,2.407,-27.8,27.8,0,10.4)
 rect(46,0,33.018,-2.975,2.425,0,9.1)
 rect(50,0,-33.018,-2.975,2.425,0,9.1)
 rect(54,0,-32.982,-2.775,2.425,0,7.8)
 rect(68,0,32.882,-2.775,-.275,0,7.4)
 sheet(68,0,32.982,[[-2.775,7.4],[-.275,7.4],[-.275,0],[2.425,0],[2.425,7.8],[-2.775,7.8]],[[0,1,5],[1,4,5],[1,2,3],[1,3,4]])
 let top=[[0,1,3],[3,1,2],[0,3,4],[0,4,5]]
 sheet(48,1,2.443,[[-33,0],[33,0],[33,7.8],[32.9,7.8],[-32.9,7.8],[-33,7.8]],top)
 rect(48,1,2.443,-32.9,32.9,7.8,7.96)
 sheet(48,1,2.443,[[-33,9.1],[33,9.1],[33,7.96],[32.9,7.96],[-32.9,7.96],[-33,7.96]],top)
 for(let x of [-33,32.9])rect(48,1,2.543,x,x<0?-32.9:33,7.8,7.96)
 return {main,windows,first,removed,aligned}
}
function gableData(){
 const posts=[[10.471429,10.873812,8.9],[13.257143,13.659527,14.9],[16.290476,16.692862,17.65],[22.976191,23.378572,8.9]],beam=[[3.95,4.55],[8.2,8.8]]
 const layers=[[137,269,112,110,10.425,23.425,0,17.65],[137,391,112,105,10.425,23.425,0,17.65]]
 function uv(j,y,z){
   let [i,k,w,h,l,r,b,t]=layers[j]
   return [(i+(y-l)*w/(r-l))/512,1-(k+(t-z)*h/(t-b))/512]
 }
 return {posts,beam,layers,uv}
}
function postsG(main,b){
 let {posts,beam,uv}=gableData()
 for(let s of [-1,1]){
   let p=(x,y,z)=>[s*x,y,z],tile=0
   function card(arr,normal,map){
       let section=s+'/'+(tile++)
       for(let t of [[0,1,2],[0,2,3]]){
          let xyz=t.map(i=>arr[i])
          if(dot(cross(sub(xyz[1],xyz[0]),sub(xyz[2],xyz[0])),normal)<0)xyz.reverse()
          main.push({xyz,uv:map?xyz.map(map):b[97].uv,section})
       }
   }
   function ribbon(x,dir,j){
      card([p(x,10.425,0),p(x,23.425,0),p(x,23.425,17.65),p(x,10.425,17.65)],[s*dir,0,0],a=>uv(j,a[1],a[2]))
   }
   ribbon(30.305,1,0);ribbon(29.255,-1,0);ribbon(29.476,1,1)
   let xz=(a,h)=>[p(29.255,a,0),p(30.305,a,0),p(30.305,a,h),p(29.255,a,h)]
   let xy=(a,c,h)=>[p(29.255,a,h),p(30.305,a,h),p(30.305,c,h),p(29.255,c,h)]
   for(let [a,c,h]of posts){
       card(xz(a,h),[0,-1,0]);card(xz(c,h),[0,1,0]);if(h>9)card(xy(a,c,h),[0,0,1])
   }
   let strip=a=>uv(0,a[1],.45+(Math.abs(a[0])-29.255))
   card(xy(10.425,23.425,0).map(([x,y,z])=>[s*Math.max(29.4,Math.abs(x)),y,z]),[0,0,-1],strip)
   card(xy(10.425,23.425,8.9),[0,0,1],strip)
   for(let [u,h]of beam){
      card(xy(10.425,23.425,h),[0,0,1])
      card(xy(10.425,23.425,u),[0,0,-1])
   }
 }
}
function ridgeG(main,b){
 for(let s of [-1,1]){
    let v=(x,y,z)=>[s*x,y,z],r=(y,z,dy,dz,full)=>[v(30.17,y,z),v(29.78,y+dy,z+dz),v(29.39,y,z),...(full?[v(29.78,y-dy,z-dz)]:[])]
    let Q=[r(10.425,8.6,-.19068,.23921),r(14.944051,18,-.11819,.39,true),r(17.234528,18,.09566,.39,true),r(23.425,8.6,.16536,.28416)]
    const rim=[]
    function triangle(a,z,c){
       let xyz=s===1?[a,z,c]:[a,c,z]
       rim.push({xyz,uv:rim.length%2?b[97].uv:b[109].uv,section:'rim'+s})
    }
    triangle(...Q[0]);triangle(...Q[3].slice().reverse())
    for(let i=1;i<4;i++){
       let a=Q[i-1],c=Q[i]
       for(let j=0;j<2;j++){triangle(a[j],c[j],c[j+1]);triangle(a[j],c[j+1],a[j+1])}
       if(i===1){triangle(a[2],c[2],c[3]);triangle(a[2],c[3],a[0]);triangle(a[0],c[3],c[0])}
       if(i===2)for(let j of [2,3]){let k=(j+1)%4;triangle(a[j],c[j],c[k]);triangle(a[j],c[k],a[k])}
       if(i===3){triangle(a[2],c[2],a[3]);triangle(a[3],c[2],c[0]);triangle(a[3],c[0],a[0])}
    }
    main.push(...rim)
 }
}

function mapsG(prior,texture){
 const {posts,beam,layers}=gableData(),block=space38(prior,512,4).used,panes=planes(prior).slice(77,92)
 let F={}
 const triangles=panes.map(g=>g.xyz.map(p=>p.slice(1)))
 function inside(y,z){
   for(let A of triangles){
      let q=[y,z],T=ar(A)
      if(ar([A[0],A[1],q])*T>=0&&ar([A[1],A[2],q])*T>=0&&ar([A[2],A[0],q])*T>=0)return true
   }
   return false
 }
 let pixels=[]
 for(let [j,[i,k,w,h,l,r,b,t]]of layers.entries()){
   for(let x=-4;x<w+4;x++)for(let y=-4;y<h+4;y++){
     let ix=i+x,iy=k+y,idx=iy*512+ix
     assert(!block[idx],'occupied '+ix+','+iy)
     let u=l+(x+.5)*(r-l)/w,v=t-(y+.5)*(t-b)/h
     let alpha=0
     if(j===0){
        // The crossing of filtered opacity at 0.5 belongs on the measured pier edge.
        const left=d=>d<=-1?0:d<0?Math.max(0,1-.5/(1+d)):d<.5?.5/(1-d):1
        let yPaper=(z)=>(t-z)*h/(t-b),xPaper=y=>(y-l)*w/(r-l)
        for(let [a,e,z]of posts)alpha=Math.max(alpha,Math.min(left(x+.5-xPaper(a)),left(xPaper(e)-x-.5),left(y+.5-yPaper(z))))
        for(let [a,c]of beam)alpha=Math.max(alpha,Math.min(left(y+.5-yPaper(c)),left(yPaper(a)-y-.5)))
     }else{
        for(let sx=0;sx<8;sx++)for(let sy=0;sy<8;sy++)if(inside(u+((sx+.5)/8-.5)*(r-l)/w,v-((sy+.5)/8-.5)*(t-b)/h))alpha+=1/64
     }
     pixels.push([j,idx,Math.round(alpha*255)])
   }
 }
 const refs={BaseColor:[[191,185,167,255],[35,52,61,255]],ControlMask:[[0,0,0,0],[0,0,0,0]],Normal:[[128,128,255],[128,128,255]],Emissive:[[0,0,0],[0,0,0]],MaskMap:[[0,0,0,45],[0,0,0,210]]}
 for(let [name,cols]of Object.entries(refs)){
    let img=texture(name),out=img.colors.slice()
    assert(img.W===512&&img.H===512)
    for(let [j,i,a]of pixels){
       let color=cols[j].slice()
       if(name==='BaseColor')color[3]=a
       for(let c=0;c<img.c;c++)out[img.c*i+c]=color[c]??255
    }
    if(img.colors.every((v,j)=>v===out[j]))continue
    F[name]=out
 }
 return F
}
function frameG(ms,first){
 const s=ms.map(m=>scene32(m)),edges=[]
 for(let sign of [-1,1]){
   let points=0,all=s.map(()=>({miss:0,err:[],sample_gt_02:0})),shared=0,per=[]
   for(let i=0;i<667;i++)for(let j=0;j<39;j++){
     const x=sign*(29.39+(j+.384)*.02),y=10.23+(i+.629)*.02005
     let a=s.map((S,i)=>S.intersect([x,y,21],[0,0,-1],13,f=>i!==3||f.f>=first))
     if(a[1].i<0||21-a[1].d<8.25)continue
     points++
     for(let [k,h]of a.entries()){
        if(h.i<0){all[k].miss++;continue}
        let err=Math.abs(h.d-a[1].d)
        all[k].err.push(err)
        if(err>.20)all[k].sample_gt_02++
     }
     if(a[2].i>=0&&a[3].i>=0)shared++
   }
   function summary(q){return {miss:q.miss,error_m:quant(q.err),sample_gt_02:q.sample_gt_02}}
   for(let i=0;i<666;i++){
      let y=10.24+(i+.66)*.02003
      let top=s.map((S,k)=>S.intersect([sign*29.78,y,21],[0,0,-1],13,f=>k!==3||f.f>=first))
      if(top[1].i<0)continue
      per.push(top.map(p=>p.i>=0?Math.abs(p.d-top[1].d):null))
   }
   edges.push({sign,points,shared,tiers:all.map(summary),ridge:all.map((_,i)=>{let z=per.map(p=>p[i]).filter(t=>t!==null);return {samples:per.length,miss:per.length-z.length,err_m:quant(z)}})})
 }
 return edges
}
function clearG(m,f,u,v){
 if(!m.mask?.marked.has(f.f))return true
 let [A,B,C]=f.uv
 return !m.mask.masked(...plus(plus(A,sub(B,A),u),sub(C,A),v))
}
function opticalG(b,w){
 let defs=[
  ['middle',-33,33,0,9.1,1,-1,-3.15],['left',-39,-33,0,7.8,1,-1,-2.92],['right',33,39,0,7.8,1,-1,-2.92],
  ['leftReturn',-2.975,2.425,0,9.1,0,-1,-33.04],['rightReturn',-2.975,2.425,0,9.1,0,1,33.04],
  ['insetLeft',-2.775,2.425,0,7.8,0,1,-32.94],['insetRight',-2.775,2.425,0,7.8,0,-1,32.84],
  ['opposite',-27.8,27.8,0,10.4,1,-1,2.37],['long',-33,33,0,9.1,1,1,2.59]]
 let g=scene32(w),s=scene32(b)
 return defs.map(([name,left,right,z0,z1,axis,dir,col])=>{
   let nx=Math.ceil((right-left)*12),ny=Math.ceil((z1-z0)*13),miss=0,blocked=0,shared=0,gaps=[],seats=0
   const normal=[0,0,0];normal[axis]=-dir
   for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
     let x=left+(right-left)*(i+.4182)/nx,z=z0+(z1-z0)*(j+.6739)/ny
     let a=axis===1?[x,col,z]:[col,x,z],count=0,earliest=Infinity
     g.intersect(a,normal,.196,(f,u,v,d)=>{if(f.n[axis]*dir>.99999){if(Math.abs(d-earliest)<.00002)count++;else if(d<earliest){count=1;earliest=d}}return false})
     if(!count){miss++;continue}
     if(count>1)shared++
     let p=s.intersect(a,normal,.245,(f,u,v)=>f.n[axis]*dir>.99999&&clearG(b,f,u,v))
     if(p.i<0)continue
     let gap=p.d-earliest
     if(gap<.0007)blocked++
     if(Math.abs(gap-.004)<.00002)seats++
     gaps.push(gap)
   }
   return {name,count:nx*ny,miss,shared,blocked,seats,local_pairs:gaps.length,gap_to_local_surface_m:quant(gaps)}
 })
}
function piersG(ms){
 let data=gableData(),s=ms.map(m=>scene32(m)),rows=[]
 for(let sign of [-1,1]){
   for(let [j,[l,r,h]]of data.posts.entries()){
      let probes=0,rows0=ms.map(()=>({miss:0,gap:[],gt05:0})),deltaH=ms.map(()=>[])
      for(let a=0;a<23;a++)for(let k=0;k<47;k++){
         let y=l+(r-l)*(a+.376)/23,z=(k+.238)*h/47
         let hits=s.map((S,i)=>S.intersect([sign*32,y,z],[-sign,0,0],4,(f,u,v)=>f.n[0]*sign>.99&&clearG(ms[i],f,u,v)))
         if(hits[1].i<0)continue
         probes++
         for(let [i,v]of hits.entries()){
            let q=rows0[i];if(v.i<0){q.miss++;continue}
            let d=Math.abs(v.d-hits[1].d);q.gap.push(d);if(d>.05)q.gt05++
         }
      }
      for(let a=0;a<21;a++)for(let k=0;k<51;k++){
         let x=sign*(29.41+.896*(k+.22)/51),y=l+(r-l)*(a+.64)/21
         let hits=s.map((S,i)=>S.intersect([x,y,20],[0,0,-1],21,(f,u,v)=>f.n[2]>.01&&clearG(ms[i],f,u,v)))
         for(let [i,v]of hits.entries())if(v.i>=0)deltaH[i].push(Math.abs(v.d-hits[1].d))
      }
      rows.push({sign,j,probes,tiers:rows0.map((q,i)=>({miss:q.miss,gt05:q.gt05,error_m:quant(q.gap),height_matches:deltaH[i].length,height_errors_m:quant(deltaH[i])}))})
   }
 }
 return rows
}
function areaG(A,B){
 let out={}
 for(let [name,test,k] of [
   ['base',f=>f.n[2]<-.9999999&&Math.abs(f.w)<.00004,2],
   ['edge',f=>f.n[0]>.9999999&&Math.abs(f.w-33)<.00004,0]]){
   let p=f=>f.xyz.map(q=>[q[(k+1)%3],q[(k+2)%3]])
   let tally=m=>{
     let fs=planes(m).filter(test),total=0,shared=0,dupe=0
     for(let [i,q]of fs.entries()){
       total+=Math.abs(ar(p(q)))/2
       for(let j=0;j<i;j++){
         let r=overlap34(p(q),p(fs[j]))
         if(r>1e-7){shared+=r;dupe++}
       }
     }
     return {faces:fs.length,dupe,total,shared,union:total-shared}
   }
   const reference=tally(A),trial=tally(B)
   let delta=trial.union-reference.union
   // Added bottom strips are only where the eight posts meet the paving.
   let old=planes(A).filter(test).map(p),fresh=planes(B).slice(0,375).filter(test).map(p)
   let preserved=0
   for(let f of fresh)preserved+=Math.abs(ar(f))*.5
   let change=preserved-reference.union
   let misses=0,samples=0
   for(let q of old)for(let x=0;x<22;x++)for(let y=0;y<22-x;y++){
      const p0=rayBlend32(q,(x+.23)/22,(y+.47)/22)
      if(!fresh.some(t=>{let dir=Math.sign(ar(t));return [0,1,2].every(i=>ar([t[i],t[(i+1)%3],p0])*dir>=-1e-9)}))misses++
      samples++
   }
   assert(trial.dupe===0&&Math.abs(change)<.0001&&!misses,'union '+name)
   out[name]={reference,trial,delta,prior_extent_m2:preserved,change,samples,misses}
 }
 return out
}
function measure35(info,get,texture){
 const ms=[get(0),get(1),get(2),get(2,'',true)],ws=[get(0,'_Win'),get(1,'_Win'),get(2,'_Win'),get(2,'_Win',true)]
 const b=ms[3],w=ws[3],survey=ms.map(m=>geoaudit33(m)),window_uv=ws.map(aq72)
 let atlas=texture("BaseColor",true),orig=texture("BaseColor"),mask=prepareMask(b,atlas);b.mask=mask
 let g=selectG(ms[2],ws[1],ws[2],ms[1]),base=planes(ms[2])
 postsG(g.main,base)
 let first=g.main.length
 ridgeG(g.main,base)
 check35({start:g.first,rail:first,removed:g.removed},info.construction)
 const repeat=[[g.main,b],[g.windows,w]].map(([expected,model])=>{
   let xyz=0,uv=0
   assert(planes(model).length===expected.length)
   for(let f of planes(model))for(let j=0;j<3;j++){
     xyz=Math.max(xyz,Math.hypot(...sub(f.xyz[j],expected[f.f].xyz[j])))
     uv=Math.max(uv,Math.hypot(...sub(f.uv[j],expected[f.f].uv[j])))
   }
   assert(xyz<1e-5&&uv<1e-7,'repeated surface')
   return {triangles:expected.length,xyz,uv}
 })
 const maps=mapsG(ms[2],texture),delta={},used=space38(ms[2],512,4).used
 for(let key of ["BaseColor","Normal","ControlMask","MaskMap","Emissive"]){
    let L=texture(key),R=texture(key,true),change=0,overlap=0
    assert(L.W===512&&L.H===512&&L.W===R.W&&L.H===R.H&&L.c===R.c)
    let goal=maps[key]||L.colors
    for(let i=0;i<L.colors.length;i++){
       assert(goal[i]===R.colors[i],'repeated atlas '+key)
       if(L.colors[i]!==R.colors[i]){change++;if(used[Math.floor(i/L.c)])overlap++}
    }
    assert(!overlap,"paint outside free region")
    delta[key]={change,overlap}
 }
 const D=g.removed,eps=.00003,under=[]
 for(let f of D.sharedGable)for(let [x,y,z]of base[f].xyz){
    let top=Math.min(18,8.6+(y-10.425)*9.4/(14.944051-10.425),8.6+(23.425-y)*9.4/(23.425-17.234528))
    assert(Math.abs(Math.abs(x)-27.8)<eps&&y>=10.425-eps&&y<=23.425+eps&&z<=top+eps&&z>=-eps)
 }
 for(let f of D.grade){
    let a=base[f],p=q=>q.xyz.map(v=>v.slice(0,2)),area=overlap34(p(a),p(base[14]))
    assert(Math.abs(a.area-area)<eps&&a.xyz.every(v=>Math.abs(v[2])<eps));under.push([f,area])
 }
 assert(orig.c===4&&orig.colors.every((v,i)=>i%4!==3||v===255))
 let contact=[ms.slice(2),ws.slice(2)].map((pair,l)=>pair.map((m,i)=>{
   let s=allContact(m,.00002,i?g.first[l]:0);if(!i)delete s.examples;return s
 }))
 contact[0][1].remaining=allContact(b).examples.filter(r=>r[2]==='same')
 let optical=[2,3].map(i=>opticalG(ms[i],ws[i]))
 let supports=piersG(ms),roof=frameG(ms,first),grid=gridSpec(ms)
 let section=contourStats(ms,grid,[[1,2],[1,3],[2,3]],[.0142,.0738,1.3245,7.8422,9.1427,12.321,15.01,18.12])
 let views=projectG({origin:[0,0,8.8],w:101,W:550,H:396,rings:[4,14,32,60],locals:info.cameras.flat()},ms[1],ms[2],b,ws[1],ws[2],w)
 const oldNew=[2,3].map(i=>gridSurvey([ms[0],ms[1],ms[i]],grid,true)[1])
 const rails=newTopology39(b,first)
 assert(rails.components.length===2&&rails.edges.slice(1).every(x=>!x)&&rails.components.every(q=>q.relative_signed_sum_m3>0))
 assert(!contact[1][1].same_count&&!contact[0][1].same_count&&!window_uv[3].half.small&&!window_uv[3].half.intersections)
 const slopes=g.aligned.map(([x,y,j,k])=>{
   let f=planes(b)[g.main.findIndex(q=>q.orig===x)],w=planes(ws[3])[g.windows.findIndex(q=>q.orig===y)]
   let M=planes(ms[1])[j],W=planes(ws[1])[k],targetPositions=[...M.xyz,...W.xyz],actual=[...f.xyz,...w.xyz]
   let source=[...base[x].xyz,...planes(ws[2])[y].xyz],gap=w.w-f.w
   let dist=arr=>quant(arr.map((p,i)=>Math.hypot(...sub(p,targetPositions[i]))),[0,1],7)
   assert(Math.abs(gap-.004)<.00002&&dist(actual)[1]<.00001)
   return {x,y,j,k,gap,before:dist(source),after:dist(actual)}
 })
 const shifted=[2,3].map(i=>gridSurvey([ms[0],ms[1],ms[i]],gridSpec(ms,[.71291,.28763]),false)[1])
 return {slopes,shifted,footprint:areaG(ms[2],b),repeat,under,delta,alpha:{masked:mask.pixels,faces:[...mask.marked]},supports,oldNew,survey,window_uv,contact,optical,roof,grid,section,rails,views}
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
