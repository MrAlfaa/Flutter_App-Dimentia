class DisplaySeverity {
  const DisplaySeverity({
    required this.score,
    required this.label,
  });

  final int score;
  final String label;

  String get text => '$score - $label';
}

const Map<int, String> _displaySeverityLabels = {
  3: 'Very Low',
  4: 'Low',
  5: 'Moderate',
  6: 'High',
  7: 'Very High',
};

double? _parseDouble(dynamic value) {
  if (value == null) return null;
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value.trim());
  return null;
}

DisplaySeverity? displaySeverityFromScore(dynamic value) {
  final score = _parseDouble(value)?.round();
  if (score == null) return null;
  final clamped = score.clamp(3, 7);
  final label = _displaySeverityLabels[clamped];
  if (label == null) return null;
  return DisplaySeverity(score: clamped, label: label);
}

int? _normalizeValueToDisplayScore(double value, double min, double max) {
  if (max <= min) return null;
  final clampedValue = value.clamp(min, max).toDouble();
  final normalized = (clampedValue - min) / (max - min);
  return 3 + (normalized * 4).round();
}

DisplaySeverity? displaySeverityFromRiskLevel(String? riskLevel) {
  switch ((riskLevel ?? '').toLowerCase()) {
    case 'low':
      return displaySeverityFromScore(4);
    case 'medium':
      return displaySeverityFromScore(5);
    case 'high':
      return displaySeverityFromScore(6);
    case 'critical':
      return displaySeverityFromScore(7);
    default:
      return null;
  }
}

DisplaySeverity? displaySeverityFromHybridValue({
  dynamic displayScore,
  dynamic weightedScore,
  String? riskLevel,
}) {
  final direct = displaySeverityFromScore(displayScore);
  if (direct != null) return direct;

  final weighted = _parseDouble(weightedScore);
  if (weighted != null) {
    final normalizedScore = _normalizeValueToDisplayScore(weighted, 1, 4);
    if (normalizedScore != null) {
      return displaySeverityFromScore(normalizedScore);
    }
  }

  return displaySeverityFromRiskLevel(riskLevel);
}

DisplaySeverity? displaySeverityFromClinicalValue({
  dynamic displayScore,
  dynamic probability,
  String? riskLevel,
}) {
  final direct = displaySeverityFromScore(displayScore);
  if (direct != null) return direct;

  final rawProbability = _parseDouble(probability);
  if (rawProbability != null) {
    final normalizedScore = _normalizeValueToDisplayScore(rawProbability, 0, 1);
    if (normalizedScore != null) {
      return displaySeverityFromScore(normalizedScore);
    }
  }

  return displaySeverityFromRiskLevel(riskLevel);
}

DisplaySeverity? displaySeverityFromMriValue({
  dynamic displayScore,
  dynamic classId,
  String? riskLevel,
}) {
  final direct = displaySeverityFromScore(displayScore);
  if (direct != null) return direct;

  final rawClassId = _parseDouble(classId);
  if (rawClassId != null) {
    final normalizedScore = _normalizeValueToDisplayScore(rawClassId, 0, 3);
    if (normalizedScore != null) {
      return displaySeverityFromScore(normalizedScore);
    }
  }

  return displaySeverityFromRiskLevel(riskLevel);
}
