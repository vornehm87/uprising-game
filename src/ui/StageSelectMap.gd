extends Node3D

## Interactive 3D Blood-Cartography War Table Stage Map UI.
## Bridges Title Screen (MainMenu) and Stage Start (TestArena) with a live 3D
## Navarre-Aegis sector diorama, connected chamber beacons, right tactical briefing
## drawer, Enemy Dossier & Chamber Schematic modals, Blood Oath toggle, and Deploy.

const FLOOR_SHADER: Shader = preload("res://src/levels/test_arena/floor_tiles.gdshader")

const STAGES: Array = [
	{
		"id": 1,
		"code": "OP 1-01",
		"header_code": "1-01",
		"title": "THE DEBT FOUNDRY",
		"threat": "STANDARD // 3 WAVES",
		"threat_color": Color(0.95, 0.72, 0.25, 1.0),
		"desc": "Bonded factory serfs patrol the lower Helion furnace chamber. Break their compliance lines and unlock the northern bulkhead.",
		"enemies_count": 12,
		"waves": 3,
		"is_boss": false,
		"pos": Vector3(-11.2, 0.0, 5.2),
		"accent": Color(0.95, 0.35, 0.22, 1.0),
		"enemy_name": "BONDED SERF [TIER I]",
		"enemy_role": "Cannon Fodder // Factory Brute",
		"enemy_stats": "HP: 120 - 160   |   Posture: 60   |   12 Hostiles across 3 Waves",
		"enemy_notes": "• Swings heavy rusted industrial pipe after a crimson floor telegraph.\n• Parry (RMB / K) breaks full posture immediately for 1.5x critical damage.\n• Wave 3 spawns Sacrament Elites with faster swing cadence.",
		"pillar_dist": 8.0,
		"locked": false,
	},
	{
		"id": 2,
		"code": "OP 1-02",
		"header_code": "1-02",
		"title": "THE BLOOD CONDUIT",
		"threat": "ELEVATED // 4 WAVES",
		"threat_color": Color(0.95, 0.45, 0.2, 1.0),
		"desc": "High-pressure Helion aqueducts feed the upper tier. Expect sustained 4-wave ambushes from aggressive pack units.",
		"enemies_count": 16,
		"waves": 4,
		"is_boss": false,
		"pos": Vector3(-4.4, 0.0, 1.6),
		"accent": Color(0.22, 0.88, 0.96, 1.0),
		"enemy_name": "BONDED SERF PACK [ELITE]",
		"enemy_role": "Aggressive Pack // 4-Wave Escalation",
		"enemy_stats": "HP: 135 - 180   |   Posture: 60   |   16 Hostiles across 4 Waves",
		"enemy_notes": "• Tighter flanking spawns with shorter windup intervals per wave.\n• Use Cellular Dash (SPACE / SHIFT) to trigger Perfect Dodge dilation.\n• Charge Helion Stim (Q) before Wave 4 to burn down elites rapidly.",
		"pillar_dist": 8.0,
		"locked": false,
	},
	{
		"id": 3,
		"code": "OP 1-03",
		"header_code": "1-03",
		"title": "SANCTUM THRONE",
		"threat": "EXTREME // BOSS FIGHT",
		"threat_color": Color(1.0, 0.2, 0.28, 1.0),
		"desc": "The sealed apex ring. Paquito — The Heavenly Fist awaits with full boxing combos, Champ Stance shields, and Knockout Strike.",
		"enemies_count": 1,
		"waves": 1,
		"is_boss": true,
		"pos": Vector3(2.4, 0.0, -2.2),
		"accent": Color(1.0, 0.18, 0.28, 1.0),
		"enemy_name": "PAQUITO [THE HEAVENLY FIST]",
		"enemy_role": "Boxer / Martial Boss // Champ Stance",
		"enemy_stats": "HP: 750   |   Posture: 150   |   Max Shield: 220",
		"enemy_notes": "• PASSIVE — CHAMP STANCE: Every 3 skill casts empowers the next skill.\n• SKILL 1 — HEAVY LEFT PUNCH: Wide left hook + grants protective Shield.\n• SKILL 2 — JAB: High-speed dash punch with wind slipstream.\n• ULTIMATE — KNOCKOUT STRIKE: Elbow thrust pushback -> Skyward Uppercut.",
		"pillar_dist": 10.5,
		"locked": false,
	},
	{
		"id": 4,
		"code": "OP 2-01",
		"header_code": "2-01",
		"title": "NAVARRE CITADEL [LOCKED]",
		"threat": "CLASSIFIED // SECTOR V",
		"threat_color": Color(0.55, 0.58, 0.65, 1.0),
		"desc": "Inner corporate spire locked behind Quarantine Protocol. Clear Sector IV Sanctum operations in future acts.",
		"enemies_count": 0,
		"waves": 0,
		"is_boss": false,
		"pos": Vector3(6.8, 0.0, -6.2),
		"accent": Color(0.45, 0.48, 0.55, 1.0),
		"enemy_name": "CLASSIFIED",
		"enemy_role": "Navarre-Aegis Inner Guard",
		"enemy_stats": "Telemetry Encrypted",
		"enemy_notes": "Sector sealed pending Act II campaign release.",
		"pillar_dist": 10.5,
		"locked": true,
	},
]

# 3D Diorama references
var _camera: Camera3D = null
var _cam_focus: Vector3 = Vector3(-6.0, 0.5, 2.5)
var _cam_target_focus: Vector3 = Vector3(-6.0, 0.5, 2.5)
var _mouse_parallax: Vector2 = Vector2.ZERO
var _landmark_rings: Array[MeshInstance3D] = []
var _landmark_beacons: Array[OmniLight3D] = []
var _landmark_anchors: Array[Vector3] = []
var _time_accum: float = 0.0

# 2D UI references
var _hud_layer: CanvasLayer = null
var _route_overlay: Control = null
var _node_buttons: Array[Button] = []
var _node_panels: Array[PanelContainer] = []

# Top bar labels
var _chambers_progress_lbl: Label = null
var _stars_progress_lbl: Label = null

# Briefing Drawer widgets
var _drawer_op_code: Label = null
var _drawer_title: Label = null
var _drawer_stars: Array[Label] = []
var _drawer_threat: Label = null
var _drawer_threat_panel: PanelContainer = null
var _drawer_desc: Label = null
var _drawer_crit1: Label = null
var _drawer_crit2: Label = null
var _drawer_crit3: Label = null
var _enemy_card_sub: Label = null
var _map_schematic_small: Control = null
var _challenge_btn: Button = null
var _deploy_btn: Button = null

# Modals
var _modal_backdrop: Control = null
var _enemy_modal: PanelContainer = null
var _enemy_modal_name: Label = null
var _enemy_modal_role: Label = null
var _enemy_modal_stats: Label = null
var _enemy_modal_notes: Label = null

var _map_modal: PanelContainer = null
var _map_modal_title: Label = null
var _map_schematic_large: Control = null

var _intel_modal: PanelContainer = null

var _selected_id: int = 1
var _challenge_on: bool = false

func _ready() -> void:
	_selected_id = clampi(GlobalEvents.selected_stage, 1, 3)
	_challenge_on = GlobalEvents.challenge_mode

	_build_3d_diorama()
	_build_ui()
	_select_stage(_selected_id, false)
	_sync_challenge_visuals()
	_check_capture_arg()

func _check_capture_arg() -> void:
	for arg in OS.get_cmdline_user_args():
		if arg == "--capture-map":
			_run_capture_map()
			return

func _run_capture_map() -> void:
	_cam_focus = _cam_target_focus
	_update_camera_transform(0.0)
	for _i in range(18):
		await get_tree().process_frame
	var img := get_viewport().get_texture().get_image()
	img.save_png("C:/Users/user/.gemini/antigravity/brain/4f741542-e9c4-4a23-a826-7ebd5802db7c/stage_map_preview.png")
	print("CAPTURE_MAP_SAVED")
	get_tree().quit(0)

