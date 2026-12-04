/**
 * Vercel entry point: the whole Express API as one serverless function
 * (vercel.json sends every /api/* request here).
 *
 * Vercel functions have no persistent disk, so the database lives in memory:
 * each new instance loads the official spots and the demo (about 0.1 s), and
 * sessions sent meanwhile live as long as that instance. Enough for the
 * jury's demo; a real deployment would use a hosted database.
 */
import { openDatabase } from '../back-end/src/db/connection.js';
import { createApp } from '../back-end/src/app.js';

const { app } = createApp({ db: openDatabase(':memory:') });

export default app;
