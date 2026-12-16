# Regenstein–Mansueto approach seam: offline fit

![Reopened mid-distance pair and isolated receiver](./library-approach-seam-fit.jpg)

A separate rounded receiver model now has a floor, roof, frame and glass at each of its three detail levels. A derived copy of the Mansueto bridge was trimmed at the same joint plane (bridge-local Y = 27.35 m); neither standalone building was overwritten.

Fresh Blender FBX readback of the five Mansueto files: opaque meshes 76,126 / 5,850 / 566 triangles; near/mid glass 9,174 / 3,246. Untouched triangle positions and UV coordinates matched (worst position drift below 0.005 mm; worst normal-vector difference 0.016). The rounded receiver also reopens in six separate opaque/glass FBXs. An independent pair of ray trees tested each walking surface after reopen: 1,426 points per detail level; no sampled gap or two overlapping floor owners, maximum height discrepancy under 0.009 mm. This is a sample of the center walking strip, not an occupancy or pathfinding test.

The left view uses reopened LOD1 geometry, original building textures, and a provisional transition frame; the right isolates the curved receiver from the buildings. Exterior wall returns, final receiver surface maps, and the seam finish are still pending. No Editor import, in-game validation, distribution package, or binary model upload.
