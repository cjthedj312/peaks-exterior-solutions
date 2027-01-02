#!/usr/bin/env python3
"""Launch assets validation: flyers (SVG/PDF/PNG), Facebook posts, and GBP checklist."""

from __future__ import annotations

from pathlib import Path
import re
import struct
import unittest
import xml.etree.ElementTree as ET

TESTS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TESTS_DIR.parent
LAUNCH_DIR = REPO_ROOT / "launch-assets"
FLYERS_DIR = LAUNCH_DIR / "flyers"

DISCLAIMER = "Starting prices shown. Final quote may vary by size, slope, snow depth, or condition."

FORBIDDEN_TERMS = (
    "greenworks",
    "60v",
    "80v",
    "student-run",
    "student crew",
    "students",
    "close friends",
    "my friends and i",
    "friends",
    "saving up for a car and college",
    "car and college",
    "no commercial lots",
)


def read_png_dimensions(path: Path) -> tuple[int, int]:
    data = path.read_bytes()
    if len(data) < 24 or data[:8] != b"\x89PNG\r\n\x1a\n":
        raise AssertionError(f"Invalid PNG signature in {path}")
    if data[12:16] != b"IHDR":
        raise AssertionError(f"Missing PNG IHDR chunk in {path}")
    width, height = struct.unpack("!II", data[16:24])
    return width, height


