# Tejasav Jain — portfolio

An ocean you fall into. Scrolling is sinking: the surface at dawn, then the
sunlight, twilight and midnight zones, down to the seabed. Built with Vite and
three.js.

```bash
npm install
npm run dev      # http://localhost:5180
npm run build    # static site in dist/
```

## Editing

- **Words, work, links:** `src/content.js` only.
- **The look:** `LOOK`, `LENSES`, `GRADES` in `src/ocean/scene.js`; per-depth light
  in `src/ocean/timeline.js`; sea life counts in `LIFE` (`src/ocean/life.js`);
  the drop in `DROP` (`src/ocean/intro.js`).
- **The sea itself:** `SEA_STATE` and `PATCHES` in `src/ocean/spectrum.js`. Waves are a
  real wind spectrum summed on the GPU, not hand-placed. Wind and calm/storm ranges are
  in `src/ocean/scene.js` (search for "Weather eases"); the control is `src/weather.js`.
- **The camera:** where it hangs at each depth is `POSES` in `src/ocean/prop.js` (`narrow`
  is for phones and tablets). Its splash is a fluid
  simulation filmed along the drop (`public/splash.bin`, played by `plate.js`);
  `splash.js` adds the drops that reach the lens and the far mist, and stands in with a simpler
  splash if that file cannot load. The model is "Camera 01" by
  Rajil Jose Macatangay, Poly Haven, CC0, with the engraved names changed.
- **The opening:** the lens blades are drawn in `src/ocean/iris.js`; the timing (go in,
  snap shut, open on the sea) is `SHUTTER` in `src/ocean/scene.js`.
- **The weather:** the sentences and how hard each one blows are in `src/weather.js`.
- **Reflections:** `uPolar` in `src/ocean/water.js` is a polarising filter (0 to 1);
  `uShimmer` is how much the surface sparkles seen from below.
- **Focus:** `dof` in `timeline.js` blurs the distance; `uSubject` in `scene.js` holds back
  everything round the camera so the eye goes to it.
- **Colour grade:** `GRADES` in `src/ocean/scene.js`; each depth's shadow and light tints are
  `shade` and `light` in `src/ocean/timeline.js`.
- **Lettering:** `src/type.css` (fonts, sizes, notes) and `src/type.js` (titles add
  light to the sea behind them; it tracks the waterline across the name and the camera's
  lamp on the way down). Gilda Display and EB Garamond Italic, both SIL
  Open Font License, are in `src/fonts/`.
- **Touch ripples:** `src/ocean/ripples.js`.
  Rain: `rain.js`. Light shafts: `shafts.js`.
- **The sky** is a photograph: "Umhlanga Sunrise" by Greg Zaal, Poly Haven, CC0
  (`public/sky/`). Swap in your own panorama by replacing both files.
- **Look options panel:** shows in `npm run dev`, or on the live site with
  `?options` in the address. Your picks are remembered in your browser only;
  change the `initial` values in `src/options.js` to make them the defaults.

## Shooting the plunge plate

The fall and the underwater scene are rendered live, but the second around the
impact (white water, the cloud of bubbles) is where real footage beats
anything rendered. If you film it, the site cuts to your clip on impact.

- **Camera:** an action camera (or any waterproof housing), widest lens,
  120 fps or more, locked exposure if possible, 4K or 2.7K.
- **The shot:** camera at eye height, pointing forward and slightly down,
  stepping or jumping feet-first off a ledge 1–3 m above calm water. Early
  morning light matches the site.
- **Keep rolling** until you're 2–3 m under and the bubbles have cleared
  (about 2 s after impact). Do 5–6 takes.
- **Optional:** 5 s of breath bubbles rising past the lens, camera still,
  looking slightly up toward the surface.
- **Edit:** trim to ~0.5 s before impact through ~1.5 s after. Grade toward the
  site's dawn: cool water, warm light. Export H.264 MP4, 1920 wide, no audio,
  under 3 MB.
- **Hook it up:** put it in `public/media/plunge.mp4`, then in
  `src/content.js` set `intro.plunge` to `"/media/plunge.mp4"`, `plungeIn` to
  the second of impact in your clip, and `plungeLength` to how long to show it.

## Putting it online (Vercel)

1. In Vercel, choose **Add New > Project** and import this repository.
2. Leave every setting as it is (`vercel.json` holds them) and press **Deploy**.
   There are no environment variables. Every push to `main` then updates the site.

Before sharing the link, replace the placeholder photos, films, bio, Instagram, Gmail and phone
links in `src/content.js`.

The Blender scenes and the camera's original download are kept out of the repository;
they live only on the computer the site was made on.
