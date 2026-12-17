from mcq_parser import parse_mcqs


def lines(text: str) -> list[str]:
    return text.strip().split("\n")


def test_screen_layout_with_separate_letter_column():
    qs = parse_mcqs(
        lines("""
1 How does the process of ReAct improve an AI's output?
A It gives the AI a hypothetical job or role that can help narrow the scope of its answers.
B It reduces "hallucinations" by interacting and using feedback to check its answers.
C It reduces the time for an AI to answer complex reasoning questions.
D It simulates future states that might be relevant to an AI's prompt response.
""")
    )
    assert len(qs) == 1
    assert qs[0]["question"] == "How does the process of ReAct improve an AI's output?"
    assert [o["label"] for o in qs[0]["options"]] == ["A", "B", "C", "D"]
    assert qs[0]["options"][1]["text"].startswith('It reduces "hallucinations"')
    assert qs[0]["warnings"] == []


def test_multiple_questions_in_one_image():
    qs = parse_mcqs(
        lines("""
1. What is the boiling point of water at sea level?
A) 90 C
B) 100 C
2. Which gas do plants absorb?
A) Oxygen
B) Nitrogen
C) Carbon dioxide
""")
    )
    assert [q["number"] for q in qs] == ["1", "2"]
    assert qs[1]["options"][2] == {"label": "C", "text": "Carbon dioxide"}


def test_label_on_its_own_line():
    qs = parse_mcqs(["Which is a mammal?", "A", "Shark", "B", "Dolphin"])
    assert qs[0]["options"] == [{"label": "A", "text": "Shark"}, {"label": "B", "text": "Dolphin"}]


def test_lowercase_and_parenthesised_labels_and_wrapping():
    qs = parse_mcqs(["Which data structure is FIFO?", "(a) Stack", "(b) Queue that is", "used for scheduling", "(c) Tree"])
    assert qs[0]["options"][1]["text"] == "Queue that is used for scheduling"


def test_inline_options_on_one_line():
    qs = parse_mcqs(["What is the chemical symbol for gold? A) Ag B) Au C) Gd D) Go"])
    assert qs[0]["question"] == "What is the chemical symbol for gold?"
    assert [o["text"] for o in qs[0]["options"]] == ["Ag", "Au", "Gd", "Go"]


def test_numbered_options_inside_question():
    qs = parse_mcqs(["Choose the largest number", "1) 10", "2) 20", "3) 30"])
    assert len(qs) == 1
    assert [o["label"] for o in qs[0]["options"]] == ["A", "B", "C"]
    assert any("Numbered" in w for w in qs[0]["warnings"])


def test_sentence_starting_with_a_is_not_an_option():
    qs = parse_mcqs(["A train travels 60 km in 1 hour.", "How far does it go in 3 hours?", "A) 120 km", "B) 180 km"])
    assert qs[0]["question"].startswith("A train travels 60 km")
    assert len(qs[0]["options"]) == 2


def test_missing_options_are_not_invented():
    qs = parse_mcqs(["What is 2 + 2?", "A) 3"])
    assert qs[0]["options"] == []
    assert any("Fewer than two" in w for w in qs[0]["warnings"])


def test_multiple_answer_hint():
    qs = parse_mcqs(["Select all that apply: which are primes?", "A) 2", "B) 4", "C) 5"])
    assert qs[0]["multipleAnswer"] is True


def test_header_text_is_dropped_when_questions_exist():
    qs = parse_mcqs(["Quiz 3 - Chapter 2", "1. Pick one", "A) x", "B) y"])
    assert len(qs) == 1
    assert qs[0]["question"] == "Pick one"


def test_question_line_starting_with_a_number_is_kept():
    qs = parse_mcqs(["What is", "2 + 2 equal to", "A) 3", "B) 4"])
    assert qs[0]["question"] == "What is 2 + 2 equal to"


def _at(text, top, h=20):
    return {"text": text, "top": top, "bottom": top + h}


def test_unrelated_text_below_question_is_ignored_and_missing_letter_inferred():
    qs = parse_mcqs(
        [
            _at("1 How does ReAct improve output?", 0),
            _at("A It gives a role.", 60),
            _at("B It reduces hallucinations by using", 120),
            _at("feedback to check answers.", 142),  # wrapped line, tight gap
            _at("It reduces the time to answer.", 200),  # letter C not detected
            _at("D It simulates future states.", 260),
            _at("Text extraction failed", 400, 30),  # app UI below the question
            _at("Retake", 460, 30),
        ]
    )
    q = qs[0]
    assert [o["label"] for o in q["options"]] == ["A", "B", "C", "D"]
    assert q["options"][1]["text"] == "It reduces hallucinations by using feedback to check answers."
    assert q["options"][2]["text"] == "It reduces the time to answer."
    assert q["options"][3]["text"] == "It simulates future states."
    assert any("option C was not detected" in w for w in q["warnings"])


def test_select_all_line_between_question_and_options():
    qs = parse_mcqs(["Which of these are Agentforce features?", "Select all that apply.", "A Topics", "B Actions", "C Spreadsheets"])
    assert qs[0]["question"] == "Which of these are Agentforce features?"
    assert len(qs[0]["options"]) == 3
    assert qs[0]["multipleAnswer"] is True


def test_checkbox_options_are_multi_answer():
    qs = parse_mcqs(["Which are fruits?", "\u2610 Apple", "\u2610 Carrot", "\u2611 Banana"])
    assert [o["text"] for o in qs[0]["options"]] == ["Apple", "Carrot", "Banana"]
    assert qs[0]["multipleAnswer"] is True


def test_roman_and_unlabeled_options():
    qs = parse_mcqs(["Which statements are true?", "i) Water boils at 100C", "ii) Ice is hot", "iii) Sun is a star"])
    assert len(qs[0]["options"]) == 3
    qs = parse_mcqs(["Which language runs in browsers?", "Python", "JavaScript", "COBOL"])
    assert [o["label"] for o in qs[0]["options"]] == ["A", "B", "C"]


def test_page_noise_is_ignored():
    qs = parse_mcqs(["Course 2026 > Intro to Agentforce > Quiz", "What is an agent?", "A One", "B Two", "Second attempt earns 50 points"])
    assert qs[0]["question"] == "What is an agent?"
    assert len(qs[0]["options"]) == 2


def test_unlabeled_wrapped_options_grouped_by_gaps():
    # Real RapidOCR output for a checkbox question (the empty checkboxes are not read).
    L = lambda t, top: {"text": t, "top": top, "bottom": top + 16}
    qs = parse_mcqs([
        L("In this age of digital transformation, what does OmniStudio provide for", 15),
        L("customers? Select the two best options.", 39),
        L("Agile, flexible digital transformations that meet integration, data", 101),
        L("processing, and user workflow needs to increase productivity. It", 116),
        L("also costs less to develop and maintain", 130),
        L("Dynamic user interfaces for their business processes using custom", 188),
        L("development to promote their digital brand across multiple", 203),
        L("channels", 218),
        L("Automation functionality with very high development and", 275),
        L("maintenance costs", 290),
        L("Unintuitive UI that requires significant training to use", 348),
    ])
    q = qs[0]
    assert q["question"].endswith("Select the two best options.")
    assert len(q["options"]) == 4
    assert q["options"][1]["text"].endswith("across multiple channels")
    assert q["multipleAnswer"] is True
