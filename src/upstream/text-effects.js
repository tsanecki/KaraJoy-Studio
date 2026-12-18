(function (root) {
  "use strict";
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const number = (v) => typeof v === "number" && Number.isFinite(v);
  const color = (v) =>
    typeof v === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v);
  const styles = {
    aspectRatio: (v) => number(v) && v >= 0.1 && v <= 10,
    depth: (v) => number(v) && Math.abs(v) <= 1000,
    offsetX: (v) => number(v) && Math.abs(v) <= 4096,
    offsetY: (v) => number(v) && Math.abs(v) <= 4096,
    fill: color,
    highlight: color,
    outline: color,
    activeOutline: color,
    highlightMode: (v) => ["wipe", "block"].includes(v),
    trajectory: curve,
    activeEffect: curve,
  };
  function curve(c) {
    return (
      c &&
      typeof c === "object" &&
      number(c.duration) &&
      c.duration >= 1 &&
      c.duration <= 60000 &&
      number(c.anchor) &&
      c.anchor >= 0 &&
      c.anchor <= 1 &&
      ["once", "repeat"].includes(c.repeat) &&
      (c.hideAfter === undefined || typeof c.hideAfter === "boolean") &&
      Array.isArray(c.points) &&
      c.points.length >= 2 &&
      c.points.length <= 1024 &&
      c.points.every(
        (p, i) =>
          Array.isArray(p) &&
          p.length === 5 &&
          p.every(number) &&
          p[0] >= 0 &&
          p[0] <= 1 &&
          (!i || p[0] > c.points[i - 1][0]) &&
          p.slice(1).every((v) => Math.abs(v) <= 10000),
      ) &&
      c.points[0][0] === 0 &&
      c.points.at(-1)[0] === 1
    );
  }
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
    if (t === 0 || t === 1) return t;
    if (e === "smooth") return t * t * (3 - 2 * t);
    if (e === "falling") return t * t;
    if (e === "fallingBouncing")
      return 1 - Math.abs(Math.cos(t * Math.PI * 2.5)) * (1 - t);
    if (e?.startsWith("bend"))
      return clamp(
        t +
          Math.sin(t * Math.PI * 2 * Number(e.slice(4))) *
            0.13 *
            Math.sin(t * Math.PI),
      );
    if (e?.startsWith("bounce"))
      return (
        1 -
        Math.abs(Math.cos(t * Math.PI * (Number(e.slice(6)) + 0.5))) * (1 - t)
      );
    return t;
  }
  function validate(l) {
    if (l.textEffects === undefined) return;
    const p = l.textEffects;
    if (!p || typeof p !== "object" || Array.isArray(p))
      throw Error("Invalid text effects");
    for (const [k, check] of Object.entries(styles))
      if (p[k] !== undefined && !check(p[k]))
        throw Error("Invalid text effect " + k);
    if (
      p.frame !== undefined &&
      !["outline", "none", "shadow", "glow"].includes(p.frame)
    )
      throw Error("Invalid text frame");
    if (
      p.lineCount !== undefined &&
      (!Number.isInteger(p.lineCount) || p.lineCount < 1 || p.lineCount > 64)
    )
      throw Error("Invalid line count");
    if (
      p.events !== undefined &&
      (!Array.isArray(p.events) ||
        p.events.length > 4096 ||
        p.events.some(
          (e, i) =>
            !e ||
            !Object.hasOwn(styles, e.property) ||
            !styles[e.property](e.value) ||
            !number(e.t) ||
            e.t < 0 ||
            (i && e.t < p.events[i - 1].t) ||
            !number(e.duration) ||
            e.duration < 0 ||
            e.duration > 60000 ||
            !easingNames.includes(e.easing),
        ))
    )
      throw Error("Invalid text style events");
  }
  function sample(c, t) {
    if (!c) return [0, 0, 0, 0];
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
  function project(z) {
    return clamp(1 / (1 + clamp(z, -140, 600) / 160), 0.2, 8);
  }
  function transform(v) {
    return {
      x: v[0],
      y: v[1],
      scale: project(v[2]),
      rotation: v[3],
      opacity: 1,
    };
  }
  function rowTransform(c, r, t, look = 1500, hold = 200) {
    if (!c) return transform([0, 0, 0, 0]);
    const a = c.anchor;
    const phase =
      t < r.start
        ? a * clamp((t - (r.start - look)) / Math.max(1, look))
        : a +
          (1 - a) * clamp((t - r.start) / Math.max(1, r.end + hold - r.start));
    return transform(sample(c, phase));
  }
  // A newly visible row contributes gradually to the vertical layout. In a
  // moving-text layer, recentering by the raw number of live rows causes jumps.
  // Derive the weights from song time so seeking and both displays agree.
  function movingRowOffsets(active, l, t) {
    const look = Math.max(0, l.lookAhead ?? 1000),
      hold = Math.max(0, l.hold ?? 200);
    const enter = Math.min(look, l.fadeIn > 0 ? l.fadeIn : 400),
      exit = Math.min(hold, l.fadeOut > 0 ? l.fadeOut : 200);
    const weights = active.map(({ row: r }) =>
      Math.min(
        enter ? clamp((t - (r.start - look)) / enter) : 1,
        exit ? clamp((r.end + hold - t) / exit) : 1,
      ),
    );
    let before = 0,
      after = weights.reduce((sum, w) => sum + w, 0);
    return weights.map((w) => {
      after -= w;
      const offset = (before - after) / 2;
      before += w;
      return offset;
    });
  }
  // KFN reference measurements in scene pixels and song milliseconds.
  // Keep layout independent of frame rate, seeking and the number of neighbours.
  function voicePairRows(l, t) {
    // Adjacent lines form a page. Share a transition between pages based on
    // vocal onsets, not the inferred end of a potentially very long last note.
    const rows = l.lines;
    for (let i = 0; i < rows.length; i += 2) {
      const first = rows[i],
        second = rows[i + 1],
        last = (second || first).segments.at(-1);
      if (!last) continue;
      const prev = rows[i - 1]?.segments.at(-1),
        next = rows[i + 2];
      const start = Math.max(
        first.start - 1300,
        prev ? (prev.start + first.start) / 2 : -Infinity,
      );
      const end = Math.min(
        last.start + 1500,
        next ? (last.start + next.start) / 2 : Infinity,
      );
      if (t < start || t >= end) continue;
      const fade = Math.min(450, (end - start) / 2);
      const opacity = clamp(Math.min(t - start, end - t) / fade);
      const step = Math.min(
        l.fontSize * 0.75,
        Math.max(0, 720 - l.y - l.fontSize / 2),
      );
      return second
        ? [
            { row: first, y: -step, opacity },
            { row: second, y: step, opacity },
          ]
        : [{ row: first, y: 0, opacity }];
    }
    return [];
  }
  function kfnRows(l, t) {
    const rows = l.lines,
      kind = l.kfnLayout;
    if (!rows.length) return [];
    if (kind === "voicePair" || kind === "voicePairSeparated")
      return voicePairRows(l, t);
    if (kind === "caption") {
      const start = rows[0].start - 1500,
        end = rows.at(-1).end + 600;
      if (t < start || t > end) return [];
      const step = l.fontSize * 1.5;
      return rows.map((row, i) => ({
        row,
        y:
          (i - (rows.length - 1) / 2 - (l.lineCount > rows.length ? 0.5 : 0)) *
          step,
        opacity: clamp(Math.min(t - start, end - t) / 600),
      }));
    }
    const result = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i],
        last = row.segments.at(-1);
      if (!last) continue;
      if (kind === "fall") {
        const speed = clamp(l.kfnSpeed ?? 1, 0.25, 4);
        const mid = (row.start + last.start) / 2;
        const y = (t - mid) * 0.048 * speed - 88;
        const screenY = l.y + y;
        const font = l.fontSize || 46;
        // Allow glyphs to travel past the nominal singing window;
        // trim once even the untransformed baseline leaves the stage.
        const end = Math.min(mid + (720 + font - l.y + 88) / (0.048 * speed),
          Math.max(row.end, last.start + 4500 / speed));
        if (screenY < -font || t > end) continue;
        const opacity = l.fadeIn ? clamp((screenY + font * 0.5) / (font * 1.5)) : 1;
        result.push({row, y, opacity});
      } else if (kind === "perspectiveTravel") {
        const speed = clamp(l.kfnSpeed ?? 1, 0.25, 4);
        const factor = clamp(l.kfnDepthFactor ?? 1, 0.25, 4);
        const mid = (row.start + last.start) / 2;
        const approach = 0.135 * speed * factor;
        const delta = (t - mid) / 1000;
        // Keep a line until it has actually flown out of the picture,
        // rather than hiding at the next cue. Clamp before the singularity.
        const scale = 1 / Math.max(0.125, 1 - delta * approach);
        const y = -95 * scale;
        const start = row.start - (l.lookAhead ?? 5000);
        const screenY = l.y + y;
        if (t < start || screenY + (l.fontSize || 34) * scale / 2 < 0 ||
            delta * approach >= 0.875) continue;
        result.push({row, y, scale,
          opacity: l.fadeIn ? clamp((t - start) / 600) : 1});
      } else if (kind === "perspective") {
        const lead = l.lookAhead ?? 5000, end = row.end + (l.hold ?? 200);
        if (t < row.start - lead || t > end) continue;
        // Reference captures show future rows near the vanishing point and
        // sung rows growing upwards, without neighbour-dependent slot shifts.
        const delta = (t - row.start) / 1000;
        const scale = clamp(1 / Math.max(0.125, 1 - delta * 0.65), 0.125, 8);
        result.push({row, y: -70 * scale + 20, scale,
          opacity: Math.min(clamp((t - row.start + lead) / 600), clamp((end - t) / 200))});
      } else if (kind === "diagonal") {
        const lead = l.lookAhead ?? 5000,
          hold = l.hold ?? 200,
          start = row.start - lead,
          end = row.end + hold;
        if (t < start || t > end) continue;
        const delta = (row.start - t) / 1000;
        const fadeIn = l.fadeIn ? clamp((t - start) / l.fadeIn) : 1,
          fadeOut = l.fadeOut ? clamp((end - t) / l.fadeOut) : 1;
        result.push({
          row,
          x: delta * l.kfnMotion.x,
          y: (delta - 1 / 3) * l.kfnMotion.y,
          opacity: Math.min(fadeIn, fadeOut),
        });
      } else if (kind === "scroll") {
        const speed = number(l.kfnSpeed) ? clamp(l.kfnSpeed, 0.25, 4) : 1;
        const delta = ((row.start + last.start) / 2 - t) * speed;
        if (Math.abs(delta) > 5000) continue;
        result.push({
          row,
          y: delta * 0.048 - 36,
          opacity:
            l.fadeIn || l.fadeOut ? clamp((5000 - Math.abs(delta)) / 600) : 1,
        });
      } else if (kind === "voice") {
        const prev = rows[i - 1]?.segments.at(-1),
          next = rows[i + 1];
        const start = Math.max(
          row.start - 1500,
          prev ? (prev.start + row.start) / 2 : -Infinity,
        );
        const end = Math.min(
          last.start + 1500,
          next ? (last.start + next.start) / 2 : Infinity,
        );
        if (t < start || t >= end) continue;
        const fade = Math.min(500, (end - start) / 2);
        result.push({
          row,
          y: 0,
          opacity: clamp(Math.min(t - start, end - t) / fade),
        });
      }
    }
    return result;
  }
  // The next vocal onset can be minutes away. Bound the final colour sweep
  // without changing the note data used by the timing guides.
  function kfnHighlight(kind, p, row, t) {
    // The moving preset switches whole syllables close to the next cue,
    // whereas the stationary second voice fills progressively.
    if (kind === "fall") {
      // The reference moving texture switches the whole glyph group, not
      // a horizontal strip. The first group waits for the next cue;
      // subsequent groups switch during the accelerated flight.
      const duration = Math.max(0, p.end - p.start);
      const delay = p === row.segments[0] ? Math.min(duration, 2000) :
        Math.min(duration / 2, 600);
      return t >= p.start + delay ? 1 : 0;
    }
    if (kind === "perspectiveTravel")
      return highlight("wipe", p, t);
    if (kind === "scroll")
      return t >= Math.max(p.start - 200, Math.min(p.end, p.start + 650) - 220)
        ? 1
        : 0;
    const duration = Math.min(
      p.end - p.start,
      p === row.segments.at(-1) ? 800 : Infinity,
    );
    return clamp((t + 300 - p.start) / Math.max(1, duration));
  }
  // A repeating cue may outlive the inferred note-off before a long rest.
  // Only the last syllable can continue, through its visible tail. Never
  // reactivate an earlier word when the selected effect changes.
  function lyricTransform(l, row, p, t) {
    const c = l.activeEffect;
    // A one-shot jump on the perspective trajectory completes a return
    // to neutral even when the next syllable begins before its final sample.
    if (l.kfnLayout === "perspectiveTravel" && c?.repeat === "once" &&
        !c.hideAfter && c.points.at(-1).slice(1).every(v => v === 0))
      return segmentTransform(c, p, t, Math.max(p.end, p.start + c.duration));
    if (l.kfnLayout === "scroll" && c?.repeat === "repeat") {
      const event = l.textEffects?.events?.find(
        (e) => e.property === "activeEffect" && e.value === c,
      );
      if (event && event.t > p.start) return transform([0, 0, 0, 0]);
      if (event && p === row.segments.at(-1))
        return segmentTransform(
          c,
          p,
          t,
          Math.max(p.end, (row.start + p.start) / 2 + l.lookAhead),
        );
    }
    return segmentTransform(c, p, t);
  }
  function segmentTransform(c, p, t, end = p.end) {
    if (!c || t < p.start) return transform([0, 0, 0, 0]);
    const elapsed = t - p.start;
    if (c.hideAfter && c.repeat === "once") {
      if (elapsed >= c.duration)
        return { ...transform([0, 0, 0, 0]), opacity: 0 };
      const v = sample(c, clamp(elapsed / c.duration));
      return {
        ...transform(v),
        scale: Math.min(160, 1 / Math.max(1 / 160, 1 + v[2] / 160)),
      };
    }
    if (t >= end) return transform([0, 0, 0, 0]);
    const phase =
      c.repeat === "repeat"
        ? (elapsed % c.duration) / c.duration
        : clamp(elapsed / c.duration);
    return transform(sample(c, phase));
  }
  function mix(a, b, f) {
    if (number(a) && number(b)) return a + (b - a) * f;
    if (color(a) && color(b)) {
      const x = a.slice(1).padEnd(8, "F"),
        y = b.slice(1).padEnd(8, "F");
      return (
        "#" +
        [0, 2, 4, 6]
          .map((i) =>
            Math.round(
              parseInt(x.slice(i, i + 2), 16) * (1 - f) +
                parseInt(y.slice(i, i + 2), 16) * f,
            )
              .toString(16)
              .padStart(2, "0"),
          )
          .join("")
      );
    }
    return f >= 1 ? b : a;
  }
  function style(l, t) {
    const p = l.textEffects;
    if (!p) return l;
    const s = { ...l };
    for (const k of [...Object.keys(styles), "frame", "lineCount"])
      if (Object.hasOwn(p, k)) s[k] = p[k];
    const defaults = {
      aspectRatio: 1,
      depth: 0,
      offsetX: 0,
      offsetY: 0,
      highlightMode: "wipe",
      fill: "#ffffff",
      highlight: "#ffe25a",
      outline: "#000000",
      activeOutline: "#000000",
    };
    const running = new Map();
    const at = (r, time) =>
      mix(
        r.from,
        r.to,
        ease(r.duration ? clamp((time - r.t) / r.duration) : 1, r.easing),
      );
    for (const e of p.events || []) {
      if (e.t > t) break;
      const prev = running.get(e.property);
      running.set(e.property, {
        from: prev ? at(prev, e.t) : (s[e.property] ?? defaults[e.property]),
        to: e.value,
        t: e.t,
        duration: e.duration,
        easing: e.easing,
      });
    }
    for (const [k, r] of running) s[k] = at(r, t);
    return s;
  }
  const highlight = (mode, p, t) =>
    mode === "block"
      ? t >= p.start
        ? 1
        : 0
      : clamp((t - p.start) / Math.max(1, p.end - p.start));
  const api = {
    lyricTransform,
    kfnRows,
    kfnHighlight,
    validate,
    sample,
    project,
    rowTransform,
    movingRowOffsets,
    segmentTransform,
    style,
    highlight,
    ease,
    easingNames,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.TextEffects = api;
})(globalThis);
