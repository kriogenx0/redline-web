// Detailed 3D models for cars that have one. Files live in public/models (glb, meshopt
// compressed, prepared by tools/prep-model.mjs). Cars without an entry use the procedural
// model from carModel.js.
//   yaw:    rotation (radians) that turns the model to face +z
//   paint:  regex for the body paint material names (else the largest coloured material)
//   tint:   { materialNameRegex: 0xrrggbb } for files whose textures did not survive
//   hide:   regex for node names to leave out (stray parts that throw the bounds off)
//   lights: regex for brake light material names
//   credit: shown in the README and the credits screen (CC BY needs attribution)
export const MODELS = {
  'ae86-trueno-1986': { file: 'models/ae86-trueno-1986.glb', yaw: 0, credit: { title: "Toyota AE86 Sprinter Trueno Zenki", author: "Martin Trafas", url: "https://sketchfab.com/3d-models/toyota-ae86-sprinter-trueno-zenki-a5737bf3cc9b4179a6e5ebe173ff70d9", license: 'CC BY 4.0' } },
  'mx5-nd-2022': { file: 'models/mx5-nd-2022.glb', yaw: 0, credit: { title: "Mazda MX-5 (ND) 2014", author: "Nieve5677", url: "https://sketchfab.com/3d-models/mazda-mx-5-nd-2014-a5ae85f3abad4fc9b8cf357972cce503", license: 'CC BY 4.0' } },
  's2000-ap2-2006': { file: 'models/s2000-ap2-2006.glb', yaw: 0, paint: 'PaintTNR', credit: { title: "Honda S2000", author: "DRIVER-FIRE", url: "https://sketchfab.com/3d-models/honda-s2000-c8f87ba8790d4154929103e4012d1e66", license: 'CC BY 4.0' } },
  'silvia-s15-2000': { file: 'models/silvia-s15-2000.glb', yaw: Math.PI, credit: { title: "Nissan silvia S15", author: "Mfdoom", url: "https://sketchfab.com/3d-models/nissan-silvia-s15-484b546f73774673b78fb6376e4956bf", license: 'CC BY 4.0' } },
  'civic-type-r-fk8-2019': { file: 'models/civic-type-r-fk8-2019.glb', yaw: 0, credit: { title: "Honda Civic Type R FK8", author: "Nieve5677", url: "https://sketchfab.com/3d-models/honda-civic-type-r-fk8-280996c1edbf4347a7d8b4bb69a0129f", license: 'CC BY 4.0' } },
  'wrx-sti-gd-2004': { file: 'models/wrx-sti-gd-2004.glb', yaw: 0, credit: { title: "Subaru Impreza WRX STi 2004 Custom", author: "MAC ULT ARTS", url: "https://sketchfab.com/3d-models/subaru-impreza-wrx-sti-2004-custom-08296bc950364621b6174a3078bb19e0", license: 'CC BY 4.0' } },
  'lancer-evo-ix-2006': { file: 'models/lancer-evo-ix-2006.glb', yaw: 0, credit: { title: "Mitsubishi Lancer Evolution IX", author: "Benit Kibabu", url: "https://sketchfab.com/3d-models/mitsubishi-lancer-evolution-ix-ee88ad9414884bdabaf0658943ac339b", license: 'CC BY 4.0' } },
  'rx7-fd-1993': { file: 'models/rx7-fd-1993.glb', yaw: Math.PI, credit: { title: "1999 Mazda RX-7 FD", author: "Res1n", url: "https://sketchfab.com/3d-models/1999-mazda-rx-7-fd-ff9c8b4fd8124cb1b54211baff7d6444", license: 'CC BY 4.0' } },
  'supra-mk4-1994': { file: 'models/supra-mk4-1994.glb', yaw: 0, credit: { title: "Toyota Supra MK IV (1994)", author: "Martin Trafas", url: "https://sketchfab.com/3d-models/toyota-supra-mk-iv-1994-eb9bb1eb41db431cb078088ae1ce45f8", license: 'CC BY 4.0' } },
  'gr-supra-2021': { file: 'models/gr-supra-2021.glb', yaw: 0, credit: { title: "Toyota GR Supra", author: "thelightning", url: "https://sketchfab.com/3d-models/toyota-gr-supra-9231f2d5e71a43dd87603dc0b339d99d", license: 'CC BY 4.0' } },
  'skyline-r34-1999': { file: 'models/skyline-r34-1999.glb', yaw: 0, hide: '^m:Object_122$', tint: { '^Material\\.004$': 0xb4b4b4, 'Glass_Sefid': 0x1c2226 }, credit: { title: "Nissan GTR R34 Skyline | GT-R Skyline", author: "Pooya_dh", url: "https://sketchfab.com/3d-models/nissan-gtr-r34-skyline-gt-r-skyline-5eed440cfd094c5a8fdc9929eb43ab02", license: 'CC BY 4.0' } },
  'gtr-r35-2017': { file: 'models/gtr-r35-2017.glb', yaw: 0, credit: { title: "Nissan GT-R (R35) Facelift", author: "Mona x Supercars", url: "https://sketchfab.com/3d-models/nissan-gt-r-r35-facelift-a90de78e5d0e41c8975b284773254a0e", license: 'CC BY 4.0' } },
  'mustang-gt-2017': { file: 'models/mustang-gt-2017.glb', yaw: Math.PI, credit: { title: "2017 Ford Mustang GT", author: "IsaacOldton", url: "https://sketchfab.com/3d-models/2017-ford-mustang-gt-7dfe5e8c4198432385f596a780c043a3", license: 'CC BY 4.0' } },
  'challenger-srt-2015': { file: 'models/challenger-srt-2015.glb', yaw: 0, paint: '^Carosserie$', tint: { '^Material\\.0(09|12)$': 0x1a1a1a }, credit: { title: "( FREE ) Dodge Challenger SRT", author: "SDC PERFORMANCE\u2122\ufe0f", url: "https://sketchfab.com/3d-models/free-dodge-challenger-srt-38a1fd572beb433fa2d26d8c1070c8fa", license: 'CC BY 4.0' } },
  'm3-e46-2003': { file: 'models/m3-e46-2003.glb', yaw: 0, credit: { title: "BMW M3 E46", author: "MMC Works", url: "https://sketchfab.com/3d-models/bmw-m3-e46-f1b00ff37d504629b10031da32bc7497", license: 'CC BY 4.0' } },
  'corvette-c7-2014': { file: 'models/corvette-c7-2014.glb', yaw: 0, credit: { title: "Chevrolet Corvette (C7)", author: "Martin Trafas", url: "https://sketchfab.com/3d-models/chevrolet-corvette-c7-2b509d1bce104224b147c81757f6f43a", license: 'CC BY 4.0' } },
  'porsche-911-gt3-2018': { file: 'models/porsche-911-gt3-2018.glb', yaw: 0, credit: { title: "Porsche 911 GT3", author: "ChevroletSS", url: "https://sketchfab.com/3d-models/porsche-911-gt3-78d5c47ab2554c2592b7e499179a0792", license: 'CC BY 4.0' } },
};

export const modelFor = (id) => MODELS[id] ?? null;
