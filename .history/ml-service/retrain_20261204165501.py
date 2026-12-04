"""Retrain a self-contained Random Forest fault classifier for the ml-service.

Generates the same synthetic fault dataset and saves a plain
sklearn RandomForestClassifier (no ds_starter dependency) plus its scaler
and feature names, so ml-service can run standalone.
"""

from __future__ import annotations

import json
import os
from typing import Dict, List, Tuple

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

from app.features import SAMPLING_RATES, SENSOR_CHANNELS, extract_features_from_sample

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, "models")

FAULT_CLASSES = [
    "normal",
    "bearing_fault",
    "rotor_broken_bar",
    "stator_short_circuit",
    "overload",
    "insulation_degradation",
    "phase_imbalance",
]

SEGMENT_DURATION = 2.0
RANDOM_SEED = 42


def _time_vector(duration: float, fs: float) -> np.ndarray:
    n = int(duration * fs)
    return np.linspace(0, duration, n, endpoint=False)


def _add_noise(signal: np.ndarray, level: float, rng: np.random.Generator) -> np.ndarray:
    return signal + level * rng.standard_normal(signal.shape)


class Generator:
    def __init__(self, seed: int = 42):
        self.rng = np.random.default_rng(seed)
        self.duration = SEGMENT_DURATION
        self.n = int(self.duration * SAMPLING_RATES["current"])
        self.t = _time_vector(self.duration, SAMPLING_RATES["current"])
        self.vibration_t = _time_vector(self.duration, SAMPLING_RATES["vibration"])

    def _fundamental_current(self, amplitude: float = 10.0, freq: float = 50.0) -> np.ndarray:
        return amplitude * np.sin(2 * np.pi * freq * self.t)

    def _harmonics(self, base: np.ndarray, orders: List[float], amps: List[float]) -> np.ndarray:
        sig = base.copy()
        fund_freq = 50.0
        for order, amp in zip(orders, amps):
            sig = sig + amp * np.sin(2 * np.pi * fund_freq * order * self.t)
        return sig

    def _vibration_base(self, t: np.ndarray) -> np.ndarray:
        shaft = 25.0
        sig = 0.5 * np.sin(2 * np.pi * shaft * t)
        sig = sig + 0.1 * np.sin(2 * np.pi * 2 * shaft * t)
        return sig

    def _temperature_base(self) -> np.ndarray:
        fs_temp = SAMPLING_RATES["temperature"]
        n_temp = int(self.duration * fs_temp)
        t_temp = _time_vector(self.duration, fs_temp)
        temp = 40.0 + 5.0 * np.sin(2 * np.pi * 0.1 * t_temp)
        return temp

    def _normal(self) -> Tuple[Dict[str, np.ndarray], Dict[str, float]]:
        current = self._fundamental_current()
        current = self._harmonics(current, [3, 5, 7], [0.05, 0.03, 0.02])
        voltage = 230.0 * np.sin(2 * np.pi * 50 * self.t) + 2.0 * np.sin(2 * np.pi * 150 * self.t)
        vibration = self._vibration_base(self.vibration_t)
        temperature = self._temperature_base()
        signals = {
            "current": _add_noise(current, 0.02, self.rng),
            "voltage": _add_noise(voltage, 0.1, self.rng),
            "vibration": _add_noise(vibration, 0.02, self.rng),
            "temperature": temperature,
        }
        return signals, {"load": 0.8, "temp_rise": 2.0, "imbalance": 0.0}

    def _bearing_fault(self) -> Tuple[Dict[str, np.ndarray], Dict[str, float]]:
        current = self._fundamental_current()
        current = self._harmonics(current, [3, 5, 7], [0.05, 0.03, 0.02])
        bpf = 125.0
        mod = 1 + 0.15 * np.sin(2 * np.pi * bpf * self.t)
        current = current * mod
        voltage = 230.0 * np.sin(2 * np.pi * 50 * self.t)
        vibration = self._vibration_base(self.vibration_t) + 1.5 * np.sin(2 * np.pi * bpf * self.vibration_t)
        vibration = vibration + 0.3 * np.sin(2 * np.pi * 2 * bpf * self.vibration_t)
        temperature = self._temperature_base() + 3.0
        signals = {
            "current": _add_noise(current, 0.02, self.rng),
            "voltage": _add_noise(voltage, 0.1, self.rng),
            "vibration": _add_noise(vibration, 0.04, self.rng),
            "temperature": temperature,
        }
        return signals, {"load": 0.85, "temp_rise": 5.0, "imbalance": 0.02}

    def _rotor_broken_bar(self) -> Tuple[Dict[str, np.ndarray], Dict[str, float]]:
        current = self._fundamental_current()
        current = self._harmonics(current, [3, 5, 7], [0.05, 0.03, 0.02])
        slip = 2.5
        side = 0.2 * (
            np.sin(2 * np.pi * (50 - slip) * self.t) + np.sin(2 * np.pi * (50 + slip) * self.t)
        )
        current = current + side
        voltage = 230.0 * np.sin(2 * np.pi * 50 * self.t)
        vibration = self._vibration_base(self.vibration_t) + 0.4 * np.sin(2 * np.pi * 50 * self.vibration_t)
        temperature = self._temperature_base() + 4.0
        signals = {
            "current": _add_noise(current, 0.02, self.rng),
            "voltage": _add_noise(voltage, 0.1, self.rng),
            "vibration": _add_noise(vibration, 0.02, self.rng),
            "temperature": temperature,
        }
        return signals, {"load": 0.9, "temp_rise": 6.0, "imbalance": 0.03}

    def _stator_short_circuit(self) -> Tuple[Dict[str, np.ndarray], Dict[str, float]]:
        current = self._fundamental_current()
        current = self._harmonics(current, [3, 5, 7, 9, 11], [0.1, 0.08, 0.05, 0.04, 0.03])
        spikes = np.zeros_like(self.t)
        spike_idx = self.rng.choice(self.n, size=20, replace=False)
        spikes[spike_idx] = 3.0 * self.rng.standard_normal(20)
        current = current + spikes
        voltage = 230.0 * np.sin(2 * np.pi * 50 * self.t) + 5.0 * np.sin(2 * np.pi * 150 * self.t)
        vibration = self._vibration_base(self.vibration_t) + 0.6 * np.sin(2 * np.pi * 150 * self.vibration_t)
        temperature = self._temperature_base() + 7.0
        signals = {
            "current": _add_noise(current, 0.03, self.rng),
            "voltage": _add_noise(voltage, 0.12, self.rng),
            "vibration": _add_noise(vibration, 0.03, self.rng),
            "temperature": temperature,
        }
        return signals, {"load": 0.95, "temp_rise": 9.0, "imbalance": 0.05}

    def _overload(self) -> Tuple[Dict[str, np.ndarray], Dict[str, float]]:
        current = 1.6 * self._fundamental_current(amplitude=10.0)
        current = self._harmonics(current, [3, 5], [0.05, 0.03])
        voltage = 230.0 * np.sin(2 * np.pi * 50 * self.t) - 10.0 * np.sin(2 * np.pi * 50 * self.t) * 0.05
        vibration = self._vibration_base(self.vibration_t) * 1.2
        temperature = self._temperature_base() + 15.0
        signals = {
            "current": _add_noise(current, 0.02, self.rng),
            "voltage": _add_noise(voltage, 0.1, self.rng),
            "vibration": _add_noise(vibration, 0.02, self.rng),
            "temperature": temperature,
        }
        return signals, {"load": 1.3, "temp_rise": 15.0, "imbalance": 0.01}

    def _insulation_degradation(self) -> Tuple[Dict[str, np.ndarray], Dict[str, float]]:
        current = self._fundamental_current()
        current = self._harmonics(current, [3, 5, 7], [0.05, 0.03, 0.02])
        pd_bursts = np.zeros_like(self.t)
        for _ in range(30):
            start = self.rng.integers(0, self.n - 100)
            pd_bursts[start:start + 100] += 0.5 * np.sin(
                2 * np.pi * 5000 * np.arange(100) / SAMPLING_RATES["current"]
            )
        current = current + pd_bursts
        voltage = 230.0 * np.sin(2 * np.pi * 50 * self.t)
        vibration = self._vibration_base(self.vibration_t)
        temperature = self._temperature_base() + 5.0
        signals = {
            "current": _add_noise(current, 0.024, self.rng),
            "voltage": _add_noise(voltage, 0.1, self.rng),
            "vibration": _add_noise(vibration, 0.02, self.rng),
            "temperature": temperature,
        }
        return signals, {"load": 0.8, "temp_rise": 5.0, "imbalance": 0.01}

    def _phase_imbalance(self) -> Tuple[Dict[str, np.ndarray], Dict[str, float]]:
        current = self._fundamental_current()
        imbalance_mod = 1 + 0.25 * np.sin(2 * np.pi * 0.5 * self.t)
        current = current * imbalance_mod
        current = self._harmonics(current, [3, 5], [0.06, 0.04])
        voltage = 230.0 * np.sin(2 * np.pi * 50 * self.t)
        vibration = self._vibration_base(self.vibration_t) + 0.3 * np.sin(2 * np.pi * 100 * self.vibration_t)
        temperature = self._temperature_base() + 4.0
        signals = {
            "current": _add_noise(current, 0.02, self.rng),
            "voltage": _add_noise(voltage, 0.1, self.rng),
            "vibration": _add_noise(vibration, 0.02, self.rng),
            "temperature": temperature,
        }
        return signals, {"load": 0.85, "temp_rise": 4.0, "imbalance": 0.25}

    GENERATORS = {
        "normal": _normal,
        "bearing_fault": _bearing_fault,
        "rotor_broken_bar": _rotor_broken_bar,
        "stator_short_circuit": _stator_short_circuit,
        "overload": _overload,
        "insulation_degradation": _insulation_degradation,
        "phase_imbalance": _phase_imbalance,
    }

    def generate_sample(self, label: str) -> Tuple[Dict[str, np.ndarray], Dict[str, float]]:
        return self.GENERATORS[label](self)

    def generate_dataset(self, n_samples_per_class: int = 400):
        feature_rows = []
        y_list = []
        label_list = []
        for label in FAULT_CLASSES:
            for _ in range(n_samples_per_class):
                signals, _ = self.generate_sample(label)
                feature_rows.append(extract_features_from_sample(signals))
                y_list.append(FAULT_CLASSES.index(label))
                label_list.append(label)
        y = np.array(y_list, dtype=np.int64)
        return feature_rows, y, label_list


