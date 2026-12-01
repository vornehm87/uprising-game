class_name StageLayoutLoader
extends Node3D

## Loads a stage layout JSON exported from tools/stage-designer/ and constructs
## the arena geometry, .glb props, collision boxes, gates, triggers, and spawn markers.

signal layout_loaded(data: Dictionary)

@export_file("*.json") var layout_path: String = "res://src/levels/layouts/versailles_hall_sample.json"
@export var build_on_ready: bool = true
@export var show_gate_visuals: bool = true
@export var z_offset: float = 0.0
@export var show_collider_visuals: bool = false

const FLOOR_COLORS := {
	"parquet": Color(0.23, 0.16, 0.11),
	"marble": Color(0.36, 0.33, 0.29),
	"stone": Color(0.18, 0.20, 0.23),
	"cistern": Color(0.12, 0.14, 0.18),
}

var _loaded_data: Dictionary = {}
var _markers: Array[Dictionary] = []
var _gates_by_key: Dictionary = {}
var _triggers: Array[Area3D] = []
var _stage_root: Node3D = null


func _ready() -> void:
	if build_on_ready and not layout_path.is_empty():
		load_layout(layout_path)


func load_layout(path: String) -> bool:
	if not FileAccess.file_exists(path):
		push_error("StageLayoutLoader: Layout file not found: %s" % path)
		return false

	var raw := FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(raw)
	if typeof(parsed) != TYPE_DICTIONARY:
		push_error("StageLayoutLoader: Invalid JSON in %s" % path)
		return false

	var data: Dictionary = parsed
	if int(data.get("version", 0)) != 1:
		push_error("StageLayoutLoader: Unsupported layout version in %s" % path)
		return false

	layout_path = path
	_loaded_data = data
	_rebuild_stage(data)
	layout_loaded.emit(data)
	return true


func get_loaded_data() -> Dictionary:
	return _loaded_data


func get_player_spawn() -> Vector3:
	for m in _markers:
		if str(m.get("kind", "")) == "player_spawn":
			return _arr_to_vec3(m.get("position", [0.0, 0.0, 0.0])) + Vector3(0.0, 0.0, z_offset)
	var arena: Dictionary = _loaded_data.get("arena", {})
	return Vector3(0.0, float(arena.get("floorY", 0.0)), z_offset)


func get_markers_by_kind(kind: String) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	for m in _markers:
		if str(m.get("kind", "")) == kind:
			result.append(m)
	return result


func get_marker_positions(kind: String, tag: String = "") -> Array[Vector3]:
	var result: Array[Vector3] = []
	for m in _markers:
		if str(m.get("kind", "")) != kind:
			continue
		if not tag.is_empty() and str(m.get("tag", "")) != tag:
			continue
		result.append(_arr_to_vec3(m.get("position", [0.0, 0.0, 0.0])) + Vector3(0.0, 0.0, z_offset))
	return result


func get_marker_position_by_wave(kind: String, wave: int, fallback: Vector3) -> Vector3:
	for m in _markers:
		if str(m.get("kind", "")) == kind and int(m.get("wave", 0)) == wave:
			return _arr_to_vec3(m.get("position", [0.0, 0.0, 0.0])) + Vector3(0.0, 0.0, z_offset)
	return fallback


func get_triggers() -> Array[Area3D]:
	return _triggers


func open_gate(tag_or_name: String) -> void:
	var gate: StaticBody3D = _gates_by_key.get(tag_or_name, null)
	if gate and is_instance_valid(gate):
		gate.collision_layer = 0
		gate.visible = false


