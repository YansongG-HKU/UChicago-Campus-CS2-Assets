# Regenstein R086 — textured local portal exports, wall subtask only

The previously proven west wall opening is now represented in separate model-stage FBXs for main, LOD1 and LOD2. Boundary splits carry interpolated per-corner UV and smooth normals; outside the opening the authored corners, material assignment and vertex identities are retained. An initial positional weld lost 230 mid-tier triangles on reopening and was rejected; the selected revision retains topology at coincident-but-distinct original vertices.

Fresh Blender 4.3.2 reopening matched all 51,856 / 20,898 / 776 output triangles' positions, corner UVs and normal vectors to the pre-export cut within the measured tolerances: maximum position difference 0.012 mm, UV difference zero, maximum unit normal component-vector delta below 0.00010. All 51,787 / 20,823 / 769 untouched source triangles were matched; material indices unchanged. The existing vertex identity and matched attributes are not a claim that source FBX bytes, edge IDs or Blender material graphs are identical after export.

With the reopened FBXs, all 125 just-above-sill and 375 upper local approach rays per tier still clear; 75 below, 75 above, and 30 side controls hit the wall as before. The [six matched wall views](regenstein-three-textured-portals.jpg) use the same extracted source base color and normal atlases. The zigzag edge from the real façade's fins is visible and will receive closed returns, not a larger box cut.

Remaining: the single glazed round receiver, finished masonry returns, trimmed deck integration/reopen, and final visual review. Do not label the whole pair ready. Only notes and Blender comparison in this draft. No edited model binaries or source textures published; nothing imported into the game.
