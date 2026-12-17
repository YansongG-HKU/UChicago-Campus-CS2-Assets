# Regenstein Library R086: offline model acceptance

- Main / middle / far body files reopened in Blender 4.3.2: 51,834 / 20,642 / 788 triangles, no defined zero-area triangles, same-facing duplicates, collapsed UV triangles, or UVs outside bounds. Original recovery data untouched. The paired connector is a separate asset.
- Restored 18 far roof vent triangles; 357 of 1,681 roof control rays improved, zero worsened. Removed 230 exact same-facing middle duplicates: no losses on 2,990 shared exterior hits, maximum drift ~7.6 micrometres. 16-view worst silhouette overlap 97.846%, unchanged.
- The original far atlas reused UV space across visible bays. Isolated 40 window-bearing wall charts, keeping day material texels intact with original-density copying. Reprojected the original weak [8,8,6] glow; the shifted 0.25 m grid showed 91.6% precision, 95.0% recall, and p95 nearest-window discrepancy ≤0.25 m both directions on four sides. Light has been amplified only in the comparison render.
- The 1024 atlas trial softened the day facade, so this offline candidate uses 2048 for the five far maps: 140,821 → 586,411 total PNG bytes. Runtime texture format and memory cost are not verified; check them in the later game phase.
- [Blender comparison](regenstein-final-offline-model.jpg). No Editor import, game check, package, or release; only the evidence and receipt are committed here.
