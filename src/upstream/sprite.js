(function (root) {
  "use strict";
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
    num = Number.isFinite;
  const neutral = [1, 1, 0, 0, 0];
  function curve(c) {
    return (
      c &&
      num(c.duration) &&
      c.duration >= 0 &&
      c.duration <= 600000 &&
      Array.isArray(c.points) &&
      c.points.length >= 2 &&
      c.points.length <= 1024 &&
      c.points.every(
        (p, i) =>
          Array.isArray(p) &&
          p.length === 6 &&
          p.every(num) &&
          p[0] >= 0 &&
          p[0] <= 1 &&
          (!i || p[0] > c.points[i - 1][0]) &&
          p.slice(1).every((v) => Math.abs(v) <= 100000),
      ) &&
      c.points[0][0] === 0 &&
      c.points.at(-1)[0] === 1
    );
  }
  function validate(l) {
    if (
      !num(l.start) ||
      !num(l.end) ||
      l.start < 0 ||
      l.end <= l.start ||
      !num(l.scaleX ?? 1) ||
      !num(l.scaleY ?? 1)
    )
      throw Error("Invalid sprite interval");
    for (const k of ["width", "height"])
      if (l[k] !== undefined && (!num(l[k]) || l[k] <= 0 || l[k] > 8192))
        throw Error("Invalid sprite size");
    for (const k of ["fadeIn", "fadeOut"])
      if (
        l[k] !== undefined &&
        (!num(l[k]) || l[k] < 0 || l[k] > l.end - l.start)
      )
        throw Error("Invalid sprite fade");
    for (const k of ["entry", "motion", "exit"])
      if (l[k] !== undefined && !curve(l[k]))
        throw Error("Invalid sprite curve " + k);
    for (const k of ["motionLoop", "motionDuringTransitions"])
      if (l[k] !== undefined && typeof l[k] !== "boolean")
        throw Error("Invalid sprite flag");
    if (l.colorKey !== undefined && !/^#[0-9a-f]{6}$/i.test(l.colorKey))
      throw Error("Invalid sprite color key");
  }
  function sample(c, t) {
    if (!c) return neutral.slice();
    t = clamp(t);
    const p = c.points;
    let lo = 0,
      hi = p.length - 1;
    while (hi - lo > 1) {
      let mid = (lo + hi) >> 1;
      if (p[mid][0] <= t) lo = mid;
      else hi = mid;
    }
    const a = p[lo],
      b = p[hi],
      f = (t - a[0]) / (b[0] - a[0]);
    return a.slice(1).map((v, i) => v + (b[i + 1] - v) * f);
  }
  function state(l, t) {
    if (t < l.start || t >= l.end) return { visible: false };
    const elapsed = t - l.start,
      total = l.end - l.start,
      remaining = total - elapsed;
    const e = Math.min(l.entry?.duration || 0, total),
      x = Math.min(l.exit?.duration || 0, total - e),
      moving = l.motionDuringTransitions === true;
    const mtime = moving ? elapsed : clamp(elapsed - e, 0, total - e - x),
      d = l.motion?.duration || 0;
    const a = e && elapsed < e ? sample(l.entry, elapsed / e) : neutral,
      b = x && remaining <= x ? sample(l.exit, remaining / x) : neutral,
      c = d
        ? sample(
            l.motion,
            l.motionLoop ? (mtime % d) / d : Math.min(1, mtime / d),
          )
        : neutral;
    const f = Math.min(
      l.fadeIn ? clamp(elapsed / l.fadeIn) : 1,
      l.fadeOut ? clamp(remaining / l.fadeOut) : 1,
    );
    return {
      visible: true,
      scaleX: a[0] * b[0] * c[0],
      scaleY: a[1] * b[1] * c[1],
      rotation: a[2] + b[2] + c[2],
      x: a[3] + b[3] + c[3],
      y: a[4] + b[4] + c[4],
      opacity: f,
    };
  }
  // Exact RGB key. Preserve existing per-pixel alpha for all other colors.
  function applyColorKey(data, key) {
    const n = parseInt(key.slice(1), 16),
      r = n >> 16,
      g = (n >> 8) & 255,
      b = n & 255;
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === r && data[i + 1] === g && data[i + 2] === b)
        data[i + 3] = 0;
    return data;
  }
  const api = { validate, sample, state, applyColorKey };
  if (typeof module !== "undefined") module.exports = api;
  else root.Sprite = api;
})(globalThis);
