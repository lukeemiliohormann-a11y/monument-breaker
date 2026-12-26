// Rechnet die HDR-Himmel in ein 8-Bit-Zwischenbild um: v / (1 + v), davon die Wurzel. Aufruf: node scripts/himmel.mjs <ziel>
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const LOW = -6, HIGH = 12;
for (const name of ['evening_road_01_puresky', 'kloofendal_48d_partly_cloudy_puresky']) {
  const file = readFileSync(`quellen/himmel/${name}.hdr`), loader = new HDRLoader();
  loader.type = THREE.FloatType;
  const { width, height, data } = loader.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
  const rows = Math.ceil((height * (90 - LOW)) / 180), out = Buffer.alloc(width * rows * 3);
  for (let i = 0; i < width * rows; i++) for (let c = 0; c < 3; c++) {
    const v = Math.min(HIGH, data[4 * i + c]);
    out[3 * i + c] = Math.round(255 * Math.sqrt(v / (1 + v)));
  }
  writeFileSync(`${process.argv[2]}/${name}.${width}x${rows}.raw`, out);
}
