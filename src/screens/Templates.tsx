import { Copy, Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { saveTemplate } from '../lib/actions.ts';
import { useData } from '../lib/data.tsx';
import type { Template, TemplateKind } from '../lib/types.ts';
import { deleteWithUndo, guard, showToast } from '../lib/ui.ts';
import { Empty, Field, MenuSheet, ScreenHeader, Segmented, Sheet } from '../components/ui.tsx';

const KIND_LABEL: Record<TemplateKind, string> = { first: 'أول مسج', followup: 'متابعة', price: 'سعر' };

export function Templates() {
  const { templates } = useData();
  const [menu, setMenu] = useState<Template | null>(null);
  const [editing, setEditing] = useState<Template | 'new' | null>(null);
  return (
    <main className="page">
      <ScreenHeader title="قوالب المسجات" fallback="settings" actions={
        <button type="button" className="icon-btn" aria-label="قالب جديد" onClick={() => setEditing('new')}><Plus size={25} /></button>
      } />
      <p className="mb-4 text-muted">
        اكتب <code className="ltr rounded-lg bg-sunken px-2 py-0.5 font-sans text-ink">{'{brand}'}</code> وبينحط اسم البراند لحاله،
        و<code className="ltr rounded-lg bg-sunken px-2 py-0.5 font-sans text-ink">{'{product}'}</code> للمنتج.
      </p>
      {templates.length ? (
        <ul className="grid gap-3">
          {templates.map((template) => (
            <li key={template.id} className="card p-4">
              <div className="flex items-center gap-2">
                <h2 className="min-w-0 flex-1 truncate font-semibold">{template.name}</h2>
                <span className="text-sm text-muted">{KIND_LABEL[template.kind]}</span>
                <button type="button" className="icon-btn -me-2 -my-2 text-muted" aria-label={`خيارات ${template.name}`} onClick={() => setMenu(template)}>
                  <Ellipsis size={22} />
                </button>
              </div>
              <button type="button" className="mt-1 block w-full text-start" onClick={() => setEditing(template)}>
                <span dir="auto" className="block break-words whitespace-pre-wrap text-muted">{template.body}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="ما في قوالب" action={<button type="button" className="btn btn-main w-full" onClick={() => setEditing('new')}>قالب جديد</button>} />
      )}
      {menu && (
        <MenuSheet
          title={menu.name} onClose={() => setMenu(null)}
          items={[
            { label: 'تعديل', icon: <Pencil size={20} />, onSelect: () => setEditing(menu) },
            {
              label: 'نسخ', icon: <Copy size={20} />,
              onSelect: () => void guard(() => saveTemplate(null, { name: `${menu.name} (نسخة)`, kind: menu.kind, body: menu.body })),
            },
            {
              label: 'حذف', icon: <Trash2 size={20} />, danger: true,
              onSelect: () => deleteWithUndo({ kind: 'templates', id: menu.id, title: 'تحذف هالقالب؟', done: 'انحذف القالب' }),
            },
          ]}
        />
      )}
      {editing && <TemplateForm template={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </main>
  );
}

function TemplateForm({ template, onClose }: { template: Template | null; onClose: () => void }) {
  const [name, setName] = useState(template?.name ?? '');
  const [kind, setKind] = useState<TemplateKind>(template?.kind ?? 'first');
  const [body, setBody] = useState(template?.body ?? '');
  return (
    <Sheet title={template ? 'تعديل القالب' : 'قالب جديد'} onClose={onClose}>
      <div className="grid gap-4">
        <Field label="اسم القالب">
          {(id) => <input id={id} className="field" value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Segmented
          label="متى بينستخدم" value={kind} onChange={setKind}
          options={(Object.keys(KIND_LABEL) as TemplateKind[]).map((value) => ({ value, label: KIND_LABEL[value] }))}
        />
        <Field label="المسج">
          {(id) => <textarea id={id} dir={body ? 'auto' : 'rtl'} rows={7} className="field resize-none leading-7" value={body} onChange={(e) => setBody(e.target.value)} />}
        </Field>
        <button
          type="button" className="btn btn-main btn-big" disabled={!body.trim()}
          onClick={() => void guard(async () => {
            await saveTemplate(template?.id ?? null, { name: name.trim() || KIND_LABEL[kind], kind, body });
            showToast('انحفظ القالب');
            onClose();
          })}
        >
          احفظ
        </button>
      </div>
    </Sheet>
  );
}
