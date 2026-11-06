import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Field from './Field.svelte';

describe('Field', () => {
	it('links the label and marks a valid input as valid', async () => {
		render(Field, { label: 'Email', name: 'email' });

		const input = page.getByLabelText('Email');
		await expect.element(input).toBeInTheDocument();
		await expect.element(input).not.toHaveAttribute('aria-invalid');
	});

	it('exposes an error to assistive technology', async () => {
		render(Field, { label: 'Email', name: 'email', error: 'Enter a valid email address.' });

		const input = page.getByLabelText('Email');
		await expect.element(input).toHaveAttribute('aria-invalid', 'true');
		await expect.element(input).toHaveAccessibleDescription('Enter a valid email address.');
	});
});
