from pathlib import Path
from PIL import Image
from restore import archives, sha
import sys,io,zipfile
root = Path(sys.argv[1])
(_, data), = [(p,b) for p,b in archives(root/'ChicagoStage/20261224/CobbGate') if p.suffix=='.zip']
with zipfile.ZipFile(io.BytesIO(data)) as z:
    orig=z.read('CobbGate_Normal.png')
dest, = (root/'ChicagoPack').glob('*/CobbGate/CobbGate_Normal.png')
opt=dest.read_bytes()
if sha(orig)!='5fd2b165b4a01ebabedcf700a78f9cb5e59f6637fef1b2b19e4d5e8a0f823bc2' or sha(opt)!='913ce9c4f906dee99fc395eacb4d2bb77f6bcfdf25803cef56d10e57783550ba':
    raise ValueError('Cobb Gate map mismatch')
def pixels(b):
    with Image.open(io.BytesIO(b)) as im:
        return im.mode,im.size,im.tobytes()
if pixels(orig)!=pixels(opt):
    raise ValueError('Cobb Gate decoded normal mismatch')
print('Verified Cobb Gate normal pixel equivalence')
