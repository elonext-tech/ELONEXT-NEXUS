import { writeFileSync } from 'node:fs';
import { openapi } from './src/index.ts';
writeFileSync(new URL('./openapi.json', import.meta.url), JSON.stringify(openapi, null, 1) + '\n');
