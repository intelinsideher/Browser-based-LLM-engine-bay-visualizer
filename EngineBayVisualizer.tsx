import { useState, useEffect, useRef, useCallback } from "react";
import * as THREE from "three";

// ─── Engine Presets ──────────────────────────────────────────────────────────
const ENGINE_PRESETS = [
  {
    id: "stock_4bit_1b", name: "Stock 1B", badge: "4-BIT",
    displacement: "1B params", compression: "INT4", hp: "~40 tok/s", torque: "8K ctx",
    color: "#4ade80", glow: "rgba(74,222,128,0.3)",
    description: "Daily driver. Reliable, fuel-efficient, runs on any rig.",
    temperature: 0.7, maxTokens: 512,
    systemPrompt: "You are a helpful assistant. Be concise and clear.",
    regexStrict: true,
  },
  {
    id: "tuned_4bit_2b", name: "Tuned 2B", badge: "4-BIT+",
    displacement: "2B params", compression: "INT4", hp: "~25 tok/s", torque: "16K ctx",
    color: "#fb923c", glow: "rgba(251,146,60,0.3)",
    description: "Weekend warrior. More power, bigger context tank.",
    temperature: 0.85, maxTokens: 1024,
    systemPrompt: "You are a creative and insightful assistant. Think deeply.",
    regexStrict: false,
  },
  {
    id: "race_2bit_2b", name: "Race 2B", badge: "2-BIT",
    displacement: "2B params", compression: "INT2", hp: "~55 tok/s", torque: "4K ctx",
    color: "#f43f5e", glow: "rgba(244,63,94,0.3)",
    description: "Track-only strip build. Max speed, trimmed fat.",
    temperature: 1.15, maxTokens: 256,
    systemPrompt: "Be fast. Direct. No filler. Go.",
    regexStrict: false,
  },
  {
    id: "eco_2bit_1b", name: "Eco 1B", badge: "ECO",
    displacement: "1B params", compression: "INT2", hp: "~65 tok/s", torque: "2K ctx",
    color: "#22d3ee", glow: "rgba(34,211,238,0.3)",
    description: "Hypermiler. Runs on fumes. Extreme efficiency.",
    temperature: 0.4, maxTokens: 128,
    systemPrompt: "Answer in 1-3 sentences maximum. Ultra-concise.",
    regexStrict: true,
  },
];

const STROKES = [
  { name: "INTAKE",      color: "#3b82f6", cylColor: 0x1e40af, desc: "Tokenization",  valveIn: true,  valveEx: false },
  { name: "COMPRESSION", color: "#eab308", cylColor: 0xca8a04, desc: "Embeddings",    valveIn: false, valveEx: false },
  { name: "POWER",       color: "#f97316", cylColor: 0xea580c, desc: "Attention+FFN", valveIn: false, valveEx: false },
  { name: "EXHAUST",     color: "#9ca3af", cylColor: 0x4b5563, desc: "Token Output",  valveIn: false, valveEx: true  },
];

// ─── Input Scrubber ───────────────────────────────────────────────────────────
function scrubPrompt(text, strict = false) {
  let s = text.trim();
  s = s.replace(/<[^>]*>/g, "");                    // strip HTML tags
  s = s.replace(/[^\x20-\x7E\n\r\t]/g, "");        // ASCII printable only
  s = s.replace(/\s+/g, " ").trim();                // normalize whitespace
  if (strict) {
    s = s.replace(/[^a-zA-Z0-9 .,!?'"()\-:;\n]/g, ""); // extra clean
  }
  return s.slice(0, 1500);
}

// ─── Gauge SVG ────────────────────────────────────────────────────────────────
function Gauge({ label, value, max, unit, color, warn }) {
  const pct = Math.min(value / max, 1);
  const angle = -140 + pct * 280;
  const rad = (angle * Math.PI) / 180;
  const r = 36;
  const nx = 50 + r * Math.sin(rad);
  const ny = 50 - r * Math.cos(rad);
  const arcStart = -140;
  const arcEnd = arcStart + pct * 280;
  const startRad = (arcStart * Math.PI) / 180;
  const endRad = (arcEnd * Math.PI) / 180;
  const x1 = 50 + r * Math.sin(startRad);
  const y1 = 50 - r * Math.cos(startRad);
  const x2 = 50 + r * Math.sin(endRad);
  const y2 = 50 - r * Math.cos(endRad);
  const large = pct * 280 > 180 ? 1 : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <svg width="100" height="80" viewBox="0 0 100 80">
        <circle cx="50" cy="50" r="38" fill="#111" stroke="#2a2a2a" strokeWidth="1" />
        {/* bg arc */}
        <path d={`M ${50 + 36 * Math.sin(-140 * Math.PI / 180)} ${50 - 36 * Math.cos(-140 * Math.PI / 180)} A 36 36 0 1 1 ${50 + 36 * Math.sin(140 * Math.PI / 180)} ${50 - 36 * Math.cos(140 * Math.PI / 180)}`}
          fill="none" stroke="#2a2a2a" strokeWidth="4" strokeLinecap="round" />
        {/* value arc */}
        {pct > 0 && (
          <path d={`M ${x1} ${y1} A 36 36 0 ${large} 1 ${x2} ${y2}`}
            fill="none" stroke={warn && pct > 0.8 ? "#ef4444" : color} strokeWidth="4" strokeLinecap="round"
            style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
        )}
        {/* needle */}
        <line x1="50" y1="50" x2={nx} y2={ny} stroke="white" strokeWidth="1.5" strokeLinecap="round"
          style={{ transition: "all 0.3s ease" }} />
        <circle cx="50" cy="50" r="3" fill="#444" stroke="#666" strokeWidth="1" />
        <text x="50" y="68" textAnchor="middle" fill={warn && pct > 0.8 ? "#ef4444" : "#ccc"}
          style={{ fontSize: "9px", fontFamily: "monospace", fontWeight: "bold" }}>
          {typeof value === "number" ? (value < 10 ? value.toFixed(1) : Math.round(value)) : value} {unit}
        </text>
      </svg>
      <div style={{ fontSize: "9px", fontFamily: "monospace", color: "#666", letterSpacing: "2px", marginTop: "-2px" }}>
        {label}
      </div>
    </div>
  );
}

// ─── Flow Node ────────────────────────────────────────────────────────────────
function FlowNode({ label, active, done, color }) {
  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center", gap: "2px",
    }}>
      <div style={{
        width: 10, height: 10, borderRadius: "50%",
        background: done ? "#4ade80" : active ? color : "#2a2a2a",
        border: `1px solid ${active ? color : "#3a3a3a"}`,
        boxShadow: active ? `0 0 8px ${color}` : "none",
        transition: "all 0.3s",
      }} />
      <div style={{ fontSize: "7px", fontFamily: "monospace", color: active ? color : "#444", letterSpacing: "1px", whiteSpace: "nowrap" }}>
        {label}
      </div>
    </div>
  );
}

