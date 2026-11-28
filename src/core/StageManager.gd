class_name StageManager
extends Node

## Manages multi-stage progression, wave spawning (+1 wave per new chamber),
## room chaining along -Z, criteria evaluation, and completion.

const MAX_STAGES: int = 3
const ROOM_STRIDE: float = 44.0
const FLOOR_SHADER: Shader = preload("res://src/levels/test_arena/floor_tiles.gdshader")

@export var base_waves: int = 3
@export var enemies_per_wave: int = 4
@export var total_enemies: int = 12
@export var enemy_scene: PackedScene = preload("res://src/entities/enemies/BondedSerf.tscn")
@export var boss_scene: PackedScene = preload("res://src/entities/enemies/BossWarden.tscn")

var current_stage: int = 1
var total_waves: int = 3
var enemies_killed: int = 0
var current_wave: int = 0
var stage_finished: bool = false
var active_enemies: Array[Node3D] = []
var room_center: Vector3 = Vector3.ZERO
var _current_north_gate: StaticBody3D = null
var _built_rooms: Dictionary = {1: true}

func _ready() -> void:
	var start_stage: int = clampi(GlobalEvents.selected_stage, 1, MAX_STAGES)
	current_stage = start_stage
	room_center = Vector3(0.0, 0.0, -float(current_stage - 1) * ROOM_STRIDE)

	if current_stage >= MAX_STAGES:
		total_waves = 1
		total_enemies = 1
	else:
		total_waves = base_waves + (current_stage - 1)
		total_enemies = total_waves * enemies_per_wave

	GlobalEvents.enemy_killed.connect(_on_enemy_killed)
	GlobalEvents.stage_intro_completed.connect(_on_intro_completed)
	GlobalEvents.restart_stage_requested.connect(restart_stage)
	GlobalEvents.next_stage_continue_requested.connect(_on_next_stage_continue_requested)

	if start_stage > 1:
		var player := get_parent().get_node_or_null("Player")
		if player:
			player.global_position = room_center + Vector3(0.0, 0.0, 8.0)
			if player.has_method("prepare_for_next_stage"):
				player.prepare_for_next_stage(room_center + Vector3(0.0, 0.0, 8.0))
		call_deferred("_setup_initial_rooms", start_stage)
	else:
		_current_north_gate = get_parent().get_node_or_null("NorthGate") as StaticBody3D
		call_deferred("_ensure_room_built", 2)

	call_deferred("_broadcast_initial_counts")

func _setup_initial_rooms(start_stage: int) -> void:
	for s in range(2, mini(start_stage + 1, MAX_STAGES) + 1):
		_ensure_room_built(s)
	var room_node := get_parent().get_node_or_null("Room_%02d" % start_stage)
	if room_node:
		var entry_gate := room_node.get_node_or_null("EntrySealGate") as StaticBody3D
		if entry_gate:
			_set_gate_open(entry_gate, false, true)
		var trig := room_node.get_node_or_null("RoomEntryTrigger") as Area3D
		if trig:
			trig.monitoring = false
		_current_north_gate = room_node.get_node_or_null("NorthGate") as StaticBody3D if start_stage < MAX_STAGES else null

func _broadcast_initial_counts() -> void:
	GlobalEvents.stage_info_updated.emit(current_stage, total_waves, total_enemies)
	GlobalEvents.enemy_count_updated.emit(enemies_killed, total_enemies)

func _on_intro_completed() -> void:
	if current_wave == 0 and not stage_finished:
		start_wave(1)

