/** 纯矢量探店插画：遮阳棚小店 + 到店定位 + 笔记手机，无远程图片依赖。 */
const STRIPES = Array.from({ length: 8 }, (_, i) => i);

export default function ShopArt() {
  return <svg className="campus-art" viewBox="0 0 430 230" fill="none" aria-hidden="true">
    <ellipse cx="214" cy="205" rx="192" ry="17" fill="#f6e1dc"/>
    <path d="M30 203h370" stroke="#ead2cc" strokeWidth="2" strokeLinecap="round"/>

    {/* 店铺主体 */}
    <rect x="118" y="82" width="172" height="120" rx="6" fill="#fffaf7" stroke="#efd8d2" strokeWidth="2"/>
    <rect x="110" y="70" width="188" height="16" rx="5" fill="#463c3a"/>
    <rect x="166" y="46" width="76" height="26" rx="8" fill="#ff5a4e"/>
    <path d="M180 59h48" stroke="#fff" strokeWidth="4" strokeLinecap="round"/>
    <circle cx="204" cy="40" r="3" fill="#463c3a"/>
    <path d="M204 43v4" stroke="#463c3a" strokeWidth="2"/>

    {/* 条纹遮阳棚 */}
    {STRIPES.map(i => <rect key={i} x={114 + i * 22.5} y="86" width="22.5" height="20" fill={i % 2 ? '#fff' : '#ff6f5f'}/>)}
    {STRIPES.map(i => <circle key={i} cx={125.25 + i * 22.5} cy="106" r="11.25" fill={i % 2 ? '#fff' : '#ff6f5f'}/>)}
    <path d="M114 86h180" stroke="#e5483c" strokeWidth="2"/>

    {/* 橱窗：桌子与咖啡 */}
    <rect x="132" y="126" width="78" height="56" rx="5" fill="#dcefee" stroke="#c4dedd" strokeWidth="2"/>
    <path d="M140 164h62M152 164v14M190 164v14" stroke="#8e7c78" strokeWidth="3" strokeLinecap="round"/>
    <path d="M160 150h14v9a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5v-9Z" fill="#fff"/>
    <path d="M174 153h3a3 3 0 0 1 0 6h-3" stroke="#fff" strokeWidth="2"/>
    <path d="M164 146c0-3 3-3 3-6M170 146c0-3 3-3 3-6" stroke="#ff8f84" strokeWidth="2" strokeLinecap="round"/>
    <path d="M139 134l10-6M139 142l18-11" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".8"/>

    {/* 门 */}
    <rect x="226" y="124" width="48" height="78" rx="5" fill="#ffd3cd" stroke="#f3b8b0" strokeWidth="2"/>
    <rect x="233" y="132" width="34" height="28" rx="3" fill="#fff4f2"/>
    <circle cx="265" cy="170" r="3" fill="#c9483e"/>

    {/* 门口绿植 */}
    <path d="M103 202l4-18h14l4 18h-22Z" fill="#c9726a"/>
    <ellipse cx="114" cy="174" rx="12" ry="15" fill="#9fc8b9"/>
    <path d="M285 202l3-14h12l3 14h-18Z" fill="#c9726a"/>
    <ellipse cx="294" cy="180" rx="10" ry="12" fill="#b4d6c9"/>

    {/* 到店定位 + 足迹 */}
    <path d="M66 166c18-6 30 4 44-2" stroke="#c9483e" strokeWidth="2.5" strokeDasharray="5 5" strokeLinecap="round"/>
    <circle cx="66" cy="166" r="5" fill="#c9483e" stroke="#fff" strokeWidth="2"/>
    <path d="M66 92c-15 0-24 11-24 23 0 16 24 34 24 34s24-18 24-34c0-12-9-23-24-23Z" fill="#ff5a4e" stroke="#fff3f1" strokeWidth="3"/>
    <path d="m59 115 5 5 10-11" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>

    {/* 笔记手机 */}
    <g transform="rotate(8 352 112)">
      <rect x="322" y="56" width="62" height="108" rx="11" fill="#463c3a"/>
      <rect x="327" y="66" width="52" height="88" rx="6" fill="#fff"/>
      <rect x="332" y="71" width="42" height="34" rx="4" fill="#ffd3cd"/>
      <path d="m336 101 10-12 8 8 6-6 10 10" stroke="#ff6f5f" strokeWidth="2.5" strokeLinejoin="round"/>
      <circle cx="364" cy="80" r="4" fill="#fff"/>
      <path d="M333 113h40M333 121h28" stroke="#e8dcd9" strokeWidth="3" strokeLinecap="round"/>
      <path d="M340 137c-3-4-9-1-6 4l6 5 6-5c3-5-3-8-6-4Z" fill="#ff5a4e"/>
      <path d="M356 141h16" stroke="#e8dcd9" strokeWidth="3" strokeLinecap="round"/>
    </g>

    {/* 点缀 */}
    <path d="M300 40h26M313 30v20" stroke="#f0c7c0" strokeWidth="3" strokeLinecap="round"/>
    <path d="m104 38 3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7Z" fill="#f0a49b"/>
    <path d="m396 182 2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5Z" fill="#f0a49b"/>
    <circle cx="352" cy="26" r="12" fill="#ffb4aa"/>
  </svg>;
}
