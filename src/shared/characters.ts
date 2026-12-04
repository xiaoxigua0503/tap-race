import type {
  CottonAccessory,
  CottonCharacter,
  CottonExpression,
  CottonPaletteId,
  CottonSilhouette,
} from './types';

export interface PaletteSpec {
  id: CottonPaletteId;
  nameVi: string;
  highlight: string;
  base: string;
  mid: string;
  shadow: string;
  swirl: string;
  coneTop: string;
  coneBottom: string;
  cheek: string;
}

export const COTTON_PALETTES: Record<CottonPaletteId, PaletteSpec> = {
  strawberry: {
    id: 'strawberry',
    nameVi: 'Dâu Tây Phấn',
    highlight: '#FFF0F5',
    base: '#FFB6CE',
    mid: '#F47EA6',
    shadow: '#C94E7B',
    swirl: '#FFE0EC',
    coneTop: '#F6D39B',
    coneBottom: '#CE9248',
    cheek: '#FF6B93',
  },
  pandan: {
    id: 'pandan',
    nameVi: 'Cốm Xanh Mát',
    highlight: '#F3FFE8',
    base: '#BCEE9F',
    mid: '#7FD163',
    shadow: '#4A9C38',
    swirl: '#E3FAD0',
    coneTop: '#F2D29B',
    coneBottom: '#C48A47',
    cheek: '#FF8A80',
  },
  mango: {
    id: 'mango',
    nameVi: 'Xoài Cát Vàng',
    highlight: '#FFFBE6',
    base: '#FFE27D',
    mid: '#FBBF3B',
    shadow: '#CE8214',
    swirl: '#FFF2B8',
    coneTop: '#F3C998',
    coneBottom: '#B87B3B',
    cheek: '#FF7043',
  },
  taro: {
    id: 'taro',
    nameVi: 'Khoai Môn Tím',
    highlight: '#F9F2FF',
    base: '#DFC5FE',
    mid: '#B68CEB',
    shadow: '#7D51BA',
    swirl: '#F0E1FF',
    coneTop: '#F5D6A2',
    coneBottom: '#C58B49',
    cheek: '#FF8BB2',
  },
  ocean: {
    id: 'ocean',
    nameVi: 'Biển Hạ Long',
    highlight: '#EEFBFF',
    base: '#9EE7FA',
    mid: '#4FC2E8',
    shadow: '#1D84B5',
    swirl: '#D6F5FF',
    coneTop: '#F5D59E',
    coneBottom: '#C98A49',
    cheek: '#FF8599',
  },
  peach: {
    id: 'peach',
    nameVi: 'Đào Tiên Hồng',
    highlight: '#FFF3EC',
    base: '#FFC5A3',
    mid: '#FA9367',
    shadow: '#C85D35',
    swirl: '#FFE2D1',
    coneTop: '#F3D29D',
    coneBottom: '#BF8442',
    cheek: '#FF6B6B',
  },
  mint: {
    id: 'mint',
    nameVi: 'Bạc Hà Sương',
    highlight: '#EDFFF9',
    base: '#9FF2DC',
    mid: '#4AD1B0',
    shadow: '#1E967B',
    swirl: '#D4FAF0',
    coneTop: '#F4D5A1',
    coneBottom: '#C28946',
    cheek: '#FF829E',
  },
  lotus: {
    id: 'lotus',
    nameVi: 'Hoa Sen Hồng',
    highlight: '#FFF8FB',
    base: '#FFD9EA',
    mid: '#F7A6C8',
    shadow: '#C26791',
    swirl: '#FFF0F7',
    coneTop: '#F7DC9F',
    coneBottom: '#CC914B',
    cheek: '#FF6F91',
  },
};

export const SILHOUETTE_LIST: { id: CottonSilhouette; nameVi: string }[] = [
  { id: 'classic-cloud', nameVi: 'Mây Bồng Bềnh' },
  { id: 'swirl-cone', nameVi: 'Xoắn Ốc' },
  { id: 'bear-tuft', nameVi: 'Gấu Bông' },
  { id: 'star-puff', nameVi: 'Ngôi Sao' },
  { id: 'bunny-fluff', nameVi: 'Thỏ Ngọc' },
  { id: 'crown-bun', nameVi: 'Bánh Bao' },
];

export const PALETTE_IDS: CottonPaletteId[] = Object.keys(
  COTTON_PALETTES,
) as CottonPaletteId[];

export const ACCESSORY_LIST: { id: CottonAccessory; nameVi: string }[] = [
  { id: 'none', nameVi: 'Tươi Tắn' },
  { id: 'non-la', nameVi: 'Nón Lá' },
  { id: 'khan-ran', nameVi: 'Khăn Rằn' },
  { id: 'sunglasses', nameVi: 'Kính Râm' },
  { id: 'red-ribbon', nameVi: 'Nơ Đỏ' },
  { id: 'hoa-mai', nameVi: 'Hoa Mai' },
];

export const EXPRESSION_LIST: CottonExpression[] = [
  'happy',
  'cheerful',
  'determined',
  'wink',
];

export interface CharacterCombo {
  comboKey: string;
  silhouette: CottonSilhouette;
  paletteId: CottonPaletteId;
  accessory: CottonAccessory;
}

/**
 * Generates all 6 * 8 * 6 = 288 distinct visual combinations.
 * Ensures up to 100+ players never share the exact same design+color+accessory combo.
 */
export function buildCharacterInventory(): CharacterCombo[] {
  const combos: CharacterCombo[] = [];
  for (const sil of SILHOUETTE_LIST) {
    for (const pal of PALETTE_IDS) {
      for (const acc of ACCESSORY_LIST) {
        combos.push({
          comboKey: `${sil.id}|${pal}|${acc.id}`,
          silhouette: sil.id,
          paletteId: pal,
          accessory: acc.id,
        });
      }
    }
  }
  return combos;
}

export const ALL_CHARACTER_COMBOS = buildCharacterInventory();

export function createCharacterFromCombo(
  combo: CharacterCombo,
  expression: CottonExpression,
): CottonCharacter {
  const silName =
    SILHOUETTE_LIST.find((s) => s.id === combo.silhouette)?.nameVi ?? 'Kẹo Bông';
  const palName = COTTON_PALETTES[combo.paletteId]?.nameVi ?? '';
  const accName =
    ACCESSORY_LIST.find((a) => a.id === combo.accessory)?.nameVi ?? '';
  const displayLabel =
    combo.accessory === 'none'
      ? `${silName} · ${palName}`
      : `${silName} · ${palName} · ${accName}`;

  return {
    comboKey: combo.comboKey,
    silhouette: combo.silhouette,
    paletteId: combo.paletteId,
    accessory: combo.accessory,
    expression,
    displayLabel,
  };
}

export function formatShortNickname(nickname: string, maxChars = 9): string {
  const trimmed = nickname.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars - 1)}…`;
}