func start_wave(wave_num: int) -> void:
	current_wave = wave_num
	var stage_at_start := current_stage

	# Chamber 03 is the Final Sanctum Boss Fight
	if current_stage >= MAX_STAGES:
		_show_announcement(
			"✦ CHAMBER 03 — SANCTUM BOSS ✦\n[PAQUITO — THE HEAVENLY FIST ENTERS]",
			Color(1.0, 0.35, 0.22)
		)
		await get_tree().create_timer(0.7).timeout
		if stage_finished or current_stage != stage_at_start:
			return
		_spawn_boss(room_center + Vector3(0.0, 0.0, -7.0))
		return

	if wave_num == 1:
		_show_announcement(
			"✦ STAGE %02d — WAVE 1 / %d ✦\n[PURGE %d HOSTILES]" % [current_stage, total_waves, enemies_per_wave],
			Color(0.9, 0.75, 0.2)
		)
		await get_tree().create_timer(0.6).timeout
		if stage_finished or current_stage != stage_at_start:
			return
		var passive_hp := 120.0 + float(current_stage - 1) * 15.0
		var active_hp := 140.0 + float(current_stage - 1) * 15.0
		var attack_int := maxf(1.8, 3.2 - float(current_stage - 1) * 0.15)
		_spawn_enemy(room_center + Vector3(-5.5, 0, -3.0), false, passive_hp, attack_int)
		_spawn_enemy(room_center + Vector3(5.5, 0, -3.0), false, passive_hp, attack_int)
		_spawn_enemy(room_center + Vector3(-3.5, 0, 1.0), true, active_hp, attack_int)
		_spawn_enemy(room_center + Vector3(3.5, 0, 1.0), true, active_hp, attack_int)
	elif wave_num < total_waves:
		_show_announcement(
			"✦ STAGE %02d — WAVE %d / %d ✦\n[THE BLOOD PACK APPROACHES]" % [current_stage, wave_num, total_waves],
			Color(1.0, 0.45, 0.15)
		)
		await get_tree().create_timer(0.8).timeout
		if stage_finished or current_stage != stage_at_start:
			return
		var mid_hp := 140.0 + float(wave_num - 1) * 10.0 + float(current_stage - 1) * 15.0
		var mid_int := maxf(1.7, 2.7 - float(wave_num - 2) * 0.15 - float(current_stage - 1) * 0.1)
		if wave_num % 2 == 0:
			_spawn_enemy(room_center + Vector3(-7.0, 0, -6.0), true, mid_hp, mid_int)
			_spawn_enemy(room_center + Vector3(7.0, 0, -6.0), true, mid_hp, mid_int)
			_spawn_enemy(room_center + Vector3(-6.0, 0, 4.0), true, mid_hp, mid_int)
			_spawn_enemy(room_center + Vector3(6.0, 0, 4.0), true, mid_hp, mid_int)
		else:
			_spawn_enemy(room_center + Vector3(-8.0, 0, -4.0), true, mid_hp, mid_int)
			_spawn_enemy(room_center + Vector3(8.0, 0, -4.0), true, mid_hp, mid_int)
			_spawn_enemy(room_center + Vector3(-5.0, 0, -9.0), true, mid_hp, mid_int)
			_spawn_enemy(room_center + Vector3(5.0, 0, -9.0), true, mid_hp, mid_int)
	else:
		_show_announcement(
			"✦ FINAL WAVE %d / %d ✦\n[SACRAMENT ELITES INCOMING]" % [wave_num, total_waves],
			Color(0.9, 0.1, 0.2)
		)
		await get_tree().create_timer(0.8).timeout
		if stage_finished or current_stage != stage_at_start:
			return
		var elite_hp := 160.0 + float(current_stage - 1) * 20.0
		var elite_int := maxf(1.5, 2.2 - float(current_stage - 1) * 0.12)
		_spawn_enemy(room_center + Vector3(0.0, 0, -9.0), true, elite_hp, elite_int)
		_spawn_enemy(room_center + Vector3(-8.0, 0, -1.0), true, elite_hp, elite_int)
		_spawn_enemy(room_center + Vector3(8.0, 0, -1.0), true, elite_hp, elite_int)
		_spawn_enemy(room_center + Vector3(0.0, 0, 1.0), true, elite_hp, elite_int)

func _spawn_enemy(pos: Vector3, is_attacker: bool, hp: float, attack_int: float) -> void:
	if not enemy_scene:
		return

	# Spawn telegraph effect
	VFXManager.spawn_shockwave(pos, 2.2, Color(0.9, 0.15, 0.2, 0.8))

	var enemy = enemy_scene.instantiate() as Node3D
	get_parent().add_child(enemy)
	enemy.global_position = pos

	var final_hp := hp * (1.35 if GlobalEvents.challenge_mode else 1.0)
	if "is_attacker" in enemy:
		enemy.is_attacker = is_attacker
	if "max_health" in enemy:
		enemy.max_health = final_hp
		enemy.current_health = final_hp
	if "attack_interval" in enemy:
		enemy.attack_interval = attack_int

	active_enemies.append(enemy)

