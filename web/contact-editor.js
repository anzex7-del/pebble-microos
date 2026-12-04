'use strict';

function createContactEditor(usb, byId, runExclusive, confirmDiscard) {
  const slot = byId('contact-slot'), label = byId('contact-label'), payload = byId('contact-payload');
  const load = byId('contact-load'), save = byId('contact-save'), remove = byId('contact-remove');
  const status = byId('contact-status'), size = byId('contact-size');
  const encoder = new TextEncoder();
  let selected = Number(slot.value), loaded = false, saved = null, displayedPayload = '';
  let connected = false, busy = false;

  function showContact(contact) {
    saved = contact;
    label.value = contact?.label ?? '';
    payload.value = contact?.payload ?? '';
    // A textarea displays CRLF as LF. Preserve the original bytes if only the label changes.
    displayedPayload = payload.value;
  }
  function draft() {
    const text = saved && payload.value === displayedPayload ? saved.payload : payload.value;
    return {label:label.value, payload:text};
  }
  function changed() {
    return label.value !== (saved?.label ?? '') || payload.value !== displayedPayload;
  }
  function refresh() {
    const locked = !connected || busy;
    slot.disabled = load.disabled = locked;
    label.disabled = payload.disabled = locked || !loaded;
    save.disabled = label.disabled || !changed();
    remove.disabled = label.disabled || !saved;
    size.textContent = encoder.encode(draft().payload).length + ' / 192 UTF-8 bytes';
  }
  function reset() {
    loaded = false;
    showContact(null);
    status.textContent = connected ? 'Choose Load slot to read from Pebble.' : 'Connect via USB to load a slot.';
  }
  function update(isConnected, isBusy) {
    busy = isBusy;
    if (connected !== isConnected) {
      connected = isConnected;
      reset();
    }
    refresh();
  }
  function discardChanges() {
    return !changed() || confirmDiscard('Discard unsaved edits to slot ' + selected + '?');
  }
  function action(button, fn) {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      return runExclusive(async () => {
        try { await fn(); }
        catch (error) { status.textContent = error.message; }
      });
    });
  }
  slot.addEventListener('change', () => {
    if (slot.disabled || !discardChanges()) {
      slot.value = String(selected);
      return;
    }
    selected = Number(slot.value);
    reset();
    refresh();
  });
  label.addEventListener('input', refresh);
  payload.addEventListener('input', refresh);
  action(load, async () => {
    if (!discardChanges()) return;
    status.textContent = 'Reading slot ' + selected + '…';
    const contact = await usb.getContact(selected);
    showContact(contact);
    loaded = true;
    status.textContent = contact ? 'Loaded slot ' + selected + '.' : 'Slot ' + selected + ' is empty.';
  });
  async function write(contact) {
    status.textContent = 'Saving slot ' + selected + '…';
    try { await usb.putContact(selected, contact); }
    catch (error) {
      if (error.name !== 'TimeoutError') throw error;
      loaded = false;
      throw new Error('Save unconfirmed. Load this slot again to check what reached Pebble.');
    }
    showContact(contact);
    status.textContent = contact ? 'Saved to slot ' + selected + ' on Pebble.' : 'Removed from slot ' + selected + '.';
  }
  action(save, () => write(draft()));
  action(remove, async () => {
    if (confirmDiscard('Remove “' + saved.label + '” from slot ' + selected + ' on Pebble?')) await write(null);
  });
  refresh();
  return {update};
}

if (typeof module !== 'undefined' && module.exports) module.exports = createContactEditor;
