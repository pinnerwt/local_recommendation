'use client';

import { useRef, useMemo, useEffect, useCallback } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import styles from './HeroScene.module.css';
import { useScrollTransition } from './useScrollTransition';
import { buildParticleAttributes } from './particleAttributes';
import { vertexShader } from './shaders/vertexShader.glsl';
import { fragmentShader } from './shaders/fragmentShader.glsl';

const PARTICLE_COUNT = 2000;

function ParticleField() {
  const scrollRef = useScrollTransition();
  const mouseNdc = useRef({ x: 0, y: 0 });
  const { camera } = useThree();

  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const zPlane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), []);
  const intersectPoint = useMemo(() => new THREE.Vector3(), []);
  const pointerVec = useMemo(() => new THREE.Vector2(), []);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      mouseNdc.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouseNdc.current.y = -(e.clientY / window.innerHeight) * 2 + 1;
    };

    document.addEventListener('mousemove', onMouseMove, { passive: true });
    return () => document.removeEventListener('mousemove', onMouseMove);
  }, []);

  const attrs = useMemo(() => buildParticleAttributes(PARTICLE_COUNT), []);

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uTransition: { value: 0 },
        uPointer: { value: new THREE.Vector2(0, 0) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
  }, []);

  useFrame((state) => {
    if (!material) return;
    const u = material.uniforms;
    if (!u.uTime || !u.uTransition || !u.uPointer) return;

    u.uTime.value = state.clock.elapsedTime;
    u.uTransition.value = scrollRef.current;

    pointerVec.set(mouseNdc.current.x, mouseNdc.current.y);
    raycaster.setFromCamera(pointerVec, camera);
    raycaster.ray.intersectPlane(zPlane, intersectPoint);
    u.uPointer.value.set(intersectPoint.x, intersectPoint.y);
  });

  return (
    <points material={material}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[attrs.positions, 3]} />
        <bufferAttribute attach="attributes-aRandom" args={[attrs.randoms, 1]} />
        <bufferAttribute attach="attributes-aIndex" args={[attrs.indices, 1]} />
      </bufferGeometry>
    </points>
  );
}

export default function HeroScene() {
  const handleCreated = useCallback((state: { gl: THREE.WebGLRenderer }) => {
    state.gl.setClearColor(0x000000, 0);
  }, []);

  return (
    <div className={styles.canvasContainer}>
      <Canvas
        camera={{ position: [0, 0, 5], fov: 50 }}
        gl={{ alpha: true, antialias: true }}
        dpr={[1, 2]}
        onCreated={handleCreated}
      >
        <ParticleField />
      </Canvas>
    </div>
  );
}
