"""Optional CPU PyTorch DQN using the same signal safety and test harness."""
import argparse
from collections import deque
import json
from pathlib import Path
import random

from .config import fingerprint, preset
from .experiments import bundle, evaluate, plot, write_csv, write_json
from .simulator import TrafficEnv

VERSION = "traffic-dqn-v1"


def features(state, count):
    phase, stage, target, age, *queues = state
    return ([float(i == phase) for i in range(count)]
            + [float(i == target) for i in range(count)]
            + [float(s == stage) for s in ("green", "yellow", "all_red")]
            + [age / 3] + [q / 3 for q in queues])


def network(torch, count):
    nn = torch.nn
    return nn.Sequential(nn.Linear(3 * count + 4, 64), nn.ReLU(),
                         nn.Linear(64, 64), nn.ReLU(), nn.Linear(64, count + 1))


def dqn_train(torch, config):
    env = TrafficEnv(config)
    params = config["train"]
    start = int(params["trainSeed"])
    rng = random.Random(start)
    torch.manual_seed(start)
    torch.set_num_threads(1)
    count = len(env.phases)
    online, target = network(torch, count), network(torch, count)
    target.load_state_dict(online.state_dict())
    target.eval()
    optimizer = torch.optim.Adam(online.parameters(), lr=params["dqnLr"])
    memory = deque(maxlen=20_000)
    rewards = []
    epsilon = params["epsilon"]
    updates = 0
    batch_size = 64

    def tensor(items, dtype=None):
        return torch.tensor(items, dtype=dtype)

    for ep in range(int(params["episodes"])):
        state = features(env.reset(start + ep), count)
        done = False
        while not done:
            legal = env.actions()
            if rng.random() < epsilon:
                action = rng.choice(legal)
            else:
                with torch.no_grad():
                    row = online(tensor(state))
                action = max(legal, key=lambda a: float(row[a]))
            nxt, reward, done, _ = env.step(action)
            next_obs = features(nxt, count)
            mask = [a in env.actions() for a in range(count + 1)]
            memory.append((state, action, reward, next_obs, done, mask))
            state = next_obs
            if len(memory) < batch_size:
                continue
            s, a, r, sp, finished, masks = zip(*rng.sample(memory, batch_size))
            predicted = online(tensor(s)).gather(1, tensor(a).unsqueeze(1)).squeeze(1)
            with torch.no_grad():
                best = target(tensor(sp)).masked_fill(~tensor(masks, torch.bool), -torch.inf).max(1).values
                y = tensor(r) + params["gamma"] * (~tensor(finished, torch.bool)).float() * best
            loss = torch.nn.functional.smooth_l1_loss(predicted, y)
            optimizer.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(online.parameters(), 10)
            optimizer.step()
            updates += 1
            if updates % 150 == 0:
                target.load_state_dict(online.state_dict())
        rewards.append(round(env.reward, 6))
        epsilon *= params["decay"]
    return {"version": VERSION, "fingerprint": fingerprint(config), "parameters": dict(params),
            "weights": online.state_dict(), "rewards": rewards, "updates": updates}


def evaluate_dqn(torch, config, model):
    params = model["parameters"]
    if model["version"] != VERSION or model["fingerprint"] != fingerprint(config):
        raise ValueError("DQN model is incompatible with this environment")
    if params["trainSeed"] <= config["seed"] < params["trainSeed"] + params["episodes"]:
        raise ValueError("DQN test seed overlaps with training")
    count = len(config["phases"])
    net = network(torch, count)
    net.load_state_dict(model["weights"])
    net.eval()

    def policy(env):
        with torch.no_grad():
            row = net(torch.tensor(features(env.state(), count)))
        return max(env.actions(), key=lambda a: float(row[a]))

    return evaluate(config, policy)


def main():
    p = argparse.ArgumentParser(description="Optional PyTorch DQN")
    p.add_argument("--preset", type=int, choices=range(2, 7), default=2)
    p.add_argument("--config", type=Path)
    p.add_argument("--episodes", type=int, default=60)
    p.add_argument("--lr", type=float, default=.001)
    p.add_argument("--model", type=Path, help="Load a local DQN checkpoint for evaluation")
    p.add_argument("--q-model", type=Path, help="Add Q-learning using this compatible checkpoint")
    p.add_argument("--out", type=Path, default=Path("out/dqn"))
    p.add_argument("--plot", action="store_true")
    args = p.parse_args()
    try:
        import torch
    except ImportError:
        p.exit(2, "Install PyTorch first: python -m pip install -r requirements-dqn.txt\n")
    if not 0 < args.lr <= 1:
        p.error("--lr must be in (0, 1]")
    config = json.loads(args.config.read_text(encoding="utf-8-sig")) if args.config else preset(args.preset)
    config["train"]["episodes"] = args.episodes
    config["train"]["dqnLr"] = args.lr
    args.out.mkdir(parents=True, exist_ok=True)
    model = torch.load(args.model, map_location="cpu", weights_only=True) if args.model else dqn_train(torch, config)
    if not args.model:
        torch.save(model, args.out / "model.pt")
    q_model = json.loads(args.q_model.read_text(encoding="utf-8-sig")) if args.q_model else None
    replay = bundle(config, q_model, fixed_only=q_model is None)
    replay["runs"]["dqn"] = evaluate_dqn(torch, config, model)
    replay["dqnTraining"] = {k: model[k] for k in ("version", "parameters", "rewards", "updates")}
    write_json(args.out / "replay.json", replay)
    write_csv(args.out / "metrics.csv", replay)
    if args.plot:
        plot(args.out / "plots.png", replay)
    print(args.out.resolve())


if __name__ == "__main__":
    main()

