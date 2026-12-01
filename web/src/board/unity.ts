import { APP_NAME } from '@/lib/api';
import { colorName, hexRgb, type Card, type Link } from './model';

/** Unity'ye aktarılacak renkler: renk kartları ve yaratıkların renkleri, yukarıdan aşağı, tekrarsız. */
export type Swatch = { hex: string; name: string };
export function colorsFor(cards: Card[], links: Link[], branchRoot?: string): Swatch[] {
  let list = cards;
  if (branchRoot) {
    const seen = new Set([branchRoot]),
      q = [branchRoot];
    while (q.length) {
      const id = q.shift()!;
      for (const l of links)
        if (l.from === id && !seen.has(l.to)) {
          seen.add(l.to);
          q.push(l.to);
        }
    }
    list = cards.filter(c => seen.has(c.id));
  }
  const out: Swatch[] = [];
  for (const c of [...list].sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (c.type === 'color' && c.color) out.push({ hex: c.color.toUpperCase(), name: c.name || colorName(c.color) });
    else if (c.type === 'palette') (c.swatches || []).forEach(w => out.push({ hex: w.hex, name: w.name || colorName(w.hex) }));
    else if (c.type === 'creature') (c.colors || []).forEach((hx, i) => out.push({ hex: hx.toUpperCase(), name: `${c.name || 'Yaratık'} ${i + 1}` }));
  }
  const seenHex = new Set<string>();
  return out.filter(x => !seenHex.has(x.hex) && !!seenHex.add(x.hex));
}

/** C# tanımlayıcısı: Türkçe harfler sadeleşir, kelimeler BüyükHarfle birleşir. */
export function ident(name: string, fallback = 'Renk') {
  const tr: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u', Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U' };
  const s = String(name)
    .replace(/[çğıöşüâîûÇĞİÖŞÜ]/g, ch => tr[ch])
    .normalize('NFKD')
    .replace(/[^\w\s]/g, ' ');
  let id = s
    .split(/[\s_]+/)
    .filter(Boolean)
    .map(w => w[0].toUpperCase() + w.slice(1))
    .join('');
  if (!id) id = fallback;
  if (/^\d/.test(id)) id = fallback + id;
  return id;
}
export function uniqueNames(list: Swatch[]) {
  const used = new Map<string, number>();
  return list.map((x, i) => {
    const base = ident(x.name, 'Renk' + (i + 1)),
      n = used.get(base) || 0;
    used.set(base, n + 1);
    return { ...x, id: n ? base + (n + 1) : base };
  });
}

/** Unity'nin renk seçicisine eklenebilen .colors dosyası (ColorPresetLibrary). */
export function unityColors(list: Swatch[]) {
  const f = (v: number) => String(+v.toFixed(5));
  const q = (v: string) => (/^[\p{L}\p{N} ._-]+$/u.test(v) ? v : JSON.stringify(v));
  let out =
    '%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n--- !u!114 &1\nMonoBehaviour:\n  m_ObjectHideFlags: 52\n  m_CorrespondingSourceObject: {fileID: 0}\n  m_PrefabInstance: {fileID: 0}\n  m_PrefabAsset: {fileID: 0}\n  m_GameObject: {fileID: 0}\n  m_Enabled: 1\n  m_EditorHideFlags: 0\n  m_Script: {fileID: 12323, guid: 0000000000000000e000000000000000, type: 0}\n  m_Name: \n  m_EditorClassIdentifier: \n  m_Presets:\n';
  for (const c of list) {
    const [r, g, b] = hexRgb(c.hex).map(v => v / 255);
    out += `  - m_Name: ${q(c.name)}\n    m_Color: {r: ${f(r)}, g: ${f(g)}, b: ${f(b)}, a: 1}\n`;
  }
  return out;
}

export function csharp(list: Swatch[], cls: string, version: string) {
  const named = uniqueNames(list);
  const lines = named.map(c => {
    const [r, g, b] = hexRgb(c.hex);
    return `    /// <summary>${c.name} (${c.hex})</summary>\n    public static readonly Color32 ${c.id} = new Color32(${r}, ${g}, ${b}, 255);`;
  });
  return `// ${APP_NAME} v${version} tarafından oluşturuldu: ${new Date().toISOString().slice(0, 10)}\n// Kullanım: GetComponent<Renderer>().material.color = ${cls}.${named[0]?.id || 'Renk1'};\nusing UnityEngine;\n\npublic static class ${cls}\n{\n${lines.join('\n\n')}\n\n    public static readonly Color32[] Tumu =\n    {\n        ${named.map(c => c.id).join(',\n        ')}\n    };\n}\n`;
}
