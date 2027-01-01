import { Check, CircleCheck, ExternalLink, LoaderCircle, Send as SendIcon, Share } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  answerNotYet, answerSent, markStep, setChannel, setFollowUpMessage, setMessage, updateClient,
} from '../lib/actions.ts';
import { copyText } from '../lib/clipboard.ts';
import { useData } from '../lib/data.tsx';
import { relativeDay } from '../lib/dates.ts';
import { instagramChatUrl, instagramProfileUrl } from '../lib/instagram.ts';
import { loadVideoFile } from '../lib/media.ts';
import { formatPhone, normalizePhone } from '../lib/phone.ts';
import { navigate } from '../lib/router.ts';
import { canShareFiles, downloadFile, shareFiles } from '../lib/share.ts';
import { buildAiRequest, CHANNEL_LABEL, fillTemplate } from '../lib/text.ts';
import type { Ad, Client, SendRecord } from '../lib/types.ts';
import { guard, showToast } from '../lib/ui.ts';
import { IN_CLAUDE } from '../lib/platform.ts';
import { CalendarButton, MessageBox, PhoneField } from '../components/fields.tsx';
import { ChannelIcon } from '../components/icons.tsx';
import { Cover } from '../components/parts.tsx';
import { Empty, ScreenHeader, Segmented, Sheet } from '../components/ui.tsx';
import { followUpEvent } from './shared.tsx';

export function SendScreen({ id, mode }: { id: string; mode: 'first' | 'followup' }) {
  const data = useData();
  const send = data.sends.find((s) => s.id === id);
  const client = send && data.clientById.get(send.clientId);
  const ad = send && data.adById.get(send.adId);
  if (!send || !client || !ad) {
    return (
      <main className="page">
        <ScreenHeader title="إرسال" />
        <Empty title="ما لقينا هالإعلان" body="يمكن انحذف." action={
          <button type="button" className="btn btn-main w-full" onClick={() => navigate('today', { replace: true })}>رجوع لليوم</button>
        } />
      </main>
    );
  }
  return <SendFlow key={id + mode} send={send} client={client} ad={ad} mode={send.step === 'idle' ? mode : send.stepMode} />;
}

type VideoState = 'none' | 'loading' | 'missing' | File;

