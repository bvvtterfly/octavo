/* Which language a text is in, judged by its commonest small words. Hyphenation and quotation marks depend on it, and
 * the language a file claims for itself is often just the default of the program that made it. */
const W = {
  en: 'the and of that with was this from which have is not to in it he be by at or his as but are they you i a', fr: 'le la les de des du et est une un dans que qui pas pour sur je ne se il elle me au ce son sa mes si plus par avec en à', de: 'der die und nicht ist ein das den mit sich auf eine zu im dem ich er sie es war wie von des so in', es: 'el la los una que del por las con para como más y de en a se no un su lo al es pero',
  it: 'il la di e che della gli sono per una non nel con è dei un in si lo le a da come più', pt: 'o a os as de do da dos das e em um uma não que com para mais como ao se na no por é', nl: 'het een van niet zijn dat de en met voor ook op in is hij ik te was maar', la: 'et est non cum sed quod ut qui quae enim esse autem in ad si nec ex aut per',
  sv: 'och att det som är för inte med på en till av', da: 'og det at er ikke som med på for en til af', no: 'og det at er ikke som med på for en til av', fi: 'ja on ei että se hän oli ovat mutta kun joka niin', pl: 'nie jest się na że do jak to ale był przez jego',
  cs: 'je se na že to ale jako jsou byl jeho který nebo', hu: 'az és hogy nem egy is volt csak meg már ez mint', ro: 'și în nu este că pentru sunt care din mai cu lui', tr: 've bir bu için ile olarak daha çok gibi ne kadar değil', hr: 'je se na da nije su kao što ali koji od bio',
  ca: 'els les una amb que per és del dels no com més', id: 'yang dan di dengan untuk dari tidak ini itu adalah pada dalam', ru: 'и в не на что он как это но его она из', uk: 'і в не на що він як це але його та з', bg: 'и на да не се че от за като това но си', sr: 'и је у да се на не су као што али од', el: 'και το η να του της των την με για που είναι',
};
const SETS = Object.entries(W).map(([k, v]) => [k, new Set(v.split(' '))]), SHARED = {}; for (const [, set] of SETS) for (const w of set) SHARED[w] = (SHARED[w] || 0) + 1;       // a word that many languages use says less

/** { lang, score, of(code) }: share of the running words that belong to the language's commonest ones. */
function weigh(text) {
  const words = text.slice(0, 60000).toLowerCase().match(/[\p{L}\p{M}]+/gu) || [], n = Math.max(1, words.length), score = {}; for (const [k, set] of SETS) { let h = 0; for (const w of words) if (set.has(w)) h += 1 / Math.sqrt(SHARED[w]); score[k] = h / n; }
  const best = Object.keys(score).sort((a, b) => score[b] - score[a])[0]; return { best, score, n };
}
export function guessLang(text) {
  const letters = (text.match(/\p{L}/gu) || []).length || 1, share = re => (text.match(re) || []).length / letters;
  if (share(/[\u0600-\u06ff]/g) > .4) return /[گچپژ]/.test(text) ? 'fa' : 'ar'; if (share(/[\u0590-\u05ff]/g) > .4) return 'he'; if (share(/[\u3040-\u30ff]/g) > .1) return 'ja'; if (share(/[\uac00-\ud7af]/g) > .3) return 'ko'; if (share(/[\u4e00-\u9fff]/g) > .4) return 'zh'; if (share(/[\u0900-\u097f]/g) > .4) return 'hi';
  const { best, score, n } = weigh(text); return n > 25 && score[best] > .06 ? best : '';
}
/** The language to use: what the file says, unless the words clearly say something else. */
export function settleLang(claimed, text) {
  const c = (claimed || '').trim().replace('_', '-'), base = c.slice(0, 2).toLowerCase(), g = guessLang(text); if (!/^[a-z]{2,3}(-|$)/i.test(c)) return g; if (!g || g === base) return c;
  if (!W[base] || !W[g]) return W[base] || !W[g] ? g : c; const { score, n } = weigh(text); return n > 200 && score[base] < score[g] * .45 ? g : c;
}
