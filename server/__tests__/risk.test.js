const { mapMriClassToRisk, mapClinicalProbabilityToRisk, computeHybridRisk } = require('../src/utils/risk');

describe('risk utils', () => {
  test('maps MRI class correctly', () => {
    expect(mapMriClassToRisk(0)).toBe('low');
    expect(mapMriClassToRisk(3)).toBe('critical');
  });

  test('maps clinical probability thresholds', () => {
    expect(mapClinicalProbabilityToRisk(0.2)).toBe('low');
    expect(mapClinicalProbabilityToRisk(0.5)).toBe('medium');
    expect(mapClinicalProbabilityToRisk(0.9)).toBe('high');
  });

  test('computes hybrid risk output shape', () => {
    const output = computeHybridRisk({ mriClass: 2, clinicalProbability: 0.8 });
    expect(output).toHaveProperty('mriRisk');
    expect(output).toHaveProperty('clinicalRisk');
    expect(output).toHaveProperty('hybridRisk');
    expect(output).toHaveProperty('weightedScore');
  });
});
