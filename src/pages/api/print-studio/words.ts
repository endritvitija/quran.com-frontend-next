import fs from 'fs/promises';
import path from 'path';

import type { NextApiRequest, NextApiResponse } from 'next';

import { readSource, Word, ref } from '@/components/PrintStudio/engine/source';
import lines from '@/data/print-lines.json';
import codes from '@/data/print-v2.json';
import counts from '@/data/print-verse-counts.json';

let loaded: Promise<Word[]> | undefined;
const source = async () =>
  readSource(
    JSON.parse(await fs.readFile(path.join(process.cwd(), 'albanian-wbw.json'), 'utf8')),
    lines,
    counts,
    codes,
  );
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') return res.status(405).end();
  const { from = 1001, to = 114006, offset = 0 } = req.query;
  if (![from, to, offset].every((v) => Number.isInteger(Number(v)) && Number(v) >= 0)) {
    return res.status(400).end();
  }
  try {
    loaded = loaded || source();
    const all = await loaded;
    const words = all.filter((w) => ref(w) >= Number(from) && ref(w) <= Number(to));
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.json({
      total: words.length,
      words: words.slice(Number(offset), Number(offset) + 3000),
    });
  } catch (e) {
    loaded = undefined;
    return res.status(422).json({ error: (e as Error).message });
  }
}
