import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CommandResultError, Device } from '@mega-yfue/eufy-sdk';
import { createCommands } from '../src/commands.js';
import { createEventBridge } from '../src/events.js';
import { ARMING_MODES } from '../src/mapping.js';
import {
  connectFakeGladys,
  makeFakeDevice,
  makeFakeSleep,
  makeFakeTimer,
  makeRecordingLogger,
  silentLogger,
  statesOf,
} from './helpers.js';

const LOCK = { external_id: 'ext:eufy-test:eufy:L1' };
const LOCK_FEATURE = { external_id: 'ext:eufy-test:eufy:L1:lock' };
const HOMEBASE = { external_id: 'ext:eufy-test:eufy:H1' };
const ARMING_FEATURE = { external_id: 'ext:eufy-test:eufy:H1:arming' };

async function setup({
  timeoutMs,
  allowUnlock = true,
  allowDisarm = true,
  homebase = makeFakeDevice({ sn: 'H1', capabilities: ['arming', 'siren'] }),
} = {}) {
  const gladys = await connectFakeGladys({ created: ['L1', homebase.sn] });
  const lock = makeFakeDevice({ sn: 'L1', capabilities: ['lock'], values: { locked: false } });
  const registry = new Map([
    ['L1', lock],
    [homebase.sn, homebase],
  ]);
  const events = createEventBridge({
    gladys,
    registry,
    logger: silentLogger,
    scheduleTimer: makeFakeTimer(),
    sleep: makeFakeSleep(),
    onDevicesChanged: () => {},
  });
  const logger = makeRecordingLogger();
  const commands = createCommands({
    gladys,
    registry,
    events,
    logger,
    permissions: () => ({ allowUnlock, allowDisarm }),
    timeoutMs,
  });
  return { gladys, lock, homebase, commands, logger };
}

test('1 locks and 0 unlocks, and the value is published once confirmed', async () => {
  const { gladys, lock, commands } = await setup();
  await commands.setValue(LOCK, LOCK_FEATURE, 1);
  await commands.setValue(LOCK, LOCK_FEATURE, '0');
  assert.equal(lock.calls.lock, 1);
  assert.equal(lock.calls.unlock, 1);
  assert.deepEqual(statesOf(gladys, LOCK_FEATURE.external_id), [1, 0]);
});

test('a lock command that is not exactly 0 or 1 never unlocks', async () => {
  const { lock, commands } = await setup();
  for (const value of [null, '', false, 2, 'unlock', undefined]) {
    await assert.rejects(commands.setValue(LOCK, LOCK_FEATURE, value), /Invalid lock command/);
  }
  assert.equal(lock.calls.unlock, 0);
  assert.equal(lock.calls.lock, 0);
});

test('unlocking and disarming are refused unless the configuration allows them', async () => {
  const { gladys, lock, homebase, commands } = await setup({
    allowUnlock: false,
    allowDisarm: false,
  });
  await assert.rejects(commands.setValue(LOCK, LOCK_FEATURE, 0), /Allow unlocking/);
  await commands.setValue(LOCK, LOCK_FEATURE, 1);
  assert.equal(lock.calls.unlock, 0);
  assert.equal(lock.calls.lock, 1, 'locking stays allowed');

  for (const mode of ['off', 'disarmed']) {
    await assert.rejects(commands.setValue(HOMEBASE, ARMING_FEATURE, mode), /Allow disarming/);
  }
  await commands.setValue(HOMEBASE, ARMING_FEATURE, 'home');
  assert.deepEqual(homebase.calls.setMode, [1]);
  assert.deepEqual(statesOf(gladys, LOCK_FEATURE.external_id), [1]);
});

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('a command confirmed after the timeout fails, then publishes its value', async () => {
  const { gladys, lock, commands, logger } = await setup({ timeoutMs: 10 });
  let answer;
  lock.lock = () => ({ lock: () => new Promise((resolve) => (answer = resolve)) });
  await assert.rejects(
    commands.setValue(LOCK, LOCK_FEATURE, 1),
    /Locking L1: not confirmed by eufy within 10 ms/,
  );
  assert.deepEqual(statesOf(gladys, LOCK_FEATURE.external_id), []);

  answer();
  await flush();
  assert.deepEqual(statesOf(gladys, LOCK_FEATURE.external_id), [1]);
  assert.match(logger.lines.info.at(-1), /confirmed late/);
});