func _rebuild_stage(data: Dictionary) -> void:
	if _stage_root and is_instance_valid(_stage_root):
		_stage_root.queue_free()

	_markers.clear()
	_gates_by_key.clear()
	_triggers.clear()

	_stage_root = Node3D.new()
	_stage_root.name = "GeneratedStage"
	_stage_root.position = Vector3(0.0, 0.0, z_offset)
	add_child(_stage_root)

	var collision_body := StaticBody3D.new()
	collision_body.name = "ArchitectureCollision"
	collision_body.collision_layer = 1
	collision_body.collision_mask = 0
	_stage_root.add_child(collision_body)

	var props_root := Node3D.new()
	props_root.name = "Props"
	_stage_root.add_child(props_root)

	var gates_root := Node3D.new()
	gates_root.name = "Gates"
	_stage_root.add_child(gates_root)

	var triggers_root := Node3D.new()
	triggers_root.name = "Triggers"
	_stage_root.add_child(triggers_root)

	_build_arena(data.get("arena", {}), collision_body)
	_build_props(data.get("props", []), props_root, collision_body)
	_build_manual_colliders(data.get("colliders", []), collision_body)
	_build_markers(data.get("markers", []), gates_root, triggers_root)


func _build_arena(arena: Dictionary, collision_body: StaticBody3D) -> void:
	var width := maxf(4.0, float(arena.get("width", 32.0)))
	var depth := maxf(4.0, float(arena.get("depth", 40.0)))
	var floor_y := float(arena.get("floorY", 0.0))
	var wall_height := maxf(0.5, float(arena.get("wallHeight", 4.5)))
	var style := str(arena.get("floorStyle", "parquet"))
	var auto_walls := bool(arena.get("autoPerimeterWalls", true))

	var floor_mesh := MeshInstance3D.new()
	floor_mesh.name = "ArenaFloor"
	var box := BoxMesh.new()
	box.size = Vector3(width, 0.5, depth)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = FLOOR_COLORS.get(style, FLOOR_COLORS["parquet"])
	mat.roughness = 0.72
	mat.metallic = 0.12
	box.material = mat
	floor_mesh.mesh = box
	floor_mesh.position = Vector3(0.0, floor_y - 0.25, 0.0)
	_stage_root.add_child(floor_mesh)

	_add_box_collider(
		collision_body,
		"FloorCollider",
		Vector3(0.0, floor_y - 0.25, 0.0),
		Vector3.ZERO,
		Vector3(width, 0.5, depth)
	)

	if auto_walls:
		var thickness := 1.0
		var wall_y := floor_y + wall_height * 0.5
		var wall_defs := [
			["NorthWall", Vector3(0.0, wall_y, -depth * 0.5 - thickness * 0.5), Vector3(width + thickness * 2.0, wall_height, thickness)],
			["SouthWall", Vector3(0.0, wall_y, depth * 0.5 + thickness * 0.5), Vector3(width + thickness * 2.0, wall_height, thickness)],
			["WestWall", Vector3(-width * 0.5 - thickness * 0.5, wall_y, 0.0), Vector3(thickness, wall_height, depth)],
			["EastWall", Vector3(width * 0.5 + thickness * 0.5, wall_y, 0.0), Vector3(thickness, wall_height, depth)],
		]
		var wall_mat := StandardMaterial3D.new()
		wall_mat.albedo_color = Color(0.15, 0.14, 0.17)
		wall_mat.roughness = 0.8
		for w_def in wall_defs:
			var wall_name: String = w_def[0]
			var wall_pos: Vector3 = w_def[1]
			var wall_size: Vector3 = w_def[2]
			var w_mesh := MeshInstance3D.new()
			w_mesh.name = wall_name
			var w_box := BoxMesh.new()
			w_box.size = wall_size
			w_box.material = wall_mat
			w_mesh.mesh = w_box
			w_mesh.position = wall_pos
			_stage_root.add_child(w_mesh)
			_add_box_collider(collision_body, wall_name + "Collider", wall_pos, Vector3.ZERO, wall_size)


