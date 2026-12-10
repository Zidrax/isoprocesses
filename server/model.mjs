/** Single-phase van der Waals gas model. All calculations use SI units internally. */
export const R = 8.31446261815324;
const POINTS = 61;
const LITRE = 1e-3;

const gases = [
  { id: 'helium', name: 'Гелий', symbol: 'He', a: 0.00346, b: 23.7e-6, cv: 1.5 * R, molarMass: 0.0040026, color: '#b795ff' },
  { id: 'nitrogen', name: 'Азот', symbol: 'N₂', a: 0.137, b: 38.7e-6, cv: 2.5 * R, molarMass: 0.0280134, color: '#73c7ff' },
  { id: 'carbon_dioxide', name: 'Углекислый газ', symbol: 'CO₂', a: 0.364, b: 42.7e-6, cv: 3.5 * R, molarMass: 0.0440095, color: '#ffa66c' },
  { id: 'water_vapor', name: 'Водяной пар', symbol: 'H₂O', a: 0.5531, b: 30.5e-6, cv: 3 * R, molarMass: 0.01801528, color: '#e4786d' },
];

export const GASES = Object.freeze(gases.map(gas => Object.freeze(gas)));
export const PROCESSES = Object.freeze(['isothermal', 'isobaric', 'isochoric', 'adiabatic']);

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

function finiteInRange(value, min, max, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new ValidationError(`${label}: требуется число от ${min} до ${max}.`);
  }
}

function pressure(gas, n, temperature, volume) {
  return n * R * temperature / (volume - n * gas.b) - gas.a * n * n / (volume * volume);
}

function derivative(gas, n, temperature, volume) {
  return -n * R * temperature / ((volume - n * gas.b) ** 2) + 2 * gas.a * n * n / (volume ** 3);
}

function internalEnergy(gas, n, temperature, volume) {
  return n * gas.cv * temperature - gas.a * n * n / volume;
}

function checkState(gas, n, temperature, volume) {
  if (!(volume > n * gas.b)) throw new ValidationError('Объём меньше объёма, занимаемого молекулами газа.');
  const p = pressure(gas, n, temperature, volume);
  if (!Number.isFinite(p) || p <= 0 || derivative(gas, n, temperature, volume) >= 0) {
    throw new ValidationError('Выбранное состояние вне устойчивой однофазной области модели. Увеличьте температуру или объём.');
  }
  return p;
}

/** Locate all mechanically stable roots, then continue from the nearest prior volume. */
function isobaricVolume(gas, n, temperature, fixedPressure, previousVolume) {
  const lower = Math.max(0.001, n * gas.b * 1.0001);
  const upper = 0.2;
  const roots = [];
  let left = lower;
  let fLeft = pressure(gas, n, temperature, left) - fixedPressure;
  for (let i = 1; i <= 160; i++) {
    const right = lower * (upper / lower) ** (i / 160);
    const fRight = pressure(gas, n, temperature, right) - fixedPressure;
    if (fLeft === 0 || fLeft * fRight < 0 || fRight === 0) {
      let a = left;
      let b = right;
      let fa = fLeft;
      for (let j = 0; j < 65; j++) {
        const mid = (a + b) / 2;
        const fm = pressure(gas, n, temperature, mid) - fixedPressure;
        if (fa * fm <= 0) b = mid;
        else { a = mid; fa = fm; }
      }
      const root = (a + b) / 2;
      if (derivative(gas, n, temperature, root) < 0) roots.push(root);
    }
    left = right;
    fLeft = fRight;
  }
  if (!roots.length) throw new ValidationError('При заданной температуре изобарный процесс выходит за пределы устойчивой области (1–200 л).');
  roots.sort((a, b) => Math.abs(a - previousVolume) - Math.abs(b - previousVolume));
  return roots[0];
}

function workFor(gas, process, n, t0, v0, temperature, volume, fixedPressure) {
  if (process === 'isochoric') return 0;
  if (process === 'isobaric') return fixedPressure * (volume - v0);
  if (process === 'isothermal') {
    return n * R * t0 * Math.log((volume - n * gas.b) / (v0 - n * gas.b))
      + gas.a * n * n * (1 / volume - 1 / v0);
  }
  // First law with Q = 0: W (work done by gas) = -ΔU.
  return internalEnergy(gas, n, t0, v0) - internalEnergy(gas, n, temperature, volume);
}

