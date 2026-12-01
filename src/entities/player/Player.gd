class_name Player
extends CharacterBody3D

@export_group("Movement & Rotation")
@export var max_health: float = 100.0
@export var move_speed: float = 9.0
## Turning interpolation speed towards movement direction (mobile-friendly snappy rotation)
@export var rotation_speed: float = 18.0
## If true, character rotates based on WASD/movement direction. If false, rotates based on mouse.
@export var use_wasd_rotation: bool = true

@export_group("Unarmed Combat Stats")
@export var melee_damage_multiplier: float = 1.0
@export var dash_speed: float = 26.0
@export var dash_duration: float = 0.22
@export var dash_cooldown: float = 0.8
@export var parry_duration: float = 0.25
@export var parry_cooldown: float = 1.0

@export_group("Adrenaline Stim & Overclock")
@export var max_stim: float = 100.0
@export var starting_stim: float = 40.0
@export var stim_per_hit: float = 8.0
@export var stim_per_kill: float = 25.0
@export var stim_per_parry: float = 30.0
@export var stim_per_perfect_dodge: float = 20.0
@export var overclock_duration: float = 7.0
@export var overclock_move_mult: float = 1.35
@export var overclock_attack_speed_mult: float = 1.45
@export var overclock_damage_mult: float = 1.5
@export var overclock_dash_cd_mult: float = 0.45
@export var overclock_heal_on_activate: float = 15.0

# Stage & Lifecycle State
var current_health: float = 100.0
var death_count: int = 0
var max_allowed_deaths: int = 3
var is_dead: bool = false
var is_defeated: bool = false
var is_victory: bool = false
var input_enabled: bool = false
var spawn_position: Vector3 = Vector3.ZERO

# Movement & Facing
var look_target: Vector3 = Vector3.ZERO
var input_dir: Vector3 = Vector3.ZERO

# Combat State
var is_attacking: bool = false
var is_dashing: bool = false
var is_parrying: bool = false
var is_invulnerable: bool = false

var combo_index: int = 0
var combo_reset_timer: float = 0.0
var attack_timer: float = 0.0
var attack_queued: bool = false
var _attack_sequence_id: int = 0

var dash_timer: float = 0.0
var dash_cooldown_timer: float = 0.0
var dash_direction: Vector3 = Vector3.FORWARD
var perfect_dodge_window_timer: float = 0.0

var parry_timer: float = 0.0
var parry_cooldown_timer: float = 0.0

var current_stim: float = 0.0
var is_overclocked: bool = false
var overclock_timer: float = 0.0
var overclock_light: OmniLight3D = null

# Node References
@onready var model_holder: Node3D = $ModelHolder
@onready var melee_hitbox: Hitbox3D = $ModelHolder/MeleeHitbox3D
@onready var hurtbox: Hurtbox3D = $Hurtbox3D
@onready var strike_trail_anchor: Node3D = $ModelHolder/StrikeTrailAnchor
@onready var motion_trail = $ModelHolder/StrikeTrailAnchor/MotionTrail

var anim_player: AnimationPlayer = null
var current_anim_name: String = ""
var _last_knock_dir: Vector3 = Vector3(0.0, 0.0, 1.0)
var _ragdoll_sim: PhysicalBoneSimulator3D = null
var _turn_bank: float = 0.0
var _sprint_lean: float = 0.0
var _intro_tween: Tween = null
var _victory_pose_tween: Tween = null

func _ready() -> void:
	spawn_position = global_position
	current_health = max_health
	death_count = 0
	current_stim = clamp(starting_stim, 0.0, max_stim)
	GlobalEvents.player_health_changed.emit(current_health, max_health)
	GlobalEvents.player_stim_changed.emit(current_stim, max_stim, is_overclocked)
	
	if melee_hitbox:
		melee_hitbox.attacker = self
		melee_hitbox.deactivate()
	
	GlobalEvents.stage_intro_started.connect(_on_stage_intro_started)
	GlobalEvents.stage_intro_completed.connect(func(): if not is_defeated and not is_victory: input_enabled = true)
	GlobalEvents.stage_victory_cutscene_started.connect(play_victory_pose)
	GlobalEvents.next_stage_gate_opened.connect(func(_next_stage: int, _next_waves: int): exit_victory_to_explore())
	GlobalEvents.restart_stage_requested.connect(reset_player)
	GlobalEvents.hit_registered.connect(_on_global_hit_registered)
	GlobalEvents.enemy_killed.connect(_on_global_enemy_killed)
	
	_setup_overclock_light()
	
	# Find AnimationPlayer inside player 3D model instance
	anim_player = _find_animation_player(model_holder)
	if anim_player:
		for anim_name in ["idle", "run"]:
			if anim_player.has_animation(anim_name):
				var anim = anim_player.get_animation(anim_name)
				if anim:
					anim.loop_mode = Animation.LOOP_LINEAR
		_play_anim("idle", 0.0)

func _find_animation_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node
	for child in node.get_children():
		var found = _find_animation_player(child)
		if found:
			return found
	return null

func _find_skeleton(node: Node) -> Skeleton3D:
	if node is Skeleton3D:
		return node
	for child in node.get_children():
		var found = _find_skeleton(child)
		if found:
			return found
	return null

func _process(delta: float) -> void:
	if is_defeated or is_dead or is_victory:
		return
	_update_timers(delta)
	if input_enabled:
		_handle_combat_inputs()
	_update_locomotion_animation(delta)

func _physics_process(delta: float) -> void:
	if is_defeated or is_dead or is_victory:
		velocity = velocity.move_toward(Vector3.ZERO, 30.0 * delta)
		move_and_slide()
		return
	_handle_movement(delta)
	_update_rotation(delta)
	move_and_slide()

