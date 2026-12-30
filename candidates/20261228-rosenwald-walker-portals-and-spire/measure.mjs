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
// Return each existing dark gable panel into its own wall. The intervening
// strip uses that panel's atlas swatch. Keep all original glass UVs.
function rwReveals119(M,t){
 const F=planes(M),start=[100652,20476][t],out=[]
 for(let j=0;j<9;j++){
    let e=new Map(),id=start+2*j
    let move=j<5?0:.045,depth=.054-move
    let [u,v]=limits(F.slice(id,id+2).flatMap(f=>f.uv.flat()),2)
    let L=[[u[0],u[1]],[v[0],u[1]],[v[0],v[1]],[u[0],v[1]]]
    for(let f of F.slice(id,id+2)){
       for(let k=0;k<3;k++){
          let a=k,b=(k+1)%3,I=f.xyz[a].join(','),J=f.xyz[b].join(',')
          if(e.has(J+'|'+I))e.delete(J+'|'+I)
          else e.set(I+'|'+J,{f,a,b})
       }
    }
    assert(e.size===4,'gable outline')
    for(let {f,a,b}of e.values()){
       let p=plus(f.xyz[a],f.n,-move),q=plus(f.xyz[b],f.n,-move)
       let xyz=[plus(p,f.n,-depth),plus(q,f.n,-depth),q,p],verts=[null,null,f.v[b],f.v[a]]
       for(let tri of [[0,1,2],[2,3,0]]){
          out.push({xyz:tri.map(i=>xyz[i]),uv:tri.map(i=>L[i]),v:tri.map(i=>verts[i]),section:'surround'+id,origin_index:f.f})
       }
    }
 }
 return out
}
function rwBody119d(M,t){
 const F=planes(M),G=groupFaces(M),of=[],out=[],covered=eCovered111(G.filter(g=>![27907,28147,44573,49158,27878,5101,5341,8523,9958,5072].includes(g.first)),-1)
 for(let g of G)for(let f of g.arr)of[f.f]=g.first
 const topglass=new Map(G.filter(g=>g.arr.length===17&&bbox(g)[0][2]===22.5).map(g=>[g.first,g.arr.reduce((a,b)=>b.area>a.area?b:a).n]))
 assert(topglass.size===24,'upper turret')
 const labels=[27907,5101],east=[28147,5341],caps=[100662,20486],post=[27878,5072],base=[44573,8523],second=[49158,9958],overlap=[19123,3661]
 let stats={piers:0,reveal:0,interior:0,box:0,course:0,gables:0,landings:0,crown:0,duplicateBase:0,zero:0,small:0}
 function emit(q){
    if(q.xyz.some(p=>Math.abs(p[2])<.00005)){
       q.xyz=q.xyz.map(p=>Math.abs(p[2])<.00005?[p[0],p[1],0]:p)
       delete q.orig;stats.zero++
    }
    out.push(q)
 }
 for(let f of F){
    const id=of[f.f],a=f.xyz
    if(id>=caps[t]&&id<=caps[t]+6||topglass.has(id)){
       let s=topglass.has(id)?.055:.045
       let q=face33(M,f)
       q.xyz=a.map(p=>plus(p,topglass.get(id)||f.n,-s));delete q.orig;delete q.nrm
       if(topglass.has(id))stats.top=(stats.top||0)+1
       else stats.gables++
       q.origin_index=f.f
       emit(q);continue
    }
    if(id===overlap[t]&&f.n[2]<-.995&&a.every(p=>Math.abs(p[2]-22.3)<.0001)){stats.duplicateBase++;continue}
    if(id>0&&a.every(p=>p[2]>=.004)){
       const inside=(x,X,y,Y,z)=>a.every(p=>p[0]>x&&p[0]<X&&p[1]>y&&p[1]<Y&&p[2]<z)
       if(inside(1.161,31.14,-6.99,16.99,16.18)||inside(-28.84,1.14,-1.99,16.99,18.38)||inside(-20.84,-3.86,-17.99,-.6,18.38)){stats.interior++;continue}
    }
    if(![base[t],second[t],post[t],labels[t],east[t]].includes(id)&&covered(f,id)){stats.box++;continue}
    let q=face33(M,f);q.origin_index=f.f
    if(id===labels[t]||id===east[t]){
       let left=id===labels[t],L=left?-28.98:1.02,H=left?1.28:31.28
       let boundaries=left?[[L,-16.2],[-11.50,H]]:[[L,12.94],[19.36,H]]
       for(let [k,[s,e]]of boundaries.entries()){
          let xyz=a.map(p=>[Math.abs(p[0]-L)<.001?s:e,p[1],p[2]])
          let U=[0,0]
          for(let i=0;i<3;i++){
             let j=(i+1)%3
             if(Math.abs(a[i][0]-a[j][0])>20&&Math.abs(a[i][1]-a[j][1])<.00002&&Math.abs(a[i][2]-a[j][2])<.00002)
               U=mul(sub(q.uv[i],q.uv[j]),1/(a[i][0]-a[j][0]))
          }
          let uv=q.uv.map((v,j)=>plus(v,U,xyz[j][0]-a[j][0]))
          emit({xyz,uv,section:'course'+id+'p'+k,origin_index:f.f})
       }
       stats.course++;continue
    }
    if(id===base[t]||id===second[t]){
       let d=id===base[t]?17.325:17.475
       q.xyz=a.map(p=>Math.abs(p[1]-d)<.001?[p[0],16.996,p[2]]:p)
       delete q.orig;delete q.nrm;stats.landings++
    }
    if(id===[49642,10074][t]){
       q.xyz=a.map(([x,y,z])=>[x,y,z<22.21?22.055:z])
       delete q.orig;delete q.nrm;stats.stack=(stats.stack||0)+1
    }
    if(id===[49140,9940][t]||id===[49146,9946][t]){
       q.xyz=a.map(([x,y,z])=>[x,y<17.051?16.998:y,z])
       delete q.orig;delete q.nrm;stats.piers++
    }
    if(id===post[t]){
       q.xyz=a.map(p=>p[2]<31?[p[0],p[1],30.725]:p)
       delete q.orig;delete q.nrm;stats.crown++
    }
    emit(q)
 }
 assert(stats.course===24&&stats.gables===8&&stats.landings===24&&stats.crown===12,'elements '+JSON.stringify(stats))
 let panels=rwReveals119(M,t)
 stats.reveal=panels.length;assert(stats.piers===24&&panels.length===72)
 out.push(...panels)
 let S=scrub94(out),list=S.out.filter(f=>{
    let [a,b,c]=f.xyz.map(p=>p.map(Math.fround))
    if(Math.hypot(...cross(sub(b,a),sub(c,a)))>2e-10)return true
    assert(f.section==='trim'&&Math.hypot(...cross(sub(f.xyz[1],f.xyz[0]),sub(f.xyz[2],f.xyz[0])))<.00001,'unexpected sliver')
    stats.small++;return false
 })
 for(let f of list)if(f.section==='trim'&&f.origin_index!=null)f.section='trim'+of[f.origin_index]
 let fix=adjust98(list)
 return {stats,out:list,passes:S.passes,fix}
}
function rwWin119d(w,far=false){
 const W=groupFaces(w),info=[],list=[]
 const hidden=[18,20,22,77,79,81,83,136,138,140,142,431,433,435,437,530,532,534,553,555,557,710]
 assert(W.length===200)
 for(let g of W){
   const id=g.first,top=g.arr[0],n=top.n,k=[-n[1],n[0],0],axis=unit(k),off=top.w,base=list.length
   let keys=[],dx=id>=26&&id<=473&&g.arr.length>2?-.053:id>=10&&id<=16?-.043:0
   if(far){
      if(id<18)dx=-.043
      else if(id<674)dx=(g.arr.length>2?-.053:-.043)+(id>=195&&id<=199?.0015:0)
      else if(id===814)dx=-.103
      else if(id===893)dx=-.133
      else if(id>=728&&id<=758||id>=784&&id<796||id>=796&&id<814&&Math.abs(n[1])>.95)dx=-.073
      else dx=-.083
   }else if(id>=195&&id<=199)dx=.003
   const project=p=>[dot(p,axis),p[2]],local=([s,t])=>plus(plus([0,0,t],axis,s),[n[0],n[1],0],off)
   let P=hull98(g.arr.flatMap(f=>f.xyz.map(project))),[L,H]=limits(P.flat(),2),[A,B]=limits(g.arr.flatMap(f=>f.uv.flat()),2)
   let uv=([x,y])=>[A[0]+(B[0]-A[0])*(x-L[0])/(H[0]-L[0]),A[1]+(B[1]-A[1])*(y-L[1])/(H[1]-L[1])]
   let fn=p=>plus(local(p),n,dx),R=[P],error=0
   function clip(poly,...C){
      let Q=poly
      for(let test of C)Q=region98(Q,p=>test(local(p),fn(p)))
      return Q
   }
   function keep(label,...C){keys.push(label);R=R.map(poly=>clip(poly,...C))}
   function split(label,...conditions){
      keys.push(label)
      R=R.flatMap(poly=>conditions.map(C=>clip(poly,...C)))
   }
   if(hidden.includes(id)){R=[];keys.push('covered')}
   else if(id===24){
      keep('two hip returns',([x,y,z])=>z-18.412-(y+2.25)*5.6/9.75,([x,y,z])=>z-18.412-(-1.75-y)*4.6/8.25)
   }else if(id>=195&&id<=199){
      keep('left tower',([x,y,z])=>-2.205-y)
      if(id>=197)keep('transom',([x,y,z])=>z-(id===197?7.601:12.301))
   }else if(id===201){
      split('western eaves',[([x,y])=>-2.257-y],[([x,y])=>y+2.257,([x,y,z])=>z-18.465-(y+2.25)*5.6/9.75])
   }else if(id>=372&&id<=376)keep('return',([x])=>-20.859-x)
   else if(id===378){
      split('hip corner',[([x])=>-21.106-x],[([x])=>x+21.106,([x,y,z])=>z-18.457-(x+21.1)*4.6/2.975])
   }else if([507,509,511,576,578,580].includes(id))keep('eastern wall',([x,y])=>-7.015-y)
   else if(id===513||id===536)keep('tower roof',([x,y,z])=>z-16.255-(y+7.3)*9.2/12.3)
   else if(id===674)split('western sill',[([x])=>-24.49-x,([x,y,z])=>2.27-z],[([x])=>-24.367-x,([x,y,z])=>z-2.27,([x,y,z])=>4.405-z],[([x])=>-24.442-x,([x,y,z])=>z-4.405,([x,y,z])=>4.535-z],[([x])=>-24.367-x,([x,y,z])=>z-4.535])
   else if(id>=676&&id<=680)keep('western wall',([x])=>(id===680?-24.046:-24.442)-x)
   else if(id>=682&&id<=686)keep('recess',([x])=>x+3.84)
   else if(id>=730&&id<=782&&(id-728)%8){
      let j=(id-730)%8/2,v=[6.8,11.5,16][j]
      split('stringcourse',[([x,y,z])=>v-.002-z],[([x,y,z])=>z-v-.202])
   }else if(id===814||id===893){
      let [l,h,z]=id===814?[-15.2,-12.5,3.7]:[14.775,17.525,3.9]
      split('door leaf',[([x])=>l-.004-x,([x,y,z])=>z-.606],[([x])=>x-h-.004,([x,y,z])=>z-.606],[([x])=>x-l+.004,([x])=>h+.004-x,([x,y,t])=>t-z-.004])
   }
   if(!keys.length){
      for(let f of g.arr)list.push({xyz:f.xyz.map(p=>plus(p,n,dx)),uv:f.uv,section:'window'+id})
   }else if(R.length){
      for(let f of g.arr)for(let j=0;j<3;j++)error=Math.max(error,Math.hypot(...sub(f.uv[j],uv(project(f.xyz[j])))))
      for(let [t,q]of R.entries()){
        if(q.length<3)continue
        let U=q.map(p=>uv(p).map(Math.fround))
        for(let f of planeTri98(q,U,id))list.push({xyz:f.map(j=>fn(q[j])),uv:f.map(j=>U[j]),section:'window'+id+'/'+t})
      }
   }
   info.push({id,start:base,faces:list.length-base,dx,reason:keys,affine:error})
 }
 return {info,list,hidden}
}
function rwLite119d(w,useSmall=6,useLarge=8){
 const plan=rwWin119d(w,true),rows=[],list=[],reductions=[]
 for(let row of plan.info){
    let id=row.id,v=plan.list.slice(row.start,row.start+row.faces),at=list.length
    if(row.faces===17&&id>=26&&id<=651){
       let k=id<490?useSmall:useLarge
       let points=v.flatMap(f=>f.xyz.map((p,i)=>({p,uv:f.uv[i]})))
       let P=hull98(points.map(e=>e.uv))
       assert(P.length===19,'window hull '+id)
       let key=P.reduce((a,b)=>a[1]>b[1]?a:b),I=P.indexOf(key)
       P=P.map((_,j)=>P[(j+I+9)%19])
       assert(P[10]===key)
       let ind=({6:[0,1,2,5,8,10,12,15,18],8:[0,1,2,4,6,8,10,12,14,16,18]})[k]
       assert(ind)
       let F=ind.map(j=>points.find(t=>t.uv===P[j])),U=F.map(f=>f.uv)
       for(let tri of planeTri98(U,U,id))list.push({xyz:tri.map(j=>F[j].p),uv:tri.map(j=>F[j].uv),section:'window'+id})
       let sum=L=>L.reduce((t,f)=>t+Math.hypot(...cross(sub(f.xyz[1],f.xyz[0]),sub(f.xyz[2],f.xyz[0])))/2,0)
       let old=sum(v),now=sum(list.slice(at))
       reductions.push({id,k,old,now,pct:100*(1-now/old)})
    }else list.push(...v)
    rows.push({...row,start:at,faces:list.length-at})
 }
 return {list,info:rows,hidden:plan.hidden,reductions}
}
function rwPlan119(out){
 const polygon=[[ -28.85,17],[31.15,17],[31.15,-7]]
 const R=(x,y,r,j)=>[x+r*Math.cos(j*Math.PI/4),y+r*Math.sin(j*Math.PI/4)]
 let k=Math.SQRT2-1
 polygon.push([18.15+3.15-1.3*k,-7])
 for(let j=0;j>=-4;j--)polygon.push(R(18.15,-8.3,3.15,j))
 polygon.push([18.15-3.15+1.3*k,-7],[1.15,-7],[1.15,-2],[-3.85,-2],[-3.85,-18],[-20.85,-18],[-20.85,-3-2.55+k])
 for(let j=-2;j>=-4;j--)polygon.push(R(-21.85,-3,2.55,j))
 polygon.push([-21.85-2.55+k,-2],[-28.85,-2])
 let active=polygon.slice()
 while(active.length>2){
    let best=-1,score=-1
    for(let i=0;i<active.length;i++){
       let a=active.at(i-1),b=active[i],c=active[(i+1)%active.length]
       if(orient98(a,b,c)>-1e-6)continue
       if(active.some(p=>p!==a&&p!==b&&p!==c&&Math.max(orient98(a,b,p),orient98(b,c,p),orient98(c,a,p))<1e-8))continue
       let d=-orient98(a,b,c)/Math.max(Math.hypot(...sub(b,a)),Math.hypot(...sub(c,b)),Math.hypot(...sub(c,a)))
       if(d>score){score=d;best=i}
    }
    assert(best>=0,'floor clipping')
    let P=[active.at(best-1),active[best],active[(best+1)%active.length]]
    out.push({xyz:P.map(q=>[...q,0]),uv:P.map(([x,y])=>[.5+x/95,.5-y/95]),section:'plinth',seed:2})
    active.splice(best,1)
 }
 return polygon
}
function rwFar119d(m,M){
 let out=[],stats={},fmain=groupFaces(m),F=planes(m),fm=[],g=groupFaces(M),at=0
 for(let h of fmain)for(let f of h.arr)fm[f.f]=h.first
 for(let f of F){
    const i=f.f,j=fm[i]
    if(j>=181||[46,51,56,61,66,71,76,81,86].includes(j))continue
    if([0,87,97].includes(j)&&f.n[2]<-.99&&Math.abs(f.xyz[0][2])<.00005)continue
    if([0,97].includes(j)&&f.n[2]>.999)continue
    if((j===121||j===127)&&Math.abs(f.n[2])>.9999)continue
    if(j===26&&f.n[1]>.9999&&Math.abs(f.n[2])<.0002||j===47&&f.n[0]>.9999||j===52&&f.n[1]<-.9999)continue
    let section=j===0?'facade':j===87?'turret':j===97?'tower':j===107?'slate':j<42?'roof'+j:j<=86?'dormer'+j:j===116?'porch':j<=127?'flue'+j:'post'+j
    let xyz=f.xyz.map(p=>p.map(v=>Math.abs(v)<.00005?0:v))
    if(j===127)xyz=xyz.map(([x,y,z])=>[x,y,z<22.21?22.055:z])
    out.push({xyz,uv:f.uv,section,seed:f.f})
 }
 function count(tag){stats[tag]=out.length-at;at=out.length}
 count('retained')
 const ring=rwPlan119(out)
 count('plinth')
 function group(i,part,seed,op,remove=null){
    let q=g.find(h=>h.first===i);assert(q,'component '+i)
    for(let f of q.arr){
      let xyz=f.xyz.map(p=>op?op(nd(p,5)):nd(p,5)).map(p=>p.map(x=>Math.abs(x)<.00005?0:x))
      if(remove&&remove(f,xyz))continue
      out.push({xyz,uv:f.uv,section:part+i,seed})
    }
 }
 for(let id of [10068,10080])group(id,'cap',133,null)
 count('caps')
 for(let id of [8523,9958])for(let j=0;j<4;j++)
    group(id+j*6,'steps',133,([x,y,z])=>[x,!j&&y<(id===8523?17.33:17.48)?16.996:y,z],
         (f,X)=>!j&&(X.every(p=>p[1]<17)||id===8523&&Math.abs(f.n[0])>.9999))
 count('treads')
 for(let id of [8438,8444,9940,9946,9952])group(id,'pier',133,([x,y,z])=>[x,id>=9940&&id<9952&&y<=17.05005?17:y,z],(f,X)=>id!==9952&&X.every(p=>Math.abs(p[1]-17)<.00005))
 count('pillars')
 for(let id of [5072,5078])group(id,'post',133,([x,y,z])=>[x,y,z<31?30.725:z],(f,X)=>id===5072&&f.n[2]<-.9999)
 count('cross')
 for(let id of [8437,9939])group(id,'door',181,([x,y,z])=>[x,17.017,z])
 count('doors')
 return {out,stats,ring}
}
function charts99(out){
 const faces=planes(surfaces15(out.map(f=>({...f,part:f.section})))),charts=[]
 for(let f of faces){
    let g=charts.find(h=>h.part===f.part&&dot(h.n,f.n)>.9999999&&Math.abs(dot(h.n,f.xyz[0])-h.c)<.00006)
    if(!g){
       let n=f.n,x=Math.abs(n[2])>.9999999?[1,0,0]:unit([-n[1],n[0],0])
       if(Math.abs(dot(x,n))>1e-10)x=unit(sub(x,mul(n,dot(x,n))))
       let y=unit(cross(n,x))
       let priority=n[2]<-.84?.28:n[2]>.98?.72:n[2]>.18?.85:/^(post|turret)/.test(f.part)?.72:/^steps|^porch$|^dormer/.test(f.part)?1.4:1
       if(f.part==='tower')priority=1.22
       if(f.part.startsWith('door'))priority=2.2
       if(f.part.startsWith('post50'))priority=1.7
       if(f.part.startsWith('steps'))priority=1.18
       if(f.part==='plinth')priority=.12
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


function rwBake119(entry,old,far,a,texture,ss=2){
 const O=planes(old),F=planes(far),S=scene32(entry),T=scene32(old),K=a.size,G=new Map(groupFaces(old).map(v=>[v.first,v.arr]))
 const tags=['BaseColor','MaskMap','Normal','Emissive'],near={},prior={},result={},stats={direct:0,backup:0,template:0,active:0,edge:0,unused:0,sourceRange:[1,0],parts:{}}
 let linear=Float64Array.from({length:256},(_,i)=>i<=10?i/(255*12.92):((i/255+.055)/1.055)**2.4)
 const encode=x=>x<=.0031308?x*3294.6:255*(1.055*Math.pow(x,1/2.4)-.055)
 for(let tag of tags){
    let c=tag==='MaskMap'?4:3,v=near[tag]=texture(tag,false,true),p=prior[tag]=texture(tag,false,false)
    assert(v.c===c&&p.c===c&&v.W===2048&&v.H===2048&&p.W===1024&&p.H===1024)
    let im=result[tag]=new Uint8Array(K*K*c)
    if(tag==='Normal'||tag==='MaskMap'){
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
    assert(id!==undefined,'missing template');return O[id]
 }
 for(let g of a.charts){
    let {x,y,w,h}=g.pos,polys=g.f.map(f=>({f:F[f.f],P:F[f.f].uv.map(([u,v])=>[u*K,(1-v)*K]),fallback:backup(g,f)}))
    const n=g.n,dir=mul(n,-1),cache=new Map(),r=stats.parts[g.part]??=[0,0,0]
    let small=/^post|^steps|^pier|^dormer/.test(g.part),reach=small?.15:g.part==='tower'||g.part==='turret'?.33:g.part==='facade'?.93:.42,depth=small?.27:.51
    for(let y0=y;y0<y+h;y0++)for(let x0=x;x0<x+w;x0++){
       let center=nearest65([x0+.5,y0+.5],polys)
       if(center.d>a.border+.66){stats.unused++;continue}
       let ratio=center.d>.83?1:ss,den=ratio*ratio
       if(ratio===1)stats.edge++;else stats.active++
       let accum=[0,0,0,0,0,0,0,0,0,0],N=[0,0,0]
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
          deposit(im.Emissive,uv,accum,7,false)
          let nn=[0,0,0];deposit(im.Normal,uv,nn,0,false)
          let code=1e6*f.f+(im===near?0:500000)+src.f
          if(!cache.has(code))cache.set(code,orient67(src,f))
          let e=cache.get(code),dx=nn[0]-128,dy=nn[1]-128
          N[0]+=e[0]*dx+e[1]*dy;N[1]+=e[2]*dx+e[3]*dy;N[2]+=nn[2]-128
       }
       let offset=y0*K+x0,norm=unit(N),col=v=>Math.max(0,Math.min(255,Math.round(v)))
       for(let k=0;k<3;k++){
         result.BaseColor[3*offset+k]=col(encode(accum[k]/den))
         result.Emissive[3*offset+k]=col(accum[k+7]/den)
         result.Normal[3*offset+k]=col(128+norm[k]*127)
       }
       for(let k=0;k<4;k++)result.MaskMap[4*offset+k]=col(accum[k+3]/den)
    }
 }
 assert(stats.direct+stats.backup+stats.template===stats.active*ss*ss+stats.edge)
 return {stats,result}
}

function rwProbe119(m,w,projected=false){
 const S=scene32(m),V=scene32(w),south=[0,-1,0],up=[0,0,1],down=[0,0,-1],stats=A=>A.length?quant(A,[0,.05,.5,.95,1],6):null
 let treads=[],entrance=[],flues=[],posts=[],cross={}
 for(let [x,y,jamb,threshold]of [[-13.85,17.975,17.14,3.70],[16.15,18.125,17.18,3.90]]){
    for(let k=0;k<4;k++){
       let z=.60-.12*k,Y=y+.30*k,H=[],ready=0
       for(let i=0;i<67;i++)for(let j=0;j<29;j++){
          let a=x+(i+.317)*3.8/67-1.9,b=Y-(j+.271)*.295/29
          let q=S.intersect([a,b,.72],down,.8)
          if(q.i<0)continue
          let h=.72-q.d;H.push(h)
          if(Math.abs(h-z)<.0001)ready++
       }
       treads.push({x,k,z,n:67*29,ready,heights:stats(H)})
    }
    let landing=0,open=0,glazing=0,leaves=[],backs=0,flat=0,trim=0,cropped=0
    for(let i=0;i<67;i++)for(let j=0;j<61;j++){
       let a=x+((i+.276)/67-.5)*2.59,b=jamb+.003+(j+.571)/61*(y-.31-jamb)
       let q=S.intersect([a,b,.615],down,.028,f=>f.n[2]>.995)
       if(q.i>=0&&Math.abs(q.d-.015)<.0001)landing++
       let z=.625+(j+.391)/61*(threshold-.65),p=[a,17.635,z]
       let A=S.intersect(p,south,.659),B=V.intersect(p,south,.659)
       if(A.i<0)open++
       else{
         let l=p[1]-A.d
         leaves.push(l)
         if(l>=jamb-.001&&l<=jamb+.001||l>=17.016&&l<=17.018)backs++
         else if(l>17.20)trim++
         else if(l<17.003)flat++
         if(z>=1.301&&z<=1.499&&Math.abs(17.24-l)<.0002)cropped++
       }
       if(B.i>=0&&(A.i<0||B.d<A.d))glazing++
    }
    entrance.push({x,expected_jamb:jamb,head:threshold,n:67*61,landing,open,glazing,backs,trim,flat,cropped,leaves:stats(leaves)})
 }
 for(let [x,y]of [[-5.85,9],[-12.85,-11]]){
    let bottom=projected?Math.min(...planes(m).flatMap(f=>f.xyz).filter(([u,v,z])=>Math.abs(Math.abs(u-x)-.55)<.0001&&Math.abs(Math.abs(v-y)-.6)<.0001&&z>22&&z<22.4).map(p=>p[2])):null
    let cap=0,above=[],seat=0,bare=0,decks=[],valid=0,plinth=[]
    for(let i=0;i<45;i++)for(let j=0;j<51;j++){
       let a=x+((i+.261)/45-.5)*1.0995,b=y+((j+.367)/51-.5)*1.1995
       let Q=S.intersect([a,b,26.02],down,.32,f=>f.n[2]>.97)
       if(Q.i>=0){cap++;above.push(26.02-Q.d)}
       let D=S.intersect([a,b,24.3],down,2.95,f=>f.n[2]>.32&&f.n[2]<.97)
       if(D.i>=0){
         let base=S.intersect([a,b,21.91],up,.34,f=>f.n[2]<-.9999)
         let lo=base.i>=0?21.91+base.d:(projected?bottom:NaN)
         assert(isFinite(lo),'stack datum');plinth.push(lo);let d=24.3-D.d-lo;valid++;decks.push(d)
         if(d<-.00003)bare++;else seat++
       }
    }
    flues.push({x,y,n:45*51,cap,top:stats(above),seat,valid,bare,base:stats(plinth),overlap:stats(decks)})
 }
 for(let k=0;k<8;k++){
    let x=-21.85+2.55*Math.cos(k*Math.PI/4),y=-3+2.55*Math.sin(k*Math.PI/4),cap=0,seat=0
    for(let i=0;i<24;i++)for(let j=0;j<24;j++){
       let a=x+((i+.393)/24-.5)*.602,b=y+((j+.349)/24-.5)*.602
       let T=S.intersect([a,b,27.965],down,.09,f=>f.n[2]>.98)
       if(T.i>=0)cap++
       let G=S.intersect([a,b,27.02],down,.045,f=>f.n[2]>.98)
       if(G.i>=0)seat++
    }
    posts.push({k,x,y,n:576,cap,seat})
 }
 let [tip,roof,stem,seat,tee]=[0,0,0,0,0],depth=[]
 let foot=projected?Math.min(...planes(m).flatMap(f=>f.xyz).filter(([u,v,z])=>Math.abs(Math.abs(u-18.15)+Math.abs(v+8.30)-.06)<.0001&&z>30.5&&z<30.93).map(p=>p[2])):null
 if(projected)assert(isFinite(foot))
 for(let i=0;i<57;i++)for(let j=0;j<53;j++){
    let dx=((i+.371)/57-.5)*.11999,dy=((j+.486)/53-.5)*.11999,x=18.15+(dx+dy)*.499,y=-8.30+(dx-dy)*.499
    let A=S.intersect([x,y,31.68],down,.09),B=S.intersect([x,y,31.01],down,.45,f=>f.n[2]>.1&&f.n[2]<.9),C=S.intersect([x,y,30.52],up,.43,f=>f.n[2]<-.98)
    if(A.i>=0)tip++
    if(B.i>=0)roof++
    if(C.i>=0)stem++;else if(projected)C.d=foot-30.52
    if(B.i>=0&&(C.i>=0||projected)){
       let d=.49-B.d-C.d
       if(d>-.0001)seat++
       depth.push(d)
    }
    x=18.15+((i+.371)/57-.5)*.4399;y=-8.30+dy
    if(S.intersect([x,y,31.53],down,.18,f=>f.n[2]>.68&&f.n[2]<.76).i>=0)tee++
 }
 cross={open_ends:projected,n:57*53,tip,tee,roof,stem,seat,overlap:stats(depth)}
 return {treads,entrance,flues,posts,cross}
}
function relay119(w,v,plan){
 let Q=planes(v),groups=new Map(groupFaces(w).map(g=>[g.first,g.arr])),stats={count:0,missing:0,maxUV:0,centres:0,maxCentreUV:0,maxDepth:0}
 for(let a of plan.info){
    if(!a.faces)continue
    let L=groups.get(a.id),axis=L[0].n
    for(let j=a.start;j<a.start+a.faces;j++){
       const q=Q[j]
       for(let k=0;k<4;k++){
         let p=plus(k===3?rayBlend32(q.xyz,1/3,1/3):q.xyz[k],axis,-a.dx)
         let val=k===3?rayBlend32(q.uv,1/3,1/3):q.uv[k],best=Infinity,depth=Infinity
         for(let f of L){
            let [o,r,s]=f.xyz,u=sub(r,o),v=sub(s,o),h=sub(p,o),n=unit(cross(u,v)),d=dot(cross(u,v),n)
            let tx=dot(cross(h,v),n)/d,ty=dot(cross(u,h),n)/d
            if(tx<-.0005||ty<-.0005||tx+ty>1.0005)continue
            let projected=f.uv[0].map((z,i)=>z+tx*(f.uv[1][i]-z)+ty*(f.uv[2][i]-z))
            let error=Math.hypot(...sub(val,projected))
            if(error<best){best=error;depth=Math.abs(dot(h,n))}
         }
         if(!isFinite(best)){stats.missing++;continue}
         if(k===3){stats.centres++;stats.maxCentreUV=Math.max(stats.maxCentreUV,best)}
         else{stats.count++;stats.maxUV=Math.max(stats.maxUV,best)}
         stats.maxDepth=Math.max(stats.maxDepth,depth)
       }
    }
 }
 return stats
}
function back119(m,w,info,limit=.035){
 let F=planes(w),id=[]
 for(let g of info)for(let j=0;j<g.faces;j++)id[g.start+j]=g.id
 let T=scene32(m),backs={}
 for(let f of F)for(let [a,b]of [[.51,.41],[.01,.02],[.05,.94],[.928,.054],[.333,.34]]){
     let p=rayBlend32(f.xyz,a,b),g=T.intersect(p,mul(f.n,-1),Math.max(.25,limit+.001))
     let h=backs[id[f.f]]??={n:0,far:0,flat:0,l:1,h:0,eg:null}
     h.n++;if(g.i<0||g.d>limit){h.far++;h.eg=nd(p,4)}
     if(g.d<.001)h.flat++
     if(g.i>=0){h.l=Math.min(h.l,g.d);h.h=Math.max(h.h,g.d)}
 }
 let counts=Object.values(backs).reduce((s,q)=>[s[0]+q.n,s[1]+q.far,s[2]+q.flat,Math.min(s[3],q.l),Math.max(s[4],q.h)],[0,0,0,1,0])
 return {backs,counts}
}
// Limit changes to rectangular panes with the same flat opening in L0 and L1.
// From the actual pane, trace normal rays through the surrounding local frame.
// Leave 2 mm inside the measured occlusion on each trimmed side.
function fitAperture120(source,plan,near,mid,oldplan){
 let G=new Map(groupFaces(source).map(g=>[g.first,g.arr])),snap=new Map(oldplan.info.map(h=>[h.id,h]))
 let S=[scene32(mid),scene32(near)],fit=[],tested=0
 for(let row of plan.info){
    let g=G.get(row.id),p=snap.get(row.id)
    if(!p||!p.faces||g.length!==2||row.faces!==2||p.faces!==2||row.reason.length)continue
    const n=g[0].n,X=unit([-n[1],n[0],0]),Z=[0,0,1],Y=mul(n,g[0].w),proj=q=>[dot(q,X),q[2]],lift=u=>plus(plus(Y,X,u[0]),Z,u[1])
    let [a,b]=limits(g.flatMap(f=>f.xyz.map(proj).flat()),2),span=sub(b,a)
    if(span.some(t=>t<.12)||g.some(f=>f.xyz.some(q=>proj(q).some((t,k)=>Math.min(Math.abs(t-a[k]),Math.abs(t-b[k]))>.00002))))continue
    tested++
    let cuts=[]
    for(let j=0;j<4;j++){
       let h=j>>1,r=1-h,end=j%2
       function blocked(d){
          for(let test of S)for(let x=0;x<25;x++){
             let uv=[]
             uv[h]=end?b[h]-d:a[h]+d
             uv[r]=a[r]+(x+.427)/25*span[r]
             let aim=plus(lift(uv),n,p.dx+.00045)
             if(test.intersect(aim,n,.285).i<0)return false
          }
          return true
       }
       let step=.005,T=Math.min(.146,span[h]*.103),bound=0
       for(let d=.0006;d<T&&blocked(d);d+=step)bound=d
       if(bound>0){
         let L=bound,H=Math.min(T,bound+step)
         for(let k=0;k<6;k++){let x=(L+H)/2;if(blocked(x))L=x;else H=x}
         bound=Math.floor(1000*(L-.002))/1000
       }
       cuts.push(bound>.003?bound:0)
    }
    if(!cuts.some(v=>v))continue
    let [A,B]=limits(g.flatMap(f=>f.uv.flat()),2)
    let uv=p=>p.map((v,k)=>A[k]+(v-a[k])/span[k]*(B[k]-A[k]))
    let error=Math.max(...g.flatMap(f=>f.xyz.map((q,i)=>Math.hypot(...sub(uv(proj(q)),f.uv[i])))))
    assert(error<1e-5,'non-affine '+row.id)
    for(let k=0;k<2;k++){
       let f=plan.list[row.start+k],R=f.xyz.map(q=>proj(q).map((v,j)=>Math.min(b[j]-cuts[2*j+1],Math.max(a[j]+cuts[2*j],v))))
       f.xyz=R.map(v=>plus(lift(v),n,row.dx))
       f.uv=R.map(v=>uv(v).map(Math.fround))
    }
    let ratio=(1-(cuts[0]+cuts[1])/span[0])*(1-(cuts[2]+cuts[3])/span[1])
    row.reason=['frame edge'];row.affine=error
    fit.push({id:row.id,cuts,ratio})
 }
 plan.fit={fit,tested}
 return plan
}
// Back-project in UV space so slightly nonplanar source quads retain the
// position of the correct source triangle before the normal offset.
function frame120(w,plan,fit,fraction=1,extra=0){
 let groups=new Map(groupFaces(w).map(g=>[g.first,g.arr]))
 for(let [j,p]of plan.info.entries()){
    let frame=fit.fit.find(h=>h.id===p.id)
    if(!frame)continue
    let g=groups.get(p.id),n=g[0].n,X=unit([-n[1],n[0],0])
    let [a,b]=limits(g.flatMap(f=>f.xyz.flatMap(q=>[dot(q,X),q[2]])),2)
    let [A,B]=limits(g.flatMap(f=>f.uv.flat()),2)
    let bound=frame.cuts.map((l,i)=>Math.min(l*fraction,.025*(b[i>>1]-a[i>>1]))/(b[i>>1]-a[i>>1]))
    let L=A.map((v,i)=>v+bound[2*i]*(B[i]-v)),H=B.map((v,i)=>v-bound[2*i+1]*(v-A[i]))
    function pt(uv){
       for(let f of g){
          let [o,u,v]=f.uv,t=orient98(o,u,v),s=orient98(o,uv,v)/t,r=orient98(o,u,uv)/t
          if(Math.min(s,r,1-s-r)>-.00001)return plus(rayBlend32(f.xyz,s,r),n,p.dx)
       }
       throw Error('interpolation '+p.id)
    }
    p.dx+=extra
    for(let k=p.start;k<p.start+2;k++){
       let x=plan.list[k]
       x.uv=x.uv.map(q=>q.map((v,i)=>Math.fround(v<(A[i]+B[i])/2?L[i]:H[i])))
       x.xyz=x.uv.map(pt)
    }
    p.reason=['frame']
    p.insets=bound
 }
 plan.fit=fit
 return plan
}
function rwFinish119(get){
 const w=get(1,'_Win'),p=rwLite119d(w),A=get(0,'',true),B=get(1,'',true)
 const fit=fitAperture120(w,rwLite119d(w),A,B,rwWin119d(w)).fit
 return frame120(w,p,fit,0.75,0.009)
}
function rwProof119(get,t){
 let A=get(t),B=get(t,'',true),W=get(t,'_Win'),V=get(t,'_Win',true),w=get(1,'_Win')
 const plan=t===2?rwFinish119(get):rwWin119d(w)
 const model=t===2?rwFar119d(A,get(1)):rwBody119d(A,t)
 let vertex=recheck67(t===2?unwrap99(model,8.2,1024,6).out:model.out,B),window=recheck67(plan.list,V)
 verifyWriter(A,t===2?unwrap99(model,8.2,1024,6).out:model.out,B)
 verifyWriter(W,plan.list,V)
 let before=eCheck111(A,W),after=eCheck111(B,V)
 let support=[rwProbe119(A,W),rwProbe119(B,V,t===2)]
 let orientation=edge111(B),precision=float94(B),glass=back119(B,V,plan.info)
 let relay=relay119(t===2?w:W,V,plan),counts=glass.counts
 assert(!after.crossings&&!after.glass&&!after.contacts.same_count&&!after.contactsWin.same_count,'intersections '+t)
 assert(Object.values(after.windowUV).every(q=>!q.intersections&&!q.zeros&&!q.inv&&!q.small),'charts '+t)
 assert(!precision.zero&&!precision.nr&&!precision.uv&&!orientation.length,'precision '+t)
 assert(!counts[1]&&!counts[2]&&counts[0]===V.t.length/3*5,'backs '+t)
 assert(!relay.missing&&relay.count===V.t.length&&relay.maxUV<1e-6&&relay.maxCentreUV<1e-6&&relay.maxDepth<.00001,'transfer '+t)
 let h=support[1]
 assert(h.treads.every(x=>x.ready===x.n)&&h.entrance.every(v=>!v.open&&!v.glazing&&v.landing===v.n),'portals '+t)
 assert(h.flues.every(v=>v.seat===v.n&&v.cap===v.n&&v.top[0]>25.9099)&&support[0].flues[1].bare>0,'stack '+t)
 assert(h.posts.every(v=>v.cap===v.n&&v.seat>0),'merlons '+t)
 assert(['tip','tee','roof','seat'].every(k=>h.cross[k]===h.cross.n),'crown '+t)
 let builds={counts:model.stats,clip:model.passes||[],fix:model.fix||[]}
 return {vertex,window,before,after,edgeCounts:[A,B].map(countEdges120),support,precision,orientation,glass,counts,relay,builds}
}
function rwStats119(get){
 const A=[0,1,2].map(t=>get(t)),B=A.map((_,t)=>get(t,'',true)),W=A.map((_,t)=>get(t,'_Win')),V=A.map((_,t)=>get(t,'_Win',true))
 let plan=rwWin119d(W[1]),far=rwFinish119(get)
 assert(planes(B[2]).length<=500)
 const dir=round111().map(q=>({...q,w:76,W:476,H:366,origin:[0,0,13]}))
 let effect=[0,1].map(t=>clEffect118(A[t],B[t],W[t],V[t],plan,dir))
 let visible=outside111(B[2],V[2],dir)
 let windowIds=far.info.filter(v=>v.faces).map(q=>({id:q.id,start:q.start,segments:Object.entries(visible).filter(([k])=>k>=q.start&&k<q.start+q.faces).map(([k,v])=>[+k,v.seen,v.angles,v.best])}))
 let panes={directions:dir.length,effect,windowIds,hidden:plan.hidden,full:plan.info,distant:far.info,arches:far.reductions,fit:far.fit||null}
 const seq=(v,u)=>v.flatMap((m,i)=>[m,u[i]])
 let M=seq(A,B),X=seq(W,V),config={origin:[0,0,13],w:78,W:438,H:338,rings:[0,15,36,60]}
 let transitions=exterior111(M,X,['near','near'],config)
 let grid=gridSpec(M),geom={spacing:grid.step,shell:contourStats(M,grid,[[0,2],[1,3],[2,4],[3,5]],[.0163,.133,.221,.331,.429,.56,.94,1.34,2.14,3.41,4.47,6.71,11.95,14.6,16.25,18.305,21.51,22.83,25.45,25.855,27.30,30.56,31.35])}
 geom.grid=[[.321752,.64196],[.75,.195],[.149,.51],[.119,.923]].map((off,i)=>{
   let G=gridSpec(M,off)
   return {G,source:gridSurvey(A,G,!i),result:gridSurvey(B,G,!i)}
 })
 const angles=sweep111(16,[0,6,17,33,52,74,89],77,[0,0,13],456,342)
 const check=M.map(m=>fastViews111(m,angles,12))
 const oblique=fastViews111(B[2],sweep111(32,[0,1,7,17,35,52,72,80,87],76,[0,0,13],531,416),15)
 return {panes,geom,config,transitions,angles,check,oblique}
}
// Common views use the transition grid. Twenty-two and a half degree
// rotations are sampled at four further elevations to check stability.
function frameSweep120(get){
 const origin=[0,0,13]
 const common=[0,15,36,60].flatMap(el=>Array.from({length:8},(_,i)=>({az:i*45,el,w:78,W:438,H:338,origin})))
 const extra=[4,21,43,65].flatMap(el=>Array.from({length:16},(_,i)=>({az:11.25+i*22.5,el,w:78,W:438,H:338,origin})))
 const W=get(1,'_Win'),A=get(0,'',true),M=get(1,'',true),B=get(2,'',true),V=get(1,'_Win',true)
 const configs=[[0,0],[.25,0],[.5,0],[.75,0],[.5,.009],[.75,.009],[.5,-.005]]
 const fit=fitAperture120(W,rwLite119d(W),A,M,rwWin119d(W)).fit
 let windows=configs.map(([fraction,extra],j)=>{
    if(j===5)return get(2,'_Win',true)
    const plan=frame120(W,rwLite119d(W),fit,fraction,extra)
    return writeMesh(get(2,'_Win'),plan.list)
 })
 const cams=common.concat(extra)
 let D=cams.map(c=>{
    let cam=camera34(c),view=m=>screen52(m,cam,{front:true})
    let base={body:view(M),windows:view(V)},body=view(B)
    return windows.map(v=>screen35(base,{body,windows:view(v)},true).iou)
 })
 const summary=[D.slice(0,32),D.slice(32)].map(rows=>configs.map((_,j)=>{
    let a=rows.map(v=>v[j])
    return [a.reduce((s,v)=>s+v,0)/a.length,Math.min(...a),rows.filter(v=>v[j]<v[0]).length]
 }))
 return {configs,cams,D,summary}
}
function measure35(info,get,texture){
 let details=[0,1,2].map(t=>rwProof119(get,t)),survey=rwStats119(get)
 const atlas=unwrap99(rwFar119d(get(2),get(1)),8.2,1024,6)
 let maps=verifyMaps(info,rwBake119(get(0,'',true),get(2),get(2,'',true),atlas,texture,3),texture,3)
 return {details,...survey,maps,choices:frameSweep120(get)}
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

