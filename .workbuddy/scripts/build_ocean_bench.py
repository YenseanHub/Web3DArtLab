# -*- coding: utf-8 -*-
"""
《我的建筑心》—— 纯几何建模脚本
Blender 3.6 | 只产出几何 + 材质，场景/光照/相机全部交给 Three.js

用法（headless）:
    blender --background --python build_ocean_bench.py

输出（.workbuddy/output/）:
    ocean_bench.blend       - 纯几何源文件（框架 + 心脏，无场景无光照）
    ocean_bench_frame.glb   - 框架 GLB（顶板 + 四柱）
    ocean_bench_heart.glb   - 心脏 GLB（含心跳 morph target 动画，几何居中于自身原点）
    render_beauty.png       - 仅用于视觉QA的临时渲染（临时光照，不属于交付物）
"""
import bpy
import math
import os
import mathutils

# ============================================================
# 参数区 —— 所有比例集中在此
# ============================================================
P = {
    # --- 主体框架（单位: 米；Z=0 为原水面基准，供 Three.js 参考）---
    "slab_side":     14.0,   # 顶板边长
    "slab_thick":    1.8,    # 顶板厚度（厚重感关键）
    "opening_side":  5.0,    # 中央方形洞口边长（天井）
    "pillar_side":   1.6,    # 柱腿截面边长
    "pillar_top":    5.0,    # 柱腿水上高度（顶板底 Z=5）
    "pillar_bottom": 4.0,    # 柱腿水下深度（底 Z=-4）

    # --- 心脏（独立 GLB，几何居中于自身原点；正面朝 -Y）---
    "heart_scale":     3.0,  # 心脏整体尺度
    "heart_thickness": 0.9,  # 心脏厚度（挤压深度）

    # --- 心跳动画 ---
    "frame_start": 1,
    "frame_end":   24,       # 24 帧 = 1 秒一个心跳周期（24fps）
    "fps":         24,
}

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.normpath(os.path.join(BASE_DIR, "..", "output"))
os.makedirs(OUT_DIR, exist_ok=True)

# ============================================================
# 工具函数
# ============================================================
def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in bpy.data.meshes:
        bpy.data.meshes.remove(block)
    for block in bpy.data.materials:
        bpy.data.materials.remove(block)
    for block in bpy.data.lights:
        bpy.data.lights.remove(block)
    for block in bpy.data.cameras:
        bpy.data.cameras.remove(block)

def new_material(name, color, roughness=0.9, metallic=0.0,
                 emission=None, emission_strength=1.0, sss=0.0, sss_color=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    out = nodes.new("ShaderNodeOutputMaterial")
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        bsdf.inputs["Emission"].default_value = emission
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if sss > 0.0:
        bsdf.inputs["Subsurface"].default_value = sss
        if sss_color is not None:
            bsdf.inputs["Subsurface Color"].default_value = sss_color
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.2, 0.1)
    return mat

def assign_material(obj, mat):
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)

def export_glb(objects, filepath, with_animation=False):
    """只导出指定对象为 GLB（其余场景元素一律不导出）"""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
        export_animations=with_animation,
        export_force_sampling=with_animation,
        export_frame_range=with_animation,
    )
    print(f"[OK] GLB 已导出: {filepath} (动画={with_animation})")

