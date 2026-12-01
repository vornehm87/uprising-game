extends Node3D

const SOLTERRE_SOLAR_ARCH: PackedScene = preload("res://src/levels/river_road/assets/solterre_solar_arch.glb")
const BORMES_SECURITY_CONSOLE: PackedScene = preload("res://src/levels/river_road/assets/bormes_security_console.glb")
const BONALATO_TARGETING_RELAY: PackedScene = preload("res://src/levels/river_road/assets/bonalato_targeting_relay.glb")
const BONALATO_BLAST_DOOR_FRAME: PackedScene = preload("res://src/levels/river_road/assets/bonalato_blast_door_frame.glb")
const SOLTERRE_SHATTERED_ROSETTE: PackedScene = preload("res://src/levels/river_road/assets/solterre_shattered_rosette.glb")
const SEINE_FLOODGATE_HANDWHEEL: PackedScene = preload("res://src/levels/river_road/assets/seine_floodgate_handwheel.glb")
const SEINE_MOORING_POST: PackedScene = preload("res://src/levels/river_road/assets/seine_mooring_post.glb")
const SOLTERRE_BANQUET_WRECKAGE: PackedScene = preload("res://src/levels/river_road/assets/solterre_banquet_wreckage.glb")
const SOLTERRE_FIELD_STRETCHER: PackedScene = preload("res://src/levels/river_road/assets/solterre_field_stretcher.glb")
const SOLTERRE_ARTILLERY_RUBBLE: PackedScene = preload("res://src/levels/river_road/assets/solterre_artillery_rubble.glb")

const PALETTE := {
	"marble": Color(0.57, 0.51, 0.44),
	"stone": Color(0.30, 0.33, 0.36),
	"foundation": Color(0.16, 0.19, 0.23),
	"gold": Color(0.73, 0.52, 0.25),
	"carpet": Color(0.38, 0.095, 0.105),
	"steel": Color(0.11, 0.14, 0.17),
	"water": Color(0.078, 0.20, 0.27),
	"signal": Color(1.0, 0.44, 0.17),
	"exit": Color(0.33, 0.80, 0.83),
}

const ACTIVE_STAGE_MANIFEST := "res://src/levels/layouts/active_stage.json"
const MISSION_KEY := "chapter_01_river_road"

const RETAINER_POSITION := Vector3(-8.0, 0.0, -60.0)
const GALLERY_SHUTTERS := [Vector3(-7.2, 0.0, -16.0), Vector3(7.2, 0.0, -28.0)]
const RELAY_POSITION := Vector3(7.6, 0.0, -77.5)
const WING_LOCKS := [Vector3(-7.0, 0.0, -110.0), Vector3(7.0, 0.0, -119.0)]
const FLOODGATE_WHEEL := Vector3(-5.6, 0.0, -151.0)
const ARTILLERY_STRIKES := [Vector3(0.0, 0.0, -39.0), Vector3(0.0, 0.0, -45.0), Vector3(0.0, 0.0, -51.0)]

var _batches: Dictionary = {}
var _collision: StaticBody3D = null
var _designer_loader: StageLayoutLoader = null
var _relay_lamp: MeshInstance3D
var _hall_gate: StaticBody3D
var _gallery_gate: StaticBody3D
var _colonnade_gate: StaticBody3D
var _triage_gate: StaticBody3D
var _spotter_gate: StaticBody3D
var _adrienne_gate: StaticBody3D
var _wing_gate: StaticBody3D
var _lethe_gate: StaticBody3D
var _floodgate: StaticBody3D

func _ready() -> void:
	if _try_load_designer_stage():
		return
	_collision = StaticBody3D.new()
	_collision.name = "ArchitectureCollision"
	add_child(_collision)
	_build_ground_and_bounds()
	_build_banquet_hall()
	_build_gallery()
	_build_colonnade()
	_build_triage_site()
	_build_spotter_courtyard()
	_build_blast_doors()
	_build_royal_wing()
	_build_capture_room()
	_build_lower_passage()
	_build_river_landing()
	_commit_batches()
	_build_gates()

