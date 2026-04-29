import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../utils/display_severity.dart';

class RiskRing extends StatelessWidget {
  const RiskRing({super.key, required this.risk, required this.score});

  final String risk;
  final double score;

  DisplaySeverity? get _displaySeverity => displaySeverityFromHybridValue(
        weightedScore: score,
        riskLevel: risk,
      );

  Color get _color {
    final displayScore = _displaySeverity?.score;
    if (displayScore == null) return const Color(0xFF1FAFA5);
    if (displayScore >= 6) return const Color(0xFFD84A59);
    if (displayScore == 5) return const Color(0xFFE8B63D);
    return const Color(0xFF1FAFA5);
  }

  @override
  Widget build(BuildContext context) {
    final progress = (score / 4).clamp(0, 1).toDouble();
    const textColor = Color(0xFF173248);

    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0, end: progress),
      duration: const Duration(milliseconds: 850),
      builder: (context, value, _) {
        return CustomPaint(
          painter: _RiskRingPainter(progress: value, color: _color),
          child: SizedBox(
            width: 132,
            height: 132,
            child: Center(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    '${_displaySeverity?.score ?? '-'}',
                    style: Theme.of(context).textTheme.titleLarge?.copyWith(
                      color: textColor,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    _displaySeverity?.label ?? 'Unknown',
                    style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      color: textColor,
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}

class _RiskRingPainter extends CustomPainter {
  const _RiskRingPainter({required this.progress, required this.color});

  final double progress;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    const strokeWidth = 10.0;
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (size.width - strokeWidth) / 2;

    final bgPaint = Paint()
      ..color = const Color(0xFFDCE7EB)
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth;

    final fgPaint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = strokeWidth
      ..strokeCap = StrokeCap.round;

    canvas.drawCircle(center, radius, bgPaint);
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius),
      -math.pi / 2,
      2 * math.pi * progress,
      false,
      fgPaint,
    );
  }

  @override
  bool shouldRepaint(covariant _RiskRingPainter oldDelegate) {
    return oldDelegate.progress != progress || oldDelegate.color != color;
  }
}
