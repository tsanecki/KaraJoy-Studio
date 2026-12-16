const SongBackground = (() => {
  function normalize(value) {
    const mode = ['none','random','preset','plasma'].includes(value?.mode) ? value.mode : 'plasma';
    const preset = typeof value?.preset === 'string' && value.preset.length <= 256 ? value.preset : '';
    return {mode, preset};
  }
  function eligible(scene) {
    // Protect author-supplied media even when it starts later in the timeline.
    return !!scene && !scene.layers.some(l => ['video','image','visualization','cdg','solid'].includes(l.type));
  }
  function choose(settings, token, names) {
    const {mode,preset} = normalize(settings);
    if (mode === 'none' || mode === 'plasma') return {mode};
    if (!names.length) return {mode:'plasma'};
    if (mode === 'preset') return names.includes(preset) ? {mode,preset} : {mode:'plasma'};
    // Each install gets a random UUID. Both windows use the same token.
    let hash = 2166136261;
    for (const c of token) hash = Math.imul(hash ^ c.charCodeAt(0),16777619);
    return {mode:'preset',preset:names[(hash >>> 0) % names.length]};
  }
  function samples(bytes) {
    return Array.isArray(bytes) && bytes.length === 1024 && bytes.every(n=>Number.isInteger(n) && n>=0 && n<=255) ? bytes : null;
  }
  return {normalize,eligible,choose,samples};
})();
if (typeof module !== 'undefined') module.exports = SongBackground;