func _update_timers(delta: float) -> void:
	if dash_cooldown_timer > 0.0:
		var effective_dash_cd := dash_cooldown * (overclock_dash_cd_mult if is_overclocked else 1.0)
		dash_cooldown_timer = max(0.0, dash_cooldown_timer - delta)
		GlobalEvents.player_dash_cooldown_updated.emit(dash_cooldown_timer, effective_dash_cd)
	
	if perfect_dodge_window_timer > 0.0:
		perfect_dodge_window_timer = max(0.0, perfect_dodge_window_timer - delta)
		
	if combo_reset_timer > 0.0:
		combo_reset_timer -= delta
		if combo_reset_timer <= 0.0 and not is_attacking:
			combo_index = 0

	if parry_cooldown_timer > 0.0:
		parry_cooldown_timer = max(0.0, parry_cooldown_timer - delta)

	if is_overclocked:
		overclock_timer = max(0.0, overclock_timer - delta)
		current_stim = (overclock_timer / overclock_duration) * max_stim
		GlobalEvents.player_stim_changed.emit(current_stim, max_stim, true)
		if overclock_timer <= 0.0:
			_end_overclock()

func _on_stage_intro_started() -> void:
	input_enabled = false
	if is_defeated or is_victory:
		return
	_restore_skeleton_and_anim_state(true)

func _update_locomotion_animation(delta: float = 0.016) -> void:
	if is_attacking or is_dashing or is_parrying or is_defeated or is_dead or is_victory:
		return

	if not input_enabled:
		_play_anim("idle", 0.15, 1.0)
		if anim_player and current_anim_name == "idle":
			anim_player.speed_scale = 1.0
		_sprint_lean = lerpf(_sprint_lean, 0.0, clampf(12.0 * delta, 0.0, 1.0))
		_turn_bank = lerpf(_turn_bank, 0.0, clampf(12.0 * delta, 0.0, 1.0))
		model_holder.rotation.x = _sprint_lean
		model_holder.rotation.z = _turn_bank
		return

	var horizontal_speed: float = Vector2(velocity.x, velocity.z).length()
	var effective_max: float = maxf(1.0, move_speed * (overclock_move_mult if is_overclocked else 1.0))
	var speed_ratio: float = clampf(horizontal_speed / effective_max, 0.0, 1.45)

	var running_now: bool = (current_anim_name == "run")
	var should_run: bool = (horizontal_speed > 0.35 or input_dir.length() > 0.08) if not running_now else (horizontal_speed > 0.2 or input_dir.length() > 0.05)

	if should_run and horizontal_speed > 0.25:
		var run_speed_scale: float = clampf(0.75 + speed_ratio * 0.60, 0.75, 1.55)
		_play_anim("run", 0.14, 1.0)
		if anim_player and current_anim_name == "run":
			anim_player.speed_scale = run_speed_scale
		_sprint_lean = lerpf(_sprint_lean, -0.10 * minf(1.15, speed_ratio), clampf(12.0 * delta, 0.0, 1.0))
	else:
		_play_anim("idle", 0.18, 1.0)
		if anim_player and current_anim_name == "idle":
			anim_player.speed_scale = 1.0
		_sprint_lean = lerpf(_sprint_lean, 0.0, clampf(10.0 * delta, 0.0, 1.0))

	_turn_bank = lerpf(_turn_bank, 0.0, clampf(10.0 * delta, 0.0, 1.0))
	model_holder.rotation.x = _sprint_lean
	model_holder.rotation.z = _turn_bank

func _play_anim(anim_name: String, blend_time: float = 0.1, custom_speed: float = 1.0) -> void:
	if not anim_player or is_defeated:
		return
	if not anim_player.has_animation(anim_name):
		return
	if current_anim_name == anim_name and anim_player.is_playing():
		return
		
	current_anim_name = anim_name
	anim_player.speed_scale = 1.0
	anim_player.play(anim_name, blend_time, custom_speed)

func _animation_speed_for_window(
	anim_name: String,
	window_duration: float,
	speed_multiplier: float = 1.0
) -> float:
	if not anim_player or window_duration <= 0.0 or not anim_player.has_animation(anim_name):
		return speed_multiplier
	var animation: Animation = anim_player.get_animation(anim_name)
	if not animation or animation.length <= 0.0:
		return speed_multiplier
	return animation.length / window_duration * speed_multiplier

func _update_rotation(delta: float) -> void:
	if is_dashing or not input_enabled:
		return
	
	if use_wasd_rotation:
		if input_dir.length() > 0.05:
			if not is_attacking:
				var target_angle := atan2(-input_dir.x, -input_dir.z)
				var angle_diff := wrapf(target_angle - model_holder.rotation.y, -PI, PI)
				_turn_bank = clampf(lerpf(_turn_bank, -angle_diff * 0.24, clampf(14.0 * delta, 0.0, 1.0)), -0.15, 0.15)
				model_holder.rotation.y = lerp_angle(model_holder.rotation.y, target_angle, rotation_speed * delta)
				look_target = global_position + input_dir
	else:
		_update_mouse_aim()

func _update_mouse_aim() -> void:
	if is_dashing or not input_enabled:
		return
	
	var cam := get_viewport().get_camera_3d()
	if not cam:
		return
	
	var mouse_pos := get_viewport().get_mouse_position()
	var ray_origin := cam.project_ray_origin(mouse_pos)
	var ray_dir := cam.project_ray_normal(mouse_pos)
	var ground_plane := Plane(Vector3.UP, global_position.y)
	var ground_hit = ground_plane.intersects_ray(ray_origin, ray_dir)
	
	if ground_hit:
		look_target = ground_hit
		var flat_target = Vector3(look_target.x, global_position.y, look_target.z)
		if flat_target.distance_to(global_position) > 0.2:
			model_holder.look_at(flat_target, Vector3.UP)

