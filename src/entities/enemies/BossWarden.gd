class_name BossWarden
extends CharacterBody3D

## Chamber 03 Boss: Paquito — The Heavenly Fist (MLBB-inspired Boxer Skillset)
## Passive: Champ Stance (3 skill casts -> empowers next skill with enhanced damage/CC/shield & speed burst)
## Skill 1: Heavy Left Punch (wide left hook + grants Shield)
## Skill 2: Jab (high-speed dash punch + wind slipstream VFX)
## Ultimate: Knockout Strike (Elbow Thrust pushback + Rising Uppercut launch)

@export var max_health: float = 750.0
@export var max_posture: float = 150.0
@export var max_shield_hp: float = 220.0
@export var attack_interval: float = 2.25
@export var move_speed: float = 4.2

var current_health: float = 750.0
var current_posture: float = 150.0
var shield_hp: float = 0.0
var phase_two: bool = false

# Paquito Champ Stance Passive
var champ_stacks: int = 0
var max_champ_stacks: int = 3
var is_champ_stance: bool = false
var _champ_speed_timer: float = 0.0

var is_staggered: bool = false
var is_dead: bool = false
var stagger_timer: float = 0.0
var attack_timer: float = 0.0
var is_winding_up: bool = false
var _is_charging: bool = false
var _charge_dir: Vector3 = Vector3.ZERO
var _skill_cycle_idx: int = 0

@onready var model_holder: Node3D = $ModelHolder
@onready var telegraph_ring: MeshInstance3D = $ModelHolder/TelegraphRing
@onready var charge_lane: MeshInstance3D = $ModelHolder/ChargeLane
@onready var enemy_hitbox: Hitbox3D = $ModelHolder/EnemyHitbox
@onready var aura_light: OmniLight3D = $ModelHolder/BossAuraLight
@onready var hp_bar: ProgressBar = $SubViewport/BillboardUI/HPBar
@onready var posture_bar: ProgressBar = $SubViewport/BillboardUI/PostureBar
@onready var shield_bar: ProgressBar = $SubViewport/BillboardUI/ShieldBar
@onready var champ_stacks_label: Label = $SubViewport/BillboardUI/ChampStacksLabel

var _anim_player: AnimationPlayer = null
var _current_anim: String = ""

func _ready() -> void:
	add_to_group("enemies")
	current_health = max_health
	current_posture = max_posture
	shield_hp = 0.0
	champ_stacks = 0
	is_champ_stance = false

	if enemy_hitbox:
		enemy_hitbox.attacker = self
		enemy_hitbox.deactivate()
	if telegraph_ring:
		telegraph_ring.visible = false
	if charge_lane:
		charge_lane.visible = false

	_anim_player = _find_animation_player(model_holder)
	if _anim_player:
		for clip in ["idle", "run"]:
			if _anim_player.has_animation(clip):
				var anim := _anim_player.get_animation(clip)
				if anim:
					anim.loop_mode = Animation.LOOP_LINEAR
		_play_boss_anim("idle", 0.0, 1.0)

	_update_ui()

func _find_animation_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node
	for child in node.get_children():
		var found := _find_animation_player(child)
		if found:
			return found
	return null

func _play_boss_anim(clip_name: String, blend: float = 0.10, custom_speed: float = 1.0, force_restart: bool = false) -> void:
	if not _anim_player:
		return
	if not _anim_player.has_animation(clip_name):
		return
	if not force_restart and _current_anim == clip_name and _anim_player.is_playing():
		return
	_current_anim = clip_name
	_anim_player.play(clip_name, blend, custom_speed)

func _physics_process(delta: float) -> void:
	if is_dead:
		velocity = velocity.move_toward(Vector3.ZERO, 30.0 * delta)
		move_and_slide()
		return

	if _is_charging:
		velocity = _charge_dir * (19.5 if is_champ_stance or phase_two else 16.0)
		move_and_slide()
		return

	if not is_staggered and not is_winding_up:
		var player := get_tree().get_first_node_in_group("player") as Node3D
		if player and is_instance_valid(player) and not ("is_dead" in player and player.is_dead):
			var dist := global_position.distance_to(player.global_position)
			var spd := move_speed * (1.28 if phase_two else 1.0) * (1.42 if _champ_speed_timer > 0.0 else 1.0)
			if dist > 2.8 and dist < 34.0:
				var move_dir: Vector3 = (player.global_position - global_position)
				move_dir.y = 0.0
				move_dir = move_dir.normalized()
				velocity = velocity.move_toward(move_dir * spd, 16.0 * delta)
				var flat_pos := Vector3(player.global_position.x, global_position.y, player.global_position.z)
				model_holder.look_at(flat_pos, Vector3.UP)
				_play_boss_anim("run", 0.12, 1.15 if _champ_speed_timer > 0.0 else 1.0)
			else:
				velocity = velocity.move_toward(Vector3.ZERO, 24.0 * delta)
				_play_boss_anim("idle", 0.14, 1.0)
		else:
			velocity = velocity.move_toward(Vector3.ZERO, 24.0 * delta)
			_play_boss_anim("idle", 0.14, 1.0)
	else:
		velocity = velocity.move_toward(Vector3.ZERO, 24.0 * delta)

	move_and_slide()

