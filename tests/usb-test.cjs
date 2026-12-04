'use strict';
const assert = require('node:assert/strict');
const createClient = require('../web/usb.js');

module.exports = async function checkUsb() {
  let input, respond = true, closed = 0, released, qrReply;
  const writes = [];
  const port = {
    async open(options) {
      released = false;
      assert.deepEqual(options, {baudRate:115200, flowControl:'none'});
      this.readable = new ReadableStream({start(controller) { input = controller; }});
      this.writable = new WritableStream({write(bytes) {
        assert(released, 'Reset signals must be released before sending HELLO');
        const cmd = new TextDecoder().decode(bytes).trimEnd();
        writes.push(cmd);
        if (writes.length === 1) return; // Boot discarded the initial probe.
        const ack = cmd.startsWith('PEBBLE QR ') ? qrReply : cmd === 'PEBBLE HELLO 1' ? 'PEBBLE READY 1' :
          respond ? cmd.replace('PEBBLE SET ', 'PEBBLE OK ') : 'PEBBLE ERR';
        if (!ack) return;
        for (const part of [ack.slice(0,4), ack.slice(4)+'\n']) input.enqueue(new TextEncoder().encode(part));
      }});
    },
    async setSignals(signals) {
      assert.deepEqual(signals, {dataTerminalReady:false, requestToSend:false});
      released = true;
    },
    async close() { assert(!this.readable.locked && !this.writable.locked); closed++; }
  };
  const client = createClient({requestPort: async () => port});
  await client.connect();
  assert(client.connected());
  const progress = [];
  await client.send(['NMilo','C2'], n => progress.push(n));
  assert.deepEqual(progress,[1,2]);
  assert.deepEqual(writes, ['PEBBLE HELLO 1','PEBBLE HELLO 1','PEBBLE HELLO 1','PEBBLE SET NMilo','PEBBLE SET C2']);
  const contact = {label:'A'.repeat(24), payload:'返'.repeat(64)};
  const hex = text => Buffer.from(text).toString('hex');
  const data = hex(contact.label) + ':' + hex(contact.payload);
  qrReply = 'PEBBLE QR SAVED 5';
  const saving = client.putContact(5, contact);
  await assert.rejects(client.getContact(4), /progress/);
  await saving;
  assert.equal(writes.at(-1), 'PEBBLE QR PUT 5 ' + data);
  // A reply for a different slot and an oversized line must both be ignored.
  qrReply = 'PEBBLE QR DATA 2 :\n' + 'X'.repeat(600) + '\nPEBBLE QR DATA 5 ' + data.toUpperCase();
  assert.deepEqual(await client.getContact(5), contact);
  qrReply = 'PEBBLE QR DATA 1 :';
  assert.equal(await client.getContact(1), null);
  qrReply = 'PEBBLE QR SAVED 1';
  await client.putContact(1, null);
  assert.equal(writes.at(-1), 'PEBBLE QR PUT 1 :');
  const count = writes.length;
  await assert.rejects(client.getContact(0), /slot/);
  await assert.rejects(client.putContact(6, null), /slot/);
  for (const label of ['', ' name', 'x'.repeat(25), 'á', 'bad\n']) {
    await assert.rejects(client.putContact(1, {label, payload:'@x'}), /label/);
  }
  for (const payload of ['', ' \t\n', 'x'.repeat(193), 'x\x00', 'x\x1f', 'x\x7f', '\ud800']) {
    await assert.rejects(client.putContact(1, {label:'Name', payload}), /192/);
  }
  assert.equal(writes.length, count);
  for (const malformed of ['0:', ':61', '00:61', '61:00', '61:c0af', '61:zz']) {
    qrReply = 'PEBBLE QR DATA 1 ' + malformed;
    await assert.rejects(client.getContact(1));
  }
  qrReply = 'PEBBLE ERR';
  await assert.rejects(client.putContact(1, null), /rejected/);
  qrReply = ''; // Legacy firmware ignores QR GET.
  await assert.rejects(client.getContact(1), /firmware supports Contact QR/);
  await client.send(['C2'], () => {});
  respond = false;
  await assert.rejects(client.send(['E2'], () => {}), /rejected/);
  assert(!client.connected() && closed === 1);
  await client.connect();
  input.close();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert(!client.connected() && closed === 2);
  // A bridge that cannot release its control lines must close before probing.
  port.setSignals = async () => { throw new Error('Cannot set signals'); };
  const sent = writes.length;
  await assert.rejects(client.connect(), /Cannot set signals/);
  assert.equal(writes.length, sent);
  assert.equal(closed, 3);

  async function checkMissingReply(logBytes, expectedMessage) {
    let opened = 0, probes = 0, closed = false;
    const otherPort = {
      async open() {
        opened++;
        this.readable = new ReadableStream({start(controller) {
          if (logBytes) controller.enqueue(Uint8Array.of(255, 0, 10));
        }});
        this.writable = new WritableStream({write(bytes) {
          assert.equal(new TextDecoder().decode(bytes), 'PEBBLE HELLO 1\n');
          probes++;
        }});
      },
      async setSignals() {},
      async close() { closed = true; }
    };
    const other = createClient({requestPort:async () => otherPort});
    await assert.rejects(other.connect(), expectedMessage);
    assert.equal(opened, 1);
    assert.equal(probes, 6);
    assert(closed && !other.connected());
  }
  await Promise.all([checkMissingReply(true, /Serial data arrived/), checkMissingReply(false, /stayed silent/)]);
  console.log('PASS: USB reset lines, boot retry, fragmented replies, applied settings, rejection, unplug, port diagnostics and per-slot Contact QR transfers');
};
