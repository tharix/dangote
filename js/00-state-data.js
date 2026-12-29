const moduleTitles = {
  dashboard: 'Dashboard overview',
  calculators: 'Load & cable sizing',
  'load-schedule': 'Load schedule & design checks',
  'motor-design': 'Three-phase motor feeder estimate',
  'motor-starter': 'Motor starter control simulator',
  installation: 'Installation & commissioning record',
  verification: 'Verification practice',
  'protection-coordination': 'Protection coordination lab',
  compliance: 'Design & compliance',
  'arc-flash': 'Arc flash & safety',
  'single-line': 'Single-line diagram builder',
  renewables: 'Renewable energy learning lab',
  'energy-drives': 'Energy & drives lab',
  'backup-supply': 'Transformer & UPS sizing',
  'ai-lab': 'Advanced AI & ML lab',
  'learning-paths': 'Electrical learning paths',
  components: 'Component selection wizard',
  boq: 'Bill of quantities',
  'circuit-builder': 'Interactive circuit builder',
  'plc-lab': 'PLC ladder logic simulator',
  troubleshooting: 'Fault troubleshooting simulator',
  'station-diagnostics': 'Power-station diagnostics lab',
  'electronics-lab': 'Electronics design & troubleshooting',
  'fault-diagnosis': 'Early fault detection &amp; diagnosis AI',
  'signal-model': 'On-device explainable model',
  'fault-challenge': 'Fault-injection challenge',
  training: 'Assessments & fault drills',
  'electrical-tools': 'DC circuit, lighting & conduit tools',
  library: 'Datasheet library',
  review: 'Instructor review',
  profile: 'Offline profile'
};

const FAULT_CLASSES = [
  'normal',
  'bearing_fault',
  'rotor_broken_bar',
  'stator_short_circuit',
  'overload',
  'insulation_degradation',
  'phase_imbalance'
];

let lastCalculation = null;
let componentId = 0;
let isSimulating = false;
let restoringBOQ = false;
let connectMode = false;
let pendingConnection = null;
let circuitConnections = [];
let simulationSeconds = 0;
let simulationTimer = null;
let circuitFault = 'none';
let circuitHistory = [];
let circuitRedo = [];
let restoringCircuit = false;
let lastScheduleResult = null;
let lastMotorDesign = null;
let selectedComponentId = null;
let simulationSamples = [];
let projectsChangedDuringStartup = false;
let circuitWalkthroughIndex = -1;
let starterSimulation = { running: false, overloadTripped: false, mode: 'dol', stage: 'idle' };
const verificationStorageKey = 'dangote-academy-verification-practice';
const singleLineStorageKey = 'dangote-academy-single-line';
const singleLineTypes = {
  supply: 'Supply',
  transformer: 'Transformer',
  'main-board': 'Main distribution board',
  protection: 'Protective device',
  'sub-board': 'Sub-distribution board',
  load: 'Load group'
};
const phaseConductors = ['line', 'phase-a', 'phase-b', 'phase-c'];
const conductorTypes = [...phaseConductors, 'neutral', 'earth'];
const circuitWalkthroughSteps = [
  { prompt: 'Place one source (AC mains, battery, or bench supply) on the canvas.', hint: 'Drag a source from the component toolbox.', check: components => components.some(item => ['source-ac', 'battery', 'bench-supply'].includes(item.dataset.type)) },
  { prompt: 'Add one MCB to protect the line path.', hint: 'Drag an MCB onto the canvas. RCDs are important in real designs but this exercise uses an MCB.', check: components => components.some(item => item.dataset.type === 'mcb') },
  { prompt: 'Add a lamp as the circuit load.', hint: 'Drag a lamp from the Loads section of the toolbox.', check: components => components.some(item => item.dataset.type === 'lamp') },
  { prompt: 'Connect source output → MCB input using a line/phase conductor.', hint: 'Enable Connect components, choose Line / phase, then select the source output and MCB input terminals.', check: (components, wires) => hasWalkthroughConnection(components, wires, ['source-ac', 'battery', 'bench-supply'], ['mcb'], phaseConductors) },
  { prompt: 'Connect MCB output → lamp input using a line/phase conductor.', hint: 'Keep the MCB in series on the line side. Select MCB output and lamp input.', check: (components, wires) => hasWalkthroughConnection(components, wires, ['mcb'], ['lamp'], phaseConductors) },
  { prompt: 'Complete the return: lamp output → source input using neutral.', hint: 'Choose Neutral, then select the lamp output and source input. This is a simplified learning diagram.', check: (components, wires) => hasWalkthroughConnection(components, wires, ['lamp'], ['source-ac', 'battery', 'bench-supply'], ['neutral']) }
];
const projectDatabaseName = 'dangote-academy-projects';
const projectDatabaseVersion = 1;
const browserTestMode = new URLSearchParams(window.location.search).get('browser-test') === '1';

const componentCatalog = [
  { name: 'Miniature circuit breaker', category: 'protection', icon: 'fa-toggle-on', description: 'Protects final circuits from overload and short circuit conditions.', tags: ['Type C', '1-63 A'] },
  { name: 'Residual current device', category: 'protection', icon: 'fa-shield-halved', description: 'Provides additional earth leakage protection for people and equipment.', tags: ['30 mA', '2 pole'] },
  { name: 'Contactor', category: 'control', icon: 'fa-power-off', description: 'Electromagnetic switching device for motors and larger loads.', tags: ['AC-3', '3 pole'] },
  { name: 'PVC single-core cable', category: 'cabling', icon: 'fa-cable-car', description: 'Insulated copper conductor for conduit and trunking installations.', tags: ['1.5-50 mm²', '450/750 V'] },
  { name: 'LED bulkhead light', category: 'lighting', icon: 'fa-lightbulb', description: 'Efficient enclosed luminaire for industrial and service areas.', tags: ['18 W', 'IP65'] },
  { name: 'Emergency stop button', category: 'control', icon: 'fa-hand', description: 'Manual control device for quickly stopping hazardous machinery.', tags: ['Red', 'Twist reset'] },
  { name: 'Fixed resistor', category: 'passives', icon: 'fa-grip-lines', description: 'Limits current or sets voltage in a low-voltage DC training circuit.', tags: ['1 kΩ default', 'Value adjustable'] },
  { name: 'Capacitor', category: 'passives', icon: 'fa-grip-lines-vertical', description: 'Stores charge and supports first-order RC timing and filter exercises.', tags: ['10 µF default', 'Value adjustable'] },
  { name: 'Rectifier diode', category: 'semiconductors', icon: 'fa-arrow-right', description: 'Introduces forward/reverse polarity and rectification concepts.', tags: ['Approx. 0.7 V model', 'Polarity sensitive'] },
  { name: 'LED indicator', category: 'semiconductors', icon: 'fa-lightbulb', description: 'Low-voltage indicator load; use a current-limiting series resistor.', tags: ['10 mA model', 'DC only'] },
  { name: 'NPN transistor', category: 'semiconductors', icon: 'fa-code-branch', description: 'Switching-device training part; verify pinout and ratings from its datasheet.', tags: ['Low-voltage exercise', 'Datasheet required'] },
  { name: 'Control transformer', category: 'conversion', icon: 'fa-right-left', description: 'Illustrative turns-ratio component for diagram and topology exercises.', tags: ['Ratio adjustable', 'Not a transformer design tool'] },
  { name: 'Fuse', category: 'protection', icon: 'fa-bolt', description: 'Simplified protective component for topology and fault-response exercises.', tags: ['1 A default', 'Value adjustable'] },
  { name: 'Isolator', category: 'control', icon: 'fa-power-off', description: 'Manual isolation symbol with an interactive open/closed state in the model.', tags: ['Switchable state', 'Training model'] }
];
const circuitComponentTypes = ['source-ac', 'battery', 'bench-supply', 'mcb', 'rcd', 'fuse', 'isolator', 'switch-1way', 'timer', 'relay', 'contactor', 'junction', 'transformer', 'resistor', 'capacitor', 'diode', 'led', 'transistor', 'lamp', 'socket', 'motor'];
const circuitSourceTypes = ['source-ac', 'battery', 'bench-supply'];
const circuitLoadTypes = ['lamp', 'socket', 'motor', 'led'];
const componentValueDefaults = {
  fuse: { value: 1, unit: 'A', min: .1, max: 100 },
  transformer: { value: 2, unit: ':1 ratio', min: .1, max: 100 },
  resistor: { value: 1000, unit: 'Ω', min: 1, max: 1000000 },
  capacitor: { value: 10, unit: 'µF', min: .001, max: 1000 },
  diode: { value: .7, unit: 'V drop', min: .1, max: 2 },
  led: { value: 10, unit: 'mA', min: 1, max: 30 },
  transistor: { value: 100, unit: 'β model', min: 1, max: 1000 },
  motor: { value: 1.5, unit: 'kW', min: .1, max: 1000 }
};
const plcInputCatalog = [
  { tag: 'I0.0', label: 'Start pushbutton', initial: false },
  { tag: 'I0.1', label: 'Stop loop healthy', initial: true },
  { tag: 'I0.2', label: 'Overload healthy', initial: true },
  { tag: 'I0.3', label: 'Guard closed', initial: true },
  { tag: 'I0.4', label: 'Conveyor clear / low level', initial: false },
  { tag: 'I0.5', label: 'High level reached', initial: false }
];
const plcOutputCatalog = [
  { tag: 'Q0.0', label: 'Motor / pump coil' },
  { tag: 'Q0.1', label: 'Fault indicator' },
  { tag: 'Q0.2', label: 'Fill valve' }
];
const plcAnalogInputCatalog = [
  { tag: 'AI0', label: 'Tank level', unit: '%', initial: 20 },
  { tag: 'AI1', label: 'Flow feedback', unit: '%', initial: 0 }
];
const plcPrograms = {
  'motor-starter': {
    title: 'Motor starter · seal-in and overload',
    rungs: [
      { branches: [[{ tag: 'I0.0', normallyClosed: false }, { tag: 'I0.1', normallyClosed: false }, { tag: 'I0.2', normallyClosed: false }, { tag: 'I0.3', normallyClosed: false }], [{ tag: 'Q0.0', normallyClosed: false }, { tag: 'I0.1', normallyClosed: false }, { tag: 'I0.2', normallyClosed: false }, { tag: 'I0.3', normallyClosed: false }]], coil: 'Q0.0' },
      { branches: [[{ tag: 'I0.2', normallyClosed: true }]], coil: 'Q0.1' }
    ]
  },
  conveyor: {
    title: 'Conveyor · guard and jam interlocks',
    rungs: [
      { branches: [[{ tag: 'I0.0', normallyClosed: false }, { tag: 'I0.1', normallyClosed: false }, { tag: 'I0.3', normallyClosed: false }, { tag: 'I0.4', normallyClosed: false }], [{ tag: 'Q0.0', normallyClosed: false }, { tag: 'I0.1', normallyClosed: false }, { tag: 'I0.3', normallyClosed: false }, { tag: 'I0.4', normallyClosed: false }]], coil: 'Q0.0' },
      { branches: [[{ tag: 'I0.3', normallyClosed: true }]], coil: 'Q0.1' }
    ]
  },
  'tank-pump': {
    title: 'Tank pump · level demand',
    rungs: [
      { branches: [[{ tag: 'I0.4', normallyClosed: false }, { tag: 'I0.5', normallyClosed: true }, { tag: 'I0.1', normallyClosed: false }, { tag: 'I0.2', normallyClosed: false }], [{ tag: 'Q0.0', normallyClosed: false }, { tag: 'I0.5', normallyClosed: true }, { tag: 'I0.1', normallyClosed: false }, { tag: 'I0.2', normallyClosed: false }]], coil: 'Q0.0' },
      { branches: [[{ tag: 'I0.2', normallyClosed: true }]], coil: 'Q0.1' },
      { branches: [[{ tag: 'Q0.0', normallyClosed: false }]], coil: 'Q0.2' }
    ]
  },
  'analog-level': {
    title: 'Analog level · comparator and valve command',
    rungs: [
      { branches: [[{ tag: 'AI0', normallyClosed: false, analogOperator: 'lte', threshold: 30 }]], coil: 'Q0.2', analogOutput: { tag: 'AQ0', value: 65 } },
      { branches: [[{ tag: 'AI0', normallyClosed: false, analogOperator: 'gte', threshold: 90 }]], coil: 'Q0.1' }
    ]
  }
};
const plcChallenges = [
  {
    id: 'plc-seal-in', title: 'Build a seal-in starter', programId: 'motor-starter',
    objective: 'Start seals the output in; the stop loop or overload must drop it out.',
    hint: 'Use parallel start and output-hold branches, then place stop-loop and overload contacts in series.',
    steps: [
      { inputs: { 'I0.0': true, 'I0.1': true, 'I0.2': true, 'I0.3': true }, outputs: { 'Q0.0': true } },
      { inputs: { 'I0.0': false, 'I0.1': true, 'I0.2': true, 'I0.3': true }, outputs: { 'Q0.0': true } },
      { inputs: { 'I0.0': false, 'I0.1': false, 'I0.2': true, 'I0.3': true }, outputs: { 'Q0.0': false } },
      { inputs: { 'I0.0': true, 'I0.1': true, 'I0.2': false, 'I0.3': true }, outputs: { 'Q0.0': false, 'Q0.1': true } }
    ]
  },
  {
    id: 'plc-guard-interlock', title: 'Add a guard interlock', programId: 'conveyor',
    objective: 'The conveyor must stop when the guard opens and signal the guard fault.',
    hint: 'Put the guard-closed contact in series with both the start path and seal-in path.',
    steps: [
      { inputs: { 'I0.0': true, 'I0.1': true, 'I0.3': true, 'I0.4': true }, outputs: { 'Q0.0': true, 'Q0.1': false } },
      { inputs: { 'I0.0': false, 'I0.1': true, 'I0.3': true, 'I0.4': true }, outputs: { 'Q0.0': true } },
      { inputs: { 'I0.0': false, 'I0.1': true, 'I0.3': false, 'I0.4': true }, outputs: { 'Q0.0': false, 'Q0.1': true } }
    ]
  },
  {
    id: 'plc-analog-control', title: 'Create an analog level response', programId: 'analog-level',
    objective: 'Enable the valve command below 30% level and raise a high-level alarm at 90%.',
    hint: 'Set the analog contact comparison and assign the analog output value on its rung.',
    steps: [
      { inputs: {}, analogInputs: { AI0: 20 }, outputs: { 'Q0.2': true }, analogOutputs: { AQ0: 65 } },
      { inputs: {}, analogInputs: { AI0: 60 }, outputs: { 'Q0.2': false }, analogOutputs: { AQ0: 0 } },
      { inputs: {}, analogInputs: { AI0: 95 }, outputs: { 'Q0.1': true } }
    ]
  }
];
const plcTroubleshootingCases = [
  { id: 'plc-stop-loop', title: 'Starter drops out immediately', symptom: 'Start input is visible, but the motor output drops on the next scan.', options: ['Check the stop-loop healthy input and its series contact in both start and seal paths', 'Increase the timer preset', 'Force the output coil on'], answer: 0, rationale: 'A healthy stop loop is commonly represented by an energized input and a normally-open logical contact; loss of that permissive breaks both paths.' },
  { id: 'plc-guard', title: 'Conveyor will not restart', symptom: 'The guard appears closed, but the PLC input image remains OFF.', options: ['Compare the field signal indication with the input image and verify the interlock path in the program', 'Bridge the guard switch input', 'Disable the guard fault rung'], answer: 0, rationale: 'Compare the simulated field input, input image, and rung state. Never bypass a real guard or safety circuit.' },
  { id: 'plc-analog', title: 'Valve command stays at zero', symptom: 'Tank level is below the demand threshold, but the analog output remains at 0%.', options: ['Check AI scaling/range, comparator direction and threshold, rung power flow, and AQ assignment', 'Raise the high-level alarm threshold', 'Force the valve output on'], answer: 0, rationale: 'Trace the scaled analog input, comparison, rung, and output assignment in sequence.' }
];
const plcStorageKey = 'dangote-academy-plc';
const plcChallengeStorageKey = 'dangote-academy-plc-challenges';
const plcTroubleshootingStorageKey = 'dangote-academy-plc-troubleshooting';
let plcProgramId = 'motor-starter';
let plcModel = null;
let plcInputs = Object.fromEntries(plcInputCatalog.map(input => [input.tag, input.initial]));
let plcOutputs = Object.fromEntries(plcOutputCatalog.map(output => [output.tag, false]));
let plcAnalogInputs = Object.fromEntries(plcAnalogInputCatalog.map(input => [input.tag, input.initial]));
let plcAnalogOutputs = { AQ0: 0 };
let plcRuntimeState = { timers: {}, counters: {} };
let plcRungStates = [];
let plcScanCount = 0;
let plcScanTimer = null;
let plcTrendSamples = [];
let plcFault = 'none';
let plcFaultTarget = 'I0.2';
let plcLastExplanations = [];

