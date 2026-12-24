import { describe, expect, it } from 'vitest';
import { headline, shareText, timeText, workloadText } from '../src/dashboard/dashboardText';

describe('headline', () => {
	it('says how many reviews there are to do', () => {
		expect(headline({ due: 12, fresh: 19 })).toBe('31 reviews to do');
		expect(headline({ due: 0, fresh: 1 })).toBe('1 review to do');
		expect(headline({ due: 0, fresh: 0 })).toBe('Nothing to review right now');
	});
});

describe('workloadText', () => {
	it('splits that number up and says what is coming', () => {
		expect(workloadText({ due: 12, fresh: 19, tomorrow: 4, week: 30 })).toBe('12 due, 19 new. Coming up: 4 tomorrow, 30 in the next 7 days.');
	});

	it('leaves out what there is none of', () => {
		expect(workloadText({ due: 0, fresh: 0, tomorrow: 0, week: 3 })).toBe('Coming up: 0 tomorrow, 3 in the next 7 days.');
		expect(workloadText({ due: 0, fresh: 2, tomorrow: 0, week: 0 })).toBe('0 due, 2 new.');
		expect(workloadText({ due: 0, fresh: 0, tomorrow: 0, week: 0 })).toBe('');
	});
});

describe('timeText', () => {
	it('gives minutes, and hours once there are some', () => {
		const MIN = 60_000;
		expect([0, 5_000, 29.6 * MIN, 59.4 * MIN].map(timeText)).toEqual(['0 min', '1 min', '30 min', '59 min']);
		expect([59.6 * MIN, 200 * MIN, 119 * MIN].map(timeText)).toEqual(['1 h', '3.3 h', '2 h']);
	});
});

describe('shareText', () => {
	it('rounds to whole percents, but not up to all or down to none', () => {
		expect([0, 0.004, 0.905, 0.998, 1].map(shareText)).toEqual(['0%', '1%', '91%', '99%', '100%']);
	});

	it('has a dash if there is nothing to go by', () => {
		expect(shareText(null)).toBe('–');
	});
});
