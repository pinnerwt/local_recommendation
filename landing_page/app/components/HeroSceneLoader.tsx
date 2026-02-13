'use client';

import dynamic from 'next/dynamic';

const HeroScene = dynamic(() => import('./HeroScene'), { ssr: false });

export default function HeroSceneLoader() {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none' as const,
        background: 'linear-gradient(180deg, #0a0a0f 0%, #111128 100%)',
      }}
    >
      <HeroScene />
    </div>
  );
}
