"""Turns OCR text lines into multiple-choice questions.

Only text that the OCR engine actually read is used. Nothing is guessed or completed:
when something looks wrong, a warning is attached instead.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

# "A) text", "(a) text", "A. text", "B: text", "1) text"
OPTION_WITH_SEP = re.compile(r"^\s*[\(\[]?\s*([A-Ha-h]|[1-8])\s*[\)\]\.:]\s*(.*)$")
# "A text" (screens often show the letter in a separate column, no punctuation)
OPTION_BARE = re.compile(r"^\s*([A-H])\s+(\S.*)$")
# A label on its own line, e.g. "B" (its text is on the next line)
LABEL_ONLY = re.compile(r"^\s*[\(\[]?\s*([A-Ha-h])\s*[\)\]\.:]?\s*$")
# "1 How does...", "1. What...", "Q2) Which...", "Question 3: ..."
QUESTION_START = re.compile(r"^\s*(?:(Q(?:uestion)?\s*\.?\s*)(\d{1,3})|(\d{1,3}))\s*[\)\.:\]-]?\s+(\S.*)$", re.I)
MULTI_HINTS = re.compile(
    r"(select|choose|mark|pick|tick|identify)\s+(all|any\s+|the\s+)?(two|three|four|2|3|4|more than one|every|all)"
    r"|all that apply|one or more|more than one (option|answer|is correct)|multiple (correct|answers|options)"
    r"|(two|three|2|3) (correct|right) (answers|options)|which of the following are (correct|true|incorrect|false)",
    re.I,
)
# A line that is only an instruction ("Select all that apply.", "Choose 2 answers"), not question text.
INSTRUCTION_ONLY = re.compile(
    r"^\s*\(?\s*((please\s+)?(select|choose|mark|pick|tick)\s+(all|any|one|two|three|four|\d)\b"
    r"(\s+(correct\s+)?(answers?|options?|responses?|that apply|of the following|of them))?(\s+only)?"
    r"|.{0,10}all that apply.{0,10}|\(?(single|multiple)[- ]?(choice|select|answer)s?\)?)\s*[.)]?\s*$",
    re.I,
)
# Checkbox / radio glyphs that OCR reads in front of options (OCR often reads an empty circle as "O" or "o").
OPTION_GLYPH = re.compile(r"^\s*(?:[\u2610\u2611\u2612\u25a1\u25a0\u25cb\u25cf\u25ef\u25c9\u2b58\u25fb\u25fc\u2022\u25e6\u2219\u2023\u29bf]|\[\s*[xX\u2713]?\s*\]|\(\s*[xX\u2713]?\s*\)|[oO0](?=\s+[A-Z0-9]))\s+(\S.*)$")
# "i) text", "(ii) text", "iv. text" (roman numerals)
ROMAN_OPTION = re.compile(r"^\s*\(?\s*(i{1,3}|iv|v|vi{1,3})\s*[\)\.:]\s*(\S.*)$", re.I)
ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii"]


# Page chrome that is never part of a question: breadcrumbs ("Course > Module > Quiz"),
# score/attempt notes and navigation buttons.
BREADCRUMB = re.compile(r"\S\s*[>›»]\s*\S.*[>›»]|^\S.{0,80}\s[>›»]\s\S")
FOOTER_NOISE = re.compile(
    r"\b(earns?|earned|get|score)\s+\d+\s*(points?|pts|xp)\b|\b\d+\s*(points?|pts)\b.*\b(attempt|quiz|earn)|"
    r"\b(first|second|third|next|final)\s+attempt\b|check the quiz|^(submit|next|previous|back|skip|retry|continue)( question)?$",
    re.I,
)


def is_noise(line: str) -> bool:
    return bool(BREADCRUMB.search(line) or FOOTER_NOISE.search(line))


INLINE_OPTION = re.compile(r"(?:^|\s)[\(\[]?([A-Ha-h])[\)\]\.]\s+")


def split_inline_options(line: str) -> list[str]:
    """Splits "Question? A) x B) y C) z" into ["Question?", "A) x", "B) y", "C) z"].

    Only applies when at least two option markers appear in order A, B, C... on the same line.
    """
    matches = list(INLINE_OPTION.finditer(line))
    letters = [m.group(1).upper() for m in matches]
    if len(matches) < 2 or letters != [chr(65 + i) for i in range(len(letters))]:
        return [line]
    parts = []
    head = line[: matches[0].start()].strip()
    if head:
        parts.append(head)
    for i, m in enumerate(matches):
        end = matches[i + 1].start() if i + 1 < len(matches) else len(line)
        parts.append(line[m.start() : end].strip())
    return parts


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


@dataclass
class Block:
    number: str | None = None
    question_lines: list[str] = field(default_factory=list)
    options: list[dict] = field(default_factory=list)
    numeric_labels: bool = False
    pending_label: str | None = None
    closed: bool = False
    multi_hint: bool = False
    # Vertical position (top, bottom) of each question line, when the OCR gave positions.
    q_pos: list = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def next_letter(self) -> str:
        return chr(65 + len(self.options))

    def has_content(self) -> bool:
        return bool(self.question_lines or self.options)


def _match_option(line: str, block: Block) -> tuple[str, str] | None:
    """Returns (letter, text) when the line is the next expected option of this block."""
    expected = block.next_letter
    m = OPTION_GLYPH.match(line)
    if m and (block.question_lines or block.options):
        if re.match(r"^\s*(?:[\u2610\u2611\u2612\u25a1\u25a0\u25fb\u25fc]|\[)", line):
            block.multi_hint = True  # square checkboxes mean "select all that apply"
        return expected, m.group(1)
    m = ROMAN_OPTION.match(line)
    if m and block.question_lines:
        if ROMAN.index(m.group(1).lower()) == len(block.options):
            if m.group(1).lower() != "i" or not block.options:
                block.numeric_labels = True
                return expected, m.group(2)
    m = OPTION_WITH_SEP.match(line)
    if m:
        label, text = m.group(1), m.group(2)
        if label.isdigit():
            # Numbered options only inside a question that already started and only in sequence.
            if not block.question_lines or (block.options and not block.numeric_labels):
                return None
            if int(label) != len(block.options) + 1:
                return None
            block.numeric_labels = True
            return expected, text
        if label.upper() == expected:
            return expected, text
        return None
    m = LABEL_ONLY.match(line)
    if m and m.group(1).upper() == expected:
        return expected, ""
    m = OPTION_BARE.match(line)
    if m and m.group(1) == expected and block.question_lines:
        # "A" followed by text is ambiguous with a sentence starting with "A". Only accept it as an option
        # once the question text exists; a lone "A ..." sentence is re-checked in _finalize.
        return expected, m.group(2)
    return None


def _ends_question(line: str) -> bool:
    return "?" in line or line.rstrip().endswith(":") or bool(INSTRUCTION_ONLY.match(line))


def _split_unlabeled(block: Block) -> None:
    """Options with no letters (bare lines, or checkboxes the OCR did not read).

    The options are the text after the line holding the question's "?" (or ":"). When the OCR gave
    positions, lines are grouped into options by the blank space between them, so an option that
    wraps over several lines stays one option.
    """
    if block.options or len(block.question_lines) < 3:
        return
    lines = block.question_lines
    pos = block.q_pos if len(block.q_pos) == len(lines) else [None] * len(lines)
    for k in range(len(lines) - 2, -1, -1):
        if not _ends_question(lines[k]):
            continue
        groups: list[list[str]] = []
        prev = None
        for text, p in zip(lines[k + 1 :], pos[k + 1 :]):
            item = {"text": text, "top": p[0], "bottom": p[1]} if p else {"text": text}
            if groups and p and prev and _gap_is_tight(prev, item):
                groups[-1].append(text)
            else:
                groups.append([text])
            prev = item if p else None
        if 2 <= len(groups) <= 8:
            block.options = [{"label": chr(65 + i), "text": " ".join(g)} for i, g in enumerate(groups)]
            block.question_lines = lines[: k + 1]
            block.q_pos = block.q_pos[: k + 1]
            block.warnings.append("Options had no letters; they were lettered A, B, C... in order. Please check them.")
        return


def _finalize(block: Block) -> dict:
    _split_unlabeled(block)
    options = [{"label": o["label"], "text": _clean(o["text"])} for o in block.options]
    warnings = list(block.warnings)

    # A single bare "A ..." line without a following "B" was probably prose, not an option.
    if len(options) == 1:
        block.question_lines.append(f"{options[0]['label']} {options[0]['text']}")
        options = []

    empty = [o["label"] for o in options if not o["text"]]
    if empty:
        warnings.append(f"Option(s) {', '.join(empty)} have no readable text. Please type them in.")
    question = _clean(" ".join(block.question_lines))
    if not question:
        warnings.append("No question text detected.")
    if len(options) < 2:
        warnings.append("Fewer than two answer options detected. Please add them manually.")
    if block.numeric_labels:
        warnings.append("Numbered options were converted to letters A, B, C...")

    confidence = 1.0
    if not question:
        confidence -= 0.5
    if len(options) < 2:
        confidence -= 0.4
    if empty:
        confidence -= 0.2
    return {
        "number": block.number,
        "question": question,
        "options": options,
        "multipleAnswer": block.multi_hint or bool(MULTI_HINTS.search(question)),
        "parseConfidence": round(max(0.0, confidence), 2),
        "warnings": warnings,
    }


def _is_first_option(line: str) -> bool:
    m = OPTION_WITH_SEP.match(line) or LABEL_ONLY.match(line) or OPTION_BARE.match(line)
    return bool(m) and m.group(1).upper() == "A"


def _starts_new_question(q: re.Match, cur: Block, next_line: str) -> bool:
    """Decides whether a numbered line ("2. ...") is a new question or a numbered option."""
    number = int(q.group(2) or q.group(3))
    if q.group(1):  # explicit "Q2" / "Question 2"
        return True
    if cur.numeric_labels and number == len(cur.options) + 1:
        return False  # next numbered option, e.g. "3) 30"
    if not cur.has_content():
        return True
    if len(cur.options) >= 2 and not cur.numeric_labels:
        return True
    if _is_first_option(next_line):
        if cur.number is not None:
            return True  # previous numbered question had no options
        # Unnumbered text so far: a header ("Quiz 3") or the start of this question ("What is" / "2 + 2?").
        previous = " ".join(cur.question_lines).rstrip()
        return number == 1 or previous.endswith("?")
    return False


def _normalize(lines: list) -> list[dict]:
    """Accepts plain strings or OCR line dicts ({text, top, bottom}) and splits inline options."""
    out = []
    for item in lines:
        line = {"text": item} if isinstance(item, str) else dict(item)
        for part in split_inline_options(str(line.get("text", "")).strip()):
            if part.strip():
                out.append({**line, "text": part.strip()})
    return out


def _gap_is_tight(prev: dict | None, line: dict) -> bool:
    """True when the line sits directly under the previous one (a wrapped line).

    Without position data (plain text input) every line counts as tight.
    """
    if not prev or "top" not in line or "top" not in prev:
        return True
    height = min(prev["bottom"] - prev["top"], line["bottom"] - line["top"])
    return line["top"] - prev["bottom"] < 0.9 * max(height, 1.0)


def _label_of(line: str) -> str | None:
    m = OPTION_WITH_SEP.match(line) or LABEL_ONLY.match(line) or OPTION_BARE.match(line)
    return m.group(1).upper() if m else None


def parse_mcqs(lines: list) -> list[dict]:
    """Groups OCR lines into questions. Supports several questions per image.

    `lines` may be strings or dicts with "text", "top" and "bottom" (pixel positions); positions let the
    parser tell a wrapped line from unrelated text further down the page.
    """
    blocks: list[Block] = []
    cur = Block()
    items = _normalize(lines)
    prev: dict | None = None

    for idx, item in enumerate(items):
        line = item["text"]
        next_line = items[idx + 1]["text"] if idx + 1 < len(items) else ""
        if is_noise(line):
            continue  # breadcrumbs, "earn 50 points", buttons...
        if INSTRUCTION_ONLY.match(line) and not _label_of(line):
            # "Select all that apply" / "Choose two": remember it, but it is not question text
            # and it must not split the question from its options.
            if MULTI_HINTS.search(line):
                cur.multi_hint = True
            continue
        tight = _gap_is_tight(prev, item)
        prev = item

        if cur.pending_label is not None:
            # Text for an option whose letter was on its own line.
            if not (_label_of(line) or QUESTION_START.match(line)):
                cur.options[-1]["text"] = line
                cur.pending_label = None
                continue
            cur.pending_label = None

        q = QUESTION_START.match(line)
        if q and _starts_new_question(q, cur, next_line):
            if cur.has_content():
                blocks.append(cur)
            cur = Block(number=q.group(2) or q.group(3), question_lines=[q.group(4)], q_pos=[(item["top"], item["bottom"])] if "top" in item else [])
            continue

        if cur.closed:
            continue  # unrelated text after a finished question (page footer, buttons...)

        opt = _match_option(line, cur)
        if opt:
            letter, text = opt
            cur.options.append({"label": letter, "text": text})
            if not text:
                cur.pending_label = letter
            continue

        if cur.options:
            if tight:
                # Wrapped continuation of the previous option.
                cur.options[-1]["text"] = f"{cur.options[-1]['text']} {line}".strip()
                continue
            following = chr(66 + len(cur.options))  # the letter after the one we expect
            if _label_of(next_line) == following:
                # The OCR missed this option's letter, but the next option proves where it belongs.
                letter = cur.next_letter
                cur.options.append({"label": letter, "text": line})
                cur.warnings.append(f"The letter for option {letter} was not detected; it was inferred from its position.")
                continue
            cur.closed = True
            continue
        if cur.question_lines and not tight and cur.number is None and not any(_ends_question(q) for q in cur.question_lines):
            # A clear gap before this text: what came before was a page title or other
            # unrelated text, not the question. Keep only the block right above the options.
            cur.question_lines = [line]
            cur.q_pos = [(item["top"], item["bottom"])] if "top" in item else []
            continue
        cur.question_lines.append(line)
        if "top" in item:
            cur.q_pos.append((item["top"], item["bottom"]))

    if cur.has_content():
        blocks.append(cur)

    questions = [_finalize(b) for b in blocks]
    with_options = [q for q in questions if len(q["options"]) >= 2]
    # Headers or stray text without options are dropped when real questions exist.
    return with_options if with_options else questions
