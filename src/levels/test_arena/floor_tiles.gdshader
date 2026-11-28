shader_type spatial;

uniform vec4 color_tile : source_color = vec4(0.14, 0.16, 0.22, 1.0);
uniform vec4 color_grout : source_color = vec4(0.07, 0.08, 0.11, 1.0);
uniform vec4 color_accent : source_color = vec4(0.18, 0.21, 0.29, 1.0);
uniform float tile_scale = 18.0;
uniform float grout_width = 0.035;

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float value_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void fragment() {
	vec2 uv = UV * tile_scale;
	vec2 grid = fract(uv);
	
	// Smooth grout lines
	float edge_x = smoothstep(0.0, grout_width, grid.x) * smoothstep(0.0, grout_width, 1.0 - grid.x);
	float edge_y = smoothstep(0.0, grout_width, grid.y) * smoothstep(0.0, grout_width, 1.0 - grid.y);
	float tile_mask = edge_x * edge_y;
	
	// Subtle alternation + per-tile weathering variation
	vec2 tile_id = floor(uv);
	float pattern = mod(tile_id.x + tile_id.y, 2.0);
	float tile_rand = hash21(tile_id);
	vec3 slab_color = mix(color_tile.rgb, color_accent.rgb, pattern * 0.18 + tile_rand * 0.12);
	
	// Macro grime / scorch / dust patches across the arena floor
	float grime_macro = value_noise(UV * 7.5);
	float grime_detail = value_noise(UV * 28.0);
	float grime = smoothstep(0.35, 0.85, grime_macro * 0.65 + grime_detail * 0.35);
	vec3 grime_tint = vec3(0.06, 0.055, 0.06);
	slab_color = mix(slab_color, grime_tint, grime * 0.42);
	
	ALBEDO = mix(color_grout.rgb, slab_color, tile_mask);
	ROUGHNESS = clamp(mix(0.92, 0.65, tile_mask) + grime * 0.22, 0.0, 1.0);
	METALLIC = 0.08 * (1.0 - grime * 0.6);
}
