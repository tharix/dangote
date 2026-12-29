const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateLoadSizing, calculateScheduleSizing, calculateMotorDesign,
  calculateLedResistor, calculateTransistorBaseResistor,
  calculateVoltageDivider, calculateRcNetwork, validatePlcProgram, calculatePlcScan,
  calculatePowerFactorCorrection, calculateEarthFaultLoop,
  toCsv, inspectionTestSchedule,
  calculateHarmonicDistortion, calculateVfdSavings, calculatePvArray,
  calculateEvCharging, calculateGenset,
  scheduleReview, assessArcFlashRisk,
  engineerSignalFeatures, trainCentroidModel, classifySignal, evaluateChallenge,
  calculateTransformerSizing, calculateUpsSizing,
  fitLinearRegression, predictLinear,
  trainSoftmaxClassifier, predictSoftmax,
  fitGaussianModel, anomalyScore,
  movingAverageForecast, holtLinearForecast,
  trainMlpClassifier, predictMlp,
  seededShuffle, trainTestSplit, confusionMatrix, classificationReport
} = require('../core.js');

test('selects a derated cable for a single-phase load', () => {
  const result = calculateLoadSizing({
    phase: 1, loadType: 'kw', loadValue: 10, pf: .85, diversity: .8, installMethod: 'conduit'
  });
  assert.equal(result.valid, true);
  assert.equal(result.cable.size, 16);
  assert.equal(result.actualCapacity, 60.8);
  assert.equal(result.current, 40.92);
  assert.equal(result.breakerRating, 50);
  assert.equal(result.protectionCoordinated, true);
});

test('rejects invalid load factors', () => {
  const result = calculateLoadSizing({
    phase: 1, loadType: 'kw', loadValue: 10, pf: 1.2, diversity: .8, installMethod: 'clipped'
  });
  assert.equal(result.valid, false);
});

test('PLC scans evaluate series and parallel branches and latch from the prior output image', () => {
  const program = {
    rungs: [{
      branches: [
        [{ tag: 'I0.0', normallyClosed: false }, { tag: 'I0.1', normallyClosed: false }],
        [{ tag: 'Q0.0', normallyClosed: false }, { tag: 'I0.1', normallyClosed: false }]
      ],
      coil: 'Q0.0'
    }]
  };
  assert.equal(validatePlcProgram(program).valid, true);
  const started = calculatePlcScan(program, { 'I0.0': true, 'I0.1': true }, {});
  assert.equal(started.outputs['Q0.0'], true);
  const held = calculatePlcScan(program, { 'I0.0': false, 'I0.1': true }, started.outputs);
  assert.equal(held.outputs['Q0.0'], true);
  const stopped = calculatePlcScan(program, { 'I0.0': false, 'I0.1': false }, held.outputs);
  assert.equal(stopped.outputs['Q0.0'], false);
});

test('PLC scan supports normally-closed contacts and rejects invalid programs or images', () => {
  const program = { rungs: [{ branches: [[{ tag: 'I0.2', normallyClosed: true }]], coil: 'Q0.1' }] };
  assert.equal(calculatePlcScan(program, { 'I0.2': false }, {}).outputs['Q0.1'], true);
  assert.equal(calculatePlcScan(program, { 'I0.2': true }, {}).outputs['Q0.1'], false);
  assert.equal(calculatePlcScan(program, { 'I0.2': 1 }, {}).valid, false);
  assert.equal(validatePlcProgram({ rungs: [
    { branches: [[{ tag: 'I0.0', normallyClosed: false }]], coil: 'Q0.0' },
    { branches: [[{ tag: 'I0.1', normallyClosed: false }]], coil: 'Q0.0' }
  ] }).valid, false);
});

test('PLC later rungs read outputs evaluated earlier in the same scan', () => {
  const result = calculatePlcScan({
    rungs: [
      { branches: [[{ tag: 'I0.0', normallyClosed: false }]], coil: 'Q0.0' },
      { branches: [[{ tag: 'Q0.0', normallyClosed: false }]], coil: 'Q0.1' }
    ]
  }, { 'I0.0': true }, {});
  assert.equal(result.outputs['Q0.0'], true);
  assert.equal(result.outputs['Q0.1'], true);
});

test('PLC TON timer accumulates energized scans, exposes done, and resets when de-energized', () => {
  const program = { rungs: [
    { branches: [[{ tag: 'I0.0', normallyClosed: false }]], coil: 'Q0.0', timer: { tag: 'T0', presetScans: 2 } },
    { branches: [[{ tag: 'T0.DN', normallyClosed: false }]], coil: 'Q0.1' }
  ] };
  const first = calculatePlcScan(program, { 'I0.0': true }, {});
  assert.equal(first.runtimeState.timers.T0.elapsedScans, 1);
  assert.equal(first.outputs['Q0.1'], false);
  const second = calculatePlcScan(program, { 'I0.0': true }, first.outputs, first.runtimeState);
  assert.equal(second.runtimeState.timers.T0.done, true);
  assert.equal(second.outputs['Q0.1'], true);
  const reset = calculatePlcScan(program, { 'I0.0': false }, second.outputs, second.runtimeState);
  assert.equal(reset.runtimeState.timers.T0.elapsedScans, 0);
  assert.equal(reset.outputs['Q0.1'], false);
});

