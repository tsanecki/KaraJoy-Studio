(() => {
  const hex = value => /^#[\da-f]{6}$/i.test(value) ? value : /^#[\da-f]{3}$/i.test(value) ? '#' + [...value.slice(1)].map(c => c + c).join('') : '#ffffff';
  function enhance(input) {
    if (input.dataset.colorPicker || !['text', ''].includes(input.type)) return;
    const label = input.closest('label');
    if (!/^#[\da-f]{3,8}$/i.test(input.value) && input.id !== 'background' && !/kolor|color|barwa|tint/i.test(label?.textContent || '')) return;
    input.dataset.colorPicker = 'true';
    const wrapper = document.createElement('span');
    wrapper.className = 'hex-color-control';
    input.before(wrapper);
    wrapper.append(input);
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.className = 'hex-color-picker';
    const title = globalThis.KJI18n?.t?.('Wybierz kolor') || 'Wybierz kolor';
    picker.title = title;
    picker.setAttribute('aria-label', title);
    picker.value = hex(input.value);
    input.addEventListener('input', () => { picker.value = hex(input.value); });
    picker.addEventListener('change', () => {
      input.value = picker.value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    wrapper.append(picker);
  }
  const scan = () => document.querySelectorAll('input:not([data-color-picker])').forEach(enhance);
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  scan();
})();
