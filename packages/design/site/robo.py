#!/usr/bin/env python3
"""Compacta o robô 3D original (robot.glb do aplicativo) para o site, sem mudar forma, material nem animação. Uso: robo.py robot.glb robot.bin

Formato: gzip de [tamanho do JSON, 4 bytes][JSON][dados]. Posição em 16 bits, normal em 8, índice em 16; animação em 32 bits, sem perda.
"""
import array, gzip, json, struct, sys
d = open(sys.argv[1], "rb").read(); n = struct.unpack_from("<I", d, 12)[0]; j = json.loads(d[20:20 + n]); b = d[28 + n:]
def nums(i):
    a = j["accessors"][i]; v = j["bufferViews"][a["bufferView"]]; w = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]; t = {5126: "f", 5123: "H", 5125: "I"}[a["componentType"]]
    at = v.get("byteOffset", 0) + a.get("byteOffset", 0); c = a["count"] * w; return array.array(t, b[at:at + c * struct.calcsize(t)])
pos, nor, idx, nodes, big = array.array("h"), array.array("b"), array.array("H"), [], 0.0
for m in j["meshes"]:
    for p in m["primitives"]: big = max(big, max(map(abs, nums(p["attributes"]["POSITION"]))))
for x in j["nodes"]:
    o = {"n": x.get("name", ""), "p": -1, "r": [*x.get("translation", [0, 0, 0]), *x.get("rotation", [0, 0, 0, 1]), *x.get("scale", [1, 1, 1])], "m": []}; nodes.append(o)
    if "mesh" not in x: continue
    for p in j["meshes"][x["mesh"]]["primitives"]:
        first = len(pos) // 4; q, r, t = nums(p["attributes"]["POSITION"]), nums(p["attributes"]["NORMAL"]), nums(p["indices"])
        for i in range(0, len(q), 3): pos.extend([*(round(v / big * 32767) for v in q[i:i + 3]), 0]); nor.extend([*(round(max(-1, min(1, v)) * 127) for v in r[i:i + 3]), 0])
        k = j["materials"][p["material"]]; g = k.get("pbrMetallicRoughness", {}); e = k.get("extensions", {}); c = e.get("KHR_materials_clearcoat", {})
        o["m"].append([len(idx), len(t), g.get("baseColorFactor", [1] * 4), [*k["emissiveFactor"], e.get("KHR_materials_emissive_strength", {}).get("emissiveStrength", 1)] if "emissiveFactor" in k else [0] * 4,
                       [g.get("metallicFactor", 1), g.get("roughnessFactor", 1), c.get("clearcoatFactor", 0), c.get("clearcoatRoughnessFactor", 0)]]); idx.extend(first + v for v in t)
for i, x in enumerate(j["nodes"]):
    for c in x.get("children", []): nodes[c]["p"] = i
keys, clips = array.array("f"), {}
for a in j["animations"]:
    tr = []
    for c in a["channels"]:
        s = a["samplers"][c["sampler"]]; t, v = nums(s["input"]), nums(s["output"]); tr.append([c["target"]["node"], {"translation": 0, "rotation": 3, "scale": 7}[c["target"]["path"]], len(t), len(keys)]); keys.extend(t); keys.extend(v)
    clips[a["name"]] = tr
assert len(pos) // 4 < 65536
h = json.dumps({"scale": big / 32767, "v": len(pos) // 4, "i": len(idx), "k": len(keys), "nodes": nodes, "clips": clips}, separators=(",", ":"), ensure_ascii=False).encode(); h += b" " * (-len(h) % 4)
raw = struct.pack("<I", len(h)) + h + keys.tobytes() + pos.tobytes() + nor.tobytes() + idx.tobytes()
open(sys.argv[2], "wb").write(gzip.compress(raw, 9, mtime=0)); print(len(raw), len(gzip.compress(raw, 9)))
