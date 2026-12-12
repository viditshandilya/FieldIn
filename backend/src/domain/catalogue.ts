/** Ready-made choices so venue owners tick boxes instead of typing. Owners can still add a few of their own. */
export const AMENITIES = [
  { id: 'floodlights', label: 'Floodlights', group: 'Playing' },
  { id: 'indoor', label: 'Indoor / covered', group: 'Playing' },
  { id: 'ac', label: 'Air conditioning', group: 'Playing' },
  { id: 'equipment', label: 'Equipment on rent', group: 'Playing' },
  { id: 'coaching', label: 'Coaching available', group: 'Playing' },
  { id: 'scoreboard', label: 'Scoreboard', group: 'Playing' },
  { id: 'parking', label: 'Parking', group: 'Comfort' },
  { id: 'washroom', label: 'Washrooms', group: 'Comfort' },
  { id: 'changing', label: 'Changing rooms', group: 'Comfort' },
  { id: 'shower', label: 'Showers', group: 'Comfort' },
  { id: 'lockers', label: 'Lockers', group: 'Comfort' },
  { id: 'water', label: 'Drinking water', group: 'Comfort' },
  { id: 'seating', label: 'Seating for spectators', group: 'Comfort' },
  { id: 'cafe', label: 'Cafe / canteen', group: 'Food & care' },
  { id: 'firstaid', label: 'First-aid kit', group: 'Food & care' },
  { id: 'cctv', label: 'CCTV', group: 'Safety' },
  { id: 'powerbackup', label: 'Power backup', group: 'Safety' },
  { id: 'wheelchair', label: 'Wheelchair access', group: 'Safety' },
  { id: 'wifi', label: 'Wi-Fi', group: 'Safety' },
] as const;

export const FAQ_PRESETS = [
  { id: 'parking', question: 'Is parking available?', answers: ['Yes, free parking on site', 'Yes, paid parking on site', 'Street parking nearby', 'No parking available'] },
  { id: 'equipment', question: 'Is equipment provided?', answers: ['Yes, free for all players', 'Yes, available on rent at the venue', 'Please bring your own equipment'] },
  { id: 'footwear', question: 'What footwear is allowed?', answers: ['Non-marking sports shoes only', 'Turf shoes or flat sports shoes', 'Any sports footwear', 'Studs are not allowed'] },
  { id: 'lights', question: 'Are floodlights available for evening games?', answers: ['Yes, included in the price', 'Yes, at an extra charge', 'No, daylight only'] },
  { id: 'spectators', question: 'Can friends and family watch?', answers: ['Yes, free entry for spectators', 'Yes, limited seating', 'Players only'] },
  { id: 'food', question: 'Can we bring outside food and drinks?', answers: ['Water and sports drinks only', 'Yes, outside food is allowed', 'Please use our canteen'] },
  { id: 'late', question: 'What if we arrive late?', answers: ['Your slot ends at the booked time', 'We try to extend the slot if the next hour is free'] },
  { id: 'weather', question: 'What happens in bad weather?', answers: ['Indoor venue, not affected', 'Outdoor: we reschedule or you can cancel for a refund', 'Play continues unless it is unsafe'] },
  { id: 'changing', question: 'Are changing rooms and washrooms available?', answers: ['Yes, both are available', 'Washrooms only', 'Neither is available'] },
  { id: 'age', question: 'Is the venue suitable for children?', answers: ['Yes, all ages are welcome', 'Children must be accompanied by an adult', 'Adults only'] },
] as const;

export const amenityLabelById = new Map<string, string>(AMENITIES.map((a) => [a.id, a.label]));
export const faqPresetById = new Map<string, (typeof FAQ_PRESETS)[number]>(FAQ_PRESETS.map((f) => [f.id, f] as const));
