import type { ExtractedPdfPage, PdfTextItem } from "../../src/ingestion/types";
import type { PdfLanguage } from "../../src/domain/types";

export interface MultilingualFixture {
  filename: string;
  pages: ExtractedPdfPage[];
}

const item = (str: string, x: number, y: number, height = 8): PdfTextItem => ({
  str,
  x,
  y,
  height
});

const profiles = {
  en: {
    title: "CAREER HISTORY OF RILEY EXAMPLE",
    status: ["STATUS:", "Employee"],
    employee: "EMPLOYEE",
    activity: "ACTIVITY",
    inactivity: "INACTIVITY OR OTHER",
    financial: "ADDITIONAL FINANCIAL INFORMATION",
    from: "FROM",
    to: "TO",
    between: "BETWEEN",
    and: "AND",
    number: "NUMBER",
    employer: "EMPLOYER",
    description: "DESCRIPTION",
    workTime: "WORK TIME",
    counted: "55 days",
    fullTime: "Full-time",
    partTime: "Part-time 24/40h-week",
    fullPeriod: "Full periode",
    parentalLeave: "Parental leave",
    studentWork: "STUDENT WORK - Synthetic Council",
    salary: "SALARY",
    premium: "PREMIUM",
    benefits: "BENEFITS IN KIND",
    earlyHoliday: ["EARLY HOLYDAY", "PAY"],
    day: "days"
  },
  nl: {
    title: "LOOPBAANGESCHIEDENIS VAN RILEY EXAMPLE",
    status: ["STATUUT:", "Werknemer"],
    employee: "WERKNEMER",
    activity: "ACTIVITEIT",
    inactivity: "INACTIVITEIT EN/OF ANDERE",
    financial: "BIJKOMENDE FINANCIËLE INFORMATIE",
    from: "VAN",
    to: "TOT",
    between: "TUSSEN",
    and: "EN",
    number: "AANTAL",
    employer: "WERKGEVER",
    description: "OMSCHRIJVING",
    workTime: "ARBEIDSTIJD",
    counted: "55 dagen",
    fullTime: "Voltijds",
    partTime: "Deeltijds 24/40u-week",
    fullPeriod: "Volledige periode",
    parentalLeave: "Ouderschapsverlof",
    studentWork: "STUDENTENARBEID - Synthetische Raad",
    salary: "LOON",
    premium: "PREMIE",
    benefits: "VOORDELEN IN NATURA",
    earlyHoliday: ["VERVROEGD", "VAKANTIEGELD"],
    day: "dagen"
  },
  fr: {
    title: "HISTORIQUE DE CARRIÈRE DE RILEY EXAMPLE",
    status: ["STATUT :", "Salarié"],
    employee: "SALARIÉ",
    activity: "ACTIVITÉ",
    inactivity: "INACTIVITÉ ET/OU AUTRE",
    financial: "INFORMATIONS FINANCIÈRES SUPPLÉMENTAIRES",
    from: "DU",
    to: "AU",
    between: "ENTRE",
    and: "ET",
    number: "NOMBRE",
    employer: "EMPLOYEUR",
    description: "DESCRIPTION",
    workTime: "TEMPS DE TRAVAIL",
    counted: "55 jours",
    fullTime: "Temps plein",
    partTime: "Temps partiel 24/40h-semaine",
    fullPeriod: "Période complète",
    parentalLeave: "Congé parental",
    studentWork: "TRAVAIL ÉTUDIANT - Conseil synthétique",
    salary: "SALAIRE",
    premium: "PRIME",
    benefits: "AVANTAGES EN NATURE",
    earlyHoliday: ["PÉCULE DE VACANCES", "ANTICIPÉ"],
    day: "jours"
  },
  de: {
    title: "BERUFSLAUFBAHN VON RILEY EXAMPLE",
    status: ["STATUS:", "Arbeitnehmer"],
    employee: "ARBEITNEHMER",
    activity: "AKTIVITÄT",
    inactivity: "INAKTIVITÄT UND/ODER ANDERE",
    financial: "ZUSÄTZLICHE FINANZIELLE INFORMATIONEN",
    from: "VON",
    to: "BIS",
    between: "ZWISCHEN",
    and: "UND",
    number: "ANZAHL",
    employer: "ARBEITGEBER",
    description: "BESCHREIBUNG",
    workTime: "ARBEITSZEIT",
    counted: "55 Tage",
    fullTime: "Vollzeit",
    partTime: "Teilzeit 24/40h-Woche",
    fullPeriod: "Ganzer Zeitraum",
    parentalLeave: "Elternurlaub",
    studentWork: "STUDENTENARBEIT - Synthetischer Rat",
    salary: "LOHN",
    premium: "PRÄMIE",
    benefits: "SACHBEZÜGE",
    earlyHoliday: ["VORZEITIGES", "URLAUBSGELD"],
    day: "Tage"
  }
} as const;

