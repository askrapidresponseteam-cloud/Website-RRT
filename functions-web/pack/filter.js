'use strict';
/**
 * The check every post, reply and name passes before anyone sees it. No AI and
 * no outside service: it costs nothing and cannot be down. It stops contact
 * details, links, abuse (English, and Hindi and Kannada typed in English
 * letters or their own scripts), threats, animal sales
 * and the usual spam. It cannot catch sarcasm or a false accusation: that is
 * what reports are for.
 *
 * Words for animals are never blocked here ("kutta", "bitch" on its own,
 * "gadha", "suar"): people on this page use them about animals.
 */
const ABUSE = [
  'fuck', 'fucker', 'fucking', 'fucked', 'motherfucker', 'bastard', 'asshole', 'cunt', 'slut', 'whore', 'dickhead', 'retard', 'faggot', 'nigger', 'wanker',
  'madarchod', 'maderchod', 'madharchod', 'behenchod', 'bhenchod', 'bhenchood', 'benchod', 'bhosdike', 'bhosdi', 'bhosadike', 'bhosada', 'chutiya', 'chutiye', 'chutia', 'chootiya',
  'gandu', 'gaandu', 'gaand', 'randi', 'lund', 'lauda', 'lavda', 'lawda', 'harami', 'haramkhor', 'haramzada', 'haramzade', 'kamina', 'kamine', 
  'katua', 'katue', 'bhangi', 'chamar',
  'bolimaga', 'bolimagane', 'boli maga', 'sulemaga', 'sule maga', 'soolemaga', 'sulemagane', 'tika muchko', 'thika muchko', 'kamangi', 'lofer nan maga',
  'punda', 'pundai', 'thevidiya', 'poorimone', 'lanjakodaka', 'lanja', 
  'मादरचोद', 'बहनचोद', 'भेनचोद', 'भोसड़ीके', 'भोसड़ी', 'चूतिया', 'चुतिया', 'गांडू', 'गांड', 'रंडी', 'लौड़ा', 'हरामी', 'हरामखोर', 'कमीना', 'कमीने',
  'ಸೂಳೆ', 'ಸೂಳೆಮಗ', 'ಸೂಳೆಮಗನೆ', 'ಬೋಳಿಮಗ', 'ಬೋಳಿಮಗನೆ', 'ತುಲ್ಲು',
];
const SPAM = ['gutka', 'gutkha', 'pan masala', 'paan masala', 'khaini', 'betting', 'satta', 'teen patti', 'casino', 'instant loan', 'loan approval', 'crypto', 'forex', 'trading signal', 'work from home job', 'earn money'];
const THREAT = [
  /\b(i|we|ill|will|gonna)\s+(will\s+|gonna\s+)?(kill|shoot|stab|burn|rape|bash|thrash)\s+(you|u|him|her|your)\b/,
  /\bkill\s+(you|u|yourself|urself)\b/, /\bjaan\s+se\s+maa?r/, /\bmaa?r\s+(dalunga|dunga|daalunga|denge|dalenge)\b/, /\bkaat\s+(dunga|dalunga)\b/,
  /\bsaa?ystini\b|\bkolltini\b|\bkondu\s*haktini\b/,
];

/**
 * Planning, asking for or encouraging cruelty to animals (owner, 27 Dec 2026). Such a
 * post is shown in red with a Flag button and goes once 3 people flag it. Telling what
 * someone else did ("they poisoned our dogs"), and asking people not to, is not marked.
 */
