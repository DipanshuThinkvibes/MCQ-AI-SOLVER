"""Gunicorn settings for hosting (Render free plan: 512 MB RAM).

One worker keeps a single copy of the OCR model in memory; a few threads let requests overlap.
"""

import os

bind = f"0.0.0.0:{os.environ.get('PORT', '8000')}"
workers = 1
threads = 2
timeout = 120  # first request after a cold start can be slow
graceful_timeout = 30


def post_worker_init(worker):
    # Load and warm up the OCR model once when the worker starts, not on the first photo.
    from ocr_engine import get_engine

    get_engine()
