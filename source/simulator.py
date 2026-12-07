"""Single-intersection vehicle model with one lane FIFO per approach lane."""
from dataclasses import dataclass
import random

from .config import DIRS, TURNS, validate

GAP = 7.0
HEADWAY = 2.0
CROSSING = 2.0


@dataclass(slots=True)
class Vehicle:
    id: int
    move: str
    lane: int
    pos: float
    speed: float = 0.0
    stopped: bool = False
    entered: float | None = None


class TrafficEnv:
    def __init__(self, config):
        self.cfg = validate(config)
        self.phases = config["phases"]
        self.dt = config.get("dt", 1)
        self.horizon = config["duration"]
        self.flows = config["approaches"]

    def reset(self, seed):
        self.rng = random.Random(seed)
        self.time = 0
        self.phase = 0
        self.target = 0
        self.stage = "green"
        self.age = 0
        self.lanes = {d: [[] for _ in range(int(self.flows[d]["lanes"]))] for d in DIRS}
        self.last_entry = {d: [-HEADWAY] * len(self.lanes[d]) for d in DIRS}
        self.crossing = []
        self.total = dict.fromkeys(("arrived", "passed", "exited", "wait", "stops", "switches"), 0)
        self.sample = dict(self.total)
        self.observed = set()
        self.queue = dict.fromkeys(DIRS, 0)
        self.queue_area = self.queue_peak = self.reward = self.sample_reward = 0
        return self.state()

    def next_phase(self):
        return (self.phase + 1) % len(self.phases)

    def actions(self):
        """0 holds. 1..P request target phase. Max green forces the next in order."""
        if self.stage != "green" or self.age < self.phases[self.phase]["min"]:
            return [0]
        if self.age >= self.phases[self.phase]["max"]:
            return [self.next_phase() + 1]
        return [0] + [i + 1 for i in range(len(self.phases)) if i != self.phase]

    def state(self):
        phase_queues = []
        for phase in self.phases:
            moves = phase["moves"]
            count = sum(v.stopped and v.move in moves for lanes in self.lanes.values()
                        for lane in lanes for v in lane)
            phase_queues.append(sum(count >= edge for edge in (1, 4, 9)))
        p = self.phases[self.phase]
        age_bin = sum(self.age >= edge for edge in (p["min"], p["fixed"], p["max"]))
        return (self.phase, self.stage, self.target, age_bin, *phase_queues)

    def _advance_signal(self):
        if self.stage == "yellow" and self.age >= self.cfg["yellow"]:
            self.stage, self.age = "all_red", 0
        elif self.stage == "all_red" and self.age >= self.cfg["allRed"]:
            self.phase, self.stage, self.age = self.target, "green", 0

    def _spawn(self, events):
        # Consume a fixed number of draws per direction and step for paired comparisons.
        for d, lanes in self.lanes.items():
            u, turn, lane_draw = (self.rng.random() for _ in range(3))
            a = self.flows[d]
            if u >= a["rate"] * self.dt / 3600:
                continue
            choice = TURNS[-1]
            for symbol in TURNS:
                turn -= a["turns"][symbol] / 100
                if turn < 0:
                    choice = symbol
                    break
            idx = int(lane_draw * len(lanes))
            lane = lanes[idx]
            pos = min(-a["length"], lane[-1].pos - GAP) if lane else -a["length"]
            self.total["arrived"] += 1
            lane.append(Vehicle(self.total["arrived"], d + choice, idx, pos))
            events["arrived"].append(self.total["arrived"])

    def step(self, action, snapshot=False):
        if self.time >= self.horizon:
            raise RuntimeError("Episode has finished; call reset()")
        if action not in self.actions():
            raise ValueError(f"Illegal action {action}; legal actions: {self.actions()}")
        events = {k: [] for k in ("arrived", "passed", "exited", "stopped")}
        delta = dict.fromkeys(self.total, 0)
        measurement = self.time >= self.cfg["warmup"]
        if action:
            self.stage, self.age, self.target = "yellow", 0, action - 1
            delta["switches"] = 1
        if snapshot:
            interval = (self.phase, self.stage, self.age, self.target)
        self._spawn(events)
        delta["arrived"] = len(events["arrived"])
        end = self.time + self.dt
        allowed = self.phases[self.phase]["moves"] if self.stage == "green" else ()
        self.queue = dict.fromkeys(DIRS, 0)
        for d, lanes in self.lanes.items():
            speed = self.flows[d]["speed"] / 3.6
            for j, lane in enumerate(lanes):
                next_lane = []
                front = GAP
                for v in lane:
                    if measurement:
                        self.observed.add(v.id)
                    desired = v.pos + speed * self.dt
                    if (not next_lane and desired >= 0 and v.move in allowed
                            and end - self.last_entry[d][j] >= HEADWAY):
                        v.pos, v.speed, v.stopped, v.entered = 0, speed, False, end
                        self.last_entry[d][j] = end
                        self.crossing.append(v)
                        events["passed"].append(v.id)
                        continue
                    position = min(desired, front - GAP)
                    v.speed = (position - v.pos) / self.dt
                    stopped = v.speed < 1e-8
                    if stopped:
                        self.queue[d] += 1
                        if not v.stopped:
                            events["stopped"].append(v.id)
                    v.pos, v.stopped = position, stopped
                    front = position
                    next_lane.append(v)
                lanes[j] = next_lane
        remaining = []
        for v in self.crossing:
            if measurement:
                self.observed.add(v.id)
            cross_time = end - v.entered
            if cross_time <= CROSSING:
                v.pos = cross_time / CROSSING
            else:
                v.pos = 1 + (cross_time - CROSSING) * v.speed / 85
            if v.pos >= 2:
                events["exited"].append(v.id)
            else:
                remaining.append(v)
        self.crossing = remaining
        q = sum(self.queue.values())
        delta.update(wait=q * self.dt, stops=len(events["stopped"]),
                     passed=len(events["passed"]), exited=len(events["exited"]))
        for key, value in delta.items():
            if key != "arrived":
                self.total[key] += value
            if measurement:
                self.sample[key] += value
        w = self.cfg["weights"]
        reward = (-w["queue"] * q / 10 - w["wait"] * delta["wait"] / 10
                  - w["stop"] * delta["stops"] / 4 + w["flow"] * delta["passed"] / 4
                  - w["switch"] * delta["switches"])
        self.reward += reward
        if measurement:
            self.sample_reward += reward
            self.queue_area += q * self.dt
            self.queue_peak = max(self.queue_peak, q)
        self.time, self.age = end, self.age + self.dt
        self._advance_signal()
        done = self.time >= self.horizon
        frame = self.frame(events, interval) if snapshot else None
        return self.state(), reward, done, frame

    def frame(self, events=None, interval=None):
        vehicles = [v for lanes in self.lanes.values() for lane in lanes for v in lane] + self.crossing
        phase, stage, age, target = interval or (self.phase, self.stage, self.age, self.target)
        if interval:
            age += self.dt
        limit = {"green": self.phases[phase]["max"], "yellow": self.cfg["yellow"],
                 "all_red": self.cfg["allRed"]}[stage]
        return {"t": self.time, "phase": phase, "stage": stage, "target": target, "elapsed": age,
                "remaining": max(0, limit - age), "queue": dict(self.queue),
                "totals": dict(self.total), "events": events or {},
                "vehicles": [[v.id, v.move, v.lane, round(v.pos, 3), round(v.speed, 3),
                              int(v.stopped), int(v.entered is not None)] for v in vehicles]}

    def metrics(self):
        seconds = self.horizon - self.cfg["warmup"]
        observed = len(self.observed)
        return {**self.sample, "observed": observed, "seconds": seconds,
                "avgQueue": self.queue_area / seconds, "maxQueue": self.queue_peak,
                "avgWait": self.sample["wait"] / max(observed, 1),
                "avgStops": self.sample["stops"] / max(observed, 1),
                "throughput": self.sample["passed"] * 3600 / seconds,
                "reward": self.sample_reward}


def fixed_action(env):
    if env.stage == "green" and env.age >= env.phases[env.phase]["fixed"]:
        return env.next_phase() + 1
    return 0

