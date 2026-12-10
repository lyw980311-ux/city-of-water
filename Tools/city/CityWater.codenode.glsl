input_vec4 fillIn;
input_vec4 lookIn;
input_vec4 colWIn;
input_vec4 colHIn;
input_vec4 colSIn;
output_vec4 result;

// A City Made of Water: one light material for the historical structures, their receiving rings and the
// transfer ribbons. Every mesh uses position + texture0 + texture1 (same layout as the FabricCurtain threads):
//   uv1.y = kind + 0.9 * weight   kind 0 line, 1 faint membrane, 2 receiving ring, 3 water under (complete),
//                                 4 transfer ribbon; weight 0..1 = per-vertex emphasis (kinds 0/1)
//   uv1.x = height in the structure, 0 floor .. 1 top (kinds 0, 1, 3); ribbon strength x end taper (kind 4)
//   uv0   = (cm along the line / ring angle / cm along the ribbon, tube shade / ring radius 0..1 / across)
// fillIn = (visual fill 0..1, edge width in height units, wave amplitude in height units, complete 0..1)
// lookIn = (brightness, flow speed, receiving 0..1, proximity 0..1)
// colWIn = (water colour rgb, ghost: silhouette above the level 0..0.2)
// colHIn = (highlight colour rgb, completion pulse 0..1)
// colSIn = (structure colour rgb: warm light for the built forms and rings; water stays colW)
// The reveal height is a vertex attribute (not the object position), so a part may move (the wheel turns)
// without changing what is revealed. Branches are on per-mesh or per-triangle constants.