func _process(delta: float) -> void:
	if is_dead:
		return

	if _champ_speed_timer > 0.0:
		_champ_speed_timer = maxf(0.0, _champ_speed_timer - delta)

	if is_staggered:
		stagger_timer -= delta
		if stagger_timer <= 0.0:
			_recover_from_stagger()
		return

	if current_posture < max_posture and not is_winding_up:
		current_posture = minf(max_posture, current_posture + 10.0 * delta)
		_update_ui()

	var player := get_tree().get_first_node_in_group("player") as Node3D
	if not player or not is_instance_valid(player) or ("is_dead" in player and player.is_dead):
		return

	attack_timer += delta
	var cd := attack_interval * (0.72 if phase_two else 1.0) * (0.55 if is_champ_stance else 1.0)
	if attack_timer >= cd and not is_winding_up:
		_choose_and_cast_skill(player)

func _choose_and_cast_skill(player: Node3D) -> void:
	attack_timer = 0.0
	var dist := global_position.distance_to(player.global_position)
	var enhanced := false
	if is_champ_stance:
		enhanced = true
		is_champ_stance = false
		champ_stacks = 0
		_sync_aura_color()
		_update_ui()

	_skill_cycle_idx = (_skill_cycle_idx + 1) % 3
	if dist > 5.8 or _skill_cycle_idx == 2:
		_cast_jab_dash(player, enhanced)
	elif _skill_cycle_idx == 1:
		_cast_heavy_left_punch(player, enhanced)
	else:
		_cast_knockout_strike(player, enhanced)

func _gain_champ_stack(was_enhanced: bool) -> void:
	if was_enhanced or is_dead or is_staggered:
		return
	champ_stacks = mini(max_champ_stacks, champ_stacks + 1)
	if champ_stacks >= max_champ_stacks:
		_activate_champ_stance()
	else:
		_update_ui()

func _activate_champ_stance() -> void:
	is_champ_stance = true
	_champ_speed_timer = 3.2
	_sync_aura_color()
	_update_ui()
	_play_boss_anim("champ_roar", 0.08, 1.1, true)
	VFXManager.spawn_shockwave(global_position, 5.2, Color(1.0, 0.82, 0.22))
	VFXManager.spawn_shockwave(global_position, 3.6, Color(1.0, 0.28, 0.18))
	GlobalEvents.damage_number_requested.emit(
		global_position + Vector3(0.0, 2.7, 0.0),
		"CHAMP STANCE!",
		Color(1.0, 0.85, 0.25)
	)
	var hud = get_tree().get_first_node_in_group("hud")
	if hud and hud.has_method("_show_announcement"):
		hud._show_announcement("⚡ CHAMP STANCE READY ⚡\n[ENHANCED BOXING COMBO INCOMING]", Color(1.0, 0.82, 0.24))

func _sync_aura_color() -> void:
	if not aura_light:
		return
	if is_champ_stance:
		aura_light.light_color = Color(1.0, 0.82, 0.22)
		aura_light.light_energy = 3.2
		aura_light.omni_range = 8.5
	elif phase_two:
		aura_light.light_color = Color(1.0, 0.22, 0.28)
		aura_light.light_energy = 2.6
		aura_light.omni_range = 7.5
	else:
		aura_light.light_color = Color(1.0, 0.48, 0.18)
		aura_light.light_energy = 1.8
		aura_light.omni_range = 6.5

func _face_player(player: Node3D) -> void:
	if player and is_instance_valid(player):
		var flat_pos := Vector3(player.global_position.x, global_position.y, player.global_position.z)
		if flat_pos.distance_to(global_position) > 0.15:
			model_holder.look_at(flat_pos, Vector3.UP)

func _set_hitbox_shape(extents: Vector3, local_pos: Vector3) -> void:
	if not enemy_hitbox:
		return
	enemy_hitbox.position = local_pos
	var col := enemy_hitbox.get_node_or_null("CollisionShape3D") as CollisionShape3D
	if col and col.shape is BoxShape3D:
		(col.shape as BoxShape3D).size = extents

