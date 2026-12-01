class_name MainMenu
extends Node3D

## Cinematic Boot-to-Lobby 3D Main Menu:
## 1. Mnemonica Studios logo (5.0s) -> Photosensitivity Warning (5.0s)
## 2. Fade in to last-played character inside ascending dark elevator + eerie drone SFX
## 3. START click -> elevator brakes & doors open -> 3.0s walk-out to right side facing screen & slightly to their right
## 4. Main Menu UI fades in (Stages, Settings, Characters, Exit); Stages opens 10s Lore Loading Screen

const FLOOR_SHADER: Shader = preload("res://src/levels/test_arena/floor_tiles.gdshader")
const PLAYER_SCENE: PackedScene = preload("res://src/entities/player/models/ezio.glb")
const ELEVATOR_CAR_SCENE: PackedScene = preload("res://src/ui/assets/sanctum_elevator_car.glb")
const ELEVATOR_SHAFT_BAY_SCENE: PackedScene = preload("res://src/ui/assets/sanctum_elevator_shaft_bay.glb")
const MNEMONICA_STUDIO_LOGO: Texture2D = preload("res://reference/logos/mnemonica_studio_logo.jpg")

enum MenuState {
	BOOT_LOGO,
	BOOT_WARNING,
	ELEVATOR_ASCEND,
	ELEVATOR_ARRIVE,
	MENU_READY,
}

var state: MenuState = MenuState.BOOT_LOGO
var _elevator_speed: float = 3.2
var _shaft_bays: Array[Node3D] = []
const BAY_SPACING: float = 4.2
const BAY_COUNT: int = 8

# 3D nodes
var _camera: Camera3D = null
var _door_left: Node3D = null
var _door_right: Node3D = null
var _landing_light: SpotLight3D = null
var _elev_light: OmniLight3D = null
var _char_root: Node3D = null
var _char_anim: AnimationPlayer = null

# UI nodes
var _hud: CanvasLayer = null
var _black_fade: ColorRect = null
var _logo_overlay: Control = null
var _warning_overlay: Control = null
var _elev_prompt_box: Control = null
var _start_btn: Button = null
var _menu_panel: Control = null
var _mission_btn: Button = null
var _stages_btn: Button = null
var _settings_btn: Button = null
var _characters_btn: Button = null
var _exit_btn: Button = null
var _floor_readout: Label = null

# Modals
var _modal_backdrop: Control = null
var _settings_modal: PanelContainer = null
var _characters_modal: PanelContainer = null
var _master_slider: HSlider = null
var _sfx_slider: HSlider = null

const ELEVATOR_SHOT_DURATION: float = 10.0
const ELEVATOR_CAMERA_SHOTS: Array[Dictionary] = [
	{
		"name": "Exterior Glass Establishing",
		"pos_start": Vector3(-0.32, 1.48, 3.85),
		"pos_end": Vector3(-0.22, 1.42, 3.35),
		"look_start": Vector3(0.02, 1.18, -0.10),
		"look_end": Vector3(0.0, 1.24, -0.15),
		"fov": 38.0,
	},
	{
		"name": "Interior Low-Angle Hero",
		"pos_start": Vector3(-0.88, 0.58, 0.86),
		"pos_end": Vector3(-0.82, 0.92, 0.78),
		"look_start": Vector3(0.06, 1.12, -0.18),
		"look_end": Vector3(0.04, 1.32, -0.18),
		"fov": 42.0,
	},
	{
		"name": "Right-Side Profile Dolly",
		"pos_start": Vector3(0.94, 1.44, 0.56),
		"pos_end": Vector3(0.92, 1.38, 0.92),
		"look_start": Vector3(-0.04, 1.34, -0.18),
		"look_end": Vector3(0.0, 1.30, -0.15),
		"fov": 36.0,
	},
	{
		"name": "Upper-Left High-Angle",
		"pos_start": Vector3(-0.98, 2.28, 0.95),
		"pos_end": Vector3(-0.62, 2.22, 1.02),
		"look_start": Vector3(0.04, 1.18, -0.16),
		"look_end": Vector3(0.0, 1.12, -0.15),
		"fov": 44.0,
	},
	{
		"name": "Intimate Portrait Close-Up",
		"pos_start": Vector3(0.36, 1.56, 0.72),
		"pos_end": Vector3(0.48, 1.52, 1.02),
		"look_start": Vector3(0.0, 1.44, -0.15),
		"look_end": Vector3(-0.02, 1.38, -0.15),
		"fov": 32.0,
	},
]

var _cam_pos_target: Vector3 = Vector3(-0.28, 1.48, 3.85)
var _cam_look_target: Vector3 = Vector3(0.02, 1.18, -0.1)
var _cam_look_current: Vector3 = Vector3(0.02, 1.18, -0.1)
var _cam_fov_target: float = 38.0
var _elev_shot_index: int = 0
var _elev_shot_timer: float = 0.0
var _elev_height_m: float = 12.0
var _time_accum: float = 0.0

func _ready() -> void:
	_build_3d_elevator_scene()
	_build_ui_overlay()

	var force_menu := "--capture-menu" in OS.get_cmdline_user_args()
	var force_elev := "--capture-elevator" in OS.get_cmdline_user_args()
	var force_warn := "--capture-warning" in OS.get_cmdline_user_args()

	if force_warn:
		_run_capture_warning()
	elif force_elev:
		_run_capture_elevator()
	elif force_menu or GlobalEvents.has_played_boot_intro:
		_enter_menu_ready_instant()
		if force_menu:
			_run_capture_menu()
	else:
		_start_boot_sequence()

