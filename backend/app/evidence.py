"""Find an AI-quoted phrase inside the ORIGINAL text. No match = rejected."""
from typing import List, Optional, Tuple

_MAP = {"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"',
        "\u2013": "-", "\u2014": "-"}
_STRIP = " \t\r\n.,;:!?\"'()[]{}-"


def _norm(text: str) -> Tuple[str, List[int]]:
    out: List[str] = []
    idx: List[int] = []
    prev_space = True
    for i, ch in enumerate(text):
        for c in _MAP.get(ch, ch).lower():
            if c.isspace():
                if prev_space:
                    continue
                out.append(" ")
                prev_space = True
            else:
                out.append(c)
                prev_space = False
            idx.append(i)
    return "".join(out), idx


def locate(evidence: str, original: str) -> Optional[Tuple[int, int]]:
    ev = _norm(evidence or "")[0].strip(_STRIP)
    if len(ev) < 2:
        return None
    norm, idx = _norm(original)
    pos = norm.find(ev)
    while pos != -1:
        end = pos + len(ev)
        left = pos == 0 or not norm[pos - 1].isalnum()
        right = end == len(norm) or not norm[end].isalnum()
        if left and right:
            return idx[pos], idx[end - 1] + 1
        pos = norm.find(ev, pos + 1)
    return None
