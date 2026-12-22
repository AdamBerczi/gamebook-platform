'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '../..');
const context = vm.createContext({ window: {} });
const load = name => vm.runInContext(fs.readFileSync(path.join(root, name), 'utf8'), context, { filename: name });
load('d2r-art.js');
const original = context.window.D2R_ART;
load('d2r-realism.js');
const art = context.window.D2R_ART;
assert.equal(art.__basaltArt, true, 'Realistic artwork must be applied; the legacy HUD is not the intended theme.');
assert.equal(art.hot, original.hot, 'The art layer must retain the generator\'s hotspot geometry.');
for (const [view, svg] of [['d', art.desktop], ['m', art.mobile]]) {
  assert.match(svg, /class='d2-hud-svg br-art'/);
  assert.match(svg, /href='#br-icon-new'/, 'Save and exit requires a visible glyph on each layout.');
  assert.equal(art.hot.filter(h => h.view === view && h.id === 'new').length, 1);
  assert.equal(art.hot.filter(h => h.view === view && ['dev', 'attack', 'magic', 'save', 'quick'].includes(h.id)).length, 0);
  for (const id of ['hp', 'mp']) assert.ok(svg.includes(`id='d2-${id}-${view}-txt'`));
}
assert.match(art.defs, /id='br-icon-new'/);
console.log('Realistic HUD art contract passed on desktop and mobile.');
