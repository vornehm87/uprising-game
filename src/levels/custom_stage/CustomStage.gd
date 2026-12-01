extends Node3D

const TITLE_SCENE := "res://src/ui/MainMenu.tscn"

@onready var _loader: StageLayoutLoader = $StageLayoutLoader
@onready var _player: Player = $Player
@onready var _camera: IsoCamera3D = $IsoCamera3D


func _ready() -> void:
	if _loader:
		var spawn := _loader.get_player_spawn()
		if _player:
			_player.global_position = spawn
			_player.input_enabled = true
			if _camera:
				_camera.global_position = spawn + _camera.current_offset
				_camera.look_at(spawn + _camera.focus_offset, Vector3.UP)


func _unhandled_key_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel") and not event.is_echo():
		get_viewport().set_input_as_handled()
		get_tree().change_scene_to_file(TITLE_SCENE)