test('PLC CTU counts rising edges once, sets done, and resets from its input', () => {
  const program = { rungs: [
    { branches: [[{ tag: 'I0.0', normallyClosed: false }]], coil: 'Q0.0', counter: { tag: 'C0', preset: 2, resetTag: 'I0.5' } },
    { branches: [[{ tag: 'C0.DN', normallyClosed: false }]], coil: 'Q0.1' }
  ] };
  let scan = calculatePlcScan(program, { 'I0.0': true }, {});
  assert.equal(scan.runtimeState.counters.C0.count, 1);
  scan = calculatePlcScan(program, { 'I0.0': true }, scan.outputs, scan.runtimeState);
  assert.equal(scan.runtimeState.counters.C0.count, 1);
  scan = calculatePlcScan(program, { 'I0.0': false }, scan.outputs, scan.runtimeState);
  scan = calculatePlcScan(program, { 'I0.0': true }, scan.outputs, scan.runtimeState);
  assert.equal(scan.runtimeState.counters.C0.count, 2);
  assert.equal(scan.outputs['Q0.1'], true);
  scan = calculatePlcScan(program, { 'I0.0': true, 'I0.5': true }, scan.outputs, scan.runtimeState);
  assert.equal(scan.runtimeState.counters.C0.count, 0);
  assert.equal(scan.outputs['Q0.1'], false);
});

test('PLC analog comparisons drive digital and analog outputs and reject invalid setpoints', () => {
  const program = { rungs: [{
    branches: [[{ tag: 'AI0', normallyClosed: false, analogOperator: 'gte', threshold: 40 }]],
    coil: 'Q0.0', analogOutput: { tag: 'AQ0', value: 65 }
  }] };
  const low = calculatePlcScan(program, {}, {}, {}, { AI0: 39.9 });
  const high = calculatePlcScan(program, {}, {}, {}, { AI0: 40 });
  assert.equal(low.outputs['Q0.0'], false);
  assert.equal(low.analogOutputs.AQ0, 0);
  assert.equal(high.outputs['Q0.0'], true);
  assert.equal(high.analogOutputs.AQ0, 65);
  assert.equal(calculatePlcScan(program, { 'I0.9': true }, {}).valid, false);
  assert.equal(validatePlcProgram({ rungs: [{
    branches: [[{ tag: 'AI0', normallyClosed: false, analogOperator: 'gte', threshold: 40 }]],
    coil: 'Q0.0', analogOutput: { tag: 'AQ0', value: 101 }
  }] }).valid, false);
});

test('rejects unsupported phase, load type, and installation method', () => {
  for (const input of [
    { phase: 2, loadType: 'kw', installMethod: 'clipped' },
    { phase: 1, loadType: 'watts', installMethod: 'clipped' },
    { phase: 1, loadType: 'kw', installMethod: 'unknown' }
  ]) {
    const result = calculateLoadSizing({
      phase: 1, loadType: 'kw', loadValue: 1, pf: .9, diversity: 1, installMethod: 'clipped',
      ...input
    });
    assert.equal(result.valid, false);
  }
});

test('rejects non-finite input and reports demand above available cable capacity', () => {
  assert.equal(calculateLoadSizing({
    phase: 1, loadType: 'kw', loadValue: Infinity, pf: .9, diversity: 1, installMethod: 'clipped'
  }).valid, false);
  const result = calculateLoadSizing({
    phase: 3, loadType: 'kw', loadValue: 2000, pf: .9, diversity: 1, installMethod: 'clipped'
  });
  assert.equal(result.valid, true);
  assert.equal(result.withinCapacity, false);
});

test('rejects finite load inputs whose derived values overflow', () => {
  const result = calculateLoadSizing({
    phase: 1, loadType: 'kw', loadValue: Number.MAX_VALUE, pf: 1, diversity: 1,
    installMethod: 'clipped'
  });
  assert.equal(result.valid, false);
});

test('accounts for cable length and correction factors', () => {
  const result = calculateLoadSizing({
    phase: 1, loadType: 'kw', loadValue: 10, pf: .85, diversity: .8,
    installMethod: 'conduit', cableLength: 75, ambientFactor: .94, groupingFactor: .8
  });
  assert.equal(result.valid, true);
  assert.equal(result.cable.size, 25);
  assert.equal(result.derating, .6016);
  assert.equal(result.cableLength, 75);
  assert.equal(result.voltageDropPercent > 0, true);
});

test('rejects invalid correction inputs', () => {
  const result = calculateLoadSizing({
    phase: 1, loadType: 'kw', loadValue: 10, pf: .85, diversity: .8,
    installMethod: 'conduit', cableLength: 0, ambientFactor: 1, groupingFactor: .8
  });
  assert.equal(result.valid, false);
});