func _handle_movement(_delta: float) -> void:
	if is_dashing:
		velocity = dash_direction * dash_speed
		return
		
	if not input_enabled:
		velocity = velocity.move_toward(Vector3.ZERO, 35.0 * _delta)
		input_dir = Vector3.ZERO
		return
	
	# WASD / Arrow keys input (Screen-space camera relative)
	var move_x = Input.get_action_strength("move_right") - Input.get_action_strength("move_left")
	var move_z = Input.get_action_strength("move_down") - Input.get_action_strength("move_up")
	var raw_input = Vector2(move_x, move_z)
	
	if raw_input.length() > 0.05:
		if raw_input.length() > 1.0:
			raw_input = raw_input.normalized()
			
		var cam := get_viewport().get_camera_3d()
		if cam:
			var cam_forward = -cam.global_transform.basis.z
			cam_forward.y = 0.0
			cam_forward = cam_forward.normalized()
			var cam_right = cam.global_transform.basis.x
			cam_right.y = 0.0
			cam_right = cam_right.normalized()
			input_dir = (cam_right * raw_input.x + cam_forward * (-raw_input.y)).normalized()
		else:
			input_dir = Vector3(raw_input.x, 0.0, raw_input.y).normalized()
	else:
		input_dir = Vector3.ZERO
	
	if is_attacking:
		velocity = velocity.move_toward(Vector3.ZERO, 18.0 * _delta)
	elif is_parrying:
		velocity = velocity.move_toward(Vector3.ZERO, 25.0 * _delta)
	else:
		var effective_speed := move_speed * (overclock_move_mult if is_overclocked else 1.0)
		velocity = velocity.move_toward(input_dir * effective_speed, 45.0 * _delta)

func _handle_combat_inputs() -> void:
	if not input_enabled:
		return
		
	# Adrenaline Stim Overclock Burst (Q)
	if Input.is_action_just_pressed("burst") and not is_overclocked and current_stim >= max_stim:
		_activate_overclock()
		
	# Dash has priority: instant dash-canceling out of attack or parry
	if Input.is_action_just_pressed("dash") and dash_cooldown_timer <= 0.0 and not is_dashing:
		_execute_dash()
		return
	
	# Parry / Special
	if Input.is_action_just_pressed("special") and not is_dashing and not is_attacking and parry_cooldown_timer <= 0.0:
		_execute_parry()
		return
		
	# Buffer one follow-up so rapid presses chain cleanly instead of starting
	# overlapping attack coroutines and fighting over the same hitbox/animation.
	if Input.is_action_just_pressed("attack") and not is_dashing and not is_parrying:
		if is_attacking:
			attack_queued = true
		else:
			_execute_attack()

func _execute_dash() -> void:
	if is_attacking:
		_cancel_attack()
	is_parrying = false
	
	is_dashing = true
	is_invulnerable = true
	dash_cooldown_timer = dash_cooldown * (overclock_dash_cd_mult if is_overclocked else 1.0)
	perfect_dodge_window_timer = 0.16
	
	if input_dir.length() > 0.05:
		dash_direction = input_dir
		if use_wasd_rotation:
			var target_angle := atan2(-dash_direction.x, -dash_direction.z)
			model_holder.rotation.y = target_angle
			look_target = global_position + dash_direction
	else:
		dash_direction = -model_holder.global_transform.basis.z.normalized()
	
	var dash_anim_speed_bonus := 1.55 if is_overclocked else 1.30
	var dash_anim_speed := _animation_speed_for_window("dash", dash_duration, dash_anim_speed_bonus)
	_play_anim("dash", 0.05, dash_anim_speed)
	AudioManager.play_sfx("dash", 0.08)
	VFXManager.spawn_dash_wind_vfx(global_position, dash_direction, is_overclocked)

	if strike_trail_anchor:
		strike_trail_anchor.position = Vector3(0.0, 0.95, 0.15)
	if motion_trail:
		if is_overclocked:
			motion_trail.set_trail_colors(Color(1.0, 0.45, 0.2, 0.9), Color(0.8, 0.15, 0.05, 0.0))
		else:
			motion_trail.set_trail_colors(Color(0.65, 0.95, 1.0, 0.85), Color(0.25, 0.7, 0.95, 0.0))
		motion_trail.start_trail()

	var tween = create_tween().set_parallel(true)
	tween.tween_property(model_holder, "rotation:x", -0.34, 0.07).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tween.tween_property(model_holder, "rotation:z", 0.0, 0.07)
	tween.tween_property(model_holder, "position:y", -0.05, 0.07)
	tween.tween_property(model_holder, "scale", Vector3(0.95, 0.94, 1.12), 0.07)

	await get_tree().create_timer(dash_duration * 0.42).timeout
	if is_dashing and not is_defeated:
		VFXManager.spawn_dash_wind_vfx(global_position, dash_direction, is_overclocked)

	await get_tree().create_timer(dash_duration * 0.58).timeout

	is_dashing = false
	is_invulnerable = false
	if motion_trail:
		motion_trail.stop_trail()
	var restore_tween = create_tween().set_parallel(true)
	restore_tween.tween_property(model_holder, "rotation:x", 0.0, 0.09).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	restore_tween.tween_property(model_holder, "position:y", 0.0, 0.09)
	restore_tween.tween_property(model_holder, "scale", Vector3.ONE, 0.09)
	_update_locomotion_animation(0.016)

