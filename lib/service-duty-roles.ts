export const SERVICE_DUTY_ROLE_KEYS = [
  "chazan_kabbalat",
  "chazan_shacharit",
  "chazan_musaf",
  "baal_koreh",
  "anim_zemirot"
] as const;

export type ServiceDutyRoleKey = (typeof SERVICE_DUTY_ROLE_KEYS)[number];

export type ServiceDutyRoleDef = {
  key: ServiceDutyRoleKey;
  label: string;
  /** נוסח להודעת וואטסאפ («השבת הינך …») */
  messagePhrase: string;
  wallSettingKey:
    | "showChazanKabbalat"
    | "showChazanShacharit"
    | "showChazanMusaf"
    | "showBaalKoreh"
    | "showAnimZemirot";
  prefKey: "willingChazan" | "willingBaalKoreh" | "willingAnimZemirot";
};

export const SERVICE_DUTY_ROLES: ServiceDutyRoleDef[] = [
  {
    key: "chazan_kabbalat",
    label: "חזן קבלת שבת",
    messagePhrase: "חזן קבלת שבת",
    wallSettingKey: "showChazanKabbalat",
    prefKey: "willingChazan"
  },
  {
    key: "chazan_shacharit",
    label: "חזן שחרית",
    messagePhrase: "חזן שחרית",
    wallSettingKey: "showChazanShacharit",
    prefKey: "willingChazan"
  },
  {
    key: "chazan_musaf",
    label: "חזן מוסף",
    messagePhrase: "חזן מוסף",
    wallSettingKey: "showChazanMusaf",
    prefKey: "willingChazan"
  },
  {
    key: "baal_koreh",
    label: "בעל קורא",
    messagePhrase: "קורא בתורה",
    wallSettingKey: "showBaalKoreh",
    prefKey: "willingBaalKoreh"
  },
  {
    key: "anim_zemirot",
    label: "אנעים זמירות",
    messagePhrase: "שר אנעים זמירות",
    wallSettingKey: "showAnimZemirot",
    prefKey: "willingAnimZemirot"
  }
];

export function isServiceDutyRoleKey(value: string): value is ServiceDutyRoleKey {
  return (SERVICE_DUTY_ROLE_KEYS as readonly string[]).includes(value);
}

export function serviceDutyRoleLabel(key: ServiceDutyRoleKey) {
  return SERVICE_DUTY_ROLES.find((r) => r.key === key)?.label ?? key;
}

export function serviceDutyMessagePhrase(key: ServiceDutyRoleKey) {
  return SERVICE_DUTY_ROLES.find((r) => r.key === key)?.messagePhrase ?? key;
}

export type ServiceDutyPrefs = {
  willingChazan: boolean;
  willingBaalKoreh: boolean;
  willingAnimZemirot: boolean;
};

export const EMPTY_SERVICE_DUTY_PREFS: ServiceDutyPrefs = {
  willingChazan: false,
  willingBaalKoreh: false,
  willingAnimZemirot: false
};

export type ServiceDutyWallSettings = {
  showChazanKabbalat: boolean;
  showChazanShacharit: boolean;
  showChazanMusaf: boolean;
  showBaalKoreh: boolean;
  showAnimZemirot: boolean;
  wallNameStyle: "prayer" | "full" | "first";
};

export const DEFAULT_SERVICE_DUTY_WALL_SETTINGS: ServiceDutyWallSettings = {
  showChazanKabbalat: true,
  showChazanShacharit: true,
  showChazanMusaf: true,
  showBaalKoreh: true,
  showAnimZemirot: true,
  wallNameStyle: "prayer"
};

export function wallSettingForRole(
  settings: ServiceDutyWallSettings,
  key: ServiceDutyRoleKey
): boolean {
  const def = SERVICE_DUTY_ROLES.find((r) => r.key === key);
  if (!def) return false;
  return Boolean(settings[def.wallSettingKey]);
}

export type ServiceDutyDisplayItem = {
  roleKey: ServiceDutyRoleKey;
  label: string;
  name: string;
};