def main() -> None:
    os.makedirs(MODELS_DIR, exist_ok=True)
    gen = Generator(seed=RANDOM_SEED)
    records, y, _labels = gen.generate_dataset(n_samples_per_class=400)

    import pandas as pd

    X_feat = pd.DataFrame(records)
    feature_names = list(X_feat.columns)
    X_vals = X_feat.values.astype(np.float32)

    X_tr, X_te, y_tr, y_te = train_test_split(
        X_vals, y, test_size=0.2, random_state=RANDOM_SEED, stratify=y
    )
    scaler = StandardScaler()
    X_tr = scaler.fit_transform(X_tr).astype(np.float32)
    X_te = scaler.transform(X_te).astype(np.float32)

    clf = RandomForestClassifier(
        n_estimators=300,
        max_depth=None,
        min_samples_split=2,
        min_samples_leaf=1,
        max_features="sqrt",
        n_jobs=-1,
        random_state=RANDOM_SEED,
    )
    clf.fit(X_tr, y_tr)
    y_pred = clf.predict(X_te)
    y_prob = clf.predict_proba(X_te)

    from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, roc_auc_score
    from sklearn.metrics import precision_recall_fscore_support

    precision, recall, f1, _ = precision_recall_fscore_support(y_te, y_pred, average="weighted", zero_division=0)
    try:
        auc = float(roc_auc_score(y_te, y_prob, multi_class="ovr", average="weighted"))
    except Exception:
        auc = 0.0

    print("accuracy:", float(accuracy_score(y_te, y_pred)))
    print("precision:", float(precision))
    print("recall:", float(recall))
    print("f1:", float(f1))
    print("roc_auc:", auc)

    joblib.dump(clf, os.path.join(MODELS_DIR, "random_forest_model.joblib"))
    joblib.dump(scaler, os.path.join(MODELS_DIR, "random_forest_scaler.joblib"))
    with open(os.path.join(MODELS_DIR, "random_forest_metrics.json"), "w") as f:
        json.dump(
            {
                "feature_names": feature_names,
                "test_metrics": {
                    "accuracy": float(accuracy_score(y_te, y_pred)),
                    "precision": float(precision),
                    "recall": float(recall),
                    "f1": float(f1),
                    "roc_auc": auc,
                    "confusion_matrix": confusion_matrix(y_te, y_pred).tolist(),
                    "classification_report": classification_report(
                        y_te, y_pred, target_names=FAULT_CLASSES, zero_division=0
                    ),
                },
            },
            f,
            indent=2,
        )
    print("saved model, scaler, metrics to", MODELS_DIR)


if __name__ == "__main__":
    main()
