// Camera presets per scene (metres, y up). Kept apart from geometry so the UI can list
// them before three.js is loaded. Presets only move the camera; they never touch model state.
export const CAMERAS = {
  beverage: {
    overview: { label: 'Overview', type: 'persp', position: [-1, 31, 37], target: [-1, 0, 0], fov: 40 },
    floor: { label: 'Floor level', type: 'persp', position: [-11.5, 1.65, 4.6], target: [0, 1.1, -0.6], fov: 50 },
    top: { label: 'Top-down', type: 'ortho', center: [-0.5, 1], span: 68 },
    packer: { label: 'Case packer close-up', type: 'persp', position: [3.4, 2.5, 5.6], target: [-1.4, 1.05, 0], fov: 42 },
  },
  warehouse: {
    overview: { label: 'Overview', type: 'persp', position: [5, 27, 28], target: [0, 0, -3], fov: 42 },
    floor: { label: 'Floor level', type: 'persp', position: [-3.5, 1.65, 10.5], target: [8, 1.0, 0], fov: 52 },
    top: { label: 'Top-down', type: 'ortho', center: [0, 0], span: 62 },
    packing: { label: 'Pack benches', type: 'persp', position: [19.5, 4.2, 4.5], target: [11, 0.9, -5.5], fov: 46 },
  },
  automotive: {
    overview: { label: 'Overview', type: 'persp', position: [-2, 22, 26], target: [0, 0, -0.5], fov: 40 },
    floor: { label: 'Floor level', type: 'persp', position: [-8, 1.65, 6.5], target: [4, 1.0, -0.5], fov: 52 },
    top: { label: 'Top-down', type: 'ortho', center: [0, 0], span: 46 },
    test: { label: 'Test bays', type: 'persp', position: [10.5, 1.9, 7.8], target: [4.6, 1.0, 0.4], fov: 50 },
  },
}
