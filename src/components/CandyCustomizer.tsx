import { useMemo, useState } from 'react';
import { BODY_DESIGNS, BODY_COLORS, ITEMS, DEFAULT_APPEARANCE, characterFromAppearance, randomAppearance, type Appearance } from '../shared/appearance';
import { COTTON_SPRITE_ROSTER } from '../shared/characters';
import { CottonCandyAvatar } from './CottonCandyAvatar';
import { CandyPortrait } from './CandyPortrait';

interface Props {
  initial: Appearance;
  motionId: string;
  connected: boolean;
  onReady: (appearance: Appearance) => Promise<string | null>;
}
export function CandyCustomizer({ initial, motionId, connected, onReady }: Props) {
  const [draft, setDraft] = useState<Appearance>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const preview = useMemo(() => characterFromAppearance(draft), [draft]);
  const choiceClass = (selected: boolean) => `rounded-xl border-2 px-3 py-2 text-xs font-bold cursor-pointer ${selected ? 'border-[#16796F] bg-[#DDF3E9] text-[#125C53]' : 'border-[#E6D4B6] bg-white text-[#4F372A]'}`;
  const change = (patch: Partial<Extract<Appearance, { kind: 'modular' }>>) => {
    setDraft(prev => ({ ...(prev.kind === 'modular' ? prev : DEFAULT_APPEARANCE as Extract<Appearance, {kind: 'modular'}>), ...patch }));
    setError('');
  };
  return (
    <section className="min-h-dvh max-w-md mx-auto bg-[#FBF4E6] text-[#2A1810] px-4 pt-5 pb-32" data-testid="candy-customizer" aria-labelledby="style-title">
      <h1 id="style-title" className="font-display text-2xl font-extrabold text-center">Tạo kẹo của bạn</h1>
      <p className="text-center text-sm font-bold text-[#16796F]">Style your candy</p>
      <div className="sticky top-0 z-10 flex flex-col items-center bg-[#FBF4E6] rounded-3xl py-1">
        <CottonCandyAvatar character={preview} size={224} motionId={motionId} idle expressive />
        <p className="text-xs font-bold text-center" data-testid="style-preview-label">{preview.displayLabel}</p>
      </div>
      <div className="flex gap-2 mt-4" role="group" aria-label="Loại kẹo / Candy category">
        <button type="button" aria-pressed={draft.kind === 'modular'} className={choiceClass(draft.kind === 'modular')} onClick={() => setDraft({ ...DEFAULT_APPEARANCE })}>Tự tạo / Build your own</button>
        <button type="button" aria-pressed={draft.kind === 'preset'} className={choiceClass(draft.kind === 'preset')} onClick={() => setDraft({ kind: 'preset', presetId: 'candy-01' })}>Mẫu có sẵn / Complete skins</button>
      </div>
      {draft.kind === 'modular' ? <>
        <fieldset className="mt-4"><legend className="font-bold text-sm mb-2">Dáng kẹo / Body design</legend>
          <div className="grid grid-cols-3 gap-2">{BODY_DESIGNS.map(body => <button key={body.id} type="button" aria-pressed={draft.bodyId === body.id} className={choiceClass(draft.bodyId === body.id)} onClick={() => change({ bodyId: body.id })}>
            <img src={`/assets/customization/body-${body.id}-cream.webp`} alt="" width={68} height={68} className="mx-auto" />{body.label}
          </button>)}</div>
        </fieldset>
        <fieldset className="mt-4"><legend className="font-bold text-sm mb-2">Màu kẹo / Body color</legend>
          <div className="flex flex-wrap gap-2">{BODY_COLORS.map(color => <button key={color.id} type="button" title={color.label} aria-label={color.label} aria-pressed={draft.colorId === color.id} onClick={() => change({ colorId: color.id })} className={`w-11 h-11 rounded-full border-[3px] cursor-pointer ${draft.colorId === color.id ? 'border-[#16796F] ring-2 ring-[#16796F]/25' : 'border-white'}`} style={{ backgroundColor: color.hex }}>{draft.colorId === color.id ? '✓' : ''}</button>)}</div>
        </fieldset>
        {(['head', 'neck', 'held'] as const).map(slot => {
          const key = `${slot}Id` as 'headId' | 'neckId' | 'heldId';
          const label = slot === 'head' ? 'Trên đầu / Head' : slot === 'neck' ? 'Khăn / Neck' : 'Cầm tay hoặc ngực / Hand or chest';
          const items = ITEMS.filter(item => slot === 'held' ? item.slot === 'hand' || item.slot === 'chest' : item.slot === slot);
          return <fieldset key={slot} className="mt-4"><legend className="font-bold text-sm mb-2">{label}</legend>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={draft[key] === 'none'} className={choiceClass(draft[key] === 'none')} onClick={() => change({ [key]: 'none' })}>Không / None</button>
              {items.map(item => <button key={item.id} type="button" aria-pressed={draft[key] === item.id} className={choiceClass(draft[key] === item.id)} onClick={() => change({ [key]: item.id })}>
                <CandyPortrait character={characterFromAppearance({ ...draft, [key]: item.id } as Appearance)} size={60} className="mx-auto" />{item.label}
              </button>)}
            </div>
          </fieldset>;
        })}
      </> : <>
        <p className="mt-4 text-xs text-[#6E4F40]">Mẫu hoàn chỉnh, màu và phụ kiện cố định. / Complete skins with fixed colors and accessories.</p>
        <div className="grid grid-cols-3 gap-2 mt-2">{COTTON_SPRITE_ROSTER.map(preset => <button key={preset.id} type="button" aria-pressed={draft.presetId === preset.id} className={choiceClass(draft.presetId === preset.id)} onClick={() => setDraft({ kind: 'preset', presetId: preset.id })}>
          <CandyPortrait character={characterFromAppearance({ kind: 'preset', presetId: preset.id })} size={76} className="mx-auto" />{preset.nameVi}
        </button>)}</div>
      </>}
      {error && <p role="alert" className="mt-3 text-sm font-bold text-[#B93A32]">{error}</p>}
      <div className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-20 grid grid-cols-2 gap-2 bg-[#FBF4E6] border-t border-[#E6D4B6] px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        <button type="button" className="rounded-2xl border-2 border-[#DFC79E] px-3 py-3 font-bold text-sm cursor-pointer" onClick={() => { setDraft(randomAppearance()); setError(''); }} disabled={saving}>Ngẫu nhiên / Surprise me</button>
        <button type="button" data-testid="style-ready" disabled={saving || !connected} className="rounded-2xl bg-[#16796F] text-white px-4 py-3 font-bold text-sm cursor-pointer disabled:opacity-50" onClick={async () => {
          setSaving(true); setError('');
          try { const result = await onReady(draft); if (result) setError(result); }
          catch { setError('Không thể lưu / Could not save. Try again.'); }
          finally { setSaving(false); }
        }}>{saving ? 'Đang lưu… / Saving…' : connected ? 'Sẵn sàng / Ready' : 'Đang kết nối… / Connecting…'}</button>
      </div>
    </section>
  );
}
