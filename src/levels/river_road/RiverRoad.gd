extends Node3D

enum MissionStage {
	BREACH,
	HOUSE_LOCKDOWN,
	COLONNADE,
	TRIAGE,
	SPOTTERS,
	ADRIENNE_STAND,
	CAMILLE_WING,
	LETHE_CUTTER,
	FLOODGATE,
	SEINE,
	COMPLETE,
}

@export_range(20, 100, 1) var mission_soldier_budget: int = 20

const SOLDIER_SCENE := preload("res://src/entities/enemies/TrainingDummy.tscn")
const Layout := preload("res://src/levels/river_road/RiverRoadLayout.gd")
const TITLE_SCENE := "res://src/ui/MainMenu.tscn"
const MAX_ACTIVE_SOLDIERS := 6
const STAGE_WEIGHTS := [2, 1, 2, 1, 3, 3, 1, 1, 3, 3]
const SPAWN_LANE_RATIOS := [-0.78, 0.78, -0.42, 0.42, -0.12, 0.12]
const STAGE_SPAWN_Z := [-2.0, -22.0, -43.0, -61.0, -78.0, -96.0, -115.0, -134.0, -152.0, -172.0]

var _stage: int = MissionStage.BREACH
var _power := 1.0
var _field_dose := true
var _stage_budgets: Array[int] = []
var _remaining_by_stage: Array[int] = []
var _entered_stages: Array[bool] = []
var _reinforcement_queue: Array[int] = []
var _active_soldiers: Array[TrainingDummy] = []
var _mission_spawned_total := 0
var _gallery_shutters := [false, false]
var _wing_locks := [false, false]
var _triage_decided := false
var _relay_disabled := false
var _hold_started := false
var _hold_remaining := 0.0
var _hold_update_timer := 0.0
var _capture_started := false
var _floodgate_open := false
var _artillery_timer := 0.0
var _artillery_warned := false
var _artillery_strike_index := 0
var _dispatch_timer: Tween

@onready var _player: Player = $Antoine
@onready var _layout: Layout = $Layout
@onready var _camera: IsoCamera3D = $EscapeCamera
@onready var _dispatch: Label = %DispatchText
@onready var _field_action: Label = %FieldAction
@onready var _location: Label = %Location
@onready var _objective: Label = %Objective
@onready var _vitals: Label = %Vitals
@onready var _helion: Label = %Helion

func _ready() -> void:
	GlobalEvents.enemy_killed.connect(_on_enemy_killed)
	GlobalEvents.player_health_changed.connect(_update_health)
	GlobalEvents.player_stim_changed.connect(_update_helion)
	GlobalEvents.stage_failed.connect(_on_defeat)
	%Retry.pressed.connect(func(): get_tree().reload_current_scene())
	%ReturnToTitle.pressed.connect(func(): get_tree().change_scene_to_file(TITLE_SCENE))

	_player.max_allowed_deaths = 1
	_set_power(1.0)
	_player.input_enabled = true
	if _layout.is_using_designer_layout():
		_player.global_position = _layout.get_player_spawn_position()
	_build_stage_budgets()
	for stage_id in range(10):
		_remaining_by_stage.append(0)
		_entered_stages.append(false)
	_start_stage(MissionStage.BREACH)
	_update_health(_player.current_health, _player.max_health)
	_show_dispatch("Royal dispatch: Bonalato has crossed into Île-de-France. Palace guard, report.")

func _physics_process(delta: float) -> void:
	if _stage == MissionStage.COMPLETE or _player.is_dead or _player.is_defeated:
		return
	if not _player.input_enabled:
		_update_field_action()
		return

	_prune_trailing_soldiers()
	_process_artillery(delta)
	var depth := _player.global_position.z
	match _stage:
		MissionStage.COLONNADE:
			if depth < -54.0 and _remaining_by_stage[MissionStage.COLONNADE] == 0:
				_start_stage(MissionStage.TRIAGE)
		MissionStage.TRIAGE:
			if depth < -70.0 and _remaining_by_stage[MissionStage.TRIAGE] == 0:
				if not _triage_decided:
					_triage_decided = true
					_show_dispatch("Antoine keeps the field dose and presses on.")
				_start_stage(MissionStage.SPOTTERS)
		MissionStage.ADRIENNE_STAND:
			_update_adrienne_stand(delta, depth)
		MissionStage.CAMILLE_WING:
			if _wing_locks[0] and _wing_locks[1] and depth < -130.0:
				_begin_capture()
		MissionStage.LETHE_CUTTER:
			if depth < -139.0 and _remaining_by_stage[MissionStage.LETHE_CUTTER] == 0:
				_layout.open_lethe_gate()
				_start_stage(MissionStage.FLOODGATE)
		MissionStage.FLOODGATE:
			if _floodgate_open and depth < -162.0:
				_start_stage(MissionStage.SEINE)
		MissionStage.SEINE:
			if depth < -182.0 and absf(_player.global_position.x) < 2.2 and _remaining_by_stage[MissionStage.SEINE] == 0:
				_finish_escape()
	_update_field_action()

