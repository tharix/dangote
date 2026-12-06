import unittest

import numpy as np

from app.features import SAMPLING_RATES, extract_features_from_sample
from app.main import extract_features_from_sample as inference_extract_features
from retrain import Generator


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


if __name__ == "__main__":
    unittest.main()
