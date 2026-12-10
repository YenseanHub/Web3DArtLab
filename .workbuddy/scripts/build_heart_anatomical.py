# -*- coding: utf-8 -*-
"""
真实解剖心脏建模 —— 替换符号心形
Blender 3.6 | 参数化生成趋近真实人体心脏，保留心跳 morph target 动画

输出: .workbuddy/output/ocean_bench_heart.glb（覆盖旧心形，几何居中于自身原点）

形态构成:
  - 心室主体: 倾斜泪滴/锥形体 (心底宽、心尖尖且偏左下)
  - 左右心耳: 顶部两个褶皱隆起
  - 主动脉弓 / 肺动脉 / 上腔静脉: 曲线管道
  - 冠状动脉: 贴附心表的细支
"""
import bpy
import math
import os
import mathutils
from mathutils import Vector

OUT = os.path.normpath(os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "output"))
os.makedirs(OUT, exist_ok=True)

HEART_SCALE = 3.0  # 统一尺度，和之前符号心大致相当


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for b in list(bpy.data.meshes):
        bpy.data.meshes.remove(b)
    for b in list(bpy.data.materials):
        bpy.data.materials.remove(b)


def make_material(name, color, emission=None, emission_strength=1.0,
                  roughness=0.45, sss=0.25):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    out = nodes.new("ShaderNodeOutputMaterial")
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None:
        bsdf.inputs["Emission"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if sss > 0:
        bsdf.inputs["Subsurface"].default_value = sss
        bsdf.inputs["Subsurface Color"].default_value = color
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.25, 0.18)
    return mat


def mesh_from(verts, faces, name, mat):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    for p in mesh.polygons:
        p.use_smooth = True
    return obj


def catmull_rom(p0, p1, p2, p3, t):
    t2, t3 = t * t, t * t * t
    return 0.5 * ((2 * p1) + (-p0 + p2) * t +
                  (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
                  (-p0 + 3 * p1 - 3 * p2 + p3) * t3)


def smooth_path(controls, steps=8):
    pts = [Vector(c) for c in controls]
    out = []
    for i in range(len(pts) - 1):
        p0 = pts[i - 1] if i > 0 else pts[0]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[i + 2] if i + 2 < len(pts) else pts[-1]
        for s in range(steps):
            out.append(catmull_rom(p0, p1, p2, p3, s / steps))
    out.append(pts[-1])
    return out


def make_tube(controls, radius, mat, name, steps=8, sides=10,
              radius_taper=None):
    path = smooth_path(controls, steps)
    verts, faces = [], []
    for i, p in enumerate(path):
        if i == 0:
            tan = path[1] - path[0]
        elif i == len(path) - 1:
            tan = path[-1] - path[-2]
        else:
            tan = path[i + 1] - path[i - 1]
        tan.normalize()
        up = Vector((0, 0, 1))
        if abs(tan.dot(up)) > 0.9:
            up = Vector((0, 1, 0))
        n = tan.cross(up)
        n.normalize()
        b = tan.cross(n)
        b.normalize()
        r = radius
        if radius_taper:
            r = radius * radius_taper(i / (len(path) - 1))
        for j in range(sides):
            a = 2 * math.pi * j / sides
            v = p + n * (r * math.cos(a)) + b * (r * math.sin(a))
            verts.append(v)
    for i in range(len(path) - 1):
        for j in range(sides):
            a = i * sides + j
            bb = i * sides + (j + 1) % sides
            c = (i + 1) * sides + (j + 1) % sides
            d = (i + 1) * sides + j
            faces.append((a, bb, c, d))
    faces.append(tuple(reversed(range(sides))))
    faces.append(tuple(range((len(path) - 1) * sides, len(path) * sides)))
    return mesh_from(verts, faces, name, mat)


def build_ventricles(mat_myo):
    """心室主体: UV 球变形为倾斜泪滴锥体, 心尖偏左下"""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=56, ring_count=36, radius=1)
    obj = bpy.context.object
    obj.name = "Ventricles"
    obj.data.materials.append(mat_myo)
    R = 1.55
    H = 1.75
    for v in obj.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 半径沿高度收放: 心底(z>0)宽, 心尖(z<0)强烈收尖
        if z >= 0:
            rad = 1.0 - 0.22 * z
        else:
            rad = 1.0 - 0.80 * ((-z) ** 1.55)
        nx = x * R * rad
        ny = y * R * rad * 0.82
        nz = z * H
        # 右心室侧略鼓 (x>0)
        nx *= 1.05 if x > 0 else 1.0
        # 倾斜: 越往下越偏向左前 (x-, y-)
        down = (1 - (nz + H) / (2 * H))  # 底部=1, 顶部=0
        nx += -0.42 * down * H
        ny += -0.16 * down * H
        # 表面轻微起伏 (肌束质感)
        ripple = 1.0 + 0.025 * math.sin(6 * math.atan2(y, x) + 4 * z)
        nx *= ripple
        ny *= ripple
        v.co = (nx, ny, nz)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def build_atria(mat_atrium):
    """左右心耳: 顶部两个褶皱隆起"""
    parts = []
    for (px, py, pz, rx, ry, rz, name) in [
        (-0.62, -0.05, 1.35, 0.55, 0.5, 0.5, "RightAtrium"),
        (0.58, 0.12, 1.28, 0.5, 0.46, 0.46, "LeftAtrium"),
    ]:
        bpy.ops.mesh.primitive_uv_sphere_add(
            segments=24, ring_count=16, radius=1, location=(px, py, pz))
        o = bpy.context.object
        o.name = name
        o.data.materials.append(mat_atrium)
        for v in o.data.vertices:
            x, y, z = v.co.x, v.co.y, v.co.z
            fold = 1.0 + 0.12 * math.sin(7 * math.atan2(y, x))
            o.data.vertices[v.index].co = (x * rx * fold, y * ry * fold, z * rz)
        for p in o.data.polygons:
            p.use_smooth = True
        parts.append(o)
    return parts