# ==============================================================================
# 3D BLOOD-CARTOGRAPHY DIORAMA
# ==============================================================================

func _build_3d_diorama() -> void:
	# Environment
	var world_env := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.032, 0.036, 0.052, 1.0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.24, 0.23, 0.30, 1.0)
	env.ambient_light_energy = 0.85
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.glow_enabled = true
	env.glow_intensity = 0.72
	env.glow_bloom = 0.22
	env.fog_enabled = true
	env.fog_light_color = Color(0.075, 0.045, 0.068, 1.0)
	env.fog_density = 0.017
	world_env.environment = env
	add_child(world_env)

	# Directional Key Light (Cool moonlight + crisp architectural shadows)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48.0, -35.0, 0.0)
	sun.position = Vector3(12.0, 20.0, 14.0)
	sun.light_color = Color(0.84, 0.90, 1.0, 1.0)
	sun.light_energy = 1.25
	sun.shadow_enabled = true
	add_child(sun)

	# Warm crimson rim fill light
	var rim := OmniLight3D.new()
	rim.position = Vector3(-6.0, 9.0, -10.0)
	rim.light_color = Color(0.95, 0.20, 0.25, 1.0)
	rim.light_energy = 2.2
	rim.omni_range = 42.0
	add_child(rim)

	# Base holographic war-table floor slab
	var floor_mat := ShaderMaterial.new()
	floor_mat.shader = FLOOR_SHADER
	var base_mi := MeshInstance3D.new()
	var base_box := BoxMesh.new()
	base_box.size = Vector3(84.0, 0.6, 56.0)
	base_box.material = floor_mat
	base_mi.mesh = base_box
	base_mi.position = Vector3(4.0, -0.35, -2.0)
	add_child(base_mi)

	# Architectural block materials (monochrome tactical basalt & steel contrast)
	var mat_light := StandardMaterial3D.new()
	mat_light.albedo_color = Color(0.24, 0.26, 0.31, 1.0)
	mat_light.roughness = 0.78
	mat_light.metallic = 0.22

	var mat_mid := StandardMaterial3D.new()
	mat_mid.albedo_color = Color(0.14, 0.15, 0.19, 1.0)
	mat_mid.roughness = 0.72
	mat_mid.metallic = 0.35

	var mat_dark := StandardMaterial3D.new()
	mat_dark.albedo_color = Color(0.08, 0.085, 0.11, 1.0)
	mat_dark.roughness = 0.6
	mat_dark.metallic = 0.48

	var mat_crimson_strip := StandardMaterial3D.new()
	mat_crimson_strip.albedo_color = Color(0.95, 0.18, 0.24, 1.0)
	mat_crimson_strip.emission_enabled = true
	mat_crimson_strip.emission = Color(1.0, 0.2, 0.26, 1.0)
	mat_crimson_strip.emission_energy_multiplier = 2.4

	# Procedural cyber-feudal city / industrial block relief (deterministic seed)
	var rng := RandomNumberGenerator.new()
	rng.seed = 203704
	var city_root := Node3D.new()
	city_root.name = "CityRelief"
	add_child(city_root)

	for i in range(95):
		var bx := rng.randf_range(-26.0, 32.0)
		var bz := rng.randf_range(-20.0, 16.0)
		# Keep clean plaza clearings & sightlines around our 4 landmarks
		var too_close := false
		for st in STAGES:
			var lp: Vector3 = st["pos"]
			if Vector2(bx, bz).distance_to(Vector2(lp.x, lp.z)) < 4.2:
				too_close = true
				break
			if Vector2(bx, bz).distance_to(Vector2(lp.x, lp.z + 3.2)) < 2.8:
				too_close = true
				break
		if too_close:
			continue

		var bw := rng.randf_range(1.1, 3.8)
		var bd := rng.randf_range(1.1, 3.8)
		var bh := rng.randf_range(0.5, 4.6)
		# Taller gothic towers further back
		if bz < -6.0:
			bh *= rng.randf_range(1.25, 2.2)

		var block := MeshInstance3D.new()
		var bm := BoxMesh.new()
		bm.size = Vector3(bw, bh, bd)
		var pick := i % 5
		if pick == 0:
			bm.material = mat_light
		elif pick <= 2:
			bm.material = mat_mid
		else:
			bm.material = mat_dark
		block.mesh = bm
		block.position = Vector3(bx, bh * 0.5, bz)
		city_root.add_child(block)

		# Occasional roof cornice or glowing vertical strip on tall towers
		if bh > 3.6 and i % 3 == 0:
			var crown := MeshInstance3D.new()
			var cm := BoxMesh.new()
			cm.size = Vector3(bw * 1.08, 0.16, bd * 1.08)
			cm.material = mat_light
			crown.mesh = cm
			crown.position = Vector3(bx, bh + 0.08, bz)
			city_root.add_child(crown)

	# 3D glowing Helion floor conduit linking the 4 landmark plazas
	for i in range(STAGES.size() - 1):
		var p0: Vector3 = STAGES[i]["pos"]
		var p1: Vector3 = STAGES[i + 1]["pos"]
		var mid := (p0 + p1) * 0.5
		var seg_len := p0.distance_to(p1)
		var conduit := MeshInstance3D.new()
		var cm := BoxMesh.new()
		cm.size = Vector3(0.24, 0.08, seg_len)
		var cmat := StandardMaterial3D.new()
		if STAGES[i + 1]["locked"]:
			cmat.albedo_color = Color(0.35, 0.38, 0.44, 0.7)
		else:
			cmat.albedo_color = Color(0.95, 0.18, 0.24, 1.0)
			cmat.emission_enabled = true
			cmat.emission = Color(1.0, 0.22, 0.28, 1.0)
			cmat.emission_energy_multiplier = 2.0
		cm.material = cmat
		conduit.mesh = cm
		conduit.position = Vector3(mid.x, 0.04, mid.z)
		conduit.look_at_from_position(Vector3(mid.x, 0.04, mid.z), Vector3(p1.x, 0.04, p1.z), Vector3.UP)
		add_child(conduit)

	# Distinct 3D Architectural Landmarks for each Chamber
	for idx in range(STAGES.size()):
		var st: Dictionary = STAGES[idx]
		var pos: Vector3 = st["pos"]
		var accent: Color = st["accent"]
		var is_locked: bool = st["locked"]

		var lm := Node3D.new()
		lm.name = "Landmark_%d" % st["id"]
		lm.position = pos
		add_child(lm)

		# Pedestal pad
		var pad := MeshInstance3D.new()
		var pm := CylinderMesh.new()
		pm.top_radius = 2.1
		pm.bottom_radius = 2.4
		pm.height = 0.35
		pm.material = mat_dark
		pad.mesh = pm
		pad.position = Vector3(0.0, 0.18, 0.0)
		lm.add_child(pad)

		# Accent material
		var glow_mat := StandardMaterial3D.new()
		glow_mat.albedo_color = accent
		if not is_locked:
			glow_mat.emission_enabled = true
			glow_mat.emission = accent
			glow_mat.emission_energy_multiplier = 2.6

		# Unique silhouette per chamber
		var anchor_height := 2.4
		if st["id"] == 1:
			# Twin Debt Foundry silos
			for sx in [-0.75, 0.75]:
				var silo := MeshInstance3D.new()
				var sm := CylinderMesh.new()
				sm.top_radius = 0.52
				sm.bottom_radius = 0.58
				sm.height = 2.3
				sm.material = mat_light
				silo.mesh = sm
				silo.position = Vector3(sx, 1.15, 0.0)
				lm.add_child(silo)
			var bridge := MeshInstance3D.new()
			var brm := BoxMesh.new()
			brm.size = Vector3(2.2, 0.25, 0.65)
			brm.material = glow_mat
			bridge.mesh = brm
			bridge.position = Vector3(0.0, 1.9, 0.0)
			lm.add_child(bridge)
			anchor_height = 2.3
		elif st["id"] == 2:
			# Blood Conduit twin aqueduct arches + glowing central pylon
			for sx in [-1.1, 1.1]:
				var pier := MeshInstance3D.new()
				var prm := BoxMesh.new()
				prm.size = Vector3(0.55, 2.8, 0.85)
				prm.material = mat_light
				pier.mesh = prm
				pier.position = Vector3(sx, 1.4, 0.0)
				lm.add_child(pier)
			var lintel := MeshInstance3D.new()
			var ltm := BoxMesh.new()
			ltm.size = Vector3(3.1, 0.42, 0.95)
			ltm.material = mat_mid
			lintel.mesh = ltm
			lintel.position = Vector3(0.0, 2.85, 0.0)
			lm.add_child(lintel)
			var core := MeshInstance3D.new()
			var cm := CylinderMesh.new()
			cm.top_radius = 0.28
			cm.bottom_radius = 0.35
			cm.height = 2.5
			cm.material = glow_mat
			core.mesh = cm
			core.position = Vector3(0.0, 1.3, 0.0)
			lm.add_child(core)
			anchor_height = 3.0
		elif st["id"] == 3:
			# Sanctum Throne towering gothic spire + boss halo
			var spire := MeshInstance3D.new()
			var spm := CylinderMesh.new()
			spm.top_radius = 0.12
			spm.bottom_radius = 1.15
			spm.height = 5.4
			spm.material = mat_dark
			spire.mesh = spm
			spire.position = Vector3(0.0, 2.7, 0.0)
			lm.add_child(spire)
			for b_ang in [0.0, PI * 0.5, PI, PI * 1.5]:
				var fin := MeshInstance3D.new()
				var fm := BoxMesh.new()
				fm.size = Vector3(0.28, 3.4, 0.7)
				fm.material = mat_crimson_strip
				fin.mesh = fm
				fin.position = Vector3(sin(b_ang) * 1.05, 1.7, cos(b_ang) * 1.05)
				fin.rotation.y = b_ang
				lm.add_child(fin)
			anchor_height = 4.6
		else:
			# Locked citadel silhouette
			var keep := MeshInstance3D.new()
			var km := BoxMesh.new()
			km.size = Vector3(2.2, 4.2, 2.2)
			km.material = mat_dark
			keep.mesh = km
			keep.position = Vector3(0.0, 2.1, 0.0)
			lm.add_child(keep)
			anchor_height = 3.6

		_landmark_anchors.append(pos + Vector3(0.0, anchor_height, 0.0))

		# Rotating wireframe selection ring on the pedestal
		var ring := MeshInstance3D.new()
		var torus := TorusMesh.new()
		torus.inner_radius = 2.28
		torus.outer_radius = 2.45
		var rmat := StandardMaterial3D.new()
		rmat.shading_mode = StandardMaterial3D.SHADING_MODE_UNSHADED
		rmat.transparency = StandardMaterial3D.TRANSPARENCY_ALPHA
		rmat.albedo_color = Color(accent.r, accent.g, accent.b, 0.85 if not is_locked else 0.25)
		ring.mesh = torus
		ring.material_override = rmat
		ring.position = Vector3(0.0, 0.42, 0.0)
		lm.add_child(ring)
		_landmark_rings.append(ring)

		# Beacon OmniLight
		var light := OmniLight3D.new()
		light.position = Vector3(0.0, 2.6, 0.0)
		light.light_color = accent
		light.light_energy = 1.6 if not is_locked else 0.4
		light.omni_range = 9.0
		lm.add_child(light)
		_landmark_beacons.append(light)

	# Floating ash & blood embers across the war table
	var embers := GPUParticles3D.new()
	embers.amount = 72
	embers.lifetime = 4.0
	var pmat := ParticleProcessMaterial.new()
	pmat.emission_shape = ParticleProcessMaterial.EMISSION_SHAPE_BOX
	pmat.emission_box_extents = Vector3(24.0, 0.8, 16.0)
	pmat.direction = Vector3(0.15, 1.0, 0.0)
	pmat.spread = 22.0
	pmat.initial_velocity_min = 0.45
	pmat.initial_velocity_max = 1.3
	pmat.gravity = Vector3(0.0, 0.18, 0.0)
	pmat.scale_min = 0.4
	pmat.scale_max = 1.1
	pmat.color = Color(1.0, 0.35, 0.22, 0.7)
	embers.process_material = pmat
	var emb_mesh := SphereMesh.new()
	emb_mesh.radius = 0.045
	emb_mesh.height = 0.09
	emb_mesh.material = mat_crimson_strip
	embers.draw_pass_1 = emb_mesh
	embers.position = Vector3(2.0, 0.4, -1.0)
	add_child(embers)

	# Camera3D
	_camera = Camera3D.new()
	_camera.current = true
	_camera.fov = 34.0
	add_child(_camera)
	_cam_target_focus = _get_framed_focus(STAGES[0]["pos"])
	_cam_focus = _cam_target_focus
	_update_camera_transform(0.0)

