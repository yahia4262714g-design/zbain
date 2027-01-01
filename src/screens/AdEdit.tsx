import { Clapperboard, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { releaseMedia, updateAd } from '../lib/actions.ts';
import { useData } from '../lib/data.tsx';
import { fromInputs, toDateInput, toTimeInput } from '../lib/dates.ts';
import { parseAmount } from '../lib/digits.ts';
import { saveMedia } from '../lib/media.ts';
import { IN_CLAUDE } from '../lib/platform.ts';
import { shrinkImage } from '../lib/cover.ts';
import { goBack } from '../lib/router.ts';
import { guard, showToast } from '../lib/ui.ts';
import type { AdKind } from '../lib/types.ts';
import { Cover } from '../components/parts.tsx';
import { FilePick, ImagesPicker, PickedPreview, usePicked } from '../components/pickers.tsx';
import { Empty, Field, ScreenHeader, Segmented, Switch } from '../components/ui.tsx';
import { storePicked } from './QuickAdd.tsx';

export function AdEdit({ id }: { id: string }) {
  const data = useData();
  const ad = data.adById.get(id);
  const { picked, pick, clear } = usePicked();
  const [title, setTitle] = useState(ad?.title ?? '');
  const [product, setProduct] = useState(ad?.product ?? '');
  const [kind, setKind] = useState<AdKind>(ad?.kind ?? 'free');
  const [cost, setCost] = useState(ad?.cost?.toString() ?? '');
  const [madeAt, setMadeAt] = useState(ad?.madeAt ?? Date.now());
  const [notes, setNotes] = useState(ad?.notes ?? '');
  const [imageIds, setImageIds] = useState(ad?.imageIds ?? []);
  const [newImages, setNewImages] = useState<File[]>([]);
  const [coverOnly, setCoverOnly] = useState(data.settings.coverOnly);
  const [saving, setSaving] = useState(false);

  if (!ad) return <main className="page"><ScreenHeader title="تعديل" fallback="ads" /><Empty title="ما لقينا هالإعلان" /></main>;
  const name = ad.clientId ? (data.clientById.get(ad.clientId)?.brand ?? '') : 'مسودة';

  async function save() {
    if (!ad) return;
    setSaving(true);
    const ok = await guard(async () => {
      const added: string[] = [];
      try {
        const media = await storePicked(picked, coverOnly);
        added.push(...[media.coverId, media.videoId].filter((x): x is string => Boolean(x)));
        for (const file of newImages) added.push(await saveMedia('image', await shrinkImage(file), file.name));
        const replacesVideo = Boolean(picked?.video);
        const pictures = added.filter((x) => x !== media.coverId && x !== media.videoId);
        await updateAd(ad.id, {
          title: title.trim(), product: product.trim(), kind, cost: parseAmount(cost), madeAt, notes,
          imageIds: [...imageIds, ...pictures],
          ...(media.coverId ? { coverId: media.coverId } : {}),
          ...(replacesVideo ? { videoId: media.videoId } : {}),
        });
        await releaseMedia([
          media.coverId ? ad.coverId : null, replacesVideo ? ad.videoId : null, ...ad.imageIds.filter((x) => !imageIds.includes(x)),
        ]);
      } catch (error) {
        await releaseMedia(added);
        throw error;
      }
      return true;
    });
    setSaving(false);
    if (ok) {
      showToast('انحفظ التعديل');
      goBack(`ad/${ad.id}`);
    }
  }

  return (
    <main className="page pb-[calc(env(safe-area-inset-bottom)+150px)]!">
      <ScreenHeader
        title="تعديل الإعلان" fallback={`ad/${id}`}
        actions={<button type="button" className="btn btn-plain min-h-11 px-3" disabled={saving} onClick={() => void save()}>احفظ</button>}
      />
      <div className="grid gap-5">
        <div className="flex items-center gap-4">
          {picked ? (
            <PickedPreview picked={picked} onClear={clear} className="h-[148px] w-[112px] flex-none" />
          ) : (
            <div className="h-[148px] w-[112px] flex-none overflow-hidden rounded-2xl"><Cover ad={ad} name={name} /></div>
          )}
          <div className="grid min-w-0 flex-1 gap-2">
            {picked?.video && IN_CLAUDE ? (
              <p className="text-[15px] text-muted">رح ينحفظ الغلاف بس. الفيديو بيضل بالصور.</p>
            ) : picked?.video ? (
              <Switch checked={coverOnly} onChange={setCoverOnly} label="خزّن الغلاف بس" hint={coverOnly ? 'الفيديو بيضل بالصور.' : 'الفيديو رح يتخزّن جوّا التطبيق.'} />
            ) : (
              <>
                <FilePick accept="video/*" label="اختار فيديو" onFiles={(files) => void pick(files[0])} className="btn btn-soft">
                  <Clapperboard size={20} />{ad.videoId ? 'غيّر الفيديو' : 'ضيف فيديو'}
                </FilePick>
                <FilePick accept="image/*" label="اختار غلاف" onFiles={(files) => void pick(files[0])} className="btn btn-soft">غيّر الغلاف</FilePick>
              </>
            )}
          </div>
        </div>

        <Segmented
          label="نوع الإعلان" value={kind} onChange={setKind}
          options={[{ value: 'free', label: 'إعلان مجاني' }, { value: 'paid', label: 'شغل مدفوع' }]}
        />
        <Field label="المنتج" optional>
          {(fid) => <input id={fid} className="field" value={product} onChange={(e) => setProduct(e.target.value)} placeholder="فستان، عطر، ساعة…" />}
        </Field>
        <Field label="عنوان الإعلان" optional>
          {(fid) => <input id={fid} className="field" value={title} onChange={(e) => setTitle(e.target.value)} />}
        </Field>
        <div>
          <p className="mb-1.5 text-[15px] font-medium">صور المنتج <span className="font-normal text-muted">(اختياري)</span></p>
          <ImagesPicker ids={imageIds} files={newImages} onIds={setImageIds} onFiles={setNewImages} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="متى عملته؟">
            {(fid) => (
              <input id={fid} type="date" className="field" value={toDateInput(madeAt)} onChange={(e) => setMadeAt(fromInputs(e.target.value, toTimeInput(madeAt)) ?? madeAt)} />
            )}
          </Field>
          <Field label={`كلّفك (${data.settings.currency})`}>
            {(fid) => <input id={fid} className="field" dir="ltr" inputMode="decimal" value={cost} placeholder="0" onChange={(e) => setCost(e.target.value)} />}
          </Field>
        </div>
        <Field label="ملاحظات" optional>
          {(fid) => <textarea id={fid} dir={notes ? 'auto' : 'rtl'} rows={4} className="field resize-none" value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
      </div>
      <div className="dock">
        <button type="button" className="btn btn-main btn-big w-full" disabled={saving} onClick={() => void save()}>
          {saving ? <LoaderCircle className="animate-spin" size={22} /> : 'احفظ التعديل'}
        </button>
      </div>
    </main>
  );
}
