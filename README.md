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
- **Upgrades:** engine builds, intake and exhaust, turbo kits (also on naturally aspirated cars), ECU, nitrous, weight reduction, suspension (including rally long-travel), eight tire types, close-ratio and sequential gearboxes, limited-slip diffs, AWD conversion, brakes and aero. Wheels have real weights. Every part changes physics parameters, not a stat bonus; the Upgrades tab lists exactly what each level changes (ride frequency, roll, ride height, bump travel, boost and spool, brake heat capacity, downforce and so on).
- **Tuning:** tire pressures; camber and toe (range set by the suspension fitted); ride height, springs, bump and rebound damping and anti-roll bars front and rear; final drive and every gear ratio (sequential box); LSD initial torque, acceleration and braking lock; AWD torque split; brake bias and pressure; front and rear downforce; boost; ballast and its position. The tab shows a balance meter and a setup sheet.
- **Physics** (`src/sim/vehicle.js`, built from `src/sim/spec.js`): a 7-degree-of-freedom ride model (body heave, pitch and roll on four spring/damper corners with anti-roll bars, digressive bump/rebound damping, bump stops, roll centres and anti-dive/anti-squat; each wheel an unsprung mass on a tire spring following road roughness, kerbs and gravel crests), so tire loads come from the suspension. Tires: Magic Formula combined slip per compound, load sensitivity, relaxation length, two-layer tread/carcass temperature, hot pressure, camber against the road (static camber, roll and each car's camber recovery), toe and Ackermann. Drivetrain: torque curves shaped by cams and exhaust, throttle response, turbo spool that depends on exhaust flow, clutch, gearbox, clutch-type 1.5/2-way LSDs, viscous LSDs, open diffs and an AWD centre coupling. Brakes heat up and fade. Aero downforce front and rear grows as the car runs lower. Plus ABS, traction control, stability help, loose surfaces, banking and hills, damage. Stock layouts and alignment per car are in `src/data/chassis.js`. `src/sim/bench.js` runs standard manoeuvres (skidpad, step steer, hairpin exit, brake fade, turbo spool); `test/physics.test.js` checks every setting moves the car the way a real one would.
- **Telemetry:** press T (or Data on touch screens) while driving: tire temperature and load, sliding, suspension travel and bump stops, brake temperatures, a g-g plot, roll, pitch, downforce and boost.
- **Venues:** 20 racing tracks, the ones most raced in major series and racing games: 15 road and street circuits (Nürburgring, Spa, Suzuka, Silverstone, Monza, Monaco, Interlagos, Circuit of the Americas, Barcelona, Imola, Red Bull Ring, Hockenheim, Watkins Glen, Gilles-Villeneuve, Zandvoort; outlines from [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits), MIT) and 5 US ovals built from their published length and banking (Daytona, Talladega, Indianapolis, Bristol, and Eldora on dirt). Drag, rally, rallycross, off-road, figure eight, autocross, hill climb, drift and derby events each get one venue. The full lists (40 circuits, 34 ovals, 19 drag strips, more generated venues) stay in the data; `FEATURED_TRACKS` and `SPECIAL_VENUES` in `src/data/venues.js` choose what's listed.
- **Race types:** circuit, oval, drag (with a Christmas tree, reaction time, ET and trap speed), drift scoring, rally stages, rallycross, off-road, dirt oval, figure eight, demolition derby, autocross with cone penalties, hill climb, time trial with a ghost, and free practice.
- **Car models:** every car uses a detailed 3D model from Sketchfab (credited below), sized to the real car's published length and wheelbase, with its own paint colour, glossy clearcoat, brake lights and wheels that steer and spin. Rivals on track use a lighter copy of each model (`tools/make-lods.mjs`). Until a model has loaded, a procedural model built from the car's dimensions stands in. `dev/cars.html?car=<id>&view=side|q|qr|front|rear|top` renders one on a studio floor for checking; `&proc=1` shows the procedural model.
- **Sound:** everything is synthesized with Web Audio. The engine note follows rpm and cylinder count (V8s burble), with load-dependent intake rasp, a rev limiter, turbo whistle and blow-off, exhaust pops with a sport exhaust, nitrous hiss, tire squeal, gravel crunch, road and wind noise, crash sounds and race beeps.

## Controls

Arrows or WASD to drive, Space handbrake, Q/E to shift (switches to manual), N or Shift for nitrous, C camera, T telemetry, R back onto the track, Esc pause. Gamepads: right trigger gas, left trigger brake, A handbrake, B nitrous, bumpers shift, Y camera. Touch controls appear on phones and tablets.

## Limits

Ovals are shaped from their length and banking, not traced from maps, and generated venues are fictional. The car models are close to the real shapes and proportions but simplified: no badges or fine sculpting. Progress is saved in your browser.

## Deploy

`deploy/Dockerfile` builds the site and serves it with nginx on port 8080. Coolify builds it from `main`.

## Car models

The 3D car models are by these Sketchfab artists, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They were changed for the game: simplified, textures resized and compressed, a lighter copy made for distant cars, wheels separated, some materials recoloured, and the paint swapped for the player's chosen colour. `tools/prep-model.mjs` downloads and prepares a model.

- Toyota Sprinter Trueno AE86: [Toyota AE86 Sprinter Trueno Zenki](https://sketchfab.com/3d-models/toyota-ae86-sprinter-trueno-zenki-a5737bf3cc9b4179a6e5ebe173ff70d9) by Martin Trafas, CC BY 4.0
- Mazda MX-5 Miata Club: [Mazda MX-5 (ND) 2014](https://sketchfab.com/3d-models/mazda-mx-5-nd-2014-a5ae85f3abad4fc9b8cf357972cce503) by Nieve5677, CC BY 4.0
- Honda S2000: [Honda S2000](https://sketchfab.com/3d-models/honda-s2000-c8f87ba8790d4154929103e4012d1e66) by DRIVER-FIRE, CC BY 4.0
- Nissan Silvia S15 Spec-R: [Nissan silvia S15](https://sketchfab.com/3d-models/nissan-silvia-s15-484b546f73774673b78fb6376e4956bf) by Mfdoom, CC BY 4.0
- Honda Civic Type R: [Honda Civic Type R FK8](https://sketchfab.com/3d-models/honda-civic-type-r-fk8-280996c1edbf4347a7d8b4bb69a0129f) by Nieve5677, CC BY 4.0
- Subaru Impreza WRX STI: [Subaru Impreza WRX STi 2004 Custom](https://sketchfab.com/3d-models/subaru-impreza-wrx-sti-2004-custom-08296bc950364621b6174a3078bb19e0) by MAC ULT ARTS, CC BY 4.0
- Mitsubishi Lancer Evolution IX MR: [Mitsubishi Lancer Evolution IX](https://sketchfab.com/3d-models/mitsubishi-lancer-evolution-ix-ee88ad9414884bdabaf0658943ac339b) by Benit Kibabu, CC BY 4.0
- Mazda RX-7: [1999 Mazda RX-7 FD](https://sketchfab.com/3d-models/1999-mazda-rx-7-fd-ff9c8b4fd8124cb1b54211baff7d6444) by Res1n, CC BY 4.0
- Toyota Supra Turbo: [Toyota Supra MK IV (1994)](https://sketchfab.com/3d-models/toyota-supra-mk-iv-1994-eb9bb1eb41db431cb078088ae1ce45f8) by Martin Trafas, CC BY 4.0
- Toyota GR Supra 3.0: [Toyota GR Supra](https://sketchfab.com/3d-models/toyota-gr-supra-9231f2d5e71a43dd87603dc0b339d99d) by thelightning, CC BY 4.0
- Nissan Skyline GT-R V-Spec: [Nissan GTR R34 Skyline | GT-R Skyline](https://sketchfab.com/3d-models/nissan-gtr-r34-skyline-gt-r-skyline-5eed440cfd094c5a8fdc9929eb43ab02) by Pooya_dh, CC BY 4.0
- Nissan GT-R: [Nissan GT-R (R35) Facelift](https://sketchfab.com/3d-models/nissan-gt-r-r35-facelift-a90de78e5d0e41c8975b284773254a0e) by Mona x Supercars, CC BY 4.0
- Ford Mustang GT: [2017 Ford Mustang GT](https://sketchfab.com/3d-models/2017-ford-mustang-gt-7dfe5e8c4198432385f596a780c043a3) by IsaacOldton, CC BY 4.0
- Dodge Challenger SRT 392: [( FREE ) Dodge Challenger SRT](https://sketchfab.com/3d-models/free-dodge-challenger-srt-38a1fd572beb433fa2d26d8c1070c8fa) by SDC PERFORMANCE™️, CC BY 4.0
- BMW M3: [BMW M3 E46](https://sketchfab.com/3d-models/bmw-m3-e46-f1b00ff37d504629b10031da32bc7497) by MMC Works, CC BY 4.0
- Chevrolet Corvette Stingray: [Chevrolet Corvette (C7)](https://sketchfab.com/3d-models/chevrolet-corvette-c7-2b509d1bce104224b147c81757f6f43a) by Martin Trafas, CC BY 4.0
- Porsche 911 GT3: [Porsche 911 GT3](https://sketchfab.com/3d-models/porsche-911-gt3-78d5c47ab2554c2592b7e499179a0792) by ChevroletSS, CC BY 4.0

## Reference photos

The procedural stand-in shapes were traced against these Wikimedia Commons photos. They are used only as a drawing reference and are not included in the game.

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
