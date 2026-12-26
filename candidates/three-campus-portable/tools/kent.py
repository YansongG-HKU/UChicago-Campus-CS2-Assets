"""Prepare the Kent input for the previously audited portable_readback script."""
from pathlib import Path
import hashlib, json, sys
name = 'KentChemicalLaboratory'
old = Path(__file__).resolve().parents[2] / '20261120-three-campus'
row = json.loads((old/'chicago-input-sha256.json').read_text())[name]
plan = json.loads((old/'chicago-baseline.json').read_text())[name]
root = Path(sys.argv[1]).resolve()
folder = root / Path(next(iter(plan['fbx'].values()))).parent
files = row['files']
for path, metadata in files.items():
    if hashlib.sha256((folder/path).read_bytes()).hexdigest() != metadata['sha256']:
        raise ValueError(path)
with Path(sys.argv[2]).open('x') as f:
    json.dump([dict(campus='Chicago',asset=name,folder=str(folder),files=files,source_sha256=plan['source_sha256'],before_bytes=sum(v['bytes'] for v in files.values()))],f)
