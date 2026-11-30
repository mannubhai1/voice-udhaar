import { describe, expect, it } from 'vitest';
import { renderReply } from '../../src/lang/replies';

describe('REQ-012', () => {
  it('[REQ-012] orderReadback renders exact strings', () => {
    const r = renderReply('orderReadback', {
      customer: 'Rohan',
      itemsText: '2 shikanji',
      amount: 60,
      balance: 160,
    });
    expect(r.text).toBe('Rohan, 2 shikanji, ₹60. Total due ₹160. Is that right?');
    expect(r.spoken).toBe('Rohan, 2 shikanji, 60 rupees. Total due 160 rupees. Is that right?');
  });

  it('[REQ-012] orderReadback appends the quantity-assumed note only when flagged', () => {
    const base = { customer: 'Rohan', itemsText: '1 water', amount: 20, balance: 20 };
    const plain = renderReply('orderReadback', base);
    const noted = renderReply('orderReadback', { ...base, quantityAssumed: true });
    const notFlagged = renderReply('orderReadback', { ...base, quantityAssumed: false });
    expect(notFlagged).toEqual(plain);
    expect(noted.text).toBe(`${plain.text} Assuming quantity 1.`);
    expect(noted.spoken).toBe(`${plain.spoken} Assuming quantity 1.`);
  });
});

describe('REQ-020', () => {
  it('[REQ-020] silence reply is exact', () => {
    const r = renderReply('silence');
    expect(r.text).toBe("Didn't catch that. Tap the mic and try again.");
    expect(r.spoken).toBe(r.text);
  });

  it('[REQ-020] lowConfidence reply is exact', () => {
    const r = renderReply('lowConfidence', { text: 'rohan chai' });
    expect(r.text).toBe('I heard: rohan chai. Is that right?');
  });
});

describe('REQ-021', () => {
  it('[REQ-021] rejected reply is exactly "Please say that again."', () => {
    expect(renderReply('rejected').text).toBe('Please say that again.');
  });

  it('[REQ-021] repeatQuestion reply is exact', () => {
    expect(renderReply('repeatQuestion').text).toBe('Could you say that again?');
  });
});

describe('REQ-025', () => {
  it('[REQ-025] other replies render exact strings', () => {
    expect(renderReply('listening')).toEqual({ text: 'Listening…', spoken: 'Listening' });
    expect(renderReply('balanceReply', { customer: 'Aman', balance: 90 }).text).toBe('Aman owes ₹90 in total.');
    expect(renderReply('paymentReadback', { customer: 'Aman', amount: 50, balance: 40 }).text).toBe(
      'Aman paid ₹50. Total due ₹40. Is that right?',
    );
    expect(renderReply('duplicateWarning', { customer: 'Aman', minutes: 5 }).text).toBe(
      'You added this same order for Aman 5 minutes ago. Add it again?',
    );
    expect(renderReply('newCustomerPrompt').text).toBe('Create a new customer?');
    expect(renderReply('newCustomerReadback', { name: 'Amit' }).text).toBe('Create new customer Amit?');
    expect(renderReply('unknownItem', { menuNames: 'water, sandwich' }).text).toBe(
      "That item isn't on the menu. Available: water, sandwich",
    );
    expect(renderReply('disambiguate', { a: 'Rohan', b: 'Rohit' }).text).toBe('Rohan or Rohit?');
  });

  it('[REQ-025] replies contain no Devanagari', () => {
    for (const key of ['rejected', 'silence', 'listening', 'nothingToRemove', 'askCustomer', 'askAmount'] as const) {
      expect(renderReply(key).text).not.toMatch(/[\u0900-\u097F]/);
    }
  });

  it('[REQ-025] missing params throw in test mode', () => {
    expect(() => renderReply('balanceReply', { customer: 'Aman' } as never)).toThrow(/missing param 'balance'/);
  });
});
