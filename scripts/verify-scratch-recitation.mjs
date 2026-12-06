import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { ScratchRecitationEngine } from '../src/services/scratch-recitation-engine.ts';

function harness(enabled = true) {
  const sent = [], events = [];
  const socket = { onopen: null, onmessage: null, onerror: null, onclose: null, closed: false,
    send(raw) { sent.push(JSON.parse(raw)); }, close() { this.closed = true; } };
  const engine = new ScratchRecitationEngine({ enabled, url: 'ws://127.0.0.1:8766/v2/recitation', createSocket: () => socket });
  const start = () => engine.start({ startVerse: '1:1', sampleRate: 16000, onEvent: event => events.push(event) });
  const reply = body => socket.onmessage?.({ data: JSON.stringify({ sessionId: sent[0]?.sessionId, ...body }) });
  const ready = async () => { const result = start(); socket.onopen(); reply({ type: 'ready', protocol: 2, modelVersion: 'test-project', correctionAvailable: false }); await result; };
  return { engine, socket, sent, events, start, reply, ready };
}

{
  const h = harness(false);
  await assert.rejects(h.start(), /disabled/);
  assert.equal(h.sent.length, 0);
}
{
  const h = harness(); await h.ready();
  assert.equal(h.sent[0].startVerse, undefined, 'Expected passage must not prompt acoustic decoding');
  const pcm = new Int16Array([1, -2, 300]);
  const sent = h.engine.pushAudio(pcm); pcm[0] = 99;
  assert.deepEqual([...Buffer.from(h.sent[1].pcm, 'base64')], [1, 0, 254, 255, 44, 1]);
  h.reply({ type: 'ack', sequence: 0 }); await sent;
  const stopping = h.engine.stop();
  assert.equal(h.sent.at(-1).sampleOffset, 3);
  h.reply({ type: 'transcript', modelVersion: 'test-project', revision: 1, text: 'قل الله', final: true, startMs: 0, endMs: 1, confidence: null });
  assert.equal(h.events[0].confidence, null);
  h.reply({ type: 'ack', sequence: 1 });
  h.reply({ type: 'stopped' }); await stopping;
  assert.equal(h.socket.closed, true);
}
{
  const h = harness(); await h.ready();
  const first = h.engine.pushAudio(new Int16Array(1600));
  const second = h.engine.pushAudio(new Int16Array(1600));
  assert.equal(h.sent.length, 2, 'Only one audio packet may await acknowledgment');
  h.reply({ type: 'ack', sequence: 0 }); await first;
  assert.equal(h.sent.length, 3);
  assert.equal(h.sent[2].sampleOffset, 1600);
  h.reply({ type: 'ack', sequence: 99 });
  await assert.rejects(second, /out of sequence/);
  assert.equal(h.socket.closed, true);
}
{
  const h = harness(); const start = h.start();
  const oldMessage = h.socket.onmessage;
  await h.engine.stop(); await assert.rejects(start, /cancelled/);
  oldMessage({ data: JSON.stringify({ type: 'ready', sessionId: 'stale', protocol: 2 }) });
  assert.equal(h.engine.modelVersion, 'unavailable');
}
{
  const h = harness(); await h.ready();
  const first = h.engine.pushAudio(new Int16Array(16000));
  const second = h.engine.pushAudio(new Int16Array(16000));
  const overflow = h.engine.pushAudio(new Int16Array(1));
  await Promise.all([assert.rejects(first, /bounded/), assert.rejects(second, /bounded/), assert.rejects(overflow, /bounded/)]);
  assert.equal(h.socket.closed, true);
}
console.log('Scratch streaming adapter: opt-in, PCM, backpressure, stop flushing, ordering and stale events passed.');
