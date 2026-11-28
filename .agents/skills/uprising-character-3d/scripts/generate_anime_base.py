import os
import bpy
import bmesh
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services.targetservice import TargetService
from bl_ext.blender_org.mpfb.services.locationservice import LocationService

OUT_DIR = r"C:\Users\user\Documents\GitHub\uprising-game\.agents\skills\uprising-character-3d\resources"

ANIME_MALE_TARGETS = [
    # Anime Head & Jawline (V-shape, sleek features)
    ("head/head-invertedtriangular.target.gz", 0.55),
    ("head/head-scale-vert-incr.target.gz", 0.20),
    ("head/head-scale-horiz-decr.target.gz", 0.12),
    ("head/head-scale-depth-decr.target.gz", 0.14),
    ("chin/chin-triangle.target.gz", 0.62),
    ("chin/chin-width-decr.target.gz", 0.52),
    ("chin/chin-jaw-drop-decr.target.gz", 0.25),
    ("eyes/l-eye-scale-incr.target.gz", 0.55),
    ("eyes/r-eye-scale-incr.target.gz", 0.55),
    ("eyes/l-eye-height2-incr.target.gz", 0.38),
    ("eyes/r-eye-height2-incr.target.gz", 0.38),
    ("nose/nose-scale-horiz-decr.target.gz", 0.48),
    ("nose/nose-width1-decr.target.gz", 0.48),
    ("nose/nose-width2-decr.target.gz", 0.48),
    ("nose/nose-nostrils-width-decr.target.gz", 0.55),
    ("nose/nose-flaring-decr.target.gz", 0.55),
    ("nose/nose-volume-decr.target.gz", 0.38),
    ("mouth/mouth-scale-horiz-decr.target.gz", 0.24),
    ("mouth/mouth-upperlip-height-decr.target.gz", 0.48),
    ("mouth/mouth-lowerlip-volume-decr.target.gz", 0.48),
    ("mouth/mouth-philtrum-volume-decr.target.gz", 0.55),
    # Anime Body Proportions (slender neck, crisp V-torso, longer lean legs)
    ("neck/neck-scale-horiz-decr.target.gz", 0.34),
    ("neck/neck-scale-depth-decr.target.gz", 0.26),
    ("neck/neck-scale-vert-incr.target.gz", 0.25),
    ("torso/torso-vshape-incr.target.gz", 0.48),
    ("torso/measure-waist-circ-decr.target.gz", 0.38),
    ("torso/torso-scale-depth-decr.target.gz", 0.22),
    ("legs/lowerlegs-height-incr.target.gz", 0.48),
    ("legs/l-upperleg-fat-decr.target.gz", 0.40),
    ("legs/r-upperleg-fat-decr.target.gz", 0.40),
]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_group_centroid(obj, group_name):
    vg = obj.vertex_groups.get(group_name)
    if vg is None:
        return None
    idx = vg.index
    sx = sy = sz = 0.0
    cnt = 0
    for v in obj.data.vertices:
        if any(g.group == idx for g in v.groups):
            sx += v.co.x
            sy += v.co.y
            sz += v.co.z
            cnt += 1
    if cnt == 0:
        return None
    return (sx / cnt, sy / cnt, sz / cnt)


def count_tris(obj, subset_indices=None):
    if subset_indices is None:
        return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
    return sum(
        max(0, len(p.vertices) - 2)
        for p in obj.data.polygons
        if all(vi in subset_indices for vi in p.vertices)
    )


def decimate_subset(obj, vert_indices, target_subset_tris, mod_name):
    """Symmetrically decimate only edges inside vert_indices to reach target_subset_tris."""
    vert_set = set(vert_indices)
    total_tris = count_tris(obj)
    subset_tris = count_tris(obj, vert_set)
    if subset_tris <= target_subset_tris or subset_tris <= 0 or total_tris <= 0:
        return
    protected_tris = total_tris - subset_tris
    ratio = max(0.05, min(1.0, (protected_tris + target_subset_tris) / float(total_tris)))
    vg = obj.vertex_groups.new(name=mod_name)
    vg.add(list(vert_set), 1.0, 'REPLACE')
    bpy.context.view_layer.objects.active = obj
    dec = obj.modifiers.new(name=mod_name, type='DECIMATE')
    dec.decimate_type = 'COLLAPSE'
    dec.ratio = ratio
    dec.vertex_group = vg.name
    dec.use_collapse_triangulate = False
    dec.use_symmetry = True
    dec.symmetry_axis = 'X'
    bpy.ops.object.modifier_move_to_index(modifier=dec.name, index=0)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    vg_ref = obj.vertex_groups.get(mod_name)
    if vg_ref is not None:
        obj.vertex_groups.remove(vg_ref)


