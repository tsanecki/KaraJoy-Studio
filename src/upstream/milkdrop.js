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
