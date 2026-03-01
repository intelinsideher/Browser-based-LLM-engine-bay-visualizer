Here's what's under the hood:
Garage Screen — Four engine presets (Stock 1B / Tuned 2B / Race 2B / Eco 1B) rendered as spec-sheet cards with hover glow, quantization badge, and specs like displacement, compression ratio, HP (tok/s), and torque (context window). Clicking one mounts it and takes you into the bay.
Engine Bay Canvas — A full Three.js scene with:

A cast-iron engine block with a visible bore cutaway
Piston + connecting rod + crankshaft that animate through the correct 4-stroke geometry per phase
Intake/exhaust valves that physically open during their respective strokes
A spark plug with a PointLight that fires on the POWER stroke
Exhaust particle stream and blue intake air particles
Camera orbits slowly when idle, snaps to side-view during inference

Orchestration / LangGraph Flow — The ECU Flow Graph panel shows REGEX → TOKENS → INFER → OUTPUT nodes lighting up in sequence. Presets with temperature > 1.0 activate a turbo branch that appends a self-critique instruction to the system prompt (visible in the flow).
Real Inference — Anthropic streaming API, SSE-parsed token by token. Each token fires advanceStroke() which animates one full 4-stroke cycle before the next token drops.
Dashboard Gauges — Three analog SVG dials: RPM (tok/s), TEMP (memory proxy growing with token count), OIL (entropy heuristic from word-length variance).
Input Scrubber — Strips HTML tags, non-printable chars, normalizes whitespace; strict presets add an extra alphanumeric-only pass. Toggle the scrub preview panel to see the cleaned prompt before it hits the model.
