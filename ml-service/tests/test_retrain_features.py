import json
import tempfile
import unittest

import numpy as np

from app.features import SAMPLING_RATES, extract_features_from_sample
from app.main import extract_features_from_sample as inference_extract_features
from retrain import Generator, group_train_test_split, load_field_dataset


class RetrainFeatureTests(unittest.TestCase):
    def test_synthetic_channels_use_their_declared_sampling_rates(self):
        signals, _metadata = Generator(seed=1).generate_sample("normal")
        expected_lengths = {
            channel: int(2.0 * sampling_rate)
            for channel, sampling_rate in SAMPLING_RATES.items()
        }

        self.assertEqual(
            {channel: len(values) for channel, values in signals.items()},
            expected_lengths,
        )

    def test_training_and_inference_extract_identical_features(self):
        signals, _metadata = Generator(seed=2).generate_sample("bearing_fault")

        training_features = extract_features_from_sample(signals)
        inference_features = inference_extract_features(signals)

        self.assertEqual(training_features.keys(), inference_features.keys())
        np.testing.assert_array_equal(
            list(training_features.values()),
            list(inference_features.values()),
        )
        self.assertTrue(np.isfinite(list(training_features.values())).all())

    def test_dataset_generation_extracts_every_synthetic_class(self):
        feature_rows, labels, class_names = Generator(seed=3).generate_dataset(
            n_samples_per_class=1
        )

        self.assertEqual(len(feature_rows), len(class_names))
        self.assertEqual(labels.tolist(), list(range(len(class_names))))
        self.assertTrue(all(feature_rows))
        self.assertTrue(
            all(
                np.isfinite(list(features.values())).all()
                for features in feature_rows
            )
        )


def _field_recording(machine_id, run_id, label, seconds=2.0, bearing_tone=False):
    channels_spec = {
        "current": (50.0, 10.0, 0.0),
        "voltage": (50.0, 400.0, 0.0),
        "vibration": (25.0, 0.5, 125.0 if bearing_tone else 0.0),
        "temperature": (0.05, 2.0, 0.0),
    }
    channels = {}
    for channel, (freq, amp, extra_freq) in channels_spec.items():
        rate = SAMPLING_RATES[channel]
        t = np.arange(int(seconds * rate)) / rate
        signal = amp * np.sin(2 * np.pi * freq * t)
        if channel == "temperature":
            signal = signal + 70.0
        if extra_freq:
            signal = signal + 0.4 * np.sin(2 * np.pi * extra_freq * t)
        channels[channel] = np.round(signal, 6).tolist()
    return {
        "machine_id": machine_id,
        "run_id": run_id,
        "label": label,
        "sampling_rates": dict(SAMPLING_RATES),
        "channels": channels,
    }


class FieldDatasetTests(unittest.TestCase):
    def _write(self, recordings):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        path = tmp.name + "/field.json"
        with open(path, "w", encoding="utf-8") as fh:
            json.dump({"recordings": recordings}, fh)
        return path

    def test_loader_windows_align_channels_and_keep_groups(self):
        path = self._write([
            _field_recording("M1", "R1", "normal", seconds=4.0),
            _field_recording("M2", "R1", "normal"),
            _field_recording("M2", "R2", "bearing_fault", bearing_tone=True),
        ])

        rows, labels, groups, meta = load_field_dataset(path)

        self.assertEqual(len(rows), 4)
        self.assertEqual(meta["recordings"], 3)
        self.assertEqual(meta["groups"], 3)
        self.assertEqual(list(groups), ["M1::R1", "M1::R1", "M2::R1", "M2::R2"])
        self.assertEqual(labels.tolist(), [0, 0, 0, 1])

    def test_group_split_never_leaks_a_machine_run_group(self):
        recordings = [
            _field_recording(f"M{i}", "R1", "normal") for i in range(4)
        ] + [
            _field_recording(f"M{i}", "R1", "bearing_fault", bearing_tone=True) for i in range(4, 8)
        ]
        rows, labels, groups, _meta = load_field_dataset(self._write(recordings))
        X = np.zeros((len(rows), 2), dtype=np.float32)

        split = None
        for seed in range(50):
            try:
                split = group_train_test_split(X, labels, groups, seed=seed, test_size=0.5)
                break
            except ValueError:
                continue

        self.assertIsNotNone(split)
        train_idx, test_idx = split
        self.assertFalse(set(groups[train_idx]) & set(groups[test_idx]))
        self.assertEqual(sorted(train_idx.tolist() + test_idx.tolist()), list(range(len(rows))))

    def test_loader_rejects_wrong_sampling_rate(self):
        recording = _field_recording("M1", "R1", "normal")
        recording["sampling_rates"]["current"] = 5000
        with self.assertRaisesRegex(ValueError, "sampling_rates"):
            load_field_dataset(self._write([recording]))

    def test_loader_rejects_unknown_label(self):
        recording = _field_recording("M1", "R1", "not_a_fault")
        with self.assertRaisesRegex(ValueError, "label"):
            load_field_dataset(self._write([recording]))

    def test_loader_rejects_missing_machine_or_run(self):
        recording = _field_recording("", "R1", "normal")
        with self.assertRaisesRegex(ValueError, "machine_id"):
            load_field_dataset(self._write([recording]))

    def test_loader_rejects_channel_shorter_than_one_window(self):
        recording = _field_recording("M1", "R1", "normal", seconds=1.0)
        with self.assertRaisesRegex(ValueError, "window"):
            load_field_dataset(self._write([recording]))


if __name__ == "__main__":
    unittest.main()
