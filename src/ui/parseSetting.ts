/** Reads a tag from a text field, with or without its `#`. */
export function parseTag(value: string): string {
	return value.trim().replace(/^#/, '');
}

/** Reads a list separated by commas. */
export function parseList(value: string): string[] {
	return value
		.split(',')
		.map((v) => v.trim())
		.filter((v) => v !== '');
}
