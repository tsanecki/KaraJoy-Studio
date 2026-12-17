/* Native KJ effect authoring helpers. No runtime expressions. */
(function (root) {
  'use strict';

  const properties = ['x', 'y', 'scaleX', 'scaleY', 'rotation', 'opacity'];
  const easings = ['linear', 'step', 'ease-in', 'ease-out', 'ease-in-out'];
  const eventEasings = ['linear', 'smooth', 'falling', 'fallingBouncing', 'bend1', 'bend3', 'bend5', 'bounce1', 'bounce3', 'bounce5'];
  const copy = (value) => JSON.parse(JSON.stringify(value));

  function number(value, min = -Infinity, max = Infinity) {
    if (value === '' || value === null || !Number.isFinite(Number(value)) || Number(value) < min || Number(value) > max) {
      throw Error('Niepoprawna wartość liczbowa');
    }
    return Number(value);
  }

  function key(target, property, time, value, easing = 'linear', oldTime = time) {
    if (!properties.includes(property) || !easings.includes(easing)) throw Error('Nieobsługiwana animacja');
    time = number(time, 0);
    value = number(value);
    if (property === 'opacity') number(value, 0, 1);

    const list = target.animations ?? (target.animations = []);
    let animation = list.find((item) => item.property === property);
    if (!animation) {
      animation = { property, keys: [] };
      list.push(animation);
    }

    const old = animation.keys.find((item) => item.t === oldTime);
    if (animation.keys.some((item) => item.t === time && item !== old)) throw Error('Klatka już istnieje w tym czasie');
    animation.keys = animation.keys.filter((item) => item !== old);
    animation.keys.push({ ...old, t: time, value, easing });
    animation.keys.sort((a, b) => a.t - b.t);
  }

  function removeKey(target, property, time) {
    const animation = target.animations?.find((item) => item.property === property);
    if (!animation) return;
    animation.keys = animation.keys.filter((item) => item.t !== time);
    if (!animation.keys.length) target.animations = target.animations.filter((item) => item !== animation);
  }

  function evaluate(keys, time) {
    if (!keys.length) return 0;
    if (time <= keys[0].t) return keys[0].value;

    for (let index = 1; index < keys.length; index += 1) {
      const previous = keys[index - 1];
      const next = keys[index];
      if (time < next.t) {
        let fraction = (time - previous.t) / (next.t - previous.t);
        if (previous.easing === 'step') fraction = 0;
        else if (previous.easing === 'ease-in') fraction *= fraction;
        else if (previous.easing === 'ease-out') fraction = 1 - (1 - fraction) ** 2;
        else if (previous.easing === 'ease-in-out') fraction = fraction * fraction * (3 - 2 * fraction);
        return previous.value + (next.value - previous.value) * fraction;
      }
    }
    return keys.at(-1).value;
  }

  const textPresets = {
    neutral: [[0, 0, 0, 0, 0], [1, 0, 0, 0, 0]],
    bounce: [[0, 0, 0, 0, 0], [0.35, 0, -35, -18, 0], [0.7, 0, 6, 0, 0], [1, 0, 0, 0, 0]],
    slide: [[0, -180, 0, 0, 0], [0.5, 0, 0, 0, 0], [1, 0, 0, 0, 0]],
    spin: [[0, 0, 0, 0, -20], [0.5, 0, -15, 0, 20], [1, 0, 0, 0, 0]],
    zoom: [[0, 0, 0, 110, 0], [0.5, 0, 0, -30, 0], [1, 0, 0, 0, 0]],
  };

  const spritePresets = {
    neutral: [[0, 1, 1, 0, 0, 0], [1, 1, 1, 0, 0, 0]],
    pop: [[0, 0.1, 0.1, 0, 0, 0], [0.7, 1.15, 1.15, 0, 0, 0], [1, 1, 1, 0, 0, 0]],
    slide: [[0, 1, 1, 0, -200, 0], [1, 1, 1, 0, 0, 0]],
    spin: [[0, 0.5, 0.5, -360, 0, 0], [1, 1, 1, 0, 0, 0]],
    float: [[0, 1, 1, 0, 0, 0], [0.5, 1, 1, 0, 0, -45], [1, 1, 1, 0, 0, 0]],
  };

  function preset(kind, name, duration = 700) {
    const table = kind === 'text' ? textPresets : spritePresets;
    if (!Object.hasOwn(table, name)) throw Error('Nieznany preset');
    const curve = {
      duration: number(duration, kind === 'text' ? 1 : 0, kind === 'text' ? 60000 : 600000),
      points: copy(table[name]),
    };
    return kind === 'text' ? { ...curve, anchor: 0.5, repeat: 'once' } : curve;
  }

  function point(curve, index, phase, component, value, limit) {
    phase = number(phase, 0, 1);
    value = number(value, -limit, limit);
    if ((index === 0 && phase !== 0) || (index === curve.points.length - 1 && phase !== 1) || (index > 0 && phase <= curve.points[index - 1][0]) || (index < curve.points.length - 1 && phase >= curve.points[index + 1][0])) {
      throw Error('Fazy muszą rosnąć, od 0 do 1');
    }
    curve.points[index][0] = phase;
    curve.points[index][component] = value;
  }

  function insertPoint(curve, phase) {
    phase = number(phase, 0, 1);
    if (curve.points.length >= 1024 || curve.points.some((point) => point[0] === phase)) throw Error('Punkt już istnieje lub limit punktów');
    const index = curve.points.findIndex((point) => point[0] > phase);
    if (index <= 0) throw Error('Wybierz fazę między 0 i 1');

    const previous = curve.points[index - 1];
    const next = curve.points[index];
    const fraction = (phase - previous[0]) / (next[0] - previous[0]);
    curve.points.splice(index, 0, [phase, ...previous.slice(1).map((value, component) => value + (next[component + 1] - value) * fraction)]);
    return index;
  }

  function addEvent(profile, event) {
    if ((profile.events?.length || 0) >= 4096) throw Error('Limit zdarzeń');
    const item = { ...event, t: number(event.t, 0), duration: number(event.duration, 0, 3600000) };
    if (!eventEasings.includes(item.easing)) throw Error('Nieobsługiwane wygładzenie');
    (profile.events ?? (profile.events = [])).push(item);
    profile.events.sort((a, b) => a.t - b.t);
    return item;
  }

  function color(value) {
    if (!/^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(value)) throw Error('Kolor musi być w formacie #RRGGBB lub #RRGGBBAA');
    return value;
  }

  const api = { properties, easings, eventEasings, number, key, removeKey, evaluate, textPresets, spritePresets, preset, point, insertPoint, addEvent, color };
  if (typeof module !== 'undefined') module.exports = api;
  else root.StudioEffects = api;
})(globalThis);
