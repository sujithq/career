import type {
  AnnualStatusKey,
  DescriptionKey,
  FinancialFieldKey,
  PdfLanguage,
  WorkTimeKey
} from "../domain/types";

export interface FinancialHeaderProfile {
  key: FinancialFieldKey;
  aliases: string[];
}

export interface PdfLanguageProfile {
  language: PdfLanguage;
  titlePattern: RegExp;
  titleFromLine: (text: string) => string | null;
  statusLabel: string;
  from: string;
  to: string;
  between: string;
  and: string;
  number: string;
  employer: string;
  description: string;
  workTime: string;
  employeeSection: string;
  activitySection: string;
  inactivitySection: string;
  financialSection: string;
  studentMarker: RegExp;
  dayPattern: RegExp;
  fullPeriod: RegExp;
  status: Record<string, AnnualStatusKey>;
  descriptions: Array<{ pattern: RegExp; key: DescriptionKey }>;
  workTimes: Array<{ pattern: RegExp; key: WorkTimeKey }>;
  financialHeaders: FinancialHeaderProfile[];
  unknownDescription: string;
}

export const PDF_LANGUAGES: PdfLanguage[] = ["en", "fr", "nl", "de"];

export function normalizeTerm(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleUpperCase();
}

function buildDescriptionMappings(
  entries: Array<[string, DescriptionKey]>
): PdfLanguageProfile["descriptions"] {
  return entries.map(([pattern, key]) => ({
    pattern: new RegExp(pattern, "iu"),
    key
  }));
}

function extractPersonAfter(pattern: RegExp, text: string): string | null {
  const match = pattern.exec(text.trim());
  return match?.[1]?.trim() || null;
}