function explanation(process, initial, final) {
  if (process === 'isothermal') {
    if (final.volume < initial.volume) return 'При сжатии температура остаётся постоянной: газ отдаёт тепло, компенсируя работу внешних сил.';
    if (final.volume > initial.volume) return 'При расширении температура остаётся постоянной: газ получает тепло и совершает работу.';
    return 'Температура и объём не меняются; газ остаётся в исходном состоянии.';
  }
  if (process === 'isobaric') {
    if (final.temperature > initial.temperature) return 'При нагревании газ расширяется, сохраняя давление постоянным.';
    if (final.temperature < initial.temperature) return 'При охлаждении газ сжимается, сохраняя давление постоянным.';
    return 'Температура и давление не меняются; газ остаётся в исходном состоянии.';
  }
  if (process === 'isochoric') {
    if (final.temperature > initial.temperature) return 'При нагревании в постоянном объёме молекулы движутся быстрее, а давление растёт; работа газа равна нулю.';
    if (final.temperature < initial.temperature) return 'При охлаждении в постоянном объёме молекулы движутся медленнее, а давление падает; работа газа равна нулю.';
    return 'Объём и температура не меняются; работа газа равна нулю.';
  }
  if (final.volume > initial.volume) return 'При адиабатическом расширении газ совершает работу без теплообмена; его температура падает.';
  if (final.volume < initial.volume) return 'При адиабатическом сжатии внешние силы совершают работу над газом без теплообмена; его температура растёт.';
  return 'Объём не меняется, теплообмена нет; газ остаётся в исходном состоянии.';
}

export function simulate(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError('Ожидается объект JSON.');
  const { process, initial, target } = input;
  const gas = GASES.find(item => item.id === input.gas);
  if (!PROCESSES.includes(process)) throw new ValidationError('Неизвестный процесс.');
  if (!gas) throw new ValidationError('Неизвестный газ.');
  if (!initial || typeof initial !== 'object' || Array.isArray(initial)) throw new ValidationError('Укажите исходное состояние.');
  finiteInRange(initial.temperature, 150, 1200, 'Начальная температура, K');
  finiteInRange(initial.volume, 1, 200, 'Начальный объём, л');
  finiteInRange(initial.moles, 0.1, 3, 'Количество газа, моль');
  const volumeTarget = process === 'isothermal' || process === 'adiabatic';
  finiteInRange(target, volumeTarget ? 1 : 150, volumeTarget ? 200 : 1200, volumeTarget ? 'Конечный объём, л' : 'Конечная температура, K');

  const n = initial.moles;
  const t0 = initial.temperature;
  const v0 = initial.volume * LITRE;
  const p0 = checkState(gas, n, t0, v0);
  const u0 = internalEnergy(gas, n, t0, v0);
  const targetVolume = volumeTarget ? target * LITRE : null;
  const states = [];
  let previousVolume = v0;

  for (let i = 0; i < POINTS; i++) {
    const progress = i / (POINTS - 1);
    let temperature;
    let volume;
    if (process === 'isothermal') {
      temperature = t0;
      volume = v0 + (targetVolume - v0) * progress;
    } else if (process === 'isochoric') {
      temperature = t0 + (target - t0) * progress;
      volume = v0;
    } else if (process === 'adiabatic') {
      volume = v0 + (targetVolume - v0) * progress;
      temperature = t0 * ((v0 - n * gas.b) / (volume - n * gas.b)) ** (R / gas.cv);
      if (temperature < 150 || temperature > 1200) throw new ValidationError('При таком изменении объёма адиабатическая температура выходит за диапазон 150–1200 K.');
    } else {
      temperature = t0 + (target - t0) * progress;
      volume = i === 0 ? v0 : isobaricVolume(gas, n, temperature, p0, previousVolume);
      previousVolume = volume;
    }
    const p = checkState(gas, n, temperature, volume);
    const work = workFor(gas, process, n, t0, v0, temperature, volume, p0);
    const deltaU = internalEnergy(gas, n, temperature, volume) - u0;
    const heat = process === 'adiabatic' ? 0 : deltaU + work;
    states.push({
      progress,
      temperature,
      volume: volume / LITRE,
      pressure: p / 1000,
      idealPressure: (n * R * temperature / volume) / 1000,
      internalEnergy: deltaU,
      work,
      heat,
      rmsSpeed: Math.sqrt(3 * R * temperature / gas.molarMass),
    });
  }

  return {
    process, gas, initial: states[0], final: states.at(-1), states, target,
    units: { temperature: 'K', volume: 'L', pressure: 'kPa', energy: 'J', rmsSpeed: 'm/s' },
    explanation: explanation(process, states[0], states.at(-1)),
  };
}