func _unhandled_key_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel") and not event.is_echo():
		get_viewport().set_input_as_handled()
		get_tree().change_scene_to_file(TITLE_SCENE)
		return
	if not event is InputEventKey or event.physical_keycode != KEY_E or not event.pressed or event.echo:
		return
	if not _player.input_enabled:
		return
	if _try_interact():
		get_viewport().set_input_as_handled()

func _try_interact() -> bool:
	if _near_retainer():
		if not _field_dose:
			return true
		_field_dose = false
		_triage_decided = true
		_show_dispatch("Retainer: I can breathe. Go. Her Highness was headed for the service wing.")
		return true

	if _stage == MissionStage.HOUSE_LOCKDOWN:
		var shutters := _layout.get_gallery_shutters()
		for shutter_id in range(mini(2, shutters.size())):
			if not _gallery_shutters[shutter_id] and _near_position(shutters[shutter_id], 2.5):
				_gallery_shutters[shutter_id] = true
				_show_dispatch("Manual shutter %d released." % (shutter_id + 1))
				_try_open_gallery_gate()
				return true

	if _stage == MissionStage.SPOTTERS and not _relay_disabled and _near_position(_layout.get_relay_position(), 2.8):
		if _remaining_by_stage[MissionStage.SPOTTERS] > 0:
			_show_dispatch("Bonalato guards still control the targeting relay.")
		else:
			_relay_disabled = true
			_layout.disable_targeting_relay()
			_layout.open_spotter_gate()
			_show_dispatch("Targeting relay offline. Adrienne: I’m holding at the blast doors.")
			_start_stage(MissionStage.ADRIENNE_STAND)
		return true

	if _stage == MissionStage.CAMILLE_WING:
		var locks := _layout.get_wing_locks()
		for lock_id in range(mini(2, locks.size())):
			if not _wing_locks[lock_id] and _near_position(locks[lock_id], 2.5):
				_wing_locks[lock_id] = true
				_show_dispatch("Royal security lock %d released." % (lock_id + 1))
				_try_open_wing_gate()
				return true

	if _stage == MissionStage.FLOODGATE and not _floodgate_open and _near_position(_layout.get_floodgate_wheel_position(), 2.8):
		if _remaining_by_stage[MissionStage.FLOODGATE] > 0:
			_show_dispatch("Clear the lower passage before turning the wheel.")
			return true
		_floodgate_open = true
		_layout.open_floodgate()
		_set_power(0.58)
		_show_dispatch("Floodgate raised. The Seine is just ahead.")
		_set_objective("Stage 09/10 • Lower passage", "Reach the river landing")
		return true

	if _field_dose and _player.current_health < _player.max_health:
		_field_dose = false
		_player.current_health = minf(_player.max_health, _player.current_health + 30.0)
		GlobalEvents.player_health_changed.emit(_player.current_health, _player.max_health)
		return true
	return false

func _on_enemy_killed(enemy: Node3D) -> void:
	if not enemy is TrainingDummy:
		return
	var soldier := enemy as TrainingDummy
	if not _active_soldiers.has(soldier):
		return
	_active_soldiers.erase(soldier)
	var origin_stage := int(soldier.get_meta("mission_stage", -1))
	if origin_stage >= 0 and origin_stage < _remaining_by_stage.size():
		_remaining_by_stage[origin_stage] = maxi(0, _remaining_by_stage[origin_stage] - 1)
	_dispatch_reinforcements()
	if _stage == MissionStage.BREACH and _remaining_by_stage[MissionStage.BREACH] == 0:
		_layout.open_hall_gate()
		_show_dispatch("Adrienne: Antoine, the service doors. I’ll meet you at the shutters.")
		_start_stage(MissionStage.HOUSE_LOCKDOWN)
	elif _stage == MissionStage.SEINE and _remaining_by_stage[MissionStage.SEINE] == 0:
		_set_objective("Stage 10/10 • The Seine", "The patrol is down. Reach the end of the pier")
	elif _stage == MissionStage.HOUSE_LOCKDOWN:
		_try_open_gallery_gate()
	elif _stage == MissionStage.COLONNADE and _remaining_by_stage[MissionStage.COLONNADE] == 0:
		_layout.open_colonnade_gate()
	elif _stage == MissionStage.TRIAGE and _remaining_by_stage[MissionStage.TRIAGE] == 0:
		_layout.open_triage_gate()
	elif _stage == MissionStage.LETHE_CUTTER and _remaining_by_stage[MissionStage.LETHE_CUTTER] == 0:
		_layout.open_lethe_gate()
	elif _stage == MissionStage.CAMILLE_WING:
		_try_open_wing_gate()
	if _stage == MissionStage.ADRIENNE_STAND:
		_complete_adrienne_stand()

