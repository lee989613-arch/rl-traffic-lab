# RL Traffic Lab · 路口控制实验室

基于《RL-Traffic Lab 项目书（Python 动画版）》的中文课程实验。对象为智慧交通方向本科生。页面按学习总览、RL 算法学院、交叉口与相位编辑器、动画仿真实验室、Python 代码与训练、结果对比及实验档案组织。所有交通计算使用自编 Python 环境。

## 1. 强化学习与相位设计

在算法学院依次学习 12 节。用 Q 表工作台编辑两个状态的动作值，抽样 ε-greedy，再计算或写回一次 TD 更新。随堂题答对后保存章节进度。

在相位编辑器选 2、3、4 相位教学预设，或选自定义并设置 2～6 相位。每个相位可编辑放行流向、名称、最小/最大绿灯、固定绿灯和顺序。每个进口可设 1～4 条共用车道、车道长度、车速、流量以及左直右比例。正流量进口的所有正比例转向都必须被覆盖。允许预热和 0.5/1 秒步长。教学冲突矩阵允许同进口组合、对向左转组合、以及对向直行/右转组合。相邻进口与对向保护左转和直右流向之间互斥。

默认流量和灯时为演示值。方案编辑后，预览、固定配时周期和状态/动作说明会更新。新的实际动画需要用该配置重新运行 Python。

## 2. Python 车辆仿真与网页回放

在项目根目录执行以下命令。核心功能需要 Python 3.10 或以上，使用标准库。

```sh
python -m traffic_lab.server
```

打开 http://127.0.0.1:8765 后，在「Python 代码与训练」点「只跑固定配时」或「训练并测试」。服务绑定到本机回环地址，保存档案由浏览器负责。默认端口被占用时，可加 `--port 8766`。Sites 上使用静态前端，可下载 Python 项目、导出配置、在本地计算，再导入 `replay.json`。

命令行也可以单独生成固定配时回放，供第一轮课堂观察。

```sh
python -m traffic_lab fixed --preset 2 --out out/fixed
```

在「动画仿真实验室」导入对应目录的 `replay.json`，尝试倍速、单步、重置、拖动时间轴和切换控制器。每帧的灯色、车位和队列来自同一个 Python 仿真步。显示的车辆位置可进行帧间插值，事件与累计指标按整帧显示。默认回放是随项目附带、已由 Python 预计算的双相位实验。

## 3. Q-learning 训练、评估与绘图

下面的命令运行一套默认教学对比，包括训练、独立测试与输出统计。

```sh
python -m traffic_lab run --preset 2 --out out/base
```

下一轮可从编辑器导出 `config.json`，或复用同一兼容模型并换测试种子。默认训练种子从 7400 开始，测试种子是 2026。训练与测试种子区间重叠会报错。

```sh
python -m traffic_lab train --config config.json --out out/train
python -m traffic_lab evaluate --config config.json --model out/train/model.json --seed 2027 --out out/test-2027
python -m pip install -r requirements-plot.txt
python -m traffic_lab evaluate --config config.json --model out/train/model.json --seed 2028 --out out/test-2028 --plot
```

`model.json` 保存引擎版本、兼容指纹、Q 表和训练序列。模型兼容指纹检查相位、交通需求、步长、仿真时长、预热和五项奖励权重。可用独立测试种子重新评估同一个模型。两种策略每一步消耗相同数量的车辆到达随机数，因此相同种子的车辆到达时刻、进口、车道与转向在两种测试中相同。学习探索使用单独的随机数流。可重复运行多个种子并导出每个结果，网页按单个配对种子展示。

`traffic_lab/simulator.py` 定义 `TrafficEnv.reset(seed)` 和 `step(action, snapshot=False)`。状态由当前相位、信号阶段、目标相位、持续时间分箱和各相位待服务队列分箱组成。队列阈值为 1、4、9 辆。动作 0 保持，动作 k 请求进入第 k 相位。最小绿灯前和黄灯/全红阶段只能保持。最大绿灯强制切到顺序中的下一相位；其他时刻允许请求任一非当前相位。固定配时在设定的固定绿灯结束后按序切换。

