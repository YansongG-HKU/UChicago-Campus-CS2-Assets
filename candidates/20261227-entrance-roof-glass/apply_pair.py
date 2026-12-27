"""Reconstruct an assembly test only, pinning both full buildings and exact transforms."""
import sys,json,shutil
from pathlib import Path
from delta import apply,members,require
def reconstruct(standalone,reference,dest):
    src=Path(__file__).resolve().parent
    lock=json.loads((src/'paired/lock.json').read_text())
    visitor=reference/'Chicago/CampusNorthResidential'
    require(members(visitor)==lock['residence'],'Wrong residence version')
    match=json.loads((src/'paired/probes.json').read_text())
    matrices=match['source']['placement']
    require(matrices==lock['placement'],'Placement was changed')
    for name,row in match['source']['fbx'].items():
        if name.startswith('CampusNorthResidential'):
            require(lock['residence'][name]==row['sha256'],name)
    apply(standalone,dest,src/'paired/patches')
    body=members(dest/'Chicago/BakerDining')
    for name,row in match['source']['fbx'].items():
        if name.startswith('BakerDining'):require(body[name]==row['sha256'],name)
    out=dest/'Chicago/CampusNorthResidential'
    out.mkdir()
    for name in lock['residence']:shutil.copyfile(visitor/name,out/name)
    require(members(out)==lock['residence'],'residence copy')
    (dest/'placement-metres.json').write_text(json.dumps(matrices,indent=1)+'\n')
    print('Assembly test only. Apply the two world matrices to the corresponding objects in Blender.')
if __name__=='__main__':reconstruct(*map(Path,sys.argv[1:]))