func is_using_designer_layout() -> bool:
	return _designer_loader != null

func get_player_spawn_position() -> Vector3:
	if _designer_loader:
		return _designer_loader.get_player_spawn()
	return Vector3(0.0, 0.0, 7.5)

func get_gallery_shutters() -> Array[Vector3]:
	if _designer_loader:
		var pts := _designer_loader.get_marker_positions("interactable", "gallery_shutter")
		if not pts.is_empty():
			return pts
	var fallback: Array[Vector3] = []
	for p in GALLERY_SHUTTERS:
		fallback.append(p)
	return fallback

func get_retainer_position() -> Vector3:
	if _designer_loader:
		var pts := _designer_loader.get_marker_positions("interactable", "triage_choice")
		if not pts.is_empty():
			return pts[0]
	return RETAINER_POSITION

func get_relay_position() -> Vector3:
	if _designer_loader:
		var pts := _designer_loader.get_marker_positions("interactable", "relay")
		if not pts.is_empty():
			return pts[0]
	return RELAY_POSITION

func get_wing_locks() -> Array[Vector3]:
	if _designer_loader:
		var pts := _designer_loader.get_marker_positions("interactable", "wing_lock")
		if not pts.is_empty():
			return pts
	var fallback: Array[Vector3] = []
	for p in WING_LOCKS:
		fallback.append(p)
	return fallback

func get_floodgate_wheel_position() -> Vector3:
	if _designer_loader:
		var pts := _designer_loader.get_marker_positions("interactable", "floodgate")
		if not pts.is_empty():
			return pts[0]
	return FLOODGATE_WHEEL

func get_artillery_strikes() -> Array[Vector3]:
	if _designer_loader:
		var pts := _designer_loader.get_marker_positions("trigger", "artillery")
		if not pts.is_empty():
			return pts
	var fallback: Array[Vector3] = []
	for p in ARTILLERY_STRIKES:
		fallback.append(p)
	return fallback

func get_stage_spawn_z(stage_index: int, fallback: float) -> float:
	if _designer_loader:
		var pos := _designer_loader.get_marker_position_by_wave(
			"enemy_spawn",
			stage_index + 1,
			Vector3(0.0, 0.0, fallback)
		)
		return pos.z
	return fallback

func _try_load_designer_stage() -> bool:
	if not FileAccess.file_exists(ACTIVE_STAGE_MANIFEST):
		return false
	var raw := FileAccess.get_file_as_string(ACTIVE_STAGE_MANIFEST)
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		return false
	var missions: Dictionary = parsed.get("missions", {})
	if not missions.has(MISSION_KEY):
		return false
	var entry: Dictionary = missions[MISSION_KEY]
	var layout_path := str(entry.get("layoutPath", ""))
	if layout_path.is_empty() or not FileAccess.file_exists(layout_path):
		return false
	var loader := StageLayoutLoader.new()
	loader.name = "DesignerStageLoader"
	loader.build_on_ready = false
	loader.z_offset = float(entry.get("zOffset", -87.0))
	loader.show_gate_visuals = true
	loader.show_collider_visuals = true
	add_child(loader)
	if not loader.load_layout(layout_path):
		loader.queue_free()
		return false
	_designer_loader = loader
	return true

func open_hall_gate() -> void:
	if _designer_loader:
		_designer_loader.open_gate("HallServiceGate")
		return
	_open_gate(_hall_gate)
	_hall_gate = null

func open_gallery_gate() -> void:
	if _designer_loader:
		_designer_loader.open_gate("GalleryShutterGate")
		return
	_open_gate(_gallery_gate)
	_gallery_gate = null

func open_colonnade_gate() -> void:
	if _designer_loader:
		_designer_loader.open_gate("WestColonnadeGate")
		return
	_open_gate(_colonnade_gate)
	_colonnade_gate = null

