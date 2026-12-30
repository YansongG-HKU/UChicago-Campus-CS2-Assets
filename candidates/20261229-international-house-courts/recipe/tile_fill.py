"""Per-chart dilation for long tapered projections. Preserve every sampled pixel and never reuse an adjacent tile."""
from building_parts import Bake,Tiles,SimpleNamespace
from antialias import lossless,encode_png,digest,Image,np,distance_transform_edt,ROLES
class Filled(Bake):
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        tiles=Tiles([body],self.s,self.pad,4,lambda c:self.density.get(c.key,1.))
        self.boxes=[c.tile[:4]for c in tiles.charts]
        return tiles.q,tiles.stat
    def export(self):
        super().export()
        n=self.s
        owner=np.zeros((n,n),bool)
        sy,sx=np.indices((n,n))
        for x,y,w,h in self.boxes:
            # UV origin is at the bottom. The PNG is stored top-to-bottom.
            top=n-y-h
            sel=np.s_[top:top+h,x:x+w]
            assert not owner[sel].any() and self.hit[sel].any()
            owner[sel]=True
            dy,dx=distance_transform_edt(~self.hit[sel],return_distances=False,return_indices=True)
            sy[sel]=top+dy
            sx[sel]=x+dx
        assert (owner|~self.hit).all() and self.hit[sy[owner],sx[owner]].all()
        self.cfg['tile_fill']=dict(tiles=len(self.boxes),padded=int((owner&~self.hit).sum()))
        for role in ROLES:
            png=self.stem+'_LOD2_'+role+'.png'
            path=self.output/png;ref=self.src/png
            with Image.open(path)as im:rgb=np.asarray(im)
            if role=='BaseColor':assert rgb.shape[-1]==4 and (rgb[:,:,3][self.hit]==255).all()
            buf=rgb[sy,sx]
            assert np.array_equal(buf[self.hit],rgb[self.hit])
            if role=='BaseColor':
                assert (buf[owner,3]==255).all()
                # Both source base-color maps are opaque, including their unused border.
                buf[:,:,3]=255
            path.write_bytes(lossless(encode_png(ref.read_bytes(),buf),2))
            assert np.array_equal(buf,np.asarray(Image.open(path)))
            self.cfg['textures'][role]=dict(sha=digest(path),bytes=path.stat().st_size,delta=path.stat().st_size-ref.stat().st_size)