function commonPage(language: PdfLanguage): ExtractedPdfPage {
  const profile = profiles[language];
  return {
    number: 1,
    items: [
      item(profile.title, 150, 780, 12),
      item("Page 1/2", 530, 800),
      item("2024", 40, 740, 14),
      item(profile.status[0], 147, 743.4, 10),
      item(profile.status[1], 198, 743.4, 10),
      item(profile.employee, 28, 700),
      item(profile.activity, 45, 675),
      item(profile.between, 45, 665),
      item(profile.and, 102, 665),
      item(profile.number, 159, 665),
      item(profile.employer, 215, 665),
      item(profile.workTime, 386, 665),
      item("01/01/2024", 45, 650),
      item("31/03/2024", 102, 650),
      item(profile.counted, 159, 650),
      item("Synthetic Studio", 215, 650),
      item(profile.partTime, 386, 650),
      item(profile.inactivity, 45, 600),
      item(profile.from, 45, 585),
      item(profile.to, 102, 585),
      item(profile.description, 215, 585),
      item(profile.fullPeriod, 159, 575),
      item("01/09/2024", 45, 570),
      item("14/09/2024", 102, 570),
      item(profile.parentalLeave, 215, 570),
      item(profile.activity, 45, 530),
      item(profile.between, 45, 520),
      item(profile.and, 102, 520),
      item(profile.number, 159, 520),
      item(profile.employer, 215, 520),
      item(profile.workTime, 386, 520),
      item("01/07/2024", 45, 505),
      item("31/08/2024", 102, 505),
      item(profile.counted.replace("55", "20"), 159, 505),
      item(profile.studentWork, 215, 505),
      item(profile.fullTime, 386, 505)
    ]
  };
}

export function standardMultilingualFixture(
  language: PdfLanguage
): MultilingualFixture {
  const profile = profiles[language];
  const first = commonPage(language);
  const second: ExtractedPdfPage = {
    number: 2,
    items: [
      item(profile.title, 150, 780, 12),
      item("Page 2/2", 530, 800),
      item("2025", 40, 740, 14),
      item(profile.status[0], 147, 743.4, 10),
      item(profile.status[1], 198, 743.4, 10),
      item(`${profile.inactivity}: ${profile.parentalLeave}`, 147, 700, 10)
    ]
  };
  return {
    filename: `synthetic-${language}-standard.pdf`,
    pages: [first, second]
  };
}

export function financialMultilingualFixture(
  language: PdfLanguage
): MultilingualFixture {
  const profile = profiles[language];
  const first = commonPage(language);
  const values = [
    [profile.salary, "EUR 32000.00"],
    [profile.premium, "EUR 1250.50"],
    [profile.benefits, "EUR 400.00"],
    [profile.earlyHoliday, "EUR 300.00"]
  ] as const;
  const financialItems: PdfTextItem[] = [
    item(profile.title, 150, 780, 12),
    item("Page 2/2", 530, 800)
  ];
  values.forEach(([label, amount], index) => {
    const y = 720 - index * 90;
    financialItems.push(
      item(profile.financial, 45, y + 15),
      item(profile.from, 45, y),
      item(profile.to, 102, y),
      item(profile.employer, 215, y)
    );
    if (typeof label === "string") {
      financialItems.push(item(label, 330, y));
    } else {
      financialItems.push(item(label[0], 330, y), item(label[1], 330, y - 10));
    }
    financialItems.push(
      item("01/01/2024", 45, y - 15),
      item("31/12/2024", 102, y - 15),
      item("Synthetic Studio", 215, y - 15),
      item(amount, 330, y - 15)
    );
  });
  return {
    filename: `synthetic-${language}-financial.pdf`,
    pages: [first, { number: 2, items: financialItems }]
  };
}

export const multilingualFixtures = Object.fromEntries(
  (["en", "fr", "nl", "de"] as PdfLanguage[]).map((language) => [
    language,
    {
      standard: standardMultilingualFixture(language),
      financial: financialMultilingualFixture(language)
    }
  ])
) as Record<
  PdfLanguage,
  {
    standard: MultilingualFixture;
    financial: MultilingualFixture;
  }
>;