test('calculates three-phase current using line voltage', () => {
  const result = calculateLoadSizing({
    phase: 3, loadType: 'kw', loadValue: 15, pf: .9, diversity: 1,
    installMethod: 'tray'
  });
  assert.equal(result.valid, true);
  assert.equal(result.voltage, 400);
  assert.equal(result.current, 24.06);
});

test('calculates diversified schedule demand', () => {
  const result = calculateScheduleSizing({
    phase: 1, method: 'clipped', rcd: 'recommended',
    rows: [
      { load: 1.2, quantity: 1, pf: .95, diversity: .8 },
      { load: 3, quantity: 1, pf: .9, diversity: .6 }
    ]
  });
  assert.equal(result.valid, true);
  assert.equal(result.connected, 4.2);
  assert.equal(result.demand, 2.76);
  assert.equal(result.rcdRecommended, true);
});

test('estimates three-phase balance and neutral current', () => {
  const result = calculateScheduleSizing({
    phase: 3, method: 'clipped', rcd: 'recommended',
    rows: [
      { load: 3, quantity: 1, pf: 1, diversity: 1, phase: 'phase-a' },
      { load: 2, quantity: 1, pf: 1, diversity: 1, phase: 'phase-b' },
      { load: 1, quantity: 1, pf: 1, diversity: 1, phase: 'phase-c' }
    ]
  });
  assert.equal(result.valid, true);
  assert.equal(result.phaseLoads['phase-a'], 3);
  assert.equal(result.phaseLoads['phase-c'], 1);
  assert.equal(result.neutralCurrent > 0, true);
  assert.equal(result.balancePercent > 0, true);
});

test('reports near-zero neutral current for balanced phases', () => {
  const result = calculateScheduleSizing({
    phase: 3, method: 'clipped', rcd: 'recommended',
    rows: [
      { load: 3, quantity: 1, pf: 1, diversity: 1, phase: 'phase-a' },
      { load: 3, quantity: 1, pf: 1, diversity: 1, phase: 'phase-b' },
      { load: 3, quantity: 1, pf: 1, diversity: 1, phase: 'phase-c' }
    ]
  });
  assert.equal(result.valid, true);
  assert.equal(result.balancePercent, 0);
  assert.equal(result.neutralCurrent, 0);
});

test('rejects unsupported phase assignment', () => {
  const result = calculateScheduleSizing({
    phase: 3, method: 'clipped', rcd: 'recommended',
    rows: [{ load: 1, quantity: 1, pf: .9, diversity: 1, phase: 'neutral' }]
  });
  assert.equal(result.valid, false);
});

test('rejects empty or malformed schedules', () => {
  assert.equal(calculateScheduleSizing({
    phase: 1, method: 'clipped', rcd: 'recommended', rows: []
  }).valid, false);
  assert.equal(calculateScheduleSizing({
    phase: 1, method: 'clipped', rcd: 'recommended',
    rows: [{ load: NaN, quantity: 1, pf: .9, diversity: 1 }]
  }).valid, false);
});

test('rejects schedules whose aggregate demand overflows', () => {
  const result = calculateScheduleSizing({
    phase: 1, method: 'clipped', rcd: 'recommended',
    rows: [{ load: Number.MAX_VALUE, quantity: 1, pf: .01, diversity: 1 }]
  });
  assert.equal(result.valid, false);
});

test('sizes a three-phase motor feeder from output power and efficiency', () => {
  const result = calculateMotorDesign({
    powerKw: 15, voltage: 400, powerFactor: .85, efficiency: .9,
    startingCurrentMultiple: 6, cableLength: 40, installMethod: 'tray'
  });
  assert.equal(result.valid, true);
  assert.equal(result.current, 28.3);
  assert.equal(result.startingCurrent, 169.81);
  assert.equal(result.cableLength, 40);
  assert.equal(result.withinCapacity, true);
  assert.equal(result.protectionCoordinated, true);
});

test('rejects unsupported motor design inputs and oversized feeder demand', () => {
  const base = {
    powerKw: 15, voltage: 400, powerFactor: .85, efficiency: .9,
    startingCurrentMultiple: 6, cableLength: 40, installMethod: 'tray'
  };
  for (const input of [
    { ...base, voltage: 230 },
    { ...base, powerFactor: 0 },
    { ...base, efficiency: 1.1 },
    { ...base, startingCurrentMultiple: 21 },
    { ...base, powerKw: Number.MAX_VALUE }
  ]) {
    assert.equal(calculateMotorDesign(input).valid, false);
  }
  const unsupported = calculateMotorDesign({
    ...base, powerKw: 1000, startingCurrentMultiple: 20
  });
  assert.equal(unsupported.valid, true);
  assert.equal(unsupported.withinCapacity, false);
});