func _get_framed_focus(landmark_pos: Vector3) -> Vector3:
	# Blend landmark pos gently around diorama center + bias right (+X) so all 4 landmarks stay visible left of the drawer
	var map_mid := Vector3(-1.2, 0.6, -0.2)
	return map_mid.lerp(landmark_pos + Vector3(0.0, 0.6, 0.0), 0.30) + Vector3(3.8, 0.0, 0.0)

func _update_camera_transform(delta: float) -> void:
	if not _camera:
		return
	if delta > 0.0:
		_cam_focus = _cam_focus.lerp(_cam_target_focus, clampf(5.5 * delta, 0.0, 1.0))
	var parallax := Vector3(_mouse_parallax.x * 0.55, _mouse_parallax.y * -0.25, _mouse_parallax.y * 0.4)
	var desired_pos := _cam_focus + Vector3(-1.8, 17.6, 24.5) + parallax
	_camera.global_position = desired_pos
	_camera.look_at(_cam_focus, Vector3.UP)

# ==============================================================================
# 2D TACTICAL HUD OVERLAY & BRIEFING DRAWER
# ==============================================================================

func _build_ui() -> void:
	_hud_layer = CanvasLayer.new()
	_hud_layer.name = "MapHUD"
	add_child(_hud_layer)

	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_layer.add_child(root)

	# 1. Custom Canvas overlay for projected routes & animated pulses
	var overlay_script := GDScript.new()
	overlay_script.source_code = """extends Control
var map_owner: Node = null
var phase: float = 0.0
func _process(delta: float) -> void:
	phase += delta
	queue_redraw()
func _draw() -> void:
	if map_owner and map_owner.has_method("_draw_map_routes"):
		map_owner._draw_map_routes(self, phase)
"""
	overlay_script.reload()
	_route_overlay = Control.new()
	_route_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_route_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_route_overlay.set_script(overlay_script)
	_route_overlay.set("map_owner", self)
	root.add_child(_route_overlay)

	# 2. Floating 3D-projected Stage Node Badges
	var nodes_holder := Control.new()
	nodes_holder.set_anchors_preset(Control.PRESET_FULL_RECT)
	nodes_holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(nodes_holder)

	for idx in range(STAGES.size()):
		var st: Dictionary = STAGES[idx]
		var badge_panel := PanelContainer.new()
		badge_panel.custom_minimum_size = Vector2(215, 58)
		badge_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
		nodes_holder.add_child(badge_panel)
		_node_panels.append(badge_panel)

		var btn := Button.new()
		btn.flat = true
		btn.custom_minimum_size = Vector2(215, 58)
		btn.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		var hbox := HBoxContainer.new()
		hbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hbox.add_theme_constant_override("separation", 10)
		hbox.set_anchors_preset(Control.PRESET_FULL_RECT)
		btn.add_child(hbox)

		var crest := Label.new()
		crest.name = "Crest"
		crest.mouse_filter = Control.MOUSE_FILTER_IGNORE
		crest.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		crest.custom_minimum_size = Vector2(28, 0)
		crest.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		crest.add_theme_font_size_override("font_size", 18)
		crest.text = "❖" if st["is_boss"] else ("◈" if not st["locked"] else "❖")
		hbox.add_child(crest)

		var vbox := VBoxContainer.new()
		vbox.mouse_filter = Control.MOUSE_FILTER_IGNORE
		vbox.alignment = BoxContainer.ALIGNMENT_CENTER
		vbox.add_theme_constant_override("separation", 1)
		hbox.add_child(vbox)

		var code_lbl := Label.new()
		code_lbl.name = "CodeLbl"
		code_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		code_lbl.add_theme_font_size_override("font_size", 15)
		var tag := " [BOSS]" if st["is_boss"] else (" [LOCKED]" if st["locked"] else "")
		code_lbl.text = "%s%s" % [st["code"], tag]
		vbox.add_child(code_lbl)

		var sub_lbl := Label.new()
		sub_lbl.name = "SubLbl"
		sub_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
		sub_lbl.add_theme_font_size_override("font_size", 11)
		var stars_earned: int = int(GlobalEvents.stage_best_stars.get(st["id"], 0))
		if st["locked"]:
			sub_lbl.text = "SECTOR SEALED"
		else:
			sub_lbl.text = "%s  |  %s" % [st["title"], _stars_str(stars_earned)]
		vbox.add_child(sub_lbl)

		badge_panel.add_child(btn)
		btn.pressed.connect(_on_node_badge_pressed.bind(st["id"]))
		_node_buttons.append(btn)

	# 3. Top Tactical Header Bar
	var top_bar := PanelContainer.new()
	top_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_bar.custom_minimum_size = Vector2(0, 64)
	top_bar.add_theme_stylebox_override("panel", _make_box_style(Color(0.05, 0.055, 0.075, 0.9), Color(0.75, 0.2, 0.25, 0.6), 0, 0, 0, 2, 0))
	root.add_child(top_bar)

	var top_margin := MarginContainer.new()
	top_margin.add_theme_constant_override("margin_left", 20)
	top_margin.add_theme_constant_override("margin_right", 24)
	top_margin.add_theme_constant_override("margin_top", 10)
	top_margin.add_theme_constant_override("margin_bottom", 10)
	top_bar.add_child(top_margin)

	var top_hbox := HBoxContainer.new()
	top_hbox.add_theme_constant_override("separation", 14)
	top_margin.add_child(top_hbox)

	var back_btn := _make_styled_button("<  TITLE MENU", Vector2(150, 40), false)
	back_btn.pressed.connect(_on_back_pressed)
	top_hbox.add_child(back_btn)

	var intel_btn := _make_styled_button("i  CAMPAIGN INTEL", Vector2(175, 40), false)
	intel_btn.pressed.connect(func(): _open_modal(_intel_modal))
	top_hbox.add_child(intel_btn)

	var sector_lbl := Label.new()
	sector_lbl.text = "  //  SECTOR IV : NAVARRE-AEGIS QUARANTINE CORRIDOR"
	sector_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	sector_lbl.add_theme_font_size_override("font_size", 16)
	sector_lbl.add_theme_color_override("font_color", Color(0.88, 0.82, 0.65, 1.0))
	top_hbox.add_child(sector_lbl)

	var top_spacer := Control.new()
	top_spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_hbox.add_child(top_spacer)

	_chambers_progress_lbl = _make_chip_label("CHAMBERS: 0 / 3", Color(0.85, 0.9, 0.96, 1.0))
	top_hbox.add_child(_chambers_progress_lbl)
	_stars_progress_lbl = _make_chip_label("RATING: 0 / 9 ★", Color(1.0, 0.84, 0.3, 1.0))
	top_hbox.add_child(_stars_progress_lbl)
	var stim_chip := _make_chip_label("HELION CORE: READY", Color(0.3, 0.92, 0.96, 1.0))
	top_hbox.add_child(stim_chip)

	# 4. Right-Hand Briefing Drawer (430px wide)
	var drawer := PanelContainer.new()
	drawer.set_anchors_preset(Control.PRESET_RIGHT_WIDE)
	drawer.offset_left = -456.0
	drawer.offset_top = 80.0
	drawer.offset_right = -20.0
	drawer.offset_bottom = -20.0
	drawer.add_theme_stylebox_override("panel", _make_box_style(Color(0.055, 0.06, 0.082, 0.93), Color(0.82, 0.2, 0.26, 0.85), 3, 2, 1, 2, 6))
	root.add_child(drawer)

	var d_margin := MarginContainer.new()
	d_margin.add_theme_constant_override("margin_left", 22)
	d_margin.add_theme_constant_override("margin_right", 22)
	d_margin.add_theme_constant_override("margin_top", 20)
	d_margin.add_theme_constant_override("margin_bottom", 20)
	drawer.add_child(d_margin)

	var d_vbox := VBoxContainer.new()
	d_vbox.add_theme_constant_override("separation", 12)
	d_margin.add_child(d_vbox)

	# Operation Header + 3 Star Crests
	var op_header := HBoxContainer.new()
	d_vbox.add_child(op_header)

	var op_title_box := VBoxContainer.new()
	op_title_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	op_title_box.add_theme_constant_override("separation", 2)
	op_header.add_child(op_title_box)

	_drawer_op_code = Label.new()
	_drawer_op_code.add_theme_font_size_override("font_size", 13)
	_drawer_op_code.add_theme_color_override("font_color", Color(0.95, 0.45, 0.35, 1.0))
	op_title_box.add_child(_drawer_op_code)

	_drawer_title = Label.new()
	_drawer_title.add_theme_font_size_override("font_size", 26)
	_drawer_title.add_theme_color_override("font_color", Color(0.98, 0.96, 0.94, 1.0))
	op_title_box.add_child(_drawer_title)

	var stars_box := HBoxContainer.new()
	stars_box.alignment = BoxContainer.ALIGNMENT_END
	stars_box.add_theme_constant_override("separation", 4)
	op_header.add_child(stars_box)
	for _s in range(3):
		var sl := Label.new()
		sl.text = "★"
		sl.add_theme_font_size_override("font_size", 24)
		stars_box.add_child(sl)
		_drawer_stars.append(sl)

	# Threat Ribbon
	_drawer_threat_panel = PanelContainer.new()
	_drawer_threat_panel.add_theme_stylebox_override("panel", _make_box_style(Color(0.28, 0.07, 0.1, 0.9), Color(0.9, 0.22, 0.28, 0.8), 3, 0, 0, 0, 3))
	d_vbox.add_child(_drawer_threat_panel)

	var th_margin := MarginContainer.new()
	th_margin.add_theme_constant_override("margin_left", 10)
	th_margin.add_theme_constant_override("margin_top", 5)
	th_margin.add_theme_constant_override("margin_bottom", 5)
	_drawer_threat_panel.add_child(th_margin)

	_drawer_threat = Label.new()
	_drawer_threat.add_theme_font_size_override("font_size", 13)
	th_margin.add_child(_drawer_threat)

	# Tactical Briefing Description
	_drawer_desc = Label.new()
	_drawer_desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_drawer_desc.add_theme_font_size_override("font_size", 14)
	_drawer_desc.add_theme_color_override("font_color", Color(0.8, 0.82, 0.88, 1.0))
	d_vbox.add_child(_drawer_desc)

	# Stage Criteria Card
	var crit_panel := PanelContainer.new()
	crit_panel.add_theme_stylebox_override("panel", _make_box_style(Color(0.04, 0.045, 0.06, 0.85), Color(0.28, 0.3, 0.38, 0.6), 1, 1, 1, 1, 4))
	d_vbox.add_child(crit_panel)

	var crit_m := MarginContainer.new()
	crit_m.add_theme_constant_override("margin_left", 12)
	crit_m.add_theme_constant_override("margin_right", 12)
	crit_m.add_theme_constant_override("margin_top", 8)
	crit_m.add_theme_constant_override("margin_bottom", 8)
	crit_panel.add_child(crit_m)

	var crit_v := VBoxContainer.new()
	crit_v.add_theme_constant_override("separation", 4)
	crit_m.add_child(crit_v)

	var crit_hdr := Label.new()
	crit_hdr.text = "SACRAMENT OBJECTIVES"
	crit_hdr.add_theme_font_size_override("font_size", 11)
	crit_hdr.add_theme_color_override("font_color", Color(0.95, 0.78, 0.3, 1.0))
	crit_v.add_child(crit_hdr)

	_drawer_crit1 = Label.new()
	_drawer_crit2 = Label.new()
	_drawer_crit3 = Label.new()
	for cl in [_drawer_crit1, _drawer_crit2, _drawer_crit3]:
		cl.add_theme_font_size_override("font_size", 12)
		cl.add_theme_color_override("font_color", Color(0.78, 0.82, 0.86, 1.0))
		crit_v.add_child(cl)

	# Enemy Info & Chamber Map Preview Cards (2-column grid)
	var cards_hbox := HBoxContainer.new()
	cards_hbox.add_theme_constant_override("separation", 12)
	d_vbox.add_child(cards_hbox)

	# Enemy Info Card
	var enemy_card := _make_preview_card("ENEMY INTEL", "INSPECT HOSTILES")
	enemy_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_enemy_card_sub = enemy_card.get_node("CardMargin/CardVBox/CardDetail") as Label
	var e_btn := enemy_card.get_node("CardHit") as Button
	e_btn.pressed.connect(func(): _open_modal(_enemy_modal))
	cards_hbox.add_child(enemy_card)

	# Chamber Map Card with live custom-drawn top-down schematic
	var map_card := _make_preview_card("CHAMBER MAP", "VIEW SCHEMATIC")
	map_card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var map_vbox := map_card.get_node("CardMargin/CardVBox") as VBoxContainer
	var schem_script := GDScript.new()
	schem_script.source_code = """extends Control
var map_owner: Node = null
var is_large: bool = false
func _draw() -> void:
	if map_owner and map_owner.has_method("_draw_chamber_schematic"):
		map_owner._draw_chamber_schematic(self, is_large)
"""
	schem_script.reload()
	_map_schematic_small = Control.new()
	_map_schematic_small.custom_minimum_size = Vector2(0, 74)
	_map_schematic_small.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_map_schematic_small.set_script(schem_script)
	_map_schematic_small.set("map_owner", self)
	_map_schematic_small.set("is_large", false)
	map_vbox.add_child(_map_schematic_small)
	var m_btn := map_card.get_node("CardHit") as Button
	m_btn.pressed.connect(func(): _open_modal(_map_modal))
	cards_hbox.add_child(map_card)

	# Completion Rewards & Tactical Deployment Notes strip (balances lower drawer cleanly)
	var reward_panel := PanelContainer.new()
	reward_panel.add_theme_stylebox_override("panel", _make_box_style(Color(0.04, 0.045, 0.06, 0.85), Color(0.28, 0.3, 0.38, 0.6), 1, 1, 1, 1, 4))
	d_vbox.add_child(reward_panel)

	var rew_m := MarginContainer.new()
	rew_m.add_theme_constant_override("margin_left", 12)
	rew_m.add_theme_constant_override("margin_right", 12)
	rew_m.add_theme_constant_override("margin_top", 8)
	rew_m.add_theme_constant_override("margin_bottom", 8)
	reward_panel.add_child(rew_m)

	var rew_v := VBoxContainer.new()
	rew_v.add_theme_constant_override("separation", 4)
	rew_m.add_child(rew_v)

	var rew_hdr := Label.new()
	rew_hdr.text = "FIRST-CLEAR & SACRAMENT REWARDS"
	rew_hdr.add_theme_font_size_override("font_size", 11)
	rew_hdr.add_theme_color_override("font_color", Color(0.95, 0.78, 0.3, 1.0))
	rew_v.add_child(rew_hdr)

	var rew_row := Label.new()
	rew_row.text = "◆ Helion Blood Cell x3    ◆ Boss Cipher Seal    ◆ Star Mastery (+1)"
	rew_row.add_theme_font_size_override("font_size", 12)
	rew_row.add_theme_color_override("font_color", Color(0.78, 0.86, 0.94, 1.0))
	rew_v.add_child(rew_row)

	var d_spacer := Control.new()
	d_spacer.size_flags_vertical = Control.SIZE_EXPAND_FILL
	d_vbox.add_child(d_spacer)

	# Action Row: Blood Oath (Challenge Mode) + Deploy
	var actions_hbox := HBoxContainer.new()
	actions_hbox.add_theme_constant_override("separation", 12)
	d_vbox.add_child(actions_hbox)

	_challenge_btn = _make_styled_button("☠  BLOOD OATH\n(+35% ENEMY HP)", Vector2(165, 58), false)
	_challenge_btn.add_theme_font_size_override("font_size", 12)
	_challenge_btn.pressed.connect(_on_challenge_toggled)
	actions_hbox.add_child(_challenge_btn)

	_deploy_btn = _make_styled_button("▶  DEPLOY", Vector2(210, 58), true)
	_deploy_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_deploy_btn.add_theme_font_size_override("font_size", 20)
	_deploy_btn.pressed.connect(_on_deploy_pressed)
	actions_hbox.add_child(_deploy_btn)

	# 5. Modals (Backdrop + Enemy Dossier + Chamber Schematic + Campaign Intel)
	_build_modals(root, schem_script)
	_refresh_header_totals()

