extends Node

## Procedural & Pooled Audio Manager for Uprising: The Blood Sacrament.
## Synthesizes crisp placeholder combat/UI SFX as AudioStreamWAV at startup
## and connects to GlobalEvents so combat has immediate tactile audio feedback.

const SAMPLE_RATE: int = 22050
const POOL_SIZE: int = 16

var _players: Array[AudioStreamPlayer] = []
var _pool_index: int = 0
var _sfx_bank: Dictionary = {}
var _ambient_player: AudioStreamPlayer = null
var _ambient_tween: Tween = null

var master_volume: float = 0.85
var sfx_volume: float = 0.9

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_init_player_pool()
	_init_ambient_player()
	_generate_sfx_bank()
	_connect_global_events()

func _init_ambient_player() -> void:
	_ambient_player = AudioStreamPlayer.new()
	_ambient_player.bus = "Master"
	add_child(_ambient_player)

func play_ambient(sfx_name: String, volume_db_offset: float = -6.0) -> void:
	if not _sfx_bank.has(sfx_name) or not _ambient_player:
		return
	if _ambient_tween and _ambient_tween.is_valid():
		_ambient_tween.kill()
	_ambient_player.stream = _sfx_bank[sfx_name]
	var linear_vol: float = clamp(master_volume * sfx_volume, 0.0001, 1.5)
	_ambient_player.volume_db = linear_to_db(linear_vol) + volume_db_offset
	_ambient_player.play()

func stop_ambient(fade_time: float = 0.6) -> void:
	if not _ambient_player or not _ambient_player.playing:
		return
	if _ambient_tween and _ambient_tween.is_valid():
		_ambient_tween.kill()
	if fade_time <= 0.02:
		_ambient_player.stop()
		return
	_ambient_tween = create_tween()
	_ambient_tween.tween_property(_ambient_player, "volume_db", -55.0, fade_time)
	_ambient_tween.tween_callback(_ambient_player.stop)

func _init_player_pool() -> void:
	for i in range(POOL_SIZE):
		var p := AudioStreamPlayer.new()
		p.bus = "Master"
		add_child(p)
		_players.append(p)

func _connect_global_events() -> void:
	GlobalEvents.hit_registered.connect(_on_hit_registered)
	GlobalEvents.parry_successful.connect(_on_parry_successful)
	GlobalEvents.perfect_dodge_triggered.connect(_on_perfect_dodge)
	GlobalEvents.overclock_activated.connect(_on_overclock_activated)
	GlobalEvents.enemy_killed.connect(_on_enemy_killed)
	GlobalEvents.player_death_occurred.connect(_on_player_death)
	GlobalEvents.stage_completed.connect(_on_stage_completed)
	GlobalEvents.stage_failed.connect(_on_stage_failed)

func play_sfx(sfx_name: String, pitch_jitter: float = 0.06, volume_db_offset: float = 0.0) -> void:
	if not _sfx_bank.has(sfx_name):
		return
	var stream: AudioStream = _sfx_bank[sfx_name]
	var player := _players[_pool_index]
	_pool_index = (_pool_index + 1) % POOL_SIZE

	player.stream = stream
	player.pitch_scale = 1.0 + randf_range(-pitch_jitter, pitch_jitter) if pitch_jitter > 0.0 else 1.0
	var linear_vol: float = clamp(master_volume * sfx_volume, 0.0001, 1.5)
	player.volume_db = linear_to_db(linear_vol) + volume_db_offset
	player.play()

func set_master_volume(linear: float) -> void:
	master_volume = clamp(linear, 0.0, 1.0)

func set_sfx_volume(linear: float) -> void:
	sfx_volume = clamp(linear, 0.0, 1.0)

# --- GlobalEvents Handlers ---

func _on_hit_registered(_attacker: Node3D, _target: Node3D, damage: float, is_critical: bool) -> void:
	if is_critical or damage >= 35.0:
		play_sfx("hit_heavy", 0.08, 1.5)
	else:
		play_sfx("hit_light", 0.1, 0.0)

func _on_parry_successful(_enemy: Node3D) -> void:
	play_sfx("parry_clang", 0.04, 2.0)

func _on_perfect_dodge() -> void:
	play_sfx("perfect_dodge", 0.03, 1.0)

