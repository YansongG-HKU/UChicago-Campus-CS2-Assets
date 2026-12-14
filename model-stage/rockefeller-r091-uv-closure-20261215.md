# Rockefeller Chapel R091 — collapsed UV check closed

Follow-up to [the seam transfer](rockefeller-r091-uv-facade-20261215.md). The last original collapsed LOD1 UV triangle (34312) was not a first hit from the eight previously sampled exterior directions. Local rays still identified the same plane and orientation in the main tier. The wall geometry was retained and split into six triangles at two existing seams to copy its four near-tier chart regions, rather than assigning an arbitrary interior color.

Fresh Blender readback found identical corner signatures on all 46,470 other LOD1 faces compared with the previous candidate. Main, far and all four packed texture hashes are unchanged. 666 local probes over the repaired region agreed with the main tier within 0.000000134 UV and 0.00000048 m. The test-only FBX 7400 middle tier read back with 46,476 triangles, no zero-area geometric triangles, and no collapsed UV triangles. The original middle tier had seven collapsed UV triangles; this candidate has none.

Candidate BLEND SHA-256: `5fc4668f0b72fc9fdbf2778b96c5eb349f3f5a46719dcd94717c25a2b1219a08`. Originals and earlier candidates preserved. This closes the targeted UV defect only; overall rendered appearance and model-stage sign-off remain open. No binaries uploaded; no Editor, game, release or packaging.