func _execute_parry() -> void:
	if use_wasd_rotation and input_dir.length() > 0.05:
		var target_angle := atan2(-input_dir.x, -input_dir.z)
		model_holder.rotation.y = target_angle
		look_target = global_position + input_dir
		
	is_parrying = true
	parry_cooldown_timer = parry_cooldown
	
	_play_anim("parry_guard", 0.05, _animation_speed_for_window("parry_guard", parry_duration))
	AudioManager.play_sfx("parry_guard", 0.05)
	var facing := -model_holder.global_transform.basis.z.normalized()
	VFXManager.spawn_parry_stance_vfx(global_position, facing)

	var brace_tw := create_tween().set_parallel(true)
	brace_tw.tween_property(model_holder, "rotation:x", 0.08, 0.06)
	brace_tw.tween_property(model_holder, "position:y", -0.04, 0.06)
	
	await get_tree().create_timer(parry_duration).timeout
	
	if is_parrying:
		is_parrying = false
		var unbrace_tw := create_tween().set_parallel(true)
		unbrace_tw.tween_property(model_holder, "rotation:x", 0.0, 0.08)
		unbrace_tw.tween_property(model_holder, "position:y", 0.0, 0.08)
		_update_locomotion_animation(0.016)

func _execute_attack() -> void:
	is_attacking = true
	attack_queued = false
	_attack_sequence_id += 1
	var attack_sequence_id := _attack_sequence_id
	combo_reset_timer = 0.7
	
	if use_wasd_rotation and input_dir.length() > 0.05:
		var target_angle := atan2(-input_dir.x, -input_dir.z)
		model_holder.rotation.y = target_angle
		look_target = global_position + input_dir
	
	var dmg: float = 18.0
	var stagger: float = 12.0
	var hitstop_time: float = 0.04
	var trauma: float = 0.15
	var lunge_speed: float = 1.4
	var is_heavy: bool = false
	var anim_name: String = "attack_jab"
	var windup_time: float = 0.06
	var active_time: float = 0.12
	var recover_time: float = 0.08
	var trail_pos: Vector3 = Vector3(0.2, 0.95, -0.7)
	
	if combo_index == 1:
		dmg = 26.0
		stagger = 18.0
		hitstop_time = 0.07
		trauma = 0.35
		lunge_speed = 2.0
		is_heavy = false
		anim_name = "attack_cross"
		windup_time = 0.07
		active_time = 0.14
		recover_time = 0.08
		trail_pos = Vector3(-0.18, 0.9, -0.8)
	elif combo_index == 2:
		dmg = 45.0
		stagger = 40.0
		hitstop_time = 0.12
		trauma = 0.65
		lunge_speed = 2.6
		is_heavy = true
		anim_name = "attack_kick"
		windup_time = 0.10
		active_time = 0.16
		recover_time = 0.12
		trail_pos = Vector3(0.0, 0.65, -0.95)
	
	if is_overclocked:
		dmg *= overclock_damage_mult
		stagger *= 1.35
		windup_time /= overclock_attack_speed_mult
		active_time /= overclock_attack_speed_mult
		recover_time /= overclock_attack_speed_mult

	if melee_hitbox:
		melee_hitbox.damage = dmg * melee_damage_multiplier
		melee_hitbox.stagger_damage = stagger
		melee_hitbox.is_heavy = is_heavy
		melee_hitbox.combo_index = combo_index
	
	if strike_trail_anchor:
		strike_trail_anchor.position = trail_pos
	if motion_trail:
		if is_overclocked:
			motion_trail.set_trail_colors(Color(1.0, 0.42, 0.18, 0.92), Color(0.55, 0.05, 0.08, 0.0))
		elif is_heavy:
			motion_trail.set_trail_colors(Color(1.0, 0.78, 0.25, 0.92), Color(0.75, 0.08, 0.12, 0.0))
		else:
			motion_trail.set_trail_colors(Color(0.92, 0.15, 0.22, 0.88), Color(0.35, 0.02, 0.04, 0.0))
		motion_trail.start_trail()
	
	var facing = -model_holder.global_transform.basis.z.normalized()
	velocity = facing * lunge_speed
	
	var anim_speed := overclock_attack_speed_mult if is_overclocked else 1.0
	current_anim_name = ""
	var attack_window := windup_time + active_time + recover_time
	var action_anim_speed := _animation_speed_for_window(anim_name, attack_window, anim_speed)
	_play_anim(anim_name, 0.04, action_anim_speed)
	AudioManager.play_sfx("swing", 0.1)

	# Secondary body commitment: crisp forward lean & airborne lift on combo-3 heavy kick
	var atk_tw := create_tween().set_parallel(true)
	atk_tw.tween_property(model_holder, "rotation:x", -0.14 if not is_heavy else -0.22, windup_time + active_time * 0.4)
	atk_tw.tween_property(model_holder, "rotation:z", 0.0, 0.05)
	if is_heavy:
		atk_tw.tween_property(model_holder, "position:y", 0.16, windup_time + active_time * 0.35).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
		atk_tw.chain().set_parallel(true)
		atk_tw.tween_property(model_holder, "position:y", 0.0, active_time * 0.65 + recover_time).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
		atk_tw.tween_property(model_holder, "rotation:x", 0.0, active_time * 0.65 + recover_time)
	else:
		atk_tw.chain().tween_property(model_holder, "rotation:x", 0.0, active_time * 0.6 + recover_time)
	
	await get_tree().create_timer(windup_time).timeout
	if attack_sequence_id != _attack_sequence_id:
		return
	if not is_attacking or is_defeated:
		if motion_trail: motion_trail.stop_trail()
		return
		
	if melee_hitbox:
		melee_hitbox.activate()
	if is_heavy:
		VFXManager.spawn_shockwave(global_position + facing * 0.8, 3.4, Color(0.75, 0.08, 0.12))
	HitStopManager.trigger_scaled_hitstop(hitstop_time, trauma)
	
	await get_tree().create_timer(active_time).timeout
	if attack_sequence_id != _attack_sequence_id:
		return
	if melee_hitbox:
		melee_hitbox.deactivate()
	if motion_trail:
		motion_trail.stop_trail()
		
	await get_tree().create_timer(recover_time).timeout
	if attack_sequence_id != _attack_sequence_id:
		return
	is_attacking = false
	model_holder.position.y = 0.0
	model_holder.rotation.x = 0.0
	
	combo_index = (combo_index + 1) % 3
	if attack_queued:
		_execute_attack()
	else:
		_update_locomotion_animation(0.016)

