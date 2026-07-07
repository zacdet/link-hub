import { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import * as THREE from "three";

const canvasStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  width: "100%",
  height: "100%",
  zIndex: 0,
};

function Field({ reduced, accent }: { reduced: boolean; accent: string }) {
  const ref = useRef<THREE.Points>(null);
  const matRef = useRef<THREE.PointsMaterial>(null);
  const isMobile = typeof window !== "undefined" && window.innerWidth < 640;
  const count = isMobile ? 1600 : 3600;

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const radius = 3.5 + Math.pow(Math.random(), 0.6) * 8;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      arr[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      arr[i * 3 + 2] = radius * Math.cos(phi);
    }
    return arr;
  }, [count]);

  useFrame((state, delta) => {
    if (matRef.current) matRef.current.color.set(accent);
    if (!ref.current || reduced) return;
    ref.current.rotation.y += delta * 0.025;
    const targetX = state.pointer.y * 0.25;
    ref.current.rotation.x += (targetX - ref.current.rotation.x) * 0.04;
    ref.current.position.x += (state.pointer.x * 0.6 - ref.current.position.x) * 0.03;
    ref.current.position.y += (state.pointer.y * 0.6 - ref.current.position.y) * 0.03;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" array={positions} count={count} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial
        ref={matRef}
        size={0.035}
        color={accent}
        transparent
        opacity={0.85}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

export default function ParticlesScene({
  reduced,
  accent = "#d8be8c",
  background = "#07070a",
}: {
  reduced: boolean;
  accent?: string;
  background?: string;
}) {
  return (
    <Canvas
      className="v2-canvas"
      style={canvasStyle}
      dpr={[1, Math.min(2, typeof window !== "undefined" ? window.devicePixelRatio : 1)]}
      camera={{ position: [0, 0, 9], fov: 60 }}
    >
      <color attach="background" args={[background]} />
      <Field reduced={reduced} accent={accent} />
      {!reduced && (
        <EffectComposer>
          <Bloom intensity={0.5} luminanceThreshold={0.2} luminanceSmoothing={0.4} mipmapBlur />
        </EffectComposer>
      )}
    </Canvas>
  );
}
