# Verified model-only texture optimization overlay (2026-12-24)

This branch preserves the original model-QA branch and its files. The overlay is intentionally independent per asset pack. The attached delta(s) have been applied and all output members verified byte-for-byte against the generated candidate. No Editor import, game runtime validation, formal asset bundle or release has been performed.

- `manifest.json` reports the exact measured source and candidate sizes. The scope is available verified candidate records, not all planned unique physical buildings.
- Each `.zip` or `.zip.partNN` group holds the actual texture/settings overlay and complete source/candidate SHA-256 member manifests. Parts are concatenated in numerical order to obtain the ZIP; verify the assembled SHA-256 in manifest.json.
- `apply_verified_delta.py` applies a delta to the precisely normalized source ZIP into a **new** ZIP and checks every source/output member hash. Never run on arbitrary older or newer asset files.
- `shared_texture_pilot.py` and `lossless_png.py` document the reproducible optimization method. Full-set or per-role sharing retains exact source bytes, and LOD1 is shared only when identical (or when the original source lacks a separate map). Lossless PNG optimization changes only IDAT; all non-IDAT chunks and decoded pixels are preserved.
- Runtime asset import and game use require later manual verification. No texture resolution reductions, sculptural or window geometry changes.
