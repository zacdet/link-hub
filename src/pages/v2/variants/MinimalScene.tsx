import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

const canvasStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  width: "100%",
  height: "100%",
  zIndex: 0,
};

function Halo({ reduced, accent }: { reduced: boolean; accent: string }) {
  const outer = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);
  const outerMat = useRef<THREE.MeshBasicMaterial>(null);
  const innerMat = useRef<THREE.MeshBasicMaterial>(null);

  useFrame((_, delta) => {
    if (outerMat.current) outerMat.current.color.set(accent);
    if (innerMat.current) innerMat.current.color.set(accent);
    if (reduced) return;
    if (outer.current) {
      outer.current.rotation.y += delta * 0.045;
      outer.current.rotation.x += delta * 0.014;
    }
    if (inner.current) {
      inner.current.rotation.y -= delta * 0.07;
      inner.current.rotation.z += delta * 0.02;
    }
  });

  return (
    <group>
      <mesh ref={outer} scale={3.6}>
        <icosahedronGeometry args={[1, 1]} />
        <meshBasicMaterial ref={outerMat} color={accent} wireframe transparent opacity={0.16} />
      </mesh>
      <mesh ref={inner} scale={2.0} rotation={[0.5, 0.8, 0]}>
        <icosahedronGeometry args={[1, 0]} />
        <meshBasicMaterial ref={innerMat} color={accent} wireframe transparent opacity={0.09} />
      </mesh>
    </group>
  );
}

export default function MinimalScene({
  reduced,
  accent = "#c8a86b",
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
      camera={{ position: [0, 0, 6], fov: 55 }}
    >
      <color attach="background" args={[background]} />
      <fog attach="fog" args={[background, 6, 16]} />
      <Halo reduced={reduced} accent={accent} />
    </Canvas>
  );
}
