"""Assemble the selected review models in a new directory. No publication or extraction in place."""
import argparse
import csv
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
BASE = HERE.parent / "20261228-three-campus-review"
LIB = HERE.parent / "20261227-tower-group-and-eaves"
sys.path.insert(0, str(LIB))
from delta import decode, safe, sha, members, readfile, require
from pack import archive


def rows(path):
    with path.open(newline="", encoding="utf-8") as stream:
        return list(csv.DictReader(stream))


def index(path):
    result = {}
    for row in rows(path):
        school, asset = row["asset"].split("/")
        files = result.setdefault(safe(school) + "/" + safe(asset), {})
        f = safe(row["file"])
        require(f not in files, f)
        files[f] = row["sha256"]
    return result


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("source", type=Path, help="verified complete folders under Chicago, Columbia and Penn")
    ap.add_argument("output", type=Path, help="new path")
    ap.add_argument("repos", type=Path, nargs=3, metavar="REPO", help="Chicago Columbia Penn checkouts")
    ap.add_argument("--asset", action="append", help="School/Asset, repeat to select multiple")
    ap.add_argument("--zip", action="store_true", help="also produce separate deterministic archives")
    args = ap.parse_args()
    inputs = json.loads((HERE / "inputs.json").read_text(encoding="utf-8"))
    originals, final = index(BASE / "members.csv"), index(HERE / "files.csv")
    chosen = {row["asset"]: row for row in rows(HERE / "selection.csv")}
    require(set(originals) == set(final) == set(chosen) and len(final) == 153, "scope")
    delta = {}
    for r in rows(HERE / "deltas.csv"):
        key = (r["asset"], r["file"])
        require(key not in delta, key)
        delta[key] = r
    pick = sorted(set(args.asset or final))
    require(pick and set(pick) <= set(final), "unknown asset")
    dst = args.output.absolute()
    require(not dst.exists() and not dst.is_symlink(), dst)
    require(args.source.resolve() not in dst.resolve().parents, "use a sibling of the source")
    dst.parent.mkdir(parents=True, exist_ok=True)
    verified = {}
    with TemporaryDirectory(dir=dst.parent) as tmp:
        root = Path(tmp) / "review"
        for key in pick:
            old, new = args.source / key, root / "models" / key
            require(not old.is_symlink() and old.is_dir() and all(
                p.is_file() and not p.is_symlink() for p in old.iterdir()), old)
            require(members(old) == originals[key], "base mismatch " + key)
            require(set(originals[key]) == set(final[key]), key)
            new.mkdir(parents=True)
            for filename, wanted in final[key].items():
                b = readfile(old / filename)
                step = delta.get((key, filename))
                if step:
                    t = inputs["targets"][key]
                    path = t["dir"] + "/patches/" + key + "/" + filename + ".zst"
                    require(path == step["patch"] and not Path(path).is_absolute() and
                            ".." not in Path(path).parts, path)
                    raw = readfile(args.repos[t["i"]] / path)
                    require(len(raw) == int(step["delta_bytes"]) and sha(raw) == step["delta_sha256"], path)
                    require(step["was"] == sha(b) and step["now"] == wanted, path)
                    b = decode(b, raw)
                    require(len(b) == int(step["bytes"]), path)
                require(sha(b) == wanted, (key, filename))
                with (new / filename).open("xb") as fp:
                    fp.write(b)
            require(members(new) == final[key], new)
            settings = json.loads(readfile(new / "settings.json"))
            for alias, png in settings.get("sharedAssets", {}).items():
                require(safe(png) in final[key] and safe(alias) not in final[key], (key, alias))
            n = sum(p.stat().st_size for p in new.iterdir())
            require(n == int(chosen[key]["unpacked_bytes"]), key)
            report = {"unpacked_bytes": n, "members": len(final[key]), "editor": "NOT_RUN", "game": "NOT_RUN"}
            if args.zip:
                a = archive(new, root / "archives" / (key + ".zip"))
                report.update(a)
                if chosen[key]["zip_sha256"]:
                    require(a["zip_sha256"] == chosen[key]["zip_sha256"], "ZIP mismatch " + key)
                    require(a["zip_bytes"] == int(chosen[key]["zip_bytes"]), "ZIP bytes " + key)
            verified[key] = report
        (root / "receipt.json").write_text(json.dumps(verified, indent=2) + "\n", encoding="utf-8")
        require(not dst.exists() and not dst.is_symlink(), dst)
        root.rename(dst)
    print("Verified", len(verified), "directories in", dst)


if __name__ == "__main__":
    main()