test('sizes an LED resistor using the next higher E12 value and power margin', () => {
  const result = calculateLedResistor({ supplyVoltage: 5, ledVoltage: 2, targetCurrentMa: 10 });
  assert.equal(result.valid, true);
  assert.equal(result.minimumResistance, 300);
  assert.equal(result.standardResistance, 330);
  assert.equal(result.actualCurrentMa, 9.09);
  assert.equal(result.recommendedPowerRating, .125);
});

test('rejects unsafe or impossible LED resistor inputs', () => {
  for (const input of [
    { supplyVoltage: 5, ledVoltage: 5, targetCurrentMa: 10 },
    { supplyVoltage: 48, ledVoltage: 2, targetCurrentMa: 10 },
    { supplyVoltage: 5, ledVoltage: 2, targetCurrentMa: 0 },
    { supplyVoltage: Number.MAX_VALUE, ledVoltage: 2, targetCurrentMa: 10 }
  ]) assert.equal(calculateLedResistor(input).valid, false);
});

test('sizes a transistor base resistor conservatively from forced beta', () => {
  const result = calculateTransistorBaseResistor({
    controlVoltage: 3.3, baseEmitterVoltage: .7, collectorCurrentMa: 20, forcedBeta: 10
  });
  assert.equal(result.valid, true);
  assert.equal(result.maximumResistance, 1300);
  assert.equal(result.standardResistance, 1200);
  assert.equal(result.actualBaseCurrentMa, 2.167);
  assert.equal(result.availableCollectorCurrentMa, 21.67);
  assert.equal(result.recommendedPowerRating, .125);
});

test('rejects unsafe transistor base-drive inputs', () => {
  for (const input of [
    { controlVoltage: 24, baseEmitterVoltage: 24, collectorCurrentMa: 20, forcedBeta: 10 },
    { controlVoltage: 48, baseEmitterVoltage: .7, collectorCurrentMa: 20, forcedBeta: 10 },
    { controlVoltage: 3.3, baseEmitterVoltage: .7, collectorCurrentMa: 20, forcedBeta: 21 }
  ]) assert.equal(calculateTransistorBaseResistor(input).valid, false);
});

test('calculates an unloaded voltage divider and resistor dissipation', () => {
  const result = calculateVoltageDivider({
    inputVoltage: 12, upperResistance: 10000, lowerResistance: 10000
  });
  assert.equal(result.valid, true);
  assert.equal(result.outputVoltage, 6);
  assert.equal(result.currentMa, .6);
  assert.equal(result.upperPowerMw, 3.6);
  assert.equal(result.unloaded, true);
});

test('rejects out-of-range divider inputs', () => {
  assert.equal(calculateVoltageDivider({
    inputVoltage: 48, upperResistance: 10000, lowerResistance: 10000
  }).valid, false);
});

test('calculates RC time constant, settling estimate, and cutoff frequency', () => {
  const result = calculateRcNetwork({ resistance: 10000, capacitance: .00001 });
  assert.equal(result.valid, true);
  assert.equal(result.timeConstant, .1);
  assert.equal(result.approximateSettlingTime, .5);
  assert.equal(result.cutoffFrequency, 1.592);
});

test('rejects RC values outside supported low-voltage learning ranges', () => {
  assert.equal(calculateRcNetwork({ resistance: 999, capacitance: .00001 }).valid, false);
  assert.equal(calculateRcNetwork({ resistance: 10000, capacitance: Infinity }).valid, false);
});

test('sizes power-factor correction capacitors', () => {
  const result = calculatePowerFactorCorrection({ power: 10, existingPf: .8, targetPf: .95, phase: 1, voltage: 230 });
  assert.equal(result.valid, true);
  assert.equal(result.requiredKvar, 4.213);
  assert.equal(result.capacitorCurrent, 18.318);
  assert.equal(calculatePowerFactorCorrection({ power: 10, existingPf: .95, targetPf: .9 }).valid, false);
  assert.equal(calculatePowerFactorCorrection({ power: 0, existingPf: .8, targetPf: .95 }).valid, false);
});

test('checks earth-fault loop impedance against the disconnection limit', () => {
  const result = calculateEarthFaultLoop({ ze: .35, r1: .2, r2: .3, breakerRating: 20, u0: 230 });
  assert.equal(result.valid, true);
  assert.equal(result.zs, .85);
  assert.equal(result.zsMax, 2.3);
  assert.equal(result.withinLimit, true);
  const fails = calculateEarthFaultLoop({ ze: 2, r1: 1, r2: 1, breakerRating: 20 });
  assert.equal(fails.withinLimit, false);
  assert.equal(calculateEarthFaultLoop({ ze: -1, r1: 0, r2: 0, breakerRating: 20 }).valid, false);
});

test('serialises rows to CSV with correct escaping', () => {
  const csv = toCsv([['a', 'b,c'], ['d', 'e"f']]);
  assert.ok(csv.includes('"b,c"'));
  assert.ok(csv.includes('"e""f"'));
  assert.equal(csv.split('\r\n').length, 2);
});

