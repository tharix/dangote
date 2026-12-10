import json
import tempfile
import unittest

from retrain import build_template_payload, load_field_dataset, summarize_field_dataset


def write_payload(payload):
    handle = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8")
    json.dump(payload, handle)
    handle.close()
    return handle.name


class FieldDataTemplateTests(unittest.TestCase):
    def test_template_payload_loads_as_field_data(self):
        path = write_payload(build_template_payload())
        _records, y, groups, meta = load_field_dataset(path)
        self.assertEqual(meta["recordings"], 6)
        self.assertEqual(meta["windows"], 6)
        self.assertEqual(meta["groups"], 6)
        self.assertEqual(len(y), 6)
        self.assertEqual(len(set(groups)), 6)

    def test_summary_reports_group_split_counts(self):
        path = write_payload(build_template_payload())
        summary = summarize_field_dataset(path)
        self.assertEqual(summary["classes"], ["normal", "bearing_fault"])
        self.assertEqual(summary["train_windows"] + summary["test_windows"], summary["windows"])
        self.assertGreater(summary["train_windows"], 0)
        self.assertGreater(summary["test_windows"], 0)

    def test_summary_rejects_a_single_class(self):
        payload = build_template_payload()
        for recording in payload["recordings"]:
            recording["label"] = "normal"
        path = write_payload(payload)
        with self.assertRaisesRegex(ValueError, "at least two fault classes"):
            summarize_field_dataset(path)


if __name__ == "__main__":
    unittest.main()
