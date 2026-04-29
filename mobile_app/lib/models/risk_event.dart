import '../core/utils/display_severity.dart';

class RiskEvent {
  const RiskEvent({
    required this.hybridRisk,
    required this.weightedScore,
    required this.highStreakDays,
    required this.createdAt,
    this.displayScore,
    this.displayLabel,
    this.displayText,
  });

  final String hybridRisk;
  final double weightedScore;
  final int highStreakDays;
  final DateTime createdAt;
  final int? displayScore;
  final String? displayLabel;
  final String? displayText;

  factory RiskEvent.fromJson(Map<String, dynamic> json) {
    final severity = displaySeverityFromHybridValue(
      displayScore: json['displayScore'],
      weightedScore: json['weightedScore'],
      riskLevel: json['hybridRisk']?.toString(),
    );

    return RiskEvent(
      hybridRisk: json['hybridRisk']?.toString() ?? 'low',
      weightedScore: (json['weightedScore'] as num?)?.toDouble() ?? 0.0,
      highStreakDays: (json['highStreakDays'] as num?)?.toInt() ?? 0,
      createdAt: DateTime.tryParse(json['createdAt']?.toString() ?? '') ?? DateTime.now(),
      displayScore: severity?.score,
      displayLabel: severity?.label,
      displayText: severity?.text,
    );
  }
}