func _on_overclock_activated(_duration: float) -> void:
	play_sfx("overclock", 0.02, 2.0)

func _on_enemy_killed(_enemy: Node3D) -> void:
	play_sfx("enemy_kill", 0.08, 0.5)

func _on_player_death(_deaths: int, _max_deaths: int) -> void:
	play_sfx("player_hurt", 0.04, 1.0)

func _on_stage_completed(_c1: bool, _c2: bool, _c3: bool, _deaths: int) -> void:
	play_sfx("victory", 0.0, 1.0)

func _on_stage_failed(_deaths: int) -> void:
	play_sfx("defeat", 0.0, 1.0)

# --- Procedural SFX Synthesis ---

func _generate_sfx_bank() -> void:
	_sfx_bank["swing"] = _make_noise_sweep(0.11, 900.0, 220.0, 0.35)
	_sfx_bank["dash"] = _make_noise_sweep(0.16, 1400.0, 320.0, 0.42)
	_sfx_bank["parry_guard"] = _make_tone_sweep(0.10, 520.0, 740.0, 0.25, true)
	_sfx_bank["hit_light"] = _make_impact(0.12, 190.0, 55.0, 0.55)
	_sfx_bank["hit_heavy"] = _make_impact(0.22, 150.0, 38.0, 0.78)
	_sfx_bank["parry_clang"] = _make_metallic_clang(0.32, [980.0, 1480.0, 2210.0], 0.65)
	_sfx_bank["perfect_dodge"] = _make_chord(0.35, [587.33, 880.0, 1174.66], 0.45)
	_sfx_bank["overclock"] = _make_tone_sweep(0.45, 180.0, 920.0, 0.6, true)
	_sfx_bank["enemy_kill"] = _make_impact(0.24, 110.0, 32.0, 0.65)
	_sfx_bank["player_hurt"] = _make_tone_sweep(0.25, 240.0, 85.0, 0.55, false)
	_sfx_bank["ui_click"] = _make_tone_sweep(0.05, 760.0, 540.0, 0.25, false)
	_sfx_bank["victory"] = _make_chord(0.65, [293.66, 440.0, 587.33, 880.0], 0.5)
	_sfx_bank["defeat"] = _make_chord(0.75, [220.0, 207.65, 146.83], 0.5)
	_sfx_bank["elevator_hum_loop"] = _make_eerie_elevator_loop(3.0, 0.34)
	_sfx_bank["elevator_stop"] = _make_elevator_stop(0.95, 0.55)
	_sfx_bank["elevator_doors"] = _make_noise_sweep(0.65, 620.0, 140.0, 0.40)

func _build_wav(samples: PackedFloat32Array) -> AudioStreamWAV:
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = SAMPLE_RATE
	wav.stereo = false
	var bytes := PackedByteArray()
	bytes.resize(samples.size() * 2)
	for i in range(samples.size()):
		var clamped: float = clamp(samples[i], -1.0, 1.0)
		bytes.encode_s16(i * 2, int(clamped * 32767.0))
	wav.data = bytes
	return wav

func _make_tone_sweep(duration: float, f_start: float, f_end: float, amp: float, add_noise: bool) -> AudioStreamWAV:
	var count := int(duration * SAMPLE_RATE)
	var buf := PackedFloat32Array()
	buf.resize(count)
	var phase := 0.0
	for i in range(count):
		var t := float(i) / float(count)
		var env := sin(t * PI) * (1.0 - t * 0.4)
		var freq: float = lerp(f_start, f_end, t)
		phase += TAU * freq / float(SAMPLE_RATE)
		var sig := sin(phase)
		if add_noise:
			sig = sig * 0.7 + randf_range(-0.3, 0.3)
		buf[i] = sig * env * amp
	return _build_wav(buf)

func _make_noise_sweep(duration: float, f_start: float, f_end: float, amp: float) -> AudioStreamWAV:
	var count := int(duration * SAMPLE_RATE)
	var buf := PackedFloat32Array()
	buf.resize(count)
	var lp := 0.0
	for i in range(count):
		var t := float(i) / float(count)
		var env := sin(t * PI) * (1.0 - t)
		var cutoff: float = clamp(lerp(f_start, f_end, t) / float(SAMPLE_RATE), 0.02, 0.9)
		var noise := randf_range(-1.0, 1.0)
		lp = lerp(lp, noise, cutoff * 4.0)
		buf[i] = lp * env * amp
	return _build_wav(buf)