# ------------------------------------------------------------------------------
# SKILL 1: HEAVY LEFT PUNCH (Heavy left hook + Shield absorption barrier)
# ------------------------------------------------------------------------------
func _cast_heavy_left_punch(player: Node3D, enhanced: bool) -> void:
	is_winding_up = true
	_face_player(player)
	var hit_scale := 1.35 if enhanced else 1.0
	_set_hitbox_shape(Vector3(3.0 * hit_scale, 1.8, 3.0 * hit_scale), Vector3(0.0, 1.15, -1.5))
	enemy_hitbox.damage = 34.0 if enhanced else 22.0
	enemy_hitbox.stagger_damage = 28.0 if enhanced else 18.0
	enemy_hitbox.knockback_force = 11.0 if enhanced else 7.5
	enemy_hitbox.is_heavy = enhanced

	_play_boss_anim("heavy_left_punch", 0.06, 1.15 if enhanced else 1.0, true)

	if telegraph_ring:
		telegraph_ring.visible = true
		telegraph_ring.position = Vector3(0.0, 0.05, -1.35)
		telegraph_ring.scale = Vector3(0.3, 1.0, 0.3)
		var ring_tw := create_tween()
		ring_tw.tween_property(telegraph_ring, "scale", Vector3(1.25 * hit_scale, 1.0, 1.25 * hit_scale), 0.28)
		await ring_tw.finished
	else:
		await get_tree().create_timer(0.28).timeout

	if is_staggered or is_dead:
		_cleanup_attack_visuals()
		return

	if telegraph_ring:
		telegraph_ring.visible = false

	# Grant Shield from Heavy Left Punch
	var shield_gain := 180.0 if enhanced else 90.0
	shield_hp = minf(max_shield_hp, shield_hp + shield_gain)
	_update_ui()
	VFXManager.spawn_shockwave(global_position, 4.2 if enhanced else 3.0, Color(1.0, 0.85, 0.28))
	GlobalEvents.damage_number_requested.emit(
		global_position + Vector3(0.0, 2.5, 0.0),
		"+%d SHIELD" % int(shield_gain),
		Color(1.0, 0.88, 0.3)
	)

	var facing := -model_holder.global_transform.basis.z.normalized()
	velocity += facing * (12.0 if enhanced else 9.0)
	enemy_hitbox.activate()
	await get_tree().create_timer(0.20).timeout
	enemy_hitbox.deactivate()

	await get_tree().create_timer(0.24).timeout
	_cleanup_attack_visuals()
	_gain_champ_stack(enhanced)

# ------------------------------------------------------------------------------
# SKILL 2: JAB (High-speed dash forward + AoE shockwave jab punch)
# ------------------------------------------------------------------------------
func _cast_jab_dash(player: Node3D, enhanced: bool) -> void:
	is_winding_up = true
	_face_player(player)
	_set_hitbox_shape(Vector3(2.6, 1.8, 3.0), Vector3(0.0, 1.15, -1.2))
	enemy_hitbox.damage = 38.0 if enhanced else 24.0
	enemy_hitbox.stagger_damage = 30.0 if enhanced else 22.0
	enemy_hitbox.knockback_force = 13.0 if enhanced else 9.5
	enemy_hitbox.is_heavy = true

	var wind_t := 0.22 if enhanced else 0.30
	_play_boss_anim("jab_dash", 0.06, 1.18 if enhanced else 1.0, true)

	if charge_lane:
		charge_lane.visible = true
		charge_lane.scale = Vector3(1.15 if enhanced else 1.0, 1.0, 0.2)
		var lane_tw := create_tween()
		lane_tw.tween_property(charge_lane, "scale", Vector3(1.15 if enhanced else 1.0, 1.0, 1.0), wind_t)
		await lane_tw.finished
	else:
		await get_tree().create_timer(wind_t).timeout

	if is_staggered or is_dead:
		_cleanup_attack_visuals()
		return

	if charge_lane:
		charge_lane.visible = false

	_charge_dir = -model_holder.global_transform.basis.z.normalized()
	_is_charging = true
	enemy_hitbox.activate()
	VFXManager.spawn_dash_wind_vfx(global_position, _charge_dir, enhanced)

	await get_tree().create_timer(0.26).timeout
	_is_charging = false
	if not is_staggered and not is_dead:
		VFXManager.spawn_shockwave(global_position + _charge_dir * 1.1, 4.6 if enhanced else 3.4, Color(1.0, 0.55, 0.2))
		VFXManager.spawn_dash_wind_vfx(global_position, _charge_dir, enhanced)

	await get_tree().create_timer(0.08).timeout
	enemy_hitbox.deactivate()

	await get_tree().create_timer(0.18).timeout
	_cleanup_attack_visuals()
	_gain_champ_stack(enhanced)

