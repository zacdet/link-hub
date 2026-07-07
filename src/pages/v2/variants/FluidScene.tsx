import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { ScreenQuad } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import * as THREE from "three";

const canvasStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  width: "100%",
  height: "100%",
  zIndex: 0,
};

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform vec2 uRes;
  uniform vec3 uAccent;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p *= 2.0;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uRes.x / max(uRes.y, 1.0);
    vec2 p = (uv - 0.5);
    p.x *= aspect;
    float t = uTime * 0.045;

    vec2 q = vec2(fbm(p * 1.6 + t), fbm(p * 1.6 + vec2(5.2, 1.3) - t));
    vec2 r = vec2(
      fbm(p * 1.6 + 2.0 * q + vec2(1.7, 9.2) + t * 0.6),
      fbm(p * 1.6 + 2.0 * q + vec2(8.3, 2.8) - t * 0.6)
    );
    float f = fbm(p * 1.6 + 2.4 * r);

    vec3 base = vec3(0.027, 0.027, 0.043);
    vec3 deep = vec3(0.08, 0.07, 0.14);
    vec3 cool = vec3(0.04, 0.10, 0.12);
    vec3 col = mix(base, deep, smoothstep(0.1, 0.9, f));
    col = mix(col, cool, smoothstep(0.3, 0.8, r.y) * 0.4);

    float glow = smoothstep(0.5, 0.95, f + 0.28 * r.x);
    col += uAccent * glow * 0.7;

    col += (hash(uv * uRes) - 0.5) * 0.015;

    gl_FragColor = vec4(col, 1.0);
  }
`;

function FluidPlane({ reduced, accent }: { reduced: boolean; accent: string }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uAccent: { value: new THREE.Color(accent) },
    }),
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useFrame((state) => {
    if (!reduced) uniforms.uTime.value = state.clock.elapsedTime;
    uniforms.uRes.value.set(state.size.width, state.size.height);
    uniforms.uAccent.value.set(accent);
  });

  return (
    <ScreenQuad>
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
      />
    </ScreenQuad>
  );
}

export default function FluidScene({
  reduced,
  accent = "#c8a86b",
}: {
  reduced: boolean;
  accent?: string;
}) {
  return (
    <Canvas
      className="v2-canvas"
      style={canvasStyle}
      dpr={[1, Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio : 1)]}
      gl={{ antialias: false }}
    >
      <FluidPlane reduced={reduced} accent={accent} />
      {!reduced && (
        <EffectComposer>
          <Bloom intensity={0.7} luminanceThreshold={0.45} luminanceSmoothing={0.35} mipmapBlur />
        </EffectComposer>
      )}
    </Canvas>
  );
}
