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

- **Cars:** 17 cars people race and modify: AE86, MX-5, S2000, Silvia S15, Civic Type R, WRX STI, Lancer Evo IX, RX-7, Supra Mk4, GR Supra, Skyline GT-R R34, GT-R R35, Mustang GT, Challenger SRT, M3 E46, Corvette C7 and 911 GT3, with published power, torque, weights, gear ratios, drivetrains and dimensions. Detailed 3D models (openly licensed, credited below) load when available; otherwise a procedural model stands in.
- **Upgrades:** engine builds, intake and exhaust, turbo kits (also on naturally aspirated cars), ECU, nitrous, weight reduction, suspension (including rally long-travel), eight tire types, close-ratio and sequential gearboxes, limited-slip diffs, AWD conversion, brakes and aero. Tuning for final drive, brake bias and downforce.
- **Physics:** four-wheel combined-slip tire model, load transfer, engine torque curves with turbo lag, gearbox and clutch, open and limited-slip diffs, aero, ABS, traction control, stability help, loose surfaces, banking and hills, damage.
- **Venues:** 40 real road and street circuits (outlines from [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits), MIT), 34 US paved and dirt ovals built from their published length and banking, 19 drag strips, and generated rally stages, rallycross, off-road parks, figure eights, autocross lots, hill climbs, a drift pad and derby arenas.
- **Race types:** circuit, oval, drag (with a Christmas tree, reaction time, ET and trap speed), drift scoring, rally stages, rallycross, off-road, dirt oval, figure eight, demolition derby, autocross with cone penalties, hill climb, time trial with a ghost, and free practice.
- **Car models:** each car is built from its published length, width, height, wheelbase, overhangs and tire size, with a side profile, greenhouse, grille, lamps, wheels and trim traced against openly licensed photos (see below). Grilles and lamps are laid onto the curved body surface. The models are generated in code; no photos ship with the game. `dev/cars.html?car=<id>&view=side|q|qr|front|rear|top` renders one on a studio floor for checking.
- **Sound:** everything is synthesized with Web Audio. The engine note follows rpm and cylinder count (V8s burble), with load-dependent intake rasp, a rev limiter, turbo whistle and blow-off, exhaust pops with a sport exhaust, nitrous hiss, tire squeal, gravel crunch, road and wind noise, crash sounds and race beeps.

## Controls

Arrows or WASD to drive, Space handbrake, Q/E to shift (switches to manual), N or Shift for nitrous, C camera, R back onto the track, Esc pause. Gamepads: right trigger gas, left trigger brake, A handbrake, B nitrous, bumpers shift, Y camera. Touch controls appear on phones and tablets.

## Limits

Ovals are shaped from their length and banking, not traced from maps, and generated venues are fictional. The car models are close to the real shapes and proportions but simplified: no badges or fine sculpting. Progress is saved in your browser.

## Deploy

`deploy/Dockerfile` builds the site and serves it with nginx on port 8080. Coolify builds it from `main`.

## Reference photos

The car shapes were traced against these Wikimedia Commons photos. They are used only as a drawing reference and are not included in the game.

- Toyota Camry: [2017 Toyota Camry (ASV70R) SX sedan](https://commons.wikimedia.org/wiki/File:2017_Toyota_Camry_(ASV70R)_SX_sedan_(2018-11-02)_01.jpg), EurovisionNim, CC BY-SA 4.0
- Toyota Corolla: [Toyota Corolla E210 sedan Sanming](https://commons.wikimedia.org/wiki/File:Toyota_Corolla_E210_sedan_Sanming_01_2022-07-27.jpg), JamesYoung8167, CC BY-SA 4.0
- Honda Civic: [Honda Civic sedan (FE)](https://commons.wikimedia.org/wiki/File:HONDA_CIVIC_SEDAN_(FE,FL)_China.jpg), Dinkun Chen, CC BY-SA 4.0
- Honda Accord: [2018 Honda Accord Touring 2.0t](https://commons.wikimedia.org/wiki/File:2018_Honda_Accord_Touring_2.0t.jpg), DestinationFearFan, CC BY-SA 4.0
- Toyota RAV4: [Toyota RAV4 Hybrid (XA50)](https://commons.wikimedia.org/wiki/File:Toyota_RAV4_Hybrid_(XA50)_DSC_2709.jpg), Alexander-93, CC BY-SA 4.0
- Ford F-150: [2021-2023 Ford F-150 Crew Cab](https://commons.wikimedia.org/wiki/File:2021-2023_Ford_F-150_Crew_Cab_Timberland.JPG), Bull-Doser, public domain
- Chevrolet Silverado: [2019 Chevrolet Silverado 1500 Crew Cab LT](https://commons.wikimedia.org/wiki/File:2019_Chevrolet_Silverado_1500_Crew_Cab_LT_(front),_10.20.19.jpg), Ghostofakina, CC BY-SA 4.0
- Ford Mustang: [2018 Ford Mustang GT 5.0 front](https://commons.wikimedia.org/wiki/File:2018_Ford_Mustang_GT_5.0_Front.jpg) and [rear](https://commons.wikimedia.org/wiki/File:2018_Ford_Mustang_GT_5.0_Rear.jpg), Vauxford, CC BY-SA 4.0; [Ford Mustang VI side](https://commons.wikimedia.org/wiki/File:Ford_Mustang_VI_Leimershof-20180908-RM-163624.jpg), Ermell, CC BY-SA 4.0
- Mazda MX-5: [Mazda MX-5 ND convertible 2023](https://commons.wikimedia.org/wiki/File:Mazda_MX-5_ND_convertible_2023.jpg), Ethan Llamas, CC BY-SA 4.0
- Volkswagen Golf GTI: [Volkswagen Golf GTI (Mk7) Macau](https://commons.wikimedia.org/wiki/File:VOLKSWAGEN_GOLF_GTI_(Mk7,_Typ_5G)_MACAU.jpg), Dinkun Chen, CC BY-SA 4.0
