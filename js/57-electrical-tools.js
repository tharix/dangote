function initElectricalTools() {
  const core = (typeof DangoteAcademyCore !== 'undefined' ? DangoteAcademyCore : null);
  if (!core) return;
  const show = (id, html) => { const el = $(id); if (el) el.innerHTML = html; };

  $('#dc-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const config = $('#dc-config').value;
    const vals = $('#dc-resistors').value.split(/[,;\s]+/).filter(Boolean).map(Number);
    const v = Number($('#dc-voltage').value) || null;
    const r = core.calculateDcCircuit({ config, resistors: vals, voltage: v });
    if (!r.valid) { show('#dc-result', `<p class="muted error">${r.error}</p>`); return; }
    show('#dc-result', `<p><strong>Equivalent resistance:</strong> ${r.equivalentResistance} Ω</p><p><strong>Total resistors:</strong> ${r.totalResistors}</p>${r.totalCurrent !== null ? `<p><strong>Total current:</strong> ${r.totalCurrent} A at ${v} V</p><p><strong>Total power:</strong> ${r.totalPower} W</p>` : ''}${r.perResistor ? `<ul class="small-list">${r.perResistor.map(p => `<li>${p.resistance} Ω → ${p.current} A, ${p.power} W</li>`).join('')}</ul>` : ''}`);
  });

  $('#lighting-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const r = core.calculateLightingDesign({
      roomLength: Number($('#lighting-length').value),
      roomWidth: Number($('#lighting-width').value),
      targetIlluminance: Number($('#lighting-lux').value),
      luminaireLumens: Number($('#lighting-lumens').value),
      utilizationFactor: Number($('#lighting-uf').value),
      maintenanceFactor: Number($('#lighting-mf').value)
    });
    if (!r.valid) { show('#lighting-result', `<p class="muted error">${r.error}</p>`); return; }
    show('#lighting-result', `<p><strong>Room area:</strong> ${r.roomArea} m²</p><p><strong>Required lumens:</strong> ${r.requiredLumens} lm</p><p><strong>Luminaires needed:</strong> ${r.numberOfLuminaires}</p><p><strong>Actual illuminance:</strong> ${r.actualIlluminance} lux</p><p><strong>Suggested spacing:</strong> ${r.spacing} m</p>`);
  });

  $('#conduit-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const r = core.calculateConduitFill({
      conduitSize: $('#conduit-size').value,
      conductorCount: Number($('#conduit-count').value),
      conductorSize: $('#conductor-size').value
    });
    if (!r.valid) { show('#conduit-result', `<p class="muted error">${r.error}</p>`); return; }
    show('#conduit-result', `<p><strong>Conduit:</strong> ${r.conduitSize} mm (${r.conduitArea} mm²)</p><p><strong>Conductors:</strong> ${r.conductorCount} × ${r.conductorSize} mm² (${r.conductorArea} mm²)</p><p><strong>Fill:</strong> ${r.fillPercent}% <span class="${r.withinLimit ? 'ok' : 'error'}">${r.withinLimit ? 'Within 40% limit' : 'Exceeds 40% limit'}</span></p>`);
  });
}
