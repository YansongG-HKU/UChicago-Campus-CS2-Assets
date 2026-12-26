"""Run after installing verified review overlays into the standalone trial folders."""
from pathlib import Path
import json, sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from blender_check import checked_file, sha
root=Path(sys.argv[-1]).resolve()
for path in sorted(root.glob('*/*.json')):
    d=path.with_suffix('')
    data=json.loads(path.read_text())
    aliases=json.loads((d/'settings.json').read_text())['sharedAssets']
    changed=0
    for p in sorted(d.glob('*.fbx')):
        entry=data[p.name]
        if entry.get('sha256')==sha(p):
            continue
        print('RECHECK',p.name,flush=True)
        before=entry.get('edits',0)
        entry=checked_file(p,aliases)
        entry['pre_overlay_path_edits']=before
        data[p.name]=entry
        changed+=1
    if changed:
        path.write_text(json.dumps(data,indent=1))
print('Overlay FBX readback complete')
