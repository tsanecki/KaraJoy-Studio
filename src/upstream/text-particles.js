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
