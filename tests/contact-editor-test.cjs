'use strict';
const assert = require('node:assert/strict');
const createEditor = require('../web/contact-editor.js');

module.exports = async function checkContactEditor() {
  const elements = {};
  function field(id) {
    return elements[id] ??= {value:id === 'contact-slot' ? '1' : '', addEventListener(type, fn) { this[type] = fn; }};
  }
  const slot = field('contact-slot'), label = field('contact-label'), payload = field('contact-payload');
  const load = field('contact-load'), save = field('contact-save'), remove = field('contact-remove');
  const calls = [], status = field('contact-status');
  const existing = {label:'Email', payload:'mailto:me@example.com'};
  let accept = true, failure;
  const usb = {
    async getContact(index) { calls.push(['load',index]); return index === 1 ? existing : null; },
    async putContact(index, contact) {
      assert(slot.disabled && save.disabled);
      calls.push(['save',index,contact]);
      if (failure) throw failure;
    }
  };
  const editor = createEditor(usb, field, async fn => {
    editor.update(true, true);
    try { await fn(); } finally { editor.update(true, false); }
  }, () => accept);
  editor.update(true, false);
  assert(!load.disabled && save.disabled && remove.disabled && payload.disabled);
  assert.equal(calls.length, 0);
  await load.click();
  assert.equal(payload.value, existing.payload);
  assert(save.disabled && !remove.disabled);
  label.value = 'Draft'; label.input();
  assert(!save.disabled);
  accept = false;
  slot.value = '2'; slot.change();
  assert.equal(slot.value, '1');
  await remove.click();
  await load.click();
  assert.equal(calls.length, 1);
  failure = Error('Invalid label');
  await save.click();
  assert.equal(status.textContent, 'Invalid label');
  assert.equal(label.value, 'Draft');
  assert(!save.disabled);
  failure = new DOMException('Unconfirmed', 'TimeoutError');
  await save.click();
  assert.match(status.textContent, /unconfirmed/);
  assert(save.disabled && !load.disabled);
  accept = true;
  failure = undefined;
  slot.value = '5'; slot.change();
  assert(payload.disabled && save.disabled && remove.disabled);
  await load.click();
  assert(!payload.disabled && save.disabled && remove.disabled);
  label.value = 'Web'; label.input();
  payload.value = 'https://example.com/'; payload.input();
  await save.click();
  assert.deepEqual(calls.at(-1), ['save',5,{label:'Web',payload:'https://example.com/'}]);
  assert.match(status.textContent, /Saved to slot 5/);
  assert(save.disabled && !remove.disabled);
  await remove.click();
  assert.deepEqual(calls.at(-1), ['save',5,null]);
  assert.equal(payload.value, '');
  editor.update(false, false);
  assert(slot.disabled && load.disabled && label.disabled && save.disabled);
  console.log('PASS: contact editor selection, unsaved changes, device acknowledgments and disconnect');
};