func _build_modals(root: Control, schem_script: GDScript) -> void:
	_modal_backdrop = Control.new()
	_modal_backdrop.visible = false
	_modal_backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.add_child(_modal_backdrop)

	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.02, 0.022, 0.032, 0.82)
	_modal_backdrop.add_child(dim)

	# Enemy Dossier Modal
	_enemy_modal = _make_modal_shell("ENEMY INTEL DOSSIER", Vector2(540, 380))
	_modal_backdrop.add_child(_enemy_modal)
	var em_body := _enemy_modal.get_node("Margin/VBox/Body") as VBoxContainer
	_enemy_modal_name = Label.new()
	_enemy_modal_name.add_theme_font_size_override("font_size", 22)
	_enemy_modal_name.add_theme_color_override("font_color", Color(1.0, 0.38, 0.35, 1.0))
	em_body.add_child(_enemy_modal_name)

	_enemy_modal_role = Label.new()
	_enemy_modal_role.add_theme_font_size_override("font_size", 14)
	_enemy_modal_role.add_theme_color_override("font_color", Color(0.95, 0.8, 0.35, 1.0))
	em_body.add_child(_enemy_modal_role)

	_enemy_modal_stats = Label.new()
	_enemy_modal_stats.add_theme_font_size_override("font_size", 13)
	_enemy_modal_stats.add_theme_color_override("font_color", Color(0.75, 0.88, 0.95, 1.0))
	em_body.add_child(_enemy_modal_stats)

	_enemy_modal_notes = Label.new()
	_enemy_modal_notes.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_enemy_modal_notes.add_theme_font_size_override("font_size", 14)
	_enemy_modal_notes.add_theme_color_override("font_color", Color(0.86, 0.88, 0.92, 1.0))
	em_body.add_child(_enemy_modal_notes)

	# Chamber Map Modal
	_map_modal = _make_modal_shell("CHAMBER TACTICAL BLUEPRINT", Vector2(560, 480))
	_modal_backdrop.add_child(_map_modal)
	var mm_body := _map_modal.get_node("Margin/VBox/Body") as VBoxContainer
	_map_modal_title = Label.new()
	_map_modal_title.add_theme_font_size_override("font_size", 16)
	_map_modal_title.add_theme_color_override("font_color", Color(0.95, 0.8, 0.35, 1.0))
	_map_modal_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	mm_body.add_child(_map_modal_title)

	_map_schematic_large = Control.new()
	_map_schematic_large.custom_minimum_size = Vector2(360, 310)
	_map_schematic_large.set_script(schem_script)
	_map_schematic_large.set("map_owner", self)
	_map_schematic_large.set("is_large", true)
	mm_body.add_child(_map_schematic_large)

	# Campaign Intel Modal
	_intel_modal = _make_modal_shell("SECTOR IV // CAMPAIGN BRIEFING", Vector2(560, 360))
	_modal_backdrop.add_child(_intel_modal)
	var im_body := _intel_modal.get_node("Margin/VBox/Body") as VBoxContainer
	var im_txt := Label.new()
	im_txt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	im_txt.add_theme_font_size_override("font_size", 14)
	im_txt.add_theme_color_override("font_color", Color(0.86, 0.88, 0.92, 1.0))
	im_txt.text = "SECTOR PROGRESSION:\n• OP 1-01 (THE DEBT FOUNDRY): 3 Waves / 12 Hostiles.\n• OP 1-02 (THE BLOOD CONDUIT): 4 Waves / 16 Hostiles.\n• OP 1-03 (SANCTUM THRONE): Final Boss — Aegis Warden Vexar.\n\nYou can deploy directly to any unlocked chamber from this War Table, or clear Chambers 1 -> 2 -> 3 continuously on foot by walking north after opening the North Gate.\n\nBLOOD OATH grants +35% enemy vitality for hardened veterans."
	im_body.add_child(im_txt)

