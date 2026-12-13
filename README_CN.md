<p align="right"><b><a href="README.md">English</a> | <a href="README_CN.md">简体中文</a></b></p>

<p align="center">
  <img src="docs/images/drivesim.svg" width="112" alt="DriveSim">
</p>

<h1 align="center">DriveSim</h1>

<p align="center"><b>在浏览器中实时运行的三维自动驾驶仿真</b></p>

<p align="center">
  跟随银色 SU7 从弯匝道汇入高架，穿过繁忙路口，再绕过浓雾中的连环事故。<br>
  观察周围车辆的动作，看主车如何调整路线和车速。
</p>

<p align="center">
  <a href="https://gaossr.github.io/drivesim/?lang=zh"><b>中文视频</b></a> ·
  <a href="https://gaossr.github.io/drivesim/?lang=en"><b>English film</b></a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#操作指南">操作指南</a> ·
  <a href="#仿真原理">仿真原理</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Three.js-WebGL_2-202428?style=flat-square" alt="Three.js 和 WebGL 2">
  <img src="https://img.shields.io/badge/Blender-Sculta-202428?style=flat-square" alt="Blender 和 Sculta">
  <img src="https://img.shields.io/badge/Simulation-90_Hz-202428?style=flat-square" alt="90 Hz 仿真">
</p>

<p align="center">
  <a href="https://gaossr.github.io/drivesim/?lang=zh"><img src="docs/images/preview.webp" width="760" alt="银色 SU7 从匝道并入高架，在车流中左转，停车礼让行人并绕过高速落物"></a>
</p>

<p align="center">完整影片 · 1 分 56 秒 · 1080p · 30 帧/秒 · 立体声<br>
  <a href="https://gaossr.github.io/drivesim/?lang=zh">在线观看中文版</a> &nbsp;·&nbsp;
  <a href="https://gaossr.github.io/drivesim/?lang=en">Watch in English</a>
</p>

## 行车片段

留意 **01:10** 的左后方画面。SU7 刚向左并线，后车突然提速至 160 km/h。主车回正方向，等快车超过自己，再找空隙并线。

