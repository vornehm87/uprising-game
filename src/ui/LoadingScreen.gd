extends Control

## Scene loading screen with live threaded ResourceLoader progress and randomized archive lore.

const LORE_ENTRIES: Array[String] = [
	"YEAR 2037 — Neo-Feudal France is partitioned beneath Navarre-Aegis spire leases. Debt-bonded workers wear biometric Helion collars that shock at the slightest heartbeat spike.",
	"HELION-CHRISM — Refined crimson serum injected directly into the spinal shunt. It pushes human reflexes past lethal thresholds at the cost of cellular fracture.",
	"SEVERED SCIONS — Disowned noble duelists stripped of family sigils after defying Corporate Tribunals. Their fractured rapiers still carry royal neural tuning.",
	"SECTOR IV: THE DEBT FOUNDRY — Every hour of overtime smelted in the lower furnaces shaves seconds off a serf's hereditary bond. Few survive long enough to buy back their names.",
	"CHAMBER II: THE BLOOD CONDUIT — Pressurized aqueducts ferry refined crimson coolant from the lower slaughter-vats upward to the Sanctum Spire's gilded cooling towers.",
	"AEGIS ENFORCEMENT — Compliance units do not arrest defectors; they erase biometric registry keys on sight so the corpse drops off corporate ledgers cleanly.",
	"PAQUITO OF THE IRON PIT — Before Navarre-Aegis annexed the frontier fighting rings, the bare-knuckle champion forged his Champ Stance against cybernetic enforcers bare-handed.",
	"PERFECT DODGE DILATION — When a Scion slips inside a lethal blow within sixteen hundredths of a second, overclocked optic nerves stretch combat perception into crystal slow-motion.",
	"PARRY COUNTER — Deflecting an iron pipe or shock maul at the apex of its arc shatters the attacker's kinetic posture, exposing every bone to a lethal counter-thrust.",
	"SANCTUM ELEVATOR — The central hoist runs strictly one way for bonded laborers. Only challengers who silence all three chambers earn passage back into the upper skyline.",
]

var _target_scene_path: String = ""
var _load_error: bool = false
var _load_started: bool = false
var _done: bool = false

var _progress_bar: ProgressBar = null
var _pct_label: Label = null
var _status_label: Label = null
var _lore_text: Label = null
var _emblem_ctrl: Control = null
var _fade_rect: ColorRect = null

func _ready() -> void:
	_target_scene_path = GlobalEvents.pending_load_scene
	_build_ui()
	_status_label.text = "PREPARING SCENE LOAD..."

	var fade_in := create_tween()
	_fade_rect.color.a = 1.0
	fade_in.tween_property(_fade_rect, "color:a", 0.0, 0.45)
	await fade_in.finished

	var request_error := ResourceLoader.load_threaded_request(_target_scene_path, "PackedScene", true)
	if request_error != OK and request_error != ERR_BUSY:
		_show_load_error("Could not start loading %s (error %d)." % [_target_scene_path, request_error])
		return
	_load_started = true
	_status_label.text = "LOADING SCENE: %s" % _target_scene_path.get_file().get_basename().replace("_", " ").to_upper()

