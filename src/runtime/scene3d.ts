import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { Scene3DProps } from '../model/types'

/**
 * Website-oriented 3D scene. One object (primitive or glTF model), studio
 * lighting, and behaviour presets (spin, float, pointer follow, scroll turn,
 * orbit). Shared by the editor canvas and exported sites.
 */

export interface SceneHandle {
  update(props: Scene3DProps, modelUrl?: string | null): void
  destroy(): void
}

export interface SceneOptions {
  modelUrl?: string | null
  reducedMotion?: boolean
  /** editor: don't capture pointer for orbit controls */
  editor?: boolean
}

function geometryFor(kind: Scene3DProps['primitive']): THREE.BufferGeometry {
  switch (kind) {
    case 'sphere':
      return new THREE.SphereGeometry(1, 96, 64)
    case 'box':
      return new THREE.BoxGeometry(1.5, 1.5, 1.5, 4, 4, 4)
    case 'torus':
      return new THREE.TorusGeometry(1, 0.38, 64, 160)
    case 'icosahedron':
      return new THREE.IcosahedronGeometry(1.15, 0)
    case 'capsule':
      return new THREE.CapsuleGeometry(0.6, 1.1, 16, 48)
    case 'cone':
      return new THREE.ConeGeometry(1, 1.8, 96)
    default:
      return new THREE.TorusKnotGeometry(0.85, 0.3, 300, 48)
  }
}

export function mountScene(container: HTMLElement, initial: Scene3DProps, opts: SceneOptions = {}): SceneHandle {
  let props = initial
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%'
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(props.fov, 1, 0.05, 200)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTex

  const key = new THREE.DirectionalLight(0xffffff, 0)
  key.position.set(3, 4, 5)
  const rim = new THREE.DirectionalLight(0xffffff, 0)
  rim.position.set(-4, 2, -3)
  scene.add(key, rim)

  const pivot = new THREE.Group() // behaviour transforms
  const holder = new THREE.Group() // static user rotation/scale
  pivot.add(holder)
  scene.add(pivot)

  const material = new THREE.MeshPhysicalMaterial()
  let mesh: THREE.Object3D | null = null
  let currentGeomKey = ''
  let currentModel: string | null = null
  const loader = new GLTFLoader()

  let controls: OrbitControls | null = null

  function applyLook() {
    material.color.set(props.color)
    material.metalness = props.metalness
    material.roughness = props.roughness
    material.wireframe = props.wireframe
    material.emissive.set(props.emissive)
    material.emissiveIntensity = props.emissiveIntensity
    material.clearcoat = props.metalness > 0.5 ? 0.6 : 0.2
    material.needsUpdate = true

    const env = props.environment
    scene.environmentIntensity = env === 'studio' ? 1 : env === 'soft' ? 0.6 : 0.25
    key.intensity = env === 'dramatic' ? 3.2 : env === 'soft' ? 0.8 : 0.4
    rim.intensity = env === 'dramatic' ? 2 : 0.3
    renderer.toneMappingExposure = env === 'dramatic' ? 1.1 : 1

    if (props.background && props.background !== 'transparent') {
      scene.background = new THREE.Color(props.background)
    } else scene.background = null

    camera.fov = props.fov
    camera.position.set(0, 0, props.cameraDistance)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()

    holder.rotation.set(THREE.MathUtils.degToRad(props.rotX), THREE.MathUtils.degToRad(props.rotY), THREE.MathUtils.degToRad(props.rotZ))
    holder.scale.setScalar(props.objectScale)

    const wantsControls = props.orbitControls && !opts.editor
    if (wantsControls && !controls) {
      controls = new OrbitControls(camera, renderer.domElement)
      controls.enableDamping = true
      controls.enableZoom = false
    } else if (!wantsControls && controls) {
      controls.dispose()
      controls = null
    }
  }

  function setObject(modelUrl: string | null | undefined) {
    if (props.source === 'model' && modelUrl) {
      if (currentModel === modelUrl) return
      currentModel = modelUrl
      currentGeomKey = ''
      loader.load(
        modelUrl,
        (gltf) => {
          if (currentModel !== modelUrl) return
          const obj = gltf.scene
          // centre and normalise to ~2 world units
          const box = new THREE.Box3().setFromObject(obj)
          const size = box.getSize(new THREE.Vector3()).length() || 1
          const centre = box.getCenter(new THREE.Vector3())
          obj.position.sub(centre)
          const wrap = new THREE.Group()
          wrap.add(obj)
          wrap.scale.setScalar(2.6 / size)
          replace(wrap)
        },
        undefined,
        () => {
          /* keep the previous object if loading fails */
        },
      )
      return
    }
    const k = props.primitive
    if (k === currentGeomKey) return
    currentGeomKey = k
    currentModel = null
    replace(new THREE.Mesh(geometryFor(k), material))
  }

  function replace(obj: THREE.Object3D) {
    if (mesh) {
      holder.remove(mesh)
      mesh.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        m.geometry?.dispose()
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        for (const mt of mats) if (mt && mt !== material) mt.dispose()
      })
    }
    mesh = obj
    holder.add(obj)
    render()
  }

  // ------------------------------------------------------------ sizing
  const resize = () => {
    const w = container.clientWidth || 1
    const h = container.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    render()
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
  ro?.observe(container)

  // ------------------------------------------------------------ input
  const pointer = { x: 0, y: 0 }
  const onPointer = (e: PointerEvent) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1
  }
  window.addEventListener('pointermove', onPointer, { passive: true })

  // ------------------------------------------------------------ loop
  let visible = true
  const io =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((e) => {
          visible = e[0]?.isIntersecting ?? true
          if (visible) loop()
        })
      : null
  io?.observe(container)

  let raf = 0
  const clock = new THREE.Clock()
  let follow = { x: 0, y: 0 }

  function render() {
    renderer.render(scene, camera)
  }

  function loop() {
    if (raf) return
    raf = requestAnimationFrame(frame)
  }

  function frame() {
    raf = 0
    if (!visible) return
    const t = clock.getElapsedTime()
    const still = !!opts.reducedMotion
    if (!still) {
      pivot.rotation.y = (t / 10) * Math.PI * 2 * props.spin
      pivot.position.y = Math.sin(t * 1.3) * props.float
      follow.x += (pointer.x - follow.x) * 0.06
      follow.y += (pointer.y - follow.y) * 0.06
      pivot.rotation.y += follow.x * props.pointerFollow * 0.8
      pivot.rotation.x = follow.y * props.pointerFollow * 0.5
      if (props.scrollRotate) {
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
        pivot.rotation.y += (window.scrollY / max) * Math.PI * 2 * props.scrollRotate
      }
    }
    controls?.update()
    render()
    const moving = !still && (props.spin || props.float || props.pointerFollow || props.scrollRotate || controls)
    if (moving) loop()
  }

  applyLook()
  setObject(opts.modelUrl)
  resize()
  loop()

  return {
    update(next, modelUrl) {
      props = next
      applyLook()
      setObject(modelUrl ?? opts.modelUrl)
      loop()
      render()
    },
    destroy() {
      cancelAnimationFrame(raf)
      ro?.disconnect()
      io?.disconnect()
      window.removeEventListener('pointermove', onPointer)
      controls?.dispose()
      if (mesh) holder.remove(mesh)
      material.dispose()
      envTex.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
