# Regenstein R086 | far courtyard wall overlap, 2026-12-15

After [exact source recovery](regenstein-r086-readback-20261215.md), matched-camera packed base-color and normal renders show two near-black recessed faces on the far LOD. A neutral material without image inputs reproduces the issue; sampled split normals on the flagged far faces agree with face normals. The fix is not a blanket texture or normal-channel change.

At two +X wall strips, the 28 m skin is entirely coplanar inside the same-facing 30.20 m skin. Remove only the four shorter vertical triangles (source IDs 51, 114, 249, 312). The covered overlap removed is 529.69 m² and 331.36 m² (model area). Kept wall UVs and corner normals are identical to source. 523,084 rays across four fixed directions keep the same coverage and ≤0.073 mm numeric depth difference. The reopened candidate keeps all vertex positions, materials, transforms, main/mid geometry and 10 packed image SHA-256 values. Local far FBX7400 reopened with 774 triangles and no zero-area face (source: 778 triangles).

[Matched before/after crop and overlap schematic](./regenstein-r086-wall-comparison.jpg). One dark patch clears in the pictured view. A separate dark patch remains left of it; do not claim that the entire courtyard, all overlaps or all materials are accepted. The 0.68 m whole-model roof-extrema difference localized to a small central detail in 25 grid hits (30.88 m vs 30.13 m at the same x/y), not a wholesale roof-height loss. The measured base inset and that roof detail were not altered.

Candidate blend SHA-256 `92dddfb5b3fae5477acf1b504766dda90536a4aaedf8238611b1614742ca74ad`; local test-only FBX `091c2ae61edb6ea18009c1f8c6c30b124b7b7e7614d943f029b452b78a828f53`. No binary payload, game import, packaging or release.