def make_anime_male_base(filename="base_male_anime.glb", target_height=1.80):
    clear_scene()
    macro = TargetService.get_default_macro_info_dict()
    macro["gender"] = 1.0
    macro["age"] = 0.42
    macro["muscle"] = 0.48
    macro["weight"] = 0.24
    macro["proportions"] = 0.65
    macro["height"] = 0.60

    # 1. Create human WITH joint-* vertex groups intact
    basemesh = HumanService.create_human(
        mask_helpers=False,
        detailed_helpers=True,
        extra_vertex_groups=True,
        feet_on_ground=True,
        scale=0.1,
        macro_detail_dict=macro,
    )

    # 2. Load anime facial & body morph targets
    targets_dir = LocationService.get_mpfb_data("targets")
    loaded_targets = 0
    for rel_path, weight in ANIME_MALE_TARGETS:
        full_path = os.path.join(targets_dir, rel_path.replace("/", os.sep))
        if not os.path.isfile(full_path):
            print(f"[SKIP] Missing MPFB target: {full_path}")
            continue
        TargetService.load_target(basemesh, full_path, weight=weight)
        loaded_targets += 1
    print(f"Loaded {loaded_targets}/{len(ANIME_MALE_TARGETS)} anime morph targets.")

    # 3. Bake all macro + morph shape keys into final mesh coordinates
    bpy.context.view_layer.objects.active = basemesh
    if basemesh.data.shape_keys and len(basemesh.data.shape_keys.key_blocks) > 0:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)

    # 4. Subtle anime head-to-body ratio boost (+7% smooth scale above neck) BEFORE rig fitting
    zs_all = [v.co.z for v in basemesh.data.vertices]
    max_z = max(zs_all)
    neck_centroid = get_group_centroid(basemesh, "joint-neck") or get_group_centroid(basemesh, "joint-head")
    neck_z = neck_centroid[2] if neck_centroid else max_z * 0.84
    neck_y = neck_centroid[1] if neck_centroid else 0.0

    ramp = 0.06
    for v in basemesh.data.vertices:
        if v.co.z > neck_z:
            alpha = max(0.0, min(1.0, (v.co.z - neck_z) / ramp))
            smooth = alpha * alpha * (3.0 - 2.0 * alpha)
            s = 1.0 + 0.07 * smooth
            v.co.x *= s
            v.co.y = neck_y + (v.co.y - neck_y) * s
            v.co.z = neck_z + (v.co.z - neck_z) * s
    basemesh.data.update()

    # 5. Attach clean GameEngine rig (~53 deform bones) BEFORE stripping helpers or decimating
    armature = HumanService.add_builtin_rig(basemesh, "game_engine", import_weights=True)

    # 6. Strip non-body helper vertices (eyes, teeth, helper skirts)
    body_vg = basemesh.vertex_groups.get("body")
    if body_vg is not None:
        vg_idx = body_vg.index
        bpy.context.view_layer.objects.active = basemesh
        bpy.ops.object.mode_set(mode='EDIT')
        bm = bmesh.from_edit_mesh(basemesh.data)
        dvert_lay = bm.verts.layers.deform.active
        to_del = []
        for v in bm.verts:
            if dvert_lay is None or vg_idx not in v[dvert_lay]:
                to_del.append(v)
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context='VERTS')
        bmesh.update_edit_mesh(basemesh.data)
        bpy.ops.object.mode_set(mode='OBJECT')

    # Remove helper vertex groups AFTER region decimation so ears/scalp/lips are available in Step 7

    # 7. Region-targeted symmetric decimation (preserve front face eyes/nose/lips/chin, clean hands & body)
    bpy.context.view_layer.objects.active = basemesh
    bpy.ops.object.shade_smooth()
    cutoff_z = neck_z - 0.025

    finger_keys = ('thumb', 'index', 'middle', 'ring', 'pinky', 'hand_')
    finger_gids = {
        vg.index for vg in basemesh.vertex_groups
        if any(k in vg.name for k in finger_keys)
    }
    hand_verts = {
        v.index for v in basemesh.data.vertices
        if v.co.z < cutoff_z and any(g.group in finger_gids and g.weight > 0.25 for g in v.groups)
    }
    body_no_hand_verts = [
        v.index for v in basemesh.data.vertices
        if v.co.z < cutoff_z and v.index not in hand_verts
    ]
    decimate_subset(basemesh, body_no_hand_verts, 2350, "DecimateBody")

    # Re-query hands after body decimate (indices shift cleanly on apply)
    hand_verts_after = [
        v.index for v in basemesh.data.vertices
        if v.co.z < cutoff_z and any(g.group in finger_gids and g.weight > 0.25 for g in v.groups)
    ]
    decimate_subset(basemesh, hand_verts_after, 950, "DecimateHands")

    # Decimate back/crown of head + ears + scalp, leaving front face mask intact
    ears_vg = basemesh.vertex_groups.get("ears")
    scalp_vg = basemesh.vertex_groups.get("scalp")
    lips_vg = basemesh.vertex_groups.get("lips")
    ears_gid = ears_vg.index if ears_vg else -1
    scalp_gid = scalp_vg.index if scalp_vg else -1
    lips_gid = lips_vg.index if lips_vg else -1
    head_ys = [v.co.y for v in basemesh.data.vertices if v.co.z >= cutoff_z]
    front_back_y = (min(head_ys) + 0.056) if head_ys else -0.115
    head_back_verts = [
        v.index for v in basemesh.data.vertices
        if v.co.z >= cutoff_z
        and not any(g.group == lips_gid for g in v.groups)
        and (
            any(g.group in (ears_gid, scalp_gid) for g in v.groups)
            or v.co.y >= front_back_y
        )
    ]
    decimate_subset(basemesh, head_back_verts, 550, "DecimateHeadBack")

    # Gently simplify forehead, jaw/chin underside, outer cheeks, and neck while protecting eye rims, nose, and lips
    eye_center_z = neck_z + 0.145
    outer_face_verts = [
        v.index for v in basemesh.data.vertices
        if v.co.z >= cutoff_z
        and not any(g.group == lips_gid for g in v.groups)
        and (
            v.co.z > eye_center_z + 0.018
            or v.co.z < neck_z + 0.095
            or abs(v.co.x) > 0.052
        )
    ]
    decimate_subset(basemesh, outer_face_verts, 1000, "DecimateOuterFace")

    for e in basemesh.data.edges:
        e.use_edge_sharp = False
    bpy.context.view_layer.objects.active = basemesh
    bpy.ops.object.shade_smooth()

    # Now strip non-deform vertex groups so only game_engine deform bone groups remain
    deform_names = {b.name for b in armature.data.bones}
    for vg in list(basemesh.vertex_groups):
        if vg.name not in deform_names:
            basemesh.vertex_groups.remove(vg)

    # 8. Scale and ground BOTH armature and basemesh cleanly to exact target_height (1.80m)
    bpy.context.view_layer.update()
    zs = [v.co.z for v in basemesh.data.vertices]
    min_z, max_z_final = min(zs), max(zs)
    cur_h = max_z_final - min_z
    if cur_h > 0.1:
        scale_f = target_height / cur_h
        bpy.ops.object.select_all(action='DESELECT')
        armature.select_set(True)
        bpy.context.view_layer.objects.active = armature
        armature.scale = (scale_f, scale_f, scale_f)
        armature.location.z = -min_z * scale_f
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

        bpy.ops.object.select_all(action='DESELECT')
        basemesh.select_set(True)
        bpy.context.view_layer.objects.active = basemesh
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        cutoff_z = (cutoff_z - min_z) * scale_f

    # 9. Clean matte anime base skin material
    mat = bpy.data.materials.new(name="AnimeBaseSkin")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.80, 0.57, 0.45, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.78
        bsdf.inputs["Metallic"].default_value = 0.0
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.22
    basemesh.data.materials.clear()
    basemesh.data.materials.append(mat)

    # 10. Export binary GLB
    bpy.ops.object.select_all(action='DESELECT')
    basemesh.select_set(True)
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_all_influences=False,
        export_def_bones=True,
    )

    total_tris = sum(max(0, len(p.vertices) - 2) for p in basemesh.data.polygons)
    head_tris = sum(
        max(0, len(p.vertices) - 2)
        for p in basemesh.data.polygons
        if any(basemesh.data.vertices[vi].co.z >= cutoff_z for vi in p.vertices)
    )
    zs_check = [v.co.z for v in basemesh.data.vertices]
    print(
        f"EXPORTED {filename}: tris={total_tris}, head_tris={head_tris}, "
        f"bones={len(armature.data.bones)}, pelvis_z={armature.data.bones['pelvis'].head_local.z:.3f}, "
        f"height={(max(zs_check)-min(zs_check)):.3f}"
    )


if __name__ == "__main__":
    make_anime_male_base()