function SendFlow({ send, client, ad, mode }: { send: SendRecord; client: Client; ad: Ad; mode: 'first' | 'followup' }) {
  const { settings, templates } = useData();
  const followup = mode === 'followup';

  // ---------- Message, saved while typing ----------
  const [text, setText] = useState(() => {
    if (!followup) return send.message;
    if (send.followUpMessage) return send.followUpMessage;
    const template = templates.find((t) => t.kind === 'followup' && !t.archived);
    return template ? fillTemplate(template.body, { brand: client.brand, product: ad.product }) : '';
  });
  const latest = useRef(text);
  const saved = useRef(text);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function flush() {
    clearTimeout(timer.current);
    if (saved.current === latest.current) return;
    saved.current = latest.current;
    void guard(() => (followup ? setFollowUpMessage : setMessage)(send.id, latest.current));
  }
  function change(next: string) {
    setText(next);
    latest.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  }
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, []);

  // ---------- Video, loaded into memory before any tap ----------
  const [video, setVideo] = useState<VideoState>(!IN_CLAUDE && !followup && ad.videoId ? 'loading' : 'none');
  useEffect(() => {
    if (IN_CLAUDE || followup || !ad.videoId) return;
    let alive = true;
    loadVideoFile(ad.videoId, client.instagram).then(
      (file) => alive && setVideo(file ?? 'missing'),
      () => alive && setVideo('missing'),
    );
    return () => {
      alive = false;
    };
  }, [ad.videoId]);

  const channel = send.channel === 'whatsapp' && !client.whatsapp ? 'instagram' : send.channel;
  const [addingNumber, setAddingNumber] = useState(false);
  const [sentFromPhotos, setSentFromPhotos] = useState(false);
  const [shareProblem, setShareProblem] = useState(false);
  const [done, setDone] = useState(false);

  const hasVideo = video === 'loading' || video instanceof File;
  const opened = send.step === 'opened';
  const asking = send.step === 'shared' || (opened && (!hasVideo || sentFromPhotos));
  const shareable = useMemo(() => !(video instanceof File) || canShareFiles([video]), [video]);

  const chatUrl =
    channel === 'whatsapp'
      ? `https://wa.me/${client.whatsapp}${settings.prefillWhatsApp && text ? `?text=${encodeURIComponent(text)}` : ''}`
      : instagramChatUrl(client.instagram);

  /** Runs inside the tap on a real link, so iOS hands the link to WhatsApp or Instagram. */
  function leave() {
    // A follow-up that came straight from the template was never typed, so store it now.
    if (followup) void guard(() => setFollowUpMessage(send.id, latest.current));
    flush();
    if (text) copyText(text);
    setSentFromPhotos(false);
    void guard(() => markStep(send.id, 'opened', mode));
  }

  function sendVideo() {
    if (!(video instanceof File)) return;
    // No await before this line: iOS blocks sharing that is not started by the tap itself.
    const result = shareFiles([video]);
    void result.then((outcome) => {
      if (outcome === 'shared') void guard(() => markStep(send.id, 'shared', mode));
      if (outcome === 'blocked') setShareProblem(true);
    });
  }

  async function yes() {
    flush();
    if (await guard(() => answerSent(send.id))) setDone(true);
  }

  if (done) return <Done send={send} client={client} />;

  const where = CHANNEL_LABEL[channel];
  return (
    <main className="page pb-[calc(env(safe-area-inset-bottom)+230px)]!">
      <ScreenHeader title={followup ? 'متابعة' : 'إرسال الإعلان'} fallback={`ad/${ad.id}`} />

      <div className="mb-5 flex items-center gap-4">
        <span className="block h-[104px] w-[82px] flex-none overflow-hidden rounded-2xl">
          <Cover ad={ad} name={client.brand} />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-2xl font-bold">{client.brand}</h2>
          <p className="truncate text-muted">{ad.title || ad.product || 'إعلان مجاني'}</p>
          <p className="ltr truncate text-start text-[15px] text-muted">
            {channel === 'whatsapp' ? formatPhone(client.whatsapp) : `@${client.instagram}`}
          </p>
        </div>
      </div>

      <Segmented
        label="وين بدك تبعت؟"
        value={channel}
        onChange={(next) => {
          if (next === 'whatsapp' && !client.whatsapp) setAddingNumber(true);
          else void guard(() => setChannel(send.id, next));
        }}
        options={(['whatsapp', 'instagram'] as const).map((value) => ({
          value,
          label: (
            <>
              <ChannelIcon channel={value} />
              {value === 'whatsapp' && !client.whatsapp ? 'ضيف رقم واتساب' : CHANNEL_LABEL[value]}
            </>
          ),
        }))}
      />

      <div className="mt-5">
        <MessageBox
          value={text} onChange={change} brand={client.brand} product={ad.product}
          kind={followup ? 'followup' : 'first'} minRows={6}
          aiRequest={() => buildAiRequest({
            brand: client.brand, product: ad.product, title: ad.title, channel,
            notes: [client.notes, ad.notes].filter((n) => n.trim()).join(' - '), kind: mode,
          })}
        />
      </div>

      <div className="dock">
        {asking ? (
          <div className="card p-5" data-testid="ask-sent">
            <h3 className="text-xl font-bold">انبعت؟</h3>
            <p className="mt-0.5 mb-4 text-[15px] text-muted">
              {!opened ? 'التطبيق ما بيقدر يعرف لحاله، فاحكيلي إنت.'
                : `${text ? 'المسج منسوخ، الصقه' : 'افتح المحادثة'}${followup ? ' وابعته.' : `. الفيديو ابعته من الصور جوّا ${where}.`}`}
            </p>
            <div className="grid grid-cols-[3fr_2fr] gap-3">
              <button type="button" className="btn btn-main btn-big" onClick={yes}><Check size={22} />آه</button>
              <button type="button" className="btn btn-soft btn-big" onClick={() => void guard(() => answerNotYet(send.id))}>لسا</button>
            </div>
          </div>
        ) : opened ? (
          <div>
            <p className="mb-3 text-center text-[15px] text-muted" role="status">
              {shareable ? 'المسج منسوخ، الصقه. بعدها ابعت الفيديو.' : 'الجهاز ما بيسمح بمشاركة الفيديو من هون.'}
            </p>
            {shareable ? (
              <button type="button" className="btn btn-main btn-big w-full" disabled={!(video instanceof File)} onClick={sendVideo}>
                {video instanceof File
                  ? <><Share size={22} />ابعت الفيديو</>
                  : <><LoaderCircle size={22} className="animate-spin" />بجهّز الفيديو…</>}
              </button>
            ) : (
              <button type="button" className="btn btn-main btn-big w-full" onClick={() => video instanceof File && downloadFile(video)}>
                نزّل الفيديو
              </button>
            )}
            <button type="button" className="btn btn-plain mt-1 w-full" onClick={() => setSentFromPhotos(true)}>بعته من الصور</button>
          </div>
        ) : (
          <div>
            <a
              className="btn btn-main btn-big w-full" href={chatUrl} target="_blank" rel="noopener" onClick={leave}
              data-testid="open-chat"
            >
              <SendIcon size={22} className="-scale-x-100" />
              {text && !(settings.prefillWhatsApp && channel === 'whatsapp') ? 'انسخ المسج وافتح المحادثة' : 'افتح المحادثة'}
            </a>
            {channel === 'instagram' && (
              <a
                className="btn btn-plain mt-1 w-full" href={instagramProfileUrl(client.instagram)} target="_blank" rel="noopener"
                onClick={leave}
              >
                <ExternalLink size={18} />افتح صفحته بدل المحادثة
              </a>
            )}
          </div>
        )}
        {(asking || opened) && send.step === 'opened' && (
          <div className="mt-2 flex justify-center gap-5 text-[15px]">
            <a
              className="min-h-10 py-2 text-accent-ink underline underline-offset-4"
              href={channel === 'instagram' ? instagramProfileUrl(client.instagram)
                : IN_CLAUDE ? `https://api.whatsapp.com/send?phone=${client.whatsapp}` : `whatsapp://send?phone=${client.whatsapp}`}
              target={channel === 'whatsapp' && !IN_CLAUDE ? undefined : '_blank'}
              rel="noopener"
              onClick={() => text && copyText(text)}
            >
              {channel === 'whatsapp' ? 'ما فتح واتساب؟ جرّب هون' : 'ما فتحت المحادثة؟ افتح صفحته'}
            </a>
          </div>
        )}
      </div>

      {shareProblem && (
        <Sheet title="ما فتحت المشاركة" onClose={() => setShareProblem(false)}>
          <p className="text-muted">جرّب مرة تانية، أو ابعت الفيديو من تطبيق الصور مباشرة.</p>
          <button type="button" className="btn btn-main btn-big mt-5 w-full" onClick={() => { setShareProblem(false); sendVideo(); }}>
            جرّب مرة تانية
          </button>
          <button
            type="button" className="btn btn-plain mt-1 w-full"
            onClick={() => { setShareProblem(false); setSentFromPhotos(true); }}
          >
            ببعته من الصور
          </button>
        </Sheet>
      )}
      {addingNumber && <AddNumber client={client} sendId={send.id} onClose={() => setAddingNumber(false)} />}
    </main>
  );
}

