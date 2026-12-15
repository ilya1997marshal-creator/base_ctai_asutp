import unittest

import pymupdf

from tools.export_ranges import project, read_cells


class DirectoryTest(unittest.TestCase):
    def test_numeric_token_across_columns_is_not_silently_assigned(self):
        with pymupdf.open() as pdf:
            page = pdf.new_page()
            page.insert_text((100, 25), "0", fontsize=10)
            page.insert_text((106, 25), "100", fontsize=10)
            words = page.get_text("words")
            try:
                values = read_cells(words, [105.8], [5, 30])
            except ValueError as error:
                self.assertIn("границ", str(error))
            else:
                self.assertEqual(values, [["0", "100"]])

    def test_projection(self):
        # Layouts differ on both sides of the four limit columns.
        start = ["7", "DEMO1234", "Test", "AI"]
        span = ["°C", "-5", "95", "15", "Other"]
        limits = ["", "0", "76,5", "*"]
        tail = ["A", "B", "C", "note"]
        expected = [1, 21, *start, "", "°C", "-5", "95", "15", *limits, "note"]
        self.assertEqual(project(1, 21, start + span + limits + tail), expected)
        expected[6] = "RTD"
        self.assertEqual(project(1, 21, start + ["RTD"] + span + limits + ["D"] + tail), expected)
        with self.assertRaises(ValueError):
            project(1, 21, start + span + limits + ["note"])

    def test_boundaries(self):
        words = [
            (60, 16, 69, 23, "7"), (102, 16, 145, 23, "DEMO1234"),
            (166, 16, 170, 23, "-"), (173, 16, 196, 23, "1,5"),
            (242, 22, 275, 29, "part"), (240, 11, 280, 18, "first"),
            (60, 35, 69, 42, "8"), (102, 35, 145, 42, "DEMO1234"),
            (206, 35, 210, 42, "0"), (240, 35, 245, 42, "*"),
            (102, 52, 130, 59, "footer"),
        ]
        self.assertEqual(read_cells(words, [80, 160, 200, 230], [10, 30, 50]), [
            ["7", "DEMO1234", "- 1,5", "", "first\npart"],
            ["8", "DEMO1234", "", "0", "*"],
        ])