const HARM = '(?:kill|poison|cull|shoot|slaughter|butcher|drown|strangle|burn|beat|thrash|stone|exterminate|eliminate|finish off|get rid of|run over|torture|starve|hang|maim|acid)';
const HARMED = '(?:killed|poisoned|culled|shot|slaughtered|drowned|burnt|burned|beaten|thrashed|stoned|exterminated|eliminated|finished off|run over|starved|hanged|wiped out)';
const BEAST = '(?:dogs?|st[r]ays?|pups?|pupp(?:y|ies)|cats?|kittens?|cows?|cattle|calf|calves|bulls?|monkeys?|birds?|pigeons?|crows?|snakes?|goats?|pigs?|donkeys?|animals?|bitch(?:es)?|mutts?|beasts?|menace|kutt[aeoi]n?|kutton|kuttey|kuthe|billi(?:yon)?|bandar(?:on)?|naayi(?:galu)?|nayi(?:galu|gala)?|naai(?:galu)?|bekku)';
const THEM = '(?:them|these|those|it|all of them|every one of them|all)';
const OBJ = '(?:(?:all|the|these|those|this|that|every|each|your|our|some|a|one|street|st[r]ay|community|bloody|damn|stupid|barking|biting|colony|society|of) )*' + '(?:' + BEAST + '|' + THEM + ')';
const NOT = '(?<!\\b(?:not|nobody|no one|noone|dont|don t|never|cannot|cant|can t|didnt|didn t|wont|won t|shouldnt|shouldn t|stop|against|who|they|he|she|people|someone|somebody|trying|tried|threatened|threatening|threatens|wants|wanted|said) )';
const CRUEL = [
  new RegExp(NOT + "\\b(?:i|we|ill|i ll|well|we ll|im|i m) (?:(?:will|shall|am|are|going|gonna|to|want|wanna|plan|planning|have|need|just|really|all|must|should|can|could|would|love|ready) )*" + HARM + '(?:ing)? ' + OBJ + '\\b'),
  new RegExp(NOT + '\\b(?:should|must|lets|let us|let s|need to|needs to|have to|better to|better|please|just|time to|ought to|why not|why dont we|someone|somebody|everyone)(?: (?:all|just|simply|please|should|must))* ' + HARM + ' ' + OBJ + '\\b'),
  new RegExp('\\b' + BEAST + '(?: like (?:this|these))? (?:should|must|need to|needs to|have to|has to|deserve to|deserves to|ought to) (?:all |just )*(?:be ' + HARMED + '|die|get ' + HARMED + ')\\b'),
  new RegExp('^ ?(?:all |just |please )*' + HARM + ' ' + OBJ + '\\b'),
  new RegExp('\\b(?:how (?:to|do i|do we|can i|can we)|best way to|easy way to|easiest way to|fastest way to|any way to|ways to|where to) (?:quietly |secretly |safely |quickly )*' + HARM + ' ' + OBJ + '\\b'),
  new RegExp('\\b(?:which|what|best|strong|good|any) (?:rat )?poison (?:is |works |to )*(?:best |good )*(?:for|on|against|kill) ' + OBJ + '\\b'),
  new RegExp('\\b(?:i|we|ill|well|lets|just|will|going to|gonna)(?: \\w+){0,3} (?:mix|put|give|feed|keep|leave|throw)(?:ing)?(?: \\w+){0,3} poison(?:ed)?\\b'),
  /\b(?:good|only good) (?:dog|st[r]ay) is a dead (?:dog|one|st[r]ay)\b/,
  /\b(?:zeher|zehar|jahar|zahar|jeher)(?: \w+){0,2} (?:de do|dedo|do|dunga|doonga|denge|dena chahiye|dalo|daal do|dal do|khila do|khilao|khila dunga|milao|mila do)\b/,
  new RegExp('\\b' + BEAST + '(?: \\w+){0,2} (?:maa?r (?:do|dalo|daalo|dunga|dalunga|denge|dena chahiye|daalna chahiye|dalna chahiye)|maa?rna chahiye|khatam kar(?: do| dunga)?|kaat do|jala do)\\b'),
  /\b(?:visha|vish) (?:haa?ki|haa?ko\w*|haa?k ?beku|haa?k?th?[ie]+ni|haktini|kodi|kodo\w*|kod ?beku)\b/, new RegExp('\\b' + BEAST + '\\w*(?: \\w+){0,2} (?:saa?y[ai]?s\\w*|kollu\\w*|kondu haki|kondhaki|kollbeku|kollabeku)\\b'),
  /(?:ज़हर|ज़हर|जहर) (?:\S+ )?(?:दे दो|दो|दूंगा|दूँगा|देंगे|डालो|डाल दो|खिला दो|खिलाओ|देना चाहिए|मिला दो)(?= |$)/, /(?:कुत्त|बिल्ली|बिल्लि|बंदर|गाय|जानवर)\S*(?: \S+){0,2} (?:मार दो|मार डालो|मारना चाहिए|मार देना चाहिए|मार दूंगा|मार डालूंगा|मार देंगे|जला दो|काट दो)(?= |$)/,
  /ವಿಷ (?:\S+ )?(?:ಹಾಕಿ|ಹಾಕು|ಹಾಕೋಣ|ಹಾಕಬೇಕು|ಹಾಕ್ತೀನಿ|ಹಾಕುತ್ತೇನೆ|ಕೊಡಿ|ಕೊಡೋಣ|ಕೊಡಬೇಕು)(?= |$)/, /(?:ನಾಯಿ|ಬೆಕ್ಕು|ಕೋತಿ|ಹಸು|ಪ್ರಾಣಿ)\S*(?: \S+){0,2} (?:ಕೊಲ್ಲಬೇಕು|ಕೊಲ್ಲಿ|ಕೊಲ್ಲೋಣ|ಸಾಯಿಸಬೇಕು|ಸಾಯಿಸಿ|ಸಾಯಿಸೋಣ|ಕೊಂದು ಹಾಕಿ|ಕೊಲ್ತೀನಿ|ಕೊಲ್ಲುತ್ತೇನೆ)(?= |$)/,
];
const PEST = /\b(?:tick|ticks|flea|fleas|maggot|maggots|worm|worms|lice|mites?|germs?|bacteria|virus|infection|parasites?|mosquito(?:es)?|cockroach(?:es)?)\b/;
/** Each sentence is read alone, so "Poison was found. We need to feed them" is not joined up. */
function cruel(text) {
  return flat(text).replace(/[\u2018\u2019']/g, "'").split(/[.!?\n;\u0964]+/).some((part) => {
    const forms = [' ' + words(part).join(' ') + ' ', ' ' + words(deleet(part)).join(' ') + ' ', ' ' + words(joinSingles(part)).join(' ') + ' '];
    return forms.some((f) => !PEST.test(f) && CRUEL.some((r) => r.test(f)));
  });
}
const SALE = /\b(pup|pups|puppy|puppies|dog|dogs|kitten|kittens|cat|cats|parrot|parrots|birds?|breed)\b.{0,25}\b(for|on)\s+sale\b|\b(sell|selling)\s+(my\s+|a\s+|two\s+|some\s+|cute\s+|pure\s*bred?\s+)*(pup|pups|puppy|puppies|dog|dogs|kitten|kittens|cat|cats|parrots?|birds?)\b/;