func _make_modal_shell(title_text: String, min_size: Vector2) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.visible = false
	panel.custom_minimum_size = min_size
	panel.set_anchors_preset(Control.PRESET_CENTER)
	panel.offset_left = -min_size.x * 0.5
	panel.offset_top = -min_size.y * 0.5
	panel.offset_right = min_size.x * 0.5
	panel.offset_bottom = min_size.y * 0.5
	panel.add_theme_stylebox_override("panel", _make_box_style(Color(0.06, 0.065, 0.09, 0.97), Color(0.9, 0.25, 0.3, 0.9), 2, 2, 2, 2, 6))

	var m := MarginContainer.new()
	m.name = "Margin"
	m.add_theme_constant_override("margin_left", 24)
	m.add_theme_constant_override("margin_right", 24)
	m.add_theme_constant_override("margin_top", 20)
	m.add_theme_constant_override("margin_bottom", 20)
	panel.add_child(m)

	var v := VBoxContainer.new()
	v.name = "VBox"
	v.add_theme_constant_override("separation", 12)
	m.add_child(v)

	var title := Label.new()
	title.text = title_text
	title.add_theme_font_size_override("font_size", 18)
	title.add_theme_color_override("font_color", Color(1.0, 0.85, 0.35, 1.0))
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(title)

	var body := VBoxContainer.new()
	body.name = "Body"
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 8)
	v.add_child(body)

	var close := _make_styled_button("CLOSE", Vector2(140, 38), false)
	close.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	close.pressed.connect(_close_modals)
	v.add_child(close)
	return panel

