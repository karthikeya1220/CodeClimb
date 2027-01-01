import { evaluateRoadmapProgress, PATTERN_ROADMAP } from '@/data/roadmap';
import { CURATED_SHEETS, getCuratedSheet } from '@/data/sheets';

describe('Curated problem sheets', () => {
  it('exposes the four interview sheets with unique slugs', () => {
    expect(CURATED_SHEETS.map((sheet) => sheet.id)).toEqual([
      'blind75',
      'neetcode150',
      'topInterview150',
      'grind75',
    ]);

    const expectedCounts: Record<string, number> = {
      blind75: 75,
      neetcode150: 150,
      topInterview150: 150,
      grind75: 157,
    };
    for (const sheet of CURATED_SHEETS) {
      expect(sheet.slugs.length).toBe(expectedCounts[sheet.id]);
      expect(new Set(sheet.slugs).size).toBe(sheet.slugs.length);
      expect(sheet.slugs.every((slug) => /^[a-z0-9-]+$/.test(slug))).toBe(true);
    }
  });

  it('finds a sheet by id and includes the classic two sum slug', () => {
    const blind = getCuratedSheet('blind75');
    expect(blind?.slugs).toContain('two-sum');
    expect(blind?.slugs).toContain('valid-parentheses');
    expect(getCuratedSheet(null)).toBeNull();
  });

  it('extends the roadmap with heaps, tries, backtracking, intervals, and bit math', () => {
    const ids = PATTERN_ROADMAP.map((pattern) => pattern.id);
    for (const id of ['heaps', 'tries', 'backtracking', 'intervals', 'bit-math']) {
      expect(ids).toContain(id);
    }

    const progress = evaluateRoadmapProgress(['merge-intervals', 'single-number'], []);
    const intervals = progress.find((entry) => entry.pattern.id === 'intervals');
    const bitMath = progress.find((entry) => entry.pattern.id === 'bit-math');
    expect(intervals?.solvedCount).toBe(1);
    expect(bitMath?.solvedCount).toBe(1);
  });
});
