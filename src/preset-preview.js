// Feed authored visualizations to the same WebGL and Canvas renderers as KaraJoy.
let songVisuals = null;
globalThis.StudioPresetAdapter = {
  reset() {
    songVisuals?.load({ scene: { layers: [] }, background: { mode: 'none' } });
    songVisuals = null;
  },
  load(project, report) {
    if (!project.scene.layers.some((layer) => layer.type === 'visualization')) return;
    songVisuals = createSongVisuals(report);
    songVisuals.load({ scene: project.scene, manifest: project.manifest, background: { mode: 'none' } });
  },
  parse(text) {
    const preset = MilkDrop.parsePreset(text, { butterchurn: true });
    if (!Object.hasOwn(KaraPresets, preset.bundledName)) delete preset.bundledName;
    return preset;
  },
  capture(analyser) {
    songVisuals?.capture(analyser);
  },
};
