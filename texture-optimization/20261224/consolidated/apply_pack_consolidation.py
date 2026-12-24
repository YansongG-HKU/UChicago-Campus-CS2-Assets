"""Assemble exact independently optimized batches into a new model-only asset pack source ZIP."""
import argparse,pathlib,zipfile,hashlib,json
sha=lambda b:hashlib.sha256(b).hexdigest();P=pathlib.PurePosixPath
def safe(n):return not P(n).is_absolute() and '..' not in P(n).parts and '\\' not in n
def main():
 p=argparse.ArgumentParser();p.add_argument('overlay_zip');p.add_argument('directory_with_exact_batch_candidate_zips');p.add_argument('output_zip');a=p.parse_args();out=pathlib.Path(a.output_zip);assert not out.exists();d=pathlib.Path(a.directory_with_exact_batch_candidate_zips)
 with zipfile.ZipFile(a.overlay_zip) as delta:
  manifest=json.loads(delta.read('CONSOLIDATION.json'));expected0=json.loads(delta.read('BASELINE-MEMBERS.json'));expected1=json.loads(delta.read('CANDIDATE-MEMBERS.json'));original={}
  for prefix,info in manifest['baseline_archives'].items():
   f=d/info['file'];assert sha(f.read_bytes())==info['archive_sha256'],(f,'exact original optimized batch ZIP required')
   with zipfile.ZipFile(f) as z:
    for n in z.namelist():
     if n.endswith('/'):continue
     q=prefix+'/'+n;assert safe(q) and q not in original;original[q]=z.read(n)
  assert {n:sha(b) for n,b in original.items()}==expected0
  result=dict(original)
  for n in manifest['delete_only_from_new_merged_candidate']:del result[n]
  for e in manifest['copy_existing_exact_bytes']:
   assert safe(e['target']) and sha(original[e['source']])==e['sha256'];result[e['target']]=original[e['source']]
  for e in manifest['write_overlay_files']:
   assert safe(e['target']);b=delta.read('overlay/'+e['target']);assert sha(b)==e['sha256'] and len(b)==e['size'];result[e['target']]=b
  assert {n:sha(b) for n,b in result.items()}==expected1
  assert len({n.casefold() for n in result})==len(result)
 with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for n,b in sorted(result.items()):z.writestr(n,b)
 with zipfile.ZipFile(out) as z:assert {n:sha(z.read(n)) for n in z.namelist()}==expected1
 print(f'Verified {len(expected1)} full output members, original batches unmodified. ZIP container bytes may differ; member hashes exact.')
if __name__=='__main__':main()