func open_triage_gate() -> void:
	if _designer_loader:
		_designer_loader.open_gate("TriageRouteGate")
		return
	_open_gate(_triage_gate)
	_triage_gate = null

func open_spotter_gate() -> void:
	if _designer_loader:
		_designer_loader.open_gate("CourtyardBlastGate")
		return
	_open_gate(_spotter_gate)
	_spotter_gate = null

func open_adrienne_gate() -> void:
	if _designer_loader:
		_designer_loader.open_gate("AdrienneBlastDoor")
		return
	_open_gate(_adrienne_gate)
	_adrienne_gate = null

func open_wing_gate() -> void:
	if _designer_loader:
		_designer_loader.open_gate("RoyalWingSecurityGate")
		return
	_open_gate(_wing_gate)
	_wing_gate = null

func open_lethe_gate() -> void:
	if _designer_loader:
		_designer_loader.open_gate("CaptureRouteGate")
		return
	_open_gate(_lethe_gate)
	_lethe_gate = null

func open_floodgate() -> void:
	if _designer_loader:
		_designer_loader.open_gate("LowerFloodgate")
		return
	_open_gate(_floodgate)
	_floodgate = null

func disable_targeting_relay() -> void:
	if not is_instance_valid(_relay_lamp):
		return
	var material := StandardMaterial3D.new()
	material.albedo_color = Color(0.22, 0.78, 0.52)
	material.emission_enabled = true
	material.emission = Color(0.16, 0.82, 0.47)
	material.emission_energy_multiplier = 1.8
	_relay_lamp.material_override = material

func _build_ground_and_bounds() -> void:
	_box(Vector3(0.0, -0.5, -87.0), Vector3(28.0, 1.0, 200.0), "foundation", true)
	for side: float in [-1.0, 1.0]:
		_box(Vector3(side * 14.0, 1.1, -87.0), Vector3(0.55, 2.2, 200.0), "stone", true)
		_box(Vector3(side * 14.0, 2.25, -87.0), Vector3(0.78, 0.16, 200.0), "marble")
	_box(Vector3(0.0, 0.0, -184.0), Vector3(27.0, 0.04, 5.0), "water")

func _build_banquet_hall() -> void:
	_dress(SOLTERRE_SOLAR_ARCH, Vector3(0.0, 0.0, -7.5))
	_add_box_collision(_collision, Vector3(-4.55, 2.3, -7.5), Vector3(0.86, 3.5, 0.95))
	_add_box_collision(_collision, Vector3(4.55, 2.3, -7.5), Vector3(0.86, 3.5, 0.95))
	_box(Vector3(0.0, 0.005, 1.0), Vector3(17.4, 0.02, 21.5), "marble")
	_box(Vector3(0.0, 0.02, 1.0), Vector3(4.2, 0.025, 20.8), "carpet")
	for side: float in [-1.0, 1.0]:
		_box(Vector3(side * 2.1, 0.04, 1.0), Vector3(0.10, 0.025, 20.8), "gold")
		for z: float in [-6.0, 0.0, 6.0]:
			var base := Vector3(side * 7.7, 0.0, z)
			_box(base + Vector3.UP * 0.15, Vector3(1.45, 0.3, 1.45), "marble")
			_box(base + Vector3.UP * 1.55, Vector3(0.98, 3.1, 0.98), "marble", true)
			_box(base + Vector3.UP * 2.95, Vector3(1.14, 0.16, 1.14), "gold")
		_dress(SOLTERRE_BANQUET_WRECKAGE, Vector3(side * 5.7, 0.0, 4.0), Vector3.ONE, PI * 0.5)
		_add_box_collision(_collision, Vector3(side * 5.7, 0.85, 4.0), Vector3(1.5, 1.7, 3.2))
	_threshold(-9.5, 2.6, "marble")