func _spawn_boss(pos: Vector3) -> void:
	if not boss_scene:
		return

	VFXManager.spawn_shockwave(pos, 4.8, Color(1.0, 0.18, 0.25))
	VFXManager.spawn_shockwave(pos, 3.2, Color(1.0, 0.75, 0.25))

	var boss = boss_scene.instantiate() as Node3D
	get_parent().add_child(boss)
	boss.global_position = pos
	if GlobalEvents.challenge_mode and "max_health" in boss:
		boss.max_health = boss.max_health * 1.35
		boss.current_health = boss.max_health
		if boss.has_method("_update_ui"):
			boss._update_ui()
	active_enemies.append(boss)

func _on_enemy_killed(enemy: Node3D) -> void:
	if active_enemies.has(enemy):
		active_enemies.erase(enemy)

	if stage_finished:
		return

	enemies_killed += 1
	GlobalEvents.enemy_count_updated.emit(enemies_killed, total_enemies)

	# Check for stage completion or next wave
	if enemies_killed >= total_enemies:
		_complete_stage()
	elif enemies_killed >= current_wave * enemies_per_wave and current_wave < total_waves:
		var next_w := current_wave + 1
		var stage_at_trigger := current_stage
		await get_tree().create_timer(1.2).timeout
		if not stage_finished and current_stage == stage_at_trigger and current_wave < next_w:
			start_wave(next_w)

func _complete_stage() -> void:
	stage_finished = true
	var player = get_tree().get_first_node_in_group("player")
	var deaths: int = 0
	if player and "death_count" in player:
		deaths = player.death_count

	# Play end-of-stage victory cutscene before showing criteria card
	GlobalEvents.stage_victory_cutscene_started.emit()
	await get_tree().create_timer(3.15).timeout

	# Criteria Evaluation:
	# 1. Clear all enemies on that stage
	# 2. Character didn't die more than 1 time (deaths <= 1)
	# 3. Character didn't die more than 2 times (deaths <= 2)
	var crit1: bool = (enemies_killed >= total_enemies)
	var crit2: bool = (deaths <= 1)
	var crit3: bool = (deaths <= 2)

	var stars: int = int(crit1) + int(crit2) + int(crit3)
	GlobalEvents.stage_cleared[current_stage] = true
	var prev_best: int = int(GlobalEvents.stage_best_stars.get(current_stage, 0))
	GlobalEvents.stage_best_stars[current_stage] = maxi(prev_best, stars)

	GlobalEvents.stage_completed.emit(crit1, crit2, crit3, deaths)

func _on_next_stage_continue_requested() -> void:
	if current_stage >= MAX_STAGES:
		return
	var next_stage := current_stage + 1
	var next_waves := 1 if next_stage >= MAX_STAGES else base_waves + (next_stage - 1)
	_ensure_room_built(next_stage)
	_set_gate_open(_current_north_gate, true, false)
	GlobalEvents.next_stage_gate_opened.emit(next_stage, next_waves)
	var gate_msg := (
		"✦ SANCTUM GATE UNLOCKED ✦\n[WALK NORTH INTO CHAMBER %02d — BOSS FIGHT]" % next_stage
		if next_stage >= MAX_STAGES
		else "✦ NORTH GATE UNLOCKED ✦\n[WALK NORTH INTO CHAMBER %02d — %d WAVES]" % [next_stage, next_waves]
	)
	_show_announcement(gate_msg, Color(0.2, 0.95, 0.95))

func _set_gate_open(gate: StaticBody3D, open: bool, instant: bool = false) -> void:
	if not gate or not is_instance_valid(gate):
		return
	var col := gate.get_node_or_null("CollisionShape3D") as CollisionShape3D
	var mesh := gate.get_node_or_null("MeshInstance3D") as MeshInstance3D
	if col:
		col.set_deferred("disabled", open)
	if mesh:
		if open:
			if instant:
				mesh.visible = false
			else:
				VFXManager.spawn_shockwave(gate.global_position - Vector3(0.0, 1.5, 0.0), 4.0, Color(0.2, 0.95, 0.95))
				var tw = gate.create_tween().set_parallel(true)
				tw.tween_property(mesh, "position:y", -3.8, 0.55).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN)
				tw.tween_property(mesh, "transparency", 1.0, 0.45)
				tw.chain().tween_callback(func():
					if is_instance_valid(mesh):
						mesh.visible = false
				)
		else:
			mesh.visible = true
			mesh.position.y = -0.4
			mesh.transparency = 0.0
			if not instant:
				VFXManager.spawn_shockwave(gate.global_position - Vector3(0.0, 1.5, 0.0), 4.2, Color(0.95, 0.15, 0.2))

