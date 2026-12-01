class_name VersaillesDoor
extends Node3D

## Proximity-triggered door/gate controller for Versailles modular portals.
## Works with Swing (DoorLeafLeft/DoorLeafRight) and Slide (GateLeafLeft/GateLeafRight) GLBs.

signal door_opened
signal door_closed
signal locked_door_approached

@export_enum("Swing", "Slide") var door_mode: int = 0
@export var is_locked: bool = false
@export var auto_close: bool = true
@export var auto_close_delay: float = 0.6
@export var open_duration: float = 0.75
@export var swing_angle_deg: float = 105.0
@export var slide_closed_x: float = 0.635
@export var slide_open_x: float = 1.82
@export var sfx_name: String = "elevator_doors"
@export var trigger_groups: PackedStringArray = PackedStringArray(["player"])

var is_open: bool = false

var _leaf_left: Node3D = null
var _leaf_right: Node3D = null
var _blocker_shape: CollisionShape3D = null
var _trigger: Area3D = null
var _occupants: Array[Node3D] = []
var _tween: Tween = null
var _close_token: int = 0

func _ready() -> void:
	if door_mode == 0:
		_leaf_left = find_child("DoorLeafLeft", true, false) as Node3D
		_leaf_right = find_child("DoorLeafRight", true, false) as Node3D
	else:
		_leaf_left = find_child("GateLeafLeft", true, false) as Node3D
		_leaf_right = find_child("GateLeafRight", true, false) as Node3D

	_blocker_shape = get_node_or_null("DoorBlocker/CollisionShape3D") as CollisionShape3D
	_trigger = get_node_or_null("ProximityTrigger") as Area3D
	if _trigger:
		_trigger.body_entered.connect(_on_trigger_body_entered)
		_trigger.body_exited.connect(_on_trigger_body_exited)

	_apply_instant_state(false)

func _is_qualifying_body(body: Node) -> bool:
	if not (body is Node3D):
		return false
	for grp in trigger_groups:
		if grp != "" and body.is_in_group(grp):
			return true
	if body is CharacterBody3D:
		var cb := body as CharacterBody3D
		if cb.name == "Player" or (cb.collision_layer & 2) != 0:
			return true
	return false

func _on_trigger_body_entered(body: Node3D) -> void:
	if not _is_qualifying_body(body):
		return
	if not _occupants.has(body):
		_occupants.append(body)
	_close_token += 1
	if is_locked:
		locked_door_approached.emit()
		return
	if not is_open:
		open_door()

func _on_trigger_body_exited(body: Node3D) -> void:
	if not _occupants.has(body):
		return
	_occupants.erase(body)
	if not auto_close or is_locked or not _occupants.is_empty():
		return
	_close_token += 1
	var token := _close_token
	await get_tree().create_timer(maxf(0.0, auto_close_delay)).timeout
	if not is_inside_tree() or token != _close_token:
		return
	if _occupants.is_empty() and not is_locked and is_open:
		close_door()

func open_door() -> void:
	if is_locked or is_open:
		return
	_close_token += 1
	is_open = true
	if _blocker_shape:
		_blocker_shape.set_deferred("disabled", true)
	_play_door_sfx()
	_animate_leaves(true)
	door_opened.emit()

func close_door() -> void:
	if not is_open:
		return
	_close_token += 1
	is_open = false
	if _blocker_shape:
		_blocker_shape.set_deferred("disabled", false)
	_play_door_sfx()
	_animate_leaves(false)
	door_closed.emit()

func set_locked(locked: bool) -> void:
	is_locked = locked
	if is_locked:
		if is_open:
			close_door()
	else:
		_prune_invalid_occupants()
		if not _occupants.is_empty() and not is_open:
			open_door()

func _prune_invalid_occupants() -> void:
	for i in range(_occupants.size() - 1, -1, -1):
		if not is_instance_valid(_occupants[i]):
			_occupants.remove_at(i)

func _animate_leaves(opening: bool) -> void:
	if _tween and _tween.is_valid():
		_tween.kill()
	_tween = create_tween().set_parallel(true)
	_tween.set_trans(Tween.TRANS_CUBIC)
	_tween.set_ease(Tween.EASE_OUT if opening else Tween.EASE_IN_OUT)

	var dur := maxf(0.05, open_duration)
	if door_mode == 0:
		var ang := deg_to_rad(swing_angle_deg)
		if _leaf_left:
			_tween.tween_property(_leaf_left, "rotation:y", -ang if opening else 0.0, dur)
		if _leaf_right:
			_tween.tween_property(_leaf_right, "rotation:y", ang if opening else 0.0, dur)
	else:
		var target_x := slide_open_x if opening else slide_closed_x
		if _leaf_left:
			_tween.tween_property(_leaf_left, "position:x", -target_x, dur)
		if _leaf_right:
			_tween.tween_property(_leaf_right, "position:x", target_x, dur)

func _apply_instant_state(opening: bool) -> void:
	is_open = opening
	if _blocker_shape:
		_blocker_shape.disabled = opening
	if door_mode == 0:
		var ang := deg_to_rad(swing_angle_deg)
		if _leaf_left:
			_leaf_left.rotation.y = -ang if opening else 0.0
		if _leaf_right:
			_leaf_right.rotation.y = ang if opening else 0.0
	else:
		var target_x := slide_open_x if opening else slide_closed_x
		if _leaf_left:
			_leaf_left.position.x = -target_x
		if _leaf_right:
			_leaf_right.position.x = target_x

func _play_door_sfx() -> void:
	if sfx_name == "":
		return
	var audio := get_node_or_null("/root/AudioManager")
	if audio and audio.has_method("play_sfx"):
		audio.play_sfx(sfx_name)
