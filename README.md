# Redline

An in-browser driving simulator. Buy one of ten everyday US cars, upgrade it, and race it on real circuits, US ovals and drag strips, or go rallying, off-roading, drifting and wrecking.

Live at https://redline.kriogenx.com

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5199
npm test           # physics, tracks, AI and race-rule tests
npm run build      # static site in dist/
```

## What's in it

- **Cars:** Camry, Corolla, Civic, Accord, RAV4, F-150, Silverado, Mustang GT, MX-5 and Golf GTI, with published power, torque, weights, gear ratios and drivetrains.
- **Upgrades:** engine builds, intake and exhaust, turbo kits (also on naturally aspirated cars), ECU, nitrous, weight reduction, suspension (including rally long-travel), eight tire types, close-ratio and sequential gearboxes, limited-slip diffs, AWD conversion, brakes and aero. Tuning for final drive, brake bias and downforce.
- **Physics:** four-wheel combined-slip tire model, load transfer, engine torque curves with turbo lag, gearbox and clutch, open and limited-slip diffs, aero, ABS, traction control, stability help, loose surfaces, banking and hills, damage.
- **Venues:** 40 real road and street circuits (outlines from [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits), MIT), 34 US paved and dirt ovals built from their published length and banking, 19 drag strips, and generated rally stages, rallycross, off-road parks, figure eights, autocross lots, hill climbs, a drift pad and derby arenas.
- **Race types:** circuit, oval, drag (with a Christmas tree, reaction time, ET and trap speed), drift scoring, rally stages, rallycross, off-road, dirt oval, figure eight, demolition derby, autocross with cone penalties, hill climb, time trial with a ghost, and free practice.
- **Sound:** everything is synthesized with Web Audio. The engine note follows rpm and cylinder count (V8s burble), with load-dependent intake rasp, a rev limiter, turbo whistle and blow-off, exhaust pops with a sport exhaust, nitrous hiss, tire squeal, gravel crunch, road and wind noise, crash sounds and race beeps.

## Controls

Arrows or WASD to drive, Space handbrake, Q/E to shift (switches to manual), N or Shift for nitrous, C camera, R back onto the track, Esc pause. Gamepads: right trigger gas, left trigger brake, A handbrake, B nitrous, bumpers shift, Y camera. Touch controls appear on phones and tablets.

## Limits

Ovals are shaped from their length and banking, not traced from maps, and generated venues are fictional. The cars are procedural models, not the real body shapes. Progress is saved in your browser.

## Deploy

`deploy/Dockerfile` builds the site and serves it with nginx on port 8080. Coolify builds it from `main`.