test('provides a ten-step inspection and test schedule', () => {
  assert.equal(inspectionTestSchedule.length, 10);
  assert.equal(inspectionTestSchedule[0].step, 1);
  assert.ok(inspectionTestSchedule.every(item => item.test && item.acceptance));
});

test('computes total harmonic distortion and flags the guideline', () => {
  const result = calculateHarmonicDistortion({ fundamental: 100, harmonics: [10, 20, 30] });
  assert.equal(result.valid, true);
  assert.equal(result.thdPercent, 37.42);
  assert.equal(result.withinLimit, false);
  const clean = calculateHarmonicDistortion({ fundamental: 100, harmonics: [1, 1] });
  assert.equal(clean.withinLimit, true);
  assert.equal(calculateHarmonicDistortion({ fundamental: 0, harmonics: [1] }).valid, false);
});

test('estimates VSD energy savings against throttling', () => {
  const result = calculateVfdSavings({ motorKw: 10, hoursPerYear: 4000, loadFraction: .5, tariff: 50 });
  assert.equal(result.valid, true);
  assert.equal(result.throttleKwh, 25000);
  assert.equal(result.savedKwh, 19736.8);
  assert.equal(calculateVfdSavings({ motorKw: 10, hoursPerYear: 4000, loadFraction: 0 }).valid, false);
});

test('sizes a PV array and checks battery autonomy', () => {
  const result = calculatePvArray({ panelW: 400, panelCount: 10, peakSunHours: 5, systemLoss: .8, dailyLoadKwh: 20, autonomyDays: 1, depthOfDischarge: .5, batteryKwh: 50 });
  assert.equal(result.valid, true);
  assert.equal(result.arrayKwp, 4);
  assert.equal(result.dailyKwh, 16);
  assert.equal(result.requiredBatteryKwh, 40);
  assert.equal(result.batteryAdequate, true);
  assert.equal(result.generationAdequate, false);
});

test('calculates EV charging demand against supply', () => {
  const result = calculateEvCharging({ chargerKw: 7, count: 4, diversity: .8, supplyKva: 40, pf: .95 });
  assert.equal(result.valid, true);
  assert.equal(result.demandKva, 23.58);
  assert.equal(result.withinSupply, true);
  const over = calculateEvCharging({ chargerKw: 22, count: 4, diversity: 1, supplyKva: 40 });
  assert.equal(over.withinSupply, false);
});

test('recommends a standard genset rating with margin', () => {
  const result = calculateGenset({ loadKva: 100, largestMotorStartKva: 50, margin: .25 });
  assert.equal(result.valid, true);
  assert.equal(result.requiredKva, 175);
  assert.equal(result.recommendedKva, 200);
});

test('schedules spaced-repetition reviews (SM-2 lite)', () => {
  const first = scheduleReview(null, 5, '2026-01-01T00:00:00Z');
  assert.equal(first.valid, true);
  assert.equal(first.repetitions, 1);
  assert.equal(first.interval, 1);
  assert.equal(first.ease, 2.6);
  const second = scheduleReview(first, 4, '2026-01-02T00:00:00Z');
  assert.equal(second.interval, 6);
  assert.equal(second.repetitions, 2);
  const lapse = scheduleReview(second, 2, '2026-01-08T00:00:00Z');
  assert.equal(lapse.repetitions, 0);
  assert.equal(lapse.interval, 1);
  assert.equal(scheduleReview(null, 9).valid, false);
});

test('flags arc-flash and shock hazards without inventing an incident-energy number', () => {
  const result = assessArcFlashRisk({ voltage: 400, availableFaultCurrent: 5000 });
  assert.equal(result.valid, true);
  assert.equal(result.arcFlashHazard, true);
  assert.equal(result.studyRequired, true);
  assert.ok(result.message.includes('study'));
  const low = assessArcFlashRisk({ voltage: 24, availableFaultCurrent: 0 });
  assert.equal(low.arcFlashHazard, false);
  assert.equal(assessArcFlashRisk({ voltage: 0 }).valid, false);
});

test('engineers a fixed, explainable feature set from raw signals', () => {
  const result = engineerSignalFeatures({
    current: [3, 4], voltage: [230, 230], vibration: [0, 0], temperature: [40, 50]
  });
  assert.equal(result.valid, true);
  assert.equal(result.features.current_rms, 3.535534);
  assert.equal(result.features.current_crest, 1.131371);
  assert.equal(result.features.voltage_sag, 0);
  assert.equal(result.features.temperature_mean, 45);
  assert.equal(result.features.temperature_spread, 10);
  assert.throws(() => engineerSignalFeatures({ current: [], voltage: [230], vibration: [0], temperature: [40] }));
});

