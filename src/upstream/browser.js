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

;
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

;
/* Native, seekable text particles. No persistent simulation or executable presets. */
(function (root) {
  "use strict";
  const limits = {
    duration: [100, 5000],
    count: [1, 96],
    gravity: [-1200, 1200],
    colorVariation: [0, 100],
    speed: [0, 800],
    size: [1, 16],
    seed: [0, 4294967295],
  };
  function validateEffects(effects) {
    if (!Array.isArray(effects) || effects.length > 6)
      throw Error("Invalid text particles");
    const types = new Set();
    for (const e of effects) {
      if (
        !e ||
        ![
          "drip",
          "explode",
          "sparks",
          "glitter",
          "bubbles",
          "confetti",
        ].includes(e.type) ||
        types.has(e.type)
      )
        throw Error("Invalid particle type");
      types.add(e.type);
      if (e.shape !== undefined && (e.type !== "bubbles" ||
          !["bubble", "heart", "skull", "star"].includes(e.shape)))
        throw Error("Invalid particle shape");
      if (
        Object.keys(e).some(
          (k) =>
            !["type", "trigger", "color", "shape", ...Object.keys(limits)].includes(k),
        )
      )
        throw Error("Unknown particle parameter");
      if (e.trigger !== undefined && !["start", "end"].includes(e.trigger))
        throw Error("Invalid particle trigger");
      if (
        (e.type === "drip" && e.color === undefined) ||
        (e.color !== undefined &&
          !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(e.color))
      )
        throw Error("Invalid particle color");
      for (const [k, [min, max]] of Object.entries(limits))
        if (
          e[k] !== undefined &&
          (!Number.isFinite(e[k]) ||
            e[k] < min ||
            e[k] > max ||
            (["seed", "count"].includes(k) && !Number.isInteger(e[k])))
        )
          throw Error("Invalid particle " + k);
    }
  }
  function validate(l) {
    let total = 0;
    for (const item of [
      l,
      ...(l.lines || []).flatMap((r) => [r, ...r.segments]),
    ])
      if (item.particles !== undefined) {
        validateEffects(item.particles);
        total += item.particles.length;
      }
    if (total > 4096) throw Error("Too many particle effects");
  }
  // Nearest declaration replaces the defaults, including an explicit empty array.
  const effects = (l, r, p) => p.particles ?? r.particles ?? l.particles ?? [];
  function random(seed, index) {
    let x = (seed ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0;
    x ^= x >>> 16;
    x = Math.imul(x, 0x21f0aaad);
    x ^= x >>> 15;
    x = Math.imul(x, 0x735a2d97);
    return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
  }
  // Rotate hue while preserving HSV saturation/value and optional alpha.
  function varyColor(color, variation, seed, index) {
    if (!variation) return color;
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255),
      max = Math.max(...rgb),
      min = Math.min(...rgb),
      d = max - min;
    let h =
      d === 0
        ? 0
        : max === rgb[0]
          ? ((rgb[1] - rgb[2]) / d + 6) % 6
          : max === rgb[1]
            ? (rgb[2] - rgb[0]) / d + 2
            : (rgb[0] - rgb[1]) / d + 4;
    h = (h / 6 + (random(seed, index) * variation) / 100) % 1;
    const c = d,
      x = c * (1 - Math.abs(((h * 6) % 2) - 1)),
      m = max - c;
    const parts =
      h < 1 / 6
        ? [c, x, 0]
        : h < 2 / 6
          ? [x, c, 0]
          : h < 3 / 6
            ? [0, c, x]
            : h < 4 / 6
              ? [0, x, c]
              : h < 5 / 6
                ? [x, 0, c]
                : [c, 0, x];
    return (
      "#" +
      parts
        .map((v) =>
          Math.round((v + m) * 255)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("") +
      color.slice(7)
    );
  }
  function timing(e, p, t) {
    const start = p[e.trigger || "end"],
      duration = e.duration ?? 1600;
    return {
      age: t - start,
      duration,
      active: t >= start && t < start + duration,
    };
  }
  function drawStar(ctx, size, points, innerScale, rotation = 0) {
    ctx.beginPath();
    for (let j = 0; j < points * 2; j++) {
      const angle = rotation + (j * Math.PI) / points;
      const radius = j % 2 ? size * innerScale : size;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (j === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
  function state(e, p, t, width, height) {
    const q = timing(e, p, t);
    if (!q.active) return [];
    const seed = ((e.seed ?? 42) ^ Math.round(p.start)) >>> 0,
      count = e.count ?? (e.type === "drip" ? 24 : 48),
      out = [];
    for (let i = 0; i < count; i++) {
      const r = (n) => random(seed, i * 8 + n),
        birth = e.type !== "explode" ? r(0) * q.duration * 0.55 : 0,
        age = (q.age - birth) / 1000;
      if (age < 0) continue;
      const life = (q.duration - birth) / 1000,
        u = age / life,
        angle = r(1) * Math.PI * 2,
        speed = (e.speed ?? 180) * (0.4 + r(2));
      out.push({
        i,
        x: e.type === "drip" ? r(3) * width : Math.cos(angle) * speed * age,
        y:
          (e.type === "drip" ? height * 0.32 : 0) +
          (e.type === "drip" ? 30 : Math.sin(angle) * speed) * age +
          0.5 * (e.gravity ?? 320) * age * age,
        rotation: (r(4) - 0.5) * 8 * age,
        alpha: Math.max(0, 1 - u * u),
        size: (e.size ?? 4) * (0.5 + r(5)),
      });
    }
    if (e.type !== "drip" && e.type !== "explode")
      for (const a of out) {
        const r = (n) => random(seed, a.i * 8 + n),
          age = (q.age - r(0) * q.duration * 0.55) / 1000;
        a.x += width / 2;
        if (e.type === "bubbles") {
          a.x = r(3) * width + Math.sin(age * 3 + r(4) * 6) * 12;
          a.y =
            -height * 0.3 -
            (e.speed ?? 45) * age +
            0.5 * (e.gravity ?? -30) * age * age;
        }
        if (e.type === "glitter") {
          a.x = r(3) * width + Math.sin(age * 2 + r(4) * 6) * 8;
          a.y = -r(2) * height + (e.gravity ?? 15) * age * age * 0.5;
          a.alpha *= 0.25 + 0.75 * Math.sin(age * 12 + r(4) * 6) ** 2;
        }
      }
    return out;
  }
  function draw(ctx, es, p, t, width, height, paint) {
    const explosion = es.find((e) => e.type === "explode"),
      q = explosion && timing(explosion, p, t);
    if (!q || q.age < 0) paint();
    else if (q.active) {
      // Triangular cells clip the actual outlined/highlighted syllable, cutting
      // through glyph interiors rather than moving complete letters or syllables.
      const count = explosion.count ?? 48,
        cols = Math.min(
          Math.max(1, Math.floor(count / 2)),
          Math.max(
            1,
            Math.floor(Math.sqrt(((count / 2) * width) / Math.max(1, height))),
          ),
        ),
        rows = Math.max(1, Math.floor(count / (cols * 2)));
      const pad = Math.max(8, ctx.lineWidth * 2),
        left = -pad,
        top = -height * 0.8 - pad,
        cw = (width + pad * 2) / cols,
        ch = (height * 1.6 + pad * 2) / rows;
      for (const a of state(
        { ...explosion, count: cols * rows * 2 },
        p,
        t,
        width,
        height,
      )) {
        const cell = Math.floor(a.i / 2),
          x = left + (cell % cols) * cw,
          y = top + Math.floor(cell / cols) * ch,
          cx = x + cw / 2,
          cy = y + ch / 2;
        ctx.save();
        try {
          ctx.translate(cx + a.x, cy + a.y);
          ctx.rotate(a.rotation);
          ctx.translate(-cx, -cy);
          ctx.globalAlpha *= a.alpha;
          ctx.beginPath();
          ctx.moveTo(x, y);
          if (a.i % 2) {
            ctx.lineTo(x, y + ch);
            ctx.lineTo(x + cw, y + ch);
          } else {
            ctx.lineTo(x + cw, y);
            ctx.lineTo(x + cw, y + ch);
          }
          ctx.closePath();
          ctx.clip();
          paint();
        } finally {
          ctx.restore();
        }
      }
    }
    for (const e of es.filter((e) =>
      ["sparks", "glitter", "bubbles", "confetti"].includes(e.type),
    ))
      for (const a of state(e, p, t, width, height)) {
        ctx.save();
        try {
          ctx.translate(a.x, a.y);
          ctx.rotate(a.rotation);
          ctx.globalAlpha *= a.alpha;
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
          const color = varyColor(
            e.color ?? (e.type === "bubbles" ? "#80dfff" : "#ffce40"),
            e.colorVariation ?? (e.type === "confetti" ? 100 : 0),
            ((e.seed ?? 42) ^ Math.round(p.start)) >>> 0,
            a.i,
          );
          ctx.fillStyle = ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          if (e.type === "confetti") {
            ctx.scale(Math.cos(a.rotation * 2), 1);
            ctx.fillRect(-a.size, -a.size / 2, a.size * 2, a.size);
          } else if (e.type === "bubbles" && e.shape === "heart") {
            ctx.scale(a.size, a.size);
            ctx.beginPath();
            ctx.moveTo(0, 0.9);
            ctx.bezierCurveTo(-2, -0.3, -0.8, -1.6, 0, -0.6);
            ctx.bezierCurveTo(0.8, -1.6, 2, -0.3, 0, 0.9);
            ctx.closePath();
            ctx.fill();
          } else if (e.type === "bubbles" && e.shape === "skull") {
            ctx.scale(a.size, a.size);
            ctx.beginPath();
            ctx.moveTo(-0.65, 0.4);
            ctx.bezierCurveTo(-1.6, -1.6, 1.6, -1.6, 0.65, 0.4);
            ctx.lineTo(0.55, 1);
            ctx.lineTo(-0.55, 1);
            ctx.closePath();
            // Even-odd holes remain transparent over any song background.
            for (const x of [-0.38, 0.38]) {
              ctx.moveTo(x + 0.22, -0.12);
              ctx.ellipse(x, -0.12, 0.22, 0.26, 0, 0, Math.PI * 2);
              ctx.closePath();
            }
            ctx.moveTo(0, 0.18);
            ctx.lineTo(-0.14, 0.43);
            ctx.lineTo(0.14, 0.43);
            ctx.closePath();
            for (const x of [-0.25, 0.15]) ctx.rect(x, 0.68, 0.1, 0.32);
            ctx.fill("evenodd");
          } else if (e.type === "bubbles" && e.shape === "star") {
            drawStar(ctx, a.size, 5, 0.45, -Math.PI / 2);
          } else if (e.type === "bubbles") {
            ctx.beginPath();
            ctx.ellipse(0, 0, a.size, a.size, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha *= 0.5;
            ctx.beginPath();
            ctx.ellipse(
              -a.size * 0.3,
              -a.size * 0.3,
              a.size * 0.2,
              a.size * 0.2,
              0,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          } else if (e.type === "sparks") {
            ctx.beginPath();
            ctx.moveTo(-a.size * 2, 0);
            ctx.lineTo(a.size * 2, 0);
            ctx.stroke();
          } else {
            drawStar(ctx, a.size, 4, 0.25);
          }
        } finally {
          ctx.restore();
        }
      }
    for (const e of es.filter((e) => e.type === "drip"))
      for (const a of state(e, p, t, width, height)) {
        ctx.save();
        try {
          ctx.globalAlpha *= a.alpha;
          ctx.shadowBlur = 0;
          ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
          ctx.fillStyle = varyColor(
            e.color,
            e.colorVariation ?? 0,
            ((e.seed ?? 42) ^ Math.round(p.start)) >>> 0,
            a.i,
          );
          ctx.beginPath();
          ctx.ellipse(
            a.x,
            a.y,
            a.size * 0.65,
            a.size * (1.2 + Math.min(1, (t - p[e.trigger || "end"]) / 1000)),
            0,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        } finally {
          ctx.restore();
        }
      }
  }
  const api = {
    validate,
    validateEffects,
    effects,
    state,
    timing,
    draw,
    varyColor,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.TextParticles = api;
})(globalThis);

;
(function (root) {
  class CDG {
    constructor(bytes) {
      this.bytes = bytes;
      this.reset();
    }
    reset() {
      this.pos = 0;
      this.pixels = new Uint8Array(300 * 216);
      this.palette = Array.from({ length: 16 }, () => [0, 0, 0]);
      this.transparent = -1;
      this.h = 0;
      this.v = 0;
    }
    advance(ms) {
      const n = Math.min(
        Math.floor(Math.max(0, ms) * 0.3),
        Math.floor(this.bytes.length / 24),
      );
      if (n < this.pos) this.reset();
      while (this.pos < n) {
        this.packet(this.bytes.subarray(this.pos * 24, ++this.pos * 24));
      }
    }
    packet(p) {
      if ((p[0] & 63) !== 9) return;
      const cmd = p[1] & 63,
        d = p.subarray(4, 20),
        c = d[0] & 15;
      if (cmd === 1) {
        if ((d[1] & 15) === 0) this.pixels.fill(c);
      } else if (cmd === 2) {
        for (let y = 0; y < 216; y++)
          for (let x = 0; x < 300; x++)
            if (x < 6 || x >= 294 || y < 12 || y >= 204)
              this.pixels[y * 300 + x] = c;
      } else if (cmd === 6 || cmd === 38) {
        const y = (d[2] & 31) * 12,
          x = (d[3] & 63) * 6;
        if (y >= 216 || x >= 300) return;
        for (let j = 0; j < 12; j++)
          for (let i = 0; i < 6; i++) {
            const idx = (y + j) * 300 + x + i,
              col = d[(d[4 + j] >> (5 - i)) & 1] & 15;
            this.pixels[idx] = cmd === 38 ? this.pixels[idx] ^ col : col;
          }
      } else if (cmd === 30 || cmd === 31) {
        for (let i = 0; i < 8; i++) {
          const v = ((d[i * 2] & 63) << 6) | (d[i * 2 + 1] & 63);
          this.palette[(cmd === 31 ? 8 : 0) + i] = [
            ((v >> 8) & 15) * 17,
            ((v >> 4) & 15) * 17,
            (v & 15) * 17,
          ];
        }
      } else if (cmd === 28) {
        this.transparent = c;
      } else if (cmd === 20 || cmd === 24) {
        this.h = Math.min(d[1] & 7, 5);
        this.v = Math.min(d[2] & 15, 11);
        const hc = (d[1] >> 4) & 3,
          vc = (d[2] >> 4) & 3,
          dx = hc === 1 ? 6 : hc === 2 ? -6 : 0,
          dy = vc === 1 ? 12 : vc === 2 ? -12 : 0;
        if (dx || dy) {
          const old = this.pixels.slice();
          for (let y = 0; y < 216; y++)
            for (let x = 0; x < 300; x++) {
              let sx = x - dx,
                sy = y - dy;
              this.pixels[y * 300 + x] =
                cmd === 24
                  ? old[((sy + 216) % 216) * 300 + ((sx + 300) % 300)]
                  : sx < 0 || sx >= 300 || sy < 0 || sy >= 216
                    ? c
                    : old[sy * 300 + sx];
            }
        }
      }
    }
    rgba() {
      const a = new Uint8ClampedArray(288 * 192 * 4);
      for (let y = 0; y < 192; y++)
        for (let x = 0; x < 288; x++) {
          const c = this.pixels[(y + 12 + this.v) * 300 + x + 6 + this.h],
            i = (y * 288 + x) * 4;
          a.set(this.palette[c], i);
          a[i + 3] = c === this.transparent ? 0 : 255;
        }
      return a;
    }
  }
  if (typeof module !== "undefined") module.exports = CDG;
  else root.CDG = CDG;
})(globalThis);

;
(function (root) {
  "use strict";
  const count = (v) => Number.isInteger(v) && v >= 1 && v <= 64;
  const checks = {
    lineCount: count,
    fixed: (v) => typeof v === "boolean",
    preview: (v) => typeof v === "boolean",
  };
  function validate(p) {
    if (
      !p ||
      typeof p !== "object" ||
      Array.isArray(p) ||
      !count(p.lineCount) ||
      !checks.fixed(p.fixed) ||
      !checks.preview(p.preview)
    )
      throw Error("Invalid pagination");
    if (
      p.events !== undefined &&
      (!Array.isArray(p.events) ||
        p.events.length > 4096 ||
        p.events.some(
          (e, i) =>
            !e ||
            !Object.hasOwn(checks, e.property) ||
            !checks[e.property](e.value) ||
            !Number.isFinite(e.t) ||
            e.t < 0 ||
            (i && e.t < p.events[i - 1].t),
        ))
    )
      throw Error("Invalid pagination events");
  }
  function state(p, t) {
    const s = { lineCount: p.lineCount, fixed: p.fixed, preview: p.preview };
    for (const e of p.events || []) {
      if (e.t > t) break;
      s[e.property] = e.value;
    }
    return s;
  }
  // All positions are derived from the song time, never from previous frames.
  // A page is selected by a live row, preferably one being sung. Never hold a
  // completed row through a gap just because the next page has not begun.
  function layout(l, t) {
    const rows = l.lines || [],
      look = l.lookAhead ?? 1000,
      hold = l.hold ?? 200;
    const visible = (r) => t >= r.start - look && t <= r.end + hold;
    const live = rows.map((r, i) => ({ r, i })).filter(({ r }) => visible(r));
    if (!l.pagination) {
      const a = live.slice(0, l.lineCount || live.length);
      return a.map(({ r }, i) => ({
        row: r,
        slot: i,
        slots: a.length,
        preview: false,
      }));
    }
    const p = state(l.pagination, t);
    if (!live.length) return [];
    // In preview mode two alternating blocks share the configured screen budget.
    const split = p.preview && p.lineCount > 1,
      first = split ? Math.ceil(p.lineCount / 2) : p.lineCount,
      second = split ? p.lineCount - first : first;
    const pair = first + second;
    const pageOf = (i) =>
      split
        ? Math.floor(i / pair) * 2 + (i % pair >= first ? 1 : 0)
        : Math.floor(i / first);
    const startOf = (page) =>
      split
        ? Math.floor(page / 2) * pair + (page % 2 ? first : 0)
        : page * first;
    const sizeOf = (page) => (split && page % 2 ? second : first);
    const anchor = live.find(({ r }) => t >= r.start && t <= r.end) || live[0],
      page = pageOf(anchor.i),
      begin = startOf(page),
      size = sizeOf(page);
    const list = [];
    for (let i = begin; i < Math.min(rows.length, begin + size); i++) {
      const r = rows[i];
      if (t <= r.end + hold)
        list.push({
          row: r,
          index: i,
          slot: i - begin + (split && page % 2 ? first : 0),
          preview: t < r.start,
        });
    }
    if (split) {
      const next = page + 1,
        b = startOf(next),
        n = sizeOf(next);
      for (let i = b; i < Math.min(rows.length, b + n); i++) {
        const r = rows[i];
        if (t <= r.end + hold)
          list.push({
            row: r,
            index: i,
            slot: i - b + (next % 2 ? first : 0),
            preview: t < r.start,
          });
      }
    }
    const slots = split || p.fixed ? p.lineCount : list.length;
    return list.map((a, i) => ({
      ...a,
      slot: split || p.fixed ? a.slot : i,
      slots,
    }));
  }
  const api = { validate, state, layout };
  if (typeof module !== "undefined") module.exports = api;
  else root.Pagination = api;
})(globalThis);

;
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

;
(function (root) {
  "use strict";
  const fills = ["file", "wipe", "block", "none"],
    guides = ["off", "ball", "start", "both"];
  const breakThresholds = [0, 5, 10, 15, 20, 30];
  const defaultBallHit = "syllable-middle";
  const ballHits = [
    "syllable-start", defaultBallHit, "syllable-end",
    "word-start", "word-middle", "word-end",
  ];
  const defaults = Object.freeze({ fill: "file", guide: "off", breakMin: 10 });
  function normalize(p) {
    return {
      fill: fills.includes(p?.fill) ? p.fill : defaults.fill,
      guide: guides.includes(p?.guide) ? p.guide : defaults.guide,
      ...(["note","microphone","smiley","pac"].includes(p?.ballStyle) ? {ballStyle:p.ballStyle} : {}),
      ...(p?.ballHit !== defaultBallHit && ballHits.includes(p?.ballHit)
        ? { ballHit: p.ballHit }
        : {}),
      breakMin: breakThresholds.includes(p?.breakMin)
        ? p.breakMin
        : defaults.breakMin,
    };
  }
  function mode(p, source) {
    const { fill } = normalize(p);
    return fill === "file" ? (source === "block" ? "block" : "wipe") : fill;
  }
  // Absolute song time and measured glyph width, no accumulated frame state.
  function ball(segment, t, width, size, position = "middle") {
    if (
      !segment ||
      !Number.isFinite(t) ||
      !isActive(segment, t, position === "end") ||
      !Number.isFinite(width) ||
      width <= 0 ||
      !segment.text.trim()
    )
      return null;
    const p = (t - segment.start) / (segment.end - segment.start);
    const hit = position === "start" ? 0 : position === "end" ? 1 : 0.5;
    const distance = Math.abs(p - hit) / Math.max(hit, 1 - hit);
    return {
      x: width * p,
      y: -size * (0.72 + 0.48 * distance * (2 - distance)),
      radius: Math.max(3, size * 0.105),
    };
  }
  function isActive(segment, t, includeEnd) {
    return (
      segment.end > segment.start &&
      t >= segment.start &&
      (t < segment.end || (includeEnd && t === segment.end))
    );
  }
  function wordAt(row, t, measure, includeEnd) {
    let word = null;
    let x = 0;
    for (const segment of row.segments) {
      const { text, start, end } = segment;
      const trimmed = text.trim();
      const first = text.length - text.trimStart().length;
      let previousEnd = 0;
      for (const match of text.matchAll(/\S+/gu)) {
        const from = match.index;
        const to = from + match[0].length;
        if (from > previousEnd) {
          if (word && isActive(word, t, includeEnd)) return word;
          word = null;
        }
        // A segment can carry several words with only one timing interval.
        const timeAt = (index) =>
          start + (end - start) * (index - first) / trimmed.length;
        const fragmentEnd = timeAt(to);
        if (!word) {
          word = {
            text: match[0],
            segment,
            start: timeAt(from),
            end: fragmentEnd,
            x: x + measure(text.slice(0, from)),
          };
        }
        word.end = Math.max(word.end, fragmentEnd);
        word.width = x + measure(text.slice(0, to)) - word.x;
        previousEnd = to;
      }
      if (previousEnd < text.length) {
        if (word && isActive(word, t, includeEnd)) return word;
        word = null;
      }
      x += measure(text);
    }
    return word && isActive(word, t, includeEnd) ? word : null;
  }
  function rowBall(row, t, size, measure, hit = defaultBallHit) {
    if (t < row.start || t > row.end) return null;
    const [unit, position] = hit.split("-");
    const includeEnd = position === "end";
    if (unit === "word") {
      const word = wordAt(row, t, measure, includeEnd);
      if (!word) return null;
      const marker = ball(word, t, word.width, size, position);
      return marker && { ...marker, x: word.x + marker.x, segment: word.segment };
    }
    const segment = activeSegment(row, t, includeEnd);
    if (!segment) return null;
    let x = 0;
    for (const p of row.segments) {
      if (p === segment) break;
      x += measure(p.text);
    }
    const { text } = segment;
    const leadingWidth = measure(text.slice(0, text.length - text.trimStart().length));
    const width = measure(text.trimEnd()) - leadingWidth;
    const marker = ball(segment, t, width, size, position);
    return marker && { ...marker, x: x + leadingWidth + marker.x, segment };
  }
  function starting(row, t, lookAhead) {
    const lead = Math.min(3000, Math.max(0, lookAhead ?? 1000));
    if (!lead || t < row.start - lead || t >= row.start) return null;
    return Math.max(0, Math.min(1, 1 - (row.start - t) / lead));
  }
  function activeSegment(row, t, includeEnd = false) {
    return row.segments.find(
      (p) => p.text.trim() && isActive(p, t, includeEnd),
    );
  }
  // Only one countdown per vocal layer, and none while that layer is singing.
  function nextRow(layout, t, lookAhead) {
    if (layout.some(({ row }) => activeSegment(row, t))) return null;
    return (
      layout
        .map((x) => x.row)
        .filter(
          (r) =>
            r.segments.some((p) => p.text.trim()) &&
            starting(r, t, lookAhead) !== null,
        )
        .sort((a, b) => a.start - b.start)[0] || null
    );
  }
  function drawBall(ctx, b) {
    if (b.style && b.style !== "classic") {
      ctx.save();
      try {
        ctx.translate(b.x,b.y);const r=b.radius*3.3;
        ctx.fillStyle="#ffdf55";ctx.strokeStyle="#101624";ctx.lineWidth=Math.max(1,r*.14);
        if(b.style==="pac") {
          const mouth=.08+.65*(.5+.5*Math.sin((b.time||0)*.018));
          ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,mouth,Math.PI*2-mouth);ctx.closePath();ctx.fill();ctx.stroke();
          ctx.beginPath();ctx.arc(r*.05,-r*.55,r*.12,0,Math.PI*2);ctx.fillStyle="#101624";ctx.fill();
        } else if(b.style==="smiley") {
          ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();
          ctx.fillStyle="#101624";
          for(const x of [-.35,.35]){ctx.beginPath();ctx.arc(x*r,-r*.28,r*.12,0,Math.PI*2);ctx.fill();}
          ctx.beginPath();ctx.arc(0,0,r*.58,.15,Math.PI-.15);ctx.stroke();
        } else if(b.style==="note") {
          ctx.beginPath();ctx.ellipse(-r*.25,r*.55,r*.6,r*.4,-.3,0,Math.PI*2);ctx.fill();ctx.stroke();
          ctx.strokeStyle="#ffdf55";ctx.lineWidth=r*.23;ctx.beginPath();ctx.moveTo(r*.26,r*.5);ctx.lineTo(r*.26,-r);ctx.lineTo(r*.9,-r*.65);ctx.stroke();
        } else if(b.style==="microphone") {
          ctx.rotate(.55);ctx.fillStyle="#cdddeb";
          ctx.fillRect(-r*.24,-r*.1,r*.48,r*1.25);ctx.strokeRect(-r*.24,-r*.1,r*.48,r*1.25);
          ctx.beginPath();ctx.arc(0,-r*.45,r*.65,0,Math.PI*2);ctx.fill();ctx.stroke();
          ctx.beginPath();for(const y of [-.65,-.4]){ctx.moveTo(-r*.45,y*r);ctx.lineTo(r*.45,y*r);}ctx.stroke();
        }
      } finally {ctx.restore();}
      return;
    }
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fillStyle = "#ffdf55";
    ctx.fill();
    ctx.strokeStyle = "#101624";
    ctx.lineWidth = Math.max(1, b.radius * 0.2);
    ctx.stroke();
    ctx.restore();
  }
  function drawStart(ctx, x, width, size, progress) {
    if (width <= 0) return;
    const y = -size * 0.92,
      h = Math.max(3, size * 0.065);
    ctx.save();
    ctx.fillStyle = "#000000aa";
    ctx.fillRect(x - 1, y - 1, width + 2, h + 2);
    ctx.fillStyle = "#ffffff55";
    ctx.fillRect(x, y, width, h);
    ctx.fillStyle = "#ffdf55";
    ctx.fillRect(x, y, width * progress, h);
    ctx.restore();
  }
  const api = {
    defaults,
    defaultBallHit,
    normalize,
    mode,
    ball,
    rowBall,
    starting,
    activeSegment,
    nextRow,
    drawBall,
    drawStart,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.LyricGuides = api;
})(globalThis);

;
(function (root) {
  "use strict";
  // All times are absolute song milliseconds. Union every voice before detecting gaps.
  // A missing lyric timeline is not evidence that the whole song is instrumental.
  function compile(scene, manifest = {}) {
    const layers = scene?.layers || [];
    if (layers.some((l) => l.type === "cdg"))
      return { intervals: [], outro: false };
    const intervals = [];
    for (const l of layers) {
      if (l.type !== "lyrics") continue;
      for (const r of l.lines || [])
        for (const p of r.segments || []) {
          if (
            typeof p.text !== "string" ||
            !p.text.trim() ||
            !Number.isFinite(p.start) ||
            !Number.isFinite(p.end)
          )
            continue;
          const start = Math.max(0, l.start ?? 0, p.start),
            end = Math.min(l.end ?? Infinity, p.end);
          if (end > start) intervals.push({ start, end });
        }
    }
    intervals.sort((a, b) => a.start - b.start || a.end - b.end);
    const merged = [];
    for (const a of intervals) {
      const last = merged.at(-1);
      if (last && a.start <= last.end) last.end = Math.max(last.end, a.end);
      else merged.push(a);
    }
    // Do not announce a final instrumental when the importer knows some text lacks times.
    return {
      intervals: merged,
      outro: !manifest.extensions?.timingIssues?.length,
    };
  }
  function state(
    timeline,
    t,
    {
      minSeconds = 10,
      durationMs = null,
      rate = 1,
      visibleLyrics = false,
    } = {},
  ) {
    const rows = timeline?.intervals;
    if (
      !rows?.length ||
      !Number.isFinite(t) ||
      t < 0 ||
      !Number.isFinite(minSeconds) ||
      minSeconds <= 0 ||
      visibleLyrics
    )
      return null;
    const knownDuration = Number.isFinite(durationMs) && durationMs > 0;
    if (knownDuration && t >= durationMs) return null;
    // First merged interval ending after t. Binary search works after arbitrary seeks.
    let lo = 0,
      hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (rows[mid].end <= t) lo = mid + 1;
      else hi = mid;
    }
    const next = rows[lo];
    if (next && next.start <= t) return null;
    const start = lo ? rows[lo - 1].end : 0;
    if (!next && (!timeline.outro || !knownDuration)) return null;
    if (next && knownDuration && next.start >= durationMs) return null;
    const end = next ? next.start : durationMs;
    if (end - start < minSeconds * 1000 || t < start || t >= end) return null;
    const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
    return {
      kind: next ? (lo ? "break" : "intro") : "outro",
      start,
      end,
      progress: (t - start) / (end - start),
      remainingSeconds: Math.ceil((end - t) / 1000 / safeRate),
    };
  }
  function draw(ctx, width, height, s) {
    if (!s || !(width > 0 && height > 0)) return;
    const unit = Math.min(width / 1280, height / 720),
      w = width * 0.6,
      h = 12 * unit,
      x = (width - w) / 2,
      y = height * 0.83;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
    ctx.fillStyle = "#101624d9";
    ctx.fillRect(x - 18 * unit, y - 50 * unit, w + 36 * unit, 82 * unit);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${24 * unit}px sans-serif`;
    ctx.fillStyle = "#ffffff";
    const label =
      s.kind === "intro"
        ? "Wstęp"
        : s.kind === "outro"
          ? "Zakończenie"
          : "Przerwa instrumentalna";
    ctx.fillText(label, x, y - 23 * unit);
    ctx.textAlign = "right";
    ctx.font = `600 ${22 * unit}px sans-serif`;
    const n = s.remainingSeconds,
      clock = Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
    ctx.fillText(
      (s.kind === "outro" ? "Do końca: " : "Do tekstu: ") + clock,
      x + w,
      y - 23 * unit,
    );
    ctx.fillStyle = "#ffffff55";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#55dfc1";
    ctx.fillRect(x, y, w * Math.max(0, Math.min(1, s.progress)), h);
    ctx.restore();
  }
  const api = { compile, state, draw };
  if (typeof module !== "undefined") module.exports = api;
  else root.InstrumentalBreaks = api;
})(globalThis);

;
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

;
/* Experimental MilkDrop 1 subset. Bounded numeric interpreter, no JS evaluation. */
const MilkDrop = (() => {
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
    safe = (x) => (Number.isFinite(x) ? clamp(x, -1e9, 1e9) : 0);
  const num = (x, d = 0) =>
    Number.isFinite(Number(x)) && x !== "" ? Number(x) : d;
  const fun = {
    sin: [1, Math.sin],
    cos: [1, Math.cos],
    tan: [1, Math.tan],
    abs: [1, Math.abs],
    sqrt: [1, Math.sqrt],
    sqr: [1, (x) => x * x],
    pow: [2, Math.pow],
    min: [2, Math.min],
    max: [2, Math.max],
    floor: [1, Math.floor],
    int: [1, Math.floor],
    log: [1, Math.log],
    exp: [1, Math.exp],
    atan2: [2, Math.atan2],
    atan: [1, Math.atan],
    above: [2, (a, b) => +(a > b)],
    below: [2, (a, b) => +(a < b)],
    equal: [2, (a, b) => +(a === b)],
    sign: [1, Math.sign],
    if: [3, (a, b, c) => (a ? b : c)],
  };
  const op = {
    "+": (a, b) => a + b,
    "-": (a, b) => a - b,
    "*": (a, b) => a * b,
    "/": (a, b) => (b ? a / b : 0),
    "%": (a, b) => (b ? a % b : 0),
    "^": Math.pow,
  };
  const prec = { "+": 1, "-": 1, "*": 2, "/": 2, "%": 2, "^": 3 };
  function compile(lines) {
    const statements = [];
    let total = 0;
    for (const line of lines) {
      for (const stmt of line.split("//")[0].split(";")) {
        if (!stmt.trim()) continue;
        if (statements.length >= 128)
          throw Error("Too many MilkDrop statements");
        const match = /^\s*([a-z][a-z0-9_]{0,31})\s*=\s*(.*?)\s*$/i.exec(stmt);
        if (!match) throw Error("Unsupported assignment");
        const expr = match[2],
          ts = [];
        let pos = 0;
        while (pos < expr.length) {
          const m =
            /^\s*(?:(\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[a-z][a-z0-9_]*|[()+*/%^-]|,)/i.exec(
              expr.slice(pos),
            );
          if (!m) throw Error("Unsupported MilkDrop expression");
          ts.push(m[0].trim().toLowerCase());
          pos += m[0].length;
          if (ts.length > 256 || ++total > 4096)
            throw Error("MilkDrop expression budget");
        }
        let i = 0;
        const code = [];
        function atom(depth) {
          if (depth > 32) throw Error("MilkDrop expression nesting");
          const t = ts[i++];
          if (t === "-" || t === "+") {
            atom(depth + 1);
            if (t === "-") code.push(["neg"]);
            return;
          }
          if (t === "(") {
            parse(0, depth + 1);
            if (ts[i++] !== ")") throw Error("Missing )");
            return;
          }
          if (t && /^\d|^\.\d/.test(t)) {
            code.push(["n", safe(+t)]);
            return;
          }
          if (t && /^[a-z][a-z0-9_]{0,31}$/.test(t)) {
            if (ts[i] === "(") {
              if (!Object.hasOwn(fun, t))
                throw Error("Unsupported function " + t);
              i++;
              const argc = fun[t][0];
              for (let j = 0; j < argc; j++) {
                if (j && ts[i++] !== ",") throw Error("Missing argument");
                parse(0, depth + 1);
              }
              if (ts[i++] !== ")") throw Error("Wrong function arguments");
              code.push(["f", t]);
            } else code.push(["v", t]);
            return;
          }
          throw Error("Missing expression");
        }
        function parse(min, depth) {
          atom(depth);
          while (Object.hasOwn(prec, ts[i]) && prec[ts[i]] >= min) {
            const t = ts[i++];
            parse(prec[t] + (t === "^" ? 0 : 1), depth + 1);
            code.push(["o", t]);
          }
        }
        parse(0, 0);
        if (i !== ts.length) throw Error("Unexpected expression token");
        statements.push([match[1].toLowerCase(), code]);
      }
    }
    return statements;
  }
  function run(program, env) {
    for (const [name, code] of program) {
      const s = [];
      for (const [kind, v] of code) {
        if (kind === "n") s.push(v);
        else if (kind === "v") s.push(Object.hasOwn(env, v) ? safe(env[v]) : 0);
        else if (kind === "neg") s.push(-s.pop());
        else if (kind === "o") {
          const b = s.pop(),
            a = s.pop();
          s.push(safe(op[v](a, b)));
        } else {
          const [n, f] = fun[v];
          s.push(safe(f(...s.splice(-n))));
        }
      }
      env[name] = safe(s[0]);
    }
    return env;
  }
  const env = (...sources) => Object.assign(Object.create(null), ...sources);
  function parsePreset(text, { butterchurn = false } = {}) {
    if (typeof text !== "string" || text.length > 262144)
      throw Error("MilkDrop preset size");
    const m = new Map();
    let section = false;
    for (const line of text.split(/\r?\n|\r/)) {
      const s = line.trim();
      if (/^\[/.test(s)) {
        if (section) break;
        section = /^\[preset\d+\]$/i.test(s);
        continue;
      }
      if (!section || !s || s.startsWith("//")) continue;
      const i = s.indexOf("=");
      if (i > 0) m.set(s.slice(0, i).trim().toLowerCase(), s.slice(i + 1));
    }
    if (!section || !m.size) throw Error("Missing MilkDrop preset section");
    const warnings = [];
    const script = (prefix) => {
      const values = [...m]
        .filter(
          ([k]) => k.startsWith(prefix) && /^\d+$/.test(k.slice(prefix.length)),
        )
        .sort((a, b) => +a[0].slice(prefix.length) - +b[0].slice(prefix.length))
        .map((x) => x[1]);
      try {
        return compile(values);
      } catch (e) {
        warnings.push(prefix + ": " + e.message);
        return [];
      }
    };
    const get = (k, d) => num(m.get(k), d),
      base = env({
        zoom: get("zoom", 1),
        rot: get("rot", 0),
        cx: get("cx", 0.5),
        cy: get("cy", 0.5),
        dx: get("dx", 0),
        dy: get("dy", 0),
        sx: get("sx", 1),
        sy: get("sy", 1),
        decay: get("fdecay", 0.96),
        warp: get("warp", 0),
        wave_r: get("wave_r", 0.5),
        wave_g: get("wave_g", 0.8),
        wave_b: get("wave_b", 1),
        wave_a: get("fwavealpha", 0.8),
        wave_scale: get("fwavescale", 1),
        wave_x: get("wave_x", 0.5),
        wave_y: get("wave_y", 0.5),
        wave_mode: get("nwavemode", 0),
      });
    const waves = [];
    for (let i = 0; i < 4; i++) {
      const p = "wavecode_" + i + "_";
      if (!get(p + "enabled", 0)) continue;
      waves.push({
        id: i,
        samples: clamp(Math.round(get(p + "samples", 128)), 2, 512),
        spectrum: !!get(p + "bspectrum", 0),
        dots: !!get(p + "busedots", 0),
        thick: !!get(p + "bdrawthick", 0),
        additive: !!get(p + "badditive", 0),
        scaling: clamp(get(p + "scaling", 1), 0, 100),
        base: env({
          r: get(p + "r", 1),
          g: get(p + "g", 1),
          b: get(p + "b", 1),
          a: get(p + "a", 1),
        }),
        init: script("wave_" + i + "_per_frame_init"),
        frame: script("wave_" + i + "_per_frame"),
        point: script("wave_" + i + "_per_point"),
      });
    }
    // Legacy callers render with Canvas 2D and need its original diagnostics.
    if (!butterchurn) {
      if ([...m].some(([k, v]) => /^per_pixel_\d+$/.test(k) && v.trim()))
        warnings.push("per_pixel mesh warp not rendered");
      if ([...m].some(([k, v]) => /^shapecode_\d+_enabled$/.test(k) && +v))
        warnings.push("custom shapes not rendered");
      if ([...m].some(([k, v]) => /^(warp|comp)_\d+$/.test(k) && v.trim()))
        warnings.push("shader code not executed");
      if (
        get("fvideoechoalpha", 0) ||
        get("bbrighten", 0) ||
        get("bdarken", 0) ||
        get("bsolarize", 0) ||
        get("binvert", 0)
      )
        warnings.push("video echo/postprocessing not rendered");
      return {
        base,
        waves,
        init: script("per_frame_init_"),
        frame: script("per_frame_"),
        warnings,
      };
    }
    // Numeric fields only. Neither external textures nor shader text enter WebGL.
    const extra = {};
    const aliases = {
      fgammaadj: "gammaadj",
      fvideoechozoom: "echo_zoom",
      fvideoechoalpha: "echo_alpha",
      nvideoechoorientation: "echo_orient",
      badditivewaves: "additivewave",
      bwavedots: "wave_dots",
      bwavethick: "wave_thick",
      fwavesmoothing: "wave_smoothing",
      fwaveparam: "wave_mystery",
      btexwrap: "wrap",
      bdarkencenter: "darken_center",
      bbrighten: "brighten",
      bdarken: "darken",
      bsolarize: "solarize",
      binvert: "invert",
      fwarpanimspeed: "warpanimspeed",
      fwarpscale: "warpscale",
      fzoomexponent: "zoomexp",
    };
    for (const [key, name] of Object.entries(aliases))
      if (m.has(key)) extra[name] = get(key, 0);
    for (const key of "ob_size ob_r ob_g ob_b ob_a ib_size ib_r ib_g ib_b ib_a mv_x mv_y mv_dx mv_dy mv_l mv_r mv_g mv_b mv_a".split(
      " ",
    )) {
      if (m.has(key)) extra[key] = get(key, 0);
    }
    const pixel = script("per_pixel_");
    if (pixel.reduce((n, entry) => n + entry[1].length, 0) > 160)
      warnings.push("per_pixel instruction budget exceeded");
    const shapes = [];
    for (let i = 0; i < 4; i++) {
      const prefix = "shapecode_" + i + "_";
      if (!get(prefix + "enabled", 0)) continue;
      if (get(prefix + "textured", 0)) {
        warnings.push("textured shapes not supported");
        continue;
      }
      const values = {
        enabled: 1,
        sides: clamp(Math.round(get(prefix + "sides", 4)), 3, 100),
      };
      for (const key of "additive thickoutline x y rad ang r g b a r2 g2 b2 a2 border_r border_g border_b border_a".split(
        " ",
      )) {
        if (m.has(prefix + key)) values[key] = get(prefix + key, 0);
      }
      shapes.push({
        id: i,
        values,
        init: script("shape_" + i + "_init"),
        frame: script("shape_" + i + "_per_frame"),
      });
    }
    if ([...m].some(([k, v]) => /^(warp|comp)_\d+$/.test(k) && v.trim()))
      warnings.push("shader code not executed");
    const bundledName = /^\/\/ KJ-Butterchurn-1 ([^\r\n]{1,256})\r?$/m.exec(
      text,
    )?.[1];
    return {
      bundledName,
      base,
      waves,
      extra,
      pixel,
      shapes,
      init: script("per_frame_init_"),
      frame: script("per_frame_"),
      warnings,
    };
  }
  const N = 128,
    silence = () => ({
      wave: Array(N).fill(0),
      spectrum: Array(N).fill(0),
      bass: 0,
      mid: 0,
      treb: 0,
    });
  function audioFrame(a) {
    if (
      !a ||
      !Array.isArray(a.wave) ||
      !Array.isArray(a.spectrum) ||
      a.wave.length !== N ||
      a.spectrum.length !== N
    )
      return silence();
    return {
      wave: a.wave.map((v) => clamp(safe(v), -1, 1)),
      spectrum: a.spectrum.map((v) => clamp(safe(v), 0, 1)),
      ...Object.fromEntries(
        ["bass", "mid", "treb"].map((k) => [k, clamp(safe(a[k]), 0, 4)]),
      ),
    };
  }
  function readAnalyser(a) {
    if (!a) return silence();
    const f = new Uint8Array(a.frequencyBinCount),
      w = new Float32Array(a.fftSize);
    a.getByteFrequencyData(f);
    a.getFloatTimeDomainData(w);
    const wave = Array.from(
        { length: N },
        (_, i) => w[Math.floor((i * w.length) / N)],
      ),
      spectrum = Array.from(
        { length: N },
        (_, i) =>
          f[Math.min(f.length - 1, Math.floor((i * f.length) / N))] / 255,
      );
    const hz = a.context.sampleRate / a.fftSize,
      band = (lo, hi) => {
        let sum = 0,
          count = 0;
        for (
          let i = Math.max(1, Math.floor(lo / hz));
          i < Math.min(f.length, Math.ceil(hi / hz));
          i++
        ) {
          sum += f[i] / 255;
          count++;
        }
        return count ? (sum / count) * 2 : 0;
      };
    return audioFrame({
      wave,
      spectrum,
      bass: band(30, 250),
      mid: band(250, 2500),
      treb: band(2500, 10000),
    });
  }
  function validate(l, ids) {
    const v = l.visualization;
    if (
      !v ||
      v.engine !== "milkdrop-subset-v1" ||
      !["source-over", "lighter"].includes(v.blend) ||
      !Array.isArray(v.events) ||
      v.events.length > 1024
    )
      throw Error("Invalid visualization");
    const asset = (x) =>
      x === null ||
      (ids.get(x)?.mime === "application/x-milkdrop" &&
        ids.get(x).size <= 262144);
    if (!asset(v.presetAsset)) throw Error("Invalid MilkDrop preset asset");
    const bounds = {
      zoom: [0.05, 10],
      aspect: [0.1, 10],
      offsetX: [-4096, 4096],
      offsetY: [-4096, 4096],
      grayscale: [0, 1],
      opacity: [0, 1],
      waveMode: [-1, 7],
    };
    const valid = (p, x) =>
      p === "preset"
        ? asset(x)
        : p === "tint"
          ? typeof x === "string" && /^#[a-f0-9]{6}$/i.test(x)
          : Object.hasOwn(bounds, p) &&
            typeof x === "number" &&
            Number.isFinite(x) &&
            x >= bounds[p][0] &&
            x <= bounds[p][1];
    for (const p of [...Object.keys(bounds), "tint"])
      if (!valid(p, v[p])) throw Error("Invalid visualization " + p);
    for (const [i, e] of v.events.entries())
      if (
        !e ||
        !valid(e.property, e.value) ||
        !Number.isFinite(e.t) ||
        e.t < 0 ||
        !Number.isFinite(e.duration) ||
        e.duration < 0 ||
        e.duration > 3600000 ||
        (i && e.t < v.events[i - 1].t)
      )
        throw Error("Invalid MilkDrop event");
  }
  function state(v, t) {
    const s = { ...v },
      ramps = new Map();
    function sample(p, at) {
      const r = ramps.get(p);
      if (!r) return s[p];
      const f = clamp((at - r.t) / r.duration, 0, 1);
      if (p === "tint") {
        const a = r.from,
          b = r.to;
        return (
          "#" +
          [1, 3, 5]
            .map((i) =>
              Math.round(
                parseInt(a.slice(i, i + 2), 16) * (1 - f) +
                  parseInt(b.slice(i, i + 2), 16) * f,
              )
                .toString(16)
                .padStart(2, "0"),
            )
            .join("")
        );
      }
      return r.from + (r.to - r.from) * f;
    }
    for (const e of v.events) {
      if (e.t > t) break;
      const p = e.property === "preset" ? "presetAsset" : e.property;
      if (e.duration && p !== "presetAsset" && p !== "waveMode") {
        ramps.set(p, {
          from: sample(p, e.t),
          to: e.value,
          t: e.t,
          duration: e.duration,
        });
      } else {
        ramps.delete(p);
        s[p] = e.value;
      }
    }
    for (const p of ramps.keys()) s[p] = sample(p, t);
    return s;
  }
  function runtime(p) {
    const g = run(p.init, env(p.base)),
      waves = p.waves.map((w) => run(w.init, env(w.base)));
    let last = null,
      frame = 0;
    return {
      step(t, a, count = 128) {
        const audio = audioFrame(a);
        if (last !== null && (t < last || t - last > 500)) {
          for (const k of Object.keys(g)) delete g[k];
          Object.assign(g, run(p.init, env(p.base)));
          for (let i = 0; i < waves.length; i++)
            waves[i] = run(p.waves[i].init, env(p.waves[i].base));
          frame = 0;
        }
        last = t;
        const common = {
          time: t / 1000,
          frame: frame++,
          fps: 30,
          bass: audio.bass,
          mid: audio.mid,
          treb: audio.treb,
          bass_att: audio.bass,
          mid_att: audio.mid,
          treb_att: audio.treb,
          pi: Math.PI,
        };
        Object.assign(g, p.base, common);
        run(p.frame, g);
        const points = p.waves.map((w, i) => {
          const aenv = waves[i];
          Object.assign(aenv, w.base, g);
          run(w.frame, aenv);
          const cost = w.point.reduce((sum, s) => sum + s[1].length, 0),
            n = Math.max(
              2,
              Math.min(w.samples, count, Math.floor(24000 / Math.max(1, cost))),
            ),
            samples = w.spectrum ? audio.spectrum : audio.wave;
          return {
            ...w,
            points: Array.from({ length: n }, (_, j) => {
              const sample = j / (n - 1),
                value = samples[Math.round(sample * (N - 1))] * w.scaling,
                e = env(aenv, {
                  sample,
                  value1: value,
                  value2: value,
                  x: sample,
                  y: 0.5 + value * 0.25,
                });
              run(w.point, e);
              return {
                x: clamp(e.x, -2, 3),
                y: clamp(e.y, -2, 3),
                r: clamp(e.r, 0, 1),
                g: clamp(e.g, 0, 1),
                b: clamp(e.b, 0, 1),
                a: clamp(e.a, 0, 1),
              };
            }),
          };
        });
        return { g: env(g), waves: points, audio };
      },
    };
  }
  return {
    compile,
    run,
    parsePreset,
    audioFrame,
    silence,
    readAnalyser,
    validate,
    state,
    runtime,
  };
})();
if (typeof module !== "undefined") module.exports = MilkDrop;

;
/* Offscreen feedback canvas: partial MilkDrop 1 renderer, intentionally no arbitrary shaders. */
const MilkDropRender = (() => {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function create(presets) {
    const slot = Symbol("milkdrop");
    const canvas = document.createElement("canvas"),
      previous = document.createElement("canvas");
    canvas.width = previous.width = 480;
    canvas.height = previous.height = 270;
    const ctx = canvas.getContext("2d"),
      old = previous.getContext("2d");
    let active = null,
      engine = null,
      last = null;
    function clear() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      old.clearRect(0, 0, canvas.width, canvas.height);
      last = null;
    }
    function render(s, t, a, playing) {
      const preset = presets.get(s.presetAsset);
      if (!preset) {
        active = null;
        engine = null;
        clear();
        return null;
      }
      const gpu =
        typeof songVisuals !== "undefined" &&
        songVisuals?.frame(
          slot,
          s.presetAsset + ":" + s.waveMode,
          () => butterPreset(preset, s.waveMode),
          t,
        );
      if (gpu) return gpu;
      if (
        active !== s.presetAsset ||
        (last !== null && (t < last || t - last > 500))
      ) {
        active = s.presetAsset;
        engine = MilkDrop.runtime(preset);
        clear();
      }
      if (
        last !== null &&
        ((!playing && Math.abs(t - last) < 1) ||
          (playing && t - last < 1000 / 30 - 1))
      )
        return canvas;
      last = t;
      const { g, waves, audio } = engine.step(t, a, 96),
        w = canvas.width,
        h = canvas.height;
      old.clearRect(0, 0, w, h);
      old.drawImage(canvas, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = clamp(g.decay, 0, 0.995);
      ctx.translate(
        w * clamp(g.cx, 0, 1) + w * clamp(g.dx, -1, 1),
        h * clamp(g.cy, 0, 1) + h * clamp(g.dy, -1, 1),
      );
      ctx.rotate(clamp(g.rot, -3, 3));
      ctx.scale(clamp(g.zoom * g.sx, 0.25, 4), clamp(g.zoom * g.sy, 0.25, 4));
      ctx.drawImage(previous, -w * clamp(g.cx, 0, 1), -h * clamp(g.cy, 0, 1));
      ctx.restore();
      const rgba = (p) =>
        `rgba(${Math.round(p.r * 255)},${Math.round(p.g * 255)},${Math.round(p.b * 255)},${p.a})`;
      for (const wave of waves) {
        ctx.save();
        ctx.globalCompositeOperation = wave.additive
          ? "lighter"
          : "source-over";
        ctx.lineWidth = wave.thick ? 2 : 1;
        let prev = null;
        for (const p of wave.points) {
          const x = p.x * w,
            y = (1 - p.y) * h;
          ctx.strokeStyle = ctx.fillStyle = rgba(p);
          if (wave.dots)
            ctx.fillRect(x, y, wave.thick ? 2 : 1, wave.thick ? 2 : 1);
          else if (prev) {
            ctx.beginPath();
            ctx.moveTo(prev[0], prev[1]);
            ctx.lineTo(x, y);
            ctx.stroke();
          }
          prev = [x, y];
        }
        ctx.restore();
      }
      if (g.wave_a > 0.005) {
        ctx.save();
        ctx.strokeStyle = rgba({
          r: clamp(g.wave_r, 0, 1),
          g: clamp(g.wave_g, 0, 1),
          b: clamp(g.wave_b, 0, 1),
          a: clamp(g.wave_a, 0, 1),
        });
        ctx.beginPath();
        const mode = s.waveMode >= 0 ? s.waveMode : g.wave_mode;
        for (let i = 0; i < audio.wave.length; i++) {
          const f = i / (audio.wave.length - 1),
            v = audio.wave[i] * clamp(g.wave_scale, 0, 3),
            angle = f * Math.PI * 2;
          const x =
              mode === 0
                ? w *
                  (clamp(g.wave_x, 0, 1) + Math.cos(angle) * (0.24 + v * 0.12))
                : w * f,
            y =
              mode === 0
                ? h *
                  (clamp(g.wave_y, 0, 1) + Math.sin(angle) * (0.24 + v * 0.12))
                : h * (clamp(g.wave_y, 0, 1) + v * 0.2);
          if (!i) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }
      return canvas;
    }
    const tinted = document.createElement("canvas");
    tinted.width = canvas.width;
    tinted.height = canvas.height;
    const tg = tinted.getContext("2d");
    function filtered(frame, s) {
      if (!s.grayscale && s.tint.toUpperCase() === "#FFFFFF") return frame;
      tg.clearRect(0, 0, tinted.width, tinted.height);
      tg.save();
      tg.filter = `grayscale(${s.grayscale})`;
      tg.drawImage(frame, 0, 0, tinted.width, tinted.height);
      tg.filter = "none";
      tg.globalCompositeOperation = "multiply";
      tg.fillStyle = s.tint;
      tg.fillRect(0, 0, tinted.width, tinted.height);
      tg.restore();
      return tinted;
    }
    return { render, filtered };
  }
  function draw(ctx, l, t, w, h, m, a, playing) {
    const s = MilkDrop.state(l.visualization, t),
      frame = m?.render(s, t, a, playing);
    if (!frame || s.opacity <= 0) return;
    ctx.save();
    try {
      ctx.globalCompositeOperation = s.blend;
      ctx.globalAlpha *= s.opacity;
      ctx.translate(s.offsetX, s.offsetY);
      ctx.beginPath();
      ctx.rect(-w / 2, -h / 2, w, h);
      ctx.clip();
      ctx.scale(s.zoom * s.aspect, s.zoom);
      ctx.drawImage(m.filtered(frame, s), -w / 2, -h / 2, w, h);
    } finally {
      ctx.restore();
    }
  }
  return { create, draw };
})();

;
;globalThis.PlayerPreview = (() => {
  let canvas, ctx, song, media = new Map(), seq = 0, signature = '', loading = false;
  let visualAudio = MilkDrop.silence(), lyricPreferences = LyricGuides.normalize({ breakMin: 0 });
  let report = () => {};
  const status = (message) => report(message);
function text(layer, t, decorateRow) {
  const l = TextEffects.style(layer, t),
    nominal = l.fontSize || 56;
  const fallback =
    /^(times new roman|times|georgia|cambria|palatino|garamond)$/i.test(
      l.fontFamily || "",
    )
      ? "serif"
      : "sans-serif";
  const font = (size) =>
    `${l.fontStyle || "normal"} ${l.fontWeight || "bold"} ${size}px ${l.fontAsset ? "kj-" + l.fontAsset + ", " + fallback : l.fontFamily ? '"' + l.fontFamily + '", ' + fallback : fallback}`;
  ctx.font = font(nominal);
  ctx.textBaseline = "middle";
  ctx.textAlign = "start";
  ctx.lineJoin = "round";
  ctx.lineWidth = l.frame === "none" ? 0 : (l.outlineWidth ?? 4);
  const imported = song.manifest.extensions?.source?.format === "KFN";
  const layout =
    imported &&
    ["scroll", "voice", "voicePair", "voicePairSeparated", "caption", "diagonal", "perspective",
      "fall", "perspectiveTravel"].includes(
      l.kfnLayout,
    )
      ? l.kfnLayout
      : null;
  const active = layout ? TextEffects.kfnRows(l, t) : Pagination.layout(l, t);
  if (!active.length) return false;
  let visible = false;
  const movingOffsets =
    !layout && l.trajectory && !l.pagination
      ? TextEffects.movingRowOffsets(active, l, t)
      : null;
  const prefs = LyricGuides.normalize(lyricPreferences),
    mode = LyricGuides.mode(prefs, l.highlightMode),
    showBall = prefs.guide === "ball" || prefs.guide === "both",
    showStart = prefs.guide === "start" || prefs.guide === "both";
  const countdown = showStart
    ? LyricGuides.nextRow(active, t, l.lookAhead)
    : null;
  let ballDrawn = false;
  const studioTravel = layout === "fall" || layout === "perspectiveTravel";
  // Studio stores the glyph aspect as height/width for the measured
  // travel presets; native KJ continues to use its horizontal multiplier.
  const aspect = studioTravel
      ? 1 / (l.aspectRatio ?? 1)
      : (l.aspectRatio ?? 1) *
        (!layout || layout === "voicePairSeparated" ? 1 :
          layout === "diagonal" ? 0.65 : layout === "scroll" ? 0.9 : 0.7),
    depth = TextEffects.project(l.depth ?? 0);
  ctx.translate(l.offsetX ?? 0, l.offsetY ?? 0);
  for (let n = 0; n < active.length; n++) {
    const { row: r, slot, slots, preview } = active[n];
    const decorateSyllable =
      !preview && l.particles == null && r.particles == null
        ? decorateRow?.(r)
        : null;
    ctx.font = font(nominal);
    const natural = r.segments.reduce(
      (a, p) => a + ctx.measureText(p.text).width,
      0,
    );
    const size =
      nominal *
      (imported && layout !== "perspectiveTravel"
        ? Timeline.fitRowScale(
            natural * aspect * depth,
            canvas.width,
            Timeline.state(l, t).x + (l.offsetX ?? 0),
            l.alignment,
            l.outlineWidth ?? 4,
          )
        : 1);
    ctx.font = font(size);
    const w = r.segments.reduce((a, p) => a + ctx.measureText(p.text).width, 0),
      appearance = layout
        ? active[n]
        : preview
          ? { opacity: 1, y: 0 }
          : Timeline.appearance(l, r, t),
      m =
        layout || preview
          ? { x: 0, y: 0, rotation: 0, scale: appearance.scale ?? 1 }
          : TextEffects.rowTransform(l.trajectory, r, t, l.lookAhead, l.hold);
    const rowX =
      (l.alignment === "left"
        ? -canvas.width * 0.42
        : l.alignment === "right"
          ? canvas.width * 0.42
          : 0) + (layout === "diagonal" ? appearance.x : 0);
    let x = l.alignment === "left" ? 0 : l.alignment === "right" ? -w : -w / 2;
    const rowStartX = x;
    const y = layout
      ? appearance.y
      : (movingOffsets ? movingOffsets[n] : slot - (slots - 1) / 2) *
          nominal *
          1.25 +
        (l.trajectory ? 0 : appearance.y);
    ctx.save();
    try {
      ctx.translate(rowX + m.x, y + m.y);
      ctx.rotate((m.rotation * Math.PI) / 180);
      ctx.scale(aspect * depth * m.scale, depth * m.scale);
      ctx.globalAlpha *= appearance.opacity;
      if (countdown === r)
        LyricGuides.drawStart(
          ctx,
          x,
          w,
          size,
          LyricGuides.starting(r, t, l.lookAhead),
        );
      for (const p of r.segments) {
        const width = ctx.measureText(p.text).width,
          ratio =
            mode === "none"
              ? 0
              : layout && mode === "wipe" && prefs.fill === "file"
                ? TextEffects.kfnHighlight(layout, p, r, t)
                : TextEffects.highlight(mode, p, t),
          a = Timeline.state(p, t),
          e = TextEffects.lyricTransform(l, r, p, t);
        // Escape zoom uses the stage centre as its projection origin.
        // Convert the screen-space displacement back into the row's local axes;
        // the guide below remains outside this syllable-only transformation.
        if ((l.activeEffect?.hideAfter && e.scale > 1) ||
            (layout === "perspectiveTravel" && e.scale !== 1)) {
          const theta = (m.rotation * Math.PI) / 180,
            layerPos = Timeline.state(layer, t),
            layerY = layerPos.y;
          const stageY =
            layerY +
            (l.offsetY ?? 0) +
            y +
            m.y +
            Math.sin(theta) * (x + a.x + width / 2) * aspect * depth * m.scale +
            Math.cos(theta) * a.y * depth * m.scale;
          const shift = (stageY - (canvas.height ?? 720) / 2) * (e.scale - 1);
          // Calibrated diagonal escape projects away from both axes of the
          // scene centre. Preserve the old Y-only projection for other profiles.
          const stageX =
            layerPos.x +
            (l.offsetX ?? 0) +
            rowX +
            m.x +
            Math.cos(theta) * (x + a.x + width / 2) * aspect * depth * m.scale -
            Math.sin(theta) * a.y * depth * m.scale;
          const shiftX =
            layout === "diagonal"
              ? (stageX - canvas.width / 2) * (e.scale - 1)
              : 0;
          e.x +=
            (Math.cos(theta) * shiftX + Math.sin(theta) * shift) /
            (aspect * depth * m.scale);
          e.y +=
            (-Math.sin(theta) * shiftX + Math.cos(theta) * shift) /
            (depth * m.scale);
        }
        ctx.save();
        try {
          ctx.translate(x + a.x + e.x + width / 2, a.y + e.y);
          ctx.rotate(((a.rotation + e.rotation) * Math.PI) / 180);
          ctx.scale(a.scaleX * e.scale, a.scaleY * e.scale);
          ctx.translate(-width / 2, 0);
          ctx.globalAlpha *= Math.max(
            0,
            Math.min(1, a.opacity * (e.opacity ?? 1)),
          );
          if (ctx.globalAlpha > 0 && p.text.trim()) visible = true;
          if (l.frame === "shadow" || l.frame === "glow") {
            ctx.shadowColor = l.outline || "#000";
            ctx.shadowBlur =
              l.frame === "glow"
                ? Math.max(4, size * 0.2)
                : Math.max(2, size * 0.06);
            ctx.shadowOffsetX = l.frame === "shadow" ? size * 0.06 : 0;
            ctx.shadowOffsetY = ctx.shadowOffsetX;
          }
          // KFN active-colour changes belong to syllables starting after the cue.
          // Sampling the current layer colour would retroactively recolour the rest
          // of an already highlighted line.
          const syllableHighlight =
            p.highlight || TextEffects.style(layer, p.start).highlight;
          const paintSyllable = () => {
            const direct = ["diagonal", "fall", "perspectiveTravel"].includes(layout) && ratio === 1;
            ctx.strokeStyle =
              (direct ? l.activeOutline : l.outline) || l.outline || "#000";
            if (
              ctx.lineWidth > 0 &&
              l.frame !== "none" &&
              l.frame !== "shadow" &&
              (l.frame !== "glow" || studioTravel)
            )
              ctx.strokeText(p.text, 0, 0);
            ctx.fillStyle = direct
              ? syllableHighlight || "#ffe25a"
              : p.fill || l.fill || "#fff";
            ctx.fillText(p.text, 0, 0);
            if (ratio > 0 && !direct) {
              ctx.save();
              try {
                ctx.beginPath();
                ctx.rect(
                  -ctx.lineWidth,
                  -size * 1.5,
                  width * ratio +
                    ctx.lineWidth +
                    (ratio === 1 ? ctx.lineWidth : 0),
                  size * 3,
                );
                ctx.clip();
                if (
                  l.activeOutline &&
                  ctx.lineWidth > 0 &&
                  l.frame !== "none" &&
                  l.frame !== "shadow" &&
                  (l.frame !== "glow" || studioTravel)
                ) {
                  ctx.strokeStyle = l.activeOutline;
                  ctx.strokeText(p.text, 0, 0);
                }
                ctx.fillStyle = syllableHighlight || "#ffe25a";
                ctx.fillText(p.text, 0, 0);
              } finally {
                ctx.restore();
              }
            }
          };
          const particles = p.particles ?? r.particles ?? l.particles;
          if (particles?.length)
            TextParticles.draw(
              ctx,
              particles,
              p,
              t,
              width,
              size,
              paintSyllable,
            );
          else {
            paintSyllable();
            if (particles == null) decorateSyllable?.(ctx, p, t, size);
          }
        } finally {
          ctx.restore();
        }
        x += width;
      }
      if (showBall && !ballDrawn) {
        const ball = LyricGuides.rowBall(
          r, t, size, (s) => ctx.measureText(s).width, prefs.ballHit,
        );
        if (ball) {
          const a = Timeline.state(ball.segment, t);
          LyricGuides.drawBall(ctx, {
            ...ball,
            style: prefs.ballStyle || "classic",
            time: t,
            x: rowStartX + a.x + ball.x,
            y: a.y + ball.y,
          });
          ballDrawn = true;
        }
      }
    } finally {
      ctx.restore();
    }
  }
  return visible;
}
function videoFrame(l, m, t, w, h, playing, rate) {
  if (!m || m.readyState < 1) return;
  const duration = m.duration;
  let target = Math.max(0, (t - (l.start || 0)) / 1000 + (l.sourceOffset || 0));
  if (Number.isFinite(duration) && duration > 0 && target >= duration) {
    if (l.loop) target %= duration;
    else {
      m.pause();
      if (!l.holdLastFrame) return;
      target = Math.max(0, duration - 0.04);
      playing = false;
    }
  }
  if (m.playbackRate !== rate) m.playbackRate = rate;
  if (!m.seeking && Math.abs(m.currentTime - target) > (playing ? 0.25 : 0.035))
    m.currentTime = target;
  if (playing && m.paused && !m._starting) {
    m._starting = true;
    m.play()
      .catch((e) => status("Wideo: " + e.message))
      .finally(() => (m._starting = false));
  } else if (!playing && !m.paused) m.pause();
  if (m.readyState < 2) return;
  if (l.fit === "contain" && m.videoWidth && m.videoHeight) {
    const ratio = Math.min(w / m.videoWidth, h / m.videoHeight);
    w = m.videoWidth * ratio;
    h = m.videoHeight * ratio;
  }
  if (l.mediaEffects)
    drawTinted(m, -w / 2, -h / 2, w, h, MediaEffects.state(l, t).tint);
  else ctx.drawImage(m, -w / 2, -h / 2, w, h);
}
// One reusable bounded scratch canvas. For static images reuse the last tinted frame.
let tintSurface = null,
  tintCache = null,
  blendSurface = null,
  tintErrors = new WeakSet();
function drawTinted(m, x, y, w, h, tint, target = ctx) {
  if (
    !tint ||
    tint.slice(0, 7).toUpperCase() === "#FFFFFF" ||
    tintErrors.has(m)
  ) {
    target.drawImage(m, x, y, w, h);
    return;
  }
  const ratio = Math.min(1, 1024 / Math.max(w, h)),
    sw = Math.max(1, Math.round(w * ratio)),
    sh = Math.max(1, Math.round(h * ratio));
  try {
    if (!tintSurface) tintSurface = document.createElement("canvas");
    const cacheable = !!m.naturalWidth;
    if (
      !cacheable ||
      !tintCache ||
      tintCache.m !== m ||
      tintCache.tint !== tint ||
      tintSurface.width !== sw ||
      tintSurface.height !== sh
    ) {
      tintSurface.width = sw;
      tintSurface.height = sh;
      const c = tintSurface.getContext("2d", { willReadFrequently: true });
      c.drawImage(m, 0, 0, sw, sh);
      const data = c.getImageData(0, 0, sw, sh);
      MediaEffects.tintPixels(data.data, tint);
      c.putImageData(data, 0, 0);
      tintCache = cacheable ? { m, tint } : null;
    }
    target.drawImage(tintSurface, x, y, w, h);
  } catch (e) {
    tintCache = null;
    tintErrors.add(m);
    status("Nie można zabarwić multimediów: " + e.message);
    target.drawImage(m, x, y, w, h);
  }
}
function drawMediaImages(l, t, w, h, profile) {
  ctx.beginPath();
  ctx.rect(-w / 2, -h / 2, w, h);
  ctx.clip();
  const draw = (f, target) => {
    const m = media.get("asset:" + f.asset);
    if (!m?.complete || !m.naturalWidth) return;
    const q =
        l.fit === "contain"
          ? Math.min(w / m.naturalWidth, h / m.naturalHeight)
          : 1,
      scale = f.scale ?? 1,
      iw = (l.fit === "contain" ? m.naturalWidth * q : w) * scale,
      ih = (l.fit === "contain" ? m.naturalHeight * q : h) * scale;
    target.save();
    target.globalAlpha *= f.opacity;
    drawTinted(
      m,
      -iw / 2 + f.x * w,
      -ih / 2 + f.y * h,
      iw,
      ih,
      profile.tint,
      target,
    );
    target.restore();
  };
  if (
    profile.frames.length === 2 &&
    profile.frames.every((f) => !f.x && !f.y)
  ) {
    // Crossfade weighted premultiplied images in isolation, then composite the layer once.
    const ratio = Math.min(1, 2048 / Math.max(w, h)),
      bw = Math.max(1, Math.round(w * ratio)),
      bh = Math.max(1, Math.round(h * ratio));
    if (!blendSurface) blendSurface = document.createElement("canvas");
    if (blendSurface.width !== bw) blendSurface.width = bw;
    if (blendSurface.height !== bh) blendSurface.height = bh;
    const c = blendSurface.getContext("2d");
    c.save();
    c.clearRect(0, 0, bw, bh);
    c.translate(bw / 2, bh / 2);
    c.scale(bw / w, bh / h);
    c.globalCompositeOperation = "lighter";
    for (const f of profile.frames) draw(f, c);
    c.restore();
    ctx.drawImage(blendSurface, -w / 2, -h / 2, w, h);
  } else for (const f of profile.frames) draw(f, ctx);
}
function render(t, playing, rate, decorateRow) {
  ctx.resetTransform?.();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  const s = song?.scene,
    visuals = typeof songVisuals === "undefined" ? null : songVisuals;
  ctx.fillStyle = visuals?.ignoresFileBackground?.()
    ? "#000000"
    : s?.background || "#10182c";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!s) {
    ctx.fillStyle = "#55dfc1";
    ctx.font = "bold 80px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("KaraJoy", canvas.width / 2, canvas.height / 2);
    ctx.textAlign = "start";
    return false;
  }
  if (visuals) {
    ctx.save();
    try {
      visuals.draw?.(ctx, t);
    } catch (error) {
      if (typeof StageDiagnostics !== "undefined")
        StageDiagnostics.error("background", error);
      if (typeof status === "function")
        status("Wizualizacja: " + error.message);
    } finally {
      ctx.restore();
    }
  }
  let visibleLyrics = false;
  for (const l of s.layers) {
    if (visuals?.hideLayer?.(l)) {
      if (l.type === "video") media.get(l.id)?.pause();
      continue;
    }
    if (t < (l.start ?? 0) || t > (l.end ?? Infinity)) {
      if (l.type === "video") media.get(l.id)?.pause();
      continue;
    }
    const p = Timeline.state(l, t);
    ctx.save();
    try {
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.scale(p.scaleX, p.scaleY);
      ctx.globalAlpha = Math.max(0, Math.min(1, p.opacity));
      const w = l.width || s.width,
        h = l.height || s.height,
        m = media.get(l.id),
        profile = l.mediaEffects ? MediaEffects.state(l, t) : null;
      if (profile) {
        ctx.globalCompositeOperation = profile.blend;
        ctx.translate(profile.offsetX, profile.offsetY);
      }
      if (l.type === "lyrics") {
        if (text(l, t, decorateRow)) visibleLyrics = true;
      } else if (l.type === "solid") {
        ctx.fillStyle = profile?.fill || l.fill || "#000";
        ctx.fillRect(-w / 2, -h / 2, w, h);
      } else if (l.type === "text") {
        ctx.font = `bold ${l.fontSize || 56}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = l.fill || "#fff";
        ctx.fillText(l.text || "", 0, 0);
      } else if (l.type === "image" && profile)
        drawMediaImages(l, t, w, h, profile);
      else if (l.type === "image" && m?.complete && m.naturalWidth) {
        const q =
            l.fit === "contain"
              ? Math.min(w / m.naturalWidth, h / m.naturalHeight)
              : 1,
          iw = l.fit === "contain" ? m.naturalWidth * q : w,
          ih = l.fit === "contain" ? m.naturalHeight * q : h;
        ctx.drawImage(m, -iw / 2, -ih / 2, iw, ih);
      } else if (l.type === "sprite" && m) {
        const a = Sprite.state(l, t),
          iw = m.naturalWidth || m.width,
          ih = m.naturalHeight || m.height;
        if (a.visible && iw && ih && (m.complete === undefined || m.complete)) {
          ctx.translate(a.x, a.y);
          ctx.rotate((a.rotation * Math.PI) / 180);
          ctx.scale(a.scaleX, a.scaleY);
          ctx.globalAlpha *= a.opacity;
          const sw = l.width ?? iw,
            sh = l.height ?? ih;
          ctx.drawImage(m, -sw / 2, -sh / 2, sw, sh);
        }
      } else if (l.type === "visualization")
        MilkDropRender.draw(ctx, l, t, w, h, m, visualAudio, playing);
      else if (l.type === "video") videoFrame(l, m, t, w, h, playing, rate);
      else if (l.type === "cdg" && m) {
        m.decoder.advance(t - (l.start || 0));
        m.canvas
          .getContext("2d")
          .putImageData(new ImageData(m.decoder.rgba(), 288, 192), 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(m.canvas, -w / 2, -h / 2, w, h);
      }
    } catch (error) {
      if (typeof StageDiagnostics !== "undefined")
        StageDiagnostics.error("layer:" + l.type, error);
      if (typeof status === "function")
        status("Renderowanie warstwy " + l.id + ": " + error.message);
    } finally {
      ctx.restore();
    }
  }
  return visibleLyrics;
}
// Hold the real stage renderer in a lexical binding; settings scripts
// must never be able to redirect the playback loop by declaring render().
const renderStage = render;

  function clearMedia() {
    globalThis.StudioPresetAdapter?.reset();
    for (const resource of media.values()) {
      if (!(resource instanceof HTMLVideoElement)) continue;
      resource.pause();
      resource.removeAttribute('src');
      resource.load();
    }
    media = new Map();
    tintCache = null;
  }

  async function prepare(project, urls, notify) {
    report = notify || (() => {});
    const layers = project.scene.layers;
    const next = JSON.stringify(layers.map((layer) => [
      layer.id, layer.type, layer.asset, layer.colorKey,
      layer.mediaEffects && MediaEffects.imageIds(layer),
      layer.visualization && [
        layer.visualization.presetAsset,
        ...(layer.visualization.events || []).filter((event) => event.property === 'preset').map((event) => event.value),
      ],
    ])) + JSON.stringify([...urls]);
    if (signature === next) return;
    signature = next;
    loading = true;
    const generation = ++seq;
    try {
      clearMedia();
      globalThis.StudioPresetAdapter?.load(project, status);
      for (const layer of layers) {
        if (generation !== seq) return;
        try {
          if (layer.type === 'image' && layer.mediaEffects) {
            for (const id of MediaEffects.imageIds(layer)) {
              if (media.has('asset:' + id)) continue;
              const image = new Image();
              image.src = urls.get(id);
              media.set('asset:' + id, image);
            }
          } else if (layer.type === 'image' || layer.type === 'sprite') {
            const image = new Image();
            if (layer.type === 'sprite' && layer.colorKey) image.onload = () => {
              if (generation !== seq) return;
              try {
                if (image.naturalWidth * image.naturalHeight > 16777216) throw Error('Sprite too large for color key');
                const surface = document.createElement('canvas');
                surface.width = image.naturalWidth;
                surface.height = image.naturalHeight;
                const c = surface.getContext('2d');
                c.drawImage(image, 0, 0);
                const pixels = c.getImageData(0, 0, surface.width, surface.height);
                Sprite.applyColorKey(pixels.data, layer.colorKey);
                c.putImageData(pixels, 0, 0);
                media.set(layer.id, surface);
              } catch (error) {
                status('Sprite: ' + error.message);
              }
            };
            image.src = urls.get(layer.asset);
            media.set(layer.id, image);
          } else if (layer.type === 'video') {
            const video = document.createElement('video');
            video.muted = video.defaultMuted = video.playsInline = true;
            video.preload = 'auto';
            video.addEventListener('error', () => {
              if (generation === seq) status('Nie można odtworzyć wideo: ' + (video.error?.message || layer.id));
            });
            video.src = urls.get(layer.asset);
            media.set(layer.id, video);
          } else if (layer.type === 'cdg') {
            const bytes = await fetch(urls.get(layer.asset)).then((response) => response.arrayBuffer());
            if (generation !== seq) return;
            const surface = document.createElement('canvas');
            surface.width = 288;
            surface.height = 192;
            media.set(layer.id, { decoder: new CDG(new Uint8Array(bytes)), canvas: surface });
          } else if (layer.type === 'visualization') {
            const presets = new Map();
            const presetIds = [layer.visualization.presetAsset,
              ...(layer.visualization.events || []).filter((event) => event.property === 'preset').map((event) => event.value)];
            for (const id of new Set(presetIds.filter(Boolean))) {
              try {
                const response = await fetch(urls.get(id));
                if (!response.ok) throw Error('MilkDrop preset unavailable');
                const bytes = await response.arrayBuffer();
                if (generation !== seq) return;
                if (bytes.byteLength > 262144) throw Error('MilkDrop preset too large');
                const parse = globalThis.StudioPresetAdapter?.parse || MilkDrop.parsePreset;
                presets.set(id, parse(new TextDecoder().decode(bytes)));
              } catch (error) {
                if (generation !== seq) return;
                status('MilkDrop: ' + error.message);
              }
            }
            media.set(layer.id, MilkDropRender.create(presets));
          }
        } catch (error) {
          if (generation === seq) status(error.message);
        }
      }
    } finally {
      if (generation === seq) loading = false;
    }
  }

  function draw(surface, project, time, playing, rate, analyser) {
    canvas = surface;
    ctx = surface.getContext('2d');
    song = project;
    if (surface.width !== project.scene.width) surface.width = project.scene.width;
    if (surface.height !== project.scene.height) surface.height = project.scene.height;
    visualAudio = analyser && playing ? MilkDrop.readAnalyser(analyser) : MilkDrop.silence();
    globalThis.StudioPresetAdapter?.capture(playing ? analyser : null);
    if (!loading) return renderStage(time, playing, rate);
  }

  function setLyricPreferences(preferences) {
    lyricPreferences = LyricGuides.normalize({ ...preferences, breakMin: 0 });
  }

  function reset() {
    seq++;
    signature = '';
    loading = false;
    clearMedia();
  }

  return { prepare, draw, reset, setLyricPreferences };
})();
