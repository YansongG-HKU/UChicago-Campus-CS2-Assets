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


function backToFile(m,p){
 let w=[0,0,0]
 for(let i=0;i<3;i++)w[m.axis.p[i]]=p[i]*m.axis.sign[i]
 return w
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
function cornerCheck100(m,t,turns){
 let P=planes(m)
 let R=[],count=0
 let G=groupFaces(m)
 for(let g of G){
   if(g.arr.length<12||g.arr.length%12)continue
   let F=g.arr.map(f=>f.f).sort((a,b)=>a-b)
   let mid=F.length/2
   for(let s=0;s<mid;s+=6){
      let ids=F.slice(s,s+6).concat(F.slice(s+mid,s+mid+6)),X=ids.flatMap(i=>P[i].xyz)
      let pts=[],edges=new Map
      function get(p){let i=pts.findIndex(q=>Math.hypot(...sub(p,q))<1.e-5);return i<0?pts.push(p)-1:i}
      for(let i of ids){
         let v=P[i].xyz.map(get)
         for(let j=0;j<3;j++){
            let x=Math.min(v[j],v[(j+1)%3])*100+Math.max(v[j],v[(j+1)%3])
            edges.set(x,(edges.get(x)||0)+1)
         }
      }
      if(pts.length!==8||edges.size!==18||![...edges.values()].every(n=>n===2))continue
      let centre=pts.reduce((a,p)=>plus(a,p,.125),[0,0,0]),flip=[],ok=true,margin=1
      for(let i of ids){
          let f=P[i],d=dot(sub(centre,f.xyz[0]),f.n)
          if(Math.abs(d)<.0005||pts.some(p=>Math.sign(d)*dot(f.n,sub(p,f.xyz[0]))<-.00001)){ok=false;break}
          margin=Math.min(margin,Math.abs(d))
          if((d>0)!==turns.reverse.has(i))flip.push(i)
      }
      if(ok){count++;if(flip.length)R.push({group:g.first,ids,margin,flip})}
   }
 }
 return {count,R}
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
function win98(w){
 let out=[],report=[],blocked=[],groups=groupFaces(w),q=(v)=>+v.toFixed(8)
 for(let g of groups){
   let i=g.first,original=g.arr[0].n
   const inv=i>=24&&i<48||i>=164&&i<242||i>=380&&i<613||i>=639&&i<649
   const n=original.map(x=>Math.round(x)*(inv?-1:1)),T=[-n[1],n[0],0],a=T[0]!==0?0:1,b=1-a
   const old=g.arr[0].xyz[0][b],pos=(
      i<12?-16.521:
      i<24?40.896:
      i<36?-6.449:
      i<48?31.824:
      i===48?old:
      i===61?-6.971:
      i===63?-5.571:
      i<73?-4.521:
      i===73?-15.521:
      i<164?-46.426:
      i<242?-34.854:
      i<338?16.551:
      i<380?46.896:
      i<410?32.824:
      i<434?2.479:
      i<509?3.479:
      i<574?1.229:
      i<613?-32.554:
      i<639?old:i<643?4.529:i<649?3.129:14.901)
   const xyz=p=>{let z=[0,0,p[1]];z[a]=T[a]*p[0];z[b]=pos;return z}
   let all=g.arr.flatMap(f=>f.xyz.map(v=>[v[a]*T[a],v[2]])),orig=hull98(all),[l,h]=limits(orig.flat(),2),[u,v]=limits(g.arr.flatMap(f=>f.uv.flat()),2)
   let regions=[orig],why=[]
   let cut=(D,label)=>{regions=regions.map(r=>region98(r,p=>D(xyz(p)))).filter(r=>r.length>=3);why.push(label)}
   let split=(A,B,label)=>{regions=regions.flatMap(r=>[A,B].map(D=>region98(r,p=>D(xyz(p))))).filter(r=>r.length>=3);why.push(label)}
   if([12,14,16,24,26,28,216,229,380,382,384,404,406,408,410,412,414].includes(i)){
     regions=[];why.push(i>=410?'inside middle return':i>=404?'inside east return':i>=380?'inside east tower':i>=216?'inside west return':'inside east wing')
   }
   if(i===18||i===20){
     let y0=-15.685+5.76*(47.06-pos)/7.2
     regions=[region98(orig,p=>y0-xyz(p)[1]),region98(orig,p=>xyz(p)[1]-y0)]
     regions=regions.map((g,k)=>region98(g,p=>p[1]-18.045-5.625*(k?(47.06-pos)/7.2:(xyz(p)[1]+15.685)/5.76))).filter(p=>p.length>=3)
     why.push('east hip')
   }
   if(i===30||i===32)cut(p=>p[2]-18.045-5.625*(p[0]-32.66)/7.2,'east slope')
   if(i===48)cut(p=>p[2]-1.529,'top landing')
   if(i===0||i===36)cut(p=>4.788-p[2],'tower belt')
   if(i===73){
     split(p=>16.481-p[2],p=>p[2]-16.694,'lower stone course')
     split(p=>16.806-p[2],p=>p[2]-17.119,'upper stone course')
   }
   if(i===203)cut(p=>3.378-p[1],'north wall')
   if(i>=386&&i<=390)cut(p=>p[1]+6.348,'east tower return')
   if(i>=398&&i<=402)cut(p=>2.21-p[1],'corner frame')
   if(i>=428&&i<=432)cut(p=>32.582-p[0],'corner frame')
   if(i===509)cut(p=>p[0]+32.435,'west arcade')
   if(i===574)cut(p=>p[1]+11.465,'south shed')
   if(i===643)cut(p=>p[2]-20.853,'central slope')
   if(i===655||i===657)cut(p=>p[2]-19.366,'north slope')
   const start=out.length
   let area=0
   let R=[]
   for(let R0 of regions){
     let P=hull98(R0)
     if(P.length<3)continue
     let Q=P.map(p=>p.map((w,j)=>Math.fround(u[j]+(w-l[j])/(h[j]-l[j])*(v[j]-u[j]))))
     let D=planeTri98(P,Q,i)
     R.push({P,Q})
     for(let r of D){
        let X=r.map(k=>xyz(P[k])),U=r.map(k=>Q[k])
        area+=orient98(...r.map(k=>P[k]))*.5
        out.push({tag:i,xyz:X,uv:U})
     }
   }
   let a0=(ar(orig)||0)
   report.push({i,start,end:out.length,reverse:inv,old,pos,box:bbox(g),before:g.area,area,q0:a0,why})
   if(!regions.length)blocked.push(i)
 }
 return {out,report,blocked}
}
function manifold99(m,kind='v'){
 let P=planes(m),L=P.length,edges=new Map,point=new Map,adj=Array.from({length:L},()=>[]),skips=new Int32Array(L)
 let open=0,multi=0,fault=0
 for(let f of P){
   let vid=f.xyz.map((p,j)=>{
      if(kind==='v')return f.v[j]
      let s=nd(p,kind).join(',')
      if(!point.has(s))point.set(s,point.size)
      return point.get(s)
   })
   for(let i=0;i<3;i++){
       let j=(i+1)%3,a=vid[i],b=vid[j],x=Math.min(a,b)*1000000+Math.max(a,b)
       if(a===b){skips[f.f]++;continue}
       if(!edges.has(x))edges.set(x,[])
       edges.get(x).push([f.f,a<b?1:-1])
   }
 }
 for(let E of edges.values()){
    if(E.length!==2){
       for(let [i] of E)skips[i]++
       if(E.length===1)open++;else multi++;continue
    }
    let [[a,s],[b,k]]=E,t=-s*k
    if(t<0)fault++
    adj[a].push([b,t]);adj[b].push([a,t])
 }
 let done=new Int8Array(L),groups=[],flip=new Set
 for(let f of P)if(!done[f.f]){
    let list=[f.f],z=0,flaws=0,breaks=0,vol=0,area=0,neg=0,v=0,fa=0,fn=0
    done[f.f]=1
    for(let pos=0;pos<list.length;pos++){
       let i=list[pos],r=P[i],s=done[i]
       area+=r.area
       if(s<0){neg+=r.area;z++}
       breaks+=skips[i]
       let dv=dot(sub(r.xyz[0],f.xyz[0]),r.n)*r.area/3
       vol+=dv*s;v+=dv
       for(let [j,t] of adj[i]){
          if(t<0)fa++
          if(!done[j]){done[j]=s*t;list.push(j)}
          else if(done[j]!==s*t)flaws++
       }
    }
    let exterior=Math.sign(vol),closed=!flaws&&!breaks&&Math.abs(vol)>1e-9&&list.length>=4
    if(exterior<0){z=list.length-z;neg=area-neg}
    if(closed)for(let i of list)if(done[i]!==exterior)flip.add(i)
    groups.push({index:f.f,n:list.length,z,neg:+neg.toFixed(7),area:+area.toFixed(7),fault:fa/2,volume:+Math.abs(vol).toFixed(9),v:+v.toFixed(9),flaws,breaks,closed,list})
 }
 return {open,multi,fault,groups,flip,done,adj}
}
function sum99(M){
 let a={open:M.open,multi:M.multi,fault:M.fault,flip:M.flip.size}
 for(let type of ['closed','open']){
   let g=M.groups.filter(p=>p.closed===(type==='closed'))
   a['count_'+type]=g.length
   a['fault_'+type]=g.reduce((s,f)=>s+f.fault,0)
   a['area_'+type]=+g.reduce((s,f)=>s+f.neg,0).toFixed(4)
   a['reversed_'+type]=g.filter(q=>q.v<0).length
   a['mixed_'+type]=g.filter(q=>q.fault).length
   a['large_'+type]=g.filter(q=>q.z&&q.neg>1e-7).sort((a,b)=>b.neg-a.neg).slice(0,14).map(({index,n,z,neg,volume,breaks,fault,flaws})=>[index,n,z,neg,volume,breaks,fault,flaws])
 }
 return a
}
function consistent99(m,t){
 let C=manifold99(m),P=planes(m),reverse=C.flip,stats={closed:0,local:0,volume:0,box:0,oa:0,anchor:0,residual:[],original:reverse.size}
 stats.convex=[]
 for(let h of C.groups){
   if(h.closed){stats.closed++;continue}
   if(h.n<4||h.flaws||h.n>128)continue
   let edges=new Map,K=new Map,names=new Set
   for(let i of h.list){
     let q=P[i],v=q.v
     for(let j=0;j<3;j++){
        let a=v[j],b=v[(j+1)%3]
        let l=Math.min(a,b)*1000000+Math.max(a,b),d=(a<b?1:-1)*C.done[i]
        if(!edges.has(l))edges.set(l,[])
        edges.get(l).push(d);K.set(a,q.xyz[j])
        names.add(nd(q.xyz[j],5).join(','))
     }
   }
   let manifold=[...edges.values()].every(q=>q.length===2&&q[0]===-q[1])
   let local=manifold&&h.volume>1e-8
   if(local){
      
      let vol=0
      for(let i of h.list){
         let f=P[i];vol+=dot(sub(f.xyz[0],P[h.index].xyz[0]),f.n)*f.area/3*C.done[i]
      }
      for(let i of h.list)if(C.done[i]!==Math.sign(vol))reverse.add(i)
      stats.local++;if(h.n===12&&names.size===8)stats.box++;stats.volume+=Math.abs(vol)
   }else if(h.fault&&(h.n===12||h.n===10)){
      const X=h.list.flatMap(i=>P[i].xyz),U=[]
      for(let p of X)if(!U.some(q=>Math.hypot(...sub(p,q))<.00001))U.push(p)
      const centre=X.reduce((a,p)=>plus(a,p,1/X.length),[0,0,0])
      let changes=[],ok=U.length===8,margin=1
      for(let i of h.list){
         let f=P[i],s=dot(sub(centre,f.xyz[0]),f.n)
         margin=Math.min(margin,Math.abs(s))
         if(Math.abs(s)<.001||X.some(p=>Math.sign(s)*dot(f.n,sub(p,f.xyz[0]))<-.00001))ok=false
         if(s>0)changes.push(i)
      }
      if(ok){for(let i of changes)reverse.add(i);stats.convex.push([h.index,h.n,changes.length,margin])}
      else stats.residual.push([h.index,h.n,h.fault,h.breaks])
   }else if(h.fault&&h.index===215&&t===0){
      let center=[-7.34,-1.485,24.56583],d=h.list.map(i=>dot(sub(P[i].xyz[0],center),P[i].n)*C.done[i])
      if(d.every(z=>z>.01)||d.every(z=>z<-.01)){
        for(let i of h.list)if(C.done[i]!==Math.sign(d[0])){reverse.add(i);stats.anchor++}
      }else stats.residual.push([h.index,h.n,h.fault,h.breaks])
   }else if(h.fault)stats.residual.push([h.index,h.n,h.fault,h.breaks])
 }
 stats.total=reverse.size
 stats.area=Array.from(reverse).reduce((a,i)=>a+P[i].area,0)
 return {reverse,stats}
}
function move98(g,p,t){
  let [x,y,z]=p
  if(g===0&&Math.abs(x+12.39)<.0001)x=Math.fround(-12.34)
  if(g===[143,143,27][t]&&Math.abs(y+15.685)<.0002)y+=.20
  if(g===[8534,4108,-1][t]&&Math.abs(y+6.985)<.0002)y+=.421
  return [x,y,z]
}
function interior99(m,t){
  let G=groupFaces(m),k=new Map;for(let g of G)for(let f of g.arr)k.set(f.f,g.first)
  let turns=consistent99(m,t),L=[],report={backing:0,edited:0,seams:0,arch:0,treads:0,west_return:0}
  report.corners=cornerCheck100(m,t,turns)
 for(let q of report.corners.R)for(let f of q.flip){
    if(turns.reverse.has(f))turns.reverse.delete(f)
    else turns.reverse.add(f)
 }
 let arches=[[1180,1445,1710],[622,719,816]][t],sides=[]
 for(let g of G)if(arches.includes(g.first)){
   const [a,b]=bbox(g),n=g.arr[0].n
   assert(Math.abs(a[0]+3.2185)<.0001&&Math.abs(b[0]+3.2185)<.0001&&g.arr.every(z=>z.n[0]<-.9999&&!turns.reverse.has(z.f)))
   for(let f of g.arr)turns.reverse.add(f.f)
   sides.push([g.first,g.arr.length,a,b])
 }
 report.bellEast=sides;report.overall=turns.reverse.size
 for(let f of planes(m)){
     let g=k.get(f.f),j=f.f-[58937,21672][t]
     if(j>=0&&!(j>=24&&j<37||j>=355&&j<381)){
        report.backing++;continue
     }
     let xyz=f.xyz.map(p=>move98(g,p,t)),s=xyz.some((p,i)=>Math.hypot(...sub(p,f.xyz[i]))>1.e-6)
     let item
     if(s){
        report.edited++;report[g===0?'seams':g===143?'arch':'treads']++
        item={xyz,uv:f.uv,v:f.v}
     }else item=face33(m,f)
     if(turns.reverse.has(f.f)){
        item={xyz:[xyz[0],xyz[2],xyz[1]],v:[f.v[0],f.v[2],f.v[1]],uv:[f.uv[0],f.uv[2],f.uv[1]]}
        if(g===[27003,9353][t])report.west_return++
     }
     item.origin_index=f.f
     L.push(item)
  }
  report.winding=turns.stats;return {out:L,report}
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
function fixNear99(m,t){
 let {out,report}=interior99(m,t)
 let cuts=scrub94(out)
 let fp=float94(surfaces15(cuts.out)),drops=fp.bad.map(z=>z[0])
 assert(drops.length===fp.zero&&fp.zero===fp.nr,'unstable cleanup '+JSON.stringify(fp).slice(0,280))
 report.slivers=drops.map(i=>{let {xyz,origin_index}=cuts.out[i],p=xyz.map(q=>q.map(Math.fround)),ulp=Math.max(...xyz.map((v,i)=>Math.hypot(...sub(v,p[i]))));return {xyz,origin_index,ulp}})
 cuts.out=cuts.out.filter((v,i)=>!drops.includes(i))
 let adj=adjust98(cuts.out)
 let cleaned=[],T=val(m.g,'LayerElementTangent/Tangents'),V=val(m.g,'LayerElementBinormal/Binormals')
 for(let f of cuts.out)if(f.nrm){
    let sign=unit(cross(sub(f.xyz[1],f.xyz[0]),sub(f.xyz[2],f.xyz[0])))
    let badNormals=f.nrm.some(v=>dot(v,sign)<.2||Math.abs(Math.hypot(...v)-1)>.0009)
    let badBasis=false
    if(f.orig!=null&&T)for(let k=0;k<3;k++){
       let j=f.orig*3+k,x=idx3(T,j),y=idx3(V,j),n=backToFile(m,f.nrm[k])
       let e=Math.max(...[x,y].map(z=>Math.abs(Math.hypot(...z)-1)),Math.abs(dot(x,y)),Math.abs(dot(n,x)),Math.abs(dot(n,y)))
       if(e>.0009)badBasis=true
    }
    if(badNormals||badBasis){
       cleaned.push([f.origin_index,badNormals,badBasis])
       if(badNormals)delete f.nrm
       delete f.orig
    }
 }
 report.frames=cleaned
 return {out:cuts.out,report,cuts:cuts.passes,adj}
}
function far98(m,M){
 let g=new Map(groupFaces(m).map(z=>[z.first,z])),mg=new Map(groupFaces(M).map(z=>[z.first,z])),out=[],parts=[],id="base",num=0
 function mark(name){
   if(out.length>num)parts.push([id,out.length-num])
   id=name;num=out.length
 }
 function tri(a,b,c,n){
    let X=[a,b,c]
    if(n&&dot(cross(sub(b,a),sub(c,a)),n)<0)X=[b,a,c]
    let d=unit(cross(sub(X[1],X[0]),sub(X[2],X[0])))
    assert(Math.hypot(...d)>.99,'flat '+id)
    out.push({xyz:X,section:id,part:id,uv:[[.1,.1],[.3,.1],[.1,.3]]})
 }
 function polygon(P,n){for(let j=1;j<P.length-1;j++)tri(P[0],P[j],P[j+1],n)}
 const quad=(a,b,c,d,n)=>polygon([a,b,c,d],n)
 function part(g0,xyz=(p=>p),filter=(f=>true)){
    for(let f of g.get(g0).arr)if(filter(f)){
       let q=f.xyz.map(p=>xyz(p));tri(...q,f.n);out.at(-1).seed=f.f
    }
 }
 function prism(R,low,high,caps='tb',S=R){
   let B=R.map(p=>[p[0],p[1],low]),T=S.map(p=>[p[0],p[1],high])
   if(caps.includes('b'))polygon(B,[0,0,-1]);if(caps.includes('t'))polygon(T,[0,0,1])
   for(let j=0;j<R.length;j++){
     if(caps.includes(String(j)))continue
     let k=(j+1)%R.length
     quad(B[j],B[k],T[k],T[j])
   }
 }
 function cone(R,z,x,y,h,cap=true){
   let B=R.map(p=>[p[0],p[1],z]),tip=[x,y,h]
   if(cap)polygon(B,[0,0,-1])
   for(let j=0;j<B.length;j++)tri(B[j],B[(j+1)%B.length],tip)
 }
 const rect=(x,y,X,Y)=>[[x,y],[X,y],[X,Y],[x,Y]]
 const ring=(x,y,r,N=8,s=0)=>Array.from({length:N},(_,i)=>[x+r*Math.cos((i+s)*2*Math.PI/N),y+r*Math.sin((i+s)*2*Math.PI/N)])
 function box(bb,caps='tb'){
   let [[x,y,z],[X,Y,Z]]=bb
   prism(rect(x,y,X,Y),z,Z,caps)
 }
 function cap(i){
    let [a,b]=bbox(g.get(i)),[x,y]=mul(add(a,b),.5)
    cone(ring(x,y,(b[0]-a[0])/2,4),a[2]-.006,x,y,b[2])
 }
 for(let i of [0,10,27,31,35,39,43]){
   mark('shell'+i);part(i,p=>{let r=move98(i,p,2);if(Math.abs(r[0]+12.34)<.00002)r[0]=Math.fround(-12.34);if(Math.abs(r[2])<.0001)r=[+r[0].toFixed(3),+r[1].toFixed(3),0];return r},f=>!(i===0&&f.n[0]>.99999&&Math.abs(f.xyz[0][0]+12.39)<.0001))
 }
 const tx=-7.34,ty=-1.485
 const oct=[[-10.356,-5.545],[-4.324,-5.545],[-3.28,-4.501],[-3.28,1.531],[-4.324,2.575],[-10.356,2.575],[-11.4,1.531],[-11.4,-4.501]]
 mark('tower');prism(oct,0,49.1067,'tb',oct.map(([x,y])=>[tx+1.029*(x-tx),ty+1.029*(y-ty)]))
 mark('upperCrown');prism(ring(tx,ty,3.19),55.3846,55.9895,'tb',ring(tx,ty,2.7608))
 for(let i of [77,82,87,92]){mark('turret'+i);cap(i)}
 for(let j=0;j<8;j++){
    let i=502+11*j,[a,b]=bbox(g.get(i)),[x,y]=mul(add(a,b),.5)
    mark('post'+i)
    let [l,h]=bbox(g.get(i+6))
    let B=ring(x,y,.183,3,j*3/8+.5).map(p=>p.concat(49.09)),R=ring(x,y,.229,3,j*3/8+.5)
    let T=[R[0].concat(55.9553),[x,y,h[2]],R[2].concat(55.9553)]
    for(let k=0;k<3;k++){let q=(k+1)%3;quad(B[k],B[q],T[q],T[k])}
    tri(...T,[0,0,1])
 }
 mark('lantern')
 prism(ring(-40.64,-5.485,.81,6),22.965,29.9375,'',ring(-40.64,-5.485,.9598,6))
 cone(ring(-40.64,-5.485,.9598,6),29.9375,-40.64,-5.485,32.5625,false)
 mark('eastTower')
 box([[31.86,-16.485,0],[40.86,-6.485,30.65]])
 mark('porch')
 for(let x of [-3.49,8.56]){
    let n=x<0?[-1,0,0]:[1,0,0],a=[x,-6.567,0],b=[x,-1.435,0],c=[x,-1.435,15.275],d=[x,-6.935,15.275],e=[x,-6.935,11.65],f=[x,-6.567,11.65]
    quad(a,b,c,f,n);quad(f,c,d,e,n)
 }
 quad([-3.49,-6.567,0],[8.56,-6.567,0],[8.56,-6.567,11.65],[-3.49,-6.567,11.65])
 quad([-3.49,-6.935,11.65],[8.56,-6.935,11.65],[8.56,-6.567,11.65],[-3.49,-6.567,11.65],[0,0,-1])
 quad([-3.49,-6.567,0],[8.56,-6.567,0],[8.56,-1.435,0],[-3.49,-1.435,0],[0,0,-1])
 quad([-3.49,-6.935,11.65],[8.56,-6.935,11.65],[8.56,-6.935,15.275],[-3.49,-6.935,15.275])
 mark('porchRoof')
 let roofPts=[[-3.64,-7.035,15.275],[8.66,-7.035,15.275],[8.66,-1.335,15.275],[-3.64,-1.335,15.275]],l=[-1.36,-4.185,19.025],r=[6.38,-4.185,19.025]
 quad(roofPts[0],roofPts[1],r,l);tri(roofPts[1],roofPts[2],r)
 quad(roofPts[2],roofPts[3],l,r);tri(roofPts[3],roofPts[0],l)
 mark('eastStair');box(bbox(g.get(120)),'b2');part(126)
 quad([9.06,-1.485,17.775],[9.06,-1.485,19.275],[14.26,-1.485,19.275],[14.26,-1.485,17.775],[0,1,0])
 mark('arcadeSouth')
 function screen(a,b){
    quad([...a,0],[...b,0],[...b,5.4],[...a,5.4])
 }
 screen([-33.89,-15.482],[-24.39,-15.482])
 screen([-24.39,-15.482],[-24.39,-11.585])
 screen([-24.39,-11.585],[-32.59,-11.585])
 screen([-33.89,-13.485],[-33.89,-15.482])
 part(156)
 mark('arcadeNorth');box([[-34.89,1.265,0],[-12.34,3.515,5.4]],'tb123')
 mark('arcadeWest')
 screen([-34.89,-13.485],[-33.89,-13.485])
 screen([-32.59,-11.585],[-32.59,1.265])
 quad([-34.89,-13.485,5.4],[-33.89,-13.485,5.4],[-33.89,-11.585,5.4],[-34.89,-11.585,5.4])
 quad([-34.89,-11.585,5.4],[-32.59,-11.585,5.4],[-32.59,1.265,5.4],[-34.89,1.265,5.4])
 mark('steps')
 let before=-6.567,prior=[-.94,8.06]
 for(let j=0;j<5;j++){
   let [[x,y,z],[X,Y,Z]]=bbox(mg.get(4108+j*6)),base=j<4?1.225-.30*j:0; x=+(x-.05).toFixed(3);X=+(X+.05).toFixed(3);y=+y.toFixed(3);Z=+Z.toFixed(3)
   quad([x,y,Z],[X,y,Z],[prior[1],before,Z],[prior[0],before,Z])
   quad([x,y,base],[X,y,base],[X,y,Z],[x,y,Z])
   for(let u of [x,X]){let v=prior[+(u===X)];quad([u,y,0],[v,before,0],[v,before,Z],[u,y,Z],[u===x?-1:1,0,0])}prior=[x,X]
   before=y
 }
 mark('chimneys')
 let roof=scene32(surfaces15(out.filter(a=>/^shell(27|31|35|39|43)$/.test(a.part))))
 for(let i of [10662,10674,10686,10698]){
   let [a,b]=bbox(mg.get(i)),r=rect(a[0],a[1],b[0],b[1])
   let ground=r.map(([x,y])=>roof.intersect([x,y,40],[0,0,-1],35))
   assert(ground.every(h=>h.i>=0),'chimney surface')
   a[2]=Math.min(a[2],...ground.map(r=>40-r.d-.018))
   let [cap0,cap1]=bbox(mg.get(i+6))
    prism(rect(a[0],a[1],b[0],b[1]),a[2],cap1[2],'t',rect(cap0[0],cap0[1],cap1[0],cap1[1]))
 }
 for(let i of [4062,10202,10248,10294,10340,10386,10432,10478,10524,10570,10616]){
    mark('dormer'+i)
    let [[x,y,z],[X,Y,Z]]=bbox(mg.get(i)),[aa,bb]=bbox(mg.get(i+6)),mid=(X+x)*.5,rear=i>=10432
    let outY=rear?Y:y,back=rear?y:Y,t=bb[2]
    let u=rear?1:-1
    function roofZ(x,y){
       let f=scene32(surfaces15(out.filter(g=>i===4062?g.part==='porchRoof':/^shell(27|31|35|39|43)$/.test(g.part))))
       let h=f.intersect([x,y,37],[0,0,-1],25)
       assert(h.i>=0,'no roof')
       return 37-h.d-.02
    }
    let C=[x,outY,Math.min(z,roofZ(x,outY))],D=[X,outY,Math.min(z,roofZ(X,outY))],J=[X,outY,Z],H=[mid,outY,t],L=[x,outY,Z]
    if(i!==4062&&i!==10294&&i!==10524)back-=u*.68
    let U=[x,back,roofZ(x,back)],V=[X,back,roofZ(X,back)]
    polygon([C,D,J,H,L],[0,u,0])
    tri(C,L,U,[-1,0,0])
    tri(D,V,J,[1,0,0])
    tri(L,H,U,[0,0,1])
    if([4062,10294,10524].includes(i)){
       let R=[mid,back,t]
       tri(U,H,R,[0,0,1]);tri(R,H,V,[0,0,1]);tri(U,V,R,[0,-u,0])
    }else tri(U,H,V,[0,0,1])
    tri(V,H,J,[0,0,1])
 }
 mark('apron')
 const footprint=[[-46.39,-15.485],[-34.89,-15.485],[-34.89,-13.485],[-33.89,-13.485],[-33.89,-15.482],[-24.39,-15.482],[-24.39,-11.585],[-32.59,-11.585],[-32.59,1.265],[-12.34,1.265],[-12.34,-1.485],[-11.4,-1.485],[-11.4,-4.501],[-10.356,-5.545],[-4.324,-5.545],[-3.49,-4.711],[-3.49,-6.567],[-.94,-6.567],[-.99,-7.585],[-1.39,-9.185],[8.51,-9.185],[8.11,-7.585],[8.06,-6.567],[8.56,-6.567],[8.56,-1.485],[9.06,-1.485],[9.06,-4.485],[14.26,-4.485],[14.26,-1.485],[19.46,-1.485],[19.46,2.515],[32.86,2.515],[32.86,-6.485],[31.86,-6.485],[31.86,-16.485],[40.86,-16.485],[40.86,-15.485],[46.86,-15.485],[46.86,16.515],[-46.39,16.515]]
 let K=out.filter(g=>Math.max(...g.xyz.map(p=>p[2]))>.001)
 let G=apron102(footprint)
 out.length=0;out.push(...K)
 for(let f of G)tri(...f,[0,0,-1])
 mark('end')
 parts=Object.entries(out.reduce((d,f)=>{d[f.part]=(d[f.part]||0)+1;return d},{}))
 return {out,parts}
}
function charts99(out){
 const faces=planes(surfaces15(out)),charts=[]
 for(let f of faces){
    let g=charts.find(h=>h.part===f.part&&dot(h.n,f.n)>.9999999&&Math.abs(dot(h.n,f.xyz[0])-h.c)<.00006)
    if(!g){
       let n=f.n,x=Math.abs(n[2])>.9999999?[1,0,0]:unit([-n[1],n[0],0])
       if(Math.abs(dot(x,n))>1e-10)x=unit(sub(x,mul(n,dot(x,n))))
       let y=unit(cross(n,x))
       let priority=n[2]<-.84?.28:n[2]>.98?.72:n[2]>.18?.85:/^(post|turret)/.test(f.part)?.72:/^steps|^porch$|^dormer/.test(f.part)?1.4:1
       if(f.part==='tower')priority=1.32
       g={x,y,n,c:f.w,part:f.part,priority,f:[],ids:[]}
       charts.push(g)
    }
    g.f.push(f);g.ids.push(f.f)
 }
 for(let g of charts){
   let pts=g.f.flatMap(f=>f.xyz.map(p=>[dot(p,g.x),dot(p,g.y)]))
   let [l,h]=limits(pts.flat(),2)
   g.l=l;g.extent=sub(h,l);g.area=g.f.reduce((p,f)=>p+f.area,0)
   assert(Math.min(...g.extent)>.001,'length '+g.part)
 }
 return charts
}
function fit99(charts,density,size=1024,border=6){
 let items=charts.map((g,i)=>{
    let [w,h]=g.extent.map(d=>Math.max(6,Math.ceil(d*density*g.priority))+border*2)
    return {i,w,h}
 }).sort((a,b)=>Math.max(b.w,b.h)-Math.max(a.w,a.h)||b.w*b.h-a.w*a.h)
 let choices=[[0,0,size,size]]
 let placed=[]
 for(let t of items){
   let best=null
   for(let [x,y,w,h] of choices)for(let flip of [false,true]){
     let [u,v]=flip?[t.h,t.w]:[t.w,t.h]
     if(u>w||v>h)continue
     let score=(Math.min(w-u,h-v))*10000+Math.max(w-u,h-v)
     if(!best||score<best.score)best={id:t.i,x,y,w:u,h:v,flip,score}
   }
   if(!best)return null
   let {x:a,y:b,w:c,h:d}=best
   let newFree=[]
   for(let [x,y,w,h]of choices){
     if(x>=a+c||x+w<=a||y>=b+d||y+h<=b){newFree.push([x,y,w,h]);continue}
     if(x<a)newFree.push([x,y,a-x,h])
     if(x+w>a+c)newFree.push([a+c,y,w+x-a-c,h])
     if(y<b)newFree.push([x,y,w,b-y])
     if(y+h>b+d)newFree.push([x,b+d,w,h+y-b-d])
   }
   choices=newFree.filter(([x,y,w,h],i)=>w>=6&&h>=6&&!newFree.some(([a,b,c,d],j)=>i!==j&&x>=a&&y>=b&&x+w<=a+c&&y+h<=b+d&&(c*d>w*h||j<i)))
   placed.push(best)
 }
 return placed
}
function unwrap99(far,density=15,size=1024,border=6){
 const charts=charts99(far.out),positions=fit99(charts,density,size,border)
 assert(positions,'atlas full')
 let mapped=far.out.map(f=>({...f,uv:null}))
 let used=0
 for(let pos of positions){
    let {id,x,y,w,h,flip}=pos,c=charts[id],W=w-2*border,H=h-2*border
    c.pos=pos
    for(let f of c.f){
       mapped[f.f].uv=f.xyz.map(p=>{
          let s=(dot(p,c.x)-c.l[0])/c.extent[0],t=(dot(p,c.y)-c.l[1])/c.extent[1]
          return [(x+border+(flip?1-t:s)*W)/size,1-(y+border+(flip?1-s:1-t)*H)/size]
       })
    }
    used+=w*h
 }
 return {out:mapped,charts,density,size,used,border}
}
function nearest65(p,F){
 let best=null
 for(let q of F){
   let [a,b,c]=q.P,D=ar(q.P),x=ar([a,p,c])/D,y=ar([a,b,p])/D
   if(x>=-1e-10&&y>=-1e-10&&x+y<=1.0000000001)return {q,u:x,v:y,d:0}
   for(let [i,k] of [[0,1],[1,2],[2,0]]){
     let l=q.P[i],r=q.P[k],u=sub(r,l),t=Math.max(0,Math.min(1,dot(u,sub(p,l))/dot(u,u)))
     let d=Math.hypot(...sub(p,plus(l,u,t)))
     if(!best||d<best.d){
       let z=[0,0,0];z[i]=1-t;z[k]=t
       best={q,u:z[1],v:z[2],d}
     }
   }
 }
 return best
}
function axes67(f){
 let a=sub(f.xyz[1],f.xyz[0]),b=sub(f.xyz[2],f.xyz[0]),c=sub(f.uv[1],f.uv[0]),d=sub(f.uv[2],f.uv[0]),det=c[0]*d[1]-c[1]*d[0]
 let U=unit(mul(sub(mul(a,d[1]),mul(b,c[1])),1/det)),V=mul(unit(cross(f.n,U)),Math.sign(det))
 return [U,V,f.n]
}
function orient67(src,dst){
 let [X,Y,N]=axes67(src),[x,y,n]=axes67(dst)
 let v=cross(N,n),c=dot(N,n)
 if(c<-.99)return [1,0,0,1]
 let rot=q=>add(q,add(cross(v,q),mul(cross(v,cross(v,q)),1/(1+c))))
 let U=rot(X),V=rot(Y)
 return [dot(x,U),dot(x,V),dot(y,U),dot(y,V)]
}

function bake99(entry,old,far,a,texture,ss=2){
 const O=planes(old),F=planes(far),S=scene32(entry),T=scene32(old),K=a.size,G=new Map(groupFaces(old).map(v=>[v.first,v.arr]))
 const tags=['BaseColor','MaskMap','Normal'],near={},prior={},result={},stats={direct:0,backup:0,template:0,active:0,edge:0,unused:0,sourceRange:[1,0],parts:{}}
 let linear=Float64Array.from({length:256},(_,i)=>i<=10?i/(255*12.92):((i/255+.055)/1.055)**2.4)
 const encode=x=>x<=.0031308?x*3294.6:255*(1.055*Math.pow(x,1/2.4)-.055)
 for(let tag of tags){
    let c=tag==='MaskMap'?4:3,v=near[tag]=texture(tag,false,true),p=prior[tag]=texture(tag,false,false)
    assert(v.c===c&&p.c===c&&v.W===4096&&v.H===4096&&p.W===1024&&p.H===1024)
    let im=result[tag]=new Uint8Array(K*K*c)
    if(tag!=='BaseColor'){
        im.set(tag==='Normal'?[128,128,255]:[0,0,0,90])
        for(let k=c;k<im.length;k*=2)im.copyWithin(k,0,k)
    }
 }
 function deposit(img,uv,tar,index,gamma){
    let {c,W,H,colors}=img,x=uv[0]*W-.5,y=(1-uv[1])*H-.5,X=Math.floor(x),Y=Math.floor(y),u=x-X,v=y-Y,i0=(X+W)%W,i1=(X+1+W)%W,j0=(Y+H)%H*W,j1=(Y+1+H)%H*W
    let A=(i0+j0)*c,B=(i1+j0)*c,C=(i0+j1)*c,D=(i1+j1)*c
    for(let k=0;k<c;k++){
       let a=colors[A+k],b=colors[B+k],r=colors[C+k],s=colors[D+k]
       if(gamma){a=linear[a];b=linear[b];r=linear[r];s=linear[s]}
       tar[k+index]+=(1-v)*((1-u)*a+u*b)+v*((1-u)*r+u*s)
    }
 }
 function backup(g,f){
    let id=a.out[f.f].seed
    if(id!==undefined)return O[id]
    let p=g.part,n=p.startsWith('turret')?77:p.startsWith('post')?502:p.startsWith('dormer')?1970:({apron:0,tower:47,upperCrown:492,lantern:170,eastTower:97,porch:113,porchRoof:2402,eastStair:120,arcadeSouth:150,arcadeNorth:150,arcadeWest:150,steps:113,chimneys:97})[p]
    assert(G.has(n),'unknown material '+p)
    return G.get(n).slice().sort((a,b)=>dot(b.n,f.n)-dot(a.n,f.n))[0]
 }
 for(let g of a.charts){
    let {x,y,w,h}=g.pos,polys=g.f.map(f=>({f:F[f.f],P:F[f.f].uv.map(([u,v])=>[u*K,(1-v)*K]),fallback:backup(g,f)}))
    const n=g.n,dir=mul(n,-1),cache=new Map(),r=stats.parts[g.part]??=[0,0,0]
    let small=/^post|^turret|^steps|^lantern|^dormer/.test(g.part),reach=small?.21:g.part==='tower'?.48:.39,depth=small?.46:.57
    for(let y0=y;y0<y+h;y0++)for(let x0=x;x0<x+w;x0++){
       let center=nearest65([x0+.5,y0+.5],polys)
       if(center.d>a.border+.66){stats.unused++;continue}
       let ratio=center.d>.83?1:ss,den=ratio*ratio
       if(ratio===1)stats.edge++;else stats.active++
       let accum=[0,0,0,0,0,0,0],N=[0,0,0]
       for(let i=0;i<ratio;i++)for(let j=0;j<ratio;j++){
          let q=ratio===1?center:nearest65([x0+(i+.5)/ratio,y0+(j+.5)/ratio],polys)
          let f=q.q.f,p=rayBlend32(f.xyz,q.u,q.v)
          let origin=plus(p,n,reach),ray=S.intersect(origin,dir,reach+depth,face=>dot(face.n,n)>.52)
          let src,uv,im
          if(ray.i>=0){
             src=ray.f;uv=rayBlend32(src.uv,ray.u,ray.v);im=near
             stats.direct++;r[0]++
             stats.sourceRange[0]=Math.min(stats.sourceRange[0],ray.d-reach);stats.sourceRange[1]=Math.max(stats.sourceRange[1],ray.d-reach)
          }else{
             im=prior;let v=T.intersect(origin,dir,reach+depth,face=>dot(face.n,n)>.52)
             if(v.i>=0){src=v.f;uv=rayBlend32(src.uv,v.u,v.v);stats.backup++;r[1]++}
             else{src=q.q.fallback;uv=rayBlend32(src.uv,1/3,1/3);stats.template++;r[2]++}
          }
          deposit(im.BaseColor,uv,accum,0,true);deposit(im.MaskMap,uv,accum,3,false)
          let nn=[0,0,0];deposit(im.Normal,uv,nn,0,false)
          let code=1e6*f.f+(im===near?0:500000)+src.f
          if(!cache.has(code))cache.set(code,orient67(src,f))
          let e=cache.get(code),dx=nn[0]-128,dy=nn[1]-128
          N[0]+=e[0]*dx+e[1]*dy;N[1]+=e[2]*dx+e[3]*dy;N[2]+=nn[2]-128
       }
       let offset=y0*K+x0,norm=unit(N),col=v=>Math.max(0,Math.min(255,Math.round(v)))
       for(let k=0;k<3;k++){
         result.BaseColor[3*offset+k]=col(encode(accum[k]/den))
         result.Normal[3*offset+k]=col(128+norm[k]*127)
       }
       for(let k=0;k<4;k++)result.MaskMap[4*offset+k]=col(accum[k+3]/den)
    }
 }
 assert(stats.direct+stats.backup+stats.template===stats.active*ss*ss+stats.edge)
 return {stats,result}
}
function back99(m,angles){
 let F=planes(m),G=groupFaces(m),at=new Map,G1={},tot=0,back=0,grazing=0,missing=0,res=[]
 for(let g of G)for(let f of g.arr)at.set(f.f,g.first)
 for(let a of angles){
  let cam=camera34(a),all=screen52(m,cam),solid=screen52(m,cam,{front:true}),pixels=0,cnt=0,gone=0,delta=0
  for(let i=0;i<all.ids.length;i++){
    let id=all.ids[i]
    if(id<0)continue
    pixels++
    let f=F[id],d=dot(f.n,cam.view)
    if(d>=0||solid.depth[i]>all.depth[i]-.0002)continue
    if(d>-.05)grazing++
    cnt++
    let g=at.get(id),item=G1[g]??={group:g,pts:0,rect:bbox(G.find(v=>v.first===g)).map(x=>nd(x,4)),faces:{}}
    item.pts++
    item.faces[id]=(item.faces[id]||0)+1
    if(solid.ids[i]<0)gone++
    else delta=Math.max(delta,all.depth[i]-solid.depth[i])
  }
  tot+=pixels;back+=cnt;missing+=gone
  res.push([a.az,a.el,pixels,cnt,gone,+delta.toFixed(6)])
 }
 return {res,tot,back,grazing,missing,groups:Object.values(G1).sort((a,b)=>b.pts-a.pts).map(g=>[g.group,g.pts,g.rect,Object.entries(g.faces).sort((a,b)=>b[1]-a[1]).slice(0,5)])}
}
function angles99(){
 return [3,17,39,68].flatMap(el=>Array.from({length:12},(_,i)=>({az:i*30,el,w:110,origin:[0,0,25],W:636,H:435})))
}
function traces99(m){
 let B=scene32(m)
 let stats={seam:[],east:[],stairs:[],threshold:null,gable:null}
 function taps(n,k,point,dir,expect,limit,filter){
   let tests=n*k,miss=0,delta=0,wrong=0,low=1e9,high=-1e9,near=0,far=0
   for(let i=0;i<n;i++)for(let j=0;j<k;j++){
     let v=point((i+.263)/n,(j+.595)/k),r=B.intersect(v,dir,limit,filter)
     if(r.i<0){miss++;continue}
     let d=r.d-expect
     if(Math.abs(d)>.00004)wrong++
     if(d<-.00004)near++
     if(d>.00004)far++
     delta=Math.max(delta,Math.abs(d))
     low=Math.min(low,d);high=Math.max(high,d)
   }
   return {tests,miss,wrong,near,far,max:delta,low:low>1e8?null:low,high:high<-1e8?null:high}
 }
 for(let b of [1,-1])stats.seam.push(taps(37,91,(u,v)=>[-12.388+.046*u,(b===1?3.515:16.515)-b*.008,6.16+10.81*v],[0,b,0],.008,.021,f=>f.n[1]*b<-.99))
 stats.east.push(taps(55,21,(u,v)=>[9.073+5.17*u,-1.479,18.009+1.254*v],[0,-1,0],.006,.01,f=>f.n[1]>.99))
 for(let j=0;j<5;j++){
    let z=1.525-.30*j
    stats.stairs.push(taps(143,32,(u,v)=>[-.937-.1*j+u*(8.994+.2*j),-7.583-.4*j+v*(j?.396:.994),z+.016],[0,0,-1],.016,.044,f=>f.n[2]>.99))
 }
 stats.threshold=taps(133,38,(u,v)=>[1.7+u*3.6,-6.980+v*.392,1.541],[0,0,-1],.016,.04,f=>f.n[2]>.99)
 stats.gable=taps(55,34,(u,v)=>[-42.22+u*3.16,-15.925,17.38+1.52*v],[0,1,0],.44,.54,f=>f.n[1]<-.998)
 return stats
}
function hidden99(w,m,id){
 const C=scene32(m),sur=groupFaces(w),list=[]
 for(let g of sur)if(id.includes(g.first)){
    let X=g.arr.flatMap(f=>f.xyz.concat([rayBlend32(f.xyz,1/3,1/3)])),p=0,miss=0,touch=0,min=1e4,max=0,examples=[]
    for(let x of X)for(let n of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){
        p++;let r=C.intersect(x,n,110,f=>dot(f.n,n)>.15)
        if(r.i>=0&&r.d<.0002){touch++;r=C.intersect(x,n,110,f=>dot(f.n,n)>.15&&dot(f.n,sub(f.xyz[0],x))>.00021)}
        if(r.i<0||r.d<.0002){miss++;if(examples.length<2)examples.push([x,n,r.i])}
        else{min=Math.min(min,r.d);max=Math.max(max,r.d)}
    }
    list.push({i:g.first,p,miss,touch,min,max,examples,box:bbox(g)})
 }
 return list
}
function arc99(w,m,plan){
 let B=scene32(m),v={},points=0,max=0
 for(let g of planes(w)){
    let a=plan[g.f],cnt=v[a.tag]??={total:0,clear:0,oblique:0,area:0}
    let n=g.n,x=[-n[1],n[0],0];cnt.area+=g.area
    for(let i=0;i<8;i++)for(let j=0;i+j<8;j++){
       let p=rayBlend32(g.xyz,(i+.312)/8,(j+.416)/8)
       cnt.total++;points++
       let seen=false
       for(let [u,s] of [[0,0],[.84,.3],[-.84,.3],[.37,1.12],[-.37,1.12],[.35,-.72],[-.35,-.72]]){
          let d=unit(plus(plus(n,x,u),[0,0,1],s)),r=B.intersect(plus(p,n,.00005),d,.4,f=>dot(d,f.n)>.02)
          if(r.i<0){if(!s)cnt.clear++;seen=true;break}
       }
       if(seen)cnt.oblique++
    }
 }
 let all=Object.entries(v)
 return {points,clear:all.reduce((s,[k,q])=>s+q.clear,0),seen:all.reduce((s,[k,q])=>s+q.oblique,0),hiddenNormal:all.filter(([k,q])=>!q.clear),hiddenAny:all.filter(([k,q])=>!q.oblique)}
}
function firstFaces99(m){
 let v=back99(m,angles99()),{groups,...s}=v
 return {...s,affected:groups.length,firstGroups:groups.slice(0,8)}
}
function compare99(A,B,W,V,plan,design,t,W0REF){
 let before=windows67(A,W,false,t),after=windows67(B,V,true,t)
 let m=recheck67(design.out,B),w=recheck67(plan.out,V)
 let panes=hidden99(W0REF,B,plan.blocked),sight=arc99(V,B,plan.out)
 let contact=[compactContact67(A),compactContact67(B)],triangles=float94(B)
 let traces=[traces99(A),traces99(B)],v=traces[1]
 let exterior=[firstFaces99(A),firstFaces99(B)]
 assert(!contact[1].same_count&&!after.p.fails&&!after.p.near&&!after.p.far&&!after.any_orientation&&!after.glass_intersections&&Object.values(after.uv).every(q=>!q.zeros&&!q.small&&!q.inv&&!q.intersections),'wall or window contact')
 assert(panes.length===17&&panes.every(a=>!a.miss)&&sight.hiddenAny.length===0)
 let widths=stair106(B),farSupports=t===2?crown106(B,design):[]
 assert(exterior[1].missing===0&&exterior[1].back===0,'visible backface')
 assert(v.seam.concat(v.east,[v.threshold,v.gable]).every(q=>!q.miss&&!q.wrong),'threshold or wall')
 assert(v.stairs.every(q=>!q.wrong)&&(t===2||v.stairs.every(q=>!q.miss)),'tread heights')
 assert(widths.every(q=>!q.miss&&q.max<=(t===2?.050005:.00005)),'tread envelope')
 assert(!triangles.zero&&!triangles.uv,'float')
 return {m,w,after,before,panes,sight,contact,triangles,traces,exterior,widths,farSupports}
}
function baked90(n,old,far,uv,texture){
 let paint=bake99(n,old,far,uv,texture,2),report={}
 for(let [role,data]of Object.entries(paint.result)){
    let f=texture(role,true,false),src=texture(role)
    assert(f.W===1024&&f.H===1024&&f.colors.length===data.length)
    let max=0,total=0,drift=0
    for(let i=0;i<data.length;i++){
      let d=Math.abs(f.colors[i]-data[i]);if(d)drift++;total+=d
      max=Math.max(max,d)
    }
    assert(!drift,'projection drift '+role+' '+drift+' '+max)
    report[role]={size:f.W,channels:f.c,drift,max,total,source:src.W,sha:shaFile(data)}
 }
 return {charts:uv.charts.length,used:uv.used,border:uv.border,density:uv.density,report,stats:paint.stats}
}

function measure35(info,get,texture){
 let A=[0,1,2].map(t=>get(t)),B=[0,1,2].map(t=>get(t,'',true)),W=A.map((_,t)=>get(t,'_Win')),V=A.map((_,t)=>get(t,'_Win',true))
 let p=win98(W[0]),h=far98(A[2],A[1]),U=unwrap99(h,6.5,1024,6),details=[]
 for(let t=0;t<3;t++){
   // Each FBX keeps its own file metadata. Verify every coordinate, index and UV exactly.
   for(let a of ['p','t','q']){
     let v=V[t][a],w=V[0][a]
     assert(v.length===w.length&&v.every((x,j)=>x===w[j]),'glass relay '+a)
   }
   let d=t<2?fixNear99(A[t],t):U
   let q=compare99(A[t],B[t],W[t],V[t],p,d,t,W[0])
   details.push({t,...q,...(t<2?{repair:d.report,trims:d.cuts,half:d.adj}:{parts:h.parts})})
 }
 let atlas=baked90(B[0],A[2],B[2],U,texture)
 let config={origin:[0,0,25],w:110,W:386,H:272,rings:[4,17,37,57],locals:info.cameras.flat()}
 let views=views35(config,B[1],A[2],B[2],V[1],W[2],V[2])
 let near=views35(config,B[1],A[0],B[0],V[1],W[0],V[0])
 let grade=[[.321752,.64196],[.75,.195],[.149,.51],[.119,.923]].map((off,i)=>{
   let g=gridSpec(A,off)
   let volumes=[volume106(A[1],A[2],g),volume106(B[1],B[2],g)]
   return {g,volumes,previous:gridSurvey(A,g,!i),trial:gridSurvey(B,g,!i)}
 })
 let oldViews=views35({...config,locals:[]},A[1],A[2],A[0],W[1],W[2],W[0])
 return {windows:p.report,blocked:p.blocked,details,atlas,views,near,grade,oldViews}
}
function apron102(R){
 let K=R.map(p=>p.concat(0)),T=[]
 let area=0
 for(let i=0;i<K.length;i++)area+=cross(K[i],K[(i+1)%K.length])[2]
 assert(area>0,'floor')
 let face=(i,j,k)=>cross(sub(j,i),sub(k,i))[2]
 while(K.length>2){
   let b=-1,m=0
   for(let i=0;i<K.length;i++){
     let l=K.length,x=K[(i+l-1)%l],y=K[i],z=K[(i+1)%l],r=face(x,y,z)
     if(r<1e-6||K.some(v=>v!==x&&v!==y&&v!==z&&Math.min(face(x,y,v),face(y,z,v),face(z,x,v))>-.000001))continue
     let score=r/Math.hypot(...sub(x,z))**2
     if(score>m){b=i;m=score}
   }
   assert(b>=0,'non-simple apron')
   let v=[K[(b+K.length-1)%K.length],K[b],K[(b+1)%K.length]]
   area-=face(...v);T.push(v)
   K.splice(b,1)
 }
 assert(Math.abs(area)<.00001,'apron area')
 return T
}
function junction106(m,P){
 const F=planes(m).map((v,i)=>({...v,part:P.out[i].part})),S=regex=>scene32(surfaces15(F.filter(f=>regex.test(f.part))))
 let parts=[...new Set(F.map(f=>f.part))],data=[]
 let C=S(/^upperCrown$/),D=S(/^tower$/),H=S(/^shell(27|31|35|39|43)$|^porchRoof$/)
 function checks(f,base,top){
    let near=f.flatMap(h=>h.xyz),[l,r]=limits(near.flat())
    let at=near.filter(p=>p[2]-l[2]<.0002),centre=at.reduce((a,q)=>plus(a,q,1/at.length),[0,0,0])
    let q=base.intersect(plus(centre,[0,0,1],3),[0,0,-1],6,h=>h.n[2]>.05)
    let b=top?.intersect(plus(centre,[0,0,1],.1),[0,0,1],8,h=>h.n[2]<-.05)
    return {lo:l,hi:r,base:q.i<0?null:3-q.d,head:top?(b.i<0?null:r[2]-centre[2]-b.d-.1):null}
 }
 for(let k of parts.filter(k=>/^(post|turret|lantern|dormer)/.test(k))){
    let f=F.filter(q=>q.part===k)
    let j=checks(f,/^(post|turret)/.test(k)?D:H,k.startsWith('post')?C:null)
    data.push({k,...j})
 }
 for(let i=0;i<4;i++){
    let q=F.filter(z=>z.part==='chimneys').slice(i*10,(i+1)*10)
    data.push({k:'chimney'+i,...checks(q,H)})
 }
 return data
}
function stair106(m){
 const F=planes(m)
 return Array.from({length:5},(_,j)=>{
  let z=1.525-.3*j,low=-7.585-.4*j,hi=j?low+.4:-6.585
  let G=F.filter(f=>f.n[2]>.9999&&f.xyz.every(p=>Math.abs(p[2]-z)<.00005&&p[1]>=-9.3&&p[1]<-6.5&&p[0]>-2&&p[0]<9))
  let samples=511,miss=0,errors=[],over=0,absent=0,area=0
  for(let i=0;i<samples;i++){
    let y=low+(hi-low)*(i+.423)/samples,L=[]
    for(let f of G){
       let x=[]
       for(let h=0;h<3;h++){
          let a=f.xyz[h],b=f.xyz[(h+1)%3]
          if((a[1]<y)!==(b[1]<y))x.push(a[0]+(y-a[1])/(b[1]-a[1])*(b[0]-a[0]))
       }
       if(x.length===2)L.push(x.sort((a,b)=>a-b))
    }
    if(!L.length){miss++;continue}
    L.sort((a,b)=>a[0]-b[0])
    let x=L[0][0],X=L[0][1]
    for(let [a,b]of L.slice(1)){assert(a<=X+.00005,'broken tread');X=Math.max(X,b)}
    for(let d of [-.94-.1*j-x,X-(8.06+.1*j)]){
       if(d>.00005)over++
       if(d<-.00005)absent++
       errors.push(Math.abs(d));area+=Math.abs(d)*(hi-low)/samples
    }
  }
  return {j,z,samples,miss,over,absent,difference_m2:area,max:Math.max(...errors)}
 })
}
function crown106(m,u){
 let q=planes(m),body=h=>surfaces15(q.filter(f=>h.test(u.out[f.f].part)))
 let crown=body(/^upperCrown$/),shaft=body(/^tower$/)
 let data=junction106(m,u)
 for(let r of data){
    let g=body(new RegExp('^'+r.k+'$'))
    if(r.k.startsWith('post')){
       r.topSegments=segments52(crown,g).length
       r.baseSegments=segments52(shaft,g).length
       assert(r.topSegments>0&&r.baseSegments>0,'no column contact '+r.k)
    }
    if(r.k.startsWith('turret')){
       r.baseSegments=segments52(shaft,g).length
       assert(r.baseSegments>0,'turret base')
    }
    assert(r.base!==null&&r.base>.001,'no support '+r.k)
 }
 return data
}
function volume106(a,b,g){
 let A=topAndBottom(a,g),B=topAndBottom(b,g),tests=0,high=0,low=0,total=0,excess=0,under=0
 for(let i=0;i<A.u.length;i++)if(Math.min(A.u[i],B.u[i])>2){
   tests++;let d=B.u[i]-A.u[i]
   total+=Math.abs(d)
   if(d>0)excess+=d;else under-=d
   if(d>1)high++;if(d< -1)low++
 }
 return {tests,high,low,delta_m3:total*g.step**2,excess_m3:excess*g.step**2,under_m3:under*g.step**2,average_m:total/tests}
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
