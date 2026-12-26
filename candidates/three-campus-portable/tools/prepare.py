"""Recover the model records from local Git repositories into a fresh workspace."""
import argparse, subprocess, sys, tarfile, tempfile
from pathlib import Path
from restore import restore
from isolate import main as isolate
from delivery import replay

TOOLS=Path(__file__).resolve().parent
HEADS={'Chicago':'699f37093bc78d1172a2c880853b0f6d20cf1a0f',
       'Columbia':'1590175edd5d3a1910372100e853c3d76fa48332',
       'Penn':'2b4d7993b8e481ac3984e2cf23857b9e95e8d138'}

def git_tree(repo,head,location,dest):
    dest.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryFile(dir=dest) as buf:
        # Preserve repository-root .gitattributes for the LFS-tracked QA trees.
        args=[head,location] if location=='model-qa' else [head+':'+location]
        subprocess.run(['git','archive',*args],cwd=repo,stdout=buf,check=True)
        buf.seek(0)
        with tarfile.open(fileobj=buf) as t:
            t.extractall(dest,filter='data')

def prepare(args):
    root=args.output.resolve()
    root.mkdir(parents=True,exist_ok=False)
    for school,head in HEADS.items():
        repo=getattr(args,school.lower()).resolve(strict=True)
        stage=root/(school+'Stage')
        for label in ['model-stage','texture-optimization/20261224']:
            git_tree(repo,head,label,stage if label=='model-stage' else stage/label)
        extra=[]
        if school!='Chicago':
            git_tree(repo,head,'model-qa',stage)
            if school=='Columbia':
                extra=[repo/n/'textures' for n in ['PupinHall','LewisohnHall']]
            else:
                extra=sorted(repo.glob('Quad*/textures'))
        restore(stage,root/(school+('Pack' if school=='Chicago' else 'Set')),extra)
    subprocess.run([sys.executable,TOOLS/'verify_cobb.py',root],check=True)
    subprocess.run([sys.executable,TOOLS/'kent.py',args.tree,root/'kent.json'],check=True)
    def blender(script,*params):
        subprocess.run([args.blender,'-b','-t','2','--factory-startup','--python-exit-code','1',
                        '--python',script,'--',*params],check=True)
    blender(TOOLS.parents[1]/'20261120-three-campus/tools/portable_readback.py',root/'kent.json',
            'Chicago',root/'KentPortable')
    isolate(root,root/'Standalone')
    for school in HEADS:
        blender(TOOLS/'blender_check.py',root/'Standalone',root/'Normalized',school,'--paths-only')
    replay(root/'Normalized',root/'Delivery',TOOLS.parent/'patches',args.only)
    print('Complete:',root/'Delivery/archives')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for s in HEADS:
        p.add_argument('--'+s.lower(),required=True,type=Path)
    p.add_argument('--tree',type=Path,required=True,help='Verified Chicago Campus_Strict_20261013 or technical tree')
    p.add_argument('--output',required=True,type=Path)
    p.add_argument('--blender',default='blender')
    p.add_argument('--only',nargs='+',help='School/Asset keys from patches/index.json')
    if not __debug__:
        p.error('Do not disable assertions')
    prepare(p.parse_args())
