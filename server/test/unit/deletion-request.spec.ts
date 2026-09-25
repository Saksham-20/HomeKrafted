import { deletionRefusalSentence, rupees } from '../../src/rider/deletion-request';

/**
 * R4 — the sentence a refused deletion request carries. Every expected
 * string is written by hand from the rules in `deletion-request.ts`; the
 * requirement being pinned is that the refusal names the *specific* thing
 * (the rupee amount, the delivery) so the rider knows what to do.
 */
const none = { cashBalance: 0, jobsInFlight: 0, pendingPayouts: 0, pendingDeposits: 0 };

describe('rupees', () => {
  it('formats to two places with the symbol', () => {
    expect(rupees(350)).toBe('₹350.00');
    expect(rupees(1234.5)).toBe('₹1234.50');
    expect(rupees(0)).toBe('₹0.00');
  });

  it('formats a credit without a minus sign — the sentence says which direction it is', () => {
    expect(rupees(-40)).toBe('₹40.00');
  });
});

describe('deletionRefusalSentence', () => {
  it('is null when nothing is open', () => {
    expect(deletionRefusalSentence(none)).toBeNull();
  });

  it('names the exact rupee amount when cash is owed', () => {
    const sentence = deletionRefusalSentence({ ...none, cashBalance: 350 }) as string;
    expect(sentence).toContain('₹350.00');
    expect(sentence).toContain('You still owe Homekrafted');
    expect(sentence).toMatch(/deposit it/);
  });

  it('names the amount with paise, not rounded to a rupee', () => {
    expect(deletionRefusalSentence({ ...none, cashBalance: 1234.5 })).toContain('₹1234.50');
  });

  it('does not let float dust in the ledger sum block a rider who owes nothing', () => {
    // 0.1 + 0.2 - 0.3 is 5.55e-17 in floating point, i.e. not zero.
    expect(deletionRefusalSentence({ ...none, cashBalance: 0.1 + 0.2 - 0.3 })).toBeNull();
    expect(deletionRefusalSentence({ ...none, cashBalance: -0.004 })).toBeNull();
  });

  it('says a negative balance is a credit, and to ask support — it is not a debt', () => {
    const sentence = deletionRefusalSentence({ ...none, cashBalance: -40 }) as string;
    expect(sentence).toContain('₹40.00 in credit');
    expect(sentence).toContain('ask support');
    expect(sentence).not.toContain('You still owe');
  });

  it('names a single delivery in progress', () => {
    const sentence = deletionRefusalSentence({ ...none, jobsInFlight: 1 }) as string;
    expect(sentence).toContain('You have a delivery in progress');
  });

  it('counts several deliveries', () => {
    const sentence = deletionRefusalSentence({ ...none, jobsInFlight: 2 }) as string;
    expect(sentence).toContain('You have 2 deliveries in progress');
  });

  it('names a pending deposit, singular and plural', () => {
    expect(deletionRefusalSentence({ ...none, pendingDeposits: 1 })).toContain('A cash deposit you sent is still being checked');
    expect(deletionRefusalSentence({ ...none, pendingDeposits: 3 })).toContain('3 cash deposits you sent are still being checked');
  });

  it('names a pending payout, singular and plural', () => {
    expect(deletionRefusalSentence({ ...none, pendingPayouts: 1 })).toContain('A payout is still waiting to be paid to you');
    expect(deletionRefusalSentence({ ...none, pendingPayouts: 2 })).toContain('2 payouts are still waiting to be paid to you');
  });

  it('reports every open item at once, delivery first, then cash, deposit and payout — so nobody fixes one and is refused for another', () => {
    const sentence = deletionRefusalSentence({
      cashBalance: 500,
      jobsInFlight: 1,
      pendingPayouts: 1,
      pendingDeposits: 1,
    }) as string;
    const at = (needle: string) => sentence.indexOf(needle);
    expect(at('delivery in progress')).toBeGreaterThan(-1);
    expect(at('delivery in progress')).toBeLessThan(at('₹500.00'));
    expect(at('₹500.00')).toBeLessThan(at('cash deposit you sent'));
    expect(at('cash deposit you sent')).toBeLessThan(at('payout is still waiting'));
  });

  it('opens by saying the account cannot be closed yet and closes by saying to ask again', () => {
    const sentence = deletionRefusalSentence({ ...none, cashBalance: 10 }) as string;
    expect(sentence.startsWith('We can’t start closing your account yet.')).toBe(true);
    expect(sentence.endsWith('Then ask again.')).toBe(true);
  });
});
