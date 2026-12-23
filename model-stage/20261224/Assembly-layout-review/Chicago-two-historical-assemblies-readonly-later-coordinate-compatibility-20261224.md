# Historical Chicago assembly layout: read-only coordinate compatibility

**Scope**: legal Oct07 base08 historical source, compared with actual later independent model candidates. The two Oct13 updated assembly Blend files remain unrecovered; not claimed as latest source or final game acceptance. Layout metadata (placement, assembly and anchor checks) verified exact, unchanged final-index SHA. No model regenerated or modified.

## Ida Noyes Hall / Burton–Judson Courts

The actual historic scene and placement record agree for every LOD: Ida origin (0,0,0), Burton (145,0,0)m with zero rotation/unit scale. The record explicitly says non-georeferenced inspection only, not a campus placement. Actual candidate coordinate alignment supports this inspection arrangement. Historic Main/Mid AABB gap 58.845m; current candidates use the same separation; far gap historic 59.790m and current 59.352m due local far model refinement. These are separate physical buildings and cannot be claimed to form an actual connected or surveyed campus layout.

## Law Quadrangle

Original author layout local reconstruction frame +X east/+Y north/+Z up. D'Angelo origin; Law Classroom Administration translation (+12.25,+26.75,0)m, no rotation or scale change. Both models are independently retained. Authored structural hallway seam centers at (-21,-5,0) and (21,-5,0)m; 10m along Y, height 4.5m; opposite facade normals, original 1cm consistency target (not survey tolerance).

Readback of actual later independent mesh candidates with the authored rigid transforms:

| Tier | Sill/header structural probes within 1cm | Correct opposed normals | Worst actual pair surface gap |
|---|---:|---:|---:|
| MAIN | 76/76 | 76/76 | 0.9995 mm |
| LOD1 | 76/76 | 76/76 | 0.9995 mm |
| LOD2 | 76/76 | 76/76 | 0.0071 mm |

All 228 sampled structural cross-asset points matched the original authored target. This supports coordinate-compatible combination and physical local seam matching at tested surfaces. It is not a real campus survey, not full collision/watertightness checking, no citizen pathfinding or Editor/game validation. The updated Oct13 assembly Blend file remains independently source-blocked.

Precise original source paths and SHA values, actual historical source transforms, per-asset actual model checksum/distance data and center seam evidence are in the companion JSON.
