// The weather, for whoever is at the surface. Two controls: how hard the wind
// blows and where it comes from. They drive the wave physics itself; sky, rain,
// foam, sound and the camera all follow from it. Below the waves none of it is
// felt, which is rather the point of the site.
const NAMES = [
  [3, 'Light air'], [6, 'Light breeze'], [10, 'Gentle breeze'], [16, 'Moderate breeze'],
  [21, 'Fresh breeze'], [27, 'Strong breeze'], [33, 'Near gale'], [99, 'Gale'],
];
const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

export function mountWeather(host, ocean, audio) {
  const el = document.createElement('div');
  el.className = 'weather';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Weather at the surface');
  el.innerHTML = `
    <p class="weather-now" id="w-now"></p>
    <label><span>Calm</span><input type="range" id="w-storm" min="0" max="100" value="0" aria-label="Sea state, from calm to storm"><span>Storm</span></label>
    <label><span>Wind from</span><input type="range" id="w-dir" min="0" max="359" value="52" step="1" aria-label="Direction the wind blows from"><i id="w-arrow" aria-hidden="true"></i></label>`;
  host.appendChild(el);
  const storm = el.querySelector('#w-storm');
  const dir = el.querySelector('#w-dir');
  const now = el.querySelector('#w-now');
  const arrow = el.querySelector('#w-arrow');
  const apply = () => {
    const s = storm.value / 100;
    const deg = Number(dir.value);
    const knots = Math.round((4.2 + 14.8 * s) * 1.944);
    const name = NAMES.find(([max]) => knots <= max)[1];
    const from = POINTS[Math.round(deg / 45) % 8];
    now.textContent = `${name}, ${knots} knots`;
    storm.setAttribute('aria-valuetext', `${name}, ${knots} knots`);
    dir.setAttribute('aria-valuetext', from);
    // the camera looks east, into the sunrise, so east is up on the arrow
    arrow.style.transform = `rotate(${deg + 90}deg)`;
    storm.style.setProperty('--v', storm.value + '%');
    dir.style.setProperty('--v', deg / 3.59 + '%');
    ocean.setWeather({ storm: s, dir: (deg * Math.PI) / 180 });
    audio.weather?.(s);
  };
  storm.addEventListener('input', apply);
  dir.addEventListener('input', apply);
  apply();
}