func _try_open_gallery_gate() -> void:
	if _stage != MissionStage.HOUSE_LOCKDOWN or not _gallery_shutters[0] or not _gallery_shutters[1]:
		return
	if _remaining_by_stage[MissionStage.HOUSE_LOCKDOWN] > 0:
		_show_dispatch("The gallery patrol is still in the way of the route.")
		return
	_layout.open_gallery_gate()
	_show_dispatch("Both shutters are clear. Adrienne: move through the colonnade!")
	_start_stage(MissionStage.COLONNADE)
	_artillery_timer = 0.0
	_artillery_warned = false

func _try_open_wing_gate() -> void:
	if _stage != MissionStage.CAMILLE_WING or _wing_locks[0] == false or _wing_locks[1] == false:
		return
	if _remaining_by_stage[MissionStage.CAMILLE_WING] > 0:
		_show_dispatch("Bonalato troops still hold the evacuation wing.")
		return
	_layout.open_wing_gate()
	_show_dispatch("Evacuation room open. Camille: Antoine, behind you!")

func _start_stage(stage_id: int) -> void:
	if stage_id < 0 or stage_id >= 10 or _entered_stages[stage_id]:
		return
	_entered_stages[stage_id] = true
	_stage = stage_id
	if stage_id == MissionStage.SEINE:
		for soldier in _active_soldiers.duplicate():
			if int(soldier.get_meta("mission_stage", -1)) != MissionStage.SEINE:
				_retire_soldier(soldier)
	_set_power(_power_for_stage(stage_id))
	var stage_info := _stage_info(stage_id)
	_set_objective("Stage %02d/10 • %s" % [stage_id + 1, stage_info[0]], stage_info[1])
	_remaining_by_stage[stage_id] = _stage_budgets[stage_id]
	for _i in range(_stage_budgets[stage_id]):
		_reinforcement_queue.append(stage_id)
	_dispatch_reinforcements()

func _stage_info(stage_id: int) -> Array[String]:
	match stage_id:
		MissionStage.BREACH:
			return ["Banquet hall", "Defeat the breach squad and open the service gate"]
		MissionStage.HOUSE_LOCKDOWN:
			return ["Gallery", "Clear the patrol and release both manual shutters [E]"]
		MissionStage.COLONNADE:
			return ["West colonnade", "Break the squad, cross the artillery lane, reach triage"]
		MissionStage.TRIAGE:
			return ["Breach site", "Choose whether to stabilize the retainer, clear the breach patrol, continue"]
		MissionStage.SPOTTERS:
			return ["Courtyard", "Clear the relay guards, disable the targeting relay [E]"]
		MissionStage.ADRIENNE_STAND:
			return ["Blast doors", "Hold the line until Adrienne seals the route"]
		MissionStage.CAMILLE_WING:
			return ["Royal wing", "Clear the wing and release both security locks [E]"]
		MissionStage.LETHE_CUTTER:
			return ["Capture room", "Defeat the pursuer and escape through the lower breach"]
		MissionStage.FLOODGATE:
			return ["Lower passage", "Clear the passage and raise the floodgate wheel [E]"]
		MissionStage.SEINE:
			return ["The Seine", "Clear the landing squad and reach the water"]
	return ["Saint-Germain", "Reach the Seine"]

func _power_for_stage(stage_id: int) -> float:
	var powers := [1.0, 0.96, 0.92, 0.88, 0.84, 0.80, 0.74, 0.68, 0.68, 0.50]
	return powers[stage_id]

