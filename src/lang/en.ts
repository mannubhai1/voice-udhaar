import type { LanguagePack } from './types';

// English pack. REQ-007, REQ-009, REQ-010.
export const en: LanguagePack = {
  code: 'en',
  numberWords: {
    one: 1, two: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    twenty: 20, thirty: 30, forty: 40, fifty: 50,
    sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  },
  numberMultipliers: {
    hundred: 100,
  },
  devanagariDigits: {},
  commands: {
    yes: ['yes', 'yeah', 'yep', 'correct', 'right'],
    no: ['no', 'nope', 'wrong'],
    delete: ['delete', 'remove', 'undo'],
    balanceQuery: ['balance', 'how much due', 'how much pending', 'how much'],
    paymentVerb: ['paid', 'gave', 'pays'],
    newCustomer: ['new customer'],
    addMenu: ['add to menu', 'add menu', 'menu add', 'to menu'],
    addOrder: ['add', 'order'],
    cancel: ['cancel'],
  },
  connectors: ['and', ','],
  currencyUnits: ['rupees', 'rupee', 'rs', '₹'],
  fillerWords: ['for', 'to', 'in', 'on', 'the', 'of', 'account', 'name', 'does', 'owe', 'owes', 'is', 'due', 'please'],
};