func _build_props(props: Array, props_root: Node3D, collision_body: StaticBody3D) -> void:
	for i in range(props.size()):
		var prop: Dictionary = props[i]
		var res_path := str(prop.get("asset", ""))
		if res_path.is_empty() or not ResourceLoader.exists(res_path):
			push_warning("StageLayoutLoader: Missing asset %s" % res_path)
			continue

		var packed := ResourceLoader.load(res_path) as PackedScene
		if not packed:
			push_warning("StageLayoutLoader: Failed to load PackedScene %s" % res_path)
			continue

		var inst := packed.instantiate() as Node3D
		if not inst:
			continue

		inst.name = str(prop.get("name", "Prop_%d" % i))
		inst.rotation_order = EULER_ORDER_XYZ
		inst.position = _arr_to_vec3(prop.get("position", [0.0, 0.0, 0.0]))
		inst.rotation = _arr_to_vec3(prop.get("rotation", [0.0, 0.0, 0.0]))
		inst.scale = _arr_to_vec3(prop.get("scale", [1.0, 1.0, 1.0]), Vector3.ONE)
		props_root.add_child(inst)

		var collider_mode := str(prop.get("collider", "auto_box"))
		if collider_mode == "none":
			continue
		elif collider_mode == "custom_box":
			var c_size := _arr_to_vec3(prop.get("colliderSize", [2.0, 2.0, 2.0]), Vector3(2.0, 2.0, 2.0))
			var c_offset := _arr_to_vec3(prop.get("colliderOffset", [0.0, 1.0, 0.0]))
			var col_shape := CollisionShape3D.new()
			col_shape.name = "PropCustomCollider_%d" % i
			var box := BoxShape3D.new()
			box.size = Vector3(maxf(0.1, c_size.x), maxf(0.1, c_size.y), maxf(0.1, c_size.z))
			col_shape.shape = box
			col_shape.rotation_order = EULER_ORDER_XYZ
			col_shape.transform = inst.transform.translated_local(c_offset)
			collision_body.add_child(col_shape)
		else:
			var aabb := _compute_local_aabb(inst)
			if aabb.size.length_squared() > 0.0001:
				var col_shape := CollisionShape3D.new()
				col_shape.name = "PropAutoCollider_%d" % i
				var box := BoxShape3D.new()
				box.size = Vector3(
					maxf(0.1, aabb.size.x),
					maxf(0.1, aabb.size.y),
					maxf(0.1, aabb.size.z)
				)
				col_shape.shape = box
				col_shape.rotation_order = EULER_ORDER_XYZ
				col_shape.transform = inst.transform.translated_local(aabb.get_center())
				collision_body.add_child(col_shape)


func _build_manual_colliders(colliders: Array, collision_body: StaticBody3D) -> void:
	var visual_mat: StandardMaterial3D = null
	if show_collider_visuals:
		visual_mat = StandardMaterial3D.new()
		visual_mat.albedo_color = Color(0.27, 0.29, 0.33)
		visual_mat.roughness = 0.8

	for i in range(colliders.size()):
		var col: Dictionary = colliders[i]
		var pos := _arr_to_vec3(col.get("position", [0.0, 0.0, 0.0]))
		var rot_y := float(col.get("rotationY", 0.0))
		var size := _arr_to_vec3(col.get("size", [2.0, 2.0, 2.0]), Vector3(2.0, 2.0, 2.0))
		var center_pos := pos + Vector3(0.0, size.y * 0.5, 0.0)
		var rot := Vector3(0.0, rot_y, 0.0)
		_add_box_collider(
			collision_body,
			"ManualCollider_%d" % i,
			center_pos,
			rot,
			size
		)
		if show_collider_visuals and visual_mat:
			var mesh_inst := MeshInstance3D.new()
			mesh_inst.name = "ManualColliderMesh_%d" % i
			var box_mesh := BoxMesh.new()
			box_mesh.size = Vector3(maxf(0.1, size.x), maxf(0.1, size.y), maxf(0.1, size.z))
			box_mesh.material = visual_mat
			mesh_inst.mesh = box_mesh
			mesh_inst.position = center_pos
			mesh_inst.rotation = rot
			_stage_root.add_child(mesh_inst)


