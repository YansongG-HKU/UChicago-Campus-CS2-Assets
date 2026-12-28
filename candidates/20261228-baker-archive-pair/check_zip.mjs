// Offline checks for the original Baker and two mutually exclusive alternatives.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {inflateSync,inflateRawSync} from 'node:zlib'
const shaFile=d=>createHash('sha256').update(d).digest('hex')
const zblock=(d,n)=>new Uint8Array(inflateSync(d,{maxOutputLength:n}))
const loadData=file=>new Uint8Array(readFileSync(file))
const assert=(x,t="invalid FBX")=>{if(!x)throw Error(String(t))}
const inflateRaw=(b,n)=>new Uint8Array(inflateRawSync(b,{maxOutputLength:n}))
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

function images34(m) {
 let refs=new Set()
 function walk(n){
   for(let s of n.props||[])if(typeof s==='string'&&s.toLowerCase().endsWith('.png')){assert(!s.includes('\\')&&!s.includes('/'),'absolute image');refs.add(s)}
   for(let v of n.nodes||[])walk(v)
 }
 walk(m.doc);return [...refs].sort()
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

function catalog(d){
 let j=d.length-22;while(j>0&&u32(d,j)!==0x06054b50)j--;assert(j)
 let n=u16(d,j+10),p=u32(d,j+16),z=[]
 for(let i=0;i<n;i++){
    assert(u32(d,p)===0x02014b50);let method=u16(d,p+10),crc=u32(d,p+16),size=u32(d,p+20),l=u32(d,p+24),m=u16(d,p+28),off=u32(d,p+42),path=str(d,p+46,m)
    assert(u32(d,off)===0x04034b50)
    let at=off+30+u16(d,off+26)+u16(d,off+28)
    z.push({method,crc,size,l,at,path});p+=46+m+u16(d,p+30)+u16(d,p+32)
 }
 return z
}
function unzip(d,t){let b=d.subarray(t.at,t.at+t.size);let a=t.method===8?inflateRaw(b,t.l):b.slice();assert(a.length===t.l&&crc32(a)===t.crc,'archive integrity');return a}
function inspect114(raw,expected,key){
 const R=expected.records,asset=key.split('/').at(-1),prefix="ProjectFiles/"+asset+"/"
 assert(raw.length===expected.zip_bytes&&shaFile(raw)===expected.zip_sha256,"ZIP size or digest "+key)
 let result={},Z=catalog(raw),S=expected.settings.sharedAssets,hits=new Set(),bytes=0
 assert(R.length===Z.length&&new Set(R.map(t=>t.f)).size===R.length)
 const known=new Set(R.map(t=>t.f))
 for(let [a,b] of Object.entries(S))assert(!known.has(a)&&known.has(b)&&a.endsWith('.png')&&b.endsWith('.png'),a)
 let stem=R.find(p=>p.f.endsWith('_LOD1.fbx')).f.slice(0,-9)
 for(let tier of ['','_LOD1','_LOD2']){
    assert(known.has(stem+tier+'.fbx'))
    for(let channel of ['BaseColor','Normal','MaskMap','ControlMask','Emissive']){
        let target=stem+tier+'_'+channel+'.png'
        assert(known.has(target)||known.has(S[target]),target)
    }
 }
 for(let [i,t]of Z.entries()){
    let {f,sha,zip,bytes:len}=R[i]
    assert(t.path===prefix+f&&t.l===len&&t.size===zip&&t.method===8&&/^[A-Za-z0-9_.-]+$/.test(f)&&!f.includes('..'),f)
    const x=unzip(raw,t)
    assert(x.length>0&&shaFile(x)===sha,"ZIP member "+f)
    bytes+=x.length
    if(f.endsWith(".fbx")){
       let ms=readMesh(x)
       assert(ms.length===1,f)
       let m=ms[0],refs=images34(m),resolved=refs.map(p=>known.has(p)?p:S[p])
       assert(resolved.every(q=>known.has(q)&&q.endsWith('.png')),f+' unresolved texture')
       assert(m.q.every(Number.isFinite)&&m.p.every(Number.isFinite))
       let units=m.settings.UnitScaleFactor[0],axes=[m.settings.UpAxis[0],m.settings.FrontAxis[0],m.settings.CoordAxis[0]]
       let scale=m.tr['Lcl Scaling']||[1,1,1],metres=scale.map(v=>v*units/100)
       assert(scale.length===3&&metres.every(t=>Math.abs(t-1)<0.000001)&&axes.join()==="1,2,0",f+' units/axes or transform')
       let halfFlat=0,flips=0,flat=0
       function signed(q,i,cv){
          let u=cv(q[i]),v=cv(q[i+1])
          return (cv(q[i+2])-u)*(cv(q[i+5])-v)-(cv(q[i+3])-v)*(cv(q[i+4])-u)
       }
       for(let k=0;k<m.q.length;k+=6){
          let v=signed(m.q,k,Math.fround),u=signed(m.q,k,Math.f16round)
          assert(isFinite(v)&&isFinite(u))
          if(!v)flat++
          if(!u)halfFlat++
          if(v*u<0)flips++
       }
       result[f]={version:m.doc.version,units_cm:units,scale,metres,axes,triangles:m.t.length/3,uv32:shaFile(new Uint8Array(new Float32Array(m.q).buffer)),flat,halfFlat,flips,refs,resolved}
    }else if(f.endsWith('.png')){
       assert(str(x,1,3)==='PNG'&&str(x,12,4)==='IHDR'&&str(x,x.length-8,4)==="IEND")
       let {W,H,c,z}=chunks34(x)
       assert(W>0&&W<=8192&&W===H&&!(W&(W-1))&&x[24]===8&&x[28]===0&&[3,4].includes(c))
       let pitch=1+W*c,data=zblock(z,H*pitch)
       assert(data.length===H*pitch)
       for(let row=0;row<H;row++)assert(data[row*pitch]<=4,f+" PNG predictor")
       result[f]={width:W,height:H,channels:c}
    }else{
       assert(f==='settings.json'&&JSON.stringify(JSON.parse(str(x,0,x.length)))===JSON.stringify(expected.settings))
       result[f]=expected.settings
    }
    hits.add(f)
 }
 assert(bytes===expected.bytes&&hits.size===known.size&&hits.has('settings.json'))
 return result
}

const [key,...files]=process.argv.slice(2)
if(!key||files.length!==1)throw Error("node check_zip.mjs source|solo|fixed file.zip")
const obj=JSON.parse(readFileSync(new URL('./archive.json',import.meta.url),'utf8'))
assert(['source','solo','fixed'].includes(key))
let q=inspect114(loadData(files[0]),obj[key],obj.key)
assert(JSON.stringify(q)===JSON.stringify(obj[key].inspection),"metadata mismatch")
console.log(JSON.stringify({asset:obj.key,variant:key,members:Object.keys(q).length,zip_sha256:obj[key].zip_sha256}))