func _make_impact(duration: float, f_start: float, f_end: float, amp: float) -> AudioStreamWAV:
	var count := int(duration * SAMPLE_RATE)
	var buf := PackedFloat32Array()
	buf.resize(count)
	var phase := 0.0
	for i in range(count):
		var t := float(i) / float(count)
		var env := pow(1.0 - t, 2.2)
		var freq: float = lerp(f_start, f_end, pow(t, 0.5))
		phase += TAU * freq / float(SAMPLE_RATE)
		var thump := sin(phase)
		var crack := randf_range(-1.0, 1.0) * pow(1.0 - t, 6.0) * 0.55
		buf[i] = (thump * 0.8 + crack) * env * amp
	return _build_wav(buf)

func _make_metallic_clang(duration: float, freqs: Array, amp: float) -> AudioStreamWAV:
	var count := int(duration * SAMPLE_RATE)
	var buf := PackedFloat32Array()
	buf.resize(count)
	for i in range(count):
		var t := float(i) / float(count)
		var env := pow(1.0 - t, 2.6)
		var sum := 0.0
		for f in freqs:
			sum += sin(TAU * float(f) * float(i) / float(SAMPLE_RATE))
		sum /= float(max(1, freqs.size()))
		var transient := randf_range(-1.0, 1.0) * pow(1.0 - t, 10.0) * 0.4
		buf[i] = (sum + transient) * env * amp
	return _build_wav(buf)

func _make_chord(duration: float, freqs: Array, amp: float) -> AudioStreamWAV:
	var count := int(duration * SAMPLE_RATE)
	var buf := PackedFloat32Array()
	buf.resize(count)
	for i in range(count):
		var t := float(i) / float(count)
		var attack: float = min(1.0, t * 12.0)
		var decay := pow(1.0 - t, 1.5)
		var sum := 0.0
		for f in freqs:
			sum += sin(TAU * float(f) * float(i) / float(SAMPLE_RATE))
		sum /= float(max(1, freqs.size()))
		buf[i] = sum * attack * decay * amp
	return _build_wav(buf)

func _make_eerie_elevator_loop(duration: float, amp: float) -> AudioStreamWAV:
	var count := int(duration * SAMPLE_RATE)
	var buf := PackedFloat32Array()
	buf.resize(count)
	var lp := 0.0
	for i in range(count):
		var t := float(i) / float(SAMPLE_RATE)
		# Integer-cycle harmonics over 3.0s for seamless looping + eerie beating
		var drone := sin(TAU * 55.0 * t) * 0.45 + sin(TAU * 57.0 * t) * 0.35 + sin(TAU * 110.0 * t) * 0.22
		var wobble := sin(TAU * (1.0 / duration) * t) * 0.18 + 0.82
		var rattle_pulse := maxf(0.0, sin(TAU * 2.0 * t)) * 0.25
		var noise := randf_range(-1.0, 1.0)
		lp = lerp(lp, noise, 0.06)
		buf[i] = (drone * wobble + lp * (0.28 + rattle_pulse)) * amp
	var wav := _build_wav(buf)
	wav.loop_mode = AudioStreamWAV.LOOP_FORWARD
	wav.loop_begin = 0
	wav.loop_end = count
	return wav

func _make_elevator_stop(duration: float, amp: float) -> AudioStreamWAV:
	var count := int(duration * SAMPLE_RATE)
	var buf := PackedFloat32Array()
	buf.resize(count)
	for i in range(count):
		var t := float(i) / float(count)
		var sec := float(i) / float(SAMPLE_RATE)
		var thud_env := pow(maxf(0.0, 1.0 - t * 3.5), 2.5)
		var thud := sin(TAU * lerp(95.0, 32.0, minf(1.0, t * 4.0)) * sec) * thud_env * 0.7
		var chime_t := maxf(0.0, sec - 0.14)
		var chime_env := exp(-chime_t * 3.8) if sec >= 0.14 else 0.0
		var chime := (sin(TAU * 659.25 * chime_t) * 0.55 + sin(TAU * 987.77 * chime_t) * 0.45) * chime_env * 0.45
		buf[i] = (thud + chime) * amp
	return _build_wav(buf)