# ============================================================
# 1. 主体框架 —— 中空顶板 + 四根柱腿
# ============================================================
def build_bench():
    slab = P["slab_side"]
    thick = P["slab_thick"]
    hole = P["opening_side"]
    pside = P["pillar_side"]
    ptop = P["pillar_top"]
    pbot = P["pillar_bottom"]

    # --- 顶板: 实心方板 + 布尔挖方形洞口 ---
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, ptop + thick / 2))
    slab_obj = bpy.context.object
    slab_obj.name = "Slab"
    slab_obj.scale = (slab, slab, thick)
    bpy.ops.object.transform_apply(scale=True)

    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, ptop + thick / 2))
    cutter = bpy.context.object
    cutter.name = "SlabOpeningCutter"
    cutter.scale = (hole, hole, thick * 3)
    bpy.ops.object.transform_apply(scale=True)

    mod = slab_obj.modifiers.new("Opening", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = cutter
    bpy.context.view_layer.objects.active = slab_obj
    bpy.ops.object.modifier_apply(modifier="Opening")
    bpy.data.objects.remove(cutter, do_unlink=True)

    assign_material(slab_obj, new_material(
        "Concrete", (0.28, 0.27, 0.26, 1.0), roughness=0.92))

    # --- 四根柱腿 ---
    half = slab / 2 - pside / 2
    corners = [(-half, -half), (-half, half), (half, -half), (half, half)]
    pillar_mat = new_material(
        "ConcretePillar", (0.24, 0.23, 0.22, 1.0), roughness=0.88)
    pillars = []
    pillar_height = ptop + pbot
    pillar_center_z = (ptop - pbot) / 2
    for i, (cx, cy) in enumerate(corners):
        bpy.ops.mesh.primitive_cube_add(
            size=1, location=(cx, cy, pillar_center_z))
        p = bpy.context.object
        p.name = f"Pillar_{i+1}"
        p.scale = (pside, pside, pillar_height)
        bpy.ops.object.transform_apply(scale=True)
        assign_material(p, pillar_mat)
        pillars.append(p)

    return slab_obj, pillars

# ============================================================
# 2. 心脏 + 心跳动画（无血管；几何居中于自身原点）
# ============================================================
def build_heart():
    hscale = P["heart_scale"]
    thickness = P["heart_thickness"]

    # 经典二维心形: x=16sin³t, y=13cost-5cos2t-2cos3t-cos4t
    # 沿 Z 挤压成有厚度的立体心形（保留两瓣凹口，不用旋转体）
    scale = 0.08 * hscale / 3.0
    n = 160
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x = 16 * math.sin(t) ** 3
        y = (13 * math.cos(t) - 5 * math.cos(2 * t)
             - 2 * math.cos(3 * t) - math.cos(4 * t))
        pts.append((x * scale, y * scale))

    verts = []
    faces = []
    n_pt = len(pts)
    for (x, y) in pts:
        verts.append((x, y, thickness / 2))
    for (x, y) in pts:
        verts.append((x, y, -thickness / 2))
    for i in range(n_pt):
        i_next = (i + 1) % n_pt
        faces.append((i, i_next, n_pt + i_next, n_pt + i))
    faces.append(tuple(range(n_pt)))
    faces.append(tuple(range(n_pt, 2 * n_pt)))

    mesh = bpy.data.meshes.new("HeartMesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    heart = bpy.data.objects.new("Heart", mesh)
    bpy.context.collection.objects.link(heart)
    # 几何已居中于原点；绕 X 轴 90° 使正面（挤压法线 +Z）朝 -Y
    heart.rotation_euler = (math.radians(90), 0, 0)
    for poly in mesh.polygons:
        poly.use_smooth = True

    # 红色自发光 + SSS（赤诚火热）
    assign_material(heart, new_material(
        "Heart", (0.75, 0.03, 0.03, 1.0),
        roughness=0.3,
        emission=(0.9, 0.05, 0.05, 1.0), emission_strength=2.5,
        sss=0.35, sss_color=(0.8, 0.05, 0.05, 1.0)))

    # --- 心跳: Shape Key 膨胀 → GLB morph target 动画 ---
    bpy.context.view_layer.objects.active = heart
    sk_basis = heart.shape_key_add(name="Basis")
    sk_beat = heart.shape_key_add(name="Beat")
    sk_beat.value = 0.0
    for idx, v in enumerate(sk_beat.data):
        p = mathutils.Vector(v.co)
        # 正面 XY 向外膨胀 12%，厚度方向 4%
        v.co = p + mathutils.Vector((p.x * 0.12, p.y * 0.12, p.z * 0.04))

    # 双跳节律: 0 → 满 → 半 → 满 → 0
    keys = [(1, 0.0), (6, 1.0), (10, 0.3), (14, 1.0), (20, 0.0), (24, 0.0)]
    for frame, value in keys:
        bpy.context.scene.frame_set(frame)
        sk_beat.value = value
        sk_beat.keyframe_insert(data_path="value", frame=frame)

    for fc in heart.data.shape_keys.animation_data.action.fcurves:
        mod = fc.modifiers.new("CYCLES")
        mod.mode_before = "REPEAT"
        mod.mode_after = "REPEAT"

    return heart

# ============================================================
# 3. 视觉 QA（临时光照/相机，不进任何交付物）
# ============================================================
def qa_render(slab, pillars, heart):
    """临时把心脏摆到板凳下方渲染一张，验证几何；渲染后不保存场景"""
    scene = bpy.context.scene

    # 临时摆放心脏（模拟 Three.js 中的定位）
    heart.location = (0.0, -4.5, -0.6)

    # 临时世界背景
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.05, 0.06, 0.12, 1.0)

    # 临时太阳光
    light_data = bpy.data.lights.new("QA_SunLight", "SUN")
    light_data.energy = 3.0
    light_data.color = (1.0, 0.7, 0.5)
    light = bpy.data.objects.new("QA_SunLight", light_data)
    bpy.context.collection.objects.link(light)
    light.rotation_euler = (math.radians(50), 0, math.radians(-35))

    # 临时相机
    cam_data = bpy.data.cameras.new("QA_Camera")
    cam = bpy.data.objects.new("QA_Camera", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (18.0, -22.0, 10.0)
    direction = mathutils.Vector((0.0, -1.0, 0.5)) - mathutils.Vector(cam.location)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.image_settings.file_format = "PNG"
    scene.frame_set(1)
    scene.render.filepath = os.path.join(OUT_DIR, "render_beauty.png")
    bpy.ops.render.render(write_still=True)
    print(f"[OK] QA 渲染（临时光照，不属于交付物）: {scene.render.filepath}")

# ============================================================
# 主流程
# ============================================================
def main():
    clear_scene()

    scene = bpy.context.scene
    scene.render.fps = P["fps"]
    scene.frame_start = P["frame_start"]
    scene.frame_end = P["frame_end"]

    # 仅建几何
    slab, pillars = build_bench()
    heart = build_heart()

    # 保存纯几何 blend（此时无场景、无光照、无相机）
    blend_path = os.path.join(OUT_DIR, "ocean_bench.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[OK] 纯几何 blend 已保存: {blend_path}")

    # 分文件导出（心脏带动画，几何居中）
    export_glb([slab] + pillars,
               os.path.join(OUT_DIR, "ocean_bench_frame.glb"),
               with_animation=False)
    export_glb([heart],
               os.path.join(OUT_DIR, "ocean_bench_heart.glb"),
               with_animation=True)

    # QA 渲染放在最后：临时对象不写入 blend、不进 GLB
    qa_render(slab, pillars, heart)

if __name__ == "__main__":
    main()