func _make_preview_card(title_text: String, detail_text: String) -> PanelContainer:
	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(0, 128)
	card.add_theme_stylebox_override("panel", _make_box_style(Color(0.075, 0.082, 0.11, 0.92), Color(0.45, 0.48, 0.56, 0.75), 1, 1, 1, 1, 4))

	var m := MarginContainer.new()
	m.name = "CardMargin"
	m.mouse_filter = Control.MOUSE_FILTER_IGNORE
	m.add_theme_constant_override("margin_left", 10)
	m.add_theme_constant_override("margin_right", 10)
	m.add_theme_constant_override("margin_top", 8)
	m.add_theme_constant_override("margin_bottom", 8)
	card.add_child(m)

	var v := VBoxContainer.new()
	v.name = "CardVBox"
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_theme_constant_override("separation", 4)
	m.add_child(v)

	var top := HBoxContainer.new()
	top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_child(top)

	var t_lbl := Label.new()
	t_lbl.text = title_text
	t_lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	t_lbl.add_theme_font_size_override("font_size", 12)
	t_lbl.add_theme_color_override("font_color", Color(0.95, 0.85, 0.4, 1.0))
	t_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.add_child(t_lbl)

	var mag := Label.new()
	mag.text = "⌕"
	mag.add_theme_font_size_override("font_size", 14)
	mag.add_theme_color_override("font_color", Color(0.75, 0.8, 0.9, 1.0))
	mag.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.add_child(mag)

	var d_lbl := Label.new()
	d_lbl.name = "CardDetail"
	d_lbl.text = detail_text
	d_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	d_lbl.add_theme_font_size_override("font_size", 11)
	d_lbl.add_theme_color_override("font_color", Color(0.76, 0.8, 0.86, 1.0))
	d_lbl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_child(d_lbl)

	var hit := Button.new()
	hit.name = "CardHit"
	hit.flat = true
	hit.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	card.add_child(hit)
	return card

func _make_chip_label(text_val: String, col: Color) -> Label:
	var lbl := Label.new()
	lbl.text = "  %s  " % text_val
	lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	lbl.add_theme_font_size_override("font_size", 13)
	lbl.add_theme_color_override("font_color", col)
	return lbl

func _make_styled_button(btn_text: String, min_sz: Vector2, primary: bool) -> Button:
	var btn := Button.new()
	btn.text = btn_text
	btn.custom_minimum_size = min_sz
	btn.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	if primary:
		btn.add_theme_stylebox_override("normal", _make_box_style(Color(0.55, 0.1, 0.14, 0.96), Color(1.0, 0.35, 0.4, 1.0), 2, 2, 2, 2, 4))
		btn.add_theme_stylebox_override("hover", _make_box_style(Color(0.74, 0.14, 0.18, 1.0), Color(1.0, 0.65, 0.35, 1.0), 2, 2, 2, 2, 4))
		btn.add_theme_stylebox_override("pressed", _make_box_style(Color(0.45, 0.08, 0.11, 1.0), Color(1.0, 0.8, 0.4, 1.0), 2, 2, 2, 2, 4))
		btn.add_theme_color_override("font_color", Color(1.0, 0.95, 0.92, 1.0))
	else:
		btn.add_theme_stylebox_override("normal", _make_box_style(Color(0.11, 0.12, 0.16, 0.92), Color(0.42, 0.46, 0.56, 0.85), 2, 2, 2, 2, 4))
		btn.add_theme_stylebox_override("hover", _make_box_style(Color(0.18, 0.2, 0.27, 0.98), Color(0.7, 0.76, 0.88, 1.0), 2, 2, 2, 2, 4))
		btn.add_theme_stylebox_override("pressed", _make_box_style(Color(0.1, 0.1, 0.14, 1.0), Color(0.9, 0.4, 0.4, 1.0), 2, 2, 2, 2, 4))
		btn.add_theme_color_override("font_color", Color(0.9, 0.92, 0.96, 1.0))
	return btn

func _make_box_style(bg: Color, border: Color, bl: int, bt: int, br: int, bb: int, radius: int) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.border_width_left = bl
	sb.border_width_top = bt
	sb.border_width_right = br
	sb.border_width_bottom = bb
	sb.corner_radius_top_left = radius
	sb.corner_radius_top_right = radius
	sb.corner_radius_bottom_right = radius
	sb.corner_radius_bottom_left = radius
	return sb