func _build_markers(markers: Array, gates_root: Node3D, triggers_root: Node3D) -> void:
	for i in range(markers.size()):
		var m: Dictionary = markers[i]
		_markers.append(m)
		var kind := str(m.get("kind", ""))
		var pos := _arr_to_vec3(m.get("position", [0.0, 0.0, 0.0]))
		var rot_y := float(m.get("rotationY", 0.0))
		var size := _arr_to_vec3(m.get("size", [1.5, 2.0, 1.5]), Vector3(1.5, 2.0, 1.5))
		var m_name := str(m.get("name", "Marker_%d" % i))
		var tag := str(m.get("tag", ""))

		if kind == "gate":
			var gate := StaticBody3D.new()
			gate.name = m_name
			gate.collision_layer = 1
			gate.collision_mask = 0
			gate.position = pos
			gate.rotation = Vector3(0.0, rot_y, 0.0)

			var col := CollisionShape3D.new()
			var box_shape := BoxShape3D.new()
			box_shape.size = size
			col.shape = box_shape
			col.position = Vector3(0.0, size.y * 0.5, 0.0)
			gate.add_child(col)

			if show_gate_visuals:
				var mesh_inst := MeshInstance3D.new()
				var box_mesh := BoxMesh.new()
				box_mesh.size = size
				var mat := StandardMaterial3D.new()
				mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
				mat.albedo_color = Color(0.95, 0.48, 0.16, 0.38)
				mat.emission_enabled = true
				mat.emission = Color(1.0, 0.45, 0.15)
				mat.emission_energy_multiplier = 1.6
				box_mesh.material = mat
				mesh_inst.mesh = box_mesh
				mesh_inst.position = Vector3(0.0, size.y * 0.5, 0.0)
				gate.add_child(mesh_inst)

			gates_root.add_child(gate)
			if not tag.is_empty():
				_gates_by_key[tag] = gate
			_gates_by_key[m_name] = gate

		elif kind == "trigger":
			var area := Area3D.new()
			area.name = m_name
			area.position = pos
			area.rotation = Vector3(0.0, rot_y, 0.0)
			area.set_meta("tag", tag)
			area.set_meta("wave", int(m.get("wave", 0)))

			var col := CollisionShape3D.new()
			var box_shape := BoxShape3D.new()
			box_shape.size = size
			col.shape = box_shape
			col.position = Vector3(0.0, size.y * 0.5, 0.0)
			area.add_child(col)

			triggers_root.add_child(area)
			_triggers.append(area)


func _add_box_collider(
	parent: StaticBody3D,
	col_name: String,
	pos: Vector3,
	rot: Vector3,
	size: Vector3
) -> void:
	var col := CollisionShape3D.new()
	col.name = col_name
	var box := BoxShape3D.new()
	box.size = Vector3(maxf(0.1, size.x), maxf(0.1, size.y), maxf(0.1, size.z))
	col.shape = box
	col.position = pos
	col.rotation = rot
	parent.add_child(col)


func _compute_local_aabb(prop_root: Node3D) -> AABB:
	var combined := AABB()
	var has_bounds := false
	var stack: Array[Array] = [[prop_root, Transform3D.IDENTITY]]

	while not stack.is_empty():
		var item: Array = stack.pop_back()
		var node: Node = item[0]
		var rel_xform: Transform3D = item[1]

		if node is MeshInstance3D:
			var mi := node as MeshInstance3D
			if mi.mesh:
				var mesh_aabb := mi.mesh.get_aabb()
				for corner_idx in range(8):
					var corner := rel_xform * mesh_aabb.get_endpoint(corner_idx)
					if not has_bounds:
						combined = AABB(corner, Vector3.ZERO)
						has_bounds = true
					else:
						combined = combined.expand(corner)

		for child in node.get_children():
			if child is Node3D:
				var child_3d := child as Node3D
				stack.append([child_3d, rel_xform * child_3d.transform])

	return combined


func _arr_to_vec3(arr: Variant, fallback: Vector3 = Vector3.ZERO) -> Vector3:
	if arr is Array and arr.size() >= 3:
		return Vector3(float(arr[0]), float(arr[1]), float(arr[2]))
	return fallback