function AddNumber({ client, sendId, onClose }: { client: Client; sendId: string; onClose: () => void }) {
  const { settings } = useData();
  const [value, setValue] = useState('');
  const { number, ok } = normalizePhone(value, settings.countryCode);
  return (
    <Sheet title="رقم واتساب" onClose={onClose}>
      <PhoneField value={value} onChange={setValue} />
      <button
        type="button" className="btn btn-main btn-big mt-5 w-full" disabled={!ok}
        onClick={() => void guard(async () => {
          await updateClient(client.id, { whatsapp: number });
          await setChannel(sendId, 'whatsapp');
          showToast('انحفظ الرقم');
          onClose();
        })}
      >
        احفظ الرقم
      </button>
    </Sheet>
  );
}

function Done({ send, client }: { send: SendRecord; client: Client }) {
  const { settings } = useData();
  const reminds = settings.followUpEnabled && !send.followUpOff && send.followUpAt !== null;
  return (
    <main className="page flex min-h-dvh flex-col items-center justify-center text-center">
      <CircleCheck size={72} strokeWidth={1.4} className="text-accent" />
      <h1 className="mt-5 text-2xl font-bold">تمام، انسجّل</h1>
      <p className="mt-2 max-w-72 text-muted">
        {reminds && send.followUpAt !== null
          ? `إذا ${client.brand} ما رد، بتلاقيه بشاشة اليوم ${relativeDay(send.followUpAt)}.`
          : 'التذكير بالمتابعة مطفي. بتقدر تشغّله من الإعدادات.'}
      </p>
      <div className="mt-8 grid w-full max-w-80 gap-3">
        <button type="button" className="btn btn-main btn-big" onClick={() => navigate('today', { replace: true })}>رجوع لليوم</button>
        {reminds && send.followUpAt !== null && <CalendarButton event={followUpEvent(send, client, send.followUpAt)} />}
      </div>
    </main>
  );
}
