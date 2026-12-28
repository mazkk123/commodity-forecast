"""Chaos-theory tools: Takens embedding, analogue forecasting, Lyapunov exponent
and a surrogate-data test that asks whether the structure is real.
"""
from __future__ import annotations

import numpy as np
from scipy.spatial import cKDTree


def embed(z: np.ndarray, m: int, tau: int) -> np.ndarray:
    """Takens delay vectors. Row i describes time i + (m-1)*tau, newest first."""
    z = np.asarray(z, float)
    span = (m - 1) * tau
    return np.column_stack([z[span - j * tau: len(z) - j * tau] for j in range(m)])


def analog_features(z: np.ndarray, h: int, m: int, tau: int, k: int = 25,
                    library: int = 2500, min_library: int = 400):
    """Causal nearest-neighbour ("method of analogues") forecast at every t.

    For each t, find the k past states most like today's, among states whose
    h-step future was already known at t. Returns:
      forecast   weighted mean of what followed (sum of z over h steps)
      divergence local Lyapunov-style rate: how fast those twins separated
    """
    z = np.asarray(z, float)
    n, span = len(z), (m - 1) * tau
    e = np.full((n, m), np.nan)
    e[span:] = embed(z, m, tau)
    c = np.concatenate([[0.0], np.cumsum(z)])
    future = np.full(n, np.nan)
    future[: n - h] = c[h + 1:] - c[1: n - h + 1]  # z[t+1] + ... + z[t+h]

    forecast, divergence = np.full(n, np.nan), np.full(n, np.nan)
    for t in range(span + min_library + h, n):
        lo = max(span, t - h - library)
        lib = e[lo: t - h + 1]  # last usable state is t-h
        d2 = ((lib - e[t]) ** 2).sum(1)
        idx = np.argpartition(d2, k)[:k]
        d = np.sqrt(d2[idx])
        f = future[lo + idx]
        w = np.exp(-d / max(d.mean(), 1e-12))
        forecast[t] = (w * f).sum() / w.sum()
        divergence[t] = np.log((f.std() + 1e-9) / (d.mean() + 1e-9)) / h
    return forecast, divergence


def simplex_skill(z: np.ndarray, m: int, tau: int, h: int = 1) -> float:
    """Correlation between analogue forecasts and outcomes on the later half."""
    z = np.asarray(z, float)
    span = (m - 1) * tau
    e = embed(z, m, tau)[:-h]
    y = z[span + h:]
    cut = len(e) // 2
    d, i = cKDTree(e[: cut - h]).query(e[cut:], k=m + 1)
    w = np.exp(-d / np.maximum(d[:, :1], 1e-9))
    p = (w * y[i]).sum(1) / w.sum(1)
    if p.std() < 1e-12:
        return 0.0
    return float(np.corrcoef(p, y[cut:])[0, 1])


def select_embedding(z: np.ndarray, ms=(2, 3, 4, 5, 6), taus=(1, 2, 3)):
    """Choose (m, tau) by forecasting skill. Pass only pre-test data."""
    return max(((m, t) for m in ms for t in taus), key=lambda p: simplex_skill(z, *p))


def lyapunov(z: np.ndarray, m: int, tau: int, steps: int = 5, theiler: int = 10) -> float:
    """Largest Lyapunov exponent per step (Rosenstein et al. 1993).

    WARNING: pure noise also gives a positive value, so never read this on its
    own as proof of chaos. Use chaos_test().
    """
    e = embed(z, m, tau)
    n = len(e) - steps
    d, i = cKDTree(e[:n]).query(e[:n], k=min(2 * theiler + 3, n))
    apart = np.abs(i - np.arange(n)[:, None]) > theiler
    has = apart.any(1)
    a = np.arange(n)[has]
    b = i[a, apart[has].argmax(1)]
    curve = []
    for s in range(steps + 1):
        gap = np.linalg.norm(e[a + s] - e[b + s], axis=1)
        curve.append(np.log(gap[gap > 0]).mean())
    return float(np.polyfit(np.arange(steps + 1), curve, 1)[0])


def surrogate(z: np.ndarray, rng, iterations: int = 50) -> np.ndarray:
    """IAAFT surrogate: same distribution and spectrum, no nonlinear dynamics."""
    z = np.asarray(z, float)
    amp, ordered = np.abs(np.fft.rfft(z)), np.sort(z)
    s = rng.permutation(z)
    for _ in range(iterations):
        phase = np.angle(np.fft.rfft(s))
        s = np.fft.irfft(amp * np.exp(1j * phase), len(z))
        s = ordered[np.argsort(np.argsort(s))]
    return s


def chaos_test(z: np.ndarray, m: int, tau: int, n_surrogates: int = 99, seed: int = 0) -> dict:
    """Is the series more predictable by its own attractor than linear noise is?

    If not, any "Lyapunov horizon" is an artefact, so horizon is None.
    """
    rng = np.random.default_rng(seed)
    skill = simplex_skill(z, m, tau)
    null = np.array([simplex_skill(surrogate(z, rng), m, tau) for _ in range(n_surrogates)])
    p = float((1 + (null >= skill).sum()) / (n_surrogates + 1))
    lam = lyapunov(z, m, tau)
    found = p < 0.05 and lam > 0
    return {"m": m, "tau": tau, "lyapunov": lam, "skill": skill,
            "surrogate_skill": float(null.mean()), "p_value": p, "nonlinear_structure": found,
            "horizon_days": 1 / lam if found else None}
