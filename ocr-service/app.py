"""MCQ AI Solver - free Python OCR service.

POST /ocr   multipart field "image"  ->  {rawText, lines, questions[], warnings[]}
GET  /health

Run:  .\\.venv\\Scripts\\python app.py      (listens on http://127.0.0.1:8000)
"""

from __future__ import annotations

import logging
import os

from flask import Flask, jsonify, request

from mcq_parser import parse_mcqs
from ocr_engine import LOW_CONFIDENCE, get_engine, run_ocr

MAX_MB = int(os.environ.get("OCR_MAX_UPLOAD_MB", "10"))
# Optional shared secret. When set (recommended once deployed), requests must send the
# header "X-OCR-Token" with the same value; the backend sends it from PYTHON_OCR_TOKEN.
ACCESS_TOKEN = os.environ.get("OCR_ACCESS_TOKEN", "").strip()
SIGNATURES = (b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n", b"RIFF", b"BM")

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("ocr-service")

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_MB * 1024 * 1024


def error(status: int, code: str, message: str):
    return jsonify({"error": {"code": code, "message": message}}), status


@app.get("/health")
def health():
    return jsonify({"status": "ok", "service": "mcq-ocr-service", "engine": "RapidOCR (PP-OCRv6, offline)"})


@app.post("/ocr")
def ocr():
    if ACCESS_TOKEN and request.headers.get("X-OCR-Token", "") != ACCESS_TOKEN:
        return error(401, "UNAUTHORIZED", "Missing or wrong X-OCR-Token header.")
    file = request.files.get("image")
    if file is None:
        return error(400, "IMAGE_REQUIRED", 'Send the image as multipart/form-data field "image".')
    data = file.read()
    if not data:
        return error(400, "EMPTY_IMAGE", "The uploaded image is empty.")
    is_heic = data[4:8] == b"ftyp"
    if not (data.startswith(SIGNATURES) or is_heic):
        return error(415, "INVALID_IMAGE", "The file is not a JPEG, PNG, WebP or BMP image.")
    if is_heic:
        return error(415, "UNSUPPORTED_IMAGE", "HEIC images are not supported by the Python OCR. Send JPEG or PNG.")

    try:
        result = run_ocr(data)
    except Exception as exc:  # report the real reason, never substitute sample text
        log.exception("ocr failed")
        return error(500, "OCR_ENGINE_ERROR", f"OCR engine error: {exc}")

    questions = parse_mcqs(result["lines"])
    warnings = []
    if result["lowConfidence"]:
        shown = "; ".join(f'"{t[:60]}"' for t in result["lowConfidence"][:3])
        warnings.append(f"Some text was hard to read (confidence below {LOW_CONFIDENCE:.0%}): {shown}. Please check it.")
        for q in questions:
            q["warnings"] = q["warnings"] + warnings
    log.info(
        "ocr ok: %d bytes, %dx%d, %d lines, %d question(s), %d ms",
        len(data),
        *result["imageSize"],
        len(result["lines"]),
        len(questions),
        result["elapsedMs"],
    )
    return jsonify(
        {
            "engine": "rapidocr",
            "rawText": result["rawText"],
            "lines": result["lines"],
            "questions": questions if result["rawText"] else [],
            "warnings": warnings,
            "elapsedMs": result["elapsedMs"],
        }
    )


@app.errorhandler(413)
def too_large(_e):
    return error(413, "FILE_TOO_LARGE", f"Image is larger than {MAX_MB} MB.")


if __name__ == "__main__":
    # Local: 127.0.0.1:8000. On a host such as Render, PORT is set and we listen on all interfaces.
    host = os.environ.get("OCR_HOST", "0.0.0.0" if os.environ.get("PORT") else "127.0.0.1")
    port = int(os.environ.get("PORT") or os.environ.get("OCR_PORT", "8000"))
    log.info("Loading OCR model...")
    get_engine()
    log.info("Python OCR service ready on http://%s:%d", host, port)
    app.run(host=host, port=port, threaded=True)