const troubleshootingScenarios = [
  { title: 'Motor starter will not run', symptom: 'The supply is present, but the contactor does not pull in when the start button is pressed.', options: ['Check the control fuse and overload contact', 'Replace the motor bearings', 'Increase the motor cable size'], answer: 0 },
  { title: 'Lamp trips the MCB', symptom: 'A lighting circuit trips immediately when a lamp is switched on.', options: ['Inspect for a short circuit in the lamp holder', 'Reduce the diversity factor', 'Change the neutral wire colour'], answer: 0 },
  { title: 'RCD trips during testing', symptom: 'The RCD trips when a portable appliance is connected to an outlet.', options: ['Check the appliance insulation and earth leakage', 'Install a larger MCB', 'Remove the circuit earth conductor'], answer: 0 },
  { title: 'Timer does not start the load', symptom: 'The timer display advances, but the controlled lamp remains off after the delay.', options: ['Check timer supply, output contact, and delay setting', 'Increase the lamp wattage', 'Remove the protective earth'], answer: 0 },
  { title: 'Relay chatters repeatedly', symptom: 'A control relay rapidly makes and breaks instead of holding in.', options: ['Check coil voltage, control wiring, and contact feedback', 'Fit a smaller cable', 'Bypass the MCB'], answer: 0 },
  { id: 'motor-overload', title: 'Three-phase motor overload trips', symptom: 'A motor trips on overload during acceleration after maintenance; the supply and load appear normal.', options: ['Keep resetting it until the motor runs', 'Isolate safely; verify nameplate/settings, phase supply, mechanical load, and recorded current with a qualified person', 'Increase the overload setting above the motor nameplate'], answer: 1 },
  { id: 'intermittent-lighting', title: 'Intermittent lighting in one area', symptom: 'Several lights on one building circuit flicker while nearby circuits remain steady.', options: ['Arrange safe isolation and inspection of that circuit’s connections, neutral, and protective device by a competent person', 'Replace every lamp before checking the circuit', 'Bridge the protective device to prevent interruptions'], answer: 0 },
  { id: 'warm-socket', title: 'Socket outlet shows heat damage', symptom: 'A socket faceplate is discoloured and the connected load has been intermittent.', options: ['Continue using it at a lower load', 'Remove it from service, isolate the circuit, and have the outlet, terminations, and circuit loading assessed', 'Fit a higher-rated fuse without inspection'], answer: 1 }
];
const stationDiagnosticScenarios = [
  {
    id: 'station-generator-differential',
    system: 'Generator protection',
    title: 'Generator differential protection operates',
    symptom: 'A generator unit is disconnected following a differential-protection operation during a disturbance.',
    evidence: 'Correlate the sequence-of-events record, disturbance waveform, relay target, unit condition indicators, and approved protection/event records. Preserve evidence; do not infer an internal fault from one indication alone.',
    options: ['Treat it as nuisance operation and return the unit to service', 'Keep the unit unavailable under the approved incident process; have protection and generator specialists assess the event evidence before any return-to-service decision', 'Change differential settings until the alarm clears'],
    answer: 1,
    rationale: 'Differential operation may indicate an internal fault or a measurement/protection-system issue. Both require formal evidence review; repeated trips must not be bypassed.',
    safeResponse: 'Keep the unit in its approved safe status, notify the control room and responsible protection/generator engineers, preserve event records, and follow the site incident and clearance process.'
  },
  {
    id: 'station-generator-voltage',
    system: 'Excitation and voltage regulation',
    title: 'Generator voltage is unstable',
    symptom: 'Bus voltage trends fluctuate while the unit is carrying a changing reactive-power demand.',
    evidence: 'Compare independent voltage indications, reactive-power trend, excitation/AVR alarms, operating mode, and disturbance/event records within the approved control-room process.',
    options: ['Increase excitation settings immediately from the panel', 'Correlate independent measurements and AVR/excitation indications with the load and event trend; escalate to the generator controls engineer', 'Disable voltage protection to prevent another alarm'],
    answer: 1,
    rationale: 'Voltage behavior depends on excitation, sensing, reactive loading, and system conditions. A trend and indication cross-check helps separate these causes without adjusting controls by guesswork.',
    safeResponse: 'Keep monitoring and operating decisions with authorized control-room personnel under approved limits; escalate abnormal trends to the controls and electrical teams.'
  },
  {
    id: 'station-reverse-power',
    system: 'Prime mover and generator',
    title: 'Reverse-power protection operates',
    symptom: 'A generator records reverse-power protection during a prime-mover disturbance or after a rapid change in unit output.',
    evidence: 'Review synchronized generator MW, breaker/protection event chronology, prime-mover alarms, and measurement/CT channel health using approved records.',
    options: ['Bridge the reverse-power protection and reconnect the generator', 'Treat the operation as evidence of possible loss of prime-mover input or a measurement/protection issue; keep reconnection under the approved operator and engineering process', 'Raise the reverse-power threshold until the event stops'],
    answer: 1,
    rationale: 'Reverse power can indicate that the generator is motoring or that measurements/protection have failed. It is not safe to assume a nuisance trip or alter protection thresholds.',
    safeResponse: 'Do not defeat protection or attempt reconnection. Notify authorized operations and protection/prime-mover specialists and preserve the event sequence for review.'
  },
  {
    id: 'station-transformer-differential',
    system: 'Transformer protection',
    title: 'Power transformer differential trip',
    symptom: 'A transformer differential trip is recorded, with an associated sudden-pressure or gas alarm under investigation.',
    evidence: 'Correlate relay targets and disturbance/event records with transformer alarms, available condition-monitoring information, and the utility incident process.',
    options: ['Re-energize once to confirm whether the alarm returns', 'Keep the transformer unavailable pending authorized review of protection and condition evidence by the transformer and protection teams', 'Raise differential pickup to avoid further trips'],
    answer: 1,
    rationale: 'A differential trip with additional transformer indications can represent serious internal damage. Re-energization or setting changes without investigation can increase the hazard and damage.',
    safeResponse: 'Do not re-energize or alter protection. Notify authorized operations, follow the site emergency/incident procedure, and arrange specialist assessment.'
  },
  {
    id: 'station-transformer-temperature',
    system: 'Transformer cooling',
    title: 'Transformer temperature rises unexpectedly',
    symptom: 'Transformer temperature indications rise above their recent trend during an otherwise steady loading period.',
    evidence: 'Compare independent temperature indications, loading/history, ambient conditions, cooling-system status/alarm records, and available oil/condition-monitoring records.',
    options: ['Assume the sensor is faulty and suppress the alarm', 'Correlate temperature, load, ambient and cooling-system records; notify authorized operations and the transformer team of the abnormal trend', 'Increase the transformer loading to test the cooling system'],
    answer: 1,
    rationale: 'Loading, cooling performance, ambient conditions, and instrumentation can all affect temperature. Comparing independent records is more reliable than suppressing an alarm or deliberately stressing equipment.',
    safeResponse: 'Follow the site operating limits and escalation process. Leave loading and equipment-state decisions to authorized operators and qualified transformer personnel.'
  },
  {
    id: 'station-turbine-vibration',
    system: 'Turbine and rotating equipment',
    title: 'Turbine vibration trend increases',
    symptom: 'A unit vibration trend increases across multiple monitoring points and an alarm is raised.',
    evidence: 'Review validated sensor channels, vibration trend and frequency information, bearing temperature, lube-oil and process alarms, and recent maintenance/event history.',
    options: ['Continue raising output to see whether the vibration settles', 'Treat corroborated increasing vibration as an equipment-protection concern; inform the control room and rotating-equipment specialists and follow approved response limits', 'Disable the vibration alarm because the unit is still producing power'],
    answer: 1,
    rationale: 'A rising multi-channel vibration trend can precede rotating-equipment damage. Its cause requires specialist analysis; increasing load or defeating monitoring is not an acceptable diagnostic method.',
    safeResponse: 'Use only the plant-approved alarm response and operating limits. Authorized operations and turbine specialists decide whether a controlled unit response is required.'
  },
  {
    id: 'station-cooling-auxiliary',
    system: 'Station auxiliary systems',
    title: 'Cooling or lubrication auxiliary alarm',
    symptom: 'A unit receives a cooling-water or lube-oil auxiliary alarm while process temperatures or equipment condition indicators trend abnormally.',
    evidence: 'Review redundant indication and alarm chronology, auxiliary-system availability, filter/pressure/flow trends, and affected-unit condition records through approved monitoring systems.',
    options: ['Reset the alarm repeatedly so the unit remains online', 'Assess the affected unit and auxiliary-system alarm together; escalate to authorized operations and maintenance specialists under the plant response procedure', 'Bypass the auxiliary interlock to restore operation'],
    answer: 1,
    rationale: 'Auxiliary systems protect primary plant equipment. A repeated alarm combined with abnormal condition trends needs coordinated assessment rather than alarm suppression or an interlock bypass.',
    safeResponse: 'Do not bypass an interlock or perform live intervention. Follow the approved plant response, access controls, permits, and isolation requirements.'
  },
  {
    id: 'station-grid-frequency',
    system: 'Grid interface and switchyard',
    title: 'Grid frequency or voltage disturbance',
    symptom: 'Several units or feeders register an under/over-frequency or voltage event within the same time window.',
    evidence: 'Compare time-synchronized relay/event records, bus and feeder indications, the control-room event timeline, and available grid-operator disturbance information.',
    options: ['Change protection settings on individual units to ride through the next event', 'Determine whether the event is system-wide by correlating time-aligned indications, then coordinate authorized operators and the grid/system operator', 'Close a feeder to check if the bus voltage recovers'],
    answer: 1,
    rationale: 'Concurrent time-aligned events can indicate a grid disturbance rather than independent unit faults. Coordination and verified event records are needed before any operational response.',
    safeResponse: 'Keep switching and unit-control decisions with authorized control-room personnel and the system operator under approved grid and plant procedures.'
  }
];
const electronicsDiagnosticScenarios = [
  {
    id: 'electronics-led-open',
    title: 'Indicator LED remains dark',
    symptom: 'A low-voltage status LED does not illuminate after a prototype was reassembled.',
    evidence: 'With power removed, compare LED polarity and series-resistor placement with the schematic; then verify supply and current-limited test readings within the component ratings.',
    options: ['Raise the supply voltage until the LED turns on', 'Power down, verify polarity and resistor path against the schematic, then check the current-limited supply and component ratings', 'Short the LED terminals briefly to test it'],
    answer: 1,
    rationale: 'An open path, reversed polarity, missing resistor, or supply issue can all produce a dark LED. Check the circuit against the design before applying power.',
    safeResponse: 'Use an isolated, current-limited low-voltage supply and a correctly sized series resistor; never connect the prototype to mains.'
  },
  {
    id: 'electronics-divider-loaded',
    title: 'Divider output falls when sensor is connected',
    symptom: 'A divider produces the expected no-load voltage, but its output drops after a sensor input is connected.',
    evidence: 'Compare input impedance and divider current with the sensor datasheet; record unloaded and loaded voltages using the same reference point.',
    options: ['Increase the input supply until the output recovers', 'Check whether the sensor input loads the divider; recalculate under load or use a suitably designed buffer', 'Connect the divider output directly to the supply rail'],
    answer: 1,
    rationale: 'The basic divider equation assumes a high-impedance load. A connected input forms a loaded network and changes the output.',
    safeResponse: 'Keep the prototype within its documented low-voltage ratings and confirm the sensor input limits before reconnecting.'
  },
  {
    id: 'electronics-rc-timing',
    title: 'RC delay is shorter than expected',
    symptom: 'A low-voltage RC timing prototype reaches its threshold well before the design estimate.',
    evidence: 'Check the resistor and capacitor markings against the schematic, capacitor tolerance and condition, threshold definition, and the actual charge/discharge path while de-energized.',
    options: ['Install the largest capacitor available without checking its rating', 'Verify component values, tolerances, threshold, and circuit path against the datasheets and timing model', 'Bypass the timing resistor to test the delay'],
    answer: 1,
    rationale: 'RC time depends on the actual resistance, capacitance, threshold, and circuit loading. Component tolerances and topology matter.',
    safeResponse: 'Remove power before changing components; observe capacitor polarity and voltage ratings where applicable.'
  },
  {
    id: 'electronics-opamp-saturation',
    title: 'Op-amp output stays near a supply rail',
    symptom: 'A sensor amplifier output remains close to one rail for the full input range.',
    evidence: 'Compare supply rails and input common-mode range with the device datasheet; review input polarity, feedback continuity, and expected output limits.',
    options: ['Increase the supply beyond the datasheet maximum', 'Check supply and common-mode limits, input polarity, and feedback path against the device datasheet', 'Disconnect feedback while powered and touch the inputs together'],
    answer: 1,
    rationale: 'Rail saturation can result from input range violations, incorrect feedback, polarity, or supply problems; a device swap is not the first diagnosis.',
    safeResponse: 'Power down before rewiring and keep all supply and input levels within the manufacturer ratings.'
  },
  {
    id: 'electronics-transistor-switch',
    title: 'Transistor switch runs hot',
    symptom: 'A small low-voltage transistor switch becomes hot while driving a prototype indicator load.',
    evidence: 'Review transistor pinout and datasheet limits, load current, base/gate drive, series resistor, and thermal conditions; inspect wiring with power removed.',
    options: ['Continue operating it to see if it stabilizes', 'Remove power and check pinout, drive resistor, load current, and device dissipation against the datasheet', 'Replace it with any larger transistor without checking compatibility'],
    answer: 1,
    rationale: 'Incorrect pinout, insufficient drive, excessive load, or unsuitable dissipation can overheat a switching device.',
    safeResponse: 'Stop powered testing, allow components to cool, and verify the design and ratings before using a current-limited low-voltage supply.'
  },
  {
    id: 'electronics-noisy-sensor',
    title: 'Sensor reading is unstable',
    symptom: 'A low-voltage sensor signal fluctuates when a nearby digital output changes state.',
    evidence: 'Compare signal and supply traces, grounding and return paths, decoupling placement, wiring layout, and measurement setup with the schematic.',
    options: ['Suppress the measured fluctuation in software without checking the circuit', 'Correlate the sensor, supply, and switching event; inspect grounding, decoupling, and layout before changing the design', 'Increase the sensor supply above its rated voltage'],
    answer: 1,
    rationale: 'Coupled switching noise, supply disturbance, grounding, and measurement setup can all affect a sensor signal. Correlated evidence helps distinguish them.',
    safeResponse: 'Make wiring changes only with power removed and keep supply levels within each component datasheet.'
  }
];
const commissioningChecks = [
  { id: 'design', title: 'Design and circuit schedule', description: 'Approved drawings, circuit references, load schedule, and design changes reviewed.' },
  { id: 'routes', title: 'Routes and containment', description: 'Building routes, segregation, support, mechanical protection, and environmental conditions reviewed.' },
  { id: 'conductors', title: 'Conductors and terminations', description: 'Conductor identification, terminations, and manufacturer-specified tightening records checked.' },
  { id: 'protection', title: 'Protective devices', description: 'Device types, ratings, settings, and coordination checked against the approved design.' },
  { id: 'earthing', title: 'Earthing and bonding', description: 'Protective conductor continuity and bonding results recorded by a competent person.' },
  { id: 'insulation', title: 'Insulation resistance', description: 'Test result and method recorded in the approved test documentation.' },
  { id: 'polarity', title: 'Polarity and identification', description: 'Polarity, circuit identification, and labels verified and documented.' },
  { id: 'loop-impedance', title: 'Fault protection assessment', description: 'Earth-fault loop or equivalent protective-disconnection assessment recorded.' },
  { id: 'rcd-test', title: 'RCD / RCBO tests', description: 'Operation test results recorded where these devices are specified.' },
  { id: 'functional-test', title: 'Functional checks', description: 'Switching, controls, interlocks, and emergency-stop functions checked as applicable.' },
  { id: 'handover', title: 'Records and handover', description: 'As-built drawings, schedules, labels, certificates, and outstanding actions handed over.' }
];
const commissioningStatuses = ['not-recorded', 'recorded', 'review'];
const standardsReviewChecks = [
  { id: 'design-basis', title: 'Design basis and assumptions', description: 'Confirm the project scope, supply characteristics, design assumptions, and applicable documents.' },
  { id: 'demand', title: 'Load assessment', description: 'Review connected loads, demand assumptions, diversity, phase allocation, and schedules.' },
  { id: 'conductors', title: 'Conductors and voltage drop', description: 'Review conductor material, installation conditions, correction factors, capacity, and voltage drop.' },
  { id: 'protection', title: 'Overcurrent and fault protection', description: 'Review protective-device selection, coordination, disconnection, and fault calculations.' },
  { id: 'earthing', title: 'Earthing and bonding', description: 'Review earthing arrangement, protective conductors, bonding, and associated evidence.' },
  { id: 'special-locations', title: 'Environmental and special conditions', description: 'Review external influences, locations, equipment ratings, and any project-specific requirements.' },
  { id: 'verification', title: 'Inspection and verification', description: 'Review inspection, testing, measured results, methods, and records required for the project.' },
  { id: 'documentation', title: 'Drawings and handover', description: 'Review drawings, schedules, labels, certificates, deviations, and outstanding actions.' }
];
const standardsReviewCrosswalk = [
  {
    topic: 'Load, current, and schedule demand',
    model: 'Load sizing and load schedule apply nominal 230/400 V assumptions, power factor, and user-entered diversity.',
    references: 'NESIS 2015 sections 7.2.2, 7.2.11.5-7.2.11.6 (PDF pp. 162, 204-205).',
    review: 'Confirm supply basis and circuit category. NESIS distinguishes final sub-circuits from other circuits for diversity; verify whether the model applies diversity in a justified way for each use.'
  },
  {
    topic: 'Cable capacity, installation, and voltage drop',
    model: 'Cable ampacity, installation-method capacity, ambient/grouping factors, and voltage-drop constants are demonstration tables.',
    references: 'NESIS 2015 section 7.2.3 (PDF pp. 162-164); section 10.3.1(c) (PDF pp. 246-247). Project-owner-supplied, not independently verified: IEC 60364-5-52:2009 + AMD1:2024 (Edition 3.1); IEC 60287 series, listed core parts IEC 60287-1-1, -1-2, -1-3, and -2-1:2023.',
    review: 'Identify the governing NIS/IEC or other adopted tables and editions; verify conductor type, installation method, correction factors, circuit conditions, and voltage-drop criteria. Current demo constants have no verified standards source.'
  },
  {
    topic: 'Overcurrent and fault protection',
    model: 'Breaker selection compares load current with the demo cable-capacity table; the app does not calculate prospective fault current or device curves.',
    references: 'NESIS 2015 sections 7.2.11.2, 7.2.14.1 (PDF pp. 200-202, 219-220). Project-owner-supplied, not independently verified: IEC 60364-4-41:2005 + AMD1:2017 (Edition 5.1); IEC 60364-4-43:2023 (Edition 4.0); IEC 60947-2:2024 (Edition 6.0); IEC 60909-0:2026 (Edition 3.0).',
    review: 'Assess breaking capacity, short-circuit withstand, discrimination/coordination, conductor protection, device characteristics, and required disconnection conditions. A nominal rating match alone is insufficient evidence.'
  },
  {
    topic: 'Motor feeder and starting',
    model: 'Motor estimate uses power, efficiency, power factor, and a user-selected starting-current multiplier.',
    references: 'NESIS 2015 sections 7.2.11.9, 7.2.14.2 (PDF pp. 209-210, 220). Project-owner-supplied, edition/year not provided and not independently verified: IEC 60034-1, IEC 60034-12, IEC 60034-30-1, IEC 60204-1, and NEMA MG 1.',
    review: 'The supplied motor references cover machine rating/performance, starting, efficiency, and machinery electrical equipment; they are not by themselves a documented feeder-sizing/overcurrent coordination basis. Verify the applicable installation requirements, nameplate data, starting conditions, conductor sizing, overload/fault protection, isolation, and coordination. The demo multiplier is not a verified limit.'
  },
  {
    topic: 'Earthing, bonding, and earth-leakage protection',
    model: 'Circuit checks are topology heuristics; the app does not calculate earthing, electrode resistance, loop impedance, or RCD trip performance.',
    references: 'NESIS 2015 Chapter 11, including sections 11.1, 11.5, 11.6 (PDF pp. 252-256); section 10.3.2 (PDF p. 247 onward). Project-owner-supplied, not independently verified: IEC 60364-4-41:2005 + AMD1:2017 (Edition 5.1); IEC 60364-5-54:2011 + AMD1:2021 (Edition 3.1).',
    review: 'Identify the applicable earthing arrangement and adopted rules; independently review conductor sizing, bonding, fault protection, device selection, and required measured test evidence.'
  },
  {
    topic: 'Inspection and verification',
    model: 'The application stores user-entered installation notes and produces training reports; it performs no physical inspection or electrical tests.',
    references: 'NESIS 2015 sections 10.3.1-10.3.2 (PDF pp. 246-248 onward). Project-owner-supplied, not independently verified: IEC 60364-6:2016 (Edition 2), with COR1:2017.',
    review: 'Have an authorized competent person determine applicable inspection, test methods, sequence, acceptance criteria, certification, and authority approvals for the actual installation.'
  },
  {
    topic: 'Surge protection',
    model: 'The application does not assess surge-protection requirements or select surge protective devices.',
    references: 'Project-owner-supplied, edition/year not provided and not independently verified: IEC 60364-4-44 (protection against voltage and electromagnetic disturbances), IEC 60364-5-53 (isolation, switching, and control), and IEC 61643-11 (low-voltage surge protective device requirements and test methods).',
    review: 'Identify the complete applicable standard, edition, adoption, and project-specific assessment before using this tool for surge-protection decisions.'
  },
  {
    topic: 'Load diversity',
    model: 'Load sizing and schedules use user-entered diversity; no standards-based diversity calculation is implemented.',
    references: 'No specific load-diversity reference was supplied. IEC 60364-8-1 (energy efficiency) was listed without an edition; its relevance to diversity has not been established.',
    review: 'Identify the applicable diversity basis and map each circuit/load category to controlled requirements and documented assumptions before treating schedule demand as a design value.'
  },
  {
    topic: 'Document status and applicable editions',
    model: 'NESIS 2015 references BS 7671:2008. A 2025 NEMSA accreditation certificate (valid to 24 July 2029) lists NESIS 2015 among applicable documents, supporting current administrative use; formal legal continuation under the Electricity Act 2023 is not expressly confirmed by the sources reviewed.',
    references: 'NESIS 2015 sections 1.2-1.3 (PDF pp. 12-15); NEMSA accreditation certificate (2025, valid to 24 July 2029): https://nemsa.gov.ng/wp-content/uploads/2025/08/NEMSA_Accreditation_Certificate.pdf; IET BS 7671:2018+A4:2026: https://electrical.theiet.org/guidance-and-codes-of-practice/publications-by-category/amendment-42026-to-bs-76712018-iet-wiring-regulations/; SON Digital Standards Platform: https://nnsdp.son.gov.ng/.',
    review: 'Strong evidence supports NEMSA administrative use of NESIS 2015, but confirm its current legal basis and project scope with NEMSA. The IET now publishes BS 7671:2018+A4:2026; this does not by itself amend NESIS’s 2008 reference for Nigeria. Obtain controlled SON editions/amendments for each applicable NIS IEC standard and NCP 09; their current editions remain unverified.'
  },
  {
    topic: 'Reviewer authorization and installation certification',
    model: 'Reviewer identity and credentials are self-entered. NEMSA publishes category-based individual and corporate electrical-installation certification processes; the app cannot validate a person, certificate, category, competency, or signing authority.',
    references: 'NEMSA certification process and scheme: https://nemsa.gov.ng/competency-certification/ and https://nemsa.gov.ng/wp-content/uploads/2025/04/UPDATED_REVISED-CERTIFICATION-SCHEMES_Signed-Copy-14052024.pdf; NEMSA roles: https://nemsa.gov.ng/our-roles/.',
    review: 'Confirm the reviewer’s current NEMSA certificate, applicable category, work scope, and authority for this specific design review or installation certificate. The scheme is category-based and requires qualifications and experience evidence; the corporate engineer route includes interview/examination. The applicable signing authority for each certificate type still needs direct confirmation with NEMSA; a degree alone is not proof.'
  },
  {
    topic: 'ECOWAS source supplied',
    model: 'The supplied ECOWAS PDF identifies itself as the ECOWAS Energy Policy, updated version (69 PDF pages). It is policy context, not a wiring-installation code.',
    references: 'ECOWAS Energy Policy, updated version, supplied PDF: https://eis.ecowas.int/assets/front/medias/doc/media_20231011104957.pdf.',
    review: 'Do not use this policy document as a source for cable ampacity, protection, or installation acceptance criteria. Identify any separate adopted ECOWAS/NIS technical standards if applicable.'
  }
];
const standardsReviewStatuses = ['not-reviewed', 'reviewed-acceptable', 'action-required', 'awaiting-evidence', 'not-applicable'];
const standardsReviewStorageKey = 'dangote-academy-standards-review';
const guidedLessons = [
  { id: 'safe-topology', title: 'Build a protected lighting circuit', objective: 'Create a valid source → MCB → lamp circuit using a phase conductor.', hint: 'Use AC mains, MCB, and Lamp, then connect both wires as line or Phase A/B/C.', check: () => validateCircuit() },
  { id: 'balanced-phases', title: 'Balance a three-phase schedule', objective: 'Assign equal diversified loads to Phase A, Phase B, and Phase C.', hint: 'Open Load Schedule, choose three-phase, and use equal loads on each phase.', check: () => Number($('#schedule-phase')?.value) === 3 && ['phase-a', 'phase-b', 'phase-c'].every(phase => $$('.schedule-row-phase').some(select => select.value === phase)) },
  { id: 'fault-response', title: 'Diagnose an earth-leakage fault', objective: 'Enable earth leakage and verify that an RCD and earth path are present.', hint: 'Build a circuit with an RCD and an earth conductor, then select Earth leakage.', check: () => $('#circuit-fault')?.value === 'earth-leakage' && validateCircuit() },
  { id: 'short-circuit', title: 'Coordinate short-circuit protection', objective: 'Place an MCB on the line path and select the short-circuit fault to confirm the circuit stays protected.', hint: 'Build source → MCB → lamp, then choose "Short circuit" in Fault mode.', check: () => $('#circuit-fault')?.value === 'short' && validateCircuit() },
  { id: 'open-circuit', title: 'Trace an open-circuit fault', objective: 'Select the open-circuit fault on a complete protected circuit so the break can be located by continuity.', hint: 'Build a valid source → MCB → lamp circuit, then choose "Open circuit".', check: () => $('#circuit-fault')?.value === 'open' && validateCircuit() },
  { id: 'reverse-polarity', title: 'Detect reversed polarity at a socket', objective: 'Fit a socket load and select reversed polarity to show why line and neutral must be verified at the outlet.', hint: 'Build source → MCB → socket, then choose "Reversed polarity".', check: () => $('#circuit-fault')?.value === 'reverse-polarity' && $$('.circuit-component').some(item => item.dataset.type === 'socket') && validateCircuit() },
  { id: 'led-series-resistor', title: 'Drive an LED with a series resistor', objective: 'Power an LED from a 5 V bench supply through a current-limiting resistor.', hint: 'Place a bench supply, a resistor, and an LED, then wire them in series.', check: () => $$('.circuit-component').some(item => item.dataset.type === 'led') && validateCircuit() }
];
const profileStorageKey = 'dangote-academy-profile';
const profileDirectoryKey = 'dangote-academy-profiles';
const cloudSessionStorageKey = 'dangote-academy-cloud-session';
const aiLearningPacksStorageKey = 'dangote-academy-ai-learning-packs';
const troubleshootingStorageKey = 'dangote-academy-troubleshooting';
const stationDiagnosticsStorageKey = 'dangote-academy-station-diagnostics';
const electronicsDiagnosticsStorageKey = 'dangote-academy-electronics-diagnostics';
let cloudContext = null;
const workspaceBackupStorageKeys = [
  'dangote-academy-profile',
  'dangote-academy-profiles',
  'dangote-academy-projects',
  'dangote-academy-boq',
  'dangote-academy-circuit',
  'dangote-academy-installation',
  verificationStorageKey,
  singleLineStorageKey,
  'dangote-academy-standards-review',
  'dangote-academy-lessons',
  aiLearningPacksStorageKey,
  'dangote-academy-troubleshooting',
  'dangote-academy-station-diagnostics',
  'dangote-academy-electronics-diagnostics',
  'dangote-academy-plc',
  'dangote-academy-plc-challenges',
  'dangote-academy-plc-troubleshooting'
];

