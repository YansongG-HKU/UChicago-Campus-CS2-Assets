"""Apply an exact model-only texture overlay into a NEW ZIP. Never modifies input."""
import argparse, hashlib, json, pathlib, zipfile
sha=lambda b:hashlib.sha256(b).hexdigest()
def entries(z):
 ns=[n for n in z.namelist() if not n.endswith('/')];assert len(ns)==len(set(ns));assert all(not pathlib.PurePosixPath(n).is_absolute() and '..' not in pathlib.PurePosixPath(n).parts for n in ns);return {n:z.read(n) for n in ns}
def main():
 p=argparse.ArgumentParser();p.add_argument('source_zip');p.add_argument('delta_zip');p.add_argument('output_zip');a=p.parse_args();assert pathlib.Path(a.output_zip).resolve() not in [pathlib.Path(a.source_zip).resolve(),pathlib.Path(a.delta_zip).resolve()];assert not pathlib.Path(a.output_zip).exists()
 with zipfile.ZipFile(a.source_zip) as z:source=entries(z)
 with zipfile.ZipFile(a.delta_zip) as z:delta=entries(z)
 manifest=json.loads(delta['OPTIMIZATION-DELTA.json']);source_index=json.loads(delta['SOURCE-MEMBERS.json']);assert {n:sha(b) for n,b in source.items()}==source_index
 for row in manifest['redirects']:
  assert sha(source[row['from']])==row['sha256']==sha(source[row['to']]);del source[row['from']]
 for row in manifest['recompressed']:
  n=row['path'];assert sha(source[n])==row['old_sha256'];assert sha(delta[n])==row['new_sha256'];source[n]=delta[n]
 for n,b in delta.items():
  if n.endswith('settings.json'):source[n]=b
 expected=json.loads(delta['CANDIDATE-MEMBERS.json']);assert {n:sha(b) for n,b in source.items()}==expected
 with zipfile.ZipFile(a.output_zip,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for n,b in sorted(source.items()):z.writestr(n,b)
 with zipfile.ZipFile(a.output_zip) as z:assert {n:sha(b) for n,b in entries(z).items()}==expected
 print(f'Verified {len(expected)} output members; original input unchanged.')
if __name__=='__main__':main()
