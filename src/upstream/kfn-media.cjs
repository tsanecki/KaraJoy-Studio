// Map recognized KFN events to native media data. Units and visual semantics are provisional.
const T = require("./text-effects.js");
const color = (v) =>
  typeof v === "string" && /^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(v);
const modes = {
  NoTransition: "cut",
  AlphaBlending: "crossfade",
  MoveLeft: "left",
  MoveRight: "right",
  MoveTop: "up",
  MoveBottom: "down",
  Fade: "fade",
  ZoomIn: "zoom-in",
  ZoomOut: "zoom-out",
  ZoomInFade: "zoom-in-fade",
  ZoomOutFade: "zoom-out-fade",
};
const blends = { Opacity: "source-over", Additive: "lighter" };
const easing = (v) =>
  T.easingNames.find(
    (x) => x.toLowerCase() === String(v ?? "linear").toLowerCase(),
  ) || "linear";
function events(s) {
  const out = [];
  for (const [key, val] of [...s]
    .filter(([k]) => /^anim\d+$/.test(k))
    .sort((a, b) => +a[0].slice(4) - +b[0].slice(4))) {
    const [stamp, ...actions] = val.split("|");
    for (const action of actions) {
      const i = action.indexOf(":");
      if (!/^\d+$/.test(stamp) || !Number.isSafeInteger(+stamp * 10) || i < 0) {
        out.push({ raw: stamp + "|" + action });
        continue;
      }
      const params = Object.fromEntries(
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
      out.push({
        t: +stamp * 10,
        cmd: action.slice(0, i),
        params,
        raw: stamp + "|" + action,
      });
    }
  }
  return out.sort((a, b) => (a.t ?? Infinity) - (b.t ?? Infinity));
}
function map(s, type, initial, resolve, n, warnings) {
  const field = type === "video" ? "filter" : "imagecolor",
    command = type === "video" ? "ChgColFilter" : "ChgColImageColor";
  const initialColor = color(s.get(field)) ? s.get(field) : "#FFFFFFFF";
  const opacity =
    initialColor.length === 9 ? parseInt(initialColor.slice(7), 16) / 255 : 1;
  const profile = { events: [] };
  if (initialColor.slice(1, 7).toUpperCase() !== "FFFFFF")
    profile.tint = initialColor.slice(0, 7);
  if (type === "image") profile.initialImage = initial ?? null;
  const fill = { events: [] };
  if (color(s.get("color"))) fill.fill = s.get("color");
  const alpha = [];
  const initialBlend = s.get("alphablending");
  if (initialBlend && Object.hasOwn(blends, initialBlend)) {
    if (blends[initialBlend] !== "source-over")
      profile.blend = blends[initialBlend];
  } else if (initialBlend)
    warnings.push(n + ": unsupported blend " + initialBlend);
  const time = (p, key) => {
    const v = Number(p[key]);
    return Object.hasOwn(p, key) && Number.isFinite(v) && v >= 0 && v <= 3600
      ? Math.round(v * 1000)
      : null;
  };
  let hasSwitch = false;
  for (const e of events(s)) {
    const { cmd, params: p, t, raw } = e;
    let mapped = false;
    if (
      p &&
      cmd === command &&
      color(p.TargetColor) &&
      time(p, "FadeTime") !== null
    ) {
      const d = time(p, "FadeTime"),
        v = p.TargetColor;
      alpha.push({
        t,
        d,
        v: v.length === 9 ? parseInt(v.slice(7), 16) / 255 : 1,
      });
      profile.events.push({
        property: "tint",
        value: v.slice(0, 7),
        t,
        duration: d,
        easing: "linear",
      });
      mapped = true;
    } else if (
      p &&
      type === "image" &&
      cmd === "ChgBgImg" &&
      Object.hasOwn(p, "LibImage")
    ) {
      const id = p.LibImage === "" ? null : resolve(p.LibImage),
        d = time(p, "TransitionTime"),
        mode = p.Effect ?? "NoTransition";
      if (id !== null || p.LibImage === "") {
        // Asset changes are meaningful even if the transition is unknown.
        // Never keep showing the previous photograph for the rest of the song.
        const known = Object.hasOwn(modes, mode);
        const transition = known && d !== null ? modes[mode] : "cut";
        if (!known)
          warnings.push(n + ": unsupported image transition " + mode + "; using cut");
        else if (d === null && modes[mode] !== "cut")
          warnings.push(n + ": invalid TransitionTime for " + mode + "; using cut");
        profile.events.push({
          property: "image",
          value: id,
          t,
          duration: transition === "cut" ? 0 : d,
          easing: easing(p.TransType ?? p.TransitionType),
          transition,
        });
        hasSwitch = true;
        mapped = true;
      }
    } else if (
      p &&
      type === "image" &&
      cmd === "ChgColColor" &&
      color(p.TargetColor) &&
      time(p, "FadeTime") !== null
    ) {
      fill.events.push({
        property: "fill",
        value: p.TargetColor,
        t,
        duration: time(p, "FadeTime"),
        easing: "linear",
      });
      mapped = true;
    } else if (
      p &&
      ["ChgFloatOffsetX", "ChgFloatOffsetY"].includes(cmd) &&
      p.TargetFloat !== undefined &&
      p.TargetFloat.trim() !== "" &&
      Number.isFinite(+p.TargetFloat) &&
      time(p, "TransTime") !== null
    ) {
      const property = cmd.endsWith("X") ? "offsetX" : "offsetY",
        original = Number(s.get(property.toLowerCase()) || 0);
      profile.events.push({
        property,
        value: Math.max(
          -4096,
          Math.min(
            4096,
            +p.TargetFloat - (Number.isFinite(original) ? original : 0),
          ),
        ),
        t,
        duration: time(p, "TransTime"),
        easing: easing(p.TransType ?? p.TransitionType),
      });
      mapped = true;
    } else if (
      p &&
      cmd === "ChgAlphaBlending" &&
      Object.hasOwn(blends, p.AlphaBlending)
    ) {
      profile.events.push({
        property: "blend",
        value: blends[p.AlphaBlending],
        t,
        duration: 0,
        easing: "linear",
      });
      mapped = true;
    }
    if (!mapped)
      warnings.push(n + ": unmapped media animation " + raw.slice(0, 150));
  }
  // Preserve old timeline opacity semantics; duplicate time actions are evaluated in source order.
  let keys = [{ t: 0, value: opacity }];
  const { sample } = require("./timeline.js");
  for (const { t, d, v } of alpha) {
    const current = sample(keys, t),
      before = t > 0 ? sample(keys, t - 1) : current;
    keys = keys.filter((k) => k.t < t);
    if (d) keys.push({ t, value: current }, { t: t + d, value: v });
    else {
      if (t > 0) {
        if (keys.at(-1)?.t === t - 1) keys.at(-1).easing = "step";
        else keys.push({ t: t - 1, value: before, easing: "step" });
      }
      keys.push({ t, value: v });
    }
  }
  if (
    !profile.tint &&
    !profile.events.some(
      (e) => e.property === "tint" && e.value.toUpperCase() !== "#FFFFFF",
    )
  )
    profile.events = profile.events.filter((e) => e.property !== "tint");
  const extended =
    hasSwitch || profile.tint || profile.blend || profile.events.length;
  if (extended || fill.events.length)
    warnings.push(
      n +
        ": media transitions/tint/blend mapped with provisional timing and visual semantics",
    );
  return {
    style: {
      opacity,
      ...(alpha.length ? { animations: [{ property: "opacity", keys }] } : {}),
      ...(extended ? { mediaEffects: profile } : {}),
    },
    fill: fill.events.length ? fill : null,
    firstImage:
      initial ??
      profile.events.find((e) => e.property === "image" && e.value)?.value ??
      null,
    hasSwitch,
  };
}
module.exports = { events, map };
