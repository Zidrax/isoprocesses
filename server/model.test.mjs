import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, ValidationError } from './model.mjs';

const base = { gas: 'nitrogen', initial: { temperature: 300, volume: 24, moles: 1 } };
const scenarios = [
  ['isothermal', 30],
  ['isobaric', 400],
  ['isochoric', 400],
  ['adiabatic', 30],
];

function close(actual, expected, tolerance = 1e-8) {
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} should be near ${expected}`);
}

for (const [process, target] of scenarios) {
  test(`${process}: first law and defining invariant across path`, () => {
    const result = simulate({ ...base, process, target });
    assert.equal(result.states.length, 61);
    close(result.initial.internalEnergy, 0);
    close(result.initial.work, 0);
    close(result.initial.heat, 0);
    for (const state of result.states) {
      assert.ok(state.pressure > 0);
      assert.ok(state.rmsSpeed > 0);
      close(state.heat, state.internalEnergy + state.work, 1e-6);
      if (process === 'isothermal') close(state.temperature, 300);
      if (process === 'isobaric') close(state.pressure, result.initial.pressure, 1e-7);
      if (process === 'isochoric') { close(state.volume, 24); close(state.work, 0); }
      if (process === 'adiabatic') close(state.heat, 0);
    }
    close(process === 'isobaric' || process === 'isochoric' ? result.final.temperature : result.final.volume, target);
  });
}

test('real gas differs from ideal gas at high density', () => {
  const result = simulate({ process: 'isothermal', gas: 'carbon_dioxide', initial: { temperature: 400, volume: 2, moles: 1 }, target: 3 });
  assert.ok(Math.abs(result.initial.pressure - result.initial.idealPressure) > 10);
});

test('rejects invalid and unstable states', () => {
  assert.throws(() => simulate({ ...base, process: 'isothermal', target: -1 }), ValidationError);
  assert.throws(() => simulate({ ...base, process: 'isothermal', target: 30, gas: 'unknown' }), ValidationError);
  assert.throws(() => simulate({ process: 'isothermal', gas: 'carbon_dioxide', initial: { temperature: 150, volume: 1, moles: 3 }, target: 2 }), ValidationError);
});

test('explanations follow the chosen direction of change', () => {
  const compression = simulate({ ...base, process: 'adiabatic', target: 18 });
  const expansion = simulate({ ...base, process: 'adiabatic', target: 30 });
  const cooling = simulate({ ...base, process: 'isobaric', target: 250 });
  assert.match(compression.explanation, /сжатии/);
  assert.match(expansion.explanation, /расширении/);
  assert.match(cooling.explanation, /охлаждении/);
});

test('molecular speed follows temperature and molar mass', () => {
  const heating = simulate({ ...base, process: 'isochoric', target: 600 });
  close(heating.final.rmsSpeed / heating.initial.rmsSpeed, Math.sqrt(2));

  const speeds = ['helium', 'nitrogen', 'carbon_dioxide'].map(gas =>
    simulate({ ...base, gas, process: 'isothermal', target: 30 }).initial.rmsSpeed);
  assert.ok(speeds[0] > speeds[1] && speeds[1] > speeds[2]);

  const isothermal = simulate({ ...base, process: 'isothermal', target: 30 });
  close(isothermal.final.rmsSpeed, isothermal.initial.rmsSpeed);
  assert.ok(isothermal.final.volume > isothermal.initial.volume);
});

test('water vapor supports all four processes', () => {
  const initial = { temperature: 450, volume: 10, moles: 0.3 };
  for (const [process, target] of [
    ['isothermal', 6], ['isobaric', 600], ['isochoric', 600], ['adiabatic', 6],
  ]) {
    const result = simulate({ gas: 'water_vapor', process, initial, target });
    assert.equal(result.gas.symbol, 'H₂O');
    assert.equal(result.states.length, 61);
    assert.ok(result.states.every(state => state.pressure > 0 && state.rmsSpeed > 0));
  }
});
