'use strict';
const assert = require('node:assert/strict');
const createClient = require('../web/usb.js');

module.exports = async function checkUsb() {
  let input, respond = true, closed = 0, released;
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
        const ack = cmd === 'PEBBLE HELLO 1' ? 'PEBBLE READY 1' :
          respond ? cmd.replace('PEBBLE SET ', 'PEBBLE OK ') : 'PEBBLE ERR';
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
  console.log('PASS: USB reset lines, boot retry, fragmented replies, applied settings, rejection, unplug and port diagnostics');
};
