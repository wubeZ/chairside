/** Characters that make a spreadsheet treat a cell as a formula, which could run when opened. */
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: string | number | null | undefined): string {
	let text = value === null || value === undefined ? '' : String(value);
	// A leading apostrophe keeps it as plain text in Excel, Numbers and Google Sheets.
	if (FORMULA_START.test(text)) text = `'${text}`;
	return `"${text.replaceAll('"', '""')}"`;
}

/**
 * A CSV file for spreadsheets. Starts with a byte order mark so Excel reads it as UTF-8, and
 * neutralises anything that could run as a formula.
 */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
	const lines = [header, ...rows].map((row) => row.map(cell).join(','));
	return '﻿' + lines.join('\r\n') + '\r\n';
}

export function csvResponse(filename: string, body: string): Response {
	return new Response(body, {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="${filename}"`,
			'cache-control': 'no-store'
		}
	});
}
