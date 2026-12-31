// The drop: a fall from above the sea, the hit, the plunge, and the slow float
// back up to the waterline. The fall uses real gravity; the water then brakes
// you hard, and buoyancy brings you back up.
const G = 9.81;

export const DROP = {
  hold: 0.6, // seconds the camera falls alone before you go after it
  slow: 0.24, // how slowly time runs while the splash opens (1 = real time)
  height: 14, // metres above the sea where the fall begins
  plunge: 3.2, // how deep the impact carries you before the water stops you
  hang: 0.5, // seconds you hang at the bottom of the plunge before rising
  floatUp: 2.8, // seconds buoyancy takes to bring you back to the surface
  pitchStart: -8, // where the camera looks while you wait at the top (degrees, - = down)
  pitchFall: -46, // following the camera down
  pitchImpact: -7, // eyes on the splash as we go in after it
  pitchUnder: 30, // tipped back toward the light after the hit
};

const clamp01 = (x) => Math.min(Math.max(x, 0), 1);
const smooth = (x) => x * x * (3 - 2 * x);

export const fallTime = () => Math.sqrt((2 * DROP.height) / G);

// Camera pose t seconds into the drop. `hero` is where it must end up.
export function dropPose(time, hero) {
  const tf = fallTime();
  const t = Math.max(0, time - DROP.hold);
  if (t < tf) {
    const k = t / tf;
    const look = smooth(clamp01(time / (DROP.hold + tf * 0.55))); // eyes follow the camera down first
    return {
      camY: DROP.height - 0.5 * G * t * t,
      pitch: DROP.pitchStart + (DROP.pitchFall - DROP.pitchStart) * look + (DROP.pitchImpact - DROP.pitchFall) * smooth(clamp01((t - tf + DROP.hold) / DROP.hold) ** 1.45),
      roll: 0,
      aerated: 0,
      speed: G * t,
      under: false,
      done: false,
    };
  }
  const tu = t - tf;
  const v0 = G * tf;
  const k = v0 / DROP.plunge; // drag that stops you within `plunge` metres
  const sink = -DROP.plunge * (1 - Math.exp(-k * tu));
  const rise = smooth(clamp01((tu - DROP.hang) / DROP.floatUp));
  const camY = sink + (hero.camY - sink) * rise;
  const tumble = DROP.pitchImpact + (DROP.pitchUnder - DROP.pitchImpact) * (1 - Math.exp(-tu * 2.2));
  const pitch = tumble + (hero.pitch - tumble) * smooth(clamp01((rise - 0.3) / 0.7));
  return {
    camY,
    pitch,
    roll: 8 * Math.exp(-tu * 1.4) * Math.sin(tu * 4.2), // knocked sideways by the hit, settling
    aerated: Math.exp(-tu * 1.0) * smooth(clamp01(tu / 0.05)), // the white water you punched through
    speed: v0 * Math.exp(-k * tu),
    under: true,
    done: tu > DROP.hang + DROP.floatUp,
  };
}
