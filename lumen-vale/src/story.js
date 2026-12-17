// Narrative, shrine catalogue and level allocation.
export const PUZZLE_TYPES = ['lights', 'slider', 'nonogram', 'pipes', 'horse', 'queens', 'sokoban', 'crillion', 'chess'];
export const TYPE_INFO = {
  lights: { name: 'Lanterns of the Grove', short: 'Lanterns', glyph: 'L' },
  slider: { name: 'The Jammed Gate', short: 'Gate', glyph: 'G' },
  nonogram: { name: 'Woven Glyphs', short: 'Glyphs', glyph: 'W' },
  pipes: { name: 'Aqueduct of the Spring', short: 'Aqueduct', glyph: 'A' },
  horse: { name: 'The Wild Pasture', short: 'Pasture', glyph: 'P' },
  queens: { name: 'Crown of Regions', short: 'Crowns', glyph: 'C' },
  sokoban: { name: 'Stones of the Old Temple', short: 'Stones', glyph: 'S' },
  crillion: { name: 'Orb of Hues', short: 'Orb', glyph: 'O' },
  chess: { name: 'The Checkmate Trials', short: 'Checkmate', glyph: 'K' },
};
// fraction of each type's levels given to regions 0..4 and the Sanctum (5)
const WEIGHTS = [0.14, 0.16, 0.17, 0.17, 0.18, 0.18];
export function allocate(type, nLevels) {
  const cuts = [0]; let acc = 0;
  for (let r = 0; r < 6; r++) { acc += WEIGHTS[r]; cuts.push(r === 5 ? nLevels : Math.max(cuts[r] + 1, Math.round(acc * nLevels))); }
  return [...Array(6)].map((_, r) => [cuts[r], Math.max(cuts[r] + 1, cuts[r + 1])]).map(([a, b]) => [Math.min(a, nLevels - 1), Math.min(b, nLevels)]);
}
const SHRINE_NAMES = [
  ['Aru', 'Bellan', 'Coro', 'Dimma', 'Esk', 'Fennow', 'Gale', 'Hollin', 'Ivo'],
  ['Mossreach', 'Oaken Hush', 'Root Hollow', 'Fernwhistle', 'Briar Lantern', 'Old Bough', 'Thicket Eye', 'Lichen Gate', 'Elderheart'],
  ['Stillwater', 'Heron Isle', 'Glasswade', 'Reedmere', 'Silverbank', 'Moonpool', 'Driftlight', 'Tide Keep', 'Kingfisher'],
  ['Cinderstep', 'Redrock', 'Sunscar', 'Mesa Hearth', 'Dustveil', 'Ochre Spire', 'Kiln', 'Brasswind', 'Emberlook'],
  ['Frostcrown', 'Skyhold', 'Rime Gate', 'Eagle Rest', 'Snowvale', 'Cloudbreak', 'Glacier Eye', 'Windmourn', 'Highmark'],
];
export function shrineName(region, slot) { const n = SHRINE_NAMES[region][slot]; return region === 0 ? n + ' Shrine' : n + ' Shrine'; }

export const WARD_REQ = 6; // shrines needed per region to awaken its Wardstone

export const LINES = {
  intro: [
    ['Lio', 'Oh! You\'re awake. Easy now. You\'ve been asleep a long, long time.'],
    ['Lio', 'I\'m Lio, the last spark of the First Light. While you slept, the Hush crept over the Vale, a grey silence that swallows colour and memory alike.'],
    ['Lio', 'Five Wardstones once held it back. They\'ve all gone dark. Only Dawnmeadow still remembers its colours, and only just.'],
    ['Lio', 'The old shrines around each Wardstone still hold their trials. Solve enough of them and the stone will remember how to shine.'],
    ['Lio', 'Walk with the stick on the left, look by dragging on the right. You can climb almost anything, if your stamina holds. Come, the village is just ahead.'],
  ],
  elder: [
    ['Elder Maren', 'Lio found you, then. Good. I wasn\'t sure the old stories were true.'],
    ['Elder Maren', 'They say a Lamplighter once tended the First Light on the Peak. When the light failed, the Lamplighter vanished... and the Hush began.'],
    ['Elder Maren', 'The Dawnmeadow Wardstone stands just west of the village. Awaken six of the nine shrines around it and it will wake.'],
    ['Elder Maren', 'Rest at the fire if you need to pass the night. And climb the old towers. The motes of light up there will strengthen you.'],
  ],
  ward: [
    [['Lio', 'Listen! The Wardstone is singing. Colour is pouring back into the grass.'], ['Lio', 'And look west. The Hush over Elderwood is thinning. The path is open.'], ['Lio', '...I remember something. A lantern. Your hand on it. You were there, at the Peak.']],
    [['Lio', 'Elderwood breathes again. The trees are whispering your name. Can you hear it?'], ['Lio', 'The mist over Mirrormere to the east is lifting. Follow the road past the village.'], ['Lio', 'I remember more now. The night the Light failed, you climbed the Peak alone to save it.']],
    [['Lio', 'The lake holds a thousand skies again. It\'s beautiful.'], ['Lio', 'Ember Mesa lies far to the north-west, past Elderwood. The Hush there is fading.'], ['Lio', 'You didn\'t fail the Light. You gave it everything you had, and it scattered into the stones. Into me.']],
    [['Lio', 'The mesas glow like coals at sunset. One Wardstone left.'], ['Lio', 'Highwind Peaks, in the far north-east. Bring your warmest courage.'], ['Lio', 'When all five shine, the Sanctum on Lumen Peak will open. The last trials wait there.']],
    [['Lio', 'All five Wardstones are shining! Look up at the Peak!'], ['Lio', 'The Sanctum of First Light is open. Nine trials, the hardest of all. Then we can rekindle the Light, together.']],
  ],
  sanctumOpen: [['Lio', 'Nine pedestals. Nine trials. This is where it ends, or begins.']],
  ending: [
    ['Lio', 'Every pedestal is lit. Can you feel it? The First Light is waking.'],
    ['Lio', 'All this time I thought I was what was left of the Light. But I was only keeping it warm until its Lamplighter came home.'],
    ['Lio', 'The Hush is gone. The Vale remembers every colour, every name, and yours most of all.'],
    ['Lio', 'Thank you, Lamplighter. Stay as long as you like. There\'s always another trial if you want one.'],
  ],
  locked: (name, need) => `The Hush is too thick to pass. Awaken the Wardstone of ${need} first.`,
  villagers: [
    ['Tamsin', ['Have you tried the shrine on the hill? I hear the lanterns inside never stay lit.', 'If you get stuck in a trial, just leave and come back later. The shrines remember where you were up to.']],
    ['Bram', ['My windmill hasn\'t turned right since the Hush came. Maybe you can fix that by fixing everything else.', 'Sprint by holding the boot button. Just don\'t run yourself ragged.']],
    ['Odile', ['When you jump while falling from up high, you can open a glider. Every child in Dawnmeadow knows that.', 'Old ruins are full of handholds. Push into a wall to start climbing.']],
    ['Pip', ['I counted the shrines from the top of the tower once. I got to forty-five and then fell asleep.', 'The horses in the pasture are clever. They always find the gap in the fence.']],
    ['Wren', ['Chess shrines are the worst. The king always slips away from me.', 'They say the Sanctum on the Peak has nine pedestals, one for every kind of trial.']],
  ],
};