func _build_gallery() -> void:
	_box(Vector3(0.0, 0.01, -21.5), Vector3(21.5, 0.025, 23.0), "marble")
	_box(Vector3(0.0, 0.035, -21.5), Vector3(3.0, 0.025, 22.0), "carpet")
	for z: float in [-15.0, -22.0, -29.0]:
		for side: float in [-1.0, 1.0]:
			_box(Vector3(side * 10.0, 0.75, z), Vector3(0.55, 1.5, 1.0), "marble", true)
			_box(Vector3(side * 7.0, 0.45, z + 1.5), Vector3(2.4, 0.9, 1.2), "steel", true, side * 0.12)
	for shutter in GALLERY_SHUTTERS:
		_signal_console(shutter)
	_threshold(-33.0, 3.0, "steel")

func _build_colonnade() -> void:
	_box(Vector3(0.0, 0.01, -43.5), Vector3(24.0, 0.025, 21.0), "stone")
	for z: float in [-36.0, -43.0, -50.0]:
		for side: float in [-1.0, 1.0]:
			_box(Vector3(side * 9.1, 0.15, z), Vector3(2.0, 0.3, 2.0), "marble")
			_box(Vector3(side * 9.1, 1.7, z), Vector3(1.22, 3.1, 1.22), "marble", true)
			_box(Vector3(side * 9.1, 3.35, z), Vector3(1.45, 0.2, 1.45), "gold")
	for impact_index in range(ARTILLERY_STRIKES.size()):
		var impact: Vector3 = ARTILLERY_STRIKES[impact_index]
		_box(Vector3(0.0, 0.035, impact.z), Vector3(20.0, 0.035, 0.18), "signal")
		var debris_side := -1.0 if impact_index % 2 == 0 else 1.0
		_dress(SOLTERRE_ARTILLERY_RUBBLE, Vector3(debris_side * 5.5, 0.0, impact.z + debris_side * 1.4), Vector3(0.85, 0.85, 0.85), debris_side * 0.12)
	_threshold(-54.0, 4.0, "stone")

func _build_triage_site() -> void:
	_box(Vector3(0.0, 0.01, -62.0), Vector3(26.0, 0.025, 16.0), "marble")
	_box(Vector3(-8.0, 0.035, -60.0), Vector3(4.2, 0.035, 4.5), "carpet")
	_dress(SOLTERRE_FIELD_STRETCHER, RETAINER_POSITION, Vector3.ONE, -0.16)
	_add_box_collision(_collision, RETAINER_POSITION + Vector3(0.0, 0.31, 0.0), Vector3(2.5, 0.62, 0.9), -0.16)
	var retainer_body := MeshInstance3D.new()
	var body_mesh := CapsuleMesh.new()
	body_mesh.radius = 0.28
	body_mesh.height = 1.15
	body_mesh.material = _material("steel")
	retainer_body.mesh = body_mesh
	retainer_body.position = RETAINER_POSITION + Vector3(0.0, 0.78, 0.0)
	retainer_body.rotation.z = PI * 0.5
	add_child(retainer_body)
	var retainer_head := MeshInstance3D.new()
	var head_mesh := SphereMesh.new()
	head_mesh.radius = 0.24
	head_mesh.height = 0.48
	head_mesh.material = _material("marble")
	retainer_head.mesh = head_mesh
	retainer_head.position = RETAINER_POSITION + Vector3(0.78, 0.8, 0.0)
	add_child(retainer_head)
	_box(Vector3(6.8, 0.48, -64.0), Vector3(3.2, 0.96, 1.4), "foundation", true, 0.18)
	_box(Vector3(-4.5, 0.30, -67.0), Vector3(2.5, 0.6, 1.0), "marble", true, -0.3)
	_threshold(-70.0, 4.5, "steel")

