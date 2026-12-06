const RIM_BOLTS = Array.from({ length: 12 }, (_, index) => {
  const angle = (index * Math.PI) / 6;
  return {
    x: 300 + Math.cos(angle) * 116,
    y: 334 + Math.sin(angle) * 116,
  };
});

const GAUGE_TICKS = Array.from({ length: 9 }, (_, index) => {
  const angle = ((200 + index * 17.5) * Math.PI) / 180;
  return {
    x1: 398 + Math.cos(angle) * 20,
    y1: 126 + Math.sin(angle) * 20,
    x2: 398 + Math.cos(angle) * 26,
    y2: 126 + Math.sin(angle) * 26,
  };
});

const MOTOR_FINS = Array.from({ length: 17 }, (_, index) => 642 + index * 11);

const FAN_SPOKES = Array.from({ length: 12 }, (_, index) => {
  const angle = (index * Math.PI) / 6;
  return {
    x1: 848 + Math.cos(angle) * 17,
    y1: 338 + Math.sin(angle) * 17,
    x2: 848 + Math.cos(angle) * 45,
    y2: 338 + Math.sin(angle) * 45,
  };
});

const WHEEL_SPOKES = Array.from({ length: 6 }, (_, index) => {
  const angle = (index * Math.PI) / 3;
  return {
    x1: 88 + Math.cos(angle) * 6,
    y1: 274 + Math.sin(angle) * 6,
    x2: 88 + Math.cos(angle) * 23,
    y2: 274 + Math.sin(angle) * 23,
  };
});

const VANES = Array.from({ length: 8 }, (_, index) => index * 45);

/**
 * Насосный агрегат на раме: разрез насоса, подшипниковый узел,
 * муфта в ограждении и электродвигатель с вентилятором.
 * Декоративная иллюстрация для панели входа.
 */
