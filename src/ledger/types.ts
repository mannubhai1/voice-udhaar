export interface Customer {
  id: string;
  name: string;
  synonyms: string[];
}

export interface MenuItem {
  id: string;
  name: string;
  price: number;
  synonyms: string[];
}

export interface OrderLine {
  menuItemId: string;
  name: string;
  quantity: number;
  unitPrice: number;
}

export type RecordStatus = 'active' | 'deleted';

export interface Entry {
  id: string;
  customerId: string;
  items: OrderLine[];
  amount: number;
  timestamp: number;
  status: RecordStatus;
  deletedAt?: number;
}

export interface Payment {
  id: string;
  customerId: string;
  amount: number;
  timestamp: number;
  status: RecordStatus;
  deletedAt?: number;
}

export interface Ledger {
  version: 1;
  customers: Customer[];
  menu: MenuItem[];
  entries: Entry[];
  payments: Payment[];
}
