import { Check, CloudDownload, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import {
  markBackedUp, planBackup, restoreBackup, RestoreError, type BackupPart, type RestoreErrorCode, type RestoreResult,
} from '../lib/backup.ts';
import { useData } from '../lib/data.tsx';
import { relativeDay } from '../lib/dates.ts';
import { IN_CLAUDE } from '../lib/platform.ts';
import { saveFile as handOver } from '../lib/share.ts';
import { formatBytes } from '../lib/storage.ts';
import { guard, showToast } from '../lib/ui.ts';
import { FilePick } from '../components/pickers.tsx';
import { ScreenHeader, Section, Switch } from '../components/ui.tsx';

const ERRORS: Record<RestoreErrorCode, string> = {
  'not-backup': 'هالملف مش نسخة احتياطية من تطبيق العملاء. ما تغيّر إشي عندك.',
  newer: 'هالنسخة من إصدار أحدث. سكّر التطبيق وافتحه ليتحدّث، وجرّب مرة تانية.',
  broken: 'الملف خربان أو ناقص. جرّب تنزّله مرة تانية.',
};

export function Backup() {
  const { settings, ads } = useData();
  const videoCount = IN_CLAUDE ? 0 : ads.filter((ad) => ad.videoId).length;
  const [withVideos, setWithVideos] = useState(true);
  const [parts, setParts] = useState<BackupPart[] | null>(null);
  const [saved, setSaved] = useState<number[]>([]);
  // One file is prepared at a time and dropped after saving, which keeps Safari's memory low.
  const [file, setFile] = useState<File | null>(null);
  const [working, setWorking] = useState(false);

  const current = parts?.find((part) => !saved.includes(part.index));

  async function prepare(part: BackupPart) {
    setWorking(true);
    setFile((await guard(part.build)) ?? null);
    setWorking(false);
  }

  const start = () => void guard(async () => {
    setSaved([]);
    setFile(null);
    const plan = await planBackup(withVideos && videoCount > 0);
    setParts(plan);
    await prepare(plan[0]);
  });

  async function afterSave(index: number) {
    const next = [...saved, index];
    setSaved(next);
    setFile(null);
    const following = parts?.find((part) => !next.includes(part.index));
    if (following) await prepare(following);
    else {
      await guard(markBackedUp);
      showToast('خلصت النسخة الاحتياطية');
    }
  }

  function saveFile() {
    if (!file || !current) return;
    void handOver(file).then((result) => {
      if (result === 'shared') void afterSave(current.index);
      if (result === 'blocked') showToast('ما انحفظ الملف هون. جرّب من الكمبيوتر.');
    });
  }

  return (
    <main className="page">
      <ScreenHeader title="النسخة الاحتياطية" fallback="settings" />
      <p className="text-muted">
        {IN_CLAUDE
          ? 'بياناتك محفوظة بحسابك بـClaude. هاي نسخة إضافية إلك، احفظها وين ما بدك.'
          : 'بياناتك على هالآيفون بس. إذا انحذف التطبيق أو ضاع الجهاز بتروح. احفظ نسخة بـ"الملفات" أو iCloud كل أسبوعين.'}
      </p>

      {!parts ? (
        <>
          <div className="card mt-5 px-4">
            {videoCount > 0 && (
              <Switch checked={withVideos} onChange={setWithVideos} label="مع الفيديوهات" hint="بتنقسم لملفات عشان ما يعلّق الآيفون." />
            )}
            <p className="flex min-h-14 items-center justify-between">
              <span className="font-medium">آخر نسخة</span>
              <span className="text-muted">{settings.lastBackupAt ? relativeDay(settings.lastBackupAt) : 'ولا مرة'}</span>
            </p>
          </div>
          <button type="button" className="btn btn-main btn-big mt-4 w-full" onClick={start}>جهّز النسخة</button>
        </>
      ) : (
        <>
          <ol className="card mt-5 divide-y divide-line px-4">
            {parts.map((part) => (
              <li key={part.index} className="flex min-h-15 items-center gap-3">
                <span className={`grid size-8 flex-none place-items-center rounded-full ${saved.includes(part.index) ? 'bg-accent text-on-accent' : 'bg-sunken'}`}>
                  {saved.includes(part.index) ? <Check size={18} /> : part.index + 1}
                </span>
                <span className={`flex-1 ${part === current ? 'font-semibold' : ''}`}>{part.label}</span>
                <span className="text-sm text-muted">{formatBytes(part.size)}</span>
              </li>
            ))}
          </ol>
          {current ? (
            <>
              <button type="button" className="btn btn-main btn-big mt-4 w-full" disabled={!file || working} onClick={saveFile}>
                {file && !working ? (parts.length > 1 ? `احفظ الملف ${current.index + 1}` : 'احفظ الملف')
                  : <><LoaderCircle size={22} className="animate-spin" />بجهّز الملف…</>}
              </button>
              <p className="mt-3 text-center text-[15px] text-muted">اختار "حفظ في الملفات" من القائمة.</p>
            </>
          ) : (
            <div className="mt-4 rounded-[22px] bg-accent-soft p-5 text-center text-accent-ink">
              <p className="text-lg font-semibold">النسخة كاملة</p>
              <p>خلي الملفات كلها مع بعض بنفس المجلد.</p>
            </div>
          )}
          <button type="button" className="btn btn-plain mt-2 w-full" onClick={() => setParts(null)}>{current ? 'إلغاء' : 'رجوع'}</button>
        </>
      )}

      <Restore />
    </main>
  );
}

function Restore() {
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<RestoreResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(files: File[]) {
    setResult(null);
    setError(null);
    setProgress('بقرأ الملفات…');
    try {
      const restored = await guard(async () => {
        try {
          return await restoreBackup(files, (done, total) => setProgress(`\u2066${done}/${total}\u2069 ملف`));
        } catch (problem) {
          if (!(problem instanceof RestoreError)) throw problem;
          setError(ERRORS[problem.code]);
          return undefined;
        }
      });
      if (restored) setResult(restored);
    } finally {
      setProgress(null);
    }
  }

  return (
    <Section title="استرجاع نسخة" className="mt-12">
      <p className="text-muted">اختار كل ملفات النسخة مع بعض. ما بينمسح إشي من الموجود، بس بينضاف الناقص.</p>
      {progress ? (
        <p role="status" className="btn btn-soft btn-big mt-4"><LoaderCircle size={22} className="animate-spin" />{progress}</p>
      ) : (
        <FilePick accept=".zip,application/zip" multiple label="اختار ملفات النسخة" onFiles={(files) => void run(files)} className="btn btn-soft btn-big mt-4">
          <CloudDownload size={22} />اختار الملفات
        </FilePick>
      )}
      {error && <p role="alert" className="mt-4 rounded-2xl bg-danger-soft px-4 py-3 text-danger">{error}</p>}
      {result && (
        <div role="status" className="mt-4 rounded-2xl bg-accent-soft px-4 py-3 text-accent-ink">
          <p className="font-semibold">رجعت البيانات</p>
          <p>{result.clients} عميل · {result.ads} إعلان · {result.files} ملف</p>
          {result.missingVideos > 0 && <p className="mt-1">ناقص {result.missingVideos} فيديو. اختار باقي ملفات النسخة لترجع.</p>}
        </div>
      )}
    </Section>
  );
}
