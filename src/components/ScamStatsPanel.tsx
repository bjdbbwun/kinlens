import React from 'react';

// Four figures about scams, each with its source, its date and a link, shown as
// evidence rather than promotion: no slogan, no rounding up, and the source
// line stays visible instead of hiding behind a click.
//
// Every figure was checked against the source page on 17 December 2026. One was
// corrected in the process: scamstats.org puts annual losses at US$248.6
// billion, not the US$203 billion we had been given, so the source figure is
// the one shown.

type Lang = 'English' | 'Arabic' | 'French' | 'Spanish' | 'German' | 'Dutch';

interface Stat {
  id: string;
  figure: string;
  reading: Record<Lang, string>;
  source: string;
  date: string;
  url: string;
}

const STATS: Stat[] = [
  {
    id: 'gasa',
    figure: '75% · 9%',
    reading: {
      English: 'Three in four adults met a scam in the past year. Nine in a hundred lost money.',
      Arabic: 'ثلاثة من كل أربعة بالغين صادفوا عملية نصب خلال السنة الماضية، و9% فقدوا مالًا.',
      French: 'Trois adultes sur quatre ont rencontré une arnaque cette année. 9 % ont perdu de l’argent.',
      Spanish: 'Tres de cada cuatro adultos se encontraron con una estafa este año. Un 9 % perdió dinero.',
      German: 'Drei von vier Erwachsenen sind im letzten Jahr einem Betrug begegnet. 9 % verloren Geld.',
      Dutch: 'Drie op de vier volwassenen kwamen het afgelopen jaar een scam tegen. 9 % verloor geld.',
    },
    source: 'GASA, Global State of Scams 2026 — survey of 58,900 adults in 42 markets',
    date: '19 Nov 2026',
    url: 'https://gasa.org/knowledge-base/reports/global-state-of-scams-2026',
  },
  {
    id: 'scamstats',
    figure: '590.3M',
    reading: {
      English: 'About 590 million people are scammed each year, and about US$248.6 billion is lost.',
      Arabic: 'حوالي 590 مليون شخص يتعرضون للنصب كل سنة، وتُفقد نحو 248.6 مليار دولار.',
      French: 'Environ 590 millions de personnes sont arnaquées chaque année, pour quelque 248,6 milliards de dollars perdus.',
      Spanish: 'Unos 590 millones de personas son estafadas cada año, con unas pérdidas de 248.600 millones de dólares.',
      German: 'Rund 590 Millionen Menschen werden jährlich betrogen, mit Verlusten von etwa 248,6 Milliarden US-Dollar.',
      Dutch: 'Ongeveer 590 miljoen mensen worden jaarlijks opgelicht, met circa 248,6 miljard dollar verlies.',
    },
    source: 'scamstats.org — an estimate, not a count',
    date: 'accessed 17 Dec 2026',
    url: 'https://scamstats.org',
  },
  {
    id: 'biocatch',
    figure: '35%',
    reading: {
      English: 'Attempted scams reported to banks rose 35% in 2026. Nine in ten were on a mobile.',
      Arabic: 'محاولات النصب المبلَّغ عنها للبنوك ارتفعت بـ35% في 2026، وتسعة من كل عشرة كانت على الهاتف.',
      French: 'Les tentatives d’arnaque signalées aux banques ont augmenté de 35 % en 2026. Neuf sur dix sur mobile.',
      Spanish: 'Los intentos de estafa reportados a los bancos subieron un 35 % en 2026. Nueve de cada diez, en el móvil.',
      German: 'Gemeldete Betrugsversuche bei Banken stiegen 2026 um 35 %. Neun von zehn auf dem Handy.',
      Dutch: 'Gemelde scam-pogingen bij banken stegen in 2026 met 35 %. Negen op de tien op een mobiel.',
    },
    source: 'BioCatch, 2026 Global Scams report',
    date: '2026',
    url: 'https://www.biocatch.com/2026-global-scams',
  },
  {
    id: 'fsecure',
    figure: '60%',
    reading: {
      English: 'Among victims aged 65 to 74, 60% lost money, the highest of any age group.',
      Arabic: 'بين الضحايا من 65 إلى 74 سنة، 60% فقدوا مالًا، وهي أعلى نسبة بين الفئات العمرية.',
      French: 'Parmi les victimes de 65 à 74 ans, 60 % ont perdu de l’argent, le taux le plus élevé.',
      Spanish: 'Entre las víctimas de 65 a 74 años, el 60 % perdió dinero, la cifra más alta.',
      German: 'Bei den 65- bis 74-jährigen Opfern verloren 60 % Geld, der höchste Wert aller Altersgruppen.',
      Dutch: 'Van de slachtoffers van 65 tot 74 jaar verloor 60 % geld, het hoogste van alle leeftijden.',
    },
    source: 'F-Secure, Scam Intelligence & Impacts Report 2026',
    date: '2026',
    url: 'https://www.f-secure.com/i/x/5ed4acbd99/f-secure-scam-intelligence-and-impacts-report-2026.pdf',
  },
];

interface ScamStatsPanelProps {
  language: string;
  /** The app carries its own dark palette, so the panel follows the same flag. */
  theme?: 'light' | 'dark';
}

export const ScamStatsPanel = ({ language, theme = 'light' }: ScamStatsPanelProps) => {
  const dark = theme === 'dark';
  const lang = ((language as Lang) in STATS[0].reading ? (language as Lang) : 'English') as Lang;
  const isRtl = language === 'Arabic';
  const heading =
    lang === 'Arabic' ? 'أرقام موثقة عن النصب' :
    lang === 'French' ? 'Quelques chiffres, sourcés' :
    lang === 'Spanish' ? 'Cifras con fuente' :
    lang === 'German' ? 'Zahlen mit Quelle' :
    lang === 'Dutch' ? 'Cijfers met bron' :
    'A few figures, with their sources';

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      className="mt-10 rounded-3xl border p-5 sm:p-6"
      style={{
        background: dark ? 'rgba(255,255,255,0.05)' : '#f8fafc',
        borderColor: dark ? 'rgba(255,255,255,0.12)' : '#e2e8f0',
      }}
      aria-label={heading}
    >
      <h2 className="text-xs font-semibold uppercase tracking-widest" style={{ color: dark ? 'rgba(255,255,255,0.6)' : '#64748b' }}>{heading}</h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2">
        {STATS.map((stat) => (
          <li key={stat.id} className="text-sm">
            <p className="text-2xl font-bold" style={{ color: dark ? '#ffffff' : '#0f172a' }}>{stat.figure}</p>
            <p className="mt-1 leading-relaxed" style={{ color: dark ? 'rgba(255,255,255,0.85)' : '#334155' }}>{stat.reading[lang]}</p>
            <p className="mt-2 text-xs leading-relaxed" style={{ color: dark ? 'rgba(255,255,255,0.6)' : '#64748b' }}>
              <a
                href={stat.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
                style={{ color: dark ? 'rgba(255,255,255,0.75)' : '#475569' }}
              >
                {stat.source}
              </a>
              <span className="mx-1">·</span>
              <span>{stat.date}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
};
