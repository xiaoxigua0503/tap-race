import type {
  CottonAccessory,
  CottonCharacter,
  CottonExpression,
  CottonPaletteId,
  CottonSilhouette,
  CottonSpriteId,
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

export interface CottonSpriteSpec {
  id: CottonSpriteId;
  url: string;
  nameVi: string;
  silhouette: CottonSilhouette;
  paletteId: CottonPaletteId;
  accessory: CottonAccessory;
}

/**
 * The 12 individual transparent WebP cotton candy racer sprites extracted from the festival sheet.
 * Every sprite shares identical 256x256 dimensions and aligned ground-foot anchor (128, 240).
 */
export const COTTON_SPRITE_ROSTER: CottonSpriteSpec[] = [
  {
    id: 'candy-01',
    url: '/assets/characters/candy_01.webp',
    nameVi: 'Mây Dâu · Nón Lá',
    silhouette: 'classic-cloud',
    paletteId: 'strawberry',
    accessory: 'non-la',
  },
  {
    id: 'candy-02',
    url: '/assets/characters/candy_02.webp',
    nameVi: 'Xoắn Đào · Sao Vàng',
    silhouette: 'swirl-cone',
    paletteId: 'peach',
    accessory: 'red-ribbon',
  },
  {
    id: 'candy-03',
    url: '/assets/characters/candy_03.webp',
    nameVi: 'Chỏm Tím · Hoa Sen',
    silhouette: 'swirl-cone',
    paletteId: 'taro',
    accessory: 'hoa-mai',
  },
  {
    id: 'candy-04',
    url: '/assets/characters/candy_04.webp',
    nameVi: 'Mây Cốm · Quạt Sen',
    silhouette: 'classic-cloud',
    paletteId: 'pandan',
    accessory: 'hoa-mai',
  },
  {
    id: 'candy-05',
    url: '/assets/characters/candy_05.webp',
    nameVi: 'Bông Biển · Nơ Đỏ',
    silhouette: 'crown-bun',
    paletteId: 'ocean',
    accessory: 'red-ribbon',
  },
  {
    id: 'candy-06',
    url: '/assets/characters/candy_06.webp',
    nameVi: 'Ngôi Sao · Nón Lá',
    silhouette: 'star-puff',
    paletteId: 'mango',
    accessory: 'non-la',
  },
  {
    id: 'candy-07',
    url: '/assets/characters/candy_07.webp',
    nameVi: 'Gấu Hồng · Hoa Sen',
    silhouette: 'bear-tuft',
    paletteId: 'strawberry',
    accessory: 'hoa-mai',
  },
  {
    id: 'candy-08',
    url: '/assets/characters/candy_08.webp',
    nameVi: 'Xoắn Tím · Sao Vàng',
    silhouette: 'swirl-cone',
    paletteId: 'taro',
    accessory: 'red-ribbon',
  },
  {
    id: 'candy-09',
    url: '/assets/characters/candy_09.webp',
    nameVi: 'Mây Ngọc · Quạt Sen',
    silhouette: 'classic-cloud',
    paletteId: 'mint',
    accessory: 'hoa-mai',
  },
  {
    id: 'candy-10',
    url: '/assets/characters/candy_10.webp',
    nameVi: 'Trái Tim · Nón Lá',
    silhouette: 'crown-bun',
    paletteId: 'lotus',
    accessory: 'non-la',
  },
  {
    id: 'candy-11',
    url: '/assets/characters/candy_11.webp',
    nameVi: 'Xoắn Kem · Nơ Đỏ',
    silhouette: 'swirl-cone',
    paletteId: 'mango',
    accessory: 'red-ribbon',
  },
  {
    id: 'candy-12',
    url: '/assets/characters/candy_12.webp',
    nameVi: 'Cánh Sen · Hoa Vàng',
    silhouette: 'crown-bun',
    paletteId: 'lotus',
    accessory: 'hoa-mai',
  },
];

export const COTTON_SPRITE_BY_ID: Record<CottonSpriteId, CottonSpriteSpec> =
  Object.fromEntries(COTTON_SPRITE_ROSTER.map((s) => [s.id, s])) as Record<
    CottonSpriteId,
    CottonSpriteSpec
  >;

export const EXPRESSION_LIST: CottonExpression[] = [
  'happy',
  'cheerful',
  'determined',
  'wink',
];

export interface CharacterCombo {
  comboKey: string;
  spriteId: CottonSpriteId;
  spriteUrl: string;
  silhouette: CottonSilhouette;
  paletteId: CottonPaletteId;
  accessory: CottonAccessory;
  displayLabel: string;
  batchIndex: number;
}

/**
 * Legacy inventory: 9 batches of the same 12 baked sprites (108 keys, 12 visuals).
 * Palette/accessory/expression metadata does not modify these complete skins.
 * Player identity is the player ID; appearances may be shared freely.
 */
export function buildCharacterInventory(): CharacterCombo[] {
  const combos: CharacterCombo[] = [];
  for (let batch = 1; batch <= 9; batch++) {
    for (const sprite of COTTON_SPRITE_ROSTER) {
      combos.push({
        comboKey: `${sprite.id}#${batch}`,
        spriteId: sprite.id,
        spriteUrl: sprite.url,
        silhouette: sprite.silhouette,
        paletteId: sprite.paletteId,
        accessory: sprite.accessory,
        displayLabel: sprite.nameVi,
        batchIndex: batch,
      });
    }
  }
  return combos;
}

export const ALL_CHARACTER_COMBOS = buildCharacterInventory();

export function createCharacterFromCombo(
  combo: CharacterCombo,
  expression: CottonExpression,
): CottonCharacter {
  return {
    comboKey: combo.comboKey,
    spriteId: combo.spriteId,
    spriteUrl: combo.spriteUrl,
    silhouette: combo.silhouette,
    paletteId: combo.paletteId,
    accessory: combo.accessory,
    expression,
    displayLabel: combo.displayLabel,
  };
}

export function formatShortNickname(nickname: string, maxChars = 9): string {
  const trimmed = nickname.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars - 1)}…`;
}
