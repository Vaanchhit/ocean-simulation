// Everything the site says and shows. Edit this file only; no other code
// needs to change when you add or remove work.
//
// Images / posters: put files in public/work/ and reference them as
// "/work/your-file.jpg". Leave `image` empty to show a placeholder frame.
export const content = {
  name: 'Tejasav Jain',
  roles: ['Photographer', 'Filmmaker', 'Visual Editor'],
  tagline: 'Images and films with depth. Scroll, and sink into the work.',

  // The drop into the water when someone arrives. If you film your own plunge
  // (see README), put the clip in public/media/ and set plunge to its path,
  // e.g. "/media/plunge.mp4". plungeIn = seconds into the clip where you hit
  // the water; plungeLength = how long to show it before the scene takes over.
  intro: { plunge: '', plungeIn: 0, plungeLength: 1.4 },

  // Words from the craft that drift up past you in the deep.
  ideas: ['light', 'frame', 'colour', 'motion', 'the cut', 'silence', 'story', 'grain'],

  photography: {
    title: 'Stills',
    // the small line under each heading ties the depth to the work
    note: 'Up here everything is lit by the sun. So is every photograph.',
    intro: 'Portraits, places and quiet moments. Shot on location, in whatever light the day gives.',
    items: [
      { title: 'Project title', place: 'Location', year: '2026', shape: 'tall', image: '' },
      { title: 'Project title', place: 'Location', year: '2026', shape: 'wide', image: '' },
      { title: 'Project title', place: 'Location', year: '2025', shape: 'tall', image: '' },
      { title: 'Project title', place: 'Location', year: '2025', shape: 'wide', image: '' },
      { title: 'Project title', place: 'Location', year: '2025', shape: 'tall', image: '' },
    ],
  },

  film: {
    title: 'Motion',
    note: 'The light thins out, and movement takes over.',
    intro: 'Short films, brand stories and music videos, from first treatment to final frame.',
    items: [
      { title: 'Film title', role: 'Director and cinematographer', runtime: '00:00', year: '2026', image: '', link: '' },
      { title: 'Film title', role: 'Director and editor', runtime: '00:00', year: '2025', image: '', link: '' },
      { title: 'Film title', role: 'Cinematographer', runtime: '00:00', year: '2025', image: '', link: '' },
    ],
  },

  editing: {
    title: 'The cut & the grade',
    note: 'No sunlight reaches this deep. Every colour down here is made by hand.',
    intro: 'Editing, colour and retouching. Drag the handle to compare a frame before and after.',
    before: '', // e.g. "/work/grade-before.jpg"
    after: '', // e.g. "/work/grade-after.jpg"
    services: ['Film editing', 'Colour grading', 'Photo retouching', 'Titles & motion'],
  },

  about: {
    title: 'About',
    note: 'Everything that sinks ends up here. So did you.',
    bio: [
      'A short paragraph about you goes here: where you are based, what you like to shoot, and who you have worked with.',
      'A second line for how you work, or what you are looking for next.',
    ],
    // PLACEHOLDERS: put the real handle, address and number here. In a phone
    // link use only the digits, with the country code.
    contact: [
      { label: 'Instagram', text: '@yourhandle', url: 'https://www.instagram.com/' },
      { label: 'Gmail', text: 'yourname@gmail.com', url: 'mailto:yourname@gmail.com' },
      { label: 'Phone', text: '+91 00000 00000', url: 'tel:+910000000000' },
    ],
  },
};
