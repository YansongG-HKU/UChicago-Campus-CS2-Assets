# Rockefeller Chapel R091 — offline UV repair candidate

Recovered the exact `Rockefeller_Chapel_v0.1` standalone model from both parts of the pinned November candidate manifest at `d16f575cd67a2100dc0d07680ea7176784d5f9e2`. Source BLEND SHA-256: `f1360c040f6cc703d704dfb127d082f276d638bdbfa20b14c8a8a64a70362b89`. This is not the v0.2 variant.

- Blender 4.3.2 opened the source: 79,600 / 46,469 / 364 triangles (main / LOD1 / LOD2); all three have no zero-area geometric triangles and four embedded original textures. Studio ground excluded.
- Fixed three collapsed LOD1 UV triangles on faces 104, 11593 and 11599 by projecting from a same-plane, same-direction adjacent triangle with two confirmed UV anchors; no sound neighboring triangle's loops changed. The other four collapsed triangles (111, 9332, 11573, 34312) have no unambiguous support by this rule and were kept as-is.
- Fresh Blender readback compared all three meshes: identical vertex coordinates, indexed faces, corner normals, material slots and polygon material indices; identical SHA-256 for all four packed images; exactly three changed LOD1 UV corner coordinates, none in other tiers. Temporary FBX 7400 round-trip for LOD1 retained 46,469 triangles, zero geometric degenerates and four collapsed UV triangles. Candidate BLEND SHA-256: `b17ccd14cdd99439f0d35796f32b1c5e7ea49093ca74cd0bfe61092a804dc60f`.
- Baseline screen-space silhouette IoU across 16 oblique azimuths plus top-down, 128 × 128 samples each: worst 99.98% LOD1, 93.24% LOD2 versus main. This is a limited geometry diagnostic, not visual texture sign-off.

Original untouched. Candidate remains for further offline review; no asset binaries, package, Editor or game validation in this change.