test('trains a transparent nearest-centroid model from labelled examples', () => {
  const base = { current_crest: 1, voltage_sag: 0, vibration_rms: 0, temperature_spread: 0 };
  const examples = [
    { label: 'healthy', features: { ...base, current_rms: 1, voltage_rms: 230, temperature_mean: 40 } },
    { label: 'healthy', features: { ...base, current_rms: 1.2, voltage_rms: 228, temperature_mean: 42 } },
    { label: 'faulted', features: { ...base, current_rms: 10, current_crest: 2, voltage_rms: 224, voltage_sag: .1, vibration_rms: 5, temperature_mean: 70, temperature_spread: 20 } },
    { label: 'faulted', features: { ...base, current_rms: 11, current_crest: 2.2, voltage_rms: 222, voltage_sag: .12, vibration_rms: 5.5, temperature_mean: 72, temperature_spread: 22 } }
  ];
  const model = trainCentroidModel(examples);
  assert.equal(model.valid, true);
  assert.deepEqual(model.classes, ['healthy', 'faulted']);
  assert.equal(trainCentroidModel([examples[0]]).valid, false);
  assert.equal(trainCentroidModel([examples[0], examples[1]]).valid, false);
});

test('classifies a signal and returns ranked feature contributions', () => {
  const base = { current_crest: 1, voltage_sag: 0, vibration_rms: 0, temperature_spread: 0 };
  const model = trainCentroidModel([
    { label: 'healthy', features: { ...base, current_rms: 1, voltage_rms: 230, temperature_mean: 40 } },
    { label: 'healthy', features: { ...base, current_rms: 1.2, voltage_rms: 228, temperature_mean: 42 } },
    { label: 'faulted', features: { ...base, current_rms: 10, current_crest: 2, voltage_rms: 224, voltage_sag: .1, vibration_rms: 5, temperature_mean: 70, temperature_spread: 20 } },
    { label: 'faulted', features: { ...base, current_rms: 11, current_crest: 2.2, voltage_rms: 222, voltage_sag: .12, vibration_rms: 5.5, temperature_mean: 72, temperature_spread: 22 } }
  ]);
  const healthy = classifySignal(model, { current_rms: 1.1, current_crest: 1, voltage_rms: 229, voltage_sag: 0, vibration_rms: 0, temperature_mean: 41, temperature_spread: 0 });
  assert.equal(healthy.valid, true);
  assert.equal(healthy.predicted, 'healthy');
  assert.ok(healthy.confidence > 0.5);
  assert.equal(healthy.contributions.length, 7);
  const faulted = classifySignal(model, { current_rms: 10.5, current_crest: 2.1, voltage_rms: 224, voltage_sag: .11, vibration_rms: 5.2, temperature_mean: 71, temperature_spread: 21 });
  assert.equal(faulted.predicted, 'faulted');
  assert.equal(classifySignal({ valid: false }, {}).valid, false);
});

test('grades a fault-injection challenge run with streaks', () => {
  const scenarios = [{ id: 's1', answer: 1 }, { id: 's2', answer: 0 }, { id: 's3', answer: 2 }];
  const mixed = evaluateChallenge(scenarios, { s1: 1, s2: 1, s3: 2 });
  assert.equal(mixed.correct, 2);
  assert.equal(mixed.total, 3);
  assert.equal(mixed.accuracy, 0.6667);
  assert.equal(mixed.score, 66.7);
  assert.equal(mixed.streak, 1);
  assert.equal(mixed.bestStreak, 1);
  const perfect = evaluateChallenge(scenarios, { s1: 1, s2: 0, s3: 2 });
  assert.equal(perfect.bestStreak, 3);
  assert.equal(perfect.score, 100);
  assert.equal(evaluateChallenge([], {}).valid, false);
});

test('sizes a transformer with ambient, altitude, harmonic and growth factors', () => {
  const base = calculateTransformerSizing({ loadKva: 100, ambientC: 30, altitudeM: 1000, harmonicFactor: 1, growth: .25 });
  assert.equal(base.valid, true);
  assert.equal(base.requiredKva, 125);
  assert.equal(base.recommendedKva, 125);
  const harmonic = calculateTransformerSizing({ loadKva: 100, harmonicFactor: 1.2, growth: .25 });
  assert.equal(harmonic.requiredKva, 150);
  assert.equal(harmonic.recommendedKva, 160);
  const derated = calculateTransformerSizing({ loadKva: 100, ambientC: 40, growth: .25 });
  assert.equal(derated.ambientFactor, 0.9);
  assert.equal(derated.recommendedKva, 160);
  assert.equal(calculateTransformerSizing({ loadKva: 0 }).valid, false);
});

test('sizes a UPS and battery bank for autonomy', () => {
  const result = calculateUpsSizing({ loadW: 1000, pf: .9, efficiency: .9, autonomyMinutes: 10, batteryVoltage: 48, batteryAh: 100, depthOfDischarge: .8 });
  assert.equal(result.valid, true);
  assert.equal(result.loadVa, 1111.1);
  assert.equal(result.recommendedUpsKva, 2);
  assert.equal(result.requiredBatteryAh, 4.8);
  assert.equal(result.strings, 1);
  assert.equal(calculateUpsSizing({ loadW: 1000, pf: 0 }).valid, false);
});