# ==============================================================================
# 3D ELEVATOR & SANCTUM LANDING SCENE
# ==============================================================================

func _build_3d_elevator_scene() -> void:
	var world_env := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.018, 0.02, 0.028, 1.0)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.18, 0.19, 0.24, 1.0)
	env.ambient_light_energy = 0.72
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.glow_enabled = true
	env.glow_intensity = 0.7
	env.glow_bloom = 0.2
	env.fog_enabled = true
	env.fog_light_color = Color(0.04, 0.03, 0.045, 1.0)
	env.fog_density = 0.028
	world_env.environment = env
	add_child(world_env)

	var dir_light := DirectionalLight3D.new()
	dir_light.rotation_degrees = Vector3(-42.0, 28.0, 0.0)
	dir_light.light_color = Color(0.75, 0.84, 1.0, 1.0)
	dir_light.light_energy = 0.55
	dir_light.shadow_enabled = true
	add_child(dir_light)

	var steel_dark := StandardMaterial3D.new()
	steel_dark.albedo_color = Color(0.09, 0.095, 0.12, 1.0)
	steel_dark.metallic = 0.6
	steel_dark.roughness = 0.48

	var crimson_glow := StandardMaterial3D.new()
	crimson_glow.albedo_color = Color(0.95, 0.22, 0.25, 1.0)
	crimson_glow.emission_enabled = true
	crimson_glow.emission = Color(1.0, 0.2, 0.26, 1.0)
	crimson_glow.emission_energy_multiplier = 2.6

	# 1. Elevator Car (authored in Three.js -> sanctum_elevator_car.glb)
	var car := ELEVATOR_CAR_SCENE.instantiate() as Node3D
	car.name = "ElevatorCar"
	add_child(car)

	_elev_light = OmniLight3D.new()
	_elev_light.position = Vector3(0.0, 2.45, 0.15)
	_elev_light.light_color = Color(1.0, 0.88, 0.82)
	_elev_light.light_energy = 2.1
	_elev_light.omni_range = 5.5
	car.add_child(_elev_light)

	_door_left = car.find_child("DoorLeft", true, false) as Node3D
	_door_right = car.find_child("DoorRight", true, false) as Node3D

	# 2. Scrolling Elevator Shaft Bays (authored in Three.js -> sanctum_elevator_shaft_bay.glb)
	var shaft_root := Node3D.new()
	shaft_root.name = "ElevatorShaft"
	add_child(shaft_root)

	for i in range(BAY_COUNT):
		var bay := ELEVATOR_SHAFT_BAY_SCENE.instantiate() as Node3D
		bay.name = "ShaftBay_%d" % i
		bay.position = Vector3(0.0, float(i - 3) * BAY_SPACING, 0.0)
		shaft_root.add_child(bay)
		_shaft_bays.append(bay)

	# 3. Destination Sanctum Landing Platform (outside doors Z = +1.4 .. +7.0)
	var landing := Node3D.new()
	landing.name = "SanctumLanding"
	add_child(landing)

	var floor_mat := ShaderMaterial.new()
	floor_mat.shader = FLOOR_SHADER
	var lfloor := MeshInstance3D.new()
	var lbox := BoxMesh.new()
	lbox.size = Vector3(12.0, 0.2, 6.2)
	lbox.material = floor_mat
	lfloor.mesh = lbox
	lfloor.position = Vector3(0.0, -0.1, 4.5)
	landing.add_child(lfloor)

	# Flanking gothic columns on the landing
	for px in [-2.6, 2.8]:
		_add_mesh_box(landing, "Col", Vector3(px, 1.8, 3.4), Vector3(0.6, 3.6, 0.6), steel_dark)
		_add_mesh_box(landing, "ColCap", Vector3(px, 3.5, 3.4), Vector3(0.68, 0.14, 0.68), crimson_glow)

	_landing_light = SpotLight3D.new()
	_landing_light.position = Vector3(1.4, 3.9, 5.2)
	_landing_light.look_at_from_position(Vector3(1.4, 3.9, 5.2), Vector3(1.12, 0.95, 3.15), Vector3.UP)
	_landing_light.light_color = Color(1.0, 0.9, 0.8)
	_landing_light.light_energy = 0.0
	_landing_light.spot_range = 10.0
	_landing_light.spot_angle = 42.0
	landing.add_child(_landing_light)

	# 4. Last-Played Character (Ezio) inside elevator facing +Z toward camera
	_char_root = Node3D.new()
	_char_root.name = "MenuCharacterRoot"
	_char_root.position = Vector3(0.0, 0.0, -0.15)
	add_child(_char_root)

	var char_instance := PLAYER_SCENE.instantiate()
	_char_root.add_child(char_instance)
	_char_anim = _find_animation_player(_char_root)
	if _char_anim:
		for clip in ["idle", "run"]:
			if _char_anim.has_animation(clip):
				var anim := _char_anim.get_animation(clip)
				if anim:
					anim.loop_mode = Animation.LOOP_LINEAR
		_char_anim.play("idle", 0.0, 1.0)

	# 5. Camera
	_camera = Camera3D.new()
	_camera.current = true
	_camera.fov = 38.0
	add_child(_camera)
	_camera.global_position = _cam_pos_target
	_camera.look_at(_cam_look_target, Vector3.UP)

