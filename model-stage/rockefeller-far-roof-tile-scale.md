# Rockefeller Chapel R091 — far nave roof texture scale

[Before/after and mid-tier reference from both sides](rockefeller-far-roof-tile-scale.jpg).

The two far nave roof slopes each stretched one roof tile chart across the entire length. The candidate keeps the original slopes, ridge and eaves at the same positions, and replaces only four triangles with 24 triangles to support six shorter UV bands per side (far total 364 → 384). The texture density follows the existing near/mid model rather than treating the original visual grid as tile size. All 360 other far triangles retain indexed shapes, UVs and material assignments; four packed map byte streams are unchanged. Main, previously corrected LOD1, chapel tower, and ancillary roofs unchanged.

A Blender BVH check covered 80,000 rays over five directions, 44,951 common hits, zero hit/miss changes, max depth drift 0.00763 mm. Export and fresh Blender import: 384 triangles, no zero-area faces, max world coordinate drift 0.01117 mm, zero compared UV drift. Fixed-view offline renders show that the large grid disappeared. The far tower apertures and any other surface checks remain separate; not game, Editor, or package evidence.

Cloud candidate FBX SHA-256: `115d29ef0753e7eb3c00ae05d0fc4fa4d092fd0cf2a334bf353c6dc7a88caf00`. This draft stores only the render and evidence.
