'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {runInNewContext} = require('node:vm');
const {resolve} = require('../src/i18n.js');

test('system locale, regional variants and fallback', () => {
  for (const locale of ['pl', 'pl-PL', 'PL_pl.UTF-8']) assert.equal(resolve('system', locale), 'pl');
  for (const locale of ['en-US', 'de-DE', 'plx', '', undefined]) assert.equal(resolve('system', locale), 'en');
  assert.equal(resolve('invalid', 'pl-PL'), 'pl');
  assert.equal(resolve('en', 'pl-PL'), 'en');
  assert.equal(resolve('pl', 'en-GB'), 'pl');
});

test('settings update the original UI and remember the preference', () => {
  const storage = new Map();
  function start() {
    const select = {value:'system'};
    const nodes = [{data:' Zapisz '}];
    const dialog=Object.assign(new EventTarget(),{open:false,showModal(){this.open=true;}});
    const elements = {'ui-language':select, 'settings-dialog':dialog};
    const document = {
      documentElement:{},
      getElementById:id => elements[id],
      querySelectorAll:() => [],
      createTreeWalker() {
        let i = 0;
        return { nextNode() { return this.currentNode = nodes[i++]; } };
      }
    };
    const window = Object.assign(new EventTarget(), {studio:{systemLocale:'pl-PL'}});
    const localStorage = {getItem:key => storage.get(key), setItem:(key, value) => storage.set(key, value)};
    const script = readFileSync(require.resolve('../src/i18n.js'), 'utf8');
    const api = runInNewContext(script + '\nStudioI18n', {
      window, document, localStorage, Event, NodeFilter:{SHOW_TEXT:4}
    });
    return {nodes, select, document, api, dialog};
  }
  const {nodes, select, document, api, dialog} = start();
  api.openSettings();
  assert.equal(dialog.open,true);
  assert.equal(document.documentElement.lang, 'pl');
  nodes.push({data:'Zapisz'}); // A lyric inserted after startup.
  select.value = 'en';
  select.onchange();
  assert.equal(document.documentElement.lang, 'en');
  assert.equal(nodes[0].data, ' Save ');
  assert.equal(nodes[1].data, 'Zapisz');
  assert.equal(api.label('opacity'), 'Opacity');
  assert.equal(api.message("Error invoking remote method 'studio:open': Error: Brak projektu"), 'No project');
  assert.equal(start().select.value, 'en');
  select.value = 'system';
  select.onchange();
  assert.equal(nodes[0].data, ' Zapisz ');
  assert.equal(start().document.documentElement.lang, 'pl');
});
