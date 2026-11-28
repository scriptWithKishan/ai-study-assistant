"""
Phase 3 & 4 Module: Diagnostic Quiz, Gap Report Classification, and Adaptive Plan Builder.
"""


def classify_topic_gap(correct: int, total: int, exam_frequency: int = 0) -> dict:
    accuracy = (correct / total) if total > 0 else 0.0

    if accuracy < 0.50:
        status = "Weak"
        color = "red"
    elif accuracy < 0.80:
        status = "Medium"
        color = "yellow"
    else:
        status = "Strong"
        color = "green"

    priority_score = round((1.0 - accuracy) * (1.0 + exam_frequency * 0.2), 2)

    return {
        "accuracy_pct": round(accuracy * 100, 1),
        "status": status,
        "badge_color": color,
        "priority_score": priority_score,
    }
