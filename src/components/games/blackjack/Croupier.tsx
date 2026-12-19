/** Smokinli krupiye: SVG ile çizilmiş yarım boy figür. */
export function Croupier({ talking }: { talking?: boolean }) {
  return (
    <svg className={`bj-croupier ${talking ? 'talking' : ''}`} viewBox="0 0 220 230" aria-hidden>
      <defs>
        <linearGradient id="cr-suit" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#2b2b33" /><stop offset="1" stopColor="#0d0d11" /></linearGradient>
        <linearGradient id="cr-skin" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#f0c9a4" /><stop offset="1" stopColor="#d9a57d" /></linearGradient>
        <linearGradient id="cr-vest" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#8b1a1a" /><stop offset="1" stopColor="#4d0b0b" /></linearGradient>
        <radialGradient id="cr-glow" cx=".5" cy=".3" r=".8"><stop offset="0" stopColor="#ffd98a" stopOpacity=".35" /><stop offset="1" stopColor="#ffd98a" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="110" cy="70" rx="100" ry="80" fill="url(#cr-glow)" />
      {/* omuzlar ve smokin */}
      <path d="M10 230 Q14 150 70 134 L150 134 Q206 150 210 230 Z" fill="url(#cr-suit)" />
      <path d="M78 134 L110 232 L142 134 Z" fill="#f4f1ea" />
      <path d="M86 150 L110 232 L134 150 L122 150 L110 196 L98 150 Z" fill="url(#cr-vest)" />
      <path d="M70 134 L100 134 L84 186 L56 168 Z" fill="#17171c" />
      <path d="M150 134 L120 134 L136 186 L164 168 Z" fill="#17171c" />
      {[158, 174, 190].map((y) => <circle key={y} cx="110" cy={y} r="2.4" fill="#e8c46a" />)}
      {/* papyon */}
      <path d="M110 138 L90 128 L90 148 Z M110 138 L130 128 L130 148 Z" fill="#a01616" />
      <rect x="105" y="132" width="10" height="12" rx="3" fill="#7d0f0f" />
      {/* boyun ve yüz */}
      <rect x="95" y="112" width="30" height="26" rx="8" fill="url(#cr-skin)" />
      <ellipse cx="110" cy="84" rx="34" ry="40" fill="url(#cr-skin)" />
      <ellipse cx="76" cy="88" rx="6" ry="9" fill="#d9a57d" />
      <ellipse cx="144" cy="88" rx="6" ry="9" fill="#d9a57d" />
      {/* saç */}
      <path d="M76 78 Q72 38 110 36 Q150 38 144 78 Q138 56 110 54 Q84 56 76 78 Z" fill="#17120e" />
      {/* göz, kaş */}
      <g className="cr-eyes">
        <ellipse cx="97" cy="84" rx="4.2" ry="3.4" fill="#fff" /><ellipse cx="123" cy="84" rx="4.2" ry="3.4" fill="#fff" />
        <circle cx="97.6" cy="84.4" r="2.2" fill="#2a1a10" /><circle cx="123.6" cy="84.4" r="2.2" fill="#2a1a10" />
      </g>
      <path d="M90 74 Q97 70 104 74 M116 74 Q123 70 130 74" stroke="#17120e" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M110 86 L106 98 L113 98" stroke="#b9805c" strokeWidth="2" fill="none" strokeLinecap="round" />
      {/* bıyık ve ağız */}
      <path d="M96 105 Q110 98 124 105 Q110 103 96 105 Z" fill="#17120e" />
      <path className="cr-mouth" d="M101 111 Q110 117 119 111" stroke="#8a3a2a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {/* yaka ve isim künyesi */}
      <rect x="46" y="176" width="46" height="14" rx="3" fill="#e8c46a" />
      <text x="69" y="186.5" textAnchor="middle" fontFamily="Outfit, sans-serif" fontWeight="800" fontSize="8" fill="#2a1a00">VIKTOR</text>
    </svg>
  );
}
