'use strict';
function createPebbleUsb(serial, onDisconnect = () => {}) {
  let session;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true});
  const maxReplyLength = 'PEBBLE QR DATA 5 '.length + 24 * 2 + 1 + 192 * 2;

  function contactBytes(label, payload) {
    if (!/^[ -~]{1,24}$/.test(label) || label !== label.trim()) {
      throw new Error('Use a label of 1–24 printable English characters without leading or trailing spaces.');
    }
    const bytes = encoder.encode(payload);
    if (!payload.trim() || bytes.length > 192 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(payload) ||
        decoder.decode(bytes) !== payload) {
      throw new Error('Enter up to 192 UTF-8 bytes of contact text. Tabs and line breaks are allowed.');
    }
    return [encoder.encode(label), bytes];
  }
  function toHex(bytes) {
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  }
  function decodeContact(raw) {
    if (raw === ':') return null;
    const fields = /^((?:[0-9a-f]{2}){1,24}):((?:[0-9a-f]{2}){1,192})$/i.exec(raw);
    if (!fields) throw new Error('Invalid contact reply from Pebble.');
    const [label, payload] = fields.slice(1).map(field =>
      decoder.decode(Uint8Array.from(field.match(/../g), pair => parseInt(pair, 16))));
    contactBytes(label, payload);
    return {label, payload};
  }
  function close(s) {
    if (!s) return;
    if (s.closing) return s.closing;
    s.ready = false;
    s.closing = Promise.resolve().then(async () => {
      s.pending?.reject(new Error('USB disconnected.'));
      try { await s.reader?.cancel(); } catch {}
      try { await s.readLoop; } catch {}
      try { await s.writer?.abort(); } catch {}
      try { s.reader?.releaseLock(); } catch {}
      try { s.writer?.releaseLock(); } catch {}
      try { await s.port.close(); } catch {}
      if (session === s) session = undefined;
      onDisconnect();
    });
    return s.closing;
  }
  async function read(s) {
    let line = '', discard = false;
    try {
      while (!s.closing) {
        const {value, done} = await s.reader.read();
        if (done) break;
        if (value.length) s.received = true;
        for (const byte of value) {
          if (byte === 10) {
            if (!discard && s.pending) {
              if (s.pending.matches(line)) s.pending.resolve(line);
              else if (line === 'PEBBLE ERR') s.pending.reject(new Error('Pebble rejected the request.'));
            }
            line = ''; discard = false;
          } else if (byte < 32 || byte > 126 || line.length >= maxReplyLength) discard = true;
          else if (!discard) line += String.fromCharCode(byte);
        }
      }
    } finally {
      if (!s.closing) {
        s.pending?.reject(new Error('Pebble was unplugged.'));
        queueMicrotask(() => close(s));
      }
    }
  }
  async function exchange(s, line, expected, timeout) {
    if (!s || s.closing || s.pending) throw new Error('USB connection unavailable or busy.');
    let timer;
    const reply = new Promise((resolve, reject) => {
      const matches = typeof expected === 'function' ? expected : value => value === expected;
      s.pending = {matches, resolve, reject};
      timer = setTimeout(() => reject(new DOMException('Pebble did not confirm the request in time.', 'TimeoutError')), timeout);
    });
    try {
      const [, response] = await Promise.all([s.writer.write(encoder.encode(line + '\n')), reply]);
      return response;
    } finally { clearTimeout(timer); s.pending = undefined; }
  }
  async function connect() {
    if (!serial || session) throw new Error('Use desktop Chrome or Edge with a USB data cable.');
    const port = await serial.requestPort({filters:[{usbVendorId:0x1a86}]});
    await port.open({baudRate:115200, flowControl:'none'});
    const s = {port, received:false};
    try {
      // Channel A uses DTR0 and RTS0 to drive RESET. Release both together.
      await port.setSignals({dataTerminalReady:false, requestToSend:false});
      s.reader = port.readable.getReader();
      s.writer = port.writable.getWriter();
      session = s;
      s.readLoop = read(s).catch(() => {});
      // Some bridge drivers reset the board on open. Probe the same open
      // port while it boots. Settings are never automatically retried.
      for (let attempt = 1; ; ++attempt) {
        try { await exchange(s, 'PEBBLE HELLO 1', 'PEBBLE READY 1', 1200); break; }
        catch (error) {
          if (error.name !== 'TimeoutError' || s.closing) throw error;
          if (attempt === 6) {
            throw new Error(s.received
              ? 'Serial data arrived without a Pebble reply. Select the CH342 download channel A. Channel B carries logs.'
              : 'The selected port stayed silent. Wait for Pebble Home, select the CH342 download channel A, and check that the USB firmware fix is installed.');
          }
        }
      }
      s.ready = true;
    } catch (error) { await close(s); throw error; }
  }
  async function withHandshake(operation) {
    const s = session;
    if (!s?.ready) throw new Error('Connect Pebble over USB first.');
    if (s.busy) throw new Error('Another USB request is in progress.');
    s.busy = true;
    try {
      try { await exchange(s, 'PEBBLE HELLO 1', 'PEBBLE READY 1', 3000); }
      catch (error) { await close(s); throw error; }
      return await operation(s);
    } finally { s.busy = false; }
  }
  async function send(commands, progress) {
    return withHandshake(async s => {
      try {
        for (let i = 0; i < commands.length; ++i) {
          const command = commands[i];
          await exchange(s, 'PEBBLE SET ' + command, 'PEBBLE OK ' + command, 4000);
          progress(i + 1, commands.length);
        }
      } catch (error) { await close(s); throw error; }
    });
  }
  function checkSlot(slot) {
    if (!Number.isInteger(slot) || slot < 1 || slot > 5) throw new Error('Choose slot 1–5.');
  }
  async function getContact(slot) {
    checkSlot(slot);
    return withHandshake(async s => {
      const prefix = 'PEBBLE QR DATA ' + slot + ' ';
      try {
        const line = await exchange(s, 'PEBBLE QR GET ' + slot, line => line.startsWith(prefix), 3500);
        return decodeContact(line.slice(prefix.length));
      } catch (error) {
        if (error.name === 'TimeoutError') {
          throw new Error('No Contact QR reply. Check that your Pebble firmware supports Contact QR.');
        }
        throw error;
      }
    });
  }
  async function putContact(slot, contact) {
    checkSlot(slot);
    const fields = contact === null ? ':' : contactBytes(contact.label, contact.payload).map(toHex).join(':');
    return withHandshake(async s => {
      await exchange(s, 'PEBBLE QR PUT ' + slot + ' ' + fields, 'PEBBLE QR SAVED ' + slot, 6000);
    });
  }
  return {connect, send, getContact, putContact, connected:() => Boolean(session?.ready), disconnect:() => close(session)};
}
if (typeof module !== 'undefined' && module.exports) module.exports = createPebbleUsb;
