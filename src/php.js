// PHP projects: which PHP, which database, which folder is the site. The survey's facts go in, a first recipe comes out. No AI here.
import path from 'node:path';
import { mongoFor, mysqlFor, postgresFor, schemaFix } from './services.js';
import { nodeFor } from './recipe.js';

// [first day most projects had moved to it, line]. 5.4 is the oldest with a web server of its own, and runs most of what was written for 5.2 and 5.3.
export const PHP_BY_DATE = [['2000-01-01', '5.4'], ['2014-03-01', '5.5'], ['2015-03-01', '5.6'], ['2016-06-01', '7.0'], ['2017-03-01', '7.1'], ['2018-03-01', '7.2'], ['2019-03-01', '7.3'], ['2020-03-01', '7.4'], ['2021-06-01', '8.0'], ['2022-04-01', '8.1'], ['2023-04-01', '8.2'], ['2024-04-01', '8.3'], ['2025-04-01', '8.4']];
export const PHPS = PHP_BY_DATE.map((x) => x[1]);
const num = (v) => Number(v);

