"""Build Assets/Shaders/CityWater.graphShader: one Custom Code node (Tools/city/CityWater.codenode.glsl) fed by
four vec4 Float Parameters (fill, look, colW, colH), into the 3D Shader output.

The node blocks are copied from "Assets/Shaders/codeNode 2.graphShader" (made by Lens Studio 5.25.2), so the
file has exactly the structure Lens Studio writes. Run from the project root:
    python3 -I Tools/city/make_city_shader.py
Then in Lens Studio: create a material whose pass is this graph (see NOTES-city.md).
"""
import re
import sys

TEMPLATE = "Assets/Shaders/codeNode 2.graphShader"
CODE = "Tools/city/CityWater.codenode.glsl"
OUT = "Assets/Shaders/CityWater.graphShader"

# (script name, code input, title, default)
PARAMS = [
    ("fill", "fillIn", "Fill (level, edge width, wave, complete)", [0.0, 0.06, 0.03, 0.0]),
    ("look", "lookIn", "Look (brightness, flow speed, receiving, near)", [1.0, 1.0, 0.0, 0.0]),
    ("colW", "colWIn", "Water colour (rgb, ghost)", [0.30, 0.74, 0.88, 0.0]),
    ("colH", "colHIn", "Highlight colour (rgb, completion pulse)", [1.0, 0.95, 0.85, 0.0]),
    ("colS", "colSIn", "Structure colour (rgb, unused)", [1.0, 0.74, 0.42, 0.0]),
]

src = open(TEMPLATE).read()
code = open(CODE).read().rstrip("\n")

# split the template into node blocks ("    NodeN:" at 4 spaces, up to the next one or the subgraph footer)
head, rest = src.split("  ChildNodes:\n", 1)
parts = re.split(r"(?m)^(    Node\d+:\n)", rest)
footer_split = re.split(r"(?m)^(  IsSubGraph0:)", parts[-1], maxsplit=1)
parts[-1] = footer_split[0]
footer = footer_split[1] + footer_split[2]
blocks = {}
for i in range(1, len(parts), 2):
    body = parts[i + 1]
    tid = re.search(r"(?m)^      TemplateID: (\S+)", body).group(1)
    blocks.setdefault(tid, body)
float_tpl = blocks["nodes_inputs_parameters_float"]
code_tpl = blocks["node_util_custom"]
main_tpl = blocks["nodes_main_graph"]


def set_field(body, pattern, value):
    new, n = re.subn(pattern, value, body, count=1, flags=re.M)
    if n != 1:
        sys.exit("pattern not found: " + pattern)
    return new


def ids(body, dep, level):
    body = set_field(body, r"^      DependencyIndex: \d+$", "      DependencyIndex: %d" % dep)
    return set_field(body, r"^      LevelID: \d+$", "      LevelID: %d" % level)


def fmt(v):
    return "[" + ", ".join("%.2f" % x for x in v) + "]"


# code node: level 0. Replace the code text and the input ports.
cn = ids(code_tpl, 0, 0)
code_block = "\n".join(("            " + ln) if ln.strip() else "" for ln in code.split("\n"))
cn = re.sub(r"(?ms)^        Code:\n          ClassType1: TEXT\n          String: \|-\n.*?(?=^        CustomCodeNodeAsset:)",
            "        Code:\n          ClassType1: TEXT\n          String: |-\n" + code_block + "\n", cn, count=1)
# drop the template's input ports (between UseExternalFile and ngs_Height), add ours
ports = ""
for k, (name, cin, title, d) in enumerate(PARAMS):
    ports += "        %s:\n          Connection0:\n            NodeLevelID: %d\n            PortID: Output\n          Variable: [0.0, 0.0, 0.0, 0.0]\n" % (cin, k + 1)
cn = re.sub(r"(?ms)(^        UseExternalFile:\n          Variable: false\n).*?(?=^        ngs_Height:)", lambda m: m.group(1) + ports, cn, count=1)
cn = set_field(cn, r"^      PositionX: -?\d+$", "      PositionX: -59")
cn = set_field(cn, r"^      PositionY: -?\d+$", "      PositionY: 91")

nodes = [cn]
for k, (name, cin, title, d) in enumerate(PARAMS):
    b = ids(float_tpl, k + 1, k + 1)
    b = set_field(b, r"^        Default:\n          Variable: \[.*\]$", "        Default:\n          Variable: " + fmt(d))
    b = set_field(b, r"^        ScriptName:\n          String: .*$", "        ScriptName:\n          String: " + name)
    b = set_field(b, r"^        SortIndex:\n          Variable: \d+$", "        SortIndex:\n          Variable: %d" % k)
    b = set_field(b, r"^        Title:\n          String: .*$", "        Title:\n          String: " + title)
    b = set_field(b, r"^      PositionY: -?\d+$", "      PositionY: %d" % (60 + 150 * k))
    b = set_field(b, r"^      Title2: .*$", "      Title2: " + title)
    nodes.append(b)

# 3D shader output: level 5, FinalColor from the code node's result
mn = ids(main_tpl, len(PARAMS) + 1, len(PARAMS) + 1)
mn = re.sub(r"(?ms)(^        FinalColor:\n          ClassType1: COLOR\n          Connection0:\n            NodeLevelID: )\d+(\n            PortID: )\w+",
            lambda m: m.group(1) + "0" + m.group(2) + "result", mn, count=1)
nodes.append(mn)

out = head + "  ChildNodes:\n"
for i, b in enumerate(nodes):
    out += "    Node%d:\n" % i + b
# footer (IsSubGraph0..3, main subgraph) as Lens Studio wrote it; it does not depend on the node count
out += footer
open(OUT, "w").write(out)
print("wrote", OUT, len(nodes), "nodes,", len(out), "bytes")
