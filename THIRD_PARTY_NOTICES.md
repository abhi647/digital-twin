# Third-party notices

The discrete-event engine and browser Three.js bundle are copied unchanged from AirsupHQ/factory-skill at commit `9fde7554e6a30e77ea1008dec08f2ba8d8d37f27` (https://github.com/AirsupHQ/factory-skill).

- Factory Skill DES (`public/engine/airsup-des.js`, upstream `runtime/des.js`, sha256 `69deca5ece6e07228f632271ef307dd027ec795e4ad47a816d861491710f5779`): MIT, Copyright (c) 2026 Air Supply Technologies Inc. See `vendor/LICENSE-Airsup.txt`. The engine was moved from `vendor/` so the browser gallery and the Node server load the same file; `test/gallery.test.js` checks the hash.
- Airsup 3D kit (`public/vendor/airsup-kit.js`, used by the existing workbench `public/index.html`): MIT, as above.
- Three.js r185 (`public/vendor/three.bundle.js`, upstream `vendor/three.bundle.js`, including the RoomEnvironment, GTAO, SMAA and OrbitControls addons): MIT, Copyright (c) 2010-2026 three.js authors. See `vendor/LICENSE-three.txt`.

The review gallery (`public/gallery/`) does not use the Factory Skill's miniature art style or its bundled 3D kit. All gallery meshes and textures are generated locally by code in this repository; see `public/gallery/assets/manifest.json`. No NVIDIA code, runtime, asset or platform integration is included. NVIDIA's public industrial-facility page was used only as visual direction, as requested.