test('fits a linear regression and forecasts with R²', () => {
  const model = fitLinearRegression([[1, 2], [2, 4], [3, 6]]);
  assert.equal(model.valid, true);
  assert.equal(model.slope, 2);
  assert.equal(model.intercept, 0);
  assert.equal(model.r2, 1);
  assert.equal(predictLinear(model, 4).y, 8);
  assert.equal(fitLinearRegression([[1, 2]]).valid, false);
  assert.equal(fitLinearRegression([[1, 1], [1, 2]]).valid, false);
});

test('trains a softmax classifier by gradient descent and explains predictions', () => {
  const X = [[0, 0], [0.1, 0.1], [5, 5], [5.1, 5.1]];
  const y = [0, 0, 1, 1];
  const model = trainSoftmaxClassifier(X, y, { epochs: 500, lr: 0.1 });
  assert.equal(model.valid, true);
  assert.equal(model.classes, 2);
  const low = predictSoftmax(model, [0, 0]);
  assert.equal(low.predicted, 0);
  const high = predictSoftmax(model, [5, 5]);
  assert.equal(high.predicted, 1);
  const sum = low.probabilities.reduce((total, p) => total + p, 0);
  assert.ok(Math.abs(sum - 1) < 1e-6);
  assert.equal(low.contributions.length, 2);
  assert.equal(predictSoftmax(model, [1]).valid, false);
  assert.equal(trainSoftmaxClassifier([[0, 0]], [0]).valid, false);
});

test('fits a Gaussian model and flags anomalies with feature drivers', () => {
  const model = fitGaussianModel([[0, 0], [0.1, 0.1], [0, 0.1], [0.1, 0]]);
  assert.equal(model.valid, true);
  const normal = anomalyScore(model, [0, 0]);
  assert.equal(normal.anomaly, false);
  const outlier = anomalyScore(model, [100, 100]);
  assert.equal(outlier.anomaly, true);
  assert.ok(outlier.score > normal.score);
  assert.equal(outlier.contributions.length, 2);
  assert.equal(fitGaussianModel([[0, 0]]).valid, false);
  assert.equal(anomalyScore(model, [1]).valid, false);
});

test('forecasts with a moving average and Holt linear trend', () => {
  const ma = movingAverageForecast([1, 2, 3, 4], 2, 2);
  assert.equal(ma.valid, true);
  assert.deepEqual(ma.forecasts, [3.5, 3.75]);
  assert.equal(ma.mae, 1.5);
  assert.equal(movingAverageForecast([1], 2, 1).valid, false);
  const holt = holtLinearForecast([1, 2, 3, 4], { alpha: .5, beta: .5, horizon: 1 });
  assert.equal(holt.valid, true);
  assert.equal(holt.level, 4);
  assert.equal(holt.trend, 1);
  assert.deepEqual(holt.forecasts, [5]);
  assert.equal(holtLinearForecast([1], {}).valid, false);
});

test('trains a one-hidden-layer MLP by backprop and explains predictions', () => {
  const X = [[0, 0], [0.1, 0.1], [5, 5], [5.1, 5.1]];
  const y = [0, 0, 1, 1];
  const model = trainMlpClassifier(X, y, { hidden: 4, epochs: 1000, lr: 0.1 });
  assert.equal(model.valid, true);
  assert.equal(model.classes, 2);
  assert.equal(predictMlp(model, [0, 0]).predicted, 0);
  assert.equal(predictMlp(model, [5, 5]).predicted, 1);
  const prediction = predictMlp(model, [0, 0]);
  assert.ok(Math.abs(prediction.probabilities.reduce((s, p) => s + p, 0) - 1) < 1e-6);
  assert.equal(prediction.contributions.length, 2);
  assert.equal(predictMlp(model, [1]).valid, false);
});

test('splits data deterministically into train and test sets', () => {
  const X = [[0], [1], [2], [3], [4], [5], [6], [7]];
  const y = [0, 0, 0, 0, 1, 1, 1, 1];
  const a = trainTestSplit(X, y, 0.25, 42);
  const b = trainTestSplit(X, y, 0.25, 42);
  assert.equal(a.valid, true);
  assert.equal(a.testCount, 2);
  assert.deepEqual(a.testX, b.testX);
  assert.equal(trainTestSplit([[0]], [0]).valid, false);
});

test('builds a confusion matrix and a classification report', () => {
  const cm = confusionMatrix([0, 1, 1, 0], [0, 1, 0, 0], 2);
  assert.deepEqual(cm.matrix, [[2, 0], [1, 1]]);
  const report = classificationReport([0, 1, 1, 0], [0, 1, 1, 0], 2);
  assert.equal(report.accuracy, 1);
  assert.equal(report.macro.f1, 1);
  assert.equal(report.perClass.length, 2);
  const imperfect = classificationReport([0, 1, 1, 0], [0, 1, 0, 0], 2);
  assert.ok(imperfect.accuracy < 1);
  assert.equal(imperfect.confusion[1][0], 1);
});

