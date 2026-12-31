// The weather, for whoever is at the surface: one handwritten sentence about
// the sea, and beside it the thing you can do to it. Each press builds the wind
// a step further, then lets it drop. The waves, sky, rain, foam and sound all
// follow. Below the surface none of it is felt, which is rather the point.
const SKIES = [
  { says: 'The sea is calm.', does: 'Stir it up', storm: 0 },
  { says: 'A wind is getting up.', does: 'Harder', storm: 0.34 },
  { says: 'It is turning rough.', does: 'Let it break', storm: 0.68 },
  { says: 'Now it is a storm.', does: 'Calm it down', storm: 1 },
];

export function mountWeather(host, ocean, audio) {
  const el = document.createElement('p');
  el.className = 'weather reveal in';
  el.innerHTML = `<span role="status"></span> <button type="button"></button>`;
  host.appendChild(el);
  const [says, does] = el.children;
  let i = 0;
  const apply = () => {
    const w = SKIES[i];
    says.textContent = w.says;
    does.textContent = w.does;
    ocean.setWeather({ storm: w.storm, dir: (52 * Math.PI) / 180 });
    audio.weather?.(w.storm);
  };
  does.addEventListener('click', () => {
    i = (i + 1) % SKIES.length;
    apply();
  });
  apply();
}
