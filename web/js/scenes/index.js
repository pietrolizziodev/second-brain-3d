import space from './space.js';
import structures from './structures.js';

export const GROUPS = [{ name: 'Space', scenes: space }, { name: 'Structures', scenes: structures }];
export const SCENES = GROUPS.flatMap((g) => g.scenes);
