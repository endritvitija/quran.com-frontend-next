"""Compare the Playwright B5 preview with a rasterization of the delivered PDFs."""

from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageFilter
import pymupdf


def ink(image):
    # Smooth differences in edge antialiasing, keeping the original page coordinates.
    gray = image.convert("L").filter(ImageFilter.GaussianBlur(1.6))
    return 255.0 - np.asarray(gray, dtype=float)


def check(path, preview, passage=False):
    with pymupdf.open(path) as book:
        if path.name.endswith("-six.pdf") and len(book) != 6:
            raise ValueError("Range export must contain exactly six pages")
        if passage and len(book) != 1:
            raise ValueError("El-Bekare 2:17–24 should fit on one page")
        for i, page in enumerate(book):
            for mm, pt in zip((176, 250), (page.rect.width, page.rect.height)):
                if abs(pt - mm * 72 / 25.4) > 0.01:
                    raise ValueError(f"Wrong paper size on page {i + 1}")
            if not page.get_text().strip():
                raise ValueError(f"Empty page {i + 1}")
            if i >= 6:
                continue
            pix = page.get_pixmap(matrix=pymupdf.Matrix(96 / 72, 96 / 72))
            actual = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            actual.save(path.with_name(f"{path.stem}-proof-{i+1}.png"))
            screenshot = "reference.png" if passage else f"page-{i + 1}.png"
            with Image.open(preview / screenshot) as expected:
                a, b = ink(expected), ink(actual)
            if any(abs(x - y) > 1 for x, y in zip(a.shape, b.shape)):
                raise ValueError(f"Unexpected preview dimensions on page {i+1}")
            h, w = np.minimum(a.shape, b.shape)
            a = a[5:h - 5, 5:w - 5]
            b = b[5:h - 5, 5:w - 5]
            score = np.corrcoef(a.ravel(), b.ravel())[0, 1]
            print(f"{path.name} page {i+1} correlation {score:.4f}")
            if not np.isfinite(score) or score < 0.98:
                raise ValueError("Preview differs from the PDF. Inspect both page images.")
        print(f"{len(book)} nonempty pages with ISO B5 dimensions")


if __name__ == "__main__":
    root = Path(sys.argv[1])
    samples = list(root.glob("*/*-six.pdf"))
    if not samples:
        raise ValueError("No six-page proofs found")
    for short in samples:
        check(short, short.parent)
        if short.name == "Traditional-six.pdf":
            check(short.with_name("Traditional-2-17-24.pdf"), short.parent, passage=True)
        if short.name == "B5-six.pdf":
            for full in root.glob("*/B5-complete.pdf"):
                check(full, short.parent)
