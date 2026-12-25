import {readFileSync} from 'node:fs';
export const initialArchive=JSON.parse(readFileSync(new URL('./private/archive.json',import.meta.url),'utf8'));
