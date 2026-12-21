import test from 'node:test';
import assert from 'node:assert/strict';
import { formatBusinessDate } from '../../../systemAI/services/companyClock.js';

test('el día comercial cambia a medianoche local y no en UTC', () => {
    assert.equal(formatBusinessDate(new Date('2026-12-20T04:59:59Z'), 'America/Bogota'), '2026-12-19');
    assert.equal(formatBusinessDate(new Date('2026-12-20T05:00:00Z'), 'America/Bogota'), '2026-12-20');
});

test('respeta el horario de verano', () => {
    assert.equal(formatBusinessDate(new Date('2026-07-01T03:30:00Z'), 'America/New_York'), '2026-06-30');
    assert.equal(formatBusinessDate(new Date('2026-07-01T04:30:00Z'), 'America/New_York'), '2026-07-01');
});
