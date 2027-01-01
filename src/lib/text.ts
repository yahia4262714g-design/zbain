import type { Channel } from './types.ts';

export const CHANNEL_LABEL: Record<Channel, string> = { whatsapp: 'واتساب', instagram: 'انستغرام' };

/**
 * Fill {brand} and {product}. Everything else, including emojis and line breaks, stays untouched.
 * With keepEmpty, a value that is not known yet stays as a placeholder until the form is saved.
 */
export function fillTemplate(body: string, values: { brand?: string; product?: string }, keepEmpty = false): string {
  return body
    .replace(/\{\s*brand\s*\}/gi, () => values.brand?.trim() || '{brand}')
    .replace(/\{\s*product\s*\}/gi, () => values.product?.trim() || (keepEmpty ? '{product}' : 'منتجكم'));
}

export const countChars = (text: string) => Array.from(text).length;

/** Arabic-friendly search key: ignores diacritics, hamza shapes and letter case. */
export function searchKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildAiRequest(input: {
  brand: string;
  product: string;
  title: string;
  channel: Channel;
  notes: string;
  kind: 'first' | 'followup';
}): string {
  const lines = [
    input.kind === 'first'
      ? 'اكتبلي مسج قصير باللهجة الفلسطينية أبعته لصاحب براند عملتله إعلان فيديو مجاني كعيّنة.'
      : 'اكتبلي مسج متابعة قصير باللهجة الفلسطينية لصاحب براند بعتله إعلان فيديو مجاني ولسا ما رد.',
    '',
    `اسم البراند: ${input.brand}`,
  ];
  if (input.product) lines.push(`المنتج: ${input.product}`);
  if (input.title && input.title !== input.product) lines.push(`عنوان الإعلان: ${input.title}`);
  lines.push(`رح أبعته على: ${CHANNEL_LABEL[input.channel]}`);
  if (input.notes.trim()) lines.push(`ملاحظاتي: ${input.notes.trim()}`);
  lines.push(
    '',
    'المطلوب: مسج واحد بس، ودود ومحترم، من 3 لـ 5 أسطر، بدون مبالغة، وبآخره سؤال بسيط يشجّعه يرد. الفيديو رح أبعته بعد المسج مباشرة.',
  );
  return lines.join('\n');
}
