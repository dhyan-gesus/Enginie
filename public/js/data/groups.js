// Sections of the sound database. These are finer than a fault's `area` (which the questions and the
// matching use), so people can find a fault by the part of the vehicle it comes from: suspension,
// intake, steering and so on. Every fault belongs to exactly one section (test/groups.test.mjs checks).

export const GROUPS = [
  { name: 'Engine', ids: ['rod-knock', 'piston-slap', 'lifter-tick', 'timing-chain-rattle', 'vvt-rattle', 'timing-belt', 'low-oil', 'head-gasket', 'engine-mount'] },
  { name: 'Ignition and fuel', ids: ['engine-misfire', 'spark-knock', 'loose-spark-plug', 'diesel-injector-knock', 'hunting-idle', 'fuel-pump-whine', 'ignition-coil-arcing', 'purge-valve', 'injector-seal', 'cng-leak'] },
  { name: 'Air intake and turbo', ids: ['vacuum-leak', 'boost-leak', 'wastegate-rattle', 'air-filter', 'pcv-valve', 'turbo-whine', 'egr-valve', 'diverter-valve', 'intake-resonator'] },
  { name: 'Cooling', ids: ['boiling-coolant', 'water-pump', 'radiator-fan', 'fan-clutch-roar', 'air-in-coolant', 'coolant-leak', 'fan-blade-hitting'] },
  { name: 'Exhaust', ids: ['exhaust-leak', 'muffler-hole', 'heat-shield-rattle', 'catalytic-rattle', 'exhaust-hanger', 'exhaust-popping', 'flex-pipe', 'exhaust-drone', 'clogged-catalytic'] },
  { name: 'Belts and pulleys', ids: ['slipping-belt', 'pulley-bearing', 'belt-tensioner', 'harmonic-balancer'] },
  { name: 'Battery, starting and charging', ids: ['starter-clicking', 'starter-grind', 'cranks-no-start', 'slow-crank', 'starter-stays-engaged', 'loose-battery', 'alternator-whine', 'alternator-bearing', 'relay-clicking', 'battery-boiling', 'starter-spins'] },
  { name: 'Brakes', ids: ['worn-brake-pads', 'brake-grinding', 'brake-booster-leak', 'stone-in-brake', 'warped-discs', 'sticking-caliper', 'dust-shield', 'brake-pad-rattle', 'rear-drum-brakes', 'glazed-brake-pads', 'handbrake-drag', 'brake-pedal-squeak', 'loose-caliper'] },
  { name: 'Suspension', ids: ['suspension-clunk', 'suspension-creak', 'strut-mount', 'sway-bar-link', 'worn-shocks', 'broken-spring', 'leaf-spring-squeak', 'ball-joint', 'control-arm-bushing', 'rear-shock-mount', 'air-suspension'] },
  { name: 'Steering', ids: ['steering-rack-knock', 'eps-column-knock', 'tie-rod-end', 'steering-column-creak', 'power-steering-whine', 'clock-spring'] },
  { name: 'Wheels and tires', ids: ['wheel-bearing', 'tire-cupping', 'loose-wheel', 'nail-in-tire', 'wheel-cover-rattle', 'flat-tire', 'tire-separation', 'low-tire-pressure', 'tire-rubbing'] },
  { name: 'Gearbox and clutch', ids: ['transmission-whine', 'clutch-release-bearing', 'gearbox-input-bearing', 'gear-grind', 'dual-mass-flywheel', 'clutch-pedal-squeak', 'cracked-flexplate', 'gear-lever-rattle', 'cvt-whine', 'slipping-clutch'] },
  { name: 'Axles and driveshaft', ids: ['cv-joint', 'inner-cv-joint', 'u-joint', 'differential-howl', 'prop-shaft-bearing', 'loose-axle-nut', 'transfer-case'] },
  { name: 'Air conditioning and heating', ids: ['blower-motor', 'blend-door-actuator', 'ac-compressor', 'low-refrigerant', 'cabin-filter', 'blocked-ac-drain'] },
  { name: 'Body, doors and cabin', ids: ['dash-rattle', 'wind-whistle', 'window-regulator', 'wiper-chatter', 'wiper-linkage', 'indicator-fast', 'boot-rattle', 'door-lock-actuator', 'door-hinge-creak', 'seat-squeak', 'sunroof-rattle', 'water-in-door', 'bonnet-rattle', 'bumper-rattle', 'loose-undertray', 'door-seal-squeak', 'washer-pump'] },
  { name: 'Normal sounds', ids: ['healthy-engine', 'hot-exhaust-ticking', 'fan-after-shutoff', 'injector-tick', 'abs-self-test', 'rusty-brakes', 'turbo-blow-off', 'fuel-slosh', 'reverse-gear-whine', 'ac-clutch-click', 'fuel-pump-prime', 'ac-hiss-off', 'road-noise', 'brake-pad-shift', 'amt-actuator', 'cold-start-idle', 'abs-working', 'power-steering-full-lock', 'tire-squeal-floors', 'dpf-regen', 'diesel-cold-clatter', 'turbo-whistle-normal', 'stop-start', 'reverse-brake-squeak', 'parking-sensor-tick', 'park-pawl-clunk', 'ev-warning-hum', 'cvt-drone', 'ev-motor-whine'] },
];

const byId = new Map(GROUPS.flatMap((group) => group.ids.map((id) => [id, group.name])));

/** The database section a fault is listed under (its area, if it hasn't been given one). */
export const groupOf = (fault) => byId.get(fault.id) ?? fault.area;
