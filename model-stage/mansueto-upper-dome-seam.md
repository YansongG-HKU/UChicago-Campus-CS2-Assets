# Mansueto Library: upper dome seam trial

![Same-camera offline comparison](mansueto-upper-dome-seam.jpg)

This is separate from the lower plinth repair. The top of the previous low-detail plinth had 32 segments, while the glass edge had 72 vertices and a slightly varying elevation. The trial replaces only the 64 intervening trim triangles with a 104-triangle strip stitched to both exact boundaries. The prior lower plinth repair, 355 vertices, and 458 other faces with UVs and normals remain intact. 562 positive-area triangles reopened in Blender. No material images were rewritten.

24 azimuths and 230,688 low-height ray samples against the middle model: reference hits missed by far geometry fell from 4,274 to 228; hits more than 5 m behind the middle reference fell from 8,797 to 42. No former far hit was lost. The trial adds six tangential samples outside the middle reference and seven hits more than 2 m in front of the first middle hit. It is not promoted over the previous candidate; edge/entrance depth needs additional checks.

Trial SHA-256: `bbac7d88bd5a4980ef00fd21ae5ccfd429ee981ecbbf241ed96badc67b991015`. Evidence only: no binaries, editor import, or game check.
