function oneDecimal(n: number): string {
	return String(Math.round(n * 10) / 10);
}

/** A short label for an interval, such as `10 min` or `1.5 mo`. */
export function intervalLabel(days: number): string {
	const minutes = Math.max(1, Math.round(days * 1440));
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.round(days * 24);
	if (hours < 24) return `${hours} h`;
	if (days < 30) return `${Math.round(days)} d`;
	const months = Math.round((days / 30.44) * 10) / 10;
	return months < 12 ? `${months} mo` : `${oneDecimal(days / 365.25)} y`;
}
