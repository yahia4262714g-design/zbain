export type Channel = 'whatsapp' | 'instagram';

export type Status = 'ready' | 'scheduled' | 'sent' | 'replied' | 'interested' | 'agreed' | 'rejected';

export type AdKind = 'free' | 'paid';

interface Base {
  id: string;
  createdAt: number;
  updatedAt: number;
  archived: boolean;
  /** Set when the user deletes a record. It stays for the undo window, then it is purged. */
  deletedAt: number | null;
}

export interface Client extends Base {
  brand: string;
  instagram: string;
  /** Full international number, digits only. Empty when unknown. */
  whatsapp: string;
  notes: string;
  logoId: string | null;
}

export interface Ad extends Base {
  /** Null only for drafts created by picking several videos at once. */
  clientId: string | null;
  title: string;
  product: string;
  kind: AdKind;
  /** When the ad itself was made. */
  madeAt: number;
  cost: number | null;
  notes: string;
  /** Null when the video stays in the Photos app. */
  videoId: string | null;
  coverId: string | null;
  imageIds: string[];
}

export type HistoryType =
  | 'created' | 'planned' | 'message' | 'opened' | 'shared' | 'sent' | 'followup' | 'status' | 'liked'
  | 'price' | 'snoozed' | 'channel';

export interface HistoryItem {
  at: number;
  type: HistoryType;
  text: string;
  /** The exact message that was sent, for "sent" and "followup" lines. */
  detail?: string;
}

/** Where the user is between tap 1 and tap 2. Saved so it survives iOS closing the app. */
export type SendStep = 'idle' | 'opened' | 'shared';

export interface SendRecord extends Base {
  clientId: string;
  adId: string;
  channel: Channel;
  message: string;
  /** Draft of the next follow-up. The first message stays as it was sent. */
  followUpMessage: string;
  plannedAt: number | null;
  status: Status;
  sentAt: number | null;
  repliedAt: number | null;
  liked: boolean | null;
  askedPrice: boolean | null;
  step: SendStep;
  stepAt: number | null;
  /** What the open step is about: the first message or a follow-up. */
  stepMode: 'first' | 'followup';
  followUpAt: number | null;
  /** True when the user picked the date, so changing the default days does not move it. */
  followUpManual: boolean;
  followUpOff: boolean;
  followUpCount: number;
  lastTouchAt: number | null;
  history: HistoryItem[];
}

export interface Payment {
  id: string;
  at: number;
  amount: number;
}

export interface Deal extends Base {
  clientId: string;
  title: string;
  price: number | null;
  agreed: number | null;
  payments: Payment[];
}

export type TemplateKind = 'first' | 'followup' | 'price';

export interface Template extends Base {
  name: string;
  kind: TemplateKind;
  body: string;
}

export type MediaKind = 'video' | 'cover' | 'image' | 'logo';

export interface Media {
  id: string;
  kind: MediaKind;
  name: string;
  type: string;
  size: number;
  createdAt: number;
  /** Only inside Claude: the picture's id in the page's own file store. There is no `files` row then. */
  asset?: string;
}

/** The bytes of a media record, kept apart so lists and sizes never load a video. */
export interface StoredFile {
  id: string;
  data: Blob | ArrayBuffer;
}

export type ThemeChoice = 'auto' | 'light' | 'dark';

export interface Settings {
  id: 'main';
  countryCode: string;
  followUpEnabled: boolean;
  followUpDays: number;
  currency: string;
  theme: ThemeChoice;
  /** When on, WhatsApp opens with the message already typed. Off means copy, then paste. */
  prefillWhatsApp: boolean;
  /** Last choice in the add form: keep only the cover and leave the video in Photos. */
  coverOnly: boolean;
  lastBackupAt: number | null;
  backupSnoozedUntil: number | null;
  firstUseAt: number;
}