def build_vessels(mat_artery, mat_vein, mat_coronary):
    """大血管与冠状动脉"""
    s = HEART_SCALE / 3.0
    vessels = []
    # 主动脉弓: 心底右上生出, 向上弯成弓再转向右下
    vessels.append(make_tube([
        (0.15, 0.05, 1.35), (0.2, 0.05, 2.05), (0.35, 0.0, 2.65),
        (0.85, -0.05, 2.9), (1.3, 0.0, 2.6), (1.4, 0.05, 2.0),
    ], 0.30 * s, mat_artery, "Aorta"))
    # 肺动脉: 主动脉前方生出, 向上左后分叉
    vessels.append(make_tube([
        (-0.25, -0.35, 1.3), (-0.35, -0.45, 1.95), (-0.55, -0.55, 2.45),
        (-1.05, -0.5, 2.55), (-1.35, -0.35, 2.25),
    ], 0.25 * s, mat_artery, "PulmonaryArtery"))
    # 上腔静脉: 右上方直管
    vessels.append(make_tube([
        (0.75, 0.3, 1.25), (0.85, 0.35, 1.9), (0.9, 0.38, 2.7),
    ], 0.22 * s, mat_vein, "SuperiorVenaCava"))
    # 冠状动脉: 沿心表沟槽走行 (前室间沟)
    vessels.append(make_tube([
        (-0.15, -0.72, 1.0), (-0.25, -0.85, 0.3), (-0.45, -0.9, -0.4),
        (-0.75, -0.75, -1.0), (-1.05, -0.5, -1.4),
    ], 0.07 * s, mat_coronary, "CoronaryArtery", steps=10,
        radius_taper=lambda t: 1.0 - 0.6 * t))
    # 冠状分支
    vessels.append(make_tube([
        (-0.25, -0.85, 0.3), (0.15, -0.95, 0.1), (0.6, -0.85, -0.2),
    ], 0.05 * s, mat_coronary, "CoronaryBranch",
        radius_taper=lambda t: 1.0 - 0.5 * t))
    return vessels


