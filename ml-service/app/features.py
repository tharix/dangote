"""Shared sensor feature extraction for training and inference."""

from typing import Dict

import numpy as np
from scipy.fft import rfft, rfftfreq
from scipy import signal

SENSOR_CHANNELS = ["current", "voltage", "vibration", "temperature"]
SAMPLING_RATES = {
    "current": 10000.0,
    "voltage": 10000.0,
    "vibration": 20000.0,
    "temperature": 10.0,
}


def _time_domain_features(x: np.ndarray) -> Dict[str, float]:
    x = np.asarray(x, dtype=float)
    mean = float(np.mean(x))
    std = float(np.std(x))
    sq = x ** 2
    abs_x = np.abs(x)
    abs_mean = float(np.mean(abs_x))
    max_x = float(np.max(x))
    min_x = float(np.min(x))
    max_abs = float(np.max(abs_x))
    rms = float(np.sqrt(np.mean(sq)))
    feats: Dict[str, float] = {
        "rms": rms,
        "mean": mean,
        "std": std,
        "var": float(std ** 2),
        "max": max_x,
        "min": min_x,
        "peak_to_peak": float(max_x - min_x),
        "crest_factor": float(max_abs / rms) if rms else 0.0,
        "impulse_factor": float(max_abs / abs_mean) if abs_mean else 0.0,
        "shape_factor": float(rms / abs_mean) if abs_mean else 0.0,
        "kurtosis": 0.0,
        "skewness": 0.0,
        "zcr": 0.0,
        "energy": float(np.sum(sq)),
        "abs_mean": abs_mean,
    }
    n = x.size
    if n > 1 and std > 0:
        z = (x - mean) / std
        feats["kurtosis"] = float(np.mean(z ** 4) - 3.0)
        feats["skewness"] = float(np.mean(z ** 3))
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


def extract_features_from_sample(signals: Dict[str, np.ndarray]) -> Dict[str, float]:
    all_feats: Dict[str, float] = {}
    for channel in SENSOR_CHANNELS:
        values = np.asarray(signals.get(channel, []), dtype=float)
        if values.size:
            features = extract_features_from_signal(values, SAMPLING_RATES[channel])
            all_feats.update({f"{channel}_{name}": value for name, value in features.items()})
    return all_feats