func _add_mesh_box(parent: Node3D, node_name: String, pos: Vector3, sz: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.name = node_name
	mi.position = pos
	var bm := BoxMesh.new()
	bm.size = sz
	bm.material = mat
	mi.mesh = bm
	parent.add_child(mi)
	return mi

func _find_animation_player(node: Node) -> AnimationPlayer:
	if node is AnimationPlayer:
		return node
	for child in node.get_children():
		var found := _find_animation_player(child)
		if found:
			return found
	return null

# ==============================================================================
# 2D UI OVERLAYS (LOGO, WARNING, START PROMPT, MAIN MENU, MODALS)
# ==============================================================================

func _build_ui_overlay() -> void:
	_hud = CanvasLayer.new()
	_hud.name = "MenuHUD"
	add_child(_hud)

	var root := Control.new()
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_hud.add_child(root)

	# 1. Elevator Floor Readout + Center-Bottom START Prompt
	_elev_prompt_box = Control.new()
	_elev_prompt_box.set_anchors_preset(Control.PRESET_FULL_RECT)
	_elev_prompt_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_elev_prompt_box.visible = false
	root.add_child(_elev_prompt_box)

	var top_tag := VBoxContainer.new()
	top_tag.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_tag.offset_top = 34.0
	top_tag.alignment = BoxContainer.ALIGNMENT_CENTER
	top_tag.add_theme_constant_override("separation", 6)
	_elev_prompt_box.add_child(top_tag)

	var t_lbl := Label.new()
	t_lbl.text = "UPRISING : THE BLOOD SACRAMENT"
	t_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	t_lbl.add_theme_font_size_override("font_size", 32)
	t_lbl.add_theme_color_override("font_color", Color(0.95, 0.22, 0.26, 1.0))
	top_tag.add_child(t_lbl)

	_floor_readout = Label.new()
	_floor_readout.text = "ASCENDING SANCTUM HOIST // +012m"
	_floor_readout.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_floor_readout.add_theme_font_size_override("font_size", 14)
	_floor_readout.add_theme_color_override("font_color", Color(0.85, 0.78, 0.52, 1.0))
	top_tag.add_child(_floor_readout)

	_start_btn = _make_styled_button("▶  START", Vector2(280, 62), true)
	_start_btn.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_start_btn.offset_left = -140.0
	_start_btn.offset_top = -120.0
	_start_btn.offset_right = 140.0
	_start_btn.offset_bottom = -58.0
	_start_btn.add_theme_font_size_override("font_size", 22)
	_start_btn.pressed.connect(_on_elevator_start_pressed)
	_elev_prompt_box.add_child(_start_btn)

	# 2. Left-Side Main Menu UI (Stages, Settings, Characters, Exit) — fades in after 3s walkout
	_menu_panel = Control.new()
	_menu_panel.set_anchors_preset(Control.PRESET_LEFT_WIDE)
	_menu_panel.offset_left = 72.0
	_menu_panel.offset_top = 0.0
	_menu_panel.offset_right = 560.0
	_menu_panel.offset_bottom = 0.0
	_menu_panel.visible = false
	_menu_panel.modulate.a = 0.0
	root.add_child(_menu_panel)

	var m_vbox := VBoxContainer.new()
	m_vbox.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	m_vbox.offset_top = -250.0
	m_vbox.offset_bottom = 250.0
	m_vbox.offset_right = 440.0
	m_vbox.alignment = BoxContainer.ALIGNMENT_CENTER
	m_vbox.add_theme_constant_override("separation", 12)
	_menu_panel.add_child(m_vbox)

	var game_title := Label.new()
	game_title.text = "UPRISING:\nTHE BLOOD SACRAMENT"
	game_title.add_theme_font_size_override("font_size", 42)
	game_title.add_theme_color_override("font_color", Color(0.95, 0.2, 0.26, 1.0))
	game_title.add_theme_color_override("font_shadow_color", Color(0.0, 0.0, 0.0, 0.9))
	game_title.add_theme_constant_override("shadow_offset_x", 3)
	game_title.add_theme_constant_override("shadow_offset_y", 3)
	m_vbox.add_child(game_title)

	var game_sub := Label.new()
	game_sub.text = "SECTOR IV // SANCTUM LANDING"
	game_sub.add_theme_font_size_override("font_size", 15)
	game_sub.add_theme_color_override("font_color", Color(0.88, 0.78, 0.48, 1.0))
	m_vbox.add_child(game_sub)

	var btn_sep := Control.new()
	btn_sep.custom_minimum_size = Vector2(0, 12)
	m_vbox.add_child(btn_sep)

	_mission_btn = _make_styled_button("▶  MISSION 1 — THE RIVER ROAD", Vector2(330, 56), true)
	_mission_btn.pressed.connect(_on_mission_pressed)
	m_vbox.add_child(_mission_btn)

	_stages_btn = _make_styled_button("▶  OPERATION MAP", Vector2(310, 50), false)
	_stages_btn.pressed.connect(_on_stages_pressed)
	m_vbox.add_child(_stages_btn)

	_settings_btn = _make_styled_button("⚙  SETTINGS", Vector2(310, 50), false)
	_settings_btn.pressed.connect(func(): _open_modal(_settings_modal))
	m_vbox.add_child(_settings_btn)

	_characters_btn = _make_styled_button("◈  CHARACTERS", Vector2(310, 50), false)
	_characters_btn.pressed.connect(func(): _open_modal(_characters_modal))
	m_vbox.add_child(_characters_btn)

	_exit_btn = _make_styled_button("✕  EXIT", Vector2(310, 50), false)
	_exit_btn.pressed.connect(_on_exit_pressed)
	m_vbox.add_child(_exit_btn)

	# 3. Settings & Characters Modals
	_build_modals(root)

	# 4. Boot Overlays (Mnemonica Studios Logo + Photosensitivity Warning) + Black Fade
	_black_fade = ColorRect.new()
	_black_fade.set_anchors_preset(Control.PRESET_FULL_RECT)
	_black_fade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_black_fade.color = Color(0.0, 0.0, 0.0, 1.0)
	root.add_child(_black_fade)

	_build_logo_overlay(root)
	_build_warning_overlay(root)

func _build_logo_overlay(root: Control) -> void:
	_logo_overlay = Control.new()
	_logo_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_logo_overlay.visible = false
	_logo_overlay.modulate.a = 0.0
	root.add_child(_logo_overlay)

	var bg := ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = Color(0.0, 0.0, 0.0, 1.0)
	_logo_overlay.add_child(bg)

	var viewport_size: Vector2 = get_viewport().get_visible_rect().size
	var logo_width := minf(760.0, viewport_size.x * 0.82)
	var logo_height := logo_width * float(MNEMONICA_STUDIO_LOGO.get_height()) / float(MNEMONICA_STUDIO_LOGO.get_width())

	var center := VBoxContainer.new()
	center.set_anchors_preset(Control.PRESET_CENTER)
	center.offset_left = -logo_width * 0.5 - 24.0
	center.offset_top = -(logo_height + 52.0) * 0.5
	center.offset_right = logo_width * 0.5 + 24.0
	center.offset_bottom = (logo_height + 52.0) * 0.5
	center.alignment = BoxContainer.ALIGNMENT_CENTER
	center.add_theme_constant_override("separation", 18)
	_logo_overlay.add_child(center)

	var logo_rect := TextureRect.new()
	logo_rect.texture = MNEMONICA_STUDIO_LOGO
	logo_rect.custom_minimum_size = Vector2(logo_width, logo_height)
	logo_rect.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	logo_rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	logo_rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	center.add_child(logo_rect)

	var tag := Label.new()
	tag.text = "PRESENTS"
	tag.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	tag.add_theme_font_size_override("font_size", 15)
	tag.add_theme_color_override("font_color", Color(0.85, 0.25, 0.3, 0.9))
	center.add_child(tag)

func _build_warning_overlay(root: Control) -> void:
	_warning_overlay = Control.new()
	_warning_overlay.set_anchors_preset(Control.PRESET_FULL_RECT)
	_warning_overlay.visible = false
	_warning_overlay.modulate.a = 0.0
	root.add_child(_warning_overlay)

	var bg := ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = Color(0.067, 0.067, 0.067, 1.0)
	_warning_overlay.add_child(bg)

	var center := VBoxContainer.new()
	center.set_anchors_preset(Control.PRESET_CENTER)
	center.offset_left = -580.0
	center.offset_top = -220.0
	center.offset_right = 580.0
	center.offset_bottom = 220.0
	center.alignment = BoxContainer.ALIGNMENT_CENTER
	center.add_theme_constant_override("separation", 22)
	_warning_overlay.add_child(center)

	var hdr := Label.new()
	hdr.text = "Warning: please read before playing"
	hdr.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hdr.add_theme_font_size_override("font_size", 34)
	hdr.add_theme_color_override("font_color", Color(1.0, 1.0, 1.0, 1.0))
	center.add_child(hdr)

	var p1 := Label.new()
	p1.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	p1.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	p1.add_theme_font_size_override("font_size", 19)
	p1.add_theme_color_override("font_color", Color(0.76, 0.76, 0.76, 1.0))
	p1.text = "Some users may experience a sudden seizure when viewing video content, including flashes of light or in-game graphics. Some people may experience epilepsy while playing games, including those without prior epileptic medical history. If you or your family has a history of epilepsy, please consult your doctor before playing this game. If you experience any of the following symptoms while playing, please stop and immediately consult your doctor before playing again: eye pain; migraine; cramps; impaired consciousness (such as fainting)."
	center.add_child(p1)

	var p2 := Label.new()
	p2.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	p2.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	p2.add_theme_font_size_override("font_size", 19)
	p2.add_theme_color_override("font_color", Color(0.76, 0.76, 0.76, 1.0))
	p2.text = "In addition to the above symptoms, please stop playing immediately when you experience headaches, dizziness, nausea, or motion sickness-like symptoms, or discomfort in certain parts of your body. If symptoms do not subside after stopping the game, please seek medical attention immediately."
	center.add_child(p2)

func _build_modals(root: Control) -> void:
	_modal_backdrop = Control.new()
	_modal_backdrop.visible = false
	_modal_backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.add_child(_modal_backdrop)

	var dim := ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = Color(0.02, 0.022, 0.032, 0.8)
	_modal_backdrop.add_child(dim)

	# Settings Modal
	_settings_modal = _make_modal_shell("SETTINGS & CONTROLS", Vector2(540, 420))
	_modal_backdrop.add_child(_settings_modal)
	var s_body := _settings_modal.get_node("Margin/VBox/Body") as VBoxContainer

	var m_row := HBoxContainer.new()
	m_row.add_theme_constant_override("separation", 14)
	s_body.add_child(m_row)
	var m_lbl := Label.new()
	m_lbl.text = "MASTER VOLUME"
	m_lbl.custom_minimum_size = Vector2(150, 0)
	m_row.add_child(m_lbl)
	_master_slider = HSlider.new()
	_master_slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_master_slider.min_value = 0.0
	_master_slider.max_value = 1.0
	_master_slider.step = 0.05
	_master_slider.value = AudioManager.master_volume
	_master_slider.value_changed.connect(func(v: float): AudioManager.set_master_volume(v))
	m_row.add_child(_master_slider)

	var sx_row := HBoxContainer.new()
	sx_row.add_theme_constant_override("separation", 14)
	s_body.add_child(sx_row)
	var sx_lbl := Label.new()
	sx_lbl.text = "SFX VOLUME"
	sx_lbl.custom_minimum_size = Vector2(150, 0)
	sx_row.add_child(sx_lbl)
	_sfx_slider = HSlider.new()
	_sfx_slider.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_sfx_slider.min_value = 0.0
	_sfx_slider.max_value = 1.0
	_sfx_slider.step = 0.05
	_sfx_slider.value = AudioManager.sfx_volume
	_sfx_slider.value_changed.connect(func(v: float): AudioManager.set_sfx_volume(v))
	sx_row.add_child(_sfx_slider)

	var ctrl_txt := Label.new()
	ctrl_txt.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	ctrl_txt.add_theme_font_size_override("font_size", 13)
	ctrl_txt.add_theme_color_override("font_color", Color(0.82, 0.85, 0.9, 1.0))
	ctrl_txt.text = "\nCOMBAT CONTROLS:\n• [W/A/S/D] Move   • [LMB/J] 3-Hit Combo\n• [RMB/K] Defensive Parry   • [SPACE/SHIFT] Dash (Perfect Dodge with precise timing)\n• [Q] Overclock when Stim is full   • [C] Toggle Camera POV\n\nTHE RIVER ROAD:\nReach the Seine. Use [E] to spend your field dose.\n\nOPERATION MAP OBJECTIVES:\n1. Purge all 12 Hostiles\n2. Die no more than 1 time\n3. Die no more than 2 times\n(Stage ends in Defeat if character dies 3 times!)"
	s_body.add_child(ctrl_txt)

	# Characters Modal
	_characters_modal = _make_modal_shell("OPERATIVES // SEVERED SCIONS", Vector2(540, 360))
	_modal_backdrop.add_child(_characters_modal)
	var c_body := _characters_modal.get_node("Margin/VBox/Body") as VBoxContainer

	var ezio_card := PanelContainer.new()
	ezio_card.add_theme_stylebox_override("panel", _make_box_style(Color(0.2, 0.06, 0.09, 0.95), Color(1.0, 0.78, 0.3, 1.0), 3, 2, 2, 2, 4))
	c_body.add_child(ezio_card)
	var bm := MarginContainer.new()
	bm.add_theme_constant_override("margin_left", 14)
	bm.add_theme_constant_override("margin_right", 14)
	bm.add_theme_constant_override("margin_top", 10)
	bm.add_theme_constant_override("margin_bottom", 10)
	ezio_card.add_child(bm)
	var bl := Label.new()
	bl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	bl.text = "◈  EZIO AUDITORE — MASTER ASSASSIN  [ACTIVE]\nWeapon: Dual Hidden Blades & Florentine Arts\nLethal 3-hit assassin combo, Eagle Shadow-Step dash & Helion Overclock."
	bl.add_theme_color_override("font_color", Color(0.98, 0.94, 0.88, 1.0))
	bm.add_child(bl)

	var lock_lbl := Label.new()
	lock_lbl.text = "❖  MORE OPERATIVES UNLOCKABLE IN FUTURE ACTS"
	lock_lbl.add_theme_font_size_override("font_size", 13)
	lock_lbl.add_theme_color_override("font_color", Color(0.62, 0.65, 0.72, 1.0))
	c_body.add_child(lock_lbl)

func _make_modal_shell(title_text: String, min_size: Vector2) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.visible = false
	panel.custom_minimum_size = min_size
	panel.set_anchors_preset(Control.PRESET_CENTER)
	panel.offset_left = -min_size.x * 0.5
	panel.offset_top = -min_size.y * 0.5
	panel.offset_right = min_size.x * 0.5
	panel.offset_bottom = min_size.y * 0.5
	panel.add_theme_stylebox_override("panel", _make_box_style(Color(0.06, 0.065, 0.09, 0.97), Color(0.85, 0.22, 0.28, 0.9), 2, 2, 2, 2, 6))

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
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title.add_theme_font_size_override("font_size", 20)
	title.add_theme_color_override("font_color", Color(1.0, 0.85, 0.35, 1.0))
	v.add_child(title)

	var body := VBoxContainer.new()
	body.name = "Body"
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 10)
	v.add_child(body)

	var close := _make_styled_button("CLOSE", Vector2(140, 40), false)
	close.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	close.pressed.connect(_close_modals)
	v.add_child(close)
	return panel

