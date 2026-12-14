import { closeSync, openSync, readdirSync, readFileSync, readSync } from "node:fs";
import { join } from "node:path";

export function preflight(id, files, settings) {
  const errors = [];
  if (!/^[A-Za-z0-9][A-Za-z0-9_]{0,119}$/.test(id)) return ["invalid asset ID"];
  const png = "(?:BaseColor|MaskMap|ControlMask|Normal|Emissive(?:[0-3]|ID[0-3])?)";
  const stem = "(?:" + id + ")(?:_LOD[12])?";
  const tex = new RegExp("^" + stem + "_" + png + "\\.png$");
  const mesh = new RegExp("^" + stem + "(?:_(?:Gls|Win|Wim|Gra|Wat))?\\.fbx$");
  const names = new Set();
  const seen = new Set();
  for (const {name, image, regular} of files) {
    if (seen.has(name.toLowerCase())) errors.push("case collision: " + name);
    seen.add(name.toLowerCase());
    if (!regular) { errors.push("not a regular file: " + name); continue; }
    names.add(name);
    if (mesh.test(name) || name === "settings.json") continue;
    if (!tex.test(name)) { errors.push("unexpected name in scan folder: " + name); continue; }
    if (!image) { errors.push("invalid PNG header: " + name); continue; }
    const [w, h, depth, color] = image;
    if (w !== h || w < 512 || w > 4096 || (w & (w - 1)))
      errors.push("project PNG budget (square power of 2, 512–4096): " + name);
    if (name.endsWith("_MaskMap.png") && ![4, 6].includes(color))
      errors.push("MaskMap requires stored alpha in this project: " + name);
    if (/_EmissiveID[0-3]\.png$/.test(name) && (depth !== 8 || color !== 0))
      errors.push("EmissiveID must be 8-bit grayscale: " + name);
  }
  for (const lod of ["", "_LOD1", "_LOD2"]) {
    if (!names.has(id + lod + ".fbx")) errors.push("missing main mesh: " + id + lod);
  }
  const shares = settings?.sharedAssets === undefined ? {} : settings.sharedAssets;
  if (!shares || typeof shares !== "object" || Array.isArray(shares)) {
    errors.push("sharedAssets must be an object");
    return errors;
  }
  for (const [target, source] of Object.entries(shares)) {
    if (!tex.test(target) || typeof source !== "string" || !tex.test(source) || !names.has(source)) {
      errors.push("shared texture must resolve to a same-folder, present PNG: " + target);
      continue;
    }
    if (names.has(target)) errors.push("both local and shared texture defined: " + target);
    const slot = name => name.slice(name.lastIndexOf("_"));
    if (slot(target) !== slot(source)) errors.push("shared texture slot mismatch: " + target);
  }
  const available = new Set([...names, ...Object.keys(shares)]);
  for (const lod of ["", "_LOD1", "_LOD2"]) {
    for (let i = 0; i < 4; i++) {
      const k = id + lod + "_Emissive";
      if (available.has(k+i+".png") !== available.has(k+"ID"+i+".png"))
        errors.push("unpaired emissive maps: " + k+i);
      if (available.has(k+i+".png") && (available.has(k+".png") || (i && !available.has(k+(i-1)+".png"))))
        errors.push("mixed emissive modes or gap: " + k+i);
    }
  }
  const required = ["BaseColor", "Normal", "MaskMap", "ControlMask"];
  for (const lod of ["", "_LOD1", "_LOD2"]) for (const slot of required) {
    const name = id + lod + "_" + slot + ".png";
    if (!available.has(name)) errors.push("missing project texture slot: " + name);
  }
  return errors;
}

function pngHeader(path) {
  const b = Buffer.alloc(29);
  const fd = openSync(path, "r");
  try { if (readSync(fd, b, 0, b.length, 0) !== b.length) return null; }
  finally { closeSync(fd); }
  if (b.subarray(0,8).toString("hex") !== "89504e470d0a1a0a"
    || b.readUInt32BE(8) !== 13 || b.toString("ascii",12,16) !== "IHDR") return null;
  return [b.readUInt32BE(16), b.readUInt32BE(20), b[24], b[25]];
}
function selfTest() {
  const id = "QA_Chapel";
  const file = (name, image = null, regular = true) => ({name, image, regular});
  const files = ["", "_LOD1", "_LOD2"].map(l=>file(id+l+".fbx"));
  const sharedAssets = {};
  for (const slot of ["BaseColor", "Normal", "MaskMap", "ControlMask"]) {
    for (const level of ["","_LOD2"]) files.push(file(id+level+"_"+slot+".png",[1024,1024,8,6]));
    sharedAssets[id+"_LOD1_"+slot+".png"] = id+"_"+slot+".png";
  }
  const cases = [
    [files, {sharedAssets}, null],
    [files.concat(file("outside.png",null,false)), {sharedAssets}, "not a regular file"],
    [files.concat(file((id+".fbx").toLowerCase())), {sharedAssets}, "case collision"],
    [files.concat(file(id+"_Emissive0.png",[1024,1024,8,6])), {sharedAssets}, "unpaired"],
    [files,{sharedAssets:{...sharedAssets,[id+"_LOD1_BaseColor.png"]:"../private.png"}},"same-folder"],
    [files.filter(e=>e.name!==id+"_LOD2.fbx"),{sharedAssets},"missing main mesh"],
    [files.map(e=>e.name===id+"_MaskMap.png"?file(e.name,[1024,1024,8,2]):e),{sharedAssets},"stored alpha"],
    [files.map(e=>e.name===id+"_Normal.png"?file(e.name,[1024,1000,8,6]):e),{sharedAssets},"PNG budget"],
    [files,{sharedAssets:{...sharedAssets,[id+"_LOD1_BaseColor.png"]:id+"_Normal.png"}},"slot mismatch"],
    [files.concat(file(id+"_LOD1_BaseColor.png",[1024,1024,8,6])),{sharedAssets},"both local and shared"],
    [files,{sharedAssets:null},"must be an object"],
  ];
  for (const [input,settings,expected] of cases) {
    const errors = preflight(id,input,settings);
    if (expected ? !errors.some(x=>x.includes(expected)) : errors.length) throw Error("failed self-test: "+(expected ?? "clean case"));
  }
  return cases.length;
}
if (process.argv.length === 3 && process.argv[2] === "--self-test") {
  console.log(selfTest()+" preflight core cases passed; file parsing and game not tested");
} else try {
  const [dir, id, ...rest] = process.argv.slice(2);
  if (!dir || !id || rest.length) throw Error("usage: node tools/preflight-import.mjs <one staged asset folder> <asset id>");
  const files = readdirSync(dir, {withFileTypes:true}).map(e => ({
    name: e.name, regular: e.isFile(),
    image: e.isFile() && e.name.endsWith(".png") ? pngHeader(join(dir,e.name)) : null,
  }));
  const settings = files.some(e=>e.regular && e.name==="settings.json")
    ? JSON.parse(readFileSync(join(dir,"settings.json"),"utf8")) : {};
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw Error("settings.json must be an object");
  const errors = preflight(id, files, settings);
  if (errors.length) { console.error(errors.join("\n")); process.exitCode=1; }
  else console.log("STAGING STRUCTURE PASS ONLY; FBX/PNG payload semantics, Editor and game not verified");
} catch (e) { console.error(e.message); process.exitCode=2; }
