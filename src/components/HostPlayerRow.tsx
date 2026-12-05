import { memo } from 'react';
import { Trash2 } from 'lucide-react';
import type { PublicPlayer } from '../shared/types';
import { CandyPortrait } from './CandyPortrait';
export const HostPlayerRow=memo(function HostPlayerRow({player:p,isLobby,onRemove}:{player:PublicPlayer;isLobby:boolean;onRemove:(id:string)=>void}) {
  return <div className="flex items-center justify-between gap-2.5 rounded-2xl bg-white border border-[#EDE0C8] px-3 py-2.5">
    <div className="flex items-center gap-2.5 min-w-0"><CandyPortrait character={p.character} size={38}/><div className="min-w-0">
      <p className="text-sm font-bold text-[#2A1810] truncate" title={p.nickname}>{p.nickname}</p>
      <p className="text-[11px] font-semibold text-[#6E4F40] truncate">{isLobby?(p.connected||p.isBot?'Sẵn sàng':'Mất kết nối'):p.finishedPlace!==null?`Về đích · Hạng ${p.finishedPlace}`:`#${p.rank} · ${Math.round(p.progress*100)}%`}</p>
    </div></div>
    {isLobby&&!p.isBot&&<button type="button" onClick={()=>onRemove(p.id)} className="rounded-lg p-1.5 text-[#8A6D5B] hover:text-[#E0483E] hover:bg-[#FFF1EE] transition-colors cursor-pointer shrink-0" aria-label={`Mời ${p.nickname} rời phòng`} title="Mời rời phòng"><Trash2 className="w-4 h-4"/></button>}
  </div>;
});
