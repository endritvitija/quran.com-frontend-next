import fs from 'fs/promises';
import path from 'path';

import type { NextApiRequest, NextApiResponse } from 'next';

type AlbanianWbwRow = Record<'surah_no' | 'ayah_no' | 'word_no', number> & {
  shqip: string;
  arabisht: string;
};

type RequestBody = {
  keys?: string[];
};

type ResponseBody = {
  translations: Record<string, string>;
};

let cachedTranslations: Record<string, string> | null = null;

const buildKey = (surahNo: number, ayahNo: number, wordNo: number) =>
  `${surahNo}:${ayahNo}:${wordNo}`;

const loadAlbanianWbw = async (): Promise<Record<string, string>> => {
  if (cachedTranslations) return cachedTranslations;

  const filePath = path.join(process.cwd(), 'albanian-wbw.json');
  const fileContent = await fs.readFile(filePath, 'utf8');
  const rows = JSON.parse(fileContent) as AlbanianWbwRow[];

  const map: Record<string, string> = {};
  rows.forEach((row) => {
    if (!row?.shqip) return;
    map[buildKey(row.surah_no, row.ayah_no, row.word_no)] = row.shqip;
  });

  cachedTranslations = map;
  return map;
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ResponseBody | { error: string }>,
) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const body = req.body as RequestBody;
    const keys = Array.isArray(body?.keys) ? body.keys : [];
    const allTranslations = await loadAlbanianWbw();

    const translations: Record<string, string> = {};
    keys.forEach((key) => {
      if (allTranslations[key]) translations[key] = allTranslations[key];
    });

    return res.status(200).json({ translations });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to load Albanian word-by-word translations' });
  }
}
