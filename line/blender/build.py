# -*- coding: utf-8 -*-
"""
Blender 建模脚本 —— 通用 (bpy)

正式建模链路: 读取项目根目录 model-spec.json, 用 Blender 程序化建模,
导出 public/models/*.glb 供 three.js GLTFLoader 加载。

运行:
    blender -b -P blender/build.py
    (或 blender -b --python blender/build.py -- --out public/models)

与 scripts/build-models.mjs 读同一份 spec, 逐顶点对应, 保证几何一致。
Blender glTF 导出默认 +Y up, 与 three.js 坐标系一致。

支持的 part 类型
  基础: box / torus / cylinder / prism / sphere / octahedron / polyline
  手稿构造扩展 (与 Node 端相同的顶点与面绕序):
    frame       矩形中空方框 (4 根梁)
    blade       削尖方柱 (方柱身 + 四棱锥尖)
    extrude     2D 轮廓沿 Z 拉伸成封闭体块
    polyhedron  自定义顶点/面
    curve       平滑曲线管道 (Catmull-Rom 采样成折线)
    plane       XY 平面 (法线 +Z)
"""
import bpy
import json
import math
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SPEC_PATH = os.path.join(ROOT, "model-spec.json")
OUT_DIR = os.path.join(ROOT, "public", "models")

with open(SPEC_PATH, "r", encoding="utf-8") as f:
    spec = json.load(f)

os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.meshes, bpy.data.materials, bpy.data.curves):
        for block in list(datablocks):
            if block.users == 0:
                datablocks.remove(block)


