// Detailed visual twin generated with AirsupHQ Factory Skill at pinned revision 9fde755.
// One token is one good-case equivalent; the API remains the source for scenario results.
FactorySkill.define({
  id: 'packaging-line-visual',
  prompt: 'a realistic beverage packaging line producing 4,600 good cases per eight-hour shift',
  title: 'Beverage packaging hall',
  product: { name: 'case-equivalent', unit: 'good cases', perToken: 1 },
  demand: { perDay: 4600 },
  calendar: { shifts: 1, hoursPerShift: 8, startHour: 6 },
  sizing: { targetUtil: 1 },
  release: 'capacity',
  seed: 101,
  layout: { maxCols: 6 },
  stations: [
    { id: 'filler', name: 'Rotary filler', machine: 'filler', ct: 4.5, cv: 0.08, buffer: 999, servers: 1, mtbf: 10800, mttr: 240, yield: 0.999, stage: 'filled-case', input: 'feed', accent: '#2e7d83', operators: 1, reserve: 1, at: [0, 0, 1], note: 'Synthetic enclosed stainless rotary filler, 4.5 s/case-equivalent' },
    { id: 'labeler', name: 'Labeler + vision', machine: 'vision', ct: 5.0, cv: 0.08, buffer: 30, servers: 1, mtbf: 10800, mttr: 240, yield: 0.999, stage: 'labelled-case', accent: '#3e6ea6', operators: 1, reserve: 1, at: [1, 0, 1], note: 'Synthetic label application and camera verification' },
    { id: 'case-packer', name: 'Robotic case packer', machine: 'packer', ct: 7.2, cv: 0.08, buffer: 40, servers: 1, mtbf: 10800, mttr: 240, yield: 0.999, stage: 'packed-case', accent: '#d98d3a', operators: 1, reserve: 1, at: [2, 0, 1], note: 'Synthetic guarded case packer, baseline constraint' },
    { id: 'palletizer', name: 'Robot palletizer', machine: 'robot', variant: 'weld', ct: 4.8, cv: 0.08, buffer: 24, servers: 1, mtbf: 10800, mttr: 240, yield: 0.999, stage: 'pallet', accent: '#5c9a63', operators: 1, reserve: 1, at: [3, 0, 1], note: 'Synthetic fenced robotic palletizing cell' },
  ],
  stages: {
    feed: { shape: 'crate', color: '#d4d9db' },
    'filled-case': { shape: 'box', color: '#b98b58' },
    'labelled-case': { shape: 'box', color: '#c39a66' },
    'packed-case': { shape: 'crate', color: '#b88956' },
    pallet: { shape: 'crate', color: '#a97945' },
  },
})
