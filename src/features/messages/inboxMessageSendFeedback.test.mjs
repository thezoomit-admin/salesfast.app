/**
 * Phase C3.1 / WA-M08: Inbox send feedback follows stored status, not HTTP 200.
 * Run: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { inboxMessageSendFeedback, inboxSendResultOf } from './inboxMessageSendFeedback.ts';

describe('inboxMessageSendFeedback', () => {
  it('treats sent, delivered, and read as successful provider states', () => {
    assert.equal(inboxMessageSendFeedback({ status: 'sent' }).ok, true);
    assert.equal(inboxMessageSendFeedback({ status: 'delivered' }).ok, true);
    assert.equal(inboxMessageSendFeedback({ status: 'read' }, 'file').ok, true);
  });

  it('never treats HTTP-success payloads with not_sent or failed as sent', () => {
    assert.deepEqual(inboxMessageSendFeedback({ status: 'not_sent', error: 'Not sent: outbound disabled' }), {
      ok: false,
      pending: false,
      error: 'Not sent: outbound disabled',
    });
    assert.equal(inboxMessageSendFeedback({ status: 'failed', error: 'Meta refused the message' }).ok, false);
    assert.equal(inboxMessageSendFeedback({ status: 'failed' }).error, 'Could not send the message');
  });

  it('treats queued as pending, not confirmed sent', () => {
    const feedback = inboxMessageSendFeedback({ status: 'queued' });
    assert.equal(feedback.ok, false);
    assert.equal(feedback.pending, true);
    assert.match(feedback.error, /not confirmed/i);
  });

  it('does not treat a missing or malformed status as sent', () => {
    assert.equal(inboxMessageSendFeedback({}).ok, false);
    assert.equal(inboxMessageSendFeedback(null).ok, false);
    assert.equal(inboxMessageSendFeedback({ status: 'ok' }).ok, false);
    assert.equal(inboxMessageSendFeedback({ status: 'SENT' }).ok, true);
  });

  it('reads a wrapped template send payload', () => {
    assert.deepEqual(inboxSendResultOf({ message: { status: 'not_sent', error: 'Not sent' }, sent: 0 }), {
      status: 'not_sent',
      error: 'Not sent',
    });
    assert.equal(inboxMessageSendFeedback(inboxSendResultOf({ message: { status: 'queued' } })).pending, true);
  });

  it('hides secret-looking provider payloads', () => {
    const feedback = inboxMessageSendFeedback({
      status: 'failed',
      error: 'Bearer EAAsecrettoken leaked',
    });
    assert.equal(feedback.ok, false);
    assert.equal(feedback.error, 'Could not send the message');
  });
});
