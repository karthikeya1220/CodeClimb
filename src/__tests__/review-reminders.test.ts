import {
  buildDueReviewReminderContent,
  computeNextDailyTrigger,
  dueCountForNextReminder,
} from '@/platforms/reviews/review-reminders';

describe('review reminders', () => {
  it('builds singular and plural due-review content routed to practice', () => {
    expect(buildDueReviewReminderContent(1)).toEqual({
      title: '1 review due today',
      body: 'A short recall pass keeps the pattern fresh.',
      data: { route: '/practice' },
    });
    expect(buildDueReviewReminderContent(5).title).toBe('5 reviews due today');
    expect(buildDueReviewReminderContent(0).title).toBe('1 review due today');
  });

  it('schedules today when the hour is still ahead and tomorrow when it has passed', () => {
    const morning = new Date(2027, 0, 5, 7, 30, 0, 0).getTime();
    const today = computeNextDailyTrigger(9, morning);
    expect(today.getDate()).toBe(5);
    expect(today.getHours()).toBe(9);
    expect(today.getMinutes()).toBe(0);

    const evening = new Date(2027, 0, 5, 21, 0, 0, 0).getTime();
    const tomorrow = computeNextDailyTrigger(9, evening);
    expect(tomorrow.getDate()).toBe(6);
    expect(tomorrow.getHours()).toBe(9);
  });

  it('clamps the hour into a valid 24h range', () => {
    const now = new Date(2027, 0, 5, 12, 0, 0, 0).getTime();
    expect(computeNextDailyTrigger(99, now).getHours()).toBe(23);
    expect(computeNextDailyTrigger(-5, now).getHours()).toBe(0);
  });

  it('counts items due by the next morning fire, including overnight dues', () => {
    const items = [
      { done: false, dueDate: '2027-01-05' }, // due today (before the fire)
      { done: false, dueDate: '2027-01-06' }, // comes due overnight → counted at tomorrow's fire
      { done: false, dueDate: '2027-01-07' }, // after the next fire → not counted
      { done: true, dueDate: '2027-01-05' }, // completed → never counted
    ];
    // 21:00 on Jan 5 → next fire is Jan 6 at 09:00.
    const evening = new Date(2027, 0, 5, 21, 0, 0, 0).getTime();
    expect(dueCountForNextReminder(items, 9, evening)).toBe(2);

    // 07:30 on Jan 5 → next fire is same day, so only today's item counts.
    const morning = new Date(2027, 0, 5, 7, 30, 0, 0).getTime();
    expect(dueCountForNextReminder(items, 9, morning)).toBe(1);
  });
});
