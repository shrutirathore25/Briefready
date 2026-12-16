def score(status, source, rule_agrees=False, project_rule=False):
    if status == "confirmed":
        if source == "rule":
            return 90
        return 95 if rule_agrees else 80
    if status == "unclear":
        return 90 if (source == "rule" or rule_agrees) else 70
    if status == "missing":
        if source == "ai":
            return 55
        return 75 if project_rule else 65
    return 50


def band(n):
    return "High" if n >= 80 else "Medium" if n >= 60 else "Low"
