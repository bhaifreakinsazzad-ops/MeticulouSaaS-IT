import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allQaItemsConfirmed,
  createInitialQaState,
  FOUNDER_DELIVERY_QA_ITEMS,
} from './qaChecklist';

test('Founder delivery QA checklist requires every canonical check to be explicitly confirmed', () => {
  const state = createInitialQaState();
  assert.equal(allQaItemsConfirmed(state), false);

  for (const item of FOUNDER_DELIVERY_QA_ITEMS) {
    state[item.key] = true;
  }
  assert.equal(allQaItemsConfirmed(state), true);

  state[FOUNDER_DELIVERY_QA_ITEMS[0].key] = false;
  assert.equal(allQaItemsConfirmed(state), false);
});