const ZERO = { '०': 0x966, '೦': 0xCE6, '౦': 0xC66, '௦': 0xBE6, '൦': 0xD66, '০': 0x9E6, '૦': 0xAE6 };
/** Lower case, plain digits, accents and invisible letters gone. */
function flat(s) {
  let t = String(s).normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD]/g, '');
  for (const base of Object.values(ZERO)) t = t.replace(new RegExp('[' + String.fromCharCode(base) + '-' + String.fromCharCode(base + 9) + ']', 'g'), (c) => String(c.charCodeAt(0) - base));
  return t.toLowerCase();
}
const deleet = (s) => s.replace(/[@4]/g, 'a').replace(/3/g, 'e').replace(/[1!|]/g, 'i').replace(/0/g, 'o').replace(/[$5]/g, 's').replace(/7/g, 't').replace(/\*/g, '');
const squeeze = (s) => s.replace(/(.)\1{1,}/gu, '$1');
const words = (s) => s.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
const phrase = (s) => ' ' + words(s).map(squeeze).join(' ') + ' ';

function makeMatcher(list) {
  const set = new Set(list.map((w) => phrase(flat(w))).filter((w) => w.trim().length > 1));
  return (forms) => [...set].some((w) => forms.some((f) => f.includes(w)));
}
const abuse = makeMatcher(ABUSE), spam = makeMatcher(SPAM);
let extraKey = null, extra = null;

