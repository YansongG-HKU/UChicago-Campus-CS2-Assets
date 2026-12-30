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
function visibleLoss34(m,cut,spec){
 let active=new Set(cut),drop={faces:planes(m).filter(g=>active.has(g.f))},left={faces:planes(m).filter(g=>!active.has(g.f))},results=[]
 for(let cam of spec){
    let camera=camera34(cam)
    let a=raster34(drop,camera,{front:true}),b=raster34(left,camera,{front:true}),loss=0,area=0,flat=0,worst=0,change={},missing=0
    for(let i=0;i<a.ids.length;i++)if(a.ids[i]>=0){
       area++
       let d=a.depth[i]-b.depth[i];if(d>1.e-5){loss++;let f=a.ids[i];change[f]=(change[f]||0)+1;if(!isFinite(d))missing++;else worst=Math.max(d,worst)}
       else if(Math.abs(d)<.00001)flat++
    }
    results.push({az:cam.az,el:cam.el,cover:area,loss,missing,flat,worst,change})
 }
 return results
}
function contact34(m,mode='both'){
 let e=new Map(),q=planes(m)
 for(let f of q)for(let j=0;j<3;j++){
   let p=f.xyz[j],r=f.xyz[(j+1)%3],a=nd(p,5).join('/'),b=nd(r,5).join('/'),k=a<b?a+'|'+b:b+'|'+a
   if(!e.has(k))e.set(k,[]);e.get(k).push([f.f,p,r,a<b?1:-1])
 }
 return [...e.values()]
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
function planeSet34(m,layer){
 let fs=planes(m),ts=val(m.g,'LayerElementTangent/Tangents'),bs=val(m.g,'LayerElementBinormal/Binormals')
 return fs.map(f=>[f.xyz,f.uv,face33(m,f).nrm,ts&&Array.from(ts.subarray(9*f.f,9*(f.f+1))),bs&&Array.from(bs.subarray(9*f.f,9*(f.f+1)))])
}
function keep34(m,b,removed,start=0){
 let ids=new Set(removed),old=planeSet34(m).filter((_,i)=>!ids.has(i)),next=planeSet34(b).slice(start,start+old.length)
 assert(old.length===next.length&&old.every((g,i)=>JSON.stringify(g)===JSON.stringify(next[i])),'retained array change')
 return old.length
}
function images34(m) {
 let refs=new Set()
 function walk(n){
   for(let s of n.props||[])if(typeof s==='string'&&s.toLowerCase().endsWith('.png')){assert(!s.includes('\\')&&!s.includes('/'),'absolute image');refs.add(s)}
   for(let v of n.nodes||[])walk(v)
 }
 walk(m.doc);return [...refs].sort()
}
function range34(x1,x2,n){return Array.from({length:n},(_,i)=>x1+(x2-x1)*(i+.5)/n)}
function back34(m,w,d=8){
 let s=scene32(m),pts=[],flat=0,no=0,min=Infinity,max=0,dirs=[],snapped=0
 for(let g of planes(w)){
   for(let i=0;i<d;i++)for(let j=0;j<d-i;j++){
      let u=(i+.3333333)/d,v=(j+.3333333)/d,p=rayBlend32(g.xyz,u,v)
      let q=s.intersect(p,mul(g.n,-1),2.1)
      let front=s.intersect(p,g.n,.7)
      if(q.i===-1)no++;else{
        min=Math.min(q.d,min);max=Math.max(q.d,max);pts.push(q.d);if(q.d<.001)flat++
      }
      if(front.i!==-1)snapped++
      dirs.push(q.i<0?null:+q.d.toFixed(6))
   }
 }
 return {data:dirs,summary:{positions:dirs.length,gap_m:quant(pts,[0,.05,.5,.95,1],7),lt1mm:flat,missing:no,forward_70cm:snapped}}
}
function pairedBack34(a,b,wa,wb,degree=8){
 let x=back34(a,wa,degree),y=back34(b,wb,degree)
 let changes=0,diffs=[]
 if(x.data.length===y.data.length)for(let [j,v]of x.data.entries()){let u=y.data[j];if(v!=null&&u!=null&&Math.abs(u-v)>.00001){diffs.push(u-v);changes++}}
 return {original:x.summary,trial:y.summary,changed:changes,delta_m:quant(diffs)}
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
function rle35(d,compress=true){
 assert(d.length>0&&d.length<2e8)
 let fields=[Uint8Array.of(40,181,47,253,160),le32(d.length)],count=0,b=0
 function part(a,e,rle=false){
  for(let i=a;i<e;){
   let n=Math.min(131072,e-i)
   fields.push(le32((n<<3)|(rle?2:0)|(i+n===d.length?1:0)).subarray(0,3),d.subarray(i,i+(rle?1:n)))
   i+=n;count++
  }
 }
 if(compress)for(let i=0;i<d.length;){
    let j=i+1;while(j<d.length&&d[j]===d[i])j++
    if(j-i>22){part(b,i);part(i,j,true);b=j}
    i=j
 }
 part(b,d.length)
 let z=link32(fields),u=zread32(z)
 assert(u.length===d.length&&u.every((v,j)=>v===d[j]),'decode of '+count)
 return z
}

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

function maps35(m,get,start,end){
 let report={}
 for(let tag of ['BaseColor','ControlMask','Emissive','MaskMap','Normal']){
  let t=get(tag),total=0,lo=new Array(t.c).fill(255),hi=new Array(t.c).fill(0),acc=new Array(t.c).fill(0)
  for(let f of planes(m).slice(start,end)){
   let q=f.uv.map(x=>x.map(Math.f16round))
   for(let i=0;i<=12;i++)for(let j=0;j<=12-i;j++){
      let t1=t.sample(...rayBlend32(q,i/12,j/12))
      for(let k=0;k<t.c;k++){lo[k]=Math.min(lo[k],t1[k]);hi[k]=Math.max(hi[k],t1[k]);acc[k]+=t1[k]}total++
   }
  }
  report[tag]={size:[t.W,t.H,t.c],total,min:nd(lo,3),max:nd(hi,3),mean:nd(mul(acc,1/total),3)}
 }
 return report
}
function max37(a,b){let m=0;for(let i=0;i<a.length;i++)m=Math.max(m,Math.abs(a[i]-b[i]));return m}
function rayAudit37(old,newM){
 let row=[]
 let sample=[[1/3,1/3],[.12,.12],[.76,.12],[.12,.76]]
 for(let [a,b] of [[1,0],[2,0],[2,1],[0,2]]){
   let x=scene32(old[b]),y=scene32(newM[b]),z=scene32(newM[a])
   let info={from:a,to:b,total:0,unmatched:0,new_unmatched:0,lost_area:0,offset_area:0,invalid_after:0,old_error_area:0,new_error_area:0,max_delta:0,stations:0,missed_source:0,max_source_m:0,max_source_uv:0}
   let uv=(f,t,s)=>rayBlend32(f.uv.map(q=>q.map(Math.fround)),t,s)
   for(let f of planes(old[a]))for(let [r,s]of sample){
       let p=rayBlend32(f.xyz,r,s),u=x.closest(p,f.n,2.1,.97),v=y.closest(p,f.n,2.1,.97),g=z.closest(p,f.n,.00012,.999)
       let w=f.area/4;info.total+=w;info.stations++
       if(g.i<0){info.missed_source+=w;continue}
       info.max_source_m=Math.max(info.max_source_m,Math.abs(g.d))
       let f0=uv(f,r,s),f1=uv(g.f,g.u,g.v)
       info.max_source_uv=Math.max(info.max_source_uv,max37(f0,f1))
       if(u.i<0){info.unmatched+=w;continue}
       if(v.i<0){info.new_unmatched+=w;continue}
       let d0=sub(f0,uv(u.f,u.u,u.v)),d1=sub(f1,uv(v.f,v.u,v.v)),oldBad=max37(d0,[0,0])>.0001,newBad=max37(d1,[0,0])>.0001,e=max37(d0,d1)
       if(oldBad)info.old_error_area+=w
       if(newBad)info.new_error_area+=w
       if(newBad&&!oldBad)info.lost_area+=w
       if(e>.0001)info.offset_area+=w
       if(e>.0001||newBad&&!oldBad)info.invalid_after++
       info.max_delta=Math.max(info.max_delta,e)
   }
   for(let k of Object.keys(info))if(typeof info[k]==='number')info[k]=+info[k].toFixed(10)
   row.push(info)
 }
 return row
}
function issue37(flat,u=1){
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
       let v=overlap34(a.q,b.q)/(u*u)
       if(v>1.e-9){totals.intersections++;totals.max_area=Math.max(totals.max_area,v);bad.add(a.i);bad.add(b.i);pairs.push([a.i,b.i])}
   }
 }
 return {totals,bad,pairs}
}