func _build_ui() -> void:
	var bg := ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = Color(0.032, 0.034, 0.048, 1.0)
	add_child(bg)

	# Rotating crimson diamond emblem in the upper center
	var emblem_script := GDScript.new()
	emblem_script.source_code = """extends Control
var t: float = 0.0
func _process(delta: float) -> void:
	t += delta
	queue_redraw()
func _draw() -> void:
	var c := size * 0.5
	var r1 := 48.0 + sin(t * 2.5) * 3.0
	var r2 := 30.0
	var pts1 := PackedVector2Array()
	var pts2 := PackedVector2Array()
	for i in range(5):
		var a1 := t * 0.85 + float(i) * PI * 0.5
		var a2 := -t * 1.25 + float(i) * PI * 0.5
		pts1.append(c + Vector2(cos(a1), sin(a1)) * r1)
		pts2.append(c + Vector2(cos(a2), sin(a2)) * r2)
	draw_polyline(pts1, Color(0.95, 0.22, 0.28, 0.85), 2.5, true)
	draw_polyline(pts2, Color(1.0, 0.82, 0.3, 0.9), 2.0, true)
	draw_circle(c, 5.0, Color(1.0, 0.3, 0.35, 0.95))
"""
	emblem_script.reload()

	var center_box := VBoxContainer.new()
	center_box.set_anchors_preset(Control.PRESET_CENTER)
	center_box.offset_left = -360.0
	center_box.offset_top = -170.0
	center_box.offset_right = 360.0
	center_box.offset_bottom = 80.0
	center_box.alignment = BoxContainer.ALIGNMENT_CENTER
	center_box.add_theme_constant_override("separation", 14)
	add_child(center_box)

	_emblem_ctrl = Control.new()
	_emblem_ctrl.custom_minimum_size = Vector2(140, 140)
	_emblem_ctrl.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_emblem_ctrl.set_script(emblem_script)
	center_box.add_child(_emblem_ctrl)

	var title_lbl := Label.new()
	title_lbl.text = "UPRISING : THE BLOOD SACRAMENT"
	title_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	title_lbl.add_theme_font_size_override("font_size", 24)
	title_lbl.add_theme_color_override("font_color", Color(0.95, 0.85, 0.55, 1.0))
	center_box.add_child(title_lbl)

	_status_label = Label.new()
	_status_label.text = "PREPARING SCENE LOAD..."
	_status_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_status_label.add_theme_font_size_override("font_size", 14)
	_status_label.add_theme_color_override("font_color", Color(0.75, 0.8, 0.88, 1.0))
	center_box.add_child(_status_label)

	# Bottom Lore + Progress Bar Container
	var bottom_margin := MarginContainer.new()
	bottom_margin.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	bottom_margin.offset_top = -220.0
	bottom_margin.add_theme_constant_override("margin_left", 90)
	bottom_margin.add_theme_constant_override("margin_right", 90)
	bottom_margin.add_theme_constant_override("margin_bottom", 42)
	add_child(bottom_margin)

	var bottom_v := VBoxContainer.new()
	bottom_v.add_theme_constant_override("separation", 14)
	bottom_margin.add_child(bottom_v)

	# Lore Card
	var lore_panel := PanelContainer.new()
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.055, 0.058, 0.08, 0.92)
	sb.border_color = Color(0.82, 0.22, 0.28, 0.75)
	sb.border_width_left = 3
	sb.border_width_top = 1
	sb.border_width_right = 1
	sb.border_width_bottom = 1
	sb.corner_radius_top_left = 4
	sb.corner_radius_top_right = 4
	sb.corner_radius_bottom_right = 4
	sb.corner_radius_bottom_left = 4
	lore_panel.add_theme_stylebox_override("panel", sb)
	bottom_v.add_child(lore_panel)

	var lm := MarginContainer.new()
	lm.add_theme_constant_override("margin_left", 22)
	lm.add_theme_constant_override("margin_right", 22)
	lm.add_theme_constant_override("margin_top", 14)
	lm.add_theme_constant_override("margin_bottom", 14)
	lore_panel.add_child(lm)

	var lv := VBoxContainer.new()
	lv.add_theme_constant_override("separation", 6)
	lm.add_child(lv)

	var lore_hdr := Label.new()
	lore_hdr.text = "ARCHIVE FRAGMENT // NAVARRE-AEGIS DOSSIER"
	lore_hdr.add_theme_font_size_override("font_size", 12)
	lore_hdr.add_theme_color_override("font_color", Color(1.0, 0.82, 0.3, 1.0))
	lv.add_child(lore_hdr)

	_lore_text = Label.new()
	_lore_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_lore_text.add_theme_font_size_override("font_size", 15)
	_lore_text.add_theme_color_override("font_color", Color(0.88, 0.9, 0.94, 1.0))
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	_lore_text.text = LORE_ENTRIES[rng.randi_range(0, LORE_ENTRIES.size() - 1)]
	lv.add_child(_lore_text)

	# Progress Bar + Percentage
	var prog_row := HBoxContainer.new()
	prog_row.add_theme_constant_override("separation", 16)
	bottom_v.add_child(prog_row)

	_progress_bar = ProgressBar.new()
	_progress_bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_progress_bar.custom_minimum_size = Vector2(0, 16)
	_progress_bar.min_value = 0.0
	_progress_bar.max_value = 100.0
	_progress_bar.value = 0.0
	_progress_bar.show_percentage = false
	var bar_bg := StyleBoxFlat.new()
	bar_bg.bg_color = Color(0.08, 0.085, 0.11, 1.0)
	bar_bg.border_color = Color(0.35, 0.36, 0.42, 0.8)
	bar_bg.border_width_left = 1
	bar_bg.border_width_top = 1
	bar_bg.border_width_right = 1
	bar_bg.border_width_bottom = 1
	var bar_fill := StyleBoxFlat.new()
	bar_fill.bg_color = Color(0.88, 0.18, 0.24, 1.0)
	_progress_bar.add_theme_stylebox_override("background", bar_bg)
	_progress_bar.add_theme_stylebox_override("fill", bar_fill)
	prog_row.add_child(_progress_bar)

	_pct_label = Label.new()
	_pct_label.custom_minimum_size = Vector2(68, 0)
	_pct_label.text = "0%"
	_pct_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_pct_label.add_theme_font_size_override("font_size", 15)
	_pct_label.add_theme_color_override("font_color", Color(1.0, 0.85, 0.35, 1.0))
	prog_row.add_child(_pct_label)

	_fade_rect = ColorRect.new()
	_fade_rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	_fade_rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_fade_rect.color = Color(0.0, 0.0, 0.0, 1.0)
	add_child(_fade_rect)