# ------------------------------------------------------------------------------
# ULTIMATE: KNOCKOUT STRIKE (Elbow Thrust pushback -> Rising Uppercut launch)
# ------------------------------------------------------------------------------
func _cast_knockout_strike(player: Node3D, enhanced: bool) -> void:
	is_winding_up = true
	_face_player(player)
	_set_hitbox_shape(Vector3(3.6, 2.1, 3.6), Vector3(0.0, 1.2, -1.5))

	_play_boss_anim("knockout_strike", 0.06, 1.12 if enhanced else 1.0, true)

	if telegraph_ring:
		telegraph_ring.visible = true
		telegraph_ring.position = Vector3(0.0, 0.05, -1.4)
		telegraph_ring.scale = Vector3(0.35, 1.0, 0.35)
		var ring_tw := create_tween()
		ring_tw.tween_property(telegraph_ring, "scale", Vector3(1.85, 1.0, 1.85), 0.16)
		await ring_tw.finished
	else:
		await get_tree().create_timer(0.16).timeout

	if is_staggered or is_dead:
		_cleanup_attack_visuals()
		return

	if telegraph_ring:
		telegraph_ring.visible = false

	# Hit 1: Elbow Thrust
	var facing := -model_holder.global_transform.basis.z.normalized()
	velocity += facing * 9.5
	enemy_hitbox.damage = 24.0 if enhanced else 16.0
	enemy_hitbox.stagger_damage = 22.0
	enemy_hitbox.knockback_force = 11.5
	enemy_hitbox.is_heavy = false
	enemy_hitbox.activate()
	VFXManager.spawn_shockwave(global_position + facing * 1.1, 3.6, Color(1.0, 0.42, 0.18))
	await get_tree().create_timer(0.16).timeout
	enemy_hitbox.deactivate()

	await get_tree().create_timer(0.18).timeout
	if is_staggered or is_dead:
		_cleanup_attack_visuals()
		return

	# Hit 2: Skyward Uppercut Knockout
	_face_player(player)
	var f2 := -model_holder.global_transform.basis.z.normalized()
	velocity += f2 * 11.5
	enemy_hitbox.damage = 44.0 if enhanced else 28.0
	enemy_hitbox.stagger_damage = 38.0
	enemy_hitbox.knockback_force = 15.0 if enhanced else 12.5
	enemy_hitbox.is_heavy = true
	enemy_hitbox.activate()
	VFXManager.spawn_shockwave(global_position + f2 * 1.2, 5.6 if enhanced else 4.2, Color(1.0, 0.82, 0.22))
	VFXManager.spawn_shockwave(global_position + f2 * 1.2, 3.8, Color(1.0, 0.2, 0.25))
	HitStopManager.trigger_scaled_hitstop(0.08, 0.65)
	await get_tree().create_timer(0.24).timeout
	enemy_hitbox.deactivate()

	await get_tree().create_timer(0.28).timeout
	_cleanup_attack_visuals()
	_gain_champ_stack(enhanced)

func _cleanup_attack_visuals() -> void:
	is_winding_up = false
	_is_charging = false
	if telegraph_ring:
		telegraph_ring.visible = false
	if charge_lane:
		charge_lane.visible = false
	if enemy_hitbox:
		enemy_hitbox.deactivate()
	if model_holder:
		model_holder.position = Vector3.ZERO

func take_damage(amount: float, stagger: float, knockback: float, from_pos: Vector3) -> void:
	if is_dead:
		return

	var final_dmg := amount * (1.5 if is_staggered else 1.0)
	var hp_dmg := final_dmg

	# Heavy Left Punch Shield absorbs incoming damage first
	if shield_hp > 0.0:
		var absorbed := minf(shield_hp, final_dmg)
		shield_hp -= absorbed
		hp_dmg -= absorbed
		GlobalEvents.damage_number_requested.emit(
			global_position + Vector3(0.0, 2.9, 0.0),
			"SHIELD -%d" % int(absorbed),
			Color(1.0, 0.85, 0.25)
		)

	if hp_dmg > 0.0:
		current_health = maxf(0.0, current_health - hp_dmg)
		var dmg_color := Color.YELLOW if is_staggered else Color.WHITE
		GlobalEvents.damage_number_requested.emit(
			global_position + Vector3(0.0, 2.5, 0.0),
			str(int(hp_dmg)) + ("!" if is_staggered else ""),
			dmg_color
		)

	if not is_staggered:
		current_posture = maxf(0.0, current_posture - stagger)
		if current_posture <= 0.0:
			_enter_stagger()

	if not phase_two and current_health > 0.0 and current_health <= max_health * 0.5:
		_enter_phase_two()

	_update_ui()

	if not _is_charging and not is_winding_up:
		var knock_dir := (global_position - from_pos).normalized()
		knock_dir.y = 0.0
		velocity += knock_dir * (knockback * 0.26)

	if model_holder:
		var tw := create_tween()
		tw.tween_property(model_holder, "scale", Vector3(1.10, 0.92, 1.10), 0.05)
		tw.tween_property(model_holder, "scale", Vector3.ONE, 0.09)

	if current_health <= 0.0:
		_die()

