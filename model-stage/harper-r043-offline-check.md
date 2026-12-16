# Harper Memorial Library · R043 offline model check

R043 is the standalone Harper model, not the R040 courtyard assembly.

| Tier | Triangles after repair |
|---|---:|
| Main | 133,016 |
| LOD1 | 46,717 |
| LOD2 | 432 |

- LOD1: removed one of two coincident, same-facing tower faces. The retained tile represents the same pale stone as the near reference. Blender reopened the edited project and the standalone FBX; the other 46,717 faces' positions, UVs, corner normals and material assignments compared exactly against the original FBX.
- LOD2: recovered the central arches, entrances and outer tower windows with UV/texture patches. Geometry stayed unchanged. The repaired LOD2 FBX reopened with exact UVs and less than 0.008 mm of position drift.
- All three tiers have zero same-facing duplicate triangles, zero zero-area faces and zero collapsed UV triangles under the offline check. Eight packed maps were unchanged in the final LOD1 edit. Small distant details remain simplified.
- [Central arches and entrances](harper-central-arches-and-entries.jpg) · [Tower-end windows](harper-tower-end-fenestration.jpg)
- No Editor import, in-game validation, archive or release. This note does not include the models or textures.
