const Milk = require("./milkdrop.js"),
  Media = require("./kfn-media.cjs");
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  n = (x, d, a, b) =>
    x != null && String(x).trim() !== "" && Number.isFinite(+x)
      ? clamp(+x, a, b)
      : d;
function map(s, section, resolve, warnings) {
  if (s.get("id") !== "53" || s.get("enabled") === "0") return null;
  const warn = (x) => warnings.push(section + ": " + x);
  const preset = (name) => {
    if (!name) return null;
    const id = resolve(name);
    if (!id) warn("missing MilkDrop preset " + name);
    return id;
  };
  const v = {
    engine: "milkdrop-subset-v1",
    presetAsset: preset(s.get("libpreset")),
    blend: s.get("alphablending") === "Additive" ? "lighter" : "source-over",
    zoom: n(s.get("zoomscale"), 100, 5, 1000) / 100,
    aspect: n(s.get("aspectratio"), 1, 0.1, 10),
    offsetX: n(s.get("offsetx"), 0, -4096, 4096),
    offsetY: n(s.get("offsety"), 0, -4096, 4096),
    grayscale: n(s.get("greyscale"), 0, 0, 100) / 100,
    opacity: 1,
    tint: "#FFFFFF",
    waveMode: -1,
    events: [],
  };
  if (s.get("mode") && s.get("mode") !== "AudioOutput")
    warn("MilkDrop audio mode " + s.get("mode") + " mapped to output");
  if (
    s.get("alphablending") &&
    !["Additive", "Opacity"].includes(s.get("alphablending"))
  )
    warn("unsupported MilkDrop blend " + s.get("alphablending"));
  const color = (x) => /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(x || "");
  if (color(s.get("filter"))) {
    v.tint = s.get("filter").slice(0, 7);
    v.opacity =
      s.get("filter").length === 9
        ? parseInt(s.get("filter").slice(7), 16) / 255
        : 1;
  }
  const props = {
    ChgFloatZoomScale: ["zoom", 100, 0.05, 10],
    ChgFloatAspectRatio: ["aspect", 1, 0.1, 10],
    ChgFloatOffsetX: ["offsetX", 1, -4096, 4096],
    ChgFloatOffsetY: ["offsetY", 1, -4096, 4096],
    ChgFloatGreyScale: ["grayscale", 100, 0, 1],
  };
  for (const e of Media.events(s)) {
    const p = e.params;
    if (!p) {
      warn("unsupported MilkDrop event " + e.raw);
      continue;
    }
    const duration = (k) => Math.round(n(p[k], 0, 0, 3600) * 1000),
      push = (property, value, d = 0) =>
        v.events.push({ property, value, t: e.t, duration: d });
    if (e.cmd === "ChgMDPreset" && Object.hasOwn(p, "LibPreset")) {
      const id = preset(p.LibPreset);
      if (id || !p.LibPreset) {
        push("preset", id);
        if (duration("TransitionTime"))
          warn("MilkDrop preset transition approximated as cut");
        if (p.Reset && p.Reset !== "0") warn("MilkDrop Reset flag not mapped");
      }
    } else if (e.cmd === "ChgMDWave") {
      if (/^\d$/.test(p.Mode || "") && +p.Mode <= 7) {
        push("waveMode", +p.Mode);
        warn(
          "MilkDrop numeric wave mode mapped to one of two approximate waveform families",
        );
      } else
        warn(
          "MilkDrop wave mode " + p.Mode + " retained in source; not mapped",
        );
    } else if (
      Object.hasOwn(props, e.cmd) &&
      p.TargetFloat !== undefined &&
      p.TargetFloat.trim() !== "" &&
      Number.isFinite(+p.TargetFloat)
    ) {
      const [prop, div, a, b] = props[e.cmd];
      push(prop, clamp(+p.TargetFloat / div, a, b), duration("TransTime"));
    } else if (e.cmd === "ChgColFilter" && color(p.TargetColor)) {
      push("tint", p.TargetColor.slice(0, 7), duration("FadeTime"));
      push(
        "opacity",
        p.TargetColor.length === 9
          ? parseInt(p.TargetColor.slice(7), 16) / 255
          : 1,
        duration("FadeTime"),
      );
    } else warn("unmapped MilkDrop event " + e.raw.slice(0, 180));
  }
  if (
    !v.presetAsset &&
    !v.events.some((e) => e.property === "preset" && e.value)
  )
    warn("MilkDrop layer has no available preset");
  warn(
    "experimental MilkDrop 1 subset; filter alpha, coordinates and timing are provisional",
  );
  return {
    type: "visualization",
    x: 640,
    y: 360,
    width: 1280,
    height: 720,
    visualization: v,
  };
}
module.exports = { map };