func _make_styled_button(btn_text: String, min_sz: Vector2, primary: bool) -> Button:
	var btn := Button.new()
	btn.text = btn_text
	btn.custom_minimum_size = min_sz
	btn.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	btn.add_theme_font_size_override("font_size", 18 if primary else 16)
	if primary:
		btn.add_theme_stylebox_override("normal", _make_box_style(Color(0.28, 0.07, 0.1, 0.94), Color(0.92, 0.24, 0.3, 1.0), 3, 2, 2, 2, 4))
		btn.add_theme_stylebox_override("hover", _make_box_style(Color(0.46, 0.11, 0.15, 0.98), Color(1.0, 0.65, 0.35, 1.0), 3, 2, 2, 2, 4))
		btn.add_theme_stylebox_override("pressed", _make_box_style(Color(0.22, 0.05, 0.08, 1.0), Color(1.0, 0.8, 0.4, 1.0), 3, 2, 2, 2, 4))
		btn.add_theme_color_override("font_color", Color(1.0, 0.94, 0.9, 1.0))
	else:
		btn.add_theme_stylebox_override("normal", _make_box_style(Color(0.1, 0.11, 0.15, 0.92), Color(0.42, 0.46, 0.56, 0.85), 2, 2, 2, 2, 4))
		btn.add_theme_stylebox_override("hover", _make_box_style(Color(0.18, 0.2, 0.26, 0.98), Color(0.75, 0.8, 0.9, 1.0), 2, 2, 2, 2, 4))
		btn.add_theme_stylebox_override("pressed", _make_box_style(Color(0.08, 0.09, 0.12, 1.0), Color(0.9, 0.35, 0.4, 1.0), 2, 2, 2, 2, 4))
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