`traffic_lab/experiments.py` 实现 ε-greedy、Q 更新、贪心评估和 Matplotlib 输出。训练时不序列化帧。奖励中的当前排队数和步内停车等待车秒各除以 10，新停车和放行数各除以 4，发起切换按 0/1 计。切换、等待、排队与停车为代价，放行为收益。等待按静止车辆的离散步长累计。将权重改完后重新训练，再观察指标。预热期间仍产生车辆和控制动作，训练奖励含完整回合，评估汇总排除预热步骤。平均等待和平均停车的分母为测量段出现过的车辆，包含测量段开始时尚未退出及期末仍在场的车辆。通过停止线记为放行，驶出场景另计。

## 4. 档案与数据格式

档案页可导出指标 CSV、回放 JSON 或 Markdown 记录。档案保存配置、训练记录、评估与快照，使用 IndexedDB；方案、答题进度和学习笔记在同一浏览器的本地存储中保留。导入另一轮数据使用 Python 生成的 JSON，导出的指标 CSV 也可在档案页导入并查看汇总表。跨浏览器迁移请导出文件。

本地 API 返回完整实验，HTTP 200；配置问题返回 HTTP 400 和 `{"error":"..."}`。

| 路由 | 请求 | 响应 |
| --- | --- | --- |
| GET /api/health | 无 | `{"engine":"traffic-q-v1"}` |
| POST /api/experiment | `{"mode":"compare","config":{...}}`，mode 也可为 fixed | 回放对象 |
| GET / | 无 | 网站前端 |

回放根字段为 `schema: "rl-traffic-lab/v1"`、`engine`、`config`、`fingerprint`、`training`、`runs`。配置可从网页导出，或参考 `dist/presets.json`。每个 `runs.fixed`、`runs.q` 或 `runs.dqn` 包含 `metrics`、`frames`、`actions`。`frames[0]` 是复位帧，此后的 `t` 是本步结束时刻。记录中的灯色 `stage` 对应该步实际执行的阶段，`phase` 和 `target` 从 0 编号。每帧的 `queue` 按 N/E/S/W 存储。`events` 的 arrived/passed/exited/stopped 为车辆 ID 数组，`totals` 是累计统计。车辆记录格式为

```text
[id, movement, lane, position, speed_mps, stopped_0_or_1, crossing_or_outbound_0_or_1]
```

movement 由进口方位 N/E/S/W 和 L/S/R 构成。车道从 0 编号。接近停止线前 position 为相对停止线的负距离（米），中间区域 0～1 为路径进度，大于 1 为出口段，2 时车辆退出。帧内的 wait 是累计等待车秒。浏览器核对回放中的位置字段、排队数、事件累积、配对到达与多数指标汇总。

## 5. DQN 进阶

可选实现包含多层感知机、经验回放、目标网络、合法动作掩码以及同环境独立评估。使用支持 PyTorch 的 Python 环境。

```sh
python -m pip install -r requirements-dqn.txt
python -m traffic_lab.dqn --preset 2 --episodes 60 --out out/dqn
```

用 `--model out/dqn/model.pt` 可评估本地已有 DQN 模型。加 `--q-model out/base/model.json` 可同时比较固定配时、Q-learning 与 DQN，要求兼容的环境和独立测试种子。生成的回放可导入网站。Sites 不运行 PyTorch。

## 检查与模型边界

```sh
python -m unittest -v test_lab
```

- 简化模型以每进口每步伯努利到达、共用车道 FIFO、7 米车间距和 2 秒最小车头时距表示交通流。以固定两秒作为交叉口内的路径时间。队列超出画布时仍保留在 Python 中，可从进口队列数看到。
- 车辆加减速、换道、路段溢出影响上游到达、行人与非机动车、真实道路标定均超出该模型范围。冲突检查适用于这里的四进口教学规则。
- 更换相位预设往往同时更换转向需求。跨预设比较时应单独说明这些差异。单个种子的差值只描述这次配对实验。

