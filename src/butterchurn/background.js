const SongBackground = (() => {
  function normalize(value) {
    const mode = ["none", "random", "preset", "plasma"].includes(value?.mode)
      ? value.mode
      : "plasma";
    const preset =
      typeof value?.preset === "string" && value.preset.length <= 256
        ? value.preset
        : "";
    // Omit the default to preserve the shape of existing settings files.
    return {
      mode,
      preset,
      ...(value?.source === "none" ? { source: "none" } : {}),
    };
  }
  // Same background layers as the original eligibility check. Sprites and
  // text are overlays, not backgrounds; CDG and standalone video are protected.
  const fileLayer = (layer) =>
    ["video", "image", "visualization", "solid"].includes(layer.type);
  // KAR and MID are audio (optionally with lyrics), not authored video.
  // Recognize their origin even if the song has no lyrics layer at all.
  const midiFormat = (format) => format === "KAR" || format === "MID";
  function ignoresFile(scene, settings, format) {
    return (
      !!scene &&
      normalize(settings).source === "none" &&
      format !== "VIDEO" &&
      !scene.layers.some((l) => l.type === "cdg") &&
      (format === "KFN" ||
        midiFormat(format) ||
        scene.layers.some((l) => l.type === "lyrics"))
    );
  }
  function eligible(scene, settings, format) {
    if (
      !scene ||
      format === "VIDEO" ||
      scene.layers.some((l) => l.type === "cdg")
    )
      return false;
    // Default: respect author backgrounds even when they start later.
    // scene.background is just a base canvas color, not a file resource.
    // In particular, an empty KAR/MID scene must not disable the fallback.
    return (
      !scene.layers.some(fileLayer) || ignoresFile(scene, settings, format)
    );
  }
  function choose(settings, token, names) {
    const { mode, preset } = normalize(settings);
    if (mode === "none" || mode === "plasma") return { mode };
    if (!names.length) return { mode: "plasma" };
    if (mode === "preset")
      return names.includes(preset) ? { mode, preset } : { mode: "plasma" };
    // Each install gets a random UUID. Both windows use the same token.
    let hash = 2166136261;
    for (const c of token) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
    return { mode: "preset", preset: names[(hash >>> 0) % names.length] };
  }
  function samples(bytes) {
    return Array.isArray(bytes) &&
      bytes.length === 1024 &&
      bytes.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)
      ? bytes
      : null;
  }
  return { normalize, eligible, ignoresFile, fileLayer, choose, samples };
})();
if (typeof module !== "undefined") module.exports = SongBackground;