func _build_stage_budgets() -> void:
	_stage_budgets.clear()
	var total := clampi(mission_soldier_budget, 20, 100)
	var assigned := 0
	for weight in STAGE_WEIGHTS:
		var count := floori(float(total * weight) / 20.0)
		_stage_budgets.append(count)
		assigned += count
	var stage_cursor := 0
	while assigned < total:
		_stage_budgets[stage_cursor] += 1
		assigned += 1
		stage_cursor = (stage_cursor + 1) % _stage_budgets.size()

func _dispatch_reinforcements() -> void:
	while _active_soldiers.size() < MAX_ACTIVE_SOLDIERS and not _reinforcement_queue.is_empty() and _stage != MissionStage.COMPLETE:
		var origin_stage: int = _reinforcement_queue.pop_back()
		var role := TrainingDummy.SoldierRole.LINE_TROOPER
		if _mission_spawned_total % 2 == 1:
			role = TrainingDummy.SoldierRole.BREACH_STALKER
		var lane_id := _mission_spawned_total % SPAWN_LANE_RATIOS.size()
		var row_id := floori(float(_mission_spawned_total) / float(SPAWN_LANE_RATIOS.size())) % 3
		var spawn_z := minf(_player.global_position.z - 7.0, _layout.get_stage_spawn_z(origin_stage, STAGE_SPAWN_Z[origin_stage]))
		var spawn_at := Vector3(
			_spawn_half_width() * SPAWN_LANE_RATIOS[lane_id],
			0.0,
			spawn_z - float(row_id) * 2.3
		)
		var soldier := _spawn_soldier(spawn_at, role, origin_stage)
		_active_soldiers.append(soldier)
		_mission_spawned_total += 1
	_update_health(_player.current_health, _player.max_health)

func _spawn_half_width() -> float:
	match _stage:
		MissionStage.BREACH:
			return 5.8
		MissionStage.HOUSE_LOCKDOWN:
			return 9.0
		MissionStage.LETHE_CUTTER, MissionStage.FLOODGATE:
			return 5.3
		MissionStage.SEINE:
			return 12.0
	return 10.5

func _spawn_soldier(at: Vector3, role: int, origin_stage: int) -> TrainingDummy:
	var soldier := SOLDIER_SCENE.instantiate() as TrainingDummy
	soldier.position = at
	soldier.set_meta("mission_stage", origin_stage)
	if role == TrainingDummy.SoldierRole.LINE_TROOPER:
		soldier.name = "BonalatoLineTrooper"
		soldier.max_health = 145.0
		soldier.max_posture = 88.0
		soldier.movement_speed = 2.0
		soldier.attack_range = 3.6
		soldier.attack_interval = 3.5
		soldier.attack_windup = 0.95
		soldier.attack_damage = 24.0
		soldier.attack_stagger_damage = 21.0
		soldier.attack_knockback = 6.5
		soldier.visual_tint = Color(0.22, 0.32, 0.43)
		soldier.visual_scale = Vector3(1.16, 1.14, 1.16)
	else:
		soldier.name = "BonalatoBreachStalker"
		soldier.max_health = 78.0
		soldier.max_posture = 46.0
		soldier.movement_speed = 4.2
		soldier.attack_range = 2.8
		soldier.attack_interval = 2.45
		soldier.attack_windup = 0.58
		soldier.attack_damage = 16.0
		soldier.attack_stagger_damage = 12.0
		soldier.attack_knockback = 4.5
		soldier.visual_tint = Color(0.63, 0.22, 0.13)
		soldier.visual_scale = Vector3(0.88, 0.88, 0.88)
	add_child(soldier)
	return soldier

func _prune_trailing_soldiers() -> void:
	if _stage == MissionStage.BREACH or _stage == MissionStage.SEINE:
		return
	var retired := false
	for soldier in _active_soldiers.duplicate():
		if not is_instance_valid(soldier):
			_active_soldiers.erase(soldier)
			continue
		if soldier.global_position.z > _player.global_position.z + 26.0:
			_retire_soldier(soldier)
			retired = true
	if retired:
		_dispatch_reinforcements()
		match _stage:
			MissionStage.HOUSE_LOCKDOWN:
				_try_open_gallery_gate()
			MissionStage.COLONNADE:
				if _remaining_by_stage[MissionStage.COLONNADE] == 0:
					_layout.open_colonnade_gate()
			MissionStage.TRIAGE:
				if _remaining_by_stage[MissionStage.TRIAGE] == 0:
					_layout.open_triage_gate()
			MissionStage.ADRIENNE_STAND:
				_complete_adrienne_stand()
			MissionStage.CAMILLE_WING:
				_try_open_wing_gate()
			MissionStage.LETHE_CUTTER:
				if _remaining_by_stage[MissionStage.LETHE_CUTTER] == 0:
					_layout.open_lethe_gate()

