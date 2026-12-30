"""Recover exact model members from already checked-out Git + LFS trees."""
import argparse, hashlib, io, json, re, zipfile
from pathlib import Path, PurePosixPath

def sha(data):
    return hashlib.sha256(data).hexdigest()

def safe(path):
    p = PurePosixPath(path)
    if p.is_absolute() or '..' in p.parts or '\\' in path or ':' in path:
        raise ValueError(path)
    return p

def archives(root):
    parts = {}
    for p in sorted(root.rglob('*')):
        if not p.is_file() or '.git' in p.parts:
            continue
        if re.search(r'\.zip\.part[0-9]+$', p.name):
            parts.setdefault(p.with_suffix(''), []).append(p)
        elif p.suffix.lower() in ('.fbx', '.png', '.zip') or p.name == 'settings.json':
            yield p, p.read_bytes()
    for key, group in parts.items():
        nums = [int(p.suffix[5:]) for p in group]
        if sorted(nums) != list(range(1, len(nums) + 1)):
            raise ValueError(f'Nonconsecutive ZIP parts at {key}')
        yield key, b''.join(p.read_bytes() for _, p in sorted(zip(nums, group)))

def files(path, data, depth=0):
    if data.startswith(b'version https://git-lfs.github.com/spec/v1'):
        return
    if path.suffix.lower() != '.zip':
        yield data
        return
    if depth > 2:
        raise ValueError(f'Unexpected ZIP nesting {path}')
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for n in z.namelist():
            p = PurePosixPath(n)
            if p.suffix.lower() in ('.png', '.fbx', '.zip') or p.name == 'settings.json':
                yield from files(p, z.read(n), depth+1)

def restore(root, dest, extra):
    folder = root / 'texture-optimization/20261224/consolidated'
    overlay, = folder.glob('*-pack-consolidated-overlay.zip')
    if sha(overlay.read_bytes()) != json.loads((folder/'manifest.json').read_text())['overlay_sha256']:
        raise ValueError(f'Overlay hash mismatch {overlay}')
    with zipfile.ZipFile(overlay) as z:
        m = json.loads(z.read('CANDIDATE-MEMBERS.json'))
    m = {n:h for n,h in m.items() if n.lower().endswith(('.fbx','.png','/settings.json'))}
    if len({str(safe(n)).casefold() for n in m}) != len(m):
        raise ValueError('Path collision')
    wanted = {}
    dest.mkdir(parents=True, exist_ok=False)
    for n,h in m.items():
        wanted.setdefault(h, []).append(n)
    for source in (root, *extra):
        for path, blob in archives(source):
            for b in files(path, blob):
                for n in wanted.pop(sha(b), []):
                    p = dest/n
                    p.parent.mkdir(parents=True, exist_ok=True)
                    with p.open('xb') as f:
                        f.write(b)
    absent = {}
    for n,h in sorted(m.items()):
        p = dest/n
        if not p.exists():
            absent[n] = h
        elif sha(p.read_bytes()) != h:
            raise ValueError(n)
    print(len(m)-len(absent),'of',len(m),'expected model members recovered')
    if absent:
        # These prop records are outside the campus register. Any required image
        # shared from a prop folder is checked again during isolation.
        skip={'NA_PhilosophyHall_RodinThinker','ColumbiaAlmaMaterScan','Rosenwald_GeologistMotto'}
        missing={n:h for n,h in absent.items() if safe(n).parent.name not in skip}
        print('Out-of-register or missing members:', json.dumps(absent,indent=2))
        if missing:
            raise SystemExit(1)

if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument('source', type=Path)
    a.add_argument('destination', type=Path)
    a.add_argument('extra', nargs='*', type=Path)
    args = a.parse_args()
    restore(args.source, args.destination, args.extra)
