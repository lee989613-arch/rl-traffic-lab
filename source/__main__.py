"""Command-line entry point. Run python -m traffic_lab --help."""
import argparse
import json
from pathlib import Path

from .config import preset, validate
from .experiments import bundle, plot, train, write_csv, write_json


def main():
    p = argparse.ArgumentParser(description="RL Traffic Lab")
    p.add_argument("mode", nargs="?", choices=["run", "train", "evaluate", "fixed"], default="run")
    p.add_argument("--config", type=Path)
    p.add_argument("--preset", type=int, choices=range(2, 7), default=2)
    p.add_argument("--seed", type=int)
    p.add_argument("--episodes", type=int)
    p.add_argument("--model", type=Path)
    p.add_argument("--out", type=Path, default=Path("out"))
    p.add_argument("--plot", action="store_true")
    args = p.parse_args()
    config = json.loads(args.config.read_text(encoding="utf-8-sig")) if args.config else preset(args.preset)
    if args.seed is not None:
        config["seed"] = args.seed
    if args.episodes is not None:
        config["train"]["episodes"] = args.episodes
    validate(config)
    args.out.mkdir(parents=True, exist_ok=True)
    model = None
    if args.mode in {"run", "train"}:
        model = train(config)
        write_json(args.out / "model.json", model)
    if args.mode == "evaluate":
        if not args.model:
            p.error("evaluate requires --model")
        model = json.loads(args.model.read_text(encoding="utf-8-sig"))
    if args.mode != "train":
        replay = bundle(config, model, args.mode == "fixed")
        write_json(args.out / "replay.json", replay)
        write_csv(args.out / "metrics.csv", replay)
        if args.plot:
            plot(args.out / "plots.png", replay)
        for name, run in replay["runs"].items():
            print(name, json.dumps(run["metrics"]))
    print(args.out.resolve())


if __name__ == "__main__":
    main()

