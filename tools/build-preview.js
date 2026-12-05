#!/usr/bin/env node
/*
 * Builds the web preview page: www/index.html with the in-browser demo accounts server (preview/demo.js).
 * The preview is for trying the app in a browser only; app builds use www/ as it is and never include demo.js.
 *
 *   node tools/build-preview.js <output-folder>
 * writes <output-folder>/index.html and <output-folder>/demo.js; serve them alongside the files in www/.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const out = process.argv[2];
if (!out) { console.error('Usage: node tools/build-preview.js <output-folder>'); process.exit(1); }
const root = path.join(__dirname, '..');
let html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
// The preview host serves pages inside its own frame with its own policy, so the app's CSP meta tag is dropped.
html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\s*/, '');
const cfg = '<script src="js/config.js"></script>';
if (!html.includes(cfg)) throw new Error('config.js script tag not found');
html = html.replace(cfg, cfg + '\n<script src="demo.js"></script>');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.copyFileSync(path.join(root, 'preview', 'demo.js'), path.join(out, 'demo.js'));
console.log('Preview written to ' + out);
