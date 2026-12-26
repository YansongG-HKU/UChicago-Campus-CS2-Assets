"""Reproduce only the isolated, constant-colour swatches. No resize or channel conversion."""
import io
import struct
import zlib

import numpy as np
from PIL import Image


def chunks(data):
    assert data[:8] == b'\x89PNG\r\n\x1a\n'
    i = 8
    while i < len(data):
        n = int.from_bytes(data[i:i+4], 'big')
        chunk = data[i:i+12+n]
        assert zlib.crc32(chunk[4:-4]) == int.from_bytes(chunk[-4:], 'big')
        yield chunk
        i += n + 12
    assert i == len(data)


def swatch(data, patches):
    # Retain all non-IDAT bytes and the original row filters. Recompute only prediction
    # residuals that can change, including the right and bottom neighbouring pixels.
    original = list(chunks(data))
    h = struct.unpack('>2I5B', original[0][8:-4])
    size = h[0]
    assert size == h[1] and h[2] == 8 and h[3] in (2, 6) and h[4:] == (0, 0, 0)
    pixels = np.array(Image.open(io.BytesIO(data)))
    channels = pixels.shape[2]
    changed = False
    for (a, b), (x, y) in patches.items():
        tile = pixels[y-32:y+32, x-32:x+32]
        if (tile != pixels[b, a]).any():
            changed = True
            tile[:] = pixels[b, a]
    if not changed:
        return data
    raw = zlib.decompress(b''.join(c[8:-4] for c in original if c[4:8] == b'IDAT'))
    rows = np.frombuffer(raw, dtype='u1').reshape(size, 1+size*channels).copy()
    for x, y in patches.values():
        a, b = x-32, y-32
        tile = pixels[b-1:b+65, a-1:a+65].astype('i2')
        left, above, diag = tile[1:, :-1], tile[:-1, 1:], tile[:-1, :-1]
        # PNG Paeth predictor with the mandated tie order.
        dist = np.stack([abs(above - diag), abs(left - diag), abs(left + above - 2*diag)])
        paeth = np.choose(dist.argmin(axis=0), [left, above, diag])
        residual = tile[1:, 1:].copy()
        kinds = rows[b:b+65, 0]
        for mode, predictor in enumerate((left, above, (left+above)//2, paeth), 1):
            residual[kinds == mode] -= predictor[kinds == mode]
        rows[b:b+65, 1+a*channels:1+(a+65)*channels] = residual.reshape(65, -1).astype('u1')
    stream = zlib.compress(rows.tobytes(), level=8)
    record = b'IDAT' + stream
    new_idat = struct.pack('>I', len(stream)) + record + struct.pack('>I', zlib.crc32(record))
    parts = [data[:8]]
    for chunk in original:
        if chunk[4:8] == b'IDAT':
            if new_idat:
                parts.append(new_idat)
                new_idat = None
        else:
            parts.append(chunk)
    result = b''.join(parts)
    assert np.array_equal(np.asarray(Image.open(io.BytesIO(result))), pixels)
    return result


def update(name, data, profile):
    if not profile['patch'] or not name.endswith('.png') or name.endswith('_Emissive.png'):
        return data
    plates = profile['swatches'].get(2 if '_LOD2_' in name else 0)
    return swatch(data, plates) if plates else data