/** Letters typed apart ("f u c k", "c.h.u.t.i.y.a") are joined before looking. */
function joinSingles(s) { return s.replace(/(?:(?<=^|[^\p{L}\p{N}])[\p{L}\p{N}][\s.\-_*]+){3,}[\p{L}\p{N}](?=$|[^\p{L}\p{N}])/gu, (m) => m.replace(/[\s.\-_*]+/g, '')); }

function hasPhone(t) {
  // 10 or more digits with only spaces, dots, dashes or brackets between them; Indian mobiles start 6 to 9.
  for (const m of t.matchAll(/\+?\d(?:[\s().\-_/,]{0,3}\d){9,13}/g)) {
    const d = m[0].replace(/\D/g, '');
    if (/^(?:0|91|0091)?[6-9]\d{9}$/.test(d) || /^0\d{10}$/.test(d) || m[0].startsWith('+')) return true;
  }
  const spelled = t.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine)\b/g, (w) => ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'].indexOf(w));
  return spelled !== t && /[6-9](?:[\s\-]*\d){9}/.test(spelled);
}

/** null when fine, else { code, message } to show the writer. */
function check(text, opts = {}) {
  const t = flat(text);
  if (hasPhone(t)) return { code: 'phone', message: 'Please leave out phone numbers. People can reply to you here.' };
  if (/[a-z0-9._%+-]+@[a-z0-9-]+\.[a-z]{2,}/.test(t)) return { code: 'email', message: 'Please leave out email addresses. People can reply to you here.' };
  if (/[a-z0-9._-]{2,}@(ok[a-z]+|ybl|ibl|axl|upi|paytm|apl|ptsbi|ptyes|pthdfc|ptaxis|waicici|yapl)\b/.test(t)) return { code: 'upi', message: 'Payment details are not allowed here. This keeps everyone safe from fraud.' };
  if (!opts.links) {
    const rest = t.replace(/(https?:\/\/)?(www\.)?rapid-response\.in(\/[^\s]*)?(?![a-z0-9.-])/g, ' ');
    if (/https?:\/\/|www\.|\b(wa\.me|t\.me|bit\.ly)\b|\b[a-z0-9-]+\.(com|in|org|net|co|io|me|ly|info|shop|xyz|online|site|app|link)\b/.test(rest)) return { code: 'link', message: 'Links are switched off here. Please say it in words.' };
  }
  const forms = [phrase(t), phrase(deleet(t)), phrase(joinSingles(t)), phrase(joinSingles(deleet(t)))];
  if (abuse(forms) || apart(t) !== t) return { code: 'abuse', message: 'That has words we do not allow here. Please say it without them.' };
  const flatWords = ' ' + words(t).join(' ') + ' ';
  if (THREAT.some((r) => r.test(flatWords))) return { code: 'threat', message: 'That reads like a threat or a call to harm. Please rewrite it.' };
  if (/\b(son of a|you|u|stupid|bloody) bitch\b/.test(flatWords)) return { code: 'abuse', message: 'That has words we do not allow here. Please say it without them.' };
  if (SALE.test(flatWords)) return { code: 'sale', message: 'Buying and selling animals is not allowed here. Adoption is free.' };
  if (spam(forms)) return { code: 'spam', message: 'That looks like an advert, which we do not allow here.' };
  if (opts.blocked) {
    if (extraKey !== opts.blocked) { extraKey = opts.blocked; extra = makeMatcher(opts.blocked.split(/[,\n]/).map((x) => x.trim()).filter(Boolean)); }
    if (extra(forms)) return { code: 'blocked', message: 'That has a word we do not allow here. Please say it another way.' };
  }
  const letters = String(text).replace(/#[A-Za-z0-9]+|@+\w+/g, '').replace(/[^A-Za-z]/g, '');
  if (letters.length > 24 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.7) return { code: 'caps', message: 'Please write without all capitals. It reads as shouting.' };
  if (/(.)\1{9,}/u.test(t)) return { code: 'spam', message: 'Please take out the repeated letters.' };
  return null;
}
/** Letters typed apart, "what a c h u t i y a move": finds the word inside the run of single letters and hides only that. */
const NONE = () => false, SHORT = ABUSE.map((w) => squeeze(flat(w)).replace(/\s/g, ''));
function apart(text, own = NONE) {
  return text.replace(/(?:(?<=^|[^\p{L}\p{N}])[\p{L}\p{N}@$!*][ .\-_*]+){3,}[\p{L}\p{N}@$!*](?=$|[^\p{L}\p{N}])/gu, (run) => {
    const at = [...run.matchAll(/[^ .\-_]/gu)].map((m) => m.index);
    const all = at.map((k) => run[k]).join(''), whole = squeeze(flat(all)) + ' ' + squeeze(deleet(flat(all)));
    if (!SHORT.some((w) => whole.includes(w)) && own === NONE) return run; // the usual case, settled in one look
    for (let from = 0; from < Math.min(at.length - 3, 60); from++) for (let to = Math.min(at.length, from + 14); to - from > 3; to--) {
      const w = at.slice(from, to).map((k) => run[k]).join(''), forms = [phrase(flat(w)), phrase(deleet(flat(w)))];
      if (abuse(forms) || own(forms)) return run.slice(0, at[from]) + '****' + apart(run.slice(at[to - 1] + 1), own);
    }
    return run;
  });
}
/**
 * Abusive words are hidden, not argued with: the post goes up with **** in their place
 * (owner, 27 Dec 2026). The admin's own blocked words are hidden the same way. Looks at
 * one to four words at a time, and at letters typed apart. check() runs after this and
 * still refuses what cannot be hidden cleanly, threats, phone numbers and the rest.
 */
function mask(text, opts = {}) {
  const own = opts.blocked ? makeMatcher(opts.blocked.split(/[,\n]/).map((x) => x.trim()).filter(Boolean)) : NONE;
  const bad = (s) => {
    const t = flat(s), forms = [phrase(t), phrase(deleet(t)), phrase(joinSingles(t)), phrase(joinSingles(deleet(t)))];
    return abuse(forms) || own(forms) || /\b(son of a|you|u|stupid|bloody) bitch\b/.test(' ' + words(t).join(' ') + ' ');
  };
  if (!bad(text) && apart(String(text), own) === String(text)) return text;
  const hide = (s) => { const m = /^([\s"'(\[#]*)([\s\S]*?)([\s"')\].,!?;:\u0964]*)$/.exec(s); return m[1].replace(/#/g, '') + '****' + m[3]; };
  let out = apart(String(text), own);
  for (let size = 1; size <= 4; size++) {
    const parts = out.split(/(\s+)/); // words at even places, the spaces between at odd ones
    for (let i = 0; i + 2 * (size - 1) < parts.length; i += 2) {
      const end = i + 2 * (size - 1) + 1, piece = parts.slice(i, end).join('');
      if (piece.trim() && bad(piece)) { parts[i] = hide(piece); for (let k = i + 1; k < end; k++) parts[k] = ''; i = end - 1; }
    }
    out = parts.join('');
  }
  return out;
}
module.exports = { check, cruel, mask, flat };
