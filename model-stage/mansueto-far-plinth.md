# Mansueto Library R073: distant plinth seam

A horizontal side view exposed a 9.6 cm through-slit between two matched vertex rings at Z=0.185 and 0.281 m. The middle mesh does not have the systematic slit. The candidate stitches 32 matching positions with 64 triangles, bringing the far mesh from 458 to 522 triangles. The dome and entrance volume were not remodelled. The new trim reuses a pale, non-emissive region in the existing far atlas; no texture pixels changed.

The candidate preserves all 355 original positions and the original faces, normal and UV values. It appends indexed faces, UVs, tangents and normals in the FBX 7500 source; the re-export trial's small normal drift is not part of this candidate. Fresh Blender readback found 522 non-degenerate triangles, with original positions, UVs and decoded corner normals unchanged.

12 horizontal azimuths sampled 122,760 rays from Z=0.054–0.576 m against the middle body and glass. Misses where the middle had a hit fell from 9,784 to 136; no newly occupied pixel was outside the middle reference and no originally occupied sample was lost. Entrance depth and remaining localized misses are separate from this seam. In the fixed low side render, 6,497 completely transparent pixels became opaque; the matched render uses the existing color and normal maps in Blender.

This is offline model evidence only. No edited model binaries, original archives, Editor import, game validation or packaging were submitted.