func _cancel_attack() -> void:
	_attack_sequence_id += 1
	attack_queued = false
	if melee_hitbox:
		melee_hitbox.deactivate()
	if motion_trail:
		motion_trail.stop_trail()
	model_holder.position.y = 0.0
	model_holder.rotation.x = 0.0
	is_attacking = false

func is_invulnerable_state() -> bool:
	return is_invulnerable

func is_parrying_state() -> bool:
	return is_parrying

func check_perfect_dodge() -> void:
	if perfect_dodge_window_timer > 0.0:
		perfect_dodge_window_timer = 0.0
		_add_stim(stim_per_perfect_dodge)
		HitStopManager.trigger_perfect_dodge_slowdown()
		GlobalEvents.perfect_dodge_triggered.emit()

func notify_dodge_evaded() -> void:
	check_perfect_dodge()

func trigger_parry_success(hitbox: Hitbox3D) -> void:
	is_parrying = false
	_add_stim(stim_per_parry)
	HitStopManager.trigger_parry_freeze()
	VFXManager.spawn_shockwave(global_position, 4.2, Color(0.2, 0.8, 1.0))

	var flare_tw := create_tween().set_parallel(true)
	flare_tw.tween_property(model_holder, "rotation:x", -0.14, 0.06)
	flare_tw.tween_property(model_holder, "position:y", 0.0, 0.06)
	flare_tw.chain().tween_property(model_holder, "rotation:x", 0.0, 0.12)
	
	if hitbox.attacker and hitbox.attacker.has_method("take_parry_counter"):
		hitbox.attacker.take_parry_counter(60.0)
		
	GlobalEvents.parry_successful.emit(hitbox.attacker)
	_update_locomotion_animation(0.016)

func take_damage(amount: float, _stagger: float, knockback: float, from_pos: Vector3) -> void:
	if is_invulnerable or is_dead or is_defeated:
		return
		
	current_health = max(0.0, current_health - amount)
	AudioManager.play_sfx("player_hurt", 0.08, -2.0)
	GlobalEvents.player_health_changed.emit(current_health, max_health)
	GlobalEvents.damage_number_requested.emit(global_position + Vector3(0, 1.8, 0), str(int(amount)), Color.RED)
	
	var knock_dir = (global_position - from_pos)
	knock_dir.y = 0.0
	if knock_dir.length() > 0.05:
		knock_dir = knock_dir.normalized()
	else:
		knock_dir = model_holder.global_transform.basis.z.normalized()
	_last_knock_dir = knock_dir
	velocity += knock_dir * knockback
	
	var tween = create_tween().set_parallel(true)
	tween.tween_property(model_holder, "rotation:x", 0.16, 0.06)
	tween.tween_property(model_holder, "scale", Vector3(1.10, 0.90, 1.10), 0.06)
	tween.chain().set_parallel(true)
	tween.tween_property(model_holder, "rotation:x", 0.0, 0.12)
	tween.tween_property(model_holder, "scale", Vector3.ONE, 0.12)
	
	if current_health <= 0.0:
		_handle_player_death()

func _handle_player_death() -> void:
	if is_dead or is_defeated:
		return
		
	death_count += 1
	GlobalEvents.player_death_occurred.emit(death_count, max_allowed_deaths)
	
	if death_count >= max_allowed_deaths:
		_trigger_defeat()
	else:
		_trigger_respawn()

func _trigger_respawn() -> void:
	is_dead = true
	is_invulnerable = true
	input_enabled = false
	if is_attacking:
		_cancel_attack()
	is_dashing = false
	is_parrying = false
	attack_queued = false
	if melee_hitbox: melee_hitbox.deactivate()
	if motion_trail: motion_trail.stop_trail()
	
	var death_title = "FLESH COMPROMISED // REVIVING (DEATH %d/%d)" % [death_count, max_allowed_deaths]
	GlobalEvents.damage_number_requested.emit(global_position + Vector3(0, 2.2, 0), death_title, Color(1.0, 0.4, 0.2))
	
	_play_anim("parry_guard", 0.08, 0.7)
	var tw = create_tween().set_parallel(true)
	tw.tween_property(model_holder, "position:y", -0.24, 0.24).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)
	tw.tween_property(model_holder, "rotation:x", 0.24, 0.24)
	tw.chain().set_parallel(true)
	tw.tween_property(model_holder, "position:y", 0.0, 0.34).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tw.tween_property(model_holder, "rotation:x", 0.0, 0.34)
	
	await get_tree().create_timer(0.6).timeout
	_play_anim("idle", 0.14)
	
	current_health = max_health
	GlobalEvents.player_health_changed.emit(current_health, max_health)
	GlobalEvents.player_respawned.emit()
	
	is_dead = false
	input_enabled = true
	
	VFXManager.spawn_shockwave(global_position, 3.2, Color(0.2, 0.8, 1.0))
	var blink_count = 6
	for i in range(blink_count):
		model_holder.visible = not model_holder.visible
		await get_tree().create_timer(0.12).timeout
	model_holder.visible = true
	is_invulnerable = false

