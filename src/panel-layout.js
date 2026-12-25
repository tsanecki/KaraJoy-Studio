(() => {
  'use strict';
  const main = document.querySelector('main');
  const center = main.querySelector('.center');
  const stage = center.querySelector('.stagepanel');
  const timeline = center.querySelector('.timelinepanel');
  const lyrics = document.getElementById('lyricpanel');
  const effects = document.getElementById('effectpanel');
  const left = main.querySelector('.left');
  const right = main.querySelector('.right');
  const compact = 36;
  const gap = 8;
  const storageKey = 'kj-studio-panel-weights-v1';
  const weightsByMode = { lyrics: [1.3, 0.65, 1], effects: [0.8, 0.45, 1.7] };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    for (const mode of Object.keys(weightsByMode)) {
      const values = saved?.[mode];
      if (Array.isArray(values) && values.length === 3 &&
          values.every(value => Number.isFinite(value) && value > 0) &&
          Number.isFinite(values.reduce((sum, value) => sum + value, 0))) {
        weightsByMode[mode] = values;
      }
    }
  } catch { /* The workspace remains usable without local storage. */ }
  const activeMode = () => effects.hidden ? 'lyrics' : 'effects';
  function rememberWeights() {
    try { localStorage.setItem(storageKey, JSON.stringify(weightsByMode)); }
    catch { /* Keep the current layout in memory. */ }
  }
  let effectsMaximized = false;
  const collapsed = new Set();
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = 'panel-layout.css';
  document.head.append(stylesheet);
  main.classList.add('adjustable-layout');
  center.classList.add('adjustable-center');

  function toggle(panel, heading, side = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'panel-toggle';
    const update = () => {
      const closed = collapsed.has(panel);
      button.textContent = closed ? '+' : '−';
      const name = (heading.querySelector('h2') || heading).firstChild.textContent.trim();
      button.title = `${closed ? uiText('Rozwiń') : uiText('Zwiń')}: ${name}`;
      button.setAttribute('aria-label', button.title);
      button.setAttribute('aria-expanded', String(!closed));
      panel.classList.toggle('panel-collapsed', closed);
      if (side) main.classList.toggle(panel === left ? 'left-collapsed' : 'right-collapsed', closed);
    };
    button.addEventListener('click', () => {
      if (collapsed.has(panel)) collapsed.delete(panel);
      else collapsed.add(panel);
      update();
      layout();
    });
    // Do not let the editor's global shortcuts consume keyboard activation.
    button.addEventListener('keydown', e => e.stopPropagation());
    window.addEventListener('studio-language', update);
    heading.append(button);
    update();
  }

  function activePanels() {
    return [stage, timeline, effects.hidden ? lyrics : effects];
  }
  function minimum(panel) {
    if (collapsed.has(panel)) return compact;
    if (panel === stage) return Math.max(180, [...stage.children].filter(el => !el.matches('.stagewrap, audio') && !el.hidden).reduce((sum, el) => sum + el.offsetHeight, 0) + 64);
    if (panel === timeline) return Math.max(120, timeline.querySelector('.sectionhead').offsetHeight + 64);
    if (panel === effects) return 280;
    return Math.max(160, lyrics.querySelector('.sectionhead').offsetHeight + lyrics.querySelector('.syncbar').offsetHeight + 60);
  }
  function makeHandle(index) {
    const handle = document.createElement('div');
    handle.className = 'panel-splitter';
    handle.tabIndex = 0;
    handle.setAttribute('role', 'separator');
    handle.setAttribute('aria-orientation', 'horizontal');
    function translateHandle() {
      handle.setAttribute('aria-label', index === 1 ? uiText('Zmień wysokość podglądu i osi czasu') : uiText('Zmień wysokość dolnego panelu'));
      handle.title = uiText('Przeciągnij, aby zmienić wysokość');
    }
    translateHandle();
    window.addEventListener('studio-language', translateHandle);
    let drag = null;
    const pair = () => {
      const panels = activePanels();
      if (effectsMaximized || collapsed.has(panels[index])) return null;
      let upper = index - 1;
      while (upper >= 0 && collapsed.has(panels[upper])) upper--;
      return upper < 0 ? null : [upper, index];
    };
    function snapshot() {
      const indices = pair();
      if (!indices) return null;
      const panels = activePanels();
      return { mode: activeMode(), indices, sizes: panels.map(p => p.getBoundingClientRect().height), mins: panels.map(minimum) };
    }
    function move(state, delta) {
      if (state.mode !== activeMode() || effectsMaximized) return;
      const weights = weightsByMode[state.mode];
      const [a, b] = state.indices;
      const sizes = state.sizes.slice();
      delta = Math.max(state.mins[a] - sizes[a], Math.min(sizes[b] - state.mins[b], delta));
      sizes[a] += delta;
      sizes[b] -= delta;
      const panels = activePanels();
      // Preserve the other visible panel's height and remember collapsed weights.
      const extras = sizes.map((size, i) => Math.max(0, size - state.mins[i]));
      const total = extras.reduce((sum, value) => sum + value, 0);
      const visibleWeight = weights.reduce((sum, w, i) => sum + (collapsed.has(panels[i]) ? 0 : w), 0);
      if (total > 0) extras.forEach((value, i) => {
        if (!collapsed.has(panels[i])) weights[i] = Math.max(0.000001, value / total * visibleWeight);
      });
      layout();
    }
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0 || drag) return;
      const state = snapshot();
      if (!state) return;
      e.preventDefault();
      drag = { ...state, y: e.clientY, id: e.pointerId };
      handle.setPointerCapture(e.pointerId);
      handle.classList.add('dragging');
    });
    handle.addEventListener('pointermove', e => {
      if (drag && drag.id === e.pointerId) move(drag, e.clientY - drag.y);
    });
    const finish = e => {
      if (drag?.id !== e.pointerId) return;
      drag = null;
      handle.classList.remove('dragging');
      rememberWeights();
    };
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(event, finish);
    handle.addEventListener('keydown', e => {
      e.stopPropagation();
      if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const state = snapshot();
      if (state) {
        move(state, (e.key === 'ArrowUp' ? -1 : 1) * (e.shiftKey ? 40 : 10));
        rememberWeights();
      }
    });
    return { handle, pair };
  }

  const first = makeHandle(1);
  const second = makeHandle(2);
  stage.after(first.handle);
  timeline.after(second.handle);
  toggle(left, left.querySelector('h2'), true);
  toggle(right, right.querySelector('h2'), true);
  toggle(stage, stage.querySelector('.sectionhead'));
  toggle(timeline, timeline.querySelector('.sectionhead'));
  toggle(lyrics, lyrics.querySelector('.sectionhead'));

  const maximize = document.createElement('button');
  maximize.type = 'button';
  maximize.id = 'effectsMaximize';
  function updateMaximize() {
    const label = uiText(effectsMaximized ? 'Przywróć układ' : 'Maksymalizuj');
    if (maximize.textContent !== label) maximize.textContent = label;
    maximize.setAttribute('aria-pressed', String(effectsMaximized));
  }
  maximize.addEventListener('click', () => {
    effectsMaximized = !effectsMaximized;
    layout();
    center.scrollTop = 0;
  });
  maximize.addEventListener('keydown', e => e.stopPropagation());
  window.addEventListener('studio-language', updateMaximize);
  effects.querySelector('.sectionhead').append(maximize);

  function layout() {
    if (effects.hidden) effectsMaximized = false;
    center.classList.toggle('effects-maximized', effectsMaximized);
    updateMaximize();
    const weights = weightsByMode[activeMode()];
    const panels = activePanels();
    const mins = panels.map(minimum);
    const available = Math.max(0, center.clientHeight - 2 * gap);
    const extra = Math.max(0, available - mins.reduce((sum, value) => sum + value, 0));
    const total = weights.reduce((sum, w, i) => sum + (collapsed.has(panels[i]) ? 0 : w), 0);
    const sizes = mins.map((min, i) => min + (collapsed.has(panels[i]) ? 0 : extra * weights[i] / total));
    center.style.setProperty('--panel-rows', `${sizes[0]}px ${gap}px ${sizes[1]}px ${gap}px ${sizes[2]}px`);
    for (const item of [first, second]) {
      const enabled = !!item.pair();
      item.handle.classList.toggle('splitter-disabled', !enabled);
      item.handle.tabIndex = enabled ? 0 : -1;
      item.handle.setAttribute('aria-disabled', String(!enabled));
    }
  }
  const observer = new ResizeObserver(layout);
  for (const element of stage.querySelectorAll('.preview-effects, #previewwarning')) observer.observe(element);
  observer.observe(center);
  for (const element of [stage.querySelector('.sectionhead'), stage.querySelector('.transport'), timeline.querySelector('.sectionhead'), lyrics.querySelector('.sectionhead'), lyrics.querySelector('.syncbar')]) observer.observe(element);
  new MutationObserver(layout).observe(effects, { attributes: true, attributeFilter: ['hidden'] });
  window.addEventListener('studio-language', layout);
  stylesheet.addEventListener('load', layout);
  layout();
})();