func _ensure_room_built(stage_num: int) -> void:
	if stage_num > MAX_STAGES or _built_rooms.has(stage_num):
		return
	_built_rooms[stage_num] = true

	var parent_node := get_parent()
	if not parent_node:
		return

	var rz: float = -float(stage_num - 1) * ROOM_STRIDE
	var corr_z: float = rz + 22.0

	var room_root := Node3D.new()
	room_root.name = "Room_%02d" % stage_num
	parent_node.add_child(room_root)

	# Shared materials for generated chamber
	var floor_mat := ShaderMaterial.new()
	floor_mat.shader = FLOOR_SHADER

	var wall_mat := StandardMaterial3D.new()
	wall_mat.albedo_color = Color(0.11, 0.12, 0.16, 1.0)
	wall_mat.metallic = 0.45
	wall_mat.roughness = 0.6

	var pillar_mat := StandardMaterial3D.new()
	pillar_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	pillar_mat.albedo_color = Color(0.22, 0.24, 0.3, 1.0)
	pillar_mat.roughness = 0.7

	var accent_colors := [
		Color(0.2, 0.85, 0.95, 1.0),
		Color(0.95, 0.65, 0.2, 1.0),
		Color(0.75, 0.3, 1.0, 1.0),
		Color(1.0, 0.25, 0.2, 1.0),
	]
	var accent: Color = accent_colors[(stage_num - 2) % accent_colors.size()]

	var glow_mat := StandardMaterial3D.new()
	glow_mat.albedo_color = accent
	glow_mat.emission_enabled = true
	glow_mat.emission = accent
	glow_mat.emission_energy_multiplier = 2.4

	var crate_mat := StandardMaterial3D.new()
	crate_mat.albedo_color = Color(0.18, 0.19, 0.22, 1.0)
	crate_mat.metallic = 0.3
	crate_mat.roughness = 0.75

	# Corridor floor (8x1x8) & corridor side walls
	_add_static_box(room_root, "CorridorFloor", Vector3(0.0, -0.5, corr_z), Vector3(8.0, 1.0, 8.0), Vector3(8.0, 1.0, 8.0), floor_mat, 0.0, 3)
	_add_static_box(room_root, "CorridorWall_West", Vector3(-4.5, 2.0, corr_z), Vector3(1.0, 4.0, 8.0), Vector3(1.0, 3.2, 8.0), wall_mat, -0.4)
	_add_static_box(room_root, "CorridorWall_East", Vector3(4.5, 2.0, corr_z), Vector3(1.0, 4.0, 8.0), Vector3(1.0, 3.2, 8.0), wall_mat, -0.4)

	var corr_light := OmniLight3D.new()
	corr_light.name = "CorridorLight"
	corr_light.position = Vector3(0.0, 3.2, corr_z)
	corr_light.light_color = Color(0.35, 0.9, 1.0)
	corr_light.light_energy = 1.6
	corr_light.omni_range = 10.0
	room_root.add_child(corr_light)

	# Room main floor (36x1x36)
	_add_static_box(room_root, "Floor", Vector3(0.0, -0.5, rz), Vector3(36.0, 1.0, 36.0), Vector3(36.0, 1.0, 36.0), floor_mat, 0.0, 3)

	# Perimeter walls (South split around 8m doorway; North split for Chamber 2, sealed Sanctum wall for Chamber 3 Boss room)
	var is_boss_room := (stage_num >= MAX_STAGES)
	_add_static_box(room_root, "Wall_South_West", Vector3(-11.0, 2.0, rz + 18.0), Vector3(14.0, 4.0, 1.0), Vector3(14.0, 3.2, 1.0), wall_mat, -0.4)
	_add_static_box(room_root, "Wall_South_East", Vector3(11.0, 2.0, rz + 18.0), Vector3(14.0, 4.0, 1.0), Vector3(14.0, 3.2, 1.0), wall_mat, -0.4)
	_add_static_box(room_root, "Wall_West", Vector3(-18.0, 2.0, rz), Vector3(1.0, 4.0, 36.0), Vector3(1.0, 3.2, 36.0), wall_mat, -0.4)
	_add_static_box(room_root, "Wall_East", Vector3(18.0, 2.0, rz), Vector3(1.0, 4.0, 36.0), Vector3(1.0, 3.2, 36.0), wall_mat, -0.4)

	var north_gate: StaticBody3D = null
	if is_boss_room:
		_add_static_box(room_root, "Wall_North_Sanctum", Vector3(0.0, 2.0, rz - 18.0), Vector3(36.0, 4.0, 1.0), Vector3(36.0, 3.2, 1.0), wall_mat, -0.4)
	else:
		_add_static_box(room_root, "Wall_North_West", Vector3(-11.0, 2.0, rz - 18.0), Vector3(14.0, 4.0, 1.0), Vector3(14.0, 3.2, 1.0), wall_mat, -0.4)
		_add_static_box(room_root, "Wall_North_East", Vector3(11.0, 2.0, rz - 18.0), Vector3(14.0, 4.0, 1.0), Vector3(14.0, 3.2, 1.0), wall_mat, -0.4)
		north_gate = _create_gate(room_root, "NorthGate", Vector3(0.0, 2.0, rz - 18.0), Color(0.95, 0.15, 0.2, 0.45))
		_set_gate_open(north_gate, false, true)

	# South entry gate (starts OPEN so player walks in freely, seals behind player on trigger)
	var entry_gate := _create_gate(room_root, "EntrySealGate", Vector3(0.0, 2.0, rz + 18.0), Color(0.95, 0.15, 0.2, 0.45))
	_set_gate_open(entry_gate, true, true)

	# 4 Interior pillars (pushed slightly wider in Chamber 3 Boss room for clear arena center)
	var p_dist: float = 10.5 if is_boss_room else 8.0
	var pillar_offsets := [
		Vector3(-p_dist, 2.0, -p_dist),
		Vector3(p_dist, 2.0, -p_dist),
		Vector3(-p_dist, 2.0, p_dist),
		Vector3(p_dist, 2.0, p_dist),
	]
	for idx in range(pillar_offsets.size()):
		var p_body := StaticBody3D.new()
		p_body.name = "Pillar%d" % (idx + 1)
		p_body.position = Vector3(0.0, 0.0, rz) + pillar_offsets[idx]

		var p_col := CollisionShape3D.new()
		var p_shape := CylinderShape3D.new()
		p_shape.height = 4.0
		p_shape.radius = 0.8
		p_col.shape = p_shape
		p_body.add_child(p_col)

		var p_mesh_inst := MeshInstance3D.new()
		var p_mesh := BoxMesh.new()
		p_mesh.size = Vector3(1.4, 4.0, 1.4)
		p_mesh.material = pillar_mat
		p_mesh_inst.mesh = p_mesh
		p_body.add_child(p_mesh_inst)

		var cap_inst := MeshInstance3D.new()
		cap_inst.position = Vector3(0.0, 1.9, 0.0)
		var cap_mesh := BoxMesh.new()
		cap_mesh.size = Vector3(1.5, 0.22, 1.5)
		cap_mesh.material = glow_mat
		cap_inst.mesh = cap_mesh
		p_body.add_child(cap_inst)

		var p_light := OmniLight3D.new()
		p_light.position = Vector3(0.0, 2.2, 0.0)
		p_light.light_color = accent
		p_light.light_energy = 1.25
		p_light.omni_range = 8.5
		p_body.add_child(p_light)

		room_root.add_child(p_body)

	# Corner crates
	var crate_offsets := [
		Vector3(-12.8, 0.6, -12.5),
		Vector3(12.8, 0.6, -12.5),
		Vector3(-13.0, 0.6, 11.5),
		Vector3(13.0, 0.6, 11.5),
	]
	for idx in range(crate_offsets.size()):
		_add_static_box(
			room_root,
			"Crate%d" % (idx + 1),
			Vector3(0.0, 0.0, rz) + crate_offsets[idx],
			Vector3(1.8, 1.2, 1.8),
			Vector3(1.8, 1.2, 1.8),
			crate_mat,
			0.0
		)

	# Center overhead light
	var torch := OmniLight3D.new()
	torch.name = "ChamberLight"
	torch.position = Vector3(0.0, 3.2, rz)
	torch.light_color = accent.lerp(Color(0.9, 0.92, 1.0), 0.35)
	torch.light_energy = 1.6
	torch.omni_range = 18.0
	room_root.add_child(torch)

	# Room entry trigger just inside the new chamber (~2.5m to 8.5m past EntrySealGate)
	var trigger := Area3D.new()
	trigger.name = "RoomEntryTrigger"
	trigger.position = Vector3(0.0, 1.5, rz + 12.5)
	trigger.collision_layer = 0
	trigger.collision_mask = 2

	var trig_col := CollisionShape3D.new()
	var trig_shape := BoxShape3D.new()
	trig_shape.size = Vector3(32.0, 3.0, 6.0)
	trig_col.shape = trig_shape
	trigger.add_child(trig_col)
	room_root.add_child(trigger)

	trigger.body_entered.connect(_on_room_entered.bind(stage_num, entry_gate, north_gate, trigger))

