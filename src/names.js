// Public names are drawn from these lists, so nobody can post anything rude or personal on the board.
export const FIRST = ['Unskippable', 'Limited', 'Sponsored', 'Premium', 'Suspicious', 'Clickable', 'Untested', 'Free', 'Bonus', 'Deluxe', 'Pixelated', 'Certified', 'Mildly', 'Turbo', 'Allegedly', 'Lucky', 'Offline', 'Refundable', 'Legendary', 'Buffering', 'Discount', 'Exclusive', 'Muted', 'Viral'];
export const LAST = ['Otter', 'Badger', 'Gremlin', 'Walrus', 'Falcon', 'Biscuit', 'Moose', 'Pickle', 'Cactus', 'Raccoon', 'Yeti', 'Noodle', 'Penguin', 'Wizard', 'Hamster', 'Toaster', 'Narwhal', 'Goblin', 'Lobster', 'Waffle', 'Panda', 'Robot', 'Turnip', 'Viking'];
const COUNT = FIRST.length * LAST.length * 90;
export const nameOf = id => `${FIRST[id % FIRST.length]} ${LAST[Math.floor(id / FIRST.length) % LAST.length]} ${10 + Math.floor(id / FIRST.length / LAST.length)}`;
export const validName = id => Number.isInteger(id) && id >= 0 && id < COUNT;
export const randomName = () => Math.floor(Math.random() * COUNT);
