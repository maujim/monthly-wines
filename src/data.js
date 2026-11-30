// Edit the lineup here; components need no changes. Keep IDs unique and stable.
// color is the short display category (Red, White, Rosé, etc.); style stays on the back label.
// eventName and intro are optional. Omit region/vintage when not supplied.
// label stores MeshGradient props; frame fixes the starting artwork on each reveal.

// /bottle always uses this wine, independently of the event lineup.
export const defaultWine = {
  id: 'wild-hours',
  name: 'Wild Hours',
  color: 'Red',
  style: 'Chilled red',
  region: 'Loire Valley',
  vintage: '2023',
  description: 'A bright, loose-limbed red with nowhere to be. Serve it cool, pass it around, and let the conversation wander.',
  tastingNote: 'Tart cherry, crushed herbs, and a peppery finish.',
  label: { colors: ['#ed7b9f', '#642847', '#ba363b', '#e7b1c4'], frame: 71, distortion: 0.7, swirl: 0.8 },
};

export const collection = {
  title: 'The Cellar',
  eventName: '',
  intro: '',
  wines: [
    { id: 'afterglow', name: 'Afterglow', color: 'White', style: 'Skin-contact white', region: 'Sonoma Coast', vintage: '2024', description: 'For the golden hour that turns into a very long evening. A little wild, wonderfully textured, and happiest with something salty.', tastingNote: 'Apricot skin, orange blossom, and a little sea salt.', label: { colors: ['#ffcf67', '#ec603b', '#8f273f', '#f5b8a4'], frame: 32, distortion: 0.8, swirl: 0.6 } },
    { id: 'late-bloom', name: 'Late Bloom', color: 'Red', style: 'Light-bodied red', region: 'Loire Valley', vintage: '2023', description: 'An easygoing red that takes its time. Fresh fruit and a softly floral edge make it a happy companion for long, lingering dinners.', tastingNote: 'Redcurrant, dried rose, and a little black pepper.', label: { colors: ['#bb5e59', '#642847', '#d29b80', '#edc8a3'], frame: 71, distortion: 0.7, swirl: 0.8 } },
    { id: 'soft-focus', name: 'Soft Focus', color: 'Rosé', style: 'Dry rosé', region: 'Provence', vintage: '2024', description: 'Pale in the glass, generous in spirit. An unhurried rosé for open windows, long lunches, and one more story.', tastingNote: 'White peach, wild strawberry, and pink grapefruit.', label: { colors: ['#f8cbb8', '#e38290', '#e4c37b', '#c76d8c'], frame: 114, distortion: 0.9, swirl: 0.3 } },
    { id: 'field-notes', name: 'Field Notes', color: 'White', style: 'Crisp white', region: 'Willamette Valley', vintage: '2024', description: 'Like taking the scenic route through an orchard. Fresh, green, and quietly surprising, with a clean line of acidity.', tastingNote: 'Green pear, lemon peel, and rain on warm stone.', label: { colors: ['#e7e9a3', '#72946a', '#b6cc8e', '#376b66'], frame: 48, distortion: 0.6, swirl: 0.5 } },
    { id: 'blue-hour', name: 'Blue Hour', color: 'Red', style: 'Velvety red', region: 'Douro Valley', vintage: '2022', description: 'The evening settles in. A deep, soft-edged red that opens slowly and rewards a little attention.', tastingNote: 'Black plum, violet, and a dusting of cocoa.', label: { colors: ['#7183b9', '#323a70', '#b49dcc', '#a4527b'], frame: 93, distortion: 0.9, swirl: 0.7 } },
    { id: 'small-miracle', name: 'Small Miracle', color: 'White', style: 'Sparkling white', region: 'Penedès', vintage: '2024', description: 'No occasion required. Fine bubbles and a bright, joyful finish turn an ordinary little moment into something worth keeping.', tastingNote: 'Yellow apple, toasted brioche, and a squeeze of lime.', label: { colors: ['#f5da85', '#b8cacc', '#da964f', '#f6ecc7'], frame: 153, distortion: 0.7, swirl: 0.4 } },
  ],
};
