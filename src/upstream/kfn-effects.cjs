// Independent, bounded numerical adaptation of the Studio trajectory inventory.
// Imported strings are never evaluated as code. Curves stored in KJ are native data.
const T = require("./text-effects.js");
// KFN names describe the direction of travel. Canvas Y grows downwards.
const dirs = {
  PlainBottomToTop: [0, 1],
  PlainTopToBottom: [0, -1],
  BottomLeftToTopRight: [-1, 1],
  BottomRightToTopLeft: [1, 1],
  TopLeftToBottomRight: [-1, -1],
  TopRightToBottomLeft: [1, -1],
};
const traj = {
  ...Object.fromEntries(
    Object.entries(dirs).map(([k, [x, y]]) => [
      k,
      [1000, 500, (i) => [(x * (500 - i)) / 30, (y * (500 - i)) / 30, 0, 0]],
    ]),
  ),
  MoveZoom1: [
    1000,
    500,
    (i) => [Math.sin(i / 50), (500 - i) / 30, 4 * Math.cos(i / 50), 0],
  ],
  StarWars: [5000, 500, (i) => [0, (500 - i) / 100, (i - 500) / 80, 0]],
  CrazyCircles: [
    1000,
    500,
    (i) => [
      4 * Math.sin(i / 30),
      4 * Math.cos(i / 30) + (500 - i) / 20,
      (500 - i) / 10,
      0,
    ],
  ],
  BackToFront1: [1000, 350, (i) => [0, (500 - i) / 80, (i - 500) / 20, 0]],
  BackToFront2: [1000, 350, (i) => [0, (500 + i) / 80, (i - 500) / 20, 0]],
  Still: [500, 250, (i) => [0, 0, 0, 0]],
};
const moves = {
  MoveTop: [0, 1],
  MoveBottom: [0, -1],
  MoveRight: [1, 0],
  MoveLeft: [-1, 0],
  MoveTopRight: [1, 1],
  MoveTopLeft: [-1, 1],
  MoveBottomRight: [1, -1],
  MoveBottomLeft: [-1, -1],
};
const ZOOM_DURATION = 800,
  ZOOM_DEPTH = -159;