# ==============================================================================
# CINEMATIC SEQUENCE: LOGO (5s) -> WARNING (5s) -> ELEVATOR -> 3s WALKOUT -> UI
# ==============================================================================

func _start_boot_sequence() -> void:
	state = MenuState.BOOT_LOGO
	_elevator_speed = 3.2
	_black_fade.color.a = 1.0
	_elev_prompt_box.visible = false
	_menu_panel.visible = false

	# 1. Mnemonica Studios Logo (5.0s total: 0.9s fade in, 3.2s hold, 0.9s fade out)
	_logo_overlay.visible = true
	_logo_overlay.modulate.a = 0.0
	var logo_tw := create_tween()
	logo_tw.tween_property(_logo_overlay, "modulate:a", 1.0, 0.9)
	logo_tw.tween_interval(3.2)
	logo_tw.tween_property(_logo_overlay, "modulate:a", 0.0, 0.9)
	await logo_tw.finished
	if not is_inside_tree():
		return
	_logo_overlay.visible = false

	# 2. Epilepsy / Photosensitivity Warning (5.0s total: 0.6s fade in, 3.8s hold, 0.6s fade out)
	state = MenuState.BOOT_WARNING
	_warning_overlay.visible = true
	_warning_overlay.modulate.a = 0.0
	var warn_tw := create_tween()
	warn_tw.tween_property(_warning_overlay, "modulate:a", 1.0, 0.6)
	warn_tw.tween_interval(3.8)
	warn_tw.tween_property(_warning_overlay, "modulate:a", 0.0, 0.6)
	await warn_tw.finished
	if not is_inside_tree():
		return
	_warning_overlay.visible = false

	GlobalEvents.has_played_boot_intro = true
	_enter_elevator_ascend()

