import { Box, Upload } from 'lucide-react'
import { importFiles, pickFiles } from '../../lib/assets'
import type { CrakenNode, Scene3DProps } from '../../model/types'
import { SCENE_PRESETS } from '../../motion/presets'
import { useProject } from '../../store/project'
import { useShallow } from 'zustand/react/shallow'
import { ColorField, NumberField, Row, Section, Segmented, Select, Slider, Toggle } from '../controls/controls'
import { toast } from '../toast'
import { DeferredText } from './ContentSection'

/** 3D object, material, lighting, camera and behaviour (the 3D motion presets). */
export function SceneSection({ node }: { node: CrakenNode }) {
  const scene = node.props.scene!
  const models = useProject(useShallow((s) => Object.values(s.doc!.assets).filter((a) => a.kind === 'model')))
  const set = (patch: Partial<Scene3DProps>, label = 'Edit 3D scene') =>
    useProject.getState().commit(label, (d) => {
      const n = d.nodes[node.id]
      if (n?.props.scene) Object.assign(n.props.scene, patch)
    })
  const scrub = (key: keyof Scene3DProps, label: string) => ({
    onScrubStart: () => useProject.getState().begin(label),
    onScrub: (v: number) =>
      useProject.getState().preview((d) => {
        const n = d.nodes[node.id]
        if (n?.props.scene) (n.props.scene as unknown as Record<string, number>)[key] = v
      }),
    onScrubEnd: () => useProject.getState().end(),
  })
  const numField = (key: keyof Scene3DProps, label: string, extra: { min?: number; max?: number; step?: number; unit?: string } = {}) => (
    <NumberField label={label} value={scene[key] as number} onCommit={(v) => set({ [key]: v } as Partial<Scene3DProps>)} {...scrub(key, label)} {...extra} />
  )
  const uploadModel = async () => {
    const files = await pickFiles('.glb,model/gltf-binary')
    if (!files.length) return
    const { assets, errors } = await importFiles(files)
    errors.forEach((e) => toast(e, 'error'))
    if (assets[0]) set({ source: 'model', modelAssetId: assets[0].id }, 'Use 3D model')
  }

  return (
    <>
      <Section title="3D object" id="scene-object">
        <Segmented
          aria-label="Object source"
          value={scene.source}
          onChange={(v) => set({ source: v })}
          options={[
            { value: 'primitive', label: 'Shape' },
            { value: 'model', label: 'Model (.glb)' },
          ]}
        />
        {scene.source === 'primitive' ? (
          <Select
            aria-label="Shape"
            value={scene.primitive}
            onChange={(v) => set({ primitive: v })}
            options={[
              { value: 'torusKnot', label: 'Torus knot' },
              { value: 'sphere', label: 'Sphere' },
              { value: 'box', label: 'Cube' },
              { value: 'torus', label: 'Ring' },
              { value: 'icosahedron', label: 'Gem' },
              { value: 'capsule', label: 'Capsule' },
              { value: 'cone', label: 'Cone' },
            ]}
          />
        ) : (
          <div className="media-row">
            <Select
              aria-label="Model"
              value={scene.modelAssetId ?? ''}
              onChange={(v) => v && set({ modelAssetId: v })}
              options={[{ value: '', label: models.length ? 'Choose a model…' : 'No models yet' }, ...models.map((m) => ({ value: m.id, label: m.name }))]}
            />
            <button className="btn" onClick={uploadModel}>
              <Upload size={13} /> .glb
            </button>
          </div>
        )}
        {scene.source === 'model' && <p className="hint">Export from Blender as glTF Binary (.glb). Keep models under ~10 MB for fast pages.</p>}
        <Row cols={3}>
          {numField('rotX', 'X°', { min: -180, max: 180 })}
          {numField('rotY', 'Y°', { min: -180, max: 180 })}
          {numField('rotZ', 'Z°', { min: -180, max: 180 })}
        </Row>
        <Row cols={2}>
          {numField('objectScale', 'Scale', { min: 0.1, max: 5, step: 0.05 })}
          <span />
        </Row>
      </Section>

      <Section title="Material" id="scene-material">
        {scene.source === 'primitive' && (
          <ColorField
            label="Base colour"
            value={scene.color}
            onCommit={(v) => set({ color: v })}
            onStart={() => useProject.getState().begin('Base colour')}
            onPreview={(v) => useProject.getState().preview((d) => void (d.nodes[node.id].props.scene!.color = v))}
            onEnd={() => useProject.getState().end()}
          />
        )}
        <Row label="Metal">
          <Slider aria-label="Metalness" value={scene.metalness} min={0} max={1} {...scrub('metalness', 'Metalness')} />
        </Row>
        <Row label="Rough">
          <Slider aria-label="Roughness" value={scene.roughness} min={0} max={1} {...scrub('roughness', 'Roughness')} />
        </Row>
        <Row label="Glow">
          <ColorField label="Emissive colour" value={scene.emissive} onCommit={(v) => set({ emissive: v })} />
        </Row>
        <Row label="Glow amt">
          <Slider aria-label="Emissive intensity" value={scene.emissiveIntensity} min={0} max={3} {...scrub('emissiveIntensity', 'Glow')} />
        </Row>
        <Toggle checked={scene.wireframe} onChange={(v) => set({ wireframe: v })} label="Wireframe" />
      </Section>

      <Section title="Light & camera" id="scene-light">
        <Segmented
          aria-label="Lighting"
          value={scene.environment}
          onChange={(v) => set({ environment: v })}
          options={[
            { value: 'studio', label: 'Studio' },
            { value: 'soft', label: 'Soft' },
            { value: 'dramatic', label: 'Dramatic' },
          ]}
        />
        <Row label="Backdrop">
          <ColorField allowNone label="Scene background" value={scene.background} onCommit={(v) => set({ background: v })} />
        </Row>
        <Row cols={2}>
          {numField('cameraDistance', 'Dist', { min: 1, max: 30, step: 0.1 })}
          {numField('fov', 'FOV', { min: 10, max: 90 })}
        </Row>
      </Section>

      <Section title="3D motion" id="scene-motion">
        <div className="preset-chips">
          {SCENE_PRESETS.map((p) => (
            <button key={p.id} className="chip" title={p.description} onClick={() => set(p.patch as Partial<Scene3DProps>, `3D: ${p.name}`)}>
              <Box size={12} /> {p.name}
            </button>
          ))}
        </div>
        <Row label="Spin">
          <Slider aria-label="Spin speed" value={scene.spin} min={-3} max={3} step={0.05} {...scrub('spin', 'Spin')} />
        </Row>
        <Row label="Float">
          <Slider aria-label="Float amount" value={scene.float} min={0} max={0.6} {...scrub('float', 'Float')} />
        </Row>
        <Row label="Follow">
          <Slider aria-label="Pointer follow" value={scene.pointerFollow} min={0} max={1} {...scrub('pointerFollow', 'Pointer follow')} />
        </Row>
        <Row label="Scroll">
          <Slider aria-label="Scroll rotation" value={scene.scrollRotate} min={-2} max={2} step={0.05} {...scrub('scrollRotate', 'Scroll rotation')} />
        </Row>
        <Toggle checked={scene.orbitControls} onChange={(v) => set({ orbitControls: v })} label="Visitors can drag to orbit" />
        <DeferredText label="Accessible description" value={node.props.ariaLabel ?? ''} placeholder="e.g. Rotating render of the product" onCommit={(ariaLabel) => useProject.getState().commit('Edit description', (d) => void (d.nodes[node.id].props.ariaLabel = ariaLabel))} />
        <p className="hint">Motion pauses when the scene is off-screen and respects visitors' reduced-motion setting.</p>
      </Section>
    </>
  )
}