func _stars_str(count: int) -> String:
	var s := ""
	for i in range(3):
		s += "★" if i < count else "☆"
	return s

# ==============================================================================
# RUNTIME PROJECTION, DRAWING & SELECTION LOGIC
# ==============================================================================

func _process(delta: float) -> void:
	_time_accum += delta
	_update_camera_transform(delta)

	for i in range(_landmark_rings.size()):
		var ring := _landmark_rings[i]
		var st: Dictionary = STAGES[i]
		var is_sel: bool = (st["id"] == _selected_id)
		ring.rotation.y += delta * (1.8 if is_sel else 0.55)
		var pulse: float = 1.0 + sin(_time_accum * 4.2 + float(i)) * (0.10 if is_sel else 0.03)
		ring.scale = Vector3(pulse, 1.0, pulse)

	for i in range(_landmark_beacons.size()):
		var light := _landmark_beacons[i]
		var st: Dictionary = STAGES[i]
		if st["locked"]:
			continue
		var is_sel: bool = (st["id"] == _selected_id)
		light.light_energy = (2.8 if is_sel else 1.2) + sin(_time_accum * 3.5 + float(i)) * 0.35

	_update_projected_badges()

func _update_projected_badges() -> void:
	if not _camera:
		return
	for i in range(STAGES.size()):
		if i >= _node_panels.size() or i >= _landmark_anchors.size():
			break
		var world_pt: Vector3 = _landmark_anchors[i]
		var panel := _node_panels[i]
		if _camera.is_position_behind(world_pt):
			panel.visible = false
			continue
		panel.visible = true
		var sp := _camera.unproject_position(world_pt)
		panel.position = Vector2(sp.x - panel.size.x * 0.5, sp.y + 18.0)

func _draw_map_routes(canvas: Control, phase: float) -> void:
	if not _camera:
		return
	var screen_pts: Array[Vector2] = []
	for i in range(STAGES.size()):
		var pt3: Vector3 = STAGES[i]["pos"] + Vector3(0.0, 0.35, 0.0)
		screen_pts.append(_camera.unproject_position(pt3))

	# Draw route lines + travelling energy pulse between connected landmarks
	for i in range(screen_pts.size() - 1):
		var a: Vector2 = screen_pts[i]
		var b: Vector2 = screen_pts[i + 1]
		var is_locked_seg: bool = STAGES[i + 1]["locked"]
		var line_col := Color(0.45, 0.48, 0.55, 0.35) if is_locked_seg else Color(0.95, 0.25, 0.28, 0.78)
		canvas.draw_line(a, b, line_col, 3.0 if not is_locked_seg else 2.0, true)
		if not is_locked_seg:
			var t := fmod(phase * 0.55 + float(i) * 0.35, 1.0)
			var pulse_pt := a.lerp(b, t)
			canvas.draw_circle(pulse_pt, 5.5, Color(1.0, 0.85, 0.35, 0.9))

	# Draw tactical reticle diamonds at each 3D landmark plaza base
	for i in range(screen_pts.size()):
		var p: Vector2 = screen_pts[i]
		var st: Dictionary = STAGES[i]
		var is_sel: bool = (st["id"] == _selected_id)
		var r: float = (20.0 + sin(phase * 4.5) * 3.0) if is_sel else 12.0
		var col: Color = Color(1.0, 0.85, 0.32, 0.95) if is_sel else Color(st["accent"].r, st["accent"].g, st["accent"].b, 0.65)
		var diamond := PackedVector2Array([
			p + Vector2(0.0, -r),
			p + Vector2(r, 0.0),
			p + Vector2(0.0, r),
			p + Vector2(-r, 0.0),
			p + Vector2(0.0, -r),
		])
		canvas.draw_polyline(diamond, col, 2.5 if is_sel else 1.5, true)

func _draw_chamber_schematic(canvas: Control, is_large: bool) -> void:
	var st := _get_stage_dict(_selected_id)
	var sz := canvas.size
	if sz.x < 10.0 or sz.y < 10.0:
		return

	var side := minf(sz.x, sz.y) - (16.0 if is_large else 6.0)
	var origin := (sz - Vector2(side, side)) * 0.5
	var rect := Rect2(origin, Vector2(side, side))

	# Floor grid
	canvas.draw_rect(rect, Color(0.06, 0.07, 0.095, 1.0), true)
	for g in range(1, 4):
		var gx := origin.x + side * (float(g) / 4.0)
		var gy := origin.y + side * (float(g) / 4.0)
		canvas.draw_line(Vector2(gx, origin.y), Vector2(gx, origin.y + side), Color(0.14, 0.16, 0.22, 0.8), 1.0)
		canvas.draw_line(Vector2(origin.x, gy), Vector2(origin.x + side, gy), Color(0.14, 0.16, 0.22, 0.8), 1.0)

	# Perimeter walls + South entry / North exit gates
	canvas.draw_rect(rect, Color(0.55, 0.58, 0.66, 0.9), false, 2.5 if is_large else 1.5)
	var gate_w := side * 0.22
	var cx := origin.x + side * 0.5
	canvas.draw_line(Vector2(cx - gate_w * 0.5, origin.y + side), Vector2(cx + gate_w * 0.5, origin.y + side), Color(0.25, 0.9, 0.95, 1.0), 4.0 if is_large else 2.5)
	if not st["is_boss"] and not st["locked"]:
		canvas.draw_line(Vector2(cx - gate_w * 0.5, origin.y), Vector2(cx + gate_w * 0.5, origin.y), Color(1.0, 0.25, 0.3, 1.0), 4.0 if is_large else 2.5)

	# 4 Interior pillars (normalized from +-8 or +-10.5 in 36m room)
	var p_norm := float(st["pillar_dist"]) / 36.0
	for sx in [-1.0, 1.0]:
		for sy in [-1.0, 1.0]:
			var pc := Vector2(cx + sx * side * p_norm, origin.y + side * (0.5 + sy * p_norm))
			var psz := side * 0.055
			canvas.draw_rect(Rect2(pc - Vector2(psz, psz) * 0.5, Vector2(psz, psz)), Color(0.85, 0.35, 0.25, 0.95), true)

	# Player entry marker (South) & Hostile / Boss markers
	var player_pt := Vector2(cx, origin.y + side * 0.72)
	canvas.draw_circle(player_pt, 5.5 if is_large else 3.0, Color(0.3, 0.95, 0.98, 1.0))

	if st["is_boss"]:
		var boss_pt := Vector2(cx, origin.y + side * 0.30)
		canvas.draw_circle(boss_pt, 12.0 if is_large else 6.0, Color(1.0, 0.2, 0.28, 0.35))
		canvas.draw_circle(boss_pt, 6.5 if is_large else 3.5, Color(1.0, 0.22, 0.28, 1.0))
	elif not st["locked"]:
		for off in [Vector2(-0.18, -0.14), Vector2(0.18, -0.14), Vector2(-0.12, 0.04), Vector2(0.12, 0.04)]:
			var ep := Vector2(cx + off.x * side, origin.y + side * (0.44 + off.y))
			canvas.draw_circle(ep, 4.5 if is_large else 2.4, Color(0.95, 0.3, 0.25, 0.95))

func _get_stage_dict(stage_id: int) -> Dictionary:
	for st in STAGES:
		if st["id"] == stage_id:
			return st
	return STAGES[0]