function audit38(m){
 let faces=planes(m).map(g=>({sign:Math.sign(ar(g.uv)),l:0,uv:g.uv.map(p=>p.map(Math.fround))}))
 return {raw:issue37(faces).totals,half:issue37(faces.map(g=>({...g,q:g.uv.map(v=>v.map(Math.f16round))}))).totals}
}
function checkWindows38(before,after,room=true) {
 // Interpolate in both directions at corners inside each triangle and at interior points.
 let data=[],a=planes(before),b=planes(after),shift=0
 for(let [src,dst] of [[before,after],[after,before]]){
   let added=0,missing=0,missedArea=0,mismatch=0,uv_jump=0,n_flip=0,room_change=0,samples=0,xyz=0,uv=0
   let scene=scene32(dst)
   for(let g of planes(src)){
     if(src===after&&g.f>=planes(after).length-(after.appended||0)){added++;continue}
     for(let [x,y] of [[1/3,1/3],[.12,.12],[.76,.12],[.12,.76],[.001,.001],[.998,.001],[.001,.998]]){
       let pos=rayBlend32(g.xyz,x,y),q=rayBlend32(g.uv,x,y),z=scene.closest(pos,g.n,.00008,.99999)
       samples++
       if(z.i<0){missing++;missedArea+=g.area/7;continue}
       xyz=Math.max(xyz,Math.abs(z.d))
       let u=rayBlend32(z.f.uv,z.u,z.v),delta=max37(q,u)
       if(ar(g.uv)*ar(z.f.uv)<0)n_flip++
       uv=Math.max(uv,delta);if(delta>.00121)mismatch++
       if(room&&u.some((v,i)=>Math.floor(v*5)!==Math.floor(q[i]*5)))room_change++
     }
   }
   data.push({samples,added,missing,missedArea,mismatch,n_flip,room_change,xyz,uv})
 }
 return data
}
function verify38(a,b,room=true){
 let layers=[]
 for(let [j,m] of a.entries()){
    let n=b[j]
    let original=audit38(m),trial=audit38(n)
    let probes=m.sha===n.sha?null:checkWindows38(m,n,room)
    layers.push({original,trial,probes})
 }
 return {layers,projections:room?rayAudit37(a,b):null}
}
function distance44(p,m,n,span=.00005){
 let best=Infinity,face=-1,bz=0
 for(let f of planes(m)){
   if(dot(f.n,n)<.99999)continue
   for(let i=0;i<3;i++){
     let a=f.xyz[i],b=f.xyz[(i+1)%3],v=sub(b,a),u=Math.min(1,Math.max(0,dot(sub(p,a),v)/dot(v,v)))
     let d=Math.hypot(...sub(p,plus(a,v,u)))
     if(d<best){best=d;face=f.f;bz=u}
   }
 }
 return {face,bz,distance:best}
}
function missed44(before,after,room){
 let fallback=[]
 for(let [a,b,dir]of [[before,after,1],[after,before,-1]]){
   let dst=scene32(b)
   for(let f of planes(a))for(let [x,y]of [[1/3,1/3],[.12,.12],[.76,.12],[.12,.76],[.001,.001],[.998,.001],[.001,.998]]){
      let p=rayBlend32(f.xyz,x,y),h=dst.closest(p,f.n,.00008,.99999)
      if(h.i>=0)continue
      let {face,bz,distance}=distance44(p,b,f.n),dest=planes(b)[face],pos=rayBlend32(f.uv,x,y)
      assert(dest&&distance<.00002,'open join '+[f.f,distance])
      let best=Infinity,drift=Infinity
      for(let i=0;i<3;i++){
         let w=plus(dest.xyz[i],sub(dest.xyz[(i+1)%3],dest.xyz[i]),bz),d=Math.hypot(...sub(w,p))
         if(d>=best)continue
         best=d;drift=max37(pos,plus(dest.uv[i],sub(dest.uv[(i+1)%3],dest.uv[i]),bz))
      }
      assert(drift<.00121,'boundary drift')
      fallback.push({direction:dir,src:f.f,dst:face,at:nd(p,8),distance,drift})
   }
 }
 return fallback
}
function batch44(before,after,room){
 let result=verify38(before,after,room)
 for(let [i,g]of result.layers.entries()){
    for(let t of [g.trial.raw,g.trial.half])assert(t.small+t.inv+t.intersections===0,'UV data '+i)
    for(let q of g.probes||[])assert(q.room_change===0&&q.n_flip===0&&q.mismatch===0&&q.uv<.00121,'UV or orientation '+i)
    if(g.probes?.some(q=>q.missing>0))g.boundary=missed44(before[i],after[i],room)
    g.surface_m2=[before[i],after[i]].map(m=>planes(m).reduce((a,f)=>a+f.area,0))
 }
 for(let q of result.projections||[])assert(!q.lost_area&&!q.new_unmatched&&!q.missed_source&&!q.invalid_after&&q.max_delta<=.0001,'LOD change '+JSON.stringify(q))
 return result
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
function nodes53(m,group){
 let n=group.arr.length/12,fs=planes(m),points=[],radii=[]
 assert(Number.isInteger(n))
 function center(triangle){
    let [p,q,r]=triangle.xyz,edges=[[p,q],[q,r],[r,p]].map(([a,b])=>[Math.hypot(...sub(a,b)),mul(add(a,b),.5)]).sort((a,b)=>b[0]-a[0])
    radii.push(edges[0][0]/2)
    return edges[0][1]
 }
 for(let i=0;i<n;i++){
   let a=center(fs[group.first+6*i]),b=center(fs[group.first+6*i+1])
   if(!i)points.push(a)
   else assert(Math.hypot(...sub(a,points.at(-1)))<.00005,'broken path '+group.first)
   points.push(b)
 }
 let cyclic=Math.hypot(...sub(points[0],points.at(-1)))<.00005
 if(cyclic)points.pop()
 assert(Math.max(...radii)-Math.min(...radii)<.00001)
 let radius=+quant(radii,[.5],5)[0]
 return {pts:points.map(p=>nd(p,6)),radius,cyclic,segments:n}
}
function sweep53(path,section,opts={}){
 let {pts,radius,cyclic}=path,n=pts.length,num=cyclic?n:n-1,out=[],rings=[],X=[1,0,0],dirs=Array.from({length:num},(_,j)=>unit(sub(pts[(j+1)%n],pts[j]))),data=[]
 for(let i=0;i<n;i++){
   let p=pts[i],a=dirs[i===0?(cyclic?n-1:0):i-1],b=dirs[i%num===0&&!cyclic&&i===n-1?num-1:i%num]
   assert(Math.abs(a[0])<.0001&&Math.abs(b[0])<.0001)
   let ra=unit(cross(a,X)),rb=unit(cross(b,X)),v=mul(add(ra,rb),radius/(1+dot(ra,rb)))
   assert(Math.hypot(...v)<1.89*radius)
   let anchor=opts.back??p[0]+radius
   let station=[plus(p,X,-radius),add(p,v),[anchor,p[1],p[2]],sub(p,v)]
   rings.push(station)
   data.push([+dot(ra,v).toFixed(7),+dot(rb,v).toFixed(7),+Math.hypot(...v).toFixed(7)])
 }
 function quad(a,b,c,d,cap=false){
   let q=out.length/2
   out.push({xyz:[a,b,c],section,cap,q},{xyz:[a,c,d],section,cap,q})
 }
 for(let i=0;i<num;i++){
   let p=rings[i],q=rings[(i+1)%n]
   for(let j=0;j<4;j++){
       let k=(j+1)%4
       quad(p[j],q[j],q[k],p[k])
   }
 }
 if(!cyclic){let [a,b,c,d]=rings.at(-1);quad(...rings[0],true);quad(a,d,c,b,true)}
 return {out,rings,data}
}
function bay53(near,mid,l){
 let source=[near,mid],gs=source.map(m=>new Map(groupFaces(m).map(g=>[g.first,g]))),units=[],cut=[],faces=[],grids=[]
 for(let bay=0;bay<3;bay++){
   let b=3365+576*bay,j=1739+94*bay
   let list=l?[j,j+66,j+72]:[b,b+138,b+276,b+282,b+288,b+294,b+366,b+438]
   for(let k of list)cut.push(...gs[l].get(k).arr.map(f=>f.f))
   for(let [slot,first] of [l?j:b,b+138,b+276,b+282,b+288,b+294,b+366,b+438].entries()){
     let s=slot===0?l:0,raw=nodes53(source[s],gs[s].get(first))
     let path={...raw,pts:raw.pts.map(q=>q.slice())},kind=['outer','inner','post1','post2','bar','arc1','arc2','arc3'][slot]
     let tune={}
     if(!slot)tune.back=-30.893
     if(slot===2||slot===3)path.pts[0][2]=1.435
     if(slot===5||slot===7){
        for(let i=0;i<=6;i++){
           let weight=.5+.5*Math.cos(i*Math.PI/6),id=slot===5?i:12-i
           path.pts[id][1]+=(slot===5?-.054:.054)*weight
        }
     }
     let use=path.pts.map((_,j)=>j)
     if(l&&slot===1)use=[0,1,3,5,7,9,11,13,15,17,19,21,22]
     if(l&&slot>=5)use=[0,2,3,5,6,7,9,10,12]
     let all=path.pts;path.pts=use.map(i=>all[i])
     let id=units.length,start=faces.length,x=560+id*36,y=1104,dist=[0]
     for(let i=0;i<all.length-(path.cyclic?0:1);i++)dist.push(dist.at(-1)+Math.hypot(...sub(all[(i+1)%all.length],all[i])))
     let d=use.map(j=>Math.round(16*dist[j]));if(path.cyclic)d.push(Math.round(16*dist.at(-1)))
     let {out,rings,data}=sweep53(path,id,tune)
     for(let [k,f] of out.entries()){
        let r=f.q,a=Math.floor(r/4),b=r%4
        let u=x+b*7,v=y+d[a],w=7,h=d[a+1]-d[a]
        if(f.cap){u=x+11*((k+4-out.length)>>1);v=y-17;w=h=8}
        assert(h>=1&&v+h<1500,'panel size')
        let p=[[u,v],[u,v+h],[u+w,v+h],[u+w,v]].map(t=>mul(t,1/2048))
        let uv=(k%2?[0,2,3]:[0,1,2]).map(i=>p[i])
        // A common positive UV determinant across sides and caps.
        uv=uv.map(([a,b])=>[(2*x+28)/2048-a,b])
        assert(ar(uv)>0)
        faces.push({xyz:f.xyz,uv,section:'bay'+id})
     }
     units.push({id,bay,slot,kind,source:s,group:first,first:start,count:out.length,path,raw,use,rings,stations:data})
   }
 }
 assert(new Set(cut).size===cut.length)
 let remain=planes(source[l]).length-cut.length
 for(let a of units)a.first+=remain
 return {cut,remain,units,faces}
}
function finishRail53(point){
 let [x,y,z]=point
 assert(Math.min(Math.abs(y-16.5),Math.abs(y-29.9))<.00006)
 return [x,y+(y<20?.006:-.006),z]
}
function ridgeFaces53(m){
 let ids=groupFaces(m).filter(g=>[507,598].includes(g.first)).flatMap(g=>g.arr).map(t=>t.f)
 assert(ids.length===24)
 return new Set(ids)
}
function keepIS53(m,d,rails){
 let cut=new Set(d.cut)
 return planes(m).filter(f=>!cut.has(f.f)).map(f=>rails.has(f.f)?{xyz:f.xyz.map(finishRail53),uv:f.uv,v:f.v}:face33(m,f))
}
function rail53(mid,prior,ids){
 let groups=groupFaces(mid),added=[],old=planes(prior),set=new Set(ids)
 let remain=old.length-ids.length,arr=[]
 for(let [j,q] of [507,598].entries()){
    let g=groups.find(t=>t.first===q)
    assert(g.arr.length===12)
    let start=added.length,coords=limits(g.arr.flatMap(f=>f.xyz.flat())),[a,b]=coords
    for(let t of g.arr){
       let axis=t.n.findIndex(x=>Math.abs(x)>.999),long=axis===-1,s=t.n
       let idx=long?((s[0]>0?0:2)+(s[2]>0?0:1)):(s[1]>0?4:5)
       let row=j*6+idx,x=470+row*9,y=775
       let uv=t.xyz.map(p=>{
          let u=long?(p[0]-(a[0]+b[0])/2)/(b[0]-a[0])*2+.5:(p[0]-a[0])/(b[0]-a[0])
          if(long){
             let lower=-s[2]*s[0]>0?a[0]:(a[0]+b[0])/2
             let lo=s[0]>0?(a[0]+b[0])/2:a[0]
             u=(p[0]-lo)/((b[0]-a[0])*.5)
          }
          let v=long?(p[1]-a[1])/(b[1]-a[1]):(p[2]-a[2])/(b[2]-a[2])
          return [(x+6*Math.round(u*2)/2)/1024,(y+(long?62:8)*Math.round(v*2)/2)/1024]
       })
       if(ar(uv)<0)for(let p of uv)p[0]=(2*x+6)/1024-p[0]
       added.push({xyz:t.xyz.map(finishRail53),uv,section:'ridge'+j})
    }
    arr.push({source:q,start:start+remain,vertices:coords.map(finishRail53),count:added.length-start})
 }
 return {remain,arr,added}
}
function complete55(near,mid,l){
 let d=bay53(near,mid,l),gs=[near,mid].map(m=>new Map(groupFaces(m).map(g=>[g.first,g]))),list=[],extra=[],cut=[],low=d.remain
 for(let bay=0;bay<3;bay++){
   let b=3875+bay*576,j=1817+bay*94,ids=[b,b+24,b+30,b+36,b+42,b+48,b+54,b+60]
   for(let k of (l?[j,j+4,j+10]:ids))cut.push(...gs[l].get(k).arr.map(g=>g.f))
   for(let [slot,key] of ids.slice(0,l?5:8).entries()){
     let a=gs[0].get(key),raw=nodes53(near,a),path={...raw,pts:raw.pts.map(p=>p.slice())}
     let id=list.length,start=extra.length,tune={}
     if(!slot||slot===4)tune.back=-30.893
     let {out,rings,data}=sweep53(path,24+id,tune)
     let x=560+36*(bay*8+[2,3,4,5,6,7,7,7][slot]),y=1216+Math.max(0,slot-5)*68
     let dist=[0]
     for(let i=0;i<path.segments;i++)dist.push(dist.at(-1)+Math.hypot(...sub(path.pts[(i+1)%path.pts.length],path.pts[i])))
     let a0=dist.map(s=>Math.round(s*16))
     for(let [f,t]of out.entries()){
       let i=t.q>>2,j=t.q%4,u=x+j*7,v=y+a0[i],w=7,h=a0[i+1]-a0[i]
       if(t.cap){u=x+11*((f+4-out.length)>>1);v=y-17;w=h=8}
       assert(h>0&&v+h<=1446,'upper swatch')
       let q=[[u,v],[u,v+h],[u+w,v+h],[u+w,v]].map(([a,b])=>[(2*x+28-a)/2048,b/2048])
       let uv=(f%2?[0,2,3]:[0,1,2]).map(z=>q[z])
       assert(ar(uv)>0)
       extra.push({xyz:t.xyz,uv,section:'upper'+id})
     }
     list.push({id,bay,slot,source:0,group:key,first:start,count:out.length,path,raw,rings,stations:data})
   }
 }
 d.remain-=cut.length
 for(let u of d.units)u.first-=cut.length
 for(let u of list)u.first+=d.remain+d.faces.length
 d.upper=list;d.faces.push(...extra);d.cut.push(...cut)
 assert(new Set(d.cut).size===d.cut.length)
 return d
}
function cutUpper55(w,design){
 let panels=[],audit=[],fs=planes(w)
 for(let b=0;b<3;b++){
    let a=fs[52+2*b],c=fs[53+2*b],parts=design.upper.filter(t=>t.bay===b),[ring,l,r,trans]=parts
    let A=a.xyz[0],B=c.xyz[1],C=a.xyz[1],D=a.xyz[2],p=a.uv[0],q=c.uv[1],s=a.uv[1],v=a.uv[2]
    assert(Math.abs(A[1]-C[1]-2.5)<.00001&&Math.abs(A[2]-C[2]-3.8)<.00001)
    let y0=(l.path.pts[0][1]-C[1])/2.5,y1=(r.path.pts[0][1]-C[1])/2.5,z=(trans.path.pts[0][2]-C[2])/3.8
    let h=l.path.radius/2.5,k=trans.path.radius/3.8,xs=[0,y0-h,y0+h,y1-h,y1+h,1],ys=[0,z-k,z+k,1]
    let start=panels.length
    function corner(x,y){
       function mix(a,b,c,d){return add(add(mul(a,x*y),mul(b,x*(1-y))),add(mul(c,(1-x)*(1-y)),mul(d,(1-x)*y)))}
       return {xyz:mix(A,B,C,D),uv:mix(p,q,s,v)}
    }
    for(let i of [0,2,4])for(let j of [0,2]){
       let row=[corner(xs[i+1],ys[j+1]),corner(xs[i+1],ys[j]),corner(xs[i],ys[j]),corner(xs[i],ys[j+1])]
       for(let v of [[0,2,3],[0,1,2]]){
          let xyz=v.map(z=>row[z].xyz),uv=v.map(z=>row[z].uv)
          assert(ar(uv)*ar(a.uv)>0&&dot(a.n,unit(cross(sub(xyz[1],xyz[0]),sub(xyz[2],xyz[0]))))>.999999)
          panels.push({xyz,uv,section:'west'+b})
       }
    }
    audit.push({b,start,xs,ys})
 }
 return {panels,audit}
}
function swatch53(role,far,base){
 if(!far){
   let x=548,y=1074,w=876,h=384,c=base.c,pixels=new Uint8Array(c*w*h)
   function mirror(k){return k%128>=64?127-k%128:k%128}
   for(let i=0;i<w;i++)for(let j=0;j<h;j++){
      let a=role==='BaseColor'?base.pixel(181+mirror(i),2047-1168-mirror(j)):[0,0,0,45]
      pixels.set(a,c*(j*w+i))
   }
   return {x,y,w,h,pixels}
 }
 let x=464,y=769,w=120,h=76,c=base.c,pixels=new Uint8Array(c*w*h)
 let value={BaseColor:[73,85,75,255],Normal:[128,128,255,255],MaskMap:[180,0,0,105],ControlMask:[0,0,0,0],Emissive:[0,0,0,255]}[role]
 for(let i=0;i<w*h;i++)pixels.set(value.slice(0,c),c*i)
 return {x,y,w,h,pixels}
}
function buried52(m,ids,map){
 let fs=planes(m),cut=new Set(ids),sc=scene32(m)
 let obj=[],checks=[]
 for(let id of ids){
    let t=fs[id],axis=t.n.findIndex(x=>Math.abs(x)>.9999999)
    assert(axis>=0)
    let p=t.xyz[0][axis],project=x=>[x[(axis+1)%3],x[(axis+2)%3]]
    let area=0,match=[],minOpaque=255,maxDist=0,probes=0,fail=0,lo=Infinity,hi=-Infinity
    for(let h of fs){
       if(h.f===id||dot(h.n,t.n)>-.999999||h.xyz.some(z=>Math.abs(z[axis]-p)>.000055))continue
       let common=overlap34(t.xyz.map(project),h.xyz.map(project))
       if(common<1e-9)continue
       area+=common;match.push(h.f)
    }
    let maxInt=0
    for(let [j,u]of match.entries())for(let v of match.slice(0,j))maxInt=Math.max(maxInt,overlap34(fs[u].xyz.map(project),fs[v].xyz.map(project)))
    for(let j=0;j<27;j++)for(let k=0;k+j<27;k++){
       let x=(j+1/3)/27,y=(k+1/3)/27,pos=rayBlend32(t.xyz,x,y),o=plus(pos,t.n,-.001),n=t.n
       let ray=sc.intersect(o,n,.00109,h=>match.includes(h.f))
       if(ray.i<0){fail++;continue}
       minOpaque=Math.min(minOpaque,sample52(map,...rayBlend32(ray.f.uv,ray.u,ray.v)),sample52(map,...rayBlend32(t.uv,x,y)))
       maxDist=Math.max(maxDist,Math.abs(ray.d-.001))
       let opposite=sc.intersect(plus(pos,n,.00012),n,36,h=>!cut.has(h.f)&&dot(h.n,n)>.005)
       if(opposite.i<0)fail++;else {lo=Math.min(lo,opposite.d);hi=Math.max(hi,opposite.d)}
       probes++
    }
    checks.push({id,match,area,uncovered:Math.abs(area-t.area),maxInt,probes,fail,minOpaque,maxDist,lo,hi})
 }
 return checks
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
function joints53(ms,trial,l,design){
 let fs=planes(trial),u=design.units,set=new Set(design.cut)
 let pick=a=>fs.slice(a.first,a.first+a.count),parts=u.map(a=>{let faces=pick(a),rect=limits(faces.flatMap(f=>f.xyz.flat()))
   return {rect,scene:scene32({faces})}})
 function segment(sc,o,axis,cap){
    let a=sc.intersect(o,axis,cap,f=>dot(f.n,axis)<-1e-6)
    if(a.i<0)return
    let b=sc.intersect(o,axis,cap,f=>dot(f.n,axis)>1e-6,a.d+1e-7)
    if(b.i<0)return
    return [a.d,b.d]
 }
 function contact(i,j,n=31){
   let a=parts[i],b=parts[j],p=a.rect[0].map((x,k)=>Math.max(x,b.rect[0][k])),q=a.rect[1].map((x,k)=>Math.min(x,b.rect[1][k]))
   let checked=0,matches=0,peak=0,best=null
   for(let k=0;k<3;k++){
      let h=(k+1)%3,v=(k+2)%3,axis=[0,0,0];axis[k]=1
      let base=Math.min(a.rect[0][k],b.rect[0][k])-.01,cap=Math.max(a.rect[1][k],b.rect[1][k])+.01-base
      for(let y=0;y<n;y++)for(let x=0;x<n;x++){
         let o=[0,0,0]
         o[k]=base;o[h]=p[h]+(x+.4337)/n*(q[h]-p[h]);o[v]=p[v]+(y+.5083)/n*(q[v]-p[v])
         let A=segment(a.scene,o,axis,cap),B=segment(b.scene,o,axis,cap);checked++
         if(!A||!B)continue
         let lo=Math.max(A[0],B[0]),hi=Math.min(A[1],B[1]),delta=hi-lo
         if(delta>.0002)matches++
         if(delta>peak){peak=delta;best=[k,...nd(plus(o,axis,(lo+hi)/2),6)]}
      }
   }
   return {i,j,checked,matches,peak,best}
 }
 let contacts=[],rear=[],wall=scene32({faces:fs.slice(0,design.remain)})
 for(let offset of [0,8,16]){
   for(let [i,j]of [[0,1],[1,2],[1,3],[1,4],[2,4],[3,4],[1,5],[2,5],[2,6],[3,6],[3,7],[1,7]])contacts.push(contact(offset+i,offset+j))
   let a=u[offset],origin=a.raw.pts[0][0],delta=[],table={},missing=0,hit=0,dry=[],axis=[1,0,0]
   for(let [i,R]of a.rings.entries())for(let j=0;j<41;j++){
     let q=R[2],p=plus(q,sub(a.rings[(i+1)%a.rings.length][2],q),(j+.482)/41),o=plus(p,axis,-.48)
     let b=wall.intersect(o,axis,1.15,f=>f.n[0]<-.3)
     if(b.i<0){missing++;continue}
     table[b.f]=(table[b.f]||0)+1
     let m=.48-b.d;delta.push(m)
     let back=wall.intersect(o,axis,1.25,f=>f.n[0]>.3,b.d+.00001)
     if(back.i>=0)dry.push(back.d-.48)
     hit+=+(m>.0001)
   }
   rear.push({offset,attempts:a.rings.length*41,hit,missing,entry:quant(delta,[0,.5,1],7),back:quant(dry,[0,.5,1],7),table})
 }
 return {contacts,rear}
}
function upperJoints55(ms,trial,l,design){
 let fs=planes(trial),u=design.upper,set=new Set(design.cut)
 let pick=a=>fs.slice(a.first,a.first+a.count),parts=u.map(a=>{let faces=pick(a),rect=limits(faces.flatMap(f=>f.xyz.flat()))
   return {rect,scene:scene32({faces})}})
 function segment(sc,o,axis,cap){
    let a=sc.intersect(o,axis,cap,f=>dot(f.n,axis)<-1e-6)
    if(a.i<0)return
    let b=sc.intersect(o,axis,cap,f=>dot(f.n,axis)>1e-6,a.d+1e-7)
    if(b.i<0)return
    return [a.d,b.d]
 }
 function contact(i,j,n=31){
   let a=parts[i],b=parts[j],p=a.rect[0].map((x,k)=>Math.max(x,b.rect[0][k])),q=a.rect[1].map((x,k)=>Math.min(x,b.rect[1][k]))
   let checked=0,matches=0,peak=0,best=null
   for(let k=0;k<3;k++){
      let h=(k+1)%3,v=(k+2)%3,axis=[0,0,0];axis[k]=1
      let base=Math.min(a.rect[0][k],b.rect[0][k])-.01,cap=Math.max(a.rect[1][k],b.rect[1][k])+.01-base
      for(let y=0;y<n;y++)for(let x=0;x<n;x++){
         let o=[0,0,0]
         o[k]=base;o[h]=p[h]+(x+.4337)/n*(q[h]-p[h]);o[v]=p[v]+(y+.5083)/n*(q[v]-p[v])
         let A=segment(a.scene,o,axis,cap),B=segment(b.scene,o,axis,cap);checked++
         if(!A||!B)continue
         let lo=Math.max(A[0],B[0]),hi=Math.min(A[1],B[1]),delta=hi-lo
         if(delta>.0002)matches++
         if(delta>peak){peak=delta;best=[k,...nd(plus(o,axis,(lo+hi)/2),6)]}
      }
   }
   return {i,j,checked,matches,peak,best}
 }
 let contacts=[],rear=[],wall=scene32({faces:fs.slice(0,design.remain)})
 for(let offset of (l?[0,5,10]:[0,8,16])){
   for(let [i,j]of [[0,1],[0,2],[0,3],[1,3],[2,3],[0,4],...(l?[]:[[0,5],[0,6],[0,7],[1,5],[2,5],[1,6],[2,6],[1,7],[2,7]])])contacts.push(contact(offset+i,offset+j))
   let a=u[offset],origin=a.raw.pts[0][0],delta=[],table={},missing=0,hit=0,dry=[],axis=[1,0,0]
   for(let [i,R]of a.rings.entries())for(let j=0;j<41;j++){
     let q=R[2],p=plus(q,sub(a.rings[(i+1)%a.rings.length][2],q),(j+.482)/41),o=plus(p,axis,-.48)
     let b=wall.intersect(o,axis,1.15,f=>f.n[0]<-.3)
     if(b.i<0){missing++;continue}
     table[b.f]=(table[b.f]||0)+1
     let m=.48-b.d;delta.push(m)
     let back=wall.intersect(o,axis,1.25,f=>f.n[0]>.3,b.d+.00001)
     if(back.i>=0)dry.push(back.d-.48)
     hit+=+(m>.0001)
   }
   rear.push({offset,attempts:a.rings.length*41,hit,missing,entry:quant(delta,[0,.5,1],7),back:quant(dry,[0,.5,1],7),table})
 }
 return {contacts,rear}
}
function verifyPanes55(before,after,d,mid){
 let source=planes(before),trial=planes(after),gen=cutUpper55(before,d),fs=source.filter(f=>f.f<52||f.f>=58)
 let mask=gen.panels.map((p,i)=>{let a=trial[trial.length-gen.panels.length+i]
    assert(a.xyz.every((v,j)=>Math.hypot(...sub(v,p.xyz[j]))<.00001)&&a.uv.every((v,j)=>Math.hypot(...sub(v,p.uv[j]))<.0000008),'pane')
    return {...a,uv:p.uv,xyz:p.xyz}
 })
 let slim={faces:fs.concat(mask).map((f,i)=>({...f,f:i})),sha:'clipped reference'}
 let winScene=scene32(after),opaque=scene32(mid),panels=[],oldScene=scene32(before)
 for(let {b,xs,ys}of gen.audit){
    let u=d.upper.filter(f=>f.bay===b&&f.slot>=1&&f.slot<=3)
    let groups=u.map(k=>[k.first,k.first+k.count])
    let A=source[52+b*2].xyz[0],B=source[52+b*2].xyz[1]
    let n=0,closed=0,leak=0,wrong=0,worst=0,occlusion=[],ray=[1,0,0]
    for(let j=0;j<179;j++)for(let i=0;i<139;i++){
       let x=(i+.617)/139,y=(j+.29)/179
       let p=[-32,B[1]+x*(A[1]-B[1]),B[2]+y*(A[2]-B[2])]
       let cut=x>xs[1]&&x<xs[2]||x>xs[3]&&x<xs[4]||y>ys[1]&&y<ys[2]
       let h=winScene.intersect(p,ray,1.11),o=oldScene.intersect(p,ray,1.11)
       assert(o.i>=0)
       if(cut){
          closed++
          let hit=opaque.intersect(p,ray,1.025,f=>groups.some(([a,b])=>f.f>=a&&f.f<b))
          if(hit.i<0)leak++;else occlusion.push(o.d-hit.d)
          if(h.i>=0)wrong++
       }else{
          if(h.i<0)wrong++
          else worst=Math.max(worst,max37(rayBlend32(o.f.uv,o.u,o.v),rayBlend32(h.f.uv,h.u,h.v)))
       }
       n++
    }
    assert(!leak&&!wrong&&worst<.000001,'bars '+[b,leak,wrong,worst])
    panels.push({b,xs,ys,n,closed,wrong,leak,worst,forward_m:quant(occlusion,[0,.5,1],6)})
 }
 let crop=source.slice(52,58).reduce((a,t)=>a+t.area,0)-mask.reduce((a,t)=>a+t.area,0)
 return {slim,panels,crop}
}
function supportRails53(old,trial,design,ids){
 let fs=planes(trial),sc=scene32({faces:fs.slice(0,design.remain)}),rows=[]
 for(let g of design.arr){
   let ridge=scene32({faces:fs.slice(g.start,g.start+g.count)})
   let [a,b]=g.vertices,dx=(a[0]+b[0])/2,entry=[],top=[],missing=0,hosts=new Set(),raw=[]
   for(let i=0;i<241;i++)for(let x of [-.022,-.01,.0004,.01,.022]){
      let p=[dx+x,a[1]+(b[1]-a[1])*(i+.439)/241,23.45],axis=[0,0,-1]
      let h=sc.intersect(p,axis,1.5,f=>f.n[2]>.1)
      let u=ridge.intersect(p,axis,1.1,f=>f.n[2]>.1),l=ridge.intersect(p,axis,1.1,f=>f.n[2]<-.1)
      if([h,u,l].some(a=>a.i<0)){missing++;continue}
      hosts.add(h.f.f);entry.push(l.d-h.d);top.push(h.d-u.d)
   }
   rows.push({source:g.source,count:entry.length,missing,hosts:[...hosts],entry_m:quant(entry,[0,.5,1],6),reveal_m:quant(top,[0,.5,1],6),seated:entry.filter(x=>x>.001).length})
 }
 return rows
}
function confirmGeom53(old,m,design,delta){
 let keep=planes(old).filter(g=>!delta.has(g.f)),first=design.remain,add=design.added||design.faces,fs=planes(m)
 assert(first===keep.length&&fs.length===first+add.length)
 let ends=design.added?new Set():ridgeFaces53(old)
 let pos=[0,0],uv=[0,0],normal=1
 for(let [j,f]of fs.entries()){
    let k=+(j>=first),t=k?add[j-first]:keep[j]
    for(let i=0;i<3;i++){
       pos[k]=Math.max(pos[k],Math.hypot(...sub(!k&&ends.has(t.f)?finishRail53(t.xyz[i]):t.xyz[i],f.xyz[i])))
       uv[k]=Math.max(uv[k],Math.hypot(...sub(t.uv[i],f.uv[i])))
    }
    if(!k)normal=Math.min(normal,dot(f.n,t.n))
 }
 let added={faces:fs.slice(first)},chart=overlapReport34(added)
 let closed=newTopology39(m,first),collisions=collisions53(m,first)
 return {keep:first,added:add.length,pos,uv,normal,chart,closed,collisions}
}
function ridgeQA54(old,trial,d,l){
 let omit=new Set(d.cut),rails=ridgeFaces53(old),fs=planes(trial),idx=0,IDs=new Set()
 for(let f of planes(old))if(!omit.has(f.f)){if(rails.has(f.f))IDs.add(idx);idx++}
 function overlap(m,set){
    let stay=planes(m).filter(f=>!set.has(f.f)),part=planes(m).filter(f=>set.has(f.f))
    let pairs=collisions53({faces:stay.concat(part)},stay.length)
    return {count:pairs.length,area_m2:pairs.reduce((a,f)=>a+f.area,0)}
 }
 let original=overlap(old,rails),repaired=overlap(trial,IDs)
 assert(original.count===8&&repaired.count===0,'end plane')
 return {original,repaired}
}
function west54(mid,old,source,samples=6){
 let face=planes(old)[37],other=planes(old)[146]
 let [a,b]=limits(face.uv.flat(),2),[P,Q]=limits(face.xyz.flat())
 assert([...face.xyz,...other.xyz].every(p=>Math.abs(p[0]+30.9)<.0001))
 let x=770,y=403,w=78,h=132,tiles={},kinds=['BaseColor','MaskMap','Normal']
 for(let role of kinds)tiles[role]={x,y,w,h,pixels:new Uint8Array(4*w*h)}
 let scene=scene32(mid),axis=[1,0,0],sum=0,outer=0,deep=0,missing=0,low=1,high=-1,t=source.BaseColor,s=source.MaskMap
 let bottom=1024*a[0],left=1024*a[1],dx=1024*(b[0]-a[0]),dy=1024*(b[1]-a[1]),minS=Infinity,maxS=-Infinity
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    let color=[0,0,0],mask=[0,0,0,0],n=[0,0,0],total=0
    for(let v=0;v<samples;v++)for(let u=0;u<samples;u++){
      let p=(j+y+(v+.5)/samples-left)/dy,q=(i+x+(u+.5)/samples-bottom)/dx
      let Y=Q[1]-(Q[1]-P[1])*Math.max(.0002,Math.min(.9998,p)),Z=Q[2]-(Q[2]-P[2])*Math.max(.0002,Math.min(.9998,q))
      let r=scene.intersect([-31.6,Y,Z],axis,1.16,f=>f.n[0]<-.001)
      if(r.i<0){missing++;continue}
      let uv=rayBlend32(r.f.uv,r.u,r.v),d=r.f.n
      sum++;total++
      if(r.d<.64)outer++;if(r.d>.699)deep++
      for(let z=0;z<4;z++){
        if(z<3)color[z]+=sample52(t,uv[0],uv[1],z)
        mask[z]+=sample52(s,uv[0],uv[1],z)
      }
      n[0]-=d[2];n[1]-=d[1];n[2]-=d[0]
    }
    assert(total,'outside wall '+[i,j])
    let k=4*(j*w+i),rgb=color.map(v=>Math.round(v/total)),ms=mask.map(v=>Math.round(v/total)),N=unit(n)
    tiles.BaseColor.pixels.set([...rgb,255],k)
    tiles.MaskMap.pixels.set(ms,k)
    tiles.Normal.pixels.set([...N.map(v=>Math.round(127.5+127.5*v)),255],k)
    minS=Math.min(minS,N[2]);maxS=Math.max(maxS,N[2])
 }
 return {tiles,stats:{samples,sum,outer,deep,missing,minS,maxS,extent:[x,y,w,h]}}
}
function hold54(mid,old,high,prior,after){
 let sc=scene32(mid),[a,b]=limits(planes(old)[37].uv.flat(),2),[P,Q]=limits(planes(old)[37].xyz.flat())
 let axis=[1,0,0],stats=[]
 for(let [from,to]of [[1,7.35],[7.35,12.6]]){
   let checked=0,loss=0,missed=0,all=[0,0],bright=[0,0],light=0,dark=0,pale=[0,0],ss=[0,0]
   for(let j=0;j<148;j++)for(let i=0;i<263;i++){
      let y=-5.95+22.16*(i+.219)/263,z=from+(to-from)*(j+.618)/148
      let hit=sc.intersect([-31.6,y,z],axis,1.16,f=>f.n[0]<-.001)
      if(hit.i<0){missed++;continue}
      let [u,v]=rayBlend32(hit.f.uv,hit.u,hit.v)
      let t=a[0]+(b[0]-a[0])*(Q[2]-z)/(Q[2]-P[2]),s=a[1]+(b[1]-a[1])*(Q[1]-y)/(Q[1]-P[1])
      let ref=[0,1,2].map(c=>sample52(high,u,v,c))
      checked++;if(ref[0]>=143)light++;if(ref[0]<=64)dark++
      for(let [k,g]of [prior,after].entries()){
        let c=sample52(g,t,s,0)
        if(ref[0]>=143&&c<103)bright[k]++
        if(ref[0]<=64&&c>124)pale[k]++
        for(let j=0;j<3;j++){
           let d=sample52(g,t,s,j)-ref[j];all[k]+=Math.abs(d);ss[k]+=d*d
        }
      }
   }
   stats.push({from,to,checked,missed,light,dark,wrong_dark:bright,wrong_light:pale,RGB_MAE:all.map(x=>+(x/checked/3).toFixed(4)),RGB_RMSE:ss.map(x=>+Math.sqrt(x/checked/3).toFixed(4))})
 }
 return stats
}
function spaceQA54(originals,models,designs){
 let checks=[]
 for(let l of [0,1,2]){
  let fs=planes(models[l]),first=designs[l].remain,at=fs.slice(0,first),size=l===2?1024:2048,pad=l===2?10:6
  let rect=l===2?[464,769,120,76]:[548,1074,876,384]
  function clear(m,margin,[x,y,w,h]){
    let {used}=space38(m,size,margin)
    let errors=0;for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++)errors+=used[j*size+i]
    assert(!errors,'clearance '+[l,x,errors])
    return {margin,rect:[x,y,w,h],errors}
  }
  let free=clear({faces:at},pad,rect)
  let [x,y,w,h]=rect
  let [a,b]=limits(fs.slice(first).flatMap(f=>f.uv.flat().map(z=>z*size)),2)
  let inside=Math.min(a[0]-x,a[1]-y,x+w-b[0],y+h-b[1])
  assert(inside>=4)
  let wall=null
  if(l===2){
     let keep=planes(originals[2]).filter(f=>![37,146].includes(f.f))
     wall=clear({faces:keep},4,[770,403,78,132])
  }
  checks.push({size,free,added:[a,b],inside,wall})
 }
 return checks
}
function mapQA54(old,mid,texture){
 let maps=[],s={},held,stats
 function verify(before,after,role,far,rectangles){
   assert(before.c===after.c&&before.W===after.W&&before.H===after.H)
   let {W,H,c}=before,colors=before.colors.slice(),changes=0
   for(let {x,y,w,h,pixels}of rectangles)for(let j=0;j<h;j++)colors.set(pixels.subarray(w*c*j,w*c*(j+1)),((H-1-y-j)*W+x)*c)
   for(let k=0;k<colors.length;k++){
       if(colors[k]!==after.colors[k])throw Error('map boundary '+[role,far,k])
       changes+=+(colors[k]!==before.colors[k])
   }
   return {role,far,W,H,changes}
 }
 for(let role of ['BaseColor','MaskMap']){
    let a=texture(role,false,true),b=texture(role,true,true)
    s[role]=b
    maps.push(verify(a,b,role,false,[swatch53(role,false,a)]))
 }
 let west=west54(mid,old,s)
 stats=west.stats;assert(stats.missing===0)
 for(let role of ['BaseColor','MaskMap','Normal']){
   let a=texture(role,false),b=texture(role,true)
   maps.push(verify(a,b,role,true,[swatch53(role,true,a),west.tiles[role]]))
   if(role==='BaseColor')held=hold54(mid,old,s[role],a,b)
 }
 return {maps,stats,held}
}
function visible55(body,win,far,grid=24){
 let lower=scene32(far),screen=scene32(body),panel=scene32(win),targets=[],all=0,near=0,open=0,light=0,tests=0,contained=0,front=0,hidden=0
 for(let f of planes(win)){
   let A=f.area/(grid*(grid+1)*.5),un=0,gap=0,skip=0,occ=0
   for(let j=0;j<grid;j++)for(let i=0;i+j<grid;i++){
      let p=rayBlend32(f.xyz,(i+.326)/grid,(j+.343)/grid),v=lower.closest(p,f.n,2.1,.97)
      tests++;all+=A
      if(v.i>=0){near+=A;continue}
      let p0=plus(p,f.n,.00001),q=screen.intersect(p0,f.n,6)
      un+=A;open+=A
      if(q.i<0){gap+=A;light+=A}else{contained+=A;occ++}
   }
   if(un>1e-7)targets.push({face:f.f,miss:un,gap,occ,xyz:nd(f.xyz.reduce((a,b)=>add(a,mul(b,1/3)),[0,0,0]),4)})
 }
 return {tests,grid,all,near,open,light,contained,targets:targets.sort((a,b)=>b.gap-a.gap)}
}
function measure35(info,get,texture){
 let old=[0,1,2].map(l=>get(l)),latest=[0,1,2].map(l=>get(l,'',true))
 let ws=[0,1,2].map(l=>get(l,'_Win')),wt=[0,1,2].map(l=>get(l,'_Win',true)),reference=ws.map(a=>audit38(a))
 let detail=[],designs=[]
 for(let l of [0,1,2]){
   let d=l===2?rail53(old[1],old[2],info.buried):complete55(old[0],old[1],l),m=latest[l]
   designs.push(d)
   let body=confirmGeom53(old[l],m,d,new Set(d.cut||info.buried))
   assert(!body.collisions.length&&!body.chart.f16.count&&!body.chart.f32.count&&Math.max(...body.pos,...body.uv)<1e-6&&body.normal>.9999,'geometry')
   let topo=body.closed
   assert(!topo.edges.slice(1).some(v=>v)&&topo.components.length===[48,39,2][l]&&topo.components.every(v=>v.relative_signed_sum_m3>0),'shell')
   if(l<2){
     let seams=joints53(old,m,l,d),ends=ridgeQA54(old[l],m,d,l)
     assert(seams.contacts.every(q=>q.matches>0)&&seams.rear.every(q=>q.hit===q.attempts&&q.entry[0]>.006),'bearing')
     let upper=upperJoints55(old,m,l,d); assert(upper.contacts.every(q=>q.matches>0)&&upper.rear.every(q=>q.hit===q.attempts&&q.entry[0]>.006),'upper bearing'); detail.push({body,seams,upper,ends})
   }else{
     let bearing=supportRails53(old[l],m,d,info.buried)
     assert(bearing.every(g=>!g.missing&&g.seated===1205))
     detail.push({body,bearing})
   }
 }
 let {slim,panels,crop}=verifyPanes55(ws[2],wt[2],designs[1],latest[1]);let windows=batch44([ws[0],ws[1],slim],wt,true)
 let clearance=spaceQA54(old,latest,designs)
 let contact=buried52(old[2],info.buried,texture('BaseColor'))
 assert(contact.every(g=>g.fail===0&&g.uncovered<1e-8&&g.maxInt===0&&g.minOpaque>254.9&&g.maxDist<.000004&&g.lo>.02))
 let cams=[-82,-64,-45,-25,-4,1,14,30,48,67,81].flatMap(el=>Array.from({length:18},(_,i)=>({az:20*i,el,w:106,W:433,H:374,origin:[0,0,11]})))
 let hidden=visibleLoss34(old[2],info.buried,cams).reduce((p,r)=>({views:p.views+1,cover:p.cover+r.cover,loss:p.loss+r.loss,missing:p.missing+r.missing}),{views:0,cover:0,loss:0,missing:0})
 assert(!hidden.loss&&!hidden.missing)
 let color=mapQA54(old[2],latest[1],texture)
 assert(color.held.every(m=>m.missed===0&&m.RGB_RMSE[0]>m.RGB_RMSE[1]&&m.wrong_dark[0]>m.wrong_dark[1]))
 let exposure=[ws[2],wt[2]].map(far=>visible55(latest[0],wt[0],far))
 assert(Math.abs(exposure[0].light-exposure[1].light)<1e-7)
 return {detail,clearance,contact,hidden,color,reference,panels,crop,windows,exposure}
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
 assert(count===45&&bad<=total*.00001,'view drift')
 return {count,total,bad,max}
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
