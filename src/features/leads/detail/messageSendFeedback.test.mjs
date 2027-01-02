/**
 * Phase C2 / WA-M08: mobile lead chat must not toast success for NOT_SENT or FAILED.
 * Run: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { leadMessageSendFeedback } from './messageSendFeedback.ts';

describe('leadMessageSendFeedback', () => {
  it('toasts success only for a genuine send', () => {
    assert.deepEqual(leadMessageSendFeedback('WHATSAPP', { status: 'SENT' }), {
      ok: true,
      toast: 'Message sent',
    });
    assert.deepEqual(leadMessageSendFeedback('SMS', { status: 'DELIVERED' }), {
      ok: true,
      toast: 'SMS sent',
    });
    assert.deepEqual(leadMessageSendFeedback('WHATSAPP', { status: 'READ' }, 'file'), {
      ok: true,
      toast: 'File sent',
    });
  });

  it('never treats NOT_SENT or FAILED as success', () => {
    assert.deepEqual(
      leadMessageSendFeedback('WHATSAPP', {
        status: 'NOT_SENT',
        error: 'Not sent: outbound disabled on this server (CHANNEL_OUTBOUND is not on)',
      }),
      {
        ok: false,
        error: 'Not sent: outbound disabled on this server (CHANNEL_OUTBOUND is not on)',
      }
    );
    assert.deepEqual(leadMessageSendFeedback('WHATSAPP', { status: 'FAILED', error: 'Meta refused the message' }), {
      ok: false,
      error: 'Meta refused the message',
    });
    assert.equal(leadMessageSendFeedback('WHATSAPP', { status: 'NOT_SENT' }).ok, false);
    assert.equal(leadMessageSendFeedback('WHATSAPP', { status: 'FAILED' }, 'file').ok, false);
  });

  it('does not treat an unknown or sending status as sent', () => {
    assert.equal(leadMessageSendFeedback('WHATSAPP', { status: 'SENDING' }).ok, false);
    assert.equal(leadMessageSendFeedback('WHATSAPP', {}).ok, false);
  });
});
