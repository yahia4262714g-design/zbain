import { Clapperboard, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createAd, createClient, createSend, releaseMedia, updateAd, updateClient } from '../lib/actions.ts';
import { useData } from '../lib/data.tsx';
import { cleanInstagram } from '../lib/instagram.ts';
import { isVideo, makeCover, saveMedia } from '../lib/media.ts';
import { formatPhone, normalizePhone } from '../lib/phone.ts';
import { IN_CLAUDE } from '../lib/platform.ts';
import { navigate } from '../lib/router.ts';
import { updateSettings } from '../lib/settings.ts';
import { buildAiRequest, fillTemplate, searchKey } from '../lib/text.ts';
import { readTyped, useKeepTyped } from '../lib/typed.ts';
import type { Client } from '../lib/types.ts';
import { guard, showToast } from '../lib/ui.ts';
import { InstagramField, MessageBox, PhoneField, PlanPicker } from '../components/fields.tsx';
import { Avatar, Cover } from '../components/parts.tsx';
import { FilePick, PickedPreview, useBlobUrl, usePicked, type Picked } from '../components/pickers.tsx';
import { Field, ScreenHeader, Switch } from '../components/ui.tsx';

/** Store the picked files. With coverOnly the video stays in Photos and only its picture is kept. */
export async function storePicked(picked: Picked | null, coverOnly: boolean) {
  const saved: { videoId: string | null; coverId: string | null } = { videoId: null, coverId: null };
  if (!picked) return saved;
  try {
    const cover = picked.cover ?? (picked.working ? await makeCover(picked.file) : null);
    if (cover) saved.coverId = await saveMedia('cover', cover, 'cover.jpg');
    if (picked.video && !coverOnly && !IN_CLAUDE) saved.videoId = await saveMedia('video', picked.file, picked.file.name);
    return saved;
  } catch (error) {
    await releaseMedia([saved.coverId, saved.videoId]);
    throw error;
  }
}

interface Typed {
  brand: string;
  instagram: string;
  phone: string;
  product: string;
  message: string;
  plannedAt: number | null;
}

