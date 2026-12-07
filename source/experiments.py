"""Unrendered training, independent paired evaluation, and file export."""
from collections import Counter
import csv
import json
import random

from .config import fingerprint, validate
from .simulator import TrafficEnv, fixed_action

MODEL_VERSION = "traffic-q-v1"
REPLAY_VERSION = "rl-traffic-lab/v1"


def train(config):
    env = TrafficEnv(config)
    cfg = config["train"]
    rng = random.Random(int(cfg["trainSeed"]))
    table, rewards = {}, []
    epsilon = cfg["epsilon"]
    actions = len(config["phases"]) + 1
    for i in range(int(cfg["episodes"])):
        state = env.reset(int(cfg["trainSeed"]) + i)
        done = False
        while not done:
            legal = env.actions()
            row = table.setdefault(state, [0.0] * actions)
            action = rng.choice(legal) if rng.random() < epsilon else max(legal, key=row.__getitem__)
            next_state, reward, done, _ = env.step(action)
            best = 0.0 if done else max(
                table.setdefault(next_state, [0.0] * actions)[a] for a in env.actions()
            )
            row[action] += cfg["alpha"] * (reward + cfg["gamma"] * best - row[action])
            state = next_state
        rewards.append(round(env.reward, 6))
        epsilon *= cfg["decay"]
    return {"version": MODEL_VERSION, "fingerprint": fingerprint(config), "rewards": rewards,
            "training": dict(cfg), "rows": [[list(s), q] for s, q in table.items()]}


def greedy_policy(config, model):
    if model["version"] != MODEL_VERSION or model["fingerprint"] != fingerprint(config):
        raise ValueError("模型与当前相位、环境或奖励设置不兼容，请重新训练")
    training = model["training"]
    if training["trainSeed"] <= config["seed"] < training["trainSeed"] + training["episodes"]:
        raise ValueError("测试种子曾用于该模型训练")
    table = {tuple(state): q for state, q in model["rows"]}
    empty = [0.0] * (len(config["phases"]) + 1)

    def policy(env):
        row = table.get(env.state(), empty)
        return max(env.actions(), key=row.__getitem__)

    return policy


def evaluate(config, policy):
    env = TrafficEnv(config)
    env.reset(int(config["seed"]))
    frames = [env.frame()]
    actions = Counter()
    while env.time < env.horizon:
        action = policy(env)
        actions[str(action)] += 1
        _, _, _, frame = env.step(action, snapshot=True)
        frames.append(frame)
    return {"frames": frames, "metrics": env.metrics(), "actions": dict(actions)}


def bundle(config, model=None, fixed_only=False):
    validate(config)
    if not fixed_only and model is None:
        model = train(config)
    runs = {"fixed": evaluate(config, fixed_action)}
    if not fixed_only:
        runs["q"] = evaluate(config, greedy_policy(config, model))
    return {"schema": REPLAY_VERSION, "engine": MODEL_VERSION, "config": config,
            "fingerprint": fingerprint(config), "training": None if fixed_only else {
                "rewards": model["rewards"], "states": len(model["rows"]), "parameters": model["training"]
            }, "runs": runs}


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def write_csv(path, replay):
    keys = list(next(iter(replay["runs"].values()))["metrics"])
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["method", "test_seed", *keys])
        for name, run in replay["runs"].items():
            writer.writerow([name, replay["config"]["seed"], *[run["metrics"][k] for k in keys]])


def plot(path, replay):
    import matplotlib
    matplotlib.use("Agg")
    from matplotlib import pyplot as plt

    fig, axes = plt.subplots(3, 1, figsize=(9, 9), layout="constrained")
    training = replay["training"]
    if training:
        rewards = training["rewards"]
        axes[0].plot(range(1, len(rewards) + 1), rewards, color="#14745c")
    axes[0].set(xlabel="Episode", ylabel="Training reward")
    for label, run in replay["runs"].items():
        times = [f["t"] for f in run["frames"]]
        axes[1].plot(times, [sum(f["queue"].values()) for f in run["frames"]], label=label)
        c = replay["config"]
        axes[2].plot(times, [f["totals"]["wait"] for f in run["frames"]], label=label)
    axes[1].set(xlabel="Time (s)", ylabel="Queued vehicles")
    axes[2].set(xlabel="Time (s)", ylabel="Cumulative stopped time (veh·s)")
    for ax in axes[1:]:
        ax.legend()
        ax.axvline(c["warmup"], color="#82948a", linestyle="--")
    fig.savefig(path, dpi=150)
    plt.close(fig)