func _retire_soldier(soldier: TrainingDummy) -> void:
	if not _active_soldiers.has(soldier):
		return
	_active_soldiers.erase(soldier)
	var origin_stage := int(soldier.get_meta("mission_stage", -1))
	if origin_stage >= 0 and origin_stage < _remaining_by_stage.size():
		_remaining_by_stage[origin_stage] = maxi(0, _remaining_by_stage[origin_stage] - 1)
	soldier.queue_free()

func _update_adrienne_stand(delta: float, depth: float) -> void:
	if not _hold_started and depth < -92.0:
		_hold_started = true
		_hold_remaining = 18.0
		_hold_update_timer = 0.0
		_show_dispatch("Adrienne: Take cover. I need time to seal the blast doors.")
	if not _hold_started:
		return
	_hold_remaining = maxf(0.0, _hold_remaining - delta)
	_hold_update_timer -= delta
	if _hold_update_timer <= 0.0 and _hold_remaining > 0.0:
		_hold_update_timer = 1.0
		_set_objective("Stage 06/10 • Blast doors", "Hold the line for %d seconds" % ceili(_hold_remaining))
	elif _hold_remaining <= 0.0 and _remaining_by_stage[MissionStage.ADRIENNE_STAND] > 0:
		_set_objective("Stage 06/10 • Blast doors", "Drive back the assault group (%d remain)" % _remaining_by_stage[MissionStage.ADRIENNE_STAND])
	_complete_adrienne_stand()

func _complete_adrienne_stand() -> void:
	if _stage != MissionStage.ADRIENNE_STAND or not _hold_started:
		return
	if _hold_remaining > 0.0 or _remaining_by_stage[MissionStage.ADRIENNE_STAND] > 0:
		return
	_layout.open_adrienne_gate()
	_show_dispatch("Adrienne: Go! I’ve sealed the route. Find Camille!")
	_start_stage(MissionStage.CAMILLE_WING)

func _process_artillery(delta: float) -> void:
	if _stage != MissionStage.COLONNADE:
		return
	_artillery_timer += delta
	if _artillery_timer >= 2.1:
		_artillery_timer = 0.0
		_artillery_warned = false
		_fire_artillery_strike()
	elif _artillery_timer >= 1.0 and not _artillery_warned:
		_artillery_warned = true
		_show_dispatch("Bonalato artillery is ranging the marked lane. Keep moving.", 2.2)

func _fire_artillery_strike() -> void:
	var strikes := _layout.get_artillery_strikes()
	var impact: Vector3 = strikes[_artillery_strike_index % strikes.size()]
	_artillery_strike_index += 1
	_camera.add_trauma(0.38)
	if Vector2(_player.global_position.x - impact.x, _player.global_position.z - impact.z).length() < 3.0:
		_player.take_damage(18.0, 0.0, 5.0, impact)
		_show_dispatch("A shell catches the colonnade beside you!")
	else:
		_show_dispatch("A shell tears through the colonnade. The lane is still live.", 2.0)

func _begin_capture() -> void:
	if _capture_started:
		return
	_capture_started = true
	_player.input_enabled = false
	_player.is_invulnerable = true
	_player.velocity = Vector3.ZERO
	_player.set_physics_process(false)
	_player.set_process(false)
	_set_objective("Stage 08/10 • Capture room", "The Lethe-Cutter is purging Antoine’s augments")
	_show_dispatch("Camille: Antoine? The doors won’t open.", 0.0)
	await get_tree().create_timer(1.7).timeout
	_camera.add_trauma(0.45)
	_show_dispatch("Bonalato dispatch: Princess secured. Administer the Lethe-Cutter to the prince.", 0.0)
	await get_tree().create_timer(2.2).timeout
	_start_stage(MissionStage.LETHE_CUTTER)
	_player.set_physics_process(true)
	_player.set_process(true)
	_player.is_invulnerable = false
	_player.input_enabled = true
	_show_dispatch("Antoine: Camille! … My augments. I can barely feel them.")

func _set_power(fraction: float) -> void:
	_power = fraction
	_player.move_speed = lerpf(7.5, 11.5, _power)
	_player.dash_speed = lerpf(20.0, 32.0, _power)
	_player.melee_damage_multiplier = lerpf(1.0, 1.65, _power)
	_player.overclock_move_mult = lerpf(1.0, 1.40, _power)
	_player.overclock_attack_speed_mult = lerpf(1.0, 1.60, _power)
	_player.overclock_damage_mult = lerpf(1.0, 1.65, _power)
	_player.overclock_duration = lerpf(3.0, 8.0, _power)
	_player.overclock_timer = minf(_player.overclock_timer, _player.overclock_duration)
	_update_helion(_player.current_stim, _player.max_stim, _player.is_overclocked)

