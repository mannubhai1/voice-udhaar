import type { Customer, Ledger, MenuItem } from './types';

// The only file that holds literal prices and names (REQ-002.4).

export const PRELOAD_MENU: MenuItem[] = [
  {
    id: 'item-shikanji',
    name: 'shikanji',
    price: 30,
    synonyms: ['shikanjvi', 'शिकंजी', 'शिकन्जी', 'शिकंजि', 'शिकंजवी', 'nimbu pani', 'नींबू पानी'],
  },
  {
    id: 'item-sandwich',
    name: 'sandwich',
    price: 50,
    synonyms: ['सैंडविच', 'सेंडविच', 'सैण्डविच', 'सैन्डविच', 'सैंडविज', 'sandvich', 'sandwitch'],
  },
  {
    id: 'item-cold-coffee',
    name: 'cold coffee',
    price: 60,
    synonyms: ['कोल्ड कॉफी', 'कोल्ड कॉफ़ी', 'कोल्ड काफी', 'कोल्ड कॉफि', 'cold coffe'],
  },
  {
    id: 'item-water',
    name: 'water',
    price: 20,
    synonyms: ['पानी', 'पाणी', 'paani', 'pani'],
  },
];

export const PRELOAD_CUSTOMERS: Customer[] = [
  { id: 'cust-rohan', name: 'Rohan', synonyms: ['रोहन', 'रोहान'] },
  { id: 'cust-rohit', name: 'Rohit', synonyms: ['रोहित'] },
  { id: 'cust-aman', name: 'Aman', synonyms: ['अमन', 'अमान', 'आमन'] },
  { id: 'cust-priya', name: 'Priya', synonyms: ['प्रिया', 'प्रीया'] },
  { id: 'cust-sharma-ji', name: 'Sharma ji', synonyms: ['शर्मा जी', 'शर्माजी', 'शर्मा', 'sharmaji'] },
];

/** Returns a fresh deep copy so callers can never mutate the preload constants. */
export function preloadLedger(): Ledger {
  return {
    version: 1,
    customers: PRELOAD_CUSTOMERS.map((c) => ({ ...c, synonyms: [...c.synonyms] })),
    menu: PRELOAD_MENU.map((m) => ({ ...m, synonyms: [...m.synonyms] })),
    entries: [],
    payments: [],
  };
}
