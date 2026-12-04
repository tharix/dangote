"""Electrical fault detection microservice for Dangote Electrical Academy.

Self-contained FastAPI service that diagnoses multi-sensor electrical machine
recordings using the trained Random Forest model from the fault-detection
training pipeline (ds-starter). Runs independently of the academy frontend.
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from scipy.fft import rfft, rfftfreq
from scipy import signal

app = FastAPI(title="Electrical Fault Diagnosis Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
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

SENSOR_CHANNELS = ["current", "voltage", "vibration", "temperature"]

_model: Any = None
_scaler: Any = None
_feature_names: List[str] = []


def _rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(x ** 2)))


def _time_domain_features(x: np.ndarray) -> Dict[str, float]:
    x = np.asarray(x, dtype=float)
    mean = float(np.mean(x))
    std = float(np.std(x))
    rms = _rms(x)
    abs_mean = float(np.mean(np.abs(x)))
    feats: Dict[str, float] = {
        "rms": rms,
        "mean": mean,
        "std": std,
        "var": float(std ** 2),
        "max": float(np.max(x)),
        "min": float(np.min(x)),
        "peak_to_peak": float(np.max(x) - np.min(x)),
        "crest_factor": float(np.max(np.abs(x)) / rms) if rms else 0.0,
        "impulse_factor": float(np.max(np.abs(x)) / abs_mean) if abs_mean else 0.0,
        "shape_factor": float(rms / abs_mean) if abs_mean else 0.0,
        "kurtosis": 0.0,
        "skewness": 0.0,
        "zcr": 0.0,
        "energy": float(np.sum(x ** 2)),
        "abs_mean": abs_mean,
    }
    n = x.size
    if n > 1 and std > 0:
        feats["kurtosis"] = float(np.mean(((x - mean) / std) ** 4) - 3.0)
        feats["skewness"] = float(np.mean(((x - mean) / std) ** 3))
    signs = np.sign(x)
    signs[signs == 0] = 1
    feats["zcr"] = float(np.sum(signs[:-1] != signs[1:]) / max(n - 1, 1))
    return feats


def _frequency_domain_features(x: np.ndarray, fs: float) -> Dict[str, float]:
    x = np.asarray(x, dtype=float)
    n = x.size
    freqs = rfftfreq(n, d=1.0 / fs)
    spectrum = np.abs(rfft(x))
    power = spectrum ** 2
    total_power = float(np.sum(power))
    spec_sum = float(np.sum(spectrum))
    centroid = float(np.sum(freqs * spectrum) / spec_sum) if spec_sum else 0.0
    bandwidth = 0.0
    if spec_sum:
        bandwidth = float(np.sqrt(np.sum(((freqs - centroid) ** 2) * spectrum) / spec_sum))
    rolloff = 0.0
    if total_power:
        cumulative = np.cumsum(power)
        idx = int(np.searchsorted(cumulative, 0.85 * total_power))
        rolloff = float(freqs[min(idx, len(freqs) - 1)])
    flux = float(np.sum(np.diff(spectrum) ** 2)) if n > 1 else 0.0
    dom_idx = int(np.argmax(spectrum)) if spectrum.size else 0
    band = lambda fl, fh: float(np.sum(power[(freqs >= fl) & (freqs < fh)]))
    return {
        "spectral_centroid": centroid,
        "spectral_bandwidth": bandwidth,
        "spectral_rolloff": rolloff,
        "spectral_flux": flux,
        "dominant_freq": float(freqs[dom_idx]),
        "peak_freq_mag": float(np.max(spectrum)) if spectrum.size else 0.0,
        "total_power": total_power,
        "band_power_low": band(0, 60),
        "band_power_mid": band(60, 500),
        "band_power_high": band(500, fs / 2),
    }


def _time_frequency_features(x: np.ndarray, fs: float) -> Dict[str, float]:
    x = np.asarray(x, dtype=float)
    nperseg = min(256, x.size)
    feats: Dict[str, float] = {}
    if nperseg >= 8:
        f, _t, Zxx = signal.stft(x, fs=fs, nperseg=nperseg, noverlap=nperseg // 2)
        magnitude = np.abs(Zxx)
        total_energy = float(np.sum(magnitude ** 2))
        feats["stft_energy"] = total_energy
        if total_energy > 0:
            for name, fl, fh in [("low", 0, 60), ("mid", 60, 500), ("high", 500, fs / 2)]:
                band_mask = (f >= fl) & (f < fh)
                feats[f"stft_band_{name}"] = float(np.sum(magnitude[band_mask] ** 2) / total_energy)
        mid_t = magnitude.shape[1] // 2
        first_half = float(np.sum(magnitude[:, :mid_t] ** 2))
        second_half = float(np.sum(magnitude[:, mid_t:] ** 2))
        feats["stft_temporal_concentration"] = float(first_half / max(first_half + second_half, 1e-12))
    return feats


def extract_features_from_signal(x: np.ndarray, fs: float) -> Dict[str, float]:
    feats: Dict[str, float] = {}
    feats.update(_time_domain_features(x))
    feats.update(_frequency_domain_features(x, fs))
    feats.update(_time_frequency_features(x, fs))
    return feats


FS_MAP = {"current": 10000.0, "voltage": 10000.0, "vibration": 20000.0, "temperature": 10.0}


def extract_features_from_sample(signals: Dict[str, np.ndarray]) -> Dict[str, float]:
    all_feats: Dict[str, float] = {}
    for ch in SENSOR_CHANNELS:
        x = np.asarray(signals.get(ch, []), dtype=float)
        fs = FS_MAP.get(ch, 10000.0)
        feats = extract_features_from_signal(x, fs) if x.size else {}
        for k, v in feats.items():
            all_feats[f"{ch}_{k}"] = v
    return all_feats


def load_artifacts() -> None:
    global _model, _scaler, _feature_names
    model_path = os.path.join(MODELS_DIR, "random_forest_model.joblib")
    scaler_path = os.path.join(MODELS_DIR, "random_forest_scaler.joblib")
    metrics_path = os.path.join(MODELS_DIR, "random_forest_metrics.json")
    if not os.path.exists(model_path):
        raise FileNotFoundError(f"Model not found: {model_path}")
    _model = joblib.load(model_path)
    if os.path.exists(scaler_path):
        _scaler = joblib.load(scaler_path)
    if os.path.exists(metrics_path):
        with open(metrics_path) as f:
            metrics = json.load(f)
        _feature_names = list(metrics.get("feature_names", []))


@app.on_event("startup")
def _startup() -> None:
    load_artifacts()


class SignalInput(BaseModel):
    current: Optional[List[float]] = None
    voltage: Optional[List[float]] = None
    vibration: Optional[List[float]] = None
    temperature: Optional[List[float]] = None
    metadata: Optional[Dict[str, Any]] = None


class DiagnosisResponse(BaseModel):
    fault_class: str
    fault_class_id: int
    confidence: float
    anomaly_score: float
    is_anomaly: bool
    class_probabilities: Dict[str, float]
    top_features: List[Any]
    metadata: Dict[str, Any]


@app.get("/health")
def health() -> Dict[str, Any]:
    return {"status": "ok", "model_loaded": _model is not None}


@app.get("/classes")
def classes() -> Dict[str, Any]:
    return {"classes": list(FAULT_CLASSES)}


@app.post("/diagnose", response_model=DiagnosisResponse)
def diagnose(input: SignalInput) -> DiagnosisResponse:
    if _model is None:
        raise HTTPException(status_code=503, detail="Model not loaded.")
    signals = {}
    for ch in SENSOR_CHANNELS:
        val = getattr(input, ch)
        if val is not None:
            signals[ch] = np.asarray(val, dtype=np.float32)
    if not signals:
        raise HTTPException(status_code=400, detail="At least one signal channel is required.")

    features = extract_features_from_sample(signals)
    if _feature_names:
        feature_vector = np.array([features.get(name, 0.0) for name in _feature_names], dtype=np.float32).reshape(1, -1)
    else:
        feature_vector = np.array(list(features.values()), dtype=np.float32).reshape(1, -1)

    if _scaler is not None:
        feature_vector = _scaler.transform(feature_vector).astype(np.float32)

    probs = _model.predict_proba(feature_vector)[0]
    pred_id = int(np.argmax(probs))
    confidence = float(probs[pred_id])
    class_probs = {FAULT_CLASSES[i]: float(p) for i, p in enumerate(probs) if i < len(FAULT_CLASSES)}

    anomaly_score = 0.0
    is_anomaly = False
    top_features = []
    if _feature_names:
        flat = feature_vector.flatten()
        idx = np.argsort(np.abs(flat))[-8:][::-1]
        top_features = [[_feature_names[i], float(flat[i])] for i in idx]

    return DiagnosisResponse(
        fault_class=FAULT_CLASSES[pred_id] if pred_id < len(FAULT_CLASSES) else f"unknown_{pred_id}",
        fault_class_id=pred_id,
        confidence=confidence,
        anomaly_score=anomaly_score,
        is_anomaly=is_anomaly,
        class_probabilities=class_probs,
        top_features=top_features,
        metadata=input.metadata or {},
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8001)
