import assert from 'node:assert/strict';
import { ScratchTrialSession } from '../src/services/scratch-trial-session.ts';

function harness({ permission = async () => true, startCapture, pushAudio } = {}) {
  let events, state, stopped = 0, closed = 0;
  const acks = [], audio = [], updates = [];
  const engine = { modelVersion: 'owned9000',
    async start(options) { engine.events = options.onEvent; },
    async pushAudio(pcm) { audio.push([...pcm]); await pushAudio?.(); },
    async stop() { closed++; engine.events?.({ type: 'transcript', text: 'قل هو الله', final: true, modelVersion: 'owned9000' }); },
  };
  const trial = new ScratchTrialSession({ permission, expectedModelVersion: 'owned9000', createEngine: () => engine,
    startCapture: startCapture ?? (async () => ({ streamId: 1, sampleRate: 16000, channels: 1 })),
    stopCapture: async () => { stopped++; }, ack: async id => { acks.push(id); },
    subscribe: next => { events = next; return () => { events = null; }; },
    changed: next => { state = next; updates.push(next); },
  });
  const chunk = (frameOffset = 0, samples = [-1, 0, 1]) => events.pcm({ streamId: 1, sampleRate: 16000, channels: 1, frameOffset, samples });
  return { trial, engine, audio, acks, updates, chunk, get state() { return state; }, get events() { return events; }, get stopped() { return stopped; }, get closed() { return closed; } };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
{
  const h = harness(); await h.trial.start();
  assert.equal(h.state.phase, 'listening');
  h.chunk(); await settle();
  assert.deepEqual(h.audio, [[-32768, 0, 32767]]);
  assert.deepEqual(h.acks, [1]);
  await h.trial.stop();
  assert.equal(h.state.phase, 'idle'); assert.equal(h.state.final, true);
  assert.equal(h.state.text, 'قل هو الله'); assert.equal(h.events, null);
}
{
  let consumed; const h = harness({ pushAudio: () => new Promise(resolve => { consumed = resolve; }) });
  await h.trial.start(); h.chunk(); await settle();
  assert.deepEqual(h.acks, [], 'Native backpressure must wait for transport consumption');
  consumed(); await settle(); assert.deepEqual(h.acks, [1]); await h.trial.stop();
}
{
  const h = harness(); await h.trial.start(); h.chunk(100); await settle(); await h.trial.stop();
  assert.equal(h.state.phase, 'error'); assert.match(h.state.error, /audio gap/);
  assert.equal(h.audio.length, 0); assert.deepEqual(h.acks, [1], 'Rejected chunks must also be acknowledged');
}
{
  let grant; const h = harness({ permission: () => new Promise(resolve => { grant = resolve; }) });
  const starting = h.trial.start(); const stopping = h.trial.stop(); grant(true);
  await Promise.all([starting, stopping]); assert.equal(h.state.phase, 'idle'); assert.equal(h.events, undefined);
}
{
  let started; const h = harness({ startCapture: () => new Promise(resolve => { started = resolve; }) });
  const starting = h.trial.start(); await settle(); const stopping = h.trial.stop();
  started({ streamId: 1, sampleRate: 16000, channels: 1 }); await Promise.all([starting, stopping]);
  assert.ok(h.stopped >= 2, 'A late-starting microphone must be stopped again'); assert.equal(h.state.phase, 'idle');
}
{
  const h = harness(); h.engine.modelVersion = 'different-checkpoint'; await h.trial.start(); await settle();
  assert.equal(h.state.phase, 'error'); assert.match(h.state.error, /different model/); assert.equal(h.events, undefined);
}
{
  const h = harness(); await h.trial.start(); const old = h.events; await h.trial.stop(); await h.trial.start();
  old.pcm({ streamId: 1, sampleRate: 16000, channels: 1, frameOffset: 0, samples: [1] }); await settle();
  assert.equal(h.audio.length, 0, 'Stale capture must not enter a new test'); assert.deepEqual(h.acks, [1]);
  h.events.stopped(1); await settle(); assert.equal(h.state.phase, 'error'); assert.match(h.state.error, /interrupted/);
}
console.log('Scratch Android trial: PCM conversion, bounded acknowledgement, gaps, cancellation, late capture, model identity and stale events passed.');