const $ = (selector, parent = document) => parent.querySelector(selector);
const $$ = (selector, parent = document) => [...parent.querySelectorAll(selector)];
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
}[character]));

function loadScriptOnce(src) {
  const existing = $(`script[data-src="${src}"]`);
  if (existing) return existing.dataset.loaded === 'true' ? Promise.resolve() : existing._loadPromise;
  const script = document.createElement('script');
  script.src = src;
  script.dataset.src = src;
  script._loadPromise = new Promise((resolve, reject) => {
    script.onload = () => { script.dataset.loaded = 'true'; resolve(); };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
  });
  document.head.append(script);
  return script._loadPromise;
}

let jsPdfLoadPromise = null;
function loadJsPdf() {
  if (window.jspdf?.jsPDF && typeof window.jspdf.jsPDF.API?.autoTable === 'function') return Promise.resolve();
  if (!jsPdfLoadPromise) {
    jsPdfLoadPromise = loadScriptOnce('assets/vendor/jspdf/jspdf.umd.min.js')
      .then(() => loadScriptOnce('assets/vendor/jspdf/jspdf.plugin.autotable.min.js'))
      .catch(error => { jsPdfLoadPromise = null; throw error; });
  }
  return jsPdfLoadPromise;
}

const renderedModules = new Set();
let onFaultDiagnosisOpen = null;
const moduleRenderers = {
  'plc-lab': () => renderPlcWorkspace(),
  compliance: () => renderComplianceSchedule(),
  components: () => renderComponentCatalog(),
  troubleshooting: () => renderTroubleshooting(),
  'station-diagnostics': () => renderStationDiagnostics(),
  'electronics-lab': () => renderElectronicsDiagnostics(),
  'single-line': () => renderSingleLineDiagram(),
  'motor-starter': () => renderStarterSimulation(),
  review: () => renderReview(),
  profile: () => renderAdminTools(),
  'circuit-builder': () => { renderCircuitWalkthrough(); renderVirtualInstruments(); },
  'fault-diagnosis': () => { if (onFaultDiagnosisOpen) onFaultDiagnosisOpen(); },
  'signal-model': () => renderSignalModel(),
  'fault-challenge': () => renderFaultChallenge()
};
function ensureModuleRendered(moduleId) {
  if (renderedModules.has(moduleId)) return;
  renderedModules.add(moduleId);
  const render = moduleRenderers[moduleId];
  if (render) render();
}