test('standards evidence status lists missing basis, reviewer and topic evidence', () => {
  const { standardsEvidenceStatus } = require('../core.js');
  const incomplete = standardsEvidenceStatus({
    jurisdiction: '', standard: '', edition: '',
    reviewerName: '', reviewerQualification: '', reviewerAuthorizationReference: '',
    reviewDate: '', reviewerDeclaration: false,
    checks: [{ id: 'cable-sizing', status: 'not-reviewed' }, { id: 'earthing', status: 'awaiting-evidence' }]
  });
  assert.equal(incomplete.ready, false);
  assert.equal(incomplete.completeBasis, false);
  assert.equal(incomplete.completeReviewer, false);
  assert.equal(incomplete.topicsTotal, 2);
  assert.equal(incomplete.topicsResolved, 0);
  assert.equal(incomplete.awaitingEvidence, 1);
  assert.ok(incomplete.missing.some(item => item.includes('standards basis')));
  assert.ok(incomplete.missing.some(item => item.includes('reviewer record')));
  assert.ok(incomplete.missing.some(item => item.includes('cable-sizing')));

  const complete = standardsEvidenceStatus({
    jurisdiction: 'Nigeria', standard: 'NESIS', edition: '2015',
    reviewerName: 'Reviewer', reviewerQualification: 'NEMSA Category A',
    reviewerAuthorizationReference: 'REF-1', reviewDate: '2026-12-10', reviewerDeclaration: true,
    checks: [{ id: 'cable-sizing', status: 'reviewed-acceptable' }]
  });
  assert.equal(complete.ready, true);
  assert.deepEqual(complete.missing, []);
  assert.equal(standardsEvidenceStatus(null).ready, false);
  assert.equal(standardsEvidenceStatus({}).topicsTotal, 0);
});

test('calculateDcCircuit series and parallel equivalent resistance', () => {
  const { calculateDcCircuit } = require('../core.js');
  const series = calculateDcCircuit({ config: 'series', resistors: [100, 220, 330], voltage: 230 });
  assert.equal(series.valid, true);
  assert.equal(series.equivalentResistance, 650);
  assert.equal(series.totalCurrent, 0.3538);
  assert.equal(series.totalResistors, 3);
  assert.equal(series.perResistor.length, 3);

  const parallel = calculateDcCircuit({ config: 'parallel', resistors: [100, 200], voltage: 10 });
  assert.equal(parallel.valid, true);
  assert.equal(parallel.equivalentResistance, 66.67);
  assert.equal(parallel.totalCurrent, 0.15);

  const invalid = calculateDcCircuit({ config: 'series', resistors: [0, 100] });
  assert.equal(invalid.valid, false);
  assert.equal(calculateDcCircuit({ config: 'bridge', resistors: [100, 100] }).valid, false);
  assert.equal(calculateDcCircuit({ config: 'series', resistors: [100] }).valid, false);
});

test('calculateLightingDesign lumen method', () => {
  const { calculateLightingDesign } = require('../core.js');
  const r = calculateLightingDesign({
    roomLength: 6, roomWidth: 4, targetIlluminance: 500,
    luminaireLumens: 3000, utilizationFactor: 0.65, maintenanceFactor: 0.8
  });
  assert.equal(r.valid, true);
  assert.equal(r.roomArea, 24);
  assert.equal(r.numberOfLuminaires, Math.ceil(500 * 24 / (0.65 * 0.8) / 3000));
  assert.ok(r.actualIlluminance >= 500);
  assert.ok(r.spacing > 0);

  const invalid = calculateLightingDesign({ roomLength: -1, roomWidth: 4, targetIlluminance: 500, luminaireLumens: 3000, utilizationFactor: 0.65, maintenanceFactor: 0.8 });
  assert.equal(invalid.valid, false);
  assert.equal(calculateLightingDesign({ roomLength: 6, roomWidth: 4, targetIlluminance: 500, luminaireLumens: 3000, utilizationFactor: 1.5, maintenanceFactor: 0.8 }).valid, false);
});

test('calculateConduitFill fill percent and limit', () => {
  const { calculateConduitFill } = require('../core.js');
  const r = calculateConduitFill({ conduitSize: '25', conductorCount: 3, conductorSize: '2.5' });
  assert.equal(r.valid, true);
  assert.equal(r.conduitSize, '25');
  assert.equal(r.conductorCount, 3);
  assert.ok(r.fillPercent > 0);
  assert.ok(r.withinLimit === true || r.withinLimit === false);

  const overfilled = calculateConduitFill({ conduitSize: '16', conductorCount: 50, conductorSize: '16' });
  assert.equal(overfilled.valid, true);
  assert.equal(overfilled.withinLimit, false);

  const invalid = calculateConduitFill({ conduitSize: '99', conductorCount: 3, conductorSize: '2.5' });
  assert.equal(invalid.valid, false);
  assert.equal(calculateConduitFill({ conduitSize: '25', conductorCount: 0, conductorSize: '2.5' }).valid, false);
});