func _apply_elevator_shot(index: int, snap: bool) -> void:
	if ELEVATOR_CAMERA_SHOTS.is_empty():
		return
	_elev_shot_index = posmod(index, ELEVATOR_CAMERA_SHOTS.size())
	_elev_shot_timer = 0.0
	var shot := ELEVATOR_CAMERA_SHOTS[_elev_shot_index]
	_cam_pos_target = shot["pos_start"]
	_cam_look_target = shot["look_start"]
	_cam_fov_target = shot["fov"]
	if snap and _camera:
		_camera.global_position = _cam_pos_target
		_cam_look_current = _cam_look_target
		_camera.fov = _cam_fov_target
		_camera.look_at(_cam_look_current, Vector3.UP)

func _enter_elevator_ascend() -> void:
	state = MenuState.ELEVATOR_ASCEND
	_elevator_speed = 3.2
	_apply_elevator_shot(0, true)
	_elev_prompt_box.visible = true
	_elev_prompt_box.modulate.a = 0.0
	_start_btn.visible = true
	_start_btn.disabled = false

	AudioManager.play_ambient("elevator_hum_loop", -5.0)

	var fade_in := create_tween().set_parallel(true)
	fade_in.tween_property(_black_fade, "color:a", 0.0, 0.9)
	fade_in.tween_property(_elev_prompt_box, "modulate:a", 1.0, 1.1).set_delay(0.35)