func _select_stage(stage_id: int, play_sound: bool = true) -> void:
	_selected_id = stage_id
	if play_sound:
		AudioManager.play_sfx("ui_click")

	var st := _get_stage_dict(stage_id)
	_cam_target_focus = _get_framed_focus(st["pos"])

	# Highlight selected floating node badge
	for i in range(STAGES.size()):
		var s: Dictionary = STAGES[i]
		var panel := _node_panels[i]
		var is_sel: bool = (s["id"] == _selected_id)
		var crest := _node_buttons[i].find_child("Crest", true, false) as Label
		var code_lbl := _node_buttons[i].find_child("CodeLbl", true, false) as Label
		if s["locked"]:
			panel.add_theme_stylebox_override("panel", _make_box_style(Color(0.06, 0.065, 0.08, 0.82), Color(0.32, 0.34, 0.4, 0.6), 2, 1, 1, 1, 4))
			if crest: crest.add_theme_color_override("font_color", Color(0.45, 0.48, 0.55, 1.0))
			if code_lbl: code_lbl.add_theme_color_override("font_color", Color(0.55, 0.58, 0.64, 1.0))
		elif is_sel:
			panel.add_theme_stylebox_override("panel", _make_box_style(Color(0.24, 0.06, 0.09, 0.96), Color(1.0, 0.78, 0.3, 1.0), 4, 2, 2, 2, 4))
			if crest: crest.add_theme_color_override("font_color", Color(1.0, 0.85, 0.32, 1.0))
			if code_lbl: code_lbl.add_theme_color_override("font_color", Color(1.0, 0.96, 0.9, 1.0))
		else:
			panel.add_theme_stylebox_override("panel", _make_box_style(Color(0.07, 0.078, 0.105, 0.9), Color(0.65, 0.24, 0.28, 0.85), 3, 1, 1, 1, 4))
			if crest: crest.add_theme_color_override("font_color", st["accent"] if s["is_boss"] else Color(0.3, 0.88, 0.96, 1.0))
			if code_lbl: code_lbl.add_theme_color_override("font_color", Color(0.9, 0.92, 0.96, 1.0))

	# Update Briefing Drawer
	_drawer_op_code.text = "OPERATION %s // SECTOR IV" % st["header_code"]
	_drawer_title.text = st["title"]
	var earned: int = int(GlobalEvents.stage_best_stars.get(stage_id, 0))
	for i in range(3):
		var lit: bool = (i < earned)
		_drawer_stars[i].add_theme_color_override("font_color", Color(1.0, 0.85, 0.25, 1.0) if lit else Color(0.24, 0.26, 0.32, 1.0))

	_drawer_threat.text = st["threat"]
	_drawer_threat.add_theme_color_override("font_color", st["threat_color"])
	_drawer_desc.text = st["desc"]

	if st["locked"]:
		_drawer_crit1.text = "★ 1. Classified Objective"
		_drawer_crit2.text = "★ 2. Classified Objective"
		_drawer_crit3.text = "★ 3. Classified Objective"
		_deploy_btn.disabled = true
		_deploy_btn.text = "🔒  SECTOR SEALED"
	else:
		_drawer_crit1.text = "★ 1. Defeat Paquito (Heavenly Fist)" if st["is_boss"] else ("★ 1. Purge all %d Hostiles (%d Waves)" % [st["enemies_count"], st["waves"]])
		_drawer_crit2.text = "★ 2. Die no more than 1 time"
		_drawer_crit3.text = "★ 3. Die no more than 2 times"
		_deploy_btn.disabled = false
		_deploy_btn.text = "▶  DEPLOY"

	if _enemy_card_sub:
		_enemy_card_sub.text = "%s\nClick to inspect dossier" % st["enemy_name"]

	# Update Modals content & redraw schematics
	_enemy_modal_name.text = st["enemy_name"]
	_enemy_modal_role.text = st["enemy_role"]
	_enemy_modal_stats.text = st["enemy_stats"]
	_enemy_modal_notes.text = st["enemy_notes"]
	_map_modal_title.text = "%s — %s (36m x 36m Chamber)" % [st["code"], st["title"]]

	if _map_schematic_small:
		_map_schematic_small.queue_redraw()
	if _map_schematic_large:
		_map_schematic_large.queue_redraw()

func _refresh_header_totals() -> void:
	var cleared_cnt := 0
	var stars_cnt := 0
	for s_id in [1, 2, 3]:
		if GlobalEvents.stage_cleared.get(s_id, false):
			cleared_cnt += 1
		stars_cnt += int(GlobalEvents.stage_best_stars.get(s_id, 0))
	if _chambers_progress_lbl:
		_chambers_progress_lbl.text = "  CHAMBERS: %d / 3  " % cleared_cnt
	if _stars_progress_lbl:
		_stars_progress_lbl.text = "  RATING: %d / 9 ★  " % stars_cnt

func _on_node_badge_pressed(stage_id: int) -> void:
	_select_stage(stage_id, true)

func _on_challenge_toggled() -> void:
	AudioManager.play_sfx("ui_click")
	_challenge_on = not _challenge_on
	GlobalEvents.challenge_mode = _challenge_on
	_sync_challenge_visuals()

func _sync_challenge_visuals() -> void:
	if not _challenge_btn:
		return
	if _challenge_on:
		_challenge_btn.text = "☠  BLOOD OATH: ON\n(+35% ENEMY HP)"
		_challenge_btn.add_theme_stylebox_override("normal", _make_box_style(Color(0.45, 0.06, 0.1, 0.96), Color(1.0, 0.3, 0.35, 1.0), 2, 2, 2, 2, 4))
		_challenge_btn.add_theme_color_override("font_color", Color(1.0, 0.88, 0.88, 1.0))
	else:
		_challenge_btn.text = "☠  BLOOD OATH: OFF\n(+35% ENEMY HP)"
		_challenge_btn.add_theme_stylebox_override("normal", _make_box_style(Color(0.11, 0.12, 0.16, 0.92), Color(0.42, 0.46, 0.56, 0.85), 2, 2, 2, 2, 4))
		_challenge_btn.add_theme_color_override("font_color", Color(0.85, 0.88, 0.92, 1.0))

func _on_deploy_pressed() -> void:
	var st := _get_stage_dict(_selected_id)
	if st["locked"]:
		return
	AudioManager.play_sfx("ui_click")
	GlobalEvents.selected_stage = _selected_id
	GlobalEvents.challenge_mode = _challenge_on
	get_tree().change_scene_to_file("res://src/levels/test_arena/TestArena.tscn")

func _on_back_pressed() -> void:
	AudioManager.play_sfx("ui_click")
	get_tree().change_scene_to_file("res://src/ui/MainMenu.tscn")

func _open_modal(modal: PanelContainer) -> void:
	AudioManager.play_sfx("ui_click")
	_enemy_modal.visible = false
	_map_modal.visible = false
	_intel_modal.visible = false
	_modal_backdrop.visible = true
	modal.visible = true
	if _map_schematic_large and modal == _map_modal:
		_map_schematic_large.queue_redraw()

func _close_modals() -> void:
	AudioManager.play_sfx("ui_click")
	_modal_backdrop.visible = false
	_enemy_modal.visible = false
	_map_modal.visible = false
	_intel_modal.visible = false

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		var vp := get_viewport().get_visible_rect().size
		if vp.x > 0.0 and vp.y > 0.0:
			_mouse_parallax = (event.position / vp - Vector2(0.5, 0.5)) * 2.0
	elif event is InputEventKey and event.pressed and not event.is_echo():
		if event.keycode == KEY_ESCAPE:
			if _modal_backdrop and _modal_backdrop.visible:
				_close_modals()
			else:
				_on_back_pressed()
		elif event.keycode == KEY_LEFT:
			_select_stage(maxi(1, _selected_id - 1), true)
		elif event.keycode == KEY_RIGHT:
			_select_stage(mini(4, _selected_id + 1), true)
		elif event.keycode == KEY_1:
			_select_stage(1, true)
		elif event.keycode == KEY_2:
			_select_stage(2, true)
		elif event.keycode == KEY_3:
			_select_stage(3, true)
