/* "Part One", "Chapter 12", "فصل اول": the words by which books name and number their divisions. */
const PART = 'part|book|volume|teil|buch|band|partie|livre|tome|parte|libro|часть|книга|том|بخش|کتاب|باب|القسم|الباب|الكتاب';
const CHAPTER = 'chapter|kapitel|chapitre|capítulo|capitolo|hoofdstuk|kapittel|глава|فصل|گفتار|الفصل';
const OTHER = 'section|act|scene|canto|letter|lecture|essay|appendix|interlude|abschnitt|akt|szene|acte|scène|chant|lettre|atto|scena|acto|escena|раздел|действие|письмо|پیوست|الملحق';
const TENS = 'twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety', ONES = 'one|two|three|four|five|six|seven|eight|nine';
const NUMBER = `\\d{1,3}|[ivxlc]{1,7}|[\\u06f0-\\u06f9\\u0660-\\u0669]{1,3}|(?:${TENS})(?:[\\s-]?(?:${ONES}))?|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|${ONES}|the \\w+|first|second|third|fourth|fifth|sixth|last|eins|zwei|drei|erster?s?|zweiter?s?|dritter?s?|un|deux|trois|premier|première|deuxième|second|primo|prima|secondo|primero|primera|segundo|uno|dos|tres|due|tre|первая|вторая|третья|первый|второй|третий|اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم|الأول|الثاني|الثالث|الرابع|الخامس`;
const END = '(?![\\p{L}\\p{N}])';

/** A heading that names a division, with or without its number. */
export const DIVISION = new RegExp(`^(${PART}|${CHAPTER}|${OTHER})${END}[\\s.:]*((?:${NUMBER})${END})?`, 'iu');
const kinds = [PART, CHAPTER, OTHER].map(w => new RegExp(`^(?:${w})${END}[\\s.:]*(?:${NUMBER})${END}`, 'iu'));
/** 1 for parts, 2 for chapters, 3 for anything else that is numbered by name; 0 if the text names no division. */
export const divisionOf = t => kinds.findIndex(r => r.test(t)) + 1;
const LABEL = new RegExp(`(?<![\\p{L}\\p{N}])(${PART}|${CHAPTER}|${OTHER})[\\s.:]+(${NUMBER})${END}`, 'iu');
/** "chapter 12" from "CHAPTER 12 · The Return   145", or null. */
export const labelOf = t => { const m = LABEL.exec(t); return m ? `${m[1]} ${m[2]}`.toLowerCase().replace(/[\s-]+/g, ' ') : null; };