void main()
{
	vec2 uv0 = system.getSurfaceUVCoord0();
	vec2 uv1 = system.getSurfaceUVCoord1();
	vec3 P = system.getSurfacePositionObjectSpace();
	float t = system.getTimeElapsed();
	float kind = floor(uv1.y + 0.02);
	float wgt = clamp((uv1.y - kind) * 1.111, 0.0, 1.0);
	float bright = lookIn.x;
	float rec = clamp(lookIn.z, 0.0, 1.0);
	float done = clamp(fillIn.w, 0.0, 1.0);
	vec3 water = colWIn.rgb;
	vec3 hi = colHIn.rgb;
	vec3 stone = colSIn.rgb;
	vec3 col = vec3(0.0);
	float a = 0.0;
	if (kind < 1.5) {
		// the structure fills like a mould: visible below the water level, a luminous line at the level
		float h = uv1.x;
		float F = clamp(fillIn.x, 0.0, 1.0);
		float E = max(0.004, fillIn.y);
		float mid = clamp(F * (1.0 - F) * 6.0, 0.0, 1.0); // waves only while filling
		float wave = fillIn.z * mid * (0.6 * sin(P.x * 0.9 + t * 1.7) + 0.4 * sin(P.z * 1.3 - t * 2.3));
		float L = mix(-E, 1.0 + E, F) + wave;
		float d = L - h; // > 0 below the level
		float vis = smoothstep(-0.3 * E, 0.3 * E, d);
		float edge = exp(-3.0 * d * d / (E * E)) * mid;
		// slow light running along the lines, rising with the height
		float fl = 0.5 + 0.5 * sin(uv0.x * 0.55 + h * 7.0 - t * lookIn.y * 2.2);
		fl = fl * fl * fl;
		// deeper parts dimmer, light gathers under the surface (the water remembers the form)
		vec3 body = mix(stone * 0.62, mix(stone, hi, 0.45), smoothstep(0.0, 1.0, h));
		vec3 wline = mix(water, vec3(1.0), 0.35);
		float under = exp(-max(d, 0.0) / (3.0 * E)) * step(0.0005, F) * (1.0 - done);
		if (kind < 0.5) {
			float shade = clamp(uv0.y, 0.0, 1.0);
			col = body * (0.55 + 0.45 * fl + 0.25 * wgt) * (0.72 + 0.4 * shade);
			col += water * under * 0.55;
			a = vis * (0.78 + 0.22 * fl);
		} else {
			col = body * (0.45 + 0.35 * fl) + water * under * 0.45;
			a = vis * (0.16 + 0.10 * fl + 0.18 * under) * (0.6 + 0.4 * wgt);
		}
		// the water line
		col += wline * edge * (1.1 + 1.4 * rec);
		a = max(a, edge * (kind < 0.5 ? 1.0 : 0.55));
		// ghost hint above the level (0 by default: the form stays hidden until water reaches it)
		float g = colWIn.a * (1.0 - vis);
		col += stone * g * (0.6 + 0.4 * fl);
		a += g;
		// completion: one band of light climbs the finished structure, then it breathes softly
		float ph = (h - fract(t * 0.45)) * 5.0;
		float pulse = colHIn.a * exp(-ph * ph);
		col += hi * pulse * 1.2;
		a = max(a, pulse * vis);
		col *= (1.0 + 0.35 * rec) * (1.0 + 0.2 * done * (0.5 + 0.5 * sin(t * 1.1 + h * 3.0)));
	} else if (kind < 2.5) {
		// lookIn.w packs the ring presence (0..1, faint outline) and the call (0..32 steps: the viewer holds water)
		float cq = floor(lookIn.w * 0.5 + 0.001);
		float near = clamp(lookIn.w - cq * 2.0, 0.0, 1.0);
		float call = clamp(cq / 32.0, 0.0, 1.0) * (1.0 - rec);
		if (uv0.y > 1.5) {
			// beacon: a soft vertical line of light over the ring, pulses running down into it
			float hh = clamp(uv0.x, 0.0, 1.0);
			float x = (uv0.y - 2.5) * 2.0;
			float core = exp(-x * x * 5.0);
			float fall = 0.5 + 0.5 * sin((hh * 3.0 + t * 0.9) * 6.2832);
			fall = fall * fall * fall * fall;
			float kb = call * core * (1.0 - smoothstep(0.3, 1.0, hh)) * (0.3 + 0.7 * fall);
			col = mix(stone, hi, fall * 0.6) * kb;
			a = clamp(kb, 0.0, 1.0);
		} else {
			// receiving ring on the floor: a faint outline, ripples running in while the viewer holds water,
			// running out while water pours in
			float v = clamp(uv0.y, 0.0, 1.0);
			float ov = (v - 0.9) * 12.0;
			float ol = exp(-ov * ov);
			float band = smoothstep(0.0, 0.35, v) * (1.0 - smoothstep(0.85, 1.0, v));
			float rip = 0.5 + 0.5 * sin((v * 2.5 - t * 0.7) * 6.2832);
			rip = pow(rip, 10.0) * band;
			float rin = 0.5 + 0.5 * sin((v * 2.5 + t * 0.9) * 6.2832);
			rin = pow(rin, 10.0) * band;
			float breathe = 0.8 + 0.2 * sin(t * 1.3);
			float k = ol * (0.35 * near * breathe + 0.5 * call + 0.65 * rec + 0.12 * done) + rip * rec * 0.9 + rin * call * 0.6;
			vec3 rc = mix(stone, hi, clamp(0.3 * call * rin, 0.0, 1.0));
			col = mix(rc, mix(water, hi, 0.3), clamp(rec + 0.25 * rip, 0.0, 1.0)) * k;
			a = clamp(k, 0.0, 1.0);
		}
	} else if (kind < 3.5) {
		// water flowing under a completed structure (along uv0.x)
		float s = 0.5 + 0.5 * sin(uv0.x * 0.8 - t * lookIn.y * 3.0 + sin(uv0.y * 9.0 + t) * 0.6);
		s = s * s * s * s;
		float across = sin(clamp(uv0.y, 0.0, 1.0) * 3.14159);
		col = mix(water, hi, s) * (0.35 + 0.75 * s) * done;
		a = (0.22 + 0.6 * s) * done * across;
	} else {
		// transfer ribbon: fine strands, pulses of light run from the source to the hand and on to the target
		float st = clamp(uv1.x, 0.0, 1.0);
		float across = clamp(uv0.y, 0.0, 1.0) * 2.0 - 1.0;
		float core = 1.0 - across * across;
		float pl = 0.5 + 0.5 * sin(uv0.x * 0.35 - t * lookIn.y * 6.0);
		pl = pl * pl * pl * pl * pl * pl;
		col = mix(water, hi, 0.3 + 0.7 * pl) * core * (0.5 + 0.9 * pl) * st;
		a = core * st * (0.55 + 0.45 * pl);
		col *= 1.0 + 0.4 * rec;
	}
	col *= bright;
	result = vec4(col, clamp(a, 0.0, 1.0));
}