function getLocalMlServiceUrl() {
  const urlInput = $('#diagnosis-service-url');
  const url = new URL(urlInput?.value.trim() || 'http://127.0.0.1:8001');
  if (url.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    url.port !== '8001' || url.username || url.password ||
    url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Use the local AI service at http://127.0.0.1:8001 or http://localhost:8001.');
  }
  return url.origin;
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2800);
}

let switchModuleNavItems = null;
let switchModulePanels = null;

function switchModule(moduleId) {
  if (moduleId !== 'plc-lab') stopPlcScans();
  ensureModuleRendered(moduleId);
  switchModuleNavItems ||= $$('.nav-item');
  switchModulePanels ||= $$('.module');
  switchModuleNavItems.forEach(item => {
    const active = item.dataset.module === moduleId;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
  switchModulePanels.forEach(module => module.classList.toggle('active', module.id === `module-${moduleId}`));
  $('#module-title').textContent = moduleTitles[moduleId] || moduleTitles.dashboard;
  $('#sidebar').classList.remove('open');
  $('#menu-toggle').setAttribute('aria-expanded', 'false');
}

function renderModuleSwitcherOptions(query = '') {
  const options = $('#module-switcher-options');
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const modules = $$('.nav-item').map(item => ({
    id: item.dataset.module,
    label: item.querySelector('span').textContent.trim(),
    icon: item.querySelector('i')?.className || '',
    active: item.classList.contains('active')
  })).filter(item => item.label.toLocaleLowerCase().includes(normalizedQuery));

  options.replaceChildren();
  modules.forEach(module => {
    const button = document.createElement('button');
    button.className = 'module-switcher-option';
    button.type = 'button';
    button.dataset.module = module.id;
    button.setAttribute('aria-current', module.active ? 'page' : 'false');
    const icon = document.createElement('i');
    icon.className = module.icon;
    icon.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = module.label;
    button.append(icon, label);
    if (module.active) {
      const current = document.createElement('small');
      current.textContent = 'Current';
      button.append(current);
    }
    options.append(button);
  });

  $('#module-switcher-count').textContent = modules.length
    ? `${modules.length} ${modules.length === 1 ? 'tool' : 'tools'} found`
    : 'No tools match that search.';
}

function openModuleSwitcher() {
  const dialog = $('#module-switcher');
  if (dialog.open) return;
  $('#module-switcher-query').value = '';
  renderModuleSwitcherOptions();
  dialog.showModal();
  $('#module-switcher-query').focus();
}

function getSingleLineElements() {
  const starter = ['supply', 'main-board', 'protection', 'load'];
  try {
    const saved = JSON.parse(localStorage.getItem(singleLineStorageKey) || 'null');
    if (Array.isArray(saved) && saved.length >= 2 && saved.length <= 12 &&
        saved.every(item => Object.hasOwn(singleLineTypes, item))) return saved;
  } catch (error) {
    console.warn('Saved single-line practice diagram could not be restored; using the starter diagram.', error);
  }
  return starter;
}

function renderSingleLineDiagram() {
  const elements = getSingleLineElements();
  const canvas = $('#single-line-canvas');
  const width = Math.max(640, elements.length * 190);
  const positions = elements.map((_, index) => 70 + index * 190);
  const wires = positions.slice(0, -1).map((position, index) =>
    `<path class="single-line-wire" d="M${position + 48} 82H${positions[index + 1] - 48}"/><circle class="single-line-junction" cx="${positions[index + 1] - 48}" cy="82" r="4"/>`
  ).join('');
  const nodes = elements.map((type, index) => {
    const x = positions[index];
    return `<g><rect class="single-line-node" x="${x - 48}" y="48" width="96" height="68" rx="10"/><text class="single-line-index" x="${x}" y="70" text-anchor="middle">${String(index + 1).padStart(2, '0')}</text><text class="single-line-label" x="${x}" y="91" text-anchor="middle">${escapeHtml(singleLineTypes[type])}</text></g>`;
  }).join('');
  canvas.innerHTML = `<svg viewBox="0 0 ${width} 164" role="img" aria-label="${escapeHtml(elements.map(type => singleLineTypes[type]).join(' connected to '))}"><path class="single-line-bus" d="M${positions[0]} 82H${positions[positions.length - 1]}"/>${wires}${nodes}</svg>`;
  const hasSource = elements[0] === 'supply';
  const hasBoard = elements.includes('main-board') || elements.includes('sub-board');
  const hasProtection = elements.includes('protection');
  const hasLoad = elements.includes('load');
  const review = hasSource && hasBoard && hasProtection && hasLoad;
  $('#single-line-status').textContent = `${elements.length} elements. ${review
    ? 'The practice chain includes a source, board, protective-device symbol, and load. This is not a technical validation.'
    : 'For the learning prompt, consider including a source, a board, a protective-device symbol, and a load.'}`;
  $('#single-line-remove').disabled = elements.length <= 2;
  $('#single-line-add').disabled = elements.length >= 12;
}

function updateVerificationPractice() {
  const checked = $$('#verification-checks input:checked').length;
  const total = $$('#verification-checks input').length;
  $('#verification-progress').textContent = `${checked} / ${total}`;
  const result = $('#verification-summary');
  if (checked === total) {
    result.innerHTML = '<p class="eyebrow">Practice status</p><h3>Evidence review complete</h3><p>All practice prompts are marked. This indicates checklist completion only; it is not an inspection result, verification pass, or compliance statement.</p>';
  } else if (checked > 0) {
    result.innerHTML = `<p class="eyebrow">Practice status</p><h3>${checked} of ${total} prompts reviewed</h3><p>Continue the instructor-led evidence discussion. Open items still need review; no physical tests were performed.</p>`;
  } else {
    result.innerHTML = '<p class="eyebrow">Practice status</p><h3>Start with the evidence</h3><p>Complete the checklist to see a learning-only summary. A complete checklist does not mean an installation has passed verification.</p>';
  }
  const state = Object.fromEntries($$('#verification-checks input').map(input => [input.value, input.checked]));
  localStorage.setItem(verificationStorageKey, JSON.stringify(state));
}

function restoreVerificationPractice() {
  try {
    const saved = JSON.parse(localStorage.getItem(verificationStorageKey) || '{}');
    const state = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
    $$('#verification-checks input').forEach(input => { input.checked = state[input.value] === true; });
  } catch (error) {
    console.warn('Saved verification practice checklist could not be restored; opening a blank checklist.', error);
  }
  updateVerificationPractice();
}

function renderStarterSimulation() {
  const running = starterSimulation.running;
  const starDelta = starterSimulation.mode === 'star-delta';
  const starterName = starDelta ? 'Star-delta' : 'Direct-on-line';
  const stage = !running ? 'idle' : starDelta ? starterSimulation.stage : 'run';
  const stageLabel = stage === 'star' ? 'star stage' : stage === 'delta' ? 'delta stage' : 'running';
  $('#starter-state').textContent = starterSimulation.overloadTripped
    ? 'Stopped · simulated overload'
    : running ? `${starterName} · ${stageLabel}` : 'Stopped';
  $('#starter-explanation').textContent = starterSimulation.overloadTripped
    ? 'The simulated overload input has opened the control permissive. Review why reset is separate from restart.'
    : running && stage === 'star'
      ? 'The training sequence is in its initial star stage. Advance the simulated timer to explore the transition concept.'
      : running
        ? 'The simulated run command is active. The model contains no real motor, contactors, or safety hardware.'
        : 'Start is available while the simulated overload is healthy.';
  $('#starter-run-indicator').textContent = `Motor command: ${running ? 'on' : 'off'}`;
  $('#starter-stage-indicator').textContent = `Sequence: ${running ? stage : 'idle'}`;
  $('#starter-overload-indicator').textContent = `Overload input: ${starterSimulation.overloadTripped ? 'tripped' : 'healthy'}`;
  $('#starter-overload').setAttribute('aria-pressed', String(starterSimulation.overloadTripped));
  $('#starter-transition').hidden = !(running && starDelta && stage === 'star');
  $('#starter-start').disabled = running || starterSimulation.overloadTripped;
}

function compareProtectionExample(event) {
  event.preventDefault();
  const downstream = Number($('#coord-downstream').value);
  const upstream = Number($('#coord-upstream').value);
  const faultLevel = Number($('#coord-fault-level').value);
  const breakingCapacity = Number($('#coord-breaking-capacity').value);
  if (![downstream, upstream, faultLevel, breakingCapacity].every(Number.isFinite) || !event.currentTarget.reportValidity()) return;
  const ratingOrder = upstream > downstream;
  const capacityCheck = breakingCapacity >= faultLevel;
  $('#coordination-result').innerHTML = `<p class="eyebrow">Learning result</p><h3>${ratingOrder ? 'Nominal rating order shown' : 'Review nominal rating order'}</h3><p>${ratingOrder
    ? 'The upstream nominal rating is greater than the downstream rating in this example.'
    : 'The upstream nominal rating is not greater than the downstream rating in this example.'} ${capacityCheck
    ? 'The entered breaking-capacity value is at least the illustrative fault-level value.'
    : 'The entered breaking-capacity value is below the illustrative fault-level value and needs investigation in a real design.'}</p><p><strong>Not determined:</strong> selectivity, discrimination, device suitability, or installation safety. Compare manufacturer curves and verify the actual design independently.</p>`;
}

function calculateRenewablesExample(event) {
  event.preventDefault();
  const dailyEnergy = Number($('#renew-daily-energy').value);
  const sunHours = Number($('#renew-sun-hours').value);
  const systemYield = Number($('#renew-system-yield').value);
  const autonomy = Number($('#renew-autonomy').value);
  const voltage = Number($('#renew-battery-voltage').value);
  const usableFraction = Number($('#renew-usable-fraction').value);
  const values = [dailyEnergy, sunHours, systemYield, autonomy, voltage, usableFraction];
  if (!values.every(Number.isFinite) || !event.currentTarget.reportValidity()) return;
  const arrayPowerKw = dailyEnergy / (sunHours * systemYield);
  const nominalBatteryKwh = dailyEnergy * autonomy / usableFraction;
  const nominalBatteryAh = nominalBatteryKwh * 1000 / voltage;
  $('#renewables-result').innerHTML = `<p class="eyebrow">Illustrative learning estimate</p><h3>Compare the energy and storage concepts</h3><div class="learning-metrics"><span><small>PV array estimate</small><strong>${arrayPowerKw.toFixed(2)} kW</strong></span><span><small>Nominal battery energy</small><strong>${nominalBatteryKwh.toFixed(2)} kWh</strong></span><span><small>Battery at ${voltage.toFixed(0)} V</small><strong>${nominalBatteryAh.toFixed(0)} Ah</strong></span></div><p>These are simplified energy-balance values from the entered assumptions. They do not account for design margins, charge/discharge rates, surge demand, equipment limits, or site conditions.</p>`;
}

function hasWalkthroughConnection(components, wires, fromTypes, toTypes, conductors) {
  const fromIds = new Set(components.filter(item => fromTypes.includes(item.dataset.type)).map(item => item.id));
  const toIds = new Set(components.filter(item => toTypes.includes(item.dataset.type)).map(item => item.id));
  return wires.some(wire => fromIds.has(wire.from) && toIds.has(wire.to) && conductors.includes(wire.conductor));
}

function renderCircuitWalkthrough() {
  const step = $('#walkthrough-step');
  const count = $('#walkthrough-count');
  const progress = $('#walkthrough-progress');
  const hint = $('#walkthrough-hint');
  const checkButton = $('#walkthrough-check');
  if (!step || !count || !progress || !hint || !checkButton) return;
  const complete = circuitWalkthroughIndex >= circuitWalkthroughSteps.length;
  const started = circuitWalkthroughIndex >= 0;
  count.textContent = complete ? 'Complete' : started
    ? `Step ${circuitWalkthroughIndex + 1} of ${circuitWalkthroughSteps.length}`
    : 'Ready';
  step.textContent = complete
    ? 'Walkthrough complete. Validate the finished topology, then run the training simulation.'
    : started
      ? circuitWalkthroughSteps[circuitWalkthroughIndex].prompt
      : 'Start when ready. Place a source, MCB and lamp, then make the three guided connections.';
  hint.textContent = complete || !started
    ? 'Use the component toolbox, then enable Connect components. Your existing canvas will be preserved.'
    : circuitWalkthroughSteps[circuitWalkthroughIndex].hint;
  checkButton.disabled = !started || complete;
  progress.innerHTML = circuitWalkthroughSteps.map((item, index) =>
    `<span class="${index < circuitWalkthroughIndex ? 'done' : index === circuitWalkthroughIndex ? 'current' : ''}" aria-label="Step ${index + 1}${index < circuitWalkthroughIndex ? ' complete' : ''}">${index < circuitWalkthroughIndex ? '<i class="fa-solid fa-check"></i>' : index + 1}</span>`
  ).join('');
}

function startCircuitWalkthrough() {
  circuitWalkthroughIndex = 0;
  renderCircuitWalkthrough();
}

function checkCircuitWalkthroughStep() {
  if (circuitWalkthroughIndex < 0 || circuitWalkthroughIndex >= circuitWalkthroughSteps.length) return;
  const components = $$('.circuit-component');
  const step = circuitWalkthroughSteps[circuitWalkthroughIndex];
  if (!step.check(components, circuitConnections)) {
    $('#walkthrough-hint').textContent = step.hint;
    showToast('Complete the highlighted walkthrough step, then check again.');
    return;
  }
  circuitWalkthroughIndex += 1;
  renderCircuitWalkthrough();
  if (circuitWalkthroughIndex === circuitWalkthroughSteps.length) {
    validateCircuit();
    showToast('Circuit walkthrough complete.');
  }
}

function clearEngineeringPlot(id, message = 'Run the calculation to plot these values.') {
  const target = $(`#${id}`);
  if (!target) return;
  target.setAttribute('aria-label', message);
  target.innerHTML = `<p class="plot-placeholder">${escapeHtml(message)}</p>`;
}

function renderEngineeringPlot(id, { xLabel, yLabel, series }) {
  const target = $(`#${id}`);
  if (!target) return;
  const validSeries = (Array.isArray(series) ? series : []).map(item => ({
    name: item.name,
    points: (Array.isArray(item.points) ? item.points : []).filter(point =>
      Number.isFinite(point.x) && Number.isFinite(point.y)
    )
  })).filter(item => item.points.length > 0);
  if (!validSeries.length) {
    clearEngineeringPlot(id);
    return;
  }
  const allPoints = validSeries.flatMap(item => item.points);
  const xMin = Math.min(0, ...allPoints.map(point => point.x));
  const xMax = Math.max(...allPoints.map(point => point.x));
  const yMin = Math.min(0, ...allPoints.map(point => point.y));
  const yMax = Math.max(...allPoints.map(point => point.y), 1e-9);
  const left = 52, top = 12, width = 630, height = 150;
  const x = value => left + (value - xMin) / (xMax - xMin || 1) * width;
  const y = value => top + height - (value - yMin) / (yMax - yMin || 1) * height;
  const colors = ['#117fa2', '#d59624', '#31966c', '#806bd1'];
  const grid = Array.from({ length: 5 }, (_, index) => {
    const py = top + index * height / 4;
    const value = yMax - index * (yMax - yMin) / 4;
    return `<path class="plot-grid-line" d="M${left} ${py}H${left + width}"/><text class="plot-tick" x="${left - 7}" y="${py + 3}" text-anchor="end">${value.toPrecision(3)}</text>`;
  }).join('');
  const paths = validSeries.map((item, index) => {
    const d = item.points.map((point, pointIndex) =>
      `${pointIndex ? 'L' : 'M'}${x(point.x).toFixed(1)} ${y(point.y).toFixed(1)}`
    ).join('');
    const marker = item.points.length === 1
      ? `<circle class="plot-marker" fill="${colors[index % colors.length]}" cx="${x(item.points[0].x)}" cy="${y(item.points[0].y)}" r="4"/>`
      : '';
    return `<path class="plot-series" stroke="${colors[index % colors.length]}" d="${d}"/>${marker}`;
  }).join('');
  const legend = validSeries.map((item, index) =>
    `<span><i style="--plot-color:${colors[index % colors.length]}"></i>${escapeHtml(item.name)}</span>`
  ).join('');
  target.innerHTML = `<svg class="plot-svg" viewBox="0 0 720 205" role="img" aria-label="${escapeHtml(`${yLabel} by ${xLabel}`)}"><g>${grid}</g><path class="plot-axis" d="M${left} ${top}V${top + height}H${left + width}"/><text class="plot-axis-label" x="12" y="18">${escapeHtml(yLabel)}</text><text class="plot-axis-label" x="${left + width / 2}" y="184" text-anchor="middle">${escapeHtml(xLabel)}</text>${paths}<text class="plot-tick" x="${left}" y="${top + height + 14}" text-anchor="middle">${xMin.toPrecision(3)}</text><text class="plot-tick" x="${left + width}" y="${top + height + 14}" text-anchor="middle">${xMax.toPrecision(3)}</text></svg><div class="plot-legend">${legend}</div>`;
  target.setAttribute('aria-label', `${yLabel} plotted against ${xLabel}.`);
}

const signalModelDemoDataset = [
  { label: 'healthy', features: { current_rms: 10, current_crest: 1.4, voltage_rms: 230, voltage_sag: 0.02, vibration_rms: 0.5, temperature_mean: 45, temperature_spread: 2 } },
  { label: 'healthy', features: { current_rms: 11, current_crest: 1.5, voltage_rms: 228, voltage_sag: 0.03, vibration_rms: 0.6, temperature_mean: 47, temperature_spread: 3 } },
  { label: 'healthy', features: { current_rms: 9.5, current_crest: 1.35, voltage_rms: 231, voltage_sag: 0.01, vibration_rms: 0.45, temperature_mean: 44, temperature_spread: 2 } },
  { label: 'faulted', features: { current_rms: 18, current_crest: 2.4, voltage_rms: 210, voltage_sag: 0.12, vibration_rms: 4.5, temperature_mean: 75, temperature_spread: 18 } },
  { label: 'faulted', features: { current_rms: 20, current_crest: 2.6, voltage_rms: 205, voltage_sag: 0.15, vibration_rms: 5.2, temperature_mean: 80, temperature_spread: 22 } },
  { label: 'faulted', features: { current_rms: 17, current_crest: 2.3, voltage_rms: 212, voltage_sag: 0.1, vibration_rms: 4.1, temperature_mean: 72, temperature_spread: 16 } }
];

const faultChallengeScenarios = [
  {
    id: 'fc-overload',
    title: 'Motor trips on overload',
    symptom: 'A conveyor motor draws sustained current above nameplate and the thermal overload trips after a few minutes.',
    injected: 'Mechanical overload (belt jam / excess load)',
    options: ['Increase the overload setting so it stops tripping', 'Investigate the driven load and current against nameplate before resetting', 'Replace the motor with a larger frame immediately'],
    answer: 1,
    rationale: 'Sustained over-current points to a driven-load or supply problem. Raising the trip defeats protection; the load must be investigated against nameplate first.'
  },
  {
    id: 'fc-led-flicker',
    title: 'LED string flickers and dims',
    symptom: 'A lighting circuit flickers, some fittings are dim, and the effect worsens as more load is switched on.',
    injected: 'Loose/poor neutral connection',
    options: ['Swap all the LED fittings', 'Check the neutral and terminations for a loose or high-resistance joint', 'Ignore it because LEDs are low power'],
    answer: 1,
    rationale: 'A high-resistance neutral causes voltage imbalance and dimming that scales with load. Terminations must be checked and made safe before re-energising.'
  },
  {
    id: 'fc-rcd-trip',
    title: 'RCD trips intermittently',
    symptom: 'A residual-current device trips at random times, more often when a particular appliance is used.',
    injected: 'Earth leakage from a faulty appliance',
    options: ['Replace the RCD with a higher rating', 'Isolate the suspect appliance and test for earth leakage', 'Tape over the tripped RCD to keep the circuit on'],
    answer: 1,
    rationale: 'Intermittent earth leakage usually follows a specific load. The appliance should be isolated and tested; bypassing or up-rating the RCD removes protection.'
  },
  {
    id: 'fc-voltage-sag',
    title: 'Voltage sags under load',
    symptom: 'Terminal voltage drops well below nominal whenever a large load starts, then recovers when it stops.',
    injected: 'High circuit impedance / undersized conductor',
    options: ['Fit a bigger load to raise the voltage', 'Check conductor size, length, and connections for excessive voltage drop', 'Reduce the supply frequency'],
    answer: 1,
    rationale: 'Load-dependent sag indicates excessive series impedance. Conductor sizing, length, and joint resistance must be reviewed against the standard.'
  },
  {
    id: 'fc-plc-input',
    title: 'PLC input stays ON',
    symptom: 'A digital input remains energised regardless of the field device, and the connected machine will not reset.',
    injected: 'Shorted sensor / welded contact',
    options: ['Force the input off in software permanently', 'Check the field device and wiring for a short or welded contact', 'Replace the PLC CPU'],
    answer: 1,
    rationale: 'A stuck input is almost always a field wiring or device fault. The field device and cabling must be inspected; forcing it in software hides the fault.'
  }
];
const i18nMessages = {
  en: {
    'label.workspace': 'Workspace', 'label.tools': 'Engineering tools',
    'top.training': 'Training operations', 'top.find': 'Find a tool',
    'nav.dashboard': 'Dashboard', 'nav.calculators': 'Load & Cable Sizing',
    'nav.load-schedule': 'Load Schedule', 'nav.motor-design': 'Motor Feeder Design',
    'nav.protection-coordination': 'Protection Coordination', 'nav.compliance': 'Design & Compliance',
    'nav.arc-flash': 'Arc Flash & Safety', 'nav.single-line': 'Single-Line Builder',
    'nav.renewables': 'Renewables Lab', 'nav.energy-drives': 'Energy & Drives',
    'nav.installation': 'Installation Planner', 'nav.components': 'Component Selector',
    'nav.boq': 'BOQ Generator', 'nav.circuit-builder': 'Circuit Builder',
    'nav.plc-lab': 'PLC Simulator', 'nav.motor-starter': 'Motor Starter Lab',
    'nav.verification': 'Verification Practice', 'nav.troubleshooting': 'Troubleshooting',
    'nav.station-diagnostics': 'Power Station Lab', 'nav.electronics-lab': 'Electronics Lab',
    'nav.fault-diagnosis': 'Fault Diagnosis AI', 'nav.signal-model': 'Explainable Model',
    'nav.fault-challenge': 'Fault Challenge', 'nav.lessons': 'Lessons',
    'nav.learning-paths': 'Learning Paths', 'nav.review': 'Instructor Review',
    'nav.profile': 'Profile', 'nav.library': 'Datasheet Library',
    'nav.backup-supply': 'Transformer & UPS',
    'nav.ai-lab': 'AI & ML Lab',
    'nav.training': 'Assessments & Drills',
    'nav.certificates': 'Certificates',
    'sm.title': 'Explainable signal model',
    'sm.intro': 'Train a transparent nearest-centroid classifier from your own labelled examples, then classify a new signal and see which engineered features drove the decision.',
    'fc.title': 'Fault-injection challenge',
    'fc.intro': 'Read each injected-fault scenario, choose the safest evidence-led response, then check your score, accuracy, and streak.',
    'bs.intro': 'Size a distribution transformer with ambient, altitude, harmonic and growth factors, and a UPS with battery autonomy.',
    'btn.demo': 'Demo dataset', 'btn.clear': 'Clear', 'btn.addExample': 'Add example', 'btn.train': 'Train model', 'btn.classify': 'Classify', 'btn.check': 'Check answers', 'btn.reset': 'Reset', 'btn.sizeTx': 'Size the transformer', 'btn.sizeUps': 'Size the UPS'.replace(/^/, ''),
    'btn.shareLink': 'Share link', 'btn.importCsv': 'Import CSV', 'btn.csvTemplate': 'CSV template',
    'tr.eyebrow': 'Training modes', 'tr.assessEyebrow': 'Timed assessment',
    'tr.intro': 'Timed knowledge checks and hands-on fault-finding in the circuit builder. Scores and progress stay on this device.',
    'tr.assessTitle': 'Knowledge check', 'tr.startAssessment': 'Start assessment', 'tr.submitAssessment': 'Submit answers',
    'tr.assessHint': '10 questions, 10 minutes. Time remaining:', 'tr.assessHint2': 'Unanswered questions count as incorrect when time expires.',
    'tr.historyTitle': 'Attempt history',
    'tr.drillsEyebrow': 'Fault-finding drills', 'tr.drillsTitle': 'Diagnose the injected fault', 'tr.completed': 'Completed',
    'tr.drillsIntro': 'Each drill loads a circuit in the Circuit Builder with a hidden fault. Run the simulation, read the virtual meter, then record your diagnosis.',
    'rq.eyebrow': 'Spaced repetition', 'rq.title': "Today's review queue",
    'ph.eyebrow': 'Field evidence', 'ph.projectTitle': 'Project photos', 'ph.diagTitle': 'Diagnosis photos', 'ph.addPhoto': 'Add photo',
    'ph.empty': 'No photos attached yet. Photos are compressed and stored only on this device.',
    'cer.eyebrow': 'Completion certificates', 'cer.title': 'Certificates',
    'cer.intro': 'Generate a PDF certificate for completed lessons, drills, challenges and assessments. Certificates are created on this device.',
    'cer.student': 'Student', 'cer.generate': 'Generate certificate', 'cer.download': 'Download PDF',
    'cer.noCertificates': 'No completed milestones yet. Complete lessons, drills or assessments to unlock certificates.',
    'cer.issued': 'Issued', 'cer.grade': 'Grade', 'cer.noGrade': '—',
    'cer.distinction': 'Distinction', 'cer.merit': 'Merit', 'cer.pass': 'Pass'
  },
  ha: {
    'label.workspace': 'Wurin aiki', 'label.tools': "Kayan injiniya",
    'top.training': 'Ayyukan horo', 'top.find': 'Nemo kayan',
    'nav.dashboard': 'Dashboard', 'nav.calculators': 'Nauyin & girman waya',
    'nav.load-schedule': 'Tsarin nauyi', 'nav.motor-design': 'Zanen ciyar da mota',
    'nav.protection-coordination': 'Tsarin karewa', 'nav.compliance': "Zane & bin ka'idoji",
    'nav.arc-flash': 'Wutar arc & tsaro', 'nav.single-line': 'Mai gina layi daya',
    'nav.renewables': 'Dakin makamashi sabuntawa', 'nav.energy-drives': 'Makamashi & injina',
    'nav.signal-model': 'Samfurin bayani', 'nav.fault-challenge': 'Kalubalen matsala',
    'nav.lessons': 'Darussa', 'nav.learning-paths': 'Hanyoyin koyo',
    'nav.components': 'Zaben kayan', 'nav.boq': 'Lissafin adadi',
    'nav.circuit-builder': 'Mai gina zobe', 'nav.plc-lab': 'PLC Ladder Logic',
    'nav.troubleshooting': 'Neman matsala', 'nav.station-diagnostics': 'Nazarin tasha',
    'nav.electronics-lab': 'Dakin lantarki', 'nav.fault-diagnosis': 'Ganin matsala AI',
    'nav.library': 'Labarin bayani', 'nav.review': 'Binciken malami', 'nav.profile': 'Bayanin offline',
    'sm.title': 'Samfurin siginar bayani',
    'sm.intro': 'Yi amfani da samfurin da ka ba da alama, sannan a rarraba sabuwar sigina tare da nuna wadannan halaye suka yi tasiri.',
    'fc.title': 'Kalubalen saka matsala',
    'fc.intro': 'Karanta kowane yanayin da aka saka, zabi mafi amincin amsa, sannan a duba maki daidaito da jerin.',
    'nav.backup-supply': 'Transformer & UPS',
    'nav.ai-lab': 'AI & ML Lab',
    'bs.intro': 'Yi girman transformer da abubuwan da ke shafar sa, da kuma UPS da isasshen batir.',
    'btn.demo': 'Shafin bayani', 'btn.clear': 'Share', 'btn.addExample': 'Kara misali', 'btn.train': 'Horar da samfuri', 'btn.classify': 'Rarraba', 'btn.check': 'Duba amsa', 'btn.reset': 'Sake', 'btn.sizeTx': 'Yi girman transformer', 'btn.sizeUps': 'Yi girman UPS',
    'nav.training': 'Gwaji da atisaye',
    'btn.shareLink': 'Raba hanyar haɗi', 'btn.importCsv': 'Shigo da CSV', 'btn.csvTemplate': 'Samfurin CSV',
    'tr.eyebrow': 'Hanyoyin horo', 'tr.assessEyebrow': 'Gwaji mai lokaci',
    'tr.intro': 'Gwaje-gwaje masu lokaci da neman matsala a hannu a cikin mai gina zobe. Maki da ci gaba suna zama a wannan naura.',
    'tr.assessTitle': 'Binciken ilimi', 'tr.startAssessment': 'Fara gwaji', 'tr.submitAssessment': 'Mika amsoshi',
    'tr.assessHint': 'Tambayoyi 10, minti 10. Lokacin da ya rage:', 'tr.assessHint2': 'Tambayoyin da ba a amsa ba ana kirga su a matsayin ba daidai ba lokacin da lokaci ya kare.',
    'tr.historyTitle': 'Tarihin kokari',
    'tr.drillsEyebrow': 'Atisayen neman matsala', 'tr.drillsTitle': 'Gano matsalar da aka saka', 'tr.completed': 'An kammala',
    'tr.drillsIntro': 'Kowane atisaye yana lodar zobe a cikin mai gina zobe da matsala a ɓoye. Gudanar da kwaikwayo, karanta mita, sannan a rubuta ganewar ku.',
    'rq.eyebrow': 'Sake maimaitawa a lokaci', 'rq.title': 'Jerin sake dubawa na yau',
    'ph.eyebrow': 'Shaidar filin aiki', 'ph.projectTitle': 'Hotunan aikin', 'ph.diagTitle': 'Hotunan ganewar matsala', 'ph.addPhoto': 'Kara hoto',
    'ph.empty': 'Ba hotuna tukuna. Ana matse hotuna kuma suna zama a wannan naura kawai.',
    'cer.eyebrow': 'Tsarin certificeti', 'cer.title': 'Certificates',
    'cer.intro': 'Samun PDF certificeti ga ivaluwa tare da darussa, atisaye, kwabalfe da binciken. Certificeti sun samun a wannan naura.',
    'cer.student': 'Mutum', 'cer.generate': 'Samun certificeti', 'cer.download': 'Kammala PDF',
    'cer.noCertificates': 'Ba ivaluwa babu daga gobe. Kumile darussa, atisaye da binciken zuwa samun certificeti.',
    'cer.issued': 'An samu', 'cer.grade': 'Gradingi', 'cer.noGrade': '—',
    'cer.distinction': 'Mai kyau', 'cer.merit': 'Mai kyau', 'cer.pass': 'Sharhi'
  },
  yo: {
    'label.workspace': 'Opo ise', 'label.tools': 'Ohun egun',
    'top.training': 'Ise eko', 'top.find': 'Wa ohun',
    'nav.dashboard': 'Dashboard', 'nav.calculators': 'Ife & iwon waya',
    'nav.load-schedule': 'Ipin ife', 'nav.motor-design': 'Apa ifipani motor',
    'nav.protection-coordination': 'Ilana ominira', 'nav.compliance': 'Apa & ibele',
    'nav.arc-flash': 'Tanran arc & aabo', 'nav.single-line': 'Olupin ona okan',
    'nav.renewables': 'Lab agbona tuntun', 'nav.energy-drives': 'Agbona & awon ofa',
    'nav.signal-model': 'Aworan itupalotede', 'nav.fault-challenge': 'Ogun esubi',
    'nav.lessons': 'Eko', 'nav.learning-paths': 'Ona eko',
    'nav.components': 'Iyan aaye', 'nav.boq': 'Owo ohun',
    'nav.circuit-builder': 'Olupin ehin', 'nav.plc-lab': 'PLC Ladder Logic',
    'nav.troubleshooting': 'Wadi esubi', 'nav.station-diagnostics': 'Abo ile itura',
    'nav.electronics-lab': 'Lab emi', 'nav.fault-diagnosis': 'Ojute esubi AI',
    'nav.library': 'Ife kiko data', 'nav.review': 'Abo oluko', 'nav.profile': 'Ogo offline',
    'nav.backup-supply': 'Transformer & UPS',
    'nav.ai-lab': 'Eka AI & ML',
    'sm.title': 'Aworan itan asiwere',
    'sm.intro': 'Ko ere itupalotede lati awon apeere re, lehinna se asiwere aaye tuntun ati rii awon eya ti o se pinnu.',
    'fc.title': 'Ogun fifun esubi',
    'fc.intro': 'Ka ka si akono esubi kokan, yan aaboju ti o ni aabo julo, lehinna sayewo akongi, ominira, ati asan.',
    'bs.intro': 'Tun transformer nipin eko agbegbe ati UPS pelu agbara batiri to to.',
    'btn.demo': 'Apeere data', 'btn.clear': 'Pa', 'btn.addExample': 'Fi apeere', 'btn.train': 'Ko ere', 'btn.classify': 'Se asiwere', 'btn.check': 'Sayewo esi', 'btn.reset': 'Tun', 'btn.sizeTx': 'Tun transformer', 'btn.sizeUps': 'Tun UPS',
    'nav.training': 'Igbeyewo & ere ada',
    'btn.shareLink': 'Pin asopo', 'btn.importCsv': 'Gbe CSV wole', 'btn.csvTemplate': 'Apeere CSV',
    'tr.eyebrow': 'Awon ona ikoni', 'tr.assessEyebrow': 'Idanwo akoko',
    'tr.intro': 'Awon idanwo akoko ati wiwa esubi lowo ninu olupin ehin. Awon ami ati ilosiwaju wa lori ero yi.',
    'tr.assessTitle': 'Igbeyewo imo', 'tr.startAssessment': 'Bere idanwo', 'tr.submitAssessment': 'Fi awon esi ranse',
    'tr.assessHint': 'Awon ibeere 10, iseku 10. Akoko ti o ku:', 'tr.assessHint2': 'Awon ibeere ti ko ni idahun ni a ka bi eyi ti ko to nigbati akoko ba pari.',
    'tr.historyTitle': 'Itan igbiyanju',
    'tr.drillsEyebrow': 'Ere wiwa esubi', 'tr.drillsTitle': 'Se ayewoda esubi ti a fi sinu', 'tr.completed': 'Ti pari',
    'tr.drillsIntro': 'Ada kookan n gbe ehin sinu olupin ehin pelu esubi ti o pamọ. Sa ere, ka meta, lehinna ko ayewoda re sile.',
    'rq.eyebrow': 'Atunse ni akoko', 'rq.title': 'Atokajo atunse oni',
    'ph.eyebrow': 'Eri ise aaye', 'ph.projectTitle': 'Awon foto ise', 'ph.diagTitle': 'Awon foto ayewoda', 'ph.addPhoto': 'Fi foto kun',
    'ph.empty': 'Ko si foto sibesibe. Awon foto wa lori ero yi nikan.',
    'cer.eyebrow': 'Awọn sertifiki pẹlu', 'cer.title': 'Sertifiki',
    'cer.intro': 'Ṣe akọya PDF sertifiki si ẹya ti pẹlú darussa, èrè, iṣẹ́-ṣìsẹ̀ àwọn àkọ̀kọ́ àti idanwo. Sertifiki wa n ní àkọ́yànlé yìí.',
    'cer.student': 'Akọkọ', 'cer.generate': 'Ṣẹ̀lẹ̀̀ sertifiki', 'cer.download': 'Dọ́kọ́ PDF',
    'cer.noCertificates': 'Kò ní ẹya pẹlú ní tólú. Gbé darussa, èrè àti idanwo nípa láti bẹ̀ẹ̀rẹ̀ sertifiki.',
    'cer.issued': 'Ti ra', 'cer.grade': 'Ọ̀kọ̀ọ̀', 'cer.noGrade': '—',
    'cer.distinction': 'Ìfẹ́fẹ́', 'cer.merit': 'Ìfẹ́fẹ́', 'cer.pass': 'Pẹ̀lú'
  },
  ig: {
    'label.workspace': 'Ebe oru', 'label.tools': 'Ngwa injinia',
    'top.training': 'Oru imuta', 'top.find': 'Chota ngwa',
    'nav.dashboard': 'Dashboard', 'nav.calculators': 'Ibu & nhazi waya',
    'nav.load-schedule': 'Ndepụta ibu', 'nav.motor-design': 'Nhazi mee motor',
    'nav.protection-coordination': 'Nhazi nchedo', 'nav.compliance': 'Nhazi & itinye iwu',
    'nav.arc-flash': 'Oku arc & nchebe', 'nav.single-line': 'Onye nru otu ahi ri',
    'nav.renewables': 'Nlo ru mmụọ ike ohu ru', 'nav.energy-drives': 'Ike & mee',
    'nav.signal-model': 'Mkpisi anya nko wa', 'nav.fault-challenge': 'Ihe ima aka nsogbu',
    'nav.lessons': 'Ihe imuta', 'nav.learning-paths': 'Uzo imuta',
    'nav.components': 'Nho ru ngwa', 'nav.boq': 'Akwukwo ugwo',
    'nav.circuit-builder': 'Onye nru circuit', 'nav.plc-lab': 'PLC Ladder Logic',
    'nav.troubleshooting': 'Ido nsogbu', 'nav.station-diagnostics': 'Ncho pu station',
    'nav.electronics-lab': 'Nlo ru elektroniks', 'nav.fault-diagnosis': 'Imata nsogbu AI',
    'nav.library': 'Akwukwo data', 'nav.review': 'Nlele onye nkuzi', 'nav.profile': 'Profai lu offline',
    'nav.backup-supply': 'Transformer & UPS',
    'nav.ai-lab': 'Nlo AI & ML',
    'sm.title': 'Mkpisi iko akara nko wa',
    'sm.intro': 'Zuo ihe nlo ru site na ihe atu gi, mgbe ahu kewaa akara ohu ru ma hu ka njirimara si emeta mkpebi.',
    'fc.title': 'Ihe ima aka itinye nsogbu',
    'fc.intro': 'Guo o bula oru nsogbu, ho ro nzaghachi kachasị nchebe, mgbe ahu lelee akara, ziri ezi, na usoro.',
    'bs.intro': 'Tun transformer na ibu nkesa na UPS na ndu batri.',
    'btn.demo': 'Ihe atu data', 'btn.clear': 'Hichapu', 'btn.addExample': 'Tinye ihe atu', 'btn.train': 'Zuo ihe nlo ru', 'btn.classify': 'Kewaa', 'btn.check': 'Lelee nzaghachi', 'btn.reset': 'Teta', 'btn.sizeTx': 'Tun transformer', 'btn.sizeUps': 'Tun UPS',
    'nav.training': 'Nyochaa & ime',
    'btn.shareLink': 'Kekọrịta njikọ', 'btn.importCsv': 'Webata CSV', 'btn.csvTemplate': 'Ihe atu CSV',
    'tr.eyebrow': 'Uzo imuta', 'tr.assessEyebrow': 'Nyochaa oge',
    'tr.intro': "Nyochaa nwere oge na ichota nsogbu n'aka na onye nru circuit. Akara na omume na-anọgide na ngwa a.",
    'tr.assessTitle': 'Nyochaa ihe omuma', 'tr.startAssessment': 'Bido nyochaa', 'tr.submitAssessment': 'Zitere aziza',
    'tr.assessHint': 'Ajuju 10, nkeji 10. Oge fọduru:', 'tr.assessHint2': 'Ajuju ndị a zaleeghi ka ewe were dị ka ezighi ezi mgbe oge agwụ.',
    'tr.historyTitle': 'Akuko mbo',
    'tr.drillsEyebrow': 'Ime ịchọta nsogbu', 'tr.drillsTitle': 'Chọpụta nsogbu etinyere', 'tr.completed': 'Emechara',
    'tr.drillsIntro': "Ime ọbula na-ebu circuit n'ime onye nru circuit na nsogbu zoro ezo. Gbaa omume ahụ, gụọ mita, mgbe ahụ dee nchoputa gi.",
    'rq.eyebrow': 'Nlegharị anya oge', 'rq.title': 'Ndepụta nlegharị nke taa',
    'ph.eyebrow': 'Ihe akaebe ubi oru', 'ph.projectTitle': 'Foto oru ngo', 'ph.diagTitle': 'Foto nchoputa', 'ph.addPhoto': 'Tinye foto',
    'ph.empty': 'Foto adighi ka. A na-echikota foto ma ha na-anọ na ngwa a.',
    'cer.eyebrow': 'Sertifiki imụtụrụ', 'cer.title': 'Sertifiki',
    'cer.intro': 'Họrọ PDF sertifiki site nke icheta ụlọ akwụkwọ, imụtụrụ nsogbu, akụkọ na mpaghara na pdf. Sertifiki ga-akwụ na ngwa a.',
    'cer.student': 'Onye imụtụrụ', 'cer.generate': 'Tinye sertifiki', 'cer.download': 'Pụtaọrụ PDF',
    'cer.noCertificates': 'Sertifiki adịghị ụtụtụ. Tụta ụlọ akwụkwọ, imụtụrụ nsogbu na akụkọ mpaghara maka ị banye sertifiki.',
    'cer.issued': 'Emechara', 'cer.grade': 'Nkụwa', 'cer.noGrade': '—',
    'cer.distinction': 'Ozi ọtūtụ', 'cer.merit': 'Ozi ọtūtụ', 'cer.pass': 'Pịrị'
  }
};

let currentLang = 'en';
function t(key) {
  const pack = i18nMessages[currentLang] || i18nMessages.en;
  return (pack && pack[key]) || i18nMessages.en[key] || key;
}
function applyLanguage(lang) {
  currentLang = i18nMessages[lang] ? lang : 'en';
  try { localStorage.setItem('dangote-academy-lang', currentLang); } catch {}
  document.documentElement.lang = currentLang;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('.nav-item').forEach(el => {
    const span = el.querySelector('span');
    if (span) span.textContent = t('nav.' + el.dataset.module);
  });
  const active = document.querySelector('.nav-item.active');
  const title = $('#module-title');
  if (title && active) title.textContent = t('nav.' + active.dataset.module);
  document.querySelectorAll('.module[id^="module-"]').forEach(section => {
    const moduleId = section.id.replace(/^module-/, '');
    const heading = section.querySelector('.section-heading h2, .section-heading > div > h2');
    if (heading && i18nMessages.en['nav.' + moduleId]) heading.textContent = t('nav.' + moduleId);
  });
  const sel = $('#lang-select');
  if (sel) sel.value = currentLang;
}
