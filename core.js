(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DangoteAcademyCore = api;
}(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  const cableOptions = [
    { size: 1.5, capacity: 17.5, breaker: 10, drop: 18 },
    { size: 2.5, capacity: 24, breaker: 20, drop: 18 },
    { size: 4, capacity: 32, breaker: 32, drop: 7 },
    { size: 6, capacity: 41, breaker: 40, drop: 7 },
    { size: 10, capacity: 57, breaker: 50, drop: 2.8 },
    { size: 16, capacity: 76, breaker: 63, drop: 2.8 },
    { size: 25, capacity: 101, breaker: 80, drop: 1.5 },
    { size: 35, capacity: 125, breaker: 100, drop: 1.5 },
    { size: 50, capacity: 151, breaker: 125, drop: 1.5 }
  ];

  const deratingFactors = { clipped: 1, conduit: .8, tray: .9, ground: .7 };
  const breakerOptions = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125];
  const digitalInputs = new Set(Array.from({ length: 6 }, (_, index) => `I0.${index}`));
  const digitalOutputs = new Set(Array.from({ length: 3 }, (_, index) => `Q0.${index}`));
  const round = (value, digits = 2) => Number(value.toFixed(digits));

  function chooseCable(current, derating) {
    const candidates = cableOptions.map(cable => {
      const adjustedCapacity = cable.capacity * derating;
      const breakerRating = breakerOptions.find(rating => rating >= current && rating <= adjustedCapacity);
      return { cable, adjustedCapacity, breakerRating };
    });
    return candidates.find(candidate => candidate.adjustedCapacity >= current && candidate.breakerRating) ||
      candidates.find(candidate => candidate.adjustedCapacity >= current) ||
      candidates[candidates.length - 1];
  }

  function calculateLoadSizing(input = {}) {
    const {
      phase, loadType, loadValue, pf, diversity, installMethod,
      cableLength = 50, ambientFactor = 1, groupingFactor = 1
    } = input || {};
    if (![1, 3].includes(phase) || !['kw', 'hp', 'amps'].includes(loadType) ||
      !['clipped', 'conduit', 'tray', 'ground'].includes(installMethod) ||
      !Number.isFinite(loadValue) || loadValue <= 0 || !Number.isFinite(pf) || pf <= 0 || pf > 1 ||
      !Number.isFinite(diversity) || diversity <= 0 || diversity > 1 ||
      !Number.isFinite(cableLength) || cableLength <= 0 ||
      !Number.isFinite(ambientFactor) || ambientFactor <= 0 || ambientFactor > 1 ||
      !Number.isFinite(groupingFactor) || groupingFactor <= 0 || groupingFactor > 1) {
      return { valid: false, error: 'Enter a supported phase, load type, installation method, and valid load factors.' };
    }
    const voltage = phase === 1 ? 230 : 400;
    const powerWatts = loadType === 'kw'
      ? loadValue * 1000
      : loadType === 'hp'
        ? loadValue * 746
        : loadValue * voltage * pf * (phase === 3 ? Math.sqrt(3) : 1);
    const diversifiedPower = powerWatts * diversity;
    const current = loadType === 'amps'
      ? loadValue * diversity
      : diversifiedPower / (phase === 1 ? voltage * pf : Math.sqrt(3) * voltage * pf);
    const derating = deratingFactors[installMethod] * ambientFactor * groupingFactor;
    if (!Number.isFinite(current) || !Number.isFinite(derating)) {
      return { valid: false, error: 'The calculated load exceeds the supported numeric range.' };
    }
    const selection = chooseCable(current, derating);
    const { cable, breakerRating } = selection;
    const actualCapacity = round(selection.adjustedCapacity, 1);
    const voltageDrop = round(cable.drop * current * cableLength / 1000);
    if (!Number.isFinite(voltageDrop)) {
      return { valid: false, error: 'The calculated voltage drop exceeds the supported numeric range.' };
    }
    return {
      valid: true,
      current: round(current),
      cable,
      breakerRating,
      voltageDrop,
      actualCapacity,
      withinCapacity: current <= selection.adjustedCapacity,
      protectionCoordinated: Boolean(breakerRating),
      methodLabel: { clipped: 'Clipped direct', conduit: 'In conduit', tray: 'Cable tray', ground: 'Direct ground' }[installMethod],
      derating,
      cableLength,
      voltageDropPercent: voltageDrop / voltage * 100,
      voltage
    };
  }

  function calculateScheduleSizing(input = {}) {
    const { rows, phase, method, rcd } = input || {};
    if (![1, 3].includes(phase) || !Object.hasOwn(deratingFactors, method) ||
      !['recommended', 'not-required'].includes(rcd) || !Array.isArray(rows) || rows.length === 0) {
      return { valid: false, error: 'Choose supported schedule options and add at least one load.' };
    }
    let connected = 0;
    let demand = 0;
    let apparentDemand = 0;
    const phaseLoads = { 'phase-a': 0, 'phase-b': 0, 'phase-c': 0 };
    const phaseApparentLoads = { 'phase-a': 0, 'phase-b': 0, 'phase-c': 0 };
    for (const row of rows) {
      if (!row || !Number.isFinite(row.load) || row.load <= 0 ||
        !Number.isFinite(row.quantity) || row.quantity < 1 || !Number.isInteger(row.quantity) ||
        !Number.isFinite(row.pf) || !Number.isFinite(row.diversity)) {
        return { valid: false, error: 'Check load schedule values and power factors.' };
      }
      const assignedPhase = row.phase || 'phase-a';
      if (row.pf <= 0 || row.pf > 1 || row.diversity <= 0 || row.diversity > 1 ||
        (phase === 3 && !Object.hasOwn(phaseLoads, assignedPhase))) {
        return { valid: false, error: 'Check load schedule values and power factors.' };
      }
      connected += row.load * row.quantity;
      const rowDemand = row.load * row.quantity * row.diversity;
      const rowApparentDemand = rowDemand / Math.max(row.pf, .01);
      demand += rowDemand;
      apparentDemand += rowApparentDemand;
      phaseLoads[assignedPhase] += rowDemand;
      phaseApparentLoads[assignedPhase] += rowApparentDemand;
      if (![connected, demand, apparentDemand, phaseLoads[assignedPhase], phaseApparentLoads[assignedPhase]].every(Number.isFinite)) {
        return { valid: false, error: 'The load schedule exceeds the supported numeric range.' };
      }
    }
    const voltage = phase === 3 ? 400 : 230;
    const current = apparentDemand * 1000 / (phase === 3 ? Math.sqrt(3) * voltage : voltage);
    const derating = deratingFactors[method];
    if (!Number.isFinite(current)) return { valid: false, error: 'The calculated schedule current exceeds the supported numeric range.' };
    const selection = chooseCable(current, derating);
    const { cable, breakerRating } = selection;
    const withinCapacity = current <= selection.adjustedCapacity;
    const coordinationOk = withinCapacity && Boolean(breakerRating);
    const phaseCurrents = Object.fromEntries(Object.entries(phaseApparentLoads).map(([name, load]) => [name, load * 1000 / 230]));
    const activePhaseCurrents = phase === 3 ? Object.values(phaseCurrents) : [current];
    const highestPhaseCurrent = Math.max(...activePhaseCurrents);
    const lowestPhaseCurrent = Math.min(...activePhaseCurrents);
    const averagePhaseCurrent = activePhaseCurrents.reduce((sum, value) => sum + value, 0) / activePhaseCurrents.length;
    const balancePercent = averagePhaseCurrent ? (highestPhaseCurrent - lowestPhaseCurrent) / averagePhaseCurrent * 100 : 0;
    const neutralCurrent = phase === 3
      ? Math.sqrt(
        Math.pow(phaseCurrents['phase-a'] - .5 * phaseCurrents['phase-b'] - .5 * phaseCurrents['phase-c'], 2) +
        Math.pow(Math.sqrt(3) / 2 * (phaseCurrents['phase-b'] - phaseCurrents['phase-c']), 2)
      )
      : 0;
    const phaseWarnings = phase === 3
      ? Object.entries(phaseCurrents).filter(([, value]) => value > cable.capacity * derating).map(([name]) => `${name} exceeds adjusted cable capacity`)
      : [];
    return {
      valid: true, 
      connected,
      demand,
      current,
      cable,
      breakerRating,
      deratedCapacity: selection.adjustedCapacity,
      withinCapacity,
      coordinationOk,
      rcdRecommended: rcd === 'recommended',
      needsReview: current > 125 || !coordinationOk || cable === cableOptions.at(-1) || balancePercent > 20 || phaseWarnings.length > 0,
      phaseLoads,
      phaseCurrents,
      neutralCurrent: round(neutralCurrent),
      balancePercent: round(balancePercent),
      phaseWarnings
    };
  }

  function calculateMotorDesign(input = {}) {
    const {
      powerKw, voltage = 400, powerFactor, efficiency, startingCurrentMultiple,
      cableLength = 50, installMethod, ambientFactor = 1, groupingFactor = 1
    } = input || {};
    if (!Number.isFinite(powerKw) || powerKw <= 0 || powerKw > 1000 ||
      ![380, 400, 415].includes(voltage) ||
      !Number.isFinite(powerFactor) || powerFactor <= 0 || powerFactor > 1 ||
      !Number.isFinite(efficiency) || efficiency <= 0 || efficiency > 1 ||
      !Number.isFinite(startingCurrentMultiple) || startingCurrentMultiple < 1 || startingCurrentMultiple > 20) {
      return { valid: false, error: 'Enter a supported motor rating, supply voltage, power factor, efficiency, and starting-current multiplier.' };
    }
    const current = powerKw * 1000 / (Math.sqrt(3) * voltage * powerFactor * efficiency);
    const startingCurrent = current * startingCurrentMultiple;
    if (!Number.isFinite(current) || !Number.isFinite(startingCurrent)) {
      return { valid: false, error: 'The calculated motor current exceeds the supported numeric range.' };
    }
    const cable = calculateLoadSizing({
      phase: 3,
      loadType: 'amps',
      loadValue: current,
      pf: 1,
      diversity: 1,
      installMethod,
      cableLength,
      ambientFactor,
      groupingFactor
    });
    if (!cable.valid) return cable;
    return {
      valid: true,
      powerKw,
      voltage,
      powerFactor,
      efficiency,
      current: round(current),
      startingCurrentMultiple,
      startingCurrent: round(startingCurrent),
      cable: cable.cable,
      breakerRating: cable.breakerRating,
      actualCapacity: cable.actualCapacity,
      withinCapacity: cable.withinCapacity,
      protectionCoordinated: cable.protectionCoordinated,
      voltageDrop: cable.voltageDrop,
      voltageDropPercent: cable.voltageDropPercent,
      cableLength,
      methodLabel: cable.methodLabel,
      derating: cable.derating
    };
  }

  function calculateLedResistor(input = {}) {
    const { supplyVoltage, ledVoltage, targetCurrentMa } = input || {};
    if (!Number.isFinite(supplyVoltage) || supplyVoltage <= 0 || supplyVoltage > 24 ||
      !Number.isFinite(ledVoltage) || ledVoltage <= 0 || ledVoltage > 5 ||
      ledVoltage >= supplyVoltage ||
      !Number.isFinite(targetCurrentMa) || targetCurrentMa < 1 || targetCurrentMa > 30) {
      return { valid: false, error: 'Use a 1–24 V supply, an LED drop below the supply and no greater than 5 V, and a target current of 1–30 mA.' };
    }
    const currentAmps = targetCurrentMa / 1000;
    const voltageAcrossResistor = supplyVoltage - ledVoltage;
    const minimumResistance = voltageAcrossResistor / currentAmps;
    const e12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
    let standardResistance = null;
    for (let decade = 1; decade <= 1e6 && standardResistance === null; decade *= 10) {
      standardResistance = e12.map(value => value * decade).find(value => value >= minimumResistance) || null;
    }
    if (!Number.isFinite(minimumResistance) || !standardResistance) {
      return { valid: false, error: 'The required resistor is outside the supported range.' };
    }
    const actualCurrentMa = voltageAcrossResistor / standardResistance * 1000;
    const resistorPower = voltageAcrossResistor ** 2 / standardResistance;
    const powerRating = [.125, .25, .5, 1, 2].find(rating => rating >= resistorPower * 2);
    if (![actualCurrentMa, resistorPower].every(Number.isFinite) || !powerRating) {
      return { valid: false, error: 'The calculated resistor dissipation exceeds the supported range.' };
    }
    return {
      valid: true,
      minimumResistance: round(minimumResistance, 1),
      standardResistance,
      actualCurrentMa: round(actualCurrentMa, 2),
      resistorPower: round(resistorPower, 4),
      recommendedPowerRating: powerRating
    };
  }

  function calculateTransistorBaseResistor(input = {}) {
    const { controlVoltage, baseEmitterVoltage, collectorCurrentMa, forcedBeta } = input || {};
    if (!Number.isFinite(controlVoltage) || controlVoltage < 1 || controlVoltage > 24 ||
      !Number.isFinite(baseEmitterVoltage) || baseEmitterVoltage < .5 || baseEmitterVoltage > 1.2 ||
      baseEmitterVoltage >= controlVoltage ||
      !Number.isFinite(collectorCurrentMa) || collectorCurrentMa < .1 || collectorCurrentMa > 1000 ||
      !Number.isFinite(forcedBeta) || forcedBeta < 5 || forcedBeta > 20) {
      return { valid: false, error: 'Use a 1–24 V control supply above the 0.5–1.2 V base-emitter drop, 0.1–1000 mA collector current, and forced beta from 5 to 20.' };
    }
    const requiredBaseCurrentMa = collectorCurrentMa / forcedBeta;
    const maximumResistance = (controlVoltage - baseEmitterVoltage) / (requiredBaseCurrentMa / 1000);
    const e12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
    let standardResistance = null;
    for (let decade = 1; decade <= 1e6; decade *= 10) {
      const candidates = e12.map(value => value * decade).filter(value => value <= maximumResistance);
      if (!candidates.length) break;
      standardResistance = candidates.at(-1);
    }
    if (!Number.isFinite(maximumResistance) || !standardResistance) {
      return { valid: false, error: 'The required base resistor is outside the supported range.' };
    }
    const actualBaseCurrentMa = (controlVoltage - baseEmitterVoltage) / standardResistance * 1000;
    const availableCollectorCurrentMa = actualBaseCurrentMa * forcedBeta;
    const resistorPower = (controlVoltage - baseEmitterVoltage) ** 2 / standardResistance;
    const powerRating = [.125, .25, .5, 1, 2].find(rating => rating >= resistorPower * 2);
    if (![actualBaseCurrentMa, availableCollectorCurrentMa, resistorPower].every(Number.isFinite) || !powerRating) {
      return { valid: false, error: 'The calculated base-drive resistor dissipation exceeds the supported range.' };
    }
    return {
      valid: true,
      maximumResistance: round(maximumResistance, 1),
      standardResistance,
      requiredBaseCurrentMa: round(requiredBaseCurrentMa, 3),
      actualBaseCurrentMa: round(actualBaseCurrentMa, 3),
      availableCollectorCurrentMa: round(availableCollectorCurrentMa, 2),
      resistorPower: round(resistorPower, 4),
      recommendedPowerRating: powerRating
    };
  }

  function calculateVoltageDivider(input = {}) {
    const { inputVoltage, upperResistance, lowerResistance } = input || {};
    if (!Number.isFinite(inputVoltage) || inputVoltage <= 0 || inputVoltage > 24 ||
      !Number.isFinite(upperResistance) || upperResistance < 100 || upperResistance > 1e6 ||
      !Number.isFinite(lowerResistance) || lowerResistance < 100 || lowerResistance > 1e6) {
      return { valid: false, error: 'Use a 1–24 V input and resistor values from 100 Ω to 1 MΩ.' };
    }
    const totalResistance = upperResistance + lowerResistance;
    const outputVoltage = inputVoltage * lowerResistance / totalResistance;
    const currentMa = inputVoltage / totalResistance * 1000;
    const upperPower = (inputVoltage - outputVoltage) ** 2 / upperResistance;
    const lowerPower = outputVoltage ** 2 / lowerResistance;
    if (![outputVoltage, currentMa, upperPower, lowerPower].every(Number.isFinite)) {
      return { valid: false, error: 'The divider result exceeds the supported numeric range.' };
    }
    return {
      valid: true,
      outputVoltage: round(outputVoltage, 3),
      currentMa: round(currentMa, 3),
      upperPowerMw: round(upperPower * 1000, 3),
      lowerPowerMw: round(lowerPower * 1000, 3),
      unloaded: true
    };
  }

  function calculateRcNetwork(input = {}) {
    const { resistance, capacitance } = input || {};
    if (!Number.isFinite(resistance) || resistance < 1000 || resistance > 1e6 ||
      !Number.isFinite(capacitance) || capacitance < 1e-9 || capacitance > 1e-3) {
      return { valid: false, error: 'Use resistance from 1 kΩ to 1 MΩ and capacitance from 1 nF to 1000 µF.' };
    }
    const timeConstant = resistance * capacitance;
    const cutoffFrequency = 1 / (2 * Math.PI * timeConstant);
    if (![timeConstant, cutoffFrequency].every(Number.isFinite)) {
      return { valid: false, error: 'The RC result exceeds the supported numeric range.' };
    }
    return {
      valid: true,
      timeConstant: round(timeConstant, 6),
      approximateSettlingTime: round(timeConstant * 5, 6),
      cutoffFrequency: round(cutoffFrequency, 3)
    };
  }

  function validatePlcProgram(program) {
    if (!program || !Array.isArray(program.rungs) || program.rungs.length < 1 || program.rungs.length > 8) {
      return { valid: false, error: 'A PLC program must contain between 1 and 8 rungs.' };
    }
    const coils = new Set();
    const timerTags = new Set();
    const counterTags = new Set();
    const analogOutputs = new Set();
    for (const rung of program.rungs) {
      if (!rung || !Array.isArray(rung.branches) || rung.branches.length < 1 || rung.branches.length > 4 ||
        typeof rung.coil !== 'string' || !digitalOutputs.has(rung.coil)) {
        return { valid: false, error: 'Each rung needs 1–4 branches and one valid output coil.' };
      }
      if (coils.has(rung.coil)) return { valid: false, error: `Output ${rung.coil} is assigned to more than one rung.` };
      coils.add(rung.coil);
      if (rung.timer && rung.counter) {
        return { valid: false, error: 'A rung can contain one timer or one counter, not both.' };
      }
      if (rung.timer) {
        if (!/^T\d{1,2}$/.test(rung.timer.tag) || !Number.isInteger(rung.timer.presetScans) ||
          rung.timer.presetScans < 1 || rung.timer.presetScans > 120 || timerTags.has(rung.timer.tag)) {
          return { valid: false, error: 'Timer tags must be unique and presets must be 1–120 scans.' };
        }
        timerTags.add(rung.timer.tag);
      }
      if (rung.counter) {
        if (!/^C\d{1,2}$/.test(rung.counter.tag) || !Number.isInteger(rung.counter.preset) ||
          rung.counter.preset < 1 || rung.counter.preset > 999 ||
          !digitalInputs.has(rung.counter.resetTag) || counterTags.has(rung.counter.tag)) {
          return { valid: false, error: 'Counter tags must be unique, presets 1–999, and reset from a digital input.' };
        }
        counterTags.add(rung.counter.tag);
      }
      if (rung.analogOutput) {
        if (rung.analogOutput.tag !== 'AQ0' || !Number.isFinite(rung.analogOutput.value) ||
          rung.analogOutput.value < 0 || rung.analogOutput.value > 100 || analogOutputs.has(rung.analogOutput.tag)) {
          return { valid: false, error: 'Analog output must be uniquely assigned AQ0 with a 0–100% setpoint.' };
        }
        analogOutputs.add(rung.analogOutput.tag);
      }
      for (const branch of rung.branches) {
        if (!Array.isArray(branch) || branch.length < 1 || branch.length > 6) {
          return { valid: false, error: 'Each ladder branch needs between 1 and 6 contacts.' };
        }
        for (const contact of branch) {
          if (!contact || typeof contact.tag !== 'string' ||
            !(digitalInputs.has(contact.tag) || digitalOutputs.has(contact.tag) || ['AI0', 'AI1'].includes(contact.tag) ||
              /^T\d{1,2}\.DN$/.test(contact.tag) || /^C\d{1,2}\.DN$/.test(contact.tag)) ||
            typeof contact.normallyClosed !== 'boolean') {
            return { valid: false, error: 'Contacts need a valid I/O tag and contact type.' };
          }
          if (contact.tag.startsWith('AI') && (!['gte', 'lte'].includes(contact.analogOperator) ||
            !Number.isFinite(contact.threshold) || contact.threshold < 0 || contact.threshold > 100)) {
            return { valid: false, error: 'Analog compare contacts need a >= or <= threshold from 0–100%.' };
          }
          if (contact.tag.startsWith('T') && !/^T\d{1,2}\.DN$/.test(contact.tag)) {
            return { valid: false, error: 'Timer contacts must use a .DN done bit.' };
          }
          if (contact.tag.startsWith('C') && !/^C\d{1,2}\.DN$/.test(contact.tag)) {
            return { valid: false, error: 'Counter contacts must use a .DN done bit.' };
          }
        }
      }
    }
    const validContacts = new Set([
      ...Array.from({ length: 100 }, (_, index) => `T${index}.DN`),
      ...Array.from({ length: 100 }, (_, index) => `C${index}.DN`)
    ]);
    const configuredTimers = new Set(program.rungs.filter(rung => rung.timer).map(rung => `${rung.timer.tag}.DN`));
    const configuredCounters = new Set(program.rungs.filter(rung => rung.counter).map(rung => `${rung.counter.tag}.DN`));
    for (const rung of program.rungs) for (const branch of rung.branches) for (const contact of branch) {
      if (validContacts.has(contact.tag) &&
        !configuredTimers.has(contact.tag) && !configuredCounters.has(contact.tag)) {
        return { valid: false, error: `Contact ${contact.tag} has no matching timer or counter instruction.` };
      }
    }
    return { valid: true };
  }

  function calculatePlcScan(program, inputImage = {}, previousOutputs = {}, runtimeState = {}, analogInputs = {}) {
    const validation = validatePlcProgram(program);
    if (!validation.valid) return validation;
    if (!inputImage || typeof inputImage !== 'object' || Array.isArray(inputImage) ||
      !previousOutputs || typeof previousOutputs !== 'object' || Array.isArray(previousOutputs) ||
      !runtimeState || typeof runtimeState !== 'object' || Array.isArray(runtimeState) ||
      !analogInputs || typeof analogInputs !== 'object' || Array.isArray(analogInputs)) {
      return { valid: false, error: 'PLC I/O images and runtime state must be objects.' };
    }
    if ([inputImage, previousOutputs].some(image =>
      Object.values(image).some(value => typeof value !== 'boolean'))) {
      return { valid: false, error: 'PLC input and output image values must be boolean.' };
    }
    if (Object.keys(inputImage).some(tag => !digitalInputs.has(tag)) ||
      Object.keys(previousOutputs).some(tag => !digitalOutputs.has(tag))) {
      return { valid: false, error: 'PLC digital I/O image contains an unsupported tag.' };
    }
    if (Object.entries(analogInputs).some(([tag, value]) =>
      !/^AI\d{1,2}$/.test(tag) || !Number.isFinite(value) || value < 0 || value > 100)) {
      return { valid: false, error: 'Analog input values must be tagged AI points from 0–100%.' };
    }
    if (runtimeState.timers && (typeof runtimeState.timers !== 'object' || Array.isArray(runtimeState.timers)) ||
      runtimeState.counters && (typeof runtimeState.counters !== 'object' || Array.isArray(runtimeState.counters))) {
      return { valid: false, error: 'PLC timer and counter state must be tag/value objects.' };
    }
    const timers = { ...(runtimeState.timers || {}) };
    const counters = { ...(runtimeState.counters || {}) };
    const analogOutputs = {};

    const outputs = { ...previousOutputs };
    const readContact = contact => {
      let signal;
      if (contact.tag.startsWith('I')) signal = inputImage[contact.tag] === true;
      else if (contact.tag.startsWith('Q')) signal = outputs[contact.tag] === true;
      else if (contact.tag.startsWith('AI')) {
        const value = analogInputs[contact.tag] || 0;
        signal = contact.analogOperator === 'gte' ? value >= contact.threshold : value <= contact.threshold;
      } else if (contact.tag.startsWith('T')) signal = timers[contact.tag.slice(0, -3)]?.done === true;
      else signal = (counters[contact.tag.slice(0, -3)]?.count || 0) >=
        (program.rungs.find(rung => rung.counter?.tag === contact.tag.slice(0, -3))?.counter.preset || Infinity);
      return contact.normallyClosed ? !signal : signal;
    };
    const rungStates = program.rungs.map(rung => {
      const branchResults = rung.branches.map(branch => ({
        energised: branch.every(readContact),
        contacts: branch.map(contact => ({
          tag: contact.tag,
          closed: readContact(contact),
          normallyClosed: contact.normallyClosed,
          ...(contact.tag.startsWith('AI')
            ? { value: analogInputs[contact.tag] || 0, operator: contact.analogOperator, threshold: contact.threshold }
            : {})
        }))
      }));
      const branches = branchResults.map(branch => branch.energised);
      const energised = branches.some(Boolean);
      outputs[rung.coil] = energised;
      let instruction = null;
      if (rung.timer) {
        const current = timers[rung.timer.tag] || { elapsedScans: 0, done: false };
        const priorScans = Number.isInteger(current.elapsedScans) && current.elapsedScans >= 0
          ? current.elapsedScans
          : 0;
        const elapsedScans = energised ? Math.min(rung.timer.presetScans, priorScans + 1) : 0;
        const done = elapsedScans >= rung.timer.presetScans;
        timers[rung.timer.tag] = { elapsedScans, done };
        instruction = { type: 'TON', tag: rung.timer.tag, elapsedScans, presetScans: rung.timer.presetScans, done };
      }
      if (rung.counter) {
        const current = counters[rung.counter.tag] || { count: 0, previousRung: false };
        const reset = inputImage[rung.counter.resetTag] === true;
        const priorCount = Number.isInteger(current.count) && current.count >= 0 ? current.count : 0;
        const priorRung = current.previousRung === true;
        const count = reset ? 0 : Math.min(rung.counter.preset, priorCount +
          (energised && !priorRung ? 1 : 0));
        const done = count >= rung.counter.preset;
        counters[rung.counter.tag] = { count, previousRung: energised };
        instruction = { type: 'CTU', tag: rung.counter.tag, count, preset: rung.counter.preset, reset, done };
      }
      if (rung.analogOutput) {
        analogOutputs[rung.analogOutput.tag] = energised ? rung.analogOutput.value : 0;
      }
      return {
        branches, branchResults, energised, coil: rung.coil, instruction,
        analogOutput: rung.analogOutput
          ? { tag: rung.analogOutput.tag, value: energised ? rung.analogOutput.value : 0 }
          : null
      };
    });
    const programOutputs = Object.fromEntries(program.rungs.map(rung => [rung.coil, outputs[rung.coil]]));
    return {
      valid: true, rungStates, outputs: programOutputs,
      runtimeState: { timers, counters }, analogOutputs
    };
  }

  function calculatePowerFactorCorrection(input) {
    const power = Number(input.power);
    const existingPf = Number(input.existingPf);
    const targetPf = Number(input.targetPf);
    const phase = Number(input.phase) === 3 ? 3 : 1;
    const voltage = Number(input.voltage) > 0 ? Number(input.voltage) : (phase === 3 ? 400 : 230);
    const valid = Number.isFinite(power) && power > 0 &&
      Number.isFinite(existingPf) && existingPf > 0 && existingPf <= 1 &&
      Number.isFinite(targetPf) && targetPf > 0 && targetPf <= 1 && targetPf >= existingPf;
    if (!valid) {
      return { valid: false, requiredKvar: 0, capacitorCurrent: 0, phase, voltage,
        message: 'Enter power > 0 and power factors in (0, 1] with target ≥ existing.' };
    }
    const phi1 = Math.acos(existingPf);
    const phi2 = Math.acos(targetPf);
    const requiredKvar = power * (Math.tan(phi1) - Math.tan(phi2));
    const capacitorCurrent = (requiredKvar * 1000) / (phase === 3 ? Math.sqrt(3) * voltage : voltage);
    return {
      valid: true, phase, voltage,
      existingPf: round(existingPf, 3), targetPf: round(targetPf, 3),
      requiredKvar: round(requiredKvar, 3),
      capacitorCurrent: round(capacitorCurrent, 3),
      message: `Add about ${round(requiredKvar, 2)} kVAr (${round(capacitorCurrent, 2)} A) to reach pf ${round(targetPf, 2)}.`
    };
  }

  function calculateEarthFaultLoop(input) {
    const ze = Number(input.ze);
    const r1 = Number(input.r1);
    const r2 = Number(input.r2);
    const breakerRating = Number(input.breakerRating);
    const u0 = Number(input.u0) > 0 ? Number(input.u0) : 230;
    const touchLimit = Number(input.touchVoltageLimit) > 0 ? Number(input.touchVoltageLimit) : 50;
    const numeric = [ze, r1, r2, breakerRating].every(Number.isFinite);
    const valid = numeric && ze >= 0 && r1 >= 0 && r2 >= 0 && breakerRating > 0;
    if (!valid) {
      return { valid: false, zs: 0, zsMax: 0, disconnectionCurrent: 0, touchVoltage: 0,
        withinLimit: false, message: 'Enter Ze, R1, R2 ≥ 0 and a breaker rating > 0.' };
    }
    const zs = ze + r1 + r2;
    const disconnectionCurrent = 5 * breakerRating;
    const zsMax = u0 / disconnectionCurrent;
    const withinLimit = zs <= zsMax;
    const touchVoltage = round(u0 * (r2 / (r1 + r2 + ze || 1)), 2);
    return {
      valid: true,
      zs: round(zs, 3), zsMax: round(zsMax, 3),
      disconnectionCurrent: round(disconnectionCurrent, 2),
      touchVoltage, touchLimit, withinLimit,
      message: withinLimit
        ? `Zs ${round(zs, 3)} Ω is within the ${round(zsMax, 3)} Ω limit for a ${breakerRating} A device.`
        : `Zs ${round(zs, 3)} Ω exceeds the ${round(zsMax, 3)} Ω limit — reduce loop impedance or up-rate protection.`
    };
  }

  function toCsv(rows) {
    const escapeCell = value => {
      const text = value === null || value === undefined ? '' : String(value);
      return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    return rows.map(row => row.map(escapeCell).join(',')).join('\r\n');
  }

  const inspectionTestSchedule = [
    { step: 1, test: 'Safe isolation & lockout/tagout', instrument: 'Approved voltage tester', acceptance: 'Proved dead on all conductors' },
    { step: 2, test: 'Continuity of protective conductors', instrument: 'Low-reading ohmmeter', acceptance: 'R1 + R2 consistent with design' },
    { step: 3, test: 'Continuity of ring final circuits', instrument: 'Low-reading ohmmeter', acceptance: 'r1 + r2 within expected range' },
    { step: 4, test: 'Insulation resistance', instrument: '500 V DC insulation tester', acceptance: '≥ 1 MΩ (per IEC 60364-6)' },
    { step: 5, test: 'Polarity', instrument: 'Tester / continuity', acceptance: 'Correct line & neutral at every point' },
    { step: 6, test: 'Earth electrode / Ze', instrument: 'Earth loop tester', acceptance: 'Ze consistent with utility value' },
    { step: 7, test: 'Earth fault loop impedance Zs', instrument: 'Loop impedance tester', acceptance: 'Zs ≤ table limit for the device' },
    { step: 8, test: 'Prospective fault current', instrument: 'PFC tester', acceptance: 'Within switchgear rating' },
    { step: 9, test: 'RCD operation & trip time', instrument: 'RCD tester', acceptance: 'Trips within required time at rated ΔI' },
    { step: 10, test: 'Functional test', instrument: 'Visual / operation', acceptance: 'All accessories operate correctly' }
  ];

  function calculateHarmonicDistortion(input) {
    const fundamental = Number(input.fundamental);
    const harmonics = Array.isArray(input.harmonics) ? input.harmonics.map(Number) : [];
    const valid = Number.isFinite(fundamental) && fundamental > 0 &&
      harmonics.length > 0 && harmonics.every(value => Number.isFinite(value) && value >= 0);
    if (!valid) {
      return { valid: false, thdPercent: 0, limitPercent: 5, withinLimit: false,
        message: 'Enter a fundamental > 0 and one or more harmonic magnitudes (≥ 0).' };
    }
    const sumSquares = harmonics.reduce((total, value) => total + value * value, 0);
    const thdPercent = (Math.sqrt(sumSquares) / fundamental) * 100;
    const limitPercent = 5;
    return {
      valid: true,
      thdPercent: round(thdPercent, 2), limitPercent,
      withinLimit: thdPercent <= limitPercent,
      message: thdPercent <= limitPercent
        ? `THD ${round(thdPercent, 2)}% is within the ${limitPercent}% classroom guideline.`
        : `THD ${round(thdPercent, 2)}% exceeds the ${limitPercent}% guideline — consider filtering.`
    };
  }

  function calculateVfdSavings(input) {
    const motorKw = Number(input.motorKw);
    const hours = Number(input.hoursPerYear);
    const load = Number(input.loadFraction);
    const tariff = Number(input.tariff) > 0 ? Number(input.tariff) : 50;
    const valid = Number.isFinite(motorKw) && motorKw > 0 &&
      Number.isFinite(hours) && hours > 0 &&
      Number.isFinite(load) && load > 0 && load <= 1;
    if (!valid) {
      return { valid: false, throttleKwh: 0, vfdKwh: 0, savedKwh: 0, savedCost: 0,
        message: 'Enter motor kW > 0, hours > 0 and a load fraction in (0, 1].' };
    }
    const throttlePower = motorKw * (0.25 + 0.75 * load);
    const vfdPower = motorKw * Math.pow(load, 3) / 0.95;
    const throttleKwh = throttlePower * hours;
    const vfdKwh = vfdPower * hours;
    const savedKwh = Math.max(0, throttleKwh - vfdKwh);
    return {
      valid: true,
      throttleKwh: round(throttleKwh, 1), vfdKwh: round(vfdKwh, 1),
      savedKwh: round(savedKwh, 1), savedCost: round(savedKwh * tariff, 2),
      message: `A VSD could save about ${round(savedKwh, 0)} kWh/year (~${round(savedKwh * tariff, 0)} currency units).`
    };
  }

  function calculatePvArray(input) {
    const panelW = Number(input.panelW);
    const panelCount = Number(input.panelCount);
    const peakSunHours = Number(input.peakSunHours);
    const loss = Number(input.systemLoss) > 0 ? Number(input.systemLoss) : 0.8;
    const dailyLoad = Number(input.dailyLoadKwh);
    const autonomy = Number(input.autonomyDays) > 0 ? Number(input.autonomyDays) : 1;
    const dod = Number(input.depthOfDischarge) > 0 && Number(input.depthOfDischarge) <= 1 ? Number(input.depthOfDischarge) : 0.5;
    const batteryKwh = Number(input.batteryKwh);
    const valid = [panelW, panelCount, peakSunHours, dailyLoad, batteryKwh].every(Number.isFinite) &&
      panelW > 0 && panelCount > 0 && peakSunHours > 0 && dailyLoad >= 0 && batteryKwh >= 0;
    if (!valid) {
      return { valid: false, arrayKwp: 0, dailyKwh: 0, requiredBatteryKwh: 0, batteryAdequate: false,
        message: 'Enter panel watts/count, peak sun hours, daily load and battery kWh.' };
    }
    const arrayKwp = (panelW * panelCount) / 1000;
    const dailyKwh = arrayKwp * peakSunHours * loss;
    const requiredBatteryKwh = (dailyLoad * autonomy) / dod;
    const batteryAdequate = batteryKwh + 1e-9 >= requiredBatteryKwh;
    return {
      valid: true,
      arrayKwp: round(arrayKwp, 3), dailyKwh: round(dailyKwh, 2),
      requiredBatteryKwh: round(requiredBatteryKwh, 2), batteryAdequate,
      generationAdequate: dailyKwh >= dailyLoad,
      message: `Array ${round(arrayKwp, 2)} kWp yields ~${round(dailyKwh, 1)} kWh/day; battery ${batteryAdequate ? 'meets' : 'is below'} the ${round(requiredBatteryKwh, 1)} kWh autonomy target.`
    };
  }

  function calculateEvCharging(input) {
    const chargerKw = Number(input.chargerKw);
    const count = Number(input.count);
    const diversity = Number(input.diversity);
    const supplyKva = Number(input.supplyKva);
    const pf = Number(input.pf) > 0 && Number(input.pf) <= 1 ? Number(input.pf) : 0.95;
    const valid = Number.isFinite(chargerKw) && chargerKw > 0 &&
      Number.isInteger(count) && count > 0 &&
      Number.isFinite(diversity) && diversity > 0 && diversity <= 1 &&
      Number.isFinite(supplyKva) && supplyKva > 0;
    if (!valid) {
      return { valid: false, demandKva: 0, withinSupply: false,
        message: 'Enter charger kW > 0, a whole count > 0, diversity in (0, 1] and supply kVA > 0.' };
    }
    const demandKw = chargerKw * count * diversity;
    const demandKva = demandKw / pf;
    const withinSupply = demandKva <= supplyKva;
    return {
      valid: true,
      demandKw: round(demandKw, 2), demandKva: round(demandKva, 2), supplyKva,
      withinSupply,
      message: withinSupply
        ? `EV demand ${round(demandKva, 1)} kVA is within the ${supplyKva} kVA supply.`
        : `EV demand ${round(demandKva, 1)} kVA exceeds the ${supplyKva} kVA supply — apply load management.`
    };
  }

  function calculateGenset(input) {
    const loadKva = Number(input.loadKva);
    const largestMotorStartKva = Number(input.largestMotorStartKva) > 0 ? Number(input.largestMotorStartKva) : 0;
    const margin = Number(input.margin) > 0 ? Number(input.margin) : 0.25;
    const valid = Number.isFinite(loadKva) && loadKva > 0;
    if (!valid) {
      return { valid: false, recommendedKva: 0, message: 'Enter the connected load in kVA (> 0).' };
    }
    const withMargin = loadKva * (1 + margin);
    const requiredKva = withMargin + largestMotorStartKva;
    const standardSizes = [5, 8, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 125, 150, 200, 250, 300, 350, 400, 500, 600, 800, 1000, 1250, 1500];
    const recommendedKva = standardSizes.find(size => size >= requiredKva) || Math.ceil(requiredKva / 100) * 100;
    return {
      valid: true,
      requiredKva: round(requiredKva, 2), recommendedKva,
      message: `Select at least a ${recommendedKva} kVA genset (${round(requiredKva, 1)} kVA required with ${round(margin * 100, 0)}% margin).`
    };
  }

  function scheduleReview(prior, rating, now) {
    const time = now ? new Date(now) : new Date();
    if (Number.isNaN(time.getTime())) {
      return { valid: false, repetitions: 0, interval: 0, ease: 2.5, dueAt: null,
        message: 'Provide a valid date/time.' };
    }
    const q = Number(rating);
    if (!Number.isFinite(q) || q < 0 || q > 5) {
      return { valid: false, repetitions: 0, interval: 0, ease: 2.5, dueAt: null,
        message: 'Rating must be between 0 and 5.' };
    }
    const prev = prior && typeof prior === 'object' ? prior : {};
    let ease = Number(prev.ease) > 0 ? Number(prev.ease) : 2.5;
    let interval = Number(prev.interval) > 0 ? Number(prev.interval) : 0;
    let repetitions = Number.isInteger(prev.repetitions) && prev.repetitions >= 0 ? prev.repetitions : 0;
    if (q < 3) {
      repetitions = 0;
      interval = 1;
    } else {
      if (repetitions === 0) interval = 1;
      else if (repetitions === 1) interval = 6;
      else interval = Math.round(interval * ease);
      ease = ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
      if (ease < 1.3) ease = 1.3;
      repetitions += 1;
    }
    const due = new Date(time.getTime() + interval * 86400000);
    return {
      valid: true, repetitions, interval, ease: round(ease, 2),
      dueAt: due.toISOString(),
      message: `Next review in ${interval} day${interval === 1 ? '' : 's'} (repetition ${repetitions}).`
    };
  }

  function assessArcFlashRisk(input) {
    const voltage = Number(input.voltage);
    const availableFaultCurrent = Number(input.availableFaultCurrent);
    const valid = Number.isFinite(voltage) && voltage > 0;
    if (!valid) {
      return { valid: false, shockHazard: false, arcFlashHazard: false, studyRequired: true,
        message: 'Enter the working voltage (> 0).' };
    }
    const shockHazard = voltage >= 50;
    const arcFlashHazard = voltage >= 50 && Number.isFinite(availableFaultCurrent) && availableFaultCurrent > 0;
    return {
      valid: true, shockHazard, arcFlashHazard, studyRequired: true,
      message: arcFlashHazard
        ? 'An arc-flash hazard exists. Incident energy and the arc-flash boundary require an IEEE 1584 / NFPA 70E study by a qualified engineer — this tool does not calculate a safe number.'
        : shockHazard
          ? 'Shock hazard present (≥ 50 V). Verify isolation and PPE; arc-flash study still required if fault current is available.'
          : 'Below 50 V the shock risk is lower, but a qualified assessment is still required before work.'
    };
  }

  const signalFeatureKeys = [
    'current_rms', 'current_crest', 'voltage_rms', 'voltage_sag',
    'vibration_rms', 'temperature_mean', 'temperature_spread'
  ];

  function parseSignalChannel(values, label) {
    const tokens = (Array.isArray(values) ? values.map(String) : String(values ?? '').split(/[,\s]+/))
      .map(token => token.trim())
      .filter(token => token !== '');
    if (!tokens.length || tokens.length > 100000) {
      throw new Error(`${label} must be a non-empty list of finite numbers.`);
    }
    const samples = tokens.map(Number);
    if (samples.some(value => !Number.isFinite(value))) {
      throw new Error(`${label} contains a value that is not a finite number.`);
    }
    return samples;
  }

  function mean(values) {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  function rms(values) {
    return Math.sqrt(mean(values.map(value => value * value)));
  }

  function engineerSignalFeatures(signals = {}) {
    const current = parseSignalChannel(signals.current, 'Current');
    const voltage = parseSignalChannel(signals.voltage, 'Voltage');
    const vibration = parseSignalChannel(signals.vibration, 'Vibration');
    const temperature = parseSignalChannel(signals.temperature, 'Temperature');
    const currentRms = rms(current);
    const voltageMean = mean(voltage);
    const currentPeak = Math.max(...current.map(Math.abs));
    const features = {
      current_rms: currentRms,
      current_crest: currentRms > 0 ? currentPeak / currentRms : 0,
      voltage_rms: rms(voltage),
      voltage_sag: voltageMean !== 0 ? (voltageMean - Math.min(...voltage)) / Math.abs(voltageMean) : 0,
      vibration_rms: rms(vibration),
      temperature_mean: mean(temperature),
      temperature_spread: Math.max(...temperature) - Math.min(...temperature)
    };
    return {
      valid: true,
      features: Object.fromEntries(signalFeatureKeys.map(key => [key, round(features[key], 6)]))
    };
  }

  function trainCentroidModel(examples) {
    if (!Array.isArray(examples) || examples.length < 2) {
      return { valid: false, message: 'Provide at least two labelled examples.' };
    }
    const grouped = new Map();
    for (const example of examples) {
      const label = example && example.label;
      const features = example && example.features;
      if (typeof label !== 'string' || !label.trim()) {
        return { valid: false, message: 'Every example needs a non-empty label.' };
      }
      if (!features || signalFeatureKeys.some(key => !Number.isFinite(Number(features[key])))) {
        return { valid: false, message: 'Every example needs all model features as finite numbers.' };
      }
      if (!grouped.has(label)) grouped.set(label, []);
      grouped.get(label).push(Object.fromEntries(signalFeatureKeys.map(key => [key, Number(features[key])])));
    }
    const classes = [...grouped.keys()];
    if (classes.length < 2) {
      return { valid: false, message: 'Provide examples for at least two different classes.' };
    }
    const centroids = {};
    const ranges = {};
    const all = [];
    grouped.forEach((rows, label) => {
      centroids[label] = Object.fromEntries(signalFeatureKeys.map(key => [key, mean(rows.map(row => row[key]))]));
      all.push(...rows);
    });
    signalFeatureKeys.forEach(key => {
      const values = all.map(row => row[key]);
      const min = Math.min(...values);
      const max = Math.max(...values);
      ranges[key] = { min, max, span: max - min || 1 };
    });
    return { valid: true, classes, centroids, ranges, featureKeys: signalFeatureKeys.slice() };
  }

  function classifySignal(model, features) {
    if (!model || model.valid !== true) {
      return { valid: false, message: 'Train the model before classifying.' };
    }
    if (!features || signalFeatureKeys.some(key => !Number.isFinite(Number(features[key])))) {
      return { valid: false, message: 'Provide all model features as finite numbers.' };
    }
    const normalize = (value, key) => (value - model.ranges[key].min) / model.ranges[key].span;
    const query = Object.fromEntries(signalFeatureKeys.map(key => [key, normalize(Number(features[key]), key)]));
    const distances = model.classes.map(label => {
      const centroid = model.centroids[label];
      const squared = signalFeatureKeys.reduce((sum, key) => {
        const delta = query[key] - normalize(centroid[key], key);
        return sum + delta * delta;
      }, 0);
      return { label, distance: Math.sqrt(squared) };
    });
    const weights = distances.map(entry => 1 / (entry.distance + 1e-6));
    const totalWeight = weights.reduce((sum, value) => sum + value, 0);
    const probabilities = {};
    distances.forEach((entry, index) => { probabilities[entry.label] = weights[index] / totalWeight; });
    const ranked = [...distances].sort((a, b) => a.distance - b.distance);
    const predicted = ranked[0].label;
    const runnerUp = ranked[1].label;
    const contributions = signalFeatureKeys.map(key => {
      const pullToWinner = (query[key] - normalize(model.centroids[runnerUp][key], key)) ** 2 -
        (query[key] - normalize(model.centroids[predicted][key], key)) ** 2;
      return { feature: key, value: round(pullToWinner, 6) };
    }).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    return {
      valid: true,
      predicted,
      confidence: probabilities[predicted],
      probabilities: Object.fromEntries(Object.entries(probabilities).map(([label, value]) => [label, round(value, 6)])),
      contributions
    };
  }

  function evaluateChallenge(scenarios, responses) {
    const list = Array.isArray(scenarios) ? scenarios : [];
    const answers = responses && typeof responses === 'object' ? responses : {};
    let correct = 0;
    let streak = 0;
    let bestStreak = 0;
    list.forEach(scenario => {
      const isCorrect = answers[scenario.id] === scenario.answer;
      if (isCorrect) {
        correct += 1;
        streak += 1;
        bestStreak = Math.max(bestStreak, streak);
      } else {
        streak = 0;
      }
    });
    const total = list.length;
    const accuracy = total ? correct / total : 0;
    return {
      valid: total > 0,
      correct,
      total,
      accuracy: round(accuracy, 4),
      score: round(accuracy * 100, 1),
      streak,
      bestStreak
    };
  }

  const transformerRatings = [5, 7.5, 10, 15, 20, 25, 30, 40, 50, 63, 75, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500];
  const upsRatings = [1, 2, 3, 5, 6, 10, 15, 20, 30, 40, 50, 60, 80, 100, 120, 160, 200];

  function nextStandard(value, ratings) {
    return ratings.find(rating => rating >= value) || ratings[ratings.length - 1];
  }

  function calculateTransformerSizing(input = {}) {
    const loadKva = Number(input.loadKva);
    const ambientC = Number(input.ambientC ?? 30);
    const altitudeM = Number(input.altitudeM ?? 1000);
    const harmonicFactor = Number(input.harmonicFactor ?? 1);
    const growth = Number(input.growth ?? 0);
    const valid = Number.isFinite(loadKva) && loadKva > 0 &&
      Number.isFinite(ambientC) && Number.isFinite(altitudeM) &&
      Number.isFinite(harmonicFactor) && harmonicFactor >= 1 && Number.isFinite(growth) && growth >= 0;
    if (!valid) {
      return { valid: false, message: 'Enter a positive load, and factors within range (harmonic ≥ 1, growth ≥ 0).' };
    }
    const ambientFactor = ambientC > 30 ? Math.max(0.5, 1 - 0.01 * (ambientC - 30)) : 1;
    const altitudeFactor = altitudeM > 1000 ? Math.max(0.5, 1 - 0.0003 * (altitudeM - 1000)) : 1;
    const deratedRequired = loadKva * (1 + growth) * harmonicFactor / (ambientFactor * altitudeFactor);
    const recommendedKva = nextStandard(deratedRequired, transformerRatings);
    return {
      valid: true,
      ambientFactor: round(ambientFactor, 3),
      altitudeFactor: round(altitudeFactor, 3),
      requiredKva: round(deratedRequired, 2),
      recommendedKva,
      message: `Select at least a ${recommendedKva} kVA transformer (${round(deratedRequired, 1)} kVA required after ambient, altitude, harmonic and growth factors).`
    };
  }

  function calculateUpsSizing(input = {}) {
    const loadW = Number(input.loadW);
    const pf = Number(input.pf ?? 0.9);
    const efficiency = Number(input.efficiency ?? 0.9);
    const autonomyMinutes = Number(input.autonomyMinutes ?? 10);
    const batteryVoltage = Number(input.batteryVoltage ?? 48);
    const batteryAh = Number(input.batteryAh ?? 100);
    const depthOfDischarge = Number(input.depthOfDischarge ?? 0.8);
    const valid = Number.isFinite(loadW) && loadW > 0 &&
      Number.isFinite(pf) && pf > 0 && pf <= 1 &&
      Number.isFinite(efficiency) && efficiency > 0 && efficiency <= 1 &&
      Number.isFinite(autonomyMinutes) && autonomyMinutes > 0 &&
      Number.isFinite(batteryVoltage) && batteryVoltage > 0 &&
      Number.isFinite(batteryAh) && batteryAh > 0 &&
      Number.isFinite(depthOfDischarge) && depthOfDischarge > 0 && depthOfDischarge <= 1;
    if (!valid) {
      return { valid: false, message: 'Enter a positive load and ratios within range (pf, efficiency, DoD ≤ 1).' };
    }
    const loadVa = loadW / pf;
    const recommendedUpsKva = nextStandard(loadVa / 1000, upsRatings);
    const energyWh = loadW * (autonomyMinutes / 60) / (efficiency * depthOfDischarge);
    const requiredBatteryAh = energyWh / batteryVoltage;
    const strings = Math.ceil(requiredBatteryAh / batteryAh);
    return {
      valid: true,
      loadVa: round(loadVa, 1),
      recommendedUpsKva,
      requiredBatteryAh: round(requiredBatteryAh, 1),
      strings,
      message: `Use at least a ${recommendedUpsKva} kVA UPS and ${strings} × ${batteryAh} Ah battery string(s) for ${autonomyMinutes} min autonomy.`
    };
  }

  function fitLinearRegression(points) {
    const pairs = (Array.isArray(points) ? points : [])
      .map(pair => [Number(pair[0]), Number(pair[1])])
      .filter(pair => Number.isFinite(pair[0]) && Number.isFinite(pair[1]));
    const n = pairs.length;
    if (n < 2) return { valid: false, message: 'Provide at least two finite [x, y] points.' };
    const meanX = pairs.reduce((sum, pair) => sum + pair[0], 0) / n;
    const meanY = pairs.reduce((sum, pair) => sum + pair[1], 0) / n;
    let sxx = 0;
    let sxy = 0;
    pairs.forEach(([x, y]) => { sxx += (x - meanX) ** 2; sxy += (x - meanX) * (y - meanY); });
    if (sxx === 0) return { valid: false, message: 'The x values must not all be identical.' };
    const slope = sxy / sxx;
    const intercept = meanY - slope * meanX;
    let ssTot = 0;
    let ssRes = 0;
    pairs.forEach(([x, y]) => {
      ssTot += (y - meanY) ** 2;
      ssRes += (y - (slope * x + intercept)) ** 2;
    });
    const r2 = ssTot === 0 ? 1 : 1 - ssRes / ssTot;
    return { valid: true, n, slope, intercept, r2 };
  }

  function predictLinear(model, x) {
    if (!model || model.valid !== true || !Number.isFinite(Number(x))) {
      return { valid: false, message: 'Fit the model and provide a finite x.' };
    }
    return { valid: true, y: model.slope * Number(x) + model.intercept };
  }

  function softmax(scores) {
    const max = Math.max(...scores);
    const exps = scores.map(score => Math.exp(score - max));
    const sum = exps.reduce((total, value) => total + value, 0) || 1;
    return exps.map(value => value / sum);
  }

  function trainSoftmaxClassifier(X, y, options = {}) {
    const epochs = Number.isFinite(options.epochs) ? Math.max(1, Math.floor(options.epochs)) : 200;
    const lr = Number.isFinite(options.lr) ? options.lr : 0.1;
    const rows = Array.isArray(X) ? X : [];
    const labels = Array.isArray(y) ? y : [];
    if (!rows.length || rows.length !== labels.length) {
      return { valid: false, message: 'Provide matching feature rows and labels.' };
    }
    const d = Array.isArray(rows[0]) ? rows[0].length : 0;
    if (d === 0 || rows.some(row => !Array.isArray(row) || row.length !== d || row.some(v => !Number.isFinite(Number(v))))) {
      return { valid: false, message: 'Every row must have the same number of finite features.' };
    }
    const classes = Math.max(...labels.map(Number)) + 1;
    if (!Number.isFinite(classes) || classes < 2 || labels.some(label => !Number.isInteger(Number(label)) || label < 0)) {
      return { valid: false, message: 'Labels must be non-negative integers with at least two classes.' };
    }
    const weights = Array.from({ length: classes }, () => new Array(d).fill(0));
    const bias = new Array(classes).fill(0);
    for (let epoch = 0; epoch < epochs; epoch++) {
      for (let i = 0; i < rows.length; i++) {
        const xi = rows[i].map(Number);
        const logits = weights.map((row, c) => row.reduce((sum, w, j) => sum + w * xi[j], bias[c]));
        const probs = softmax(logits);
        probs[Number(labels[i])] -= 1;
        for (let c = 0; c < classes; c++) {
          bias[c] -= lr * probs[c];
          for (let j = 0; j < d; j++) weights[c][j] -= lr * probs[c] * xi[j];
        }
      }
    }
    return { valid: true, classes, d, weights, bias, epochs, lr };
  }

  function predictSoftmax(model, x) {
    if (!model || model.valid !== true || !Array.isArray(x) || x.length !== model.d || x.some(v => !Number.isFinite(Number(v)))) {
      return { valid: false, message: 'Provide a feature vector matching the trained model.' };
    }
    const xi = x.map(Number);
    const logits = model.weights.map((row, c) => row.reduce((sum, w, j) => sum + w * xi[j], model.bias[c]));
    const probs = softmax(logits);
    const ranked = probs.map((p, c) => ({ c, p })).sort((a, b) => b.p - a.p);
    const predicted = ranked[0].c;
    const runnerUp = ranked[1].c;
    const contributions = [];
    for (let j = 0; j < model.d; j++) {
      contributions.push({ feature: j, value: (model.weights[predicted][j] - model.weights[runnerUp][j]) * xi[j] });
    }
    contributions.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    return { valid: true, predicted, probabilities: probs, contributions };
  }

  function fitGaussianModel(rows) {
    const data = (Array.isArray(rows) ? rows : [])
      .map(row => (Array.isArray(row) ? row.map(Number) : null))
      .filter(row => row && row.every(Number.isFinite));
    const n = data.length;
    if (n < 2) return { valid: false, message: 'Provide at least two finite feature rows.' };
    const d = data[0].length;
    if (d === 0 || data.some(row => row.length !== d)) {
      return { valid: false, message: 'Every row must have the same number of features.' };
    }
    const mean = new Array(d).fill(0);
    data.forEach(row => row.forEach((value, j) => { mean[j] += value / n; }));
    const variance = new Array(d).fill(0);
    data.forEach(row => row.forEach((value, j) => { variance[j] += (value - mean[j]) ** 2 / n; }));
    return { valid: true, n, d, mean, variance };
  }

  function anomalyScore(model, x, options = {}) {
    const threshold = Number.isFinite(options.threshold) ? options.threshold : 9;
    if (!model || model.valid !== true || !Array.isArray(x) || x.length !== model.d || x.some(v => !Number.isFinite(Number(v)))) {
      return { valid: false, message: 'Provide a feature vector matching the fitted model.' };
    }
    const contributions = x.map((value, j) => {
      const variance = model.variance[j] > 0 ? model.variance[j] : 1;
      return { feature: j, value: (value - model.mean[j]) ** 2 / variance };
    });
    const score = contributions.reduce((sum, item) => sum + item.value, 0) / model.d;
    contributions.sort((a, b) => b.value - a.value);
    return { valid: true, score, threshold, anomaly: score > threshold, contributions };
  }

  function movingAverageForecast(series, window, horizon) {
    const values = (Array.isArray(series) ? series : []).map(Number);
    const w = Math.max(1, Math.floor(Number(window) || 1));
    const h = Math.max(1, Math.floor(Number(horizon) || 1));
    if (values.length < w || values.some(value => !Number.isFinite(value))) {
      return { valid: false, message: `Provide at least ${w} finite values.` };
    }
    const history = values.slice();
    const forecasts = [];
    for (let step = 0; step < h; step++) {
      const slice = history.slice(history.length - w);
      const next = slice.reduce((sum, value) => sum + value, 0) / w;
      forecasts.push(next);
      history.push(next);
    }
    let mae = 0;
    let counted = 0;
    for (let t = w; t < values.length; t++) {
      const slice = values.slice(t - w, t);
      const fitted = slice.reduce((sum, value) => sum + value, 0) / w;
      mae += Math.abs(values[t] - fitted);
      counted++;
    }
    return { valid: true, window: w, horizon: h, forecasts, mae: counted ? mae / counted : 0 };
  }

  function holtLinearForecast(series, options = {}) {
    const values = (Array.isArray(series) ? series : []).map(Number);
    const alpha = Number.isFinite(options.alpha) ? Math.min(1, Math.max(0, options.alpha)) : 0.5;
    const beta = Number.isFinite(options.beta) ? Math.min(1, Math.max(0, options.beta)) : 0.3;
    const horizon = Math.max(1, Math.floor(Number(options.horizon) || 1));
    if (values.length < 2 || values.some(value => !Number.isFinite(value))) {
      return { valid: false, message: 'Provide at least two finite values.' };
    }
    let level = values[0];
    let trend = values[1] - values[0];
    for (let t = 1; t < values.length; t++) {
      const prevLevel = level;
      level = alpha * values[t] + (1 - alpha) * (level + trend);
      trend = beta * (level - prevLevel) + (1 - beta) * trend;
    }
    const forecasts = [];
    for (let step = 1; step <= horizon; step++) forecasts.push(level + step * trend);
    return { valid: true, level, trend, horizon, forecasts };
  }

  function trainMlpClassifier(X, y, options = {}) {
    const hidden = Math.max(1, Math.floor(Number(options.hidden) || 4));
    const epochs = Number.isFinite(options.epochs) ? Math.max(1, Math.floor(options.epochs)) : 500;
    const lr = Number.isFinite(options.lr) ? options.lr : 0.1;
    const rows = Array.isArray(X) ? X : [];
    const labels = Array.isArray(y) ? y : [];
    if (!rows.length || rows.length !== labels.length) {
      return { valid: false, message: 'Provide matching feature rows and labels.' };
    }
    const d = Array.isArray(rows[0]) ? rows[0].length : 0;
    if (d === 0 || rows.some(row => !Array.isArray(row) || row.length !== d || row.some(v => !Number.isFinite(Number(v))))) {
      return { valid: false, message: 'Every row must have the same number of finite features.' };
    }
    const classes = Math.max(...labels.map(Number)) + 1;
    if (!Number.isFinite(classes) || classes < 2 || labels.some(label => !Number.isInteger(Number(label)) || label < 0)) {
      return { valid: false, message: 'Labels must be non-negative integers with at least two classes.' };
    }
    const W1 = Array.from({ length: hidden }, (_, h) => Array.from({ length: d }, (_, j) => 0.1 * Math.sin((h + 1) * (j + 1) + 1)));
    const b1 = new Array(hidden).fill(0);
    const W2 = Array.from({ length: classes }, (_, c) => Array.from({ length: hidden }, (_, h) => 0.1 * Math.cos((c + 1) * (h + 1) + 1)));
    const b2 = new Array(classes).fill(0);
    const forward = xi => {
      const z1 = W1.map((row, h) => row.reduce((sum, w, j) => sum + w * xi[j], b1[h]));
      const a1 = z1.map(Math.tanh);
      const logits = W2.map((row, c) => row.reduce((sum, w, h) => sum + w * a1[h], b2[c]));
      return { z1, a1, probs: softmax(logits) };
    };
    for (let epoch = 0; epoch < epochs; epoch++) {
      for (let i = 0; i < rows.length; i++) {
        const xi = rows[i].map(Number);
        const { z1, a1, probs } = forward(xi);
        const dLogits = probs.slice();
        dLogits[Number(labels[i])] -= 1;
        const dW2 = W2.map((row, c) => row.map((_, h) => dLogits[c] * a1[h]));
        const db2 = dLogits.slice();
        const da1 = new Array(hidden).fill(0);
        for (let c = 0; c < classes; c++) for (let h = 0; h < hidden; h++) da1[h] += W2[c][h] * dLogits[c];
        const dz1 = da1.map((value, h) => value * (1 - a1[h] * a1[h]));
        const dW1 = W1.map((row, h) => row.map((_, j) => dz1[h] * xi[j]));
        const db1 = dz1.slice();
        for (let c = 0; c < classes; c++) { b2[c] -= lr * db2[c]; for (let h = 0; h < hidden; h++) W2[c][h] -= lr * dW2[c][h]; }
        for (let h = 0; h < hidden; h++) { b1[h] -= lr * db1[h]; for (let j = 0; j < d; j++) W1[h][j] -= lr * dW1[h][j]; }
        void z1;
      }
    }
    return { valid: true, d, classes, hidden, W1, b1, W2, b2, epochs, lr };
  }

  function predictMlp(model, x) {
    if (!model || model.valid !== true || !Array.isArray(x) || x.length !== model.d || x.some(v => !Number.isFinite(Number(v)))) {
      return { valid: false, message: 'Provide a feature vector matching the trained model.' };
    }
    const xi = x.map(Number);
    const z1 = model.W1.map((row, h) => row.reduce((sum, w, j) => sum + w * xi[j], model.b1[h]));
    const a1 = z1.map(Math.tanh);
    const logits = model.W2.map((row, c) => row.reduce((sum, w, h) => sum + w * a1[h], model.b2[c]));
    const probs = softmax(logits);
    const predicted = probs.indexOf(Math.max(...probs));
    const dLogits = new Array(model.classes).fill(0);
    dLogits[predicted] = 1;
    const da1 = new Array(model.hidden).fill(0);
    for (let c = 0; c < model.classes; c++) for (let h = 0; h < model.hidden; h++) da1[h] += model.W2[c][h] * dLogits[c];
    const dz1 = da1.map((value, h) => value * (1 - a1[h] * a1[h]));
    const gradX = new Array(model.d).fill(0);
    for (let h = 0; h < model.hidden; h++) for (let j = 0; j < model.d; j++) gradX[j] += model.W1[h][j] * dz1[h];
    const contributions = gradX.map((g, j) => ({ feature: j, value: g * xi[j] })).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    return { valid: true, predicted, probabilities: probs, contributions };
  }

  function seededShuffle(array, seed) {
    let state = (Number(seed) >>> 0) || 1;
    const result = array.slice();
    for (let i = result.length - 1; i > 0; i--) {
      state = (state * 1664525 + 1013904223) >>> 0;
      const j = state % (i + 1);
      const tmp = result[i];
      result[i] = result[j];
      result[j] = tmp;
    }
    return result;
  }

  function trainTestSplit(X, y, testFraction = 0.25, seed = 1) {
    const rows = Array.isArray(X) ? X : [];
    const labels = Array.isArray(y) ? y : [];
    const fraction = Number.isFinite(testFraction) ? Math.min(0.9, Math.max(0.05, testFraction)) : 0.25;
    if (!rows.length || rows.length !== labels.length) {
      return { valid: false, message: 'Provide matching feature rows and labels.' };
    }
    const order = seededShuffle(rows.map((_, index) => index), seed);
    const testCount = Math.max(1, Math.round(rows.length * fraction));
    const testIdx = new Set(order.slice(0, testCount));
    const trainX = [];
    const trainY = [];
    const testX = [];
    const testY = [];
    rows.forEach((row, index) => {
      if (testIdx.has(index)) { testX.push(row); testY.push(labels[index]); }
      else { trainX.push(row); trainY.push(labels[index]); }
    });
    if (!trainX.length || !testX.length || new Set(trainY).size < 2) {
      return { valid: false, message: 'The split must leave at least two classes in the training set.' };
    }
    return { valid: true, trainX, trainY, testX, testY, testCount: testX.length };
  }

  function confusionMatrix(yTrue, yPred, classes) {
    const k = Number.isFinite(classes) ? classes : (Math.max(...yTrue, ...yPred) + 1);
    const matrix = Array.from({ length: k }, () => new Array(k).fill(0));
    yTrue.forEach((label, index) => {
      const t = Number(label);
      const p = Number(yPred[index]);
      if (t >= 0 && t < k && p >= 0 && p < k) matrix[t][p] += 1;
    });
    return { valid: true, classes: k, matrix };
  }

  function classificationReport(yTrue, yPred, classes) {
    const cm = confusionMatrix(yTrue, yPred, classes);
    if (!cm.valid) return cm;
    const k = cm.classes;
    const perClass = [];
    let correct = 0;
    for (let c = 0; c < k; c++) {
      const tp = cm.matrix[c][c];
      let fp = 0;
      let fn = 0;
      for (let r = 0; r < k; r++) {
        if (r !== c) fp += cm.matrix[r][c];
        if (r !== c) fn += cm.matrix[c][r];
      }
      const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
      const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
      const f1 = precision + recall === 0 ? 0 : 2 * precision * recall / (precision + recall);
      perClass.push({ class: c, precision, recall, f1, support: tp + fn });
      correct += tp;
    }
    let grand = 0;
    cm.matrix.forEach(row => row.forEach(value => { grand += value; }));
    const accuracy = grand ? correct / grand : 0;
    const macro = perClass.reduce((acc, item) => {
      acc.precision += item.precision / k;
      acc.recall += item.recall / k;
      acc.f1 += item.f1 / k;
      return acc;
    }, { precision: 0, recall: 0, f1: 0 });
    return {
      valid: true,
      classes: k,
      accuracy,
      macro: { precision: macro.precision, recall: macro.recall, f1: macro.f1 },
      perClass,
      confusion: cm.matrix
    };
  }

  function standardsEvidenceStatus(review) {
    const source = review && typeof review === 'object' && !Array.isArray(review) ? review : {};
    const checks = Array.isArray(source.checks) ? source.checks : [];
    const resolvedStatuses = ['reviewed-acceptable', 'action-required', 'not-applicable'];
    const completeBasis = Boolean(source.jurisdiction && source.standard && source.edition);
    const completeReviewer = Boolean(source.reviewerName && source.reviewerQualification &&
      source.reviewerAuthorizationReference && source.reviewDate && source.reviewerDeclaration);
    const missing = [];
    if (!completeBasis) missing.push('standards basis (jurisdiction, standard, edition)');
    if (!completeReviewer) missing.push('reviewer record (name, qualification, authorization reference, review date, declaration)');
    if (!checks.length) missing.push('topic outcomes (none recorded)');
    checks.forEach((item, index) => {
      if (!resolvedStatuses.includes(item?.status)) {
        missing.push(`topic outcome not recorded: ${item?.id || `topic ${index + 1}`}`);
      }
    });
    return {
      completeBasis,
      completeReviewer,
      topicsTotal: checks.length,
      topicsResolved: checks.filter(item => resolvedStatuses.includes(item?.status)).length,
      awaitingEvidence: checks.filter(item => item?.status === 'awaiting-evidence').length,
      actionRequired: checks.filter(item => item?.status === 'action-required').length,
      missing,
      ready: missing.length === 0
    };
  }

  function parseLoadScheduleCsv(text) {
    const source = String(text || '').replace(/^\uFEFF/, '');
    const lines = source.split(/\r\n|\n|\r/).filter(line => line.trim().length);
    const splitLine = line => {
      const cells = [];
      let cell = '';
      let quoted = false;
      for (let index = 0; index < line.length; index++) {
        const character = line[index];
        if (quoted) {
          if (character === '"' && line[index + 1] === '"') { cell += '"'; index++; }
          else if (character === '"') quoted = false;
          else cell += character;
        } else if (character === '"') quoted = true;
        else if (character === ',' || character === ';' || character === '\t') { cells.push(cell); cell = ''; }
        else cell += character;
      }
      cells.push(cell);
      return cells.map(value => value.trim());
    };
    if (!lines.length) return { rows: [], errors: ['The CSV file is empty.'] };
    const headers = splitLine(lines[0]).map(header => header.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const column = (...names) => headers.findIndex(header => names.includes(header));
    const columns = {
      name: column('circuit', 'name', 'description', 'load', 'item'),
      load: column('loadkw', 'kw', 'powerkw', 'power', 'kwload'),
      quantity: column('qty', 'quantity', 'count', 'units'),
      pf: column('pf', 'powerfactor'),
      diversity: column('diversity', 'diversityfactor', 'df'),
      phase: column('phase', 'ph')
    };
    const hasHeader = columns.name >= 0 || columns.load >= 0;
    const errors = [];
    const rows = [];
    const start = hasHeader ? 1 : 0;
    for (let index = start; index < lines.length && rows.length < 200; index++) {
      const cells = splitLine(lines[index]);
      const value = (key, position) => {
        if (hasHeader) {
          const columnIndex = columns[key];
          return columnIndex >= 0 && columnIndex < cells.length ? cells[columnIndex] : '';
        }
        return cells[position] || '';
      };
      const load = Number(value('load', 1));
      if (!Number.isFinite(load) || load < 0) {
        errors.push(`Row ${index + 1}: load must be 0 or more kW.`);
        continue;
      }
      const pfRaw = Number(value('pf', 3));
      const diversityRaw = Number(value('diversity', 4));
      const phaseText = String(value('phase', 5) || 'a').toLowerCase();
      rows.push({
        name: (value('name', 0) || `Circuit ${rows.length + 1}`).slice(0, 60),
        load,
        quantity: Math.max(1, Math.floor(Number(value('quantity', 2)) || 1)),
        pf: Number.isFinite(pfRaw) && pfRaw > 0 && pfRaw <= 1 ? pfRaw : .9,
        diversity: Number.isFinite(diversityRaw) && diversityRaw > 0 && diversityRaw <= 1 ? diversityRaw : .8,
        phase: /b/.test(phaseText) ? 'phase-b' : /c/.test(phaseText) ? 'phase-c' : 'phase-a'
      });
    }
    if (lines.length - start > 200) errors.push('Only the first 200 rows were imported.');
    return { rows, errors };
  }

  function scoreAssessment(questions, answers) {
    const list = Array.isArray(questions) ? questions : [];
    const perQuestion = list.map((question, index) => Array.isArray(answers) && answers[index] === question.answer);
    const correct = perQuestion.filter(Boolean).length;
    return {
      correct,
      total: list.length,
      percent: list.length ? Math.round(correct / list.length * 100) : 0,
      perQuestion
    };
  }

  function selectReviewQueue(items, now) {
    const nowMs = Number.isFinite(now) ? now : Date.now();
    const dayMs = 86400000;
    const due = [];
    (Array.isArray(items) ? items : []).forEach(item => {
      if (!item || typeof item.key !== 'string') return;
      const reviewedAt = Date.parse(item.reviewedAt || '');
      const completedAt = Date.parse(item.completedAt || '');
      const lastTouch = Math.max(
        Number.isFinite(reviewedAt) ? reviewedAt : 0,
        Number.isFinite(completedAt) ? completedAt : 0
      );
      let reason = null;
      if (!item.completed) reason = (Number(item.attempts) || 0) > 0 ? 'In progress' : 'Not started';
      else if (!lastTouch || nowMs - lastTouch >= 7 * dayMs) reason = 'Due for review';
      if (!reason) return;
      due.push({
        ...item,
        reason,
        ageDays: lastTouch ? Math.floor((nowMs - lastTouch) / dayMs) : null,
        lastTouch
      });
    });
    return due.sort((left, right) => {
      if (Boolean(left.completed) !== Boolean(right.completed)) return left.completed ? 1 : -1;
      return left.lastTouch - right.lastTouch;
    });
  }

  function encodeProjectBundle(project) {
    const json = JSON.stringify(project);
    if (typeof Buffer !== 'undefined') return Buffer.from(json, 'utf8').toString('base64url');
    return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeProjectBundle(encoded) {
    const text = String(encoded || '').trim();
    if (!text || text.length > 200000) throw new Error('Shared project link is empty or too large.');
    const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
    const json = typeof Buffer !== 'undefined'
      ? Buffer.from(base64, 'base64').toString('utf8')
      : decodeURIComponent(escape(atob(base64)));
    const project = JSON.parse(json);
    if (!project || typeof project !== 'object' || Array.isArray(project) ||
      !Array.isArray(project.rows) || !project.circuit || typeof project.name !== 'string') {
      throw new Error('Shared project link does not contain a valid project.');
    }
    return project;
  }

  function calculateDcCircuit(input = {}) {
    const { config, resistors, voltage } = input || {};
    if (!Array.isArray(resistors) || resistors.length < 2 || resistors.length > 8 ||
      !resistors.every(r => Number.isFinite(r) && r > 0 && r <= 1e6)) {
      return { valid: false, error: 'Enter 2–8 resistor values, each above 0 Ω and up to 1 MΩ.' };
    }
    let equivalent;
    if (config === 'series') equivalent = resistors.reduce((sum, r) => sum + r, 0);
    else if (config === 'parallel') equivalent = 1 / resistors.reduce((sum, r) => sum + 1 / r, 0);
    else return { valid: false, error: 'Use config "series" or "parallel".' };
    const result = { valid: true, config, equivalentResistance: round(equivalent, 2), totalResistors: resistors.length };
    if (Number.isFinite(voltage) && voltage > 0) {
      result.totalCurrent = round(voltage / equivalent, 4);
      result.totalPower = round(voltage ** 2 / equivalent, 2);
      result.perResistor = resistors.map(r => ({ resistance: r, current: round(voltage / r, 4), power: round(voltage ** 2 / r, 2) }));
    }
    return result;
  }

  function calculateLightingDesign(input = {}) {
    const { roomLength, roomWidth, targetIlluminance, luminaireLumens, utilizationFactor, maintenanceFactor } = input || {};
    if (!Number.isFinite(roomLength) || roomLength <= 0 ||
      !Number.isFinite(roomWidth) || roomWidth <= 0 ||
      !Number.isFinite(targetIlluminance) || targetIlluminance <= 0 ||
      !Number.isFinite(luminaireLumens) || luminaireLumens <= 0 ||
      !Number.isFinite(utilizationFactor) || utilizationFactor <= 0 || utilizationFactor > 1 ||
      !Number.isFinite(maintenanceFactor) || maintenanceFactor <= 0 || maintenanceFactor > 1) {
      return { valid: false, error: 'Enter positive room length and width, target illuminance and luminaire lumens, and utilization/maintenance factors from 0 to 1.' };
    }
    const roomArea = roomLength * roomWidth;
    const requiredLumens = targetIlluminance * roomArea / (utilizationFactor * maintenanceFactor);
    const numberOfLuminaires = Math.ceil(requiredLumens / luminaireLumens);
    const actualIlluminance = numberOfLuminaires * luminaireLumens * utilizationFactor * maintenanceFactor / roomArea;
    return { valid: true, roomArea: round(roomArea, 2), requiredLumens: round(requiredLumens, 0), luminaireLumens, numberOfLuminaires, actualIlluminance: round(actualIlluminance, 0), spacing: round(Math.sqrt(roomArea / numberOfLuminaires), 2) };
  }

  function calculateConduitFill(input = {}) {
    const { conduitSize, conductorCount, conductorSize } = input || {};
    const conduitAreas = { '16': 200, '20': 314, '25': 491, '32': 804, '40': 1257, '50': 1963 };
    const conductorAreas = { '1.5': 1.77, '2.5': 4.91, '4': 12.57, '6': 28.27, '10': 78.54, '16': 201.06 };
    if (!conduitAreas[conduitSize] || !conductorAreas[conductorSize]) {
      return { valid: false, error: 'Choose a valid conduit size (16–50 mm) and conductor size (1.5–16 mm²).' };
    }
    if (!Number.isFinite(conductorCount) || conductorCount < 1 || conductorCount > 50) {
      return { valid: false, error: 'Enter 1–50 conductors.' };
    }
    const conduitArea = conduitAreas[conduitSize];
    const conductorArea = conductorAreas[conductorSize] * conductorCount;
    const fillPercent = conductorArea / conduitArea * 100;
    const withinLimit = fillPercent <= 40;
    return { valid: true, conduitSize, conductorCount, conductorSize, conduitArea: round(conduitArea, 1), conductorArea: round(conductorArea, 2), fillPercent: round(fillPercent, 1), withinLimit };
  }

  return {
    calculateLoadSizing, calculateScheduleSizing, calculateMotorDesign,
    calculateLedResistor, calculateTransistorBaseResistor,
    calculateVoltageDivider, calculateRcNetwork,
    validatePlcProgram, calculatePlcScan,
    calculatePowerFactorCorrection, calculateEarthFaultLoop,
    toCsv, inspectionTestSchedule,
    calculateHarmonicDistortion, calculateVfdSavings, calculatePvArray,
    calculateEvCharging, calculateGenset,
    scheduleReview, assessArcFlashRisk,
    engineerSignalFeatures, trainCentroidModel, classifySignal, evaluateChallenge,
    signalFeatureKeys,
    calculateTransformerSizing, calculateUpsSizing,
    fitLinearRegression, predictLinear,
    trainSoftmaxClassifier, predictSoftmax,
    fitGaussianModel, anomalyScore,
    movingAverageForecast, holtLinearForecast,
    trainMlpClassifier, predictMlp,
    seededShuffle, trainTestSplit, confusionMatrix, classificationReport,
    standardsEvidenceStatus,
    parseLoadScheduleCsv, scoreAssessment, selectReviewQueue,
    encodeProjectBundle, decodeProjectBundle,
    calculateDcCircuit, calculateLightingDesign, calculateConduitFill
  };
}));