func _build_spotter_courtyard() -> void:
	_box(Vector3(0.0, 0.01, -78.5), Vector3(26.0, 0.025, 17.0), "stone")
	for side: float in [-1.0, 1.0]:
		_box(Vector3(side * 9.7, 0.42, -75.5), Vector3(3.2, 0.84, 2.6), "marble", true, side * 0.18)
		_box(Vector3(side * 6.2, 0.35, -82.0), Vector3(2.5, 0.7, 1.1), "steel", true, side * -0.22)
	_dress(BONALATO_TARGETING_RELAY, RELAY_POSITION)
	_add_box_collision(_collision, RELAY_POSITION + Vector3(0.0, 0.17, 0.0), Vector3(2.8, 0.34, 2.5))
	_add_box_collision(_collision, RELAY_POSITION + Vector3(-0.76, 2.1, 0.0), Vector3(0.45, 2.9, 0.98))
	_add_box_collision(_collision, RELAY_POSITION + Vector3(0.76, 2.1, 0.0), Vector3(0.45, 2.9, 0.98))
	_relay_lamp = MeshInstance3D.new()
	_relay_lamp.name = "TargetingRelayLamp"
	var relay_mesh := BoxMesh.new()
	relay_mesh.size = Vector3(0.42, 0.13, 0.07)
	_relay_lamp.mesh = relay_mesh
	_relay_lamp.material_override = _material("signal")
	_relay_lamp.position = RELAY_POSITION + Vector3(0.0, 3.52, 0.64)
	add_child(_relay_lamp)
	_threshold(-87.0, 3.4, "steel")

func _build_blast_doors() -> void:
	_dress(BONALATO_BLAST_DOOR_FRAME, Vector3(0.0, 0.0, -100.7))
	_add_box_collision(_collision, Vector3(-3.55, 2.09, -100.7), Vector3(0.92, 4.18, 1.35))
	_add_box_collision(_collision, Vector3(3.55, 2.09, -100.7), Vector3(0.92, 4.18, 1.35))
	_add_box_collision(_collision, Vector3(0.0, 4.0, -100.7), Vector3(8.2, 0.72, 1.55))
	_box(Vector3(0.0, 0.01, -95.5), Vector3(24.0, 0.025, 19.0), "foundation")
	for side: float in [-1.0, 1.0]:
		_box(Vector3(side * 8.0, 0.88, -96.0), Vector3(3.0, 1.76, 1.0), "steel", true)
		_box(Vector3(side * 8.0, 1.8, -96.0), Vector3(3.2, 0.16, 1.2), "gold")
		_box(Vector3(side * 4.7, 0.48, -101.0), Vector3(2.8, 0.96, 1.2), "marble", true, side * 0.26)
	_threshold(-104.0, 3.5, "steel")

func _build_royal_wing() -> void:
	_dress(SOLTERRE_SOLAR_ARCH, Vector3(0.0, 0.0, -124.0), Vector3(0.76, 0.76, 0.76))
	_add_box_collision(_collision, Vector3(-3.458, 1.748, -124.0), Vector3(0.654, 2.66, 0.722))
	_add_box_collision(_collision, Vector3(3.458, 1.748, -124.0), Vector3(0.654, 2.66, 0.722))
	_box(Vector3(0.0, 0.01, -115.0), Vector3(26.0, 0.025, 22.0), "marble")
	_box(Vector3(0.0, 0.035, -115.0), Vector3(3.6, 0.025, 21.0), "carpet")
	for side: float in [-1.0, 1.0]:
		_box(Vector3(side * 10.7, 0.8, -111.0), Vector3(0.5, 1.6, 6.0), "steel", true)
		_box(Vector3(side * 10.7, 0.8, -120.0), Vector3(0.5, 1.6, 6.0), "steel", true)
	for lock_position in WING_LOCKS:
		_signal_console(lock_position)
	_threshold(-126.0, 3.0, "steel")

