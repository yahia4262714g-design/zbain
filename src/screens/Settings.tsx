import { ChevronLeft, CloudUpload, FileText, HardDrive, Minus, Moon, Plus, Smartphone, Sun } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { changeFollowUpDays } from '../lib/actions.ts';
import { useData } from '../lib/data.tsx';
import { countDays, relativeDay } from '../lib/dates.ts';
import { toLatinDigits } from '../lib/digits.ts';
import { CURRENCIES } from '../lib/money.ts';
import { IN_CLAUDE } from '../lib/platform.ts';
import { navigate } from '../lib/router.ts';
import { applyTheme, updateSettings } from '../lib/settings.ts';
import { askForPersistence, formatBytes, readUsage, type Usage } from '../lib/storage.ts';
import type { Settings as SettingsData } from '../lib/types.ts';
import { guard, showToast } from '../lib/ui.ts';
import { Section, Segmented, Switch, TabTitle } from '../components/ui.tsx';

const CODES: [string, string][] = [
  ['970', 'فلسطين'], ['972', 'الداخل'], ['962', 'الأردن'], ['966', 'السعودية'], ['971', 'الإمارات'],
  ['974', 'قطر'], ['965', 'الكويت'], ['961', 'لبنان'], ['20', 'مصر'], ['90', 'تركيا'],
];

