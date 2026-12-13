<p align="right"><b><a href="README.md">English</a> | <a href="README_CN.md">简体中文</a></b></p>

<p align="center">
  <img src="docs/images/drivesim.svg" width="112" alt="DriveSim">
</p>

<h1 align="center">DriveSim</h1>

<p align="center"><b>Real-time 3D autonomous driving simulation in your browser</b></p>

<p align="center">
  Follow a silver SU7 from a curved on-ramp into traffic, through a busy left turn<br>
  and past a pileup in fog. Watch the planned path change as other drivers react.
</p>

<p align="center">
  <a href="https://gaossr.github.io/drivesim/?lang=en"><b>English film</b></a> ·
  <a href="https://gaossr.github.io/drivesim/?lang=zh"><b>中文视频</b></a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#simulation">Simulation</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Three.js-WebGL_2-202428?style=flat-square" alt="Three.js and WebGL 2">
  <img src="https://img.shields.io/badge/Blender-Sculta-202428?style=flat-square" alt="Blender and Sculta">
  <img src="https://img.shields.io/badge/Simulation-90_Hz-202428?style=flat-square" alt="90 Hz simulation">
</p>

<p align="center">
  <a href="https://gaossr.github.io/drivesim/?lang=en"><img src="docs/images/preview.webp" width="760" alt="The SU7 approaches an elevated merge, turns through traffic, yields to a pedestrian and avoids a fallen crate"></a>
</p>

<p align="center">Full film · 1 min 56 s · 1080p · 30 fps · Stereo<br>
  <a href="https://gaossr.github.io/drivesim/?lang=en">Watch in English</a> &nbsp;·&nbsp;
  <a href="https://gaossr.github.io/drivesim/?lang=zh">在线观看中文版</a>
</p>

## Inside the drive

At **01:10**, watch the left rear view. A car accelerates to 160 km/h just as the SU7 starts to change lanes. The SU7 steers back, lets the car pass and tries again when a gap opens.

| Film time | What to watch |
| --- | --- |
| [00:00](https://gaossr.github.io/drivesim/?lang=en&t=0) | A truck passes on the elevated road. The SU7 merges behind it, then moves left to pass. |
| [00:18](https://gaossr.github.io/drivesim/?lang=en&t=18) | The exit lane separates from the main road and curves toward the city. |
| [00:30](https://gaossr.github.io/drivesim/?lang=en&t=30) | Cross traffic clears the intersection. The queue starts on green and two lanes turn left together. |
| [00:48](https://gaossr.github.io/drivesim/?lang=en&t=48) | A red car moves in from the right, follows the lane briefly and moves back. |
| [00:56](https://gaossr.github.io/drivesim/?lang=en&t=56) | A pedestrian runs out from behind a truck. The SU7 stops and waits for the path to clear. |
| [01:04](https://gaossr.github.io/drivesim/?lang=en&t=64) | A crate falls into the lane. The SU7 passes it on the right. |
| [01:10](https://gaossr.github.io/drivesim/?lang=en&t=70) | A fast car approaching from behind interrupts a lane change. |
| [01:22](https://gaossr.github.io/drivesim/?lang=en&t=82) | A car cuts in from the right while the left lane is occupied. The SU7 brakes in its lane. |
| [01:28](https://gaossr.github.io/drivesim/?lang=en&t=88) | A rear-end crash ahead triggers hard braking and a detour. |
| [01:37](https://gaossr.github.io/drivesim/?lang=en&t=97) | Cones close a lane through a work zone. |
| [01:42](https://gaossr.github.io/drivesim/?lang=en&t=102) | The SU7 passes a pileup in fog, moves back left and accelerates. |

## Quick start

Use a browser with WebGL 2, Node.js and npm. Tested with Node.js 26.5.0. The models, driving policy and soundtrack are included. The single-branch clone skips the two full-length videos.

```sh
git clone --single-branch --branch main https://github.com/GaoSSR/drivesim.git
cd drivesim
npm ci
npm run dev
```

Open the local URL printed by Vite. Choose **EN** for English or append `?lang=en`. Each road starts a continuous drive with events built into the route.

| Route | Local URL suffix | Traffic |
| --- | --- | --- |
| Highway | `?mode=highway&lang=en` | Eight lanes across two directions, fast rear traffic, cut-ins, cargo, work zones and fog. The SU7 targets 120 km/h on a clear road. |
| Elevated | `?mode=viaduct&lang=en` | On-ramp, gap selection, merge, pass, exit and three surface intersections before the next ramp. |
| City | `?mode=city&lang=en` | A nine-intersection grid with signals, turning queues, merging cars and obscured crosswalks. |

## Controls

<p align="center">
  <img src="docs/images/cockpit-en.jpg" width="760" alt="Cockpit camera with rear-view mirrors, speed, steering wheel and a live traffic display">
</p>

- **Follow** tracks the car through bends. Drag to orbit, right-drag to pan and scroll to zoom. Use **Recenter** to return to the SU7.
- **Top**, **Cockpit** and **Close-up** change the camera. Try `?mode=city&view=cockpit&lang=en` to start in the driver's seat.
- Click the road scene, then press **Space** to pause or resume. Playback speed ranges from 0.25× to 2×. The music keeps its own tempo.
- **View & audio** controls the planned path, sensor rings, driving insights, paint and volume. Use the speaker button if the browser blocks autoplay.
- **EN / 中** changes the interface, live decisions and instrument displays without restarting the drive.

## Simulation

The simulation advances at 90 Hz. [Highway traffic](src/freeway.js) responds to gaps, relative speeds and road curvature. On the elevated and city routes, a [policy trained on synthetic examples](training/fit.py) maps structured observations to acceleration and steering. Signal logic, following rules and collision constraints also influence the result.

Traffic is generated in software. Some incidents have preset triggers. The “L5” label describes the hands-off scenario being simulated. DriveSim has no connection to a vehicle or raw camera feed. The simplified impact model omits body deformation and collision-induced rotation.

### Run the checks

```sh
npm test
node qa/journey-run.mjs 1800
node qa/rear-sweep.mjs
npm run build
npm run preview
```

The [route replay](qa/journey-run.mjs) runs 30 simulated minutes per road and distinguishes scripted crashes from unexpected contacts. The [rear-impact sweep](qa/rear-sweep.mjs) varies a truck's starting gap from 20 to 50 m at 160 km/h. Some of these deliberately extreme inputs result in a collision.

<details>
<summary><b>Rebuild the vehicles and driving policy</b></summary>

The editable [SU7](models/su7.blend) and [traffic fleet](models/fleet.blend) are Blender projects. [Sculta](models/pier.sculta) defines the bridge piers. Rebuilding overwrites the model exports, Blender files and policy weights. Save any manual edits first.

Run from the project root with Python 3.13 and uv on macOS or Linux.

```sh
uv venv --python 3.13 .venv
uv pip install -r models/requirements.txt
npm run models
.venv/bin/python training/fit.py
npm test
```

</details>

## Credits

The [SU7 model](https://sketchfab.com/3d-models/su7-7296a91633d74c6eb113010e2ed75eda) by **s1657270997** is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). DriveSim adapts its scale, wheels, steering, paint, glazing, lighting and cockpit displays. See [model credits](public/models/CREDITS.txt). The simulator and both films use the instrumental score *Merge*.
