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