def get_material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    def_ = (spec.get("materials") or {}).get(
        name, {"color": [0.6, 0.65, 0.7], "roughness": 0.75, "metallic": 0.05}
    )
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    c = def_.get("color", [0.6, 0.65, 0.7])
    bsdf.inputs["Base Color"].default_value = (c[0], c[1], c[2], 1.0)
    bsdf.inputs["Roughness"].default_value = def_.get("roughness", 0.75)
    bsdf.inputs["Metallic"].default_value = def_.get("metallic", 0.05)
    if "emissive" in def_:
        e = def_["emissive"]
        bsdf.inputs["Emission Color"].default_value = (e[0], e[1], e[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = def_.get("emissiveIntensity", 0.8)
    if "transmission" in def_ and "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = def_["transmission"]
    if "opacity" in def_ and def_["opacity"] < 1:
        bsdf.inputs["Alpha"].default_value = def_["opacity"]
        mat.blend_method = "BLEND"
    return mat


# ------------------------------------------------------------
# 网格工具: 与 Node 端 meshGeometry 使用完全相同的顶点与面绕序
# ------------------------------------------------------------
def mesh_object(name, verts, faces, material, plane_wh=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    mesh.update()
    uvl = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            if plane_wh:
                # 与 Node 端 plane 一致: 标准 0..1 UV
                uvl.data[li].uv = (v.x / plane_wh[0] + 0.5, v.y / plane_wh[1] + 0.5)
            else:
                uvl.data[li].uv = (v.x * 0.12 + v.z * 0.05, v.y * 0.12 + v.z * 0.03)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj


def box_vf(cx, cy, cz, sx, sy, sz):
    x0, x1 = cx - sx / 2, cx + sx / 2
    y0, y1 = cy - sy / 2, cy + sy / 2
    z0, z1 = cz - sz / 2, cz + sz / 2
    v = [
        (x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1),
        (x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1),
    ]
    f = [
        (0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1),
        (3, 2, 6, 7), (0, 3, 7, 4), (1, 5, 6, 2),
    ]
    return v, f


def append_vf(acc, src):
    base = len(acc[0])
    acc[0].extend(src[0])
    acc[1].extend([tuple(i + base for i in f) for f in src[1]])


def frame_vf(w, h, t, d):
    acc = ([], [])
    append_vf(acc, box_vf(0, h / 2 - t / 2, 0, w, t, d))
    append_vf(acc, box_vf(0, -h / 2 + t / 2, 0, w, t, d))
    append_vf(acc, box_vf(-w / 2 + t / 2, 0, 0, t, h - 2 * t, d))
    append_vf(acc, box_vf(w / 2 - t / 2, 0, 0, t, h - 2 * t, d))
    return acc


def blade_vf(w, d, height, tip, tip_offset=(0, 0)):
    y0, ys, yt = -height / 2, height / 2 - tip, height / 2
    v = [
        (-w / 2, y0, -d / 2), (w / 2, y0, -d / 2), (w / 2, y0, d / 2), (-w / 2, y0, d / 2),
        (-w / 2, ys, -d / 2), (w / 2, ys, -d / 2), (w / 2, ys, d / 2), (-w / 2, ys, d / 2),
        (tip_offset[0], yt, tip_offset[1]),
    ]
    f = [
        (0, 1, 2, 3), (0, 4, 5, 1), (3, 2, 6, 7),
        (0, 3, 7, 4), (1, 5, 6, 2),
        (5, 4, 8), (7, 6, 8), (4, 7, 8), (6, 5, 8),
    ]
    return v, f


def extrude_vf(shape, depth):
    n, hz = len(shape), depth / 2
    v = [(x, y, hz) for (x, y) in shape] + [(x, y, -hz) for (x, y) in shape]
    f = [tuple(range(n)), tuple(n + i for i in range(n - 1, -1, -1))]
    for i in range(n):
        j = (i + 1) % n
        f.append((i, n + i, n + j, j))
    return v, f


def plane_vf(w, h):
    v = [(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)]
    return v, [(0, 1, 2, 3)]


def catmull_rom_points(ctrl, per_seg=8):
    """均匀 Catmull-Rom (tension 0.5), 端点复制; 与 Node 端公式一致。"""
    n = len(ctrl)
    P = lambda i: ctrl[max(0, min(n - 1, i))]
    out = []
    for i in range(n - 1):
        p0, p1, p2, p3 = P(i - 1), P(i), P(i + 1), P(i + 2)
        for s in range(per_seg):
            t = s / per_seg
            t2, t3 = t * t, t * t * t
            out.append(tuple(
                0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t
                       + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
                       + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)
                for k in range(3)
            ))
    out.append(tuple(ctrl[n - 1]))
    return out


def polyline_object(name, points, radius, radial_segments, material):
    curve = bpy.data.curves.new(name, type="CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 1
    curve.bevel_depth = radius
    curve.bevel_resolution = max(1, radial_segments // 2)
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for i, p in enumerate(points):
        spline.points[i].co = (p[0], p[1], p[2], 1.0)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj


def build_part(part):
    t = part["type"]
    name = part["name"]
    mat = get_material(part.get("material", "concrete"))
    obj = None

    if t == "box":
        s = part["size"]
        bpy.ops.mesh.primitive_cube_add(size=1.0)
        obj = bpy.context.object
        obj.scale = (s[0], s[1], s[2])
        obj.data.materials.append(mat)
    elif t == "torus":
        bpy.ops.mesh.primitive_torus_add(
            major_segments=part.get("tubularSegments", 160),
            minor_segments=part.get("radialSegments", 16),
            major_radius=part["radius"],
            minor_radius=part["tube"],
        )
        obj = bpy.context.object
        obj.data.materials.append(mat)
    elif t in ("cylinder", "prism"):
        rt = part.get("radiusTop", part.get("radius"))
        rb = part.get("radiusBottom", part.get("radius"))
        bpy.ops.mesh.primitive_cone_add(
            vertices=part.get("sides", part.get("segments", 24)),
            radius1=rb, radius2=rt, depth=part["height"],
        )
        obj = bpy.context.object
        obj.data.materials.append(mat)
    elif t == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(
            radius=part["radius"],
            segments=part.get("widthSegments", 32),
            ring_count=part.get("heightSegments", 24),
        )
        obj = bpy.context.object
        obj.data.materials.append(mat)
    elif t == "octahedron":
        bpy.ops.mesh.primitive_octahedron_add(radius=part["radius"])
        obj = bpy.context.object
        obj.data.materials.append(mat)
    elif t in ("polyline", "curve"):
        pts = part["points"]
        if t == "curve":
            pts = catmull_rom_points(pts, part.get("perSeg", 8))
        obj = polyline_object(name, pts, part.get("radius", 0.12),
                              part.get("radialSegments", 8), mat)
    elif t == "frame":
        w, h = part["size"]
        v, f = frame_vf(w, h, part.get("thickness", 1.2), part.get("depth", 1.2))
        obj = mesh_object(name, v, f, mat)
    elif t == "blade":
        w, d = part["size"]
        v, f = blade_vf(w, d, part["height"],
                        part.get("tip", part["height"] * 0.14),
                        part.get("tipOffset", [0, 0]))
        obj = mesh_object(name, v, f, mat)
    elif t == "extrude":
        v, f = extrude_vf(part["shape"], part["depth"])
        obj = mesh_object(name, v, f, mat)
    elif t == "polyhedron":
        obj = mesh_object(name, part["vertices"], part["faces"], mat)
    elif t == "plane":
        v, f = plane_vf(part["size"][0], part["size"][1])
        obj = mesh_object(name, v, f, mat, plane_wh=tuple(part["size"]))
    else:
        raise ValueError("unknown part type: " + str(t))

    obj.name = name
    obj.location = tuple(part["pos"])
    if "rot" in part:
        obj.rotation_euler = tuple(part["rot"])
    if "scale" in part:
        obj.scale = (obj.scale[0] * part["scale"][0],
                     obj.scale[1] * part["scale"][1],
                     obj.scale[2] * part["scale"][2])
    return obj


def export_model(model):
    clear_scene()
    for part in model["parts"]:
        build_part(part)
    # 曲线(折线管道)必须先转网格: glTF 不支持 CURVE 数据块
    for obj in list(bpy.context.scene.objects):
        if obj.type == "CURVE":
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.convert(target="MESH")
    # 应用缩放, 保证 GLB 里几何尺寸正确
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.object.select_all(action="DESELECT")

    path = os.path.join(OUT_DIR, model["file"])
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        use_selection=False,
    )
    print("  -> %s" % path)


for model in spec["models"]:
    print("[%s] %s (%d parts)" % (spec["project"], model["file"], len(model["parts"])))
    export_model(model)

print("done. spec=%s" % spec["project"])