func _trigger_defeat() -> void:
	is_defeated = true
	is_dead = true
	input_enabled = false
	is_invulnerable = true
	if is_overclocked:
		_end_overclock()
	if is_attacking:
		_cancel_attack()
	
	if hurtbox:
		hurtbox.monitoring = false
		hurtbox.monitorable = false
	if melee_hitbox:
		melee_hitbox.deactivate()
	if motion_trail:
		motion_trail.stop_trail()
	if anim_player:
		anim_player.stop()
	var body_col := get_node_or_null("CollisionShape3D") as CollisionShape3D
	if body_col:
		body_col.disabled = true
		
	VFXManager.spawn_shockwave(global_position, 2.8, Color(0.85, 0.08, 0.12))
	HitStopManager.trigger_scaled_hitstop(0.14, 0.85)
	GlobalEvents.stage_defeat_cutscene_started.emit(_last_knock_dir)
	
	_start_ragdoll_simulation(_last_knock_dir)
	
	await get_tree().create_timer(2.1).timeout
	if not is_defeated:
		return
	GlobalEvents.stage_failed.emit(death_count)

func _find_bone_any(skel: Skeleton3D, candidates: Array[String]) -> int:
	if not skel:
		return -1
	for bname in candidates:
		var idx: int = skel.find_bone(bname)
		if idx != -1:
			return idx
	return -1

func _find_bone_name_any(skel: Skeleton3D, candidates: Array[String]) -> String:
	if not skel:
		return ""
	for bname in candidates:
		if skel.find_bone(bname) != -1:
			return bname
	return ""

func _start_ragdoll_simulation(knock_dir: Vector3) -> void:
	var skel: Skeleton3D = _find_skeleton(model_holder)
	if not skel:
		_pose_defeat_rig()
		return
		
	if _ragdoll_sim and is_instance_valid(_ragdoll_sim):
		_ragdoll_sim.physical_bones_stop_simulation()
		_ragdoll_sim.queue_free()
		_ragdoll_sim = null
		
	_ragdoll_sim = PhysicalBoneSimulator3D.new()
	skel.add_child(_ragdoll_sim)
	
	# Create physical bodies for core humanoid bones with floor/wall collision (layer 1)
	var bone_specs: Array = [
		[["Hips", "腰"], 0.11, 0.24, 14.0],
		[["Chest", "Spine", "上半身"], 0.11, 0.26, 12.0],
		[["Head", "頭"], 0.10, 0.22, 6.0],
		[["UpperArm.L", "腕.L"], 0.055, 0.24, 4.0],
		[["LowerArm.L", "ひじ.L"], 0.05, 0.22, 3.0],
		[["UpperArm.R", "腕.R"], 0.055, 0.24, 4.0],
		[["LowerArm.R", "ひじ.R"], 0.05, 0.22, 3.0],
		[["UpperLeg.L", "足.L"], 0.075, 0.34, 7.0],
		[["LowerLeg.L", "ひざ.L"], 0.065, 0.32, 5.0],
		[["UpperLeg.R", "足.R"], 0.075, 0.34, 7.0],
		[["LowerLeg.R", "ひざ.R"], 0.065, 0.32, 5.0],
	]
	for spec in bone_specs:
		var candidates: Array[String] = []
		candidates.assign(spec[0])
		var bname: String = _find_bone_name_any(skel, candidates)
		if bname.is_empty():
			continue
		var pb := PhysicalBone3D.new()
		pb.bone_name = bname
		pb.mass = spec[3]
		pb.collision_layer = 0
		pb.collision_mask = 1
		pb.joint_type = PhysicalBone3D.JOINT_TYPE_CONE
		pb.linear_damp = 1.2
		pb.angular_damp = 3.5
		var pshape := CollisionShape3D.new()
		var cap := CapsuleShape3D.new()
		cap.radius = spec[1]
		cap.height = spec[2]
		pshape.shape = cap
		pb.add_child(pshape)
		_ragdoll_sim.add_child(pb)
		
	await get_tree().process_frame
	if not is_instance_valid(_ragdoll_sim) or not is_defeated:
		return
	_ragdoll_sim.active = true
	_ragdoll_sim.physical_bones_start_simulation()
	
	var dir := knock_dir
	if dir.length() < 0.05:
		dir = model_holder.global_transform.basis.z.normalized()
	var base_impulse: Vector3 = dir * 3.8 + Vector3(0.0, 1.6, 0.0)
	for child in _ragdoll_sim.get_children():
		if child is PhysicalBone3D:
			var mult := 1.25 if child.bone_name in ["Chest", "Head", "上半身", "頭"] else 0.75
			child.apply_central_impulse(base_impulse * mult * child.mass * 0.14)

