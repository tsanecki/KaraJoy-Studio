'use strict';

const {resolve} = require('./i18n.js');

const commands = [
  'new', 'open', 'save', 'saveas', 'exportvideo',
  'undo', 'redo', 'aiToggle', 'effectsToggle', 'recover', 'validate', 'settings'
];

function buildTemplate(language, state, dispatch, platform = process.platform) {
  const t = (pl, en) => language === 'en' ? en : pl;
  const command = (id, pl, en, accelerator) => ({
    id, label: t(pl, en),
    ...(accelerator ? {
      accelerator,
      // Keep the existing renderer keyboard handling on Windows/Linux
      // (especially undo in focused text fields). macOS handles menu
      // accelerators natively; the preload routes those to the same actions.
      ...(platform === 'darwin' ? {} : {registerAccelerator: false})
    } : {}),
    enabled: state.ready && !state.blocked &&
      (id !== 'undo' || state.undo) && (id !== 'redo' || state.redo),
    ...(id === 'effectsToggle' ? {type: 'checkbox', checked: state.effects} : {}),
    click: item => {
      // The renderer owns the actual effects-panel state.
      if (id === 'effectsToggle') item.checked = state.effects;
      dispatch(id);
    }
  });
  const separator = {type:'separator'};
  const quit = {label:t('Zakończ', 'Quit'), role:'quit'};
  const mac = platform === 'darwin';
  return [
    ...(mac ? [{
      label: 'KaraJoy Studio',
      submenu: [
        {label:t('O programie', 'About KaraJoy Studio'), role:'about'},
        separator,
        {label:t('Ukryj KaraJoy Studio', 'Hide KaraJoy Studio'), role:'hide'},
        {label:t('Ukryj pozostałe', 'Hide Others'), role:'hideOthers'},
        {label:t('Pokaż wszystkie', 'Show All'), role:'unhide'},
        separator, quit
      ]
    }] : []),
    {
      label: t('Plik', 'File'),
      submenu: [
        command('new', 'Nowy', 'New', 'CmdOrCtrl+N'),
        command('open', 'Otwórz .kj…', 'Open .kj…', 'CmdOrCtrl+O'),
        separator,
        command('save', 'Zapisz', 'Save', 'CmdOrCtrl+S'),
        command('saveas', 'Zapisz jako…', 'Save as…', 'CmdOrCtrl+Shift+S'),
        separator,
        command('exportvideo', 'Eksport wideo…', 'Export video…'),
        ...(!mac ? [separator, quit] : [])
      ]
    },
    {
      label: t('Edycja', 'Edit'),
      submenu: [
        command('undo', 'Cofnij', 'Undo', 'CmdOrCtrl+Z'),
        command('redo', 'Ponów', 'Redo', 'CmdOrCtrl+Shift+Z'),
        separator,
        {label:t('Wytnij', 'Cut'), role:'cut'},
        {label:t('Kopiuj', 'Copy'), role:'copy'},
        {label:t('Wklej', 'Paste'), role:'paste'},
        {label:t('Zaznacz wszystko', 'Select All'), role:'selectAll'}
      ]
    },
    {
      label: t('Narzędzia', 'Tools'),
      submenu: [
        command('aiToggle', 'Asystent AI', 'AI Assistant'),
        command('effectsToggle', 'Efekty', 'Effects'),
        separator,
        command('recover', 'Odzyskaj', 'Recover'),
        command('validate', 'Sprawdź KJ', 'Validate KJ'),
        separator,
        command('settings', 'Ustawienia…', 'Settings…')
      ]
    }
  ];
}

function install({app, Menu, ipcMain, win, trusted}) {
  let language = resolve('system', app.getSystemLocale());
  // Stable object referenced by the click handlers, updated from renderer state.
  const state = {ready:false, blocked:false, undo:false, redo:false, effects:false};
  let menu;
  function dispatch(id) {
    if (!commands.includes(id) || !state.ready || state.blocked ||
        win.isDestroyed() || win.webContents.isDestroyed() ||
        !menu.getMenuItemById(id)?.enabled) return;
    win.webContents.send('studio:menu-command', id);
  }
  function rebuild() {
    menu = Menu.buildFromTemplate(buildTemplate(language, state, dispatch));
    Menu.setApplicationMenu(menu);
  }
  function update() {
    for (const id of commands) {
      const item = menu.getMenuItemById(id);
      item.enabled = state.ready && !state.blocked &&
        (id !== 'undo' || state.undo) && (id !== 'redo' || state.redo);
      if (id === 'effectsToggle') item.checked = state.effects;
    }
  }
  function receive(event, data) {
    try { trusted(event, win); } catch { return; }
    if (!data || !['pl','en'].includes(data.language) ||
        !['undo','redo','effects','blocked'].every(k => typeof data[k] === 'boolean')) return;
    Object.assign(state, {
      ready:true, undo:data.undo, redo:data.redo,
      effects:data.effects, blocked:data.blocked
    });
    if (language !== data.language) {
      language = data.language;
      rebuild();
    } else update();
  }
  rebuild();
  if(process.platform!=='darwin'){
    win.setAutoHideMenuBar(false);
    win.setMenuBarVisibility(true);
  }
  ipcMain.on('studio:menu-state', receive);
  win.once('closed', () => ipcMain.removeListener('studio:menu-state', receive));
}

module.exports = {buildTemplate, install};