| 影片时间 | 路况与决策 |
| --- | --- |
| [00:00](https://gaossr.github.io/drivesim/?lang=zh&t=0) | 弯匝道与高架主路并行。货车从左侧驶过，主车汇入它后方的空隙，随后向左变道准备超车。 |
| [00:18](https://gaossr.github.io/drivesim/?lang=zh&t=18) | 提前进入减速车道，沿出口匝道驶向城区。 |
| [00:30](https://gaossr.github.io/drivesim/?lang=zh&t=30) | 红灯时排队等候横向车流通过。绿灯亮起，跟随车队起步，两排车辆同时左转。 |
| [00:48](https://gaossr.github.io/drivesim/?lang=zh&t=48) | 红车从右侧切入，主车留出跟车距离，直到红车驶回右侧车道。 |
| [00:56](https://gaossr.github.io/drivesim/?lang=zh&t=56) | 货车挡住斑马线，行人突然跑出。主车刹停，等行人通过后再起步。 |
| [01:04](https://gaossr.github.io/drivesim/?lang=zh&t=64) | 前车货箱掉落，主车向右变道绕开。 |
| [01:10](https://gaossr.github.io/drivesim/?lang=zh&t=70) | 左后车提速逼近，主车中止变道，等快车通过后再并线。 |
| [01:22](https://gaossr.github.io/drivesim/?lang=zh&t=82) | 右侧车辆加塞，左侧也有来车。主车保持车道，直线减速。 |
| [01:28](https://gaossr.github.io/drivesim/?lang=zh&t=88) | 前方发生追尾，主车紧急制动后从右侧绕行。 |
| [01:37](https://gaossr.github.io/drivesim/?lang=zh&t=97) | 施工锥桶封闭车道，主车从左侧通过施工区。 |
| [01:42](https://gaossr.github.io/drivesim/?lang=zh&t=102) | 浓雾中绕过连环事故，驶回左侧车道并恢复车速。 |

## 快速开始

需要支持 WebGL 2 的浏览器、Node.js 和 npm。已在 Node.js 26.5.0 上测试。仓库内含模型、驾驶策略和配乐。以下命令只克隆主分支，跳过两版完整视频。

```sh
git clone --single-branch --branch main https://github.com/GaoSSR/drivesim.git
cd drivesim
npm ci
npm run dev
```

打开 Vite 在终端显示的本机地址。点击任一道路即可连续行驶，沿途会自动遇到不同路况。也可以在本机地址末尾添加下表中的参数。

| 道路 | 地址参数 | 行驶途中 |
| --- | --- | --- |
| 高速公路 | `?mode=highway&lang=zh` | 双向八车道地面高速，畅通时主车目标车速为 120 km/h。快车逼近、加塞、落物、施工和浓雾会改变行驶节奏。 |
| 城市高架 | `?mode=viaduct&lang=zh` | 从匝道寻找空隙汇入主路，择机超车，再驶出高架。经过三个地面路口后重新上匝道。 |
| 城市道路 | `?mode=city&lang=zh` | 在九个路口组成的路网中观察信号灯、转弯车队、邻车并线和遮挡下的行人。 |

## 操作指南

<p align="center">
  <img src="docs/images/cockpit-zh.jpg" width="760" alt="驾驶舱中的后视镜、速度仪表、方向盘和实时车流图">
</p>

- **跟车** 视角会随转弯调整。左键拖动环视，右键拖动平移，滚轮缩放。点击定位按钮回到主车。
- **俯视、驾驶舱、特写** 可一键切换。用 `?mode=city&view=cockpit&lang=zh` 可直接从驾驶席出发。
- 点击道路画面后，按 **空格键** 暂停或继续行驶。仿真速度可在 0.25× 至 2× 之间切换，音乐保持原速。
- **影音设置** 可调整规划路线、感知光圈、驾驶解说、车漆和音量。若浏览器限制自动播放，点击扬声器即可开启配乐。
- **EN / 中** 切换界面、驾驶决策和车内屏幕语言，同时保留当前行程。

## 仿真原理

仿真每秒更新 90 次。[高速控制器](src/freeway.js)根据前后车距、相对速度和道路曲率调整动作。高架与城区的[驾驶策略](training/fit.py)从合成示范中学习，将结构化观测转换为加速度与转向指令。信号灯逻辑、跟车规则和避碰约束共同影响车辆行动。

车流由程序生成，部分突发事件设有预定触发条件。界面中的“L5”表示仿真中全程无需人工操作的演示目标。项目未接入实车或原始摄像头画面。碰撞模型省略了车身形变和撞击引起的旋转，结果仅用于仿真观察。

### 运行验证

```sh
npm test
node qa/journey-run.mjs 1800
node qa/rear-sweep.mjs
npm run build
npm run preview
```

[路线回放](qa/journey-run.mjs)对三条路线各运行 30 分钟仿真，分别统计预设事故和意外接触。[追尾压力测试](qa/rear-sweep.mjs)将后方货车设为 160 km/h，起始净距从 20 米变到 50 米。部分极端输入会发生碰撞。

<details>
<summary><b>重新生成车辆模型和驾驶策略</b></summary>

[主车](models/su7.blend)和[交通车辆](models/fleet.blend)均可在 Blender 中编辑。高架桥墩由 [Sculta 脚本](models/pier.sculta)生成。下列命令会覆盖导出物、Blender 文件和策略权重，请先另存手动修改的内容。

在 macOS 或 Linux 的项目根目录中使用 Python 3.13 和 uv 运行。

```sh
uv venv --python 3.13 .venv
uv pip install -r models/requirements.txt
npm run models
.venv/bin/python training/fit.py
npm test
```

</details>

## 素材署名

[SU7 模型](https://sketchfab.com/3d-models/su7-7296a91633d74c6eb113010e2ed75eda)由 **s1657270997** 制作，采用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。DriveSim 调整了模型尺寸、轮组、转向、车漆、玻璃、灯光和车内显示。详见[模型署名](public/models/CREDITS.txt)。仿真和两版影片均使用器乐配乐《Merge》。