export function Settings() {
  const { settings } = useData();
  const save = (patch: Partial<SettingsData>) => void guard(() => updateSettings(patch));
  const custom = !CODES.some(([code]) => code === settings.countryCode);

  return (
    <main className="page">
      <TabTitle title="الإعدادات" />

      <Segmented
        label="الشكل" value={settings.theme}
        onChange={(theme) => { applyTheme(theme); save({ theme }); }}
        options={[
          { value: 'light', label: <><Sun size={18} />فاتح</> },
          { value: 'dark', label: <><Moon size={18} />داكن</> },
          { value: 'auto', label: <><Smartphone size={18} />تلقائي</> },
        ]}
      />

      <Section title="المتابعة">
        <div className="card divide-y divide-line px-4">
          <Switch
            checked={settings.followUpEnabled} onChange={(followUpEnabled) => save({ followUpEnabled })}
            label="ذكّرني أتابع" hint="بيطلع بشاشة اليوم إذا العميل ما رد."
          />
          {settings.followUpEnabled && (
            <div className="flex min-h-16 items-center gap-3">
              <span className="flex-1 font-medium">بعد كم يوم؟</span>
              <button
                type="button" className="icon-btn bg-sunken" aria-label="أقل" disabled={settings.followUpDays <= 1}
                onClick={() => void guard(() => changeFollowUpDays(settings.followUpDays - 1))}
              ><Minus size={20} /></button>
              <span className="min-w-16 text-center font-semibold" aria-live="polite">{countDays(settings.followUpDays)}</span>
              <button
                type="button" className="icon-btn bg-sunken" aria-label="أكتر" disabled={settings.followUpDays >= 30}
                onClick={() => void guard(() => changeFollowUpDays(settings.followUpDays + 1))}
              ><Plus size={20} /></button>
            </div>
          )}
        </div>
      </Section>

      <Section title="الإرسال">
        <div className="card divide-y divide-line px-4">
          <Row label="مقدمة الدولة">
            <select
              aria-label="مقدمة الدولة" className="select" value={custom ? 'custom' : settings.countryCode}
              onChange={(e) => save({ countryCode: e.target.value === 'custom' ? '1' : e.target.value })}
            >
              {CODES.map(([code, name]) => <option key={code} value={code}>{name} {`\u2066+${code}\u2069`}</option>)}
              <option value="custom">غير هيك</option>
            </select>
          </Row>
          {custom && (
            <Row label="اكتب المقدمة">
              <input
                aria-label="اكتب المقدمة" inputMode="numeric" dir="ltr" className="field w-28! text-center!" value={settings.countryCode}
                onChange={(e) => save({ countryCode: toLatinDigits(e.target.value).replace(/\D/g, '').slice(0, 4) })}
              />
            </Row>
          )}
          <Switch
            checked={settings.prefillWhatsApp} onChange={(prefillWhatsApp) => save({ prefillWhatsApp })}
            label="المسج ينكتب لحاله بواتساب" hint="إذا مطفي: بينتسخ وإنت بتلصقه."
          />
          <LinkRow icon={<FileText size={21} />} label="قوالب المسجات" onClick={() => navigate('templates')} />
        </div>
      </Section>

      <Section title="العملة">
        <Segmented
          label="العملة" value={settings.currency} onChange={(currency) => save({ currency })}
          options={CURRENCIES.map((value) => ({ value, label: value }))}
        />
      </Section>

      <Section title="البيانات">
        <div className="card divide-y divide-line px-4">
          <LinkRow
            icon={<CloudUpload size={21} />} label="نسخة احتياطية واسترجاع" onClick={() => navigate('backup')}
            value={settings.lastBackupAt ? relativeDay(settings.lastBackupAt) : 'ولا مرة'}
          />
          <StorageUsed />
        </div>
        <p className="mt-3 px-1 text-sm text-muted">
          {IN_CLAUDE
            ? 'كل إشي محفوظ بحسابك بـClaude، مش على الآيفون. الصفحة خاصة فيك، وبتفتحها من أي جهاز داخل عليه بحسابك. إذا حذفت الصفحة من Claude بتنحذف البيانات معها.'
            : 'كل إشي محفوظ على هالآيفون بس، وما حدا غيرك بيشوفه. إذا حذفت التطبيق من الشاشة بتنحذف البيانات معه، فخلي عندك نسخة احتياطية.'}
        </p>
      </Section>

      <p className="mt-10 text-center text-sm text-muted">العملاء <span className="ltr">{__APP_VERSION__}</span></p>
    </main>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-16 items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

function LinkRow({ icon, label, value, onClick }: { icon: ReactNode; label: string; value?: string; onClick: () => void }) {
  return (
    <button type="button" className="flex min-h-15 w-full items-center gap-3 text-start" onClick={onClick}>
      <span className="text-muted">{icon}</span>
      <span className="flex-1 font-medium">{label}</span>
      {value && <span className="text-[15px] text-muted">{value}</span>}
      <ChevronLeft size={20} className="text-muted" />
    </button>
  );
}

function StorageUsed() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const refresh = () => void readUsage().then(setUsage, () => undefined);
  useEffect(refresh, []);
  if (!usage) return <div className="min-h-24" />;
  const used = usage.videos + usage.images;
  // A few videos are invisible next to a quota of many gigabytes, so keep a small visible minimum.
  const share = usage.quota ? Math.min(100, (used / usage.quota) * 100) : 0;
  return (
    <div className="py-4">
      <div className="flex items-center gap-3">
        <HardDrive size={21} className="text-muted" />
        <span className="flex-1 font-medium">المساحة</span>
        <span className="font-semibold">{formatBytes(used)}</span>
      </div>
      {usage.quota && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-sunken">
          <div className="h-full rounded-full bg-accent" style={{ width: `${used ? Math.max(1.5, share) : 0}%` }} />
        </div>
      )}
      <p className="mt-2 text-sm text-muted">
        {IN_CLAUDE ? '' : usage.videoCount ? `فيديوهات: ${usage.videoCount} (${formatBytes(usage.videos)})` : 'ما في فيديوهات مخزّنة'}{!IN_CLAUDE && ' · '}صور: {formatBytes(usage.images)}
        {usage.quota && ` · المتاح: ${formatBytes(usage.quota - used)}`}
      </p>
      {!usage.persisted && (
        <button
          type="button" className="mt-2 min-h-10 text-[15px] text-accent-ink underline underline-offset-4"
          onClick={() => void askForPersistence().then((ok) => {
            showToast(ok ? 'تمام، البيانات محمية' : 'الآيفون بيقرر لحاله. الحماية الأكيدة هي النسخة الاحتياطية.');
            refresh();
          })}
        >
          احمي البيانات من الحذف التلقائي
        </button>
      )}
    </div>
  );
}
