import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { retargetSubmachines } from '../../src/util';
import { root } from './harness';

describe('retargetSubmachines (a machine renamed after its name)', () => {
  const order = readFileSync(join(root, 'examples', 'Order.fsm'), 'utf8');

  it('points the submachine paths that lead to the renamed file to its new name, the rest unchanged', () => {
    const out = retargetSubmachines(order, '/w/Order.fsm', '/w/Payment.fsm', '/w/Checkout.fsm');
    assert.equal(out, order.replace('"submachine": "Payment.fsm"', '"submachine": "Checkout.fsm"'));
  });

  it("resolves the paths from the referencing file's folder", () => {
    const text = '{"states": [{"submachine": "../lib/./Payment.fsm"}, {"submachine": "Payment.fsm"}]}';
    assert.equal(
      retargetSubmachines(text, '/w/app/Order.fsm', '/w/lib/Payment.fsm', '/w/lib/Pay.fsm'),
      '{"states": [{"submachine": "../lib/Pay.fsm"}, {"submachine": "Payment.fsm"}]}',
    );
  });

  it('leaves a file that uses another machine as it is', () => {
    assert.equal(retargetSubmachines(order, '/w/Order.fsm', '/w/Other.fsm', '/w/Checkout.fsm'), order);
    assert.equal(retargetSubmachines(order, '/elsewhere/Order.fsm', '/w/Payment.fsm', '/w/Checkout.fsm'), order);
  });

  it('matches Windows paths whose drive letters differ in case', () => {
    const out = retargetSubmachines(order, '/c:/w/Order.fsm', '/C:/w/Payment.fsm', '/C:/w/Checkout.fsm');
    assert.equal(out, order.replace('"submachine": "Payment.fsm"', '"submachine": "Checkout.fsm"'));
  });

  it('reads escapes in the path, and changes no documentation that quotes one', () => {
    const text = '{"documentation": "\\"submachine\\": \\"Payment.fsm\\"", "submachine": "Pay\\u006dent.fsm"}';
    assert.equal(retargetSubmachines(text, '/w/Order.fsm', '/w/Payment.fsm', '/w/Checkout.fsm'), '{"documentation": "\\"submachine\\": \\"Payment.fsm\\"", "submachine": "Checkout.fsm"}');
  });
});
