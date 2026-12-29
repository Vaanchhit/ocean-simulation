// A small panel for comparing looks against your references. It shows while
// developing (npm run dev), or on the live site with ?options in the address.
// Your picks are remembered in this browser only; once you've chosen, the
// defaults below are what everyone else sees.
export const CHOICES = {
  grade: { label: 'Grade', values: { natural: 'Natural', film: 'Film print', bleach: 'Bleach bypass' }, initial: 'film' },
  lens: { label: 'Lens', values: { clean: 'Clean', vintage: 'Vintage' }, initial: 'clean' },
  drown: { label: 'Drowning', values: { subtle: 'Subtle', noticeable: 'Noticeable' }, initial: 'subtle' },
  hud: { label: 'Meter', values: { monitor: 'Camera monitor', dive: 'Dive computer', off: 'Hidden' }, initial: 'monitor' },
  words: { label: 'Drifting words', values: { on: 'On', off: 'Off' }, initial: 'on' },
};

const KEY = 'ocean-options';

export function loadOptions() {
  const o = Object.fromEntries(Object.entries(CHOICES).map(([k, c]) => [k, c.initial]));
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k of Object.keys(o)) if (saved[k] in CHOICES[k].values) o[k] = saved[k];
  } catch {
    /* storage unavailable: use the defaults */
  }
  return o;
}

export function showOptionsPanel() {
  return import.meta.env.DEV || new URLSearchParams(location.search).has('options');
}

export function mountOptions(current, { onChange, onReplay, plate }) {
  const panel = document.createElement('aside');
  panel.className = 'options';
  panel.innerHTML = `
    <button type="button" class="options-toggle" aria-expanded="false">Look options</button>
    <div class="options-body" hidden>
      ${Object.entries(CHOICES)
        .map(
          ([k, c]) => `
        <div class="options-row" role="radiogroup" aria-label="${c.label}">
          <span>${c.label}</span>
          <div>${Object.entries(c.values)
            .map(([v, label]) => `<button type="button" data-k="${k}" data-v="${v}" aria-pressed="${current[k] === v}">${label}</button>`)
            .join('')}</div>
        </div>`,
        )
        .join('')}
      <div class="options-row"><span>Plunge</span><div><em>${plate ? 'Your footage' : 'Simulated (no footage added yet)'}</em></div></div>
      <button type="button" class="options-replay">Replay the drop</button>
    </div>`;
  document.body.appendChild(panel);
  const toggle = panel.querySelector('.options-toggle');
  const body = panel.querySelector('.options-body');
  toggle.addEventListener('click', () => {
    const open = body.hidden;
    body.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  });
  panel.querySelectorAll('[data-k]').forEach((b) =>
    b.addEventListener('click', () => {
      const { k, v } = b.dataset;
      current[k] = v;
      panel.querySelectorAll(`[data-k="${k}"]`).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      try {
        localStorage.setItem(KEY, JSON.stringify(current));
      } catch {
        /* not remembered, still applied */
      }
      onChange({ ...current });
    }),
  );
  panel.querySelector('.options-replay').addEventListener('click', onReplay);
}