func _build_capture_room() -> void:
	_dress(SOLTERRE_SHATTERED_ROSETTE, Vector3(7.2, 0.0, -134.0), Vector3.ONE, -PI * 0.5)
	_box(Vector3(0.0, 0.01, -134.0), Vector3(22.0, 0.025, 16.0), "foundation")
	_box(Vector3(0.0, 0.03, -133.0), Vector3(8.0, 0.025, 10.0), "carpet")
	for side: float in [-1.0, 1.0]:
		_box(Vector3(side * 7.7, 1.2, -134.0), Vector3(0.7, 2.4, 12.0), "steel", true)
		_box(Vector3(side * 7.1, 0.5, -132.0), Vector3(1.0, 1.0, 2.0), "marble", true)
	_box(Vector3(0.0, 1.4, -135.5), Vector3(5.0, 0.2, 0.35), "signal")
	_threshold(-142.0, 4.0, "stone")

func _build_lower_passage() -> void:
	_box(Vector3(0.0, 0.01, -152.0), Vector3(15.0, 0.025, 20.0), "stone")
	for side: float in [-1.0, 1.0]:
		_box(Vector3(side * 7.6, 1.0, -152.0), Vector3(0.55, 2.0, 20.0), "steel", true)
		for z: float in [-145.0, -151.0, -157.0]:
			_box(Vector3(side * 7.15, 0.2, z), Vector3(0.16, 0.1, 1.0), "signal")
	_box(Vector3(3.4, 0.45, -148.0), Vector3(2.4, 0.9, 1.2), "foundation", true, 0.22)
	_dress(SEINE_FLOODGATE_HANDWHEEL, FLOODGATE_WHEEL)
	_add_box_collision(_collision, FLOODGATE_WHEEL + Vector3(0.0, 0.55, -0.1), Vector3(0.9, 1.1, 0.7))
	_threshold(-162.0, 3.5, "steel")

func _build_river_landing() -> void:
	_box(Vector3(0.0, 0.01, -174.0), Vector3(28.0, 0.025, 24.0), "stone")
	_box(Vector3(0.0, 0.035, -184.0), Vector3(28.0, 0.035, 5.0), "water")
	_box(Vector3(0.0, 0.075, -178.5), Vector3(4.8, 0.14, 13.0), "steel")
	for side: float in [-1.0, 1.0]:
		_dress(SEINE_MOORING_POST, Vector3(side * 8.8, 0.0, -179.5))
		_add_box_collision(_collision, Vector3(side * 8.8, 0.9, -179.5), Vector3(0.65, 1.8, 0.65))
		_box(Vector3(side * 7.2, 0.44, -172.0), Vector3(2.2, 0.88, 1.5), "foundation", true)
		_box(Vector3(side * 6.0, 0.46, -181.0), Vector3(7.5, 0.92, 0.65), "stone", true)
		_box(Vector3(side * 2.4, 0.18, -178.5), Vector3(0.12, 0.08, 12.5), "exit")
		_box(Vector3(side * 2.4, 0.5, -184.0), Vector3(0.3, 1.0, 0.3), "steel")
		_box(Vector3(side * 2.4, 1.05, -184.0), Vector3(0.36, 0.14, 0.36), "exit")
	_box(Vector3(0.0, 0.3, -182.0), Vector3(4.8, 0.6, 0.3), "gold")

func _signal_console(at: Vector3) -> void:
	_dress(BORMES_SECURITY_CONSOLE, at)

func _dress(scene: PackedScene, at: Vector3, scale_factor: Vector3 = Vector3.ONE, yaw: float = 0.0) -> void:
	var asset := scene.instantiate() as Node3D
	if asset == null:
		push_warning("Stage dressing scene root is not Node3D: %s" % scene.resource_path)
		return
	asset.position = at
	asset.scale = scale_factor
	asset.rotation.y = yaw
	add_child(asset)

