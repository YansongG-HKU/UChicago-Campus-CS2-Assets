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
 let remaining=0,rows=new Int32Array(W),best=null,bins=[]
 for(let y=0;y<W;y++){
   let stack=[]
   for(let i=0;i<=W;i++){
    let h=i===W?0:(used[i+W*y]?0:1+rows[i])
    if(h)remaining++;if(i<W)rows[i]=h
    let start=i
    while(stack.length>0&&h<stack[stack.length-1][1]){
       let [x,t]=stack.pop(),a=(i-x)*t
       start=x
       if(!best||best.area<a)best={x,y:y+1-t,w:i-x,h:t,area:a}
       if(t>=64&&i-x>=48)bins.push({x,y:y+1-t,w:i-x,h:t,area:a})
    }
    if(!stack.length||h>stack[stack.length-1][1])stack.push([start,h])
   }
 }
 return {remaining,best,bins,used}
}
function boxes38(m){
 let fs=planes(m),blocks=new Map,map={}
 for(let f of fs){
    let j=f.n.findIndex(r=>Math.abs(r)>.9999999)
    if(j<0)continue
    let [a,b]=limits(f.xyz.flat())
    if(!f.xyz.every(p=>p.every((x,j)=>Math.min(Math.abs(x-a[j]),Math.abs(x-b[j]))<.00001)))continue
    let key=[j,Math.sign(f.n[j]),...nd(a,4),...nd(b,4)].join()
    let r=blocks.get(key)||{j,sign:Math.sign(f.n[j]),a,b,fs:[]};r.fs.push(f);blocks.set(key,r)
 }
 let refs=[...blocks.values()].filter(t=>{
    if(t.fs.length!==2)return false
    let d=sub(t.b,t.a);return Math.abs(t.fs[0].area+t.fs[1].area-d[(t.j+1)%3]*d[(t.j+2)%3])<.0002&&new Set(t.fs.flatMap(f=>f.xyz.map(p=>nd(p,5).join()))).size===4
 })
 let boxes=[],used=new Set()
 for(let p of refs.filter(v=>v.j===0&&v.sign===-1))for(let q of refs.filter(v=>v.j===0&&v.sign===1)){
   if(p.a[0]+.01>=q.a[0]||Math.max(...p.a.slice(1).map((x,i)=>Math.abs(x-q.a[i+1])),...p.b.slice(1).map((x,i)=>Math.abs(x-q.b[i+1])))>.00004)continue
   let a=p.a,b=q.b,front=refs.filter(g=>{
     let A=a.slice(),B=b.slice()
     if(g.sign>0)A[g.j]=b[g.j];else B[g.j]=a[g.j]
     return Math.max(...g.a.map((x,i)=>Math.abs(x-A[i])),...g.b.map((x,i)=>Math.abs(x-B[i])))<.00004
   })
   if(front.length!==6)continue
   let faces=front.flatMap(g=>g.fs.map(f=>f.f))
   let inside=fs.filter(f=>!faces.includes(f.f)&&f.xyz.every(p=>p.every((x,i)=>x>a[i]+.0001&&x<b[i]-.0001))).map(f=>f.f)
   for(let x of inside)used.add(x)
   boxes.push({a,b,faces,inside})
 }
 return {boxes,used:[...used]}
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
function clipPoly39(seq,k,value,sign){
 let out=[]
 for(let i=0;i<seq.length;i++){
   let p=seq[i],q=seq[(i+1)%seq.length],d=(p[k]-value)*sign,t=(q[k]-value)*sign
   if(d>=0)out.push(p)
   if((d<0)!==(t<0))out.push(plus(p,sub(q,p),d/(d-t)))
 }
 return out
}
function contacts39(m,box,ignore,margin=0){
 let [a,b]=box,fs=planes(m),hits=[],all=[]
 for(let g of fs){
  if(ignore.has(g.f))continue
  let p=g.xyz
  if([0,1].some(j=>p.every(q=>q[j]<a[j]-margin)||p.every(q=>q[j]>b[j]+margin)))continue
  for(let j of [0,1]){
    p=clipPoly39(p,j,a[j]-margin,1);p=clipPoly39(p,j,b[j]+margin,-1)
  }
  if(!p.length)continue
  let low=Math.min(...p.map(q=>q[2])),high=Math.max(...p.map(q=>q[2]))
  all.push([g.f,+low.toFixed(7),+high.toFixed(7)])
  if(low<=b[2]+margin&&high>=a[2]-margin)hits.push(g.f)
 }
 return {hits,highest:all.sort((a,b)=>b[2]-a[2]).slice(0,6)}
}
function survey39(info,all,win){
 const {z,boxes,support,center,span}=info.profile
 const [near,mid,prior,trial]=all
 const scenes=all.map(m=>scene32(m)),start=info.operation.start
 const limits_z=all.map(m=>limits(m.p).map(p=>+p[2].toFixed(6)))
 const up=mul([0,0,1],1),down=mul(up,-1),high=z+3
 const top=(s,x,y,test=null)=>{let h=s.intersect([x,y,high],down,Infinity,test);return h.i<0?null:high-h.d}
 let local=[],base=[],lowest=[]
 for(let [x0,y0,x1,y1]of boxes){
    let a=[0,0,0],abs=[0,0,0],peak=[0,0,0],shots=0,valid=0,common=0,source=0
    for(let x of range34(x0,x1,89))for(let y of range34(y0,y1,83)){
       let q=scenes.map(s=>top(s,x,y));shots++
       if(q[0]===null||q[1]===null)continue
       if(Math.abs(q[0]-q[1])<.00005)source++
       if(q[2]!==null&&q[3]!==null)common++
       for(let [i,v]of [q[0],q[2],q[3]].entries()){
          if(v===null)continue
          let delta=Math.abs(v-q[1]);if(delta<.00005)a[i]++
          peak[i]=Math.max(peak[i],delta);abs[i]+=delta
       }
       valid++
    }
    local.push({shots,valid,common,source,match:a,sum_abs_m:nd(abs,7),max_m:nd(peak,7)})
 }
 for(let [x0,y0,x1,y1,z0,l,h]of support){
    let d=[],hit=0
    for(let x of range34(x0,x1,43))for(let y of range34(y0,y1,41)){
      let height=top(scenes[3],x,y,f=>f.f<start)
      if(height!=null){d.push(height-z0);if(height-z0>=l&&height-z0<=h)hit++}
    }
    base.push({count:d.length,supported:hit,bearing_m:quant(d,[0,.5,1],7)})
 }
 let [lo,hi]=limits(prior.p)
 let check=0,seen=0,changed=0,priorOnly=0,trialOnly=0
 for(let x of range34(lo[0],hi[0],149))for(let y of range34(lo[1],hi[1],157)){
   check++
   let p=[x,y,-3],a=scenes[2].intersect(p,up,4),b=scenes[3].intersect(p,up,4)
   if(a.i<0){if(b.i>=0)trialOnly++;continue}
   if(b.i<0){priorOnly++;continue}
   seen++
   if(Math.abs(a.d-b.d)>.00005)changed++
 }
 return {limits_z,local,base,grade:{check,seen,changed,priorOnly,trialOnly}}
}
function profiles39(info,mid,prior,trial,w){
  let {center:origin,span}=info.profile
  let locals=info.cameras,ring=[8,30,56].flatMap(el=>Array.from({length:8},(_,i)=>({az:i*45,el,w:span,origin,W:388,H:318})))
  let common=[],focus=[]
  for(let c of [...ring,...locals]){
    let cam=camera34(c),m=[mid,prior,trial].map(a=>({body:raster34(a,cam,{front:true}),windows:{depth:[]}}))
    let u=[1,2].map(i=>screen35(m[0],m[i],false)),z=screen35(m[1],m[2],false)
    let row={az:c.az,el:c.el,iou:u.map(a=>a.iou),mean_m:u.map(a=>a.mean_abs_m),metre:u.map(a=>a.gt_1m),old_only:z.ref-z.common,new_only:z.other-z.common}
    if(w){
      let win=raster34(w,cam,{front:true});m[1].windows=win;m[2].windows=win
      let s=screen35(m[1],m[2],true);row.window_loss=s.ref-s.common;row.window_gain=s.other-s.common
    }
    ;(common.length<ring.length?common:focus).push(row)
  }
  let mean=k=>[0,1].map(j=>+(common.reduce((s,p)=>s+(p[k][j]??0),0)/common.length).toFixed(7))
  return {overall:{iou:mean('iou'),mae:mean('mean_m'),metre:mean('metre')},focus,common}
}
function geometry39(info,ms,w){
 const d=info.operation,[near,mid,prior,trial]=ms
 let pairs=d.match,ps=planes(near),qs=planes(mid)
 let error=0,uv=0
 for(let [i,j]of pairs){
    error=Math.max(error,max37(ps[i].xyz.flat(),qs[j].xyz.flat()))
    uv=Math.max(uv,max37(ps[i].uv.flat(),qs[j].uv.flat()))
 }
 assert(error<.00005,'source mismatch')
 let old=planeSet34(prior),now=planeSet34(trial)
 let count=0,geometric=0,unchanged=0
 for(let i=0;i<old.length;i++){
   if(d.removed.includes(i)||d.edited.includes(i)&&info.base==='AnatomyBuilding')continue
   if(!d.edited.includes(i)){
     check35(old[i][0],now[count][0],'retained face')
     geometric++
     if(info.base!=='DavidRubensteinForum'){
       check35(old[i],now[count],'retained corner attributes')
       unchanged++
     }
   }
   count++
 }
 let before=commonPlanes39(prior,.00002,planes(prior).length),after=commonPlanes39(trial,.00002,d.start),topology=newTopology39(trial,d.start)
 assert(after.added_same===0&&after.added_opposite===0&&topology.edges[2]+topology.edges[3]===0)
 let body=w?pairedBack34(prior,trial,w,w,8):null
 let oldOver=overlapReport34(prior),newOver=overlapReport34(trial),piece=overlapReport34(trial,info.base==='AnatomyBuilding'?d.start-10:d.start)
 assert(!piece.f32.count&&!piece.f16.count)
 let results={paired_source_faces:pairs.length,source_peak_xyz_m:error,source_peak_uv:uv,geometric,unchanged,before,after,topology,body,oldOver,newOver,piece}
 if(info.base==='JuddHall'){
    let q=boxes38(prior);check35(q.used,d.removed,'buried')
    let box=q.boxes.filter(b=>b.inside.length);results.enclosing=box
    let cameras=[-32,-8,2,13,27,45,67,83].flatMap(el=>Array.from({length:16},(_,i)=>({az:i*22.5,el,w:info.profile.span,origin:info.profile.center,W:348,H:270})))
    let p=visibleLoss34(prior,d.removed,cameras)
    results.exposure={azimuths:16,elevations:[-32,-8,2,13,27,45,67,83],views:p.length,pixels:p.reduce((s,t)=>s+t.cover,0),lost:p.reduce((s,t)=>s+t.loss,0)}
 }
 return results
}
function textureProof39(info,mid,old,trial,texture){
 const d=info.operation,fs=planes(mid),newFaces=planes(trial),base=info.base,roles=['BaseColor','ControlMask','Emissive','MaskMap','Normal']
 let W=texture('BaseColor').W,r=space38(old,W,10),no_overlap=0,out={},inside=0
 for(let box of d.bins){
   for(let j=box.y;j<box.y+box.h;j++)for(let i=box.x;i<box.x+box.w;i++){
     assert(!r.used[j*W+i],'map occupancy');no_overlap++
   }
 }
 const ids=d.ids
 for(let role of roles){
   let orig=texture(role,false),v=texture(role,true),source=texture(role,false,true)
   assert(orig.W===v.W&&orig.H===v.H&&v.W===v.H&&v.W===W&&v.c===orig.c)
   let delta=0,refs=[],target=orig.colors.slice()
   for(let [tag,id] of ids){
     let avg=new Array(source.c).fill(0),count=0,t=fs[id],box=d.bins.find(x=>x.tag===tag)
     for(let i=0;i<=10;i++)for(let j=0;i+j<=10;j++){
         let q=source.sample(...rayBlend32(t.uv,(i+.5)/11.5,(j+.5)/11.5))
         for(let k=0;k<q.length;k++)avg[k]+=q[k]
         count++
     }
     avg=nd(mul(avg,1/count),0)
     let fill=role==='Normal'?[128,128,255]:avg
     check35(fill,box.color[role],'palette')
     for(let j=box.y;j<box.y+box.h;j++)for(let i=box.x;i<box.x+box.w;i++)target.set(fill,((v.H-1-j)*v.W+i)*v.c)
     refs.push({tag,id,mid:avg,far:fill})
   }
   for(let i=0;i<v.colors.length;i++){
       assert(target[i]===v.colors[i],'map outside patch or filter error')
       if(v.colors[i]!==orig.colors[i])delta++
   }
   let tests=0
   for(let i=d.start;i<newFaces.length;i++){
      let f=newFaces[i],tag=d.tags[i-d.start],ref=d.bins.find(x=>x.tag===tag).color[role]
      for(let p of [Math.fround,Math.f16round]){
        let q=f.uv.map(u=>u.map(p))
        for(let j=0;j<=6;j++)for(let k=0;k<=6-j;k++){
           check35(v.sample(...rayBlend32(q,j/6,k/6)),ref,'map sample '+i);tests++
        }
      }
   }
   let change=null
   if(base==='DavidRubensteinForum'){
     let m=0,diff=0,n=0,worst=0
     for(let g of planes(old)){
       let f=newFaces[g.f]
       for(let j=0;j<7;j++)for(let k=0;k+j<7;k++){
         let u=(j+.3)/7,z=(k+.3)/7
         let a=orig.sample(...rayBlend32(g.uv,u,z)),b=v.sample(...rayBlend32(f.uv,u,z))
         for(let i=0;i<a.length;i++){let q=Math.abs(a[i]-b[i]);diff+=q;n++;worst=Math.max(worst,q)}m++
       }
     }
     change={points:m,channel_mae:+(diff/n).toFixed(5),max_change:+worst.toFixed(4)}
   }
   out[role]={size:[v.W,v.H,v.c],refs,tests,channel_values_changed:delta,change}
 }
 return {allocated_texels:no_overlap,margin_from_old:10,roles:out}
}
function carries39(info,src,next){
 if(!info.bearing)return null
 let pairs=info.bearing.pairs,levels=[]
 for(let [l,m]of next.entries()){
    const orig=src[l],q=planes(m),records=l<2?info.bearing.level[l]:null,scene=scene32(m)
    let prior=planes(orig),deck=0
    if(l<2){
      let skip=new Set(records.flatMap(t=>t.base))
      for(let f of prior)if(!skip.has(f.f)){
         let v=q[f.f]
         check35(f.xyz,v.xyz,'untouched vertices')
         check35(f.uv,v.uv,'untouched UV')
         check35(face33(orig,f).nrm,face33(m,v).nrm,'untouched normal')
         deck++
      }
    }
    let components=[]
    for(let [j,p]of pairs.entries()){
       let oldTags=l<2?p.ids[l]:[]
       let ignore=new Set(l<2?p.ids[l].concat(p.capIds[l]):[])
       if(l===0){
         // Small horizontal cover on the cap is not part of the chimney support.
         for(let f of prior)if(f.xyz.every(a=>a[2]>p.box[1][2]+.13))ignore.add(f.f)
       }
       let tagIds=l<2?oldTags.concat(records[j].steps.flatMap(s=>Array.from({length:8},(_,i)=>s.start+i))):info.operation.tags.flatMap((x,i)=>x==='brick'&&Math.abs(q[info.operation.start+i].xyz[0][0]-p.box[0][0])<1.15?[info.operation.start+i]:[])
       let shape=tagIds.map(i=>q[i]),[a,b]=limits(shape.flatMap(f=>f.xyz.flat()))
       assert(Math.abs(a[2]-p.foot)<.00004&&Math.abs(b[2]-p.box[1][2])<.00004)
       assert(max37(a.slice(0,2),p.box[0].slice(0,2))<.00008&&max37(b.slice(0,2),p.box[1].slice(0,2))<.00008)
       let against=contacts39(orig,p.box,ignore),no=new Set(tagIds)
       let test=x=>!no.has(x.f)&&x.xyz.some(v=>v[2]<p.box[1][2]-.1)
       let heights=[],missing=0,prev=0,now=0,cap=0
       for(let x of range34(a[0],b[0],45))for(let y of range34(a[1],b[1],47)){
         let u=scene.intersect([x,y,b[2]-.12],[0,0,-1],15,test)
         if(u.i<0){missing++;continue}
         let z=b[2]-.12-u.d
         if(z>=p.box[0][2])prev++
         if(z>=a[2])now++
         heights.push(z)
         let c=scene.intersect([x,y,b[2]+.36],[0,0,-1],.38,f=>!no.has(f.f)&&f.n[2]>.98)
         if(c.i>=0)cap++
       }
       let edges=new Map()
       for(let f of shape)for(let i=0;i<3;i++){
         let u=f.v[i],v=f.v[(i+1)%3],k=Math.min(u,v)+'/'+Math.max(u,v)
         if(!edges.has(k))edges.set(k,[]);edges.get(k).push(u<v?1:-1)
       }
       let faults=[...edges.values()].filter(e=>e.length!==2||e[0]===e[1]).length
       assert(!faults,'shaft edge')
       components.push({bounds:[a,b],shell_faces:shape.length,edge_faults:faults,former_contact_faces:against.hits,roof_before_min_m:quant(heights,[0,.5,1],6),missing,prev,now,cap,points:45*47})
    }
    levels.push({level:l,retained_faces:deck,components})
 }
 return levels
}
function measure35(info,get,texture){
 let old=[0,1,2].map(l=>get(l)),assets=old.map((v,l)=>info.changed[v.f]?get(l,'',true):v)
 let w=info.final[info.base+'_LOD2_Win.fbx']?get(2,'_Win'):null
 let list=[assets[0],assets[1],old[2],assets[2]]
 let shape=geometry39(info,list,w)
 let roof=survey39(info,list,w)
 let views=profiles39(info,assets[1],old[2],assets[2],w)
 let bearing=carries39(info,old,assets)
 let maps=textureProof39(info,assets[1],old[2],assets[2],texture)
 return {shape,roof,views,bearing,maps}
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
 console.log(JSON.stringify({key:report.key,sha256:Object.values(report.changed).map(x=>x.sha256),offline:true,blender:'separate',game:'separate'}))
}
start35()