func _on_elevator_start_pressed() -> void:
	if state != MenuState.ELEVATOR_ASCEND:
		return
	state = MenuState.ELEVATOR_ARRIVE
	AudioManager.play_sfx("ui_click")
	_start_btn.disabled = true

	if _elev_shot_index != 0:
		_cam_pos_target = Vector3(-0.28, 1.48, 3.85)
		_cam_look_target = Vector3(0.02, 1.18, -0.10)
		_cam_fov_target = 38.0
		if _camera:
			_camera.global_position = _cam_pos_target
			_cam_look_current = _cam_look_target
			_camera.fov = _cam_fov_target
			_camera.look_at(_cam_look_current, Vector3.UP)
	else:
		_cam_fov_target = 38.0

	var hide_prompt := create_tween()
	hide_prompt.tween_property(_elev_prompt_box, "modulate:a", 0.0, 0.35)
	hide_prompt.tween_callback(func(): _elev_prompt_box.visible = false)

	# 1. Elevator slows to a stop + eerie metallic arrival chime + fade out elevator drone
	AudioManager.stop_ambient(0.7)
	var decel_tw := create_tween()
	decel_tw.tween_property(self, "_elevator_speed", 0.0, 0.85).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	await decel_tw.finished
	if not is_inside_tree():
		return

	AudioManager.play_sfx("elevator_stop", 0.0, 1.5)
	await get_tree().create_timer(0.25).timeout

	# 2. Open sliding elevator doors + brighten landing spotlight
	AudioManager.play_sfx("elevator_doors", 0.03, 0.0)
	var door_tw := create_tween().set_parallel(true)
	if _door_left:
		door_tw.tween_property(_door_left, "position:x", -1.95, 0.65).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	if _door_right:
		door_tw.tween_property(_door_right, "position:x", 1.95, 0.65).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	door_tw.tween_property(_landing_light, "light_energy", 3.4, 0.8)

	# Camera shifts back/left to frame the Sanctum Landing with character on the right
	_cam_pos_target = Vector3(-0.35, 1.44, 6.20)
	_cam_look_target = Vector3(-0.08, 1.15, 2.85)
	_cam_fov_target = 38.0
	await get_tree().create_timer(0.25).timeout

	# 3. Character walks out for 3.0 seconds toward the right side of the screen
	if _char_anim and _char_anim.has_animation("run"):
		_char_anim.play("run", 0.16, 0.66)

	var walk_tw := create_tween()
	walk_tw.tween_property(_char_root, "position", Vector3(0.18, 0.0, 1.65), 1.35).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	walk_tw.parallel().tween_property(_char_root, "rotation:y", deg_to_rad(18.0), 1.35)
	# Continue diagonally to right side of screen (X = +1.15, Z = +3.18), then face camera & slightly to her own right (-26 deg)
	walk_tw.tween_property(_char_root, "position", Vector3(1.15, 0.0, 3.18), 1.35).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_OUT)
	walk_tw.parallel().tween_property(_char_root, "rotation:y", deg_to_rad(-26.0), 1.35)
	walk_tw.tween_interval(0.30)
	await walk_tw.finished
	if not is_inside_tree():
		return

	# Settle into confident posed stance facing screen & slightly to her right
	_apply_lobby_pose(true)

	# 4. Fade in Main Menu UI (Stages, Settings, Characters, Exit)
	state = MenuState.MENU_READY
	_menu_panel.visible = true
	_menu_panel.modulate.a = 0.0
	var ui_tw := create_tween()
	ui_tw.tween_property(_menu_panel, "modulate:a", 1.0, 0.65).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_OUT)

func _apply_lobby_pose(smooth: bool) -> void:
	if _char_anim and _char_anim.has_animation("idle"):
		_char_anim.play("idle", 0.22 if smooth else 0.0, 1.0)
	var skel := _find_skeleton(_char_root)
	if not skel:
		return
	var targets := [
		[["Chest", "上半身"], Vector3(0.03, 0.14, 0.0)],
		[["Head", "頭"], Vector3(0.06, -0.10, 0.02)],
		[["UpperArm.L", "腕.L"], Vector3(-0.32, -0.10, -0.06)],
		[["LowerArm.L", "ひじ.L"], Vector3(-0.42, -0.12, 0.0)],
		[["UpperArm.R", "腕.R"], Vector3(0.14, 0.05, 0.06)],
		[["LowerArm.R", "ひじ.R"], Vector3(-0.24, 0.05, 0.0)],
	]
	if smooth:
		await get_tree().create_timer(0.18).timeout
		if not is_inside_tree() or not is_instance_valid(skel):
			return
	if _char_anim:
		_char_anim.stop()
	for entry in targets:
		var b_idx: int = -1
		for bname in entry[0]:
			b_idx = skel.find_bone(bname)
			if b_idx != -1:
				break
		if b_idx != -1:
			var cur := skel.get_bone_pose_rotation(b_idx)
			var dest := cur * Quaternion.from_euler(entry[1])
			if smooth:
				var tw := create_tween()
				tw.tween_method(func(t: float):
					if is_instance_valid(skel):
						skel.set_bone_pose_rotation(b_idx, cur.slerp(dest, t))
				, 0.0, 1.0, 0.45).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
			else:
				skel.set_bone_pose_rotation(b_idx, dest)

func _find_skeleton(node: Node) -> Skeleton3D:
	if node is Skeleton3D:
		return node
	for child in node.get_children():
		var found := _find_skeleton(child)
		if found:
			return found
	return null

func _enter_menu_ready_instant() -> void:
	state = MenuState.MENU_READY
	_elevator_speed = 0.0
	_black_fade.color.a = 0.0
	_logo_overlay.visible = false
	_warning_overlay.visible = false
	_elev_prompt_box.visible = false
	if _door_left:
		_door_left.position.x = -1.95
	if _door_right:
		_door_right.position.x = 1.95
	_landing_light.light_energy = 3.4
	_char_root.position = Vector3(1.15, 0.0, 3.18)
	_char_root.rotation.y = deg_to_rad(-26.0)
	_cam_pos_target = Vector3(-0.35, 1.44, 6.20)
	_cam_look_target = Vector3(-0.08, 1.15, 2.85)
	_cam_fov_target = 38.0
	_cam_look_current = _cam_look_target
	_camera.global_position = _cam_pos_target
	_camera.fov = _cam_fov_target
	_camera.look_at(_cam_look_current, Vector3.UP)
	_apply_lobby_pose(false)
	_menu_panel.visible = true
	_menu_panel.modulate.a = 1.0

