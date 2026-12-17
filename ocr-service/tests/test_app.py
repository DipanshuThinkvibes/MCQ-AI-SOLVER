"""End-to-end: render a real MCQ image, send it to /ocr, check the extracted question."""

import io

import pytest
from PIL import Image, ImageDraw, ImageFont

from app import app

LINES = [
    (30, 30, "1   How does the process of ReAct improve an AI's output?"),
    (60, 130, "A    It gives the AI a hypothetical job or role that can help narrow the scope of its answers."),
    (60, 230, 'B    It reduces "hallucinations" by interacting and using feedback to check its answers.'),
    (60, 330, "C    It reduces the time for an AI to answer complex reasoning questions."),
    (60, 430, "D    It simulates future states that might be relevant to an AI's prompt response."),
]


def render_png() -> bytes:
    img = Image.new("RGB", (1400, 520), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=26)
    for x, y, text in LINES:
        draw.text((x, y), text, fill="black", font=font)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture(scope="module")
def client():
    return app.test_client()


def test_health(client):
    assert client.get("/health").get_json()["status"] == "ok"


def test_real_image_extracts_question_and_options(client):
    res = client.post("/ocr", data={"image": (io.BytesIO(render_png()), "q.png")}, content_type="multipart/form-data")
    assert res.status_code == 200, res.get_json()
    body = res.get_json()
    assert len(body["questions"]) == 1
    q = body["questions"][0]
    # Some fonts make "AI" and "Al" identical; the OCR keeps what it sees rather than guessing.
    assert "How does the process of ReAct improve an A" in q["question"]
    assert [o["label"] for o in q["options"]] == ["A", "B", "C", "D"]
    assert "hallucinations" in q["options"][1]["text"]
    assert "future states" in q["options"][3]["text"]


def test_rejects_missing_and_non_image(client):
    assert client.post("/ocr", data={}, content_type="multipart/form-data").status_code == 400
    res = client.post("/ocr", data={"image": (io.BytesIO(b"hello"), "a.txt")}, content_type="multipart/form-data")
    assert res.status_code == 415


def test_blank_image_returns_no_questions(client):
    buf = io.BytesIO()
    Image.new("RGB", (400, 300), "white").save(buf, format="PNG")
    data = {"image": (io.BytesIO(buf.getvalue()), "b.png")}
    body = client.post("/ocr", data=data, content_type="multipart/form-data").get_json()
    assert body["questions"] == []
    assert body["rawText"] == ""
