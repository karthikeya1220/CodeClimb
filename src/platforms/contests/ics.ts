import type { ContestItem } from './types';

function sanitizeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toIcsUtc(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

function escapeIcsParam(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/"/g, "'");
}

/** UTF-8 octet length of one code point (never splits a multi-byte char). */
function utf8Octets(char: string): number {
  const cp = char.codePointAt(0) ?? 0;
  if (cp < 0x80) return 1;
  if (cp < 0x800) return 2;
  if (cp < 0x10000) return 3;
  return 4;
}

/**
 * RFC 5545 §3.1 content-line folding: lines over 75 octets break with CRLF +
 * one space, and the continuation's leading space counts toward the limit.
 */
export function foldIcsLine(line: string): string {
  const parts: string[] = [];
  let current = '';
  let octets = 0;
  for (const char of line) {
    const size = utf8Octets(char);
    if (octets + size > 75) {
      parts.push(current);
      current = ' ';
      octets = 1;
    }
    current += char;
    octets += size;
  }
  parts.push(current);
  return parts.join('\r\n');
}

/**
 * Builds a standards-compliant iCalendar (RFC 5545) feed for contests.
 * Timestamps are UTC. Invalid rows are skipped; output is deterministic for
 * a given contest list and export time.
 */
export function buildContestsIcs(
  contests: readonly ContestItem[],
  options: { nowMs?: number; calendarName?: string } = {},
): string {
  const nowMs = options.nowMs ?? Date.now();
  const calendarName = options.calendarName ?? 'CodeClimb Contests';
  const dtstamp = toIcsUtc(new Date(nowMs).toISOString()) ?? '19700101T000000Z';

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CodeClimb//Contests//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${sanitizeIcsText(calendarName)}`,
  ];

  for (const contest of contests) {
    if (contest.platform !== 'leetcode') continue;
    const start = toIcsUtc(contest.startAtUtc);
    const end = toIcsUtc(contest.endAtUtc);
    if (!start || !end) continue;
    const uid = `${escapeIcsParam(contest.id)}@codeclimb.app`;

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      `SUMMARY:${sanitizeIcsText(contest.name)}`,
      `DESCRIPTION:${sanitizeIcsText(
        `LeetCode contest · ${Math.round(contest.durationSeconds / 60)} minutes`,
      )}`,
      ...(contest.url ? [`URL:${contest.url}`] : []),
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
