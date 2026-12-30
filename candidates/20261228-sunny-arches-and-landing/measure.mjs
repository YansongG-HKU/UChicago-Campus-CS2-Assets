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
function sunnyLayers(t,m,second){
 let old=planes(m),faces=old.map(f=>face33(m,f)),src=planes(second)
 for(let i of [378,399]){
    let fs=old.slice(i,i+21),poly=chart8(fs)
    assert(poly.length===23)
    let r=tri8(poly,fs[0].n,Math.sign(ar(fs[0].uv)),'side'+i)
    assert(r&&r.out.length===21)
    faces.splice(i,21,...r.out)
 }
 if(t<2){
   for(let f of faces.slice(504))f.xyz=f.xyz.map(([x,y,z])=>[x-1,y,z])
   return faces
 }
 assert(faces.length===557)
 faces.length=462
 for(let f of src.slice(504)){
    faces.push({xyz:f.xyz.map(([x,y,z])=>[x-1,24.52,z]),uv:f.uv,section:'north-wing'})
 }
 for(let i of [420,441]){
    let section='arch'+i,rect=src[i+1]
    const [a,b,c]=rect.xyz,[s,j,k]=rect.uv
    let [lo,hi]=[b[0],a[0]],base=b[2],crown=c[2]
    assert(Math.abs(hi-lo-2.8)<.0001&&Math.abs(crown-base-4.5)<.0001)
    let uv=(x,z)=>[j[0]+(s[0]-j[0])*(x-lo)/(hi-lo),j[1]+(k[1]-j[1])*(z-base)/(crown-base)]
    for(let f of src.slice(i,i+21)){
      if(f.f===i+1||f.f===i+19)continue
      assert(f.xyz.every(p=>p[2]>=crown-.00001))
      faces.push({xyz:f.xyz.map(([x,y,z])=>[x,19.52,z]),uv:f.uv,section})
    }
    for(let [z0,z1,y]of [[base,7.45,19.52],[7.45,8.30,19.82],[8.30,crown,19.52]]){
       let q=[[hi,y,z0],[lo,y,z0],[lo,y,z1],[hi,y,z1]]
       for(let a of [[0,1,2],[2,3,0]]){
         let xyz=a.map(j=>q[j])
         faces.push({xyz,uv:xyz.map(([x,y,z])=>uv(x,z)),section})
       }
    }
 }
 return faces
}
function facade8(m){
 const f=planes(m)
 const groups=[
   [2,0,0,256,128],[4,256,0,256,128],
   [1,0,128,170,128],[3,170,128,170,128],[114,340,128,88,128],
   [40,428,128,84,60],[38,428,188,84,68],
   [37,256,256,256,84],[75,256,340,128,80],
   [74,384,340,64,80],[76,448,340,64,80],
   ...Array.from({length:8},(_,i)=>[148+i,256+25*i,420,25,92])
 ]
 return groups.map(([id,X,Y,A,B])=>{
   const partner=id+(id<148?165:173),pair=[id,partner],a=f[id],b=f[partner]
   assert(dot(a.n,b.n)>.99999&&Math.abs(a.w-b.w)<.0001,'face pair')
   let view=unit([a.n[0],a.n[1],0]),x=[-view[1],view[0],0],y=[0,0,1]
   let c=[...a.xyz,...b.xyz],origin=[0,1,2].map(k=>c.reduce((u,p)=>u+p[k],0)/6)
   let u=c.map(p=>dot(sub(p,origin),x)),v=c.map(p=>p[2]-origin[2]),w=Math.max(...u)-Math.min(...u),h=Math.max(...v)-Math.min(...v)
   assert(Math.abs(Math.min(...u)+Math.max(...u))<.00004&&Math.abs(Math.min(...v)+Math.max(...v))<.00004)
   let pad=4,W=A-2*pad,H=B-2*pad
   let uv=p=>[(X+pad+W*(.5+dot(sub(p,origin),x)/w))/512,1-(Y+pad+H*(.5-(p[2]-origin[2])/h))/512]
   return {pair,X,Y,A,B,pad,W,H,origin,x,y,view,w,h,uv}
 })
}
// Create a continuous five-band return in place of four intersecting box strips.
function cap8(q,faces){
 let [x,y,z,a,b,d]=q,cor=(offset,level)=>[[x-offset,y-offset,level],[a+offset,y-offset,level],[a+offset,b+offset,level],[x-offset,b+offset,level]]
 let rings=[cor(0,z-.09),cor(0,d-.09),cor(.18,d+.09),cor(-.3,d+.09),cor(-.3,z+.06)]
 let section='rim'+faces.length
 for(let j=0;j<4;j++)for(let k=0;k<4;k++){
   let r=rings[j],s=rings[j+1],l=(k+1)%4,p=[r[k],r[l],s[l],s[k]]
   let u=Math.min(.49,.018*Math.hypot(...sub(r[k],r[l]))),v=Math.max(.008,.022*Math.hypot(...sub(r[k],s[k])))
   let atlas=[[.004,.243],[.004+u,.243],[.004+u,.243+v],[.004,.243+v]]
   for(let t of [[0,1,2],[2,3,0]])faces.push({xyz:t.map(i=>p[i]),uv:t.map(i=>atlas[i]),section})
 }
 for(let j of [4]){
     let p=rings[j],coords=[[465/512,65/512],[503/512,65/512],[503/512,80/512],[465/512,80/512]]
     for(let t of [[0,1,2],[2,3,0]])faces.push({xyz:t.map(i=>p[i]),uv:t.map(i=>coords[i]),section})
 }
}
function sunnyShell(m,mid){
 let faces=[],old=planes(m),charts=facade8(m),removed=[],deck=[]
 let rim=[[12,-9.5,-15.5,14.69,11.5,19.5,15.51],[48,-9.5,-24.5,6.89,11.5,-15.5,7.71],[84,-9.5,19.5,7.39,1.5,24.5,8.21],[122,-11.5,-15.5,18.89,-6.5,-5.5,19.71]]
 for(let f of old){
   let i=f.f,base=i>=165&&i<311?i-165:i
   let isRim=rim.some(([s])=>base>=s-6&&base<s+24)
   if(i>=334||isRim||[5,39,41,73,77,110,115,146,147].includes(base)||(i>=311&&i<=320)){removed.push(i);continue}
   let panel=charts.find(g=>g.pair.includes(i)),r=face33(m,f)
   if(panel){
      r.uv=f.xyz.map(panel.uv);delete r.orig
   }else if(f.uv.every(([u,v])=>u>.5&&v<.5)){
      r.uv=f.uv.map(([x,y])=>[(465+76*(x-.5))/512,(10+120*y)/512]);deck.push(i);delete r.orig
   }else assert(f.uv.every(([u,v])=>u<.5&&v<.5),'outside free region '+i)
   r.xyz=r.xyz.map(p=>p.map((x,j)=>j>0&&Math.abs(x-Math.round(x*100)/100)<.000027?Math.round(x*100)/100:x))
   faces.push(r)
 }
 let first=faces.length
 for(let [s,...q]of rim)cap8(q,faces)
 let entrance=front10(faces,old)
 let piers=faces.length,cloud={}
 let groups=groupFaces(mid)
 function source(i){
   let g=groups.find(z=>z.arr[0].f===i)
   assert(g&&g.arr.length>=12,'missing component '+i)
   let b=limits(g.arr.flatMap(f=>f.xyz.flat())).map(q=>nd(q,4))
   cloud[i]=b;return b
 }
 function quad(P,U,k){
   for(let t of [[0,1,2],[2,3,0]])faces.push({xyz:t.map(j=>P[j]),uv:t.map(j=>U[j]),section:k})
 }
 for(let i of [1378,1472,1566,1660,1754,1848,1942,2036,2130,2224]){
    let [[x,y,z],[a,b,d]]=source(i)
    assert(Math.abs(d-13.4)<.0002&&Math.abs(z)<.0001)
    let X=x>0
    if(X)x=11.5;else a=-9.5
    const low=[[x,y,0],[a,y,0],[a,b,0],[x,b,0]],high=low.map(([x,y])=>[x,y,d])
    for(let j=0;j<4;j++){
       if(j===(X?3:1))continue
       let k=(j+1)%4
       quad([low[j],low[k],high[k],high[j]],[[.111,.013],[.131,.013],[.131,.485],[.111,.485]],'pier'+i)
    }
    let u=[[.012,.081],[.031,.081],[.031,.10],[.012,.10]]
    quad(high,u,'pier'+i);quad(low.slice().reverse(),u,'pier'+i)
 }
 let detail=faces.length,order=[507,820,898,976,1054,1132,1210,1288,1366,1460,1554,1648,1742,1836,1930,2024,2118,2212,2306,2384,2462,2540,2618,2696,2712,2728,2744,2760,2776,2792]
 for(let [j,i]of order.entries()){
   for(let a=0;a<2;a++){
     let [lo,hi]=source(i+6*a),k=(j===0||j===1||j===2||j>=8&&j<20)?0:1
     let sign=Math.sign(lo[k]),p=k===0?1:0,dir=(k===0?sign:-sign)
     let anchor=Math.round(2*((lo[k]+hi[k])*.5-sign*.21))*.5
     assert(Math.abs(Math.abs(anchor)-Math.abs(lo[k]+hi[k])*.5+.22)<.1)
     // Both projected strips retain the source width and height. They are surface details, not load-bearing elements.
     let d=(lo[k]+hi[k])*.5+sign*(a?.009:-.009),u=dir>0?lo[p]:hi[p],v=dir>0?hi[p]:lo[p],z=lo[2],h=hi[2]
     if(j===20||j===21)z=Math.max(z,8.30)
     let xyz=(s,l)=>k?[s,d,l]:[d,s,l]
     let id=2*j+a,X=462+5*(id%9),Y=6+7*Math.floor(id/9)
     let U=[[X,Y],[X+3,Y],[X+3,Y+5],[X,Y+5]].map(c=>c.map(x=>x/512))
     quad([xyz(u,z),xyz(v,z),xyz(v,h),xyz(u,h)],U,'bar'+id)
   }
 }
 return {faces,first,deck,removed,piers,detail,cloud,entrance}
}
function north8(p){return p[1]>24.53&&p[2]>.80&&p[2]<6.6}
function shift8(m){
 let d=val(m.g,'Vertices').slice(),x=m.axis.p[0],count=0
 for(let i=0;i<m.p.length/3;i++)if(north8(idx3(m.p,i))){d[i*3+x]-=m.axis.sign[0];count++}
 let step=0;for(let i=0;i<m.p.length/3;i++)if(stair10(idx3(m.p,i))){d[i*3+x]=-11.5*m.axis.sign[0];step++}
 assert(count>190&&step===4,'tread '+step)
 return d
}
function validate8(old,b,t){
 let shifted_step=0,marked=0,moved=0,bounds=[],rail=[],peak=0
 for(let v=0;v<old.p.length/3;v++){
    let p=idx3(old.p,v),a=north8(p),q=idx3(b.p,v)
    if(stair10(p))shifted_step++;if(a){moved++;bounds.push(q)}
    peak=Math.max(peak,Math.hypot(...sub(q,[stair10(p)?-11.5:p[0]-(a?1:0),p[1],p[2]])))
 }
 for(let f of planes(old)){
   let n=f.xyz.filter(north8).length
   assert(n===0||n===3)
   if(n)marked++
 }
 assert(peak<.000002&&marked===[804,204][t])
 for(let k of ['PolygonVertexIndex','Edges','LayerElementNormal/Normals','LayerElementNormal/NormalsIndex','LayerElementUV/UV','LayerElementUV/UVIndex','LayerElementTangent/Tangents','LayerElementBinormal/Binormals']){
   let a=val(old.g,k),z=val(b.g,k)
   if(!a){assert(!z);continue}
   assert(a.length===z.length&&a.every((v,i)=>v===z[i]),'non-position array '+k)
 }
 return {shifted_step,moved,marked,box:limits(bounds.flat()),peak}
}
function front10(faces,base){
 function panel(p,uv,k,ids=[[0,1,2],[2,3,0]]){
   for(let t of ids)faces.push({xyz:t.map(i=>p[i]),uv:t.map(i=>uv[i]),section:k})
 }
 // Replace only the exposed strip of the octagonal soffit. Counter-clockwise seen from below.
 let ring=base.slice(148,156).map(f=>f.xyz[0]).map(([x,y])=>[x,y,18.8])
 let row=[]
 for(let j=0;j<8;j++){
    let s=ring[j],t=ring[(j+1)%8]
    if(s[1]>=-5.5)row.push(s)
    if((s[1]<-5.5)!==(t[1]<-5.5))row.push(plus(s,sub(t,s),(-5.5-s[1])/(t[1]-s[1])))
 }
 assert(row.length===5)
 if(cross(sub(row[1],row[0]),sub(row[2],row[0]))[2]>0)row.reverse()
 panel(row,row.map(([x,y])=>[.25+(x+9)*.04,.35-(y+5.5)*.04]),'lantern',[[0,1,2],[0,2,3],[0,3,4]])
 let supports=faces.length
 for(let i=0;i<2;i++){
   let y=i?-6.125:-15.725,b=y+.85,lo=[[ -12.05,y,0],[-11.35,y,0],[-11.35,b,0],[-12.05,b,0]]
   let hi=lo.map(([x,y])=>[x,y,19]),k='tower'+i
   for(let r=0;r<4;r++){
     let p=(r+1)%4
     panel([lo[r],lo[p],hi[p],hi[r]],[[.138,.01],[.156,.01],[.156,.49],[.138,.49]],k)
   }
   let U=[[.12,.12],[.15,.12],[.15,.16],[.12,.16]]
   panel(hi,U,k)
   function floor(x,y,a,b){
      let P=[[x,y,0],[x,b,0],[a,b,0],[a,y,0]]
      panel(P,U,k)
   }
   floor(-12.05,y,-11.50,b)
   floor(-11.50,i?-5.5:y,-11.35,i?b:-15.5)
 }
 let start=faces.length
 let section=[[-13.05,0],[-12.15,0],[-12.15,.1],[-11.85,.1],[-11.85,.2],[-11.5,.2],[-11.5,.4],[-12.45,.4],[-12.45,.3],[-12.75,.3],[-12.75,.2],[-13.05,.2]]
 let p=section.map(([x,z])=>[x,-12.95,z]),q=section.map(([x,z])=>[x,-8.05,z])
 let ends=p.map(([x,y,z])=>[.08+.113*(x+13.05),.21+.113*z])
 let T=tri8(p.map((a,j)=>({p:a,uv:ends[j]})),[0,-1,0],1)
 assert(T&&T.out.length===10)
 panel(p,ends,'steps',T.topology)
 panel(q,ends,'steps',T.topology.map(([x,y,z])=>[x,z,y]))
 for(let j=0;j<p.length;j++){
    let i=(j+1)%p.length,t=p[j],v=p[i]
    let scale=.02+.033*Math.hypot(...sub(t,v))
    panel([p[j],q[j],q[i],p[i]],[[.102,.02],[.102,.42],[.102+scale,.42],[.102+scale,.02]],'steps')
 }
 return {start,supports}
}
function stair10(p){
 return Math.abs(p[0]+11.55)<.00002&&Math.abs(Math.abs(p[1]+10.50)-2.45)<.00003&&(Math.abs(p[2]-.4)<.00002||Math.abs(p[2]-.2)<.00002)
}
function sampleSurface8(source,g,S){
 let W=S*g.W,H=S*g.H,cam={...g,W,H},max=g.pair[0]>=148?.42:.36
 const prox=f=>f.xyz.every(t=>dot(sub(t,g.origin),g.view)<max&&dot(sub(t,g.origin),g.view)>-.06)
 let a=screen52(source,cam,{uv:true,front:true,keep:prox,off:[.5,.5]})
 let missed=0,back=0,front=0,shallow=0
 for(let [i,v]of a.ids.entries()){if(v<0)missed++;else if(a.depth[i]<-.001)back++;else if(a.depth[i]>.1)front++;else shallow++}
 return {a,proof:{wall:g.pair[0],missed,back,front,shallow,area:g.w*g.h,stations:W*H}}
}
function bake8(m,b,texture,S=3){
 const tags=['BaseColor','MaskMap','Normal','Emissive','ControlMask']
 let source={},maps={},out={},info=[],F=planes(m)
 for(let k of tags){
    let a=source[k]=texture(k,false,true),g=maps[k]=texture(k)
    assert(a.W===2048&&g.W===512&&a.H===2048&&g.H===512&&a.c===g.c,k)
    out[k]=g.colors.slice()
 }
 let base=source.BaseColor,mask=source.MaskMap,nmap=source.Normal,light=source.Emissive,ctrl=source.ControlMask
 assert(base.c===3&&mask.c===4&&nmap.c===3&&light.c===3&&ctrl.c===4)
 let color=out.BaseColor,smooth=out.MaskMap,nrm=out.Normal,lamp=out.Emissive,control=out.ControlMask
 let used=new Uint8Array(262144),tri=[]
 const sq=x=>x*x,clamp=x=>Math.round(Math.min(255,Math.max(0,x)))
 const rule=(i,f,g)=>{
    let e=sub(f.xyz[1],f.xyz[0]),d=sub(f.xyz[2],f.xyz[0]),a=sub(f.uv[1],f.uv[0]),b=sub(f.uv[2],f.uv[0])
    let T=unit(mul(sub(mul(e,b[1]),mul(d,a[1])),1/ar(f.uv))),B=mul(cross(f.n,T),ar(f.uv)>0?1:-1)
    return [...[g.x,g.y,g.view].flatMap(h=>[dot(h,T),dot(h,B),dot(h,f.n)])]
 }
 for(let g of facade8(b)){
    let {a,proof}=sampleSurface8(m,g,S),D=S*S
    assert(proof.missed===0,'no projection for wall '+proof.wall)
    info.push(proof);tri.length=0
    for(let j=0;j<g.H;j++)for(let i=0;i<g.W;i++){
       let dest=(j+g.Y+g.pad)*512+i+g.X+g.pad
       let c0=0,c1=0,c2=0,t0=0,t1=0,t2=0,t3=0,n0=0,n1=0,n2=0,lc=0
       for(let yy=0;yy<S;yy++)for(let xx=0;xx<S;xx++){
          let k=(g.H*S-1-j*S-yy)*a.W+i*S+xx,u=a.U[k],v=a.V[k],id=a.ids[k],r=tri[id]??(tri[id]=rule(id,F[id],g))
          c0+=sq(sample52(base,u,v,0));c1+=sq(sample52(base,u,v,1));c2+=sq(sample52(base,u,v,2))
          t0+=sample52(mask,u,v,0);t1+=sample52(mask,u,v,1);t2+=sample52(mask,u,v,2);t3+=sample52(mask,u,v,3)
          let x=sample52(nmap,u,v,0)-128,y=sample52(nmap,u,v,1)-128,z=sample52(nmap,u,v,2)-128
          n0+=x*r[0]+y*r[1]+z*r[2];n1+=x*r[3]+y*r[4]+z*r[5];n2+=x*r[6]+y*r[7]+z*r[8]
          let ix=Math.min(2047,Math.max(0,Math.floor(u*2048))),iy=Math.min(2047,Math.max(0,Math.floor((1-v)*2048))),o=2048*iy+ix
          let code=light.colors[3*o]+256*light.colors[3*o+1]+65536*light.colors[3*o+2]
          assert(code===0||code===257,'unexpected emissive index')
          if(code)lc++
          for(let j=0;j<4;j++)assert(ctrl.colors[4*o+j]===0,'control')
       }
       let p=dest*3,q=dest*4
       color[p]=clamp(Math.sqrt(c0/D));color[p+1]=clamp(Math.sqrt(c1/D));color[p+2]=clamp(Math.sqrt(c2/D))
       smooth[q]=clamp(t0/D);smooth[q+1]=clamp(t1/D);smooth[q+2]=clamp(t2/D);smooth[q+3]=clamp(t3/D)
       let length=Math.hypot(n0,n1,n2)
       assert(length>0&&n2>0)
       nrm[p]=clamp(128+127*n0/length);nrm[p+1]=clamp(128+127*n1/length);nrm[p+2]=clamp(128+127*n2/length)
       lamp[p]=lamp[p+1]=lc>D/2?1:0;lamp[p+2]=0
    }
    for(let y=0;y<g.B;y++)for(let x=0;x<g.A;x++){
       let k=(g.Y+y)*512+g.X+x
       assert(!used[k]);used[k]=1
       let xx=Math.max(g.pad,Math.min(g.A-1-g.pad,x)),yy=Math.max(g.pad,Math.min(g.B-1-g.pad,y))
       if(xx===x&&yy===y)continue
       let src=(g.Y+yy)*512+g.X+xx
       for(let t of tags){
          let q=out[t],c=maps[t].c
          for(let z=0;z<c;z++)q[k*c+z]=q[src*c+z]
       }
    }
 }
 return {out,info,used}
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
function step10(ms){
 let rows=[],samples=[]
 for(let m of ms){
   let G=planes(m),stair=G.filter(f=>f.xyz.every(([x,y,z])=>x<=-11.49995&&x>=-13.0501&&z<.4001&&Math.abs(Math.abs(y+10.5)-2.45)<.00008))
   if(!stair.length){rows.push({model:m.f,faces:0,n:24955,missing:24955});continue}
   let s=scene32({faces:stair}),a=[],last=[0,0],n=0,gap=0,missing=0,offset=0,wrong=0
   for(let i=0;i<155;i++)for(let j=0;j<161;j++){
      let x=-13.05+(i+.39)*.01,y=-12.95+(j+.31)*4.9/161
      let hi=s.intersect([x,y,.48],[0,0,-1],.5),lo=s.intersect([x,y,-.1],[0,0,1],.6)
      n++
      if(hi.i<0||lo.i<0){missing++;continue}
      let delta=Math.max(Math.abs(.48-hi.d-(x< -12.75?.2:x< -12.45?.3:.4)),Math.abs(lo.d-.1-(x< -12.15?0:x< -11.85?.1:.2)))
      if(delta>.00005)wrong++
      offset=Math.max(offset,delta)
   }
   let scene=scene32(m),clear=[],solid=[]
   for(let j=0;j<491;j++){
     let y=-12.95+(j+.272)*4.9/491
     for(let k=0;k<7;k++){
        let p=[-11.525,y,.2+(k+.25)*.2/7]
        let t=scene.intersect(p,[1,0,0],.4,f=>f.xyz.every(q=>Math.abs(q[0]+11.5)<.00002))
        if(t.i<0){gap++;continue}
        let hits=[]
        s.intersect(plus(p,[1,0,0],.125),[-1,0,0],.4,(f,u,v,d)=>{hits.push(d);return false})
        if(hits.length===0){gap++;continue}
        clear.push(Math.abs(Math.min(...hits)-(.125-t.d)))
     }
   }
   rows.push({model:m.f,faces:stair.length,n,missing,offset,wrong,missing_wall:gap,end_separation:quant(clear,[0,.5,1],7),end_tested:clear.length})
 }
 return rows
}
function corner10(ms){
 return [0,1].map(i=>{
   let a=i?-6.125:-15.725
   return ms.map(m=>{
     let s=scene32(m),at=0,gap=0,bottom=[],top=[]
     for(let k=0;k<59;k++)for(let j=0;j<73;j++){
       let x=-12.05+(k+.37)*.55/59,y=a+(j+.212)*.85/73
       let low=s.intersect([x,y,-.05],[0,0,1],.125)
       let cap=s.intersect([x,y,19.07],[0,0,-1],.14)
       at++;if(low.i<0)gap++;else bottom.push(low.d-.05)
       if(cap.i>=0)top.push(19.07-cap.d)
     }
     return {at,gap,low:bottom.length?quant(bottom,[0,.5,1],6):[],cap:top.length?quant(top,[0,.5,1],6):[],cap_hits:top.length}
   })
 })
}
function measure35(info,get,texture){
 let A=[],B=[],U=[],V=[]
 for(let t of [0,1,2]){
    A.push(get(t));B.push(get(t,'',true));U.push(get(t,'_Win'));V.push(get(t,'_Win',true))
 }
 let b=B[2],w=V[2],m=B[1]
 let y=sunnyShell(A[2],m)
 let repeat=[compare9(b,y.faces),...V.map((q,j)=>compare9(q,sunnyLayers(j,U[j],U[1])))]
 let shift=[0,1].map(t=>validate8(A[t],B[t],t))
 let {out,info:projection}=bake8(m,A[2],texture),changes={}
 for(let k of Object.keys(out)){
    let s=texture(k),t=texture(k,true),changed=0
    assert(s.c===t.c&&s.W===t.W&&s.H===t.H)
    for(let j=0;j<t.colors.length;j++){
       if(t.colors[j]!==s.colors[j])changed++
       assert(out[k][j]===t.colors[j],'projection '+k)
    }
    changes[k]=changed
 }
 const color=textureDiff9(m,A[2],b,texture)
 let contact=[A[2],b,U[2],w].map(z=>{let q=allContact(z);delete q.examples;return q})
 let cap=newTopology39(b,y.first).components.slice(0,4)
 assert(cap.every(q=>q.relative_signed_sum_m3>0&&q.triangles===34)&&!contact[1].same_count&&!contact[3].same_count)
 let entrance=step10([...A,...B]),corner=corner10([m,A[2],b])
 let stair_shell=newTopology39(b,y.entrance.start).components[0]
 assert(stair_shell.triangles===44&&Math.abs(stair_shell.relative_signed_sum_m3-2.107)<.00001)
 assert(entrance.slice(3).every(a=>a.faces===44&&!a.missing&&!a.wrong&&!a.missing_wall&&a.end_separation[2]<.00002))
 assert(corner.every(row=>row[2].gap===0&&row[2].cap_hits===row[2].at))
 let windows=[U,V].map(a=>a.map(aq72))
 let support=[A,B].map((s,j)=>s.map((q,t)=>paneCheck9(q,[U,V][j][t],9,j===0)))
 let connections=[U,V].map(s=>[[0,1],[0,2],[1,2],[2,0],[2,1]].map(([i,j])=>[i,j,links9(s[i],s[j],8)]))
 let piers=checkPiers9(m,A[2],b,y),bars=supportBars9(b,w,y.detail)
 let grid=gridSpec([A[0],m,b]),elevations=[grid,{...grid,off:[.741204,.2356]}].map(g=>({g,prior:gridSurvey(A,g,true),trial:gridSurvey(B,g,true)}))
 let sections=contourStats([m,A[2],b],grid,[[0,1],[0,2]],[.0786,1.1011,5.75,7.4021,8.268,10.052,13.251,14.579,15.487,19.763,21.05])
 let views=view9({origin:[0,0,10],w:65,W:512,H:408,rings:[4,15,32,60],locals:info.cameras.flat().filter(c=>!c.bare)},A,B,U,V)
 let s=support[1][2];assert(s.fails===0&&s.far===0&&s.near===0&&s.buried===0)
 assert(windows[1].every(r=>[r.raw,r.half].every(t=>!t.small&&!t.inv&&!t.intersections)))
 assert(connections[1].every(([i,j,g])=>!g.missed&&!g.mismatch))
 assert(!bars.misses&&!bars.noGlass&&piers.every(c=>!c.missing&&!c.cap[2].miss&&!c.ground[2].miss))
 let D=planes(A[2]).slice(334)
 return {repeat,shift,entrance,corner,stair_shell,construction:{removed:y.removed,portal:y.entrance,first:y.first,piers:y.piers,detail:y.detail,source_groups:y.cloud,retired_slivers:D.length,retired_m2:D.reduce((q,f)=>q+f.area,0)},projection,changes,color,cap,contact,windows,support,connections,piers,bars,sections,elevations,views}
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
