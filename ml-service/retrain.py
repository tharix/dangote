"""Retrain a self-contained Random Forest fault classifier for the ml-service.

Generates the same synthetic fault dataset and saves a plain
sklearn RandomForestClassifier (no ds_starter dependency) plus its scaler
and feature names, so ml-service can run standalone.
"""

from __future__ import annotations

import argparse
import json
import os
from typing import Dict, List, Tuple

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import GroupShuffleSplit, train_test_split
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


def load_field_dataset(path):
    with open(path, "r", encoding="utf-8") as fh:
        payload = json.load(fh)
    if not isinstance(payload, dict) or not isinstance(payload.get("recordings"), list) or not payload["recordings"]:
        raise ValueError("Field data must be a JSON object with a non-empty 'recordings' list.")
    feature_rows = []
    labels = []
    groups = []
    windows_per_channel = {channel: int(SEGMENT_DURATION * SAMPLING_RATES[channel]) for channel in SENSOR_CHANNELS}
    for index, recording in enumerate(payload["recordings"]):
        where = f"recordings[{index}]"
        if not isinstance(recording, dict):
            raise ValueError(f"{where} must be an object.")
        machine_id = recording.get("machine_id")
        run_id = recording.get("run_id")
        if not isinstance(machine_id, str) or not machine_id.strip() or not isinstance(run_id, str) or not run_id.strip():
            raise ValueError(f"{where} needs non-empty machine_id and run_id strings (used to keep acquisition runs in one split).")
        label = recording.get("label")
        if label not in FAULT_CLASSES:
            raise ValueError(f"{where} label {label!r} is not one of the supported classes: {', '.join(FAULT_CLASSES)}.")
        rates = recording.get("sampling_rates") or {}
        for channel in SENSOR_CHANNELS:
            try:
                rate_ok = float(rates.get(channel)) == SAMPLING_RATES[channel]
            except (TypeError, ValueError):
                rate_ok = False
            if not rate_ok:
                raise ValueError(
                    f"{where} sampling_rates.{channel} must equal the service rate {SAMPLING_RATES[channel]:g} Hz; "
                    "resample the recording before training (inference uses the declared rates)."
                )
        channels = recording.get("channels") or {}
        arrays = {}
        for channel in SENSOR_CHANNELS:
            values = channels.get(channel)
            if not isinstance(values, list) or not values:
                raise ValueError(f"{where} channels.{channel} must be a non-empty list of numbers.")
            array = np.asarray(values, dtype=float)
            if array.ndim != 1 or not np.isfinite(array).all():
                raise ValueError(f"{where} channels.{channel} must be finite one-dimensional numbers.")
            if array.size < windows_per_channel[channel]:
                raise ValueError(
                    f"{where} channels.{channel} has {array.size} samples; at least one "
                    f"{SEGMENT_DURATION:g}s window ({windows_per_channel[channel]} samples) is required."
                )
            arrays[channel] = array
        n_windows = min(arrays[channel].size // windows_per_channel[channel] for channel in SENSOR_CHANNELS)
        group = f"{machine_id.strip()}::{run_id.strip()}"
        for window_index in range(n_windows):
            window = {
                channel: arrays[channel][window_index * windows_per_channel[channel]:(window_index + 1) * windows_per_channel[channel]]
                for channel in SENSOR_CHANNELS
            }
            feature_rows.append(extract_features_from_sample(window))
            labels.append(FAULT_CLASSES.index(label))
            groups.append(group)
    if len(set(labels)) < 2:
        raise ValueError("Field data must contain at least two fault classes.")
    if len(set(groups)) < 2:
        raise ValueError("Field data must contain at least two machine/run groups so a group-wise holdout is possible.")
    meta = {
        "recordings": len(payload["recordings"]),
        "windows": len(feature_rows),
        "groups": len(set(groups)),
        "classes": sorted(set(labels)),
    }
    return feature_rows, np.array(labels, dtype=np.int64), np.array(groups), meta


def build_template_payload():
    def channel_values(channel):
        rate = SAMPLING_RATES[channel]
        count = int(SEGMENT_DURATION * rate)
        t = np.linspace(0, SEGMENT_DURATION, count, endpoint=False)
        if channel == "current":
            values = 10 + 2 * np.sin(2 * np.pi * 50 * t)
        elif channel == "voltage":
            values = 230 + 5 * np.sin(2 * np.pi * 50 * t)
        elif channel == "vibration":
            values = 0.5 * np.sin(2 * np.pi * 25 * t)
        else:
            values = np.full(count, 40.0)
        return [round(float(value), 4) for value in values]

    def recording(machine_id, run_id, label):
        return {
            "machine_id": machine_id,
            "run_id": run_id,
            "label": label,
            "sampling_rates": {channel: SAMPLING_RATES[channel] for channel in SENSOR_CHANNELS},
            "channels": {channel: channel_values(channel) for channel in SENSOR_CHANNELS},
        }

    return {
        "recordings": [
            recording("motor-01", "run-001", "normal"),
            recording("motor-01", "run-002", "bearing_fault"),
            recording("motor-02", "run-001", "normal"),
            recording("motor-02", "run-002", "bearing_fault"),
            recording("motor-01", "run-003", "normal"),
            recording("motor-02", "run-003", "bearing_fault"),
        ]
    }


def summarize_field_dataset(path):
    _records, y, groups, meta = load_field_dataset(path)
    train_idx, test_idx = group_train_test_split(np.zeros((len(y), 1)), y, groups, seed=RANDOM_SEED)
    return {
        "recordings": meta["recordings"],
        "windows": meta["windows"],
        "groups": meta["groups"],
        "classes": [FAULT_CLASSES[index] for index in meta["classes"]],
        "train_windows": len(train_idx),
        "test_windows": len(test_idx),
    }


def group_train_test_split(X, y, groups, seed=RANDOM_SEED, test_size=0.2):
    splitter = GroupShuffleSplit(n_splits=1, test_size=test_size, random_state=seed)
    train_idx, test_idx = next(splitter.split(X, y, groups))
    if not len(train_idx) or not len(test_idx):
        raise ValueError("Group-wise split produced an empty train or test set; supply more machine/run groups.")
    if set(groups[train_idx]) & set(groups[test_idx]):
        raise ValueError("Group-wise split leaked a machine/run group across train and test.")
    if len(np.unique(y[train_idx])) < 2 or len(np.unique(y[test_idx])) < 2:
        raise ValueError("Group-wise holdout must contain at least two classes on both sides; supply more groups per class.")
    return train_idx, test_idx


def generate_field_data_payload(seed: int = RANDOM_SEED, n_recordings_per_class: int = 4):
    """Use the synthetic Generator to produce a valid recordings.json payload.

    This lets the ml-service retrain on labelled data without requiring
    real field recordings — the Generator acts as the AI data source.
    """
    gen = Generator(seed=seed)
    rates = {channel: SAMPLING_RATES[channel] for channel in SENSOR_CHANNELS}
    windows = {channel: int(SEGMENT_DURATION * SAMPLING_RATES[channel]) for channel in SENSOR_CHANNELS}
    recordings = []
    machine_count = max(2, (n_recordings_per_class + 1) // 2)
    for label in FAULT_CLASSES:
        for i in range(n_recordings_per_class):
            machine_id = f"synth-motor-{i % machine_count + 1:02d}"
            run_id = f"run-{i // machine_count + 1:03d}"
            signals, _ = gen.generate_sample(label)
            channels = {}
            for channel in SENSOR_CHANNELS:
                arr = np.asarray(signals[channel], dtype=float)
                # Ensure at least one full window of samples
                needed = windows[channel]
                if arr.size < needed:
                    arr = np.tile(arr, (needed // arr.size) + 1)[:needed]
                channels[channel] = [round(float(v), 4) for v in arr[:needed]]
            recordings.append({
                "machine_id": machine_id,
                "run_id": run_id,
                "label": label,
                "sampling_rates": {k: float(v) for k, v in rates.items()},
                "channels": channels,
            })
    return {"recordings": recordings}


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(description="Retrain the fault diagnosis model.")
    parser.add_argument("--data", help="Path to labelled field recordings JSON. Omit to retrain on synthetic data.")
    parser.add_argument("--check-data", help="Validate a labelled field dataset and print a JSON summary without training.")
    parser.add_argument("--make-template", metavar="PATH", help="Write a minimal valid recordings.json template with placeholder sine-wave channels to PATH.")
    parser.add_argument("--generate-data", metavar="PATH", help="Generate a synthetic labelled recordings.json (AI data source) at PATH, then validate it.")
    parser.add_argument("--seed", type=int, default=RANDOM_SEED)
    args = parser.parse_args(argv)
    if args.make_template:
        with open(args.make_template, "w", encoding="utf-8") as fh:
            json.dump(build_template_payload(), fh)
        print(f"Wrote template to {args.make_template}. Replace every channel array with real recordings, then run --check-data {args.make_template}.")
        return
    if args.generate_data:
        payload = generate_field_data_payload(seed=args.seed)
        with open(args.generate_data, "w", encoding="utf-8") as fh:
            json.dump(payload, fh)
        try:
            summary = summarize_field_dataset(args.generate_data)
        except (OSError, ValueError, json.JSONDecodeError) as error:
            raise SystemExit(f"error: generated data failed validation: {error}") from error
        print(f"Generated synthetic labelled dataset at {args.generate_data}.")
        print(json.dumps(summary, indent=2))
        return
    if args.check_data:
        try:
            summary = summarize_field_dataset(args.check_data)
        except (OSError, ValueError, json.JSONDecodeError) as error:
            raise SystemExit(f"error: {error}") from error
        print(json.dumps(summary, indent=2))
        return
    os.makedirs(MODELS_DIR, exist_ok=True)
    if args.data:
        try:
            records, y, groups, meta = load_field_dataset(args.data)
        except (OSError, ValueError, json.JSONDecodeError) as error:
            raise SystemExit(f"error: {error}") from error
        import pandas as pd

        X_feat = pd.DataFrame(records)
        feature_names = list(X_feat.columns)
        X_vals = X_feat.values.astype(np.float32)
        try:
            train_idx, test_idx = group_train_test_split(X_vals, y, groups, seed=args.seed)
        except ValueError as error:
            raise SystemExit(f"error: {error}") from error
        X_tr, X_te = X_vals[train_idx], X_vals[test_idx]
        y_tr, y_te = y[train_idx], y[test_idx]
        extra_metrics = {
            "training_data_source": "field",
            "split_method": "group-shuffle by machine/run",
            "field_recordings": meta["recordings"],
            "field_windows": meta["windows"],
            "field_groups": meta["groups"],
        }
    else:
        gen = Generator(seed=args.seed)
        records, y, _labels = gen.generate_dataset(n_samples_per_class=400)

        import pandas as pd

        X_feat = pd.DataFrame(records)
        feature_names = list(X_feat.columns)
        X_vals = X_feat.values.astype(np.float32)
        X_tr, X_te, y_tr, y_te = train_test_split(
            X_vals, y, test_size=0.2, random_state=args.seed, stratify=y
        )
        extra_metrics = {
            "training_data_source": "synthetic",
            "split_method": "stratified random (synthetic windows)",
        }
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
        random_state=args.seed,
    )
    clf.fit(X_tr, y_tr)
    y_pred = clf.predict(X_te)
    y_prob = clf.predict_proba(X_te)

    from sklearn.metrics import accuracy_score, classification_report, confusion_matrix, roc_auc_score
    from sklearn.metrics import precision_recall_fscore_support

    precision, recall, f1, _ = precision_recall_fscore_support(y_te, y_pred, average="weighted", zero_division=0)
    try:
        present = sorted(np.unique(y_te).tolist())
        if set(present) == set(int(c) for c in clf.classes_):
            auc = float(roc_auc_score(y_te, y_prob, multi_class="ovr", average="weighted"))
        else:
            cols = [list(clf.classes_).index(c) for c in present]
            auc = float(roc_auc_score(y_te, y_prob[:, cols], multi_class="ovr", average="weighted", labels=present))
    except Exception:
        auc = 0.0

    print("accuracy:", float(accuracy_score(y_te, y_pred)))
    print("precision:", float(precision))
    print("recall:", float(recall))
    print("f1:", float(f1))
    print("roc_auc:", auc)

    present = sorted(np.unique(y_te).tolist())
    report_text = classification_report(
        y_te, y_pred, labels=present,
        target_names=[FAULT_CLASSES[i] for i in present], zero_division=0,
    )

    joblib.dump(clf, os.path.join(MODELS_DIR, "random_forest_model.joblib"))
    joblib.dump(scaler, os.path.join(MODELS_DIR, "random_forest_scaler.joblib"))
    with open(os.path.join(MODELS_DIR, "random_forest_metrics.json"), "w") as f:
        json.dump(
            {
                "feature_names": feature_names,
                **extra_metrics,
                "test_metrics": {
                    "accuracy": float(accuracy_score(y_te, y_pred)),
                    "precision": float(precision),
                    "recall": float(recall),
                    "f1": float(f1),
                    "roc_auc": auc,
                    "confusion_matrix": confusion_matrix(y_te, y_pred).tolist(),
                    "classification_report": report_text,
                },
            },
            f,
            indent=2,
        )
    print("saved model, scaler, metrics to", MODELS_DIR)


if __name__ == "__main__":
    main()
