#!/usr/bin/env node
/**
 * Records the README's demo GIF, in light and dark mode, into docs/screenshots: an appointment
 * dragged to a new time on the day calendar, then dragged onto the stylist's next appointment and
 * refused. `npm run screenshots` runs it after taking the screenshots, so the setup is the same:
 * run `npm run db:seed`, start the app with `npm run dev`, then run `npm run screenshots`.
 * It needs ffmpeg.
 *
 * The script moves the appointment back afterwards, so the demo data ends as it started. The GIF
 * is cropped to the calendar, leaving out the date field, which shows the date in the computer's
 * region format (see screenshots.mjs).
 */
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DateTime } from 'luxon';
import { chromium } from '@playwright/test';
import { contextOptions, setTheme, signIn } from './readme-browser.mjs';

const OUT_DIR = 'docs/screenshots';
const VIEWPORT = { width: 1024, height: 720 };
/** The part of the page in the GIF: the calendar, from its hint line down to the toast corner. */
const CROP = { x: 272, y: 172, width: 752, height: 548 };
const FPS = 15;
/** Matches PIXELS_PER_MINUTE on the calendar page. */
const PIXELS_PER_MINUTE = 1.25;
const ZONE = 'America/New_York';
/** Where the pointer waits between drags: the empty space right of the stylist columns. */
const REST = { x: 900, y: 420 };

/**
 * A drawn mouse pointer, because recorded video doesn't show the real one. It follows the mouse
 * that Playwright moves.
 */
const POINTER_SCRIPT = `
	addEventListener('DOMContentLoaded', () => {
		const pointer = document.createElement('div');
		pointer.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2 L3 18 L7.5 13.8 L10.5 20.5 L13.3 19.3 L10.4 12.7 L16.5 12.5 Z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
		Object.assign(pointer.style, {
			position: 'fixed', left: '0', top: '0', zIndex: '2147483647', pointerEvents: 'none',
			transform: 'translate(${REST.x - 3}px, ${REST.y - 2}px)'
		});
		document.body.append(pointer);
		addEventListener('pointermove', (event) => {
			pointer.style.transform = 'translate(' + (event.clientX - 3) + 'px, ' + (event.clientY - 2) + 'px)';
		}, true);
	});
`;

const pause = (page, ms) => page.waitForTimeout(ms);

function raise(message) {
	throw new Error(message);
}

/** Moves the mouse in small, eased steps, so it moves like a person's hand in the video. */
async function glide(page, from, to, ms) {
	const steps = Math.max(2, Math.round(ms / 16));
	for (let step = 1; step <= steps; step++) {
		const t = step / steps;
		const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
		await page.mouse.move(from.x + (to.x - from.x) * eased, from.y + (to.y - from.y) * eased);
		await pause(page, 16);
	}
}

/** Booked appointments on the day view, by stylist column, in time order. */
async function readColumns(page) {
	return page.locator('[data-column-id]').evaluateAll((columns) =>
		columns.map((column) => {
			// The first empty slot's link marks where the day view starts.
			const top = column.querySelector('a[aria-label^="Book "]')?.getBoundingClientRect().top;
			const cards = [...column.querySelectorAll('a[aria-label$=", Booked"]')]
				.map((card) => ({
					label: card.getAttribute('aria-label') ?? '',
					y: card.getBoundingClientRect().top
				}))
				.sort((a, b) => a.y - b.y);
			return { top, cards };
		})
	);
}

/**
 * Finds a day and appointment for the GIF: the first booked appointment in a stylist's column,
 * at least 1 hour 45 minutes after the day view starts, with another appointment after it. It
 * moves to 1 hour after the start, then onto that next appointment.
 */
async function findScene(page) {
	let day = DateTime.now().setZone(ZONE).startOf('day');
	for (let tries = 0; tries < 14; tries++) {
		day = day.plus({ days: 1 });
		await page.goto(`/calendar?date=${day.toISODate()}&view=day`);
		await page.waitForLoadState('networkidle');
		for (const { top, cards } of await readColumns(page)) {
			const [first, next] = cards;
			if (top === undefined || !next) continue;
			if (first.y - top >= 105 * PIXELS_PER_MINUTE) {
				return {
					date: day.toISODate(),
					label: first.label,
					// The name without the time, which changes as the appointment moves.
					who: first.label.split(', ').slice(1).join(', '),
					targetY: top + 60 * PIXELS_PER_MINUTE
				};
			}
		}
	}
	throw new Error('No day in the next two weeks fits the GIF. Run `npm run db:seed` and retry.');
}

/**
 * Drags a card so its top edge lands at `toY`. With `ms`, the pointer glides there from where it
 * rests, takes that long to drag, and goes back to rest after the drop.
 */