test('a command refused after the timeout is logged, and publishes nothing', async () => {
  const { gladys, homebase, commands, logger } = await setup({ timeoutMs: 10 });
  let refuse;
  homebase.arming = () => ({ setMode: () => new Promise((_, reject) => (refuse = reject)) });
  await assert.rejects(commands.setValue(HOMEBASE, ARMING_FEATURE, 'away'), /not confirmed/);

  refuse(new CommandResultError('H1', 1224, undefined, 30_000));
  await flush();
  assert.deepEqual(statesOf(gladys, ARMING_FEATURE.external_id), []);
  assert.deepEqual(logger.lines.warn, [
    'Guard mode of H1: the device did not answer, check its state in the eufy app',
  ]);
});

test('a command the device refuses fails with its code, and publishes nothing', async () => {
  const { gladys, lock, homebase, commands } = await setup();
  const refused = async () => {
    throw new CommandResultError('X', 1, -104, 30_000);
  };
  lock.lock = () => ({ unlock: refused });
  homebase.arming = () => ({ setMode: refused });
  await assert.rejects(commands.setValue(LOCK, LOCK_FEATURE, 0), {
    message: 'Unlocking L1: refused by the device (eufy code -104)',
  });
  await assert.rejects(commands.setValue(HOMEBASE, ARMING_FEATURE, 'home'), {
    message: 'Guard mode of H1: refused by the device (eufy code -104)',
  });
  assert.deepEqual(gladys.fake.states, []);
});

test('any other command failure keeps its text', async () => {
  const { lock, commands } = await setup();
  lock.lock = () => ({
    lock: async () => {
      throw new Error('station unreachable');
    },
  });
  await assert.rejects(commands.setValue(LOCK, LOCK_FEATURE, 1), {
    message: 'Locking L1 failed: station unreachable',
  });
});

test('the guard mode is set by its wire integer', async () => {
  const { gladys, homebase, commands } = await setup();
  await commands.setValue(HOMEBASE, ARMING_FEATURE, 'away');
  assert.deepEqual(homebase.calls.setMode, [0]);
  assert.deepEqual(statesOf(gladys, ARMING_FEATURE.external_id), ['away']);
});

test('eufy-sdk accepts every guard mode offered', async () => {
  // A real eufy-sdk device: only the transport is replaced, so nothing leaves.
  const model = 'T8030';
  const sn = `${model}N0000000000`;
  const sent = [];
  const homebase = Device.fromRecord(sn, { sn, model, params: { 1224: '1' } });
  homebase.bindActions(
    {
      channel: 0,
      codec: homebase.codec,
      model,
      serial: sn,
      paramIds: new Set([1224]),
      accountName: 'user',
    },
    { dispatch: async (command) => void sent.push(command.payload.mode_type) },
  );
  const { gladys, commands } = await setup({ homebase });
  const device = { external_id: `ext:eufy-test:eufy:${sn}` };
  const feature = { external_id: `${device.external_id}:arming` };
  for (const { value } of Object.values(ARMING_MODES)) {
    await commands.setValue(device, feature, value);
  }
  assert.deepEqual(sent, [0, 1, 2, 3, 4, 5, 6, 47, 63]);
  assert.deepEqual(
    statesOf(gladys, feature.external_id),
    Object.values(ARMING_MODES).map((mode) => mode.value),
  );
});

test('an unknown guard mode is refused', async () => {
  const { homebase, commands } = await setup();
  await assert.rejects(commands.setValue(HOMEBASE, ARMING_FEATURE, 'party'), /Unknown guard mode/);
  assert.deepEqual(homebase.calls.setMode, []);
});

test('read-only features and unknown devices are refused', async () => {
  const { commands } = await setup();
  await assert.rejects(
    commands.setValue(HOMEBASE, { external_id: 'ext:eufy-test:eufy:H1:siren' }, 1),
    /read-only/,
  );
  await assert.rejects(
    commands.setValue({ external_id: 'ext:eufy-test:eufy:NOPE' }, LOCK_FEATURE, 1),
    /Unknown eufy device/,
  );
});
