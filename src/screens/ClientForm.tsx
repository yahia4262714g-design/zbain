import { Camera, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { createClient, findClientByInstagram, releaseMedia, updateClient } from '../lib/actions.ts';
import { useData } from '../lib/data.tsx';
import { shrinkImage } from '../lib/cover.ts';
import { cleanInstagram } from '../lib/instagram.ts';
import { saveMedia } from '../lib/media.ts';
import { normalizePhone } from '../lib/phone.ts';
import type { Client } from '../lib/types.ts';
import { guard, showToast } from '../lib/ui.ts';
import { InstagramField, PhoneField } from '../components/fields.tsx';
import { FilePick, StoredImage, useBlobUrl } from '../components/pickers.tsx';
import { Field, Sheet } from '../components/ui.tsx';

export function ClientForm({ client, onClose, onSaved }: { client?: Client; onClose: () => void; onSaved?: (id: string) => void }) {
  const { settings } = useData();
  const [brand, setBrand] = useState(client?.brand ?? '');
  const [instagram, setInstagram] = useState(client?.instagram ?? '');
  const [phone, setPhone] = useState(client?.whatsapp ? `+${client.whatsapp}` : '');
  const [notes, setNotes] = useState(client?.notes ?? '');
  const [logo, setLogo] = useState<File | null>(null);
  const [errors, setErrors] = useState<{ brand?: string; instagram?: string; phone?: string }>({});
  const [saving, setSaving] = useState(false);
  const fix = (field: keyof typeof errors) => setErrors((old) => ({ ...old, [field]: undefined }));
  const logoUrl = useBlobUrl(logo);

  async function save() {
    const username = cleanInstagram(instagram);
    const number = normalizePhone(phone, settings.countryCode);
    const next: typeof errors = {};
    if (!brand.trim()) next.brand = 'اكتب اسم البراند.';
    if (!username) next.instagram = instagram.trim() ? 'اليوزر مش مزبوط. الصق اسم الحساب أو رابط صفحته.' : 'حط يوزر الانستغرام.';
    else if (username !== client?.instagram) {
      const other = await findClientByInstagram(username, client?.id);
      if (other) next.instagram = `هالحساب محفوظ عند ${other.brand}.`;
    }
    if (phone.trim() && !number.ok) next.phone = 'الرقم ناقص أو غلط. كمّله أو امسحه.';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    const id = await guard(async () => {
      const logoId = logo ? await saveMedia('logo', await shrinkImage(logo, 400), 'logo.jpg') : (client?.logoId ?? null);
      const input = { brand: brand.trim(), instagram: username, whatsapp: number.number, notes, logoId };
      if (!client) return createClient(input);
      await updateClient(client.id, input);
      if (logo) await releaseMedia([client.logoId]);
      return client.id;
    });
    setSaving(false);
    if (!id) return;
    showToast(client ? 'انحفظ التعديل' : 'انضاف العميل');
    onClose();
    onSaved?.(id);
  }

  return (
    <Sheet title={client ? 'تعديل العميل' : 'عميل جديد'} onClose={onClose}>
      <div className="grid gap-4">
        <FilePick accept="image/*" label="اختار لوجو" onFiles={(files) => setLogo(files[0])} className="mx-auto flex flex-col items-center gap-2">
          <span className="grid size-22 place-items-center overflow-hidden rounded-full bg-sunken text-muted">
            {logoUrl ? <img src={logoUrl} alt="" className="size-full object-cover" />
              : client?.logoId ? <StoredImage id={client.logoId} className="size-full" /> : <Camera size={26} />}
          </span>
          <span className="text-sm text-accent-ink">{logoUrl || client?.logoId ? 'غيّر اللوجو' : 'ضيف لوجو'}</span>
        </FilePick>
        <Field label="اسم البراند" error={errors.brand}>
          {(id) => <input id={id} className="field" value={brand} onChange={(e) => { setBrand(e.target.value); fix('brand'); }} autoComplete="off" aria-invalid={Boolean(errors.brand)} />}
        </Field>
        <InstagramField value={instagram} onChange={(value) => { setInstagram(value); fix('instagram'); }} error={errors.instagram} />
        <PhoneField value={phone} onChange={(value) => { setPhone(value); fix('phone'); }} error={errors.phone} />
        <Field label="ملاحظات" optional>
          {(id) => <textarea id={id} dir={notes ? 'auto' : 'rtl'} rows={3} className="field resize-none" value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        <button type="button" className="btn btn-main btn-big mt-1" disabled={saving} onClick={() => void save()}>
          {saving ? <LoaderCircle className="animate-spin" size={22} /> : 'احفظ'}
        </button>
      </div>
    </Sheet>
  );
}