func _enter_phase_two() -> void:
	phase_two = true
	_sync_aura_color()
	VFXManager.spawn_shockwave(global_position, 6.2, Color(1.0, 0.25, 0.22))
	HitStopManager.trigger_scaled_hitstop(0.10, 0.75)
	if not is_champ_stance:
		champ_stacks = maxi(champ_stacks, 2)
		_update_ui()
	var hud = get_tree().get_first_node_in_group("hud")
	if hud and hud.has_method("_show_announcement"):
		hud._show_announcement("⚡ CHAMPION'S RESOLVE — PHASE II ⚡\n[PAQUITO UNLEASHES FULL FURY]", Color(1.0, 0.28, 0.24))

func take_parry_counter(posture_loss: float) -> void:
	if is_dead:
		return
	GlobalEvents.damage_number_requested.emit(
		global_position + Vector3(0, 2.9, 0),
		"COUNTERED!",
		Color(0.2, 0.9, 1.0)
	)
	current_posture = maxf(0.0, current_posture - posture_loss)
	if current_posture <= 0.0:
		_enter_stagger()
	else:
		_cleanup_attack_visuals()
		_update_ui()

func _enter_stagger() -> void:
	is_staggered = true
	stagger_timer = 3.2
	_cleanup_attack_visuals()
	_play_boss_anim("stagger", 0.06, 0.9, true)
	GlobalEvents.enemy_staggered.emit(self)
	_update_ui()

func _recover_from_stagger() -> void:
	is_staggered = false
	current_posture = max_posture
	_play_boss_anim("idle", 0.14, 1.0)
	_update_ui()

func _update_ui() -> void:
	if hp_bar:
		hp_bar.value = (current_health / max_health) * 100.0
	if posture_bar:
		posture_bar.value = (current_posture / max_posture) * 100.0
	if shield_bar:
		shield_bar.visible = (shield_hp > 0.0)
		shield_bar.value = (shield_hp / maxf(1.0, max_shield_hp)) * 100.0
	if champ_stacks_label:
		if is_champ_stance:
			champ_stacks_label.text = "CHAMP STANCE: ✦ EMPOWERED ✦"
			champ_stacks_label.add_theme_color_override("font_color", Color(1.0, 0.92, 0.28))
		else:
			var pips := ""
			for i in range(max_champ_stacks):
				pips += ("◆ " if i < champ_stacks else "◇ ")
			champ_stacks_label.text = "CHAMP STANCE: " + pips.strip_edges()
			champ_stacks_label.add_theme_color_override("font_color", Color(1.0, 0.65, 0.25))

func _die() -> void:
	if is_dead:
		return
	is_dead = true
	_cleanup_attack_visuals()
	remove_from_group("enemies")

	var hurtbox = find_child("Hurtbox3D", true, false)
	if hurtbox:
		hurtbox.monitoring = false
		hurtbox.monitorable = false

	_play_boss_anim("defeat", 0.05, 1.0, true)
	HitStopManager.trigger_scaled_hitstop(0.16, 0.9)
	GlobalEvents.damage_number_requested.emit(global_position + Vector3(0, 3.0, 0), "KNOCKOUT!", Color(1.0, 0.85, 0.25))
	GlobalEvents.enemy_killed.emit(self)
	VFXManager.spawn_shockwave(global_position, 5.8, Color(1.0, 0.82, 0.22))
	VFXManager.spawn_shockwave(global_position, 4.0, Color(0.95, 0.12, 0.18))

	await get_tree().create_timer(0.85).timeout
	var tw := create_tween()
	tw.tween_property(model_holder, "scale", Vector3(0.001, 0.001, 0.001), 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_IN)
	await tw.finished
	queue_free()
