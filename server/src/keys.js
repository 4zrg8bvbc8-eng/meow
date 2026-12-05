/* Prints a fresh pair of encryption keys for .env. Keep them secret and backed up: without them the data can't be read. */
'use strict';
const crypto = require('node:crypto');
console.log('EKIGO_DATA_KEY=' + crypto.randomBytes(32).toString('base64'));
console.log('EKIGO_DATA_KEY_ID=1');
console.log('EKIGO_INDEX_KEY=' + crypto.randomBytes(32).toString('base64'));
