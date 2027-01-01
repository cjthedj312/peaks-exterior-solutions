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

        self.assertRegex(txt, r"(?i)approval\s+gate|do not post.*without.*approval")
        self.assertIn("peakssolutions.company/booking.html", txt)
        self.assertGreaterEqual(txt.count("Starting at"), 2, "Expected 'Starting at' pricing in both Facebook posts")
        self.assertGreaterEqual(txt.count(DISCLAIMER), 2, "Expected verbatim disclaimer in both Facebook posts")

        # Verify two distinct posts and both tell the car-and-college story
        post_sections = re.split(r"(?im)^#{2,3}\s+.*\b(?:Post|Group)\s*[12]\b", txt)
        self.assertGreaterEqual(len(post_sections), 3, "Expected two distinct Post 1 / Post 2 sections")
        for idx, body in enumerate(post_sections[1:3], start=1):
            low = body.lower()
            self.assertIn("car", low, f"Post {idx} missing car-saving story")
            self.assertIn("college", low, f"Post {idx} missing college-saving story")
            self.assertIn("wolf ranch", low, f"Post {idx} missing Wolf Ranch focus")
            self.assertIn(DISCLAIMER, body, f"Post {idx} missing verbatim disclaimer")
            self.assertIn("Starting at", body, f"Post {idx} missing 'Starting at'")

    def test_gbp_and_launch_checklist(self) -> None:
        cl_path = LAUNCH_DIR / "gbp-and-launch-checklist.md"
        self.assertTrue(cl_path.is_file(), f"Missing {cl_path}")
        txt = cl_path.read_text(encoding="utf-8")

        for required in (
            "Peaks Exterior Solutions",
            "80924",
            "destination_dir",
            "public",
            "wrangler d1 create peaks-leads",
            "Peaks_New_Years_Facebook_Post_1080x1350.png",
            "DEC 31",
            "JAN 1",
        ):
            self.assertIn(required, txt, f"Launch checklist missing {required!r}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