func _add_static_box(
	parent: Node3D,
	node_name: String,
	pos: Vector3,
	col_size: Vector3,
	mesh_size: Vector3,
	mat: Material,
	mesh_y_offset: float = 0.0,
	col_mask: int = 1
) -> StaticBody3D:
	var body := StaticBody3D.new()
	body.name = node_name
	body.position = pos
	body.collision_mask = col_mask

	var col := CollisionShape3D.new()
	col.name = "CollisionShape3D"
	var shape := BoxShape3D.new()
	shape.size = col_size
	col.shape = shape
	body.add_child(col)

	var mesh_inst := MeshInstance3D.new()
	mesh_inst.name = "MeshInstance3D"
	mesh_inst.position = Vector3(0.0, mesh_y_offset, 0.0)
	var box := BoxMesh.new()
	box.size = mesh_size
	box.material = mat
	mesh_inst.mesh = box
	body.add_child(mesh_inst)

	parent.add_child(body)
	return body

func _create_gate(parent: Node3D, node_name: String, pos: Vector3, barrier_color: Color) -> StaticBody3D:
	var gate_mat := StandardMaterial3D.new()
	gate_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	gate_mat.albedo_color = barrier_color
	gate_mat.emission_enabled = true
	gate_mat.emission = Color(barrier_color.r, barrier_color.g, barrier_color.b, 1.0)
	gate_mat.emission_energy_multiplier = 2.4
	return _add_static_box(parent, node_name, pos, Vector3(8.0, 4.0, 1.0), Vector3(8.0, 3.2, 0.35), gate_mat, -0.4)

