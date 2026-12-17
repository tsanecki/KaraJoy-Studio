"use strict";
// Numerical adaptations of the observed Studio 1.20 sprite presets. No eval.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const rad = (x) => (x * 180) / Math.PI;
const still = [0, () => [1, 1, 0, 0, 0]],
  rotate = [400, (i) => [1, 1, rad(i * 0.0157075), 0, 0]];
const entry = {
  Still: still,
  Zoom: [200, (i) => [i / 200, i / 200, 0, 0, 0]],
  ZoomRotate: [400, (i) => [i / 400, i / 400, rad(i * 0.0157075), 0, 0]],
  Rotate: rotate,
  ScaleX: [200, (i) => [1 + (200 - i) / 40, 1, 0, 0, 0]],
  ScaleY: [200, (i) => [1, 1 + (200 - i) / 40, 0, 0, 0]],
  Snail: [
    600,
    (i) => [
      1,
      1,
      0,
      Math.sin(i / 30) * (600 - i),
      Math.cos(i / 30) * (600 - i),
    ],
  ],
};
const directions = {
  MoveTop: [0, -1],
  MoveBottom: [0, 1],
  MoveLeft: [-1, 0],
  MoveRight: [1, 0],
  MoveTopLeft: [-1, -1],
  MoveTopRight: [1, -1],
  MoveBottomLeft: [-1, 1],
  MoveBottomRight: [1, 1],
};
function noise(n, seed) {
  let x = (Math.imul(n + 1, 0x9e3779b1) ^ seed) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return (((x ^ (x >>> 15)) >>> 0) / 4294967295) * 2 - 1;
}
const motion = {
  Still: still,
  Rotate: rotate,
  ...Object.fromEntries(
    Object.entries(directions).map(([k, [x, y]]) => [
      k,
      [400, (i) => [1, 1, 0, 2 * i * x, 2 * i * y]],
    ]),
  ),
  Topple: [400, (i) => [1, 1, rad(Math.sin(i * 0.0157075)), 0, 0]],
  ...Object.fromEntries(
    [5, 10, 20].map((v, i) => [
      "RandomShake" + (i + 1),
      [
        50,
        (t, seed) => [
          1,
          1,
          0,
          v * noise(Math.floor(t), seed),
          v * noise(Math.floor(t), seed ^ 12345),
        ],
      ],
    ]),
  ),
};
function compile(raw, kind, seed = 1) {
  const [name, ...args] = String(raw || "Still").split("*"),
    table = kind === "motion" ? motion : entry;
  if (!Object.hasOwn(table, name)) return null;
  const [len, fn] = table[name];
  const factors = Array.from({ length: 4 }, (_, i) =>
    args[i] !== undefined && args[i] !== "" && Number.isFinite(+args[i])
      ? clamp(+args[i], -10, 10)
      : 1,
  ); // speed, X, Y, rotation: provisional
  const duration = len
      ? Math.min(600000, len / Math.max(0.1, Math.abs(factors[0])))
      : 0,
    n = Math.max(2, Math.ceil(len / 5) + 1);
  const points = Array.from({ length: n }, (_, i) => {
    const p = i / (n - 1),
      [sx, sy, r, x, y] = fn(p * len, seed);
    return [
      p,
      1 + (sx - 1) * factors[1],
      1 + (sy - 1) * factors[2],
      r * factors[3],
      x * factors[1] * 2,
      y * factors[2] * 1.5,
    ];
  });
  return { duration, points };
}
const bool = (v) => ["1", "-1", "true"].includes(String(v).toLowerCase());
function events(s) {
  const out = [];
  for (const [k, v] of s) {
    if (!/^anim\d+$/.test(k)) continue;
    const [time, ...actions] = v.split("|");
    if (!/^\d+$/.test(time) || !Number.isSafeInteger(+time * 10)) continue;
    for (const action of actions) {
      const i = action.indexOf(":");
      if (i < 0) continue;
      const args = new Map(
        action
          .slice(i + 1)
          .split(",")
          .map((p) => {
            const j = p.indexOf("=");
            return j < 0
              ? [p.trim(), ""]
              : [p.slice(0, j).trim(), p.slice(j + 1).trim()];
          }),
      );
      out.push({ t: +time * 10, cmd: action.slice(0, i), args });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}
function mapSprites(s, n, resolve, warnings) {
  const out = [];
  for (const e of events(s)) {
    if (e.cmd !== "MoveSprite") continue;
    const a = e.args,
      id = resolve(a.get("LibFile") || "");
    if (!id) {
      warnings.push(n + ": missing sprite image " + a.get("LibFile"));
      continue;
    }
    const val = (k, d) =>
      a.has(k) && a.get(k) !== "" && Number.isFinite(+a.get(k)) ? +a.get(k) : d;
    const total = val("DisplayTime", 0) * 1000;
    if (total <= 0 || total > 86400000) {
      warnings.push(n + ": invalid sprite display time");
      continue;
    }
    const scale = clamp(val("ZoomScale", 100) / 100, 0.001, 20),
      seed = (e.t + out.length * 7919) | 0;
    const l = {
      type: "sprite",
      asset: id,
      start: e.t,
      end: e.t + total,
      x: clamp(val("XOffset", 320) * 2, -10000, 10000),
      y: clamp(val("YOffset", 240) * 1.5, -10000, 10000),
      scaleX: scale * 2,
      scaleY: scale * 1.5,
      opacity: clamp(val("Transparency", 100) / 100, 0, 1),
      fadeIn: clamp(val("FadeInTime", 0) * 1000, 0, total),
      fadeOut: clamp(val("FadeOutTime", 0) * 1000, 0, total),
      motionLoop: bool(a.get("EffectLoop")),
      motionDuringTransitions: bool(a.get("EffectInStartEnd")),
    };
    for (const [field, k] of [
      ["StartEffect", "entry"],
      ["Effect", "motion"],
      ["EndEffect", "exit"],
    ]) {
      const raw = a.get(field) || "Still",
        c = compile(raw, k, seed);
      if (c) l[k] = c;
      else warnings.push(n + ": unknown sprite " + field + " " + raw);
    }
    const key = s.get("colorkey");
    if (/^#[0-9a-f]{6}$/i.test(key || "")) l.colorKey = key;
    out.push(l);
  }
  if (out.length)
    warnings.push(
      n +
        ": sprite coordinates assumed 640x480, time seconds, preset parameter factors provisional; anti-alias color not mapped",
    );
  return out;
}
function mapPagination(s, n, warnings) {
  const ev = events(s).filter((e) =>
    ["ChgBoolPreview", "ChgBoolFixed", "ChgLineCount"].includes(e.cmd),
  );
  if (!ev.length && !["preview", "fixed", "linecount"].some((k) => s.has(k)))
    return null;
  const valid = (x) => Number.isInteger(x) && x >= 1 && x <= 64;
  const p = {
    lineCount: valid(+s.get("linecount")) ? +s.get("linecount") : 4,
    fixed: bool(s.get("fixed")),
    preview: bool(s.get("preview")),
    events: [],
  };
  for (const e of ev) {
    const property =
        e.cmd === "ChgLineCount"
          ? "lineCount"
          : e.cmd === "ChgBoolFixed"
            ? "fixed"
            : "preview",
      raw = e.args.get(property === "lineCount" ? "LineCount" : "TargetBool");
    let value = property === "lineCount" ? +raw : bool(raw);
    if (
      property === "lineCount"
        ? !valid(value)
        : !["0", "1", "-1", "true", "false"].includes(String(raw).toLowerCase())
    ) {
      warnings.push(n + ": invalid pagination event " + e.cmd);
      continue;
    }
    p.events.push({ t: e.t, property, value });
  }
  return p;
}
module.exports = {
  compile,
  mapSprites,
  mapPagination,
  events,
  entryNames: Object.keys(entry),
  motionNames: Object.keys(motion),
};
