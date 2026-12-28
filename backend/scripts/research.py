"""python -m scripts.research prices.csv  [test_days] [--monthly]

Columns: date,close[,high,low]. --monthly: contract settles on a monthly average."""
import json, sys
import pandas as pd
from forecaster import chaos
from forecaster.data import remove_rolls
from forecaster.backtest import walk_forward
from forecaster.model import HORIZONS, build

d = pd.read_csv(next(a for a in sys.argv[1:] if a != "--monthly")); d.columns = [c.lower() for c in d.columns]
d = d.rename(columns={"price": "close"}); d = d[d.close > 0].dropna().reset_index(drop=True)
for c in ("high", "low"):
    if c not in d: d[c] = d["close"]
monthly = "--monthly" in sys.argv
args = [a for a in sys.argv[1:] if a != "--monthly"]
d = d.set_index("date")
if monthly: d = remove_rolls(d)
for h in HORIZONS:
    ds = build(d, h, monthly); r = walk_forward(ds, max_test=int(args[1]) if len(args) > 1 else 1250)
    print("test starts", d.index[r["start_index"]], json.dumps(r, indent=1))
print(ds.signals.event.value_counts().to_dict())
print(json.dumps(chaos.chaos_test(ds.z[-2000:], *ds.embedding), indent=1))