export const PDF_LANGUAGE_PROFILES: Record<PdfLanguage, PdfLanguageProfile> = {
  en: {
    language: "en",
    titlePattern: /^CAREER HISTORY OF\s+(.+)$/i,
    titleFromLine: (text) => extractPersonAfter(/^CAREER HISTORY OF\s+(.+)$/i, text),
    statusLabel: "STATUS",
    from: "FROM",
    to: "TO",
    between: "BETWEEN",
    and: "AND",
    number: "NUMBER",
    employer: "EMPLOYER",
    description: "DESCRIPTION",
    workTime: "WORK TIME",
    employeeSection: "EMPLOYEE",
    activitySection: "ACTIVITY",
    inactivitySection: "INACTIVITY OR OTHER",
    financialSection: "ADDITIONAL FINANCIAL INFORMATION",
    studentMarker: /^STUDENT WORK\s*[-\u2013\u2014:]\s*/i,
    dayPattern: /^(\d+)\s+days?$/i,
    fullPeriod: /^FULL (?:PERIOD|PERIODE)$/i,
    status: {
      EMPLOYEE: "employee",
      "JOB SEEKER": "jobSeeker"
    },
    descriptions: buildDescriptionMappings([
      ["Career break for parental leave", "careerBreakParentalLeave"],
      [
        "Incapacity for work due to an illness shorter than 1 year",
        "incapacityShorterThanOneYear"
      ],
      ["Bridging premium Flanders", "bridgingPremiumFlanders"],
      ["Leave without pay \\(non[- ]situable absence(?:s|ss)?\\)", "leaveWithoutPay"],
      ["Carensday \\(non[- ]situable absence\\)", "carensday"],
      ["Full unemployment", "fullUnemployment"],
      ["Parental leave", "parentalLeave"],
      ["Carensday", "carensday"],
      ["Training leave", "trainingLeave"]
    ]),
    workTimes: [
      {
        pattern: /FULL[- ]TIME WITH DAYS OF NON[- ]SITUABLE ABSENCES/i,
        key: "fullTimeWithNonSituableAbsences"
      },
      { pattern: /FULL[- ]TIME/i, key: "fullTime" },
      { pattern: /PART[- ]TIME/i, key: "partTime" }
    ],
    financialHeaders: [
      { key: "salary", aliases: ["SALARY"] },
      { key: "premium", aliases: ["PREMIUM"] },
      { key: "benefitsInKind", aliases: ["BENEFITS IN KIND"] },
      {
        key: "earlyHolidayPay",
        aliases: [
          "EARLY HOLIDAY PAY",
          "EARLY HOLYDAY PAY",
          "EARLY HOLIDAY",
          "EARLY HOLYDAY"
        ]
      }
    ],
    unknownDescription: "Unmapped source description"
  },
  fr: {
    language: "fr",
    titlePattern: /^HISTORIQUE DE CARRI[ÈE]RE DE\s+(.+)$/i,
    titleFromLine: (text) =>
      extractPersonAfter(/^HISTORIQUE DE CARRI[ÈE]RE DE\s+(.+)$/i, text),
    statusLabel: "STATUT",
    from: "DU",
    to: "AU",
    between: "ENTRE",
    and: "ET",
    number: "NOMBRE",
    employer: "EMPLOYEUR",
    description: "DESCRIPTION",
    workTime: "TEMPS DE TRAVAIL",
    employeeSection: "SALARIÉ",
    activitySection: "ACTIVITÉ",
    inactivitySection: "INACTIVITÉ ET/OU AUTRE",
    financialSection: "INFORMATIONS FINANCIÈRES SUPPLÉMENTAIRES",
    studentMarker: /^TRAVAIL (?:D['’])?ÉTUDIANT\s*[-\u2013\u2014:]\s*/i,
    dayPattern: /^(\d+)\s+jours?$/i,
    fullPeriod: /^P[ÉE]RIODE COMPL[ÈE]TE$/i,
    status: {
      SALARIE: "employee",
      "DEMANDEUR D'EMPLOI": "jobSeeker"
    },
    descriptions: buildDescriptionMappings([
      ["Interruption de carrière pour congé parental", "careerBreakParentalLeave"],
      ["Incapacité de travail de moins d[’']un an", "incapacityShorterThanOneYear"],
      ["Overbruggingspremie Vlaanderen", "bridgingPremiumFlanders"],
      ["Congé sans solde \\(absence(?:s)? non situable(?:s)?\\)", "leaveWithoutPay"],
      ["Jour de carence \\(absence non situable\\)", "carensday"],
      ["Chômage complet", "fullUnemployment"],
      ["Congé parental", "parentalLeave"],
      ["Jour de carence", "carensday"],
      ["Congé de formation", "trainingLeave"]
    ]),
    workTimes: [
      {
        pattern: /TEMPS PLEIN AVEC DES ABSENCES NON SITUABLES/i,
        key: "fullTimeWithNonSituableAbsences"
      },
      { pattern: /TEMPS PLEIN/i, key: "fullTime" },
      { pattern: /TEMPS PARTIEL/i, key: "partTime" }
    ],
    financialHeaders: [
      { key: "salary", aliases: ["SALAIRE"] },
      { key: "premium", aliases: ["PRIME"] },
      { key: "benefitsInKind", aliases: ["AVANTAGES EN NATURE"] },
      {
        key: "earlyHolidayPay",
        aliases: [
          "PÉCULE DE VACANCES ANTICIPÉ",
          "PÉCULDE DE VACANCES ANTICIPÉ",
          "PÉCULE DE",
          "PÉCULDE DE"
        ]
      }
    ],
    unknownDescription: "Description source non reconnue"
  },
  nl: {
    language: "nl",
    titlePattern: /(?:LOOPBAAN(?:GESCHIEDENIS|HISTORIEK|GEGEVENS))\s+VAN\s+(.+)$/i,
    titleFromLine: (text) =>
      extractPersonAfter(
        /^(?:LOOPBAAN(?:GESCHIEDENIS|HISTORIEK|GEGEVENS|OVERZICHT))\s+VAN\s+(.+)$/i,
        text
      ),
    statusLabel: "STATUUT",
    from: "VAN",
    to: "TOT",
    between: "TUSSEN",
    and: "EN",
    number: "AANTAL",
    employer: "WERKGEVER",
    description: "OMSCHRIJVING",
    workTime: "ARBEIDSTIJD",
    employeeSection: "WERKNEMER",
    activitySection: "ACTIVITEIT",
    inactivitySection: "INACTIVITEIT EN/OF ANDERE",
    financialSection: "BIJKOMENDE FINANCIËLE INFORMATIE",
    studentMarker: /^STUDENT(?:EN)?ARBEID\s*[-\u2013\u2014:]\s*/i,
    dayPattern: /^(\d+)\s+dag(?:en)?$/i,
    fullPeriod: /^VOLLEDIGE PERIODE$/i,
    status: {
      WERKNEMER: "employee",
      WERKZOEKENDE: "jobSeeker"
    },
    descriptions: buildDescriptionMappings([
      ["Loopbaanonderbreking voor ouderschapsverlof", "careerBreakParentalLeave"],
      [
        "Arbeidsongeschiktheid door ziekte korter dan een jaar",
        "incapacityShorterThanOneYear"
      ],
      ["Overbruggingspremie Vlaanderen", "bridgingPremiumFlanders"],
      [
        "Verlof zonder wedde \\(niet situeerbare afwezighed(?:en)?\\)",
        "leaveWithoutPay"
      ],
      ["Carensdag \\(niet situeerbare afwezigheid\\)", "carensday"],
      ["Volledige werkloosheid", "fullUnemployment"],
      ["Ouderschapsverlof", "parentalLeave"],
      ["Carensdag", "carensday"],
      ["Opleidingsverlof", "trainingLeave"]
    ]),
    workTimes: [
      {
        pattern: /VOLTIJDS MET DAGEN VAN NIET[- ]SITUEERBARE AFWEZIGHEDEN/i,
        key: "fullTimeWithNonSituableAbsences"
      },
      { pattern: /VOLTIJDS/i, key: "fullTime" },
      { pattern: /DEELTIJDS/i, key: "partTime" }
    ],
    financialHeaders: [
      { key: "salary", aliases: ["LOON"] },
      { key: "premium", aliases: ["PREMIE"] },
      { key: "benefitsInKind", aliases: ["VOORDELEN IN NATURA", "VOORDELEN IN"] },
      {
        key: "earlyHolidayPay",
        aliases: ["VERVROEGD VAKANTIEGELD", "VERVROEGD"]
      }
    ],
    unknownDescription: "Niet-herkende bronomschrijving"
  },
  de: {
    language: "de",
    titlePattern:
      /(?:BERUFS(?:GESCHICHTE|LAUFBAHN)|KARRIEREGESCHICHTE|LAUFBAHN)\s+VON\s+(.+)$/i,
    titleFromLine: (text) =>
      extractPersonAfter(
        /^(?:BERUFS(?:GESCHICHTE|LAUFBAHN)|KARRIEREGESCHICHTE|LAUFBAHN)\s+VON\s+(.+)$/i,
        text
      ),
    statusLabel: "STATUS",
    from: "VON",
    to: "BIS",
    between: "ZWISCHEN",
    and: "UND",
    number: "ANZAHL",
    employer: "ARBEITGEBER",
    description: "BESCHREIBUNG",
    workTime: "ARBEITSZEIT",
    employeeSection: "ARBEITNEHMER",
    activitySection: "AKTIVITÄT",
    inactivitySection: "INAKTIVITÄT UND/ODER ANDERE",
    financialSection: "ZUSÄTZLICHE FINANZIELLE INFORMATIONEN",
    studentMarker: /^STUDENT(?:EN)?ARBEIT\s*[-\u2013\u2014:]\s*/i,
    dayPattern: /^(\d+)\s+Tag(?:e|en)?$/i,
    fullPeriod: /^(?:GANZER ZEITRAUM|VOLLST[ÄA]NDIGER ZEITRAUM)$/i,
    status: {
      ARBEITNEHMER: "employee",
      ARBEITSSUCHENDER: "jobSeeker"
    },
    descriptions: buildDescriptionMappings([
      ["Laufbahnunterbrechung für Elternurlaub", "careerBreakParentalLeave"],
      [
        "Arbeitsunfähigkeit durch Krankheit, die weniger als ein Jahr dauert",
        "incapacityShorterThanOneYear"
      ],
      ["Overbruggingspremie Vlaanderen", "bridgingPremiumFlanders"],
      [
        "Unbezahlter Urlaub \\(nicht situierbare Abwesenheit(?:en)?\\)",
        "leaveWithoutPay"
      ],
      ["Karenztag \\(nicht situierbare Abwesenheit\\)", "carensday"],
      ["Vollarbeitslosigkeit", "fullUnemployment"],
      ["Elternurlaub", "parentalLeave"],
      ["Karenztag", "carensday"],
      ["Bildungsurlaub", "trainingLeave"]
    ]),
    workTimes: [
      {
        pattern: /VOLLZEIT .*NICHT SITU(?:IERBAREN|IERBARE).*ABWESENHEIT/i,
        key: "fullTimeWithNonSituableAbsences"
      },
      { pattern: /VOLLZEIT/i, key: "fullTime" },
      { pattern: /TEILZEIT/i, key: "partTime" }
    ],
    financialHeaders: [
      { key: "salary", aliases: ["LOHN"] },
      { key: "premium", aliases: ["PRÄMIE"] },
      { key: "benefitsInKind", aliases: ["SACHBEZÜGE"] },
      {
        key: "earlyHolidayPay",
        aliases: ["VORZEITIGES URLAUBSGELD", "VORZEITIGES"]
      }
    ],
    unknownDescription: "Nicht zugeordnete Quellenbeschreibung"
  }
};

export function allFinancialHeaderAliases(): string[] {
  return Object.values(PDF_LANGUAGE_PROFILES).flatMap((profile) =>
    profile.financialHeaders.flatMap((header) => header.aliases)
  );
}

export function matchMappedValue<T extends string>(
  text: string,
  entries: Array<{ pattern: RegExp; key: T }>
): T | null {
  const match = entries.find(({ pattern }) => pattern.test(text));
  return match?.key ?? null;
}