func _pose_defeat_rig() -> void:
	# 1. Pose Skeleton3D bones for defeat posture
	var skel: Skeleton3D = _find_skeleton(model_holder)
	if skel:
		var head_idx := _find_bone_any(skel, ["Head", "頭"])
		if head_idx != -1:
			skel.set_bone_pose_rotation(head_idx, Quaternion.from_euler(Vector3(0.25, 0.45, 0.15)))
		
		var arm_l_idx := _find_bone_any(skel, ["UpperArm.L", "腕.L"])
		if arm_l_idx != -1:
			skel.set_bone_pose_rotation(arm_l_idx, Quaternion.from_euler(Vector3(0.3, 0.6, -0.35)))
		var arm_r_idx := _find_bone_any(skel, ["UpperArm.R", "腕.R"])
		if arm_r_idx != -1:
			skel.set_bone_pose_rotation(arm_r_idx, Quaternion.from_euler(Vector3(0.3, -0.6, 0.35)))
			
		var wrist_l := _find_bone_any(skel, ["Hand.L", "手首.L"])
		if wrist_l != -1:
			skel.set_bone_pose_rotation(wrist_l, Quaternion.from_euler(Vector3(-0.4, 0.2, 0.0)))
		var wrist_r := _find_bone_any(skel, ["Hand.R", "手首.R"])
		if wrist_r != -1:
			skel.set_bone_pose_rotation(wrist_r, Quaternion.from_euler(Vector3(-0.4, -0.2, 0.0)))
			
		var knee_l := _find_bone_any(skel, ["LowerLeg.L", "ひざ.L"])
		if knee_l != -1:
			skel.set_bone_pose_rotation(knee_l, Quaternion.from_euler(Vector3(0.35, 0.0, 0.0)))
		var knee_r := _find_bone_any(skel, ["LowerLeg.R", "ひざ.R"])
		if knee_r != -1:
			skel.set_bone_pose_rotation(knee_r, Quaternion.from_euler(Vector3(0.35, 0.0, 0.0)))

	# 2. Animate the model rig collapsing backwards flat onto the floor
	var defeat_tween = create_tween()
	defeat_tween.set_parallel(true)
	defeat_tween.tween_property(model_holder, "rotation_degrees:x", -82.0, 0.45)\
		.set_trans(Tween.TRANS_QUAD)\
		.set_ease(Tween.EASE_IN)
	defeat_tween.tween_property(model_holder, "position:y", 0.12, 0.45)\
		.set_trans(Tween.TRANS_QUAD)\
		.set_ease(Tween.EASE_IN)
	defeat_tween.tween_property(model_holder, "position:z", model_holder.position.z + 0.35, 0.45)
	
	var chain_tw = defeat_tween.chain().set_parallel(true)
	chain_tw.tween_property(model_holder, "rotation_degrees:x", -88.0, 0.18)\
		.set_trans(Tween.TRANS_BOUNCE)\
		.set_ease(Tween.EASE_OUT)
	chain_tw.tween_property(model_holder, "position:y", 0.10, 0.18)\
		.set_trans(Tween.TRANS_BOUNCE)\
		.set_ease(Tween.EASE_OUT)
		
	VFXManager.spawn_shockwave(global_position, 2.4, Color(0.65, 0.08, 0.12))
	HitStopManager.trigger_scaled_hitstop(0.12, 0.8)

func play_victory_pose() -> void:
	if is_defeated or is_dead or is_victory:
		return
	is_victory = true
	input_enabled = false
	is_invulnerable = true
	is_parrying = false
	is_dashing = false
	if is_attacking:
		_cancel_attack()
	if melee_hitbox:
		melee_hitbox.deactivate()
	if motion_trail:
		motion_trail.stop_trail()

	# Return to clean standing idle while camera zooms in
	if anim_player and anim_player.has_animation("idle"):
		current_anim_name = "idle"
		anim_player.play("idle", 0.12)

	await get_tree().create_timer(0.55).timeout
	if not is_victory:
		return

	if anim_player:
		anim_player.stop()

	var skel: Skeleton3D = _find_skeleton(model_holder)
	if skel:
		# Pose key bones smoothly from idle into Ezio's Master Assassin hidden-blade salute
		var bone_offsets: Array = [
			[["Chest", "上半身"], Vector3(-0.08, 0.16, 0.0)],
			[["Head", "頭"], Vector3(-0.12, -0.14, 0.04)],
			[["UpperArm.L", "腕.L"], Vector3(-0.55, -0.18, -0.12)],
			[["LowerArm.L", "ひじ.L"], Vector3(-0.65, -0.20, 0.0)],
			[["UpperArm.R", "腕.R"], Vector3(0.22, 0.10, 0.18)],
			[["LowerArm.R", "ひじ.R"], Vector3(-0.22, 0.08, 0.10)],
		]
		var start_rots: Dictionary = {}
		var end_rots: Dictionary = {}
		for entry in bone_offsets:
			var candidates: Array[String] = []
			candidates.assign(entry[0])
			var idx: int = _find_bone_any(skel, candidates)
			if idx != -1:
				var cur_rot: Quaternion = skel.get_bone_pose_rotation(idx)
				start_rots[idx] = cur_rot
				end_rots[idx] = cur_rot * Quaternion.from_euler(entry[1])

		if _victory_pose_tween and _victory_pose_tween.is_valid():
			_victory_pose_tween.kill()
		_victory_pose_tween = create_tween()
		_victory_pose_tween.tween_method(func(t: float) -> void:
			if not is_instance_valid(skel) or not is_victory:
				return
			for idx in start_rots.keys():
				skel.set_bone_pose_rotation(idx, start_rots[idx].slerp(end_rots[idx], t))
		, 0.0, 1.0, 0.55).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)

	VFXManager.spawn_shockwave(global_position, 3.6, Color(1.0, 0.85, 0.25))

func _restore_skeleton_and_anim_state(play_idle_immediately: bool = true) -> void:
	if _victory_pose_tween and _victory_pose_tween.is_valid():
		_victory_pose_tween.kill()
		_victory_pose_tween = null
	if _intro_tween and _intro_tween.is_valid():
		_intro_tween.kill()
		_intro_tween = null

	model_holder.position = Vector3.ZERO
	model_holder.rotation.x = 0.0
	model_holder.rotation.z = 0.0
	model_holder.scale = Vector3.ONE
	_turn_bank = 0.0
	_sprint_lean = 0.0

	var skel: Skeleton3D = _find_skeleton(model_holder)
	if skel:
		skel.clear_bones_global_pose_override()
		skel.reset_bone_poses()

	if anim_player:
		for anim_name in ["idle", "run"]:
			if anim_player.has_animation(anim_name):
				var anim = anim_player.get_animation(anim_name)
				if anim:
					anim.loop_mode = Animation.LOOP_LINEAR
		anim_player.speed_scale = 1.0
		if play_idle_immediately:
			anim_player.stop()
			current_anim_name = ""
			_play_anim("idle", 0.0, 1.0)

