# Saieh Hall courtyard: isolated model-stage recovery and readback

Using the existing PR #2 candidate chain at `d16f575cd67a2100dc0d07680ea7176784d5f9e2`, this independent cloud run recovered only the two pinned Saieh source versions, not the whole campus. Both November Zstandard payloads use the same exact 11_SaiehHall.zip model as their dictionary; they are not chained to one another.

- Earlier tower-window candidate: `32629cb0e64fe8fb73e747a9107a200aa2c1df6022c119aca0b5b7b5b0bb8195`.
- Later courtyard candidate: `d4f234ddb56a4e747658ba47acf54bd644436412fa78cc5d433358dfa2d61018`.
- A fresh Blender 4.3.2 comparison found 144 near and 124 middle polygons reversed in orientation; all corresponding world positions, UVs, material assignments and packed image contents were unchanged. The far mesh was unchanged.
- One independently framed, 192×192 courtyard probe per tier found no coverage change; maximum corresponding depth delta was 0.031 mm. First-hit backfaces dropped from 14,049 to 21 in near and 14,750 to 38 in mid in this specific framing. These counts are not intended to replace the earlier PR's numbers measured with a different camera region. Remaining return faces were not blindly flipped.
- Fresh Blender test-only FBX 7400 exports of the recovered source read back at 59,577 / 22,269 / 718 triangles, with unchanged indexed winding, exact UV, no zero-area polygon, and at most 0.010 mm world-coordinate difference. These are unrelated to the historical 7500 delivery overlay and do not replace it.

Sources and test exports are kept separately on the cloud computer; this commit adds evidence only. No editor import, game test, package, or release.
