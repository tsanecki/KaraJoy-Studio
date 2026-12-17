(function (root) {
  "use strict";
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const travelTransitions = ["fade", "zoom-in", "zoom-out", "zoom-in-fade", "zoom-out-fade"];
  const transitions = ["cut", "crossfade", "left", "right", "up", "down", ...travelTransitions];
  const blends = ["source-over", "lighter"];
  const col = (v) =>
    typeof v === "string" && /^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(v);
  const rgb = (v) =>
    [1, 3, 5, 7].map((i) =>
      i === 7 && v.length === 7 ? 255 : parseInt(v.slice(i, i + 2), 16),
    );
  const hex = (v) =>
    "#" + v.map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
  const finite = (v) => typeof v === "number" && Number.isFinite(v);
  const duration = (v) => finite(v) && v >= 0 && v <= 3600000;
  const easingNames = [
    "linear",
    "smooth",
    "falling",
    "fallingBouncing",
    "bend1",
    "bend3",
    "bend5",
    "bounce1",
    "bounce3",
    "bounce5",
  ];
  function ease(t, e) {
    t = clamp(t);
    const T =
      typeof module !== "undefined"
        ? require("./text-effects.js")
        : root.TextEffects;
    return T.ease(t, e);
  }
  function validate(l, ids) {
    const p = l.mediaEffects;
    if (
      !p ||
      typeof p !== "object" ||
      Array.isArray(p) ||
      !["image", "solid", "video"].includes(l.type)
    )
      throw Error("Invalid media effects");
    const image = (id) =>
      id === null ||
      (typeof id === "string" && ids.get(id)?.mime.startsWith("image/"));
    if (
      p.initialImage !== undefined &&
      (l.type !== "image" || !image(p.initialImage))
    )
      throw Error("Invalid media initial image");
    if (
      (p.tint !== undefined && !col(p.tint)) ||
      (p.blend !== undefined && !blends.includes(p.blend)) ||
      (p.fill !== undefined && (l.type !== "solid" || !col(p.fill)))
    )
      throw Error("Invalid media style");
    if (!Array.isArray(p.events) || p.events.length > 4096)
      throw Error("Invalid media events");
    for (const [i, e] of p.events.entries()) {
      if (
        !e ||
        !finite(e.t) ||
        e.t < 0 ||
        (i && e.t < p.events[i - 1].t) ||
        !duration(e.duration) ||
        !easingNames.includes(e.easing)
      )
        throw Error("Invalid media event time");
      if (e.property === "image") {
        if (
          l.type !== "image" ||
          !image(e.value) ||
          !transitions.includes(e.transition)
        )
          throw Error("Invalid image transition");
      } else if (e.property === "tint" || e.property === "fill") {
        if (!col(e.value) || (e.property === "fill" && l.type !== "solid"))
          throw Error("Invalid media color");
      } else if (["offsetX", "offsetY"].includes(e.property)) {
        if (!finite(e.value) || Math.abs(e.value) > 4096)
          throw Error("Invalid media offset");
      } else if (e.property === "blend") {
        if (!blends.includes(e.value) || e.duration !== 0)
          throw Error("Invalid media blend");
      } else throw Error("Invalid media event property");
    }
  }
  function state(l, t) {
    const p = l.mediaEffects || {},
      values = {
        tint: p.tint || "#FFFFFF",
        fill: p.fill || l.fill || "#000000",
        blend: p.blend || "source-over",
        offsetX: 0,
        offsetY: 0,
      },
      running = {};
    let image = Object.hasOwn(p, "initialImage")
        ? p.initialImage
        : (l.asset ?? null),
      change = null;
    const at = (r, time) => {
      const a = ease(r.duration ? (time - r.t) / r.duration : 1, r.easing);
      return typeof r.from === "number"
        ? r.from + (r.to - r.from) * a
        : hex(r.from.map((v, i) => v + (r.to[i] - v) * a));
    };
    for (const e of p.events || []) {
      if (e.t > t) break;
      if (e.property === "image") {
        // Interrupted transitions snap to preceding target, not a mutable frame buffer.
        change = {
          from: image,
          to: e.value,
          t: e.t,
          duration: e.duration,
          easing: e.easing,
          transition: e.transition,
        };
        image = e.value;
      } else if (e.property === "blend") values.blend = e.value;
      else {
        const prev = running[e.property];
        const from = prev ? at(prev, e.t) : values[e.property],
          numeric = typeof e.value === "number";
        running[e.property] = {
          from: numeric ? from : rgb(from),
          to: numeric ? e.value : rgb(e.value),
          t: e.t,
          duration: e.duration,
          easing: e.easing,
        };
      }
    }
    for (const [k, r] of Object.entries(running)) values[k] = at(r, t);
    const a = change
      ? ease(
          change.duration ? (t - change.t) / change.duration : 1,
          change.easing,
        )
      : 1;
    let frames = [];
    const add = (asset, opacity, x = 0, y = 0, scale = 1) => {
      if (asset && opacity > 0 && scale > 0)
        frames.push({ asset, opacity, x, y, ...(scale !== 1 ? { scale } : {}) });
    };
    if (!change || a >= 1 || change.transition === "cut") {
      add(image, 1);
    } else if (change.transition === "crossfade") {
      add(change.from, 1 - a);
      add(change.to, a);
    } else if (travelTransitions.includes(change.transition)) {
      // Studio Fade/Zoom transitions have two halves. Zoom-in approaches
      // the viewer, cuts at the midpoint and retreats to the new image;
      // zoom-out shrinks to the centre, then grows. Fade variants also
      // dim to the background at the midpoint (not a crossfade).
      const outgoing = a < 0.5;
      const distance = Math.abs(1 - 2 * a);
      const zoomIn = change.transition.startsWith("zoom-in");
      const zoomOut = change.transition.startsWith("zoom-out");
      const fade = change.transition === "fade" || change.transition.endsWith("-fade");
      // Fitted against frames at 16.6s and 96.83s: the zoom accelerates
      // towards the centre of the transition. Bound magnification.
      const scale = zoomIn ? 1 + 40 * (1 - distance) ** 3 : zoomOut ? distance : 1;
      add(outgoing ? change.from : change.to, fade ? distance : 1, 0, 0, scale);
    } else {
      const [dx, dy] = {
        left: [-1, 0],
        right: [1, 0],
        up: [0, -1],
        down: [0, 1],
      }[change.transition];
      add(change.from, 1, dx * a, dy * a);
      add(change.to, 1, -dx * (1 - a), -dy * (1 - a));
    }
    return { ...values, frames };
  }
  function imageIds(l) {
    return [
      ...new Set(
        [
          l.asset,
          l.mediaEffects?.initialImage,
          ...(l.mediaEffects?.events || [])
            .filter((e) => e.property === "image")
            .map((e) => e.value),
        ].filter(Boolean),
      ),
    ];
  }
  // Channel multiplication, with source alpha unchanged. Read back only bounded, scaled frames.
  function tintPixels(data, color) {
    const [r, g, b] = rgb(color);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = (data[i] * r) / 255;
      data[i + 1] = (data[i + 1] * g) / 255;
      data[i + 2] = (data[i + 2] * b) / 255;
    }
    return data;
  }
  const api = {
    validate,
    state,
    imageIds,
    tintPixels,
    transitions,
    travelTransitions,
    blends,
    easingNames,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.MediaEffects = api;
})(globalThis);
