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
    let m=get(l,'',trial),win=null,base=texture('BaseColor',trial,l!==2)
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
function cobbCloud122(groups,ids){
 let unique=new Map
 for(let i of ids){
   let g=groups.get(i)
   assert(g,'ornament '+i)
   for(let f of g.arr)for(let p of f.xyz)unique.set(p.join(','),p)
 }
 return [...unique.values()]
}
// Convex support cage using original vertices only. Merge coplanar support
// polygons before triangulation so opposite scans cannot double a facet.
function cobbHull122(P){
 let groups=new Map,tri=[]
 for(let i=0;i<P.length;i++)for(let j=i+1;j<P.length;j++)for(let k=j+1;k<P.length;k++){
    let v=cross(sub(P[j],P[i]),sub(P[k],P[i])),L=Math.hypot(...v)
    if(L<1e-7)continue
    let n=mul(v,1/L),d=P.map(p=>dot(n,sub(p,P[i]))),a=Math.min(...d),b=Math.max(...d)
    if(a<-.000003&&b>.000003)continue
    if(b>.000003)n=mul(n,-1)
    let id=d.flatMap((x,g)=>Math.abs(x)<.0000031?[g]:[]),key=id.join('/')
    groups.set(key,{id,n})
 }
 let sides=[]
 for(let {id,n} of groups.values()){
    let q=unit(sub(P[id[1]],P[id[0]])),r=unit(cross(n,q)),c=mul(id.reduce((s,i)=>add(s,P[i]),[0,0,0]),1/id.length)
    let rot=i=>Math.atan2(dot(r,sub(P[i],c)),dot(q,sub(P[i],c)))
    id.sort((a,b)=>rot(a)-rot(b))
    sides.push({c,n})
    for(let j=2;j<id.length;j++){
       let a=id[0],b=id[j-1],k=id[j]
       if(dot(cross(sub(P[b],P[a]),sub(P[k],P[a])),n)<1.e-9)continue
       tri.push([a,b,k])
    }
 }
 let edges=new Map
 for(let f of tri)for(let i=0;i<3;i++){
    let a=f[i],b=f[(i+1)%3],k=Math.min(a,b)*P.length+Math.max(a,b)
    edges.set(k,(edges.get(k)||0)+(a<b?1:100))
 }
 let closed=[...edges.values()].every(n=>n===101)
 return {P,sides,tri,closed}
}
function cobbReduce122(V,count,force=[]){
 let ids=Array.from({length:V.length},(_,i)=>i)
 function far(score){
    let a=ids[0],r=-Infinity
    for(let j of ids){
       let s=score(V[j],j)
       if(s>r){a=j;r=s}
    }
    return a
 }
 let m=0,A,B
 for(let p of V)for(let q of V)if(Math.hypot(...sub(p,q))>m){
   m=Math.hypot(...sub(p,q));A=p;B=q
 }
 let C=V[far(p=>Math.hypot(...cross(sub(B,A),sub(p,A))))],n=unit(cross(sub(B,A),sub(C,A))),D=V[far(p=>Math.abs(dot(n,sub(p,A))))]
 let P=[...new Set([A,B,C,D,...force.map(i=>V[i])])]
 assert(P.length<=count,'anchors')
 let H=cobbHull122(P),worst
 while(true){
    let index=far(p=>Math.max(...H.sides.map(q=>dot(q.n,sub(p,q.c)))))
    worst=Math.max(...H.sides.map(q=>dot(q.n,sub(V[index],q.c))))
    if(P.length===count||worst<=.00001)break
    P.push(V[index])
    H=cobbHull122(P)
 }
 assert(H.closed,'nonmanifold support '+P.length+' '+H.tri.length)
 return {...H,worst}
}
function cobbAxis122(a,b){
 // Convex separating axes for all face normals and nonparallel edge pairs.
 let dirs=[...a.sides,...b.sides].map(q=>q.n)
 const edges=H=>H.tri.flatMap(f=>f.flatMap((x,j)=>x<f[(j+1)%3]?[sub(H.P[x],H.P[f[(j+1)%3]])]:[]))
 let e=edges(a),f=edges(b)
 for(let x of e)for(let y of f){
    let r=cross(x,y)
    if(Math.hypot(...r)>1e-7)dirs.push(unit(r))
 }
 let d=Infinity
 for(let n of dirs){
    let L=a.P.map(p=>dot(n,p)),R=b.P.map(p=>dot(n,p))
    d=Math.min(d,Math.max(...L)-Math.min(...R),Math.max(...R)-Math.min(...L))
    if(d<-.0001)return d
 }
 return d
}
function cobbFigure122(m,b,count=[11,10,4,4,6,6,8,8]){
 let groups=new Map(groupFaces(m).map(g=>[g.first,g])),shift=b?271:0
 const pieces=[[2280,2304,2328,2534],[2352,2376,2384],[2392],[2463],[2399,2407,2431],[2470,2478,2502],[2455],[2526]]
 const clouds=pieces.map((P,i)=>cobbCloud122(groups,P.map(q=>q+shift)))
 let H=clouds.map((V,i)=>{
   let force=V.flatMap(([x,y,z],j)=>{
      if(!i&&(Math.abs(z-10.257)<.0001||Math.abs(z-10.504)<.0001&&Math.abs(Math.abs(y-(b?2.08:-2.08))-.1645)<.0001))return [j]
      if(i>=6&&Math.abs(z-10.523)<.0001&&Math.abs(y-(b?2.08:-2.08))<.15)return [j]
      if(i===1&&Math.abs(z-11.0334)<.0001&&x<.22)return [j]
      return []
   })
   return cobbReduce122(V,count[i],force)
 })
 let origRoot=cobbCloud122(groups,[2270+shift]),y=b?2.08:-2.08
 let P=[[0,y+.2375],[0,y-.2375],[.2375,y],[-.2375,y]].flatMap(p=>[[...p,10.198],[...p,10.297]])
 for(let p of P)assert(origRoot.some(v=>Math.hypot(...sub(v,p))<.00201),'source base')
 let root=cobbHull122(P)
 assert(root.closed,'stone base')
 root.worst=Math.max(...origRoot.map(p=>Math.max(...root.sides.map(q=>dot(q.n,sub(p,q.c))))))
 let all=[root,...H],hits=[],ok=new Set([0])
 for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
    let v=cobbAxis122(all[i],all[j]);if(v>=-.00001)hits.push([i,j,+v.toFixed(6)])
 }
 for(let k=0;k<all.length;k++)for(let [a,c,v]of hits){
    if(v<.0005)continue
    if(ok.has(a))ok.add(c);if(ok.has(c))ok.add(a)
 }
 let missed=all.map((h,i)=>i).filter(i=>!ok.has(i))
 return {all,hits,missed}
}
// The twelve pointed panels are baked into the body atlas. Cut the receiving walls
// on their perimeter; share the same float positions on both sides of each joint.
function cobbWall122(groups,s,y,out){
 let L=s<0?-9:3.9,R=s<0?-3.9:9,hi=2.85,side=y*1.75
 const face=(p,q,r)=>{
    let points=[p,q,r].map(([x,z])=>[x,side,z].map(Math.fround)),[A,B,C]=points
    let d=cross(sub(B,A),sub(C,A))[1]
    assert(Math.abs(d)>1e-5,'collapsed wall')
    if(y*d<0)points.reverse()
    let uv=points.map(([x,y,z])=>[.001+.06225*(x-L),.001+.06225*z])
    out.push({xyz:points,uv,section:'court'+s+'y'+y})
 }
 const V=(a,b)=>Math.sign(a)*Math.sign(b)>0
 let plates=groups.filter(g=>g.arr.length===3&&V(g.arr[0].xyz[0][0],s)&&V(g.arr[0].xyz[0][1],y)&&Math.abs(g.arr[0].w-1.765)<.0001).sort((a,b)=>bbox(a)[0][0]-bbox(b)[0][0])
 assert(plates.length===3,'panels '+plates.length)
 let Q=[]
 for(let g of plates){
    let P=new Map
    for(let f of g.arr){
       let xyz=f.xyz.map(([x,_,z])=>{
          P.set(x+':'+z,[x,z]);return [x,side,z]
       })
       out.push({xyz,uv:f.uv,section:'court'+s+'y'+y})
    }
    let v=[...P.values()].sort((a,b)=>a[1]-b[1]||a[0]-b[0])
    assert(v.length===5&&Math.abs(v[4][1]-2.48)<.00001,'panel ring')
    Q.push(v)
 }
 let A=[L,0],B=[R,0],C=[L,hi],D=[R,hi]
 let floor=Q.flatMap(v=>v.slice(0,2)).concat([B])
 for(let j=1;j<floor.length;j++)face(A,floor[j-1],floor[j])
 let a=Q[0],b=Q.at(-1)
 face(A,C,a[0]);face(C,a[0],a[2]);face(C,a[2],a[4])
 face(B,D,b[1]);face(D,b[1],b[3]);face(D,b[3],b[4])
 for(let i=1;i<3;i++){
    let q=Q[i-1],r=Q[i]
    face(q[1],q[3],r[0]);face(q[3],r[2],r[0])
    face(q[4],q[3],r[2]);face(q[4],r[2],r[4]);face(C,q[4],r[4])
 }
 face(C,b[4],D)
 return plates.map(g=>g.first)
}
function cobbArch122(g,out){
 // Front and rear share a linear facade map along the full six/twelve/etc segments.
 const ref=[[-2.4000000953674316,3.9000000953674316],[-2.2666666507720947,4.2417683601379395],[-2.133333444595337,4.383333206176758],[-2,4.491960048675537],[-1.8666666746139526,4.583536624908447],[-1.7333333492279053,4.664216995239258],[-1.600000023841858,4.737157821655273],[-1.4666666984558105,4.804234027862549],[-1.3333333730697632,4.866666793823242],[-1.2000000476837158,4.925304889678955],[-1.0666667222976685,4.980766296386719],[-0.9333333373069763,5.033517360687256],[-0.800000011920929,5.083920001983643],[-0.6666666865348816,5.13226318359375],[-0.5333333611488342,5.178779602050781],[-0.4000000059604645,5.223662853240967],[-0.2666666805744171,5.267073154449463],[-0.13333334028720856,5.309146881103516],[0,5.349999904632568],[0.13333334028720856,5.309146881103516],[0.2666666805744171,5.267073154449463],[0.4000000059604645,5.223662853240967],[0.5333333611488342,5.178779602050781],[0.6666666865348816,5.13226318359375],[0.800000011920929,5.083920001983643],[0.9333333373069763,5.033517360687256],[1.0666667222976685,4.980766296386719],[1.2000000476837158,4.925304889678955],[1.3333333730697632,4.866666793823242],[1.4666666984558105,4.804234027862549],[1.600000023841858,4.737157821655273],[1.7333333492279053,4.664216995239258],[1.8666666746139526,4.583536624908447],[2,4.491960048675537],[2.133333444595337,4.383333206176758],[2.2666666507720947,4.2417683601379395],[2.4000000953674316,3.9000000953674316]]
 let keep=g.arr.filter(f=>f.n[2]<-.00001),m=new Map
 for(let f of keep)for(let [x,y,z] of f.xyz)m.set(x,z)
 let src=[...m].sort((a,b)=>a[0]-b[0]),h=(src.length-1)/2
 let row=h===18?Array.from({length:19},(_,i)=>i):h===6?[0,1,2,4,7,12,18]:[0,1,6,18]
 let I=row.concat(row.slice(0,-1).reverse().map(i=>36-i)),P=I.map(i=>ref[i])
 assert(P.length===src.length,'arch segment count')
 if(h===18)for(let [j,v] of src.entries())assert(v.every((p,k)=>p===ref[j][k]),'survey '+j)
 // Distances along the near soffit choose a common scale and alignment at each retained vertex.
 let run=[0]
 for(let j=1;j<ref.length;j++)run.push(run[j-1]+Math.hypot(...sub(ref[j],ref[j-1])))
 for(let j=1;j<P.length;j++){
    let a=I[j-1],b=I[j],r=[[a,-1],[a,1],[b,1],[b,-1]]
    for(let ind of [[0,1,2],[0,2,3]]){
       let xyz=[],uv=[]
       for(let v of ind){
          let [i,y]=r[v]
          xyz.push([ref[i][0],Math.fround(y*2.1),ref[i][1]])
          uv.push([.499-.06225*run[i],.001+.06225*2.1*(1+y)])
       }
       assert(uv.every(v=>v[0]>.001),'arch unwrap')
       out.push({xyz,uv,section:'arch'})
    }
 }
 assert(P.length%2===1&&Math.abs(P[P.length>>1][1]-5.35)<.00001,'arch centre')
 for(let y of [-1,1]){
    let edge=2.1*y,T=[-2.4,5.85],U=[2.4,5.85],v=p=>[p[0],edge,p[1]].map(Math.fround)
    let uv=([x,y,z])=>[.25+.06225*x,.001+.06225*z]
    for(let f of g.arr)if(f.n[1]*y>.999)for(let [j,x]of f.xyz.entries())assert(Math.hypot(...sub(uv(x),f.uv[j]))<.000002,'arch map')
    function face(a,b,c){
       let xyz=[a,b,c].map(v),[A,B,C]=xyz
       if(y*cross(sub(B,A),sub(C,A))[1]<0)xyz.reverse()
       out.push({xyz,uv:xyz.map(uv),section:'arch'})
    }
    for(let j=1;j<P.length;j++)face(j<=P.length>>1?T:U,P[j-1],P[j])
    face(T,P[P.length>>1],U)
 }
 return {source:g.arr.length,segments:P.length-1,retained:I}
}
// Use the same crown plan axes as the intermediate model with every other corner.
function cobbSeat122(q,b,out){
 let Y=b?2.08:-2.08,P=[[-.2375,Y],[0,Y-.2375],[.2375,Y],[0,Y+.2375]]
 let L=P.map(p=>[...p,10.198]),U=P.map(p=>[...p,10.297])
 let tile=[[.006,.506],[.244,.506],[.244,.744],[.006,.744]]
 const face=A=>{
    for(let i=1;i<3;i++)out.push({xyz:[A[0],A[i],A[i+1]],uv:[tile[0],tile[i],tile[i+1]],section:'base'+b})
 }
 let V=q.P
 for(let p of U)assert(V.some(v=>Math.hypot(...sub(v,p))<.00001),'pedestal profile')
 face(L.slice().reverse());face(U)
 for(let i=0;i<4;i++)face([L[i],L[(i+1)%4],U[(i+1)%4],U[i]])
}
function cobbSoffit122(m,g,out){
 let [l,h]=bbox(g),P=[[l[0],l[1],l[2]],[l[0],h[1],l[2]],[h[0],h[1],l[2]],[h[0],l[1],l[2]]]
 for(let f of g.arr)if(Math.abs(f.n[0])<.5)out.push(face33(m,f))
 const uv=([x,y])=>[.001+(x-l[0])*.06225,.001+(y-l[1])*.06225]
 for(let i of [1,2]){
    let xyz=[P[0],P[i],P[i+1]]
    out.push({xyz,uv:xyz.map(uv),section:'soffit'+g.first})
 }
}
function cobbRake122(g,out){
 // Join the two stone covers along Y=0. Eliminate their intersecting end caps.
 let r=0
 for(let f of g.arr){
    if(f.xyz.every(p=>Math.abs(p[1])<.04)){r++;continue}
    let xyz=f.xyz.map(([x,y,z])=>[x,Math.abs(y)<.04?0:y,z])
    out.push({xyz,uv:f.uv,section:'rake'+g.first})
 }
 assert(r===4,'rake section')
}
function cobbCarve122(m,b){
 let {all,hits,missed}=cobbFigure122(m,b,[12,9,4,4,4,4,7,7]),out=[]
 assert(!missed.length,'loose ornament')

 for(let [id,h]of all.entries()){
    let [l,u]=limits(h.P.flat()),wing=id>=7
    let tile=wing?.75:0,lim=[tile+.008,.508]
    // Separate existing stone swatches for pale carving and darker wings.
    if(!id){cobbSeat122(h,b,out);continue}
    for(let row of h.tri){
       let X=row.map(i=>h.P[i]),n=unit(cross(sub(X[1],X[0]),sub(X[2],X[0]))),abs=n.map(Math.abs),d=abs.indexOf(Math.max(...abs)),p=(d+1)%3,q=(d+2)%3
       const uv=X.map(a=>{
          let Y=(a[q]-l[q])/(u[q]-l[q]),Z=(a[p]-l[p])/(u[p]-l[p])
          return [lim[0]+.234*(n[d]<0?1-Z:Z),lim[1]+.234*Y]
       })
       assert(ar(uv)>1.e-9,'stone UV')
       out.push({xyz:X,uv,section:'carving'+b+'g'+id})
    }
 }
 return {out,hits,missed,worst:all.map(h=>h.worst),triangles:all.map((h,i)=>i?h.tri.length:12),count:out.length}
}
function cobbBody122(m,t,M,N){
 let out=[],G=groupFaces(m),owners=[],NM=t<2,S=new Set,cnt={},buried=0
 let find=k=>G.find(g=>g.first===k)
 let arch=t===2?12:36,gable=[252,108,48][t],legs=t===2?[0,6]:[0,18]
 let wings=[[264,766],[120,334],[60,88]][t],plinth=[[286,788],[142,356],[]][t]
 for(let y of [-1,1])for(let x of [-1,1])for(let i of cobbWall122(G,x,y,out))S.add(i)
 cnt.panels=S.size;cnt.arch=cobbArch122(find(arch),out)
 let info=[]
 for(let g of G){
    let k=g.first,[l,h]=bbox(g)
    if(t===1&&[632,690,1490,1548].includes(k))continue
    if(S.has(k)||k===arch)continue
    if(!NM&&(k===122||k===128))continue
    if(g.arr.length===5&&Math.abs(l[2]-2.85)<.00001&&Math.abs(h[2]-3.88)<.00001){
       cobbSoffit122(m,g,out);cnt.soffit=(cnt.soffit||0)+1;continue
    }
    if(g.arr.length===24&&Math.abs(h[2]-3.9506)<.0002&&Math.abs(l[0])>8.9){
       cobbRake122(g,out);cnt.rakes=(cnt.rakes||0)+1;continue
    }
    if(g.arr.length===1&&Math.abs(Math.abs(l[0])-9.005)<.00001){
       let f=g.arr[0]
       out.push({xyz:f.xyz.map(([x,y,z])=>[Math.sign(x)*9,y,z]),uv:f.uv,section:'gable'+k});cnt.cap=(cnt.cap||0)+1;continue
    }
    if(t===0&&g.arr.length===12&&Math.abs(l[2]-1)<.00002&&Math.abs(h[2]-2.12)<.00002&&Math.abs(Math.max(Math.abs(l[1]),Math.abs(h[1]))-1.8425)<.00002){
       let y=Math.sign(l[1])
       assert(Math.abs(h[0]-l[0]-.045)<.00002,'vertical grille')
       for(let f of g.arr){
          if(y*f.n[1]<-.9999)continue
          let xyz=f.xyz.map(([x,v,z])=>[x,Math.abs(v)<1.80?y*1.748:v,z])
          out.push({xyz,uv:f.uv,section:'grille'+k,origin_index:f.f})
          owners[f.f]=k
       }
       cnt.grilles=(cnt.grilles||0)+1;continue
    }
    let pedestal=g.arr.length===28&&Math.abs(l[2]-10.2)<.00002&&Math.abs(h[2]-10.295)<.00002
    const corner=g.arr.length===28&&Math.abs(l[2]-5.98)<.00001&&Math.abs(h[2]-6.085)<.00001
    if(corner)cnt.sideSeats=(cnt.sideSeats||0)+1
    if(pedestal)cnt.pedestal=(cnt.pedestal||0)+1
    for(let f of g.arr){
       if(legs.includes(k)&&Math.abs(f.n[2])>.9999||
            k===gable&&Math.abs(f.n[1])>.99999&&f.xyz.every(p=>Math.abs(Math.abs(p[1])-1.77)<.00002)||
            wings.includes(k)&&(Math.abs(f.n[0])<.99999||Math.abs(Math.abs(f.xyz[0][0])-3.9)<.0001)){
          buried++;continue
       }
       if(wings.includes(k)){
          out.push({xyz:f.xyz.map(([x,y,z])=>[x,y,z>2?Math.fround(2.85):z]),uv:f.uv.map(([x,y])=>[x,y>.15?.001+.06225*2.85:y]),section:'wing'+k})
          continue
       }
       if(corner){out.push({xyz:f.xyz.map(([x,y,z])=>[x,y,z<6?5.958:z]),uv:f.uv,section:'step'+k});continue}
       if(pedestal){
          out.push({xyz:f.xyz.map(([x,y,z])=>[x,y,z<10.202?10.198:z]),uv:f.uv,section:'base'+k});continue
       }
       if(plinth.includes(k))continue
       out.push({...face33(m,f),origin_index:f.f});owners[f.f]=k
    }
 }
 let restore=NM?G:groupFaces(M)
 let foot=NM?plinth:[6,24,142,356]
 cnt.plinth=0
 for(let i of foot){
    if(!NM&&(i===6||i===24)){cobbPier122(restore.find(g=>g.first===i),i===6?-1:1,out);cnt.plinth+=28;continue}
    for(let f of restore.find(g=>g.first===i).arr){
       let side=NM||i===142||i===356,inner=f.xyz.map(v=>Math.abs(Math.abs(v[0])-3.86)<.0001)
       if(side&&inner.every(Boolean))continue
       let xyz=f.xyz.map(([x,y,z],j)=>[side&&inner[j]?Math.fround(Math.sign(x)*3.965):x,y,Math.abs(z)<.00002?0:z])
       out.push({xyz,uv:f.uv,section:'plinth'+i});cnt.plinth++
    }
 }
 if(t===0)assert(cnt.grilles===36,'vertical straps')
 assert(cnt.panels===12&&cnt.soffit===2&&cnt.cap===2&&cnt.rakes===2&&(!NM||cnt.pedestal===2),'components '+JSON.stringify(cnt))
 if(!NM){
    out=cobbPlane122(out)
    cnt.sideSeats=cobbSides122(restore,out)
    let figures=[0,1].map(i=>cobbCarve122(M,i));info=figures.map(({out,...stats})=>stats)
    for(let q of figures)out.push(...q.out)
 }
 if(NM)assert(cnt.sideSeats===4,'four corbels')
 if(t===1){
    let G0=groupFaces(N)
    for(let k of [1604,1910,2216,2522,9428,9734,10040,10346]){
       let p=G0.find(g=>g.first===k)
       out.push(...cobbBands122(p))
    }
    for(let k of [1508,1556,9332,9380]){
       for(let f of G0.find(g=>g.first===k).arr)out.push({xyz:f.xyz,uv:f.uv,section:'baseboard'+k})
    }
    // Carry both open leaves into the middle shell with their hinge blocks.
    for(let id of [7920,7926,7932,7938,7944,7950,7956,7962,7968,7974,7982,7990,7998,8006,8014,8030,8046,8054,8070,8506,8512,8518,8524,8530,8536,8542,8548,8554,8560,8568,8576,8584,8592,8600,8616,8632,8640,8656]){
       for(let f of G0.find(q=>q.first===id).arr)out.push({xyz:f.xyz,uv:f.uv,section:'rail'+id})
    }
    // Eight components to each pointed panel. The three rear corners on the
    // upright lattice members extend into the same stone backing as the near model.
    let braces=G0.filter(g=>{
       let [l,h]=bbox(g)
       return g.arr.length===12&&Math.max(Math.abs(l[0]),Math.abs(h[0]))<8.64&&Math.min(Math.abs(l[0]),Math.abs(h[0]))>4.08&&Math.abs(Math.max(Math.abs(l[1]),Math.abs(h[1]))-1.8425)<.00002&&l[2]>=.9999&&h[2]<2.14
    })
    assert(braces.length===96,'all grille members '+braces.length)
    for(let g of braces)for(let f of g.arr){
       let xyz=f.xyz.map(([x,y,z])=>[x,Math.abs(y)<1.80?Math.sign(y)*1.748:y,z])
       out.push({xyz,uv:f.uv,section:'bar'+g.first})
    }
    cnt.screens=braces.length;cnt.railParts=38;cnt.profiles=8;cnt.feet=4
 }
 let trim=scrub94(out)
 out=trim.out
 for(let f of out)if(f.section==='trim'&&f.origin_index!=null)f.section='trim'+owners[f.origin_index]
 if(t===2)cnt.atlas=gateAtlas122(out)
 let fix=adjust98(out)
 return {out,counts:{...cnt,buried,passes:trim.passes},info,fix}
}
function cobbFar122(m,M){return cobbBody122(m,2,M)}
// Follow the longitudinal indices of the original handrails on both faces.
// Keep all eight points of each profile and the springers, reuse the source UV tiles.
function cobbBands122(g){
 let path=new Map,P=new Map
 let base=[],side=[]
 for(let f of g.arr){
    let C=f.xyz.every(q=>Math.abs(q[2])<.00001)
    if(C)base.push(f);else side.push(f)
    for(let [j,i]of f.v.entries()){
       P.set(i,f.xyz[j]);if(!path.has(i))path.set(i,new Set)
       if(C)continue
       let k=(j+1)%3,u=f.v[k]
       if(Math.abs(f.uv[j][0]-f.uv[k][0])<1e-6){
          if(!path.has(u))path.set(u,new Set)
          path.get(i).add(u);path.get(u).add(i)
       }
    }
 }
 let ends=[...P].filter(([i,p])=>p[0]<0&&Math.abs(p[2])<.00001)
 let R=ends.map(([i])=>{
    let list=[i]
    while(list.length<50){
       let v=[...path.get(list.at(-1))].filter(a=>a!==list.at(-2))
       if(!v.length)break
       assert(v.length===1,'ambiguous course '+g.first+' '+v.length)
       list.push(v[0])
    }
    assert(list.length===39&&P.get(list.at(-1))[2]<.00002,'arc nodes '+list.length)
    return list
 })
 let index=new Map
 for(let [k,r]of R.entries())for(let [j,i]of r.entries())index.set(i,[j,k])
 assert(index.size===312&&ends.length===8&&base.length===12,'arc layout')
 let keep=[0,1,2,3,5,8,13,19,25,30,33,35,36,37,38]
 let out=base.map(f=>({xyz:f.xyz,uv:f.uv}))
 for(let f of side){
    let v=f.v.map(i=>index.get(i)),j=Math.min(...v.map(([a])=>a)),p=keep.indexOf(j)
    if(p<0)continue
    assert(v.every(([a])=>a===j||a===j+1),'adjacency')
    let xyz=v.map(([a,k])=>P.get(R[k][keep[p+a-j]]))
    let n=unit(cross(sub(xyz[1],xyz[0]),sub(xyz[2],xyz[0])))
    assert(dot(n,f.n)>.7,'turned band')
    out.push({xyz,uv:f.uv})
 }
 assert(out.length===236,'arch detail count')
 return out.map(q=>({...q,section:'moulding'+g.first}))
}
// Include the narrow projecting feet in the same distant stone base.
// Above the base the arch mouldings remain a middle/near detail.
function cobbPier122(g,s,out){
 const a=2.335,b=3.10,c=3.965,A=2.265,B=2.18
 let P=[[a,-A],[b,-A],[b,-B],[c,-B],[c,B],[b,B],[b,A],[a,A]]
 let L=P.map(([x,y])=>[x*s,y,0].map(Math.fround)),U=L.map(([x,y])=>[x,y,Math.fround(.60)])
 let section='plinth'+g.first
 let tex=([x,y,z])=>[.001+.248*(Math.abs(x)-a)/(c-a),.501+.248*(y+A)/(2*A)]
 function tri(xyz,uv){
    if(s<0){xyz.reverse();uv.reverse()}
    out.push({xyz,uv,section})
 }
 for(let T of [[0,1,2],[0,2,5],[0,5,7],[7,5,6],[2,3,4],[2,4,5]]){
    let H=T.map(i=>U[i]),F=T.map(i=>L[i]).reverse()
    tri(H,H.map(tex));tri(F,F.map(tex))
 }
 let uv=[[.001,.501],[.249,.501],[.249,.749],[.001,.749]]
 for(let i=0;i<8;i++){
    let j=(i+1)%8,Q=[L[i],L[j],U[j],U[i]]
    for(let v of [[0,1,2],[0,2,3]])tri(v.map(k=>Q[k]),v.map(k=>uv[k]))
 }
}
// Use only the free cells in the upper half of the existing 1024-square
// stone and clay atlas. Preserve the lower row and both carving tiles.
function gateChart122(){
 let R=[]
 for(let s of [-1,1]){
    let col=s<0?0:1
    let front=[0,s,0],ux=[-s,0,0],vertical=[0,0,1]
    R.push({tag:'arch'+s,kind:0,s,X:256+col*256,Y:512,w:256,h:330,k:30.5,centre:[0,s*2.1,5.025],N:front,U:ux,V:vertical})
    R.push({tag:'gate'+s,kind:1,s,X:256+col*256,Y:842,w:256,h:182,k:28.5,centre:[s*2.4,0,2.9],N:[-s,0,0],U:[0,-s,0],V:vertical})
    for(let i of [-1,1])R.push({tag:'wing'+s+'x'+i,kind:2,s,i,X:i<0?0:768,Y:768+col*128,w:256,h:128,k:39,centre:[i*6.45,s*1.75,1.425],N:front,U:ux,V:vertical})
 }
 return R
}
function gateCoords122(c,p){
 let u=sub(p,c.centre)
 return [(c.X+c.w/2+c.k*dot(u,c.U))/1024,(c.Y+c.h/2+c.k*dot(u,c.V))/1024]
}
function gateAtlas122(out){
 let charts=gateChart122(),stats=charts.map(q=>({name:q.tag,n:0,padding:1000}))
 for(let f of out){
    let [p,q,r]=f.xyz,N=unit(cross(sub(q,p),sub(r,p)))
    let j=charts.findIndex(c=>{
       if(dot(N,c.N)<.99999)return false
       let t=dot(sub(p,c.centre),N)
       switch(c.kind){
          case 0:return Math.abs(t)<.00001||Math.abs(t-.02)<.00001
          case 1:return Math.abs(t)<.00001
          case 2:return Math.abs(t)<.00001&&p[0]*c.i>3.85
       }
    })
    if(j<0){
       let [L,H]=limits(f.uv.flat(),2)
       for(let c of charts)assert(1024*H[0]<=c.X-1||1024*L[0]>=c.X+c.w+1||1024*H[1]<=c.Y-1||1024*L[1]>=c.Y+c.h+1,'UV collision '+JSON.stringify([L,H,c.tag]))
       continue
    }
    let c=charts[j],a=stats[j];a.n++
    f.uv=f.xyz.map(p=>gateCoords122(c,p))
    for(let [u,v]of f.uv){
       let x=u*1024-c.X,y=v*1024-c.Y
       a.padding=Math.min(a.padding,x,y,c.w-x,c.h-y)
    }
    assert(a.padding>7,'UV bleed '+a.name)
 }
 assert(stats.every((v,i)=>v.n===[12,2,2][charts[i].kind]),'surface count '+JSON.stringify(stats))
 return stats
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
function checkGate122(m,atlas=false){
 const scene=scene32(m),contact=physical122(m),body=compactContact67(m)
 let panels=[],soffit=[],plinths=[],centre=[],crown=[]
 for(let sx of [-1,1])for(let sy of [-1,1]){
    let eave=0,foot=0
    for(let i=0;i<149;i++)for(let j=0;j<13;j++){
       let x=sx*(3.97+(i+.21)*4.92/149),y=sy*(1.751+(j+.45)*.172/13)
       let h=scene.intersect([x,y,2.7],[0,0,1],.30,f=>f.n[2]<-.9999)
       if(h.i>=0&&Math.abs(h.d-.15)<.00002)eave++
       let q=scene.intersect([x,sy*(1.752+(j+.532)*.068/13),-.01],[0,0,1],.05,f=>f.n[2]<-.99999)
       if(q.i>=0&&Math.abs(q.d-.01)<.00002)foot++
    }
    soffit.push({sx,sy,n:1937,eave})
    let pier=0,shoulder=0
    for(let j=0;j<171;j++){
       let x=sx*(2.336+(j+.23)*1.628/171)
       let h=scene.intersect([x,sy*2.154,-.01],[0,0,1],.053,f=>f.n[2]<-.99999)
       if(h.i>=0&&Math.abs(h.d-.01)<.00002)pier++
       let y=sy*(j+.327)*1.815/171
       let p=scene.intersect([sx*3.966,y,-.01],[0,0,1],.053,f=>f.n[2]<-.99999)
       if(p.i>=0&&Math.abs(p.d-.01)<.00002)shoulder++
    }
    plinths.push({sx,sy,n:171,pier,shoulder,wing:foot,sweep:1937})
    for(let i=0;i<3;i++){
       let x=sx*(4.65+1.70*i),count=0,same=0,raised=0,depth=[],gap=0
       for(let u=0;u<21;u++)for(let v=0;v<21;v++){
          let dx=((u+.433)/21-.5)*1.126
          let z=.955+(v+.638)/21*(2.475-Math.abs(dx)*.36/.57-.955)
          let p=[x+dx,sy*1.94,z],dir=[0,-sy,0]
          let f=scene.intersect(p,dir,.28,f=>Math.abs(f.w-1.75)<.00001&&f.n[1]*sy>.999)
          let a=scene.intersect(p,dir,.28,f=>f.n[1]*sy>.999&&(atlas?f.uv.every((u,j)=>Math.hypot(...sub(u,gateCoords122(gateChart122().find(c=>c.kind===2&&c.s===sy&&c.i===sx),f.xyz[j])))<.00001):f.uv.every(u=>u[1]>.751&&u[0]<.249)))
          if(a.i>=0){
             count++
             if(f.i>=0&&Math.abs(a.d-f.d)<.00002)same++
             if(f.i>=0&&a.d<f.d-.0001)raised++
             depth.push(1.94-a.d)
          }else gap++
       }
       panels.push({sx,sy,x,count,flat:same,raised,gap,sample:441,depth:depth.length?nd([Math.min(...depth),Math.max(...depth)],6):[]})
    }
 }
 for(let y of [-2.06,0,2.06]){
    let seen=0,z=[]
    for(let i=0;i<1201;i++){
       let x=((i+.351)/1201-.5)*4.7999
       let s=scene.intersect([x,y,3.55],[0,0,1],2.2,f=>f.n[2]<-.01)
       if(s.i>=0){seen++;z.push(+(3.55+s.d).toFixed(6))}
    }
    centre.push({y,seen,highest:z.length?Math.max(...z):null,heights:z})
 }
 for(let sy of [-1,1]){
    let supported=0,hit=0,values=[]
    for(let i=0;i<61;i++)for(let j=0;j<73;j++){
       let x=(i+.519)/61*.452-.226,y=sy*(1.844+(j+.517)/73*.47)
       let f=scene.intersect([x,y,10.104],[0,0,1],.121,f=>f.n[2]<-.9999)
       if(f.i<0)continue
       hit++
       let q=scene.intersect([x,y,10.227],[0,0,-1],.044,f=>f.n[2]>.999)
       if(q.i>=0){let v=.123-q.d-f.d;values.push(v);if(v>=.0005)supported++}
    }
    crown.push({sy,hit,above:values.length,supported,lap:values.length?nd([Math.min(...values),Math.max(...values)],6):[]})
 }
 let sides=[]
 for(let sx of [-1,1])for(let sy of [-1,1]){
   let footprint=0,seats=0,L=[],tops=[],lower=[],rises=[]
   for(let i=0;i<49;i++)for(let j=0;j<43;j++){
      let x=sx*(3.7+.54*((i+.315)/49-.5)),y=sy*(2.17+.54*((j+.671)/43-.5))
      let f=scene.intersect([x,y,5.92],[0,0,1],.09,f=>f.n[2]<-.9999)
      let q=scene.intersect([x,y,6.012],[0,0,-1],.09,f=>f.n[2]>.999)
      let z=scene.intersect([x,y,7.13],[0,0,-1],1.05)
      if(z.i>=0)rises.push(7.13-z.d)
      if(f.i<0)continue
      footprint++
      if(q.i<0)continue
      let h=.092-q.d-f.d;L.push(h);tops.push(6.012-q.d);lower.push(5.92+f.d)
      if(h>.0005)seats++
   }
   let Q=s=>s.length?nd(quant(s,[0,.5,1]),6):[]
   sides.push({sx,sy,footprint,seats,overlap:Q(L),tops:Q(tops),lower:Q(lower),rises:rises.length,z:Q(rises)})
 }
 return {contact,body,panels,soffit,plinths,centre,crown,sides}
}
function gateProof122(get,t){
 let A=get(t),B=get(t,'',true)
 let before=checkGate122(A),after=checkGate122(B,t===2)
 let model=cobbBody122(A,t,t===2?get(1):null,t===1?get(0):null)
 let vertex=recheck67(model.out,B),edgeCounts=[A,B].map(countEdges120)
 let precision=float94(B),orientation=edge111(B)
 verifyWriter(A,model.out,B)
 let {counts,info,fix}=model
 if(t!==2)assert(after.sides.every(s=>s.footprint>1280&&s.seats===s.footprint&&s.overlap[0]>.00199),'side ledge '+t+' '+JSON.stringify(after.sides))
 else assert(counts.sideSeats.length===4&&counts.sideSeats.every(q=>q.overlap>.05&&q.faces===30)&&after.sides.every(q=>q.rises>1600),'side blocks '+JSON.stringify(after.sides))
 assert((t!==2||model.out.length<=500)&&!after.body.same_count&&!after.body.opposite_count,'shell contact')
 assert(!precision.zero&&!precision.nr&&!precision.uv&&!orientation.length,'precision '+t)
 assert(after.contact.components===1&&!after.contact.offGround,'graph '+t)
 assert(after.crown.every(q=>q.above>=1800&&q.supported===q.above&&q.lap[0]>.00199),'stone seat '+t)
 assert(after.centre.every(q=>q.seen===1201),'open arch '+t)
 assert(after.soffit.every(q=>q.n===q.eave),'soffit '+t)
 assert(after.plinths.every(q=>q.pier===q.n&&q.shoulder===q.n&&q.wing===q.sweep),'base '+t)
 assert(after.panels.every(q=>q.flat===q.sample&&!q.gap&&!q.raised)&&after.panels.length===12,'panels '+t)
 return {vertex,edgeCounts,precision,orientation,before,after,counts,info,fix}
}
function gateProfiles122(all){
 let rows=[]
 for(let key of ['before','after'])for(let [i,j]of [[0,1],[0,2],[1,2]]){
    let runs=all[i][key].centre.map(({heights:X,y},k)=>{
       let Y=all[j][key].centre[k].heights
       assert(X.length===1201&&X.length===Y.length,'profile length')
       let D=X.map((x,l)=>Math.abs(x-Y[l])),peak=Math.max(...D)
       return {y,n:D.length,mm:[peak,D.reduce((a,b)=>a+b,0)/D.length,Math.sqrt(D.reduce((a,b)=>a+b*b,0)/D.length)].map(d=>+(d*1000).toFixed(3)),where:D.indexOf(peak),gt5cm:D.filter(q=>q>.05).length}
    })
    rows.push({key,pair:i+''+j,runs})
 }
 return rows
}
function gateStats122(get){
 let A=[0,1,2].map(t=>get(t)),B=[0,1,2].map(t=>get(t,'',true))
 let M=A.flatMap((v,i)=>[v,B[i]]),X=M.map(()=>({faces:[]}))
 let config={origin:[0,0,5.48],w:21,W:473,H:384,rings:[-9,0,8,21,45,70]}
 let transitions=exterior111(M,X,[],config)
 for(let item of Object.values(transitions.stats))delete item.window
 for(let row of transitions.lists)for(let [k,item] of Object.entries(row))if(k!=='cam')delete item.window
 let grid=gridSpec(M),geom={spacing:grid.step,shell:contourStats(M,grid,[[0,2],[1,3],[2,4],[3,5]],[.01521,.195,.408,.545,.68,.852,1.223,1.681,1.955,2.151,2.34,2.58,2.881,3.503,3.916,4.11,4.52,4.96,5.21,5.32,5.58,5.97,6.23,6.85,7.77,8.25,9.28,9.95,10.135,10.21,10.44,10.65,10.92,11.076,11.152])}
 geom.grid=[[.321752,.64196],[.75,.195],[.149,.51],[.119,.923]].map((off,i)=>{
    let G=gridSpec(M,off)
    return {G,source:gridSurvey(A,G,!i),result:gridSurvey(B,G,!i)}
 })
 const angles=sweep111(16,[-24,-9,0,6,17,33,52,74,89],23,[0,0,5.4],420,344)
 const check=M.map(m=>fastViews111(m,angles,12))
 const oblique=fastViews111(B[2],sweep111(32,[-30,-12,-3,0,4,15,33,52,78,88],22,[0,0,5.4],539,457),15)
 return {geom,config,transitions,angles,check,oblique}
}

function axes67(f){
 let a=sub(f.xyz[1],f.xyz[0]),b=sub(f.xyz[2],f.xyz[0]),c=sub(f.uv[1],f.uv[0]),d=sub(f.uv[2],f.uv[0]),det=c[0]*d[1]-c[1]*d[0]
 let U=unit(mul(sub(mul(a,d[1]),mul(b,c[1])),1/det)),V=mul(unit(cross(f.n,U)),Math.sign(det))
 return [U,V,f.n]
}
// Preserve existing texels outside eight complete charts. Derive all channels
// from the same supersampled, front-culled rays into the revised near FBX.
function gatePrint122(m,c,tex,tag,ss,result){
 let scale=c.k,W=c.w*ss,H=c.h*ss,view=c.N,U=c.U,V=c.V,cam={W,H,w:c.w/scale,h:c.h/scale,origin:c.centre,x:U,y:V,view}
 const keep=f=>{
    if(dot(f.n,view)<.028)return false
    if(!c.kind)return f.xyz.some(p=>p[1]*c.s>2.079)
    if(c.kind===1)return f.xyz.every(p=>p[0]*c.s>=2.199)&&f.xyz.some(p=>p[0]*c.s<=2.41)
    return f.xyz.every(p=>p[0]*c.i>3.87)&&f.xyz.some(p=>p[1]*c.s>=1.739)
 }
 let r=screen52(m,cam,{keep,front:true,off:[.5,.5],uv:true})
 let linear=Float64Array.from({length:256},(_,j)=>j<=10?j/(255*12.92):((j/255+.055)/1.055)**2.4)
 let encode=x=>x<=.0031308?x*3294.6:255*(1.055*Math.pow(x,1/2.4)-.055)
 const normal=tag==='Normal',color=tag==='BaseColor',w=tex.W,h=tex.H,n=tex.c,d=tex.colors,axes=new Map
 const depth=planes(m)
 let occupied=new Int32Array(c.w*c.h).fill(-1),queue=new Int32Array(occupied.length),head=0,tail=0
 let samples=0,front=0,guard=0
 const pos=k=>n*((1023-c.Y-Math.floor(k/c.w))*1024+c.X+k%c.w)
 const byte=x=>Math.round(Math.min(255,Math.max(x,0)))
 for(let row=0;row<c.h;row++)for(let col=0;col<c.w;col++){
    let count=0,sum=[0,0,0,0],K=col+row*c.w
    for(let v=0;v<ss;v++)for(let u=0;u<ss;u++){
       let j=(row*ss+v)*W+col*ss+u,id=r.ids[j]
       if(id<0||r.depth[j]<-.022)continue
       if(r.depth[j]>.009)front++
       count++
       let x=r.U[j]*w-.5,y=(1-r.V[j])*h-.5,L=Math.floor(x),B=Math.floor(y),a=x-L,b=y-B
       let x0=(L+w)%w,x1=(L+1+w)%w,y0=w*((B+h)%h),y1=w*((B+1+h)%h)
       let l0=n*(x0+y0),l1=n*(x0+y1),r0=n*(x1+y0),r1=n*(x1+y1)
       let z=[0,0,0]
       for(let channel=0;channel<n;channel++){
          let p=d[l0+channel],q=d[r0+channel],s=d[l1+channel],t=d[r1+channel]
          if(color){p=linear[p];q=linear[q];s=linear[s];t=linear[t]}
          let value=(p*(1-a)+q*a)*(1-b)+(s*(1-a)+t*a)*b
          if(normal)z[channel]=value-128
          else sum[channel]+=value
       }
       if(normal){
          if(!axes.has(id)){
             let block=axes67(depth[id])
             axes.set(id,[U,V,view].map(q=>block.map(t=>dot(q,t))))
          }
          let A=axes.get(id)
          sum[0]+=dot(A[0],z);sum[1]+=dot(A[1],z)
          sum[2]+=Math.max(dot(A[2],z),3)
       }
    }
    if(!count)continue
    samples+=count;occupied[K]=K;queue[tail++]=K
    if(normal)sum=unit(sum.slice(0,3))
    let to=pos(K)
    for(let i=0;i<n;i++)result[to+i]=byte(normal?128+127*sum[i]:color?encode(sum[i]/count):sum[i]/count)
 }
 let footprint=tail
 // Edge colours are nearest chart samples. No draw crosses a chart boundary.
 while(head<tail){
    let k=queue[head++],x=k%c.w
    for(let j of [k-c.w,k+c.w,x>0?k-1:-1,x+1<c.w?k+1:-1]){
       if(j<0||j>=occupied.length||occupied[j]>=0)continue
       let p=occupied[k],Y=pos(j),Z=pos(p)
       occupied[j]=p;queue[tail++]=j;guard++
       for(let i=0;i<n;i++)result[Y+i]=result[Z+i]
    }
 }
 assert(footprint>1000&&tail===c.w*c.h,'coverage '+c.tag)
 return {tag:c.tag,samples,front,footprint,guard}
}
function gateBake122(get,texture,tag,ss=3){
 let input=texture(tag,true,true),old=texture(tag,false,false),result=old.colors.slice()
 assert(input.W===4096&&input.H===4096&&old.W===1024&&old.H===1024&&input.c===old.c&&input.c===(['MaskMap','ControlMask'].includes(tag)?4:3),'map shape '+tag)
 let near=get(0,'',true),stats=gateChart122().map(c=>gatePrint122(near,c,input,tag,ss,result))
 let pixels=shaFile(result),changed=0
 for(let j=0;j<result.length;j++)if(result[j]!==old.colors[j])changed++
 return {result,c:input.c,info:{tag,ss,stats,pixels,changed}}
}
function gateMark122(get,texture){
 const tag='BaseColor',cells=gateChart122(),m=get(2,'',true),t=texture(tag,true),S=scene32(m)
 let coll=[]
 function read(c,p){
    let uv=gateCoords122(c,p)
    let C=[0,1,2].map(i=>sample52(t,...uv,i))
    return .2126*C[0]+.7152*C[1]+.0722*C[2]
 }
 for(let c of cells){
    let count=0,lo=0,high=0,mid=0,front=0,signed=[],diff=[]
    let points=[]
    if(c.kind===2){
       for(let i=0;i<3;i++)for(let u=0;u<35;u++)for(let v=0;v<35;v++){
          let x=c.i*(4.65+1.70*i+.95*((u+.711)/35-.5)),z=1.02+1.07*(v+.381)/35
          points.push([x,c.s*1.75,z])
       }
    }else if(c.kind===1){
       for(let u=0;u<90;u++)for(let v=0;v<90;v++){
          points.push([c.s*2.4,3.32*((u+.51)/90-.5),.71+2.6*(v+.19)/90])
       }
    }else{
       for(let u=0;u<150;u++)for(let v=0;v<73;v++){
          let x=6.4*((u+.372)/150-.5),z=5.875+(v+.24)/73*2.65
          if(z<10.04-4.25/3.9*Math.abs(x))points.push([x,c.s*2.12,z])
       }
    }
    for(let p of points){
       let q=S.intersect(plus(p,c.N,.005),mul(c.N,-1),.025,f=>dot(f.n,c.N)>.999)
       if(q.i<0)continue
       let d=Math.hypot(...sub(rayBlend32(q.f.uv,q.u,q.v),gateCoords122(c,p)))
       let l=read(c,p);signed.push(l);diff.push(d)
       if(l<55)lo++;else if(l>121)high++;else mid++
       if(d<1.e-5)front++
       count++
    }
    assert(count===points.length&&front===count,'chart lookup '+c.tag)
    coll.push({tag:c.tag,count,front,lo,mid,high,luma:nd(quant(signed,[0,.05,.5,.95,1]),3),error:Math.max(...diff)})
 }
 return coll
}
function gateChannel122(get,texture,tag){
 let a=gateBake122(get,texture,tag),b=texture(tag,true)
 assert(a.c===b.c&&b.W===1024&&b.H===1024&&a.info.pixels===shaFile(b.colors),'chart sample '+tag)
 return a.info
}
function measure35(info,get,texture){
 let details=[0,1,2].map(t=>gateProof122(get,t)),profiles=gateProfiles122(details)
 const survey=gateStats122(get),charts=gateMark122(get,texture)
 let maps=['BaseColor','ControlMask','Emissive','MaskMap','Normal'].map(tag=>gateChannel122(get,texture,tag))
 return {details,profiles,...survey,charts,maps}
}
function cobbSides122(G,out){
 let H=new Map(G.map(g=>[g.first,g])),receipts=[]
 for(let first of [764,1057,1622,1915]){
    const g=H.get(first),[l,h]=bbox(g),sx=Math.sign(l[0]),sy=Math.sign(l[1])
    assert(g.arr.length===12&&l[2]===5.7&&h[2]===5.96,'lower corbel')
    const cap=H.get(first+6),[c,d]=bbox(cap)
    assert(c[2]===5.98&&d[2]===6.085,'upper corbel')
    const ids=[16,40,64,88,112,120,128,135,143,167,191,199,206,214,238,262,270].map(i=>i+first)
    const V=cobbCloud122(H,ids)
    assert(V.every(p=>p[0]*sx>3.15&&p[0]*sx<4.3&&p[1]*sy>1.87&&p[1]*sy<2.47&&p[2]>6&&p[2]<7.062),'side figure')
    let bottom=cobbCloud122(H,[first]),base=cobbHull122(bottom.map(([x,y,z])=>z<5.8?[x,y,z]:[x*sx>3.7?sx*3.9625:sx*3.4375,y*sy>2.17?sy*2.4325:sy*1.9075,6.085]))
    let body=cobbReduce122(V,11)
    const overlap=cobbAxis122(base,body)
    assert(overlap>.0005&&base.closed&&base.tri.length===12&&body.tri.length<=18,'side seating '+overlap)
    let before=out.length
    for(let [j,hull]of [base,body].entries()){
       let [L,U]=limits(hull.P.flat())
       for(let tri of hull.tri){
          let xyz=tri.map(i=>hull.P[i]),[a,b,c]=xyz,n=unit(cross(sub(b,a),sub(c,a))),abs=n.map(Math.abs),axis=abs.indexOf(Math.max(...abs)),i=(axis+1)%3,k=(axis+2)%3
          let uv=xyz.map(p=>{
             let u=(p[i]-L[i])/(U[i]-L[i]),v=(p[k]-L[k])/(U[k]-L[k])
             return [.008+.234*(n[axis]>0?u:1-u),.508+.234*v]
          })
          assert(ar(uv)>1.e-10,'side UV')
          out.push({xyz,uv,section:'side'+first+'v'+j})
       }
    }
    receipts.push({first,sx,sy,ids,overlap,vertices:V.length,worst:body.worst,faces:out.length-before,bounds:limits(body.P.flat())})
 }
 return receipts
}
function cobbPlane122(out){
 let court=out.filter(f=>f.section?.startsWith('court'))
 assert(court.length===128,'four planar surfaces')
 let rest=out.filter(f=>!f.section?.startsWith('court'))
 for(let s of [-1,1])for(let y of [-1,1]){
    const section='court'+s+'y'+y,X=court.filter(g=>g.section===section)
    const [[l,k,z],[r,t,u]]=limits(X.flatMap(f=>f.xyz.flat()))
    assert(X.length===32&&k===t&&Math.abs(k-1.75*y)<.00001,'wall')
    let area=X.reduce((acc,{xyz:[a,b,c]})=>acc+Math.hypot(...cross(sub(b,a),sub(c,a)))/2,0)
    assert(Math.abs(area-(r-l)*(u-z))<.00002,'wall area')
    equad111(rest,[[l,k,z],[r,k,z],[r,k,u],[l,k,u]],[0,y,0],[[0,0],[1,0],[1,1],[0,1]],section)
 }
 return rest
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

