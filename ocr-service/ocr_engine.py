"""OCR with RapidOCR (PaddleOCR PP-OCRv6 models, ONNX runtime, CPU only, offline)."""

from __future__ import annotations

import io
import threading
import time

import numpy as np
from PIL import Image, ImageDraw, ImageOps

# Phone photos are already cropped and resized by the app; 1600px keeps small print
# readable while keeping detection fast on a laptop CPU.
MAX_SIDE = 1600
LOW_CONFIDENCE = 0.75

_engine = None
_lock = threading.Lock()


def get_engine():
    """Loads the OCR model once (takes a few seconds the first time)."""
    global _engine
    with _lock:
        if _engine is None:
            from rapidocr import RapidOCR

            _engine = RapidOCR(
                params={
                    # The app sends upright photos, so the text-angle classifier only adds time.
                    "Global.use_cls": False,
                    "Global.max_side_len": MAX_SIDE,
                    "Global.log_level": "warning",
                    # Cap the detector at 960px on the long side. The default ("min" 736) upscales
                    # small crops, which costs time without helping printed/screen text.
                    "Det.limit_type": "max",
                    "Det.limit_side_len": 960,
                }
            )
            _warm_up(_engine)
        return _engine


def _warm_up(engine) -> None:
    """RapidOCR loads its models lazily on the first image; do it at startup, not on the user's first photo."""
    img = Image.new("RGB", (320, 64), "white")
    ImageDraw.Draw(img).text((10, 20), "Warm up 123 ABC", fill="black")
    try:
        engine(np.array(img))
    except Exception:  # warm-up is best effort
        pass


def load_image(data: bytes) -> np.ndarray:
    img = Image.open(io.BytesIO(data))
    img = ImageOps.exif_transpose(img)  # phone photos carry rotation in EXIF
    img = img.convert("RGB")
    if max(img.size) > MAX_SIDE:
        img.thumbnail((MAX_SIDE, MAX_SIDE))
    return np.array(img)


def group_into_lines(boxes, texts, scores) -> list[dict]:
    """Merges detected text boxes that sit on the same row, left to right.

    Screens often put the option letter ("B") and its text in separate boxes; merging rows
    turns them back into "B It reduces ...".
    """
    items = []
    for box, text, score in zip(boxes, texts, scores, strict=False):
        pts = np.asarray(box, dtype=float)
        y0, y1 = pts[:, 1].min(), pts[:, 1].max()
        items.append(
            {
                "top": float(y0),
                "bottom": float(y1),
                "x": float(pts[:, 0].min()),
                "yc": (y0 + y1) / 2,
                "h": max(1.0, y1 - y0),
                "text": str(text),
                "score": float(score),
            }
        )
    items.sort(key=lambda i: i["yc"])

    rows: list[list[dict]] = []
    for item in items:
        if rows:
            row = rows[-1]
            row_yc = sum(i["yc"] for i in row) / len(row)
            row_h = min(i["h"] for i in row)
            if abs(item["yc"] - row_yc) < 0.5 * min(item["h"], row_h):
                row.append(item)
                continue
        rows.append([item])

    lines = []
    for row in rows:
        row.sort(key=lambda i: i["x"])
        lines.append(
            {
                "text": " ".join(i["text"].strip() for i in row if i["text"].strip()),
                "confidence": round(min(i["score"] for i in row), 3),
                "top": round(min(i["top"] for i in row), 1),
                "bottom": round(max(i["bottom"] for i in row), 1),
            }
        )
    return [line for line in lines if line["text"]]


def run_ocr(data: bytes) -> dict:
    started = time.perf_counter()
    image = load_image(data)
    result = get_engine()(image)
    boxes = result.boxes if result.boxes is not None else []
    texts = result.txts or ()
    scores = result.scores or ()
    lines = group_into_lines(boxes, texts, scores)
    return {
        "lines": lines,
        "rawText": "\n".join(line["text"] for line in lines),
        "lowConfidence": [line["text"] for line in lines if line["confidence"] < LOW_CONFIDENCE],
        "imageSize": [int(image.shape[1]), int(image.shape[0])],
        "elapsedMs": int((time.perf_counter() - started) * 1000),
    }