def add_heartbeat(obj):
    """心跳 Shape Key: 收缩期横向收窄 + 纵向略伸 + 心尖上提"""
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.shape_key_add(from_mix=False)  # Basis
    beat = obj.shape_key_add(from_mix=False)      # Beat
    beat.name = "Beat"
    beat.value = 0.0
    for i, v in enumerate(beat.data):
        p = Vector(v.co)
        # 横向收缩 9%, 纵向拉伸 4%
        nx = p.x * 0.91
        ny = p.y * 0.91
        nz = p.z * 1.04
        # 心尖(z<0)上提, 模拟收缩射血
        if p.z < 0:
            nz += (-p.z) * 0.06
        v.co = (nx, ny, nz)

    # 双跳节律
    keys = [(1, 0.0), (6, 1.0), (10, 0.25), (14, 1.0), (20, 0.0), (24, 0.0)]
    for frame, value in keys:
        bpy.context.scene.frame_set(frame)
        beat.value = value
        beat.keyframe_insert(data_path="value", frame=frame)
    for fc in obj.data.shape_keys.animation_data.action.fcurves:
        mod = fc.modifiers.new("CYCLES")
        mod.mode_before = "REPEAT"
        mod.mode_after = "REPEAT"


def main():
    clear_scene()
    sc = bpy.context.scene
    sc.render.fps = 24
    sc.frame_start, sc.frame_end = 1, 24

    mat_myo = make_material(
        "Myocardium", (0.42, 0.025, 0.035, 1),
        emission=(0.5, 0.02, 0.02, 1), emission_strength=0.6, sss=0.35)
    mat_atrium = make_material(
        "Atrium", (0.36, 0.03, 0.05, 1),
        emission=(0.35, 0.02, 0.02, 1), emission_strength=0.4, sss=0.3)
    mat_artery = make_material(
        "Artery", (0.55, 0.06, 0.06, 1), roughness=0.4, sss=0.15)
    mat_vein = make_material(
        "Vein", (0.22, 0.12, 0.35, 1), roughness=0.45, sss=0.15)
    mat_coronary = make_material(
        "Coronary", (0.6, 0.05, 0.04, 1),
        emission=(0.4, 0.02, 0.02, 1), emission_strength=0.5, sss=0.1)

    ventricles = build_ventricles(mat_myo)
    atria = build_atria(mat_atrium)
    vessels = build_vessels(mat_artery, mat_vein, mat_coronary)

    # 合并为单一对象 (保留多材质), 几何居中于原点
    parts = [ventricles] + atria + vessels
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = ventricles
    bpy.ops.object.join()
    heart = bpy.context.object
    heart.name = "Heart"
    heart.location = (0, 0, 0)
    # 整体缩放到目标尺度
    heart.scale = (HEART_SCALE / 3.0,) * 3
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    add_heartbeat(heart)

    # 居中心脏几何 (按包围盒中心平移归零)
    import mathutils as _mu
    cx = sum((_mu.Vector(c) for c in heart.bound_box), _mu.Vector()) / 8
    for v in heart.data.vertices:
        v.co -= cx
    # shape key 顶点也要同步平移
    for kb in heart.data.shape_keys.key_blocks:
        for v in kb.data:
            v.co -= cx

    # 导出
    bpy.ops.object.select_all(action="DESELECT")
    heart.select_set(True)
    bpy.context.view_layer.objects.active = heart
    glb = os.path.join(OUT, "ocean_bench_heart.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb, export_format="GLB", use_selection=True,
        export_apply=True, export_materials="EXPORT",
        export_animations=True, export_force_sampling=True,
        export_frame_range=True)
    print(f"[OK] 真实解剖心脏已导出: {glb}")

    # ---- QA 渲染 (临时, 不属于交付物) ----
    heart.rotation_euler = (math.radians(-15), math.radians(-25), 0)
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.04, 0.04, 0.08, 1)
    ld = bpy.data.lights.new("QA_Light", "AREA")
    ld.energy = 500
    ld.shape = "DISK"
    ld.size = 8
    lo = bpy.data.objects.new("QA_Light", ld)
    bpy.context.collection.objects.link(lo)
    lo.location = (4, -6, 6)
    lo.rotation_euler = (Vector((0, 0, 0)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    camd = bpy.data.cameras.new("QA_Cam")
    cam = bpy.data.objects.new("QA_Cam", camd)
    bpy.context.collection.objects.link(cam)
    cam.location = (0, -9, 1.5)
    cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x = 900
    sc.render.resolution_y = 900
    sc.frame_set(1)
    qa = os.path.join(OUT, "heart_anatomical_qa.png")
    sc.render.filepath = qa
    bpy.ops.render.render(write_still=True)
    print(f"[OK] 心脏 QA 渲染: {qa}")


if __name__ == "__main__":
    main()