func exit_victory_to_explore() -> void:
	is_victory = false
	is_invulnerable = false
	is_attacking = false
	is_dashing = false
	is_parrying = false
	combo_index = 0
	input_enabled = true
	_restore_skeleton_and_anim_state(true)

func prepare_for_next_stage(new_spawn: Vector3) -> void:
	spawn_position = new_spawn
	death_count = 0
	current_health = max_health
	is_dead = false
	is_defeated = false
	is_victory = false
	is_invulnerable = false
	is_attacking = false
	is_dashing = false
	is_parrying = false
	combo_index = 0
	input_dir = Vector3.ZERO
	velocity = Vector3.ZERO
	_restore_skeleton_and_anim_state(true)
	GlobalEvents.player_health_changed.emit(current_health, max_health)
	GlobalEvents.player_death_occurred.emit(0, max_allowed_deaths)

func reset_player() -> void:
	if is_attacking:
		_cancel_attack()
	is_attacking = false
	is_dashing = false
	is_parrying = false
	attack_queued = false
	combo_index = 0
	combo_reset_timer = 0.0
	dash_timer = 0.0
	dash_cooldown_timer = 0.0
	perfect_dodge_window_timer = 0.0
	parry_timer = 0.0
	parry_cooldown_timer = 0.0
	current_anim_name = ""
	current_health = max_health
	death_count = 0
	is_dead = false
	is_defeated = false
	is_victory = false
	input_enabled = false
	is_invulnerable = false
	
	global_position = spawn_position
	velocity = Vector3.ZERO
	
	model_holder.position = Vector3.ZERO
	model_holder.rotation = Vector3.ZERO
	model_holder.scale = Vector3.ONE
	_turn_bank = 0.0
	_sprint_lean = 0.0
	
	var skel: Skeleton3D = _find_skeleton(model_holder)
	if _ragdoll_sim and is_instance_valid(_ragdoll_sim):
		_ragdoll_sim.physical_bones_stop_simulation()
		_ragdoll_sim.queue_free()
		_ragdoll_sim = null
	if skel:
		skel.clear_bones_global_pose_override()
		skel.reset_bone_poses()
			
	var body_col := get_node_or_null("CollisionShape3D") as CollisionShape3D
	if body_col:
		body_col.disabled = false
	if hurtbox:
		hurtbox.monitoring = true
		hurtbox.monitorable = true

	is_overclocked = false
	overclock_timer = 0.0
	current_stim = clamp(starting_stim, 0.0, max_stim)
	if overclock_light:
		overclock_light.visible = false
	GlobalEvents.player_stim_changed.emit(current_stim, max_stim, false)
		
	GlobalEvents.player_health_changed.emit(current_health, max_health)
	_play_anim("idle", 0.0)

func _setup_overclock_light() -> void:
	if not model_holder:
		return
	overclock_light = OmniLight3D.new()
	overclock_light.light_color = Color(1.0, 0.25, 0.15)
	overclock_light.light_energy = 2.8
	overclock_light.omni_range = 4.5
	overclock_light.position = Vector3(0, 1.1, 0)
	overclock_light.visible = false
	model_holder.add_child(overclock_light)

func _on_global_hit_registered(attacker: Node3D, _target: Node3D, _damage: float, _is_critical: bool) -> void:
	if attacker == self and not is_overclocked:
		_add_stim(stim_per_hit)

func _on_global_enemy_killed(_enemy: Node3D) -> void:
	if not is_overclocked and not is_defeated:
		_add_stim(stim_per_kill)

func _add_stim(amount: float) -> void:
	if is_overclocked or is_defeated or amount <= 0.0:
		return
	var prev := current_stim
	current_stim = clamp(current_stim + amount, 0.0, max_stim)
	if current_stim != prev:
		GlobalEvents.player_stim_changed.emit(current_stim, max_stim, false)

func _activate_overclock() -> void:
	is_overclocked = true
	overclock_timer = overclock_duration
	current_stim = max_stim
	dash_cooldown_timer = 0.0
	GlobalEvents.player_dash_cooldown_updated.emit(0.0, dash_cooldown * overclock_dash_cd_mult)
	
	if overclock_heal_on_activate > 0.0 and current_health < max_health:
		current_health = min(max_health, current_health + overclock_heal_on_activate)
		GlobalEvents.player_health_changed.emit(current_health, max_health)
		GlobalEvents.damage_number_requested.emit(global_position + Vector3(0, 2.0, 0), "+%d HP" % int(overclock_heal_on_activate), Color(0.25, 0.95, 0.45))
	
	if overclock_light:
		overclock_light.visible = true
	
	VFXManager.spawn_shockwave(global_position, 4.8, Color(1.0, 0.25, 0.15))
	HitStopManager.trigger_scaled_hitstop(0.08, 0.5)
	GlobalEvents.overclock_activated.emit(overclock_duration)
	GlobalEvents.player_stim_changed.emit(current_stim, max_stim, true)

func _end_overclock() -> void:
	is_overclocked = false
	overclock_timer = 0.0
	current_stim = 0.0
	if overclock_light:
		overclock_light.visible = false
	GlobalEvents.overclock_ended.emit()
	GlobalEvents.player_stim_changed.emit(current_stim, max_stim, false)
