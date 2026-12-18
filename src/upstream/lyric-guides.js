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