export function QuickAdd({ draftId, clientId }: { draftId: string | null; clientId: string | null }) {
  const data = useData();
  const { settings, clients } = data;
  const draft = draftId ? data.adById.get(draftId) : undefined;
  const preset = clientId ? data.clientById.get(clientId) : undefined;

  const { picked, pick, clear } = usePicked();
  const [many, setMany] = useState<File[] | null>(null);
  const screen = `new/${draftId ?? ''}/${clientId ?? ''}`;
  const [typed] = useState(() => readTyped<Typed>(screen));
  const [brand, setBrand] = useState(typed.brand ?? preset?.brand ?? draft?.title ?? '');
  const [instagram, setInstagram] = useState(typed.instagram ?? preset?.instagram ?? '');
  const [phone, setPhone] = useState(typed.phone ?? (preset?.whatsapp ? `+${preset.whatsapp}` : ''));
  const [product, setProduct] = useState(typed.product ?? draft?.product ?? '');
  const [message, setMessage] = useState(typed.message ?? '');
  const [plannedAt, setPlannedAt] = useState<number | null>(typed.plannedAt ?? null);
  useKeepTyped(screen, { brand, instagram, phone, product, message, plannedAt } satisfies Typed);
  const [coverOnly, setCoverOnly] = useState(settings.coverOnly);
  const [errors, setErrors] = useState<{ brand?: string; instagram?: string; phone?: string }>({});
  const [saving, setSaving] = useState(false);
  const fix = (field: keyof typeof errors) => setErrors((old) => ({ ...old, [field]: undefined }));

  const username = cleanInstagram(instagram);
  const known = clients.find((c) => username && c.instagram === username);
  const search = searchKey(brand);
  const matches = known || !search ? [] : clients.filter((c) => !c.archived && searchKey(c.brand).includes(search)).slice(0, 3);

  function useClient(client: Client) {
    setBrand(client.brand);
    setInstagram(client.instagram);
    setPhone(client.whatsapp ? `+${client.whatsapp}` : '');
    setErrors({});
  }

  function pickFiles(files: File[]) {
    const videos = files.filter(isVideo);
    if (videos.length > 1) setMany(videos);
    else void pick(files[0]);
  }

  async function save(then: 'list' | 'send') {
    const number = normalizePhone(phone, settings.countryCode);
    const next: typeof errors = {};
    if (!brand.trim()) next.brand = 'اكتب اسم البراند.';
    if (!username) next.instagram = instagram.trim() ? 'اليوزر مش مزبوط. الصق اسم الحساب أو رابط صفحته.' : 'حط يوزر الانستغرام.';
    if (phone.trim() && !number.ok) next.phone = 'الرقم ناقص أو غلط. كمّله أو امسحه.';
    setErrors(next);
    if (Object.keys(next).length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setSaving(true);
    const sendId = await guard(async () => {
      const media = await storePicked(picked, coverOnly);
      try {
        const whatsapp = number.number;
        const client = known
          ? known.id
          : await createClient({ brand: brand.trim(), instagram: username, whatsapp, notes: '', logoId: null });
        // Same Instagram account: add the ad to that client and only fill what was missing.
        if (known && whatsapp && known.whatsapp !== whatsapp) await updateClient(known.id, { whatsapp });
        const fields = { clientId: client, product: product.trim() };
        let adId: string;
        if (draft) {
          adId = draft.id;
          await updateAd(draft.id, {
            ...fields, title: '',
            ...(media.coverId ? { coverId: media.coverId } : {}),
            ...(media.videoId ? { videoId: media.videoId } : {}),
          });
          if (picked) await releaseMedia([draft.coverId, media.videoId ? draft.videoId : null]);
        } else {
          adId = await createAd({
            ...fields, ...media, title: '', kind: 'free', madeAt: Date.now(), cost: null, notes: '', imageIds: [],
          });
        }
        const hasPhone = Boolean(whatsapp || known?.whatsapp);
        return await createSend({
          clientId: client, adId, channel: hasPhone ? 'whatsapp' : 'instagram', plannedAt,
          message: fillTemplate(message, { brand, product }),
        });
      } catch (error) {
        await releaseMedia([media.coverId, media.videoId]);
        throw error;
      }
    });
    setSaving(false);
    if (!sendId) return;
    if (coverOnly !== settings.coverOnly) void updateSettings({ coverOnly });
    if (then === 'send') navigate(`send/${sendId}`, { replace: true });
    else {
      showToast('انحفظ الإعلان');
      navigate('today', { replace: true });
    }
  }

  if (many) return <ManyDrafts files={many} onBack={() => setMany(null)} />;

  return (
    <main className="page pb-[calc(env(safe-area-inset-bottom)+190px)]!">
      <ScreenHeader
        title={draft ? 'كمّل المسودة' : 'إعلان جديد'}
        actions={
          <button type="button" className="btn btn-plain min-h-11 px-3" disabled={saving} onClick={() => void save('list')}>احفظ</button>
        }
      />

      <div className="grid gap-5">
        <div className="flex items-stretch gap-4">
          {picked ? (
            <PickedPreview picked={picked} onClear={clear} className="h-[148px] w-[112px] flex-none" />
          ) : draft && (draft.coverId || draft.videoId) ? (
            <div className="h-[148px] w-[112px] flex-none overflow-hidden rounded-2xl"><Cover ad={draft} name="مسودة" /></div>
          ) : (
            <FilePick
              accept="video/*,image/*" multiple={!draft} onFiles={pickFiles} label="اختار الفيديو"
              className="flex h-[148px] w-[112px] flex-none flex-col items-center justify-center gap-2 rounded-2xl bg-accent-soft text-center text-[15px] font-medium text-accent-ink"
            >
              <Clapperboard size={30} strokeWidth={1.6} />
              الفيديو
            </FilePick>
          )}
          <div className="flex min-w-0 flex-1 flex-col justify-center text-[15px] text-muted">
            {IN_CLAUDE ? (
              <p>{picked?.video ? 'رح ينحفظ الغلاف بس. الفيديو بيضل بالصور، وبتبعته من هناك.' : 'اختياري. اختار الفيديو عشان يطلع غلافه هون. الفيديو نفسه بيضل بالصور.'}</p>
            ) : picked?.video ? (
              <Switch
                checked={coverOnly} onChange={setCoverOnly} label="خزّن الغلاف بس"
                hint={coverOnly ? 'الفيديو بيضل بالصور، وبتبعته من هناك.' : 'الفيديو رح يتخزّن جوّا التطبيق.'}
              />
            ) : (
              <p>الفيديو اختياري. حطه إذا بدك تشوف غلافه وتبعته من هون، أو خليه بالصور.</p>
            )}
          </div>
        </div>

        <div>
          <Field label="اسم البراند" error={errors.brand}>
            {(id) => (
              <input
                id={id} className="field" value={brand} onChange={(e) => { setBrand(e.target.value); fix('brand'); }} placeholder="مثلا: لونا"
                autoComplete="off" aria-invalid={Boolean(errors.brand)}
              />
            )}
          </Field>
          {matches.length > 0 && (
            <ul className="mt-2 grid gap-1" aria-label="عملاء موجودين">
              {matches.map((client) => (
                <li key={client.id}>
                  <button
                    type="button" onClick={() => useClient(client)}
                    className="flex min-h-13 w-full items-center gap-3 rounded-2xl bg-sunken px-3 py-1.5 text-start"
                  >
                    <Avatar client={client} size={38} />
                    <span className="min-w-0 flex-1 truncate font-medium">{client.brand}</span>
                    <span className="text-sm text-muted">عميل موجود</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <InstagramField value={instagram} onChange={(value) => { setInstagram(value); fix('instagram'); }} error={errors.instagram} />
          {known && (
            <p className="mt-2 rounded-2xl bg-accent-soft px-4 py-2.5 text-[15px] text-accent-ink">
              {known.brand} موجود عندك{known.archived ? ' بالأرشيف' : ''}، رح ينضاف الإعلان إله.
            </p>
          )}
        </div>

        {known?.whatsapp && !phone ? (
          <p className="text-[15px] text-muted">واتساب: <span className="ltr text-ink">{formatPhone(known.whatsapp)}</span></p>
        ) : (
          <PhoneField value={phone} onChange={(value) => { setPhone(value); fix('phone'); }} error={errors.phone} />
        )}

        <Field label="المنتج" optional>
          {(id) => (
            <input
              id={id} className="field" value={product} onChange={(e) => setProduct(e.target.value)}
              placeholder="فستان، عطر، ساعة…" autoComplete="off"
            />
          )}
        </Field>

        <MessageBox
          value={message} onChange={setMessage} brand={brand} product={product} kind="first" minRows={4}
          aiRequest={brand.trim() ? () => buildAiRequest({
            brand: brand.trim(), product: product.trim(), title: '', channel: phone.trim() || known?.whatsapp ? 'whatsapp' : 'instagram',
            notes: known?.notes ?? '', kind: 'first',
          }) : undefined}
        />

        <div>
          <p className="mb-2 text-[15px] font-medium">متى بدك تبعته؟</p>
          <PlanPicker value={plannedAt} onChange={setPlannedAt} />
        </div>
      </div>

      <div className="dock">
        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <button type="button" className="btn btn-main btn-big" disabled={saving} onClick={() => void save('list')}>
            {saving ? <LoaderCircle className="animate-spin" size={22} /> : 'احفظ'}
          </button>
          <button type="button" className="btn btn-soft btn-big" disabled={saving} onClick={() => void save('send')}>ابعت هلا</button>
        </div>
      </div>
    </main>
  );
}

// ---------- Several videos at once ----------

interface DraftRow {
  file: File;
  cover: Blob | null;
  name: string;
}

function ManyDrafts({ files, onBack }: { files: File[]; onBack: () => void }) {
  const { settings, clients } = useData();
  const [rows, setRows] = useState<DraftRow[]>(() => files.map((file) => ({ file, cover: null, name: '' })));
  const [coverOnly, setCoverOnly] = useState(settings.coverOnly);
  const [ready, setReady] = useState(0);
  const [saving, setSaving] = useState(false);

  // One after the other: decoding several videos together can crash Safari.
  useEffect(() => {
    let alive = true;
    void (async () => {
      for (const [i, file] of files.entries()) {
        const cover = await makeCover(file);
        if (!alive) return;
        setRows((current) => current.map((row, n) => (n === i ? { ...row, cover } : row)));
        setReady(i + 1);
      }
    })();
    return () => {
      alive = false;
    };
  }, [files]);

  async function saveAll() {
    setSaving(true);
    let count = 0;
    await guard(async () => {
      for (const row of rows) {
        const name = row.name.trim();
        const client = name ? clients.find((c) => !c.archived && searchKey(c.brand) === searchKey(name)) : undefined;
        const media = await storePicked({ file: row.file, video: true, cover: row.cover, working: false }, coverOnly);
        const adId = await createAd({
          ...media, clientId: client?.id ?? null, title: client ? '' : name, product: '', kind: 'free',
          madeAt: Date.now(), cost: null, notes: '', imageIds: [],
        });
        if (client) {
          await createSend({ clientId: client.id, adId, channel: client.whatsapp ? 'whatsapp' : 'instagram', message: '', plannedAt: null });
        }
        count += 1;
      }
    });
    setSaving(false);
    if (coverOnly !== settings.coverOnly) void updateSettings({ coverOnly });
    if (count) {
      showToast(count === rows.length ? 'انحفظوا كلهم' : `انحفظ ${count} من ${rows.length}`);
      navigate('ads', { replace: true });
    }
  }

  return (
    <main className="page">
      <ScreenHeader title={files.length === 2 ? "فيديوهين" : `${files.length} فيديوهات`} />
      <p className="mb-4 text-muted">اكتب اسم البراند لكل فيديو إذا بدك، وكمّل الباقي بعدين على راحتك.</p>
      <ul className="grid gap-3">
        {rows.map((row, i) => (
          <li key={i} className="card flex items-center gap-3 p-3">
            <DraftCover blob={row.cover} loading={i >= ready} />
            <input
              className="field flex-1" value={row.name} placeholder="اسم البراند" aria-label={`اسم البراند للفيديو ${i + 1}`}
              onChange={(e) => setRows(rows.map((r, n) => (n === i ? { ...r, name: e.target.value } : r)))}
            />
          </li>
        ))}
      </ul>
      {!IN_CLAUDE && (
        <div className="card mt-4 px-4">
          <Switch checked={coverOnly} onChange={setCoverOnly} label="خزّن الأغلفة بس" hint="الفيديوهات بتضل بالصور." />
        </div>
      )}
      <div className="dock">
        <div className="grid grid-cols-[3fr_2fr] gap-3">
          <button type="button" className="btn btn-main btn-big" disabled={saving || ready < files.length} onClick={() => void saveAll()}>
            {saving || ready < files.length
              ? <><LoaderCircle className="animate-spin" size={22} /><span className="ltr">{ready}/{files.length}</span></>
              : 'احفظ الكل'}
          </button>
          <button type="button" className="btn btn-soft btn-big" disabled={saving} onClick={onBack}>إلغاء</button>
        </div>
      </div>
    </main>
  );
}

function DraftCover({ blob, loading }: { blob: Blob | null; loading: boolean }) {
  const url = useBlobUrl(blob);
  return (
    <span className="grid h-[84px] w-[64px] flex-none place-items-center overflow-hidden rounded-xl bg-sunken">
      {url ? <img src={url} alt="" className="size-full object-cover" />
        : loading ? <LoaderCircle className="animate-spin text-muted" size={20} /> : <Clapperboard size={22} className="text-muted" />}
    </span>
  );
}