func _process(delta: float) -> void:
	_time_accum += delta

	# Scroll shaft bays downward while ascending
	if _elevator_speed > 0.001:
		_elev_height_m += _elevator_speed * delta
		if _floor_readout:
			_floor_readout.text = "ASCENDING SANCTUM HOIST // +%03dm" % int(_elev_height_m)
		var min_y := -3.0 * BAY_SPACING
		var total_span := float(BAY_COUNT) * BAY_SPACING
		for bay in _shaft_bays:
			bay.position.y -= _elevator_speed * delta
			if bay.position.y < min_y - BAY_SPACING * 0.5:
				bay.position.y += total_span

	# Subtle eerie overhead flicker while ascending
	if _elev_light:
		if state == MenuState.ELEVATOR_ASCEND:
			_elev_light.light_energy = 1.95 + sin(_time_accum * 11.0) * 0.14 + sin(_time_accum * 29.0) * 0.06
		else:
			_elev_light.light_energy = lerpf(_elev_light.light_energy, 1.6, clampf(4.0 * delta, 0.0, 1.0))

	# Camera sequencing (10s interval showcase while ascending) + subtle elevator vibration
	if _camera:
		var shake := Vector3.ZERO
		if _elevator_speed > 0.2:
			shake = Vector3(sin(_time_accum * 22.0) * 0.004, cos(_time_accum * 31.0) * 0.005, 0.0)
		if state == MenuState.ELEVATOR_ASCEND and not ELEVATOR_CAMERA_SHOTS.is_empty():
			_elev_shot_timer += delta
			if _elev_shot_timer >= ELEVATOR_SHOT_DURATION:
				_apply_elevator_shot((_elev_shot_index + 1) % ELEVATOR_CAMERA_SHOTS.size(), true)
			else:
				var shot := ELEVATOR_CAMERA_SHOTS[_elev_shot_index]
				var u := smoothstep(0.0, 1.0, clampf(_elev_shot_timer / ELEVATOR_SHOT_DURATION, 0.0, 1.0))
				_cam_pos_target = (shot["pos_start"] as Vector3).lerp(shot["pos_end"] as Vector3, u)
				_cam_look_target = (shot["look_start"] as Vector3).lerp(shot["look_end"] as Vector3, u)
				_cam_fov_target = shot["fov"]
			_camera.global_position = _cam_pos_target + shake
			_cam_look_current = _cam_look_target
			_camera.fov = _cam_fov_target
			_camera.look_at(_cam_look_current, Vector3.UP)
		else:
			_camera.global_position = _camera.global_position.lerp(_cam_pos_target + shake, clampf(3.6 * delta, 0.0, 1.0))
			_cam_look_current = _cam_look_current.lerp(_cam_look_target, clampf(3.6 * delta, 0.0, 1.0))
			_camera.fov = lerpf(_camera.fov, _cam_fov_target, clampf(3.6 * delta, 0.0, 1.0))
			_camera.look_at(_cam_look_current, Vector3.UP)

func _on_mission_pressed() -> void:
	AudioManager.play_sfx("ui_click")
	AudioManager.stop_ambient(0.3)
	GlobalEvents.save_profile()
	GlobalEvents.transition_with_loading_screen(get_tree(), "res://src/levels/river_road/RiverRoad.tscn")

func _on_stages_pressed() -> void:
	AudioManager.play_sfx("ui_click")
	AudioManager.stop_ambient(0.3)
	GlobalEvents.save_profile()
	GlobalEvents.transition_with_loading_screen(get_tree(), "res://src/ui/StageSelectMap.tscn")

func _on_exit_pressed() -> void:
	AudioManager.play_sfx("ui_click")
	AudioManager.stop_ambient(0.2)
	GlobalEvents.save_profile()
	get_tree().quit()

func _open_modal(modal: PanelContainer) -> void:
	AudioManager.play_sfx("ui_click")
	_settings_modal.visible = false
	_characters_modal.visible = false
	_modal_backdrop.visible = true
	modal.visible = true

func _close_modals() -> void:
	AudioManager.play_sfx("ui_click")
	_modal_backdrop.visible = false
	_settings_modal.visible = false
	_characters_modal.visible = false

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.is_echo() and event.keycode == KEY_ESCAPE:
		if _modal_backdrop and _modal_backdrop.visible:
			_close_modals()

# ==============================================================================
# AUTOMATED VISUAL QA CAPTURE HOOKS
# ==============================================================================

func _run_capture_warning() -> void:
	_black_fade.color.a = 0.0
	_logo_overlay.visible = false
	_warning_overlay.visible = true
	_warning_overlay.modulate.a = 1.0
	for _i in range(6):
		await get_tree().process_frame
	get_viewport().get_texture().get_image().save_png("C:/Users/user/.gemini/antigravity/brain/4f741542-e9c4-4a23-a826-7ebd5802db7c/boot_warning_preview.png")
	print("CAPTURE_WARNING_SAVED")
	get_tree().quit(0)

func _run_capture_elevator() -> void:
	_black_fade.color.a = 0.0
	_logo_overlay.visible = false
	_warning_overlay.visible = false
	_elev_prompt_box.visible = true
	_elev_prompt_box.modulate.a = 1.0
	for _i in range(10):
		await get_tree().process_frame
	get_viewport().get_texture().get_image().save_png("C:/Users/user/.gemini/antigravity/brain/4f741542-e9c4-4a23-a826-7ebd5802db7c/elevator_ascend_preview.png")
	print("CAPTURE_ELEVATOR_SAVED")
	get_tree().quit(0)

func _run_capture_menu() -> void:
	for _i in range(12):
		await get_tree().process_frame
	get_viewport().get_texture().get_image().save_png("C:/Users/user/.gemini/antigravity/brain/4f741542-e9c4-4a23-a826-7ebd5802db7c/main_menu_posed_preview.png")
	print("CAPTURE_MENU_SAVED")
	get_tree().quit(0)