async function drag(page, card, toY, ms = 0) {
	const box = (await card.boundingBox()) ?? raise('The appointment is not on the page');
	const start = { x: box.x + box.width / 2, y: box.y + 10 };
	const end = { x: start.x, y: toY + 10 };
	if (ms) {
		await glide(page, REST, start, 600);
		await pause(page, 200);
	} else {
		await page.mouse.move(start.x, start.y);
	}
	await page.mouse.down();
	// A mouse drag starts after a few pixels, so a click still opens the appointment.
	await page.mouse.move(start.x, start.y + 6, { steps: 2 });
	if (ms) await glide(page, { x: start.x, y: start.y + 6 }, end, ms);
	else await page.mouse.move(end.x, end.y, { steps: 10 });
	await page.mouse.up();
	if (ms) await glide(page, end, REST, 400);
}

async function openDay(page, scene) {
	await page.goto(`/calendar?date=${scene.date}&view=day`);
	await page.waitForLoadState('networkidle');
	await page.evaluate(() => document.fonts.ready);
}

/** Crops and scales the recording into a GIF, keeping `seconds` from `from` onwards. */
function toGif(video, from, seconds, out) {
	// palettegen picks the GIF's 256 colours from these frames, and paletteuse maps each frame to
	// them, so the app's colours stay clean instead of banding.
	const filters =
		`fps=${FPS},crop=${CROP.width}:${CROP.height}:${CROP.x}:${CROP.y},split[a][b];` +
		'[a]palettegen=stats_mode=diff[palette];' +
		'[b][palette]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle';
	execFileSync('ffmpeg', [
		...['-y', '-loglevel', 'error'],
		...['-ss', from.toFixed(2), '-t', seconds.toFixed(2), '-i', video],
		...['-vf', filters, '-loop', '0', out]
	]);
}

await mkdir(OUT_DIR, { recursive: true });
const workDir = await mkdtemp(join(tmpdir(), 'chairside-gif-'));
const browser = await chromium.launch();

try {
	// Sign in and choose Downtown once, unrecorded, and reuse the session for each recording.
	const setup = await browser.newContext(contextOptions('light', VIEWPORT));
	const setupPage = await setup.newPage();
	await signIn(setupPage);
	await setupPage.goto('/calendar');
	const downtown = setupPage.getByRole('button', { name: 'Downtown' });
	if (await downtown.count()) {
		await downtown.click();
		await downtown.waitFor({ state: 'detached' });
	}
	const scene = await findScene(setupPage);
	const session = await setup.storageState();
	await setup.close();

	for (const theme of ['light', 'dark']) {
		const context = await browser.newContext({
			...contextOptions(theme, VIEWPORT),
			storageState: session,
			// Videos are recorded at the page's size in CSS pixels, whatever the device scale.
			recordVideo: { dir: workDir, size: VIEWPORT }
		});
		await setTheme(context, theme);
		await context.addInitScript(POINTER_SCRIPT);
		const recordingStarted = Date.now();
		const page = await context.newPage();
		await openDay(page, scene);
		const card = page.getByRole('link', { name: scene.who });
		const original = (await card.boundingBox()) ?? raise('The appointment is not on the page');
		const start = (Date.now() - recordingStarted) / 1000;

		await pause(page, 400);
		await drag(page, card, scene.targetY, 900);
		await page.getByRole('status').filter({ hasText: 'Appointment moved.' }).waitFor();
		await pause(page, 800);

		// Onto the stylist's next appointment, which was right below this one's old place.
		const column = (await readColumns(page)).find(({ cards }) =>
			cards.some(({ label }) => label.endsWith(scene.who))
		);
		const next = column?.cards[1] ?? raise('The next appointment is not on the page');
		await drag(page, card, next.y + 2, 1100);
		await page.getByRole('alert').filter({ hasText: 'already has an appointment' }).waitFor();
		await pause(page, 1600);
		const end = (Date.now() - recordingStarted) / 1000;

		const video = page.video() ?? raise('The page was not recorded');
		await context.close();
		const out = `${OUT_DIR}/calendar-drag-${theme}.gif`;
		toGif(await video.path(), start, end - start, out);
		console.log(out);

		// Put the appointment back where the seed had it.
		const restore = await browser.newContext({
			...contextOptions(theme, VIEWPORT),
			storageState: session
		});
		const restorePage = await restore.newPage();
		await openDay(restorePage, scene);
		await drag(restorePage, restorePage.getByRole('link', { name: scene.who }), original.y);
		await restorePage.getByRole('link', { name: scene.label, exact: true }).waitFor();
		await restore.close();
	}
} finally {
	await browser.close();
	await rm(workDir, { recursive: true, force: true });
}
