# Mansueto R073 — retain the lower-plinth model; keep upper-rim trials separate

The earlier upper-rim [Blender comparison](./mansueto-upper-dome-seam.jpg) showed that joining the two rims closes much of the missing band. Its remaining six new silhouette hits bunch around tangential views. Tested uniform inward offsets and offsets restricted to the two affected arcs. Each variant reopened with 562 positive-area triangles and unchanged vertical coordinates within 0.01 mm.

On the same 230,688 horizontal probes around the seam (24 views), using the middle body + glass as the comparison:

| Far geometry | New band hits outside the middle model | Middle hits missing in far model | Hits lost vs current lower-plinth model |
| --- | ---: | ---: | ---: |
| Upper-rim join, no inset | 6 | 228 | 0 |
| 20 mm uniform inset | 2 | 314 | 62 |
| 50 mm uniform inset | 0 | 456 | 182 |
| 90 mm uniform inset | 0 | 600 | 302 |
| 24 mm peak inset in two arcs | 2 | 236 | 8 |
| 40 mm peak inset in two arcs | 0 | 242 | 12 |

The localized 40 mm option removes the six protruding samples, but loses existing coverage. Do not promote it based on the cleaner outline count. Keep the original upper-rim join as an unselected trial; next fit the contact line against actual middle-body and glass boundaries at the side entrance rather than shrinking the whole ring. No production mesh or texture was replaced or uploaded.