class TestLaunchAssets(unittest.TestCase):
    def test_printable_flyers_and_new_years_post(self) -> None:
        bases = [
            "Peaks_Flyer_Editorial_8.5x11",
            "Peaks_Door_Hanger_3.5x8.5",
        ]
        for base in bases:
            svg_path = FLYERS_DIR / f"{base}.svg"
            pdf_path = FLYERS_DIR / f"{base}.pdf"
            png_path = FLYERS_DIR / f"{base}.png"

            self.assertTrue(svg_path.is_file(), f"Missing {svg_path}")
            self.assertTrue(pdf_path.is_file(), f"Missing {pdf_path}")
            self.assertTrue(png_path.is_file(), f"Missing {png_path}")

            # PDF check
            pdf_bytes = pdf_path.read_bytes()
            self.assertGreater(len(pdf_bytes), 1024, f"PDF suspiciously small: {pdf_path}")
            self.assertTrue(pdf_bytes.startswith(b"%PDF-"), f"Invalid PDF header: {pdf_path}")

            # PNG check
            w, h = read_png_dimensions(png_path)
            self.assertGreater(w, 300)
            self.assertGreater(h, 500)

            # SVG content & branding check
            svg_txt = svg_path.read_text(encoding="utf-8")
            svg_root = ET.fromstring(svg_txt)  # Must be well-formed XML
            svg_plain = re.sub(r"\s+", " ", " ".join(svg_root.itertext())).strip()
            self.assertIn("#0F2A4A", svg_txt.upper())
            self.assertIn("#1E6B45", svg_txt.upper())
            self.assertIn("Starting at", svg_plain)
            self.assertIn(DISCLAIMER, svg_plain)
            self.assertIn("peakssolutions.company", svg_plain)
            # QR vector primitives present
            self.assertTrue(
                "<rect" in svg_txt or "<path" in svg_txt,
                f"Expected vector QR/illustration elements in {svg_path.name}",
            )
            for forbidden in ("[Your Text", "[Email Placeholder]", "Drop your favorite project photo"):
                self.assertNotIn(forbidden, svg_txt, f"Leftover placeholder {forbidden!r} in {svg_path.name}")

        # Verify New Year's Facebook Post image
        ny_png = FLYERS_DIR / "Peaks_New_Years_Facebook_Post_1080x1350.png"
        self.assertTrue(ny_png.is_file(), f"Missing {ny_png}")
        ny_w, ny_h = read_png_dimensions(ny_png)
        self.assertEqual((ny_w, ny_h), (1080, 1350), f"Unexpected dimensions for {ny_png.name}: {(ny_w, ny_h)}")

    def test_wolf_ranch_facebook_posts(self) -> None:
        fb_path = LAUNCH_DIR / "wolf-ranch-facebook-posts.md"
        self.assertTrue(fb_path.is_file(), f"Missing {fb_path}")
        txt = fb_path.read_text(encoding="utf-8")
        low_all = txt.lower()

        self.assertRegex(txt, r"(?i)\[APPROVAL GATE")
        self.assertIn("(719) 619-8309", txt)
        self.assertIn("cj.the.dj3569@gmail.com", txt)
        self.assertIn("https://peakssolutions.company/booking", txt)
        self.assertIn("https://peakssolutions.company/products", txt)
        self.assertGreaterEqual(txt.count("Starting at"), 2, "Expected 'Starting at' pricing in both Facebook posts")
        self.assertGreaterEqual(txt.count(DISCLAIMER), 2, "Expected verbatim disclaimer in both Facebook posts")

        for term in FORBIDDEN_TERMS:
            self.assertNotIn(term, low_all, f"Forbidden casual/equipment term {term!r} found in {fb_path.name}")

        # Verify two distinct posts with professional tone, Commercial/HOA & products mentions, and authorized contact
        post_sections = re.split(r"(?im)^#{2,3}\s+.*\b(?:Post|Group)\s*[12]\b", txt)
        self.assertGreaterEqual(len(post_sections), 3, "Expected two distinct Post 1 / Post 2 sections")
        for idx, body in enumerate(post_sections[1:3], start=1):
            low = body.lower()
            self.assertIn("wolf ranch", low, f"Post {idx} missing Wolf Ranch focus")
            self.assertIn("commercial", low, f"Post {idx} missing Commercial custom quote mention")
            self.assertIn("hoa", low, f"Post {idx} missing HOA custom quote mention")
            self.assertIn("products", low, f"Post {idx} missing Products & Maintenance Supplies mention")
            self.assertIn("(719) 619-8309", body, f"Post {idx} missing authorized phone")
            self.assertIn("cj.the.dj3569@gmail.com", body, f"Post {idx} missing authorized email")
            self.assertIn("https://peakssolutions.company/booking", body, f"Post {idx} missing booking URL")
            self.assertIn("https://peakssolutions.company/products", body, f"Post {idx} missing products URL")
            self.assertIn(DISCLAIMER, body, f"Post {idx} missing verbatim disclaimer")
            self.assertIn("Starting at", body, f"Post {idx} missing 'Starting at'")

    def test_gbp_and_launch_checklist(self) -> None:
        cl_path = LAUNCH_DIR / "gbp-and-launch-checklist.md"
        self.assertTrue(cl_path.is_file(), f"Missing {cl_path}")
        txt = cl_path.read_text(encoding="utf-8")
        low_all = txt.lower()

        for term in FORBIDDEN_TERMS:
            self.assertNotIn(term, low_all, f"Forbidden casual/equipment term {term!r} found in {cl_path.name}")

        for required in (
            "Peaks Exterior Solutions",
            "80924",
            "(719) 619-8309",
            "cj.the.dj3569@gmail.com",
            "https://peakssolutions.company/booking",
            "https://peakssolutions.company/products",
            "Commercial & HOA",
            "Products & Maintenance Supplies",
            "Starting at",
            DISCLAIMER,
            "destination_dir",
            "public",
            "wrangler d1 create peaks-leads",
            "Peaks_New_Years_Facebook_Post_1080x1350.png",
            "DEC 31",
            "JAN 1",
        ):
            self.assertIn(required, txt, f"Launch checklist missing {required!r}")

        # Verify GBP business description stays within Google's 750-character limit
        desc_match = re.search(
            r"### 1\.2 GBP Business Description.*?```text\n(.*?)\n```",
            txt,
            flags=re.DOTALL,
        )
        self.assertIsNotNone(desc_match, "Could not locate GBP Business Description block")
        desc = desc_match.group(1)
        self.assertLessEqual(len(desc), 750, f"GBP description exceeds 750 chars ({len(desc)})")
        self.assertIn(DISCLAIMER, desc)
        self.assertIn("Starting at", desc)


if __name__ == "__main__":
    unittest.main(verbosity=2)