func _process(_delta: float) -> void:
	if _done or not _load_started:
		return

	var progress: Array = []
	var load_status := ResourceLoader.load_threaded_get_status(_target_scene_path, progress)
	var ratio := 0.0
	if not progress.is_empty():
		ratio = clampf(float(progress[0]), 0.0, 1.0)
	if _progress_bar:
		_progress_bar.value = ratio * 100.0
	if _pct_label:
		_pct_label.text = "%d%%" % int(round(ratio * 100.0))

	match load_status:
		ResourceLoader.THREAD_LOAD_IN_PROGRESS:
			pass
		ResourceLoader.THREAD_LOAD_LOADED:
			_finish_loading()
		ResourceLoader.THREAD_LOAD_FAILED:
			_show_load_error("Godot could not load %s." % _target_scene_path)
		ResourceLoader.THREAD_LOAD_INVALID_RESOURCE:
			_show_load_error("Godot rejected the scene resource %s." % _target_scene_path)

func _finish_loading() -> void:
	_done = true
	_load_started = false
	var loaded_resource := ResourceLoader.load_threaded_get(_target_scene_path)
	var target_packed_scene := loaded_resource as PackedScene
	if target_packed_scene == null:
		_show_load_error("The loaded resource is not a PackedScene: %s." % _target_scene_path)
		return
	if _progress_bar:
		_progress_bar.value = 100.0
	if _pct_label:
		_pct_label.text = "100%"
	if _status_label:
		_status_label.text = "SCENE READY — ENTERING"
	var tw := create_tween()
	tw.tween_property(_fade_rect, "color:a", 1.0, 0.35)
	await tw.finished
	var change_error := get_tree().change_scene_to_packed(target_packed_scene)
	if change_error != OK:
		_show_load_error("Godot could not enter %s (error %d)." % [_target_scene_path, change_error])
		var reveal_error := create_tween()
		reveal_error.tween_property(_fade_rect, "color:a", 0.0, 0.35)

func _show_load_error(message: String) -> void:
	_done = true
	_load_started = false
	_load_error = true
	if _status_label:
		_status_label.text = "SCENE LOAD FAILED"
	if _lore_text:
		_lore_text.text = "%s\n\nPress Escape to return to the menu." % message
	if _pct_label:
		_pct_label.text = "ERR"

func _unhandled_input(event: InputEvent) -> void:
	if _load_error and event is InputEventKey and event.pressed and not event.is_echo() and event.keycode == KEY_ESCAPE:
		get_tree().change_scene_to_file("res://src/ui/MainMenu.tscn")
