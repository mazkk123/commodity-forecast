"""Price forecasts from the One-Way Formula, chaos features and machine learning."""
import os

# The training sets are small: one thread is as fast as many, and jobs running side
# by side do not stall each other. Must be set before scikit-learn is imported.
os.environ.setdefault("OMP_NUM_THREADS", "1")