export function LoginSchematic() {
  return (
    <svg
      className="login-schematic"
      viewBox="0 0 960 540"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="login-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a6bac4" />
          <stop offset="0.46" stopColor="#687f8b" />
          <stop offset="1" stopColor="#2e4551" />
        </linearGradient>

        <linearGradient id="login-steel-dark" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#526975" />
          <stop offset="0.55" stopColor="#304752" />
          <stop offset="1" stopColor="#172b36" />
        </linearGradient>

        <linearGradient id="login-motor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b9c9cf" />
          <stop offset="0.42" stopColor="#7d949f" />
          <stop offset="1" stopColor="#344b57" />
        </linearGradient>

        <linearGradient id="login-bronze" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4cb97" />
          <stop offset="0.48" stopColor="#d69559" />
          <stop offset="1" stopColor="#8f5429" />
        </linearGradient>

        <linearGradient id="login-base" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#405863" />
          <stop offset="1" stopColor="#172a34" />
        </linearGradient>

        <radialGradient id="login-cut" cx="0.42" cy="0.36" r="0.75">
          <stop offset="0" stopColor="#29414c" />
          <stop offset="0.62" stopColor="#162a34" />
          <stop offset="1" stopColor="#0c1d26" />
        </radialGradient>

        <radialGradient id="login-glow" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#e0a06c" stopOpacity="0.2" />
          <stop offset="0.58" stopColor="#e0a06c" stopOpacity="0.05" />
          <stop offset="1" stopColor="#e0a06c" stopOpacity="0" />
        </radialGradient>

        <pattern id="login-mesh" width="9" height="9" patternUnits="userSpaceOnUse">
          <path d="M0 9L9 0" stroke="#dfe8ec" strokeOpacity="0.2" />
        </pattern>

        <filter id="login-shadow" x="-20%" y="-80%" width="140%" height="260%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
      </defs>

      <g className="login-schematic__backdrop">
        <circle cx="300" cy="334" r="196" />
        <circle cx="300" cy="334" r="168" strokeDasharray="2 11" />
        <circle cx="762" cy="338" r="168" strokeDasharray="2 11" />
        <path d="M34 334H926M300 46V514" strokeDasharray="3 10" />
        <path d="M84 334H250M350 334H710" strokeDasharray="1 14" />
      </g>

      <ellipse
        cx="486"
        cy="514"
        rx="404"
        ry="13"
        fill="#061118"
        opacity="0.6"
        filter="url(#login-shadow)"
      />

      <circle cx="300" cy="334" r="186" fill="url(#login-glow)" />

      {/* Рама */}
      <g className="login-schematic__base">
        <path d="M68 476H886L914 498L898 512H56L42 498Z" fill="url(#login-base)" />
        <path d="M72 476H884" stroke="#c8d8dd" strokeOpacity="0.45" />
        <path d="M56 512H898" stroke="#0a1922" strokeOpacity="0.8" />
        <path d="M120 476V512M220 476V512M740 476V512M840 476V512" stroke="#0d202a" strokeOpacity="0.55" />
        <path d="M86 486H884" stroke="#8fa5b0" strokeOpacity="0.1" />
        <path d="M126 514V520H174V514M792 514V520H840V514" fill="#1b303b" />
        <circle cx="94" cy="494" r="2.5" fill="#c8d8dd" fillOpacity="0.5" />
        <circle cx="866" cy="494" r="2.5" fill="#c8d8dd" fillOpacity="0.5" />
        <path d="M250 476V512M300 476V512" stroke="#0d202a" strokeOpacity="0.22" />
        <g fill="#0b1b24" stroke="#8fa5b0" strokeOpacity="0.32">
          <circle cx="160" cy="500" r="2.7" />
          <circle cx="360" cy="500" r="2.7" />
          <circle cx="560" cy="500" r="2.7" />
          <circle cx="760" cy="500" r="2.7" />
          <circle cx="856" cy="500" r="2.7" />
        </g>
      </g>

      {/* Электродвигатель */}
      <g className="login-schematic__motor">
        <path d="M648 416H702L690 476H658Z" fill="url(#login-steel-dark)" stroke="#8da3ae" strokeOpacity="0.35" />
        <path d="M788 416H842L830 476H798Z" fill="url(#login-steel-dark)" stroke="#8da3ae" strokeOpacity="0.35" />
        <path d="M658 476H798" stroke="#0e202a" strokeOpacity="0.7" />

        <rect x="620" y="262" width="234" height="154" rx="42" fill="url(#login-motor)" />
        <path d="M652 264H820" stroke="#dbe7ea" strokeOpacity="0.5" strokeWidth="1.2" />
        <path d="M638 407H830" stroke="#12252f" strokeOpacity="0.55" />

        <g stroke="#243b46" strokeOpacity="0.5" strokeWidth="2">
          {MOTOR_FINS.map((x) => (
            <path key={x} d={`M${x} 284V394`} />
          ))}
        </g>
        <g stroke="#dbe7ea" strokeOpacity="0.12">
          {MOTOR_FINS.map((x) => (
            <path key={x} d={`M${x + 1.6} 284V394`} />
          ))}
        </g>

        <rect x="610" y="280" width="30" height="116" rx="12" fill="url(#login-steel-dark)" stroke="#9db3bd" strokeOpacity="0.38" />
        <circle cx="618" cy="294" r="2.3" fill="#dbe7ea" fillOpacity="0.55" />
        <circle cx="618" cy="382" r="2.3" fill="#dbe7ea" fillOpacity="0.55" />

        <circle cx="848" cy="338" r="55" fill="url(#login-steel-dark)" stroke="#a9bdc7" strokeOpacity="0.42" />
        <circle cx="848" cy="338" r="43" fill="#122731" stroke="#dfe8ec" strokeOpacity="0.2" />
        <circle cx="848" cy="338" r="18" fill="#2b424d" stroke="#dfe8ec" strokeOpacity="0.3" />
        <g stroke="#a9bdc7" strokeOpacity="0.36">
          {FAN_SPOKES.map((spoke, index) => (
            <path key={index} d={`M${spoke.x1} ${spoke.y1}L${spoke.x2} ${spoke.y2}`} />
          ))}
        </g>
        <g fill="#dbe7ea" fillOpacity="0.45">
          {FAN_SPOKES.slice(0, 6).map((_, index) => (
            <circle key={index} cx={848 + Math.cos((index * Math.PI) / 3) * 49} cy={338 + Math.sin((index * Math.PI) / 3) * 49} r="1.8" />
          ))}
        </g>
        <circle cx="848" cy="338" r="7" fill="url(#login-steel)" stroke="#e6eef1" strokeOpacity="0.5" />

        <path d="M688 264V206H792V264" fill="url(#login-steel-dark)" stroke="#a9bdc7" strokeOpacity="0.4" />
        <path d="M688 222H792" stroke="#dbe7ea" strokeOpacity="0.2" />
        <circle cx="700" cy="214" r="2.2" fill="#dbe7ea" fillOpacity="0.55" />
        <circle cx="780" cy="214" r="2.2" fill="#dbe7ea" fillOpacity="0.55" />
        <circle cx="700" cy="254" r="2.2" fill="#dbe7ea" fillOpacity="0.45" />
        <circle cx="780" cy="254" r="2.2" fill="#dbe7ea" fillOpacity="0.45" />

        <rect x="790" y="228" width="24" height="22" rx="5" fill="#253b46" stroke="#9db3bd" strokeOpacity="0.4" />
        <path d="M812 239C836 239 842 254 844 276" stroke="#142832" strokeWidth="7" strokeLinecap="round" />
        <path d="M812 239C836 239 842 254 844 276" stroke="#8299a4" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.5" />

        <rect x="690" y="332" width="74" height="38" rx="2" fill="#223843" stroke="#b8c8cf" strokeOpacity="0.38" />
        <path d="M698 342H756M698 350H748M698 358H738" stroke="#c8d8dd" strokeOpacity="0.3" />

        <circle cx="764" cy="238" r="3.4" fill="#e0a06c" />
        <circle cx="764" cy="238" r="7.5" fill="#e0a06c" fillOpacity="0.16" />
      </g>

      {/* Всасывающий трубопровод и задвижка */}
      <g className="login-schematic__piping">
        <path d="M24 308H210V360H24Z" fill="url(#login-steel)" stroke="#b9cbd2" strokeOpacity="0.5" />
        <path d="M30 316H200" stroke="#eef5f6" strokeOpacity="0.34" />
        <path d="M24 360H210" stroke="#112731" strokeOpacity="0.7" />

        <rect x="140" y="292" width="18" height="84" rx="2" fill="url(#login-steel-dark)" stroke="#b9cbd2" strokeOpacity="0.45" />
        <circle cx="149" cy="303" r="2.3" fill="#dbe7ea" fillOpacity="0.65" />
        <circle cx="149" cy="323" r="2.3" fill="#dbe7ea" fillOpacity="0.65" />
        <circle cx="149" cy="345" r="2.3" fill="#dbe7ea" fillOpacity="0.65" />
        <circle cx="149" cy="365" r="2.3" fill="#dbe7ea" fillOpacity="0.65" />

        <rect x="52" y="300" width="70" height="68" rx="12" fill="url(#login-steel-dark)" stroke="#b9cbd2" strokeOpacity="0.45" />
        <path d="M58 312H116M58 356H116" stroke="#dbe7ea" strokeOpacity="0.2" />
        <rect x="44" y="296" width="12" height="76" rx="2" fill="#263c47" stroke="#b9cbd2" strokeOpacity="0.35" />
        <rect x="118" y="296" width="12" height="76" rx="2" fill="#263c47" stroke="#b9cbd2" strokeOpacity="0.35" />

        <path d="M87 300V286" stroke="#a9bdc7" strokeOpacity="0.7" />
        <circle cx="88" cy="274" r="24" stroke="#d98a4a" strokeOpacity="0.9" />
        <circle cx="88" cy="274" r="17" stroke="#d98a4a" strokeOpacity="0.4" />
        <g stroke="#d98a4a" strokeOpacity="0.7">
          {WHEEL_SPOKES.map((spoke, index) => (
            <path key={index} d={`M${spoke.x1} ${spoke.y1}L${spoke.x2} ${spoke.y2}`} />
          ))}
        </g>
        <circle cx="88" cy="274" r="5" fill="#d98a4a" />

        <path d="M24 334H52" stroke="#b9cbd2" strokeOpacity="0.35" />
      </g>

      {/* Напорный патрубок */}
      <g className="login-schematic__piping">
        <path d="M284 56H316V148H284Z" fill="url(#login-steel)" stroke="#b9cbd2" strokeOpacity="0.5" />
        <path d="M290 66V140" stroke="#eef5f6" strokeOpacity="0.3" />

        <rect x="262" y="48" width="76" height="18" rx="2" fill="url(#login-steel-dark)" stroke="#c8d8dd" strokeOpacity="0.5" />
        <circle cx="272" cy="57" r="2.2" fill="#dbe7ea" fillOpacity="0.7" />
        <circle cx="290" cy="57" r="2.2" fill="#dbe7ea" fillOpacity="0.7" />
        <circle cx="310" cy="57" r="2.2" fill="#dbe7ea" fillOpacity="0.7" />
        <circle cx="328" cy="57" r="2.2" fill="#dbe7ea" fillOpacity="0.7" />

        <rect x="262" y="138" width="76" height="18" rx="2" fill="url(#login-steel-dark)" stroke="#c8d8dd" strokeOpacity="0.5" />
        <circle cx="272" cy="147" r="2.2" fill="#dbe7ea" fillOpacity="0.7" />
        <circle cx="290" cy="147" r="2.2" fill="#dbe7ea" fillOpacity="0.7" />
        <circle cx="310" cy="147" r="2.2" fill="#dbe7ea" fillOpacity="0.7" />
        <circle cx="328" cy="147" r="2.2" fill="#dbe7ea" fillOpacity="0.7" />

        <path d="M300 156V224" stroke="#263d48" strokeWidth="18" />
        <path d="M300 156V224" stroke="#8fa5b0" strokeWidth="2" strokeOpacity="0.35" />

        <rect x="268" y="218" width="64" height="26" rx="4" fill="url(#login-steel-dark)" stroke="#b9cbd2" strokeOpacity="0.45" />
      </g>

      {/* Насос: корпус, разрез и рабочее колесо */}
      <g className="login-schematic__pump">
        <circle cx="300" cy="334" r="126" fill="url(#login-steel)" stroke="#c4d5db" strokeOpacity="0.55" />
        <path d="M204 246C240 204 300 194 352 214C400 232 426 276 426 334" stroke="#e8f1f3" strokeOpacity="0.4" strokeWidth="1.4" />
        <path d="M174 334C174 262 214 210 274 198" stroke="#0f232d" strokeOpacity="0.45" />
        <path d="M300 460C222 460 166 404 166 334" stroke="#0f232d" strokeOpacity="0.45" />

        <path d="M236 452H274L284 476H224Z" fill="url(#login-steel-dark)" />
        <path d="M326 452H364L376 476H316Z" fill="url(#login-steel-dark)" />
        <path d="M230 474H282M320 474H374" stroke="#0e202a" strokeOpacity="0.75" />

        <circle cx="300" cy="334" r="104" fill="url(#login-steel-dark)" stroke="#dbe7ea" strokeOpacity="0.35" />
        <circle cx="300" cy="334" r="96" fill="url(#login-cut)" stroke="#a9bdc7" strokeOpacity="0.5" />
        <circle cx="300" cy="334" r="91" stroke="#dfe8ec" strokeOpacity="0.16" />
        <circle cx="300" cy="334" r="86" stroke="#dfe8ec" strokeOpacity="0.12" strokeDasharray="1 4" />
        <circle cx="300" cy="334" r="88" stroke="#e0a06c" strokeOpacity="0.18" strokeDasharray="2 8" />

        <g className="login-schematic__impeller">
          <circle cx="300" cy="334" r="78" fill="url(#login-bronze)" fillOpacity="0.14" stroke="#e0a06c" strokeOpacity="0.45" />
          <g strokeLinecap="round">
            {VANES.map((angle) => (
              <g key={angle} transform={`rotate(${angle} 300 334)`}>
                <path
                  d="M300 316C326 306 354 314 368 338C376 352 374 366 366 378"
                  stroke="#2a1b11"
                  strokeOpacity="0.7"
                  strokeWidth="12"
                />
                <path
                  d="M300 316C326 306 354 314 368 338C376 352 374 366 366 378"
                  stroke="url(#login-bronze)"
                  strokeWidth="8"
                />
              </g>
            ))}
          </g>
          <circle cx="300" cy="334" r="22" fill="url(#login-steel)" stroke="#f4dcc1" strokeOpacity="0.45" />
          <circle cx="300" cy="334" r="9" fill="#1a2c35" stroke="#dbe7ea" strokeOpacity="0.4" />
          <circle cx="300" cy="334" r="3" fill="#e0a06c" />
        </g>

        <g fill="#dbe7ea" fillOpacity="0.62">
          {RIM_BOLTS.map((bolt, index) => (
            <g key={index}>
              <circle cx={bolt.x} cy={bolt.y} r="3.2" />
              <circle cx={bolt.x} cy={bolt.y} r="1.1" fill="#203640" fillOpacity="0.9" />
            </g>
          ))}
        </g>

        <g transform="rotate(-30 243 436)">
          <rect x="225" y="428" width="36" height="16" rx="8" fill="#243a45" stroke="#dbe7ea" strokeOpacity="0.38" />
          <path d="M233 436H253" stroke="#dbe7ea" strokeOpacity="0.28" />
          <circle cx="229" cy="436" r="1.4" fill="#dbe7ea" fillOpacity="0.55" />
          <circle cx="257" cy="436" r="1.4" fill="#dbe7ea" fillOpacity="0.55" />
        </g>

        <path d="M300 456V470" stroke="#0d202a" strokeOpacity="0.6" />
        <circle cx="300" cy="456" r="5" fill="#263e49" stroke="#b9cbd2" strokeOpacity="0.4" />
      </g>

      {/* Вал, подшипниковый узел и муфта */}
      <g className="login-schematic__drive">
        <path d="M414 334H634" stroke="#10242e" strokeWidth="14" />
        <path d="M414 334H634" stroke="#c8d8dd" strokeWidth="3" strokeOpacity="0.4" />

        <path d="M414 306H506Q520 306 520 320V348Q520 362 506 362H414Z" fill="url(#login-steel-dark)" stroke="#a9bdc7" strokeOpacity="0.45" />
        <rect x="504" y="298" width="22" height="72" rx="9" fill="url(#login-steel)" stroke="#dbe7ea" strokeOpacity="0.3" />
        <circle cx="426" cy="316" r="2.3" fill="#dbe7ea" fillOpacity="0.6" />
        <circle cx="426" cy="352" r="2.3" fill="#dbe7ea" fillOpacity="0.6" />
        <circle cx="496" cy="316" r="2.3" fill="#dbe7ea" fillOpacity="0.6" />
        <circle cx="496" cy="352" r="2.3" fill="#dbe7ea" fillOpacity="0.6" />

        <path d="M438 362H492L486 476H444Z" fill="url(#login-steel-dark)" stroke="#9db3bd" strokeOpacity="0.25" />
        <path d="M446 474H484" stroke="#0e202a" strokeOpacity="0.6" />

        <circle cx="438" cy="334" r="13" fill="#1a2f39" stroke="#b9cbd2" strokeOpacity="0.5" />
        <circle cx="438" cy="334" r="8" fill="#d69559" fillOpacity="0.75" />
        <path d="M430 331H446" stroke="#f4cb97" strokeOpacity="0.8" />
        <circle cx="438" cy="334" r="3.5" fill="#172a34" />

        <rect x="472" y="316" width="10" height="34" rx="5" fill="#1b2f39" stroke="#c8d8dd" strokeOpacity="0.45" />
        <rect x="474" y="329" width="6" height="17" rx="3" fill="#e0a06c" fillOpacity="0.72" />
        <circle cx="477" cy="321" r="1.4" fill="#f4cb97" fillOpacity="0.75" />

        <rect x="536" y="314" width="22" height="40" rx="4" fill="url(#login-steel)" stroke="#dbe7ea" strokeOpacity="0.3" />
        <rect x="586" y="314" width="22" height="40" rx="4" fill="url(#login-steel)" stroke="#dbe7ea" strokeOpacity="0.3" />
        <rect x="554" y="318" width="36" height="32" rx="7" fill="#d69559" fillOpacity="0.7" stroke="#f4cb97" strokeOpacity="0.5" />
        <path d="M563 318V350M572 318V350M581 318V350" stroke="#5d3b22" strokeOpacity="0.55" />

        <rect x="524" y="294" width="92" height="80" rx="11" fill="#223943" fillOpacity="0.18" stroke="#a9bdc7" strokeOpacity="0.45" />
        <rect x="524" y="294" width="92" height="80" rx="11" fill="url(#login-mesh)" fillOpacity="0.55" />
        <path d="M530 300H610M530 368H610" stroke="#e0a06c" strokeOpacity="0.55" />
        <circle cx="531" cy="301" r="2" fill="#dbe7ea" fillOpacity="0.6" />
        <circle cx="609" cy="301" r="2" fill="#dbe7ea" fillOpacity="0.6" />
        <circle cx="531" cy="367" r="2" fill="#dbe7ea" fillOpacity="0.6" />
        <circle cx="609" cy="367" r="2" fill="#dbe7ea" fillOpacity="0.6" />

        <path d="M620 314H638V354H620Z" fill="url(#login-steel-dark)" stroke="#a9bdc7" strokeOpacity="0.35" />
      </g>

      {/* Датчик вибрации на подшипниковом узле */}
      <g className="login-schematic__sensor">
        <rect x="440" y="286" width="28" height="20" rx="5" fill="#c97f42" stroke="#f4cb97" strokeOpacity="0.5" />
        <rect x="446" y="291" width="16" height="10" rx="2" fill="#f4cb97" fillOpacity="0.45" />
        <path d="M454 286V276" stroke="#e0a06c" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="454" cy="273" r="2.2" fill="#e0a06c" />
        <circle cx="454" cy="273" r="6" fill="none" stroke="#e0a06c" strokeOpacity="0.22" />
      </g>

      {/* Манометр на напоре */}
      <g className="login-schematic__gauge">
        <path d="M316 126H362" stroke="#8fa5b0" strokeWidth="6" />
        <path d="M316 126H362" stroke="#dbe7ea" strokeWidth="1.4" strokeOpacity="0.35" />
        <circle cx="398" cy="126" r="35" fill="url(#login-steel-dark)" stroke="#c8d8dd" strokeOpacity="0.55" />
        <circle cx="398" cy="126" r="29" fill="#e9e4d7" />
        <circle cx="398" cy="126" r="29" stroke="#ffffff" strokeOpacity="0.45" />
        <g stroke="#5c6664" strokeWidth="1.2" strokeLinecap="round">
          {GAUGE_TICKS.map((tick, index) => (
            <path key={index} d={`M${tick.x1} ${tick.y1}L${tick.x2} ${tick.y2}`} />
          ))}
        </g>
        <path d="M398 126L411 108" stroke="#c46f37" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="398" cy="126" r="4" fill="#263b45" />
        <circle cx="398" cy="126" r="9" fill="none" stroke="#8c9793" strokeOpacity="0.55" />
        <path d="M398 156V166" stroke="#a9bdc7" strokeOpacity="0.5" />
      </g>

      {/* Направление потока */}
      <g className="login-schematic__flow-arrows" stroke="#e0a06c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M26 327L34 334L26 341" />
        <path d="M38 327L46 334L38 341" />
        <path d="M292 190L300 182L308 190" />
        <path d="M292 206L300 198L308 206" />
      </g>
    </svg>
  );
}