func _on_room_entered(
	body: Node3D,
	stage_num: int,
	entry_gate: StaticBody3D,
	north_gate: StaticBody3D,
	trigger: Area3D
) -> void:
	if not body.is_in_group("player"):
		return
	if stage_num != current_stage + 1:
		return

	trigger.set_deferred("monitoring", false)
	_set_gate_open(entry_gate, false, false)

	current_stage = stage_num
	if current_stage >= MAX_STAGES:
		total_waves = 1
		total_enemies = 1
	else:
		total_waves = base_waves + (current_stage - 1)
		total_enemies = total_waves * enemies_per_wave
	enemies_killed = 0
	current_wave = 0
	stage_finished = false
	room_center = Vector3(0.0, 0.0, -float(current_stage - 1) * ROOM_STRIDE)
	_current_north_gate = north_gate

	if current_stage < MAX_STAGES:
		call_deferred("_ensure_room_built", current_stage + 1)

	if body.has_method("prepare_for_next_stage"):
		body.prepare_for_next_stage(room_center + Vector3(0.0, 0.0, 8.0))

	GlobalEvents.stage_info_updated.emit(current_stage, total_waves, total_enemies)
	GlobalEvents.enemy_count_updated.emit(0, total_enemies)

	var cam := get_viewport().get_camera_3d()
	if cam and cam.has_method("start_stage_intro"):
		cam.start_stage_intro(cam.intro_duration)
	else:
		start_wave(1)

func _show_announcement(text: String, col: Color) -> void:
	var hud = get_tree().get_first_node_in_group("hud")
	if hud and hud.has_method("_show_announcement"):
		hud._show_announcement(text, col)

func restart_stage() -> void:
	# Remove any existing active enemies
	for enemy in active_enemies:
		if is_instance_valid(enemy):
			enemy.queue_free()
	active_enemies.clear()

	# Remove any remaining in enemies group
	for enemy in get_tree().get_nodes_in_group("enemies"):
		if is_instance_valid(enemy):
			enemy.queue_free()

	enemies_killed = 0
	current_wave = 0
	stage_finished = false
	GlobalEvents.stage_info_updated.emit(current_stage, total_waves, total_enemies)
	GlobalEvents.enemy_count_updated.emit(0, total_enemies)