func _finish_escape() -> void:
	_stage = MissionStage.COMPLETE
	_player.input_enabled = false
	_player.is_invulnerable = true
	_player.velocity = Vector3.ZERO
	_player.set_physics_process(false)
	_player.set_process(false)
	_reinforcement_queue.clear()
	for soldier in _active_soldiers:
		if is_instance_valid(soldier):
			soldier.queue_free()
	_active_soldiers.clear()
	_set_objective("The Seine", "Escape complete")
	_show_dispatch("")
	_show_result("Antoine escaped into the Seine.\nHalf of his original power is permanently gone.")

func _on_defeat(_deaths: int) -> void:
	_show_dispatch("")
	_show_result("Antoine did not reach the Seine.")

func _show_result(message: String) -> void:
	_field_action.hide()
	%ResultText.text = message
	%Result.show()
	%Retry.grab_focus()

func _near_retainer() -> bool:
	return _stage == MissionStage.TRIAGE and _near_position(_layout.get_retainer_position(), 2.4)

func _near_position(target: Vector3, radius: float) -> bool:
	var player_flat := Vector2(_player.global_position.x, _player.global_position.z)
	var target_flat := Vector2(target.x, target.z)
	return player_flat.distance_to(target_flat) <= radius

func _update_field_action() -> void:
	if not _player.input_enabled:
		_field_action.text = ""
		return
	var prompt := ""
	if _near_retainer() and _field_dose:
		prompt = "[E] Stabilize wounded retainer"
	elif _stage == MissionStage.HOUSE_LOCKDOWN:
		var shutters := _layout.get_gallery_shutters()
		for shutter_id in range(mini(2, shutters.size())):
			if not _gallery_shutters[shutter_id] and _near_position(shutters[shutter_id], 2.5):
				prompt = "[E] Release manual shutter %d" % (shutter_id + 1)
				break
	elif _stage == MissionStage.SPOTTERS and not _relay_disabled and _near_position(_layout.get_relay_position(), 2.8):
		if _remaining_by_stage[MissionStage.SPOTTERS] > 0:
			prompt = "Defeat relay guards (%d remain)" % _remaining_by_stage[MissionStage.SPOTTERS]
		else:
			prompt = "[E] Disable targeting relay"
	elif _stage == MissionStage.CAMILLE_WING:
		var locks := _layout.get_wing_locks()
		for lock_id in range(mini(2, locks.size())):
			if not _wing_locks[lock_id] and _near_position(locks[lock_id], 2.5):
				prompt = "[E] Release royal security lock %d" % (lock_id + 1)
				break
	elif _stage == MissionStage.FLOODGATE and not _floodgate_open and _near_position(_layout.get_floodgate_wheel_position(), 2.8):
		prompt = "[E] Raise floodgate"
	elif _field_dose and _player.current_health < _player.max_health:
		prompt = "[E] Use field dose"
	_field_action.text = prompt

func _update_health(current: float, maximum: float) -> void:
	_vitals.text = "Antoine %d/%d HP   •   Enemies %d/%d" % [
		ceili(current),
		roundi(maximum),
		_mission_spawned_total,
		clampi(mission_soldier_budget, 20, 100),
	]

func _update_helion(current: float, maximum: float, overclocked: bool) -> void:
	var status := "Stim %d%%" % roundi(current * 100.0 / maximum)
	if overclocked:
		status = "Overclock active"
	elif current >= maximum:
		status = "[Q] Overclock ready"
	_helion.text = "Royal output %d%%   ·   %s" % [roundi(_power * 100.0), status]

func _set_objective(location: String, objective: String) -> void:
	_location.text = location
	_objective.text = objective

func _show_dispatch(message: String, duration := 5.0) -> void:
	if _dispatch_timer and _dispatch_timer.is_valid():
		_dispatch_timer.kill()
	var panel := _dispatch.get_parent() as Control
	_dispatch.text = message
	panel.visible = not message.is_empty()
	if duration > 0.0 and not message.is_empty():
		_dispatch_timer = create_tween()
		_dispatch_timer.tween_interval(duration)
		_dispatch_timer.tween_callback(panel.hide)
