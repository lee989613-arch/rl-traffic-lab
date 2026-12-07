"""Configuration shared by the CLI and the local HTTP API."""
import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIRS = "NESW"
TURNS = "LSR"
MOVES = {d + t for d in DIRS for t in TURNS}
LABELS = dict(zip(DIRS, "北东南西"))


def conflict(a, b):
    """Conservative teaching matrix: same approach, or compatible opposing flows."""
    if a[0] == b[0]:
        return False
    opposite = (DIRS.index(a[0]) - DIRS.index(b[0])) % 4 == 2
    return not (opposite and (a[1] == "L") == (b[1] == "L"))


def preset(count=2):
    return json.loads((ROOT / "dist/presets.json").read_text(encoding="utf-8"))[count - 2]


def validate(c):
    def number(value, lo, hi, label, integer=False):
        if type(value) not in (int, float) or not math.isfinite(value) or not lo <= value <= hi:
            raise ValueError(f"{label}需在 {lo}–{hi} 内")
        if integer and int(value) != value:
            raise ValueError(f"{label}需为整数")

    phases = c["phases"]
    if not isinstance(phases, list) or not 2 <= len(phases) <= 6:
        raise ValueError("须配置 2–6 个相位")
    covered = set()
    for i, p in enumerate(phases, 1):
        if not isinstance(p["name"], str) or not p["name"].strip() or len(p["name"]) > 48:
            raise ValueError(f"相位 {i} 名称需为 1–48 字")
        number(p["min"], 1, 120, f"相位 {i} 最小绿灯", True)
        number(p["max"], p["min"], 180, f"相位 {i} 最大绿灯", True)
        number(p["fixed"], p["min"], p["max"], f"相位 {i} 固定绿灯", True)
        moves = p["moves"]
        if not moves or len(set(moves)) != len(moves) or not set(moves) <= MOVES:
            raise ValueError(f"相位 {i} 的放行流向无效")
        for j, a in enumerate(moves):
            for b in moves[j + 1:]:
                if conflict(a, b):
                    raise ValueError(f"相位 {i} 内 {a} 与 {b} 冲突")
        covered.update(moves)
    for d in DIRS:
        a = c["approaches"][d]
        for key, lo, hi, integer in [("lanes", 1, 4, True), ("length", 40, 250, True),
                                      ("rate", 0, 3600, False), ("speed", 10, 65, False)]:
            number(a[key], lo, hi, f"{LABELS[d]}进口 {key}", integer)
        turns = a["turns"]
        for turn in TURNS:
            number(turns[turn], 0, 100, f"{LABELS[d]}进口 {turn} 比例")
            if turns[turn] > 0 and a["rate"] > 0 and d + turn not in covered:
                raise ValueError(f"未覆盖交通需求 {d + turn}")
        if not math.isclose(sum(turns[t] for t in TURNS), 100, abs_tol=1e-6):
            raise ValueError(f"{LABELS[d]}进口转向比例总和须为 100%")
    for key, lo, hi in [("yellow", 1, 12), ("allRed", 1, 12), ("duration", 30, 1200),
                        ("warmup", 0, c["duration"] - 1), ("seed", 0, 2**31 - 1)]:
        number(c[key], lo, hi, key, True)
    if c.get("dt", 1) not in (0.5, 1):
        raise ValueError("步长须为 0.5 或 1 秒")
    for key in ("queue", "wait", "stop", "flow", "switch"):
        number(c["weights"][key], 0, 20, key)
    for key, lo, hi, integer in [("episodes", 1, 500, True), ("alpha", 0.001, 1, False),
                                  ("gamma", 0, 1, False), ("epsilon", 0, 1, False),
                                  ("decay", 0.5, 1, False), ("trainSeed", 0, 2**31 - 1, True)]:
        number(c["train"][key], lo, hi, key, integer)
    t = c["train"]
    if t["trainSeed"] <= c["seed"] < t["trainSeed"] + t["episodes"]:
        raise ValueError("测试种子不能落在训练种子区间内")
    return c


def fingerprint(c):
    """Identify the environment and reward contract used by a saved model."""
    env = {k: c[k] for k in ("approaches", "phases", "yellow", "allRed", "duration", "warmup", "weights")}
    env["dt"] = c.get("dt", 1)
    payload = json.dumps(env, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(("traffic-lab-v1:" + payload).encode()).hexdigest()

