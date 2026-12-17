# Mansueto Library · far dome-base repair

The selected 562-triangle far model joins the existing plinth to the lower glazing edge. No global inset was applied. The standalone FBX reopened in Blender: 355 unchanged positions and 458 unchanged face signatures, including decoded UV and normals, relative to the prior lower-plinth candidate. Four original main/LOD1 body and glass FBX files were not changed.

| Reference, 0.59–0.70 m band, 230,688 rays | Prior missed | Repaired missed | Prior >5 m behind | Repaired >5 m behind |
|---|---:|---:|---:|---:|
| Main with glass | 4,464 | 412 | 8,818 | 55 |
| LOD1 with glass | 4,274 | 228 | 8,797 | 42 |

Neither reference loses a previously covered ray. The 13 low-angle cases flagged against LOD1 all hit the main model; the new surface was within 1.80 m along the ray (only one sits in front of main, by 0.015 m). The checks concern the joint band, not the whole model or Editor behavior.

All five FBX files reopen and have no exact same-facing duplicate, zero-area face or collapsed UV. Ten PNG maps decode, including both RGBA control masks. [Matched-camera comparison](mansueto-dome-base-repair.jpg). No model binaries or maps are included in this commit. No Editor import, in-game check, packaging or release.

Whole-model offline pass: 32 directions at 3°, 15°, 32° and 60° elevation, using the main body and glass as the reference. The minimum silhouette intersection-over-union is 0.9921 for LOD1 and improves from 0.9666 to 0.9730 for LOD2. At this sampling scale the repaired model loses no previously covered ray and adds no ray outside the reference outline. The selected near, mid and far meshes are ready as offline model candidates; game-specific glass and mask binding remain unverified.
