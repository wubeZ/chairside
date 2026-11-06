import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';
import { DATABASE_URL } from '$app/env/private';

if (!DATABASE_URL) throw new Error('DATABASE_URL is not set');

const client = postgres(DATABASE_URL);

export const db = drizzle(client, { schema });

// Open connections would otherwise keep the server running after it's told to stop.
process.on('sveltekit:shutdown', () => client.end({ timeout: 5 }));
