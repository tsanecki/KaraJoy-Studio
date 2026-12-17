(function (root) {
  function ease(t, e) {
    return e === "step"
      ? 0
      : e === "ease-in"
        ? t * t
        : e === "ease-out"
          ? 1 - (1 - t) ** 2
          : e === "ease-in-out"
            ? t * t * (3 - 2 * t)
            : t;
  }
  function sample(keys, t) {
    if (t <= keys[0].t) return keys[0].value;
    for (let i = 1; i < keys.length; i++) {
      const a = keys[i - 1],
        b = keys[i];
      if (t < b.t)
        return (
          a.value +
          (b.value - a.value) * ease((t - a.t) / (b.t - a.t), a.easing)
        );
    }
    return keys.at(-1).value;
  }
  function state(l, t) {
    const p = {
      x: l.x ?? 0,
      y: l.y ?? 0,
      scaleX: l.scaleX ?? 1,
      scaleY: l.scaleY ?? 1,
      rotation: l.rotation ?? 0,
      opacity: l.opacity ?? 1,
    };
    for (const a of l.animations || [])
      if (Object.hasOwn(p, a.property)) p[a.property] = sample(a.keys, t);
    return p;
  }
  function appearance(l, r, t) {
    const start = r.start - (l.lookAhead ?? 1000),
      end = r.end + (l.hold ?? 200),
      clamp = (x) => Math.max(0, Math.min(1, x)),
      a = l.fadeIn ? clamp((t - start) / l.fadeIn) : 1,
      b = l.fadeOut ? clamp((end - t) / l.fadeOut) : 1,
      entry = clamp((t - start) / Math.max(1, l.lookAhead ?? 1000)),
      exit = clamp((t - r.end) / Math.max(1, l.hold ?? 200));
    return {
      opacity: Math.min(a, b),
      y: (l.enterOffsetY ?? 0) * (1 - entry) + (l.exitOffsetY ?? 0) * exit,
    };
  }
  function visibleRows(l, t) {
    return (l.lines || []).filter(
      (r) =>
        t >= r.start - (l.lookAhead ?? 1000) && t <= r.end + (l.hold ?? 200),
    );
  } // Keep imported text within the safe horizontal area; never enlarge it.
  function fitRowScale(
    width,
    sceneWidth,
    anchorX,
    alignment = "center",
    outline = 0,
  ) {
    if (
      !Number.isFinite(width) ||
      width <= 0 ||
      !Number.isFinite(sceneWidth) ||
      sceneWidth <= 0
    )
      return 1;
    const margin = sceneWidth * 0.04 + Math.max(0, outline);
    const left =
      anchorX +
      (alignment === "left"
        ? -sceneWidth * 0.42
        : alignment === "right"
          ? sceneWidth * 0.42
          : 0);
    const available =
      alignment === "left"
        ? sceneWidth - margin - left
        : alignment === "right"
          ? left - margin
          : 2 * Math.min(left - margin, sceneWidth - margin - left);
    return Math.max(0.01, Math.min(1, available / width));
  }
  if (typeof module !== "undefined")
    module.exports = { sample, state, appearance, visibleRows, fitRowScale };
  else root.Timeline = { sample, state, appearance, visibleRows, fitRowScale };
})(globalThis);
