'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {splitText, parseLrc} = require('../src/tools.js');
const split = line => splitText(line, 'syllables', true);

test('join only the first syllable, retaining spaces and original case', () => {
  assert.deepEqual(split('i razem'), ['i ra', 'zem']);
  assert.deepEqual(split('A w domu'), ['A w do', 'mu']);
  assert.deepEqual(split('ty i  muzyka'), ['ty ', 'i  mu', 'zy', 'ka']);
  assert.deepEqual(splitText('I love music', 'syllables-en', true), ['I love ', 'mu', 'sic']);
  assert.deepEqual(split('z\u00a0tobą'), ['z\u00a0to', 'bą']);
});

test('respect whole words, punctuation, line endings and manual boundaries', () => {
  for (const line of ['idea muzyka', 'i, razem', 'A! razem', 'ty i', 'i\nrazem', 'i |ra|zem']) {
    assert.deepEqual(split(line), splitText(line));
  }
  assert.deepEqual(split('a potem i'), ['a po', 'tem ', 'i']);
});

test('disabled, word mode and subtitle import keep their original segmentation', () => {
  assert.deepEqual(splitText('i razem', 'syllables', false), ['i ', 'ra', 'zem']);
  assert.deepEqual(splitText('i razem', 'words', true), ['i ', 'razem']);
  assert.deepEqual(parseLrc('[00:01.00]i razem')[0].segments.map(s => s.text), ['i ', 'ra', 'zem']);
});
