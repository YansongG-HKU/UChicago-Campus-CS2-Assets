"""Check the Blender 4.3.2 re-import and ZIP statistics without changing inputs."""
import hashlib
import json
from pathlib import Path
import sys

import numpy as np


def read(p):
    return json.loads(p.read_text(encoding="utf-8"))


def check(condition, detail):
    if not condition:
        raise ValueError(detail)


def det(u):
    a = u[:, 1] - u[:, 0]
    b = u[:, 2] - u[:, 0]
    return a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]


def compare(cache, key, name, actual, prior, trial):
    check(actual["sha"] == (trial["sha256"] if trial else prior["sha"]), name)
    for field in ("version", "units_cm", "images"):
        check(actual[field] == prior[field], (name, field))
    bounds = trial["bounds_m"] if trial else prior["bounds"]
    check(np.allclose(actual["bounds"], bounds, atol=.00008, rtol=0), (name, "bounds"))
    if trial is None:
        for k in ("objects", "triangles", "bytes", "uv_sha", "pos_sha", "normal_sha",
                  "zero", "bad_uv", "uv_1e12", "uv_half_zero", "point"):
            check(actual[k] == prior[k], (name, k))
        return
    check(actual["triangles"] == trial["triangles"] and actual["bytes"] == trial["bytes"], name)
    check(actual["uv_sha"] == trial["uv_sha256"], (name, "UV"))
    for k in ("zero", "bad_uv", "point", "uv_1e12"):
        check(actual[k] == 0, (name, k))
    check(actual["uv_half_zero"] == trial["uv"][1]["zero"], (name, "fp16"))
    check(len(actual["objects"]) == len(prior["objects"]) == 1, (name, "object count"))
    obj = actual["objects"][0].copy()
    obj[1] = prior["triangles"]
    check(obj == prior["objects"][0], (name, "object settings"))
    with np.load(cache / key / (name + ".npz"), allow_pickle=False) as f:
        p, t, n, uv = (f[k] for k in ("p", "t", "n", "uv"))
    for field, parts in (("pos_sha", [p, t]), ("normal_sha", [n]), ("uv_sha", [uv])):
        digest = hashlib.sha256(b"".join(a.tobytes() for a in parts)).hexdigest()
        check(digest == actual[field], (name, field))
    tri = p[t].astype("f8")
    N = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    check((n * N[:, None]).sum(-1).min() >= trial["normal_dot"][0] - .0003, (name, "normal"))
    check(np.isfinite(uv).all(), (name, "UV data"))
    d = det(uv.astype("f8"))
    h = det(uv.astype("f2").astype("f8"))
    check((np.abs(h) <= 2e-9).sum() == trial["uv"][1]["tiny"], (name, "tiny UV"))
    check((d * h < 0).sum() == trial["uv"][1]["flips"], (name, "UV winding"))


def check_asset(cache, sizes, asset):
    home = Path(__file__).resolve().parent
    src = read(home / "evidence" / (asset + ".json"))
    key = src["key"]
    row = read(home / "index.json")[key]
    check(row["final"] == src["final"], "manifest")
    result = read(cache / key / "reopen.json")
    check(set(result) == set(src["source_readback"]), "missing FBX")
    for name, prior in src["source_readback"].items():
        check(result[name]["sha"] == row["final"][name], name)
        compare(cache, key, name, result[name], prior, src["changed"].get(name) or prior.get("offline_export"))
    final = read(sizes)[key]
    check(final["bytes"] == src["size"]["trial_directory_bytes"], final)
    if "trial_zip_sha256" in src["size"]:
        check(final["zip_sha256"] == src["size"]["trial_zip_sha256"], final)
        check(final["zip_bytes"] == src["size"]["trial_zip_bytes"], final)
    print("Blender comparison passed", key, final)


if __name__ == "__main__":
    cache, sizes = map(Path, sys.argv[1:])
    keys = read(Path(__file__).resolve().parent / "index.json")
    for k in keys:
        check_asset(cache, sizes, k.split("/")[-1])
