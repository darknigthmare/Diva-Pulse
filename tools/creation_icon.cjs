#!/usr/bin/env node
// Original mark for Diva Pulse / Créations. Draw from geometry only, in sRGB.
// The two slanted strokes sketch a D around a record and a four-point flash.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {crc32, deflateSync, inflateSync} = require('node:zlib');
const target = path.join(__dirname, '..', 'icons', 'creations');
const clamp = t => Math.max(0, Math.min(1, t));
const mix = (a, b, t) => a.map((n, c) => n + (b[c] - n) * clamp(t));
const square = n => n * n;

function ink(x, y) {
    // All coordinates are in a nominal 256 pt square with a circular safe area.
    const u = x + (y - 128) * 0.21;
    const r2 = square(Math.max(u - 127, 0)) + square(y - 128);
    const flash = Math.sqrt(Math.abs(x - 201) / 26) + Math.sqrt(Math.abs(y - 71) / 30);
    if (flash < 1) return [255, 236, 187];
    const record = square(u - 128) + square(y - 128);
    if (record < square(23)) {
        return mix([255, 169, 144], [255, 72, 140], (y - 109) / 33);
    }
    const bar = u > 64 && u < 96 && Math.abs(y - 128) < 70;
    const arc = u > 107 && r2 < square(70) && r2 > square(39);
    if (bar || (arc && square(x - 201) + square(y - 71) > square(36))) {
        return mix([201, 255, 239], [38, 225, 209], (y - 67) / 123);
    }
    const glow = (dx, dy, r) => square(clamp(1 - (square(x - dx) + square(y - dy)) / square(r)));
    const ground = mix([11, 20, 42], [35, 38, 89], glow(205, 43, 162));
    return mix(ground, [12, 57, 78], glow(55, 202, 132));
}

function raster(size) {
    const samples = 4;
    const stride = 1 + 3 * size;
    const bytes = Buffer.alloc(stride * size);
    for (let row = 0; row < size; row++) {
        let i = row * stride + 1; // PNG row filter 0, unassociated RGB.
        for (let col = 0; col < size; col++) {
            const values = [0, 0, 0];
            for (let n = 0; n < samples * samples; n++) {
                const x = col + (n % samples + 0.5) / samples;
                const y = row + (Math.floor(n / samples) + 0.5) / samples;
                const rgb = ink(x * 288 / size - 16, y * 288 / size - 16);
                // The bright mark must survive every Android mask inside the 80% safe circle.
                if ((rgb[0] > 100 || rgb[1] > 100) &&
                    square(x - size / 2) + square(y - size / 2) > square(size * 0.4)) {
                    throw new Error('Dessin hors du cercle protégé.');
                }
                for (let c = 0; c < 3; c++) values[c] += rgb[c];
            }
            for (const v of values) bytes[i++] = Math.round(v / (samples * samples));
        }
    }
    return bytes;
}

function word(n) {
    const buf = Buffer.alloc(4);
    buf.writeUInt32BE(n);
    return buf;
}

function chunk(tag, data = Buffer.alloc(0)) {
    const content = Buffer.concat([Buffer.from(tag), data]);
    return Buffer.concat([word(data.length), content, word(crc32(content))]);
}

function png(size, compressed) {
    const header = Buffer.concat([word(size), word(size), Buffer.from([8, 2, 0, 0, 0])]);
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
        chunk('sRGB', Buffer.from([0])), chunk('IDAT', compressed), chunk('IEND')]);
}

if (!['--check', '--write'].includes(process.argv[2])) {
    throw new Error('Choisir --check ou --write.');
}
for (const size of [192, 512]) {
    const file = path.join(target, 'icon-' + size + '.png');
    const pixels = raster(size);
    if (process.argv[2] === '--write') {
        fs.mkdirSync(target, {recursive: true});
        fs.writeFileSync(file, png(size, deflateSync(pixels, {level: 9})));
    }
    // zlib may encode the same pixels differently across Node versions.
    const stored = fs.readFileSync(file);
    const offset = stored.indexOf('IDAT');
    const data = stored.subarray(offset + 4, offset + 4 + stored.readUInt32BE(offset - 4));
    if (!png(size, data).equals(stored) ||
        !inflateSync(data, {maxOutputLength: pixels.length}).equals(pixels)) {
        throw new Error('Icône à vérifier ' + file);
    }
    console.log('OK', path.basename(file), stored.length);
}