func _threshold(z: float, half_opening: float, finish: String) -> void:
	var width := 13.6 - half_opening
	for side: float in [-1.0, 1.0]:
		_box(Vector3(side * (half_opening + width * 0.5), 0.72, z), Vector3(width, 1.44, 0.6), finish, true)
		_box(Vector3(side * (half_opening + 0.15), 1.2, z), Vector3(0.3, 2.4, 0.8), finish)
		_box(Vector3(side * (half_opening + 0.15), 2.45, z), Vector3(0.35, 0.14, 0.85), "signal")

func _box(at: Vector3, dimensions: Vector3, finish: String, solid := false, yaw := 0.0) -> void:
	var rotation := Basis(Vector3.UP, yaw)
	if not _batches.has(finish):
		_batches[finish] = []
	_batches[finish].append(Transform3D(rotation.scaled_local(dimensions), at))
	if solid:
		_add_box_collision(_collision, at, dimensions, yaw)

func _add_box_collision(body: StaticBody3D, at: Vector3, dimensions: Vector3, yaw := 0.0) -> void:
	var shape := BoxShape3D.new()
	shape.size = dimensions
	var collider := CollisionShape3D.new()
	collider.shape = shape
	collider.position = at
	collider.rotation.y = yaw
	body.add_child(collider)

func _material(finish: String) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = PALETTE[finish]
	material.roughness = 0.82 if finish != "water" else 0.28
	if finish == "signal" or finish == "exit":
		material.emission_enabled = true
		material.emission = PALETTE[finish]
	return material

func _commit_batches() -> void:
	for finish: String in _batches:
		var transforms: Array = _batches[finish]
		var mesh := BoxMesh.new()
		mesh.size = Vector3.ONE
		mesh.material = _material(finish)
		var batch := MultiMesh.new()
		batch.transform_format = MultiMesh.TRANSFORM_3D
		batch.mesh = mesh
		batch.instance_count = transforms.size()
		for index in range(transforms.size()):
			batch.set_instance_transform(index, transforms[index])
		var instance := MultiMeshInstance3D.new()
		instance.multimesh = batch
		add_child(instance)

func _build_gates() -> void:
	_hall_gate = _make_gate("HallServiceGate", -9.5, 5.2)
	_gallery_gate = _make_gate("GalleryShutterGate", -33.0, 6.0)
	_colonnade_gate = _make_gate("WestColonnadeGate", -54.0, 8.0)
	_triage_gate = _make_gate("TriageRouteGate", -70.0, 9.0)
	_spotter_gate = _make_gate("CourtyardBlastGate", -87.0, 6.8)
	_adrienne_gate = _make_gate("AdrienneBlastDoor", -104.0, 7.0)
	_wing_gate = _make_gate("RoyalWingSecurityGate", -126.0, 6.0)
	_lethe_gate = _make_gate("CaptureRouteGate", -142.0, 8.0)
	_floodgate = _make_gate("LowerFloodgate", -162.0, 7.0)

func _make_gate(gate_name: String, z: float, width: float) -> StaticBody3D:
	var gate := StaticBody3D.new()
	gate.name = gate_name
	gate.position = Vector3(0.0, 0.0, z)
	add_child(gate)
	var mesh := BoxMesh.new()
	mesh.size = Vector3(width, 2.6, 0.48)
	mesh.material = _material("steel")
	var door := MeshInstance3D.new()
	door.mesh = mesh
	door.position.y = 1.3
	gate.add_child(door)
	_add_box_collision(gate, door.position, mesh.size)
	var signal_bar := MeshInstance3D.new()
	var signal_mesh := BoxMesh.new()
	signal_mesh.size = Vector3(width * 0.84, 0.12, 0.52)
	signal_mesh.material = _material("signal")
	signal_bar.mesh = signal_mesh
	signal_bar.position = Vector3(0.0, 2.45, 0.0)
	gate.add_child(signal_bar)
	return gate

func _open_gate(gate: StaticBody3D) -> void:
	if is_instance_valid(gate):
		gate.queue_free()
