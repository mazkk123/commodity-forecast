"""The Julia set as a forecaster: z -> z*z + c with c fixed for the market.

The Mandelbrot match looks for a new c in one window of prices. Here c is the one whose
Julia set fitted many past windows best, and a match only looks for the starting point
inside that set whose path best fits recent prices. Both are found anew at each
retraining, from prices known that day. Shown and scored, never used.
"""
from __future__ import annotations

from functools import lru_cache

import numpy as np

from .mandelbrot import FIT

SEEDS, KEEP, ROUNDS, NEAR = 700, 4, 7, 40
CHOOSE, MEMORY = 60, 10**6  # past windows used to choose c, and how many days back they go
# c lies just inside the Mandelbrot set's edge: paths circle once every `period` days and fade slowly
TURNS = [(size, period) for size in (0.95, 0.98, 0.995) for period in (15, 20, 27, 36, 48, 64, 90, 120)]


def c_of(size: float, period: float) -> complex:
    turn = size * np.exp(2j * np.pi / period)
    return complex(turn / 2 - turn**2 / 4)


def orbits(z: np.ndarray, c: complex, n: int) -> tuple[np.ndarray, np.ndarray]:
    """Paths of n steps, and which of them stay inside the set."""
    path, inside = np.empty((*z.shape, n), complex), np.ones(z.shape, bool)
    for i in range(n):
        path[..., i] = z
        inside &= np.abs(z) <= 2
        z = np.where(inside, z * z + c, 0)
    return path, inside


def basis(path: np.ndarray) -> np.ndarray:
    days = np.broadcast_to(np.arange(path.shape[-1]) / (FIT - 1), path.shape)
    return np.stack([path.real, path.imag, np.ones(path.shape), days], -1)


def scaled(x: np.ndarray) -> tuple[np.ndarray, float, float]:
    mean, sd = float(x.mean()), float(x.std() + 1e-12)
    return (x - mean) / sd, mean, sd


def leftover(b: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Best size, level and slope for each path, and the squared misfit."""
    bt = np.swapaxes(b, -1, -2)
    w = np.linalg.solve(bt @ b + 1e-6 * np.eye(4), (bt @ y)[..., None])
    return (((b @ w)[..., 0] - y) ** 2).sum(-1), w[..., 0]


class Julia:
    """One market's c, with a set of starting points spread over its Julia set."""

    def __init__(self, c: complex, longest: int, seeds: int = SEEDS):
        self.c, self.longest = c, longest
        u = np.random.default_rng(0).uniform(-1.6, 1.6, (seeds * 8, 2))
        z = u[:, 0] + 1j * u[:, 1]
        path, inside = orbits(z, c, FIT + longest)
        self.z = z[inside][:seeds]
        b = basis(path[inside][:seeds, :FIT])
        bt = np.swapaxes(b, 1, 2)
        root = np.linalg.cholesky(np.linalg.inv(bt @ b + 1e-6 * np.eye(4)))
        self.q = np.swapaxes(b @ root, 1, 2).reshape(-1, FIT)     # one product then scores every start

    def misfit(self, y: np.ndarray) -> np.ndarray:
        """y: scaled windows as columns -> squared misfit, starts x windows."""
        return (y * y).sum(0) - ((self.q @ y).reshape(len(self.z), 4, -1) ** 2).sum(1)

    def match(self, x: np.ndarray, ahead: int) -> tuple[np.ndarray, complex]:
        """x: the last FIT log prices. Returns the curve (FIT + ahead log prices) and the start."""
        y, mean, sd = scaled(x)
        z = self.z[np.argsort(self.misfit(y[:, None])[:, 0])[:KEEP]]
        rng, reach = np.random.default_rng(1), 0.05
        for _ in range(ROUNDS):       # look ever closer around the best starts
            step = rng.normal(size=(len(z), NEAR, 2)) * reach
            near = np.concatenate([z[:, None], z[:, None] + step[..., 0] + 1j * step[..., 1]], 1)
            path, inside = orbits(near, self.c, FIT + self.longest)
            err = np.where(inside, leftover(basis(path[..., :FIT]), y)[0], np.inf)
            z = near[np.arange(len(z)), err.argmin(1)]
            reach /= 2.5
        best = z[err.min(1).argmin()]
        b = basis(orbits(np.array([best]), self.c, FIT + self.longest)[0])
        w = leftover(b[:, :FIT], y)[1]
        return (b[0, : FIT + ahead] @ w[0]) * sd + mean, complex(best)


@lru_cache(maxsize=None)
def made(turn: tuple[float, float], longest: int, seeds: int = SEEDS) -> Julia:
    return Julia(c_of(*turn), longest, seeds)       # the same for every market and day


def choose(x: np.ndarray, day: int, longest: int) -> Julia:
    """The c whose Julia set fits prices up to `day` best on average."""
    ends = np.unique(np.linspace(max(FIT - 1, day - MEMORY), day, CHOOSE).astype(int))
    y = np.column_stack([scaled(x[t - FIT + 1: t + 1])[0] for t in ends])
    best = min(TURNS, key=lambda k: float(made(k, longest, 200).misfit(y).min(0).mean()))
    return made(best, longest)