// ─── Three.js Engine Scene ────────────────────────────────────────────────────
function EngineCanvas({ strokePhase, isRunning, strokeProgress }) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const animRef = useRef(null);
  const stateRef = useRef({ phase: 0, progress: 0, running: false });

  useEffect(() => {
    stateRef.current = { phase: strokePhase, progress: strokeProgress, running: isRunning };
  }, [strokePhase, strokeProgress, isRunning]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const W = el.clientWidth || 340;
    const H = el.clientHeight || 280;

    // Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x080808);
    scene.fog = new THREE.Fog(0x080808, 8, 20);

    const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 50);
    camera.position.set(0, 1.5, 7);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    el.appendChild(renderer.domElement);

    // Lights
    const ambient = new THREE.AmbientLight(0x202020, 1);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0xffd080, 1.5);
    keyLight.position.set(3, 5, 3);
    keyLight.castShadow = true;
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x4080ff, 0.4);
    fillLight.position.set(-3, 2, 2);
    scene.add(fillLight);

    // Spark plug point light
    const sparkLight = new THREE.PointLight(0xff6600, 0, 3);
    sparkLight.position.set(0, 1.5, 0);
    scene.add(sparkLight);

    // Intake glow
    const intakeLight = new THREE.PointLight(0x3366ff, 0, 2);
    intakeLight.position.set(-0.5, 1.4, 0.3);
    scene.add(intakeLight);

    // Exhaust glow
    const exhaustLight = new THREE.PointLight(0x666666, 0, 2);
    exhaustLight.position.set(0.5, 1.4, 0.3);
    scene.add(exhaustLight);

    // Materials
    const blockMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a1a, roughness: 0.7, metalness: 0.8,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0x888888, roughness: 0.15, metalness: 1.0,
    });
    const pistonMat = new THREE.MeshStandardMaterial({
      color: 0x555555, roughness: 0.4, metalness: 0.9,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xff6600, roughness: 1, metalness: 0, emissive: 0xff4400, emissiveIntensity: 0,
    });

    // Engine block (outer shell)
    const blockGeo = new THREE.BoxGeometry(2.4, 3.2, 2.0);
    const block = new THREE.Mesh(blockGeo, blockMat);
    block.position.set(0, -0.6, 0);
    block.castShadow = true;
    block.receiveShadow = true;
    scene.add(block);

    // Cylinder bore (hollow via clipping or just inner cylinder)
    const boreGeo = new THREE.CylinderGeometry(0.62, 0.62, 2.8, 32, 1, true);
    const boreMat = new THREE.MeshStandardMaterial({
      color: 0x222222, roughness: 0.9, metalness: 0.5, side: THREE.BackSide,
    });
    const bore = new THREE.Mesh(boreGeo, boreMat);
    bore.position.set(0, 0, 0.5);
    scene.add(bore);

    // Cylinder head (top cap)
    const headGeo = new THREE.BoxGeometry(1.6, 0.35, 1.5);
    const head = new THREE.Mesh(headGeo, blockMat);
    head.position.set(0, 1.4, 0.25);
    scene.add(head);

    // Combustion chamber dome
    const domeGeo = new THREE.CylinderGeometry(0.58, 0.62, 0.2, 32);
    const dome = new THREE.Mesh(domeGeo, new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.5, metalness: 0.8 }));
    dome.position.set(0, 1.3, 0.5);
    scene.add(dome);

    // Spark plug
    const plugGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8);
    const plug = new THREE.Mesh(plugGeo, chromeMat);
    plug.position.set(0, 1.5, 0.5);
    scene.add(plug);
    const electrodeGeo = new THREE.SphereGeometry(0.05, 6, 6);
    const electrode = new THREE.Mesh(electrodeGeo, glowMat);
    electrode.position.set(0, 1.25, 0.5);
    scene.add(electrode);

    // Intake valve (left)
    const intakeValveGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.04, 16);
    const intakeMat = new THREE.MeshStandardMaterial({ color: 0x334455, roughness: 0.3, metalness: 0.9 });
    const intakeValve = new THREE.Mesh(intakeValveGeo, intakeMat);
    intakeValve.rotation.z = Math.PI / 2;
    intakeValve.position.set(-0.35, 1.2, 0.5);
    scene.add(intakeValve);
    // intake port
    const portGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.4, 8);
    const intakePort = new THREE.Mesh(portGeo, new THREE.MeshStandardMaterial({ color: 0x1a1a2a }));
    intakePort.rotation.z = Math.PI / 2;
    intakePort.position.set(-0.8, 1.2, 0.5);
    scene.add(intakePort);

    // Exhaust valve (right)
    const exhaustValveGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.04, 16);
    const exhaustMat = new THREE.MeshStandardMaterial({ color: 0x443322, roughness: 0.3, metalness: 0.9 });
    const exhaustValve = new THREE.Mesh(exhaustValveGeo, exhaustMat);
    exhaustValve.rotation.z = Math.PI / 2;
    exhaustValve.position.set(0.35, 1.2, 0.5);
    scene.add(exhaustValve);
    const exPortGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.4, 8);
    const exhaustPort = new THREE.Mesh(exPortGeo, new THREE.MeshStandardMaterial({ color: 0x1a1108 }));
    exhaustPort.rotation.z = Math.PI / 2;
    exhaustPort.position.set(0.8, 1.2, 0.5);
    scene.add(exhaustPort);

    // Piston
    const pistonGeo = new THREE.CylinderGeometry(0.56, 0.56, 0.4, 32);
    const piston = new THREE.Mesh(pistonGeo, pistonMat);
    piston.position.set(0, 0.5, 0.5);
    scene.add(piston);
    // piston pin boss detail
    const pinGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.6, 8);
    pinGeo.rotateZ(Math.PI / 2);
    const pin = new THREE.Mesh(pinGeo, chromeMat);
    pin.position.set(0, 0.3, 0.5);
    scene.add(pin);

    // Connecting rod
    const rodGeo = new THREE.BoxGeometry(0.08, 1.2, 0.12);
    const rod = new THREE.Mesh(rodGeo, pistonMat);
    rod.position.set(0, -0.3, 0.5);
    scene.add(rod);

    // Crankshaft
    const crankGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.8, 12);
    crankGeo.rotateZ(Math.PI / 2);
    const crank = new THREE.Mesh(crankGeo, chromeMat);
    crank.position.set(0, -1.2, 0.5);
    scene.add(crank);
    // crank throw
    const throwGeo = new THREE.BoxGeometry(0.06, 0.4, 0.08);
    const crankThrow = new THREE.Mesh(throwGeo, chromeMat);
    crankThrow.position.set(0, -1.2, 0.5);
    scene.add(crankThrow);
    // crank pin
    const crankPinGeo = new THREE.SphereGeometry(0.1, 8, 8);
    const crankPin = new THREE.Mesh(crankPinGeo, chromeMat);
    crankPin.position.set(0, -1.0, 0.5);
    scene.add(crankPin);

    // Grid floor
    const gridHelper = new THREE.GridHelper(10, 20, 0x222222, 0x1a1a1a);
    gridHelper.position.y = -2.2;
    scene.add(gridHelper);

    // Exhaust particles
    const particleCount = 80;
    const particleGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    const pSizes = new Float32Array(particleCount);
    const pLife = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) {
      positions[i * 3] = 0.8 + Math.random() * 0.3;
      positions[i * 3 + 1] = 1.2 + Math.random() * 2;
      positions[i * 3 + 2] = 0.5;
      pSizes[i] = Math.random() * 8 + 2;
      pLife[i] = Math.random();
    }
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute("size", new THREE.BufferAttribute(pSizes, 1));
    const particleMat = new THREE.PointsMaterial({
      color: 0x888888, size: 0.12, transparent: true, opacity: 0,
      sizeAttenuation: true,
    });
    const particles = new THREE.Points(particleGeo, particleMat);
    scene.add(particles);

    // Intake air particles
    const intakeParticleGeo = new THREE.BufferGeometry();
    const iPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      iPositions[i * 3] = -0.8 - Math.random() * 0.5;
      iPositions[i * 3 + 1] = 1.2 + Math.random() * 0.8 - 0.4;
      iPositions[i * 3 + 2] = 0.5;
      pLife[i] = Math.random();
    }
    intakeParticleGeo.setAttribute("position", new THREE.BufferAttribute(iPositions, 3));
    const intakeParticleMat = new THREE.PointsMaterial({
      color: 0x3366ff, size: 0.08, transparent: true, opacity: 0,
    });
    const intakeParticles = new THREE.Points(intakeParticleGeo, intakeParticleMat);
    scene.add(intakeParticles);

    sceneRef.current = {
      renderer, scene, camera,
      piston, rod, crankThrow, crankPin,
      sparkLight, electrode, glowMat,
      intakeLight, exhaustLight,
      intakeValve, exhaustValve,
      particles, particleMat, particleGeo, positions,
      intakeParticles, intakeParticleMat, intakeParticleGeo, iPositions,
      pLife,
    };

    let crankAngle = 0;
    let camAngle = 0;
    let t = 0;

    const animate = () => {
      animRef.current = requestAnimationFrame(animate);
      t += 0.016;

      const { phase, progress, running } = stateRef.current;

      // Piston position based on phase (0=intake down, 1=comp up, 2=power down, 3=exhaust up)
      let pistonT = 0; // 0=TDC, 1=BDC
      if (phase === 0) pistonT = progress;           // intake: 0→1
      else if (phase === 1) pistonT = 1 - progress;  // compression: 1→0
      else if (phase === 2) pistonT = progress;       // power: 0→1 (fast)
      else if (phase === 3) pistonT = 1 - progress;  // exhaust: 1→0

      // Smooth with sine for natural motion
      const pistonY_range = 1.2;
      const pistonY_base = 0.5;
      const pistonY = pistonY_base - pistonT * pistonY_range;

      piston.position.y = pistonY;
      pin.position.y = pistonY - 0.2;

      // Crank rotation
      if (running) crankAngle += 0.08;
      const crankThrowR = 0.3;
      crankThrow.rotation.z = crankAngle;
      crankPin.position.x = Math.sin(crankAngle) * crankThrowR;
      crankPin.position.y = -1.2 + Math.cos(crankAngle) * crankThrowR * 0.5;

      // Connecting rod angle
      const dx = crankPin.position.x;
      const dy = pistonY - 0.2 - crankPin.position.y;
      rod.rotation.z = Math.atan2(dx, dy) * 0.3;
      rod.position.x = dx * 0.3;
      rod.position.y = (pistonY - 0.2 + crankPin.position.y) / 2;

      // Valve animation
      const valveOpen = 0.15;
      if (phase === 0 && running) {
        intakeValve.position.x = -0.35 - valveOpen * Math.sin(progress * Math.PI);
        intakeLight.intensity = 2 * Math.sin(progress * Math.PI);
        intakeParticleMat.opacity = 0.6 * progress;
      } else {
        intakeValve.position.x = -0.35;
        intakeLight.intensity = Math.max(0, intakeLight.intensity - 0.1);
        intakeParticleMat.opacity = Math.max(0, intakeParticleMat.opacity - 0.05);
      }
      if (phase === 3 && running) {
        exhaustValve.position.x = 0.35 + valveOpen * Math.sin(progress * Math.PI);
        exhaustLight.intensity = 1.5 * Math.sin(progress * Math.PI);
        particleMat.opacity = 0.5 * progress;
      } else {
        exhaustValve.position.x = 0.35;
        exhaustLight.intensity = Math.max(0, exhaustLight.intensity - 0.1);
        particleMat.opacity = Math.max(0, particleMat.opacity - 0.05);
      }

      // Spark on power stroke
      if (phase === 2 && running) {
        const sparkIntensity = Math.sin(progress * Math.PI * 2) * (1 - progress) * 8;
        sparkLight.intensity = Math.max(0, sparkIntensity);
        glowMat.emissiveIntensity = sparkIntensity * 0.5;
        electrode.scale.setScalar(1 + sparkIntensity * 0.3);
      } else {
        sparkLight.intensity = Math.max(0, sparkLight.intensity - 0.3);
        glowMat.emissiveIntensity = Math.max(0, glowMat.emissiveIntensity - 0.1);
        electrode.scale.setScalar(1);
      }

      // Animate exhaust particles
      const exPos = particleGeo.attributes.position.array;
      for (let i = 0; i < particleCount; i++) {
        exPos[i * 3 + 1] += 0.02;
        exPos[i * 3] += (Math.random() - 0.5) * 0.01;
        if (exPos[i * 3 + 1] > 3.5) {
          exPos[i * 3 + 1] = 1.2;
          exPos[i * 3] = 0.8 + Math.random() * 0.2;
        }
      }
      particleGeo.attributes.position.needsUpdate = true;

      // Animate intake particles
      const inPos = intakeParticleGeo.attributes.position.array;
      for (let i = 0; i < particleCount; i++) {
        inPos[i * 3] += 0.025;
        if (inPos[i * 3] > -0.2) {
          inPos[i * 3] = -0.8 - Math.random() * 0.5;
          inPos[i * 3 + 1] = 1.2 + Math.random() * 0.4 - 0.2;
        }
      }
      intakeParticleGeo.attributes.position.needsUpdate = true;

      // Slow camera orbit when idle
      if (!running) {
        camAngle += 0.004;
        camera.position.x = Math.sin(camAngle) * 7;
        camera.position.z = Math.cos(camAngle) * 7;
        camera.lookAt(0, 0.2, 0);
      } else {
        // Snap to side view when running
        camera.position.x += (0 - camera.position.x) * 0.02;
        camera.position.z += (7 - camera.position.z) * 0.02;
        camera.lookAt(0, 0.2, 0);
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animRef.current);
      renderer.dispose();
      if (el.contains(renderer.domElement)) el.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div ref={mountRef} style={{ width: "100%", height: "100%", borderRadius: "6px", overflow: "hidden" }} />
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────
export default function EngineBayApp() {
  const [screen, setScreen] = useState("garage");
  const [preset, setPreset] = useState(null);
  const [prompt, setPrompt] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [output, setOutput] = useState("");
  const [strokePhase, setStrokePhase] = useState(0);
  const [strokeProgress, setStrokeProgress] = useState(0);
  const [flowStep, setFlowStep] = useState(-1); // -1=idle, 0=scrub, 1=tokenize, 2=infer, 3=output
  const [tokenCount, setTokenCount] = useState(0);
  const [tokensPerSec, setTokensPerSec] = useState(0);
  const [memUsage, setMemUsage] = useState(0);
  const [entropy, setEntropy] = useState(0);
  const [status, setStatus] = useState("READY");
  const [scrubbed, setScrubbed] = useState("");
  const [showScrub, setShowScrub] = useState(false);

  const strokeRef = useRef({ phase: 0, progress: 0 });
  const animLoopRef = useRef(null);
  const tokenTimesRef = useRef([]);
  const startTimeRef = useRef(0);
  const abortRef = useRef(null);

  // Advance stroke cycle smoothly
  const advanceStroke = useCallback(() => {
    return new Promise(resolve => {
      const duration = 180; // ms per stroke
      const steps = 30;
      let step = 0;
      const phase = strokeRef.current.phase;
      const interval = setInterval(() => {
        step++;
        const progress = step / steps;
        setStrokeProgress(progress);
        strokeRef.current.progress = progress;
        if (step >= steps) {
          clearInterval(interval);
          const nextPhase = (phase + 1) % 4;
          strokeRef.current = { phase: nextPhase, progress: 0 };
          setStrokePhase(nextPhase);
          setStrokeProgress(0);
          resolve();
        }
      }, duration / steps);
    });
  }, []);

  const handleStop = useCallback(() => {
    if (abortRef.current) abortRef.current.abort();
    setIsRunning(false);
    setStatus("STOPPED");
    setFlowStep(-1);
  }, []);

  const handleTurnKey = useCallback(async () => {
    if (!prompt.trim() || !preset || isRunning) return;

    const controller = new AbortController();
    abortRef.current = controller;

    setIsRunning(true);
    setOutput("");
    setTokenCount(0);
    setTokensPerSec(0);
    setFlowStep(0);
    setStatus("SCRUBBING INPUT...");
    tokenTimesRef.current = [];
    startTimeRef.current = Date.now();

    await new Promise(r => setTimeout(r, 400));

    // Scrub
    const clean = scrubPrompt(prompt, preset.regexStrict);
    setScrubbed(clean);
    setFlowStep(1);
    setStatus("TOKENIZING...");
    await new Promise(r => setTimeout(r, 300));

    setFlowStep(2);
    setStatus("INFERENCE RUNNING...");

    // LangGraph-style: check if turbo mode (temp > 1) → self-critique branch
    const hasTurbo = preset.temperature > 1.0;
    let finalSystemPrompt = preset.systemPrompt;
    if (hasTurbo) {
      finalSystemPrompt += " After answering, add a brief [ECU CHECK] line verifying your response is on-target.";
    }

    let fullOutput = "";
    let localTokenCount = 0;

    try {
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: preset.maxTokens,
          stream: true,
          system: finalSystemPrompt,
          messages: [{ role: "user", content: clean }],
        }),
      });

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6).trim();
          if (raw === "[DONE]") continue;
          try {
            const msg = JSON.parse(raw);
            if (msg.type === "content_block_delta" && msg.delta?.type === "text_delta") {
              const token = msg.delta.text;
              fullOutput += token;
              localTokenCount++;
              setOutput(fullOutput);
              setTokenCount(localTokenCount);
              setFlowStep(3);

              // Token timing
              const now = Date.now();
              tokenTimesRef.current.push(now);
              const recentTokens = tokenTimesRef.current.filter(t => now - t < 2000);
              const tps = recentTokens.length / 2;
              setTokensPerSec(tps);

              // Fake mem usage (grows with tokens)
              setMemUsage(Math.min(95, 30 + localTokenCount * 0.3));

              // Entropy heuristic (word-length variance)
              const words = fullOutput.split(" ");
              const avgLen = words.reduce((a, w) => a + w.length, 0) / Math.max(words.length, 1);
              setEntropy(Math.min(10, avgLen * 0.8));

              // Advance stroke cycle on every token
              await advanceStroke();
            }
          } catch { /* ignore parse errors */ }
        }
      }

      setFlowStep(-1);
      setStatus("ENGINE IDLE");
    } catch (err) {
      if (err.name !== "AbortError") {
        setStatus("ECU FAULT — " + err.message.slice(0, 30));
      }
    }

    setIsRunning(false);
    abortRef.current = null;
  }, [prompt, preset, isRunning, advanceStroke]);

  // ── Garage Screen ─────────────────────────────────────────────────────────
  if (screen === "garage") {
    return (
      <div style={{
        minHeight: "100vh", background: "#060606",
        fontFamily: "'Courier New', Courier, monospace",
        color: "#e0e0e0",
        backgroundImage: `
          repeating-linear-gradient(0deg, transparent, transparent 39px, rgba(255,255,255,0.02) 40px),
          repeating-linear-gradient(90deg, transparent, transparent 39px, rgba(255,255,255,0.02) 40px)
        `,
        display: "flex", flexDirection: "column", alignItems: "center",
        padding: "40px 20px",
      }}>
        {/* Header */}
        <div style={{ textAlign: "center", marginBottom: "40px" }}>
          <div style={{ fontSize: "10px", letterSpacing: "6px", color: "#555", marginBottom: "8px" }}>
            ANTHROPIC ENGINE MANAGEMENT UNIT v2.4.1
          </div>
          <h1 style={{
            fontSize: "clamp(28px, 5vw, 48px)", fontWeight: "bold",
            letterSpacing: "4px", margin: 0,
            background: "linear-gradient(135deg, #f97316, #fbbf24, #f97316)",
            WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
          }}>
            ENGINE BAY
          </h1>
          <div style={{ fontSize: "11px", color: "#555", letterSpacing: "3px", marginTop: "6px" }}>
            SELECT YOUR POWERPLANT
          </div>
        </div>

        {/* Engine Preset Grid */}
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: "16px", maxWidth: "1100px", width: "100%",
        }}>
          {ENGINE_PRESETS.map(eng => (
            <div
              key={eng.id}
              onClick={() => { setPreset(eng); setScreen("bay"); }}
              style={{
                background: "linear-gradient(145deg, #111, #0d0d0d)",
                border: `1px solid ${preset?.id === eng.id ? eng.color : "#222"}`,
                borderRadius: "8px", padding: "24px",
                cursor: "pointer", transition: "all 0.25s",
                position: "relative", overflow: "hidden",
              }}
              onMouseEnter={e => {
                e.currentTarget.style.borderColor = eng.color;
                e.currentTarget.style.boxShadow = `0 0 20px ${eng.glow}, inset 0 0 30px rgba(0,0,0,0.5)`;
                e.currentTarget.style.transform = "translateY(-2px)";
              }}
              onMouseLeave={e => {
                e.currentTarget.style.borderColor = "#222";
                e.currentTarget.style.boxShadow = "none";
                e.currentTarget.style.transform = "translateY(0)";
              }}
            >
              {/* Badge */}
              <div style={{
                position: "absolute", top: "12px", right: "12px",
                background: eng.color, color: "#000",
                fontSize: "8px", fontWeight: "bold", letterSpacing: "2px",
                padding: "2px 6px", borderRadius: "2px",
              }}>
                {eng.badge}
              </div>
              {/* Engine icon */}
              <div style={{ fontSize: "32px", marginBottom: "12px" }}>⚙️</div>
              <div style={{ fontSize: "18px", fontWeight: "bold", color: eng.color, letterSpacing: "2px" }}>
                {eng.name}
              </div>
              <div style={{ fontSize: "11px", color: "#666", letterSpacing: "2px", marginBottom: "12px" }}>
                {eng.subtitle}
              </div>
              <div style={{ fontSize: "12px", color: "#888", marginBottom: "16px", lineHeight: 1.5 }}>
                {eng.description}
              </div>
              {/* Specs table */}
              <div style={{ borderTop: "1px solid #1f1f1f", paddingTop: "12px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                {[
                  ["DISP", eng.displacement],
                  ["COMP", eng.compression],
                  ["POWER", eng.hp],
                  ["TORQUE", eng.torque],
                  ["TEMP", `${eng.temperature}°`],
                  ["TOKENS", `${eng.maxTokens} max`],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div style={{ fontSize: "8px", color: "#444", letterSpacing: "1px" }}>{k}</div>
                    <div style={{ fontSize: "11px", color: "#aaa" }}>{v}</div>
                  </div>
                ))}
              </div>
              {/* Select button */}
              <div style={{
                marginTop: "16px", padding: "8px", textAlign: "center",
                border: `1px solid ${eng.color}22`, borderRadius: "4px",
                fontSize: "10px", letterSpacing: "3px", color: eng.color,
              }}>
                INSTALL ENGINE →
              </div>
            </div>
          ))}
        </div>

        <div style={{ marginTop: "40px", fontSize: "9px", color: "#333", letterSpacing: "3px" }}>
          ALL INFERENCE RUNS REMOTELY VIA ANTHROPIC API · WEBGPU UI LAYER ACTIVE
        </div>
      </div>
    );
  }

  // ── Engine Bay Screen ─────────────────────────────────────────────────────
  const currentStroke = STROKES[strokePhase];

  return (
    <div style={{
      minHeight: "100vh", background: "#060606",
      fontFamily: "'Courier New', Courier, monospace",
      color: "#e0e0e0",
      display: "flex", flexDirection: "column",
      backgroundImage: `repeating-linear-gradient(0deg, transparent, transparent 39px, rgba(255,255,255,0.015) 40px),
        repeating-linear-gradient(90deg, transparent, transparent 39px, rgba(255,255,255,0.015) 40px)`,
    }}>
      {/* Top bar */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "10px 16px",
        background: "linear-gradient(90deg, #0d0d0d, #111)",
        borderBottom: "1px solid #1e1e1e",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <button
            onClick={() => { handleStop(); setScreen("garage"); }}
            style={{
              background: "none", border: "1px solid #333", borderRadius: "3px",
              color: "#888", padding: "4px 10px", cursor: "pointer",
              fontSize: "9px", letterSpacing: "2px",
            }}
          >
            ← GARAGE
          </button>
          <div style={{ fontSize: "10px", color: "#555", letterSpacing: "2px" }}>
            ENGINE BAY
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {/* Status light */}
          <div style={{
            width: 8, height: 8, borderRadius: "50%",
            background: isRunning ? "#f97316" : "#4ade80",
            boxShadow: isRunning ? "0 0 8px #f97316" : "0 0 6px #4ade80",
            animation: isRunning ? "pulse 0.5s infinite" : "none",
          }} />
          <div style={{ fontSize: "10px", letterSpacing: "2px", color: isRunning ? "#f97316" : "#4ade80" }}>
            {status}
          </div>
        </div>

        <div style={{ fontSize: "11px", color: preset?.color, letterSpacing: "2px", fontWeight: "bold" }}>
          {preset?.name} · {preset?.badge}
        </div>
      </div>

      {/* Main layout */}
      <div style={{ flex: 1, display: "grid", gridTemplateColumns: "1fr 340px", gridTemplateRows: "1fr auto", gap: 0 }}>

        {/* Three.js Canvas */}
        <div style={{
          gridColumn: "1", gridRow: "1",
          position: "relative",
          borderRight: "1px solid #1a1a1a",
          borderBottom: "1px solid #1a1a1a",
          minHeight: "320px",
        }}>
          <EngineCanvas strokePhase={strokePhase} isRunning={isRunning} strokeProgress={strokeProgress} />

          {/* Stroke phase overlay */}
          {isRunning && (
            <div style={{
              position: "absolute", top: "12px", left: "12px",
              background: "rgba(0,0,0,0.75)", backdropFilter: "blur(8px)",
              border: `1px solid ${currentStroke.color}44`,
              borderRadius: "6px", padding: "10px 14px",
            }}>
              <div style={{ fontSize: "8px", color: "#555", letterSpacing: "2px", marginBottom: "4px" }}>
                CURRENT STROKE
              </div>
              <div style={{
                fontSize: "16px", fontWeight: "bold", letterSpacing: "3px",
                color: currentStroke.color,
                textShadow: `0 0 10px ${currentStroke.color}`,
              }}>
                {currentStroke.name}
              </div>
              <div style={{ fontSize: "10px", color: "#666", letterSpacing: "1px" }}>
                {currentStroke.desc}
              </div>
              {/* Progress bar */}
              <div style={{ marginTop: "6px", height: "3px", background: "#222", borderRadius: "2px" }}>
                <div style={{
                  height: "100%", borderRadius: "2px",
                  width: `${strokeProgress * 100}%`,
                  background: currentStroke.color,
                  transition: "width 0.05s linear",
                  boxShadow: `0 0 6px ${currentStroke.color}`,
                }} />
              </div>
            </div>
          )}

          {/* Token counter */}
          {isRunning && (
            <div style={{
              position: "absolute", bottom: "12px", left: "12px",
              background: "rgba(0,0,0,0.8)", borderRadius: "4px",
              padding: "6px 10px", fontSize: "11px", color: "#888",
              display: "flex", gap: "16px",
            }}>
              <span style={{ color: "#f97316" }}>{tokenCount}</span> tokens
              <span style={{ color: "#4ade80" }}>{tokensPerSec.toFixed(1)}</span> tok/s
            </div>
          )}
        </div>

        {/* Right panel */}
        <div style={{
          gridColumn: "2", gridRow: "1 / 3",
          display: "flex", flexDirection: "column",
          background: "#0a0a0a",
          borderBottom: "1px solid #1a1a1a",
        }}>
          {/* Dashboard gauges */}
          <div style={{
            padding: "16px 12px 12px",
            borderBottom: "1px solid #1a1a1a",
          }}>
            <div style={{ fontSize: "8px", color: "#444", letterSpacing: "3px", marginBottom: "12px" }}>
              DASHBOARD
            </div>
            <div style={{ display: "flex", justifyContent: "space-around" }}>
              <Gauge label="RPM" value={tokensPerSec} max={80} unit="t/s" color="#f97316" warn={true} />
              <Gauge label="TEMP" value={memUsage} max={100} unit="%" color="#ef4444" warn={true} />
              <Gauge label="OIL" value={entropy} max={10} unit="ent" color="#4ade80" warn={false} />
            </div>
          </div>

          {/* ECU Flow Graph */}
          <div style={{
            padding: "12px",
            borderBottom: "1px solid #1a1a1a",
          }}>
            <div style={{ fontSize: "8px", color: "#444", letterSpacing: "3px", marginBottom: "10px" }}>
              ECU FLOW GRAPH
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
              {[
                { label: "REGEX", step: 0, color: "#a78bfa" },
                { label: "▸", step: -1, color: "#333" },
                { label: "TOKENS", step: 1, color: "#3b82f6" },
                { label: "▸", step: -1, color: "#333" },
                { label: "INFER", step: 2, color: "#f97316" },
                { label: "▸", step: -1, color: "#333" },
                { label: "OUTPUT", step: 3, color: "#4ade80" },
              ].map((n, i) =>
                n.label === "▸"
                  ? <div key={i} style={{ fontSize: "10px", color: "#333" }}>▸</div>
                  : <FlowNode key={i} label={n.label} active={flowStep === n.step} done={flowStep > n.step && flowStep !== -1} color={n.color} />
              )}
            </div>
            {preset?.temperature > 1.0 && (
              <div style={{ marginTop: "8px", fontSize: "9px", color: "#a78bfa", letterSpacing: "1px" }}>
                ⚡ TURBO: self-critique branch active
              </div>
            )}
          </div>

          {/* Engine specs */}
          <div style={{ padding: "12px", borderBottom: "1px solid #1a1a1a" }}>
            <div style={{ fontSize: "8px", color: "#444", letterSpacing: "3px", marginBottom: "8px" }}>
              ENGINE SPECS
            </div>
            {[
              ["MODEL", preset?.name],
              ["QUANT", preset?.badge],
              ["TEMP", preset?.temperature + "°"],
              ["MAX TOKENS", preset?.maxTokens],
              ["REGEX", preset?.regexStrict ? "STRICT" : "NORMAL"],
              ["TURBO", preset?.temperature > 1.0 ? "ON" : "OFF"],
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", marginBottom: "4px" }}>
                <span style={{ fontSize: "9px", color: "#444", letterSpacing: "1px" }}>{k}</span>
                <span style={{ fontSize: "9px", color: "#aaa" }}>{v}</span>
              </div>
            ))}
          </div>

          {/* Stroke cycle indicator */}
          <div style={{ padding: "12px", borderBottom: "1px solid #1a1a1a" }}>
            <div style={{ fontSize: "8px", color: "#444", letterSpacing: "3px", marginBottom: "8px" }}>
              4-STROKE CYCLE
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
              {STROKES.map((s, i) => (
                <div key={s.name} style={{
                  padding: "6px 8px", borderRadius: "3px",
                  background: strokePhase === i && isRunning ? `${s.color}22` : "#111",
                  border: `1px solid ${strokePhase === i && isRunning ? s.color : "#1a1a1a"}`,
                  transition: "all 0.15s",
                }}>
                  <div style={{ fontSize: "8px", fontWeight: "bold", color: strokePhase === i && isRunning ? s.color : "#444", letterSpacing: "1px" }}>
                    {i + 1}. {s.name}
                  </div>
                  <div style={{ fontSize: "7px", color: "#444" }}>{s.desc}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Output scroll */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "12px", minHeight: 0 }}>
            <div style={{ fontSize: "8px", color: "#444", letterSpacing: "3px", marginBottom: "8px", display: "flex", justifyContent: "space-between" }}>
              <span>EXHAUST OUTPUT</span>
              {output && <span style={{ color: "#333", cursor: "pointer" }} onClick={() => setOutput("")}>CLEAR</span>}
            </div>
            <div style={{
              flex: 1, overflowY: "auto", fontSize: "11px", lineHeight: "1.7",
              color: "#bbb", whiteSpace: "pre-wrap", wordBreak: "break-word",
              minHeight: "80px", maxHeight: "200px",
            }}>
              {output || <span style={{ color: "#333" }}>// output will stream here...</span>}
              {isRunning && <span style={{ animation: "blink 1s infinite", color: "#f97316" }}>█</span>}
            </div>
          </div>
        </div>

        {/* Bottom control bar */}
        <div style={{
          gridColumn: "1", gridRow: "2",
          padding: "12px 16px",
          background: "#0a0a0a",
          display: "flex", flexDirection: "column", gap: "10px",
        }}>
          {/* Regex scrub preview */}
          {showScrub && scrubbed && (
            <div style={{
              padding: "8px 10px", background: "#0d0d1a",
              border: "1px solid #2a2a4a", borderRadius: "4px",
              fontSize: "9px", color: "#7070cc", letterSpacing: "1px",
              maxHeight: "50px", overflow: "hidden", textOverflow: "ellipsis",
            }}>
              <span style={{ color: "#444" }}>SCRUBBED: </span>{scrubbed}
            </div>
          )}

          <div style={{ display: "flex", gap: "10px", alignItems: "flex-end" }}>
            {/* Gas tank / prompt input */}
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: "8px", color: "#444", letterSpacing: "2px", marginBottom: "5px" }}>
                ⛽ GAS TANK — ENTER PROMPT
              </div>
              <textarea
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && e.ctrlKey) handleTurnKey(); }}
                placeholder="// inject fuel here... (Ctrl+Enter to run)"
                disabled={isRunning}
                rows={2}
                style={{
                  width: "100%", padding: "10px 12px",
                  background: "#0d0d0d", border: "1px solid #222",
                  borderRadius: "4px", color: "#ddd",
                  fontFamily: "monospace", fontSize: "12px", lineHeight: 1.5,
                  resize: "none", outline: "none", boxSizing: "border-box",
                  transition: "border-color 0.2s",
                }}
                onFocus={e => e.target.style.borderColor = "#f97316"}
                onBlur={e => e.target.style.borderColor = "#222"}
              />
            </div>

            {/* Controls */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {!isRunning ? (
                <button
                  onClick={handleTurnKey}
                  disabled={!prompt.trim()}
                  style={{
                    padding: "10px 20px",
                    background: prompt.trim() ? "linear-gradient(135deg, #f97316, #ea580c)" : "#1a1a1a",
                    border: "none", borderRadius: "4px",
                    color: prompt.trim() ? "#fff" : "#444",
                    fontFamily: "monospace", fontSize: "11px", fontWeight: "bold",
                    letterSpacing: "3px", cursor: prompt.trim() ? "pointer" : "not-allowed",
                    boxShadow: prompt.trim() ? "0 0 15px rgba(249,115,22,0.4)" : "none",
                    transition: "all 0.2s",
                  }}
                >
                  🔑 TURN KEY
                </button>
              ) : (
                <button
                  onClick={handleStop}
                  style={{
                    padding: "10px 20px",
                    background: "linear-gradient(135deg, #7f1d1d, #991b1b)",
                    border: "1px solid #ef4444", borderRadius: "4px",
                    color: "#fca5a5", fontFamily: "monospace",
                    fontSize: "11px", fontWeight: "bold", letterSpacing: "3px",
                    cursor: "pointer", animation: "pulse 1s infinite",
                  }}
                >
                  ■ KILL
                </button>
              )}
              <button
                onClick={() => setShowScrub(!showScrub)}
                style={{
                  padding: "5px 10px", background: "none",
                  border: "1px solid #222", borderRadius: "3px",
                  color: "#555", fontFamily: "monospace", fontSize: "8px",
                  letterSpacing: "1px", cursor: "pointer",
                }}
              >
                {showScrub ? "HIDE SCRUB" : "SHOW SCRUB"}
              </button>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
        textarea::placeholder { color: #333; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: #0a0a0a; }
        ::-webkit-scrollbar-thumb { background: #2a2a2a; border-radius: 2px; }
      `}</style>
    </div>
  );
}
