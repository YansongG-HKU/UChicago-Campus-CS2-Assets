"""Build independent trial folders from the exact model-stage records and local maps."""
import io, json, re, sys, zipfile
from pathlib import Path
from restore import archives, sha, safe

HERE = Path(__file__).resolve().parent
OLD = HERE.parents[1]/'20261120-three-campus'
ROLES = ('BaseColor','Normal','MaskMap','ControlMask','Emissive')
KENT = 'KentChemicalLaboratory'
PROPS = {'Rosenwald_GeologistMotto','NA_HarperMemorial_CarlVonLinne','NA_PhilosophyHall_RodinThinker',
         'ColumbiaAlmaMaterScan','NA_Lewisohn_GreatGodPan','NA_HamiltonHall_AlexanderHamilton',
         'NA_ColumbiaMorningsideEagleGlobe','NA_FayerweatherGlobeLamp','NA_StPaulsBianchiniTorchereLeft',
         'NA_StPaulsBianchiniTorchereRight','NA_CollegeHall_BoyleBenjaminFranklin','NA_CollegeHall_CharlesLennig',
         'NA_CollegeHall_WilliamPepper','NA_PennPedestrianAcorn12ft','NA_PennShoemakerPathlight15ft'}
NAMES = {'UrisHallPlacementTrial':'UrisHall','NA_FranklinField_Trial':'FranklinField',
         'NA_WistarInstituteSiteFitTrial_16x10':'WistarInstitute','VanPelt-canonical-54-model-only':'VanPeltLibrary',
         'IrvineAuditorium-source-derived-corrective':'IrvineAuditorium',
         'SteinbergDietrich-source-pinned-Dec19':'SteinbergDietrich'}

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def standalone(src, target, name, record):
    fbx = {n:b for n,b in src.items() if n.endswith('.fbx')}
    for n,b in fbx.items():
        require(b.startswith(b'Kaydara FBX Binary'), n)
    base, = [n[:-4] for n in fbx if n[:-4]+'_LOD1.fbx' in fbx]
    require(all(base+t+'.fbx' in fbx for t in ('','_LOD1','_LOD2')),name)
    conf = json.loads(src.get('settings.json',b'{}'))
    refs = conf.get('sharedAssets',{})
    raw = {k:v for k,v in src.items() if k.endswith('.png') and not k.endswith(('-day.png','-diagnostic-night.png'))}
    maps, aliases = {}, {}
    for tier in ('','_LOD1','_LOD2'):
        for role in ROLES:
            key = base+tier+'_'+role+'.png'
            data = raw.get(key)
            if data is None and tier=='_LOD1':
                data = maps.get(base+'_'+role+'.png')
            if data is None:
                continue
            require(data.startswith(b'\x89PNG\r\n\x1a\n'),key)
            main = base+'_'+role+'.png'
            if tier=='_LOD1' and data==maps.get(main):
                aliases[key] = main
            else:
                maps[key] = data
    require(set(raw) <= set(maps)|set(aliases), (name,set(raw)-set(maps)-set(aliases)))
    require(set(refs) <= set(maps)|set(aliases),name)
    for k,v in raw.items():
        require(maps[aliases.get(k,k)] == v, k)
    conf['sharedAssets'] = aliases
    files = {**fbx,**maps,'settings.json':(json.dumps(conf,ensure_ascii=False,indent=2)+'\n').encode()}
    folder = target/name
    folder.mkdir(parents=True,exist_ok=False)
    for k,b in sorted(files.items()):
        require(safe(k).name==k,k)
        (folder/k).write_bytes(b)
    record.update(base=base,relocated_links=sum('/' in r for r in refs.values()),directory_bytes=sum(map(len,files.values())),
                  local_aliases=len(aliases),fbx=len(fbx),png=len(maps),files={k:sha(v) for k,v in sorted(files.items())})

def main(work,out):
    out.mkdir(parents=True,exist_ok=False)
    result = {}
    for school,source,count in [('Chicago','ChicagoPack',88),('Columbia','ColumbiaSet',19),('Penn','PennSet',46)]:
        root = work/source
        reg = result[school] = {}
        overlay, = (work/(school+'Stage')/'texture-optimization/20261224/consolidated').glob('*overlay.zip')
        with zipfile.ZipFile(overlay) as z:
            hashes = json.loads(z.read('CANDIDATE-MEMBERS.json'))
        def read(p):
            b = p.read_bytes()
            require(sha(b)==hashes[p.relative_to(root).as_posix()],p)
            return b
        folders = {str(safe(n).parent) for n in hashes if n.endswith('.fbx')}
        for prefix in sorted(folders):
            folder = root/prefix
            n = folder.name
            if n in PROPS:
                continue
            name = NAMES.get(n, re.sub(r'^NA_(.+?)(?:Trial)?_\d+x\d+$',r'\1',n))
            src = {safe(k).name:read(root/k) for k in hashes if str(safe(k).parent)==prefix}
            for k,v in json.loads(src['settings.json']).get('sharedAssets',{}).items():
                require(k.rsplit('_',1)[1]==v.rsplit('_',1)[1],k)
                dest = (folder/v).resolve()
                require(dest.is_relative_to(root.resolve()),v)
                data = read(dest)
                require(src.setdefault(k,data)==data,k)
            reg[name]={'origin':prefix}
            standalone(src, out/school,name,reg[name])
        if school=='Chicago':
            plan = json.loads((OLD/'chicago-baseline.json').read_text())
            for n in sorted(set(plan)-set(reg)-{KENT}):
                folder = work/'ChicagoStage/20261224'/n
                (_,data), = [(p,b) for p,b in archives(folder) if p.suffix=='.zip']
                manifest = json.loads((folder/'manifest.json').read_text())
                require(sha(data)==manifest['sha256'],n)
                with zipfile.ZipFile(io.BytesIO(data)) as z:
                    src = {k:z.read(k) for k in z.namelist() if k.startswith(n) and k.endswith(('.fbx','.png'))}
                reg[n]={'origin':'stage/'+n,'archive_sha256':sha(data)}
                standalone(src,out/school,n,reg[n])
            folder = work/'KentPortable'/KENT
            src = {p.name:p.read_bytes() for p in folder.iterdir() if p.is_file()}
            reg[KENT]={'origin':'technical/portable_readback'}
            standalone(src,out/school,KENT,reg[KENT])
            require(set(plan)==set(reg),'Chicago register mismatch')
        require(len(reg)==count,(school,len(reg)))
        print(school,len(reg),sum(r['directory_bytes'] for r in reg.values()))
    (out/'inventory.json').write_text(json.dumps(result,indent=2)+'\n')
if __name__=='__main__':
    main(*(Path(x).resolve() for x in sys.argv[1:]))
