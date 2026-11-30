import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface HeroOrbitalSceneProps {
  reducedMotion?: boolean;
}

const _vec3 = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3(1, 1, 1);

/**
 * Abstract Neo-Renaissance Futurism orbital-light & neural thread geometry.
 * - Never recreates MSIT-LOGO-001 or adds a second globe
 * - Follows Three.js software-WebGL guard (isSoftwareGl + afterDraw)
 * - Disposes all geometry/materials/renderer cleanly on unmount
 */
export const HeroOrbitalScene: React.FC<HeroOrbitalSceneProps> = ({ reducedMotion = false }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallbackActive, setFallbackActive] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      reducedMotion ||
      (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    if (prefersReduced) {
      setFallbackActive(true);
      return;
    }

    let isSoftwareGl = false;
    try {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) {
        setFallbackActive(true);
        return;
      }
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      setFallbackActive(true);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallbackActive(true);
      return;
    }

    const width = Math.max(container.clientWidth, 300);
    const height = Math.max(container.clientHeight, 300);
    const isMobile = width < 768;

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x101114, 0.045);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0.4, 9.2);

    // 3-point warm/cool lighting
    const hemiLight = new THREE.HemisphereLight(0xd7d9e0, 0x101114, 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xf6f2e8, 1.45);
    keyLight.position.set(5, 6, 7);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x2459e0, 1.1);
    rimLight.position.set(-6, -3, -4);
    scene.add(rimLight);

    // Composite multi-part orbital group (3+ distinct geometric assemblies)
    const orbitalGroup = new THREE.Group();
    orbitalGroup.position.set(width >= 1024 ? 2.1 : 0.85, width >= 1024 ? -0.1 : -1.55, -0.7);
    scene.add(orbitalGroup);

    const goldMetal = new THREE.MeshPhysicalMaterial({
      color: 0xc6a66d,
      metalness: 0.92,
      roughness: 0.18,
      clearcoat: 0.4,
    });

    const blueFiber = new THREE.MeshPhysicalMaterial({
      color: 0x2459e0,
      metalness: 0.55,
      roughness: 0.25,
      emissive: 0x122d73,
      emissiveIntensity: 0.35,
    });

    const silverWire = new THREE.MeshStandardMaterial({
      color: 0xd7d9e0,
      metalness: 0.75,
      roughness: 0.35,
    });

    const outerRingGeo = new THREE.TorusGeometry(3.25, 0.025, 16, 96);
    const outerRing = new THREE.Mesh(outerRingGeo, goldMetal);
    outerRing.rotation.x = Math.PI * 0.36;
    outerRing.rotation.y = Math.PI * 0.12;
    orbitalGroup.add(outerRing);

    const innerRingGeo = new THREE.TorusGeometry(2.45, 0.018, 12, 84);
    const innerRing = new THREE.Mesh(innerRingGeo, blueFiber);
    innerRing.rotation.x = -Math.PI * 0.28;
    innerRing.rotation.z = Math.PI * 0.18;
    orbitalGroup.add(innerRing);

    // Parametric helical thread using TubeGeometry
    const helixPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 64; i++) {
      const t = (i / 64) * Math.PI * 2;
      helixPts.push(new THREE.Vector3(Math.cos(t) * 2.85, Math.sin(t * 2) * 0.65, Math.sin(t) * 2.85));
    }
    const curve = new THREE.CatmullRomCurve3(helixPts, true);
    const threadGeo = new THREE.TubeGeometry(curve, 96, 0.014, 8, true);
    const threadMesh = new THREE.Mesh(threadGeo, silverWire);
    orbitalGroup.add(threadMesh);

    // InstancedMesh orbital nodes (> 20 repeated nodes)
    const nodeCount = 28;
    const nodeGeo = new THREE.OctahedronGeometry(0.055, 0);
    const nodeInstanced = new THREE.InstancedMesh(nodeGeo, goldMetal, nodeCount);
    const nodeAngles: number[] = [];
    const nodeRadii: number[] = [];
    for (let i = 0; i < nodeCount; i++) {
      const a = (i / nodeCount) * Math.PI * 2;
      const r = i % 2 === 0 ? 3.25 : 2.45;
      nodeAngles.push(a);
      nodeRadii.push(r);
      _vec3.set(Math.cos(a) * r, Math.sin(a * 2) * 0.45, Math.sin(a) * r);
      _mat4.compose(_vec3, _quat, _scale);
      nodeInstanced.setMatrixAt(i, _mat4);
    }
    nodeInstanced.instanceMatrix.needsUpdate = true;
    nodeInstanced.computeBoundingSphere();
    orbitalGroup.add(nodeInstanced);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 0.35;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 0.25;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth, 300);
      const h = Math.max(container.clientHeight, 300);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let frameId = 0;
    let disposed = false;
    let isVisible = true;
    let isInViewport = true;

    const io = new IntersectionObserver(
      (entries) => {
        isInViewport = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    const onVisibilityChange = () => {
      isVisible = document.visibilityState === 'visible';
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const startTimeMs = performance.now();
    let lastTimeMs = startTimeMs;
    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const dt = Math.min((nowMs - lastTimeMs) / 1000, 0.1);
      lastTimeMs = nowMs;
      const elapsed = (nowMs - startTimeMs) / 1000;

      if (isVisible && isInViewport) {
        orbitalGroup.rotation.y += dt * 0.18;
        orbitalGroup.rotation.x = THREE.MathUtils.damp(orbitalGroup.rotation.x, pointerY, 3, dt);
        orbitalGroup.rotation.z = THREE.MathUtils.damp(orbitalGroup.rotation.z, -pointerX, 3, dt);
        innerRing.rotation.y = elapsed * 0.22;
        threadMesh.rotation.z = elapsed * 0.12;
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    // Initial render
    renderer.render(scene, camera);
    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);

      outerRingGeo.dispose();
      innerRingGeo.dispose();
      threadGeo.dispose();
      nodeGeo.dispose();
      goldMetal.dispose();
      blueFiber.dispose();
      silverWire.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [reducedMotion]);

  if (fallbackActive) {
    return (
      <div
        data-testid="hero-3d-fallback"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden opacity-55"
      >
        <svg viewBox="0 0 600 600" className="h-full w-full" fill="none">
          <circle cx="300" cy="300" r="210" stroke="#C6A66D" strokeOpacity="0.35" strokeWidth="1" />
          <circle cx="300" cy="300" r="155" stroke="#2459E0" strokeOpacity="0.4" strokeWidth="1" />
          <line x1="60" y1="300" x2="540" y2="300" stroke="#C6A66D" strokeOpacity="0.22" strokeWidth="1" />
          <circle cx="145" cy="300" r="3" fill="#2459E0" />
          <circle cx="300" cy="300" r="3.5" fill="#C6A66D" />
          <circle cx="455" cy="300" r="3" fill="#2459E0" />
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="hero-3d-canvas"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden opacity-55"
    />
  );
};

export default HeroOrbitalScene;
