# Rockefeller Chapel R091 — offline three-tier readback, 2026-12-16

The same Blender candidate contains the previously repaired LOD1 UVs and the LOD2 roof tile fix. Exported only the selected asset mesh for each tier, then reopened each FBX in an empty Blender scene. No studio objects were exported.

| Tier | Triangles | Zero-area triangles | Collapsed / out-of-atlas UV triangles |
| --- | ---: | ---: | ---: |
| Main | 79,600 | 0 | 0 / 0 |
| LOD1 | 46,476 | 0 | 0 / 0 |
| LOD2 | 384 | 0 | 0 / 0 |

Triangle-to-triangle readback matched all faces; maximum position difference 0.0112 mm and no measured UV change. Each mesh retained one named material and one UV layer. All four 4096×4096 design maps (BaseColor, Normal, MaskMap, Emissive) decoded and matched the packed Blender images byte for byte. This checks the offline source materials; it does not establish game texture-channel binding.

[Roof tile comparison](./rockefeller-far-roof-tile-scale.jpg). Still open: far-tier upper tower openings and the visual texture transition. No Editor import, gameplay, packaging or model-file publication.
