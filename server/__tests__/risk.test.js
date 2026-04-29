const {
  mapMriClassToRisk,
  mapClinicalProbabilityToRisk,
  computeHybridRisk,
  displaySeverityFromMriClass,
  displaySeverityFromClinicalProbability,
  displaySeverityFromHybridScore,
  displaySeverityFromRiskLevel,
} = require('../src/utils/risk');
const { formatDisplaySeverity } = require('../src/services/reportService');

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

  test('maps MRI classes to numeric display severity', () => {
    expect(displaySeverityFromMriClass(0)).toMatchObject({
      displayScore: 3,
      displayLabel: 'Very Low',
      displayText: '3 - Very Low',
    });
    expect(displaySeverityFromMriClass(3)).toMatchObject({
      displayScore: 7,
      displayLabel: 'Very High',
      displayText: '7 - Very High',
    });
  });

  test('maps clinical probability to numeric display severity', () => {
    expect(displaySeverityFromClinicalProbability(0)).toMatchObject({
      displayScore: 3,
      displayText: '3 - Very Low',
    });
    expect(displaySeverityFromClinicalProbability(0.5)).toMatchObject({
      displayScore: 5,
      displayText: '5 - Moderate',
    });
    expect(displaySeverityFromClinicalProbability(1)).toMatchObject({
      displayScore: 7,
      displayText: '7 - Very High',
    });
  });

  test('maps hybrid weighted score to numeric display severity', () => {
    expect(displaySeverityFromHybridScore(1)).toMatchObject({
      displayScore: 3,
      displayText: '3 - Very Low',
    });
    expect(displaySeverityFromHybridScore(2.5)).toMatchObject({
      displayScore: 5,
      displayText: '5 - Moderate',
    });
    expect(displaySeverityFromHybridScore(4)).toMatchObject({
      displayScore: 7,
      displayText: '7 - Very High',
    });
  });

  test('falls back from bucket levels to numeric display severity', () => {
    expect(displaySeverityFromRiskLevel('low')).toMatchObject({
      displayScore: 4,
      displayText: '4 - Low',
    });
    expect(displaySeverityFromRiskLevel('critical')).toMatchObject({
      displayScore: 7,
      displayText: '7 - Very High',
    });
  });

  test('formats report severity text as number plus label', () => {
    expect(formatDisplaySeverity(displaySeverityFromClinicalProbability(0.6))).toBe('5 - Moderate');
    expect(formatDisplaySeverity(null)).toBe('N/A');
  });
});
