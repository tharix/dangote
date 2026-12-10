
function addCircuitDiagramPage(doc, circuit) {
  doc.addPage();
  doc.setFontSize(12);
  doc.setTextColor(16, 41, 66);
  doc.text('Circuit layout (simplified, not to scale)', 14, 24);
  const components = circuit?.components || [];
  const connections = circuit?.connections || [];
  if (!components.length) {
    doc.setFontSize(10);
    doc.text('No circuit components are recorded in this project.', 14, 40);
    return;
  }
  const lefts = components.map(item => Number(item.left) || 0);
  const tops = components.map(item => Number(item.top) || 0);
  const minLeft = Math.min(...lefts);
  const maxLeft = Math.max(...lefts);
  const minTop = Math.min(...tops);
  const maxTop = Math.max(...tops);
  const positions = new Map(components.map(item => [item.id, {
    x: maxLeft === minLeft ? 105 : 22 + ((Number(item.left) - minLeft) / (maxLeft - minLeft)) * 166,
    y: maxTop === minTop ? 130 : 50 + ((Number(item.top) - minTop) / (maxTop - minTop)) * 175
  }]));
  const conductorColors = {
    line: [128, 79, 37],
    'phase-a': [128, 79, 37],
    'phase-b': [35, 91, 157],
    'phase-c': [105, 61, 143],
    neutral: [30, 116, 186],
    earth: [48, 125, 66]
  };
  connections.forEach(connection => {
    const from = positions.get(connection.from);
    const to = positions.get(connection.to);
    if (!from || !to) return;
    const color = conductorColors[connection.conductor] || [90, 100, 110];
    doc.setDrawColor(...color);
    doc.setLineWidth(1);
    doc.line(from.x, from.y, to.x, to.y);
  });
  components.forEach((component, index) => {
    const point = positions.get(component.id);
    doc.setDrawColor(16, 41, 66);
    doc.setFillColor(255, 255, 255);
    doc.rect(point.x - 19, point.y - 10, 38, 20, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(16, 41, 66);
    doc.text(String(component.type || `Part ${index + 1}`).slice(0, 15), point.x, point.y + 2, { align: 'center' });
  });
  doc.setFontSize(8);
  doc.setTextColor(85, 95, 105);
  doc.text(`${components.length} components | ${connections.length} connections`, 14, 260);
  doc.text('Conductor colors are illustrative only; this diagram is not an installation drawing.', 14, 267);
}

async function exportEngineeringReportPdf() {
  try {
    await loadJsPdf();
  } catch {
    showToast('PDF export is unavailable because the bundled PDF libraries did not load.');
    return false;
  }
  if (!window.jspdf?.jsPDF || typeof window.jspdf.jsPDF.API?.autoTable !== 'function') {
    showToast('PDF export is unavailable because the bundled PDF libraries did not load.');
    return false;
  }
  try {
    const report = buildEngineeringReport();
    const project = report.project;
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    doc.setTextColor(16, 41, 66);
    doc.setFontSize(17);
    doc.text('Dangote Electrical Academy', 14, 20);
    doc.setFontSize(10);
    doc.setTextColor(95, 105, 115);
    doc.text('Unified engineering training report', 14, 28);
    doc.text(`Project: ${project.name}`, 14, 35);
    addEngineeringPdfTable(doc, 'Project and review', [
      ['Owner', project.owner?.name || 'Not recorded'],
      ['Role', project.owner?.role || 'Not recorded'],
      ['Status', project.status],
      ['Exported', new Date(report.exportedAt).toLocaleString()],
      ['BOQ estimate (NGN)', project.total],
      ['Engineering validation', 'Not validated for standards compliance']
    ]);
    addEngineeringPdfTable(doc, 'Load and cable sizing', reportRows(project.calculation));
    addEngineeringPdfTable(doc, 'Load schedule', [
      ...reportRows(project.schedule),
      ['Validation', project.scheduleValidation.valid ? 'Valid in training model' : project.scheduleValidation.message || 'Incomplete']
    ]);
    addEngineeringPdfTable(doc, 'Motor feeder estimate', reportRows(project.motorDesign));
    addEngineeringPdfTable(doc, 'Circuit validation', [
      ['Result', project.circuitValidation.valid ? 'Valid in training model' : 'Not validated'],
      ['Details', project.circuitValidation.message || 'No validation message recorded'],
      ['Components', String(project.circuit?.components?.length || 0)],
      ['Connections', String(project.circuit?.connections?.length || 0)]
    ]);
    addEngineeringPdfTable(doc, 'Bill of quantities',
      project.boq.map(item => [
        item.description,
        `${item.category} | ${item.quantity} ${item.unit} | NGN ${Number(item.quantity * item.price).toLocaleString('en-NG')}`
      ]));
    addEngineeringPdfTable(doc, 'Installation record', project.commissioning.map(item => [
      item.label || item.name || item.id || 'Check',
      `${item.status || 'not-recorded'}${item.evidence ? ` | ${item.evidence}` : ''}`
    ]));
    const standardsEvidence = DangoteAcademyCore.standardsEvidenceStatus(project.standardsReview);
    addEngineeringPdfTable(doc, 'Standards basis and external review record', [
      ['Record status', project.standardsReview.recordStatus],
      ['Evidence still required', standardsEvidence.missing.length ? standardsEvidence.missing.join('; ') : 'None recorded — fields complete (not verified by the app)'],
      ['Jurisdiction / authority', project.standardsReview.jurisdiction || 'Not recorded'],
      ['Standard / code', project.standardsReview.standard || 'Not recorded'],
      ['Edition / year', project.standardsReview.edition || 'Not recorded'],
      ['Amendments', project.standardsReview.amendments || 'Not recorded'],
      ['Reviewer', project.standardsReview.reviewerName || 'Not recorded'],
      ['Qualification / registration', project.standardsReview.reviewerQualification || 'Not recorded'],
      ['NEMSA certificate category / authorization reference', project.standardsReview.reviewerAuthorizationReference || 'Not recorded'],
      ['Organization', project.standardsReview.reviewerOrganization || 'Not recorded'],
      ['Review date', project.standardsReview.reviewDate || 'Not recorded'],
      ['Reviewer self-declaration', project.standardsReview.reviewerDeclaration ? 'Provided; not verified by the app' : 'Not provided'],
      ['Sources / evidence references', project.standardsReview.sourceReferences || 'Not recorded'],
      ...project.standardsReview.checks.map(item => {
        const check = standardsReviewChecks.find(entry => entry.id === item.id);
        return [check?.title || item.id, `${item.status}${item.note ? ` | ${item.note}` : ''}`];
      }),
      ...project.standardsReview.formulaCrosswalk.map(item => [
        `Review map: ${item.topic}`,
        `${item.references} ${item.review}`
      ])
    ]);
    addEngineeringPdfTable(doc, 'Learner progress', reportRows(report.learning.progress));
    addEngineeringPdfTable(doc, 'Review history', (project.review || []).map(item => [
      `${item.action} | ${item.actor || 'Unknown'}`,
      `${item.at ? new Date(item.at).toLocaleString() : ''}${item.comment ? ` | ${item.comment}` : ''}`
    ]));
    addCircuitDiagramPage(doc, project.circuit);
    const pageCount = doc.internal.getNumberOfPages();
    for (let page = 1; page <= pageCount; page += 1) {
      doc.setPage(page);
      doc.setFontSize(7);
      doc.setTextColor(110, 110, 110);
      doc.text('Training estimates only - not certified engineering advice or authorization to install or energize.', 14, 289);
      doc.text(`Page ${page} of ${pageCount}`, 196, 289, { align: 'right' });
    }
    const name = project.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'engineering-report';
    doc.save(`${name}-engineering-report.pdf`);
    showToast('Engineering report PDF exported.');
    return true;
  } catch (error) {
    console.error('Engineering report PDF export failed.', error);
    showToast('Engineering report PDF could not be generated.');
    return false;
  }
}

function createComponent(type, x, y, preferredId) {
  if (!circuitComponentTypes.includes(type)) throw new Error('Unsupported circuit component.');
  if (!Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) throw new Error('Component position must be numeric.');
  if (!restoringCircuit) pushCircuitHistory();
  const usePreferredId = restoringCircuit && typeof preferredId === 'string' &&
    /^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(preferredId) && !document.getElementById(preferredId);
  let id = usePreferredId ? preferredId : '';
  while (!id) {
    const candidate = `component-${componentId++}`;
    if (!document.getElementById(candidate)) id = candidate;
  }
  const labels = {
    'source-ac': ['AC mains', '∿'], battery: ['Battery', '＋'], 'bench-supply': ['Bench supply', '5V'],
    mcb: ['MCB', 'M'], rcd: ['RCD', 'R'], fuse: ['Fuse', 'F'], isolator: ['Isolator', 'I'],
    'switch-1way': ['Switch', '╱'], timer: ['Timer', 'T'], relay: ['Relay', 'K'],
    contactor: ['Contactor', 'K'], junction: ['Junction', '＋'], transformer: ['Transformer', 'T'],
    resistor: ['Resistor', 'R'], capacitor: ['Capacitor', 'C'], diode: ['Diode', '▷'],
    led: ['LED', '◉'], transistor: ['NPN transistor', 'Q'], lamp: ['Lamp', '◉'],
    socket: ['Socket', 'S'], motor: ['Motor', 'M']
  };
  const [label, symbol] = labels[type] || [type, '?'];
  const element = document.createElement('div');
  element.className = 'circuit-component'; element.id = id; element.dataset.type = type; element.dataset.state = ['mcb', 'rcd', 'fuse', 'isolator'].includes(type) ? 'on' : 'off'; element.dataset.timerSeconds = type === 'timer' ? '5' : '';
  if (componentValueDefaults[type]) element.dataset.value = String(componentValueDefaults[type].value);
  element.draggable = true; element.style.left = `${Math.max(0, x)}px`; element.style.top = `${Math.max(0, y)}px`;
  const extraTerminal = type === 'junction'
    ? '<button class="circuit-terminal terminal-branch-a" data-terminal="branch-a" aria-label="Junction branch A terminal"></button><button class="circuit-terminal terminal-branch-b" data-terminal="branch-b" aria-label="Junction branch B terminal"></button>'
    : '';
  element.innerHTML = `<button class="circuit-terminal terminal-in" data-terminal="in" aria-label="${label} input terminal"></button><div class="component-symbol">${symbol}</div><span class="component-label">${label}</span><button class="circuit-terminal terminal-out" data-terminal="out" aria-label="${label} output terminal"></button>${extraTerminal}<button class="remove-component" aria-label="Remove component"><i class="fa-solid fa-xmark"></i></button>`;
  element.addEventListener('dragstart', event => { const rect = element.getBoundingClientRect(); event.dataTransfer.setData('existing-id', id); event.dataTransfer.setData('offset-x', event.clientX - rect.left); event.dataTransfer.setData('offset-y', event.clientY - rect.top); });
  element.addEventListener('click', event => {
    if (event.target.closest('.remove-component')) { removeComponent(id); return; }
    const terminal = event.target.closest('.circuit-terminal');
    if (terminal && connectMode) { selectConnectionEndpoint(id, terminal.dataset.terminal); return; }
    if (connectMode) { selectConnectionEndpoint(id); return; }
    if (['switch-1way', 'mcb', 'rcd', 'fuse', 'isolator', 'relay', 'contactor'].includes(type)) {
      element.dataset.state = element.dataset.state === 'on' ? 'off' : 'on';
      checkCircuitLogic();
    } else {
      selectCircuitComponent(id);
    }
  });
  $('#circuit-canvas').appendChild(element);
  $('#canvas-instruction')?.remove();
  updateCircuitSummary();
  return id;
}

function selectCircuitComponent(id) {
  const component = $(`#${id}`);
  if (!component) return;
  $$('.selected-component').forEach(item => item.classList.remove('selected-component'));
  component.classList.add('selected-component');
  selectedComponentId = id;
  const type = component.dataset.type;
  const definition = componentValueDefaults[type];
  const panel = $('#component-properties');
  if (!panel) return;
  panel.hidden = !definition;
  if (!definition) return;
  $('#component-properties-title').textContent = `${component.querySelector('.component-label')?.textContent || type} properties`;
  $('#component-value-label').firstChild.textContent = `Value (${definition.unit})`;
  $('#component-value-input').min = String(definition.min);
  $('#component-value-input').max = String(definition.max);
  $('#component-value-input').value = component.dataset.value || String(definition.value);
  $('#component-properties-status').textContent = `Allowed range: ${definition.min}–${definition.max} ${definition.unit}.`;
}

function applyCircuitComponentValue() {
  const component = selectedComponentId ? $(`#${selectedComponentId}`) : null;
  const definition = component && componentValueDefaults[component.dataset.type];
  const input = $('#component-value-input');
  if (!component || !definition) {
    showToast('Select an adjustable component first.');
    return false;
  }
  const value = Number(input.value);
  if (!Number.isFinite(value) || value < definition.min || value > definition.max) {
    input.setCustomValidity(`Enter a value from ${definition.min} to ${definition.max} ${definition.unit}.`);
    input.reportValidity();
    return false;
  }
  input.setCustomValidity('');
  pushCircuitHistory();
  component.dataset.value = String(value);
  $('#component-properties-status').textContent = `Value set to ${value} ${definition.unit}.`;
  showToast('Component training value updated.');
  checkCircuitLogic();
  return true;
}

function dropComponent(event) {
  event.preventDefault();
  const canvas = $('#circuit-canvas'); const rect = canvas.getBoundingClientRect();
  const existingId = event.dataTransfer.getData('existing-id');
  const x = Math.round((event.clientX - rect.left - (Number(event.dataTransfer.getData('offset-x')) || 0)) / 20) * 20;
  const y = Math.round((event.clientY - rect.top - (Number(event.dataTransfer.getData('offset-y')) || 0)) / 20) * 20;
  if (existingId) { const item = $(`#${existingId}`); if (item) { pushCircuitHistory(); item.style.left = `${Math.max(0, x)}px`; item.style.top = `${Math.max(0, y)}px`; renderCircuitWires(); } return; }
  const type = event.dataTransfer.getData('type'); if (type) createComponent(type, x, y);
}

function removeComponent(id) {
  pushCircuitHistory();
  circuitConnections = circuitConnections.filter(connection => connection.from !== id && connection.to !== id);
  $(`#${id}`)?.remove();
  if (selectedComponentId === id) {
    selectedComponentId = null;
    $('#component-properties').hidden = true;
  }
  pendingConnection = null;
  renderCircuitWires();
  updateCircuitSummary();
  checkCircuitLogic();
}

function selectConnectionEndpoint(id, terminal = 'out') {
  if (!pendingConnection) {
    pendingConnection = { id, terminal };
    $(`#${id}`).classList.add('connection-selected');
    showToast('Select a destination terminal to create a wire.');
    return;
  }
  if (pendingConnection.id === id) return;
  const connection = { from: pendingConnection.id, fromTerminal: pendingConnection.terminal, to: id, toTerminal: terminal, conductor: $('#circuit-conductor')?.value || 'line' };
  const duplicate = circuitConnections.some(item => item.from === connection.from && item.fromTerminal === connection.fromTerminal && item.to === connection.to && item.toTerminal === connection.toTerminal && item.conductor === connection.conductor);
  if (!duplicate) { pushCircuitHistory(); circuitConnections.push(connection); }
  $$('.connection-selected').forEach(item => item.classList.remove('connection-selected'));
  pendingConnection = null;
  renderCircuitWires();
  updateCircuitSummary();
  checkCircuitLogic();
}

function renderCircuitWires() {
  const svg = $('#circuit-wires');
  if (!svg) return;
  const canvas = $('#circuit-canvas');
  svg.setAttribute('width', canvas.scrollWidth);
  svg.setAttribute('height', canvas.scrollHeight);
  svg.innerHTML = circuitConnections.map((connection, index) => {
    const from = $(`#${connection.from}`);
    const to = $(`#${connection.to}`);
    if (!from || !to) return '';
    const fromTerminal = $(`#${connection.from} .circuit-terminal[data-terminal="${connection.fromTerminal || 'out'}"]`);
    const toTerminal = $(`#${connection.to} .circuit-terminal[data-terminal="${connection.toTerminal || 'in'}"]`);
    const x1 = from.offsetLeft + (fromTerminal ? fromTerminal.offsetLeft + fromTerminal.offsetWidth / 2 : from.offsetWidth / 2);
    const y1 = from.offsetTop + (fromTerminal ? fromTerminal.offsetTop + fromTerminal.offsetHeight / 2 : from.offsetHeight / 2);
    const x2 = to.offsetLeft + (toTerminal ? toTerminal.offsetLeft + toTerminal.offsetWidth / 2 : to.offsetWidth / 2);
    const y2 = to.offsetTop + (toTerminal ? toTerminal.offsetTop + toTerminal.offsetHeight / 2 : to.offsetHeight / 2);
    const conductor = conductorTypes.includes(connection.conductor) ? connection.conductor : 'line';
    return `<line class="circuit-wire conductor-${conductor}" data-connection="${index}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"></line>`;
  }).join('');
}

function updateCircuitSummary() {
  $('#circuit-component-count').textContent = $$('.circuit-component').length;
  $('#circuit-connection-count').textContent = circuitConnections.length;
  validateCircuit();
  renderCircuitWalkthrough();
  renderVirtualInstruments();
}

function updateCircuitHistoryControls() {
  $('#undo-circuit').disabled = circuitHistory.length === 0;
  $('#redo-circuit').disabled = circuitRedo.length === 0;
}

function pushCircuitHistory() {
  if (restoringCircuit) return;
  circuitHistory.push(JSON.stringify(serialiseCircuit()));
  if (circuitHistory.length > 50) circuitHistory.shift();
  circuitRedo = [];
  updateCircuitHistoryControls();
}

function undoCircuit() {
  if (!circuitHistory.length) return;
  circuitRedo.push(JSON.stringify(serialiseCircuit()));
  restoreCircuit(JSON.parse(circuitHistory.pop()), true);
  updateCircuitHistoryControls();
}

function redoCircuit() {
  if (!circuitRedo.length) return;
  circuitHistory.push(JSON.stringify(serialiseCircuit()));
  restoreCircuit(JSON.parse(circuitRedo.pop()), true);
  updateCircuitHistoryControls();
}

function findSeriesResistorForLed(ledId, sourceId) {
  const graph = new Map($$('.circuit-component').map(item => [item.id, []]));
  circuitConnections.filter(connection => phaseConductors.includes(connection.conductor)).forEach(connection => {
    graph.get(connection.from)?.push(connection.to);
    graph.get(connection.to)?.push(connection.from);
  });
  const queue = [{ id: sourceId, resistorId: null }];
  const visited = new Set();
  while (queue.length) {
    const current = queue.shift();
    const component = $(`#${current.id}`);
    const resistorId = current.resistorId || (component?.dataset.type === 'resistor' ? component.id : null);
    if (current.id === ledId && resistorId) return resistorId;
    const key = `${current.id}:${resistorId || ''}`;
    if (visited.has(key)) continue;
    visited.add(key);
    (graph.get(current.id) || []).forEach(id => queue.push({ id, resistorId }));
  }
  return null;
}

function validateCircuit() {
  const components = $$('.circuit-component');
  const sources = components.filter(item => circuitSourceTypes.includes(item.dataset.type));
  const source = sources[0];
  const loads = components.filter(item => circuitLoadTypes.includes(item.dataset.type));
  const leds = components.filter(item => item.dataset.type === 'led');
  const protectedTypes = ['mcb', 'rcd', 'fuse'];
  const hasProtection = components.some(item => protectedTypes.includes(item.dataset.type));
  const graph = new Map(components.map(item => [item.id, []]));
  circuitConnections.forEach(connection => { graph.get(connection.from)?.push(connection.to); graph.get(connection.to)?.push(connection.from); });
  const reachable = new Set(source ? [source.id] : []);
  const queue = source ? [source.id] : [];
  while (queue.length) graph.get(queue.shift()).forEach(id => { if (!reachable.has(id)) { reachable.add(id); queue.push(id); } });
  const allComponentsConnected = reachable.size === components.length;
  const connectedLoad = loads.some(load => reachable.has(load.id));
  const lineGraph = new Map(components.map(item => [item.id, []]));
  circuitConnections.filter(connection => phaseConductors.includes(connection.conductor)).forEach(connection => {
    lineGraph.get(connection.from)?.push(connection.to);
    lineGraph.get(connection.to)?.push(connection.from);
  });
  const ledCircuitReady = leds.length === 0 || (['battery', 'bench-supply'].includes(source?.dataset.type) &&
    leds.every(led => findSeriesResistorForLed(led.id, source.id) !== null));
  const lineReachable = new Set(source ? [source.id] : []);
  const lineQueue = source ? [source.id] : [];
  while (lineQueue.length) lineGraph.get(lineQueue.shift()).forEach(id => { if (!lineReachable.has(id)) { lineReachable.add(id); lineQueue.push(id); } });
  const lineConnectedLoad = loads.some(load => lineReachable.has(load.id));
  const protectedLineStates = new Set();
  const protectedLineQueue = source ? [{ id: source.id, protected: false }] : [];
  let protectedLinePath = false;
  while (protectedLineQueue.length) {
    const current = protectedLineQueue.shift();
    const stateKey = `${current.id}:${current.protected}`;
    if (protectedLineStates.has(stateKey)) continue;
    protectedLineStates.add(stateKey);
    const component = $(`#${current.id}`);
    const hasReachedProtection = current.protected || protectedTypes.includes(component?.dataset.type);
    if (hasReachedProtection && loads.some(load => load.id === current.id)) {
      protectedLinePath = true;
      break;
    }
    lineGraph.get(current.id).forEach(id => {
      protectedLineQueue.push({ id, protected: hasReachedProtection });
    });
  }
  const fault = $('#circuit-fault')?.value || circuitFault;
  const hasRcd = components.some(item => item.dataset.type === 'rcd');
  const hasEarthPath = circuitConnections.some(connection => connection.conductor === 'earth');
  const terminalConnections = circuitConnections.filter(connection => connection.fromTerminal && connection.toTerminal);
  const terminalRules = circuitConnections.every(connection => {
    const from = $(`#${connection.from}`);
    const to = $(`#${connection.to}`);
    if (!from || !to) return false;
    const fromTerminals = $$('.circuit-terminal', from).map(item => item.dataset.terminal);
    const toTerminals = $$('.circuit-terminal', to).map(item => item.dataset.terminal);
    return fromTerminals.includes(connection.fromTerminal) && toTerminals.includes(connection.toTerminal);
  });
  const destinationUse = new Map();
  circuitConnections.forEach(connection => {
    const key = `${connection.to}:${connection.toTerminal}:${connection.conductor || 'line'}`;
    destinationUse.set(key, (destinationUse.get(key) || 0) + 1);
  });
  const destinationsUnique = [...destinationUse.values()].every(count => count === 1);
  const terminalsComplete = terminalConnections.length === circuitConnections.length && terminalRules;
  const junctions = components.filter(item => item.dataset.type === 'junction');
  const junctionsComplete = junctions.every(junction => {
    const links = circuitConnections.filter(connection => connection.from === junction.id || connection.to === junction.id);
    return links.length >= 3 && links.some(connection => connection.from === junction.id && connection.fromTerminal === 'branch-a') &&
      links.some(connection => connection.from === junction.id && connection.fromTerminal === 'branch-b');
  });
  const earthLeakageReady = fault !== 'earth-leakage' || (hasRcd && hasEarthPath);
  const complete = Boolean(sources.length === 1 && loads.length && hasProtection && protectedLinePath &&
    connectedLoad && lineConnectedLoad && allComponentsConnected && terminalsComplete && ledCircuitReady &&
    destinationsUnique && junctionsComplete && earthLeakageReady);
  const message = sources.length === 0
    ? 'Add a source.'
    : sources.length > 1
      ? 'Use one source per training circuit.'
      : !loads.length
        ? 'Add at least one load.'
        : !hasProtection
            ? 'Add an MCB, RCD, or fuse.'
          : !protectedLinePath
            ? 'Connect an MCB or RCD on the line / phase path.'
            : !connectedLoad
              ? 'Connect the source path to a load.'
              : !lineConnectedLoad
                ? 'Add a line / phase conductor path to a load.'
                : !allComponentsConnected
                  ? 'Connect every component into the source circuit.'
                  : !terminalsComplete
                    ? 'Use valid terminals for every wire.'
                      : !ledCircuitReady
                        ? 'An LED exercise needs a battery or 5 V bench supply and a series resistor.'
                      : !destinationsUnique
                      ? 'Do not duplicate a destination terminal on the same conductor.'
                      : !junctionsComplete
                        ? 'Connect each junction input and both branch terminals.'
                        : !earthLeakageReady
                          ? 'Earth leakage requires an RCD and protective-earth path.'
                          : 'Topology is complete for this training exercise.';
  $('#circuit-validation').textContent = complete ? 'Circuit valid' : 'Review required';
  $('#circuit-validation').className = complete ? 'validation-good' : 'validation-warning';
  $('#circuit-message').textContent = message;
  return complete;
}

function serialiseCircuit() {
  return {
    version: 2,
    components: $$('.circuit-component').map(item => ({
      id: item.id,
      type: item.dataset.type,
      state: item.dataset.state,
      ...(item.dataset.value !== undefined ? { value: Number(item.dataset.value) } : {}),
      timerSeconds: item.dataset.type === 'timer' ? Number(item.dataset.timerSeconds || 5) : undefined,
      left: parseInt(item.style.left, 10),
      top: parseInt(item.style.top, 10)
    })),
    connections: circuitConnections.map(connection => ({ ...connection }))
  };
}

function validateCircuitData(data) {
  if (!data || ![1, 2].includes(data.version) || !Array.isArray(data.components) || !Array.isArray(data.connections)) {
    throw new Error('Unsupported circuit file.');
  }
  if (data.components.length > 500 || data.connections.length > 2000) {
    throw new Error('Circuit file exceeds the supported size.');
  }
  const ids = new Set();
  const componentMap = new Map();
  data.components.forEach(component => {
    if (!component || typeof component.id !== 'string' || !component.id || ids.has(component.id) ||
      !circuitComponentTypes.includes(component.type) ||
      !Number.isFinite(Number(component.left)) || !Number.isFinite(Number(component.top)) ||
      Number(component.left) < 0 || Number(component.top) < 0 ||
      (component.state !== undefined && !['on', 'off'].includes(component.state)) ||
      (component.value !== undefined &&
        (!componentValueDefaults[component.type] ||
          !Number.isFinite(Number(component.value)) ||
          Number(component.value) < componentValueDefaults[component.type].min ||
          Number(component.value) > componentValueDefaults[component.type].max)) ||
      (component.type === 'timer' && component.timerSeconds !== undefined &&
        (!Number.isFinite(Number(component.timerSeconds)) || Number(component.timerSeconds) < 0))) {
      throw new Error('Invalid circuit component.');
    }
    ids.add(component.id);
    componentMap.set(component.id, component.type);
  });
  const destinationUse = new Set();
  data.connections.forEach(connection => {
    if (!connection || !componentMap.has(connection.from) || !componentMap.has(connection.to) ||
      connection.from === connection.to) {
      throw new Error('Invalid circuit connection reference.');
    }
    if (!conductorTypes.includes(connection.conductor || 'line')) {
      throw new Error('Unsupported conductor type.');
    }
    const fromTerminals = componentMap.get(connection.from) === 'junction'
      ? ['in', 'out', 'branch-a', 'branch-b']
      : ['in', 'out'];
    const toTerminals = componentMap.get(connection.to) === 'junction'
      ? ['in', 'out', 'branch-a', 'branch-b']
      : ['in', 'out'];
    const fromTerminal = connection.fromTerminal || 'out';
    const toTerminal = connection.toTerminal || 'in';
    if (!fromTerminals.includes(fromTerminal) || !toTerminals.includes(toTerminal)) {
      throw new Error('Invalid circuit terminal.');
    }
    const destination = `${connection.to}:${toTerminal}:${connection.conductor || 'line'}`;
    if (destinationUse.has(destination)) throw new Error('Duplicate destination terminal.');
    destinationUse.add(destination);
  });
  return true;
}

function restoreCircuit(data) {
  validateCircuitData(data);
  restoringCircuit = true;
  try {
    selectedComponentId = null;
    $('#component-properties').hidden = true;
    $('#circuit-canvas').querySelectorAll('.circuit-component').forEach(item => item.remove());
    circuitConnections = [];
    const ids = data.components.map(item => createComponent(item.type, item.left, item.top, item.id));
    const idMap = new Map(data.components.map((item, index) => [item.id, ids[index]]));
    data.components.forEach((item, index) => {
      const element = $(`#${ids[index]}`);
      if (!element) return;
      element.dataset.state = item.state || element.dataset.state;
      if (item.value !== undefined) element.dataset.value = String(item.value);
      if (item.type === 'timer' && Number.isFinite(Number(item.timerSeconds))) element.dataset.timerSeconds = String(Math.max(0, Number(item.timerSeconds)));
    });
    data.connections.forEach(connection => {
      circuitConnections.push({ from: idMap.get(connection.from), fromTerminal: connection.fromTerminal || 'out', to: idMap.get(connection.to), toTerminal: connection.toTerminal || 'in', conductor: connection.conductor || 'line' });
    });
    renderCircuitWires();
    updateCircuitSummary();
    validateCircuit();
  } finally {
    restoringCircuit = false;
  }
}

function saveCircuit() {
  localStorage.setItem('dangote-academy-circuit', JSON.stringify(serialiseCircuit()));
  showToast('Circuit diagram saved.');
}

function loadCircuit() {
  const saved = localStorage.getItem('dangote-academy-circuit');
  if (!saved) { showToast('No saved circuit diagram found.'); return; }
  try { restoreCircuit(JSON.parse(saved)); showToast('Circuit diagram loaded.'); } catch { showToast('Saved circuit diagram is invalid.'); }
}

function exportCircuit() {
  const blob = new Blob([JSON.stringify(serialiseCircuit(), null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob); link.download = 'dangote-circuit.json'; link.click(); URL.revokeObjectURL(link.href);
}

function importCircuit(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { try { restoreCircuit(JSON.parse(reader.result)); showToast('Circuit diagram imported.'); } catch { showToast('The selected file is not a valid circuit diagram.'); } };
  reader.readAsText(file);
  event.target.value = '';
}

function checkCircuitLogic() {
  if (!isSimulating) return;
  const valid = validateCircuit();
  const components = $$('.circuit-component');
  const source = components.find(item => circuitSourceTypes.includes(item.dataset.type));
  const loads = components.filter(item => circuitLoadTypes.includes(item.dataset.type));
  const closed = components.filter(item => ['switch-1way', 'mcb', 'rcd', 'fuse', 'isolator', 'relay', 'contactor', 'timer'].includes(item.dataset.type)).every(item => item.dataset.state === 'on');
  const fault = $('#circuit-fault')?.value || circuitFault;
  const leakage = fault === 'earth-leakage' && valid;
  const modelFault = ['none', 'earth-leakage'].includes(fault) || fault === 'loose-connection';
  const powered = valid && closed && modelFault;
  const nominalVoltage = source?.dataset.type === 'battery' ? 12 : source?.dataset.type === 'bench-supply' ? 5 : 230;
  const voltage = powered ? nominalVoltage : 0;
  const normalCurrent = loads.reduce((total, item) => {
    if (item.dataset.type === 'led') {
      const ledCurrentMa = Number(item.dataset.value) || 10;
      const resistorId = source ? findSeriesResistorForLed(item.id, source.id) : null;
      const resistance = Number(resistorId ? $(`#${resistorId}`)?.dataset.value : 0);
      return total + (resistance > 0 ? Math.min(ledCurrentMa / 1000, Math.max(0, nominalVoltage - 2) / resistance) : 0);
    }
    return total + ({ lamp: .5, socket: 5, motor: 6 }[item.dataset.type] || 0);
  }, 0);
  const current = fault === 'short' && valid ? 80
    : leakage ? .03
      : fault === 'reverse-polarity' && loads.some(item => item.dataset.type === 'led') ? 0
        : powered ? normalCurrent * (fault === 'loose-connection' ? .5 : 1) : 0;
  const statusText = {
    open: 'Fault: open circuit',
    short: 'Fault: short circuit',
    'earth-leakage': 'Fault: earth leakage',
    'loose-connection': 'Fault: loose connection',
    'reverse-polarity': 'Fault: reversed polarity',
    'component-failure': 'Fault: component failure'
  }[fault] || 'Simulation running';
  $('#sim-status').textContent = statusText;
  const faultVoltage = leakage ? nominalVoltage : voltage;
  const currentDisplay = fault === 'short' ? current.toFixed(1)
    : fault === 'earth-leakage' ? current.toFixed(2)
      : current < .1 ? current.toFixed(3) : current.toFixed(1);
  const power = faultVoltage * current;
  $('#sim-v').textContent = faultVoltage;
  $('#sim-i').textContent = currentDisplay;
  $('#sim-p').textContent = power < 10 ? power.toFixed(2) : power.toFixed(0);
  const phaseCounts = Object.fromEntries(phaseConductors.map(conductor => [conductor, circuitConnections.filter(connection => connection.conductor === conductor).length]));
  const activePhase = Object.entries(phaseCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'line';
  $('#sim-phase-current').textContent = `${activePhase.replace('phase-', 'Phase ').toUpperCase()} ${current.toFixed(2)} A`;
  loads.forEach(load => load.dataset.powered = powered && current > 0 ? 'true' : 'false');
  const faultMessages = {
    open: 'Open-circuit fault injected; no load current should flow.',
    short: 'Short-circuit fault injected; protective devices should be reviewed. This is an abstract fault current, not a real fault calculation.',
    'earth-leakage': 'Earth-leakage fault injected; verify RCD protection and the protective-earth path.',
    'loose-connection': 'Loose-connection fault injected; the model reduces current by half to support trend-based diagnosis.',
    'reverse-polarity': 'Polarity fault injected; the simplified model suppresses LED load current.',
    'component-failure': 'Component-failure fault injected; the model suppresses load current.'
  };
  $('#circuit-message').textContent = faultMessages[fault] || (loads.some(item => item.dataset.type === 'led') &&
    (!source || loads.filter(item => item.dataset.type === 'led').some(item => !findSeriesResistorForLed(item.id, source.id)))
    ? 'LED load has no series resistor; add one before running the low-voltage training model.'
    : $('#circuit-message').textContent);
  renderVirtualInstruments();
}

function recordSimulationSample() {
  simulationSamples.push({
    time: simulationSeconds,
    voltage: Number($('#sim-v').textContent) || 0,
    current: Number($('#sim-i').textContent) || 0,
    power: Number($('#sim-p').textContent) || 0
  });
  simulationSamples = simulationSamples.slice(-60);
  renderCircuitTrend();
}

function renderCircuitTrend() {
  const measurement = $('#trend-measurement')?.value || 'voltage';
  const labels = { voltage: ['Voltage (V)', 'Voltage'], current: ['Current (A)', 'Current'], power: ['Power (W)', 'Power'] };
  const [yLabel, name] = labels[measurement] || labels.voltage;
  renderEngineeringPlot('circuit-trend-plot', {
    xLabel: 'Simulation time (s)',
    yLabel,
    series: [{ name, points: simulationSamples.map(sample => ({ x: sample.time, y: sample[measurement] })) }]
  });
}

function renderComponentCatalog() {
  const query = $('#component-search').value.trim().toLowerCase();
  const category = $('#component-category').value;
  const visible = componentCatalog.filter(item => (category === 'all' || item.category === category) && `${item.name} ${item.description}`.toLowerCase().includes(query));
  $('#component-results').innerHTML = visible.length ? visible.map(item => `<article class="component-card"><i class="fa-solid ${escapeHtml(item.icon)}"></i><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description)}</p><div class="tag-row">${item.tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div></article>`).join('') : '<article class="panel"><p class="muted">No components match this search.</p></article>';
}

function renderTroubleshooting() {
  const progress = getTroubleshootingProgress();
  const completed = troubleshootingScenarios.filter((scenario, index) =>
    progress[scenario.id || `scenario-${index}`]?.completed
  ).length;
  $('#troubleshooting-results').innerHTML = troubleshootingScenarios.map((scenario, index) => {
    const id = scenario.id || `scenario-${index}`;
    const item = progress[id] || {};
    return `<article class="scenario-card ${item.completed ? 'completed' : ''}"><h3>${escapeHtml(scenario.title)}</h3><p>${escapeHtml(scenario.symptom)}</p><small class="scenario-attempts">Attempts: ${item.attempts || 0}${item.completed ? ' · Completed' : ''}</small><div class="scenario-options">${scenario.options.map((option, optionIndex) => `<button class="scenario-option" data-scenario="${index}" data-answer="${optionIndex}" ${item.completed ? 'disabled' : ''}>${escapeHtml(option)}</button>`).join('')}</div><p class="scenario-feedback" id="scenario-feedback-${index}">${item.completed ? 'Completed and saved offline.' : ''}</p></article>`;
  }).join('');
  $('#troubleshooting-score').textContent = completed;
  $('#troubleshooting-total').textContent = troubleshootingScenarios.length;
  renderStudentProgressSummary();
}

function renderStationDiagnostics() {
  const progress = getStationDiagnosticsProgress();
  const filter = $('#station-system-filter')?.value || 'all';
  const visibleScenarios = stationDiagnosticScenarios.filter(scenario =>
    filter === 'all' || scenario.system === filter
  );
  $('#station-diagnostic-results').innerHTML = visibleScenarios.map(scenario => {
    const item = progress[scenario.id] || {};
    const complete = item.completed === true;
    const options = scenario.options.map((option, index) => {
      const selected = Number(item.lastAnswer) === index;
      const stateClass = complete && index === scenario.answer ? ' correct' : !complete && selected ? ' incorrect' : '';
      return `<button class="scenario-option${stateClass}" data-station-scenario="${scenario.id}" data-answer="${index}" ${complete || selected ? 'disabled' : ''}>${escapeHtml(option)}</button>`;
    }).join('');
    const outcome = complete
      ? `<p class="scenario-feedback station-feedback">${escapeHtml(scenario.rationale)}<br><strong>Safe response:</strong> ${escapeHtml(scenario.safeResponse)}</p>`
      : item.lastAnswer !== undefined
        ? '<p class="scenario-feedback station-feedback">That is not the safest evidence-led response. Reassess the records and involve authorized site personnel; you can try another option.</p>'
        : '';
    return `<article class="scenario-card station-scenario-card"><span class="tag">${escapeHtml(scenario.system)}</span><h3>${escapeHtml(scenario.title)}</h3><p>${escapeHtml(scenario.symptom)}</p><details class="diagnostic-evidence"><summary>Evidence to correlate</summary><p>${escapeHtml(scenario.evidence)}</p></details><small class="scenario-attempts">Attempts: ${Number(item.attempts) || 0}${complete ? ' · Completed' : ''}</small><div class="scenario-options">${options}</div>${outcome}</article>`;
  }).join('') || '<article class="panel"><p class="muted">No power-station cases match this subsystem.</p></article>';
  $('#station-score').textContent = stationDiagnosticScenarios.filter(scenario =>
    progress[scenario.id]?.completed
  ).length;
  $('#station-total').textContent = stationDiagnosticScenarios.length;
  renderStudentProgressSummary();
}

function renderElectronicsDiagnostics() {
  const progress = getElectronicsDiagnosticsProgress();
  $('#electronics-diagnostic-results').innerHTML = electronicsDiagnosticScenarios.map(scenario => {
    const item = progress[scenario.id] || {};
    const complete = item.completed === true;
    const options = scenario.options.map((option, index) => {
      const selected = Number(item.lastAnswer) === index;
      const stateClass = complete && index === scenario.answer ? ' correct' : !complete && selected ? ' incorrect' : '';
      return `<button class="scenario-option${stateClass}" data-electronics-scenario="${scenario.id}" data-answer="${index}" ${complete || selected ? 'disabled' : ''}>${escapeHtml(option)}</button>`;
    }).join('');
    const outcome = complete
      ? `<p class="scenario-feedback electronics-feedback">${escapeHtml(scenario.rationale)}<br><strong>Safe practice:</strong> ${escapeHtml(scenario.safeResponse)}</p>`
      : item.lastAnswer !== undefined
        ? '<p class="scenario-feedback electronics-feedback">Not the strongest evidence-led diagnosis. Review the circuit evidence and low-voltage safety note, then try another response.</p>'
        : '';
    return `<article class="scenario-card electronics-scenario-card"><h3>${escapeHtml(scenario.title)}</h3><p>${escapeHtml(scenario.symptom)}</p><details class="diagnostic-evidence"><summary>Evidence to review</summary><p>${escapeHtml(scenario.evidence)}</p></details><small class="scenario-attempts">Attempts: ${Number(item.attempts) || 0}${complete ? ' · Completed' : ''}</small><div class="scenario-options">${options}</div>${outcome}</article>`;
  }).join('');
  $('#electronics-score').textContent = String(electronicsDiagnosticScenarios.filter(scenario =>
    progress[scenario.id]?.completed
  ).length);
  $('#electronics-total').textContent = String(electronicsDiagnosticScenarios.length);
  renderStudentProgressSummary();
}

function setElectronicsResultState(output, valid, message) {
  if (!output) return;
  output.textContent = message;
  output.classList.toggle('error', !valid);
  output.classList.toggle('success', valid);
  output.setAttribute('aria-invalid', String(!valid));
}

function readNumberInput(id, { label, min, max, transform = value => value } = {}) {
  const field = typeof id === 'string' ? document.getElementById(id) : id;
  if (!field) {
    return { valid: false, value: null, message: `${label || 'Field'} is unavailable.` };
  }
  const raw = field.value;
  const clean = typeof raw === 'string' ? raw.trim() : '';
  const value = Number(clean);
  if (clean === '' || !Number.isFinite(value)) {
    field.setCustomValidity(`${label || 'This field'} is required.`);
    field.setAttribute('aria-invalid', 'true');
    field.reportValidity();
    return { valid: false, value: null, message: `${label || 'This field'} requires a valid number.` };
  }
  const normalized = transform(value);
  if ((typeof min === 'number' && normalized < min) || (typeof max === 'number' && normalized > max)) {
    field.setCustomValidity(`${label || 'This field'} must be between ${min} and ${max}.`);
    field.setAttribute('aria-invalid', 'true');
    field.reportValidity();
    return { valid: false, value: null, message: `${label || 'This field'} must be between ${min} and ${max}.` };
  }
  field.setCustomValidity('');
  field.setAttribute('aria-invalid', 'false');
  return { valid: true, value: normalized, message: '' };
}

function calculateElectronicsDesign(formName) {
  const core = window.DangoteAcademyCore;
  const output = $(`#electronics-${formName}-result`);
  const plotId = `electronics-${formName}-plot`;
  clearEngineeringPlot(plotId, 'Check the inputs and calculate to update this plot.');
  let result;
  let message;

  if (formName === 'led') {
    const supply = readNumberInput('electronics-led-supply', { label: 'Supply voltage', min: 1, max: 24 });
    const ledVoltage = readNumberInput('electronics-led-voltage', { label: 'LED forward voltage', min: 0.1, max: 5 });
    const current = readNumberInput('electronics-led-current', { label: 'Target LED current', min: 1, max: 30, transform: value => value });
    if (!supply.valid || !ledVoltage.valid || !current.valid) {
      setElectronicsResultState(output, false, supply.valid && ledVoltage.valid && current.valid ? 'Check the highlighted values and try again.' : [supply, ledVoltage, current].find(item => !item.valid)?.message || 'Check the highlighted values and try again.');
      return;
    }
    result = core.calculateLedResistor({
      supplyVoltage: supply.value,
      ledVoltage: ledVoltage.value,
      targetCurrentMa: current.value
    });
    if (result.valid) {
      const points = Array.from({ length: 21 }, (_, index) => {
        const voltage = supply.value * index / 20;
        const currentMa = Math.max(0, voltage - ledVoltage.value) / result.standardResistance * 1000;
        return { x: voltage, y: currentMa };
      });
      renderEngineeringPlot(plotId, {
        xLabel: 'Supply voltage (V)',
        yLabel: 'LED current (mA)',
        series: [{ name: `Current with ${result.standardResistance} Ω`, points }]
      });
    }
    message = result.valid
      ? `Minimum ${result.minimumResistance} Ω; choose ${result.standardResistance} Ω (E12). Estimated current ${result.actualCurrentMa} mA; resistor dissipation ${result.resistorPower} W; use at least ${result.recommendedPowerRating} W.`
      : result.error;
  } else if (formName === 'divider') {
    const inputVoltage = readNumberInput('electronics-divider-input', { label: 'Input voltage', min: 1, max: 24 });
    const upperResistance = readNumberInput('electronics-divider-upper', { label: 'Upper resistor', min: 100, max: 1000000 });
    const lowerResistance = readNumberInput('electronics-divider-lower', { label: 'Lower resistor', min: 100, max: 1000000 });
    if (!inputVoltage.valid || !upperResistance.valid || !lowerResistance.valid) {
      setElectronicsResultState(output, false, [inputVoltage, upperResistance, lowerResistance].find(item => !item.valid)?.message || 'Check the highlighted values and try again.');
      return;
    }
    result = core.calculateVoltageDivider({
      inputVoltage: inputVoltage.value,
      upperResistance: upperResistance.value,
      lowerResistance: lowerResistance.value
    });
    if (result.valid) {
      const points = Array.from({ length: 21 }, (_, index) => {
        const ratio = index * .5;
        const loadResistance = ratio ? lowerResistance.value * ratio : lowerResistance.value * 1e6;
        const effectiveLower = lowerResistance.value * loadResistance /
          (lowerResistance.value + loadResistance);
        return { x: ratio, y: inputVoltage.value * effectiveLower / (upperResistance.value + effectiveLower) };
      });
      renderEngineeringPlot(plotId, {
        xLabel: 'Load resistance (× lower resistor)',
        yLabel: 'Divider output (V)',
        series: [{ name: 'Loaded output', points }]
      });
    }
    message = result.valid
      ? `Unloaded output ${result.outputVoltage} V; divider current ${result.currentMa} mA; upper/lower resistor dissipation ${result.upperPowerMw}/${result.lowerPowerMw} mW. A connected load lowers the output.`
      : result.error;
  } else if (formName === 'rc') {
    const resistance = readNumberInput('electronics-rc-resistance', { label: 'Resistance', min: 1, max: 1000 });
    const capacitance = readNumberInput('electronics-rc-capacitance', { label: 'Capacitance', min: 0.001, max: 1000 });
    if (!resistance.valid || !capacitance.valid) {
      setElectronicsResultState(output, false, [resistance, capacitance].find(item => !item.valid)?.message || 'Check the highlighted values and try again.');
      return;
    }
    result = core.calculateRcNetwork({
      resistance: resistance.value * 1000,
      capacitance: capacitance.value / 1e6
    });
    if (result.valid) {
      const points = Array.from({ length: 21 }, (_, index) => {
        const timeConstantMultiple = index / 4;
        return { x: timeConstantMultiple, y: (1 - Math.exp(-timeConstantMultiple)) * 100 };
      });
      renderEngineeringPlot(plotId, {
        xLabel: 'Elapsed time (τ)',
        yLabel: 'Charge (% of final value)',
        series: [{ name: `RC response · τ ${result.timeConstant} s`, points }]
      });
    }
    message = result.valid
      ? `Time constant τ = ${result.timeConstant} s; approximate 5τ settling = ${result.approximateSettlingTime} s; first-order cutoff = ${result.cutoffFrequency} Hz.`
      : result.error;
  } else {
    const controlVoltage = readNumberInput('electronics-bjt-control', { label: 'Control voltage', min: 1, max: 24 });
    const baseEmitterVoltage = readNumberInput('electronics-bjt-vbe', { label: 'Base-emitter drop', min: .5, max: 1.2 });
    const collectorCurrent = readNumberInput('electronics-bjt-load', { label: 'Collector load current', min: .1, max: 1000 });
    const forcedBeta = readNumberInput('electronics-bjt-beta', { label: 'Forced beta', min: 5, max: 20 });
    const fields = [controlVoltage, baseEmitterVoltage, collectorCurrent, forcedBeta];
    if (fields.some(item => !item.valid)) {
      setElectronicsResultState(output, false, fields.find(item => !item.valid)?.message || 'Check the highlighted values and try again.');
      return;
    }
    result = core.calculateTransistorBaseResistor({
      controlVoltage: controlVoltage.value,
      baseEmitterVoltage: baseEmitterVoltage.value,
      collectorCurrentMa: collectorCurrent.value,
      forcedBeta: forcedBeta.value
    });
    if (result.valid) {
      const points = Array.from({ length: 21 }, (_, index) => {
        const voltage = controlVoltage.value * index / 20;
        const driveCurrentMa = Math.max(0, voltage - baseEmitterVoltage.value) /
          result.standardResistance * 1000;
        return { x: voltage, y: driveCurrentMa * forcedBeta.value };
      });
      renderEngineeringPlot(plotId, {
        xLabel: 'Control voltage (V)',
        yLabel: 'Estimated collector current (mA)',
        series: [{ name: `Drive with ${result.standardResistance} Ω`, points }]
      });
    }
    message = result.valid
      ? `Choose ${result.standardResistance} Ω; required/estimated base drive ${result.requiredBaseCurrentMa}/${result.actualBaseCurrentMa} mA; estimated collector drive ${result.availableCollectorCurrentMa} mA; resistor dissipation ${result.resistorPower} W (use at least ${result.recommendedPowerRating} W). Verify transistor limits and the load path from its datasheet.`
      : result.error;
  }

  setElectronicsResultState(output, result.valid, message);
}