const zoomEscape = (i) => [
  0,
  0,
  ZOOM_DEPTH * Math.max(0, Math.min(1, i / ZOOM_DURATION)),
  0,
];
const active = {
  NoEffect: [1, 0, (i) => [0, 0, 0, 0], "once"],
  ZoomOut: [300, 0, (i) => [0, 0, i / 2, 0]],
  ZoomIn: [300, 0, (i) => [0, 0, -i / 2, 0]],
  ZoomOutAndIn: [ZOOM_DURATION, 0, zoomEscape],
  ZoomInAndOut: [ZOOM_DURATION, 0, zoomEscape],
  ...Object.fromEntries(
    Object.entries(moves).map(([k, [x, y]]) => [
      k,
      [400, 0, (i) => [x * (i / 80) ** 2, -y * (i / 80) ** 2, 0, 0]],
    ]),
  ),
  Shoot: [200, 0, (i) => [0, 0, 0, i / 128]],
  LittleShake: [
    400,
    0,
    (i) => [Math.sin(i / 20) / 10, Math.sin(i / 22) / 10, 0, 0],
    "repeat",
  ],
  JumpOneTime: [100, 0, (i) => [0, 0, -Math.sin(i / 31.831) * 10, 0]],
  PushOneTime: [100, 0, (i) => [0, 0, Math.sin(i / 31.831) * 10, 0]],
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Empirical mapping of the four Studio controls for LittleShake.
// Store one closed cycle in the existing KJ curve format.
function shake(args) {
  const [speed, x, y] = args.map(Number);
  const duration = 1280 / clamp(speed, 0.1, 32);
  const points = Array.from({ length: 33 }, (_, i) => {
    const phase = i / 32,
      wave = i === 32 ? 0 : Math.sin(2 * Math.PI * phase);
    return [
      phase,
      -clamp(x, -16, 16) * 1.6 * wave,
      clamp(y, -16, 16) * 1.35 * wave,
      0,
      0,
    ];
  });
  return { duration, anchor: 0, repeat: "repeat", points };
}
function compile(raw, kind, layout) {
  const [name, ...args] = String(raw).split("*");
  const def = Object.hasOwn(kind === "trajectory" ? traj : active, name)
    ? (kind === "trajectory" ? traj : active)[name]
    : null;
  if (!def) return null;
  if (
    kind === "activeEffect" &&
    name === "LittleShake" &&
    args.length === 4 &&
    args.every((x) => x.trim() && Number.isFinite(+x)) &&
    +args[0] > 0
  )
    return shake(args);
  if (kind === "activeEffect" && layout === "fall" && Object.hasOwn(moves, name)) {
    const [dx, dy] = moves[name];
    const factor = (i, fallback = 1) =>
      args[i] !== undefined && args[i] !== "" && Number.isFinite(+args[i])
        ? clamp(+args[i], -10, 10) : fallback;
    const speed = clamp(Math.abs(factor(0)), 0.25, 4);
    // Reference MoveBottomLeft stays accelerated after the next syllable
    // starts. Sample a bounded trajectory until it leaves the stage.
    const duration = 6000 / speed;
    return {
      duration, anchor: 0, repeat: "once", hideAfter: true,
      points: Array.from({ length: 121 }, (_, i) => {
        const phase = i / 120, distance = 26.5 * (phase * 6) ** 2;
        return [phase, dx * factor(1) * distance, -dy * factor(2) * distance, 0, 0]
          .map((v, j) => j ? clamp(v, -10000, 10000) : v);
      }),
    };
  }
  if (kind === "activeEffect" && layout === "perspectiveTravel" &&
      ["JumpOneTime", "PushOneTime"].includes(name) &&
      args.length === 4 && args.every(x => x.trim() && Number.isFinite(+x))) {
    // Studio's first knob is playback speed; fourth knob is depth.
    const speed = clamp(Math.abs(+args[0]), 0.25, 32);
    const depth = clamp(+args[3], -4, 4) * (name === "JumpOneTime" ? -35 : 35);
    return {
      duration: 1000 / speed, anchor: 0, repeat: "once",
      points: Array.from({length: 33}, (_, i) => [i / 32, 0, 0,
        i === 32 ? 0 : depth * Math.sin(Math.PI * i / 32), 0]),
    };
  }
  const [len, anchor, f, repeat = "once"] = def;
  const [sx, sy, sz, sr] = Array.from({ length: 4 }, (_, i) =>
    args[i] !== undefined && args[i] !== "" && Number.isFinite(+args[i])
      ? clamp(+args[i], -10, 10)
      : 1,
  );
  const points = Array.from(
    { length: Math.min(251, Math.max(2, Math.ceil(len / 10) + 1)) },
    (_, j) => j,
  ); // populated below
  const n = points.length,
    origin = kind === "trajectory" ? f(anchor) : [0, 0, 0, 0];
  for (let j = 0; j < n; j++) {
    const t = j / (n - 1),
      v = f(t * len).map((x, i) => x - origin[i]);
    points[j] = [
      t,
      clamp(v[0] * 3 * sx, -10000, 10000),
      clamp(v[1] * 3 * sy, -10000, 10000),
      clamp(v[2] * (kind === "trajectory" ? 3 : 1) * sz, -10000, 10000),
      clamp(((v[3] * 180) / Math.PI) * sr, -10000, 10000),
    ];
  } // For the one-shot escape presets, the first Studio multiplier controls
  // the playback speed, not an unused horizontal displacement. Keep the
  // sampled curve shape and change only its time scale.
  const escape =
    kind === "activeEffect" && /^Zoom(?:In|Out)(?:AndIn|AndOut)$/.test(name);
  const speed = Number(args[0] ?? 1),
    duration =
      escape && Number.isFinite(speed) && speed > 0
        ? len / clamp(speed, 0.25, 4)
        : len;
  return {
    duration,
    anchor: anchor / len,
    repeat,
    points,
    ...(escape ? { hideAfter: true } : {}),
  };
}
const validColor = (v) => /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v || "");
function mapText(s, n, warnings, layout) {
  const p = { events: [] };
  for (const [field, kind] of [
    ["trajectory", "trajectory"],
    ["seltexteffect", "activeEffect"],
  ])
    if (s.has(field)) {
      const c = compile(s.get(field), kind, layout);
      if (c) p[kind] = c;
      else warnings.push(n + ": unknown " + field + " " + s.get(field));
    }
  const ratio = Number(s.get("aspectratio"));
  if (Number.isFinite(ratio) && ratio > 0)
    p.aspectRatio = clamp(ratio, 0.1, 10);
  if (s.has("isfill"))
    p.highlightMode = ["1", "-1"].includes(s.get("isfill")) ? "wipe" : "block";
  const depth = Number(s.get("offsetz"));
  if (s.has("offsetz") && Number.isFinite(depth))
    p.depth = clamp(depth - 30, -1000, 1000);
  const frame = (s.get("frametype") || "").toLowerCase();
  if (frame)
    p.frame =
      frame === "shadow"
        ? "shadow"
        : frame === "neon"
          ? "glow"
          : frame === "noborder"
            ? "none"
            : "outline";
  const lc = Number(s.get("linecount"));
  if (Number.isInteger(lc) && lc >= 1 && lc <= 64) p.lineCount = lc;
  const cols = {
      ChgColActiveColor: "highlight",
      ChgColInactiveColor: "fill",
      ChgColFrameColor: "activeOutline",
      ChgColInactiveFrameColor: "outline",
    },
    nums = {
      ChgFloatAspectRatio: "aspectRatio",
      ChgFloatOffsetX: "offsetX",
      ChgFloatOffsetY: "offsetY",
      ChgFloatOffsetZ: "depth",
    };
  const easing = Object.fromEntries(
    T.easingNames.map((x) => [x.toLowerCase(), x]),
  );
  for (const [key, value] of s) {
    if (!/^anim\d+$/.test(key)) continue;
    const [stamp, ...actions] = value.split("|");
    for (const action of actions) {
      const raw = stamp + "|" + action;
      const m = /^(\d+)\|([^:]+):(.*)$/.exec(raw);
      if (!m) {
        warnings.push(n + ": unmapped text event " + raw.slice(0, 100));
        continue;
      }
      const [_, ts, cmd, args] = m;
      if (["ChgBoolPreview", "ChgBoolFixed", "ChgLineCount"].includes(cmd))
        continue;
      const params = Object.fromEntries(
        args.split(",").map((x) => x.split("=").map((y) => y.trim())),
      );
      let property, value;
      let duration = clamp(
        Number(params.TransTime ?? params.FadeTime ?? 0) * 1000 || 0,
        0,
        60000,
      );
      if (Object.hasOwn(cols, cmd) && validColor(params.TargetColor)) {
        property = cols[cmd];
        value = params.TargetColor;
      } else if (
        Object.hasOwn(nums, cmd) &&
        params.TargetFloat !== undefined &&
        Number.isFinite(+params.TargetFloat)
      ) {
        property = nums[cmd];
        const v = +params.TargetFloat;
        value =
          property === "aspectRatio"
            ? clamp(v, 0.1, 10)
            : property === "depth"
              ? clamp(v - 30, -1000, 1000)
              : clamp(
                  v - Number(s.get(property.toLowerCase()) || 0),
                  -4096,
                  4096,
                );
        if (!Number.isFinite(value)) value = 0;
      } else if (cmd === "ChgBoolIsFill" && params.TargetBool !== undefined) {
        property = "highlightMode";
        value = ["1", "-1", "true"].includes(params.TargetBool.toLowerCase())
          ? "wipe"
          : "block";
        duration = 0;
      } else if (["ChgTrajectory", "ChgSelTextEffect"].includes(cmd)) {
        property = cmd === "ChgTrajectory" ? "trajectory" : "activeEffect";
        value = compile(
          params.TargetTrajectory ??
            params.TargetEffect ??
            params.TargetString ??
            params.Trajectory ??
            "",
          property,
          layout,
        );
        duration = 0;
      }
      if (
        property &&
        value !== null &&
        value !== undefined &&
        Number.isSafeInteger(+ts * 10)
      )
        p.events.push({
          property,
          value,
          t: +ts * 10,
          duration,
          easing:
            easing[(params.TransType || "linear").toLowerCase()] || "linear",
        });
      else warnings.push(n + ": unmapped text event " + raw.slice(0, 100));
    }
  }
  p.events.sort((a, b) => a.t - b.t);
  return p;
}
module.exports = {
  compile,
  mapText,
  trajectories: Object.keys(traj),
  activeEffects: Object.keys(active),
};
