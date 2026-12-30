"""Check the three locked window trials after the repository's headless Blender scan.
Run in the same Python environment as pack.py, with Shapely >= 2.0 for intersections.
No install, overwrite, game automation or network operations.
"""
from pathlib import Path
import hashlib,json,sys,zipfile
import numpy as np
import shapely as sh
HOME=Path(__file__).resolve().parent

def check(x,why):
    if not x: raise ValueError(why)

def read(path):
    return json.loads(path.read_text(encoding="utf-8"))

def digest(x):
    return hashlib.sha256(x).hexdigest()

def area(uv):
    a,b=(uv[:,1:]-uv[:,0:1]).transpose(1,0,2)
    return a[:,0]*b[:,1]-a[:,1]*b[:,0]

def precision(uv):
    uv=uv.astype("f8")
    base=area(uv)
    for dtype in ("f4","f2"):
        v=uv.astype(dtype).astype("f8")
        check(np.isfinite(v).all() and v.min()>=0 and v.max()<=1,dtype+" range")
        check((area(v)*np.sign(base)>2.e-9).all(),dtype+" area or orientation")
        check(np.array_equal(np.floor(v*5),np.floor(uv*5)),dtype+" room")
        shapes=sh.polygons(v)
        i,j=sh.STRtree(shapes).query(shapes)
        ids=i<j
        check(not (sh.area(sh.intersection(shapes[i[ids]],shapes[j[ids]]))>1.e-9).any(),dtype+" UV overlap")

def main(root,cache,zips):
    table=read(HOME/"index.json")
    plan=read(HOME/"patches"/"manifest.json")
    check(set(table)==set(plan["assets"]) and len(table)==3,"trial set")
    for k,cfg in sorted(table.items()):
        n=cfg["base"]
        f=n+"_LOD2_Win.fbx"
        row=plan["assets"][k]
        ref=read(HOME/"measurements"/(n+".json"))
        info=ref["source_files"]
        after=ref["export"]["after"]
        check(k=="Chicago/"+n and row["final"]==cfg["final"],k)
        check(not row["removed"] and set(row["original"])==set(cfg["final"]),k)
        check({a for a,v in cfg["final"].items() if row["original"][a]!=v}=={f},k)
        check({q.name:digest(q.read_bytes()) for q in (root/k).iterdir() if q.is_file()}==cfg["final"],k)
        check(cfg["final"][f]==after["sha256"],f)
        files=read(cache/k/"reopen.json")
        check(set(files)==set(info),k+" FBX count")
        for name,r in files.items():
            b=info[name]
            check(r["sha"]==cfg["final"][name] and r["version"]==b["version"],name)
            check(r["units_cm"]==b["units_cm"] and r["images"]==b["images"],name)
            check(len(r["objects"])==len(b["objects"])==1,name)
            a=r["objects"][0];old=b["objects"][0]
            check(a[0]==old[0] and a[2:]==old[2:],name+" transform")
            check(r["zero"]==0 and r["bad_uv"]==0,name+" degenerate")
            if name!=f:
                check(r["triangles"]==b["triangles"] and r["uv_sha"]==b["uv_sha"],name)
        r=files[f]
        check(r["triangles"]==after["geometry"]["triangles"] and r["uv_half_zero"]==0,f)
        check(r["uv_sha"]==ref["trial_uv_f32_sha256"],f+" loop UV")
        check(np.max(np.abs(np.array(r["bounds"])-after["geometry"]["aabb"]))<.0001,f+" world bounds")
        with np.load(cache/k/(f+".npz"),allow_pickle=False) as data:
            precision(data["uv"])
            t=data["p"].astype("f8")[data["t"]]
            normal=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
            unit=normal/np.linalg.norm(normal,axis=1)[:,None]
            check((np.einsum("ij,ikj->ik",unit,data["n"])>.995).all(),f+" normals")
        archive=zips/(k+".zip")
        with zipfile.ZipFile(archive) as z:
            expected={f"ProjectFiles/{n}/{name}":v for name,v in cfg["final"].items()}
            check(len(z.namelist())==len(expected),k+" ZIP count")
            check({name:digest(z.read(name)) for name in z.namelist()}==expected,k+" ZIP members")
        check(archive.stat().st_size<ref["size"]["source_zip"]["zip_bytes"],k+" ZIP did not shrink")
        print(k,r["triangles"],"window triangles",archive.stat().st_size,"bytes",digest(archive.read_bytes()))
    print("Offline readback only. Editor and in-game verification are outstanding.")

if __name__=="__main__":
    if len(sys.argv)!=4: raise SystemExit("python check_trial.py STAGED BLENDER_CACHE ZIP_FOLDER")
    main(*map(Path,sys.argv[1:]))
